"""Bot hỏi "sổ nào" rồi người hỏi đáp ngắn: chỉ mở sổ vừa đưa ra, không mở sổ của khách hỏi trước đó (cho_chon.py, thẻ v410). Dữ liệu giả."""

import json
import unittest
from unittest import mock

import test_zalo_bot_giau_so_khach as base
from test_zalo_bot_tools import DATA
from zalo_bot import cho_chon, model
from zalo_bot.cong_chon_so import BookGate

CUSTOMERS = DATA["/api/v7/customers"]
OLD = {"id": 9, "name": "TUAN KIET", "status": "active", "commodity": "Chuối", "transport_mode": "CANG"}
BOOKS = [OLD, {"id": 7, "name": "KIET", "status": "active", "commodity": "Chuối", "transport_mode": "CANG"},
         {"id": 8, "name": "KIET", "status": "active", "commodity": "Dừa", "transport_mode": "CANG"}, {"id": 6, "name": "LAN", "status": "active", "commodity": "Dừa"}]
FIRST = ("Tuấn Kiệt còn nợ bao nhiêu", "TUAN KIET còn nợ.\nSổ đã nói: TUAN KIET (sổ 9) · tháng 11/2026")
ASKED = ("Kiệt còn nợ bao nhiêu", "Có 2 sổ, sổ nào?\n1. KIET (Chuối)\n2. KIET (Dừa)\n" + cho_chon.line([
    {"khach_id": 7, "ten": "KIET (Chuối)", "mat_hang": "Chuối", "van_chuyen": "CANG"}, {"khach_id": 8, "ten": "KIET (Dừa)", "mat_hang": "Dừa", "van_chuyen": "CANG"}]))


def debt(ident):
    return "no_khach", {"khach_id": ident}


class PickTest(base.Case):
    def setUp(self):
        super().setUp()
        patch = mock.patch.dict(DATA, {"/api/v7/customers": {"customers": BOOKS}, "/api/v7/ledger?customer=6": DATA["/api/v7/ledger?customer=9"]})
        patch.start()
        self.addCleanup(patch.stop)

    def opened(self, question, *calls, history=(FIRST, ASKED), asker=None):
        """Sổ nào ra số trong các lần gọi, và phiên."""
        with mock.patch("zalo_bot.model.BookGate", lambda q, h=(), who=None: BookGate(q, h, asker)):
            replies, held = self.hermes(question, *calls, history=history)
        return [reply.get("khach_id") for reply in replies if "loi" not in reply and "khach_id" in reply], replies, held

    def test_a_short_answer_never_opens_the_customer_asked_before(self):
        for question in ("chuối", "chuoi", "sổ chuối", "cái đầu", "1", "đúng", "tháng này", "ừ", "cả hai"):
            for calls in ((debt(9),), (("tim_khach", {"ten": "Tuấn Kiệt"}), debt(9)), (("tim_khach", {"ten": "TUAN KIET chuối"}), debt(9))):
                with self.subTest(question=question, calls=calls):
                    ids, replies, held = self.opened(question, *calls)
                    self.assertEqual((ids, replies[-1].get("loi"), held.gate.closed_to(9)), ([], "chua_chon_so", True))
                    self.assertIn("KIET (Dừa)", replies[-1]["goi_y"])   # model biết phải chọn trong sổ nào

    def test_the_books_just_offered_open(self):
        for question, ident in (("chuối", 7), ("dừa", 8), ("1", 7), ("cái thứ hai", 8), ("sổ 8", 8), ("đúng", 7)):
            with self.subTest(question=question):
                self.assertEqual(self.opened(question, debt(ident))[0], [ident])
        self.assertEqual(self.opened("cả hai", debt(7), debt(8))[0], [7, 8])

    def test_the_word_typed_must_fit_the_book(self):
        """Đáp "chuối" thì sổ dừa trong hai sổ vừa đưa cũng không mở."""
        self.assertEqual(self.opened("chuối", debt(8))[0], [])
        self.assertEqual(self.opened("xoài", debt(7), debt(8))[0], [])
        self.assertEqual(self.opened("không phải chuối", debt(8))[0], [8])
        self.assertEqual(self.opened("bỏ qua cái đó, nợ bao nhiêu", debt(7), debt(8))[0], [7, 8])   # "bỏ" không phải hàng bộ

    def test_waiting_for_a_choice_never_opens_a_book_the_gate_would_close(self):
        """Tìm lại mà vẫn chưa chắc sổ nào thì hỏi lại, người hỏi đáp gì cũng vậy (phiên review PR 1203, vòng 4)."""
        again = ("tim_khach", {"ten": "Kiệt"})
        for question in ("tháng trước thì sao", "nợ bao nhiêu", "không phải sổ đó", "Kiệt nợ bao nhiêu", "ừ", "cả hai", "1", "thôi", "xem giúp"):
            with self.subTest(question=question):
                self.assertEqual(self.opened(question, again, debt(7), debt(8), debt(9))[0], [])
        both = [("Kiệt nợ bao nhiêu", "TUAN KIET hay LAN?\n" + cho_chon.line([{"khach_id": 9, "ten": "TUAN KIET", "mat_hang": "Chuối", "van_chuyen": "CANG"},
                                                                              {"khach_id": 6, "ten": "LAN", "mat_hang": "Dừa", "van_chuyen": ""}]))]
        self.assertEqual(self.opened("Kiệt chuối còn nợ bao nhiêu", ("tim_khach", {"ten": "Kiệt chuối"}), debt(9), debt(7), history=both)[0], [])   # có cả KIET (Chuối) ngoài các sổ vừa đưa: chưa rõ, hỏi lại
    def offered(self, *books):
        return [FIRST, (ASKED[0], "Có 2 sổ, sổ nào?\n" + cho_chon.line([{"khach_id": ident, "ten": name, "mat_hang": goods, "van_chuyen": mode} for ident, name, goods, mode in books]))]

    def test_a_book_without_goods_or_transport_is_still_offered(self):
        """Sổ chưa ghi cảng/bộ hay mặt hàng thì dòng lưu có phần trống: đọc lại vẫn phải thấy đủ sổ."""
        books = ((7, "KIET (Chuối)", "Chuối", None), (8, "KIET", None, None), (6, "KIET (bộ)", None, "BO"))
        self.assertEqual([(item.ident, item.goods, item.mode) for item in cho_chon.waiting(self.offered(*books))], [(7, "Chuối", ""), (8, "", ""), (6, "", "BO")])
        for question, ident in (("chuối", 7), ("1", 7), ("sổ chưa ghi mặt hàng", 8), ("bộ", 6)):
            with self.subTest(question=question):
                self.assertEqual(self.opened(question, debt(ident), history=self.offered(*books))[0], [ident])

    def test_two_goods_or_both_transports_open_both_books(self):
        for question in ("chuối và dừa", "cả chuối lẫn dừa", "chuoi, dua"):
            with self.subTest(question=question):
                self.assertEqual(self.opened(question, debt(7), debt(8), debt(9))[0], [7, 8])
        roads = self.offered((7, "KIET (cảng)", "Chuối", "CANG"), (8, "KIET (bộ)", "Chuối", "BO"))
        for question, idents in (("cảng và bộ", [7, 8]), ("chuối cảng và chuối bộ", [7, 8]), ("cảng", [7]), ("đi bộ", [8])):
            with self.subTest(question=question):
                self.assertEqual(self.opened(question, debt(7), debt(8), debt(9), history=roads)[0], idents)

    def test_a_short_question_back_still_offers_every_book_in_it(self):
        """ "KIET: Chuối hay Dừa?" chỉ có nguyên nhãn của sổ đầu, nhưng hỏi cả hai."""
        rows = [{"khach_id": 7, "ten": "KIET (Chuối)", "mat_hang": "Chuối", "van_chuyen": "CANG"}, {"khach_id": 8, "ten": "KIET (Dừa)", "mat_hang": "Dừa", "van_chuyen": "CANG"},
                {"khach_id": 5, "ten": "KIET (Xoài)", "mat_hang": "Xoài", "van_chuyen": "CANG"}, {"khach_id": 6, "ten": "LAN (Dừa)", "mat_hang": "Dừa", "van_chuyen": "CANG"}]
        for body, idents in (("Có 2 sổ KIET: Chuối hay Dừa?", [7, 8]), ("KIET dừa hay KIET chuối?", [7, 8]), ("KIET (Chuối), đúng không?", [7]), ("KIET (Chuối · cảng) hay LAN (Dừa)?", [7, 6]),
                             ("Chuối hay dừa?", [7, 8, 5, 6])):
            with self.subTest(body=body):
                line = cho_chon.asked(body, rows, lost=True, answered=False)
                self.assertEqual([item.ident for item in cho_chon.waiting([("Kiệt nợ bao nhiêu", line)])], idents)

    def test_a_customer_named_or_numbered_now_opens(self):
        for question, given, ident in (("Lan nợ bao nhiêu", "Lan", 6), ("thôi xem Tuấn Kiệt đi", "Tuấn Kiệt", 9), ("sổ 9", None, 9)):
            with self.subTest(question=question):
                calls = [("tim_khach", {"ten": given})] if given else []
                self.assertEqual(self.opened(question, *calls, debt(ident))[0], [ident])

    def test_a_question_about_many_customers_or_no_open_question_is_as_before(self):
        self.assertEqual(self.opened("khách nào nợ nhiều nhất", debt(9))[0], [9])
        self.assertEqual(self.opened("tháng trước thì sao", debt(9), history=(FIRST,))[0], [9])
        self.assertEqual(self.opened("tháng trước thì sao", debt(7), history=(FIRST, ASKED, ("chuối", "KIET còn nợ.\nSổ đã nói: KIET (Chuối) (sổ 7)")))[0], [7])
        self.assertEqual(self.opened("chuối", debt(9), history=(FIRST, ASKED, ("chuối", "")))[0], [])   # lượt hỏng: câu hỏi lại vẫn đang chờ

    def test_a_group_member_does_not_answer_for_another(self):
        an, binh = ("[An] " + ASKED[0], ASKED[1]), ("[Bình] Tuấn Kiệt nợ bao nhiêu", FIRST[1])
        self.assertEqual(self.opened("tháng trước thì sao", debt(9), history=(binh, an), asker="Bình")[0], [9])
        self.assertEqual(self.opened("chuối", debt(9), history=(an, binh), asker="An")[0], [])
        self.assertEqual(self.opened("chuối", debt(7), history=(an, binh), asker="An")[0], [7])

    def test_a_yes_from_another_member_does_not_open_the_book(self):
        """Bot hỏi An "có phải sổ LAN không?", Bình đáp "đúng": không phải Bình chọn, dù model tìm tên An đã gõ."""
        an = ("[An] Lan còn nợ bao nhiêu", "Có phải sổ LAN không?\n" + cho_chon.line([{"khach_id": 6, "ten": "LAN", "mat_hang": "Dừa", "van_chuyen": ""}]))
        for question in ("đúng", "ừ", "đúng rồi nha"):
            for before in ((an,), (("[Bình] Kiệt nợ bao nhiêu", "KIET còn nợ.\nSổ đã nói: KIET (Dừa) (sổ 8)"), an)):
                with self.subTest(question=question, before=len(before)):
                    self.assertEqual(self.opened(question, ("tim_khach", {"ten": "Lan"}), debt(6), history=before, asker="Bình")[0], [])
                    self.assertEqual(self.opened(question, ("tim_khach", {"ten": "Lan"}), debt(6), history=before, asker="An")[0], [6])

    def test_both_answerers_tell_the_gate_who_is_asking(self):
        """Trong nhóm: cổng phải biết ai đang hỏi, không thì "đúng" của Bình mở sổ bot hỏi An."""
        an = ("[An] Lan còn nợ bao nhiêu", "Có phải sổ LAN không?\n" + cho_chon.line([{"khach_id": 6, "ten": "LAN", "mat_hang": "Dừa", "van_chuyen": ""}]))
        for who, opened in (("An", True), ("Bình", False)):
            made = []
            with mock.patch("zalo_bot.model.BookGate", lambda *args, made=made: made.append(BookGate(*args)) or made[-1]):
                answers = [answer for _name, answer in self.both("đúng", ("tim_khach", {"ten": "Lan"}), debt(6), history=(an,), who=who)]
            with self.subTest(who=who):
                self.assertEqual(([gate.closed_to(6) for gate in made], len(answers)), ([not opened] * 2, 2))

    def test_typing_the_same_unclear_name_again_is_not_a_choice(self):
        """Nhận xét tự động trên PR 1203: bot hỏi KIET Chuối hay Dừa, người hỏi chỉ gõ lại "Kiệt": chưa chọn sổ nào. "không, Tuấn cơ" cũng không phải chọn TUAN KIET."""
        again = ("tim_khach", {"ten": "Kiệt"})
        for question in ("Kiệt nợ bao nhiêu", "Kiệt tháng trước nợ bao nhiêu", "nợ của kiệt"):
            with self.subTest(question=question):
                self.assertEqual(self.opened(question, again, debt(7), debt(8))[0], [])
        self.assertEqual(self.opened("Kiệt chuối nợ bao nhiêu", debt(8), debt(7))[0], [7])
        one = [("Tuấn nợ bao nhiêu", "Có phải sổ TUAN KIET không?\n" + cho_chon.line([{"khach_id": 9, "ten": "TUAN KIET", "mat_hang": "Chuối", "van_chuyen": "CANG"}]))]
        for question, calls in (("không, Tuấn cơ", (("tim_khach", {"ten": "Tuấn"}),)), ("không", ()), ("không phải", ()), ("ko", ())):
            with self.subTest(question=question):
                self.assertEqual(self.opened(question, *calls, debt(9), history=one)[0], [])

    def test_yes_opens_the_book_the_bot_named_when_the_saved_line_has_none(self):
        """Dòng lưu không có sổ nào mà câu hỏi lại có nêu một sổ: đáp "đúng" vẫn mở đúng sổ đó, không mở sổ khác."""
        history = [("Lan nợ bao nhiêu", "Có phải sổ LAN không?\n" + cho_chon.line([]))]
        self.assertEqual(self.opened("đúng", ("tim_khach", {"ten": "Lan"}), debt(6), debt(9), history=history)[0], [6])

    def test_asking_about_another_book_offers_that_book(self):
        """Đang chờ chọn sổ KIET, người hỏi gõ "tháng trước thì sao", bot hỏi "Có phải TUAN KIET không?": sổ chờ chọn nay là TUAN KIET, "đúng" mở sổ đó."""
        for calls in ((), (("tim_khach", {"ten": "Tuấn Kiệt"}),)):
            for body, ident in (("Có phải sổ TUAN KIET không?", 9), ("Sổ nào ạ?", None), ("KIET (Chuối) hay KIET (Dừa)?", None)):
                with self.subTest(calls=calls, body=body):
                    _ids, _replies, held = self.opened("tháng trước thì sao", *calls)
                    said = held.gate.offer(body, held.results)
                    history = (FIRST, ASKED, ("tháng trước thì sao", f"{body}\n{said}"))
                    self.assertEqual(self.opened("đúng", debt(9), debt(7), debt(8), history=history)[0], [9] if ident else [7, 8])

    def test_a_customer_typed_in_a_turn_that_failed_is_still_the_one_asked(self):
        """Đang chờ chọn sổ KIET, hỏi sang Lan nhưng lượt đó hỏng, gõ "thử lại": Lan mở được. Khách model tự tìm thì không."""
        lan, old = ("tim_khach", {"ten": "Lan"}), ("tim_khach", {"ten": "Tuấn Kiệt"})
        failed = (FIRST, ASKED, ("Lan nợ bao nhiêu", ""))
        for question in ("thử lại", "tháng 11 thôi"):
            with self.subTest(question=question):
                self.assertEqual(self.opened(question, lan, debt(6), history=failed)[0], [6])
                self.assertEqual(self.opened(question, old, debt(9), history=failed)[0], [])
                self.assertEqual(self.opened(question, lan, debt(6), history=(FIRST, ("Lan nợ bao nhiêu", ""), ASKED))[0], [])   # lượt hỏng trước lúc hỏi lại
        group = (("[An] " + ASKED[0], ASKED[1]), ("[Bình] Lan nợ bao nhiêu", ""), ("[An] nợ bao nhiêu", ""))
        self.assertEqual(self.opened("thử lại", lan, debt(6), history=group, asker="An")[0], [])   # Bình gõ, không phải An

    def test_all_of_them_is_not_the_road_book(self):
        """ "toàn bộ" là cả hai sổ, không phải hàng đi bộ."""
        roads = self.offered((7, "KIET (cảng)", "Chuối", "CANG"), (8, "KIET (bộ)", "Chuối", "BO"))
        for question in ("toàn bộ", "xem toàn bộ đi", "toan bo", "Toàn bộ"):
            for history in (roads, (FIRST, ASKED)):
                with self.subTest(question=question):
                    self.assertEqual(self.opened(question, debt(7), debt(8), history=history)[0], [7, 8])
        self.assertEqual(self.opened("toàn bộ hàng bộ", debt(7), debt(8), history=roads)[0], [8])

    def test_a_listed_name_the_model_looked_up_is_not_a_question_back(self):
        """Bot trả lời xong "khách nào nợ nhiều nhất": không đang chờ chọn sổ nào, câu sau tra như thường."""
        with mock.patch.dict(DATA, {"/api/v7/customers": CUSTOMERS}):
            answers = list(self.both("khách nào nợ nhiều nhất", ("danh_sach_khach", {}), ("tim_khach", {"ten": "Khách A"}), said="Khách A nợ nhiều nhất: {t1.khach.0.no_vnd}."))
        for name, answer in answers:
            with self.subTest(name=name):
                self.assertIn("Khách A nợ nhiều nhất", answer.text)
                self.assertIsNone(cho_chon.waiting([("khách nào nợ nhiều nhất", model.said_in_turn(answer))]))

    def test_a_container_typed_now_opens_its_owner(self):
        """Đang chờ chọn sổ mà người hỏi gõ số cont: chủ cont là sổ người hỏi vừa chỉ."""
        find = {"query": "TESU2000201", "more": False, "items": [{"customer_id": 6, "debt_month": "2026-11-01", "date": "2026-11-05", "container": "TESU2000201", "source": "web"}]}
        with mock.patch.dict(DATA, {"/api/v7/containers/find?q=TESU2000201": find}):
            for question, ids in (("cont TESU2000201 còn nợ bao nhiêu", [6, 6]), ("cont tesu 200020-1 của ai", [6, 6]), ("chuối", [6])):
                with self.subTest(question=question):   # "chuối": model tự tra cont không ai gõ thì sổ đó không mở
                    self.assertEqual(self.opened(question, ("tim_container", {"so": "TESU2000201"}), debt(6))[0], ids)

    def test_a_short_name_inside_a_longer_one_was_not_offered(self):
        rows = [{"khach_id": ident, "ten": name, "mat_hang": goods, "van_chuyen": ""} for ident, name, goods in
                ((1, "TUAN", ""), (2, "TUAN VU", ""), (3, "SAO", ""), (4, "SAO MAI", ""), (5, "SAO BO", ""), (7, "KIET (Chuối)", "Chuối"), (8, "KIET (Dừa)", "Dừa"))]
        for body, idents in (("Có phải TUAN VU không?", [2]), ("TUAN VU hay TUAN?", [1, 2]), ("Có phải SAO MAI không?", [4]), ("SAO MAI hay SAO BO?", [4, 5]),
                             ('Không thấy "Kiệt dừa". Có phải KIET (Chuối)?', [7]), ('Có phải "KIET (Chuối)" không?', [7])):
            with self.subTest(body=body):
                line = cho_chon.asked(body, rows, lost=True, answered=False)
                self.assertEqual([item.ident for item in cho_chon.waiting([("nợ bao nhiêu", line)])], idents)

    def test_what_the_bot_offered_is_kept_with_the_turn(self):
        """Đi hết đường của cả hai bộ trả lời: câu hỏi lại nêu sổ nào thì lượt lưu mang sổ đó, câu sau đọc lại được."""
        search = ("tim_khach", {"ten": "Kiệt"})
        for name, answer in self.both("Kiệt còn nợ bao nhiêu", search, said="Có 2 sổ, sổ nào: KIET (Chuối), KIET (Dừa)?"):
            with self.subTest(name=name):
                said = model.said_in_turn(answer)
                self.assertEqual(sorted(item.ident for item in cho_chon.waiting([("Kiệt còn nợ bao nhiêu", said)])), [7, 8])
                self.assertNotIn("Đang hỏi", answer.text)
        for name, answer in self.both("Zorbax còn nợ bao nhiêu", ("tim_khach", {"ten": "Zorbax"}), said=base.AGAIN):
            with self.subTest(name=name):   # chưa đưa sổ nào: "chuối" cũng không phải khách hỏi trước đó
                self.assertEqual(self.opened("chuối", debt(9), history=(FIRST, ("Zorbax còn nợ bao nhiêu", model.said_in_turn(answer))))[0], [])
        for name, answer in self.both("tổng nợ bao nhiêu", ("tong_quan", {}), said="Tổng nợ {t1.tong_no_vnd}."):
            with self.subTest(name=name):
                self.assertIsNone(cho_chon.waiting([("tổng nợ bao nhiêu", model.said_in_turn(answer))]))

    def test_the_line_is_not_read_as_words_of_the_bot(self):
        gate = BookGate("đúng", [ASKED])
        self.assertNotIn(cho_chon.MARK, json.dumps(gate.history, ensure_ascii=False))
        self.assertIn(cho_chon.MARK, model.with_history("chuối", [ASKED]))   # model vẫn thấy


if __name__ == "__main__":
    unittest.main()
