"""HIEU-NANG-03: tính sẵn Tổng quan ở nền (web/v7_read_warm.py) và chỗ nối ở lệnh ghi của API."""
import json
import sys
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))
import v7_api_handle
import v7_api_routes
import v7_api_state
import v7_ledger_api as api
import v7_presence
import v7_read_cache
import v7_read_warm
from v7_api_validate import ApiError

STAMP_A, STAMP_B = "a" * 32, "b" * 32


class Runner:
    def __init__(self):
        self.stamp, self.calls, self.fail = STAMP_A, [], None

    def run(self, function, payload, actor):
        self.calls.append(function)
        if function == "get_read_stamp":
            return {"as_of": "2026-12-01", "stamp": self.stamp}
        if self.fail:
            raise self.fail
        return {"function": function}

    def reads(self, function):
        return self.calls.count(function)


class WarmerTests(unittest.TestCase):
    def setUp(self):
        self.cache = v7_read_cache.ReadCache(stamp_reuse_s=0)
        self.warmer = v7_read_warm.Warmer(self.cache, settle_s=0.05, max_wait_s=0.5, every_s=0.05)
        self.runner = Runner()

    def test_warms_once_per_shared_stamp_and_user_reads_hit(self):
        self.assertTrue(self.warmer.warm_once(self.runner))
        self.assertFalse(self.warmer.warm_once(self.runner))   # dữ liệu chưa đổi: không tính lại
        self.cache.run(self.runner, "get_dashboard_debt", {}, "nguoi-dung")
        self.assertEqual((self.runner.reads("get_dashboard_debt"), self.runner.reads("get_dashboard")), (1, 1))
        self.runner.stamp = STAMP_B   # có lệnh ghi
        self.assertTrue(self.warmer.warm_once(self.runner))
        self.cache.run(self.runner, "get_dashboard", {}, "nguoi-dung")
        self.assertEqual((self.runner.reads("get_dashboard_debt"), self.runner.reads("get_dashboard")), (2, 2))

    def test_a_burst_of_writes_warms_once(self):
        self.warmer.poke()
        done = threading.Event()

        def writes():
            for _ in range(5):   # lệnh ghi dồn dập trong lúc chờ yên
                self.runner.stamp = STAMP_B if self.runner.stamp == STAMP_A else STAMP_A
                self.warmer.poke()
                time.sleep(0.02)
            done.set()
        threading.Thread(target=writes).start()
        self.warmer.step(self.runner)
        self.assertTrue(done.is_set(), "warm ran before the burst settled")
        self.assertEqual(self.warmer.runs, 1)

    def test_endless_writes_still_warm_after_max_wait(self):
        warmer = v7_read_warm.Warmer(self.cache, settle_s=0.05, max_wait_s=0.2, every_s=0.05)
        stop = threading.Event()

        def writes():
            while not stop.is_set():
                warmer.poke()
                time.sleep(0.01)
        threading.Thread(target=writes, daemon=True).start()
        started = time.monotonic()
        warmer.step(self.runner)
        stop.set()
        self.assertLess(time.monotonic() - started, 1.0)
        self.assertEqual(warmer.runs, 1)

    def test_changes_from_other_machines_are_seen_on_the_timer(self):
        self.warmer.step(self.runner)   # không ai poke: hết every_s thì xét dấu
        self.runner.stamp = STAMP_B
        self.warmer.step(self.runner)
        self.assertEqual(self.warmer.runs, 2)

    def test_errors_are_logged_once_and_the_next_step_retries(self):
        self.runner.fail = ApiError(503, "DB_UNAVAILABLE", "x")
        with patch("sys.stderr") as err:
            self.warmer.step(self.runner)
            self.warmer.step(self.runner)
            self.runner.fail = None
            self.warmer.step(self.runner)
        lines = "".join(call.args[0] for call in err.write.call_args_list).splitlines()
        self.assertEqual(len(lines), 2)
        self.assertIn("DB_UNAVAILABLE", lines[0])
        self.assertEqual(self.warmer.runs, 1)


class ApiWiringTests(unittest.TestCase):
    def test_a_write_pokes_the_warmer(self):
        headers = {"Host": "127.0.0.1:8780", "Origin": "http://127.0.0.1:8780", "Content-Type": "application/json"}
        runner = Runner()
        with patch.object(v7_api_state.WARMER, "poke") as poke, patch.object(v7_api_handle, "validate", return_value=("adjust_month", {})), \
                patch.object(v7_api_handle, "touch_inbox"):
            api.handle("POST", "/api/v7/months/adjust", headers, b"{}", runner, port=8780, host="127.0.0.1", actor="fake")
        poke.assert_called_once_with()

    def test_a_preview_does_not_poke(self):
        headers = {"Host": "127.0.0.1:8780", "Origin": "http://127.0.0.1:8780", "Content-Type": "application/json"}
        for function, path in (("preview_price_table", "/api/v7/price-table/preview"),
                               ("preview_delete_rows", "/api/v7/rows/delete/preview")):   # NUT-XOA-DONG-02
            with self.subTest(function=function), patch.object(v7_api_state.WARMER, "poke") as poke, \
                    patch.object(v7_api_handle, "validate", return_value=(function, {})), patch.object(v7_api_handle, "touch_inbox") as touch:
                api.handle("POST", path, headers, b"{}", Runner(), port=8780, host="127.0.0.1", actor="fake")
            poke.assert_not_called()
            touch.assert_not_called()

    def test_presence_keeps_the_read_stamp_and_does_not_poke(self):
        # Presence chỉ ghi RAM, đến gần mỗi giây: không được bỏ dấu đọc, đánh dấu hộp hay đánh thức tính sẵn.
        headers = {"Host": "127.0.0.1:8780", "Origin": "http://127.0.0.1:8780", "Content-Type": "application/json"}
        raw = json.dumps({"tab": "tab-aaaaaaaa", "page": "so-khach", "customer_id": 1}).encode()
        with patch.object(v7_api_state.WARMER, "poke") as poke, patch.object(v7_api_state.READS, "forget_stamp") as forget, \
                patch.object(v7_api_handle, "touch_inbox") as touch, patch.object(v7_api_state, "PRESENCE", v7_presence.Presence()):
            status, _ = api.handle("POST", "/api/v7/presence", headers, raw, None, port=8780, host="127.0.0.1",
                                   actor="fake@example.test")
        self.assertEqual(status, 200)
        poke.assert_not_called()
        forget.assert_not_called()
        touch.assert_not_called()

    def test_every_quiet_post_skips_the_write_path(self):
        # Bảng định tuyến 5/12/2026: route mới thêm vào QUIET_POSTS cũng không bỏ dấu đọc, không đánh dấu hộp, không đánh thức
        # luồng tính sẵn (sổ lẫn Tổng quan), và hàm của route nhận đúng (raw, actor).
        headers = {"Host": "127.0.0.1:8780", "Origin": "http://127.0.0.1:8780", "Content-Type": "application/json"}
        for path in v7_api_routes.QUIET_POSTS:
            stub = Mock(return_value=(200, {"ok": True}))
            with self.subTest(path=path), patch.dict(v7_api_routes.QUIET_POSTS, {path: stub}), \
                    patch.object(v7_api_state.WARMER, "poke") as poke, patch.object(v7_api_state.BOOKS, "poke") as books, \
                    patch.object(v7_api_state.READS, "forget_stamp") as forget, patch.object(v7_api_handle, "touch_inbox") as touch:
                result = api.handle("POST", path, headers, b"{}", None, port=8780, host="127.0.0.1", actor="fake")
                self.assertEqual(result, (200, {"ok": True}))
                stub.assert_called_once_with(b"{}", "fake")
                for spy in (poke, books, forget, touch):
                    spy.assert_not_called()


if __name__ == "__main__":
    unittest.main()
