"""Tìm không ra tên khách thì số của khách khác không tới được câu trả lời (cong_chon_so.py, 25/12/2026). Đi đúng đường của hai bộ trả lời, dữ liệu giả."""

import json
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from test_zalo_bot_hermes import TOTALS, FakeHermes  # noqa: E402
from test_zalo_bot_model import FakeClient, final, tool_use  # noqa: E402
from test_zalo_bot_tools import ADMIN, DATA, NOW  # noqa: E402
from test_zalo_bot_tools import Opener as Api  # noqa: E402
from zalo_bot import (  # noqa: E402
    budget,
    hermes,
    hermes_tools,
    man_truoc,
    model,
    ten_chua_ra,
    ten_khach,
    tools,
    webapi,
)

ASK = "907 chuoi con no bao nhieu"   # không sổ nào trong DATA có mã 907
SEARCH = ("tim_khach", {"ten": "907 chuoi"})
AGAIN = "Không thấy tên này. Cho biết tên đầy đủ hay mã HTH."
OTHER = ("350000000", "350.000.000", "Khách A", "KHACH A2", "KHACH B")   # số và tên các khách trong DATA
LIST = ("danh_sach_khach", {})
SCREEN = ("dung_man", {"loai": "bang", "tieu_de": "Khách nợ", "nguon": "t1.khach", "cot": [{"truong": "ten", "nhan": "Khách"}, {"truong": "no_vnd", "nhan": "Nợ"}]})
DRAFT = ("phieu_thu_nhap", {"khach": "t1.khach.0", "so_tien": "5000000"})
BUTTON = ("mo_dung_cho", {"cho": ["t1.khach.0"]})
OFFSET = {"id": 1, "date": "2026-11-03", "amount_vnd": "77000", "source_customer_id": 7, "source_name": "Khách A", "target_customer_id": 9,
          "target_name": "KHACH B"}
BOOK = {**DATA["/api/v7/receipt-book?month=2026-11-01"], "voided": [{"pid": 6, "customer_id": 9, "name": "KHACH B", "amount_vnd": "88000",
                                                                     "date": "2026-11-04"}], "offsets": [OFFSET], "undated": []}
BOARD = {**DATA["/api/v7/dashboard"], "todo": {"credit": [{"customer_id": 9, "name": "KHACH B", "credit_vnd": "-99000"}],
                                               "missing_price": [{"customer_id": 8, "name": "KHACH A2", "trips": 2}]}}
# Mọi công cụ đưa số của nhiều khách cùng lúc.
MANY = (("danh_sach_khach", {}), ("danh_sach_khach", {"mat_hang": "sau rieng"}), ("tong_quan", {}), ("bang_thu", {}), ("bang_thu", {"ngay": "2026-11-02"}),
        ("bang_thu", {"tu_ngay": "2026-11-01", "den_ngay": "2026-11-05"}), ("so_cont_khach", {"thang": "2026-10"}),
        ("so_cont_khach", {"ngay": "2026-10-03"}), ("bao_cao_thang", {"thang": "2026-10"}), ("thu_chi", {}), ("viec_can_lam", {}))


class Opener(Api):
    def open(self, request, timeout=None):
        if request.full_url.endswith("/zalo-bot-role"):
            raise urllib.error.HTTPError(request.full_url, 404, "", {}, None)   # quản lý
        return super().open(request, timeout)


class Case(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        patch = mock.patch.dict(DATA, {"/api/v7/receipt-book?month=2026-11-01": BOOK, "/api/v7/dashboard": BOARD})
        patch.start()
        self.addCleanup(patch.stop)

    def answer(self, *script, question=ASK, history=(), pictures=False, screens=False, extra=()):
        """(câu trả lời, tin cuối model được đọc: kết quả công cụ, hay lời trả lại bản nháp)."""
        client = FakeClient(*script)
        spend = budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "budget.json", cap_usd=3)
        answerer = model.Answerer(client, model="claude-opus-5-5", effort="medium", budget=spend, api=webapi.WebApi(opener=Opener()), clock=lambda: NOW)
        out = answerer.answer(ADMIN, question, history, pictures=pictures, screens=screens, extra=extra)
        return out, client.requests[-1]["messages"][-1]["content"]

    def hermes(self, question, *calls, history=()):
        """Các kết quả Hermes nhận được, và phiên."""
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        ctx = tools.Context(webapi.WebApi(opener=Opener()), ADMIN, now=NOW)
        ticket = sessions.open(ctx, question, history=history)
        table = sessions.table()
        return [table[name][2]({**args, "phien": ticket}) for name, args in calls], sessions.get(ticket)


    def both(self, question, *calls, said=AGAIN, history=()):
        """Câu trả lời của hai bộ trả lời trên trang Hỏi đáp, khi model gọi `calls` rồi viết `said` (bị trả lại thì viết `AGAIN`)."""
        yield "claude", self.answer(*(tool_use(call) for call in calls), final(said), final(AGAIN), question=question, history=history, screens=True)[0]
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        spend = budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "budget.json", cap_usd=3)
        answerer = hermes.HermesAnswerer("http://127.0.0.1:1", "k" * 32, sessions=sessions, budget=spend, api=webapi.WebApi(opener=Opener()),
                                         model_name="claude-sonnet-5-5", clock=lambda: NOW, http=FakeHermes(sessions, [(calls, said), ((), AGAIN)], [TOTALS, TOTALS]))
        yield "hermes", answerer.answer(ADMIN, question, history, screens=True)


class HiddenTests(Case):
    def test_no_tool_shows_another_customer_after_a_failed_search(self):
        for name, args in MANY:
            with self.subTest(name=name, args=args):
                (_missed, seen), held = self.hermes(ASK, SEARCH, (name, args))
                self.assertNotIn("loi", seen)
                self.assertFalse([word for word in OTHER if word in json.dumps([seen, held.results], ensure_ascii=False)])

    def test_what_was_read_before_the_failed_search_is_closed_too(self):
        for name, args in MANY:
            with self.subTest(name=name, args=args):
                (_seen, missed), held = self.hermes(ASK, (name, args), SEARCH)
                self.assertFalse([word for word in OTHER if word in json.dumps(held.results, ensure_ascii=False)])
                self.assertIn("t1", json.dumps(missed, ensure_ascii=False))   # model đã đọc t1: phải biết t1 không dùng được nữa
        _seen, held = self.hermes(ASK, ("danh_sach_khach", {}), ("no_khach", {"khach_id": 7}), SEARCH)
        self.assertFalse([word for word in OTHER if word in json.dumps(held.results, ensure_ascii=False)])

    def test_every_way_to_quote_the_closed_amount_is_sent_back(self):
        """Chỗ trống, số gõ tay, dòng máy in, ảnh bảng: bản nháp nào cũng bị trả lại, lượt sau bot hỏi lại."""
        for order in ((SEARCH, ("danh_sach_khach", {})), (("danh_sach_khach", {}), SEARCH)):
            at = f"t{order.index(('danh_sach_khach', {})) + 1}"
            for draft in (f"{{{at}.khach.0.ten}} còn nợ {{{at}.khach.0.no_vnd}}.", "Còn nợ 350.000.000 đ.", f"Còn nợ {{{at}.tong_no_khop_vnd}}.",
                          f"[[ke {at}.khach]] {{ten}}: {{no_vnd}}", f"Các khách nợ:\n[[bang {at}]]"):
                with self.subTest(order=order[0][0], draft=draft):
                    out, _said = self.answer(*(tool_use(call) for call in order), final(draft), final(AGAIN), pictures=True)
                    self.assertEqual((out.outcome, out.body, out.bang), ("answered", AGAIN, None))
                    self.assertFalse([word for word in OTHER if word in out.text])

    def test_a_list_printed_by_the_bot_is_not_read_again_from_the_open_page(self):
        """Dòng máy in chạy lại công cụ, nên danh sách đã bỏ dòng trong một kết quả còn mở một phần (Tổng quan) cũng không in được."""
        for name, out in self.both(ASK, SEARCH, ("tong_quan", {}), said="[[ke t2.khach_no_nhieu_nhat]] {name}: {outstanding_vnd}"):
            with self.subTest(name):
                self.assertEqual((out.outcome, out.body), ("answered", AGAIN))
                self.assertFalse([word for word in OTHER if word in out.text])

    def test_the_sent_back_draft_says_to_ask_which_customer(self):
        for draft in ("Còn nợ {t1.khach.0.no_vnd}.", "Còn nợ 350.000.000 đ."):   # chỗ trống không còn, số không còn nguồn
            _out, sent_back = self.answer(tool_use(LIST), tool_use(SEARCH), final(draft), final(AGAIN))
            self.assertIn("Tìm chưa ra sổ", sent_back)

    def test_an_allowed_amount_is_not_given_to_the_name_that_was_not_found(self):
        """Tổng nợ công ty, hay nợ của khách đã rõ trong cùng câu, là số có thật; gắn nó cho tên tìm chưa ra vẫn là trả lời sai khách."""
        found, debt, lost = ("tim_khach", {"ten": "khach b"}), ("no_khach", {"khach_id": 9}), ("tim_khach", {"ten": "zorbax"})
        for question, calls, said in (
                (ASK, (SEARCH, ("tong_quan", {})), "Sổ 907 chuối còn nợ {t2.tong_no_vnd}."),
                ("zorbax no bao nhieu", (lost, ("tong_quan", {})), "Zorbax còn nợ {t2.tong_no_vnd}."),
                ("zorbax no bao nhieu", (lost, ("tong_quan", {})), "Zorbax:\n- Còn nợ {t2.tong_no_vnd}"),
                ("khach b va zorbax no bao nhieu", (found, debt, lost), "{t2.ten} và Zorbax còn nợ {t2.no_vnd}."),
                ("khach b va 907 no bao nhieu", (found, debt, ("tim_khach", {"ten": "907"})), "Sổ 907 còn nợ {t2.no_vnd}."),
                ("zorbax no bao nhieu", (lost, ("tong_quan", {})), "Zorbax còn nợ '{t2.tong_no_vnd}'."),
                ("zorbax no bao nhieu", (lost, ("tong_quan", {})), "Zorbax:\n- Còn nợ {t2.tong_no_vnd}. Cho biết tên đầy đủ nếu cần xem thêm."),
                ("zorbac no bao nhieu", (lost, ("tong_quan", {})), "Zorbax còn nợ {t2.tong_no_vnd}.")):   # tên model tự sửa
            for name, out in self.both(question, *calls, said=said):
                with self.subTest(name, said=said):
                    self.assertEqual((out.outcome, out.body), ("answered", AGAIN))

    def test_asking_whose_debt_is_the_answer(self):
        """Câu hỏi lại có chữ "nợ" mà không có số nào: là câu đúng, gửi luôn, không bắt model trích một số."""
        for name, out in self.both(ASK, SEARCH, ("tong_quan", {}), said='Không có sổ "907 chuoi". Cần xem nợ của khách nào?'):
            with self.subTest(name):
                self.assertEqual((out.outcome, out.body, out.problems), ("answered", 'Không có sổ "907 chuoi". Cần xem nợ của khách nào?', []))

    def test_no_draft_receipt_for_a_customer_nobody_named(self):
        ask = "ghi phiếu thu 5 triệu cho 907 chuoi"
        for calls in ((SEARCH, ("danh_sach_khach", {})), (("danh_sach_khach", {}), SEARCH)):
            for at in ("t1", "t2"):
                seen, held = self.hermes(ask, *calls, ("phieu_thu_nhap", {"khach": f"{at}.khach.0", "so_tien": "5000000"}))
                self.assertIn("loi", seen[-1])
                self.assertEqual(held.viec, [])

    def test_no_draft_receipt_for_the_owner_of_a_typed_container(self):
        """Dòng số cont người hỏi gõ vẫn đọc được, nhưng tên khách chưa rõ thì chưa soạn phiếu cho chủ cont đó."""
        seen, held = self.hermes("ghi phiếu thu 5 triệu cho 907 chuoi, cont TESU2000201", SEARCH, ("tim_container", {"so": "TESU2000201"}),
                                 ("phieu_thu_nhap", {"khach": "t2.chuyen.0", "so_tien": "5000000"}))
        self.assertEqual((seen[-1]["loi"], held.viec), ("chua_chon_so", []))

    def test_what_was_made_before_the_failed_search_is_not_sent(self):
        for name, out in self.both("ghi phiếu thu 5 triệu cho 907 chuoi", LIST, SCREEN, DRAFT, BUTTON, SEARCH):
            with self.subTest(name):
                self.assertEqual((out.outcome, out.body), ("answered", AGAIN))
                self.assertEqual((out.man, out.screen_args, out.viec, out.mo_them), (None, None, [], []))

    def test_a_sum_made_before_the_failed_search_is_closed(self):
        _seen, held = self.hermes(ASK, LIST, ("tinh", {"phep": "cong", "so": ["350000000", "120500000"]}), SEARCH)
        self.assertNotIn("470500000", json.dumps(held.results))

    def test_a_container_number_the_model_made_up_shows_no_customer(self):
        (_missed, seen), _held = self.hermes(ASK, SEARCH, ("tim_container", {"so": "TESU2000201"}))
        self.assertNotIn("KHACH A2", json.dumps(seen, ensure_ascii=False))

    def test_the_next_question_reads_again_instead_of_reusing_closed_results(self):
        _seen, held = self.hermes(ASK, LIST, SEARCH)
        self.assertIsNone(man_truoc.keep(held.results, None, 0, None, NOW, held.recipe))
        self.assertEqual(man_truoc.keep(held.results, SCREEN[1], 0, None, NOW, held.recipe).results, ())

    def test_a_ready_made_screen_uses_the_closed_list(self):
        seen, held = self.hermes(ASK, SEARCH, ("man_co_san", {"mau": "danh_sach_khach"}))
        self.assertFalse([word for word in OTHER if word in json.dumps([seen, held.results, held.man], ensure_ascii=False)])

    def test_a_personal_name_that_looks_like_a_common_word_is_still_a_name(self):
        """Bỏ dấu thì Tuấn là "tuần", Thắng là "tháng", Nhật là "nhất": vẫn là tên người (phiên review PR 1186). Hỏi một mình hay cạnh khách đã ra."""
        names = ("Tuấn", "tuan", "Thắng", "Nhật", "Tý", "khách Công", "cty Nhật Bảo", "Bảo Thắng", "Công ty Bảo Tuấn", "Đặng Tuấn", "Tống Bảo", "Tuấn SR",
                 "khách Thắng dừa", "anh Bảo", "Hân", "Lâu", "Cang", "9")
        for name in names:
            with self.subTest(name):
                (_missed, seen), held = self.hermes(f"{name} còn nợ bao nhiêu", ("tim_khach", {"ten": name}), LIST)
                self.assertFalse([word for word in OTHER if word in json.dumps([seen, held.results[1:]], ensure_ascii=False)])
                gate = model.BookGate(f"KHACH B và {name} còn nợ bao nhiêu")
                for ten, result in (("KHACH B", {"khach": [{"khach_id": 9, "ten": "KHACH B"}], "can_chon": False}), (name, {"khach": []})):
                    gate.asked_name({"ten": ten}, [])
                    gate.seen("tim_khach", result)
                self.assertTrue(gate.shut)
                self.assertEqual(list(gate.missing([], [])), [name])
        lost = ("tim_khach", {"ten": "Tuấn"})
        for question, calls, said in (("Tuấn còn nợ bao nhiêu", (lost, LIST), "{t2.khach.0.ten} còn nợ {t2.khach.0.no_vnd}."),
                                      ("Tuấn còn nợ bao nhiêu", (lost, ("tong_quan", {})), "Tuấn còn nợ {t2.tong_no_vnd}."),
                                      ("KHACH B và Tuấn còn nợ bao nhiêu", (("tim_khach", {"ten": "KHACH B"}), lost, LIST), "{t3.khach.0.ten} còn nợ {t3.khach.0.no_vnd}."),
                                      ("ghi phiếu thu 5 triệu cho Tuấn", (LIST, DRAFT, BUTTON, lost), AGAIN)):
            for name, out in self.both(question, *calls, said=said):
                with self.subTest(name, question=question, said=said):
                    self.assertEqual((out.outcome, out.body, out.viec, out.mo_them), ("answered", AGAIN, [], []))

    def test_a_name_asked_next_to_a_longer_name_or_a_named_book_is_its_own_name(self):
        """ "Mau Linh va Linh": tìm ra Mau Linh không có nghĩa là đã ra Linh. Tìm Tuấn mà gợi ý có sổ câu hỏi đã nêu cũng vậy."""
        books = {"khach": [{"khach_id": 9, "ten": "MAU LINH"}], "can_chon": False}
        for question, known, name, result in (
                ("mau linh va linh no bao nhieu", books, "linh", {"khach": []}),
                ("khach b va khach b zeta no bao nhieu", {"khach": [{"khach_id": 9, "ten": "KHACH B"}], "can_chon": False}, "khach b zeta", {"khach": []}),
                ("KHACH B và Tuấn nợ bao nhiêu", None, "Tuấn", {"khach": [{"khach_id": 9, "ten": "KHACH B"}, {"khach_id": 7, "ten": "Khách A"}], "can_chon": True})):
            with self.subTest(question=question):
                gate = model.BookGate(question)
                for ten, found in ((question.split(" va ")[0], known), (name, result)):
                    if found is not None:
                        gate.asked_name({"ten": ten}, [])
                        gate.seen("tim_khach", found)
                self.assertTrue(gate.shut)
                self.assertEqual(list(gate.missing([], [])), [name])

    def test_a_question_about_one_customer_is_not_a_list_question(self):
        """ "lần trả gần nhất", "ai phụ trách": có chữ "nhất", "ai" mà vẫn hỏi một khách (phiên review PR 1186)."""
        before = [(ASK, AGAIN)]
        for question, name, history in (("lần trả gần nhất là bao nhiêu", "907 chuoi", before), ("nợ mới nhất bao nhiêu", "907 chuoi", before),
                                        ("mau lin trả lần gần nhất bao nhiêu", "mau linh", ()), ("ai phụ trách mau lin, còn nợ bao nhiêu", "mau linh", ()),
                                        ("907 chuoi lần gần nhất trả bao nhiêu", "970 chuoi", ()), ("khách này trả gần nhất bao nhiêu", "907 chuoi", ()),
                                        ("907 chuoi nợ quá hạn nhiều nhất tháng nào", "907 chuoi", ()), ("lolo ai con no bao nhieu", "KHACH A2", ()),
                                        ("ai phụ trách khach aa, còn nợ bao nhiêu", "Khách A2", ())):   # tên có trong danh sách, nhưng là tên người hỏi gõ gần đúng
            for order in ((("tim_khach", {"ten": name}), LIST), (LIST, ("tim_khach", {"ten": name}))):
                with self.subTest(question=question, first=order[0][0]):
                    seen, held = self.hermes(question, *order, ("bang_thu", {"ngay": "2026-11-02"}), history=history)
                    self.assertFalse([word for word in OTHER if word in json.dumps([seen[-1], held.results[-1]], ensure_ascii=False)])

    def test_a_listed_name_the_asker_almost_typed_is_the_askers_name(self):
        """Câu về nhiều khách mà nêu "mau lin", danh sách có MAU LINH, model tra MAU LINH: đó là tên người hỏi nói, chưa chắc thì đóng."""
        books = [{"id": 7, "name": "MAU LINH", "status": "active", "commodity": "Sầu riêng"}, {"id": 8, "name": "MAU LINH", "status": "active", "commodity": "Dừa"}]
        with mock.patch.dict(DATA, {"/api/v7/customers": {"customers": books}}):
            for question in ("khách nào nợ nhiều hơn mau lin", "ai nợ nhiều hơn maulinh"):
                (_listed, found, again), held = self.hermes(question, LIST, ("tim_khach", {"ten": "MAU LINH"}), LIST)
                self.assertTrue(found["can_chon"])
                self.assertEqual([item["khach_id"] for item in found["khach"]], [7, 8])   # vẫn đưa các sổ để hỏi lại
                self.assertNotIn("350000000", json.dumps([held.results, again]))
            (_listed, _found, again), _held = self.hermes("ai phụ trách zeta, còn nợ bao nhiêu", LIST, ("tim_khach", {"ten": "MAU LINH"}), LIST)
            self.assertNotIn("350000000", json.dumps(again))

    def test_a_later_search_does_not_open_the_list_again(self):
        for later in ("khách nợ nhiều nhất", "top 5", "sầu riêng"):
            seen, held = self.hermes(ASK, SEARCH, ("tim_khach", {"ten": later}), LIST)
            self.assertNotIn("350000000", json.dumps([seen, held.results]))

    def test_a_ready_made_screen_does_not_say_there_is_nobody(self):
        """Danh sách rỗng vì đã đóng không phải là "không khách nào lỡ hẹn", "không khách nào đang nợ"."""
        for name in ("hua_lo_hen", "danh_sach_khach", "khach_no_nhieu_nhat"):
            with self.subTest(name):
                seen, _held = self.hermes("907 chuoi co lo hen khong", SEARCH, ("man_co_san", {"mau": name}))
                self.assertIn("hỏi lại tên đầy đủ", seen[-1]["goi_y"])
                self.assertNotRegex(seen[-1]["goi_y"], "[Kk]hông (có )?khách nào")

    def test_a_list_cut_short_is_not_printed_whole(self):
        """Danh sách chỉ còn dòng của khách đã rõ thì không có gì để bỏ, nhưng `[[ke]]` chạy lại công cụ không giới hạn dòng."""
        calls = (("tim_khach", {"ten": "khach b"}), SEARCH, ("so_cont_khach", {"thang": "2026-10", "toi_da": 1}))
        for name, out in self.both("KHACH B va 907 chuoi thang 10 bao nhieu cont", *calls, said="[[ke t3.khach]] {ten}: {so_cont} cont"):
            with self.subTest(name):
                self.assertFalse([word for word in OTHER if word in out.text], out.text)

    def test_a_sum_made_later_from_an_open_amount_stays(self):
        _seen, held = self.hermes("khach b va 907 no bao nhieu, cong 1000 vao tong no cong ty", SEARCH, ("tong_quan", {}),
                                  ("tinh", {"phep": "cong", "so": ["1234567890", "1234567890"]}))
        self.assertIn("2469135780", json.dumps(held.results))

    def test_a_name_the_model_corrected_by_itself_closes_the_list(self):
        """Người hỏi gõ "khach zeta", model tự tìm "KHACH B": chưa chắc nên danh sách cũng đóng."""
        (_first, found, seen), _held = self.hermes("zeta con no bao nhieu", ("danh_sach_khach", {}), ("tim_khach", {"ten": "KHACH B"}), ("tong_quan", {}))
        self.assertTrue(found["can_chon"])
        self.assertNotIn("Khách A", json.dumps(seen, ensure_ascii=False))


class OpenTests(Case):
    """Câu không nói một khách nào, hay khách đã rõ, thì không mất gì."""

    def test_a_customer_without_a_book_yet_is_hidden_too(self):
        """Báo cáo tháng có dòng khách trên booking chưa khớp sổ nào: có tên mà mã sổ rỗng. Dòng tổng không có mã sổ thì giữ."""
        gate, results, recipe = model.BookGate("zorbax còn nợ bao nhiêu"), [], []
        gate.asked_name({"ten": "zorbax"}, [])
        for name, result in (("tim_khach", {"khach": [], "can_chon": True}),
                             ("bao_cao_thang", {"theo_khach": [{"owner": "KHACH LA", "book_id": None, "booking": 5}], "theo_hang": [{"mat_hang": "Dừa", "so": 3}], "tong": 9})):
            gate.keep(name, {"ten": "zorbax"}, result, results, recipe)
        self.assertNotIn("KHACH LA", json.dumps(results))
        self.assertEqual((results[1]["theo_hang"], results[1]["tong"], results[1]["theo_khach"]), ([{"mat_hang": "Dừa", "so": 3}], 9, []))

    def test_totals_of_the_company_stay(self):
        for calls in ((SEARCH, ("tong_quan", {})), (("tong_quan", {}), SEARCH)):
            at = f"t{calls.index(('tong_quan', {})) + 1}"
            out, _said = self.answer(*(tool_use(call) for call in calls), final(f"Tổng nợ {{{at}.tong_no_vnd}}. {AGAIN}"), question=f"tong no cong ty, va {ASK}")
            self.assertEqual((out.outcome, out.body), ("answered", f"Tổng nợ 1.234.567.890 đ. {AGAIN}"))
        (_missed, seen), _held = self.hermes(ASK, SEARCH, ("thu_chi", {}))
        self.assertIn("Tài xế Tư", json.dumps(seen, ensure_ascii=False))   # khoản của tài xế không phải của sổ khách

    def test_the_known_part_is_answered_next_to_the_name_that_was_not_found(self):
        found, debt, lost = ("tim_khach", {"ten": "khach b"}), ("no_khach", {"khach_id": 9}), ("tim_khach", {"ten": "zorbax"})
        for question, calls, said, body in (
                ("khach b va zorbax no bao nhieu", (found, debt, lost), "{t2.ten} còn nợ {t2.no_vnd}. Không thấy Zorbax, cho biết tên đầy đủ.",
                 "KHACH B còn nợ 0 đ. Không thấy Zorbax, cho biết tên đầy đủ."),
                ("tong no va zorbax", (lost, ("tong_quan", {})), "Không thấy Zorbax.\nTổng nợ {t2.tong_no_vnd}.", "Không thấy Zorbax.\nTổng nợ 1.234.567.890 đ."),
                # tìm "b" chưa chắc rồi tìm đủ tên thì chắc: tên sổ do bot điền không bị coi là tên chưa ra
                ("khach b no bao nhieu", (("tim_khach", {"ten": "khach zeta b"}), found, debt), "{t3.ten} còn nợ {t3.no_vnd}.", "KHACH B còn nợ 0 đ.")):
            for name, out in self.both(question, *calls, said=said):
                with self.subTest(name, said=said):
                    self.assertEqual((out.outcome, out.body), ("answered", body))

    def test_a_piece_of_a_name_already_found_is_not_another_name(self):
        """Tìm ra mã "HTH906" rồi model tìm thêm "hth": vẫn là khách đó (dạng một câu Hermes thật đã lưu, 25/12/2026)."""
        found, piece, debt = ("tim_khach", {"ten": "hth906 dua"}), ("tim_khach", {"ten": "hth"}), ("no_khach", {"khach_id": 9})
        with mock.patch.dict(DATA, {"/api/v7/customers": {"customers": [{"id": 9, "name": "HTH906", "status": "active", "commodity": "Dừa"}]}}):
            for calls, said in (((found, piece, debt, ("tong_quan", {})), "HTH906 còn nợ {t3.no_vnd}, cả công ty {t4.tong_no_vnd}."),
                                ((piece, found, debt), "HTH906 còn nợ {t3.no_vnd}.")):
                for name, out in self.both("hth906 dừa nợ bao nhiêu", *calls, said=said):
                    with self.subTest(name, said=said):
                        self.assertTrue(out.body.startswith("HTH906 còn nợ 0 đ"), out.body)
        gate = model.BookGate("hth906 no bao nhieu")
        rows = {"khach": [{"khach_id": 9, "ten": "HTH906"}], "can_chon": False}
        for ten, result in (("hth906", rows), ("hth", {"khach": []})):
            gate.asked_name({"ten": ten}, [])
            gate.seen("tim_khach", result)
        self.assertFalse(gate.shut)
        gate.asked_name({"ten": "907"}, [])   # tên khác thì vẫn đóng
        gate.seen("tim_khach", {"khach": []})
        self.assertTrue(gate.shut)

    def test_one_code_with_two_goods_where_only_one_is_found(self):
        gate = model.BookGate("907 sau rieng va 907 chuoi no bao nhieu")
        for ten, result in (("907 sau rieng", {"khach": [{"khach_id": 5, "ten": "HTH907"}], "can_chon": False}), ("907 chuoi", {"khach": []})):
            gate.asked_name({"ten": ten}, [])
            gate.seen("tim_khach", result)
        missing = gate.missing([], [])
        self.assertEqual(list(missing), ["907 chuoi"])
        self.assertEqual(ten_chua_ra.check("907 sầu riêng còn nợ 5.000.000 đ. Không thấy 907 chuối.", missing), [])
        self.assertTrue(ten_chua_ra.check("907 sầu riêng còn nợ 5.000.000 đ.", missing))   # không nói gì về sổ kia
        gate = model.BookGate("907 sau rieng va chuoi no bao nhieu")   # mã chỉ gõ một lần
        for ten, result in (("907 sau rieng", {"khach": [{"khach_id": 5, "ten": "HTH907"}], "can_chon": False}), ("907 chuoi", {"khach": []})):
            gate.asked_name({"ten": ten}, [])
            gate.seen("tim_khach", result)
        self.assertEqual((gate.shut, list(gate.missing([], []))), (True, ["907 chuoi"]))

    def test_a_name_that_is_a_container_a_driver_or_a_book_number_was_found(self):
        """Model tìm "TESU2000201", "Tư", "9" như tên khách trước: không ra, nhưng số cont, tài xế, mã sổ đó đã tra được thì trả lời bình thường."""
        gate = model.BookGate("cont TESU2000201, tai xe Tu, so 9 bao nhieu")
        for ten in ("TESU2000201", "Tư", "9"):
            gate.asked_name({"ten": ten}, [])
            gate.seen("tim_khach", {"khach": []})
        self.assertEqual(list(gate.missing([], [])), ["TESU2000201", "Tư", "9"])
        looked = [("tim_container", {"so": "TESU2000201"}), ("doi_xe", {}), ("no_khach", {"khach_id": 9})]
        found = [{"chuyen": [{"container": "TESU2000201", "gia_vnd": "1000"}]}, {"tai_xe": [{"ten": "Tài xế Tư", "luong_vnd": "2000"}]}, {"khach_id": 9, "ten": "KHACH B"}]
        self.assertEqual(gate.missing(found, looked), {})
        self.assertEqual(list(gate.missing(found[:1], [("tim_container", {"so": "TESU2000202"})])), ["TESU2000201", "Tư", "9"])   # cont model tự đặt

    def test_a_search_that_is_not_a_name_closes_nothing(self):
        for question, words in (("tong no sau rieng bao nhieu", "sầu riêng"), ("khach sau rieng duong bo no bao nhieu", "khách sầu riêng đường bộ"),
                                ("sầu riêng bộ nợ bao nhiêu", "sầu riêng bộ"), ("khách nào nợ nhiều nhất", "khách nợ nhiều nhất"), ("cong no hom nay", "công nợ hôm nay")):
            with self.subTest(question=question):
                (found, seen), _held = self.hermes(question, ("tim_khach", {"ten": words}), ("danh_sach_khach", {}))
                self.assertTrue(found["can_chon"])
                self.assertEqual(seen["khach"][0]["no_vnd"], "350000000")

    def test_an_ordinary_word_in_the_answer_is_not_the_unknown_name(self):
        """Tên chưa ra là Thắng, Nhung: chữ "tháng", "những" trong câu nói về khách đã rõ không phải là nhắc tên đó."""
        for name in ("Thắng", "Nhung", "Công", "Bảo"):
            text = f"Trong tháng này, những khoản công nợ của KHACH B còn nợ 5.000.000 đ, đã trả bao nhiêu thì xem sổ. Không thấy {name}."
            self.assertEqual(ten_chua_ra.check(text, {name: ten_khach.own_words(name)}, [{"b"}]), [])
            self.assertTrue(ten_chua_ra.check(f"{name} còn nợ 5.000.000 đ. Không thấy sổ nào khác.", {name: ten_khach.own_words(name)}))

    def test_words_of_the_question_given_as_a_name_close_nothing(self):
        """Model đưa cả cụm hỏi vào `tim_khach` rồi mới lấy danh sách (phiên review PR 1186)."""
        for words in ("khách trễ hạn", "khách quá hạn", "top 5", "top 5 khách nợ", "khách hàng nợ nhiều nhất", "tất cả khách", "khách cần chú ý", "khách chưa trả",
                      "khách nợ quá 3 tháng", "ai nợ nhiều nhất", "dưa hấu", "榴莲", "所有客户", "khach no nhieu nhat", "cac khach tre han", "khách nợ tháng 10/2026",
                      "tuần này", "cong ty", "tổng nợ"):
            with self.subTest(words):
                seen, _held = self.hermes(words, ("tim_khach", {"ten": words}), LIST)
                self.assertEqual(seen[-1]["khach"][0]["no_vnd"], "350000000")

    def test_a_certain_customer_is_not_lost_to_a_similar_unknown_name(self):
        """Tìm chắc sổ 7 rồi tìm một tên lạ gần giống, `tim_khach` gợi ý lại sổ 7: số của sổ 7 vẫn còn."""
        books = [{"id": 7, "name": "PHUONG DUNG", "status": "active", "commodity": "Sầu riêng"}, {"id": 8, "name": "PHUONG DUNG", "status": "active", "commodity": "Dừa"}]
        with mock.patch.dict(DATA, {"/api/v7/customers": {"customers": books}}):
            calls = (("tim_khach", {"ten": "phuong dung sau rieng"}), ("no_khach", {"khach_id": 7}), ("tim_khach", {"ten": "phuong dong"}))
            for name, out in self.both("phuong dung sau rieng va phuong dong no bao nhieu", *calls, said="{t2.ten} nợ {t2.no_vnd}. Không thấy Phuong Dong."):
                with self.subTest(name):
                    self.assertIn("350.000.000 đ. Không thấy Phuong Dong.", out.body)

    def test_a_listed_name_that_sounds_like_the_question_keeps_the_list(self):
        """Tên trong danh sách trùng một mẩu chữ của câu hỏi ("HIEU" trong "nhiều"): người hỏi không gõ tên đó."""
        books = [{"id": ident, "name": "HIEU", "status": "active", "commodity": goods} for ident, goods in ((7, "Sầu riêng"), (8, "Dừa"))]
        with mock.patch.dict(DATA, {"/api/v7/customers": {"customers": books}}):
            (listed, found, _again), held = self.hermes("khách nào nợ nhiều nhất", LIST, ("tim_khach", {"ten": "HIEU"}), ("tong_quan", {}))
            self.assertTrue(found["can_chon"])
            self.assertEqual(held.results[0]["khach"][0]["no_vnd"], listed["khach"][0]["no_vnd"])
        short = [{**book, "name": "HA"} for book in books]
        with mock.patch.dict(DATA, {"/api/v7/customers": {"customers": short}}):   # tên ngắn: "hai" không phải gõ gần đúng "HA"
            _seen, held = self.hermes("các khách nợ nhiều hai tháng nay", LIST, ("tim_khach", {"ten": "HA"}))
            self.assertEqual(held.results[0]["khach"][0]["no_vnd"], "350000000")

    def test_a_list_question_keeps_its_list_when_the_model_looks_a_listed_name_up(self):
        for question in ("ai nợ nhiều nhất", "khách nợ nhiều nhất là khách nào, vì sao", "top 5 khách nợ", "các khách đang nợ", "khách nào trễ hạn", "3 khách nợ nhiều",
                         "khách nợ nhiều", "mấy khách quá hạn", "liệt kê nợ quá hạn", "danh sách công nợ", "tất cả khách nợ", "khách quá hạn", "khách nợ lâu",
                         "nợ nhiều nhất là ai", "谁欠最多", "哪个客户欠最多", "who owes the most"):
            with self.subTest(question=question):
                (_first, found, again), held = self.hermes(question, ("danh_sach_khach", {}), ("tim_khach", {"ten": "Khách A"}), ("tong_quan", {}))
                self.assertTrue(found["can_chon"])   # tên lấy từ danh sách, người hỏi không gõ
                self.assertEqual(held.results[0]["khach"][0]["no_vnd"], "350000000")
                self.assertIn("350000000", json.dumps(again))

    def test_a_list_question_that_also_names_an_unknown_customer_is_closed(self):
        """ "khách nào nợ nhiều hơn 907 chuoi": chưa biết 907 chuoi là ai thì chưa so được."""
        (_missed, seen), _held = self.hermes("khách nào nợ nhiều hơn 907 chuoi", SEARCH, ("danh_sach_khach", {}))
        self.assertNotIn("350000000", json.dumps(seen))

    def test_a_customer_already_found_or_typed_by_number_keeps_its_rows(self):
        found, gone = ("tim_khach", {"ten": "khach b"}), ("tim_khach", {"ten": "907"})
        for question, calls in (("khach b va 907 no bao nhieu", (found, ("no_khach", {"khach_id": 9}), gone)),
                                ("khach b va 907 no bao nhieu", (gone, found, ("no_khach", {"khach_id": 9}))),
                                ("(sổ 9) va 907 no bao nhieu", (("no_khach", {"khach_id": 9}), gone))):
            with self.subTest(question=question, calls=[name for name, _ in calls]):
                seen, held = self.hermes(question, *calls, ("bang_thu", {}))
                debt = next(result for result in held.results if "no_vnd" in result)
                self.assertEqual((debt["khach_id"], debt["no_vnd"]), (9, "0"))
                receipts = seen[-1]
                self.assertEqual([row["amount_vnd"] for row in receipts["phieu_huy"] + receipts["can_tru"]], ["88000", "77000"])   # cấn trừ có sổ 9 ở một bên

    def test_a_code_typed_in_an_earlier_question_can_be_quoted(self):
        """Hỏi "907 chuoi no bao nhieu" rồi hỏi tiếp "con thang truoc": bot nhắc lại "907" không bị coi là số bịa. Không ngoặc kép, hay mã
        người hỏi chưa gõ, thì vẫn bị trả lại."""
        history = [("907 chuoi no bao nhieu", "Chưa rõ sổ nào.")]
        for said, passes in (('Không có sổ nào khớp "907 chuoi".', True), ("Không có sổ nào khớp 907.", False), ('Không có sổ nào khớp "908".', False)):
            for name, out in self.both("con thang truoc", SEARCH, said=said, history=history):
                with self.subTest(name, said=said):
                    self.assertEqual((out.outcome, out.body), ("answered", said if passes else AGAIN))

    def test_a_ready_made_screen_reads_again_once_the_customer_is_known(self):
        """Sổ 9 tra trước khi hỏi tên nên đã đóng; tìm ra chắc sổ 9 rồi thì màn tra lại, không dùng kết quả đã đóng."""
        seen, held = self.hermes("khach b va 907 no bao nhieu", ("no_khach", {"khach_id": 9}), ("tim_khach", {"ten": "907"}), ("tim_khach", {"ten": "khach b"}),
                                 ("man_co_san", {"mau": "tinh_hinh_khach", "khach_id": 9}))
        self.assertNotIn("loi", seen[-1])
        self.assertIsNotNone(held.man)

    def test_the_draft_and_screen_of_a_known_customer_are_still_sent(self):
        screen = ("dung_man", {"loai": "the_so", "tieu_de": "Nợ", "o": [{"cho": "t2.no_vnd", "nhan": "Còn nợ"}]})
        calls = (("tim_khach", {"ten": "khach b"}), ("no_khach", {"khach_id": 9}), screen, DRAFT, BUTTON, ("tim_khach", {"ten": "907"}))
        for name, out in self.both("ghi thu 5 triệu cho khach b, con 907 no bao nhieu", *calls):
            with self.subTest(name):
                self.assertEqual([draft["khach_id"] for draft in out.viec], [9])
                self.assertEqual((out.man is not None, len(out.mo_them)), (True, 1))

    def test_a_container_number_the_asker_typed_still_names_its_customer(self):
        question = "907 chuoi cont TESU2000201 bao nhieu"
        (_missed, seen), _held = self.hermes(question, SEARCH, ("tim_container", {"so": "TESU2000201"}))
        self.assertEqual(seen["chuyen"][0]["tien_chuyen_vnd"], "3300000")

    def test_who_did_what_stays_when_a_staff_name_is_searched_as_a_customer(self):
        (_missed, seen), _held = self.hermes("nhan vien tu dang lam gi", ("tim_khach", {"ten": "tu"}), ("viec_da_lam", {}))
        self.assertIn("Khách A", json.dumps(seen, ensure_ascii=False))


if __name__ == "__main__":
    unittest.main()
