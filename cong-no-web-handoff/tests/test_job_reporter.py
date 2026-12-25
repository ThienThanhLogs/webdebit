"""Máy báo trên PC (JOB-01 phần 2): đọc mẫu JSON của Get-ScheduledTaskInfo và một executions.db mẫu ra đúng trạng thái; đếm lượt lỗi
liền qua các lượt; thiếu Hermes, thiếu thư mục code hay powershell hỏng không làm hỏng lượt báo; gửi qua ssh giả. Không cần Windows."""

from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import sqlite3
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
# Nạp theo đường file, không chèn tools/ vào sys.path: test này xếp trước test_pg_*, chèn tools/ làm unittest nạp nhầm
# tools/test_pg_v7_grants.py thay cho bản trong tests/ (bẫy đã gặp).
_SPEC = importlib.util.spec_from_file_location("job_reporter", ROOT / "tools" / "job_reporter.py")
assert _SPEC is not None and _SPEC.loader is not None
reporter = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(reporter)

JOBS = [{"id": "gom-tin", "machine": "msi", "kind": "win-task", "ref": "Zalu-Collector", "status": "on"},
        {"id": "chay-suot", "machine": "msi", "kind": "win-task", "ref": "ZaloAgent", "status": "on"},
        {"id": "khong-co", "machine": "msi", "kind": "win-task", "ref": "Task Mat", "status": "on"},
        {"id": "gia", "machine": "msi", "kind": "hermes-cron", "ref": "f02d3b8efd87", "status": "on"},
        {"id": "tom-tat", "machine": "msi", "kind": "hermes-cron", "ref": "dd7256970aa1", "status": "on"}]
T1, T2 = "2026-12-09T11:00:00+07:00", "2026-12-09T11:15:00+07:00"


def task(name, state="Ready", result=0, last=T1, found=True):
    return {"name": name, "found": found, "state": state, "result": result, "last": last, "next": T2}


class TaskEntriesTest(unittest.TestCase):
    def test_states_from_scheduled_task_info(self):
        memory = {}
        out = reporter.task_entries(JOBS, [task("Zalu-Collector"), task("ZaloAgent", "Running", 0x41301), {"name": "Task Mat", "found": False}], memory)
        self.assertEqual(out["gom-tin"], {"found": True, "enabled": True, "running": False, "last": T1, "next": T2, "result": 0, "fail_streak": 0})
        self.assertEqual((out["chay-suot"]["running"], out["chay-suot"]["fail_streak"]), (True, 0))
        self.assertEqual(out["khong-co"], {"found": False})
        self.assertNotIn("gia", out)

    def test_failures_in_a_row_count_once_per_run(self):
        memory = {}
        self.assertEqual(reporter.task_entries(JOBS, [task("Zalu-Collector", result=1)], memory)["gom-tin"]["fail_streak"], 1)
        self.assertEqual(reporter.task_entries(JOBS, [task("Zalu-Collector", result=1)], memory)["gom-tin"]["fail_streak"], 1, "cùng lượt không đếm lại")
        self.assertEqual(reporter.task_entries(JOBS, [task("Zalu-Collector", result=1, last=T2)], memory)["gom-tin"]["fail_streak"], 2)
        self.assertEqual(reporter.task_entries(JOBS, [task("Zalu-Collector", last="2026-12-09T11:30:00+07:00")], memory)["gom-tin"]["fail_streak"], 0)

    def test_disabled_and_signed_results(self):
        out = reporter.task_entries(JOBS, [task("Zalu-Collector", "Disabled", -2147024894)], {})
        self.assertEqual((out["gom-tin"]["enabled"], out["gom-tin"]["result"], out["gom-tin"]["fail_streak"]), (False, 0x80070002, 1))
        out = reporter.task_entries(JOBS, [task("Zalu-Collector", result=0x80070420)], {})
        self.assertEqual(out["gom-tin"]["fail_streak"], 0, "lượt mới bị bỏ vì lượt cũ còn chạy không phải lỗi")

    def test_always_on_task_recovers_after_running_long_enough(self):
        """23/12/2026: ZaloBossAlert lỗi hai lượt rồi chạy lại bình thường nhiều giờ mà máy canh vẫn báo "lỗi 2 lượt liền"."""
        jobs = [{**JOBS[1], "always_on": True}, JOBS[0]]
        t3 = "2026-12-09T12:00:00+07:00"
        start = datetime.fromisoformat(t3)

        def streaks(memory, *tasks, minutes=0):
            out = reporter.task_entries(jobs, list(tasks), memory, start + timedelta(minutes=minutes))
            return out["chay-suot"]["fail_streak"], out["gom-tin"]["fail_streak"]

        memory = {}
        streaks(memory, task("ZaloAgent", result=1), task("Zalu-Collector", result=1))
        self.assertEqual(streaks(memory, task("ZaloAgent", result=1, last=T2), task("Zalu-Collector", result=1, last=T2)), (2, 2))
        running = task("ZaloAgent", "Running", 0x41301, last=t3), task("Zalu-Collector", "Running", 0x41301, last=t3)
        self.assertEqual(streaks(memory, *running, minutes=14), (2, 2), "vừa bật lại chưa phải đã khỏi")
        self.assertEqual(streaks(memory, *running, minutes=15), (0, 2), "job có lúc xong thì chỉ lượt xong tốt mới xóa số đếm")
        self.assertEqual(memory["chay-suot"]["streak"], 0)
        failed = task("ZaloAgent", result=1, last=t3), task("Zalu-Collector", result=1, last=t3)
        self.assertEqual(streaks(memory, *failed, minutes=60), (1, 3), "chính lượt đó hỏng sau này vẫn được đếm")

    def test_always_on_crash_loop_keeps_counting(self):
        jobs, memory = [{**JOBS[1], "always_on": True}], {}
        start = datetime.fromisoformat(T1)
        for turn in range(4):
            at = start + timedelta(minutes=5 * turn)
            state = ("Ready", 1) if turn % 2 == 0 else ("Running", 0x41301)
            out = reporter.task_entries(jobs, [task("ZaloAgent", *state, last=at.isoformat())], memory, at + timedelta(minutes=4))
        self.assertEqual(out["chay-suot"]["fail_streak"], 2)

    def test_always_on_without_readable_start_keeps_count(self):
        memory = {"chay-suot": {"last": T1, "streak": 2}}
        now = datetime.fromisoformat("2026-12-09T20:00:00+07:00")
        for last in (None, "khong-phai-gio"):
            out = reporter.task_entries([{**JOBS[1], "always_on": True}], [task("ZaloAgent", "Running", 0x41301, last=last)], memory, now)
            self.assertEqual(out["chay-suot"]["fail_streak"], 2)


class HermesEntriesTest(unittest.TestCase):
    def setUp(self):
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (self.home / "cron").mkdir()

    def write(self, jobs, executions):
        (self.home / "cron" / "jobs.json").write_text(json.dumps({"jobs": jobs}), encoding="utf-8")
        with sqlite3.connect(self.home / "cron" / "executions.db") as db:
            db.execute("CREATE TABLE executions (id TEXT PRIMARY KEY, job_id TEXT NOT NULL, status TEXT NOT NULL, claimed_at TEXT NOT NULL, error TEXT)")
            db.executemany("INSERT INTO executions VALUES (?, ?, ?, ?, ?)", executions)
        db.close()

    def test_enabled_runs_and_failures_in_a_row(self):
        self.write([{"id": "f02d3b8efd87", "enabled": True, "state": "scheduled", "last_run_at": T1, "next_run_at": T2},
                    {"id": "dd7256970aa1", "enabled": False, "state": "paused", "last_run_at": None, "next_run_at": None}],
                   [("1", "f02d3b8efd87", "completed", "2026-12-09T08:00:00+07:00", None), ("2", "f02d3b8efd87", "failed", "2026-12-09T09:00:00+07:00", "loi"),
                    ("3", "f02d3b8efd87", "failed", "2026-12-09T10:00:00+07:00", "loi"), ("4", "f02d3b8efd87", "running", "2026-12-09T11:00:00+07:00", None)])
        out = reporter.hermes_entries(JOBS, self.home)
        self.assertEqual(out["gia"], {"found": True, "enabled": True, "running": True, "last": T1, "next": T2, "status": "running", "fail_streak": 2})
        self.assertEqual((out["tom-tat"]["enabled"], out["tom-tat"]["fail_streak"], out["tom-tat"]["status"]), (False, 0, None))

    def test_missing_hermes_gives_nothing(self):
        self.assertEqual(reporter.hermes_entries(JOBS, self.home / "khong-co"), {})

    def test_missing_job_and_missing_database(self):
        (self.home / "cron" / "jobs.json").write_text(json.dumps({"jobs": [{"id": "f02d3b8efd87", "enabled": True}]}), encoding="utf-8")
        out = reporter.hermes_entries(JOBS, self.home)
        self.assertEqual(out["tom-tat"], {"found": False})
        self.assertEqual((out["gia"]["fail_streak"], out["gia"]["running"]), (0, False))


class BuildTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def test_broken_powershell_and_missing_code_still_report(self):
        jobs = [*JOBS, {"id": "code", "machine": "msi", "kind": "win-task", "ref": "X", "status": "on", "code": {"repo": "r", "path": str(self.dir / "khong-co"), "pin": "khong"}}]
        report = reporter.build("msi", jobs, state_dir=self.dir / "state", hermes_home=self.dir / "hermes", powershell=str(self.dir / "khong-co.exe"), git="git")
        self.assertEqual((report["format"], report["machine"], report["jobs"], report["code"], report["gateway"]), (1, "msi", {}, {}, None))
        self.assertTrue((self.dir / "state" / "job-reporter-state.json").exists())

    def test_code_commit_and_dirty_files_from_git(self):
        repo = self.dir / "repo"
        repo.mkdir()
        # Không chạy hook git riêng của máy: hook để tiến trình nền đứng trong repo thử thì Windows không xóa được thư mục.
        for args in (["init", "-q"], ["-c", "core.hooksPath=/dev/null", "-c", "user.email=a@b", "-c", "user.name=a", "commit", "-q", "--allow-empty", "-m", "x"]):
            subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True)
        (repo / "sua-tay.txt").write_text("x", encoding="utf-8")
        jobs = [{"id": "a", "code": {"path": str(repo)}}, {"id": "b", "code": {"path": str(repo)}}, {"id": "c", "code": {"path": "D:/x/releases/<sha>"}}]
        out = reporter.code_entries(jobs)
        self.assertEqual(set(out), {"a", "b"})
        self.assertRegex(out["a"]["commit"], r"^[0-9a-f]{40}$")
        self.assertEqual(out["a"]["dirty"], 1)

    def test_awake_since_restarts_after_a_gap(self):
        from datetime import datetime, timedelta
        memory, start = {}, datetime(2026, 12, 9, 7, 0, tzinfo=reporter.VN)
        self.assertEqual(reporter.awake(memory, start), start.isoformat(timespec="seconds"))
        self.assertEqual(reporter.awake(memory, start + timedelta(minutes=5)), start.isoformat(timespec="seconds"))
        later = start + timedelta(hours=2)
        self.assertEqual(reporter.awake(memory, later), later.isoformat(timespec="seconds"), "im 2 giờ là máy đã ngủ")
        self.assertEqual(reporter.awake({"__reporter": "hong"}, start), start.isoformat(timespec="seconds"))

    def test_send_needs_ok_from_hao(self):
        report = {"format": 1, "machine": "msi"}
        with mock.patch.object(reporter, "run", return_value=subprocess.CompletedProcess([], 0, b"ok\n", b"")) as run:
            self.assertTrue(reporter.send(report, ssh="ssh", host="hao", user="u", key="k"))
        self.assertEqual(json.loads(run.call_args.kwargs["data"]), report)
        self.assertIn("BatchMode=yes", run.call_args.args[0])
        with mock.patch.object(reporter, "run", return_value=subprocess.CompletedProcess([], 3, b"", b"bad size")):
            self.assertFalse(reporter.send(report, ssh="ssh", host="hao", user="u", key="k"))

    def test_main_dry_run_and_bad_list(self):
        jobs_file = self.dir / "v7_jobs.json"
        jobs_file.write_text(json.dumps({"jobs": [*JOBS, {"id": "nghi", "machine": "msi", "kind": "win-task", "ref": "Y", "status": "retired"},
                                                  {"id": "khac", "machine": "anhhao", "kind": "win-task", "ref": "Z", "status": "on"}]}), encoding="utf-8")
        self.assertEqual([job["id"] for job in reporter.load_jobs(jobs_file, "msi")], ["gom-tin", "chay-suot", "khong-co", "gia", "tom-tat"])
        (self.dir / "hong.json").write_text("{", encoding="utf-8")
        self.assertEqual(reporter.main(["--jobs", str(self.dir / "hong.json"), "--label", "msi"]), 2)
        with mock.patch.object(reporter, "windows_state", return_value=([], None)), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(reporter.main(["--jobs", str(jobs_file), "--label", "msi", "--state", str(self.dir / "s"), "--hermes-home", str(self.dir), "--dry-run"]), 0)
            self.assertEqual(reporter.main(["--jobs", str(jobs_file), "--label", "msi", "--state", str(self.dir / "s"), "--hermes-home", str(self.dir)]), 2)


if __name__ == "__main__":
    unittest.main()
