"""MAY-NHAN-TEN-01: máy nhận tên chủ hàng viết khác (cùng tên gốc, cùng số) và gợi ý sổ cho trang Khách. Tên đều là tên giả."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "web"))
from v7_booking_name_match import (
    Matcher,
    book_labels,
    name_key,
    profiles,
    same_name,
    suggest_book,
)


def book(id, name, mode="CANG", commodity=None, **extra):
    return {"id": id, "name": name, "status": "active", "transport_mode": mode, "commodity": commodity, **extra}


def trip(book_id, owner, origin="KHO GIA 1", shipper="SHIPPER GIA 1", commodity="DỪA"):
    return {"customer_id": book_id, "status": "READY", "customer_name": owner, "origin": origin, "shipper": shipper, "commodity": commodity}


class NameKeyTests(unittest.TestCase):
    def test_base_drops_marks_codes_chinese_and_numbers(self):
        key = name_key("Khách Giá 阿明 HTH231 - 318")
        self.assertEqual(key.base, "KHACHGIA")
        self.assertEqual(key.numbers, {"231", "318"})
        self.assertEqual(name_key("ĐÔNG GIÁ 007").numbers, {"7"}, "bỏ số 0 đầu; Đ thành D")
        self.assertEqual(name_key("ĐÔNG GIÁ").base, "DONGGIA")

    def test_same_name_only_at_a_word_end(self):
        self.assertTrue(same_name(name_key("KHACH GIA 321"), name_key("KHACH GIA 321- VIET DUA")))
        self.assertTrue(same_name(name_key("LIN GIA 林 HTH226"), name_key("LINGIA 林 125+126 CHUOI")), "dấu cách khác nhau")
        self.assertFalse(same_name(name_key("A GI 318"), name_key("A GIANG 325")), "A GI không là đầu A GIANG")
        self.assertFalse(same_name(name_key("KK 402"), name_key("KK - DUA")), "tên gốc dưới 3 chữ cái")
        self.assertFalse(same_name(name_key("HTH384"), name_key("HTH384")), "chỉ có mã")


BOOKS = (book(1, "KHACH GIA 321- DUA", commodity="Dừa"), book(2, "KHACH GIA 413"), book(3, "LIN GIA 林 125+126 CHUOI"),
         book(4, "KHACH BO GIA 77", mode="BO"), book(5, "KHACH CU GIA 55", archived=True),
         book(6, "MAI GIA HTH231"), book(7, "MAI GIA HTH231 - XOAI"),
         book(8, "TRUC GIA-SR", booking_names=["TRUC GIA 阿 640"]))
# Các chuyến của tên đang xét (chỉ chuyến biển), như `unmapped` gom.
SEEN = {"commodities": {"Dừa"}, "origins": {"kho gia 1"}, "shippers": {"SHIPPER GIA 9"}}


class VariantTests(unittest.TestCase):
    def setUp(self):
        self.matcher = Matcher(BOOKS)

    def pick(self, owner):
        found = self.matcher.variant_book(owner)
        return found and found["id"]

    def test_same_base_and_same_number_on_exactly_one_sea_book(self):
        self.assertEqual(self.pick("KHACH GIA 阿 321"), 1)
        self.assertEqual(self.pick("KHÁCH  GIÁ HTH413"), 2)
        self.assertEqual(self.pick("LIN GIA 林 126"), 3, "số nằm trong các số của tên sổ")
        self.assertEqual(self.pick("TRUC GIA 640"), 8, "tên gán trên web cũng là tên của sổ")

    def test_number_differs_missing_or_ambiguous_is_left_to_a_person(self):
        self.assertIsNone(self.pick("KHACH GIA 325"), "khác số: nhiều khách có sổ riêng từng số")
        self.assertIsNone(self.pick("KHACH GIA"), "không số")
        self.assertIsNone(self.pick("MAI GIA 231"), "hai sổ cùng tên cùng số")
        self.assertIsNone(self.pick("KHACH BO GIA 77"), "sổ đi bộ không nhận chuyến biển")
        self.assertIsNone(self.pick("KHACH CU GIA 55"), "sổ lưu trữ")

    def test_alias_table_names_point_to_their_book(self):
        matcher = Matcher([book(1, "SO GIA KHAC TEN")], {"PHONG GIA 88": "SO GIA KHAC TEN"})
        self.assertEqual(matcher.variant_book("PHONG GIA 阿 88")["id"], 1)
        self.assertEqual(book_labels([book(1, "SO GIA KHAC TEN")], {"PHONG GIA 88": "so gia khac ten"})[1], ["SO GIA KHAC TEN", "PHONG GIA 88"])


class SuggestTests(unittest.TestCase):
    def suggest(self, owner, books, trips, seen, family="BIEN"):
        return suggest_book(owner, family, books, profiles(trips, ["KHÁC"]), book_labels(books), seen)

    def test_same_base_commodity_and_origin_with_number_warning(self):
        books = [book(1, "KHACH GIA 318", commodity="Dừa"), book(2, "KHACH KHAC GIA", commodity="Dừa")]
        trips = [trip(1, "KHACH GIA 318"), trip(2, "KHACH KHAC GIA")]   # sổ 2 cùng nơi đi nhưng khác tên: không gợi ý
        self.assertEqual(self.suggest("KHACH GIA 325", books, trips, SEEN),
                         {"customer_id": 1, "reasons": ["name", "commodity", "origin"], "numbers": {"book": ["318"], "owner": ["325"]}})

    def test_other_commodity_or_nothing_in_common_is_not_suggested(self):
        books = [book(1, "KHACH GIA-SR", commodity="Sầu riêng")]
        self.assertIsNone(self.suggest("KHACH GIA 9", books, [trip(1, "KHACH GIA 1", commodity="SẦU RIÊNG")], SEEN))
        books = [book(1, "KHACH GIA-DUA", commodity="Dừa")]
        self.assertIsNone(self.suggest("KHACH GIA 9", books, [trip(1, "KHACH GIA 1", origin="KHO KHAC", shipper="SHIPPER KHAC")], SEEN),
                          "sổ đã có chuyến mà không cùng nơi đi hay shipper")

    def test_book_without_trips_needs_only_the_name(self):
        result = self.suggest("KHACH GIA MOI 5", [book(1, "KHACH GIA MOI- DUA", commodity="Dừa")], [], SEEN)
        self.assertEqual((result["customer_id"], result["reasons"], result["numbers"]), (1, ["name", "commodity"], None))

    def test_two_equally_good_books_are_not_guessed_and_the_better_one_wins(self):
        books = [book(1, "XIE GIA 363", commodity="Dừa"), book(2, "XIE GIA 415", commodity="Dừa")]
        trips = [trip(1, "XIE GIA 363"), trip(2, "XIE GIA 415")]
        self.assertIsNone(self.suggest("XIE GIA 382", books, trips, SEEN))
        trips = [trip(1, "XIE GIA 363"), trip(2, "XIE GIA 415", shipper="SHIPPER GIA 9")]
        self.assertEqual(self.suggest("XIE GIA 382", books, trips, SEEN)["customer_id"], 2)

    def test_road_owner_by_name_only_on_road_books(self):
        books = [book(1, "KHO GIA- BO", mode="BO"), book(2, "KHO GIA- DUA", mode="CANG")]
        result = self.suggest("KHO GIA", books, [], {}, family="BO")
        self.assertEqual((result["customer_id"], result["reasons"]), (1, ["name"]))

    def test_profiles_skip_unknown_commodity_and_unmatched_rows(self):
        found = profiles([trip(1, "A GIA", commodity="KHÁC"), trip(None, "B GIA"), {**trip(1, "C GIA"), "status": "INVALID"}], ["KHÁC"])
        self.assertEqual((set(found), found[1].trips, dict(found[1].commodities), found[1].owners), ({1}, 1, {}, {"A GIA"}))


if __name__ == "__main__":
    unittest.main()
