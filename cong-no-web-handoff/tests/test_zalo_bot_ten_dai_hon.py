"""Người hỏi gõ thêm chữ mà sổ gần giống không có: là khách khác (phiên review PR 1186, vòng 2). Và các câu về nhiều khách không bị đóng oan. Dữ liệu giả."""

import json
import unittest
from unittest import mock

import test_zalo_bot_giau_so_khach as base
from test_zalo_bot_tools import DATA
from zalo_bot import chon_so, cong_chon_so, ten_bo_sot, ten_khach, tools

BOOKS = [{"id": 9, "name": "TUAN", "status": "active", "commodity": "Dừa"}, {"id": 7, "name": "Khách A", "status": "active", "commodity": "Sầu riêng"},
         {"id": 6, "name": "HIEU", "status": "active", "commodity": "Dừa"}]
DEBT = ("no_khach", {"khach_id": 9})


class Books(base.Case):
    def setUp(self):
        super().setUp()
        patch = mock.patch.dict(DATA, {"/api/v7/customers": {"customers": BOOKS}})
        patch.start()
        self.addCleanup(patch.stop)


class LongerNameTest(Books):
    def test_the_book_of_a_shorter_name_is_not_opened(self):
        for question, name in (("Tuấn Kiệt còn nợ bao nhiêu", "Tuấn Kiệt"), ("tuan kiet con no bao nhieu", "tuan kiet"), ("kiet tuan con no bao nhieu", "KIET TUAN"),
                               ("ghi phiếu thu 5 triệu cho Tuấn Kiệt", "Tuấn Kiệt")):
            with self.subTest(question=question):
                (found, debt, listed), held = self.hermes(question, ("tim_khach", {"ten": name}), DEBT, base.LIST)
                self.assertEqual(([row["khach_id"] for row in found["khach"]], found["can_chon"]), ([9], True))
                self.assertEqual(debt.get("loi"), "chua_chon_so")
                self.assertNotIn("350000000", json.dumps([listed, held.results]))
                self.assertTrue(held.gate.closed_to(9))   # phiếu nháp, màn, nút mở của sổ đó cũng không

    def test_only_a_certain_search_opens_the_book(self):
        """Model tự thêm chữ, hay đưa cả cách xưng hô, thì bot hỏi lại; tìm đúng tên thì sổ mở. Câu trả lời không phải nói "không thấy Tuấn Kiệt"."""
        for question, wrong in (("Tuấn còn nợ bao nhiêu", "Tuấn Kiệt"), ("anh Tuấn còn nợ bao nhiêu", "anh Tuấn")):
            (_found, debt), held = self.hermes(question, ("tim_khach", {"ten": wrong}), DEBT)
            self.assertEqual((debt.get("loi"), held.gate.shut), ("chua_chon_so", True))
            (_found, debt), held = self.hermes(question, ("tim_khach", {"ten": "Tuấn"}), DEBT)
            self.assertEqual((debt.get("khach_id"), held.gate.shut), (9, False))
            held.gate.asked_name({"ten": wrong}, BOOKS)
            held.gate.seen("tim_khach", {"khach": []})
            self.assertEqual((held.gate.shut, held.gate.missing(held.results)), (False, {}))

    def test_a_name_searched_together_with_a_chosen_book_is_still_missing(self):
        """Lần tìm gộp hai khách ra sổ người hỏi đã nêu mã: khách kia vẫn chưa ra."""
        (found, debt), held = self.hermes("sổ 9 và Zorbax nợ bao nhiêu", ("tim_khach", {"ten": "Tuan Zorbax"}), DEBT)
        self.assertEqual(([row["khach_id"] for row in found["khach"]], debt.get("loi")), ([9], None))
        self.assertEqual(held.gate.missing(held.results), {"Tuan Zorbax": {"zorbax"}})
        for text, problems in (("TUAN còn nợ 350.000.000 đ, không thấy Zorbax.", 0), ("TUAN còn nợ 350.000.000 đ.", 1), ("Không thấy sổ này. Zorbax: 350.000.000 đ.", 1)):
            self.assertEqual(len(held.gate.unfound(text, held.results, held.recipe)), problems, text)

    def test_a_longer_name_after_the_shorter_one_was_found_is_another_customer(self):
        for second in ("Tuấn Kiệt", "TUAN KIET dừa"):
            with self.subTest(second=second):
                (_first, _second, listed), held = self.hermes("Tuấn Kiệt còn nợ bao nhiêu", ("tim_khach", {"ten": "Tuấn"}), ("tim_khach", {"ten": second}), base.LIST)
                self.assertNotIn("350000000", json.dumps([listed, held.results]))
                self.assertEqual({frozenset(ten_khach.own_words(name)) for name in held.gate.missing(held.results)}, {frozenset({"tuan", "kiet"})})
                self.assertEqual(held.gate.unfound("Không thấy sổ nào tên Tuấn Kiệt.", held.results, held.recipe), [])
                self.assertEqual(len(held.gate.unfound("Tuấn Kiệt còn nợ 350.000.000 đ.", held.results, held.recipe)) > 0, True)
        (_first, _second, listed), _held = self.hermes("tuan con no bao nhieu", ("tim_khach", {"ten": "tuan"}), ("tim_khach", {"ten": "zeta tuan"}), base.LIST)
        self.assertIn("350000000", json.dumps(listed))   # "zeta" do model thêm

    def test_only_a_word_of_the_name_itself_makes_another_customer(self):
        """Cách xưng hô, mặt hàng, lời hỏi, hay viết liền viết rời thì vẫn là khách đó."""
        for name, known, question in (("anh Tuấn", "TUAN", "anh Tuấn nợ bao nhiêu"), ("chu tuan", "TUAN", "chu tuan no bao nhieu"), ("cô Tuấn", "TUAN", "cô Tuấn nợ bao nhiêu"),
                                      ("Tuấn dừa", "TUAN", "Tuấn dừa nợ bao nhiêu"), ("Tuấn tháng 11", "TUAN", "Tuấn tháng 11 nợ bao nhiêu"), ("Tuấn", "TUAN KIET", "Tuấn nợ bao nhiêu"),
                                      ("MAULINH", "MAU LINH", "mau linh nợ bao nhiêu"), ("MAU LINH", "MAULINH", "maulinh nợ bao nhiêu"), ("907", "HTH907", "907 nợ bao nhiêu")):
            self.assertFalse(ten_khach.typed_extra(name, known, question), (name, question))
        for name, known, question in (("Tuấn Anh", "TUAN", "Tuấn Anh nợ bao nhiêu"), ("Chu Tuấn", "TUAN", "Chu Tuấn còn nợ bao nhiêu"), ("tuankiet", "TUAN", "tuankiet no bao nhieu"),
                                      ("tuan kiet", "TUAN", "tuankiet no bao nhieu"), ("Tuấn Kiêt", "TUAN", "Tuấn Kiệt nợ nhiêu"), ("Tuấn K", "TUAN", "Tuấn K nợ bao nhiêu"),
                                      ("Tuấn 907", "TUAN", "Tuấn 907 nợ bao nhiêu"), ("泛星二", "泛星", "泛星二欠多少")):
            self.assertTrue(ten_khach.typed_extra(name, known, question), (name, question))

    def test_a_name_made_of_question_words_was_not_typed(self):
        """CONG là chữ của "công nợ", BAO là chữ của "bao nhiêu"."""
        for name, question, history in (("CONG", "công nợ khách zorbax", ()), ("BAO", "zorbax con bao nhieu", ()), ("BAO CONG", "cong no zorbax bao nhieu", ()), ("CONG", "cong no congminh", ()),
                                        ("CONG", "đúng rồi", (("công nợ zorbax", "Chưa thấy sổ nào tên này."),))):
            self.assertFalse(self.heard(name, question, history), (name, question))
        for name, question, history in (("CONG", "khách Công còn nợ bao nhiêu", ()), ("BẢO", "bảo còn nợ bao nhiêu", ()), ("BAO CONG", "baocong no bao nhieu", ()), ("BAOCONG", "bao cong no nhieu khong", ()),
                                        ("CONG", "đúng rồi", (("khách Công trả chưa", "Bạn hỏi sổ nào?"),)), ("HTH907", "907 no bao nhieu", ()), ("泛星", "请问泛星还欠多少", ())):
            self.assertTrue(self.heard(name, question, history), (name, question))

    def heard(self, name, question, history):
        return cong_chon_so.BookGate(question, history).asked_name({"ten": name}, BOOKS).get(tools.GUESSED) is None

    def test_a_short_name_inside_another_word_was_not_typed(self):
        """HIEU không nằm trong "bao nhiêu", HA không nằm trong "khách hàng"."""
        for name, question in (("HIEU", "công nợ khách zorbax còn bao nhiêu"), ("HIEU", "zorbax no nhieu khong"), ("HA", "khach hang zorbax tra chua"), ("Nhi", "zorbax nợ nhiều không")):
            self.assertFalse(chon_so.typed(name, question), (name, question))
        for name, question in (("HIEU", "hiếu còn nợ bao nhiêu"), ("MAU LINH", "maulinh no bao nhieu"), ("MAULINH", "mau linh no bao nhieu"), ("KK - DỪA", "kk dua no bao nhieu"),
                               ("HTH907", "907 no bao nhieu"), ("泛星", "泛星欠多少")):
            self.assertTrue(chon_so.typed(name, question), (name, question))
        (_listed, found, debt), held = self.hermes("công nợ khách zorbax còn bao nhiêu", base.LIST, ("tim_khach", {"ten": "HIEU"}), ("no_khach", {"khach_id": 6}))
        self.assertEqual((found["can_chon"], debt.get("loi"), held.gate.shut), (True, "chua_chon_so", True))


class DroppedWordTest(Books):
    """Model chỉ tìm một phần tên người hỏi gõ, sổ gần giống ra "chắc": phải tìm đủ tên rồi hỏi lại (27/12/2026)."""

    def test_the_book_of_half_the_name_is_not_opened(self):
        for question, given in (("Tuấn Kiệt còn nợ bao nhiêu", "Tuấn"), ("tuan kiet con no bao nhieu", "tuan"), ("TUẤN KIỆT NỢ BAO NHIÊU", "TUẤN"), ("Kiệt Tuấn còn nợ bao nhiêu", "Tuấn"),
                                ("Tuấn Anh nợ bao nhiêu", "Tuấn"), ("nợ của Tuấn Kiệt thế nào", "Tuấn"), ("Tuấn Kiệt", "Tuấn"), ("Tuấn Minh Kiệt còn nợ bao nhiêu", "Tuấn"),
                                ("ghi phiếu thu 5 triệu cho Tuấn Kiệt", "Tuấn"), ("so sánh Tuấn Kiệt và Hiếu", "Tuấn"), ("Tuấn Nhân còn nợ bao nhiêu", "Tuấn")):
            with self.subTest(question=question):
                (found, debt, listed), held = self.hermes(question, ("tim_khach", {"ten": given}), DEBT, base.LIST)
                self.assertEqual((found["can_chon"], debt.get("loi"), held.gate.closed_to(9)), (True, "chua_chon_so", True))
                self.assertNotIn("350000000", json.dumps([listed, held.results]))

    def test_a_middle_name_or_a_name_like_a_common_word_is_still_a_name(self):
        """Phiên review PR 1203: "Minh" không phải "mình", chữ nằm giữa tên và mặt hàng, "Anh" đứng sau tên."""
        for question, given in (("Minh Tuấn còn nợ bao nhiêu", "Tuấn"), ("minh tuấn còn nợ bao nhiêu", "tuấn"), ("minh tuan con no bao nhieu", "tuan"), ("MINH TUẤN NỢ BAO NHIÊU", "TUẤN"),
                                ("nợ của Minh Tuấn", "Tuấn"), ("Quy Tuấn còn nợ bao nhiêu", "Tuấn"), ("Tuấn Kiệt dừa còn nợ bao nhiêu", "Tuấn dừa"), ("tuan kiet dua no bao nhieu", "tuan dua"),
                                ("Tuấn Kiệt còn nợ bao nhiêu", "Tuấn dừa"), ("TUẤN ANH NỢ BAO NHIÊU", "TUẤN"), ("Tuấn anh còn nợ bao nhiêu", "Tuấn"), ("tuan anh con no bao nhieu", "tuan"),
                                ("Tuấn Anh dừa nợ bao nhiêu", "Tuấn dừa"), ("kiệt tuấn trả chưa", "tuấn"), ("TUẤN PHÁT TRẢ CHƯA", "TUẤN"),
                                ("ghi phiếu thu 5 triệu cho tuấn kiệt", "tuấn"), ("so sánh tuấn kiệt và hiếu", "tuấn"), ("tuấn minh kiệt, hiếu nợ bao nhiêu", "tuấn")):
            with self.subTest(question=question, given=given):
                (found, debt, listed), held = self.hermes(question, ("tim_khach", {"ten": given}), DEBT, base.LIST)
                self.assertEqual((found["can_chon"], debt.get("loi"), held.gate.closed_to(9)), (True, "chua_chon_so", True))
                self.assertNotIn("350000000", json.dumps([listed, held.results]))

    def test_two_customers_joined_by_a_sign_are_two_names(self):
        for question in ("Tuấn/Hiếu nợ bao nhiêu", "Tuấn & Hiếu nợ bao nhiêu", "Tuấn + Hiếu nợ bao nhiêu", "tuan/hieu no bao nhieu"):
            with self.subTest(question=question):
                (_one, _two, debt), held = self.hermes(question, ("tim_khach", {"ten": "Tuấn"}), ("tim_khach", {"ten": "Hiếu"}), DEBT)
                self.assertEqual((debt.get("khach_id"), held.gate.closed_to(6), held.gate.shut), (9, False, False))

    def test_a_name_spelled_like_a_word_of_the_question_is_found_where_it_is_a_name(self):
        """Phiên review PR 1203, vòng 3: chữ của tên có thêm một chỗ khác trong câu mà ở đó chỉ là lời hỏi ("Bảo" và "bao nhiêu")."""
        for question, given, whole in (
                ("Bảo Ngọc còn nợ bao nhiêu", "Bảo", "bảo ngọc"), ("bao ngoc con no bao nhieu", "bao", "bao ngoc"), ("Gia Bảo nợ bao nhiêu", "Bảo", "gia bảo"), ("Bảo Ngọc còn nợ bao nhiêu", "bao", "bảo ngọc"),
                ("Hoài Nam nợ năm ngoái bao nhiêu", "Nam", "hoài nam"), ("Thu Hà đã thu chưa", "Thu", "thu hà"), ("Thành Công công nợ bao nhiêu", "Công", "thành công"), ("Công nợ Thành Công", "Công", "thành công"),
                ("Công Minh còn công nợ bao nhiêu", "Công", "công minh"), ("Kim Chi chi bao nhiêu", "Chi", "kim chi"), ("quốc bảo trả chưa", "quốc", "quốc bảo"), ("bảo ngọc báo nợ chưa", "bảo", "bảo ngọc"), ("báo giúp bảo ngọc nợ bao nhiêu", "bảo", "bảo ngọc"), ("HÒA BÌNH NỢ BAO NHIÊU", "BÌNH", "hòa bình"), ("kim chi chi bao nhieu", "chi", "kim chi"),
                ("dạ Tuấn Kiệt nợ bao nhiêu", "Tuấn", "tuấn kiệt"), ("ok tuan kiet", "tuan", "tuan kiet"), ("thu ha no bao nhieu", "thu", "thu ha"), ("Vang Tuấn nợ bao nhiêu", "Tuấn", "vang tuấn"), ("Dung Tuấn nợ bao nhiêu", "Tuấn", "dung tuấn"), ("dung tuan no bao nhieu", "tuan", "dung tuan"), ("hien tuan no bao nhieu", "tuan", "hien tuan"), ("Hiền Tuấn nợ bao nhiêu", "Tuấn", "hiền tuấn"),
                ("Tuần này Tuấn Kiệt trả chưa", "Tuấn", "tuấn kiệt"), ("tuan nay tuan kiet tra chua", "tuan", "tuan kiet"), ("Năm nay Nam Phát nợ bao nhiêu", "Nam", "nam phát")):
            with self.subTest(question=question, given=given):
                self.assertEqual(ten_bo_sot.restore(question, given), whole)

    def test_the_same_name_searched_twice_is_one_unknown_customer(self):
        """Tìm "Tuấn" (tìm đủ thành "tuấn kiệt") rồi "Tuấn Kiệt": bot nói chưa thấy một tên, không phải hai."""
        _replies, held = self.hermes("Tuấn Kiệt nợ bao nhiêu", ("tim_khach", {"ten": "Tuấn"}), ("tim_khach", {"ten": "Tuấn Kiệt"}))
        self.assertEqual(held.gate.lost, ["tuấn kiệt"])

    def test_a_name_that_also_stands_alone_is_searched_as_typed(self):
        """ "Tuấn Kiệt và Tuấn" là hai khách: tìm "Tuấn" thì đúng là Tuấn."""
        for question, given, wanted in (("Tuấn Kiệt và Tuấn nợ bao nhiêu", "Tuấn", "Tuấn"), ("mau linh va linh no bao nhieu", "linh", "linh"), ("Tuấn Kiệt nợ bao nhiêu", "Tuấn", "tuấn kiệt")):
            self.assertEqual(ten_bo_sot.restore(question, given), wanted, question)

    def test_words_of_the_question_next_to_a_name_are_not_its_name(self):
        """Câu thật hay hỏi (dạng câu lấy từ nhật ký bot, tên giả): sổ vẫn mở ngay, không hỏi thừa."""
        for question in ("dạ Tuấn nợ bao nhiêu", "ừ Tuấn", "ok Tuấn", "vâng Tuấn", "đúng Tuấn đó", "Tuấn nữa", "da tuan no bao nhieu", "dạ vâng Tuấn trả chưa", "thế Tuấn thì sao", "alo Tuấn nợ bao nhiêu", "à Tuấn cơ", "Tuấn ck chưa", "Tuấn nợ bn", "Tuấn nợ nhiu", "Tuấn hiện nợ bao nhiêu", "Tuấn vừa trả chưa", "Tuấn mới trả bao nhiêu", "VAT Tuấn tháng này", "cấn trừ Tuấn chưa",
                         "Tuấn còn nợ bao nhiêu", "anh Tuấn còn nợ bao nhiêu", "Anh Tuấn nợ bao nhiêu", "chị Tuấn trả chưa", "Tuổi nợ của Tuấn thế nào", "So sánh Tuấn và Hiếu", "Vì sao nợ của Tuấn thay đổi trong tháng 11",
                         "tình hình nợ của Tuấn thế nào", "Tuấn dừa nợ bao nhiêu", "Tuấn, Hiếu nợ bao nhiêu", "Tuấn hứa trả khi nào", "Tuấn có mấy chuyến tháng này", "bảng giá Tuấn", "Mở sổ Tuấn", "Xem Tuấn", "Nợ Tuấn",
                         "Khách Tuấn đang làm ăn ra sao", "gửi debit note Tuấn", "Kiểm tra Tuấn giúp mình", "Tuấn nợ nhiều nhất phải không", "xem giúp mình Tuấn", "xem giup minh tuan no bao nhieu", "cho mình hỏi Tuấn nợ bao nhiêu", "Tuấn the nao", "a Tuấn nợ bao nhiêu", "A Tuấn nợ bao nhiêu", "c Tuấn trả chưa", "nợ a Tuấn", "a tuan no bao nhieu", "Tuấn thanh toán chưa", "Tuấn chuyển khoản chưa", "Tuấn đóng tiền chưa", "Tuấn thiếu bao nhiêu", "check Tuấn", "lịch sử Tuấn", "đối chiếu Tuấn", "tuan chuyen khoan chua", "tuan thanh toan chua", "lần cuối Tuấn trả bao nhiêu", "Tuấn cập nhật chưa", "nay Tuấn trả chưa", "Tuấn nợ bao nhiêu roi", "Tuấn khong tra ha", "dừa của Tuấn nợ bao nhiêu", "tuan dua 100 no bao nhieu", "tuan T 2026 no dau ky bao nhieu", "tuấn nợ nhiêu z"):
            with self.subTest(question=question):
                (_found, debt), held = self.hermes(question, ("tim_khach", {"ten": "Tuấn"}), DEBT)
                self.assertEqual((debt.get("khach_id"), held.gate.shut), (9, False))


class WordsTest(Books):
    def test_more_ways_to_ask_about_many_customers(self):
        for question in ("công ty nào nợ nhiều nhất", "cty nào chưa trả", "đơn vị nào nợ lâu nhất", "bên nào nợ nhiều", "chủ hàng nào nợ nhiều nhất", "khách sầu riêng nào nợ nhiều nhất",
                         "hiện tại ai nợ nhiều nhất", "nợ xấu có những ai", "cho biết ai còn nợ", "tuần này ai trả tiền", "trong tháng này những ai chưa trả", "nợ nhiều nhất là ai", "3 khách nợ nhiều"):
            self.assertTrue(ten_khach.asks_many(question), question)
        for question in ("Zorbax là ai, còn nợ bao nhiêu", "ai phụ trách zorbax", "lolo ai con no bao nhieu", "Zorbax có ai theo dõi", "Zorbax là bên nào", "lần trả gần nhất của zorbax"):
            self.assertFalse(ten_khach.asks_many(question), question)

    def test_more_words_of_a_question_are_not_a_name(self):
        for text in ("trả chậm", "khách mới", "khách lớn", "nợ xấu", "có nợ", "cả công ty", "hàng khô", "nợ trên 100 triệu", "no duoi 50tr", "từ 100 tr", "客户排名", "nợ cao nhất", "no cao nhat", "hiện tại"):
            self.assertFalse(ten_khach.is_name(text), text)
        for text in ("Cao Nhật", "cao nhat", "Tống Công", "tong cong", "Trà Châm", "Xấu", "100", "907 tr", "hth100", "tu 100 tr", "hon 100 tr"):
            self.assertTrue(ten_khach.is_name(text), text)
        self.assertEqual((ten_khach.rest("HTH907"), ten_khach.rest("tháng 11"), ten_khach.rest("tháng 113")), (["907"], [], ["113"]))


if __name__ == "__main__":
    unittest.main()
