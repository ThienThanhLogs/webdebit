#!/usr/bin/env python3
"""Máy báo trên PC (JOB-01 phần 2, specs/van-hanh-danh-sach-job.md): gom tình trạng job của máy mình rồi gửi lên `hao`.

Task Scheduler chạy 5 phút một lần, bằng `pythonw` (không cửa sổ):

    pythonw -I job_reporter.py --jobs <v7_jobs.json cùng commit> --label msi --report-host <hao> --report-user <admin>
            --report-key <khóa riêng> [--ssh ssh.exe] [--git git.exe] [--hermes-home DIR] [--state DIR] [--dry-run]

Đọc, không điều khiển gì:
- task Windows (`win-task`): `Get-ScheduledTask` + `Get-ScheduledTaskInfo` qua một lần `powershell -NoProfile`, ra JSON;
- job Hermes cron (`hermes-cron`): `cron/jobs.json` và `cron/executions.db` (mở chỉ đọc); tiến trình `hermes_cli.main gateway run`;
- mọi job có `code` ở máy này: `git rev-parse HEAD`, số dòng `git status --porcelain`.
Số lượt lỗi liền của task Windows nhớ trong `<state>/job-reporter-state.json` (Task Scheduler chỉ giữ kết quả lượt cuối).
Gửi một khối JSON qua `ssh` tới khóa có lệnh bắt buộc `webdebit-job-report <máy>`; dữ liệu chỉ có mã, giờ, số đếm, commit.
Một phần hỏng (Hermes chưa cài, thư mục code không có) chỉ làm thiếu phần đó, lượt báo vẫn đi.
Mã thoát: 0 đã gửi (hoặc --dry-run), 2 sai tham số/danh sách, 3 không gửi được.
"""

from __future__ import annotations

import argparse
import base64
import contextlib
import json
import os
import sqlite3
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

# Giờ VN (DATE-01). Không dùng zoneinfo: Python trên Windows không có cơ sở múi giờ IANA nếu thiếu gói tzdata; VN không đổi giờ.
VN = timezone(timedelta(hours=7), "Asia/Ho_Chi_Minh")

KINDS = ("win-task", "hermes-cron")
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)   # pythonw không có console: không để powershell, ssh, git bật cửa sổ
OK_RESULTS = frozenset({0, 0x41301, 0x41303, 0x41325, 0x8004131F, 0x80070420})   # cùng bảng với web/v7_job_status.py
RUNNING_RESULTS = frozenset({0x41301, 0x41325})
LOG_KEEP = 200
AWAKE_GAP = 1200   # hai lượt cách nhau quá 20 phút (lịch 5 phút) là máy đã tắt hay ngủ: mốc thức dậy tính lại
RECOVERED_AFTER = 900   # job chạy suốt: lượt đang chạy đủ 15 phút là đã khỏi, xóa số lượt lỗi liền
POWERSHELL = r"""
$ErrorActionPreference = 'SilentlyContinue'
$names = $env:WEBDEBIT_JOB_TASKS | ConvertFrom-Json
$fmt = 'yyyy-MM-ddTHH:mm:sszzz'
$tasks = foreach ($n in $names) {
  $t = Get-ScheduledTask -TaskName $n | Select-Object -First 1
  if (-not $t) { [pscustomobject]@{ name = $n; found = $false }; continue }
  $i = $t | Get-ScheduledTaskInfo
  [pscustomobject]@{ name = $n; found = $true; state = [string]$t.State; result = [int64]$i.LastTaskResult
    last = $(if ($i.LastRunTime -and $i.LastRunTime.Year -ge 2000) { $i.LastRunTime.ToString($fmt) } else { $null })
    next = $(if ($i.NextRunTime) { $i.NextRunTime.ToString($fmt) } else { $null }) }
}
$gateway = $null
if ($env:WEBDEBIT_JOB_GATEWAY -eq '1') {
  $gateway = [bool](Get-CimInstance Win32_Process -Filter "Name LIKE 'python%'" | Where-Object { $_.CommandLine -match 'hermes_cli\.main\s+gateway\s+run' })
}
ConvertTo-Json -Compress -Depth 3 -InputObject @{ tasks = @($tasks); gateway = $gateway }
"""


def run(command: list[str], *, timeout: float, env: dict[str, str] | None = None, data: bytes | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(command, input=data, capture_output=True, timeout=timeout, env=env, check=False, creationflags=NO_WINDOW)


def load_jobs(path: Path, label: str) -> list[dict[str, Any]]:
    rows = json.loads(path.read_text(encoding="utf-8"))["jobs"]
    return [job for job in rows if job.get("machine") == label and job.get("status") != "retired"]


def windows_state(jobs: list[dict[str, Any]], want_gateway: bool, powershell: str = "powershell.exe") -> tuple[list[dict[str, Any]], bool | None]:
    """(các task, gateway Hermes còn chạy). Lỗi thì ([], None): máy canh thấy job "không báo" chứ không thấy sai."""
    names = [job["ref"] for job in jobs if job["kind"] == "win-task"]
    if not names and not want_gateway:
        return [], None
    env = {**os.environ, "WEBDEBIT_JOB_TASKS": json.dumps(names), "WEBDEBIT_JOB_GATEWAY": "1" if want_gateway else "0"}
    script = base64.b64encode(POWERSHELL.encode("utf-16-le")).decode("ascii")
    try:
        done = run([powershell, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", script], timeout=60, env=env)
        data = json.loads(done.stdout.decode("utf-8", "replace") or "null")
    except (OSError, subprocess.SubprocessError, ValueError):
        return [], None
    if not isinstance(data, dict):
        return [], None
    tasks = data.get("tasks")
    return ([item for item in tasks if isinstance(item, dict)] if isinstance(tasks, list) else []), data.get("gateway") if isinstance(data.get("gateway"), bool) else None


def age(moment: Any, now: datetime) -> float:
    """Số giây từ `moment` (ISO có múi giờ) tới `now`; không đọc được thì 0, tức là coi như vừa bắt đầu."""
    try:
        return (now - datetime.fromisoformat(moment)).total_seconds()
    except (TypeError, ValueError):
        return 0.0


def task_entries(jobs: list[dict[str, Any]], tasks: list[dict[str, Any]], memory: dict[str, Any],
                 now: datetime | None = None) -> dict[str, dict[str, Any]]:
    """Mục báo cho từng task Windows; `memory` (lượt cuối đã thấy, số lượt lỗi liền) được cập nhật tại chỗ. Job `always_on` không
    có lượt "xong tốt" để xóa số đếm, nên lượt đang chạy đủ `RECOVERED_AFTER` giây là đã khỏi."""
    now = now or datetime.now(VN)
    by_name = {str(item.get("name")): item for item in tasks}
    out = {}
    for job in jobs:
        if job["kind"] != "win-task" or job["ref"] not in by_name:
            continue
        item = by_name[job["ref"]]
        if not item.get("found"):
            out[job["id"]] = {"found": False}
            continue
        result = item.get("result") if isinstance(item.get("result"), int) else None
        if result is not None and result < 0:
            result &= 0xFFFFFFFF
        running = item.get("state") == "Running" or result in RUNNING_RESULTS
        seen = memory.get(job["id"]) or {}
        streak = int(seen.get("streak") or 0)
        if item.get("last") and item.get("last") != seen.get("last") and not running:
            streak = streak + 1 if result is not None and result not in OK_RESULTS else 0
            memory[job["id"]] = {"last": item.get("last"), "streak": streak}
        elif streak and running and job.get("always_on") and age(item.get("last"), now) >= RECOVERED_AFTER:
            streak = 0
            memory[job["id"]] = {**seen, "streak": 0}   # giữ `last` cũ: chính lượt này hỏng sau đó vẫn được đếm
        out[job["id"]] = {"found": True, "enabled": item.get("state") != "Disabled", "running": running, "last": item.get("last"),
                          "next": item.get("next"), "result": result, "fail_streak": streak}
    return out


def hermes_entries(jobs: list[dict[str, Any]], home: Path) -> dict[str, dict[str, Any]]:
    """Mục báo cho từng job Hermes cron: bật/tạm dừng theo `jobs.json`, lượt và lỗi liền theo `executions.db`."""
    wanted = [job for job in jobs if job["kind"] == "hermes-cron"]
    if not wanted:
        return {}
    try:
        listed = json.loads((home / "cron" / "jobs.json").read_text(encoding="utf-8")).get("jobs") or []
    except (OSError, ValueError, AttributeError):
        return {}
    by_id = {str(item.get("id")): item for item in listed if isinstance(item, dict)}
    history: dict[str, list[str]] = {}
    try:
        # closing(): `with connect()` chỉ commit, không đóng; để mở là giữ khóa file DB của Hermes trên Windows.
        with contextlib.closing(sqlite3.connect(f"file:{(home / 'cron' / 'executions.db').as_posix()}?mode=ro", uri=True, timeout=5)) as db:
            for job in wanted:
                rows = db.execute("SELECT status FROM executions WHERE job_id = ? ORDER BY claimed_at DESC LIMIT 20", (job["ref"],)).fetchall()
                history[job["ref"]] = [str(row[0]) for row in rows]
    except sqlite3.Error:
        pass
    out = {}
    for job in wanted:
        item = by_id.get(job["ref"])
        if item is None:
            out[job["id"]] = {"found": False}
            continue
        statuses = history.get(job["ref"], [])
        finished = [status for status in statuses if status in ("completed", "failed")]
        streak = next((count for count, status in enumerate(finished) if status != "failed"), len(finished))
        out[job["id"]] = {"found": True, "enabled": item.get("enabled") is not False and item.get("state") != "paused",
                          "running": bool(statuses) and statuses[0] in ("running", "claimed"), "last": item.get("last_run_at"),
                          "next": item.get("next_run_at"), "status": statuses[0] if statuses else None, "fail_streak": streak}
    return out


def code_entries(jobs: list[dict[str, Any]], git: str = "git") -> dict[str, dict[str, Any]]:
    """Commit đang chạy và số file sửa tay của thư mục code từng job; thư mục không có ở máy này (hay không là Git) thì bỏ."""
    seen: dict[str, dict[str, Any] | None] = {}
    out = {}
    for job in jobs:
        path = (job.get("code") or {}).get("path")
        if not path or "<" in path or path.startswith("~"):
            continue
        folder = os.path.expandvars(path)
        if folder not in seen:
            seen[folder] = None
            if Path(folder).is_dir():
                try:
                    head = run([git, "-C", folder, "rev-parse", "HEAD"], timeout=15)
                    status = run([git, "-C", folder, "status", "--porcelain"], timeout=30)
                    if head.returncode == 0 and status.returncode == 0:
                        seen[folder] = {"commit": head.stdout.decode("ascii", "replace").strip(),
                                        "dirty": len([line for line in status.stdout.splitlines() if line.strip()])}
                except (OSError, subprocess.SubprocessError):
                    pass
        if seen[folder]:
            out[job["id"]] = seen[folder]
    return out


def build(label: str, jobs: list[dict[str, Any]], *, state_dir: Path, hermes_home: Path, powershell: str, git: str) -> dict[str, Any]:
    memory_file = state_dir / "job-reporter-state.json"
    try:
        memory = json.loads(memory_file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        memory = {}
    memory = memory if isinstance(memory, dict) else {}
    want_gateway = any(job["kind"] == "hermes-cron" and job["status"] == "on" for job in jobs)
    tasks, gateway = windows_state(jobs, want_gateway, powershell)
    entries = {**task_entries(jobs, tasks, memory), **hermes_entries(jobs, hermes_home)}
    awake_since = awake(memory, datetime.now(VN))
    try:
        state_dir.mkdir(parents=True, exist_ok=True)
        memory_file.write_text(json.dumps(memory), encoding="utf-8")
    except OSError:
        pass
    return {"format": 1, "machine": label, "at": datetime.now(VN).isoformat(timespec="seconds"), "jobs": entries,
            "code": code_entries(jobs, git), "gateway": gateway, "awake_since": awake_since}


def awake(memory: dict[str, Any], now: datetime) -> str:
    """Mốc máy thức (lượt báo đầu sau một quãng im). Job theo giờ không chạy lúc máy tắt, nên máy canh tính trễ từ mốc này chứ không
    từ lượt cuối hôm trước. Không dùng giờ khởi động Windows: tắt máy có Fast Startup là ngủ đông, giờ đó không đổi."""
    raw = memory.get("__reporter")
    seen: dict[str, Any] = raw if isinstance(raw, dict) else {}
    try:
        last = datetime.fromisoformat(seen["last"])
        since = seen["awake_since"] if (now - last).total_seconds() <= AWAKE_GAP else None
    except (KeyError, TypeError, ValueError):
        since = None
    since = since or now.isoformat(timespec="seconds")
    memory["__reporter"] = {"last": now.isoformat(timespec="seconds"), "awake_since": since}
    return since


def send(report: dict[str, Any], *, ssh: str, host: str, user: str, key: str) -> bool:
    data = json.dumps(report, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    try:
        done = run([ssh, "-i", key, "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-o", "IdentitiesOnly=yes", f"{user}@{host}"],
                   timeout=60, data=data)
    except (OSError, subprocess.SubprocessError):
        return False
    return done.returncode == 0 and done.stdout.strip() == b"ok"


def log(state_dir: Path, line: str) -> None:
    path = state_dir / "job-reporter.log"
    try:
        old = path.read_text(encoding="utf-8").splitlines()[-(LOG_KEEP - 1):] if path.exists() else []
        path.write_text("\n".join([*old, f"{datetime.now(VN):%Y-%m-%d %H:%M:%S} {line}"]) + "\n", encoding="utf-8")
    except OSError:
        pass


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--jobs", type=Path, required=True, help="v7_jobs.json chép cùng commit với file này")
    parser.add_argument("--label", required=True, help="tên máy trong danh sách (msi, anhhao)")
    parser.add_argument("--report-host")
    parser.add_argument("--report-user")
    parser.add_argument("--report-key")
    parser.add_argument("--ssh", default="ssh")
    parser.add_argument("--git", default="git")
    parser.add_argument("--powershell", default="powershell.exe")
    parser.add_argument("--hermes-home", type=Path, default=Path(os.getenv("LOCALAPPDATA") or Path.home()) / "hermes")
    parser.add_argument("--state", type=Path, default=Path(os.getenv("LOCALAPPDATA") or Path.home()) / "webdebit-job-reporter")
    parser.add_argument("--dry-run", action="store_true", help="in khối JSON, không gửi")
    args = parser.parse_args(argv)
    try:
        jobs = load_jobs(args.jobs, args.label)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f"không đọc được danh sách job: {type(exc).__name__}", file=sys.stderr)
        return 2
    report = build(args.label, jobs, state_dir=args.state, hermes_home=args.hermes_home, powershell=args.powershell, git=args.git)
    if args.dry_run:
        print(json.dumps(report, ensure_ascii=False, indent=1))
        return 0
    if not (args.report_host and args.report_user and args.report_key):
        print("thiếu --report-host/--report-user/--report-key", file=sys.stderr)
        return 2
    sent = send(report, ssh=args.ssh, host=args.report_host, user=args.report_user, key=args.report_key)
    bad = sum(1 for entry in report["jobs"].values() if entry.get("fail_streak", 0) >= 2 or entry.get("enabled") is False)
    log(args.state, f"{'SENT' if sent else 'FAIL'} jobs={len(report['jobs'])} code={len(report['code'])} gateway={report['gateway']} bad={bad}")
    return 0 if sent else 3


if __name__ == "__main__":
    raise SystemExit(main())
