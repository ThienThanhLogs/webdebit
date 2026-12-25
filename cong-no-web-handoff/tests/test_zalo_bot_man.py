"""Bot dựng màn trên trang Hỏi đáp (HOI-MAN-01 mục 4): công cụ `dung_man` dựng bảng, cột, thẻ số từ kết quả công cụ (số không qua
tay model); vòng model của bot và Hermes web gắn màn vào câu `answered`; kênh web gửi `man`; API kiểm lại khuôn. Dữ liệu giả."""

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
from test_zalo_bot_hermes import TOTALS, FakeHermes, context  # noqa: E402
from test_zalo_bot_model import ADMIN, NOW, FakeClient, Opener, final, tool_use  # noqa: E402
from test_zalo_bot_web import LOGIN, REF, FakeBrain, answered  # noqa: E402
from zalo_bot import (  # noqa: E402
    brain,
    budget,
    config,
    core,
    hermes,
    hermes_tools,
    man,
    model,
    tools,
    web,
    webapi,
)

BOARD = {"trang": "Tổng quan", "link": "/dashboard-v7.html", "du_lieu_luc": "2026-11-22T15:00:00+07:00",
         "khach_no_nhieu_nhat": [
             {"ten": "KHACH AN", "khach_id": 7, "outstanding_vnd": "482600000", "overdue_vnd": "215000000", "status": "x"},
             {"ten": "KHACH BINH", "khach_id": 9, "outstanding_vnd": "351200000", "overdue_vnd": None},
             {"ten": "KHACH CAT", "khach_id": 11, "outstanding_vnd": 190000000},
         ],
         "theo_thang": [{"thang": "2026-10", "thu_vnd": 120000000}, {"thang": "2026-11", "thu_vnd": 98000000}],
         "tong_no_vnd": "1023800000", "so_khach_qua_han": 2}
TABLE = {"loai": "bang", "tieu_de": "Khách nợ nhiều nhất", "nguon": "t1.khach_no_nhieu_nhat",
         "cot": [{"truong": "ten", "nhan": "Khách"}, {"truong": "outstanding_vnd", "nhan": "Còn nợ"},
                 {"truong": "overdue_vnd", "nhan": "Quá hạn"}]}


class BuildTests(unittest.TestCase):
    def test_table_takes_values_from_the_result_and_keeps_blank_as_null(self):
        screen, reply = man.build(TABLE, [BOARD])
        self.assertEqual(screen, {
            "loai": "bang", "tieu_de": "Khách nợ nhiều nhất",
            "cot": [{"nhan": "Khách", "kieu": "chu"}, {"nhan": "Còn nợ", "kieu": "tien"}, {"nhan": "Quá hạn", "kieu": "tien"}],
            "dong": [["KHACH AN", 482600000, 215000000], ["KHACH BINH", 351200000, None], ["KHACH CAT", 190000000, None]],
            "con": 0, "nguon": "Tổng quan · dữ liệu lúc 15:00 22/11/2026", "mo": "/dashboard-v7.html"})
        self.assertEqual((reply["da_dung"], reply["so_dong"], reply["con"]), (True, 3, 0))
        self.assertTrue(v7_hoi.clean_man(screen) == screen, "khuôn bộ não dựng phải qua bộ kiểm của API")

    def test_rows_are_capped_and_the_rest_is_counted(self):
        many = {**BOARD, "khach_no_nhieu_nhat": [{"ten": f"K{i}", "outstanding_vnd": i} for i in range(510)]}
        screen, _ = man.build(TABLE | {"cot": TABLE["cot"][:2]}, [many])
        self.assertEqual((len(screen["dong"]), screen["con"]), (man.MAX_ROWS["bang"], 10))
        bars, _ = man.build({"loai": "cot", "tieu_de": "Nợ", "nguon": "t1.khach_no_nhieu_nhat",
                             "cot": [{"truong": "ten", "nhan": "Khách"}, {"truong": "outstanding_vnd", "nhan": "Còn nợ"}]}, [many])
        self.assertEqual((len(bars["dong"]), bars["con"]), (man.MAX_ROWS["cot"], 10))

    def test_bar_chart_takes_month_labels_as_dates(self):
        screen, _ = man.build({"loai": "cot", "tieu_de": "Thu theo tháng", "nguon": "t1.theo_thang",
                               "cot": [{"truong": "thang", "nhan": "Tháng"}, {"truong": "thu_vnd", "nhan": "Đã thu"}]}, [BOARD])
        self.assertEqual(screen["cot"], [{"nhan": "Tháng", "kieu": "ngay"}, {"nhan": "Đã thu", "kieu": "tien"}])
        self.assertEqual(screen["dong"], [["10/2026", 120000000], ["11/2026", 98000000]])

    def test_rows_join_across_results_one_row_per_lookup(self):
        """Câu "mấy tháng gần đây": mỗi tháng một lần tra, mỗi kết quả thành một dòng; nguồn và "Mở trang" theo kết quả đầu."""
        months = [{"trang": "Bảng thu", "link": f"/bang-thu.html?month={month}", "du_lieu_luc": "2026-11-22T15:00:00+07:00",
                   "thang": month, "tong_thang": {"total_vnd": total, "count": 3}}
                  for month, total in (("2026-09", "120000000"), ("2026-10", 98000000), ("2026-11", None))]
        screen, reply = man.build({"loai": "cot", "tieu_de": "Thu 3 tháng", "nguon": ["t1", "t2", "t3"],
                                   "cot": [{"truong": "thang", "nhan": "Tháng"}, {"truong": "tong_thang.total_vnd", "nhan": "Đã thu"}]},
                                  months)
        self.assertEqual(screen["dong"], [["09/2026", 120000000], ["10/2026", 98000000], ["11/2026", None]])
        self.assertEqual((screen["mo"], screen["nguon"], reply["so_dong"]),
                         ("/bang-thu.html?month=2026-09", "Bảng thu · dữ liệu lúc 15:00 22/11/2026", 3))
        self.assertTrue(v7_hoi.clean_man(screen) == screen)
        joined, _ = man.build(TABLE | {"nguon": ["t1.khach_no_nhieu_nhat", "t2.khach_no_nhieu_nhat.0"]}, [BOARD, BOARD])
        self.assertEqual([row[0] for row in joined["dong"]], ["KHACH AN", "KHACH BINH", "KHACH CAT", "KHACH AN"])
        for code, nguon in (("so_nguon_sai", []), ("so_nguon_sai", ["t1"] * 13), ("so_nguon_sai", 7),
                            ("nguon_khong_phai_danh_sach", ["t1.khach_no_nhieu_nhat", "t1.tong_no_vnd"]),
                            ("khong_co_ket_qua", ["t1", "t4"])):
            screen, reply = man.build(TABLE | {"nguon": nguon}, [BOARD])
            self.assertIsNone(screen, code)
            self.assertTrue(reply["loi"].startswith(code), (code, reply))

    def test_cards_point_at_single_fields(self):
        screen, reply = man.build({"loai": "the_so", "tieu_de": "Tổng nợ", "o": [
            {"cho": "t1.tong_no_vnd", "nhan": "Tổng nợ"}, {"cho": "t1.so_khach_qua_han", "nhan": "Khách quá hạn"},
            {"cho": "t1.khach_no_nhieu_nhat.0.ten", "nhan": "Nợ nhiều nhất"}]}, [BOARD])
        self.assertEqual(screen["o"], [{"nhan": "Tổng nợ", "kieu": "tien", "gia_tri": 1023800000},
                                       {"nhan": "Khách quá hạn", "kieu": "so", "gia_tri": 2},
                                       {"nhan": "Nợ nhiều nhất", "kieu": "chu", "gia_tri": "KHACH AN"}])
        self.assertEqual((reply["so_o"], screen["mo"]), (3, "/dashboard-v7.html"))
        self.assertTrue(v7_hoi.clean_man(screen) == screen)

    def test_wrong_arguments_are_sent_back_with_a_short_reason(self):
        cases = {
            "cho_sai": TABLE | {"nguon": "khach_no_nhieu_nhat"},
            "khong_co_ket_qua": TABLE | {"nguon": "t2.khach_no_nhieu_nhat"},
            "khong_co_truong": TABLE | {"nguon": "t1.khong_co"},
            "nguon_khong_phai_danh_sach": TABLE | {"nguon": "t1.tong_no_vnd"},
            "truong_khong_len_man": TABLE | {"cot": [{"truong": "status", "nhan": "Trạng thái"}]},
            "so_cot_sai": TABLE | {"cot": TABLE["cot"] * 3},
            "cot_sai_kieu": {"loai": "cot", "tieu_de": "x", "nguon": "t1.khach_no_nhieu_nhat",
                             "cot": [{"truong": "outstanding_vnd", "nhan": "a"}, {"truong": "ten", "nhan": "b"}]},
            "nhan_trong": TABLE | {"cot": [{"truong": "ten", "nhan": " "}]},
            "loai_sai": TABLE | {"loai": "bieu_do_tron"},
            "so_o_sai": {"loai": "the_so", "tieu_de": "x", "o": []},
            "cho_khong_phai_mot_so": {"loai": "the_so", "tieu_de": "x", "o": [{"cho": "t1.khach_no_nhieu_nhat", "nhan": "a"}]},
        }
        for code, args in cases.items():
            screen, reply = man.build(args, [BOARD])
            self.assertIsNone(screen, code)
            self.assertTrue(reply["loi"].startswith(code), (code, reply))
        self.assertEqual(man.build("không phải dict", [BOARD])[1]["loi"], "tham_so_sai")

    def test_link_outside_the_web_is_not_kept(self):
        screen, _ = man.build(TABLE, [{**BOARD, "link": "https://web.example/dashboard-v7.html"}])
        self.assertIsNone(screen["mo"])


class LoopTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.budget = budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "budget.json", cap_usd=3)

    def answerer(self, client):
        return model.Answerer(client, model="claude-sonnet-5-5", effort="medium", budget=self.budget,
                              api=webapi.WebApi(opener=Opener()), link_base="", clock=lambda: NOW)

    def test_bot_loop_attaches_the_screen_to_an_answered_reply_only_on_the_web(self):
        cards = {"loai": "the_so", "tieu_de": "Nợ khách A", "o": [{"cho": "t1.no_vnd", "nhan": "Còn nợ"}, {"cho": "t1.qua_han_vnd", "nhan": "Quá hạn"}]}
        client = FakeClient(tool_use(("no_khach", {"khach_id": 7})), tool_use(("dung_man", cards)), final("Khách {t1.ten} còn nợ {t1.no_vnd}."))
        out = self.answerer(client).answer(ADMIN, "khách A nợ bao nhiêu", link_base="", screens=True)
        self.assertEqual(out.outcome, "answered")
        self.assertEqual(out.man["o"], [{"nhan": "Còn nợ", "kieu": "tien", "gia_tri": 350000000},
                                        {"nhan": "Quá hạn", "kieu": "tien", "gia_tri": 120500000}])
        self.assertEqual(out.tools, ["no_khach", "dung_man"])
        self.assertIn("dung_man", [tool["name"] for tool in client.requests[0]["tools"]])
        reply = json.loads(client.requests[2]["messages"][-1]["content"][0]["content"])
        self.assertEqual((reply["da_dung"], reply["so_o"]), (True, 2))
        self.assertNotIn("ma", reply)   # màn không thành kết quả tN: chỗ trống của model vẫn đếm như cũ

        zalo = FakeClient(final("Chưa tra được."))
        self.assertIsNone(self.answerer(zalo).answer(ADMIN, "hỏi", link_base="https://web.example").man)
        self.assertNotIn("dung_man", [tool["name"] for tool in zalo.requests[0]["tools"]])

    def test_wrong_screen_goes_back_to_the_model_and_a_not_sure_answer_has_no_screen(self):
        bad = {"loai": "bang", "tieu_de": "x", "nguon": "t9.khach", "cot": [{"truong": "ten", "nhan": "Khách"}]}
        client = FakeClient(tool_use(("no_khach", {"khach_id": 7})), tool_use(("dung_man", bad)), final("Nợ 1 tỷ."), final("Nợ 2 tỷ."))
        out = self.answerer(client).answer(ADMIN, "khách A nợ bao nhiêu", screens=True)
        error = client.requests[2]["messages"][-1]["content"][0]
        self.assertTrue(error["is_error"])
        self.assertEqual((out.outcome, out.man), ("not_sure", None))


class HermesTests(unittest.TestCase):
    def test_hermes_session_keeps_the_screen_for_the_answer(self):
        tools.reset_cache()
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        self.assertIn("dung_man", sessions.table())
        ticket = sessions.open(context(), "khách A nợ bao nhiêu")
        call = sessions.table()["dung_man"][2]
        refused = call({"phien": ticket, "loai": "the_so", "tieu_de": "x", "o": [{"cho": "t1.no_vnd", "nhan": "Nợ"}]})
        self.assertTrue(refused["loi"].startswith("khong_co_ket_qua"))   # lỗi là kết quả thường, không phải lỗi MCP

        cards = {"loai": "the_so", "tieu_de": "Nợ khách A", "o": [{"cho": "t1.no_vnd", "nhan": "Còn nợ"}]}
        fake = FakeHermes(sessions, [([("no_khach", {"khach_id": 7}), ("dung_man", cards)], "Khách {t1.ten} còn nợ {t1.no_vnd}.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=sessions,
                                         budget=budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "b.json", cap_usd=3),
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW, http=fake)
        out = answerer.answer(ADMIN, "khách A nợ bao nhiêu", link_base="", screens=True)
        self.assertEqual((out.outcome, out.engine, out.tools), ("answered", "hermes", ["no_khach", "dung_man"]))
        self.assertEqual(out.man["o"], [{"nhan": "Còn nợ", "kieu": "tien", "gia_tri": 350000000}])


class WebTests(unittest.TestCase):
    def service(self, *answers):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                            release_link=folder / "current", model="claude-haiku-5-5")
        self.calls = []

        class Answerer:
            def answer(inner, user, question, history=(), *, link_base=None, screens=False, previous=None):
                self.calls.append((link_base, screens))
                return answers[len(self.calls) - 1]

        return brain.Service(cfg, {}, core.Memory(), clock=lambda: NOW, answerer=Answerer(),
                             web_users={LOGIN: config.User("", LOGIN, "admin")})

    def test_web_channel_asks_with_screens_and_sends_the_screen_only_with_an_answer(self):
        screen, _ = man.build(TABLE, [BOARD])
        service = self.service(model.Answer("a", "answered", body="a", man=screen), model.Answer(model.NOT_SURE, "not_sure", man=screen))
        first = json.loads(asyncio.run(service.web.ask(web.Ask(REF, LOGIN, "ai nợ nhiều nhất"))))
        self.assertEqual(first["man"], screen)
        self.assertEqual(self.calls[0], ("", True))
        second = json.loads(asyncio.run(service.web.ask(web.Ask(REF, LOGIN, "câu khác"))))
        self.assertNotIn("man", second)
        self.assertNotIn("man", json.loads(web.reply(REF, "answered", "a")))   # không có màn thì dòng như cũ

    def test_api_passes_a_good_screen_and_drops_a_bad_one_but_keeps_the_answer(self):
        screen, _ = man.build(TABLE, [BOARD])
        base = answered()
        brain_reply = {"v": 1, "type": "web_answer", "ref": REF, "outcome": "answered", "text": base.body, "notes": [], "link": None}
        self.assertEqual(v7_hoi.clean_answer({**brain_reply, "man": screen}, REF)["man"], screen)
        self.assertNotIn("man", v7_hoi.clean_answer(brain_reply, REF))
        self.assertNotIn("man", v7_hoi.clean_answer({**brain_reply, "outcome": "not_sure", "man": screen}, REF))
        bad = [
            {**screen, "loai": "html"},
            {**screen, "them": 1},
            {**screen, "cot": [{"nhan": "Khách", "kieu": "html"}, *screen["cot"][1:]]},
            {**screen, "dong": [["KHACH AN", "482.600.000 đ", None]] + screen["dong"][1:]},   # ô tiền phải là số nguyên
            {**screen, "dong": [["KHACH AN", True, None]]},
            {**screen, "dong": [["KHACH AN", 1]]},
            {**screen, "dong": [["x" * 201, 1, None]]},
            {**screen, "dong": [["K", 1, None]] * 501},
            {**screen, "con": -1},
            {**screen, "tieu_de": ""},
            {**screen, "nguon": 5},
            {"loai": "cot", "tieu_de": "x", "cot": screen["cot"], "dong": [], "con": 0, "nguon": None, "mo": None},
            {"loai": "the_so", "tieu_de": "x", "o": [{"nhan": "a", "kieu": "tien", "gia_tri": "1"}], "nguon": None, "mo": None},
            {"loai": "the_so", "tieu_de": "x", "o": [], "nguon": None, "mo": None},
            "màn",
        ]
        for item in bad:
            out = v7_hoi.clean_answer({**brain_reply, "man": item}, REF)
            self.assertNotIn("man", out, item)
            self.assertEqual(out["tra_loi"], base.body)
        odd_link = v7_hoi.clean_man({**screen, "mo": "https://evil.example/x.html"})
        self.assertIsNone(odd_link["mo"])

    def test_api_round_trip_returns_the_screen_to_the_asker(self):
        screen, _ = man.build(TABLE, [BOARD])
        brain_ = FakeBrain(answer=lambda payload: {"v": 1, "type": "web_answer", "ref": payload["ref"], "outcome": "answered",
                                                   "text": "Ba khách nợ nhiều nhất.", "notes": [], "link": None, "man": screen})
        hoi = v7_hoi.Hoi(brain_)
        ma = hoi.post(json.dumps({"cau_hoi": "ai nợ nhiều nhất"}).encode(), LOGIN)[1]["ma"]
        status, body = hoi.answer(f"ma={ma}", LOGIN)
        self.assertEqual((status, body["xong"], body["man"]), (200, True, screen))


if __name__ == "__main__":
    unittest.main()
