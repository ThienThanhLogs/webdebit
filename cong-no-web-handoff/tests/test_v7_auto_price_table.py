"""BANG-GIA-06: máy tự điền giá theo bảng giá cho chuyến chưa có giá ở tháng đang mở, bằng lệnh của nút "Điền giá theo bảng"."""

import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / "web"))
import v7_auto_price_table as auto_table
import v7_inbox
from v7_api_validate import ApiError

NOW = 1796360400.0   # 4/12/2026 12:00 giờ VN


def trip(trip_id, month="2026-12-01", price=None, status="confirmed", container="FAKE1234567", deleted=False):
    return {"id": trip_id, "container": container, "event_date": month[:8] + "02", "month": month, "unit_price_vnd": price,
            "other_fee_vnd": None, "status": status, "deleted": deleted}


def ledger(*trips, locks=()):
    return {"customer_id": 1, "version": 3, "today_month": "2026-12-01", "month_locks": list(locks), "trips": list(trips)}


class HasCandidatesTests(unittest.TestCase):
    def test_only_confirmed_unpriced_trips_with_container_in_open_months(self):
        self.assertTrue(auto_table.has_candidates(ledger(trip(1))))
        not_yet = {
            "đã có giá": trip(1, price="75000000"),
            "chờ kiểm": trip(1, status="pending_review"),
            "đã từ chối": trip(1, status="rejected"),
            "đã xóa": trip(1, deleted=True),
            "dòng phí lẻ không container": trip(1, container=""),
            "tháng cũ mặc định khóa": trip(1, month="2026-11-01"),
        }
        for name, row in not_yet.items():
            with self.subTest(name):
                self.assertFalse(auto_table.has_candidates(ledger(row)))
        # Cờ ổ khóa đã ghi thắng mặc định: tháng 11 đang được mở thì vẫn tính, tháng hiện tại khóa thì thôi.
        self.assertTrue(auto_table.has_candidates(ledger(trip(1, month="2026-11-01"),
                                                         locks=[{"month": "2026-11-01", "locked": False}])))
        self.assertFalse(auto_table.has_candidates(ledger(trip(1), locks=[{"month": "2026-12-01", "locked": True}])))


class FakeRunner:
    def __init__(self, ready, fail_on=None):
        self.ready, self.fail_on, self.version, self.calls = list(ready), fail_on, 7, []

    def run(self, function, payload, actor):
        self.calls.append((function, payload, actor))
        if function == "get_price_status":
            trips = [{"trip_id": t, "ready": True} for t in self.ready] + [{"trip_id": 999, "ready": False}]
            return {"customer_id": payload["customer_id"], "version": self.version, "trips": trips}
        if function == "apply_price_table":
            if self.fail_on is not None and self.fail_on in payload["trip_ids"]:
                raise ApiError(409, "STALE_LEDGER", "x")
            self.ready = [t for t in self.ready if t not in payload["trip_ids"]]
            self.version += 1
            return {"version": self.version, "trips": [{"trip_id": t, "container": f"FAKE{t:07d}", "unit_price_vnd": "75000000",
                                                        "rate": {"unit_price_vnd": "75000000", "tier": "khach"}}
                                                       for t in payload["trip_ids"]]}
        raise AssertionError(function)


class FillTests(unittest.TestCase):
    def test_applies_only_ready_trips_as_the_machine(self):
        runner = FakeRunner([12, 11])
        written, error = auto_table.fill(runner, 4)
        self.assertIsNone(error)
        self.assertEqual([row["trip_id"] for row in written], [12, 11])
        apply = [c for c in runner.calls if c[0] == "apply_price_table"]
        self.assertEqual(len(apply), 1)
        _, payload, actor = apply[0]
        self.assertEqual((payload["customer_id"], payload["expected_version"], payload["trip_ids"], actor),
                         (4, 7, [12, 11], "may-theo-bang-gia"))
        self.assertTrue(payload["idempotency_key"].startswith("may-theo-bang-gia:"))

    def test_same_key_for_the_same_book_version_and_trips(self):
        keys = []
        for _ in range(2):
            runner = FakeRunner([11])
            auto_table.fill(runner, 4)
            keys += [c[1]["idempotency_key"] for c in runner.calls if c[0] == "apply_price_table"]
        self.assertEqual(len(set(keys)), 1)   # API gọi lại sau khi lệnh đã ghi: DB trả kết quả cũ, không ghi hai lần

    def test_nothing_ready_writes_nothing(self):
        runner = FakeRunner([])
        self.assertEqual(auto_table.fill(runner, 4), ([], None))
        self.assertEqual([c[0] for c in runner.calls], ["get_price_status"])

    def test_more_than_one_batch_rereads_status_and_caps_per_round(self):
        runner = FakeRunner(range(1, 2201))
        written, error = auto_table.fill(runner, 4)
        sizes = [len(c[1]["trip_ids"]) for c in runner.calls if c[0] == "apply_price_table"]
        self.assertEqual((sizes, len(written), error), ([500, 500, 500, 500], 2000, None))   # 200 chuyến còn lại: lượt sau
        versions = [c[1]["expected_version"] for c in runner.calls if c[0] == "apply_price_table"]
        self.assertEqual(versions, [7, 8, 9, 10])

    def test_error_keeps_what_was_written_before_it(self):
        runner = FakeRunner(range(1, 701), fail_on=650)
        written, error = auto_table.fill(runner, 4)
        self.assertEqual((len(written), error.code), (500, "STALE_LEDGER"))


class InboxTableTests(unittest.TestCase):
    """Lượt nền: chỉ chạy khi bật `table`, chỉ ở sổ có chuyến chưa giá tháng mở hoặc sổ máy vừa dán chuyến."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "s.json"
        self.path.write_text("{}", encoding="utf-8")
        self.ledgers = {1: ledger(trip(11)), 2: ledger(trip(21, price="75000000"))}
        self.runner = FakeRunner([11])
        test = self

        class Runner:
            def run(self, function, payload, actor):
                if function == "list_customers":
                    return {"customers": [{"id": 1, "status": "active"}, {"id": 2, "status": "active"}]}
                if function == "get_ledger":
                    return test.ledgers[payload["customer_id"]]
                return test.runner.run(function, payload, actor)
        self.inbox = v7_inbox.Inbox(lambda runner, ledger, actor: {
            "sheet_sync": {"items": [], "removed_items": []}, "sheet_receipts": {"ready": [], "review": []},
            "sheet_prices": {"ready": [], "review": []}, "ps_fees": {"ready": [], "review": []}},
            lambda: (str(self.path),), clock=lambda: NOW)
        self.outer = Runner()

    def tearDown(self):
        self.dir.cleanup()

    def run_once(self, flags):
        with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": flags}):
            self.inbox.start(self.outer)
            deadline = time.monotonic() + 5
            while self.inbox.running and time.monotonic() < deadline:
                time.sleep(0.01)
            return self.inbox.view(self.outer)

    def test_off_unless_table_is_enabled(self):
        view = self.run_once("text,trips,road,ps")
        self.assertEqual(self.runner.calls, [])
        self.assertFalse(view["auto"]["table_enabled"])

    def test_fills_books_with_unpriced_open_month_trips_and_logs_them(self):
        view = self.run_once("text,trips,road,ps,table")
        self.assertEqual([(c[0], c[1]["customer_id"]) for c in self.runner.calls],
                         [("get_price_status", 1), ("apply_price_table", 1)])   # sổ 2 đã đủ giá: không tra
        auto = view["auto"]
        self.assertEqual((auto["table_enabled"], auto["today_table"], auto["today_table_books"], auto["errors"]), (True, 1, 1, 0))
        self.assertEqual({(i["customer_id"], i["container"], i["unit_price_vnd"], i["tier"]) for i in auto["table_items"]},
                         {(1, "FAKE0000011", "75000000", "khach")})
        self.assertEqual((auto["today_prices"], auto["today_trips"]), (0, 0))   # đếm riêng, không vào giá Sheet hay chuyến

    def test_error_counts_and_next_round_retries(self):
        self.runner.fail_on = 11
        view = self.run_once("table")
        self.assertEqual((view["auto"]["errors"], view["auto"]["today_table"]), (1, 0))
        self.runner.fail_on, self.inbox.key = None, None
        view = self.run_once("table")
        self.assertEqual(view["auto"]["today_table"], 1)

    def test_runs_after_machine_trips_in_the_same_pass(self):
        self.ledgers[1] = ledger(trip(11, price="75000000"))   # chưa có chuyến chưa giá lúc đọc: chỉ chuyến máy sắp dán
        self.inbox.project = lambda runner, ledger, actor: {
            "sheet_sync": {"items": [{"sync_state": "NEW"}], "removed_items": []}, "sheet_receipts": {"ready": [], "review": []},
            "sheet_prices": {"ready": [], "review": []}, "ps_fees": {"ready": [], "review": []}}
        order = []
        with patch.object(v7_inbox.Inbox, "_auto_trips", lambda inbox, runner, c: order.append(("trips", c))), \
                patch.object(v7_inbox.Inbox, "_auto_table", lambda inbox, runner, c: order.append(("table", c))):
            self.run_once("trips,table")
        self.assertEqual(order, [("trips", 1), ("table", 1), ("trips", 2), ("table", 2)])


if __name__ == "__main__":
    unittest.main()
