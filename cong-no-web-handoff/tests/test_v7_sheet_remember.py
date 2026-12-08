"""TEN-MAT-HANG-01 (B4): "Vào sổ, nhớ tên" ở Việc cần làm — kiểm thân lệnh, dòng, gợi ý, tên và đường gán tên. Dữ liệu giả."""
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
sys.path.insert(0, str(ROOT / "tests"))

import v7_api_sheet  # noqa: E402
import v7_api_sheet_remember as remember  # noqa: E402
import v7_ledger_api  # noqa: E402
import v7_role  # noqa: E402
from test_v7_api_khach import Snapshots  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402

PRINT = "c" * 64
PATH = "/api/v7/admin/booking-names/remember"
DURIAN = {"id": 1, "name": "KHACH SR GIA", "status": "active", "commodity": "Sầu riêng", "transport_mode": "CANG", "booking_names": []}
BANANA = {"id": 2, "name": "KHACH CHUOI GIA", "status": "active", "commodity": "Chuối", "transport_mode": "CANG",
          "booking_names": ["MA GIA 343"]}
ROW = {"source_fingerprint": PRINT, "customer_name": "ma gia  343", "sync_state": "NEW", "book_match": "COMMODITY_MISMATCH",
       "suggested_books": [{"id": 1, "name": "KHACH SR GIA", "commodity": "Sầu riêng", "version": 4, "reasons": ["cùng tên"]}]}


class Runner:
    def __init__(self, customers, version=5):
        self.customers, self.version, self.calls = customers, version, []

    def run(self, function, payload, actor):
        if function == "list_customers":
            return {"customers": self.customers}
        if function == "get_ledger":
            return {"customer_id": payload["customer_id"], "version": self.version}
        self.calls.append((function, payload, actor))
        return {"booking_names": [payload["name"]], "version": payload["expected_version"] + 1}


def body(**change):
    fields = {"customer_id": 2, "expected_version": 5, "source_fingerprint": PRINT, "target_customer_id": 1, "target_version": 4,
              "idempotency_key": "k1", "name": "MA GIA 343", **change}
    return json.dumps(fields, ensure_ascii=False).encode("utf-8")


class RememberTests(unittest.TestCase):
    def setUp(self):
        self.snap = Snapshots(self)

    def send(self, raw=None, customers=(DURIAN, BANANA), rows=(ROW,), version=5):
        runner = Runner(list(customers), version)
        with self.snap.patch(), patch.object(v7_api_sheet, "sheet_projection", return_value={"items": list(rows)}) as projection:
            status, result = remember.remember(raw or body(), runner, "quan-ly")
        return status, result, runner.calls, projection.call_count

    def error(self, code, *args, **kwargs):
        with self.assertRaises(ApiError) as caught:
            self.send(*args, **kwargs)
        self.assertEqual(caught.exception.code, code)
        return caught.exception.message

    def test_gives_the_row_owner_name_to_the_suggested_book(self):
        status, result, calls, _ = self.send()
        self.assertEqual((status, result), (200, {"booking_names": ["MA GIA 343"], "version": 5}))
        self.assertEqual(calls, [("set_booking_name", {"customer_id": 1, "expected_version": 4, "idempotency_key": "k1",
                                                       "name": "MA GIA 343", "remove": False}, "quan-ly")])

    def test_changed_row_book_or_name_is_stale(self):
        other = {**DURIAN, "id": 4, "name": "KHACH SR GIA B"}
        self.error("STALE_SHEET", body(target_customer_id=4), customers=(DURIAN, BANANA, other))   # sổ không nằm trong gợi ý
        self.error("STALE_SHEET", body(target_customer_id=99))                       # sổ không có
        self.error("STALE_SHEET", body(name="MA GIA 344"))                           # tên khác ô chủ hàng của dòng
        self.error("STALE_SHEET", rows=())                                           # dòng đã rời sổ
        self.error("STALE_SHEET", rows=({**ROW, "suggested_books": []},))            # dòng không còn gợi ý
        self.error("STALE_LEDGER", version=6)

    def test_name_routed_to_a_book_of_the_same_commodity_is_refused(self):
        other = {**DURIAN, "id": 3, "name": "MA GIA 343"}
        self.assertIn("trùng tên sổ", self.error("BOOKING_NAME_ROUTED", customers=(DURIAN, BANANA, other)))

    def test_retry_after_the_name_is_on_the_book_goes_straight_to_the_database(self):
        held = {**DURIAN, "booking_names": ["MA GIA 343"]}
        status, _, calls, projected = self.send(customers=(held, BANANA), rows=())
        self.assertEqual((status, projected, calls[0][1]["idempotency_key"]), (200, 0, "k1"))

    def test_body_checked_and_route_for_managers_only(self):
        for change in ({"customer_id": 0}, {"target_version": -1}, {"source_fingerprint": "x"}, {"idempotency_key": " "},
                       {"extra": 1}):
            self.error("INVALID_REQUEST", body(**change))
        self.error("INVALID_BOOKING_NAME", body(name=""))
        self.assertIs(v7_ledger_api.POST_HANDLERS[PATH], remember.remember)
        self.assertTrue(v7_role.admin_api(PATH))
        self.assertFalse(v7_role.allowed(PATH, v7_role.USER, {}))


if __name__ == "__main__":
    unittest.main()
