import http.client
import io
import json
import os
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / "tools"))
sys.path.insert(0, str(Path(__file__).parents[1] / "web"))
import v7_sheet_refresh
import v7_sheet_watch as watch

T0 = watch.parse_time("2026-12-02T10:00:00Z")


def at(seconds: float) -> str:
    return watch.iso(T0 + seconds).replace("+00:00", "Z")


class DecideTests(unittest.TestCase):
    def test_first_sight_only_records_baseline(self):
        ready, files = watch.decide({"A": at(0)}, {}, T0 + 600)
        self.assertEqual(ready, [])
        self.assertEqual(files, {"A": {"acted": at(0)}})

    def test_unchanged_file_is_quiet(self):
        ready, files = watch.decide({"A": at(0)}, {"A": {"acted": at(0), "pending_since": T0}}, T0 + 600)
        self.assertEqual(ready, [])
        self.assertEqual(files, {"A": {"acted": at(0)}})

    def test_change_waits_until_file_is_still_for_quiet_seconds(self):
        files = {"A": {"acted": at(0)}}
        ready, files = watch.decide({"A": at(100)}, files, T0 + 130)
        self.assertEqual(ready, [])
        self.assertEqual(files["A"]["pending_since"], T0 + 130)
        ready, files = watch.decide({"A": at(100)}, files, T0 + 160)
        self.assertEqual(ready, ["A"])
        self.assertEqual(files, {"A": {"acted": at(100)}})
        ready, _ = watch.decide({"A": at(100)}, files, T0 + 190)
        self.assertEqual(ready, [], "đã báo thì không báo lại cho cùng giờ sửa")

    def test_continuous_typing_still_reads_after_max_wait(self):
        files = {"A": {"acted": at(0)}}
        for step in range(0, 300, 30):   # sửa mỗi 30 giây, không lần nào đứng yên đủ 60 giây
            ready, files = watch.decide({"A": at(step + 10)}, files, T0 + step + 30)
            self.assertEqual(ready, [], step)
        ready, files = watch.decide({"A": at(310)}, files, T0 + 330)
        self.assertEqual(ready, ["A"])
        self.assertEqual(files, {"A": {"acted": at(310)}})

    def test_broken_mark_is_reset_not_fatal(self):
        for entry in ({}, {"acted": None}, {"acted": "không phải giờ"}, "chuỗi"):
            ready, files = watch.decide({"A": at(5)}, {"A": entry}, T0 + 600)
            self.assertEqual((ready, files), ([], {"A": {"acted": at(5)}}), entry)

    def test_files_are_judged_separately(self):
        files = {"A": {"acted": at(0)}, "B": {"acted": at(0)}}
        ready, files = watch.decide({"A": at(10), "B": at(200)}, files, T0 + 220)
        self.assertEqual(ready, ["A"])
        self.assertIn("pending_since", files["B"])


class FetchTests(unittest.TestCase):
    def test_asks_only_for_modified_time(self):
        seen = {}

        def opener(request, timeout):
            seen.update(url=request.full_url, auth=request.get_header("Authorization"), timeout=timeout)
            return io.BytesIO(json.dumps({"modifiedTime": at(5)}).encode())

        self.assertEqual(watch.fetch_modified("abc/1", "tok", opener), at(5))
        self.assertIn("/files/abc%2F1?fields=modifiedTime&supportsAllDrives=true", seen["url"])
        self.assertEqual(seen["auth"], "Bearer tok")

    def test_missing_modified_time_is_an_error(self):
        with self.assertRaises(ValueError):
            watch.fetch_modified("x", "tok", lambda request, timeout: io.BytesIO(b"{}"))


class WatcherTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        base = Path(self.dir.name)
        self.signal, self.state, self.snapshot = base / "refresh.request", base / "sheet-watch.json", base / "snapshot.json"
        self.modified = {"booking": at(0)}
        self.tokens, self.logs = [], []

    def make(self, fetch=None):
        def exchange(credentials, scope):
            self.tokens.append(scope)
            return f"tok{len(self.tokens)}"

        return watch.Watcher({}, {"WEBDEBIT_BOOKING_SHEET_ID": "booking"}, str(self.signal), str(self.state),
                             exchange=exchange, fetch=fetch or (lambda file_id, token: self.modified[file_id]),
                             log=self.logs.append)

    def test_signal_after_quiet_change_drives_refresh_status(self):
        watcher = self.make()
        self.assertEqual(watcher.poll(T0 + 10), [])
        self.assertFalse(self.signal.exists(), "lần đầu chỉ ghi mốc")
        self.modified["booking"] = at(20)
        self.assertEqual(watcher.poll(T0 + 40), [])
        self.assertEqual(watcher.poll(T0 + 80), ["WEBDEBIT_BOOKING_SHEET_ID"])
        body = json.loads(self.signal.read_text(encoding="utf-8"))
        self.assertEqual(body["actor"], "máy canh Sheet")
        self.assertEqual(json.loads(self.logs[-1])["lag_seconds"], {"WEBDEBIT_BOOKING_SHEET_ID": 60})
        self.assertEqual(self.tokens, [watch.DRIVE_SCOPE], "token dùng lại trong 45 phút")
        state = json.loads(self.state.read_text(encoding="utf-8"))
        self.assertEqual(state["files"]["WEBDEBIT_BOOKING_SHEET_ID"], {"acted": at(20)})
        self.assertIsNone(state["error"])
        # Bản chụp cũ hơn tín hiệu: nút Làm mới hiện "Đang lấy từ Sheet…" như khi bấm tay.
        self.snapshot.write_text("{}", encoding="utf-8")
        os.utime(self.snapshot, (T0, T0))
        signal_time = self.signal.stat().st_mtime
        status = v7_sheet_refresh.status(str(self.signal), (str(self.snapshot),), signal_time + 1)
        self.assertEqual(status["state"], "running")

    def test_state_survives_restart(self):
        self.make().poll(T0 + 10)
        self.modified["booking"] = at(100)
        self.assertEqual(self.make().poll(T0 + 200), ["WEBDEBIT_BOOKING_SHEET_ID"], "sửa lúc máy tắt vẫn được đọc")

    def test_error_logged_once_keeps_last_poll_time_and_recovers(self):
        watcher = self.make()
        watcher.poll(T0)
        polled = json.loads(self.state.read_text(encoding="utf-8"))["polled_at"]

        def broken(file_id, token):
            raise urllib.error.HTTPError("u", 401, "Unauthorized", {}, None)

        watcher.fetch = broken
        watcher.poll(T0 + 30)
        watcher.poll(T0 + 60)
        state = json.loads(self.state.read_text(encoding="utf-8"))
        self.assertEqual(state["polled_at"], polled, "lỗi thì giờ hỏi được cuối không đổi: máy canh lớn báo")
        self.assertIn("401", state["error"])
        self.assertEqual(len(self.logs), 1)
        self.assertEqual(len(self.tokens), 2, "401 thì xin token mới ở lượt sau")
        def cut_short(file_id, token):
            raise http.client.IncompleteRead(b"")

        watcher.fetch = cut_short
        watcher.poll(T0 + 75)   # đứt giữa chừng khi đọc trả lời: không làm máy chết
        watcher.fetch = lambda file_id, token: self.modified[file_id]
        watcher.poll(T0 + 90)
        self.assertEqual(json.loads(self.logs[-1]), {"recovered": True})
        self.assertIsNone(json.loads(self.state.read_text(encoding="utf-8"))["error"])

    def test_token_renewed_after_45_minutes(self):
        watcher = self.make()
        watcher.poll(T0)
        watcher.poll(T0 + watch.TOKEN_SECONDS)
        self.assertEqual(len(self.tokens), 2)

    def test_corrupt_state_starts_fresh(self):
        self.state.write_text("không phải json", encoding="utf-8")
        self.assertEqual(self.make().poll(T0), [])
        self.assertFalse(self.signal.exists())


class MainTests(unittest.TestCase):
    def test_needs_credentials_and_a_file(self):
        with patch.dict(os.environ, {"WEBDEBIT_GOOGLE_CREDENTIALS": "", "WEBDEBIT_SHEET_ID": "", "WEBDEBIT_BOOKING_SHEET_ID": ""}), \
                patch("sys.stderr", io.StringIO()), self.assertRaises(SystemExit):
            watch.main([])


if __name__ == "__main__":
    unittest.main()
