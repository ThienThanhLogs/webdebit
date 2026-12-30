"""Mọi job trên mọi máy (JOB-01 phần 2, specs/van-hanh-danh-sach-job.md): khối Mọi job của tab Máy chạy và nhóm máy PC của máy canh.

Nguồn, chỉ đọc:
- danh sách job chung `v7_jobs.json` (cùng thư mục);
- file báo của từng máy trong `/var/lib/webdebit-job-report/<máy>.json` (`WEBDEBIT_JOB_REPORT_DIR`). PC gửi bằng
  `tools/job_reporter.py` qua khóa SSH có lệnh bắt buộc `webdebit-job-report <máy>`: tên máy là tên file do khóa đặt, PC không
  chọn được. `hao.json` do timer root `webdebit-job-report-local` ghi (container Docker, vì máy canh và API không đọc được Docker);
- `systemctl show` cho job systemd trên `hao` (chỉ để hiện trên tab; máy canh đã có phép kiểm riêng cho chúng).
File báo chỉ có mã, giờ, số đếm và commit. Mọi trường được kiểm ở đây, trường lạ bỏ; file hỏng chỉ làm máy đó thành "không đọc được".
Giờ máy im tính theo giờ sửa file trên `hao`, không tin đồng hồ của PC.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import time
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

VN = ZoneInfo("Asia/Ho_Chi_Minh")
JOBS_FILE = Path(__file__).with_name("v7_jobs.json")
FOLDER = "/var/lib/webdebit-job-report"
REPORT_MAX = 65536       # lệnh nhận trên hao cũng chặn đúng cỡ này
SILENT_AFTER = 1200      # máy báo 5 phút một lần; im 20 phút là máy tắt, mất mạng hay task máy báo dừng
FUTURE = 300
PC_HOURS = (7, 20)       # JOB-01 câu 1: máy im chỉ báo 7–20 giờ, như nhóm Zalo; MSI tắt ban đêm là thường
PC_KINDS = ("win-task", "hermes-cron")
CACHE_TTL = 30.0
NAMES = {"hao": "Máy chủ hao", "msi": "MSI", "anhhao": "PC anhhao", "github": "GitHub", "google": "Google"}
# Mã kết quả Task Scheduler không phải lỗi: đang chạy, chưa chạy lần nào, đang xếp hàng, lượt mới bị bỏ vì lượt cũ còn chạy (hai mã).
OK_RESULTS = frozenset({0, 0x41301, 0x41303, 0x41325, 0x8004131F, 0x80070420})
LABEL = re.compile(r"[a-z0-9][a-z0-9-]{0,47}\Z")
CONTAINER = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\Z")
COMMIT = re.compile(r"[0-9a-f]{7,40}\Z")
DOCKER_TIME = re.compile(r"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d+)?Z\Z")
HERMES_STATUS = ("completed", "failed", "running", "claimed", "unknown")
BAD = "bad"
_cache: dict[str, Any] = {"at": 0.0, "value": None}


def folder_path(folder: str | Path | None = None) -> Path:
    return Path(folder or os.getenv("WEBDEBIT_JOB_REPORT_DIR") or FOLDER)


def load_jobs(path: Path = JOBS_FILE) -> list[dict[str, Any]]:
    """Job chưa nghỉ, theo thứ tự trong file. File hỏng thì rỗng: test_v7_jobs đã chặn file sai khuôn trước khi lên `hao`."""
    try:
        rows = json.loads(path.read_text(encoding="utf-8")).get("jobs")
    except (OSError, ValueError, AttributeError):
        return []
    return [job for job in rows if isinstance(job, dict) and job.get("status") != "retired"] if isinstance(rows, list) else []


def when(moment: datetime) -> str:
    return f"{moment.astimezone(VN):%H:%M ngày %d/%m}"


def _stamp(value: Any) -> datetime | None:
    if not isinstance(value, str) or len(value) > 40:
        return None
    match = DOCKER_TIME.fullmatch(value)
    try:
        moment = datetime.fromisoformat(match.group(1) + "+00:00" if match else value)
    except ValueError:
        return None
    return moment if moment.tzinfo is not None and moment.year >= 2000 else None


def _count(value: Any, top: int = 2**32) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) and 0 <= value < top else None


def _flag(value: Any) -> bool | None:
    return value if isinstance(value, bool) else None


def _clean_job(item: dict[str, Any]) -> dict[str, Any]:
    status = item.get("status")
    return {"found": item.get("found") is not False, "enabled": _flag(item.get("enabled")), "running": item.get("running") is True,
            "last": _stamp(item.get("last")), "next": _stamp(item.get("next")), "result": _count(item.get("result")),
            "status": status if status in HERMES_STATUS else None, "fail_streak": _count(item.get("fail_streak"), 10_000) or 0}


def parse(path: Path, now: float) -> dict[str, Any] | None:
    """File báo hợp lệ của một máy, hoặc None. Tên máy trong file phải bằng tên file (tên do lệnh bắt buộc trên `hao` đặt)."""
    try:
        info = path.stat()
        if info.st_size > REPORT_MAX:
            return None
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("format") != 1 or data.get("machine") != path.stem:
        return None
    at = _stamp(data.get("at"))
    raw_jobs, raw_docker, raw_code = data.get("jobs", {}), data.get("docker", []), data.get("code", {})
    if at is None or at.timestamp() > now + FUTURE or not isinstance(raw_jobs, dict) or not isinstance(raw_docker, list) \
            or not isinstance(raw_code, dict) or max(len(raw_jobs), len(raw_docker), len(raw_code)) > 200:
        return None
    jobs = {key: _clean_job(item) for key, item in raw_jobs.items() if LABEL.fullmatch(key) and isinstance(item, dict)}
    docker = {}
    for item in raw_docker:
        name = str(item.get("name") or "").lstrip("/") if isinstance(item, dict) else ""
        if CONTAINER.fullmatch(name):
            docker[name] = {"running": item.get("running") is True, "started": _stamp(item.get("started_at")),
                            "restarts": _count(item.get("restarts"))}
    code = {key: {"commit": item["commit"], "dirty": _count(item.get("dirty"), 100_000)} for key, item in raw_code.items()
            if LABEL.fullmatch(key) and isinstance(item, dict) and isinstance(item.get("commit"), str) and COMMIT.fullmatch(item["commit"])}
    return {"machine": path.stem, "at": at, "seen": min(info.st_mtime, now), "jobs": jobs, "docker": docker, "code": code,
            "gateway": _flag(data.get("gateway")), "awake_since": _stamp(data.get("awake_since"))}


def read_reports(folder: str | Path | None, now: float) -> dict[str, Any]:
    """{máy: báo cáo | BAD}. Thư mục chưa có là chưa cài: rỗng."""
    root = folder_path(folder)
    try:
        files = sorted(path for path in root.glob("*.json") if LABEL.fullmatch(path.stem))
    except OSError:
        return {}
    return {path.stem: parse(path, now) or BAD for path in files}


def _in_hours(job: dict[str, Any], hour: int) -> bool:
    start, end = (int(part) for part in str(job["hours"]).split("-")) if job.get("hours") else PC_HOURS
    return start <= hour < end


def _pc_row(job: dict[str, Any], entry: dict[str, Any] | None, now: float, awake_since: datetime | None = None) -> tuple[str, str, str]:
    """(trạng thái, tông, câu) của một job trên PC theo lượt báo còn mới của máy. Trễ tính từ lượt cuối hoặc lúc máy thức, mốc nào
    muộn hơn: sáng bật máy thì job mỗi giờ chưa chạy từ tối qua không phải trễ."""
    wanted = job["status"] == "on"
    if entry is None:
        return "unknown", "warn", "Máy không báo job này (máy báo chạy bản danh sách cũ?)"
    if not entry["found"]:
        return "missing", "bad", "Không thấy trên máy"
    if not wanted:
        return ("unexpected", "bad", f"Đang bật dù danh sách ghi {job['status']}") if entry["enabled"] else ("off", "off", job.get("reason", "Tắt có chủ ý"))
    if entry["enabled"] is False:
        return "off", "bad", "Đang tắt"
    if entry["fail_streak"] >= 2:
        return "failed", "bad", f"Lỗi {entry['fail_streak']} lượt liền"
    if job.get("always_on") and not entry["running"]:
        return "stopped", "bad", "Không chạy"
    late = job.get("late_after")
    since = max((moment.timestamp() for moment in (entry["last"], awake_since) if moment), default=None)
    if late and not entry["running"] and (since is None or now - since > late):
        return "late", "bad", f"Quá {late // 3600 or 1} giờ chưa chạy" if late >= 3600 else f"Quá {late // 60} phút chưa chạy"
    if entry["fail_streak"] == 1:
        return "failed_once", "warn", "Lượt cuối lỗi"
    return ("running", "ok", "Đang chạy") if entry["running"] else ("ok", "ok", "Ổn")


def _docker_row(job: dict[str, Any], report: dict[str, Any]) -> tuple[str, str, str]:
    item = report["docker"].get(job["ref"])
    if job["status"] != "on":
        return ("unexpected", "bad", f"Đang chạy dù danh sách ghi {job['status']}") if item and item["running"] \
            else ("off", "off", job.get("reason", "Tắt có chủ ý"))
    if item is None:
        return "missing", "bad", "Không thấy container"
    if not item["running"]:
        return "stopped", "bad", "Container không chạy"
    since = f" từ {when(item['started'])}" if item["started"] else ""
    return "running", "ok", f"Đang chạy{since}"


def _systemd_row(job: dict[str, Any], units: dict[str, dict[str, str]], now: float) -> tuple[str, str, str, str | None, str | None]:
    from v7_machine import _systemd_time  # muộn: v7_machine nạp module này
    timer = units.get(f"{job['ref']}.timer") if job["kind"] == "systemd-timer" else None
    service = units.get(f"{job['ref']}.{'socket' if job['kind'] == 'systemd-socket' else 'service'}", {})
    last = _systemd_time(timer.get("LastTriggerUSec", "")) if timer else None
    upcoming = _systemd_time(timer.get("NextElapseUSecRealtime", "")) if timer else None
    active = (timer or service).get("ActiveState")
    if job["status"] != "on":
        return ("unexpected", "warn", f"Đang chạy dù danh sách ghi {job['status']}", last, upcoming) if active == "active" \
            else ("off", "off", job.get("reason", "Tắt có chủ ý"), last, upcoming)
    if not units:
        return "unknown", "warn", "Không hỏi được systemd", None, None
    if service.get("Result") not in (None, "", "success") or active == "failed":
        return "failed", "bad", "Lượt cuối lỗi", last, upcoming
    if active != "active" and not (job["kind"] == "systemd-timer" and service.get("ActiveState") == "activating"):
        return "off", "bad", "Không chạy" if job["kind"] != "systemd-timer" else "Timer đang tắt", last, upcoming
    late, last_at = job.get("late_after"), _stamp(last)
    if job["kind"] == "systemd-timer" and late and (last_at is None or now - last_at.timestamp() > late):
        return "late", "bad", "Trễ lượt", last, upcoming
    return "ok", "ok", "Ổn" if job["kind"] == "systemd-timer" else "Đang chạy", last, upcoming


def _systemd_units(jobs: list[dict[str, Any]]) -> dict[str, dict[str, str]]:
    from v7_machine import _parse_show
    names = [f"{job['ref']}.{kind}" for job in jobs for kind in ("timer", "service") if job["kind"] == "systemd-timer"]
    names += [f"{job['ref']}.{job['kind'].split('-')[1]}" for job in jobs if job["kind"] in ("systemd-service", "systemd-socket")]
    if not names:
        return {}
    try:
        done = subprocess.run(["systemctl", "show", "--property=Id,ActiveState,Result,LastTriggerUSec,NextElapseUSecRealtime", *names],
                              capture_output=True, text=True, timeout=5, check=False)
    except (OSError, subprocess.SubprocessError):
        return {}
    return _parse_show(done.stdout) if done.returncode == 0 else {}


def _iso(moment: datetime | None) -> str | None:
    return moment.astimezone(VN).isoformat(timespec="seconds") if moment else None


def machines(now: float | None = None, *, folder: str | Path | None = None, jobs: list[dict[str, Any]] | None = None,
             units: dict[str, dict[str, str]] | None = None) -> list[dict[str, Any]]:
    """Khối Mọi job: mỗi máy một nhóm, mỗi job một dòng (tên, trạng thái, tông, câu, lượt cuối, lượt tới, bản đang chạy)."""
    now = time.time() if now is None else now
    jobs = load_jobs() if jobs is None else jobs
    reports = read_reports(folder, now)
    units = _systemd_units([job for job in jobs if job["machine"] == "hao"]) if units is None else units
    out = []
    for machine in [name for name in NAMES if any(job["machine"] == name for job in jobs)]:
        report = reports.get(machine)
        mine = [job for job in jobs if job["machine"] == machine]
        needs_report = any(job["kind"] in (*PC_KINDS, "docker") for job in mine)
        live = report if isinstance(report, dict) and now - report["seen"] <= SILENT_AFTER else None   # lượt báo còn mới
        if not needs_report:
            head, tone = "", "ok"
        elif report is None:
            head, tone = "Chưa báo về", "off"
        elif report == BAD:
            head, tone = "Không đọc được file báo", "bad"
        else:
            seen = datetime.fromtimestamp(report["seen"], VN)
            head, tone = (f"Báo lúc {seen:%H:%M}", "ok") if live else (f"Im từ {when(seen)}", "bad")
        rows = []
        for job in mine:
            last = upcoming = None
            code = report["code"].get(job["id"]) if isinstance(report, dict) else None
            if job["kind"].startswith("systemd-"):
                state, row_tone, text, last, upcoming = _systemd_row(job, units, now)
            elif job["kind"] in (*PC_KINDS, "docker") and live is None:
                state, row_tone, text = ("nodata", "off", head)
            elif job["kind"] == "docker" and live is not None:
                state, row_tone, text = _docker_row(job, live)
            elif job["kind"] in PC_KINDS and live is not None:
                entry = live["jobs"].get(job["id"])
                state, row_tone, text = _pc_row(job, entry, now, live["awake_since"])
                last, upcoming = (_iso(entry["last"]), _iso(entry["next"])) if entry else (None, None)
            else:
                state, row_tone, text = "elsewhere", "off", f"Canh nơi khác: {job.get('alert_when') or 'không có tín hiệu ở đây'}"
            rows.append({"id": job["id"], "name": job["name"], "every": job["every"], "state": state, "tone": row_tone, "text": text,
                         "last": last, "next": upcoming, "commit": code["commit"][:7] if code else None,
                         "dirty": code["dirty"] if code else None})
        worst = max((row["tone"] for row in rows), key=("off", "ok", "warn", "bad").index, default="ok")
        out.append({"machine": machine, "name": NAMES[machine], "head": head, "head_tone": tone, "tone": "bad" if tone == "bad" else worst,
                    "jobs": rows})
    return out


def cached(now: float | None = None) -> list[dict[str, Any]]:
    """Cho `/api/v7/machine/now` (trang hỏi 2 giây một lần): máy báo 5 phút một lần, nên đọc lại 30 giây một lần là đủ."""
    now = time.time() if now is None else now
    if _cache["value"] is None or now - _cache["at"] >= CACHE_TTL:
        try:
            _cache.update(at=now, value=machines(now))
        except Exception:  # noqa: BLE001  (khối này hỏng không được làm hỏng cả tab)
            _cache.update(at=now, value=[])
    value = _cache["value"]
    return value if isinstance(value, list) else []


def check(now: float, *, folder: str | Path | None = None, jobs: list[dict[str, Any]] | None = None) -> list[str]:
    """Dòng báo của nhóm máy PC (máy canh). Máy chưa từng báo là chưa cài: im. Chỉ job `alert: may-pc` gửi email theo từng job;
    máy PC im thì báo cho cả máy, trong khung 7–20 giờ."""
    jobs = load_jobs() if jobs is None else jobs
    reports = read_reports(folder, now)
    hour = datetime.fromtimestamp(now, VN).hour
    found = []
    for machine in NAMES:
        mine = [job for job in jobs if job["machine"] == machine and job["kind"] in (*PC_KINDS, "docker")]
        report = reports.get(machine)
        if not mine or report is None:
            continue
        name, daytime = NAMES[machine], machine == "hao" or PC_HOURS[0] <= hour < PC_HOURS[1]
        if report == BAD:
            if daytime:
                found.append(f"Không đọc được file báo job của {name}.")
            continue
        if now - report["seen"] > SILENT_AFTER:
            if machine == "hao":
                found.append(f"Bước báo container trên hao (webdebit-job-report-local) dừng từ {when(datetime.fromtimestamp(report['seen'], VN))}.")
            elif daytime and any(job["status"] == "on" for job in mine):
                found.append(f"{name} im từ {when(datetime.fromtimestamp(report['seen'], VN))}: máy tắt, mất mạng hay task "
                             "Webdebit Job Report dừng; các job trên máy không ai canh.")
            continue
        for job in mine:
            if job["kind"] == "docker":
                state, tone, text = _docker_row(job, report) if job["status"] == "on" else ("off", "off", "")
            else:
                state, tone, text = _pc_row(job, report["jobs"].get(job["id"]), now, report["awake_since"])
            watched = job["alert"] == "may-pc" or state == "unexpected"
            if tone == "bad" and watched and (machine == "hao" or _in_hours(job, hour)):
                ref = f" (task {job['ref']})" if job["kind"] == "win-task" else f" (container {job['ref']})" if job["kind"] == "docker" else ""
                found.append(f"{name}: {job['name']}{ref}: {text.lower()}.")
        hermes = [job for job in mine if job["kind"] == "hermes-cron" and job["status"] == "on" and job["alert"] == "may-pc"]
        if hermes and report["gateway"] is False and any(_in_hours(job, hour) for job in hermes):
            found.append(f"{name}: Hermes gateway không chạy, các job Hermes cron ({', '.join(job['name'] for job in hermes)}) không chạy.")
    return found
