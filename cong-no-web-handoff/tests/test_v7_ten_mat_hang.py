"""TEN-MAT-HANG-01: giữ chuyến khi booking đổi tên chủ hàng (A), một tên nhiều sổ theo mặt hàng (B2). Dữ liệu giả."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_sheet_queue  # noqa: E402
from v7_booking_name_split import Routes  # noqa: E402


def row(container="CONT1", customer_id=2, status="READY", book_match="COMMODITY_MISMATCH", date="2026-12-06", booking="BK1"):
    return {"container": container, "customer_id": customer_id, "status": status, "book_match": book_match,
            "event_date": date, "booking": booking, "customer_name": "MA 999"}


def trip(trip_id=7, container="CONT1", date="2026-12-06", booking="BK1"):
    return {"id": trip_id, "container": container, "event_date": date, "booking": booking, "note": "Chuyến đồng bộ",
            "status": "confirmed", "month": "2026-12-01", "info_editable": True}


class RemovedWhenOwnerRenamedTests(unittest.TestCase):
    """Sổ 1 có chuyến máy đã dán; booking đổi tên chủ hàng, dòng nay gắn sổ 2."""

    def setUp(self):
        self.ledger = {"customer_id": 1, "trips": [trip()], "events": []}

    def removed(self, *rows):
        return [item["trip_id"] for item in v7_sheet_queue.removed_trips({"items": list(rows)}, self.ledger)]

    def test_row_now_held_in_other_book_for_commodity_keeps_the_trip(self):
        self.assertEqual(self.removed(row(book_match="COMMODITY_MISMATCH")), [])
        self.assertEqual(self.removed(row(book_match="COMMODITY_UNKNOWN")), [])
        self.assertEqual(self.removed(row(book_match="ROAD_BOOK")), [])

    def test_row_another_book_takes_for_sure_still_moves_the_trip(self):
        self.assertEqual(self.removed(row(book_match="COMMODITY_OK")), [7])

    def test_incomplete_row_with_blank_owner_keeps_the_trip(self):
        blank = {**row(customer_id=None, book_match=None, status="NO_CUSTOMER"), "customer_name": ""}
        # Một dòng READY khác để hàng chờ không rỗng (hàng chờ rỗng thì không báo gì, luật cũ).
        self.assertEqual(self.removed(blank, row(container="OTHER", book_match="COMMODITY_OK")), [])

    def test_row_really_gone_is_still_flagged(self):
        self.assertEqual(self.removed(row(container="OTHER", customer_id=1, book_match="COMMODITY_OK")), [7])

    def test_same_booking_far_date_keeps_and_other_booking_far_date_does_not(self):
        self.assertEqual(self.removed(row(date="2026-12-20")), [])
        self.assertEqual(self.removed(row(date="2026-12-20", booking="BK9")), [7])


def book(book_id, name, commodity, mode="CANG", names=(), **extra):
    return {"id": book_id, "name": name, "status": "active", "commodity": commodity, "transport_mode": mode,
            "booking_names": list(names), **extra}


def queue(customers, *rows, aliases=None):
    snapshot = {"sha256": "a" * 64, "customer_aliases": aliases or {},
                "rows": [{"source_row": n, "container": f"CONT{n}", "event_date": "2026-12-06", "status": "READY",
                          "customer_name": owner, "commodity": commodity} for n, (owner, commodity) in enumerate(rows, 1)]}
    items = v7_sheet_queue.build_queue(snapshot, customers, {"cutover_id": 1})["items"]
    return [(item["customer_id"], item["book_match"]) for item in items]


class BookByCommodityTests(unittest.TestCase):
    """B2: tên dẫn tới nhiều sổ của một khách tách theo mặt hàng, máy chọn sổ cùng mặt hàng."""

    durian, banana = book(1, "KHACH SR", "Sầu riêng"), book(2, "KHACH CHUOI", "Chuối", names=["MA 343"])

    def test_web_name_on_one_book_and_sheet_alias_on_another(self):
        rows = (("MA 343", "SẦU RIÊNG"), ("ma  343", "Chuối"), ("MA 343", "XOÀI"), ("MA 343", "KHÁC"))
        self.assertEqual(queue([self.durian, self.banana], *rows, aliases={"MA 343": "KHACH SR"}),
                         [(1, "COMMODITY_OK"), (2, "COMMODITY_OK"), (2, "COMMODITY_MISMATCH"), (2, "COMMODITY_UNKNOWN")])

    def test_same_name_held_by_two_books(self):
        durian = {**self.durian, "booking_names": ["MA 343"]}
        self.assertEqual(queue([durian, self.banana], ("MA 343", "SẦU RIÊNG"), ("MA 343", "CHUỐI"), ("MA 343", "XOÀI")),
                         [(1, "COMMODITY_OK"), (2, "COMMODITY_OK"), (None, None)])

    def test_matching_row_keeps_its_book_and_road_or_archived_books_never_take(self):
        road, stored = book(3, "KHACH BO", "Xoài", "BO", ["MA 343"]), book(4, "KHACH CU", "Xoài", names=["MA 343"], archived=True)
        self.assertEqual(queue([self.durian, self.banana, road, stored], ("KHACH SR", "SẦU RIÊNG"), ("MA 343", "XOÀI")),
                         [(1, "COMMODITY_OK"), (2, "COMMODITY_MISMATCH")])

    def test_two_books_of_the_row_commodity_stay_unresolved(self):
        durian, durian_b = {**self.durian, "booking_names": ["MA 343"]}, book(6, "KHACH SR B", "Sầu riêng", names=["MA 343"])
        self.assertEqual(queue([durian, durian_b, self.banana], ("MA 343", "SẦU RIÊNG"), ("MA 343", "CHUỐI")),
                         [(None, None), (2, "COMMODITY_OK")])

    def test_ps_rows_split_only_between_books_of_different_commodities(self):
        routes = Routes([self.durian, self.banana], {"MA 343": "KHACH SR"})
        self.assertEqual(sorted(routes.split_books("ma 343")), [1, 2])
        plain = Routes([{**self.durian, "commodity": None}, self.banana], {"MA 343": "KHACH SR"})
        self.assertEqual(plain.split_books("MA 343"), [])
        self.assertEqual(Routes([self.durian, self.banana], {}).split_books("MA 343"), [])


if __name__ == "__main__":
    unittest.main()
