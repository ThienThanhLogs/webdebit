"""Máy canh: lưu WAL liên tục ra ngoài máy còn chạy (WAL-PITR-01, ĐỀ XUẤT; CANH-BAO-01; specs/v7-canh-bao.md).

Khi bật lưu WAL (pgBackRest, archive_mode=on), PostgreSQL đẩy từng đoạn WAL ra kho ngoài máy và một timer chụp bản nền. Máy canh chạy
dưới `v7app`, không đọc được cấu hình pgBackRest (có khóa kho và mật khẩu mã hóa) hay `pg_wal`; nên timer `webdebit-wal-status`
(script shell `/usr/local/sbin/webdebit-wal-status`, chạy dưới `postgres`, không chạy mã của release) mỗi 15 phút ghi
`/var/lib/webdebit-wal/archiver.json` (một dòng `pg_stat_archiver` + đoạn WAL hiện tại) và `info.json` (`pgbackrest info
--output=json`, không chứa khóa). Mục này chỉ đọc hai file đó. Thư mục không có hay trống là chưa cài: im.

Báo khi:
- `archive_mode` không phải `on` (đã cài mà bị tắt);
- lần đẩy lỗi mới hơn lần đẩy được, và lần đẩy được cuối đã quá 30 phút (lỗi lẻ do mạng tự lành không báo);
- đoạn WAL hiện tại đi trước đoạn đã đẩy cuối từ 8 đoạn (128 MB) trở lên: kho chậm hoặc kẹt, `pg_wal` đang phình trên ổ của `hao`;
- một kho báo trạng thái khác `ok`; bản nền mới nhất của một kho đã quá 26 giờ, có trang lỗi checksum, hoặc kho chưa có bản nền nào;
- file trạng thái cũ quá 1 giờ (timer dừng, hay `pgbackrest info` không tới được kho) hoặc không đọc được.
Nội dung báo chỉ có giờ, tên đoạn WAL, số đoạn, loại bản nền.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

VN = ZoneInfo("Asia/Ho_Chi_Minh")
FOLDER = "/var/lib/webdebit-wal"
STALE_SECONDS = 3600      # timer 15 phút: lỡ bốn lượt mới báo
FAILING_SECONDS = 1800    # pgBackRest/PostgreSQL thử lại mỗi phút; quá 30 phút không đẩy được là thật
BACKLOG_SEGMENTS = 8      # 8 × 16 MB chưa đẩy
BACKUP_HOURS = 26         # bản nền diff hằng ngày, full hằng tuần
WAL_NAME = re.compile(r"([0-9A-F]{8})([0-9A-F]{8})([0-9A-F]{8})\Z")
SEGMENTS_PER_LOG = 0x100  # 4 GiB / 16 MB, wal_segment_size mặc định (hao, ảnh Ubuntu)


def when(moment: dt.datetime) -> str:
    return f"{moment.astimezone(VN):%H:%M ngày %d/%m}"


def stamp(value: Any) -> dt.datetime | None:
    """Giờ có múi giờ từ chuỗi ISO (`json_build_object` in `2026-12-08T22:00:00.1+07:00`); khác thì None."""
    if not isinstance(value, str):
        return None
    try:
        moment = dt.datetime.fromisoformat(value)
    except ValueError:
        return None
    return moment if moment.tzinfo is not None else None


def segment(name: Any) -> tuple[int, int] | None:
    """(timeline, số thứ tự đoạn) của tên file WAL; không phải tên WAL thì None."""
    match = WAL_NAME.fullmatch(name) if isinstance(name, str) else None
    if not match:
        return None
    return int(match[1], 16), int(match[2], 16) * SEGMENTS_PER_LOG + int(match[3], 16)


def read(path: Path) -> Any:
    if path.stat().st_size > 1_000_000:
        raise ValueError("too large")
    return json.loads(path.read_text(encoding="utf-8"))


def part(item: dict, key: str) -> dict:
    """Mục con kiểu dict của một dict JSON; thiếu hay sai kiểu thì dict rỗng."""
    value = item.get(key)
    return value if isinstance(value, dict) else {}


def check_archiver(data: Any, now: float) -> list[str]:
    at = stamp(data.get("at")) if isinstance(data, dict) else None
    if at is None:
        return ["Không đọc được trạng thái lưu WAL (archiver.json)."]
    if now - at.timestamp() > STALE_SECONDS:
        return [f"Trạng thái lưu WAL không được đọc lại từ {when(at)}: xem timer webdebit-wal-status."]
    if data.get("archive_mode") != "on":
        return ["Lưu WAL đang tắt (archive_mode khác on): bản nền và WAL không còn ra ngoài máy."]
    found = []
    archived, failed = stamp(data.get("last_archived_time")), stamp(data.get("last_failed_time"))
    if failed is not None and (archived is None or failed > archived) and \
            (archived is None or now - archived.timestamp() > FAILING_SECONDS):
        last = f"lần đẩy được cuối {when(archived)}" if archived else "chưa đẩy được đoạn nào"
        found.append(f"Lưu WAL ra ngoài máy đang lỗi ({last}; lỗi gần nhất {when(failed)}, đoạn {data.get('last_failed_wal')}): "
                     "xem journal của PostgreSQL và log pgBackRest.")
    current, done = segment(data.get("current_wal")), segment(data.get("last_archived_wal"))
    if current is not None and done is not None and current[0] == done[0]:
        behind = current[1] - done[1]
        if behind >= BACKLOG_SEGMENTS:
            found.append(f"Lưu WAL chậm: {behind} đoạn (khoảng {behind * 16} MB) chưa ra ngoài máy, pg_wal đang phình trên ổ của hao.")
    return found


def brief(message: Any) -> str:
    """Dòng đầu của thông báo pgBackRest, chỉ ký tự in được, tối đa 120: mật khẩu sai làm thông báo kèm byte rác đã giải mã hỏng."""
    lines = str(message).splitlines() if message else []
    first = lines[0] if lines else "?"
    first = "".join(char if char.isprintable() else "?" for char in first)
    return first if len(first) <= 120 else first[:117] + "..."


def repo_name(key: Any) -> str:
    return f"kho {key}" if isinstance(key, int) and not isinstance(key, bool) else "kho ?"


def check_info(data: Any, now: float) -> list[str]:
    """Từng kho (`repo`) của từng stanza: trạng thái, và bản nền mới nhất của kho đó (bản nền ghi `database.repo-key`)."""
    stanzas = data if isinstance(data, list) else None
    if not stanzas or not all(isinstance(item, dict) for item in stanzas):
        return ["Không đọc được trạng thái kho bản nền (info.json)."]
    found = []
    for stanza in stanzas:
        raw_name = stanza.get("name")
        name = raw_name if isinstance(raw_name, str) else "?"
        repos = [item for item in stanza.get("repo") or [] if isinstance(item, dict)]
        status = part(stanza, "status")
        if not repos:
            found.append(f"Kho bản nền {name} báo: {brief(status.get('message'))}. Chạy `pgbackrest --stanza={name} check` trên hao.")
            continue
        backups = [item for item in stanza.get("backup") or [] if isinstance(item, dict)]
        for repo in repos:
            key, state = repo.get("key"), part(repo, "status")
            if state.get("code") != 0:
                found.append(f"Kho bản nền {name}, {repo_name(key)} báo: {brief(state.get('message'))}. "
                             f"Chạy `pgbackrest --stanza={name} --repo={key} check` trên hao.")
                continue
            mine = [item for item in backups if (item.get("database") or {}).get("repo-key") == key]
            ends = [(item.get("timestamp") or {}).get("stop") for item in mine]
            ends = [value for value in ends if isinstance(value, int) and not isinstance(value, bool)]
            if not ends:
                found.append(f"Kho bản nền {name}, {repo_name(key)} chưa có bản nền nào.")
                continue
            newest = max(mine, key=lambda item: (item.get("timestamp") or {}).get("stop") or 0)
            if now - max(ends) > BACKUP_HOURS * 3600:
                found.append(f"Bản nền mới nhất của {repo_name(key)} ({name}) từ {when(dt.datetime.fromtimestamp(max(ends), VN))}, "
                             f"quá {BACKUP_HOURS} giờ: xem timer webdebit-pgbackrest-full và webdebit-pgbackrest-diff.")
            if newest.get("error") is True:
                found.append(f"Bản nền mới nhất của {repo_name(key)} ({name}) có trang dữ liệu lỗi checksum: chạy "
                             f"`pgbackrest --stanza={name} --repo={key} verify` và xem log pgBackRest.")
    return found


def check(now: float, *, folder: str | Path | None = None) -> list[str]:
    root = Path(folder or os.getenv("WEBDEBIT_WAL_STATUS_DIR") or FOLDER)
    archiver, info = root / "archiver.json", root / "info.json"
    if not archiver.exists() and not info.exists():
        return []
    found = []
    for path, judge in ((archiver, check_archiver), (info, check_info)):
        try:
            data = read(path)
            changed = path.stat().st_mtime
        except (OSError, ValueError):
            found.append(f"Không đọc được trạng thái lưu WAL ({path.name}).")
            continue
        if path is info and now - changed > STALE_SECONDS:   # `pgbackrest info` lỗi (kho ngoài máy không tới được) thì file cũ giữ nguyên
            found.append(f"Trạng thái kho bản nền không được đọc lại từ {when(dt.datetime.fromtimestamp(changed, VN))}: "
                         "xem timer webdebit-wal-status (kho ngoài máy có thể không tới được).")
            continue
        found.extend(judge(data, now))
    return found
