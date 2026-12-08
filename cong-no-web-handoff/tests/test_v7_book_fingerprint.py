"""TEN-MAT-HANG-01 (B3): gợi ý sổ theo dấu vân cho chuyến bị giữ vì khác mặt hàng. Dữ liệu giả."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
from v7_book_fingerprint import Ranker, needs_suggestion, ranker_for  # noqa: E402


def placed(book, owner, origin="CANG A", carrier="TAU A", shipper="SHIP A", commodity="SẦU RIÊNG", match="COMMODITY_OK"):
    return {"customer_id": book, "customer_name": owner, "origin": origin, "destination": "CANG B", "carrier": carrier,
            "shipper": shipper, "commodity": commodity, "status": "READY", "book_match": match}


def book(book_id, commodity, **extra):
    return {"id": book_id, "name": f"SO GIA {book_id}", "status": "active", "commodity": commodity, "transport_mode": "CANG",
            "version": 3, **extra}


CUSTOMERS = [book(1, "Sầu riêng"), book(2, "Chuối"), book(5, "Sầu riêng"), book(6, "Sầu riêng"), book(7, "Sầu riêng"),
             book(8, "Sầu riêng", transport_mode="BO"), book(9, "Sầu riêng")]
ITEMS = [placed(1, "KHACH A 343"), placed(1, "KHACH A 343"), placed(5, "KHACH B GIA", origin="CANG X", carrier="TAU X"),
         placed(5, "KHACH B GIA", origin="CANG X"), placed(6, "KHACH C", origin="CANG Y", carrier="TAU Y", shipper="SHIP Y"),
         placed(7, "KHACH D", origin="CANG Z", carrier="TAU Z", shipper="SHIP Z"), placed(2, "MA 343", commodity="CHUỐI"),
         placed(8, "KHACH A 343"),
         placed(9, "KHACH A 343", match="COMMODITY_MISMATCH"), {**placed(9, "KHACH A 343"), "status": "INVALID"}]


class SuggestTests(unittest.TestCase):
    def test_best_book_first_with_reasons_only_same_commodity_sea_books_with_history(self):
        held = {**placed(2, "KHACH A 343"), "customer_id": 2}
        got = Ranker(ITEMS).suggest(held, CUSTOMERS, exclude=2)
        self.assertEqual([b["id"] for b in got], [1, 5, 6])   # 2 đang giữ, 8 đi bộ, 9 chưa có chuyến khớp: không gợi ý
        self.assertEqual(got[0], {"id": 1, "name": "SO GIA 1", "commodity": "Sầu riêng", "version": 3,
                                  "reasons": ["cùng tên", "cùng số khách", "cùng nơi đi", "cùng nơi đến", "cùng hãng tàu", "cùng shipper"]})
        self.assertEqual(got[1]["reasons"], ["cùng nơi đến", "cùng hãng tàu", "cùng shipper"])   # một chuyến của sổ 5 đi TAU A

    def test_route_and_carrier_lead_when_the_name_is_new(self):
        held = placed(2, "TEN MOI GIA", origin="CANG X", carrier="TAU X")
        self.assertEqual(Ranker(ITEMS).suggest(held, CUSTOMERS, exclude=2)[0]["id"], 5)

    def test_no_commodity_or_no_book_of_it_gives_nothing(self):
        self.assertEqual(Ranker(ITEMS).suggest(placed(2, "KHACH A 343", commodity=""), CUSTOMERS, exclude=2), [])
        self.assertEqual(Ranker(ITEMS).suggest(placed(1, "KHACH A 343", commodity="MÍT"), CUSTOMERS, exclude=1), [])
        self.assertEqual(Ranker([]).suggest(placed(2, "KHACH A 343"), CUSTOMERS, exclude=2), [])

    def test_ranker_built_once_per_queue_and_only_held_new_rows_need_it(self):
        queue = {"items": ITEMS}
        self.assertIs(ranker_for(queue), ranker_for(queue))
        self.assertIsNot(ranker_for({"items": ITEMS}), ranker_for(queue))
        self.assertTrue(needs_suggestion({"book_match": "COMMODITY_MISMATCH", "sync_state": "NEW"}))
        self.assertTrue(needs_suggestion({"book_match": "COMMODITY_MISMATCH", "sync_state": "CONFLICT"}))
        self.assertFalse(needs_suggestion({"book_match": "COMMODITY_OK", "sync_state": "NEW"}))
        self.assertFalse(needs_suggestion({"book_match": "COMMODITY_MISMATCH", "sync_state": "WAITING"}))


if __name__ == "__main__":
    unittest.main()
