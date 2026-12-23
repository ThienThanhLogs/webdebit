"""Row-scoped keep decisions, API trust boundary, and unknown-response retry."""
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))
import v7_api_sheet as api
from v7_api_validate import ApiError
from v7_sheet_task_keep import kept, machine_rows, removed_identity, source_kept

FINGERPRINT = "f" * 64


def source_event(fingerprint, scope="trip", event_id=7, key="close-test"):
    return {"id": event_id, "kind": "sheet_conflict_resolved", "after": {
        "field": "task_source", "target": {"kind": "source", "scope": scope}, "sheet_value": fingerprint,
        "target_value": {"scope": scope}, "decision": "keep_web", "request_key": key}}


class SourceCloseTests(unittest.TestCase):
    """K3: `task_kind = "source"` đóng một dòng Sheet theo dấu vân nội dung, không cần chuyến đích. Nhóm `price` gỡ ở đợt 3 của
    specs/go-ma-theo-sheet-so-no.md; còn `trip` và `ps`."""

    def setUp(self):
        self.ledger = {"customer_id": 1, "version": 3, "today_month": "2026-11-01", "trips": []}

    def keep(self, **fields):
        body = {"customer_id": 1, "expected_version": 3, "idempotency_key": "close-test", "task_kind": "source", "scope": "trip",
                "source_fingerprint": FINGERPRINT, **fields}
        return json.dumps(body).encode()

    def closable(self, *fingerprints):
        return patch.object(api, "sheet_projection", return_value={"items": [{"closable": True, "source_fingerprint": f} for f in fingerprints]})

    def test_closed_source_is_kept_only_in_its_own_scope(self):
        events = [source_event(FINGERPRINT)]
        self.assertTrue(source_kept({"events": events}, "trip", FINGERPRINT))
        self.assertFalse(source_kept({"events": events}, "ps", FINGERPRINT))
        self.assertFalse(source_kept({"events": events}, "trip", "b" * 64))

    def test_api_writes_a_source_close_without_a_target(self):
        runner = Mock()
        runner.run.side_effect = [self.ledger, {"kept": True, "version": 4}]
        with self.closable(FINGERPRINT):
            status, result = api.keep_sheet_task(self.keep(), runner, "actor")
        self.assertEqual((status, result["kept"]), (200, True))
        self.assertEqual(runner.run.call_args.args[0], "keep_sheet_task")
        payload = runner.run.call_args.args[1]
        self.assertEqual((payload["task_kind"], payload["target_kind"], payload["target_id"], payload["web_value"]),
                         ("source", None, None, {"scope": "trip"}))

    def test_api_retry_replays_the_saved_close_without_reprojecting(self):
        runner = Mock()
        self.ledger.update(version=4, events=[source_event(FINGERPRINT)])
        runner.run.side_effect = [self.ledger, {"kept": True, "version": 4}]
        with patch.object(api, "sheet_projection", side_effect=AssertionError("retry must not reproject")):
            status, _ = api.keep_sheet_task(self.keep(), runner, "actor")
        self.assertEqual(status, 200)
        runner.run.side_effect = [self.ledger]
        with self.assertRaises(ApiError) as caught:   # cùng khóa nhưng dấu vân khác
            api.keep_sheet_task(self.keep(source_fingerprint="b" * 64), runner, "actor")
        self.assertEqual(caught.exception.status, 409)

    def test_api_rejects_bad_input_stale_version_and_a_row_that_is_no_longer_closable(self):
        for fields in ({"scope": "money"}, {"scope": None}, {"scope": "price"}, {"source_fingerprint": "bad"}, {"expected_version": -1},
                       {"extra": 1}, {"idempotency_key": ""}):
            runner = Mock()
            with self.subTest(fields=fields), self.assertRaises(ApiError):
                api.keep_sheet_task(self.keep(**fields), runner, "actor")
            runner.run.assert_not_called()
        runner = Mock()
        runner.run.return_value = {**self.ledger, "version": 9}
        with self.assertRaises(ApiError) as stale:
            api.keep_sheet_task(self.keep(), runner, "actor")
        self.assertEqual(stale.exception.code, "STALE_LEDGER")
        runner = Mock()
        runner.run.return_value = self.ledger
        with self.closable(), self.assertRaises(ApiError) as changed:
            api.keep_sheet_task(self.keep(), runner, "actor")
        self.assertEqual(changed.exception.code, "STALE_SHEET")
        self.assertEqual(runner.run.call_count, 1)   # chưa ghi gì

    def test_month_lock_rule_for_new_trips(self):
        ledger = {"today_month": "2026-11-01", "month_locks": [{"month": "2026-10-01", "locked": False}, {"month": "2026-08-01", "locked": True}]}
        self.assertEqual([api._month_locked(ledger, m) for m in ("2026-11", "2026-10", "2026-08", "2026-07", "")],
                         [False, False, True, True, False])   # cờ ghi thắng; tháng không có hàng thì chỉ tháng hiện tại mở

    def test_the_removed_price_task_is_refused(self):
        runner = Mock()
        for target in ({"target_kind": None, "target_id": None}, {"target_kind": "trip", "target_id": 2}):
            with self.subTest(target=target), self.assertRaises(ApiError):
                api.keep_sheet_task(json.dumps({"customer_id": 1, "expected_version": 3, "idempotency_key": "k", "task_kind": "price",
                                                **target, "source_fingerprint": FINGERPRINT}).encode(), runner, "actor")
        runner.run.assert_not_called()


class SheetTaskKeepTests(unittest.TestCase):
    """Việc "chuyến không còn trên Sheet" (`removed`): giữ theo chuyến đích, gửi lại thì nhận kết quả cũ."""

    def setUp(self):
        self.trip = {"id": 2, "container": "FAKE1", "event_date": "2026-11-01", "month": "2026-11-01", "unit_price_vnd": "100",
                     "other_fee_vnd": None, "status": "confirmed", "booking": "BK-FAKE"}
        self.ledger = {"customer_id": 1, "version": 3, "today_month": "2026-11-01", "trips": [self.trip]}
        self.request = {"customer_id": 1, "expected_version": 3, "idempotency_key": "keep-test",
                        "task_kind": "removed", "target_kind": "trip", "target_id": 2, "source_fingerprint": FINGERPRINT}
        self.web = {"container": "FAKE1", "event_date": "2026-11-01", "status": "confirmed", "booking": "BK-FAKE"}
        self.event = {"id": 5, "kind": "sheet_conflict_resolved", "after": {
            "field": "task_removed", "target": {"kind": "trip", "id": 2}, "sheet_value": FINGERPRINT, "target_value": self.web,
            "decision": "keep_web", "request_key": "keep-test"}}

    def removed(self, *rows):
        return patch.object(api, "sheet_projection", return_value={"removed_items": list(rows), "cancelled_items": []})

    def test_latest_event_wins_independent_of_order(self):
        self.assertTrue(kept({"events": [self.event]}, "removed", "trip", 2, FINGERPRINT, self.web))
        newer = {**self.event, "id": 9, "after": {**self.event["after"], "sheet_value": "b" * 64}}
        self.assertFalse(kept({"events": [newer, self.event]}, "removed", "trip", 2, FINGERPRINT, self.web))
        self.assertFalse(kept({"events": [self.event]}, "removed", "trip", 2, FINGERPRINT, {**self.web, "status": "pending_review"}))

    def test_removed_related_rows_only(self):
        queue = {"items": [{"container": "OTHER", "booking": "A"}]}
        source = removed_identity(queue, self.ledger, self.trip)
        queue["items"][0]["booking"] = "B"
        self.assertEqual(source, removed_identity(queue, self.ledger, self.trip))
        queue["items"].append({"container": "FAKE1", "booking": "NEW"})
        self.assertNotEqual(source, removed_identity(queue, self.ledger, self.trip))

    def test_the_machine_gets_neither_kept_nor_priced_trips(self):
        sync = {"removed_items": [{"trip_id": 1, "machine_deletes": True}, {"trip_id": 2, "machine_deletes": False}, {"trip_id": 6}],
                "cancelled_items": [{"trip_id": 3, "machine_deletes": True}, {"trip_id": 4, "machine_deletes": False}, {"trip_id": 5}]}
        self.assertEqual([row["trip_id"] for row in machine_rows(sync)], [1, 3])

    def test_keep_accepts_a_trip_whose_booking_row_is_crossed_out(self):
        runner = Mock()
        runner.run.side_effect = [self.ledger, {"kept": True, "version": 4}]
        crossed = {"removed_items": [], "cancelled_items": [{"trip_id": 2, "source_fingerprint": FINGERPRINT}]}
        with patch.object(api, "sheet_projection", return_value=crossed):
            status, _result = api.keep_sheet_task(json.dumps(self.request).encode(), runner, "actor")
        self.assertEqual((status, runner.run.call_args.args[0]), (200, "keep_sheet_task"))

    def test_api_writes_web_value_from_the_server_and_replays_original_after_unknown(self):
        runner = Mock()
        runner.run.side_effect = [self.ledger, {"kept": True, "version": 4}]
        with self.removed({"trip_id": 2, "source_fingerprint": FINGERPRINT}):
            status, result = api.keep_sheet_task(json.dumps(self.request).encode(), runner, "actor")
        self.assertEqual((status, result["version"]), (200, 4))
        original = runner.run.call_args
        self.assertEqual((original.args[0], original.args[1]["web_value"]), ("keep_sheet_task", self.web))
        self.ledger.update(version=4, events=[self.event])
        runner.run.side_effect = [self.ledger, result]
        with patch.object(api, "sheet_projection", side_effect=AssertionError("retry must not reproject")):
            api.keep_sheet_task(json.dumps(self.request).encode(), runner, "actor")
        self.assertEqual(runner.run.call_args, original)

    def test_bad_or_stale_input_never_writes(self):
        for fields in ({"target_id": True}, {"task_kind": None}, {"target_kind": "legacy"}, {"source_fingerprint": "bad"},
                       {"expected_version": -1}, {"extra": 1}):
            runner = Mock()
            with self.subTest(fields=fields), self.assertRaises(ApiError):
                api.keep_sheet_task(json.dumps({**self.request, **fields}).encode(), runner, "actor")
            runner.run.assert_not_called()
        for rows in ((), ({"trip_id": 2, "source_fingerprint": "b" * 64},)):
            runner = Mock()
            runner.run.return_value = self.ledger
            with self.subTest(rows=rows), self.removed(*rows), self.assertRaises(ApiError) as caught:
                api.keep_sheet_task(json.dumps(self.request).encode(), runner, "actor")
            self.assertEqual((caught.exception.code, runner.run.call_count), ("STALE_SHEET", 1))

    def test_sql_copies_match(self):
        from test_v7_fee_sql_sync import FUNCTIONS, ROOT, definition
        # Audit SQL F4 (23/11/2026): keep_sheet_task, apply_sheet_price, undo_sheet_batch đọc một chuyến thay vì cả sổ; bản mới nhất ở so-gon.
        # apply_sheet_price còn trong SQL (Lịch sử cũ) dù API đã gỡ đường gọi ở đợt 3 của specs/go-ma-theo-sheet-so-no.md.
        migration = (ROOT / "cong-no-web-handoff/tools/migrations/2026-11-23-v7-so-gon.sql").read_text(encoding="utf-8")
        for name in ("keep_sheet_task", "apply_sheet_price", "undo_sheet_batch", "_trip_current_row"):
            with self.subTest(name=name):
                self.assertEqual(definition(migration, "FUNCTION", name),
                                 definition(FUNCTIONS.read_text(encoding="utf-8"), "FUNCTION", name))
        migration = (ROOT / "cong-no-web-handoff/tools/migrations/2026-11-02-v7-gan-mat-hang.sql").read_text(encoding="utf-8")
        self.assertEqual(definition(migration, "FUNCTION", "set_customer_commodity"),
                         definition(FUNCTIONS.read_text(encoding="utf-8"), "FUNCTION", "set_customer_commodity"))
        migration = (ROOT / "cong-no-web-handoff/tools/migrations/2026-11-04-v7-gan-cang-bo.sql").read_text(encoding="utf-8")
        self.assertEqual(definition(migration, "FUNCTION", "set_customer_transport"),
                         definition(FUNCTIONS.read_text(encoding="utf-8"), "FUNCTION", "set_customer_transport"))

    def test_commodity_request_only_accepts_approved_choices(self):
        from v7_api_validate import validate
        request = {"customer_id": 1, "expected_version": 0, "idempotency_key": "commodity", "commodity_name": "Dừa"}
        self.assertEqual(validate("/api/v7/customers/commodity", json.dumps(request).encode())[0], "set_customer_commodity")
        for value in (None, "", "UNKNOWN", [], True):
            with self.subTest(value=value), self.assertRaises(ApiError):
                validate("/api/v7/customers/commodity", json.dumps({**request, "commodity_name": value}).encode())

    def test_transport_request_only_accepts_cang_or_bo(self):
        from v7_api_validate import validate
        request = {"customer_id": 1, "expected_version": 0, "idempotency_key": "transport", "transport_mode": "BO"}
        for mode in ("BO", "CANG"):
            body = json.dumps({**request, "transport_mode": mode}).encode()
            self.assertEqual(validate("/api/v7/customers/transport", body)[0], "set_customer_transport")
        for value in (None, "", "bo", "cảng", [], True):
            with self.subTest(value=value), self.assertRaises(ApiError):
                validate("/api/v7/customers/transport", json.dumps({**request, "transport_mode": value}).encode())

    def test_assignment_validates_candidate_and_retries_saved_source(self):
        request = {"customer_id": 1, "expected_version": 3, "idempotency_key": "assign", "target_customer_id": 9,
                   "target_version": 4, "source_fingerprint": "a" * 64}
        row = {"source_row": 41, "container": "FAKE", "event_date": "2026-01-02", "sync_state": "NEW",
               "source_fingerprint": "a" * 64, "candidate_books": [{"id": 9}]}
        runner = Mock()
        runner.run.side_effect = [self.ledger, {"approved": 1}]
        with patch.object(api, "sheet_projection", return_value={"items": [row]}):
            api.assign_sheet_trip(json.dumps(request).encode(), runner, "actor")
        original = runner.run.call_args
        self.assertEqual(original.args[0], "assign_sheet_trip")
        self.assertEqual(original.args[1]["source_row"]["container"], "FAKE")
        self.ledger.update(version=5, events=[{"kind": "sheet_conflict_resolved", "after": {
            "field": "task_assignment", "request_key": "assign", "arguments": original.args[1]}}])
        runner.run.side_effect = [self.ledger, {"approved": 1}]
        with patch.object(api, "sheet_projection", side_effect=AssertionError("retry reprojected")):
            api.assign_sheet_trip(json.dumps(request).encode(), runner, "actor")
        self.assertEqual(runner.run.call_args, original)
        self.ledger.update(version=3, events=[])
        runner.run.side_effect = None
        runner.run.return_value = self.ledger
        with patch.object(api, "sheet_projection", return_value={"items": [row]}), self.assertRaises(ApiError):
            api.assign_sheet_trip(json.dumps({**request, "target_customer_id": 99}).encode(), runner, "actor")
