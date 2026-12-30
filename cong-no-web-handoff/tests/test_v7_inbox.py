"""Hộp ngoại lệ P1 (specs/v7-hop-ngoai-le-p1.md): gom nhóm, tính nền, tính lại sổ vừa ghi."""

import io
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stderr
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / "web"))
import v7_api_routes
import v7_api_state
import v7_auto_text
import v7_inbox
import v7_ledger_api as api
from v7_api_validate import ApiError


def projection(**parts):
    base = {"sheet_sync": {"items": [], "removed_items": []}, "ps_fees": {"ready": [], "review": []}}
    base.update(parts)
    return base


def wait_idle(inbox):
    deadline = time.monotonic() + 5
    while inbox.running and time.monotonic() < deadline:
        time.sleep(0.01)
    assert not inbox.running


class Runner:
    def __init__(self, customers):
        self.customers, self.calls = customers, []

    def run(self, function, payload, actor):
        self.calls.append(function)
        if function == "list_customers":
            return {"customers": [{"id": c, "status": "active"} for c in self.customers] + [{"id": 99, "status": "draft"}]}
        if function == "get_ledger":
            if payload["customer_id"] == 5:
                raise ApiError(503, "DB_UNAVAILABLE", "x")
            return {"customer_id": payload["customer_id"]}
        raise AssertionError(function)


class SummarizeTests(unittest.TestCase):
    def test_groups(self):
        items = [{"sync_state": "NEW"}, {"sync_state": "NEW"},
                 {"sync_state": "CONFLICT", "sync_reason": "DIFFERENT_FIELDS", "changed_fields": ["origin", "shipper"]},
                 {"sync_state": "CONFLICT", "sync_reason": "DIFFERENT_FIELDS", "changed_fields": ["event_date", "origin"]},
                 {"sync_state": "CONFLICT", "sync_reason": "OTHER_BOOK_LEGACY", "changed_fields": []},
                 {"sync_state": "CONFLICT", "sync_reason": "OTHER_BOOK_LEGACY", "changed_fields": []}]
        book = v7_inbox.summarize(7, projection(
            sheet_sync={"items": items, "removed_items": [{"amount_vnd": "300"}, {"amount_vnd": None}]},
            ps_fees={"ready": [{}], "review": [{}, {}]}, version=12, total_outstanding_vnd="900"))
        # Nhóm phiếu thu và giá theo Sheet sổ nợ gỡ ở đợt 3 (11/12/2026): sổ không còn hai khóa đó.
        self.assertEqual(book, {
            "customer_id": 7,
            "version": 12,
            "outstanding_vnd": "900",
            "removed": {"count": 2, "amount_vnd": "300", "trip_ids": [], "lost": 2},   # dòng không có mã chuyến: không vào danh sách xóa
            "trips_new": 2,
            "road_new": 0,
            "container_fix": 0,
            "trips_check": {"count": 3, "reasons": {"FIELDS": 1, "OTHER_BOOK_LEGACY": 2}},
            "text_diff": 1,
            "ps": {"ready": 1, "review": 2},
            "ps_auto": 1})

    def test_road_trips_count_as_new_and_checks(self):
        road = {"items": [{"sync_state": "NEW"}, {"sync_state": "NEW"}, {"sync_state": "CONFLICT", "sync_reason": "MONTH_DIFFERS"}]}
        book = v7_inbox.summarize(7, projection(sheet_sync={"items": [{"sync_state": "NEW"}], "removed_items": []}, sheet_road=road))
        self.assertEqual((book["trips_new"], book["road_new"], book["trips_check"]),
                         (3, 2, {"count": 1, "reasons": {"ROAD_MONTH_DIFFERS": 1}}))
        # road.json hỏng (phần chiếu "unavailable") không làm hỏng sổ: chỉ không có việc chuyến bộ.
        broken = v7_inbox.summarize(7, projection(sheet_road={"unavailable": True, "items": []},
                                                  sheet_sync={"items": [{"sync_state": "NEW"}], "removed_items": []}))
        self.assertEqual((broken["trips_new"], broken["road_new"]), (1, 0))

    def test_closed_source_rows_are_not_counted(self):
        # K3: dòng Sheet người đã "Đã xem, hết báo" không còn là việc; dòng khác vẫn đếm.
        items = [{"sync_state": "NEW", "closed": True}, {"sync_state": "NEW", "closed": False},
                 {"sync_state": "CONFLICT", "sync_reason": "AMBIGUOUS_MATCH", "closed": True},
                 {"sync_state": "CONFLICT", "sync_reason": "AMBIGUOUS_MATCH"}]
        book = v7_inbox.summarize(7, projection(sheet_sync={"items": items, "removed_items": []}))
        self.assertEqual((book["trips_new"], book["trips_check"]), (1, {"count": 1, "reasons": {"AMBIGUOUS_MATCH": 1}}))

    def test_empty_book_is_dropped_and_unavailable_raises(self):
        self.assertIsNone(v7_inbox.summarize(7, projection()))
        with self.assertRaises(ValueError):
            v7_inbox.summarize(7, projection(sheet_sync={"unavailable": True, "items": [], "removed_items": []}))
        with self.assertRaises(ValueError):
            v7_inbox.summarize(7, projection(ps_fees={"unavailable": True, "ready": [], "review": []}))
        # Phần chiếu giá/phiếu Sheet cũ (nếu còn) không còn làm sổ thiếu: máy chủ không đọc nữa.
        self.assertIsNone(v7_inbox.summarize(7, projection(sheet_receipts={"unavailable": True}, sheet_prices={"unavailable": True})))


class InboxTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.paths = [Path(self.dir.name) / f"{n}.json" for n in ("s", "p")]
        for path in self.paths:
            path.write_text("{}", encoding="utf-8")
        self.outputs = {1: projection(sheet_sync={"items": [{"sync_state": "NEW"}], "removed_items": []}),
                        2: projection()}
        self.inbox = v7_inbox.Inbox(lambda runner, ledger, actor: self.outputs[ledger["customer_id"]],
                                    lambda: tuple(str(p) for p in self.paths),
                                    lambda: {"sheet_at": "2026-11-01T07:45:00+00:00"})

    def tearDown(self):
        self.dir.cleanup()

    def test_first_view_computes_in_background_then_ready(self):
        runner = Runner([1, 2, 5])
        first = self.inbox.view(runner)
        self.assertIn(first["state"], ("computing", "ready"))
        wait_idle(self.inbox)
        view = self.inbox.view(runner)
        self.assertEqual(view["state"], "ready")
        self.assertEqual([b["customer_id"] for b in view["books"]], [1])   # sổ 2 không có việc
        self.assertEqual(view["failed"], [5])                               # sổ lỗi được liệt kê
        self.assertEqual((view["books_total"], view["books_done"]), (3, 3))
        self.assertEqual(view["sheet_at"], "2026-11-01T07:45:00+00:00")
        self.assertEqual(runner.calls.count("list_customers"), 1)          # hàm đọc dùng chung lấy một lần

    def test_health_counts_rounds_with_failed_books_for_the_watchdog(self):
        # CANH-BAO-01, bổ sung 18/11/2026: /healthz chỉ có số đếm; sổ lỗi phải lặp lượt liền mới đáng báo.
        quiet = {"auto_flags": "", "auto_errors_last_round": 0, "auto_error_rounds": 0, "last_write_at": None}
        self.assertEqual(self.inbox.health(1000.0), {"state": "computing", "books": 0, "failed": 0, "failed_rounds": 0,
                                                     "computed_age_seconds": None, **quiet})
        broken = Runner([1, 2, 5])   # sổ 5 lỗi đọc
        self.inbox.refresh_all(broken)
        self.assertEqual(self.inbox.health(self.inbox.computed_at + 30),
                         {"state": "ready", "books": 3, "failed": 1, "failed_rounds": 1, "computed_age_seconds": 30, **quiet})
        self.inbox.refresh_all(broken)
        self.assertEqual(self.inbox.health(self.inbox.computed_at)["failed_rounds"], 2)
        self.inbox.refresh_all(Runner([1, 2]))   # tự lành: đếm lại từ đầu
        health = self.inbox.health(self.inbox.computed_at)
        self.assertEqual((health["failed"], health["failed_rounds"]), (0, 0))
        self.paths[0].unlink()   # thiếu bản chụp
        self.inbox.refresh_all(Runner([1, 2]))
        self.assertEqual(self.inbox.health(self.inbox.computed_at)["state"], "unavailable")

    def test_health_reports_machine_errors_by_round_flags_and_last_write(self):
        # Audit vận hành 23/11/2026, O4: lỗi ghi của máy, cờ bật và lần ghi cuối lên /healthz cho máy canh.
        def failing_relock(runner, customers=()):
            self.inbox._error("khóa lại tháng", 1, "X")
            self.inbox._error("khóa lại tháng", 2, "X")
        with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "ps, prices, text,unknown"}), \
                patch.object(self.inbox, "_relock", side_effect=failing_relock), redirect_stderr(io.StringIO()):
            self.inbox.refresh_all(Runner([1, 2]))
            self.inbox.refresh_all(Runner([1, 2]))
            health = self.inbox.health(self.inbox.computed_at)
        self.assertEqual((health["auto_flags"], health["auto_errors_last_round"], health["auto_error_rounds"]), ("text,ps", 2, 2))   # `prices` gỡ 11/12/2026: cờ lạ, không bật
        self.inbox.refresh_all(Runner([1, 2]))   # lượt không lỗi: đếm lại
        health = self.inbox.health(self.inbox.computed_at)
        self.assertEqual((health["auto_errors_last_round"], health["auto_error_rounds"]), (0, 0))
        self.inbox.auto_log.extend([{"at": 1_800_000_000.4, "kind": "table"}, {"at": 1_700_000_000.0, "kind": "trip"}])
        self.assertEqual(self.inbox.health(self.inbox.computed_at)["last_write_at"], "2027-01-15T08:00:00+00:00")
        self.assertFalse(any(isinstance(value, (list, dict)) for value in health.values()))   # chỉ số đếm, không mã sổ

    def test_unexpected_error_in_one_books_machine_steps_does_not_stop_the_round(self):
        # 5/12/2026: bước máy chỉ bắt ApiError/ValueError; bản chụp khác hình dạng (KeyError) từng làm luồng nền chết giữa lượt.
        diff = {"sync_state": "CONFLICT", "sync_reason": "DIFFERENT_FIELDS", "changed_fields": ["origin"]}
        self.outputs = {book: projection(sheet_sync={"items": [diff], "removed_items": []}) for book in (1, 2)}
        reached = []

        def auto_text(runner, customer_id):
            reached.append(customer_id)
            if customer_id == 1:
                raise KeyError("month")
        log = io.StringIO()
        with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "text"}), \
                patch.object(self.inbox, "_auto_text", side_effect=auto_text), redirect_stderr(log):
            self.inbox.refresh_all(Runner([1, 2]))
        self.assertEqual(reached, [1, 2])   # sổ 2 vẫn được máy làm
        self.assertFalse(self.inbox.running)
        health = self.inbox.health(self.inbox.computed_at)   # lượt vẫn xong: có kết quả, lỗi lên /healthz cho máy canh
        self.assertEqual((health["state"], health["auto_errors_last_round"]), ("ready", 1))
        self.assertIn("bước máy sổ 1 lỗi KeyError", log.getvalue())
        self.assertNotIn("month", log.getvalue())   # chỉ tên kiểu lỗi, không lời lỗi

    def test_round_that_dies_releases_running_and_the_next_start_recovers(self):
        # 5/12/2026: lượt nền chết giữa chừng từng để `running` bật mãi; `start` và `relock_if_due` từ chối tới khi API khởi động lại.
        log = io.StringIO()
        with patch.object(self.inbox, "_seed_log", side_effect=RuntimeError("x")), redirect_stderr(log):
            self.assertTrue(self.inbox.start(Runner([1, 2])))
            wait_idle(self.inbox)
        self.assertIsNone(self.inbox.computed_at)   # lượt dở không thành kết quả, nhịp sau tính lại
        self.assertIn("lượt nền dừng vì lỗi RuntimeError", log.getvalue())
        self.assertTrue(self.inbox.start(Runner([1, 2])))
        wait_idle(self.inbox)
        self.assertEqual(self.inbox.view(Runner([1, 2]))["state"], "ready")

    def test_dirty_book_recomputed_on_next_view(self):
        runner = Runner([1, 2])
        self.inbox.start(runner)
        wait_idle(self.inbox)
        self.outputs[1] = projection()
        self.outputs[2] = projection(sheet_sync={"items": [{"sync_state": "NEW"}], "removed_items": []})
        self.inbox.mark_dirty(1, 2, None, "x")
        view = self.inbox.view(runner)
        self.assertFalse(view["refreshing"])
        self.assertEqual([b["customer_id"] for b in view["books"]], [2])

    def test_dirty_books_are_recomputed_in_parallel(self):
        # HIEU-NANG-01: ba sổ vừa ghi phải cùng vào get_ledger thì barrier mới mở; tính lần lượt sẽ hết giờ.
        runner = Runner([1, 2, 3])
        self.outputs[3] = projection()
        self.inbox.start(runner)
        wait_idle(self.inbox)
        barrier = threading.Barrier(3, timeout=5)
        plain = runner.run

        def run(function, payload, actor):
            if function == "get_ledger":
                barrier.wait()
            return plain(function, payload, actor)
        runner.run = run
        self.outputs[2] = projection(sheet_sync={"items": [{"sync_state": "NEW"}], "removed_items": []})
        self.inbox.mark_dirty(1, 2, 3)
        view = self.inbox.view(runner)
        self.assertFalse(barrier.broken)
        self.assertEqual([b["customer_id"] for b in view["books"]], [1, 2])
        self.assertEqual(self.inbox.dirty, set())

    def test_two_views_at_once_recompute_dirty_books_once(self):
        runner = Runner([1, 2])
        self.inbox.start(runner)
        wait_idle(self.inbox)
        started, release = threading.Event(), threading.Event()
        plain, ledgers = runner.run, []

        def run(function, payload, actor):
            if function == "get_ledger":
                ledgers.append(payload["customer_id"])
                started.set()
                release.wait(5)
            return plain(function, payload, actor)
        runner.run = run
        self.inbox.mark_dirty(1)
        views = []
        threads = [threading.Thread(target=lambda: views.append(self.inbox.view(runner))) for _ in range(2)]
        threads[0].start()
        self.assertTrue(started.wait(5))
        threads[1].start()
        time.sleep(0.05)   # lượt sau đã tới chỗ chờ
        release.set()
        for thread in threads:
            thread.join(5)
        self.assertEqual(ledgers, [1])
        self.assertEqual(len(views), 2)

    def test_book_written_again_while_recomputing_stays_dirty(self):
        runner = Runner([1, 2])
        self.inbox.start(runner)
        wait_idle(self.inbox)
        plain = runner.run

        def run(function, payload, actor):
            if function == "get_ledger":
                self.inbox.mark_dirty(payload["customer_id"])   # lệnh ghi khác vào đúng sổ đang tính
            return plain(function, payload, actor)
        runner.run = run
        self.inbox.mark_dirty(1)
        self.inbox.view(runner)
        self.assertEqual(self.inbox.dirty, {1})

    def test_too_many_dirty_books_after_waiting_go_to_background(self):
        runner = Runner(list(range(1, 9)))
        self.outputs.update({n: projection() for n in range(3, 9)})
        self.inbox.start(runner)
        wait_idle(self.inbox)
        self.inbox.mark_dirty(1)
        real_lock, inbox = self.inbox.dirty_lock, self.inbox

        class Grow:
            """Trong lúc lượt này chờ khóa, nhiều sổ khác vừa được ghi."""
            def __enter__(self):
                inbox.mark_dirty(*range(1, 9))
                return real_lock.__enter__()

            def __exit__(self, *exc):
                return real_lock.__exit__(*exc)
        self.inbox.dirty_lock = Grow()
        with patch.object(self.inbox, "start", wraps=self.inbox.start) as start:
            self.inbox.view(runner)
        start.assert_called_once()
        wait_idle(self.inbox)

    def test_new_snapshot_refreshes_once_settled_and_keeps_old_result(self):
        runner = Runner([1])
        now = [time.time()]
        self.inbox.clock = lambda: now[0]
        self.inbox.start(runner)
        wait_idle(self.inbox)
        stamp = now[0] + 5
        os.utime(self.paths[0], (stamp, stamp))
        self.outputs[1] = projection()
        # Runner khác còn đang ghi (file mới nhất chưa đủ cũ): giữ kết quả cũ, chưa tính lại.
        view = self.inbox.view(runner)
        self.assertEqual((view["state"], view["refreshing"], len(view["books"])), ("ready", False, 1))
        now[0] = stamp + v7_inbox.SETTLE_SECONDS + 1
        self.assertEqual(self.inbox.view(runner)["state"], "ready")
        wait_idle(self.inbox)
        self.assertEqual(self.inbox.view(runner)["books"], [])

    def test_signal_run_settles_after_short_wait_schedule_run_keeps_full_wait(self):
        """SO-DOI-TUC-THI-01: bản chụp của lượt đọc theo tín hiệu (máy canh Sheet, nút Làm mới) đã xong thì dán sau 15 giây."""
        def iso(seconds):
            return datetime.fromtimestamp(seconds, UTC).isoformat()
        runner = Runner([1])
        now = [time.time()]
        status = {}
        self.inbox.clock = lambda: now[0]
        self.inbox.sheet_status = lambda: status
        self.assertTrue(self.inbox.tick(runner))
        wait_idle(self.inbox)
        before = max(self.inbox.key) / 1e9
        stamp = now[0] + 30
        os.utime(self.paths[0], (stamp, stamp))
        now[0] = stamp + v7_inbox.SIGNAL_SETTLE_SECONDS + 1
        status.update(state="idle", requested_at=iso(before - 100), sheet_at=iso(stamp))
        self.assertFalse(self.inbox.tick(runner), "lượt 15 phút: tín hiệu cũ, vẫn chờ đủ 90 giây")
        status.update(state="running", requested_at=iso(stamp - 5), sheet_at=iso(before))
        self.assertFalse(self.inbox.tick(runner), "lượt đọc theo tín hiệu chưa xong")
        status.update(state="idle", requested_at=iso(stamp - 5), sheet_at=iso(stamp))
        now[0] = stamp + v7_inbox.SIGNAL_SETTLE_SECONDS - 1
        self.assertFalse(self.inbox.tick(runner), "runner chạy kèm còn có thể đang ghi")
        status.clear()
        now[0] = stamp + v7_inbox.SIGNAL_SETTLE_SECONDS + 1
        self.assertFalse(self.inbox.tick(runner), "không đọc được trạng thái: chờ như lượt 15 phút")
        status.update(state="idle", requested_at=iso(stamp - 5), sheet_at=iso(stamp))
        self.assertTrue(self.inbox.tick(runner))
        wait_idle(self.inbox)

    def test_background_tick_refreshes_new_snapshot_without_any_view(self):
        """Máy chạy theo đợt Sheet kể cả khi không ai mở Việc cần làm: nhịp nền tự tính lại khi bản chụp đã yên."""
        runner = Runner([1])
        now = [time.time()]
        self.inbox.clock = lambda: now[0]
        self.assertTrue(self.inbox.tick(runner))   # chưa tính lần nào
        wait_idle(self.inbox)
        self.assertFalse(self.inbox.tick(runner))  # bản chụp chưa đổi
        stamp = now[0] + 5
        os.utime(self.paths[0], (stamp, stamp))
        self.assertFalse(self.inbox.tick(runner))  # chưa yên
        now[0] = stamp + v7_inbox.SETTLE_SECONDS + 1
        self.outputs[1] = projection()
        self.inbox.keep_fresh(runner, every=0.01)
        deadline = time.monotonic() + 5
        while self.inbox.books and time.monotonic() < deadline:
            time.sleep(0.01)
        self.inbox.stopped.set()
        wait_idle(self.inbox)
        self.assertEqual(self.inbox.books, {})
        self.assertEqual(runner.calls.count("list_customers"), 2)

    def test_view_reports_the_day_the_debt_sheet_was_retired(self):
        """WEB-CHINH-01: hộp việc báo ngày thôi dùng Sheet sổ nợ; không còn kết quả đối soát (gỡ đợt 2, 10/12/2026)."""
        marker = Path(self.dir.name) / "debt-sheet-off"
        runner = Runner([1])
        with patch("v7_book_match.DEBT_SHEET_OFF_PATH", str(marker)):
            self.inbox.start(runner)
            wait_idle(self.inbox)
            self.assertIsNone(self.inbox.view(runner)["debt_sheet_off"])
            marker.write_text("2026-12-01", encoding="utf-8")
            view = self.inbox.view(runner)
        self.assertEqual(view["debt_sheet_off"], "2026-12-01")
        self.assertNotIn("reconcile", view)
        self.assertNotIn("sheet_matched", view["books"][0])

    def test_missing_snapshot_is_unavailable(self):
        for path in self.paths:
            path.unlink()
        self.assertEqual(self.inbox.view(Runner([]))["state"], "unavailable")



class AutoTextTests(unittest.TestCase):
    """P3a (HANG-CHO-01 Q1, KHOA-CHU-01): máy tự lấy theo Sheet các ô chữ lệch, chỉ khi bật."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "s.json"
        self.path.write_text("{}", encoding="utf-8")
        self.resolved = False
        self.calls = []
        items = [
            {"sync_state": "CONFLICT", "sync_reason": "DIFFERENT_FIELDS", "changed_fields": ["origin", "destination"],
             "existing_kind": "legacy", "existing_id": 5, "source_row": 12, "container": "C1", "origin": "KHO B",
             "destination": " CANG D ", "existing_values": {"origin": "KHO A", "destination": "CANG C"}},
            {"sync_state": "CONFLICT", "sync_reason": "DIFFERENT_FIELDS", "changed_fields": ["event_date"],
             "existing_kind": "trip", "existing_id": 6, "source_row": 13, "event_date": "2026-10-02", "existing_values": {}},
            {"sync_state": "CONFLICT", "sync_reason": "DIFFERENT_FIELDS", "changed_fields": ["shipper_unavailable"],
             "existing_kind": "legacy", "existing_id": 7, "source_row": 14, "existing_values": {}},
            {"sync_state": "CONFLICT", "sync_reason": "DIFFERENT_FIELDS", "changed_fields": ["shipper"],
             "existing_kind": "legacy", "existing_id": 8, "source_row": 15, "shipper": "", "existing_values": {"shipper": "X"}},
        ]
        self.items = items

        def project(runner, ledger, actor):
            text = [] if self.resolved else [dict(item, sync_state="CONFLICT") for item in items[:1]]
            return projection(sheet_sync={"items": text, "removed_items": []})
        self.inbox = v7_inbox.Inbox(project, lambda: (str(self.path),))
        test = self

        class Runner:
            version = 3

            def run(self, function, payload, actor):
                test.calls.append((function, payload, actor))
                if function == "list_customers":
                    return {"customers": [{"id": 1, "status": "active"}]}
                if function == "get_ledger":
                    return {"customer_id": 1, "version": self.version}
                if function == "resolve_sheet_conflict":
                    self.version += 1
                    if payload["field"] == "destination":
                        test.resolved = True
                    return {"version": self.version}
                raise AssertionError(function)
        self.runner = Runner()

    def tearDown(self):
        self.dir.cleanup()

    def run_once(self):
        with patch.object(v7_inbox, "sheet_projection", return_value={"snapshot_sha256": "e" * 64, "items": self.items}):
            self.inbox.start(self.runner)
            wait_idle(self.inbox)
        return self.inbox.view(self.runner)

    def test_off_by_default(self):
        with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": ""}):
            view = self.run_once()
        self.assertFalse([c for c in self.calls if c[0] == "resolve_sheet_conflict"])
        self.assertEqual((view["auto"]["text_enabled"], view["books"][0]["text_diff"]), (False, 1))

    def test_takes_sheet_text_only_and_logs(self):
        with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "text"}):
            view = self.run_once()
        resolves = [c for c in self.calls if c[0] == "resolve_sheet_conflict"]
        self.assertEqual([(c[1]["field"], c[1]["expected_version"], c[1]["target_value"], c[1]["sheet_value"]) for c in resolves],
                         [("origin", 3, "KHO A", "KHO B"), ("destination", 4, "CANG C", " CANG D ")])
        self.assertTrue(all(c[1]["decision"] == "use_sheet" and c[2] == v7_inbox.AUTO_ACTOR and c[1]["target_kind"] == "legacy"
                            and c[1]["target_id"] == 5 and c[1]["snapshot_sha256"] == "e" * 64 for c in resolves))
        self.assertEqual(len({c[1]["idempotency_key"] for c in resolves}), 2)
        # Lệch ngày, thiếu shipper trên Sheet, giá trị Sheet trống: để người quyết.
        self.assertEqual(view["books"], [])
        self.assertEqual((view["auto"]["today_count"], view["auto"]["today_books"], view["auto"]["errors"]), (2, 1, 0))
        self.assertEqual(view["auto"]["items"][0]["after"], "CANG D")


class AutoDateBookingTests(unittest.TestCase):
    """THEO-BOOKING-01: máy lấy số booking và ngày của chuyến web theo Sheet; DB từ chối thì để người, không thử lại, không tính là lỗi."""

    def setUp(self):
        self.inbox = v7_inbox.Inbox(lambda *_: {}, lambda: (), clock=lambda: 1797998400.0)   # 23/12/2026 giờ VN
        self.calls, self.refuse = [], {}
        test = self

        class Runner:
            version = 3
            locked = ("2026-11-01",)

            def run(self, function, payload, actor):
                if function == "get_ledger":
                    return {"customer_id": 1, "version": self.version, "events": [],
                            "month_locks": [{"month": month, "locked": month in self.locked} for month in ("2026-11-01", "2026-12-01")],
                            "trips": [{"id": 9, "month": "2026-12-01"}, {"id": 10, "month": "2026-11-01"}]}
                test.calls.append((function, payload.get("month") or (payload.get("field"), payload.get("sheet_value"))))
                error = test.refuse.get((payload.get("field"), payload.get("target_id")))
                if error:
                    raise ApiError(409, error, "x")
                self.version += 1
                return {"version": self.version}
        self.runner = Runner()

    def tearDown(self):
        v7_auto_text.MACHINE_REFUSED.clear()

    def run_once(self, *items):
        rows = [{"sync_state": "CONFLICT", "sync_reason": "DIFFERENT_FIELDS", "existing_kind": "trip", "existing_id": 9,
                 "source_row": 8, "container": "C1", "existing_values": {}} | item for item in items]
        self.calls.clear()
        with patch.object(v7_inbox, "sheet_projection", return_value={"snapshot_sha256": "e" * 64, "items": rows}):
            self.inbox._auto_text(self.runner, 1)
        return self.calls

    def both(self, **extra):
        return {"changed_fields": ["event_date", "booking"], "machine_fields": ["event_date", "booking"],
                "event_date": "2026-12-12", "booking": "BK-2", "existing_values": {"event_date": "2026-12-10", "booking": "BK-1"}} | extra

    def test_takes_booking_and_date_in_an_open_month(self):
        self.assertEqual(self.run_once(self.both()),
                         [("resolve_sheet_conflict", ("booking", "BK-2")), ("resolve_sheet_conflict", ("event_date", "2026-12-12"))])
        self.assertEqual([(row["field"], row["before"], row["after"]) for row in self.inbox.auto_log],
                         [("event_date", "2026-12-10", "2026-12-12"), ("booking", "BK-1", "BK-2")])
        self.assertEqual(self.inbox.auto_errors, 0)

    def test_another_month_opens_the_locked_one_and_locks_it_again(self):
        calls = self.run_once(self.both(existing_id=10, changed_fields=["event_date"], machine_fields=["event_date"], event_date="2026-12-01"))
        self.assertEqual(calls, [("set_month_lock", "2026-11-01"), ("resolve_sheet_conflict", ("event_date", "2026-12-01")),
                                 ("set_month_lock", "2026-11-01")])

    def test_a_date_typed_back_on_the_web_is_written_again_not_answered_from_memory(self):
        """Người gõ lại ngày cũ khi Sheet chưa đổi: cùng mã lệnh thì DB trả câu trả lời lần trước mà không ghi, máy tưởng đã xong, lặp mãi."""
        keys, run = [], self.runner.run

        def spy(function, payload, actor):
            if function == "resolve_sheet_conflict":
                keys.append((payload["field"], payload["idempotency_key"]))
            return run(function, payload, actor)
        self.runner.run = spy
        self.run_once(self.both())
        self.run_once(self.both())   # sổ đã sang phiên bản khác, Sheet và ô vẫn y nguyên
        days = [key for field, key in keys if field == "event_date"]
        self.assertEqual((len(days), len(set(days))), (2, 2))

    def test_future_date_waits_while_the_booking_is_taken(self):
        self.assertEqual(self.run_once(self.both(event_date="2026-12-25")), [("resolve_sheet_conflict", ("booking", "BK-2"))])
        self.assertEqual(self.run_once(self.both(event_date="2026-12-23"))[1:], [("resolve_sheet_conflict", ("event_date", "2026-12-23"))])

    def test_person_fields_do_not_stop_the_machines_own_but_text_waits_for_the_person(self):
        row = self.both(changed_fields=["container", "carrier", "booking"], machine_fields=["booking"], carrier="COSCO")
        self.assertEqual(self.run_once(row), [("resolve_sheet_conflict", ("booking", "BK-2"))])
        row = self.both(changed_fields=["carrier", "booking"], machine_fields=["booking"], carrier="COSCO")
        self.assertEqual([args[0] for _, args in self.run_once(row)], ["carrier", "booking"])
        self.assertEqual(self.run_once(self.both(machine_fields=[])), [])

    def test_refusal_is_remembered_and_other_rows_go_on(self):
        self.refuse = {("booking", 9): "SHEET_DUPLICATE_TRIP", ("event_date", 9): "SHEET_DATE_HAS_MONEY"}
        calls = self.run_once(self.both(), self.both(existing_id=10, changed_fields=["booking"], machine_fields=["booking"], booking="BK-3"))
        self.assertIn(("resolve_sheet_conflict", ("booking", "BK-3")), calls)
        self.assertEqual(v7_auto_text.MACHINE_REFUSED, {(9, "booking", "BK-2"), (9, "event_date", "2026-12-12")})
        self.assertEqual((self.inbox.auto_errors, [row["after"] for row in self.inbox.auto_log]), (0, ["BK-3"]))

    def test_any_other_error_stops_the_book_and_counts(self):
        self.refuse = {("booking", 9): "STALE_LEDGER"}
        self.assertEqual(len(self.run_once(self.both())), 1)
        self.assertEqual((self.inbox.auto_errors, v7_auto_text.MACHINE_REFUSED), (1, set()))

    def test_summary_counts_machine_cells_as_machine_work(self):
        def count(*items):
            book = v7_inbox.summarize(1, projection(sheet_sync={"items": [{"sync_state": "CONFLICT", "sync_reason": "DIFFERENT_FIELDS",
                "existing_kind": "trip", "existing_id": 9, "source_row": 8, "container": "C1"} | item for item in items], "removed_items": []}))
            return book["text_diff"], book["trips_check"]["count"]
        self.assertEqual(count(self.both()), (1, 0))
        self.assertEqual(count(self.both(machine_fields=[])), (0, 1))
        self.assertEqual(count(self.both(machine_fields=["booking"])), (1, 1))


class AutoTripsTests(unittest.TestCase):
    """P3b (HANG-CHO-01 Q2 theo Q5 A): máy bấm thay "Duyệt" cho chuyến mới đủ điều kiện, chỉ khi bật."""

    NOW = 1793509200.0   # 1/11/2026 12:00 giờ VN

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "s.json"
        self.path.write_text("{}", encoding="utf-8")
        self.pasted = False
        self.calls = []
        new = {"sync_state": "NEW", "book_match": "COMMODITY_OK", "carrier": "HT", "origin": "KHO", "destination": "CANG"}
        self.items = [
            dict(new, source_row=10, container="OK1", event_date="2026-11-01"),
            dict(new, source_row=11, container="MIS1", event_date="2026-11-01", book_match="COMMODITY_MISMATCH"),
            dict(new, source_row=12, container="UNK1", event_date="2026-11-01", book_match="COMMODITY_UNKNOWN"),
            dict(new, source_row=13, container="LOCK1", event_date="2026-10-05"),    # tháng 10 khóa: máy mở, dán, khóa lại
            dict(new, source_row=17, container="OLD1", event_date="2026-09-05"),     # trước 10/2026: sổ gốc là chuẩn
            dict(new, source_row=14, container="FUT1", event_date="2026-11-02"),     # sau hôm nay
            dict(new, source_row=15, container="DUP1", event_date="2026-11-01"),     # paste_trips đẩy sang chờ kiểm
            {"sync_state": "CONFLICT", "sync_reason": "OTHER_CUSTOMER", "source_row": 16, "container": "OC1",
             "event_date": "2026-11-01", "book_match": "COMMODITY_OK"},
        ]

        def project(runner, ledger, actor):
            return projection(sheet_sync={"items": [] if self.pasted else [{"sync_state": "NEW"}], "removed_items": []})
        self.inbox = v7_inbox.Inbox(project, lambda: (str(self.path),), clock=lambda: self.NOW)
        test = self

        class Runner:
            version = 3

            def run(self, function, payload, actor):
                test.calls.append((function, payload, actor))
                if function == "list_customers":
                    return {"customers": [{"id": 1, "status": "active"}]}
                if function == "get_ledger":
                    return {"customer_id": 1, "version": self.version, "today_month": "2026-11-01", "month_locks": []}
                if function == "set_month_lock":
                    self.version += 1
                    return {"version": self.version}
                if function == "paste_trips":
                    if test.fail:
                        raise ApiError(409, "STALE_LEDGER", "x")
                    self.version += 1
                    test.pasted = True
                    ids = [100 + n for n in range(len(payload["trips"]))]
                    return {"trip_ids": ids, "pending_review": [{"trip_id": ids[-1], "reason": "WEB_DUPLICATE"}]}
                raise AssertionError(function)
        self.fail = False
        self.runner = Runner()

    def tearDown(self):
        self.dir.cleanup()

    def run_once(self):
        with patch.object(v7_inbox, "sheet_projection", return_value={"snapshot_sha256": "e" * 64, "items": self.items}):
            self.inbox.start(self.runner)
            wait_idle(self.inbox)
        return self.inbox.view(self.runner)

    def test_off_by_default(self):
        with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "text"}):
            view = self.run_once()
        self.assertFalse([c for c in self.calls if c[0] == "paste_trips"])
        self.assertEqual((view["auto"]["trips_enabled"], view["books"][0]["trips_new"]), (False, 1))

    def test_pastes_only_eligible_rows_and_logs(self):
        with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "text,trips"}):
            view = self.run_once()
        writes = [(c[0], c[1].get("month") or c[1].get("debt_month"), c[1].get("locked"), c[1]["expected_version"])
                  for c in self.calls if c[0] in ("paste_trips", "set_month_lock")]
        # Tháng 10 khóa: mở, dán, khóa lại, đúng phiên bản nối tiếp; rồi tháng 11 đang mở dán thẳng.
        self.assertEqual(writes, [("set_month_lock", "2026-10-01", False, 3), ("paste_trips", "2026-10-01", None, 4),
                                  ("set_month_lock", "2026-10-01", True, 5), ("paste_trips", "2026-11-01", None, 6)])
        pastes = [c for c in self.calls if c[0] == "paste_trips"]
        self.assertTrue(all(c[2] == v7_inbox.AUTO_ACTOR for c in self.calls if c[0] in ("paste_trips", "set_month_lock")))
        self.assertEqual([[t["container"] for t in c[1]["trips"]] for c in pastes], [["LOCK1"], ["OK1", "DUP1"]])
        self.assertTrue(all(t["unitPriceVnd"] is None and t["src"].startswith("sheet:" + "e" * 64)
                            for c in pastes for t in c[1]["trips"]))
        auto = view["auto"]
        self.assertEqual((auto["today_trips"], auto["today_trip_books"], auto["today_trips_pending"], auto["errors"]), (3, 1, 2, 0))
        self.assertEqual({(i["container"], i["pending"]) for i in auto["trip_items"]},
                         {("LOCK1", True), ("OK1", False), ("DUP1", True)})
        self.assertEqual((auto["today_count"], auto["items"]), (0, []))   # ô chữ đếm riêng
        self.assertEqual(view["books"], [])

    def test_same_key_on_rerun_and_error_stops_book(self):
        with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "trips"}):
            self.run_once()
            self.pasted = False
            self.inbox.key = None
            self.run_once()
        keys = [c[1]["idempotency_key"] for c in self.calls if c[0] == "paste_trips"]
        self.assertEqual((len(keys), len(set(keys))), (4, 2))   # cùng bản chụp, cùng dòng: DB trả lại kết quả cũ
        self.fail, self.pasted = True, False
        self.inbox.key = None
        with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "trips"}):
            view = self.run_once()
        self.assertEqual(view["auto"]["errors"], 1)
        # Lệnh dán lỗi trong tháng khóa: máy vẫn khóa lại tháng đã mở rồi mới dừng sổ.
        last = [(c[0], c[1].get("locked")) for c in self.calls if c[0] in ("paste_trips", "set_month_lock")][-3:]
        self.assertEqual(last, [("set_month_lock", False), ("paste_trips", None), ("set_month_lock", True)])


class AutoRoadTests(unittest.TestCase):
    """NGUON-CHUYEN-01 GĐ3: máy đưa chuyến bộ mới vào sổ của tab khách, cùng đường dán với chuyến biển, chỉ khi bật `road`."""

    NOW = 1793595600.0   # 2/11/2026 12:00 giờ VN

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "s.json"
        self.path.write_text("{}", encoding="utf-8")
        self.calls, self.pasted = [], False
        sha = "d" * 64

        def item(line, container, date, state="NEW"):
            return {"source_row": line, "container": container, "event_date": date, "carrier": "99Z-00001", "origin": "—",
                    "destination": "CHIMA", "shipper": None, "booking": "", "src": f"sheet:{sha}:{line}",
                    "note": "Chuyến bộ đồng bộ", "sync_state": state, "sync_reason": "" if state == "NEW" else "OTHER_CUSTOMER"}
        self.items = [item(5, "FAKU1000001", "2026-10-02"), item(6, "FAKU1000003", "2026-11-02"),
                      item(7, "FUTU0000001", "2026-11-03"),                      # sau hôm nay: chờ
                      item(8, "OTHU0000001", "2026-10-05", state="CONFLICT")]   # vướng sổ khác: để người
        self.road = {"snapshot_sha256": sha, "items": self.items}

        def project(runner, ledger, actor):
            road = {"items": [] if self.pasted else [{"sync_state": "NEW"}]}
            return projection(sheet_road=road)
        self.inbox = v7_inbox.Inbox(project, lambda: (str(self.path),), clock=lambda: self.NOW)
        test = self

        class Runner:
            version = 3

            def run(self, function, payload, actor):
                test.calls.append((function, payload, actor))
                if function == "list_customers":
                    return {"customers": [{"id": 1, "status": "active"}]}
                if function == "get_ledger":
                    return {"customer_id": 1, "version": self.version, "today_month": "2026-11-01", "month_locks": []}
                if function in ("set_month_lock", "paste_trips"):
                    self.version += 1
                    test.pasted = test.pasted or function == "paste_trips"
                    if function == "paste_trips":
                        return {"trip_ids": [100 + n for n in range(len(payload["trips"]))], "pending_review": []}
                    return {"version": self.version}
                raise AssertionError(function)
        self.runner = Runner()

    def tearDown(self):
        self.dir.cleanup()

    def run_once(self, flags):
        with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": flags}), \
                patch.object(v7_inbox, "road_projection", return_value=self.road), \
                patch.object(v7_inbox, "sheet_projection", side_effect=AssertionError("không có chuyến biển nào")):
            self.inbox.start(self.runner)
            wait_idle(self.inbox)
            return self.inbox.view(self.runner)

    def test_off_unless_road_is_enabled(self):
        view = self.run_once("text,trips")
        self.assertFalse([c for c in self.calls if c[0] == "paste_trips"])
        self.assertEqual((view["books"][0]["trips_new"], view["books"][0]["road_new"]), (1, 1))

    def test_pastes_new_road_trips_by_month_and_relocks_october(self):
        written = []
        self.inbox.on_written = written.append   # SO-DOI-TUC-THI-01: trang đang mở sổ 1 đọc lại ngay sau lượt máy
        view = self.run_once("road")
        self.assertEqual(written, [1])
        writes = [(c[0], c[1].get("month") or c[1].get("debt_month"), c[1].get("locked"), c[1]["expected_version"], c[2])
                  for c in self.calls if c[0] in ("paste_trips", "set_month_lock")]
        machine = v7_inbox.AUTO_ACTOR
        self.assertEqual(writes, [("set_month_lock", "2026-10-01", False, 3, machine), ("paste_trips", "2026-10-01", None, 4, machine),
                                  ("set_month_lock", "2026-10-01", True, 5, machine), ("paste_trips", "2026-11-01", None, 6, machine)])
        trips = [t for c in self.calls if c[0] == "paste_trips" for t in c[1]["trips"]]
        self.assertEqual([(t["container"], t["src"], t["note"], t["from"], t["unitPriceVnd"]) for t in trips],
                         [("FAKU1000001", "sheet:" + "d" * 64 + ":5", "Chuyến bộ đồng bộ", "—", None),
                          ("FAKU1000003", "sheet:" + "d" * 64 + ":6", "Chuyến bộ đồng bộ", "—", None)])
        auto = view["auto"]
        self.assertEqual((auto["today_trips"], auto["errors"]), (2, 0))
        self.assertTrue(all(entry["road"] for entry in auto["trip_items"]))

    def test_no_signal_when_machine_writes_nothing(self):
        """SO-DOI-TUC-THI-01: sổ có việc mà máy không ghi được gì (chuyến sau hôm nay, vướng sổ khác) thì không báo trang đọc
        lại. Đo trên `hao` 3/12/2026: 5 sổ bị báo ở mỗi lượt theo tín hiệu, khoảng 3 phút một lần, dù máy không ghi."""
        self.road["items"] = [item for item in self.items if item["container"] in ("FUTU0000001", "OTHU0000001")]
        written = []
        self.inbox.on_written = written.append
        view = self.run_once("road")
        self.assertFalse([c for c in self.calls if c[0] in ("paste_trips", "set_month_lock")])
        self.assertEqual(view["books"][0]["road_new"], 1, "sổ vẫn có việc, máy đã xét sổ này")
        self.assertEqual(written, [])


class AutoDateFillTests(unittest.TestCase):
    """MAY-KHOA-01 nhóm A: dòng sổ gốc không ngày, cùng tháng nợ, máy điền ngày theo Sheet (tháng khóa thì mở rồi khóa lại)."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "s.json"
        self.path.write_text("{}", encoding="utf-8")
        self.calls = []
        fill = {"sync_state": "CONFLICT", "sync_reason": "DIFFERENT_FIELDS", "existing_kind": "legacy",
                "existing_values": {"event_date": None}}
        self.items = [
            dict(fill, changed_fields=["event_date", "shipper_unavailable"], existing_id=5, source_row=12, container="D1",
                 event_date="2026-03-18", existing_debt_month="2026-03-01"),
            dict(fill, changed_fields=["event_date", "origin"], existing_id=6, source_row=13, container="D2", origin="KHO B",
                 event_date="2026-11-02", existing_debt_month="2026-11-01", existing_values={"event_date": None, "origin": "KHO A"}),
            dict(fill, changed_fields=["event_date"], existing_id=7, source_row=14, container="D3",   # khác tháng nợ: người xem
                 event_date="2026-04-01", existing_debt_month="2026-03-01"),
            dict(fill, changed_fields=["event_date"], existing_id=8, source_row=15, container="D4",   # đã có ngày: người xem
                 event_date="2026-03-20", existing_debt_month="2026-03-01", existing_values={"event_date": "2026-03-10"}),
            dict(fill, changed_fields=["event_date"], existing_id=9, source_row=16, container="D5",   # cùng tháng 3 với D1
                 event_date="2026-03-25", existing_debt_month="2026-03-01"),
        ]
        self.inbox = v7_inbox.Inbox(lambda runner, ledger, actor: projection(sheet_sync={"items": [], "removed_items": []}),
                                    lambda: (str(self.path),))
        test = self

        class Runner:
            version = 3

            def run(self, function, payload, actor):
                test.calls.append((function, payload, actor))
                if function == "list_customers":
                    return {"customers": [{"id": 1, "status": "active"}]}
                if function == "get_ledger":
                    return {"customer_id": 1, "version": self.version, "today_month": "2026-11-01", "month_locks": []}
                if function in ("set_month_lock", "edit_legacy_trip", "resolve_sheet_conflict"):
                    self.version += 1
                    return {"version": self.version}
                raise AssertionError(function)
        self.runner = Runner()

    def tearDown(self):
        self.dir.cleanup()

    def test_summary_counts_fill_as_machine_text_work(self):
        book = v7_inbox.summarize(1, projection(sheet_sync={"items": self.items, "removed_items": []}))
        self.assertEqual((book["text_diff"], book["trips_check"]["count"]), (3, 2))

    def test_fills_date_only_for_undated_same_month_rows(self):
        with patch.object(v7_inbox, "sheet_projection", return_value={"snapshot_sha256": "e" * 64, "items": self.items}), \
                patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "text"}):
            self.inbox._auto_text(self.runner, 1)
        writes = [(c[0], c[1].get("legacy_row_id") or c[1].get("target_id"), c[1].get("field"), c[1].get("value"),
                   c[1].get("month"), c[1].get("locked"), c[1]["expected_version"])
                  for c in self.calls if c[0] != "get_ledger"]
        self.assertEqual(writes, [
            ("resolve_sheet_conflict", 6, "origin", None, None, None, 3),       # ô chữ trước, không cần mở tháng
            ("set_month_lock", None, None, None, "2026-03-01", False, 4),       # tháng 3 khóa: mở một lần
            ("edit_legacy_trip", 5, "event_date", "2026-03-18", None, None, 5),
            ("edit_legacy_trip", 9, "event_date", "2026-03-25", None, None, 6),
            ("set_month_lock", None, None, None, "2026-03-01", True, 7),        # khóa lại một lần cho cả hai dòng
            ("edit_legacy_trip", 6, "event_date", "2026-11-02", None, None, 8),  # tháng 11 đang mở: sửa thẳng
        ])
        self.assertTrue(all(c[2] == v7_inbox.AUTO_ACTOR for c in self.calls))
        self.assertEqual(self.inbox.auto_errors, 0)
        self.assertEqual([(i["container"], i["field"], i["after"]) for i in self.inbox.auto_log if i["field"] == "event_date"],
                         [("D2", "event_date", "2026-11-02"), ("D5", "event_date", "2026-03-25"),
                          ("D1", "event_date", "2026-03-18")])

    def test_error_in_month_relocks_once_and_keeps_earlier_fills(self):
        test = self
        original = self.runner.run

        def failing(function, payload, actor):
            if function == "edit_legacy_trip" and payload["legacy_row_id"] == 9:
                test.calls.append((function, payload, actor))
                raise ApiError(409, "STALE_LEDGER", "x")
            return original(function, payload, actor)
        self.runner.run = failing
        with patch.object(v7_inbox, "sheet_projection", return_value={"snapshot_sha256": "e" * 64, "items": self.items}), \
                patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "text"}):
            self.inbox._auto_text(self.runner, 1)
        locks = [c[1]["locked"] for c in self.calls if c[0] == "set_month_lock"]
        self.assertEqual(locks, [False, True])                     # lỗi giữa tháng: vẫn khóa lại, đúng một lần
        self.assertFalse([c for c in self.calls if c[0] == "edit_legacy_trip" and c[1]["legacy_row_id"] == 6])  # dừng sổ
        self.assertEqual(self.inbox.auto_errors, 1)
        self.assertEqual([i["container"] for i in self.inbox.auto_log if i["field"] == "event_date"], ["D1"])


class AutoContainerTests(unittest.TestCase):
    """MAY-SUA-CONT-01: booking sửa số container của chuyến máy đã đưa vào sổ thì máy sửa ô container, không thêm chuyến."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "s.json"
        self.path.write_text("{}", encoding="utf-8")
        self.calls = []
        fix = {"sync_state": "CONFLICT", "sync_reason": "CONTAINER_CHANGED", "changed_fields": ["container"],
               "existing_kind": "trip"}
        self.items = [
            dict(fix, container="FIXED12", existing_id=12, existing_debt_month="2026-12-01", existing_values={"container": "TYPO12"}),
            dict(fix, container="FIXED10", existing_id=10, existing_debt_month="2026-10-01", existing_values={"container": "TYPO10"}),
            dict(fix, container="FIXED9", existing_id=9, existing_debt_month="2026-09-01", existing_values={"container": "TYPO9"}),
            {"sync_state": "NEW", "container": "NEW1"},
        ]
        self.inbox = v7_inbox.Inbox(lambda runner, ledger, actor: projection(sheet_sync={"items": self.items, "removed_items": []}),
                                    lambda: (str(self.path),))
        test = self

        class Runner:
            version = 3

            def run(self, function, payload, actor):
                test.calls.append((function, payload, actor))
                if function == "list_customers":
                    return {"customers": [{"id": 1, "status": "active"}]}
                if function == "get_ledger":
                    return {"customer_id": 1, "version": self.version, "today_month": "2026-12-01", "month_locks": []}
                if function in ("set_month_lock", "edit_trip_info"):
                    self.version += 1
                    return {"version": self.version}
                raise AssertionError(function)
        self.runner = Runner()

    def tearDown(self):
        self.dir.cleanup()

    def test_summary_counts_fix_as_check_and_machine_work(self):
        book = v7_inbox.summarize(1, projection(sheet_sync={"items": self.items, "removed_items": []}))
        self.assertEqual((book["container_fix"], book["trips_check"], book["trips_new"]),
                         (3, {"count": 3, "reasons": {"CONTAINER_CHANGED": 3}}, 1))

    def test_edits_container_in_open_and_machine_locked_months_only(self):
        with patch.object(v7_inbox, "sheet_projection", return_value={"snapshot_sha256": "e" * 64, "items": self.items}):
            self.inbox._auto_container(self.runner, 1)
        writes = [(c[0], c[1].get("trip_id"), c[1].get("field"), c[1].get("value"), c[1].get("month"), c[1].get("locked"),
                   c[1]["expected_version"]) for c in self.calls if c[0] != "get_ledger"]
        self.assertEqual(writes, [
            ("set_month_lock", None, None, None, "2026-10-01", False, 3),   # tháng 10 khóa, từ mốc máy: mở, sửa, khóa lại
            ("edit_trip_info", 10, "container", "FIXED10", None, None, 4),
            ("set_month_lock", None, None, None, "2026-10-01", True, 5),
            ("edit_trip_info", 12, "container", "FIXED12", None, None, 6),   # tháng hiện tại mở: sửa thẳng; tháng 9 để người
        ])
        self.assertTrue(all(c[2] == v7_inbox.AUTO_ACTOR for c in self.calls))
        self.assertEqual(self.inbox.auto_errors, 0)
        self.assertEqual([(i["kind"], i["before"], i["after"]) for i in self.inbox.auto_log],
                         [("container", "TYPO12", "FIXED12"), ("container", "TYPO10", "FIXED10")])
        keys = [c[1]["idempotency_key"] for c in self.calls if c[0] == "edit_trip_info"]
        self.assertEqual(len(set(keys)), 2)

    def test_round_fixes_containers_before_pasting_new_trips_only_with_trips_flag(self):
        order = []
        with patch.object(v7_inbox.Inbox, "_auto_container", lambda inbox, runner, c: order.append("container")), \
                patch.object(v7_inbox.Inbox, "_auto_trips", lambda inbox, runner, c: order.append("trips")):
            with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "text"}):
                self.inbox.refresh_all(self.runner)
            self.assertEqual(order, [])
            self.inbox.key = None
            with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "trips"}):
                self.inbox.refresh_all(self.runner)
        self.assertEqual(order, ["container", "trips"])

    def test_history_rebuilds_machine_container_edits(self):
        at = datetime(2026, 12, 4, 1, 32, tzinfo=UTC).isoformat()
        edit = {"kind": "trip_edit", "actor": v7_inbox.AUTO_ACTOR, "at": at,
                "before": {"trip": {"id": 806, "field": "container", "value": "TYPO1"}},
                "after": {"trip": {"id": 806, "field": "container", "value": "FIXED1"}}}
        person = {**edit, "actor": "nguoi@vi.du"}
        other = {**edit, "after": {"trip": {"id": 806, "field": "origin", "value": "KHO B"}}}
        entries = v7_inbox.machine_entries(1, {"events": [edit, person, other]}, "2026-12-04")
        self.assertEqual([{k: e[k] for k in ("kind", "container", "field", "before", "after")} for e in entries],
                         [{"kind": "container", "container": "FIXED1", "field": "container", "before": "TYPO1", "after": "FIXED1"}])


class AutoRemovedTests(unittest.TestCase):
    """MAY-XOA-CHUYEN-01: booking xóa dòng thì máy xóa chuyến, sau một giờ thấy mất, không quá REMOVE_MAX_PER_ROUND một lượt."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "s.json"
        self.path.write_text("{}", encoding="utf-8")
        self.now, self.calls = 1_800_000_000.0, []
        gone = [{"trip_id": 12, "container": "GONE12", "event_date": "2026-12-03", "month": "2026-12-01", "machine_deletes": True},
                {"trip_id": 10, "container": "GONE10", "event_date": "2026-10-03", "month": "2026-10-01", "machine_deletes": True},
                {"trip_id": 9, "container": "GONE9", "event_date": "2026-09-03", "month": "2026-09-01", "machine_deletes": True}]
        self.removed = {1: gone}
        self.inbox = v7_inbox.Inbox(
            lambda runner, ledger, actor: projection(sheet_sync={"items": [], "removed_items": self.removed.get(ledger["customer_id"], [])}),
            lambda: (str(self.path),), clock=lambda: self.now)
        test = self

        class Runner:
            version = 3

            def run(self, function, payload, actor):
                test.calls.append((function, payload, actor))
                if function == "list_customers":
                    return {"customers": [{"id": c, "status": "active"} for c in (1, 2)]}
                if function == "get_ledger":
                    return {"customer_id": payload["customer_id"], "version": self.version, "today_month": "2026-12-01",
                            "month_locks": []}
                if function in ("set_month_lock", "delete_trip"):
                    self.version += 1
                    return {"version": self.version}
                raise AssertionError(function)
        self.runner = Runner()

    def tearDown(self):
        self.dir.cleanup()

    def books(self, *ids):
        return {1: {"removed": {"trip_ids": list(ids), "lost": len(ids)}}}

    def test_a_trip_crossed_out_without_money_is_deleted_after_an_hour_like_a_gone_row(self):
        # BOOKING-GACH-01: cùng đường xóa, cùng một giờ chờ, cùng trần mỗi lượt với chuyến booking đã xóa dòng.
        crossed = {"trip_id": 78, "container": "CROSS78", "event_date": "2026-12-03", "month": "2026-12-01", "amount_vnd": None,
                   "has_money": False, "machine_deletes": True}
        sync = {"snapshot_sha256": "e" * 64, "items": [], "removed_items": [], "cancelled_items": [crossed]}
        book = v7_inbox.summarize(1, projection(sheet_sync=sync))
        self.assertEqual(book["removed"], {"count": 1, "amount_vnd": "0", "trip_ids": [78], "lost": 1})
        self.assertEqual(self.inbox._removal_due({1: book}), {})
        self.now += v7_inbox.REMOVE_AFTER_SECONDS
        self.assertEqual(self.inbox._removal_due({1: book}), {1: [78]})
        # Có người gõ giá giữa lúc tính và lúc xóa: lần đọc lại ngay trước khi xóa thấy có tiền thì thôi.
        priced = {**sync, "cancelled_items": [{**crossed, "amount_vnd": "500", "has_money": True, "machine_deletes": False}]}
        with patch.object(v7_inbox, "sheet_projection", return_value=priced):
            self.inbox._auto_removed(self.runner, 1, {78})
        self.assertNotIn("delete_trip", [call[0] for call in self.calls])
        with patch.object(v7_inbox, "sheet_projection", return_value=sync):
            self.inbox._auto_removed(self.runner, 1, {78})
        self.assertEqual([call[1]["trip_id"] for call in self.calls if call[0] == "delete_trip"], [78])

    def test_only_trips_past_the_hour_are_deleted_even_when_another_one_is_also_gone(self):
        with patch.object(v7_inbox, "sheet_projection", return_value={"removed_items": self.removed[1], "snapshot_sha256": "e" * 64}):
            self.inbox._auto_removed(self.runner, 1, {12})   # chuyến 10 cũng mất nhưng chưa đủ giờ
        self.assertEqual([call[1]["trip_id"] for call in self.calls if call[0] == "delete_trip"], [12])

    def test_from_the_booking_file_to_the_delete_command(self):
        """Cả đường thật: snapshot.json → sheet_projection → summarize → chờ một giờ → delete_trip. Chỉ chuyến chưa có tiền bị xóa."""
        import v7_api_sheet
        note = "Chuyến đồng bộ"

        def row(line, container, status="CANCELLED", date="2026-12-03"):
            return {"source_row": line, "container": container, "carrier": "WH", "event_date": date, "origin": "A", "destination": "B",
                    "booking": f"BK{line}", "customer_name": "KHACH THU", "source_date": date, "status": status, "durian_type": None, "commodity": "DỪA"}

        def trip(trip_id, container, line, **money):
            return {"id": trip_id, "container": container, "event_date": "2026-12-03", "month": "2026-12-01", "booking": f"BK{line}",
                    "status": "confirmed", "note": note, "unit_price_vnd": None, "other_fee_vnd": None, "amount_vnd": None, **money}
        trips = [trip(21, "PAID0000001", 2, unit_price_vnd="900", amount_vnd="900"), trip(22, "BARE0000002", 3), trip(23, "LIVE0000003", 4),
                 trip(24, "NODATE00004", 5, unit_price_vnd="700", amount_vnd="700"),
                 {**trip(25, "ROAD0000005", 6, unit_price_vnd="600", amount_vnd="600"), "note": "Chuyến bộ đồng bộ"},
                 trip(26, "GONEPAID006", 7, unit_price_vnd="500", amount_vnd="500"), trip(27, "GONEBARE007", 8)]   # booking xóa hẳn dòng
        road = Path(self.dir.name) / "road.json"
        road.write_text("{}", encoding="utf-8")   # nội dung lấy từ `names`
        files = {"snapshot.json": {"rows": [row(2, "PAID0000001"), row(3, "BARE0000002"), row(4, "LIVE0000003", "READY"), row(5, "NODATE00004", date=None)]}}
        test = self

        class Runner:
            def run(self, function, payload, actor, **_):
                if function == "list_customers":
                    return {"customers": [{"id": 1, "name": "KHACH THU", "status": "active", "commodity": "Dừa"}]}
                if function == "get_ledger":
                    return {"customer_id": 1, "version": 3, "today_month": "2026-12-01", "month_locks": [], "legacy_rows": [], "events": [],
                            "adjustments": [], "trips": [t for t in trips if t["id"] not in test.gone]}
                if function in ("list_sheet_trip_refs", "list_legacy_trip_refs"):
                    return {"items": []}
                if function == "delete_trip":
                    test.gone.append(payload["trip_id"])
                    return {"version": 4}
                raise AssertionError(function)
        self.gone, runner = [], Runner()
        names = {"load_snapshot": {**files["snapshot.json"], "sha256": "e" * 64, "source": "booking"}, "load_baseline": {"cutover_id": 1},
                 "load_price_snapshot": {"rows": []},
                 "load_road_snapshot": {"rows": [{"source_row": 2, "container": "ROAD0000005", "event_date": "2026-12-03", "owner": "KHACH THU",
                                                  "status": "CANCELLED"}, {"source_row": 3, "container": "ROAD0000006", "status": "READY"}]}}
        with patch.object(v7_api_sheet, "cached_load", side_effect=lambda load, path: names[load.__name__]), \
                patch.object(v7_api_sheet, "ROAD_SNAPSHOT_PATH", str(road)):
            sync = v7_api_sheet.sheet_projection(runner, runner.run("get_ledger", {}, "t"), "t")
            book = v7_inbox.summarize(1, projection(sheet_sync=sync))
            self.assertEqual((book["removed"]["count"], book["removed"]["trip_ids"]), (6, [27, 22]))
            self.assertEqual(self.inbox._removal_due({1: book}), {})
            self.now += v7_inbox.REMOVE_AFTER_SECONDS
            self.assertEqual(self.inbox._removal_due({1: book}), {1: [27, 22]})
            self.inbox._auto_removed(runner, 1, set(range(21, 28)))   # dù ai đưa nhầm chuyến có tiền vào danh sách đến hạn
        self.assertEqual(self.gone, [27, 22])

    def test_a_crossed_out_trip_with_money_is_counted_but_never_given_to_the_machine(self):
        # BOOKING-GACH-01: có thể còn phí hủy phải thu, nên người chọn; máy không tự xóa dù đã quá một giờ.
        crossed = {"trip_id": 77, "container": "CROSS77", "event_date": "2026-12-03", "month": "2026-12-01", "amount_vnd": "500",
                   "has_money": True, "machine_deletes": False}
        sync = {"snapshot_sha256": "e" * 64, "items": [], "removed_items": [], "cancelled_items": [crossed]}
        book = v7_inbox.summarize(1, projection(sheet_sync=sync))
        self.assertEqual(book["removed"], {"count": 1, "amount_vnd": "500", "trip_ids": [], "lost": 0})
        self.inbox._removal_due({1: book})
        self.now += v7_inbox.REMOVE_AFTER_SECONDS
        self.assertEqual(self.inbox._removal_due({1: book}), {})
        with patch.object(v7_inbox, "sheet_projection", return_value=sync):
            self.inbox._auto_removed(self.runner, 1, {77})   # dòng vừa bị gạch giữa lúc tính và lúc xóa
        self.assertNotIn("delete_trip", [call[0] for call in self.calls])

    def test_due_only_after_an_hour_and_a_trip_back_on_booking_starts_over(self):
        self.assertEqual(self.inbox._removal_due(self.books(12, 10)), {})
        self.now += v7_inbox.REMOVE_AFTER_SECONDS - 1
        self.assertEqual(self.inbox._removal_due(self.books(12, 10)), {})
        self.assertEqual(self.inbox._removal_due(self.books(10)), {})        # 12 có lại trên booking: thôi đếm
        self.now += 1
        self.assertEqual(self.inbox._removal_due(self.books(12, 10)), {1: [10]})   # 12 mất lại: đếm từ đầu

    def test_too_many_missing_at_once_deletes_nothing(self):
        many = {cid: {"removed": {"trip_ids": [cid * 10 + n for n in range(2)], "lost": 2}} for cid in (1, 2, 3)}
        self.inbox._removal_due(many)
        self.now += v7_inbox.REMOVE_AFTER_SECONDS
        with redirect_stderr(io.StringIO()) as err:
            self.assertEqual(self.inbox._removal_due(many), {})
        self.assertIn("nghi lỗi nguồn", err.getvalue())
        del many[3]
        self.assertEqual(self.inbox._removal_due(many), {1: [10, 11], 2: [20, 21]})

    def test_priced_trips_still_count_towards_the_broken_source_limit(self):
        """File booking hỏng làm mất 6 dòng, 4 chuyến có tiền: máy không được xóa 2 chuyến còn lại chỉ vì chúng dưới trần."""
        def gone(trip_id, priced):
            return {"trip_id": trip_id, "container": f"G{trip_id}", "amount_vnd": "5" if priced else None, "has_money": priced, "machine_deletes": not priced}

        def book(priced):
            rows = [gone(n, n < priced) for n in range(priced + 2)]
            return {1: v7_inbox.summarize(1, projection(sheet_sync={"items": [], "removed_items": rows}))}
        for priced, expected in ((4, {}), (3, {1: [3, 4]})):
            with self.subTest(priced), redirect_stderr(io.StringIO()) as err:
                self.inbox.removed_seen = {}
                self.inbox._removal_due(book(priced))
                self.now += v7_inbox.REMOVE_AFTER_SECONDS
                self.assertEqual(self.inbox._removal_due(book(priced)), expected)
                self.assertEqual("nghi lỗi nguồn" in err.getvalue(), not expected)

    def test_deletes_due_trips_in_open_and_machine_locked_months_only(self):
        with patch.object(v7_inbox, "sheet_projection",
                          return_value={"snapshot_sha256": "e" * 64, "items": [], "removed_items": self.removed[1]}):
            self.inbox._auto_removed(self.runner, 1, {12, 10, 9, 99})
        writes = [(c[0], c[1].get("trip_id"), c[1].get("month"), c[1].get("locked"), c[1]["expected_version"])
                  for c in self.calls if c[0] != "get_ledger"]
        self.assertEqual(writes, [
            ("set_month_lock", None, "2026-10-01", False, 3),   # tháng 10 khóa, từ mốc máy: mở, xóa, khóa lại
            ("delete_trip", 10, None, None, 4),
            ("set_month_lock", None, "2026-10-01", True, 5),
            ("delete_trip", 12, None, None, 6),                  # tháng hiện tại mở; tháng 9 để người; 99 không còn trong danh sách
        ])
        self.assertTrue(all(c[2] == v7_inbox.AUTO_ACTOR for c in self.calls))
        self.assertEqual([(i["kind"], i["container"]) for i in self.inbox.auto_log], [("removed", "GONE12"), ("removed", "GONE10")])

    def test_round_deletes_after_the_wait_only_with_trips_flag(self):
        deleted = []
        with patch.object(v7_inbox.Inbox, "_auto_removed", lambda inbox, runner, c, due: deleted.append((c, sorted(due)))):
            with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "trips"}):
                self.inbox.refresh_all(self.runner)
                self.assertEqual(deleted, [])                    # lượt đầu chỉ ghi lúc thấy mất
                self.now += v7_inbox.REMOVE_AFTER_SECONDS
                self.inbox.refresh_all(self.runner)
            self.assertEqual(deleted, [(1, [9, 10, 12])])
            deleted.clear()
            with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": "text,ps"}):
                self.inbox.refresh_all(self.runner)
        self.assertEqual(deleted, [])

    def test_history_rebuilds_machine_deletes(self):
        at = datetime.fromtimestamp(self.now, UTC).isoformat()
        delete = {"kind": "trip_delete", "actor": v7_inbox.AUTO_ACTOR, "at": at,
                  "before": {"trip": {"id": 9, "container": "GONE9", "event_date": "2026-12-03"}},
                  "after": {"trip": {"id": 9, "deleted": True}}}
        day = v7_inbox._vn_day(self.now)
        entries = v7_inbox.machine_entries(1, {"events": [delete, {**delete, "actor": "nguoi@vi.du"}]}, day)
        self.assertEqual([{k: e[k] for k in ("kind", "container", "event_date")} for e in entries],
                         [{"kind": "removed", "container": "GONE9", "event_date": "2026-12-03"}])


class MachineAfterRestartTests(unittest.TestCase):
    """Rà máy tự ghi 4/11/2026: tháng máy mở mà chưa khóa thì lượt sau khóa lại; "Máy đã tự làm hôm nay" nạp lại từ Lịch sử."""

    NOW = 1793595600.0   # 2/11/2026 12:00 giờ VN
    MACHINE = v7_inbox.AUTO_ACTOR

    @staticmethod
    def at(minutes_ago):   # dạng `at` của get_ledger (timestamptz, giờ VN)
        from datetime import UTC, datetime, timedelta, timezone
        moment = datetime.fromtimestamp(MachineAfterRestartTests.NOW, UTC) - timedelta(minutes=minutes_ago)
        return moment.astimezone(timezone(timedelta(hours=7))).isoformat()

    def lock_event(self, month, locked, actor, minutes_ago):
        return {"kind": "month_lock", "actor": actor, "at": self.at(minutes_ago),
                "before": {"month": month + "-01", "locked": not locked}, "after": {"month": month + "-01", "locked": locked}}

    def test_left_open_only_when_machine_opened_last_and_long_enough(self):
        ledger = {"today_month": "2026-11-01",
                  "month_locks": [{"month": m + "-01", "locked": locked} for m, locked in
                                  (("2026-08", False), ("2026-09", False), ("2026-10", False), ("2026-07", True),
                                   ("2026-11", False))],
                  "events": [   # mới nhất trước, như get_ledger
                      self.lock_event("2026-11", False, self.MACHINE, 30),   # tháng hiện tại: mở là thường
                      self.lock_event("2026-10", False, self.MACHINE, 3),    # máy đang ghi dở: chưa giành
                      self.lock_event("2026-09", False, "nguoi@vi.du", 40),   # người mở sau máy: giữ
                      self.lock_event("2026-09", False, self.MACHINE, 50),
                      self.lock_event("2026-08", False, self.MACHINE, 45),   # máy mở rồi tắt giữa chừng
                      self.lock_event("2026-07", False, self.MACHINE, 60)]}  # đã khóa lại (cờ khóa)
        self.assertEqual(v7_inbox.machine_left_open(ledger, self.NOW), ["2026-08"])
        self.assertEqual(v7_inbox.machine_left_open(ledger, self.NOW + 600), ["2026-08", "2026-10"])

    def history(self):
        """Lịch sử một sổ: đủ các loại việc máy làm hôm nay, một việc hôm qua và một việc của người."""
        def ev(kind, minutes_ago, before, after, actor=self.MACHINE):
            return {"kind": kind, "actor": actor, "at": self.at(minutes_ago), "before": before, "after": after}
        legacy = {"legacy_row_id": 22, "container": "CONT22", "debt_month": "2026-10-01", "event_date": "2026-10-05"}
        return {"customer_id": 1, "today_month": "2026-11-01", "month_locks": [],
                "trips": [{"id": 21, "container": "CONT21", "month": "2026-10-01", "event_date": "2026-10-03"},
                          {"id": 31, "container": "CONT31", "month": "2026-11-01", "event_date": "2026-11-01"}],
                "legacy_rows": [{"id": 40, "current": {"container": "CONT40"}}],
                "events": list(reversed([
                    ev("paste", 60 * 24, {}, {"trips": [{"trip_id": 30, "container": "HOMQUA", "status": "confirmed"}]}),
                    ev("month_lock", 10, {"month": "2026-10-01", "locked": True}, {"month": "2026-10-01", "locked": False}),
                    ev("price_edit", 10, {"price": {"trip_id": 21, "unit_price_vnd": None, "other_fee_vnd": None}},
                       {"price": {"trip_id": 21, "unit_price_vnd": "50000000", "other_fee_vnd": None}}),
                    ev("legacy_edit", 10, {"legacy": {**legacy, "field": "unit_price_vnd", "unit_price_vnd": None, "other_fee_vnd": None}},
                       {"legacy": {**legacy, "field": "unit_price_vnd", "unit_price_vnd": "45000000", "other_fee_vnd": None}}),
                    ev("legacy_edit", 10, {"legacy": {**legacy, "field": "other_fee_vnd", "unit_price_vnd": "45000000", "other_fee_vnd": None}},
                       {"legacy": {**legacy, "field": "other_fee_vnd", "unit_price_vnd": "45000000", "other_fee_vnd": "300000"}}),
                    ev("month_lock", 10, {"month": "2026-10-01", "locked": False}, {"month": "2026-10-01", "locked": True}),
                    ev("legacy_edit", 8, {"legacy": {**legacy, "legacy_row_id": 23, "container": "D1", "field": "event_date", "value": None}},
                       {"legacy": {**legacy, "legacy_row_id": 23, "container": "D1", "field": "event_date", "value": "2026-10-07"}}),
                    ev("sheet_conflict_resolved", 6, {"field": "origin", "value": "KHO A"},
                       {"field": "origin", "decision": "use_sheet", "sheet_value": " KHO B ", "target": {"kind": "legacy", "id": 40}}),
                    ev("paste", 5, {}, {"trips": [{"trip_id": 31, "container": "CONT31", "event_date": "2026-11-01", "status": "confirmed"},
                                                  {"trip_id": 32, "container": "CONT32", "event_date": "2026-11-02",
                                                   "status": "pending_review", "note": "Chuyến bộ đồng bộ"}]}),
                    ev("price_edit", 4, {"price": {"trip_id": 31}}, {"price": {"trip_id": 31, "unit_price_vnd": "1"}},
                       actor="nguoi@vi.du")]))}

    def test_entries_rebuilt_from_history_in_auto_log_shape(self):
        entries = v7_inbox.machine_entries(1, self.history(), "2026-11-02")
        brief = [(e.get("kind"), e["container"]) for e in entries]
        # Giá máy ghi theo Sheet sổ nợ (price_edit, ô giá dòng sổ gốc) không dựng lại nữa: máy giá Sheet gỡ 11/12/2026.
        self.assertEqual(brief, [("trip", "CONT31"), ("trip", "CONT32"), (None, "CONT40"), (None, "D1")])
        text, date, trip, road = entries[2], entries[3], entries[0], entries[1]
        self.assertEqual((text["field"], text["before"], text["after"]), ("origin", "KHO A", "KHO B"))
        self.assertEqual((date["field"], date["before"], date["after"]), ("event_date", None, "2026-10-07"))
        self.assertEqual((trip["trip_id"], trip["pending"], "road" in trip), (31, False, False))
        self.assertEqual((road["pending"], road["road"]), (True, True))

    def runner(self, ledger, calls):
        class Runner:
            def run(self, function, payload, actor):
                calls.append((function, payload, actor))
                if function == "list_customers":
                    return {"customers": [{"id": 1, "status": "active"}]}
                if function == "get_ledger":
                    return {**ledger, "version": 9}
                if function == "set_month_lock":
                    return {"version": 10}
                raise AssertionError(function)
        return Runner()

    def test_first_pass_after_restart_reloads_today_and_relocks_month_left_open(self):
        ledger = self.history()
        ledger["month_locks"] = [{"month": "2026-09-01", "locked": False}]
        ledger["events"] = [self.lock_event("2026-09", False, self.MACHINE, 30)] + ledger["events"]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "s.json"
            path.write_text("{}", encoding="utf-8")
            inbox = v7_inbox.Inbox(lambda runner, ledger, actor: projection(), lambda: (str(path),), clock=lambda: self.NOW)
            calls = []
            with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": ""}), patch("sys.stderr"):
                inbox.start(self.runner(ledger, calls))
                wait_idle(inbox)
                auto = inbox.view(self.runner(ledger, calls))["auto"]
                self.assertEqual((auto["today_trips"], auto["today_trips_pending"], auto["today_count"]), (2, 1, 2))
                self.assertNotIn("today_prices", auto)
                locks = [(c[1]["month"], c[1]["locked"], c[1]["expected_version"], c[2]) for c in calls if c[0] == "set_month_lock"]
                self.assertEqual(locks, [("2026-09-01", True, 9, self.MACHINE)])
                inbox.key = None   # lượt sau cùng ngày: không nạp trùng
                inbox.start(self.runner(ledger, calls))
                wait_idle(inbox)
                self.assertEqual(inbox.view(self.runner(ledger, calls))["auto"]["today_trips"], 2)

    def test_pending_relock_runs_without_sheet_change(self):
        # Audit 19/11/2026 (A03), ca của probe: biết tháng máy bỏ ngỏ, bản chụp Sheet không đổi nên tick không chạy lượt nền.
        ledger = self.history()
        ledger["month_locks"] = [{"month": "2026-10-01", "locked": False}]
        ledger["events"] = [self.lock_event("2026-10", False, self.MACHINE, 30)] + ledger["events"]
        inbox = v7_inbox.Inbox(lambda *args: projection(), lambda: (), clock=lambda: self.NOW)
        inbox.computed_at, inbox.key = self.NOW - 60, ()
        inbox.machine_open = {1: ["2026-10"]}
        calls, written = [], []
        inbox.on_written = written.append
        with patch("sys.stderr"):
            self.assertFalse(inbox.tick(self.runner(ledger, calls)))
            self.assertTrue(inbox.relock_if_due(self.runner(ledger, calls)))
        self.assertEqual(written, [1])
        self.assertEqual([(c[1]["month"], c[1]["locked"]) for c in calls if c[0] == "set_month_lock"], [("2026-10-01", True)])
        self.assertEqual(inbox.machine_open, {})
        self.assertFalse(inbox.relock_if_due(self.runner(ledger, calls)), "nothing left: no further reads")

    def test_restart_before_relock_deadline_relocks_after_it_without_sheet_change(self):
        # API khởi động lại 3 phút sau khi máy mở tháng 10: lượt đầu chưa giành (người có thể đang làm), nhớ hạn; 8 phút sau,
        # Sheet đứng yên (tick không chạy), nhịp nền vẫn khóa lại.
        ledger = self.history()
        ledger["month_locks"] = [{"month": "2026-10-01", "locked": False}]
        ledger["events"] = [self.lock_event("2026-10", False, self.MACHINE, 3)] + ledger["events"]
        now = [self.NOW]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "s.json"
            path.write_text("{}", encoding="utf-8")
            inbox = v7_inbox.Inbox(lambda *args: projection(), lambda: (str(path),), clock=lambda: now[0])
            calls = []
            with patch.dict(os.environ, {"WEBDEBIT_AUTO_SHEET": ""}), patch("sys.stderr"):
                inbox.start(self.runner(ledger, calls))
                wait_idle(inbox)
                self.assertEqual([c for c in calls if c[0] == "set_month_lock"], [])
                self.assertFalse(inbox.relock_if_due(self.runner(ledger, calls)), "before the deadline: leave it")
                now[0] += 8 * 60
                self.assertFalse(inbox.tick(self.runner(ledger, calls)), "snapshot unchanged: no full pass")
                self.assertTrue(inbox.relock_if_due(self.runner(ledger, calls)))
        self.assertEqual([(c[1]["month"], c[1]["locked"], c[2]) for c in calls if c[0] == "set_month_lock"],
                         [("2026-10-01", True, self.MACHINE)])

    def test_person_reopened_month_is_not_relocked(self):
        # Đối chứng: người mở lại tháng sau máy thì tháng đó là của người, nhịp khóa lại không đụng.
        ledger = self.history()
        ledger["month_locks"] = [{"month": "2026-10-01", "locked": False}]
        ledger["events"] = [self.lock_event("2026-10", False, "nguoi@vi.du", 20),
                            self.lock_event("2026-10", False, self.MACHINE, 30)] + ledger["events"]
        inbox = v7_inbox.Inbox(lambda *args: projection(), lambda: (), clock=lambda: self.NOW)
        inbox.relock_due = {1: self.NOW - 1}
        calls = []
        with patch("sys.stderr"):
            self.assertTrue(inbox.relock_if_due(self.runner(ledger, calls)))
        self.assertEqual([c for c in calls if c[0] == "set_month_lock"], [])
        self.assertEqual(inbox.relock_due, {})

    def test_in_month_relocks_even_when_reading_the_ledger_fails(self):
        # Audit A03: bước dọn đọc sổ lỗi thì vẫn khóa bằng phiên bản biết gần nhất; lệnh chính lỗi thì ném lỗi của nó.
        ledger = {"today_month": "2026-11-01", "month_locks": [], "version": 3}
        for action_fails in (False, True):
            with self.subTest(action_fails=action_fails):
                locks = []

                class Runner:
                    def run(self, function, payload, actor, locks=locks):
                        if function == "get_ledger":
                            raise ApiError(503, "DB_UNAVAILABLE", "x")
                        locks.append((payload["locked"], payload["expected_version"]))
                        return {"version": payload["expected_version"] + 1}

                def action(version, action_fails=action_fails):
                    if action_fails:
                        raise ApiError(409, "STALE_LEDGER", "lệnh chính")
                    return version + 1
                if action_fails:
                    with self.assertRaises(ApiError) as caught:
                        v7_inbox.in_month(Runner(), 1, 3, ledger, "2026-10", "k", action)
                    self.assertEqual(caught.exception.code, "STALE_LEDGER")
                    self.assertEqual(locks, [(False, 3), (True, 4)])
                else:
                    self.assertEqual(v7_inbox.in_month(Runner(), 1, 3, ledger, "2026-10", "k", action), 6)
                    self.assertEqual(locks, [(False, 3), (True, 5)])

    def test_failed_relock_in_a_command_is_picked_up_without_sheet_change(self):
        # Audit A03 (review): in_month cũng chạy trong lệnh người bấm (sửa theo Sheet, đối chiếu). Khóa lại ở đó lỗi thì nhịp nền
        # nhớ sổ đó, chờ đủ hạn rồi khóa, dù chưa lượt nền nào đọc sổ và Sheet đứng yên.
        self.addCleanup(v7_inbox._RELOCK_FAILED.clear)

        class Failing:
            def run(self, function, payload, actor):
                if function == "get_ledger":
                    return {"version": 4}
                if payload["locked"]:
                    raise ApiError(409, "STALE_LEDGER", "người vừa ghi")
                return {"version": payload["expected_version"] + 1}
        ledger = {"today_month": "2026-11-01", "month_locks": [], "version": 3}
        with self.assertRaises(ApiError):   # lệnh chính xong, khóa lại lỗi: người gọi biết (báo lỗi), tháng còn mở do máy
            v7_inbox.in_month(Failing(), 1, 3, ledger, "2026-10", "k", lambda version: version)
        self.assertIn(1, v7_inbox._RELOCK_FAILED)
        left = self.history()
        left["month_locks"] = [{"month": "2026-10-01", "locked": False}]
        left["events"] = [self.lock_event("2026-10", False, self.MACHINE, 1)] + left["events"]
        now = [self.NOW]
        inbox = v7_inbox.Inbox(lambda *args: projection(), lambda: (), clock=lambda: now[0])
        calls = []
        with patch("sys.stderr"):
            self.assertTrue(inbox.relock_if_due(self.runner(left, calls)))   # đọc sổ: mới mở 1 phút, nhớ hạn
            self.assertEqual([c for c in calls if c[0] == "set_month_lock"], [])
            self.assertEqual(v7_inbox._RELOCK_FAILED, set())
            now[0] += 10 * 60
            self.assertTrue(inbox.relock_if_due(self.runner(left, calls)))
        self.assertEqual([(c[1]["month"], c[1]["locked"]) for c in calls if c[0] == "set_month_lock"], [("2026-10-01", True)])

    def test_relock_error_backs_off_and_keeps_other_books(self):
        # Lỗi lạ ở một sổ không làm mất hẹn của sổ khác; sổ lỗi thử lại sau RELOCK_RETRY_SECONDS, không mỗi phút.
        inbox = v7_inbox.Inbox(lambda *args: projection(), lambda: (), clock=lambda: self.NOW)
        inbox.relock_due = {1: self.NOW - 1, 2: self.NOW - 1}
        done = []

        class Runner:
            def run(self, function, payload, actor):
                if payload["customer_id"] == 1:
                    raise KeyError("version")
                done.append(payload["customer_id"])
                return {"version": 5, "today_month": "2026-11-01", "month_locks": [], "events": []}
        with patch("sys.stderr"):
            self.assertTrue(inbox.relock_if_due(Runner()))
        self.assertEqual(done, [2])
        self.assertEqual(inbox.relock_due, {1: self.NOW + v7_inbox.RELOCK_RETRY_SECONDS})

    def test_relock_error_for_a_book_from_the_full_pass_backs_off_too(self):
        # Review: sổ do lượt nền ghi vào machine_open mà khóa lại lỗi liên tục không được thử lại (và ghi journal) mỗi phút.
        inbox = v7_inbox.Inbox(lambda *args: projection(), lambda: (), clock=lambda: self.NOW)
        inbox.machine_open = {1: ["2026-10"]}
        calls = []

        class Stale:
            def run(self, function, payload, actor):
                calls.append(function)
                raise ApiError(409, "STALE_LEDGER", "người đang ghi")
        with patch("sys.stderr"):
            self.assertTrue(inbox.relock_if_due(Stale()))
            self.assertFalse(inbox.relock_if_due(Stale()), "next minute: still backing off")
        self.assertEqual((calls, inbox.machine_open, inbox.relock_due),
                         (["get_ledger"], {}, {1: self.NOW + v7_inbox.RELOCK_RETRY_SECONDS}))
        self.assertEqual(inbox.auto_errors, 1)

    def test_error_counts_and_writes_one_journal_line(self):
        inbox = v7_inbox.Inbox(lambda runner, ledger, actor: projection(), lambda: ())
        with patch("sys.stderr") as stderr:
            inbox._error("ghi giá", 7, ApiError(409, "STALE_LEDGER", "x"))
            inbox._error("dán chuyến mới", 8, "INCOMPLETE")
        self.assertEqual(inbox.auto_errors, 2)
        lines = "".join(call.args[0] for call in stderr.write.call_args_list if call.args[0].strip())
        self.assertIn("ghi giá sổ 7 lỗi STALE_LEDGER", lines)
        self.assertIn("dán chuyến mới sổ 8 lỗi INCOMPLETE", lines)


class InboxRestartCacheTests(unittest.TestCase):
    """KHOI-DONG-LAI-01: API khởi động lại hiện ngay kết quả lượt trước (đang tính lại), không "đang tính" khoảng 46 giây."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.snapshot = Path(self.dir.name) / "s.json"
        self.snapshot.write_text("{}", encoding="utf-8")
        self.cache = Path(self.dir.name) / v7_inbox.CACHE_FILE_NAME
        self.outputs = {1: projection(sheet_sync={"items": [{"sync_state": "NEW"}], "removed_items": []}), 2: projection()}

    def inbox(self, clock=None):
        inbox = v7_inbox.Inbox(lambda runner, ledger, actor: self.outputs[ledger["customer_id"]], lambda: (str(self.snapshot),),
                               clock=clock)
        inbox.cache_path = self.cache
        return inbox

    def saved_round(self) -> float:
        before = self.inbox()
        before.refresh_all(Runner([1, 2, 5]))   # sổ 5 lỗi đọc
        self.assertTrue(self.cache.exists())
        self.assertFalse(Path(str(self.cache) + ".tmp").exists())
        return before.computed_at

    def test_new_process_shows_the_last_round_while_it_recomputes(self):
        saved = self.saved_round()
        after = self.inbox(clock=lambda: saved + 60)
        self.assertTrue(after.restore())
        health = after.health(saved + 60)
        self.assertEqual((health["state"], health["books"], health["failed"], health["computed_age_seconds"]), ("ready", 3, 1, 60))
        gate = threading.Event()

        class Slow(Runner):
            def run(self, function, payload, actor):
                if function == "list_customers":
                    gate.wait(5)
                return super().run(function, payload, actor)

        after.start(Slow([1, 2, 5]))   # như API vừa khởi động: lượt đầu chạy nền
        try:
            view = after.view(Slow([1, 2, 5]))
            self.assertEqual((view["state"], view["refreshing"]), ("ready", True))
            self.assertEqual([book["customer_id"] for book in view["books"]], [1])
            self.assertEqual(view["failed"], [5])
            self.assertEqual(view["computed_at"], datetime.fromtimestamp(saved, UTC).isoformat())
        finally:
            gate.set()
        wait_idle(after)
        self.assertGreater(after.computed_at, saved)   # lượt thật xong thì thay kết quả cũ
        # Lượt chỉ xong khi đã lưu file: hết `running` thì file đã có lượt mới, không còn file tạm cho dọn thư mục vấp phải.
        self.assertEqual(json.loads(self.cache.read_text(encoding="utf-8"))["computed_at"], after.computed_at)
        self.assertFalse(Path(str(self.cache) + ".tmp").exists())

    def test_missing_old_broken_or_foreign_cache_keeps_computing_as_before(self):
        saved = self.saved_round()
        good = json.loads(self.cache.read_text(encoding="utf-8"))
        self.assertFalse(self.inbox(clock=lambda: saved + v7_inbox.RESTORE_MAX_SECONDS + 1).restore())   # API tắt lâu
        self.assertFalse(self.inbox(clock=lambda: saved - 5).restore())                                  # giờ lùi
        no_path = self.inbox(clock=lambda: saved)
        no_path.cache_path = None
        self.assertFalse(no_path.restore())
        for broken in ("{", json.dumps({**good, "version": v7_inbox.CACHE_VERSION - 1}), json.dumps({**good, "books": [{"customer_id": "1"}]}),
                       json.dumps({**good, "failed": [0]}), json.dumps({**good, "unavailable": "false"}),
                       json.dumps({**good, "books": ["x"]}), json.dumps({k: v for k, v in good.items() if k != "total"})):
            with self.subTest(broken=broken[:60]):
                self.cache.write_text(broken, encoding="utf-8")
                inbox = self.inbox(clock=lambda: saved)
                self.assertFalse(inbox.restore())
                self.assertEqual(inbox.health(saved)["state"], "computing")
        self.cache.unlink()
        self.assertFalse(self.inbox(clock=lambda: saved).restore())

    def test_restore_never_overwrites_a_finished_round(self):
        saved = self.saved_round()
        inbox = self.inbox(clock=lambda: saved + 1)
        inbox.refresh_all(Runner([1, 2]))
        self.assertFalse(inbox.restore())
        self.assertEqual(inbox.failed, set())

    def test_unwritable_cache_only_logs(self):
        inbox = self.inbox()
        inbox.cache_path = Path(self.dir.name) / "missing-dir" / v7_inbox.CACHE_FILE_NAME
        err = io.StringIO()
        with redirect_stderr(err):
            inbox.refresh_all(Runner([1, 2]))
        self.assertEqual(inbox.health(inbox.computed_at)["state"], "ready")
        self.assertIn("không lưu được", err.getvalue())


class ApiInboxRoute(unittest.TestCase):
    def call(self, method, target, raw=b""):
        headers = {"Host": "127.0.0.1:8780"}
        if method == "POST":
            headers.update({"Origin": "http://127.0.0.1:8780", "Content-Type": "application/json"})
        return api.handle(method, target, headers, raw, object(), port=8780, host="127.0.0.1", actor="tester")

    def test_get_returns_view_and_rejects_query(self):
        fees = {"unavailable": True, "items": []}   # BAO-THIEU-PHI-01
        with patch.object(v7_api_state.INBOX, "view", return_value={"state": "computing"}) as view, \
                patch.object(v7_api_state.MISSING_FEES, "view", return_value=fees):
            self.assertEqual(self.call("GET", "/api/v7/inbox"), (200, {"state": "computing", "missing_fees": fees}))
            view.assert_called_once()
        with self.assertRaises(ApiError):
            self.call("GET", "/api/v7/inbox?x=1")

    def test_post_marks_books_dirty(self):
        with patch.dict(v7_api_routes.POST_HANDLERS, {"/api/v7/reminders": lambda raw, runner, actor: (200, {"ok": True})}), \
                patch.object(v7_api_state.INBOX, "mark_dirty") as mark:
            self.call("POST", "/api/v7/reminders", b'{"customer_id": 7, "source": "copy-button"}')
        mark.assert_called_once_with(7, None, None)


if __name__ == "__main__":
    unittest.main()
