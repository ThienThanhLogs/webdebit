"""LAN-VAO-01: lần vào gần nhất của từng login: ghi theo nhịp, đọc lại khi khởi động, file hỏng, ghi lỗi, gắn vào danh sách."""

import io
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))

import v7_last_seen  # noqa: E402

BOSS, STAFF = "boss@example.test", "staff@example.test"
START = datetime(2026, 12, 3, 14, 2, 5, tzinfo=v7_last_seen.VN).timestamp()


class Clock:
    def __init__(self, now=START):
        self.now = now

    def __call__(self):
        return self.now


class LastSeenTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.path = self.folder / "lan-vao.json"
        self.clock = Clock()
        self.stderr = io.StringIO()
        quiet = patch.object(sys, "stderr", self.stderr)
        quiet.start()
        self.addCleanup(quiet.stop)

    def saved(self):
        return json.loads(self.path.read_text(encoding="utf-8"))

    def test_file_sits_next_to_access_file(self):
        self.assertEqual(v7_last_seen.file_next_to(self.folder / "access.json"), self.folder / "lan-vao.json")
        self.assertIsNone(v7_last_seen.file_next_to(None))
        self.assertIsNone(v7_last_seen.file_next_to(""))

    def test_touch_keeps_latest_and_writes_at_most_once_a_minute(self):
        seen = v7_last_seen.LastSeen(self.path, clock=self.clock)
        seen.touch(STAFF)
        self.assertEqual(self.saved(), {"since": "2026-12-03", "logins": {STAFF: "2026-12-03T14:02:05+07:00"}})
        self.clock.now += 30
        seen.touch(STAFF)
        seen.touch(BOSS)
        self.assertEqual(seen.logins, {STAFF: "2026-12-03T14:02:35+07:00", BOSS: "2026-12-03T14:02:35+07:00"})
        self.assertEqual(self.saved()["logins"], {STAFF: "2026-12-03T14:02:05+07:00"})   # chưa tới phút: chưa ghi
        self.clock.now += 30
        seen.touch(STAFF)
        self.assertEqual(self.saved()["logins"], {STAFF: "2026-12-03T14:03:05+07:00", BOSS: "2026-12-03T14:02:35+07:00"})
        if os.name == "posix":
            self.assertEqual(self.path.stat().st_mode & 0o777, 0o600)   # mkstemp: chỉ v7app đọc được
        self.assertEqual([p.name for p in self.folder.iterdir()], ["lan-vao.json"])   # không để lại file tạm

    def test_restart_reads_file_and_keeps_since(self):
        self.path.write_text(json.dumps({"since": "2026-11-23", "logins": {STAFF: "2026-11-30T15:58:00+07:00"}}), encoding="utf-8")
        seen = v7_last_seen.LastSeen(self.path, clock=self.clock)
        self.assertEqual((seen.since, seen.logins), ("2026-11-23", {STAFF: "2026-11-30T15:58:00+07:00"}))
        seen.touch(BOSS)
        self.assertEqual(self.saved(), {"since": "2026-11-23",
                                        "logins": {STAFF: "2026-11-30T15:58:00+07:00", BOSS: "2026-12-03T14:02:05+07:00"}})

    def test_broken_file_starts_empty_with_one_journal_line(self):
        for text in ("{", "[]", '{"since": "x", "logins": {}}', '{"since": "2026-11-23", "logins": {"a@b": 5}}',
                     '{"since": "2026-11-23", "logins": {"a@b": "hôm qua"}}', '{"logins": {}}'):
            with self.subTest(text=text):
                self.path.write_text(text, encoding="utf-8")
                seen = v7_last_seen.LastSeen(self.path, clock=self.clock)
                self.assertEqual((seen.since, seen.logins), (None, {}))
        self.assertEqual(self.stderr.getvalue().count("LAN-VAO-01: file lần vào hỏng"), 6)

    def test_write_failure_never_raises_and_logs_once(self):
        seen = v7_last_seen.LastSeen(self.folder / "khong-co" / "lan-vao.json", clock=self.clock)
        for _ in range(3):
            seen.touch(STAFF)
            self.clock.now += 61
        self.assertEqual(seen.logins[STAFF], "2026-12-03T14:04:07+07:00")   # lần thứ ba, 122 giây sau
        self.assertEqual(self.stderr.getvalue().count("LAN-VAO-01: chưa ghi được"), 1)

    def test_memory_only_without_path(self):
        seen = v7_last_seen.LastSeen(None, clock=self.clock)
        seen.touch(STAFF)
        self.assertEqual(seen.since, "2026-12-03")
        self.assertEqual(list(self.folder.iterdir()), [])

    def test_annotate_adds_last_seen_online_and_since(self):
        seen = v7_last_seen.LastSeen(None, clock=self.clock)
        seen.touch(STAFF)
        body = {"users": [{"login": BOSS}, {"login": STAFF}], "version": 2}
        self.assertEqual(seen.annotate(body, {BOSS}), {
            "users": [{"login": BOSS, "last_seen": None, "online": True},
                      {"login": STAFF, "last_seen": "2026-12-03T14:02:05+07:00", "online": False}],
            "version": 2, "seen_since": "2026-12-03"})
        self.assertIsNone(v7_last_seen.LastSeen(None).annotate({"users": []}, set())["seen_since"])


if __name__ == "__main__":
    unittest.main()
