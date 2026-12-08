"""HIEU-NANG-04: tính sẵn các sổ vừa có người mở (web/v7_read_warm_books.py) và chỗ nối ở API."""
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))
import v7_api_handle
import v7_api_sheet
import v7_api_state
import v7_ledger_api as api
import v7_presence
import v7_read_cache
import v7_read_warm_books
from v7_api_validate import ApiError

STAMP_A, STAMP_B = "a" * 32, "b" * 32


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


class Fake:
    """Dấu chung, dấu file chụp và hàm tính sổ giả; ghi lại sổ nào được tính, theo thứ tự."""

    def __init__(self):
        self.db, self.files, self.warmed, self.stamp_reads, self.fail, self.during = STAMP_A, ("snap", 1), [], 0, {}, None

    def stamp(self, _runner):
        self.stamp_reads += 1
        return self.db

    def sources(self):
        return self.files

    def warm(self, _runner, customer_id):
        self.warmed.append(customer_id)
        if self.during:
            self.during()
        if customer_id in self.fail:
            raise self.fail[customer_id]


class BookWarmerTests(unittest.TestCase):
    def setUp(self):
        self.fake, self.clock = Fake(), Clock()
        self.books = self.make()

    def make(self, **options):
        return v7_read_warm_books.BookWarmer(self.fake.stamp, self.fake.sources, self.fake.warm, clock=self.clock,
                                             check_s=0.01, settle_s=0.01, max_wait_s=0.2, **options)

    def open(self, *ids):
        for customer_id in ids:
            self.books.seen(customer_id)
            self.clock.now += 1

    def test_warms_recent_books_newest_first_once_per_key(self):
        self.open(1, 2, 3)
        self.books.step(None)
        self.books.step(None)
        self.assertEqual(self.fake.warmed, [3, 2, 1])

    def test_new_sheet_snapshot_rewarms_without_reading_the_db_stamp_again(self):
        self.open(1, 2)
        self.books.step(None)
        self.fake.files = ("snap", 2)   # lượt chụp Sheet 15 phút ghi lại file
        self.books.step(None)
        self.assertEqual(self.fake.warmed, [2, 1, 2, 1])
        self.assertEqual(self.fake.stamp_reads, 1)

    def test_a_write_rereads_the_db_stamp_and_rewarms(self):
        self.open(1)
        self.books.step(None)
        self.fake.db = STAMP_B
        self.books.poke()
        self.books.step(None)
        self.assertEqual(self.fake.warmed, [1, 1])
        self.assertEqual(self.fake.stamp_reads, 2)

    def test_db_writes_from_other_machines_are_seen_on_the_timer(self):
        self.open(1)
        self.books.step(None)
        self.fake.db = STAMP_B   # máy khác ghi thẳng DB: API không được poke
        self.books.step(None)
        self.assertEqual(self.fake.warmed, [1])
        self.clock.now += 61
        self.books.step(None)
        self.assertEqual(self.fake.warmed, [1, 1])

    def test_a_newly_opened_book_is_warmed_without_a_key_change(self):
        self.open(1)
        self.books.step(None)
        self.open(9)   # vừa khởi động: tab đang mở gửi presence sau lượt đầu
        self.books.step(None)
        self.assertEqual(self.fake.warmed, [1, 9])

    def test_only_recent_books_and_at_most_max_books(self):
        self.books = self.make(keep_s=100, max_books=2)
        self.books.seen(1)
        self.clock.now += 50
        self.open(2, 3, 4)
        self.assertEqual(self.books.books(), [4, 3])
        self.clock.now += 60   # sổ 1 đã quá 100 giây
        self.assertEqual(self.books.books(), [4, 3])
        self.assertNotIn(1, self.books.recent)
        self.clock.now += 200
        self.assertEqual(self.books.books(), [])

    def test_a_write_during_a_pass_stops_it_and_the_next_pass_restarts_from_the_newest(self):
        self.open(1, 2, 3)

        def write():
            self.fake.during = None
            self.fake.db = STAMP_B
            self.books.poke()
        self.fake.during = write
        self.books.step(None)
        self.assertEqual(self.fake.warmed, [3])
        self.books.step(None)
        self.assertEqual(self.fake.warmed, [3, 3, 2, 1])

    def test_no_db_stamp_means_no_warming(self):
        self.fake.db = None   # DB chưa có hàm dấu hay đang lỗi: bộ nhớ không giữ gì
        self.open(1)
        self.books.step(None)
        self.assertEqual(self.fake.warmed, [])

    def test_a_failing_book_is_logged_once_and_does_not_block_the_others(self):
        self.open(1, 2, 3)
        self.fake.fail = {2: ApiError(404, "CUSTOMER_NOT_FOUND", "x")}
        with patch("sys.stderr") as err:
            self.books.step(None)
            self.fake.files = ("snap", 2)
            self.books.step(None)
            self.fake.fail, self.fake.files = {}, ("snap", 3)
            self.books.step(None)
        self.assertEqual(self.fake.warmed, [3, 2, 1] * 3)
        lines = "".join(call.args[0] for call in err.write.call_args_list).splitlines()
        self.assertEqual(len(lines), 2)
        self.assertIn("CUSTOMER_NOT_FOUND", lines[0])
        self.assertIn("bình thường", lines[1])

    def test_seen_ignores_values_that_are_not_book_ids(self):
        for value in (None, True, 0, -1, "7", 7.0):
            self.books.seen(value)
        self.assertEqual(self.books.books(), [])


class Runner:
    """Runner giả của API: dấu chung, dấu sổ, sổ."""

    def __init__(self):
        self.calls = []

    def run(self, function, payload, actor):
        self.calls.append(function)
        if function in ("get_read_stamp", "get_ledger_stamp"):
            return {"as_of": "2026-12-02", "stamp": STAMP_A}
        if function == "get_ledger":
            return {"customer_id": payload["customer_id"], "version": 1, "events": []}
        return {"function": function}


HEADERS = {"Host": "127.0.0.1:8780", "Origin": "http://127.0.0.1:8780", "Content-Type": "application/json"}


class ApiWiringTests(unittest.TestCase):

    def setUp(self):
        # BOOKS mới dùng đúng ba hàm của API (đọc READS lúc gọi, nên READS giả bên dưới có hiệu lực).
        self.patches = [patch.object(v7_api_state, "READS", v7_read_cache.ReadCache()),
                        patch.object(v7_api_state, "BOOKS", v7_read_warm_books.BookWarmer(v7_api_state.BOOKS.stamp, v7_api_state.BOOKS.sources, v7_api_state.BOOKS.warm)),
                        patch.object(v7_api_state, "PRESENCE", v7_presence.Presence())]
        for patcher in self.patches:
            patcher.start()
            self.addCleanup(patcher.stop)
        v7_api_sheet.PROJECTIONS.clear()
        self.addCleanup(v7_api_sheet.PROJECTIONS.clear)

    def get(self, runner, target):
        return api.handle("GET", target, {"Host": "127.0.0.1:8780"}, b"", runner, port=8780, host="127.0.0.1", actor="fake")

    def presence(self, page, customer_id):
        raw = json.dumps({"tab": "tab-aaaaaaaa", "page": page, "customer_id": customer_id}).encode()
        return api.handle("POST", "/api/v7/presence", HEADERS, raw, None, port=8780, host="127.0.0.1", actor="fake@example.test")

    def test_full_ledger_get_marks_the_book_seen_but_book_only_does_not(self):
        with patch.object(v7_api_sheet, "ledger_projections", side_effect=lambda r, ledger, actor: dict(ledger)):
            self.get(Runner(), "/api/v7/ledger?customer=8&book=1")
            self.get(Runner(), "/api/v7/ledger?customer=7")
        self.assertEqual(v7_api_state.BOOKS.books(), [7])

    def test_presence_on_the_book_page_marks_the_book_seen(self):
        self.presence("dashboard", None)
        self.presence("so-khach", 5)
        self.assertEqual(v7_api_state.BOOKS.books(), [5])

    def test_a_write_pokes_the_book_warmer(self):
        with patch.object(v7_api_state.BOOKS, "poke") as poke, patch.object(v7_api_handle, "validate", return_value=("adjust_month", {})), \
                patch.object(v7_api_handle, "touch_inbox"), patch.object(v7_api_state.WARMER, "poke"):
            api.handle("POST", "/api/v7/months/adjust", HEADERS, b"{}", Runner(), port=8780, host="127.0.0.1", actor="fake")
        poke.assert_called_once_with()

    def test_a_warmed_book_is_a_cache_hit_for_the_next_open(self):
        runner = Runner()
        parts = {name: {"n": 1} for name, _, _ in v7_api_sheet.PROJECTION_PARTS}
        with patch.object(v7_api_sheet, "ledger_projections", side_effect=lambda r, ledger, actor: {**ledger, **parts}) as project, \
                patch.object(v7_api_sheet, "projection_sources", return_value=(("snap", 1),)):
            self.assertIsNotNone(v7_api_state.BOOKS.stamp(runner))
            v7_api_state.BOOKS.warm(runner, 7)   # đúng hàm luồng nền gọi
            status, body = self.get(runner, "/api/v7/ledger?customer=7")
        self.assertEqual(status, 200)
        self.assertEqual(project.call_count, 1, "lượt mở sổ sau khi tính sẵn phải trúng bộ nhớ chiếu")
        self.assertEqual(runner.calls.count("get_ledger"), 1)
        self.assertEqual(body["sheet_sync"], {"n": 1})
        self.assertNotIn("events", body)


if __name__ == "__main__":
    unittest.main()
