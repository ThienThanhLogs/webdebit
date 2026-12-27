"""Còn một tên khách chưa rõ thì bot chỉ dùng số của khách đã chắc (người dùng chốt 26/12/2026, "Remove both"): câu hỏi có tên một sổ không tự mở
sổ đó, và số tổng của cả công ty cũng đóng. Các ca lấy từ phiên review vòng ba của PR 1186 và máy đọc riêng trên GitHub. Dữ liệu giả."""

import json
import unicodedata
import unittest
from unittest import mock

import test_zalo_bot_giau_so_khach as base
from test_zalo_bot_tools import DATA
from zalo_bot import cong_chon_so, ghim, model, tools

BOOKS = [{"id": 9, "name": "TUAN", "status": "active", "commodity": "Dừa", "transport_mode": "bộ"}, {"id": 7, "name": "HTH907", "status": "active", "commodity": "Sầu riêng"},
         {"id": 8, "name": "BAO", "status": "active", "commodity": "Dừa"}, {"id": 6, "name": "CONG", "status": "active", "commodity": "Dừa"}]
LOST, FOUND, DEBT = ("tim_khach", {"ten": "zorbax"}), ("tim_khach", {"ten": "khach b"}), ("no_khach", {"khach_id": 9})
TOTAL = "1234567890"   # tổng nợ công ty trong DATA
BOTH = "khach b va zorbax no bao nhieu"


def debt(ident):
    return ("no_khach", {"khach_id": ident})


class NameInTheQuestionTest(base.Case):
    """Lần tìm chưa chắc thì sổ không mở chỉ vì câu hỏi có tên nó."""

    def setUp(self):
        super().setUp()
        patch = mock.patch.dict(DATA, {"/api/v7/customers": {"customers": BOOKS}})
        patch.start()
        self.addCleanup(patch.stop)

    def test_a_book_of_other_goods_is_not_opened(self):
        """Chỉ có sổ TUAN dừa mà hỏi "Tuấn chuối": là sổ khác, dù tên TUAN có trong câu hỏi."""
        for question, name, ident in (("Tuấn chuối còn nợ bao nhiêu", "Tuấn chuối", 9), ("Tuấn chuối còn nợ bao nhiêu", "Tuấn", 9), ("hth907 chuoi con no bao nhieu", "hth907 chuoi", 7),
                                      ("Tuấn cảng còn nợ bao nhiêu", "Tuấn cảng", 9), ("ghi phiếu thu 5 triệu cho Tuấn chuối", "Tuấn chuối", 9), ("Tuấn dưa hấu còn nợ bao nhiêu", "Tuấn dưa hấu", 9)):
            with self.subTest(question=question, name=name):
                (found, seen, draft), held = self.hermes(question, ("tim_khach", {"ten": name}), debt(ident), ("phieu_thu_nhap", {"khach": "t1.khach.0", "so_tien": "5000000"}))
                self.assertEqual((found["can_chon"], seen.get("loi"), "loi" in draft, held.viec), (True, "chua_chon_so", True, []))
                self.assertTrue(held.gate.shut)

    def test_a_book_named_like_a_word_of_the_question_is_not_opened(self):
        """BAO nằm trong "bao nhiêu", CONG trong "công nợ": model lấy tên đó ở danh sách thì vẫn là sổ model tự chọn."""
        for question, name, ident in (("zorbax con bao nhieu", "BAO", 8), ("cong no zorbax con khong", "CONG", 6), ("tuan nay zorbax tra chua", "TUAN", 9)):
            with self.subTest(question=question):
                (_list, _lost, _found, seen), held = self.hermes(question, base.LIST, LOST, ("tim_khach", {"ten": name}), debt(ident))
                self.assertEqual(seen.get("loi"), "chua_chon_so")
                self.assertEqual([row for row in held.results if "no_vnd" in row], [])

    def test_the_same_book_opens_when_the_search_is_certain(self):
        for question, name, ident in (("Tuấn dừa còn nợ bao nhiêu", "Tuấn dừa", 9), ("tuan con no bao nhieu", "TUAN", 9), ("907 sau rieng no bao nhieu", "907 sau rieng", 7), ("sổ 9 nợ bao nhiêu", "sổ 9", 9)):
            with self.subTest(question=question):
                (_found, seen), held = self.hermes(question, ("tim_khach", {"ten": name}), debt(ident))
                self.assertEqual((seen.get("loi"), seen.get("khach_id"), held.gate.closed_to(ident)), (None, ident, False))


class CompanyTotalTest(base.Case):
    def test_no_total_of_the_company_while_a_name_is_unclear(self):
        """Trước hay sau lần tìm, công cụ nào không phải của khách đã chắc cũng không còn số tiền nào."""
        for name, args in base.MANY:
            for order in ((LOST, (name, args)), ((name, args), LOST)):
                with self.subTest(name=name, args=args, first=order[0][0]):
                    seen, held = self.hermes("tổng nợ công ty và zorbax nợ bao nhiêu", *order)
                    at = order.index((name, args))
                    self.assertNotIn("loi", seen[at])
                    self.assertIn(cong_chon_so.CLOSED, held.results[at])
                    self.assertFalse(model._has_money_field(held.results[at]), held.results[at])

    def test_a_tool_the_gate_does_not_know_is_closed(self):
        gate, results, recipe = model.BookGate("zorbax còn nợ bao nhiêu"), [], []
        gate.asked_name({"ten": "zorbax"}, [])
        for name, result in (("tim_khach", {"khach": [], "can_chon": True}), ("no_cuoi_thang", {"thang": [{"tong_vnd": TOTAL}]}), ("cong_cu_moi", {"trang": "Mới", "x_vnd": TOTAL}),
                             ("bao_cao_thang", {"theo_khach": [{"owner": "KHACH LA", "book_id": None, "booking": 5}], "tong": 9})):   # khách trên booking chưa khớp sổ nào
            gate.keep(name, {}, result, results, recipe)
        self.assertEqual([sorted(result) for result in results[1:]], [["da_dong"], ["da_dong", "trang"], ["da_dong"]])

    def test_a_result_of_the_certain_customer_stays_without_the_total_of_the_company(self):
        seen, held = self.hermes(BOTH, FOUND, DEBT, LOST, ("bang_thu", {"khach_id": 9, "thang": "2026-11"}))
        self.assertEqual((held.results[1]["khach_id"], held.results[1]["no_vnd"]), (9, "0"))
        self.assertEqual(seen[-1]["khach_id"], 9)
        self.assertIn("phieu_cua_khach", seen[-1])
        self.assertNotIn("tong_thang", seen[-1])   # tiền thu cả công ty trong tháng
        (_lost, _found, day), _held = self.hermes(BOTH, LOST, FOUND, ("bang_thu", {"khach_id": 9, "ngay": "2026-11-02"}))
        self.assertFalse(model._has_money_field(day), "một ngày là của mọi khách, dù có mã sổ trong tham số")

    def test_a_later_certain_search_does_not_open_what_was_closed(self):
        """Một lần tìm chưa ra thì đóng tới hết câu, thà hỏi thừa một lần (như sổ đã đưa ra để hỏi, chốt 25/12/2026); sổ tìm ra chắc thì vẫn trả lời."""
        question = "khach b no bao nhieu, ca cong ty bao nhieu"
        seen, held = self.hermes(question, ("tim_khach", {"ten": "khach zeta b"}), FOUND, DEBT, ("tong_quan", {}))
        self.assertEqual((seen[2].get("khach_id"), cong_chon_so.CLOSED in held.results[-1]), (9, True))
        seen, held = self.hermes(question, FOUND, DEBT, ("tong_quan", {}))
        self.assertIn(TOTAL, json.dumps(seen[-1]))

    def test_the_total_alone_and_the_list_of_debtors_do_not_change(self):
        for question, calls in (("tổng nợ công ty bao nhiêu", (("tong_quan", {}),)), ("khách nào nợ nhiều nhất", (("tong_quan", {}), ("tim_khach", {"ten": "Khách A"}))),
                                ("tổng nợ sầu riêng bao nhiêu", (("tim_khach", {"ten": "sầu riêng"}), ("tong_quan", {})))):
            with self.subTest(question=question):
                _seen, held = self.hermes(question, *calls)
                self.assertIn(TOTAL, json.dumps(held.results))

    def test_the_bot_asks_for_the_name_before_giving_the_total(self):
        for name, out in self.both("zorbax nợ bao nhiêu, và tổng nợ công ty", LOST, ("tong_quan", {}), said="Không thấy Zorbax. Tổng nợ {t2.tong_no_vnd}."):
            with self.subTest(name):
                self.assertEqual((out.outcome, out.body), ("answered", base.AGAIN))
        # Đội xe, tài liệu không phải số của một khách nào: vẫn trả lời.
        seen, _held = self.hermes("nhân viên tu đang làm gì", ("tim_khach", {"ten": "tu"}), ("viec_da_lam", {}))
        self.assertNotIn(cong_chon_so.CLOSED, seen[-1])


class ContainerTest(base.Case):
    """Phiên review vòng bốn, 26/12/2026: ngoại lệ "số cont người hỏi gõ" là đường duy nhất còn đưa được tiền của khách khác. Kết quả lấy từ công cụ thật."""

    PART = "/api/v7/containers/find?q=2000"   # 4 chữ số của tên khách nằm trong số cont của khách khác; "2000" cũng không phải một năm

    def setUp(self):
        super().setUp()
        patch = mock.patch.dict(DATA, {self.PART: {**DATA["/api/v7/containers/find?q=TESU2000201"], "query": "2000"}})
        patch.start()
        self.addCleanup(patch.stop)

    def test_the_trip_of_another_customer_is_not_quoted_for_the_unclear_name(self):
        whole = ("tim_container", {"so": "TESU2000201"})
        cases = [("2000 chuoi con no bao nhieu", "2000 chuoi", ("tim_container", {"so": "2000"}), "2000 còn nợ {t2.chuyen.0.tien_chuyen_vnd}."),
                 ("hth2000 no bao nhieu", "hth2000", ("tim_container", {"so": "2000"}), "Không thấy hth2000. Còn nợ {t2.chuyen.0.tien_chuyen_vnd}.")]
        cases += [("zorbax con no bao nhieu, cont TESU2000201", "zorbax", whole, said) for said in (
            "Zorbax còn nợ: {t2.chuyen.0.tien_chuyen_vnd}.", "Cont TESU2000201 của Zorbax: {t2.chuyen.0.tien_chuyen_vnd}.", "Zorbax (cont TESU2000201): {t2.chuyen.0.tien_chuyen_vnd}.",
            "Khách: Zorbax\nCont: TESU2000201\nTiền: {t2.chuyen.0.tien_chuyen_vnd}", "Zorbax còn nợ: 3.300.000 đ.")]
        for question, name, call, said in cases:
            for who, out in self.both(question, ("tim_khach", {"ten": name}), call, said=said):
                with self.subTest(who, said=said):
                    self.assertEqual((out.outcome, out.body), ("answered", base.AGAIN))

    def test_a_container_question_is_answered_as_before(self):
        whole, said = ("tim_container", {"so": "TESU2000201"}), "Cont TESU2000201 của {t%d.chuyen.0.ten}, {t%d.chuyen.0.tien_chuyen_vnd}."
        for calls, at in (((whole,), 1), ((("tim_khach", {"ten": "khach a2"}), whole), 2)):
            for who, out in self.both("cont TESU2000201 cua khach a2 bao nhieu tien", *calls, said=said % (at, at)):
                with self.subTest(who, calls=calls):
                    self.assertIn("KHACH A2, 3.300.000 đ", out.body)


class FleetTest(base.Case):
    """Phiên review vòng năm, 26/12/2026: tiền của tài xế là số ngoài sổ khách, nên cũng đóng khi còn tên khách chưa rõ. Trước đó tên khách ghép từ hai tài xế, hay trùng một bãi hạ, bị coi
    là đã tra ra. 1.194 câu thật có một câu vừa tra đội xe vừa tìm khách."""

    def test_the_drivers_money_does_not_answer_for_an_unclear_customer(self):
        fleet = {**DATA["/api/v7/doixe?thang=2026-11-01"], "nguoi": [{"id": 3, "ten": "Tài xế Hùng", "vai": "tai_xe", "so_du_vnd": "5000"}, {"id": 5, "ten": "Tài xế Sơn", "vai": "tai_xe", "so_du_vnd": "6000"}]}
        leg = {"id": 1, "ngay": "2026-11-03", "container": "MAUU7654321", "loai": "hang", "noi_lay": "KHO GIA", "noi_ha": "BAI LOLO MAN", "tong_vnd": "420000"}
        one = {"nguoi": {"id": 3, "ten": "Tài xế Tư", "vai": "tai_xe"}, "so_du_vnd": "5000", "chang": [leg], "ung": [], "dot": []}
        everyone, driver = ("doi_xe", {}), ("doi_xe", {"loai": "nguoi", "id": 3, "thang": "2026-11"})
        paths = {f"/api/v7/doixe/so?{query}": one for query in ("loai=nguoi&id=3&thang=2026-11-01", "id=3&loai=nguoi&thang=2026-11-01")}
        with mock.patch.dict(DATA, {"/api/v7/doixe?thang=2026-11-01": fleet, **paths}):
            for question, name, call, cell in (("hùng sơn còn nợ bao nhiêu", "hùng sơn", everyone, "tai_xe.0.so_du_vnd"), ("lolo man con no bao nhieu", "lolo man", driver, "so_du_vnd"),
                                               ("lolo man con no bao nhieu", "lolo man", driver, "chang.0.tong_vnd"), ("zorbax con no bao nhieu", "zorbax", everyone, "cong_no_bang_ke_vnd")):
                search = ("tim_khach", {"ten": name})
                for calls, at in (((search, call), 2), ((call, search), 1)):
                    for said in (f"{name.title()} còn nợ {{t{at}.{cell}}}.", f"{name.title()} ứng {{t{at}.{cell}}}. Cho biết mã HTH."):
                        for who, out in self.both(question, *calls, said=said):
                            with self.subTest(who, said=said):
                                self.assertEqual(out.body, base.AGAIN)

    def test_a_driver_question_is_answered(self):
        for who, out in self.both("tài xế tư ứng bao nhiêu", ("doi_xe", {}), said="Tài xế Tư còn {t1.tai_xe.0.so_du_vnd}."):
            with self.subTest(who):
                self.assertEqual(out.body.splitlines()[0], "Tài xế Tư còn 5.000 đ.")


class TypedBookAnswerTest(base.Case):
    def test_the_book_number_answers_for_the_name_searched_again(self):
        """Bot hỏi "mã 7 hay mã 8", người hỏi đáp "sổ 7", model tìm lại tên cũ: sổ 7 là câu trả lời, kể cả khi tên sổ không ghi mặt hàng."""
        books = [{"id": 7, "name": "HTH907", "status": "active", "commodity": "Chuối"}, {"id": 8, "name": "HTH907 CANG", "status": "active", "commodity": "Chuối"}, {"id": 9, "name": "HTH907 BO", "status": "active", "commodity": "Sầu riêng"}]
        history = (("907 chuối nợ bao nhiêu", "Có 2 sổ: HTH907 (mã 7), HTH907 CANG (mã 8). Bạn hỏi sổ nào?"),)
        with mock.patch.dict(DATA, {"/api/v7/customers": {"customers": books}}):
            for question, book, kept in (("sổ 7", 7, True), ("sổ 9", 9, False)):   # sổ 9 là sầu riêng, chưa phải "907 chuối"
                for who, out in self.both(question, ("tim_khach", {"ten": "907 chuối"}), debt(book), said="{t2.ten} còn nợ {t2.no_vnd}.", history=history):
                    with self.subTest(who, question=question):
                        self.assertEqual(out.body.startswith("HTH907"), kept, out.body)


    def test_a_suggested_book_does_not_answer_for_the_name(self):
        gate = model.BookGate("907 chuối nợ bao nhiêu")
        gate.asked_name({"ten": "907 chuối"}, [])
        gate.seen("tim_khach", {"khach": [{"khach_id": 7, "ten": "907 CHUOI"}, {"khach_id": 8, "ten": "907 CHUOI CANG"}], "can_chon": True})
        self.assertEqual(list(gate.missing([{"khach_id": 7, "ten": "907 CHUOI"}])), ["907 chuối"])


class SaidWithoutAnAmountTest(base.Case):
    def test_an_unclear_customer_is_not_said_to_owe_nothing(self):
        """Kết quả đã đóng nên không còn số nào để soát, nhưng "Zorbax đã trả hết" vẫn là nói về nợ của một khách chưa rõ."""
        for said in ("Zorbax đã trả hết, không còn nợ.", "Zorbax không nợ gì.", "Khách này không quá hạn.", "Zorbax không còn nợ quá hạn.",
                     "Zorbax đã thanh toán đủ, không thấy khoản nào.", "Zorbax trả rồi."):
            for who, out in self.both("zorbax con no khong", base.LIST, LOST, said=said):
                with self.subTest(who, said=said):
                    self.assertEqual(out.body, base.AGAIN)
        for said in ("Không thấy Zorbax. Cho mã HTH để xem công nợ.", "Zorbax có 2 sổ: Zorbax (cảng), Zorbax (bộ). Xem nợ sổ nào?", "Chưa rõ Zorbax là sổ nào.", "Nợ hiện tại\n- Zorbax: không tìm thấy",
                     "Zorbax: chưa rõ. Cần tên đầy đủ để xem nợ.", "Không nhận ra Zorbax, chưa xem được nợ.",
                     "Muốn hỏi sổ KHACH B phải không? Nếu đúng thì xem khách đã trả nợ chưa.", "Tên này gần giống KHACH B. Đúng thì xem nợ.", "Có phải sổ KHACH B? Đúng thì xem nợ.",
                     "Xác nhận sổ KHACH B thì xem nợ."):
            for who, out in self.both("zorbax con no khong", LOST, said=said):
                with self.subTest(who, said=said):
                    self.assertEqual(out.body, said)


class OneCodeTwoGoodsTest(base.Case):
    def test_the_book_that_was_found_does_not_answer_for_the_other_goods(self):
        """Chỉ có sổ 907 sầu riêng: đã tra nợ sổ đó thì "907 chuối" vẫn là tên chưa ra, dù cùng mã."""
        found, lost = ("tim_khach", {"ten": "907 sầu riêng"}), ("tim_khach", {"ten": "907 chuối"})
        with mock.patch.dict(DATA, {"/api/v7/customers": {"customers": [{"id": 9, "name": "HTH907 SAU RIENG", "status": "active", "commodity": "Sầu riêng"}]}}):
            for said, body in (("HTH907 SAU RIENG còn nợ {t3.no_vnd}, HTH907 chuối còn nợ {t3.no_vnd}.", base.AGAIN), ("HTH907 SAU RIENG còn nợ {t3.no_vnd}.", base.AGAIN),
                               ("HTH907 SAU RIENG còn nợ {t3.no_vnd}. Không thấy HTH907 chuối.", "HTH907 SAU RIENG còn nợ 0 đ. Không thấy HTH907 chuối.")):
                for who, out in self.both("907 sầu riêng và 907 chuối nợ bao nhiêu", found, lost, DEBT, said=said):
                    with self.subTest(who, said=said):
                        self.assertEqual(out.body, body)


class OrderTest(base.Case):
    """Cùng hai lần tìm, đảo thứ tự, thì kết quả như nhau."""

    def test_a_book_opened_by_a_piece_of_the_name_closes_when_the_whole_name_is_not_found(self):
        piece, whole, draft = ("tim_khach", {"ten": "khach b"}), ("tim_khach", {"ten": "khach b zorbax"}), ("phieu_thu_nhap", {"so_tien": "5000000"})
        for calls in ((piece, DEBT, (draft[0], {**draft[1], "khach": "t1.khach.0"}), whole), (whole, piece, DEBT, (draft[0], {**draft[1], "khach": "t2.khach.0"})),
                      (piece, whole, (draft[0], {**draft[1], "khach": "t1.khach.0"}))):
            for who, out in self.both("ghi thu 5 triệu cho khach b zorbax", *calls, said="Đã soạn phiếu thu."):
                with self.subTest(who, first=calls[0][1]["ten"]):
                    self.assertEqual(out.viec, [])

    def test_the_model_is_told_that_the_draft_was_not_made(self):
        (_piece, _whole, draft), held = self.hermes("ghi thu 5 triệu cho khach b zorbax alpha omega", ("tim_khach", {"ten": "khach b"}), ("tim_khach", {"ten": "khach b zorbax alpha omega"}),
                                                    ("phieu_thu_nhap", {"khach": "t1.khach.0", "so_tien": "5000000"}))
        self.assertEqual((draft.get("loi"), held.viec), ("chua_chon_so", []))


class TypedBookTest(unittest.TestCase):
    def test_only_a_book_number_opens_a_book(self):
        for question, opens in (("sổ 7 nợ bao nhiêu", True), ("so 7 no bao nhieu", True), ("SỔ MÃ 7 nợ", True), (unicodedata.normalize("NFD", "sổ 7 nợ"), True), ("sổ mã 7", True), ("phiếu số 7 của zorbax", False), ("sổ 71 nợ", False),
                                ("zorbax số 7", False)):
            with self.subTest(question):
                gate = model.BookGate(question)
                gate.seen("tim_khach", {"khach": []})
                self.assertEqual(gate.blocks("no_khach", {"khach_id": 7}), not opens)


class ScreenTest(base.Case):
    """Máy đọc riêng trên GitHub, 25/12/2026: dòng còn lại dồn lên vị trí 0 nên màn trỏ vị trí 0 hiện số của khách khác."""

    ROW = ("dung_man", {"loai": "the_so", "tieu_de": "Khách B", "o": [{"cho": "t3.phieu_huy.0.amount_vnd", "nhan": "Khách B trả"}]})
    TOP = ("dung_man", {"loai": "the_so", "tieu_de": "Nợ nhiều nhất", "o": [{"cho": "t1.khach_no_nhieu_nhat.0.outstanding_vnd", "nhan": "Nợ nhiều nhất"}]})

    def test_no_screen_is_made_or_pinned_from_a_list_of_many_customers(self):
        for name, out in self.both("hôm nay khách b và zorbax trả bao nhiêu", FOUND, LOST, ("bang_thu", {}), self.ROW):
            with self.subTest(name):
                self.assertEqual((out.outcome, out.man), ("answered", None))
                self.assertIsNone(ghim.recipe_of(out))

    def test_a_screen_made_before_the_search_is_not_filled_with_another_row(self):
        rows = [{"customer_id": 7, "name": "Khách A", "outstanding_vnd": "350000000"}, {"customer_id": 9, "name": "KHACH B", "outstanding_vnd": "5000000"}]
        gate, results, recipe = model.BookGate("khách nào nợ nhiều nhất, so với khách b và zorbax"), [], []
        gate.keep("tong_quan", {}, {"khach_no_nhieu_nhat": rows}, results, recipe)
        for ten, found in (("khach b", {"khach": [{"khach_id": 9, "ten": "KHACH B"}], "can_chon": False}), ("zorbax", {"khach": [], "can_chon": True})):
            gate.asked_name({"ten": ten}, [])
            gate.keep("tim_khach", {"ten": ten}, found, results, recipe)
        self.assertEqual(model.still_open(gate, results, {"tieu_de": "Nợ nhiều nhất"}, self.TOP[1], [], [])[:2], (None, None))
        self.assertNotIn("outstanding_vnd", json.dumps(results))

    def test_a_screen_does_not_put_the_unclear_name_on_the_certain_customers_amount(self):
        for title, label in (("Zorbax", "Còn nợ"), ("Công nợ", "Nợ của Zorbax")):
            screen = ("dung_man", {"loai": "the_so", "tieu_de": title, "o": [{"cho": "t2.no_vnd", "nhan": label}]})
            for name, out in self.both(BOTH, FOUND, DEBT, screen, LOST):
                with self.subTest(name, title=title):
                    self.assertIsNone(out.man)

    def test_one_code_with_two_goods_on_a_screen(self):
        gate, results, recipe = model.BookGate("907 sầu riêng và 907 chuối nợ bao nhiêu"), [], []
        for ten, found in (("907 sầu riêng", {"khach": [{"khach_id": 5, "ten": "HTH907 SAU RIENG"}], "can_chon": False}), ("907 chuối", {"khach": [], "can_chon": True})):
            gate.asked_name({"ten": ten}, [])
            gate.keep("tim_khach", {"ten": ten}, found, results, recipe)
        gate.keep("no_khach", {"khach_id": 5}, {"khach_id": 5, "ten": "HTH907 SAU RIENG", "no_vnd": "5000000"}, results, recipe)
        for title, kept in (("907 sầu riêng", True), ("907 chuối", False)):
            made = ("dung_man", {"loai": "the_so", "tieu_de": title, "o": [{"cho": "t3.no_vnd", "nhan": "Còn nợ"}]})
            with self.subTest(title):
                self.assertEqual(model.still_open(gate, results, {"tieu_de": title}, made[1], [], [])[0] is not None, kept)

    def test_a_screen_of_the_certain_customer_can_still_be_pinned(self):
        screen = ("dung_man", {"loai": "the_so", "tieu_de": "Nợ", "o": [{"cho": "t2.no_vnd", "nhan": "Còn nợ"}]})
        for name, out in self.both(BOTH, FOUND, DEBT, screen, LOST):
            with self.subTest(name):
                self.assertIsNotNone(out.man)
                recipe = ghim.recipe_of(out)
                self.assertEqual((recipe.calls[1], recipe.screen_args), (DEBT, screen[1]))


class ToolListTest(unittest.TestCase):
    def test_every_tool_that_stays_open_carries_no_money_of_a_customer(self):
        """Công cụ mới mặc định đóng; chỉ các công cụ này được giữ khi còn tên chưa rõ. Thêm vào đây thì phải xem nó có tiền của khách không."""
        names = {tool.name for tool in tools.TOOLS}
        self.assertEqual(cong_chon_so.OPEN & names, {"tim_khach", "viec_da_lam", "lan_cuoi_noi_chuyen", "khoang_thoi_gian", "tra_tai_lieu", "loai_phu_phi", "may_chay",
                                                     "nhat_ky_web", "viec_web", "nguoi_dung_web"})


if __name__ == "__main__":
    unittest.main()
