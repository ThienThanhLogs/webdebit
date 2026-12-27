"""Bot soạn phiếu thu nháp trên trang Hỏi đáp (HOI-LAM-01 mục 1): công cụ `phieu_thu_nhap` chọn sổ và số tiền từ kết quả công cụ
hay từ số người hỏi đã gõ (không tự đặt số); vòng model của bot và Hermes web gắn phiếu vào câu `answered`; kênh web gửi `viec`;
kho cuộc hỏi giữ phiếu; API kiểm lại khuôn. Bot không ghi gì. Dữ liệu giả."""

import asyncio
import datetime as dt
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
    ghim,
    hermes,
    hermes_tools,
    model,
    phieu_nhap,
    tools,
    web,
    webapi,
)

TODAY = dt.date(2026, 11, 22)
QUESTION = "ghi phiếu thu 5 triệu cho khách A"
FOUND = {"trang": "Tìm khách", "so_ket_qua": 1, "can_chon": False, "khach": [{"khach_id": 7, "ten": "KHACH AN", "kieu_khop": "exact"}]}
IMAGE = {"nguon": "ảnh", "loai": "chuyen_khoan", "so_tien_vnd": 12500000, "ngay": "2026-11-20", "ben_chuyen": "CONG TY AN",
         "ben_nhan": "", "noi_dung": "KHACH AN TT CONG NO", "ma_giao_dich": "FT0001", "chu": "", "luu_y": ""}
DRAFT = {"loai": "phieu_thu", "khach_id": 7, "ten": "KHACH AN", "so_tien_vnd": "5000000", "ngay": None, "tham_chieu": ""}


def build(args, results=(FOUND,), question=QUESTION):
    return phieu_nhap.build(args, list(results), question, TODAY)


class BuildTests(unittest.TestCase):
    def test_amount_typed_in_the_question_makes_a_draft_without_a_date(self):
        for typed in ("5000000", "5.000.000"):
            draft, reply = build({"khach": "t1.khach.0", "so_tien": typed})
            self.assertEqual(draft, DRAFT)
            self.assertEqual((reply["phieu_nhap"], reply["so_tien_vnd"], reply["ten"], reply["ngay"]), (True, "5000000", "KHACH AN", None))
        bare, _ = build({"khach": "t1.khach.0", "so_tien": "5000000"}, question="thu 5000000 khách A")
        self.assertEqual(bare["so_tien_vnd"], "5000000")
        self.assertEqual(v7_hoi_viec.clean_viec([DRAFT]), [DRAFT], "khuôn bộ não soạn phải qua bộ kiểm của API")

    def test_a_customer_code_never_joins_the_amount_after_it(self):
        """"khách 907 500tr", "hth907,500tr" là mã 907 rồi 500 triệu: chỉ 500 triệu soạn được phiếu, 907,5 triệu thì không."""
        for typed, right, wrong in (("khách 907 500tr", 500_000_000, 907_500_000), ("sổ 907 500 triệu", 500_000_000, 907_500_000),
                                    ("kh 907 500k", 500_000, 907_500), ("khách 907 500.000", 500_000, 907_500), ("907 500.000 đ", 500_000, 907_500),
                                    ("khách 907 500 000 đ", 500_000, 907_500_000), ("ngày 12 500tr", 500_000_000, 12_500_000),
                                    ("hth907 500tr", 500_000_000, 907_500_000), ("hth907,500tr", 500_000_000, 907_500_000),
                                    ("hth907.500tr", 500_000_000, 907_500_000), ("khách907,500tr", 500_000_000, 907_500_000),
                                    ("HTH907, 500tr", 500_000_000, 907_500_000), ("hth907,500.000", 500_000, 907_500_000)):
            with self.subTest(typed=typed):
                self.assertEqual(phieu_nhap._typed(f"ghi phiếu thu {typed}") & {right, wrong}, {right})
                self.assertIsNone(build({"khach": "t1.khach.0", "so_tien": str(wrong)}, question=f"ghi phiếu thu {typed}")[0])

    def test_two_numbers_that_could_be_one_make_no_draft(self):
        """Không có chữ "khách" thì "907 500tr" không biết là mã rồi số tiền hay một số: không nhận số nào, bot hỏi lại."""
        for typed in ("907 500tr", "1 500 triệu"):
            with self.subTest(typed=typed):
                self.assertEqual(phieu_nhap._typed(f"ghi phiếu thu {typed}"), set())

    def test_usual_ways_to_type_an_amount_still_work(self):
        for typed, amount in (("thu 907 500 000 đ", 907_500_000), ("thu 907,500tr", 907_500_000), ("thu 1,5 tỷ của khách 907", 1_500_000_000), ("khách A 25tr500", 25_500_000),
                              ("khách A 1tỷ2", 1_200_000_000), ("hth907 5tr", 5_000_000), ("khách 907 5 triệu", 5_000_000), ("khách 907: 500tr", 500_000_000),
                              ("khách 907 1.500.000", 1_500_000), ("khách 500 000 000 đ", 500_000_000), ("thu500tr khách A", 500_000_000), ("VND5.000.000", 5_000_000),
                              ("thu5000000", 5_000_000), ("KH907 5000000", 5_000_000), ("khách 1.500.000 đ", 1_500_000), ("付款5000000", 5_000_000)):
            with self.subTest(typed=typed):
                self.assertIn(amount, phieu_nhap._typed(typed))

    def test_amount_date_and_reference_come_from_the_image(self):
        draft, reply = build({"khach": "t2.khach.0", "so_tien": "t1.so_tien_vnd", "ngay": "t1.ngay"}, [IMAGE, FOUND], "ghi giúp ảnh này")
        self.assertEqual(draft, {"loai": "phieu_thu", "khach_id": 7, "ten": "KHACH AN", "so_tien_vnd": "12500000", "ngay": "2026-11-20",
                                 "tham_chieu": "KHACH AN TT CONG NO · FT0001 (ảnh Hỏi đáp)"})
        self.assertEqual(reply["ngay"], "2026-11-20")
        bare_image = {**IMAGE, "noi_dung": "", "ma_giao_dich": ""}
        self.assertEqual(build({"khach": "t2.khach.0", "so_tien": "t1.so_tien_vnd"}, [bare_image, FOUND], "ghi")[0]["tham_chieu"],
                         "Ảnh Hỏi đáp")
        self.assertEqual(v7_hoi_viec.clean_viec([draft]), [draft])

    def test_wrong_or_unsafe_arguments_are_refused_with_a_short_reason(self):
        unsure = {**FOUND, "can_chon": True}
        cases = {
            "chua_chon_so": ({"khach": "t1.khach.0", "so_tien": "5000000"}, [unsure], QUESTION),
            "so_tien_khong_co_trong_cau": ({"khach": "t1.khach.0", "so_tien": "6000000"}, [FOUND], QUESTION),
            "so_tien_sai": ({"khach": "t1.khach.0", "so_tien": "năm triệu"}, [FOUND], QUESTION),
            "so_tien_phai_la_truong_tien": ({"khach": "t2.khach.0", "so_tien": "t1.ngay"}, [IMAGE, FOUND], QUESTION),
            "so_tien_trong": ({"khach": "t2.khach.0", "so_tien": "t1.so_tien_vnd"}, [{**IMAGE, "so_tien_vnd": None}, FOUND], QUESTION),
            "so_tien_ngoai_khoang": ({"khach": "t2.khach.0", "so_tien": "t1.so_tien_vnd"},
                                     [{**IMAGE, "so_tien_vnd": 2 * 10**12}, FOUND], QUESTION),
            "ngay_sau_hom_nay": ({"khach": "t2.khach.0", "so_tien": "t1.so_tien_vnd", "ngay": "t1.ngay"},
                                 [{**IMAGE, "ngay": "2026-11-23"}, FOUND], QUESTION),
            "ngay_phai_la_truong_ngay": ({"khach": "t2.khach.0", "so_tien": "t1.so_tien_vnd", "ngay": "t1.noi_dung"},
                                         [IMAGE, FOUND], QUESTION),
            "cho_sai": ({"khach": "t3.khach.0", "so_tien": "5000000"}, [FOUND], QUESTION),
            "cho_khong_co": ({"khach": "t1.khach.4", "so_tien": "5000000"}, [FOUND], QUESTION),
            "khach_phai_la_mot_muc": ({"khach": "t1.khach", "so_tien": "5000000"}, [FOUND], QUESTION),
            "khach_thieu_ma_hay_ten": ({"khach": "t1.khach.0", "so_tien": "5000000"},
                                       [{**FOUND, "khach": [{"khach_id": "7", "ten": "KHACH AN"}]}], QUESTION),
            "tham_so_sai": ({"khach": "t1.khach.0", "so_tien": "5000000", "khach_id": 7}, [FOUND], QUESTION),
        }
        for code, (args, results, question) in cases.items():
            draft, reply = build(args, results, question)
            self.assertIsNone(draft, code)
            self.assertTrue(reply["loi"].startswith(code), (code, reply))
            self.assertIn("goi_y", reply)

    def test_one_draft_per_book_and_at_most_four(self):
        many = {"can_chon": False, "khach": [{"khach_id": index, "ten": f"KHACH {index}"} for index in range(1, 6)]}
        question = "chia 5 triệu và 3 triệu"
        drafts = []
        for index in range(4):
            reply, error = phieu_nhap.run({"khach": f"t1.khach.{index}", "so_tien": "5000000"}, [many], question, TODAY, drafts)
            self.assertFalse(error, reply)
        reply, error = phieu_nhap.run({"khach": "t1.khach.0", "so_tien": "3000000"}, [many], question, TODAY, drafts)
        self.assertFalse(error)   # cùng sổ: phiếu sau thay phiếu trước
        self.assertEqual([(row["khach_id"], row["so_tien_vnd"]) for row in drafts],
                         [(1, "3000000"), (2, "5000000"), (3, "5000000"), (4, "5000000")])
        reply, error = phieu_nhap.run({"khach": "t1.khach.4", "so_tien": "5000000"}, [many], question, TODAY, drafts)
        self.assertTrue(error)
        self.assertEqual((reply["loi"], len(drafts)), ("qua_4_phieu", 4))
        reply, error = phieu_nhap.run({"khach": "t1.khach.4", "so_tien": "9000000"}, [many], question, TODAY, drafts)
        self.assertTrue(error and reply["loi"].startswith("so_tien_khong_co_trong_cau"))


class LoopTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.budget = budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "budget.json", cap_usd=3)

    def answerer(self, client):
        return model.Answerer(client, model="claude-sonnet-5-5", effort="medium", budget=self.budget,
                              api=webapi.WebApi(opener=Opener()), link_base="", clock=lambda: NOW)

    def test_bot_loop_attaches_the_draft_to_an_answered_reply_only_on_the_web(self):
        client = FakeClient(tool_use(("tim_khach", {"ten": "khách A"})),
                            tool_use(("phieu_thu_nhap", {"khach": "t1.khach.0", "so_tien": "5000000"})),
                            final("Đã soạn phiếu thu nháp {t2.so_tien_vnd} cho {t2.ten}. Bấm «Mở sổ để ghi», kiểm lại rồi tự bấm Ghi."))
        out = self.answerer(client).answer(ADMIN, QUESTION, link_base="", screens=True)
        self.assertEqual(out.outcome, "answered", out.body)
        self.assertEqual(out.viec, [{"loai": "phieu_thu", "khach_id": 7, "ten": "Khách A", "so_tien_vnd": "5000000", "ngay": None,
                                     "tham_chieu": ""}])
        self.assertIn("5.000.000", out.body)
        self.assertEqual(out.tools, ["tim_khach", "phieu_thu_nhap"])
        self.assertIn("phieu_thu_nhap", [tool["name"] for tool in client.requests[0]["tools"]])
        reply = json.loads(client.requests[2]["messages"][-1]["content"][0]["content"])
        self.assertEqual((reply["ma"], reply["phieu_nhap"], reply["so_tien_vnd"]), ("t2", True, "5000000"))
        self.assertIsNone(ghim.recipe_of(out), "câu có phiếu nháp không ghim được")

        zalo = FakeClient(final("Chưa tra được."))
        self.assertEqual(self.answerer(zalo).answer(ADMIN, "hỏi", link_base="https://web.example").viec, [])
        self.assertNotIn("phieu_thu_nhap", [tool["name"] for tool in zalo.requests[0]["tools"]])

    def test_a_refused_draft_goes_back_to_the_model_and_a_not_sure_answer_has_no_draft(self):
        client = FakeClient(tool_use(("tim_khach", {"ten": "khách A"})),
                            tool_use(("phieu_thu_nhap", {"khach": "t1.khach.0", "so_tien": "7000000"})),
                            tool_use(("phieu_thu_nhap", {"khach": "t1.khach.0", "so_tien": "5000000"})),
                            final("Nợ 1 tỷ."), final("Nợ 2 tỷ."))
        out = self.answerer(client).answer(ADMIN, QUESTION, screens=True)
        error = client.requests[2]["messages"][-1]["content"][0]
        self.assertTrue(error["is_error"])
        self.assertIn("so_tien_khong_co_trong_cau", error["content"])
        self.assertEqual((out.outcome, out.viec), ("not_sure", []))


class HermesTests(unittest.TestCase):
    def test_hermes_session_keeps_the_draft_for_the_answer(self):
        tools.reset_cache()
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        self.assertIn("phieu_thu_nhap", sessions.table())
        ticket = sessions.open(context(), QUESTION)
        refused = sessions.table()["phieu_thu_nhap"][2]({"phien": ticket, "khach": "t1.khach.0", "so_tien": "5000000"})
        self.assertTrue(refused["loi"].startswith("cho_sai"))   # lỗi là kết quả thường, không phải lỗi MCP

        calls = [("tim_khach", {"ten": "khách A"}), ("phieu_thu_nhap", {"khach": "t1.khach.0", "so_tien": "5000000"})]
        fake = FakeHermes(sessions, [(calls, "Đã soạn phiếu thu nháp {t2.so_tien_vnd} cho {t2.ten}, chưa ghi.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=sessions,
                                         budget=budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "b.json", cap_usd=3),
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW, http=fake)
        out = answerer.answer(ADMIN, QUESTION, link_base="", screens=True)
        self.assertEqual((out.outcome, out.tools), ("answered", ["tim_khach", "phieu_thu_nhap"]))
        self.assertEqual([(row["khach_id"], row["so_tien_vnd"]) for row in out.viec], [(7, "5000000")])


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

    def test_web_channel_sends_drafts_only_with_an_answer(self):
        service = self.service(model.Answer("a", "answered", body="a", viec=[DRAFT]),
                               model.Answer(model.NOT_SURE, "not_sure", viec=[DRAFT]))
        first = json.loads(asyncio.run(service.web.ask(web.Ask(REF, LOGIN, QUESTION))))
        self.assertEqual(first["viec"], [DRAFT])
        second = json.loads(asyncio.run(service.web.ask(web.Ask(REF, LOGIN, "câu khác"))))
        self.assertNotIn("viec", second)
        self.assertNotIn("viec", json.loads(web.reply(REF, "answered", "a")))   # không có phiếu thì dòng như cũ

    def test_chat_store_keeps_the_draft_and_the_api_returns_it(self):
        stored = cuoc.turn(ref=REF, question=QUESTION, asked_ms=NOW * 1000, outcome="answered", text="a", drafts=[DRAFT])
        self.assertEqual(stored["viec"], [DRAFT])
        self.assertTrue(cuoc.valid_turn(stored))
        self.assertNotIn("viec", cuoc.turn(ref=REF, question=QUESTION, asked_ms=0, outcome="not_sure", text="a", drafts=[DRAFT]))
        plain = cuoc.turn(ref=REF, question=QUESTION, asked_ms=0, outcome="answered", text="a")
        self.assertNotIn("viec", plain)
        self.assertTrue(cuoc.valid_turn(plain), "lượt cũ không có phiếu vẫn đọc được")
        self.assertFalse(cuoc.valid_turn({**plain, "viec": "phiếu"}))
        self.assertFalse(cuoc.valid_turn({**plain, "viec": [1]}))
        self.assertEqual(v7_hoi_cuoc.clean_turn(stored)["viec"], [DRAFT])
        self.assertNotIn("viec", v7_hoi_cuoc.clean_turn(plain))


BRAIN = {"v": 1, "type": "web_answer", "ref": REF, "outcome": "answered", "text": "Đã soạn phiếu nháp.", "notes": [], "link": None}


class ApiTests(unittest.TestCase):

    def test_api_passes_good_drafts_and_drops_bad_ones_but_keeps_the_answer(self):
        self.assertEqual(v7_hoi.clean_answer({**BRAIN, "viec": [DRAFT]}, REF)["viec"], [DRAFT])
        self.assertNotIn("viec", v7_hoi.clean_answer(BRAIN, REF))
        self.assertNotIn("viec", v7_hoi.clean_answer({**BRAIN, "outcome": "not_sure", "viec": [DRAFT]}, REF))
        bad = [
            {**DRAFT, "loai": "phieu_chi"},
            {**DRAFT, "them": 1},
            {**DRAFT, "khach_id": "7"},
            {**DRAFT, "khach_id": True},
            {**DRAFT, "khach_id": 0},
            {**DRAFT, "khach_id": 2**31},
            {**DRAFT, "ten": " "},
            {**DRAFT, "ten": "x" * 201},
            {**DRAFT, "so_tien_vnd": 5000000},
            {**DRAFT, "so_tien_vnd": "0"},
            {**DRAFT, "so_tien_vnd": "-5000000"},
            {**DRAFT, "so_tien_vnd": "5.000.000"},
            {**DRAFT, "so_tien_vnd": "1000000000001"},
            {**DRAFT, "ngay": "22/11/2026"},
            {**DRAFT, "ngay": "2026-02-30"},
            {**DRAFT, "tham_chieu": None},
            {**DRAFT, "tham_chieu": "x" * 501},
            "phiếu",
        ]
        for item in bad:
            out = v7_hoi.clean_answer({**BRAIN, "viec": [item]}, REF)
            self.assertNotIn("viec", out, item)
            self.assertEqual(out["tra_loi"], BRAIN["text"])
        self.assertNotIn("viec", v7_hoi.clean_answer({**BRAIN, "viec": DRAFT}, REF))

    def test_one_draft_per_book_and_at_most_four_reach_the_page(self):
        drafts = [{**DRAFT, "khach_id": index} for index in (1, 1, 2, 3, 4, 5)]
        self.assertEqual([row["khach_id"] for row in v7_hoi_viec.clean_viec(drafts)], [1, 2, 3])
        self.assertEqual(v7_hoi_viec.clean_viec([{**DRAFT, "ten": "  KHACH AN  "}])[0]["ten"], "KHACH AN")
        self.assertEqual(v7_hoi_viec.clean_viec([{**DRAFT, "ngay": "2026-11-20"}])[0]["ngay"], "2026-11-20")
        self.assertEqual(v7_hoi_viec.clean_viec([{**DRAFT, "so_tien_vnd": "1000000000000"}])[0]["so_tien_vnd"], "1000000000000")
        self.assertIsNone(v7_hoi_viec.clean_viec([]))


if __name__ == "__main__":
    unittest.main()
