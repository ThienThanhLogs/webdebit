"""THU-TU-TAU-01: số dòng booking của từng chuyến, để trang xếp container cùng tàu liền nhau. Dữ liệu giả, không đọc DB."""

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))
import v7_api_sheet
from v7_ship_order import ship_order


def booking(*rows):
    return {"rows": [{"source_row": row, "container": container, "event_date": day, "status": status} for row, container, day, status in
                     [(*row, "READY") if len(row) == 3 else row for row in rows]]}


def trip(number, container, day, month="2026-12-01", **extra):
    return {"id": number, "container": container, "event_date": day, "month": month, "status": "confirmed", **extra}


def legacy(number, month="2026-12-01", current=None, display=None, kind="trip"):
    return {"id": number, "kind": kind, "month": month, "editable": current is not None, "current": current, "display": display or {}}


class ShipOrderTests(unittest.TestCase):
    def test_trips_take_the_row_of_the_booking_file_even_when_dates_interleave(self):
        snapshot = booking((10, "MAUU0000001", "2026-12-02"), (11, "MAUU0000002", "2026-12-07"), (12, "MAUU0000003", "2026-12-03"))
        ledger = {"trips": [trip(1, "MAUU0000003", "2026-12-03"), trip(2, "mauu 0000002", "2026-12-07"), trip(3, "MAUU0000001", "2026-12-02")]}
        self.assertEqual(ship_order(snapshot, ledger), {"trip-1": 12, "trip-2": 11, "trip-3": 10})

    def test_original_book_rows_use_the_corrected_cells_then_the_sheet_cells(self):
        snapshot = booking((5, "MAUU0000005", "2026-12-05"), (6, "MAUU0000006", "2026-12-06"))
        ledger = {"legacy_rows": [
            legacy(1, current={"container": "MAUU0000006", "event_date": "2026-12-06"}, display={"container": "SAIU0000000", "date": "2026-12-06"}),
            legacy(2, display={"container": "MAUU0000005", "date": "2026-12-05"}),
            legacy(3, kind="receipt", display={"container": "MAUU0000005", "date": "2026-12-05"}),
            legacy(4, current={"container": "MAUU0000005", "event_date": "2026-12-05", "deleted": True})]}
        self.assertEqual(ship_order(snapshot, ledger), {"legacy-1": 6, "legacy-2": 5})

    def test_container_used_again_takes_the_closest_date_within_three_days(self):
        snapshot = booking((1, "MAUU0000001", "2026-11-01"), (20, "MAUU0000001", "2026-12-10"), (21, "MAUU0000001", "2026-12-12"))
        ledger = {"trips": [trip(1, "MAUU0000001", "2026-12-12"), trip(2, "MAUU0000001", "2026-11-03", "2026-11-01"),
                            trip(3, "MAUU0000001", "2026-10-01", "2026-10-01")]}
        self.assertEqual(ship_order(snapshot, ledger), {"trip-1": 21, "trip-2": 1})

    def test_month_mostly_missing_from_booking_stays_by_date(self):
        # Sổ xe, tháng trước khi có file booking: một chuyến tình cờ khớp không được nhảy lên đầu bảng.
        snapshot = booking((7, "MAUU0000001", "2026-12-20"), (8, "MAUU0000002", "2026-11-20"))
        december = [trip(1, "MAUU0000001", "2026-12-20"), trip(2, "51C00001", "2026-12-01"), trip(3, "51C00002", "2026-12-02")]
        november = [trip(4, "MAUU0000002", "2026-11-20", "2026-11-01"), trip(5, "MAUU0000009", "2026-11-02", "2026-11-01")]
        self.assertEqual(ship_order(snapshot, {"trips": december + november}), {"trip-4": 8}, "tháng 11 đủ một nửa, tháng 12 thì không")
        # Phí lẻ không có container và chuyến đã xóa không tính vào số chuyến của tháng.
        loose = [trip(6, None, None), trip(7, "", "2026-12-03"), trip(8, "51C00003", "2026-12-03", deleted=True)]
        self.assertEqual(ship_order(snapshot, {"trips": december[:2] + loose}), {"trip-1": 7})

    def test_cancelled_booking_row_still_gives_the_place_and_rows_without_date_do_not(self):
        snapshot = booking((3, "MAUU0000001", "2026-12-02", "CANCELLED"), (4, "MAUU0000002", None, "INVALID"))
        self.assertEqual(ship_order(snapshot, {"trips": [trip(1, "MAUU0000001", "2026-12-02"), trip(2, "MAUU0000002", "2026-12-02")]}), {"trip-1": 3})

    def test_new_snapshot_replaces_the_remembered_one(self):
        ledger = {"trips": [trip(1, "MAUU0000001", "2026-12-02")]}
        self.assertEqual(ship_order(booking((3, "MAUU0000001", "2026-12-02")), ledger), {"trip-1": 3})
        self.assertEqual(ship_order(booking((9, "MAUU0000001", "2026-12-02")), ledger), {"trip-1": 9})

    def test_get_ledger_carries_the_order_for_every_book_and_none_when_booking_is_unreadable(self):
        part = next(item for item in v7_api_sheet.PROJECTION_PARTS if item[0] == "ship_order")
        self.assertEqual(part, ("ship_order", "ship_order_projection", None))
        ledger = {"customer_id": 987, "trips": [trip(1, "MAUU0000001", "2026-12-02")]}
        with patch.object(v7_api_sheet, "cached_load", return_value=booking((3, "MAUU0000001", "2026-12-02"))):
            self.assertEqual(v7_api_sheet.ship_order_projection(None, ledger, "test"), {"trip-1": 3})
        with patch.object(v7_api_sheet, "cached_load", side_effect=ValueError("Sheet snapshot unavailable")), self.assertRaises(ValueError):
            v7_api_sheet.ship_order_projection(None, ledger, "test")   # _run_projections đổi thành None và không giữ bản thiếu


if __name__ == "__main__":
    unittest.main()
