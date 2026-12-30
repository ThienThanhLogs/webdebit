"""Nút ↻ của trang Doanh thu (DOANH-THU-01 mục 7): API chỉ ghi file tín hiệu; lượt tính bắt đầu sau lúc bấm mới là đã tính lại."""

import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_ledger_api as api  # noqa: E402
import v7_revenue as revenue  # noqa: E402
import v7_revenue_refresh as refresh  # noqa: E402
import v7_role  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402

NOW = datetime.fromisoformat("2026-11-20T10:20:30.400000+07:00")


class RevenueRefreshTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.report = Path(folder.name) / "doanh-thu.json"
        self.signal = Path(folder.name) / refresh.SIGNAL
        self.signal.parent.mkdir()
        env = mock.patch.dict("os.environ", {"WEBDEBIT_REVENUE_PATH": str(self.report)})
        env.start()
        self.addCleanup(env.stop)
        self.calculated("2026-11-20T10:05:01+07:00")

    def calculated(self, at):
        self.report.write_text(json.dumps({"checked_at": at, "books": {}, "rows": []}), encoding="utf-8")

    def ask(self, raw=None, after=0, actor="a@test"):
        return revenue.handle_refresh(raw, actor, NOW + timedelta(seconds=after))["state"]

    def test_not_installed_writes_nothing(self):
        self.assertEqual((self.ask(), self.ask(b"{}")), ("unavailable", "unavailable"))
        self.assertFalse(self.signal.exists())

    def test_click_runs_once_until_a_run_that_started_after_it(self):
        self.signal.touch()
        self.assertEqual(self.ask(), "idle", "vừa cài, chưa ai bấm")
        self.assertEqual(self.ask(b"{}"), "running")
        self.assertEqual(json.loads(self.signal.read_bytes())["actor"], "a@test")
        self.calculated("2026-11-20T10:20:10+07:00")   # lượt đã đọc sổ từ trước lúc bấm
        self.assertEqual(self.ask(after=30), "running")
        self.calculated("2026-11-20T10:20:31+07:00")
        self.assertEqual(self.ask(after=60), "idle")
        self.assertEqual(self.ask(b"{}", 61), "running", "bấm lại ngay được")

    def test_click_while_running_waits_for_a_run_that_started_after_it(self):
        """Lượt cho lần bấm đầu đã đọc sổ, rồi mới có giá mới và lần bấm sau: báo xong ngay lúc đó là thiếu giá mới."""
        self.signal.touch()
        self.ask(b"{}")
        self.calculated("2026-11-20T10:20:31.000+07:00")
        self.assertEqual(self.ask(b"{}", 25, "b@test"), "running")
        self.assertEqual(self.ask(after=50), "running")
        self.calculated("2026-11-20T10:21:20.000+07:00")
        self.assertEqual(self.ask(after=90), "idle")

    def test_click_during_the_first_run(self):
        self.signal.touch()
        self.ask(b"{}")
        self.assertEqual(self.ask(b"{}", 25, "b@test"), "running")   # lượt đầu còn chạy, file vẫn là số cũ
        self.calculated("2026-11-20T10:20:31.000+07:00")
        self.assertEqual(self.ask(after=50), "running")

    def test_order_within_one_second(self):
        self.signal.touch()
        self.ask(b"{}")   # 10:20:30.400
        self.calculated("2026-11-20T10:20:30.300+07:00")
        self.assertEqual(self.ask(after=1), "running")
        self.calculated("2026-11-20T10:20:30.700+07:00")
        self.assertEqual(self.ask(after=1), "idle")

    def test_clicking_again_and_again_does_not_hide_a_broken_run(self):
        self.signal.touch()
        states = [self.ask(b"{}", after) for after in range(0, refresh.RUNNING_LIMIT_SECONDS + 1, 60)]
        self.assertEqual(set(states), {"running"})
        self.assertEqual(self.ask(after=refresh.RUNNING_LIMIT_SECONDS + 5), "failed")

    def test_too_long_is_failed_and_can_be_asked_again(self):
        self.signal.touch()
        self.ask(b"{}")
        late = refresh.RUNNING_LIMIT_SECONDS + 5
        self.assertEqual((self.ask(after=late - 10), self.ask(after=late)), ("running", "failed"))
        self.assertEqual(self.ask(b"{}", late), "running")

    def test_no_report_yet(self):
        self.report.unlink()
        self.signal.touch()
        self.assertEqual((self.ask(), self.ask(b"{}")), ("idle", "running"))

    def test_broken_signal_is_nobody_asked(self):
        for text in ("{", "[]", '{"requested_at": 5}', '{"requested_at": "2026-11-20T10:20:30"}'):
            self.signal.write_text(text, encoding="utf-8")
            self.assertEqual(self.ask(), "idle", text)

    def test_bad_body_and_unwritable_signal(self):
        self.signal.touch()
        for raw in (b"", b"no", b"[]", b'{"x":1}', b"\xff"):
            with self.subTest(raw=raw), self.assertRaises(ApiError) as caught:
                self.ask(raw)
            self.assertEqual(caught.exception.status, 422)
        with mock.patch.object(Path, "open", side_effect=PermissionError), \
                mock.patch.object(revenue, "read_report", return_value=None), self.assertRaises(ApiError) as caught:
            self.ask(b"{}")
        self.assertEqual((caught.exception.status, caught.exception.code), (503, "REVENUE_REFRESH_UNAVAILABLE"))

    def test_route_and_role(self):
        self.signal.touch()
        runner = mock.Mock()
        headers = {"Host": "127.0.0.1:8780", "Origin": "http://127.0.0.1:8780", "Content-Type": "application/json"}

        def call(method, path, body=b""):
            return api.handle(method, path, headers, body, runner, port=8780, host="127.0.0.1", actor="nguoi@test")
        self.assertEqual(call("GET", "/api/v7/revenue/refresh"), (200, {"state": "idle"}))
        self.assertEqual(call("POST", "/api/v7/revenue/refresh", b"{}"), (200, {"state": "running"}))
        with self.assertRaises(ApiError):
            call("GET", "/api/v7/revenue/refresh?x=1")
        runner.run.assert_not_called()
        self.assertFalse(v7_role.allowed("/api/v7/revenue/refresh", v7_role.USER, api.ASSETS))


if __name__ == "__main__":
    unittest.main()
