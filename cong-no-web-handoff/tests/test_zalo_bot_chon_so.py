"""Chọn sổ theo tên người hỏi gõ (chon_so.py, 16/12/2026): chắc mới trả lời thẳng, còn lại hỏi. Tên sổ ở đây là tên giả."""

import sys
import unittest
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[1] / "tools"))

from zalo_bot import chon_so, model, ten_khach, tools


def book(ident, name, shown=None, goods=None, mode=None, aliases=None, booking=None):
    return {"id": ident, "name": name, "display_name": shown, "aliases": aliases, "booking_names": booking, "commodity": goods, "transport_mode": mode}


ROWS = [
    book(1, "MAU LINH-SR", "MAU LINH HTH907", "Sầu riêng", "CANG"),
    book(2, "DUONG BO MAU LINH HTH992- SRDL", "MAU LINH HTH992", "Sầu riêng", "BO"),
    book(3, "TRUC -DỪA", "TRUC", "Dừa"),
    book(4, "NEBO 星 -XOÀI", "NEBO", "Xoài"),
    book(5, "XOAI NEBO", "NEBO", "Xoài", "BO"),
    book(6, "GIA LOI MAU- CHUOI", "GIA LOI MAU", "Chuối"),
    book(7, "SAO 泛星", None, "Sầu riêng", "CANG"),
    book(8, "DUONG BO SAO 泛星 956", None, "Sầu riêng", "BO"),
    book(9, "QQ", None, "Thanh long"),
    book(10, "QQ - DỪA", "QQ", "Dừa"),
    book(11, "QQ - A TEST 902", None, "Dừa"),
    book(12, "HTH998- CHUOI", "HTH998", "Chuối"),
    book(13, "A KHANG HTH913", "A KHANG 913 / A KHANG 976", "Sầu riêng", "CANG"),
    book(907, "ZETA", None, "Mít"),
    book(14, "JUNA 娟 902- CHUOI", "JUNA 娟 902", "Chuối", booking=["JUNA 娟 926"]),
    # Một khách hai sổ cùng mã, tên hiển thị chung, mỗi mặt hàng một sổ (như câu Zalo 24/12/2026).
    book(15, "OMI 星 951", "HTH951 / RUBI 951", "Chuối", "CANG"),
    book(16, "RUBI 951", "HTH951 / RUBI 951", "Sầu riêng", "CANG"),
    book(18, "LUMA 954 - DỪA", "LUMA 954", "Dừa", "CANG"),
    book(19, "LUMA 954 - SR", "LUMA 954", "Sầu riêng", "CANG"),
    book(20, "TOPA 955 - NHÃN", "TOPA 955", "Nhãn", "CANG"),
    book(21, "TOPA 955 - MIT", "TOPA 955", "Mít", "CANG"),
    book(22, "NAVI 961 - BƯỞI", "NAVI 961", "Bưởi", "CANG"),
    book(23, "NAVI 961 - SR", "NAVI 961", "Sầu riêng", "CANG"),
]


def context():
    ctx = tools.Context(None, None, now=0)
    ctx.memo[("customers", ())] = {"customers": ROWS}
    return ctx


def search(gate, name):
    """Một lần model gọi `tim_khach`, đi đúng đường của bot."""
    found, _ = model.run_tool(context(), "tim_khach", {"ten": name}, [], 1, gate)
    gate.seen("tim_khach", found)
    return [row["khach_id"] for row in found["khach"]], not found["can_chon"]


def find(query):
    rows, sure = chon_so.find(query, ROWS)
    return [row["id"] for row, _, _ in rows], sure


class FindTest(unittest.TestCase):
    def test_every_typed_word_in_one_book_only_is_sure(self):
        for query, ident in (("maulinh 907", 1), ("mau linh hth 907", 1), ("MAU LINH-SR", 1), ("mau linh đường bộ", 2), ("mâu linh cảng", 1),
                             ("truc", 3), ("trúc dừa", 3), ("khách Trúc", 3), ("chuối hth998", 12), ("sao cảng", 7), ("SAO 泛星", 7), ("sao 956", 8),
                             ("nebo xoài đi bộ", 5), ("qq a test", 11), ("QQ - DỪA", 10), ("qq thanh long", 9), ("a khang 976", 13), ("juna 926", 14),
                             ("sổ 3", 3), ("mã 12", 12)):
            with self.subTest(query=query):
                self.assertEqual(find(query), ([ident], True))

    def test_anything_less_asks_back(self):
        """Hai sổ cùng khớp, một chữ không có ở sổ nào, mặt hàng khác, mới gõ một phần tên, hay chỉ một con số: không chắc."""
        for query, some in (("mau linh", {1, 2}), ("nebo xoài", {4, 5}), ("sao", {7, 8}), ("qq", {9, 10, 11}), ("qq dừa 902", {11}),
                            ("mau linh hn", {1, 2}), ("mau linh 908", {1, 2}), ("trúc chuối", {3}), ("gia", {6}), ("998", {12}), ("sổ 907", {1, 907}), ("956 bộ", {8}), ("956 đường bộ", {8}), ("sổ 951 chuối", {15})):
            with self.subTest(query=query):
                found, sure = find(query)
                self.assertFalse(sure)
                self.assertTrue(some <= set(found), found)

    def test_a_code_with_the_goods_of_one_book_only_is_sure(self):
        """"951 chuối" là "HTH951 chuối" bỏ chữ HTH: mã ba số kèm mặt hàng, đúng một sổ có cả hai."""
        for query, ident in (("951 CHUOI", 15), ("chuối 951", 15), ("951 sr", 16), ("951 sầu riêng cảng", 16), ("998 chuối", 12), ("hth951 chuoi", 15)):
            with self.subTest(query=query):
                self.assertEqual(find(query), ([ident], True))

    def test_asking_words_in_front_are_not_part_of_the_name(self):
        """Câu gõ chữ hoa "CONG NO 951 CHUOI": model đưa cả câu vào làm tên (hỏi thử 25/12/2026, 4/4 lần)."""
        for query, want in (("CONG NO 951 CHUOI", ([15], True)), ("công nợ trúc", ([3], True)), ("cong no", ([], False)),
                            ("951 CHUOI NO BAO NHIEU", ([15], True)), ("CONG NO TRUC CON BAO NHIEU", ([3], True)), ("no bao nhieu", ([], False)),
                            ("NO 951 CHUOI", ([15], True)), ("CON NO TRUC", ([3], True)), ("TRUC NO NHIEU", ([3], True)),
                            ("công nợ a khang hn", ([13], False)), ("CONG NO GLM", ([6], False))):   # gợi ý gần giống cũng theo tên đã bỏ chữ hỏi
            with self.subTest(query=query):
                self.assertEqual(find(query), want)
        for query, name in (("bảo long nợ bao nhiêu", "LONG"), ("BAO LONG NO BAO NHIEU", "LONG"), ("con cung", "CUNG"), ("nở long", "LONG"), ("trúc nhiều", "TRUC")):
            with self.subTest(query=query):   # chữ của tên, không phải chữ hỏi nợ: tên đó chưa có sổ thì hỏi lại
                self.assertFalse(chon_so.find(query, [book(1, name, None, "Chuối")])[1])
        self.assertEqual({*find("công nợ 951")[0]}, {15, 16})

    def test_a_code_without_enough_to_pick_one_book_asks_back_with_the_books(self):
        """Chỉ mã, mã kèm cảng, mã kèm mặt hàng không sổ nào có, hay mã kèm chữ lạ: đưa các sổ có mã đó để hỏi, không im."""
        for query, some in (("951", {15, 16}), ("951 cảng", {15, 16}), ("951 957 chuối", {15, 16}), ("913 976 sầu riêng", {13}), ("951 xoài", {15, 16}), ("951 hn", {15, 16})):
            with self.subTest(query=query):
                found, sure = find(query)
                self.assertFalse(sure)
                self.assertEqual(set(found), some)
        for query in ("95 chuối", "1951 chuối", "500 chuối"):
            with self.subTest(query=query):
                self.assertEqual(find(query), ([], False))

    def test_a_code_shared_with_a_book_of_unknown_goods_is_not_sure(self):
        """Sổ cùng mã chưa ghi mặt hàng có thể chính là sổ người hỏi nói: hỏi lại, kèm cả sổ đó."""
        rows, sure = chon_so.find("951 chuối", [*ROWS, book(17, "TOPA 951", None, None)])
        self.assertEqual(({row["id"] for row, _, _ in rows}, sure), ({15, 17}, False))
        rows, sure = chon_so.find("951 chuối cảng", [*ROWS, book(17, "TOPA 951", None, "Chuối")])   # chưa ghi cảng/bộ cũng vậy
        self.assertEqual(({row["id"] for row, _, _ in rows}, sure), ({15, 17}, False))
        rows, sure = chon_so.find("951 chuối cảng", [*ROWS, book(17, "TOPA 951", None, "Mít")])
        self.assertEqual(([row["id"] for row, _, _ in rows], sure), ([15], True))

    def test_one_book_with_its_whole_name_typed_is_the_only_suggestion(self):
        """"a khang hn": chữ "hn" lạ nên vẫn hỏi, nhưng hỏi đúng một sổ để người hỏi chỉ cần đáp "đúng"."""
        self.assertEqual(find("a khang hn"), ([13], False))
        self.assertEqual(find("trúc chuối"), ([3], False))

    def test_nothing_to_go_on_finds_nothing(self):
        for query in ("", "---", "sầu riêng", "zzzzzz", "khách"):
            with self.subTest(query=query):
                self.assertEqual(find(query), ([], False))

    def test_shared_display_names_become_distinct_labels(self):
        labels = chon_so.labels(ROWS)
        self.assertEqual((labels[9], labels[10]), ("QQ (Thanh long)", "QQ - DỪA"))
        self.assertEqual((labels[4], labels[5]), ("NEBO 星 -XOÀI", "XOAI NEBO"))
        self.assertEqual((labels[1], labels[3]), ("MAU LINH HTH907", "TRUC"))   # tên hiển thị riêng thì giữ
        self.assertEqual(len(set(labels.values())), len(ROWS))
        self.assertEqual(chon_so.labels([book(1, "BAN MAU -SR", "SAO KHAC 922")]), {1: "BAN MAU -SR"})   # tên hiển thị khác hẳn tên sổ


class WidenTest(unittest.TestCase):
    def test_words_next_to_the_name_come_back(self):
        for question, name, want in (("trúc chuối còn nợ bao nhiêu", "trúc", "trúc chuoi"), ("chuối hth998 nợ nhiêu", "HTH998", "chuoi HTH998"),
                                     ("đường bộ mau linh nợ bao nhiêu", "mau linh", "duong bo mau linh"), ("maulinh 907 nợ", "mau linh", "mau linh 907"),
                                     ("sao bộ còn nợ", "sao", "sao bo")):
            with self.subTest(question=question):
                self.assertEqual(chon_so.widen(question, name), want)

    def test_other_words_and_amounts_stay_out(self):
        for question, name in (("trúc nhận hàng chưa", "trúc"), ("trúc đưa tiền chưa", "trúc"), ("trúc 500 triệu trả chưa", "trúc"),
                               ("trúc bỏ hàng à", "trúc"), ("còn nợ bao nhiêu", "trúc"), ("trúc tháng 11", "trúc"), ("trúc trả 500 chưa", "trúc")):
            with self.subTest(question=question):
                self.assertEqual(chon_so.widen(question, name), name)


    def test_a_word_of_the_name_the_model_dropped_comes_back(self):
        """Model gọi với "a test", người hỏi gõ "qq a test": chữ "qq" cùng sổ đó nên được thêm lại; chữ thường thì không."""
        self.assertEqual(chon_so.widen("qq a test còn nợ bao nhiêu", "a test", ROWS), "qq a test")
        self.assertEqual(chon_so.widen("gia lợi mau nợ", "loi mau", ROWS), "gia loi mau")
        self.assertEqual(chon_so.widen("khách trúc có nợ không", "trúc", ROWS), "trúc")
        self.assertEqual(chon_so.widen("sao linh tinh vậy", "sao", ROWS), "sao")   # "linh" thuộc sổ khác, không cùng sổ SAO


    def test_goods_after_a_comma_belong_to_another_part_of_the_question(self):
        for question, name, want in (("tổng nợ sầu riêng, 951 còn nợ bao nhiêu", "951", "951"), ("951 chuối, 955 mít", "951", "951 chuoi"),
                                     ("951 chuối, 955 mít", "955", "955 mit"), ("trúc; dừa của ai", "trúc", "trúc"),
                                     ("951 - chuối nợ", "951", "951 chuoi"), ("951 nợ sao\nchuối thì sao", "951", "951"), ("hỏi 951. chuối đâu", "951", "951"),
                                     ("951，chuối", "951", "951"), ("951\nchuối", "951", "951")):
            with self.subTest(question=question, name=name):
                self.assertEqual(chon_so.widen(question, name, ROWS), want)


class PaidIsNotCoconutTest(unittest.TestCase):
    """"đưa", "nhận", "buổi" bỏ dấu trùng "dừa", "nhãn", "bưởi" (phiên review PR 1173): không được chọn sổ theo mặt hàng đó."""

    def test_paid_or_received_asks_which_book(self):
        for question, names, some in (("954 đưa bao nhiêu rồi", ("954", "954 đưa", "954 dừa", "954 dua"), {18, 19}),
                                      ("954 dua bao nhieu roi", ("954", "954 dua", "954 dua bao nhieu roi"), {18, 19}),
                                      ("955 nhận hàng chưa", ("955", "955 nhận", "955 nhãn"), {20, 21}),
                                      ("955 nhan hang chua", ("955", "955 nhan"), {20, 21}),
                                      ("LUMA đưa bao nhiêu rồi", ("LUMA", "LUMA đưa", "LUMA dừa"), {18, 19}),
                                      # Chữ sau "đưa" thì vô kể: không dấu mà không rõ là mặt hàng thì hỏi (review lần hai).
                                      ("954 đưa 50tr chưa", ("954", "954 đưa", "954 dừa"), {18, 19}), ("954 dua 50tr chua", ("954", "954 dua"), {18, 19}),
                                      ("954 dua em bao nhieu roi", ("954", "954 dua"), {18, 19}), ("954 dua ck chua", ("954", "954 dua"), {18, 19}),
                                      ("954 dua no chua", ("954", "954 dua"), {18, 19}), ("954 dua con thieu bao nhieu", ("954", "954 dua"), {18, 19}),
                                      ("955 nhan 3 cont", ("955", "955 nhan"), {20, 21}), ("961 buoi sang tra chua", ("961", "961 buoi"), {22, 23}),
                                      ("961 buổi sáng trả chưa", ("961", "961 buổi", "961 bưởi"), {22, 23}),
                                      # "bo", "cang" cũng là chữ đầu của "bộ chứng từ", "hàng cảng chưa" (review lần ba).
                                      ("955 nhan bo chung tu chua", ("955", "955 nhan"), {20, 21}), ("955 nhan hang cang chua", ("955", "955 nhan"), {20, 21}),
                                      ("954 dua bo chung tu chua, con no bao nhieu", ("954", "954 dua", "LUMA 954"), {18, 19}),
                                      ("954 dua di cang chua", ("954", "954 dua"), {18, 19}), ("954 dua cang 2 cont", ("954", "954 dua"), {18, 19}),
                                      ("954 dua hang cang bao nhieu cont", ("954", "954 dua"), {18, 19}), ("955 nhan duong bien chua", ("955", "955 nhan"), {20, 21}),
                                      ("954 dua di cang, con no bao nhieu", ("954", "954 dua"), {18, 19}), ("955 nhan hang cang con no bao nhieu", ("955",), {20, 21}),
                                      ("954 dua no bao gio", ("954", "954 dua"), {18, 19}), ("954 dua con bao em chua", ("954", "954 dua"), {18, 19}),
                                      ("954 dua con nop bao nhieu", ("954", "954 dua"), {18, 19}), ("955 nhan con nop phi khong", ("955",), {20, 21}),
                                      ("LUMA dua 954 bao nhieu", ("LUMA dua 954 bao nhieu",), {18, 19}),
                                      ("LUMA 954 DUA BAO NHIEU", ("LUMA 954", "LUMA 954 DUA", "LUMA 954 DUA BAO NHIEU"), {18, 19}),
                                      ("LUMA 954 đưa bao nhiêu", ("LUMA 954", "LUMA 954 đưa bao nhiêu"), {18, 19})):
            for name in names:
                with self.subTest(question=question, name=name):
                    found, sure = search(model.BookGate(question), name)
                    self.assertFalse(sure, found)
                    self.assertTrue(set(found) & some, found)

    def test_an_earlier_reply_naming_the_goods_does_not_make_paid_a_fruit(self):
        """Bot vừa hỏi lại và kể tên hai sổ; câu sau gõ "đưa" thì chữ "dừa" trong câu bot không phải lời người hỏi."""
        history = [("954 nợ nhiêu", "Sổ LUMA 954 - DỪA hay LUMA 954 - SR?")]
        for question in ("954 dua 50tr chua", "954 đưa 50tr chưa"):
            with self.subTest(question=question):
                self.assertFalse(search(model.BookGate(question, history), "954 dừa")[1])
        self.assertEqual(search(model.BookGate("cái dừa", history), "954 dừa"), ([18], True))

    def test_paid_in_an_earlier_question_is_not_a_fruit_in_the_next_one(self):
        """Câu trước hỏi "đã đưa 50 triệu chưa"; câu sau "còn nợ bao nhiêu" mà model đưa "954 dua" thì vẫn chưa rõ sổ nào."""
        self.assertFalse(search(model.BookGate("con no bao nhieu", [("954 dua 50tr chua", "Sổ nào?")]), "954 dua")[1])
        self.assertEqual(search(model.BookGate("con thang truoc", [("954 dua no bao nhieu", "Còn nợ 5 triệu.")]), "954 dua"), ([18], True))

    def test_a_question_the_bot_failed_to_answer_follows_the_same_rules(self):
        """Lượt hỏng nay ở ngữ cảnh với câu đáp rỗng: "đưa" ở đó vẫn không thành "dừa", còn mã kèm mặt hàng gõ rõ ở đó thì câu sau dùng được."""
        for before in ("954 đưa 50tr chưa", "954 dua 50tr chua"):
            for question in ("954", "954 thì sao", "tháng này"):
                with self.subTest(before=before, question=question):
                    self.assertFalse(search(model.BookGate(question, [(before, "")]), "954 dừa")[1])
        failed = [("951 chuối còn nợ bao nhiêu", "")]
        self.assertEqual(search(model.BookGate("tháng này thôi", failed), "951 chuối"), ([15], True))
        self.assertEqual(search(model.BookGate("tháng này thôi"), "951 chuối"), ([15], False))   # không ai gõ tên đó: hỏi lại
        found, sure = search(model.BookGate("951", failed), "951")
        self.assertEqual((set(found), sure), ({15, 16}, False))
        self.assertFalse(search(model.BookGate("951 xoài", failed), "951 xoài")[1])   # câu mới nói mặt hàng không sổ nào có

    def test_the_gate_remembers_only_unsettled_names_the_asker_typed(self):
        """Bộ kiểm số chỉ cho nhắc lại các tên này (`verify._echoes`)."""
        failed = [("951 chuối còn nợ bao nhiêu", "")]
        for question, history, name, want in (("500 chuoi nợ nhiêu", (), "500 chuoi", ["500 chuoi"]),      # không sổ nào
                                              ("951 nợ nhiêu", (), "951", ["951"]),                        # nhiều sổ
                                              ("951 chuối nợ nhiêu", (), "951 chuối", []),                 # chắc một sổ
                                              ("500 chuoi nợ nhiêu", (), "501 chuoi", []),                 # model tự sửa mã
                                              ("951", [("500 chuối nợ sao", "")], "500 chuối", ["500 chuối"]),   # gõ ở câu trước
                                              ("951", failed, "951", ["951"]),
                                              ("954 dua 50tr chua", (), "sổ 954", ["sổ 954"]),             # model thêm chữ "sổ", mặt hàng: mã vẫn do người hỏi gõ
                                              ("954 dua 50tr chua", (), "954 dừa", ["954 dừa"]),
                                              ("tháng này", [("954 dua 50tr chua", "")], "sổ 954", ["sổ 954"]),
                                              ("1954 nợ nhiêu", (), "sổ 954", []), ("954 dua 50tr chua", (), "MẪU 954", [])):
            with self.subTest(question=question, name=name):
                gate = model.BookGate(question, history)
                search(gate, name)
                self.assertEqual(gate.unclear, want)

    def test_a_ledger_named_with_plain_letters_is_still_found_by_its_whole_name(self):
        rows = [book(1, "KEPO -DUA 949", None, "Dừa"), book(2, "KEPO - SR", None, "Sầu riêng")]
        self.assertEqual([(row["id"], sure) for found, sure in [chon_so.find("KEPO -DUA 949", rows)] for row, _, _ in found], [(1, True)])
        self.assertEqual(chon_so.agreed("đúng", "KEPO", rows, "kepo hn", "Không thấy đúng tên đó. Sổ KEPO -DUA 949 (mã 1)?"), 1)
        self.assertFalse(chon_so.find("KEPO đưa 949", rows)[1])
        by_road = [book(1, "LUMA 954 - DỪA", "LUMA 954", "Dừa", "BO"), book(2, "LUMA 954 - SR", "LUMA 954", "Sầu riêng", "BO")]
        self.assertTrue(chon_so.find("954 dua duong bo no bao nhieu", by_road)[1])
        rows = [book(1, "KEPO -DUA", None, "Dừa"), book(2, "KEPO - SR", None, "Sầu riêng")]
        self.assertTrue(chon_so.find("KEPO -DUA Dừa", rows)[1])   # tên sổ kèm mặt hàng: nói hai lần cùng một thứ
        # câu của bot: chữ sau tên sổ không làm "DUA" thành "đưa"
        self.assertEqual(chon_so.agreed("đúng", "KEPO", rows, "kepo hn", "Không thấy đúng tên đó. Sổ KEPO -DUA (mã 1)?"), 1)
        self.assertTrue(chon_so.typed("KEPO DUA", "cái đầu", "kepo nợ nhiêu", "Sổ KEPO -DUA hay KEPO - SR?"))

    def test_a_person_named_like_a_fruit_is_part_of_the_name(self):
        rows = [book(1, "KHOA NHÂN 962", None, "Mít"), book(2, "TOPA 963", None, "Nhãn")]
        self.assertTrue(chon_so.find("khoa nhân 962", rows)[1])
        self.assertFalse(chon_so.find("khoa 962", rows)[1])
        self.assertTrue(chon_so.find(chon_so.widen("962 khoa nhân nợ nhiêu", "962", rows), rows)[1])

    def test_the_goods_themselves_still_pick_the_book(self):
        for question, name, ident in (("954 dừa bao nhiêu", "954", 18), ("954 DUA NO BAO NHIEU", "954", 18), ("CONG NO 954 DUA", "CONG NO 954 DUA", 18),
                                      ("955 nhãn nợ nhiêu", "955 nhãn", 20), ("955 nhan con no khong", "955", 20), ("luma dua no bao nhieu", "luma", 18),
                                      ("954 dua cang con bao nhieu", "954", 18), ("954 dua, 955 mit no bao nhieu", "954", 18), ("961 buoi", "961", 22),
                                      ("954 dua duong bien no nhieu khong", "954", 18), ("954 dua cang", "954", 18),
                                      ("954 dua duong bien no bao nhieu", "954", 18), ("954 dua cang con no thang nao", "954", 18), ("954 dua no", "954 dua no", 18)):
            with self.subTest(question=question):
                self.assertEqual(search(model.BookGate(question), name), ([ident], True))


class AgreedTest(unittest.TestCase):
    ASK = "Không thấy đúng tên đó. Sổ SAO 泛星?"

    def test_yes_picks_the_one_book_the_bot_named(self):
        self.assertEqual(chon_so.agreed("đúng", "SAO", ROWS, "sao hn nợ nhiêu", self.ASK), 7)
        self.assertEqual(chon_so.agreed("ừ", "a khang hn", ROWS, "a khang hn trả nợ chưa", 'Không thấy "a khang hn". Sổ A KHANG 913 / A KHANG 976?'), 13)
        self.assertEqual(chon_so.agreed("đúng rồi", "sao đường bộ", ROWS, "", "Sổ DUONG BO SAO 泛星 956?"), 8)   # không lẫn sang SAO 泛星

    def test_anything_new_in_the_question_or_two_books_named_is_not_a_yes(self):
        two = "Bạn hỏi sổ nào? SAO 泛星 hay DUONG BO SAO 泛星 956"
        for question, name, said in (("đúng", "SAO", two), ("đúng", "SAO", "Sổ SAO hoặc DUONG BO SAO 泛星 956?"), ("không phải", "SAO", self.ASK),
                                     ("đúng không", "SAO", self.ASK), ("đúng, nebo", "SAO", self.ASK), ("đúng", "SAO", "SAO, DUONG BO SAO 泛星 956?"),
                                     ("sao nợ bao nhiêu", "SAO", self.ASK), ("cái đường bộ", "SAO", self.ASK), ("956", "SAO", self.ASK),
                                     ("đúng", "TRUC", self.ASK), ("đúng", "SAO", ""), ("đúng", "", self.ASK), ("đúng", "SAO", "Bạn nói rõ tên nhé?")):
            with self.subTest(question=question, name=name, said=said):
                self.assertIsNone(chon_so.agreed(question, name, ROWS, "sao hn nợ nhiêu", said))


    def test_words_that_are_not_a_customer_name(self):
        for text in ("sầu riêng", "khách sầu riêng đường bộ", "dừa cảng", "khách nợ nhiều nhất", "công nợ hôm nay", "danh sách khách nợ", "tổng nợ tháng này", "dua hau", ""):
            self.assertFalse(ten_khach.is_name(text), text)
        for text in ("907", "907 chuối", "zeta", "khách zeta", "công sách", "sách", "泛星", "KH01", "dưa", "a", "B NHẤT - SR"):
            self.assertTrue(ten_khach.is_name(text), text)
        self.assertEqual(chon_so.ALL_GOODS - {ten_khach._plain(goods) for goods in ten_khach.GOODS}, {"nhan"})   # "nhan" không dấu có thể là Nhân

    def test_personal_names_are_names_with_or_without_accents(self):
        """Tên chưa có sổ nào là tên phải đóng, nên thử cả lớp tên người, không chỉ tên trong sổ (phiên review PR 1186)."""
        names = ["An", "Bảo", "Bình", "Cang", "Chi", "Công", "Cường", "Danh", "Dũng", "Đăng", "Đặng", "Đức", "Giang", "Hà", "Hải", "Hân", "Hàn", "Hạnh", "Hiếu", "Hoa", "Hòa", "Hùng", "Khang", "Kim", "Lâu", "Lan", "Lễ", "Linh", "Long", "Mai", "Mây", "Minh", "Mười", "Năm", "Nga", "Nhàn", "Nhân", "Nhật", "Nhi", "Nhung", "Như", "Phi", "Phú", "Quế", "Sáu", "Sơn", "Tám", "Tâm", "Thanh", "Thắng", "Thu", "Thương", "Tiên", "Tín", "Tống", "Trà", "Trí", "Tú", "Tuân", "Tuấn", "Tý", "Út", "Vân", "Ái", "Ba", "Lý", "Ngô"]
        for name in names:
            bare = ten_khach._plain(name)
            for text in (name, bare, f"khách {name}", f"anh {bare}", f"cty {name} Bảo", f"{name} dừa", f"{bare} sr"):
                self.assertTrue(ten_khach.is_name(text), text)


class GateTest(unittest.TestCase):
    def test_a_customer_whose_name_has_a_list_word_is_still_one_customer(self):
        """Tên sổ có chữ "ai", "nhất": model tìm tên đầy đủ hơn chữ người hỏi gõ thì câu vẫn hỏi một khách, không phải "ai", "nhiều nhất". Câu về nhiều
        khách thì tên phải thấy được trong danh sách đã tra mới là tên lấy từ danh sách."""
        rows = [*ROWS, book(30, "LOLO AI TANK 905", None, "Dừa"), book(31, "B NHẤT HTH906", None, "Sầu riêng")]
        for question, name, shut in (("lolo ai dua no bao nhieu", "LOLO AI TANK 905", True), ("b nhat no bao nhieu", "B NHẤT HTH906", True),
                                     ("ai nợ nhiều nhất", "LOLO AI TANK 905", False), ("khách nào nợ nhiều nhất", "B NHẤT HTH906", False),
                                     ("top 5 khách nợ", "B NHẤT HTH906", False)):
            with self.subTest(question=question):
                ctx = context()
                ctx.memo[("customers", ())] = {"customers": rows}
                gate = model.BookGate(question)
                found, _ = model.run_tool(ctx, "tim_khach", {"ten": name}, [], 1, gate)
                listed = {"khach": [{"khach_id": 30, "ten": name, "no_vnd": "1000"}]}
                gate.seen("tim_khach", found, [listed])
                self.assertEqual((found["can_chon"], gate.shut), (True, shut))
                gate.seen("tim_khach", found, [{"khach": [{"khach_id": 32, "ten": "ZETA"}]}])   # tên không ở danh sách nào: của người hỏi
                self.assertTrue(gate.shut)

    def test_a_name_contained_in_another_book_is_not_a_choice(self):
        """Câu "sao nợ bao nhiêu" có nguyên tên sổ SAO, nhưng sổ đường bộ cũng tên đó: vẫn phải hỏi. Câu có đủ tên một sổ cũng vậy: sổ chỉ mở khi lần tìm ra
        chắc (người dùng chốt 26/12/2026)."""
        rows = [{"khach_id": 7, "ten": "SAO", "mat_hang": "Sầu riêng", "van_chuyen": "CANG"},
                {"khach_id": 8, "ten": "DUONG BO SAO 956", "mat_hang": "Sầu riêng", "van_chuyen": "BO"}]
        gate = model.BookGate("sao nợ bao nhiêu")
        gate.seen("tim_khach", {"khach": rows, "can_chon": True})
        self.assertTrue(gate.blocks("no_khach", {"khach_id": 7}))
        self.assertTrue(gate.blocks("so_cont_khach", {"khach_id": 8}))
        gate = model.BookGate("DUONG BO SAO 956 nợ bao nhiêu")
        gate.seen("tim_khach", {"khach": rows, "can_chon": True})
        self.assertEqual((gate.blocks("no_khach", {"khach_id": 7}), gate.blocks("no_khach", {"khach_id": 8})), (True, True))
        gate = model.BookGate("DUONG BO SAO 956 nợ bao nhiêu")
        gate.seen("tim_khach", {"khach": rows[1:], "can_chon": False})
        self.assertFalse(gate.blocks("no_khach", {"khach_id": 8}))

    def test_gate_gives_the_tool_the_full_name_the_asker_typed(self):
        gate = model.BookGate("trúc chuối còn nợ bao nhiêu")
        self.assertEqual(gate.asked_name({"ten": "trúc"}, ROWS), {"ten": "trúc chuoi"})
        self.assertEqual(gate.asked_name({"ten": 5}, ROWS), {"ten": 5})

    def test_a_name_the_model_changed_by_itself_is_never_sure(self):
        """Người hỏi gõ "mau linh 908", model gọi với "mau linh 907": đúng một sổ khớp nhưng không phải chữ người hỏi gõ, nên vẫn hỏi."""
        ctx = tools.Context(None, None, now=0)
        ctx.memo[("customers", ())] = {"customers": ROWS}

        def pick(question, name, history=()):
            found, _ = tools.run(ctx, "tim_khach", model.BookGate(question, history).asked_name({"ten": name}, ROWS))
            return [row["khach_id"] for row in found["khach"]], found["can_chon"]

        self.assertEqual(pick("mau linh 908 nợ nhiêu", "mau linh 907"), ([1], True))
        self.assertEqual(pick("truk nợ nhiêu", "TRUC"), ([3], True))
        self.assertEqual(pick("maulinh 907 nợ nhiêu", "MAU LINH HTH907"), ([1], False))                        # viết khác nhưng cùng mã
        self.assertEqual(pick("mau linh sr cảng nợ nhiêu", "mau linh sầu riêng đi cảng"), ([1], False))        # viết khác, cùng mặt hàng
        self.assertEqual(pick("泛星公路还欠多少", "DUONG BO SAO 泛星 956"), ([8], True))                          # chữ Hán không nói cảng hay bộ
        self.assertEqual(pick("cái đầu", "MAU LINH HTH907", [("mau linh", "MAU LINH HTH907 hay MAU LINH HTH992?")]), ([1], False))

    def test_a_name_no_book_has_opens_no_book(self):
        """Câu Zalo 24/12/2026: `tim_khach` trả rỗng ba lần rồi model tự lấy một sổ trong danh sách nợ. Tìm không ra thì chưa sổ nào
        được chọn: công cụ theo khách không chạy, trừ sổ tìm ra chắc sau đó hay mã sổ người hỏi gõ."""
        gate = model.BookGate("zzzzzz nợ nhiêu, trúc nợ nhiêu, sổ 9 nữa")
        self.assertFalse(gate.blocks("no_khach", {"khach_id": 7}))   # chưa tìm tên nào: sổ lấy từ danh sách vẫn tra được
        missed, _ = tools.run(context(), "tim_khach", {"ten": "zzzzzz"})
        self.assertEqual((missed["so_ket_qua"], missed["can_chon"]), (0, True))   # lời dặn của bot: can_chon=false là đã chắc, trả lời luôn
        self.assertIn("không tự chọn", missed["goi_y"])
        self.assertEqual(search(gate, "zzzzzz"), ([], False))
        self.assertTrue(gate.blocks("no_khach", {"khach_id": 7}))
        self.assertFalse(gate.blocks("danh_sach_khach", {}))
        self.assertFalse(gate.blocks("bang_thu", {"thang": "2026-12"}))   # cả tháng, không theo sổ nào
        self.assertFalse(gate.blocks("no_khach", {"khach_id": 9}))
        self.assertTrue(gate.blocks("no_khach", {"khach_id": ".+"}))   # tham số lạ không được tính là mã sổ người hỏi gõ
        result, error = model.run_tool(context(), "no_khach", {"khach_id": 7}, [], 2, gate)
        self.assertTrue(error)
        self.assertEqual(result["loi"], "chua_chon_so")
        self.assertIn("do bạn tự chọn", result["goi_y"])
        self.assertEqual(search(gate, "trúc"), ([3], True))
        self.assertEqual((gate.blocks("no_khach", {"khach_id": 3}), gate.blocks("no_khach", {"khach_id": 7})), (False, True))

    def test_an_unsure_name_opens_neither_the_suggestions_nor_another_book(self):
        """"951 hn": bot đưa sổ 15, 16 để hỏi; sổ 7 model lấy ở chỗ khác cũng chưa ai chọn. Sổ khác tìm ra chắc thì vẫn tra."""
        gate = model.BookGate("951 hn nợ nhiêu, trúc nợ nhiêu")
        self.assertEqual(search(gate, "951 hn"), ([15, 16], False))
        self.assertEqual(search(gate, "trúc"), ([3], True))
        self.assertEqual([gate.blocks("no_khach", {"khach_id": ident}) for ident in (15, 16, 7, 3)], [True, True, True, False])
        self.assertIn("nhiều sổ khớp", gate.refusal({"khach_id": 15})["goi_y"])
        self.assertIn("do bạn tự chọn", gate.refusal({"khach_id": 7})["goi_y"])

    def test_a_book_that_was_only_a_suggestion_stays_closed_in_that_question(self):
        """Tìm "951" ra hai sổ rồi model tìm hẹp lại: vẫn hỏi người, không để model tự chọn giữa các sổ vừa gợi ý."""
        gate = model.BookGate("951 hay 951 chuối nợ nhiêu")
        self.assertEqual((search(gate, "951"), search(gate, "951 chuối")), (([15, 16], False), ([15], True)))
        self.assertTrue(gate.blocks("no_khach", {"khach_id": 15}))

    def test_two_customers_split_by_a_comma_both_open(self):
        gate = model.BookGate("951 chuối, 955 mít nợ nhiêu")
        self.assertEqual((search(gate, "951"), search(gate, "955")), (([15], True), ([21], True)))
        self.assertEqual([gate.blocks("no_khach", {"khach_id": ident}) for ident in (15, 21)], [False, False])

    def test_the_hint_says_why_the_book_is_not_sure(self):
        for name, guessed, words in (("mau linh", False, "Nhiều sổ khớp"), ("mau linh", True, "không thấy đúng tên đó"), ("a khang hn", False, "không thấy đúng tên đó")):
            with self.subTest(name=name, guessed=guessed):
                found, _ = tools.run(context(), "tim_khach", {"ten": name, **({tools.GUESSED: True} if guessed else {})})
                self.assertIn(words, found["goi_y"])

    def test_yes_reaches_the_tool_as_the_confirmed_book(self):
        gate = model.BookGate("đúng", [("sao hn nợ nhiêu", AgreedTest.ASK)])
        args = gate.asked_name({"ten": "sao", tools.AGREED: 3}, ROWS)   # tham số lạ model tự thêm thì bỏ
        self.assertEqual(args, {"ten": "sao", tools.AGREED: 7})
        ctx = tools.Context(None, None, now=0)
        ctx.memo[("customers", ())] = {"customers": ROWS}
        found, error = tools.run(ctx, "tim_khach", args)
        self.assertFalse(error)
        self.assertEqual(([row["khach_id"] for row in found["khach"]], found["can_chon"]), ([7], False))
        unsure, _ = tools.run(ctx, "tim_khach", {"ten": "sao"})
        self.assertTrue(unsure["can_chon"])
        self.assertIn("ghi tên từng sổ", unsure["goi_y"])
        self.assertIn("không thấy đúng tên", tools.run(ctx, "tim_khach", {"ten": "a khang hn"})[0]["goi_y"])


if __name__ == "__main__":
    unittest.main()
