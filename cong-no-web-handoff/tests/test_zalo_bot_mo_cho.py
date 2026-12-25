"""Nút mở đúng chỗ dưới câu trả lời trên trang Hỏi đáp (HOI-LAM-01 mục 4): công cụ `mo_dung_cho` trỏ tới chỗ trong kết quả tra,
bộ não dựng link Sổ khách (sổ, tháng, chuyến hay cont để tô) từ chính dữ liệu đó, model không gõ link; vòng model của bot và
Hermes web gắn nút vào câu `answered`; kênh web gửi `mo_them`; kho cuộc hỏi giữ nút; API kiểm lại khuôn. Dữ liệu giả."""

import asyncio
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_hoi  # noqa: E402
import v7_hoi_cuoc  # noqa: E402
import v7_hoi_viec  # noqa: E402
from test_zalo_bot_hermes import TOTALS, FakeHermes, context  # noqa: E402
from test_zalo_bot_model import ADMIN, NOW, FakeClient, Opener, final, tool_use  # noqa: E402
from test_zalo_bot_web import LOGIN, REF  # noqa: E402
from zalo_bot import (  # noqa: E402
    brain,
    budget,
    config,
    core,
    cuoc,
    hermes,
    hermes_tools,
    mo_cho,
    model,
    tools,
    web,
    webapi,
)

LIVE = "/so-khach-v7-live.html?"
# Kết quả giả theo khuôn của `so_khach_thang` (chuyến web có `id`), `chi_tiet_viec` (`ma_chuyen`) và `tim_container` (không mã chuyến).
MONTH = {"trang": "Sổ khách", "link": f"{LIVE}customer=7&month=2026-11", "khach_id": 7, "ten": "KHACH AN", "thang": "2026-11",
         "chuyen": [{"id": 11, "month": "2026-11-01", "container": "DEMU1234567", "status": "confirmed"},
                    {"id": 12, "month": "2026-11-01", "container": "DEMU7654321", "status": "confirmed"},
                    {"con_lai": 3}],
         "phieu_thu": [{"id": 90, "date": "2026-11-05"}]}
TASKS = {"trang": "Việc cần làm", "link": f"{LIVE}customer=8", "khach_id": 8, "ten": "KHACH BINH",
         "chi_tiet": [{"loai": "chuyen_chua_gia", "ma_chuyen": 31, "thang": "2026-10", "container": "DEMU1111111"},
                      {"loai": "chuyen_chua_gia", "ma_chuyen": 32, "thang": "2026-10", "container": "DEMU2222222"},
                      {"loai": "chuyen_moi_tu_sheet", "ma_chuyen": None, "thang": "2026-10", "container": "DEMU3333333"},
                      {"loai": "chua_co_so_du_dau", "ma_chuyen": None}]}
CONT = {"tim": "DEMU1234567", "chuyen": [{"khach_id": 7, "ten": "KHACH AN", "thang": "2026-09", "container": "DEMU1234567"},
                                         {"khach_id": 9, "ten": "KHACH CUONG", "thang": "2026-08", "container": "DEMU1234567"}]}
PAGE = {"trang": "Bảng thu", "link": "/bang-thu.html?from=2026-11-01&to=2026-11-30", "thang": "2026-11"}
RESULTS = [MONTH, TASKS, CONT, PAGE]


def build(*places):
    return mo_cho.build({"cho": list(places)}, RESULTS)


class BuildTests(unittest.TestCase):
    def test_one_trip_opens_its_book_and_month_with_the_trip_highlighted(self):
        buttons, reply = build("t1.chuyen.0")
        self.assertEqual(buttons, [{"nhan": "Sổ KHACH AN · tháng 11/2026 · chuyến DEMU1234567",
                                    "link": f"{LIVE}customer=7&month=2026-11&chuyen=11"}])
        self.assertEqual((reply["da_tao_nut"], reply["nut"]), (1, [buttons[0]["nhan"]]))
        self.assertNotIn("ma", reply, "nút không thành kết quả tN")

    def test_a_list_of_trips_highlights_them_all_and_skips_the_truncation_marker(self):
        buttons, _ = build("t1.chuyen")
        self.assertEqual(buttons[0], {"nhan": "Sổ KHACH AN · tháng 11/2026 · 2 chuyến", "link": f"{LIVE}customer=7&month=2026-11&chuyen=11%2C12"})
        rows, _ = build("t2.chi_tiet.0", "t2.chi_tiet.1")
        self.assertEqual([row["link"] for row in rows], [f"{LIVE}customer=8&month=2026-10&chuyen=31", f"{LIVE}customer=8&month=2026-10&chuyen=32"])

    def test_the_whole_result_opens_the_book_and_month_only(self):
        buttons, _ = build("t1", "t2")
        self.assertEqual(buttons, [{"nhan": "Sổ KHACH AN · tháng 11/2026", "link": f"{LIVE}customer=7&month=2026-11"},
                                   {"nhan": "Sổ KHACH BINH", "link": f"{LIVE}customer=8"}])

    def test_a_row_without_a_trip_id_highlights_by_container(self):
        buttons, _ = build("t3.chuyen.1", "t2.chi_tiet.2")
        self.assertEqual(buttons, [{"nhan": "Sổ KHACH CUONG · tháng 08/2026 · cont DEMU1234567",
                                    "link": f"{LIVE}customer=9&month=2026-08&cont=DEMU1234567"},
                                   {"nhan": "Sổ KHACH BINH · tháng 10/2026 · cont DEMU3333333",
                                    "link": f"{LIVE}customer=8&month=2026-10&cont=DEMU3333333"}])
        book_level, _ = build("t2.chi_tiet.3")
        self.assertEqual(book_level[0]["link"], f"{LIVE}customer=8", "việc cấp sổ: mở sổ, không tô gì")

    def test_a_result_without_a_book_opens_its_own_page(self):
        buttons, _ = build("t4")
        self.assertEqual(buttons, [{"nhan": "Bảng thu · tháng 11/2026", "link": PAGE["link"]}])

    def test_wrong_or_mixed_places_are_refused_with_a_short_reason(self):
        for args, reason in (
            ({"cho": ["t3.chuyen"]}, "nhieu_so"),         # hai sổ trong một danh sách
            ({"cho": ["t9"]}, "cho_sai"),
            ({"cho": ["t1.khong_co"]}, "cho_khong_co"),
            ({"cho": ["t1.thang"]}, "cho_khong_phai_muc"),
            ({"cho": ["t4.thang"]}, "cho_khong_phai_muc"),
            ({"cho": ["t1.phieu_thu.0"]}, None),          # phiếu thu: mở sổ, tháng của phiếu, không tô chuyến
            ({"cho": []}, "so_cho_sai"),
            ({"cho": ["t1", "t1", "t1", "t1"]}, "so_cho_sai"),
            ({"cho": "t1"}, "tham_so_sai"),
            ({"cho": ["t1"], "link": "/x.html"}, "tham_so_sai"),
            ("t1", "tham_so_sai"),
        ):
            buttons, reply = mo_cho.build(args, RESULTS)
            if reason is None:
                self.assertEqual(buttons, [{"nhan": "Sổ KHACH AN · tháng 11/2026", "link": f"{LIVE}customer=7&month=2026-11"}])
                continue
            self.assertIsNone(buttons, args)
            self.assertTrue(reply["loi"].startswith(reason), (args, reply))
        page_row, reply = mo_cho.build({"cho": ["t1.chuyen.0"]}, [{**MONTH, "khach_id": None, "chuyen": [{"id": 11}]}])
        self.assertIsNone(page_row, "chỗ con không có sổ không mở link của kết quả gốc")
        self.assertTrue(reply["loi"].startswith("khong_co_so"))

    def test_same_link_twice_makes_one_button_and_odd_values_never_reach_the_link(self):
        buttons, _ = build("t1", "t1")
        self.assertEqual(len(buttons), 1)
        odd = [{**MONTH, "ten": None, "chuyen": [{"id": True, "container": "x&y=1"}, {"id": -3}]}]
        buttons, _ = mo_cho.build({"cho": ["t1.chuyen.0"]}, odd)
        self.assertEqual(buttons, [{"nhan": "Sổ mã 7 · tháng 11/2026", "link": f"{LIVE}customer=7&month=2026-11"}])
        many = [{**MONTH, "chuyen": [{"id": index, "month": "2026-11-01"} for index in range(1, 22)]}]
        buttons, _ = mo_cho.build({"cho": ["t1.chuyen"]}, many)
        self.assertEqual(buttons[0]["link"], f"{LIVE}customer=7&month=2026-11", "quá 20 chuyến: chỉ mở tháng")
        for button in build("t1.chuyen", "t2.chi_tiet.0", "t4")[0]:
            self.assertEqual(v7_hoi_viec.clean_mo_them([button]), [button], "khuôn bộ não dựng phải qua bộ kiểm của API")


class LoopTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.budget = budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "budget.json", cap_usd=3)

    def answerer(self, client):
        return model.Answerer(client, model="claude-sonnet-5-5", effort="medium", budget=self.budget,
                              api=webapi.WebApi(opener=Opener()), link_base="", clock=lambda: NOW)

    def test_bot_loop_attaches_the_buttons_to_an_answered_reply_only_on_the_web(self):
        client = FakeClient(tool_use(("tim_khach", {"ten": "khách A"})),
                            tool_use(("mo_dung_cho", {"cho": ["t9"]})),
                            tool_use(("mo_dung_cho", {"cho": ["t1.khach.0"]})),
                            final("Sổ {t1.khach.0.ten} đây, bấm nút bên dưới để mở."))
        out = self.answerer(client).answer(ADMIN, "mở sổ khách A", link_base="", screens=True)
        self.assertEqual(out.outcome, "answered", out.problems)
        self.assertEqual(out.mo_them, [{"nhan": "Sổ Khách A", "link": f"{LIVE}customer=7"}])
        self.assertEqual(out.tools, ["tim_khach", "mo_dung_cho", "mo_dung_cho"])
        self.assertEqual(len(out.results), 1, "nút không thêm kết quả tN")
        self.assertIn("mo_dung_cho", [tool["name"] for tool in client.requests[0]["tools"]])
        refused = client.requests[2]["messages"][-1]["content"][0]
        self.assertTrue(refused["is_error"])
        self.assertIn("cho_sai", refused["content"])

        zalo = FakeClient(final("Chưa tra được."))
        self.assertEqual(self.answerer(zalo).answer(ADMIN, "hỏi", link_base="https://web.example").mo_them, [])
        self.assertNotIn("mo_dung_cho", [tool["name"] for tool in zalo.requests[0]["tools"]])

    def test_a_not_sure_answer_has_no_buttons(self):
        client = FakeClient(tool_use(("tim_khach", {"ten": "khách A"})), tool_use(("mo_dung_cho", {"cho": ["t1.khach.0"]})),
                            final("Nợ 1 tỷ."), final("Nợ 2 tỷ."))
        out = self.answerer(client).answer(ADMIN, "mở sổ khách A", screens=True)
        self.assertEqual((out.outcome, out.mo_them), ("not_sure", []))


class HermesTests(unittest.TestCase):
    def test_hermes_session_keeps_the_last_buttons_for_the_answer(self):
        tools.reset_cache()
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        self.assertIn("mo_dung_cho", sessions.table())
        ticket = sessions.open(context(), "mở sổ khách A")
        refused = sessions.table()["mo_dung_cho"][2]({"phien": ticket, "cho": ["t1"]})
        self.assertTrue(refused["loi"].startswith("cho_sai"))   # lỗi là kết quả thường, không phải lỗi MCP

        calls = [("tim_khach", {"ten": "khách A"}), ("mo_dung_cho", {"cho": ["t1"]}), ("mo_dung_cho", {"cho": ["t1.khach.0"]})]
        fake = FakeHermes(sessions, [(calls, "Bấm nút bên dưới để mở sổ {t1.khach.0.ten}.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=sessions,
                                         budget=budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "b.json", cap_usd=3),
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW, http=fake)
        out = answerer.answer(ADMIN, "mở sổ khách A", link_base="", screens=True)
        self.assertEqual(out.outcome, "answered", out.problems)
        self.assertEqual(out.mo_them, [{"nhan": "Sổ Khách A", "link": f"{LIVE}customer=7"}], "bộ nút sau thay bộ trước")
        self.assertEqual(len(out.results), 1)


OPEN = {"nhan": "Sổ KHACH AN · tháng 11/2026 · chuyến DEMU1234567", "link": f"{LIVE}customer=7&month=2026-11&chuyen=11"}


class WebTests(unittest.TestCase):
    def service(self, *answers):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                            release_link=folder / "current", model="claude-haiku-5-5")
        self.calls = []

        class Answerer:
            def answer(inner, user, question, history=(), *, link_base=None, screens=False, previous=None):
                self.calls.append(question)
                return answers[len(self.calls) - 1]

        return brain.Service(cfg, {}, core.Memory(), clock=lambda: NOW, answerer=Answerer(),
                             web_users={LOGIN: config.User("", LOGIN, "admin")})

    def test_web_channel_sends_buttons_only_with_an_answer(self):
        service = self.service(model.Answer("a", "answered", body="a", mo_them=[OPEN]),
                               model.Answer(model.NOT_SURE, "not_sure", mo_them=[OPEN]))
        first = json.loads(asyncio.run(service.web.ask(web.Ask(REF, LOGIN, "mở sổ"))))
        self.assertEqual(first["mo_them"], [OPEN])
        second = json.loads(asyncio.run(service.web.ask(web.Ask(REF, LOGIN, "câu khác"))))
        self.assertNotIn("mo_them", second)
        self.assertNotIn("mo_them", json.loads(web.reply(REF, "answered", "a")))   # không có nút thì dòng như cũ

    def test_chat_store_keeps_the_buttons_and_the_api_returns_them(self):
        stored = cuoc.turn(ref=REF, question="mở sổ", asked_ms=NOW * 1000, outcome="answered", text="a", opens=[OPEN])
        self.assertEqual(stored["mo_them"], [OPEN])
        self.assertTrue(cuoc.valid_turn(stored))
        self.assertNotIn("mo_them", cuoc.turn(ref=REF, question="mở sổ", asked_ms=0, outcome="not_sure", text="a", opens=[OPEN]))
        plain = cuoc.turn(ref=REF, question="mở sổ", asked_ms=0, outcome="answered", text="a")
        self.assertNotIn("mo_them", plain)
        self.assertTrue(cuoc.valid_turn(plain), "lượt cũ không có nút vẫn đọc được")
        self.assertFalse(cuoc.valid_turn({**plain, "mo_them": "nút"}))
        self.assertFalse(cuoc.valid_turn({**plain, "mo_them": [1]}))
        self.assertEqual(v7_hoi_cuoc.clean_turn(stored)["mo_them"], [OPEN])
        self.assertNotIn("mo_them", v7_hoi_cuoc.clean_turn(plain))


BRAIN = {"v": 1, "type": "web_answer", "ref": REF, "outcome": "answered", "text": "Bấm nút bên dưới.", "notes": [], "link": None}


class ApiTests(unittest.TestCase):
    def test_api_passes_good_buttons_and_drops_bad_ones_but_keeps_the_answer(self):
        self.assertEqual(v7_hoi.clean_answer({**BRAIN, "mo_them": [OPEN]}, REF)["mo_them"], [OPEN])
        self.assertNotIn("mo_them", v7_hoi.clean_answer(BRAIN, REF))
        self.assertNotIn("mo_them", v7_hoi.clean_answer({**BRAIN, "outcome": "not_sure", "mo_them": [OPEN]}, REF))
        bad = [
            {**OPEN, "them": 1},
            {"nhan": OPEN["nhan"]},
            {**OPEN, "nhan": " "},
            {**OPEN, "nhan": "x" * 121},
            {**OPEN, "nhan": 7},
            {**OPEN, "link": "https://example.com/so-khach-v7-live.html"},
            {**OPEN, "link": "//example.com/a.html"},
            {**OPEN, "link": "javascript:alert(1)"},
            {**OPEN, "link": "/so-khach-v7-live.html?customer=7&chuyen=11,12"},
            {**OPEN, "link": "/a.html#x"},
            {**OPEN, "link": "/" + "a" * 500 + ".html"},
            "nút",
        ]
        for item in bad:
            out = v7_hoi.clean_answer({**BRAIN, "mo_them": [item]}, REF)
            self.assertNotIn("mo_them", out, item)
            self.assertEqual(out["tra_loi"], BRAIN["text"])
        self.assertNotIn("mo_them", v7_hoi.clean_answer({**BRAIN, "mo_them": OPEN}, REF))

    def test_at_most_three_distinct_buttons_reach_the_page(self):
        buttons = [{"nhan": f"Sổ {index}", "link": f"{LIVE}customer={index}"} for index in (1, 1, 2, 3)]
        self.assertEqual([row["nhan"] for row in v7_hoi_viec.clean_mo_them(buttons)], ["Sổ 1", "Sổ 2"])
        self.assertEqual(len(v7_hoi_viec.clean_mo_them([{"nhan": f"Sổ {i}", "link": f"{LIVE}customer={i}"} for i in range(1, 6)])), 3)
        self.assertEqual(v7_hoi_viec.clean_mo_them([{**OPEN, "nhan": "  Sổ A  "}])[0]["nhan"], "Sổ A")
        self.assertIsNone(v7_hoi_viec.clean_mo_them([]))


if __name__ == "__main__":
    unittest.main()
