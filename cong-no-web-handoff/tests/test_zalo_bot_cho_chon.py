"""Bot vừa hỏi "sổ nào": câu đáp ngắn không mở sổ của khách hỏi trước đó (thẻ v410, 27/12/2026). Dữ liệu giả."""

import json
import unittest
from unittest import mock

import test_zalo_bot_giau_so_khach as base
from test_zalo_bot_tools import DATA
from zalo_bot import cho_chon, model
from zalo_bot.cong_chon_so import BookGate

CUSTOMERS = DATA["/api/v7/customers"]
BOOKS = [{"id": 9, "name": "TUAN KIET", "status": "active", "commodity": "Chuối", "transport_mode": "CANG"}, {"id": 7, "name": "KIET", "status": "active", "commodity": "Chuối", "transport_mode": "CANG"},
         {"id": 8, "name": "KIET", "status": "active", "commodity": "Dừa", "transport_mode": "CANG"}, {"id": 6, "name": "LAN", "status": "active", "commodity": "Dừa"}]
FIRST = ("Tuấn Kiệt còn nợ bao nhiêu", "TUAN KIET còn nợ.\nSổ đã nói: TUAN KIET (sổ 9) · tháng 11/2026")
ASKED = ("Kiệt còn nợ bao nhiêu", "Có 2 sổ, sổ nào?\n1. KIET (Chuối)\n2. KIET (Dừa)\n" + cho_chon.line([7, 8]))


def debt(ident):
    return "no_khach", {"khach_id": ident}


def find(name):
    return "tim_khach", {"ten": name}


class PickTest(base.Case):
    def setUp(self):
        super().setUp()
        patch = mock.patch.dict(DATA, {"/api/v7/customers": {"customers": BOOKS}, "/api/v7/ledger?customer=6": DATA["/api/v7/ledger?customer=9"]})
        patch.start()
        self.addCleanup(patch.stop)

    def opened(self, question, *calls, history=(FIRST, ASKED), asker=None):
        """Sổ nào ra số trong các lần gọi `no_khach`, và phiên."""
        with mock.patch("zalo_bot.model.BookGate", lambda q, h=(), who=None: BookGate(q, h, asker)):
            replies, held = self.hermes(question, *calls, history=history)
        return [reply["khach_id"] for reply, (name, _args) in zip(replies, calls, strict=True) if name == "no_khach" and "loi" not in reply], replies, held

    def test_a_short_answer_never_opens_the_customer_asked_before(self):
        for question in ("chuối", "chuoi", "sổ chuối", "cái đầu", "1", "đúng", "tháng này", "ừ", "cả hai", "không", "không, dừa", "tháng trước thì sao"):
            for calls in ((debt(9),), (find("Tuấn Kiệt"), debt(9)), (find("TUAN KIET chuối"), debt(9))):
                with self.subTest(question=question, calls=calls):
                    ids, replies, held = self.opened(question, *calls)
                    self.assertEqual((ids, replies[-1].get("loi"), held.gate.closed_to(9)), ([], "chua_chon_so", True))

    def test_the_books_the_search_offered_open(self):
        for question, ids in (("chuối", [7]), ("dừa", [8]), ("1", [7]), ("cái thứ hai", [8]), ("đúng", [7]), ("cả hai", [7, 8]), ("toàn bộ", [7, 8]), ("không, dừa", [8]), ("không phải chuối", [8])):
            with self.subTest(question=question):
                self.assertEqual(self.opened(question, *map(debt, ids))[0], ids)

    def test_the_book_the_bot_asks_about_is_the_one_saved(self):
        """Nhận xét tự động trên PR 1207: tìm "Kiệt" chưa chắc rồi "Kiệt chuối" ra chắc sổ 7 nhưng còn bị chặn: dòng lưu ghi sổ 7, không phải sổ 8."""
        books = [book for book in BOOKS if book["id"] != 9]
        with mock.patch.dict(DATA, {"/api/v7/customers": {"customers": books}}):
            for question in ("chuối", "Kiệt nợ bao nhiêu, chuối nhé"):
                with self.subTest(question=question):
                    _ids, _replies, held = self.opened(question, find("Kiệt"), find("Kiệt chuối"), history=(ASKED,))
                    said = "Sổ KIET (chuối) phải không?\n" + held.gate.still_asking(held.results)
                    after = (ASKED, (question, said))
                    self.assertEqual(self.opened("đúng", debt(8), history=after)[0], [])
                    self.assertEqual(self.opened("đúng", debt(7), history=after)[0], [7])
                    self.assertEqual(self.opened("đúng", debt(7), history=after)[0], [7])

    def test_the_model_looking_up_the_previous_customer_does_not_narrow_the_line_to_it(self):
        """Đang chờ chọn sổ Kiệt, model tìm "Kiệt" rồi "Tuấn Kiệt" (khách hỏi trước): dòng lưu không được thu về sổ 9."""
        _ids, _replies, held = self.opened("chuối", find("Kiệt"), find("Tuấn Kiệt"))
        self.assertEqual(cho_chon.waiting([("chuối", held.gate.still_asking(held.results))]).offered, {7, 8, 9})

    def test_a_copied_old_line_does_not_win_over_the_real_one(self):
        said = "Sổ nào ạ?\n" + cho_chon.line([9]) + "\n" + cho_chon.line([7, 8])
        self.assertEqual(cho_chon.waiting([("Kiệt nợ bao nhiêu", said)]).offered, {7, 8})

    def test_the_group_name_of_the_person_asking_is_not_a_customer_they_typed(self):
        """Người trong nhóm tên "Lan" hỏi về Kiệt: chữ "[Lan]" không mở sổ khách LAN."""
        history = (("[Lan] Kiệt nợ bao nhiêu", ASKED[1]),)
        self.assertEqual(self.opened("chuối", find("Lan"), debt(6), history=history, asker="Lan")[0], [])

    def test_a_refused_call_while_waiting_says_why(self):
        _ids, replies, _held = self.opened("chuối", debt(9))
        self.assertIn("bot vừa hỏi sổ nào", replies[-1]["goi_y"])

    def test_picking_all_the_books_is_not_a_question_about_many_customers(self):
        """Nhận xét tự động trên PR 1207: "cả 2 sổ" là đáp câu "sổ nào?", sổ của khách hỏi trước đó vẫn đóng."""
        for question in ("cả 2 sổ", "2 sổ luôn", "tất cả các sổ", "toàn bộ sổ", "sổ nào cũng được", "cả 2 so", "ca hai so", "các sổ đó", "ai cũng được"):
            with self.subTest(question=question):
                self.assertEqual(self.opened(question, debt(9))[0], [])
                self.assertEqual(self.opened(question, debt(7), debt(8))[0], [7, 8])
                _ids, _replies, held = self.opened(question)
                self.assertIn(cho_chon.MARK, held.gate.still_asking(held.results))   # bot hỏi lại mà không tra: vẫn đang chờ

    def test_a_list_question_answered_from_a_list_ends_the_wait(self):
        listed = {"/api/v7/customers": {"customers": [{**book, "status": "active"} for book in BOOKS]}}
        with mock.patch.dict(DATA, listed):
            for question in ("khách nào nợ nhiều nhất", "tất cả khách nợ", "top 5 khách", "ai nợ nhiều nhất"):
                with self.subTest(question=question):
                    ids, _replies, held = self.opened(question, ("danh_sach_khach", {}), debt(7), debt(9))   # danh sách chỉ có sổ 7
                    self.assertEqual((ids, held.gate.still_asking(held.results)), ([7], ""))
            self.assertEqual(self.opened("chuối", ("danh_sach_khach", {}), debt(9))[0], [])
            eight = (FIRST, ("Kiệt nợ bao nhiêu", "Sổ nào?\n" + cho_chon.line([8])))
            self.assertEqual(self.opened("khách nào nợ nhiều nhất", ("danh_sach_khach", {}), debt(7), history=eight)[0], [7])   # sổ 7 mở nhờ có trong danh sách
            _ids, _replies, held = self.opened("khách nào nợ nhiều nhất", ("danh_sach_khach", {}))
            self.assertEqual(held.gate.still_asking(held.results), "")   # trả lời bằng danh sách, không tra sổ nào: hết chờ
            self.assertEqual(self.opened("chuối", ("danh_sach_khach", {}), debt(7), history=(FIRST, ("Kiệt nợ bao nhiêu", "Sổ nào?\n" + cho_chon.line([8]))))[0], [])   # "chuối" không hỏi nhiều khách: danh sách không mở thêm sổ

    def test_yes_opens_the_book_the_question_back_named(self):
        """Câu trước không có tên khách nào: đáp "đúng" vẫn mở sổ bot vừa nêu, và chỉ sổ đó."""
        history = (("còn sổ kia thì sao", "Có phải sổ LAN không?\n" + cho_chon.line([])),)
        self.assertEqual(self.opened("đúng", find("Lan"), debt(6), debt(9), history=history)[0], [6])

    def test_searching_the_name_again_with_the_word_just_typed_opens_that_book(self):
        """Lượt hỏi lại không kèm mã sổ nào (bot hỏi lại mà không tìm): tìm lại tên ở câu đang chờ là đủ, không hỏi mãi."""
        books = [book for book in BOOKS if book["id"] != 9]
        bare = (("Kiệt còn nợ bao nhiêu", "Có 2 sổ, sổ nào?\n1. KIET (Chuối)\n2. KIET (Dừa)\n" + cho_chon.line([])),)
        with mock.patch.dict(DATA, {"/api/v7/customers": {"customers": books}}):
            for question, name, ident in (("chuối", "Kiệt chuối", 7), ("không, dừa", "Kiệt dừa", 8), ("dừa", "KIET (Dừa)", 8), ("1", "KIET (Chuối)", 7), ("sổ 8", "", 8), ("Lan nợ bao nhiêu", "Lan", 6)):
                with self.subTest(question=question):
                    self.assertEqual(self.opened(question, *([find(name)] if name else []), debt(ident), history=bare)[0], [ident])
            chain = (*bare, ("tháng 11", "Sổ nào ạ?\n" + cho_chon.line([])))   # hỏi lại hai lượt liền: tên vẫn ở câu đầu
            self.assertEqual(self.opened("chuối", find("Kiệt chuối"), debt(7), history=chain)[0], [7])

    def test_waiting_never_opens_a_book_the_gate_would_close(self):
        """Tìm lại mà vẫn chưa chắc thì hỏi lại, người hỏi đáp gì cũng vậy."""
        for question in ("tháng trước thì sao", "nợ bao nhiêu", "không phải sổ đó", "Kiệt nợ bao nhiêu", "ừ", "cả hai", "1", "thôi"):
            with self.subTest(question=question):
                self.assertEqual(self.opened(question, find("Kiệt"), debt(7), debt(8), debt(9))[0], [])

    def test_the_saved_line_comes_from_the_search_not_from_the_sentence(self):
        for question, calls, wanted in (
                ("Kiệt nợ bao nhiêu", (find("Kiệt"),), {7, 8, 9}), ("Zorbax nợ bao nhiêu", (find("Zorbax"),), set()), ("Lan nợ bao nhiêu", (find("Lan"), debt(6)), None),
                ("Lan nợ bao nhiêu, Kiệt nợ bao nhiêu", (find("Lan"), debt(6), find("Kiệt")), {7, 8, 9}),
                ("Tuấn Kiệt và Minh Kiệt nợ bao nhiêu", (find("Tuấn Kiệt"), find("Minh Kiệt")), {7, 8}),
                ("tháng này tổng nợ", (("tong_quan", {}),), None)):
            with self.subTest(question=question):
                _ids, _replies, held = self.opened(question, *calls, history=())
                found = cho_chon.waiting([(question, held.gate.still_asking(held.results))])
                self.assertEqual(None if found is None else set(found.offered), wanted)

    def test_a_refused_book_is_not_offered_again(self):
        """Phiên review PR 1203, vòng 4: "không, dừa" rồi "đúng" không được lấy lại sổ Chuối của lượt trước."""
        one = (("Kiệt nợ bao nhiêu", "Có phải sổ KIET (Chuối) không?\n" + cho_chon.line([7])),)
        _ids, _replies, held = self.opened("không, dừa", history=one)
        after = (*one, ("không, dừa", "Sổ KIET (Dừa) phải không?\n" + held.gate.still_asking(held.results)))
        self.assertEqual(self.opened("đúng", debt(7), history=after)[0], [])
        self.assertEqual(self.opened("đúng", find("KIET (Dừa)"), debt(8), history=after)[0], [8])

    def test_naming_an_older_customer_in_the_question_back_offers_nothing(self):
        """Vòng 4: "Ý bạn hỏi LAN hay KIET?" không làm LAN thành sổ đang chờ chọn."""
        history = (("Lan nợ bao nhiêu", "LAN còn nợ.\nSổ đã nói: LAN (sổ 6) · tháng 11/2026"), ASKED)
        _ids, _replies, held = self.opened("nợ bao nhiêu", history=history)
        after = (*history, ("nợ bao nhiêu", "Ý bạn hỏi LAN hay KIET?\n" + held.gate.still_asking(held.results)))
        self.assertEqual(self.opened("chuối", debt(6), history=after)[0], [])
        self.assertEqual(self.opened("Lan", find("Lan"), debt(6), history=after)[0], [6])

    def test_a_customer_typed_in_a_turn_that_failed_is_still_the_one_asked(self):
        failed = (FIRST, ASKED, ("Lan nợ bao nhiêu", ""))
        for question in ("thử lại", "tháng 11 thôi"):
            with self.subTest(question=question):
                self.assertEqual(self.opened(question, find("Lan"), debt(6), history=failed)[0], [6])
                self.assertEqual(self.opened(question, find("Tuấn Kiệt"), debt(9), history=failed)[0], [])

    def test_a_container_typed_now_opens_its_owner(self):
        found = {"query": "TESU2000201", "more": False, "items": [{"customer_id": 6, "debt_month": "2026-11-01", "date": "2026-11-05", "container": "TESU2000201", "source": "web"}]}
        with mock.patch.dict(DATA, {"/api/v7/containers/find?q=TESU2000201": found}):
            for question, ids in (("cont TESU2000201 còn nợ bao nhiêu", [6]), ("cont tesu 200020-1 của ai", [6]), ("chuối", [])):   # "chuối": model tự tra cont không ai gõ
                with self.subTest(question=question):
                    self.assertEqual(self.opened(question, ("tim_container", {"so": "TESU2000201"}), debt(6))[0], ids)

    def test_the_wait_ends_when_a_book_is_answered_or_many_customers_are_asked(self):
        self.assertEqual(self.opened("tháng trước thì sao", debt(9), history=(ASKED, FIRST))[0], [9])
        self.assertEqual(self.opened("chuối", debt(9), history=(FIRST, ASKED, ("chuối", "")))[0], [])   # lượt hỏng: vẫn đang chờ
        _ids, _replies, held = self.opened("chuối", debt(7))
        self.assertEqual(held.gate.still_asking(held.results), "")

    def test_a_listed_name_the_model_looked_up_is_not_a_question_back(self):
        with mock.patch.dict(DATA, {"/api/v7/customers": CUSTOMERS}):
            answers = list(self.both("khách nào nợ nhiều nhất", ("danh_sach_khach", {}), find("Khách A"), said="Khách A nợ nhiều nhất: {t1.khach.0.no_vnd}."))
        for name, answer in answers:
            with self.subTest(name=name):
                self.assertIn("Khách A nợ nhiều nhất", answer.text)
                self.assertIsNone(cho_chon.waiting([("khách nào nợ nhiều nhất", model.said_in_turn(answer))]))

    def test_both_answerers_save_the_line_and_hide_it_from_the_person(self):
        for name, answer in self.both("Kiệt nợ bao nhiêu", find("Kiệt"), said="Có mấy sổ KIET, bạn hỏi sổ nào?"):
            with self.subTest(name=name):
                self.assertNotIn(cho_chon.MARK, answer.text)
                self.assertEqual(cho_chon.waiting([("Kiệt nợ bao nhiêu", model.said_in_turn(answer))]).offered, {7, 8, 9})
        self.assertIn(cho_chon.NOTE, model.with_history("chuối", [FIRST, ASKED], base.NOW))
        self.assertNotIn(cho_chon.NOTE, model.with_history("chuối", [ASKED, FIRST], base.NOW))

    def test_in_a_group_only_the_person_asked_is_choosing(self):
        group = tuple((f"[{who}] {asked}", said) for who, (asked, said) in (("Bình", FIRST), ("An", ASKED)))
        self.assertEqual(self.opened("chuối", debt(9), history=group, asker="An")[0], [])
        self.assertEqual(self.opened("tháng trước thì sao", debt(9), history=group, asker="Bình")[0], [9])
        self.assertEqual(self.opened("chuối", debt(9), history=((group[0]), (group[1][0] + cho_chon.FOLLOW_MARK, group[1][1])), asker="Bình")[0], [])   # Bình trích câu bot hỏi An

    def test_both_answerers_tell_the_gate_who_is_asking(self):
        """Trong nhóm, "đúng" của Bình không trả lời câu bot hỏi An."""
        an = ("[An] Lan còn nợ bao nhiêu", "Có phải sổ LAN không?\n" + cho_chon.line([6]))
        for who, opened in (("An", True), ("Bình", False)):
            made = []
            with mock.patch("zalo_bot.model.BookGate", lambda *args, made=made: made.append(BookGate(*args)) or made[-1]):
                answers = [answer for _name, answer in self.both("đúng", find("Lan"), debt(6), history=(an,), who=who)]
            with self.subTest(who=who):
                self.assertEqual(([gate.closed_to(6) for gate in made], len(answers)), ([not opened] * 2, 2))

    def test_the_words_of_the_line_are_not_words_the_bot_said(self):
        self.assertEqual(cho_chon.plain(ASKED[1]), "Có 2 sổ, sổ nào?\n1. KIET (Chuối)\n2. KIET (Dừa)")
        self.assertNotIn(cho_chon.MARK, json.dumps(BookGate("chuối", [ASKED]).history, ensure_ascii=False))


if __name__ == "__main__":
    unittest.main()
