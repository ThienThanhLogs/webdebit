"""Danh sách job chung trên mọi máy (JOB-01, specs/van-hanh-danh-sach-job.md phần 1).

Nguồn duy nhất là `web/v7_jobs.json`. Bảng "Máy và việc" trong `docs/van-hanh.md` sinh từ file đó, giữa hai dòng đánh dấu;
tab Máy chạy (`web/v7_machine.py`) đọc các mục `tab: true`; khối Mọi job và nhóm máy PC của máy canh (`web/v7_job_status.py`)
đọc mọi mục. Không đọc máy nào, không ghi gì ngoài `van-hanh.md` khi gọi `render`.

    python tools/v7_jobs.py render    viết lại bảng trong docs/van-hanh.md
    python tools/v7_jobs.py verify    kiểm khuôn file và bảng đúng bản sinh (test_v7_jobs chạy cái này trong npm run check)
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
JOBS_FILE = REPO / "cong-no-web-handoff" / "web" / "v7_jobs.json"
DOC_FILE = REPO / "docs" / "van-hanh.md"
BEGIN, END = "<!-- v7_jobs: bảng sinh từ web/v7_jobs.json, sửa ở đó rồi chạy tools/v7_jobs.py render -->", "<!-- v7_jobs: hết bảng -->"

MACHINES = {"hao": "`hao`", "msi": "PC `msi`", "anhhao": "PC `anhhao`", "github": "GitHub", "google": "Google"}
KINDS = ("systemd-timer", "systemd-service", "systemd-socket", "in-api", "cron", "docker", "win-task", "hermes-cron", "external")
ALERTS = {"tien": "tiền", "luoi-an-toan": "lưới an toàn", "sao-luu": "sao lưu", "zalo": "Zalo", "nhip-song": "**nhịp sống**",
          "may-pc": "máy PC và container", "wechat": "WeChat", "rieng": "check riêng", "github": "email GitHub", "khong": "không ai"}
STATUSES = {"on": "chạy", "paused": "tạm dừng", "off": "tắt", "retired": "nghỉ"}
PINS = ("deploy-hao", "thu-muc-sha", "ghim-tay", "khong")
ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")
HOURS = re.compile(r"^([01]?\d|2[0-3])-([01]?\d|2[0-4])$")
# Repo công khai: danh sách chỉ có tên máy, tên task, đường thư mục. Chặn IP, URL, khóa lỡ chép vào.
FORBIDDEN = re.compile(r"\b\d{1,3}(?:\.\d{1,3}){3}\b|https?://|hc-ping|BEGIN [A-Z ]*KEY|token=", re.IGNORECASE)
TEXT = ("name", "does", "every", "stop")
OPTIONAL_TEXT = ("note", "alert_when", "reason")
KEYS = {"id", "name", "does", "machine", "kind", "ref", "every", "late_after", "hours", "writes_money", "alert", "alert_when",
        "stop", "code", "status", "reason", "note", "tab", "always_on"}


def load(path: Path = JOBS_FILE) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    jobs = data.get("jobs") if isinstance(data, dict) else None
    if not isinstance(jobs, list):
        raise ValueError("v7_jobs.json phải có khóa jobs là một danh sách")
    return jobs


def problems(jobs: list[dict[str, Any]]) -> list[str]:
    """Mọi lỗi khuôn, mỗi lỗi một câu có mã job. Rỗng là đạt."""
    out: list[str] = []
    seen: set[str] = set()
    for index, job in enumerate(jobs):
        if not isinstance(job, dict):
            out.append(f"mục {index}: không phải object")
            continue
        key = str(job.get("id", f"mục {index}"))
        say = out.append
        if not ID.match(str(job.get("id", ""))):
            say(f"{key}: id phải chữ thường, số, gạch ngang")
        if key in seen:
            say(f"{key}: id trùng")
        seen.add(key)
        for extra in sorted(set(job) - KEYS):
            say(f"{key}: khóa lạ {extra}")
        for field in TEXT + ("ref",):
            if not isinstance(job.get(field), str) or not job[field].strip():
                say(f"{key}: thiếu {field}")
        for field in OPTIONAL_TEXT:
            if field in job and (not isinstance(job[field], str) or not job[field].strip()):
                say(f"{key}: {field} phải là chữ")
        for field, value in job.items():
            if isinstance(value, str) and ("|" in value or "\n" in value):
                say(f"{key}: {field} có ký tự | hoặc xuống dòng (vỡ bảng)")
        if FORBIDDEN.search(json.dumps(job, ensure_ascii=False)):
            say(f"{key}: có IP, URL hay khóa; repo công khai, để ngoài repo")
        if job.get("machine") not in MACHINES:
            say(f"{key}: machine phải là một trong {', '.join(MACHINES)}")
        if job.get("kind") not in KINDS:
            say(f"{key}: kind phải là một trong {', '.join(KINDS)}")
        elif job["kind"].startswith("systemd-") and re.search(r"\.(timer|service|socket)$", str(job.get("ref", ""))):
            say(f"{key}: ref không kèm đuôi .timer/.service/.socket, tab Máy chạy tự thêm theo kind")
        if job.get("alert") not in ALERTS:
            say(f"{key}: alert phải là một trong {', '.join(ALERTS)}")
        if job.get("status") not in STATUSES:
            say(f"{key}: status phải là một trong {', '.join(STATUSES)}")
        elif job["status"] != "on" and "reason" not in job:
            say(f"{key}: status {job['status']} phải kèm reason")
        if not isinstance(job.get("writes_money"), bool):
            say(f"{key}: writes_money phải là true/false")
        late = job.get("late_after")
        if late is not None and (not isinstance(late, int) or isinstance(late, bool) or late <= 0):
            say(f"{key}: late_after là số giây dương hoặc null")
        if "hours" in job and not HOURS.match(str(job["hours"])):
            say(f"{key}: hours dạng 7-20")
        code = job.get("code")
        if code is not None and not (isinstance(code, dict) and set(code) <= {"repo", "path", "pin"} and isinstance(code.get("repo"), str)
                                     and isinstance(code.get("path"), str) and code.get("pin") in PINS):
            say(f"{key}: code là {{repo, path, pin}} với pin trong {', '.join(PINS)}")
        if "always_on" in job and (job["always_on"] is not True or job.get("kind") != "win-task"):
            say(f"{key}: always_on chỉ nhận true, cho task Windows chạy suốt (máy canh báo khi task không chạy)")
        if job.get("tab") is not None:
            if job.get("tab") is not True:
                say(f"{key}: tab chỉ nhận true")
            elif job.get("machine") != "hao" or job.get("kind") != "systemd-timer" or not late:
                say(f"{key}: tab Máy chạy chỉ đọc timer systemd trên hao có late_after")
    return out


def _cell(job: dict[str, Any]) -> list[str]:
    what = f"{job['name']} (`{job['ref']}`): {job['does']}" + (f". {job['note']}" if "note" in job else "")
    where = f"{MACHINES[job['machine']]}, {job['every']}"
    alert = ALERTS[job["alert"]] + (f": {job['alert_when']}" if "alert_when" in job else "")
    status = STATUSES[job["status"]] + (f": {job['reason']}" if "reason" in job else "")
    return [what, where, "**có**" if job["writes_money"] else "không", alert, job["stop"], status]


def render_table(jobs: list[dict[str, Any]]) -> str:
    order = list(MACHINES)
    rows = sorted(jobs, key=lambda job: order.index(job["machine"]))   # sort ổn định: trong một máy giữ thứ tự của file
    lines = ["| Việc | Ở đâu, nhịp | Ghi tiền? | Ai biết khi nó dừng (check healthchecks.io) | Dừng bằng | Trạng thái |",
             "| --- | --- | --- | --- | --- | --- |"]
    lines += ["| " + " | ".join(_cell(job)) + " |" for job in rows]
    return "\n".join(lines)


def render_doc(doc: str, jobs: list[dict[str, Any]]) -> str:
    start, end = doc.find(BEGIN), doc.find(END)
    if start < 0 or end < start:
        raise ValueError(f"{DOC_FILE.name} thiếu hai dòng đánh dấu bảng job")
    return doc[: start + len(BEGIN)] + "\n" + render_table(jobs) + "\n" + doc[end:]


def verify(jobs_path: Path = JOBS_FILE, doc_path: Path = DOC_FILE) -> list[str]:
    try:
        jobs = load(jobs_path)
    except (OSError, ValueError) as error:
        return [f"không đọc được {jobs_path.name}: {error}"]
    found = problems(jobs)
    if found:
        return found
    doc = doc_path.read_text(encoding="utf-8")
    try:
        same = render_doc(doc, jobs) == doc
    except ValueError as error:
        return [str(error)]
    return [] if same else [f"bảng trong {doc_path.name} lệch web/v7_jobs.json: chạy `python cong-no-web-handoff/tools/v7_jobs.py render`"]


def main(argv: list[str]) -> int:
    for stream in (sys.stdout, sys.stderr):   # console Windows mặc định cp1252, chữ Việt làm lệnh vỡ
        getattr(stream, "reconfigure", lambda **_: None)(encoding="utf-8")
    if argv[1:] == ["render"]:
        jobs = load()
        found = problems(jobs)
        if found:
            print("\n".join(found), file=sys.stderr)
            return 1
        doc = DOC_FILE.read_text(encoding="utf-8")
        DOC_FILE.write_text(render_doc(doc, jobs), encoding="utf-8", newline="\n")
        print(f"đã viết lại bảng {len(jobs)} job trong {DOC_FILE.name}")
        return 0
    if argv[1:] == ["verify"]:
        found = verify()
        print("\n".join(found) if found else "danh sách job đạt", file=sys.stderr if found else sys.stdout)
        return 1 if found else 0
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
