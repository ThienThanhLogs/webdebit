"""Lệnh nhận file báo job và bước báo container trên hao (JOB-01 phần 2): chạy thật hai script sh với Docker giả.

- Lệnh nhận: JSON hợp lệ ghi đúng `<máy>.json` (640, ghi nguyên khối); tên máy lấy theo đối số của khóa; tên "hao", tên sai,
  rỗng hay quá cỡ thì bỏ cả lượt, file cũ giữ nguyên.
- Bước báo container: khối JSON đọc được bằng `web/v7_job_status.py`; không có container nào cũng ra khối hợp lệ.
Chỉ chạy trên Linux (CI ubuntu, Docker `webdebit-harness-img`), như test bản thử.
"""

import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RECEIVE = ROOT / "scripts" / "deploy" / "job-report" / "webdebit-job-report"
LOCAL = ROOT / "scripts" / "deploy" / "job-report" / "webdebit-job-report-local"
LINUX = os.name != "nt" and bool(shutil.which("sh")) and bool(shutil.which("paste"))
sys.path.insert(0, str(ROOT / "cong-no-web-handoff" / "web"))
import v7_job_status as status  # noqa: E402


@unittest.skipUnless(LINUX, "script trên hao chạy trên Linux (hao, CI ubuntu)")
class JobReportScriptsTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.env = {**os.environ, "WEBDEBIT_JOB_REPORT_DIR": str(self.dir)}

    def receive(self, label, data):
        return subprocess.run(["sh", str(RECEIVE), label], input=data, capture_output=True, env=self.env, timeout=10, check=False)

    def test_receiver_writes_whole_file_named_by_the_key(self):
        body = b'{"format":1,"machine":"msi","at":"2026-12-09T12:00:00+07:00","jobs":{}}'
        done = self.receive("msi", body)
        self.assertEqual((done.returncode, done.stdout), (0, b"ok\n"))
        target = self.dir / "msi.json"
        self.assertEqual(target.read_bytes(), body)
        self.assertEqual(oct(target.stat().st_mode & 0o777), "0o640")
        self.assertEqual([path.name for path in self.dir.iterdir()], ["msi.json"])

    def test_receiver_drops_bad_label_empty_and_oversized_runs(self):
        (self.dir / "msi.json").write_bytes(b"cu")
        for label in ("", "hao", "-x", "MSI", "a/b", "x" * 33):
            with self.subTest(label=label):
                self.assertEqual(self.receive(label, b"{}").returncode, 2)
        self.assertEqual(self.receive("msi", b"").returncode, 3)
        self.assertEqual(self.receive("msi", b"x" * 65537).returncode, 3)
        self.assertEqual(self.receive("msi", b"x" * 65536).returncode, 0)
        self.receive("msi", b"")
        self.assertEqual((self.dir / "msi.json").stat().st_size, 65536, "lượt hỏng không đụng file đã có")
        self.assertEqual(sorted(path.name for path in self.dir.iterdir()), ["msi.json"], "không để file tạm")

    def test_local_docker_report_is_readable(self):
        fake = self.dir / "docker"
        fake.write_text("#!/bin/sh\nif [ \"$1\" = ps ]; then echo abc; echo def; exit 0; fi\n"
                        "echo '{\"name\":\"/hermes-web\",\"running\":true,\"started_at\":\"2026-12-09T01:00:00.123456789Z\",\"restarts\":0}'\n"
                        "echo '{\"name\":\"/hermes-telegram\",\"running\":false,\"started_at\":\"0001-01-01T00:00:00Z\",\"restarts\":4}'\n",
                        encoding="utf-8")
        fake.chmod(0o755)
        done = subprocess.run(["sh", str(LOCAL)], capture_output=True, env={**self.env, "DOCKER": str(fake)}, timeout=10, check=False)
        self.assertEqual(done.returncode, 0, done.stderr)
        report = status.parse(self.dir / "hao.json", time.time())
        self.assertEqual(set(report["docker"]), {"hermes-web", "hermes-telegram"})
        self.assertEqual((report["docker"]["hermes-telegram"]["running"], report["docker"]["hermes-telegram"]["started"]), (False, None))
        empty = self.dir / "empty-docker"
        empty.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
        empty.chmod(0o755)
        subprocess.run(["sh", str(LOCAL)], capture_output=True, env={**self.env, "DOCKER": str(empty)}, timeout=10, check=True)
        self.assertEqual(status.parse(self.dir / "hao.json", time.time())["docker"], {})


if __name__ == "__main__":
    unittest.main()
