"""THEO-BOOKING-01, bản 26/12/2026: chuyến có tiền sang tháng khác theo Sheet thì GET sổ cho biết các tháng đã rời, số tiền lúc rời."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))

import v7_api_handle
from v7_sheet_moves import sheet_moves


def by_sheet(old: str, new: str, vnd: str | None = "125", trip: int = 9) -> dict:
    money = {} if vnd is None else {"moved_vnd": vnd}
    return {"kind": "sheet_conflict_resolved", "before": {"field": "event_date", "value": old, "target": {"kind": "trip", "id": trip}},
            "after": {"field": "event_date", "decision": "use_sheet", "target": {"kind": "trip", "id": trip}, "target_value": new, "sheet_value": new,
                      "moved_from_month": old[:7] + "-01", "moved_to_month": new[:7] + "-01", **money}}


def by_hand(old: str, new: str, trip: int = 9) -> dict:
    return {"kind": "trip_edit", "before": {"trip": {"id": trip, "field": "event_date", "value": old}},
            "after": {"trip": {"id": trip, "field": "event_date", "value": new}, "moved_from_month": old[:7] + "-01", "moved_to_month": new[:7] + "-01"}}


def left(day: str, vnd: str = "125") -> dict:
    return {"month": day[:7] + "-01", "date": day, "amount_vnd": vnd}


class SheetMovesTests(unittest.TestCase):
    def moves(self, month: str, *newest_first: dict, **trip: object) -> list[dict] | None:
        return sheet_moves({"trips": [{"id": 9, "month": month + "-01", **trip}], "events": list(newest_first)}).get(9)

    def test_names_the_month_left_its_old_date_and_the_amount(self):
        self.assertEqual(self.moves("2026-12", by_sheet("2026-11-30", "2026-12-02")), [left("2026-11-30")])

    def test_two_moves_by_the_sheet_name_both_months_newest_first(self):
        events = by_sheet("2026-11-30", "2026-12-02", "130"), by_sheet("2026-10-31", "2026-11-30")
        self.assertEqual(self.moves("2026-12", *events), [left("2026-11-30", "130"), left("2026-10-31")])

    def test_nothing_when_the_trip_is_back_where_it_started(self):
        self.assertIsNone(self.moves("2026-11", by_sheet("2026-12-02", "2026-11-30"), by_sheet("2026-11-30", "2026-12-02")))
        again = by_sheet("2026-11-30", "2026-12-02"), by_sheet("2026-12-02", "2026-11-30"), by_sheet("2026-11-29", "2026-12-02")
        self.assertEqual(self.moves("2026-12", *again), [left("2026-11-30")])   # đi, về, lại đi: tháng 11 ghi một lần, theo lần sau cùng

    def test_a_person_moving_the_trip_ends_the_chain(self):
        self.assertIsNone(self.moves("2027-01", by_hand("2026-12-02", "2027-01-03"), by_sheet("2026-11-30", "2026-12-02")))
        self.assertEqual(self.moves("2026-12", by_sheet("2026-11-30", "2026-12-02"), by_hand("2026-10-31", "2026-11-30")), [left("2026-11-30")])

    def test_a_trip_that_was_not_debt_yet_an_old_event_and_a_deleted_trip_have_no_label(self):
        self.assertIsNone(self.moves("2026-12", by_sheet("2026-11-30", "2026-12-02", None)))
        self.assertIsNone(self.moves("2026-12", by_sheet("2026-11-30", "2026-12-02"), deleted=True))
        self.assertIsNone(self.moves("2026-12", by_sheet("2026-11-30", "2026-12-02", trip=10)))
        inside = by_sheet("2026-12-01", "2026-12-02")
        inside["after"] = {key: value for key, value in inside["after"].items() if not key.startswith("moved_")}
        self.assertIsNone(self.moves("2026-12", inside))

    def test_the_page_gets_it_although_history_is_cut_off(self):
        ledger = {"trips": [{"id": 9, "month": "2026-12-01"}, {"id": 10, "month": "2026-12-01"}], "events": [by_sheet("2026-11-30", "2026-12-02")]}
        body = v7_api_handle.public_ledger(ledger)
        self.assertEqual(body, {"trips": [{"id": 9, "month": "2026-12-01", "sheet_moves": [left("2026-11-30")]}, {"id": 10, "month": "2026-12-01"}]})
        self.assertNotIn("sheet_moves", ledger["trips"][0])   # bản trong bộ nhớ đọc không bị sửa


if __name__ == "__main__":
    unittest.main()
