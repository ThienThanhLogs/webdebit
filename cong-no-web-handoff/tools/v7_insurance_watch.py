"""Máy canh: job giấy bảo hiểm Zalo trên hao còn chạy (BAO-HIEM-ZALO-01 F3; CANH-BAO-01 bổ sung 9/12/2026; specs/v7-bao-hiem-zalo.md).

Job (extension Chromium trong container `webdebit-zalo-web`, cron nhập 5 phút, cron ghi phí 15 phút) chạy dưới `aohanh` và để file
trong `/home/aohanh`, mà máy canh chạy dưới `v7app` với `ProtectHome=true`. Nên `insurance_watch_copy.sh` (crontab của `aohanh`,
5 phút) chép `status.json`, `import-last.log`, `post-last.log` sang `/srv/v7/insurance/watch/` (nhóm `v7app`): giữ giờ sửa, bỏ qua
file rỗng, không theo symlink, tối đa 1 MiB, chỉ chép log khi không lượt nào giữ `job.lock`, rồi chạm `copied`. Mục này chỉ đọc
thư mục đó và báo khi:
- bước chép dừng (`copied` cũ quá 20 phút): chỉ câu này, vì các bản chép khác cũ theo;
- extension chưa mở được nhóm bảo hiểm liên tục quá 30 phút (bộ tải đứng, `heading` false);
- bộ đọc nhóm booking không ghé quá 45 phút, lần ghé cuối lỗi, hay cuộn hết mức mà chưa gặp tin đã đọc (`gap`);
- Chromium không cho tự tải nhiều file (`autoDownloads` khác `allow`);
- bước nhập không có kết quả quá 30 phút, dừng giữa chừng, hay còn PDF đọc lỗi (`failed` + `waiting`);
- bước ghi phí không có kết quả quá 45 phút, dừng giữa chừng, hay có giấy ghi lỗi (`failed`).
`status.json` chỉ ghi khi đổi, và trang đang gõ tìm lại thì vẫn ghi đều, nên "chưa mở" cần mốc giữa các lượt: `bao-hiem-zalo.json`
trong `$STATE_DIRECTORY`, ghi như mốc ổ cứng; `save_state=False` (--dry-run) không ghi. Thư mục không có là chưa cài: im. Nội dung
báo chỉ có giờ, số đếm và trạng thái: không tên hay id nhóm, không chữ lỗi tự do.
"""

from __future__ import annotations

import datetime as dt
import json
import os
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from v7_smart_watch import load, save

VN = ZoneInfo("Asia/Ho_Chi_Minh")
FOLDER = "/srv/v7/insurance/watch"
STATE_FILE = "bao-hiem-zalo.json"
PREFIX = "Giấy bảo hiểm Zalo: "
COPY_MINUTES = 20       # bước chép 5 phút một lần: lỡ ba lượt liền
CLOSED_MINUTES = 30     # sau khi khởi động lại container, nhóm mở lại trong khoảng một phút
CARRY_MINUTES = 40      # mốc "chưa mở" chỉ nối từ lượt trước cách không quá chừng này (máy canh 15 phút một lần)
BOOKING_MINUTES = 45    # ghé 15 phút một lần, cộng 60 giây chờ nhóm bảo hiểm mở ổn định
IMPORT_MINUTES = 30     # cron 5 phút; lượt trùng phút với bước ghi thường mất khóa
POST_MINUTES = 45       # cron 15 phút; một lượt mất khóa sau một lượt nhập dài là bình thường
# Chữ lỗi của lần ghé booking-reader.js tự đặt; lỗi khác của trình duyệt có thể mang selector hay tên nhóm nên không đưa vào câu báo.
ERRORS = {"booking group not opened": "không mở được nhóm booking", "not stored": "native host không lưu được tin"}
SETTINGS = {"": "trống", "block": "chặn", "ask": "hỏi người bấm"}
OPEN_COUNTS = ("rows", "selected", "mine", "titled")
OPEN_FLAGS = ("bound", "box", "typed")


def when(moment: float) -> str:
    return f"{dt.datetime.fromtimestamp(moment, VN):%H:%M ngày %d/%m}"


def duration(seconds: float) -> str:
    minutes = int(seconds // 60)
    return f"{minutes // 60} giờ {minutes % 60} phút" if minutes >= 60 else f"{minutes} phút"


def modified(path: Path) -> float | None:
    try:
        return path.stat().st_mtime
    except OSError:
        return None


def stamp(value: Any) -> float | None:
    """Giờ ISO có múi (`new Date().toISOString()` của extension) thành epoch; sai khuôn hay thiếu múi thì None."""
    if not isinstance(value, str):
        return None
    try:
        moment = dt.datetime.fromisoformat(value)
    except ValueError:
        return None
    return moment.timestamp() if moment.tzinfo is not None else None


def page_text(value: Any) -> str:
    """Trang đang ở đâu so với nhóm bảo hiểm: khóa `open` của extension, chỉ số đếm và có/không."""
    if not isinstance(value, dict) or any(type(value.get(key)) is not int for key in OPEN_COUNTS) \
            or any(type(value.get(key)) is not bool for key in OPEN_FLAGS):
        return "không rõ"
    return (f"{value['rows']} dòng hội thoại, {value['selected']} đang chọn, {value['mine']} của nhóm, {value['titled']} mang tên "
            f"nhóm, {'có' if value['bound'] else 'không có'} dòng đúng id, {'có' if value['box'] else 'không có'} ô tìm, ô tìm "
            f"{'đang giữ' if value['typed'] else 'không giữ'} tên nhóm")


def closed_since(written: float, visited: float | None, mark: dict[str, Any], now: float) -> float:
    """Từ lúc nào nhóm bảo hiểm chưa mở, khi lượt này thấy `heading` false. File chỉ ghi khi đổi, nên ít nhất từ giờ sửa file; lượt
    trước cũng thấy false (cách không quá CARRY_MINUTES) và từ mốc đó chưa có lần ghé booking nào (chỉ ghé khi nhóm đang mở) thì
    từ mốc cũ."""
    since, seen = mark.get("closed_since"), mark.get("seen_at")
    if isinstance(since, (int, float)) and isinstance(seen, (int, float)) and 0 <= now - seen <= CARRY_MINUTES * 60 \
            and (visited is None or visited <= since):
        return min(since, written)
    return written


def check_status(path: Path, now: float, state_path: Path | None, save_state: bool) -> list[str]:
    try:
        status = json.loads(path.read_text(encoding="utf-8"))
        written = path.stat().st_mtime
    except (OSError, ValueError):
        status, written = None, now
    if not isinstance(status, dict) or not isinstance(status.get("heading"), bool):
        return [f"{PREFIX}không đọc được trạng thái extension (status.json)."]
    booking = status.get("booking") if isinstance(status.get("booking"), dict) else None
    visited = stamp(booking.get("at")) if booking is not None else None
    mark = load(state_path)
    since = None if status["heading"] else closed_since(written, visited, mark, now)
    new_mark = {} if since is None else {"closed_since": since, "seen_at": now}
    if save_state and state_path is not None and new_mark != mark:
        save(state_path, new_mark)
    found = []
    closed = since is not None and now - since > CLOSED_MINUTES * 60
    if since is not None and closed:
        found.append(f"{PREFIX}extension chưa mở được nhóm bảo hiểm từ {when(since)} ({duration(now - since)}): không tải giấy mới, "
                     f"không ghé nhóm booking. Trang: {page_text(status.get('open'))}.")
    if booking is not None:
        found += check_visit(booking, visited, now, closed)
    setting = status.get("autoDownloads")
    if setting != "allow":
        label = SETTINGS.get(setting, "lỗi" if setting.startswith("error") else "giá trị lạ") if isinstance(setting, str) else "trống"
        found.append(f"{PREFIX}Chromium không cho extension tự tải nhiều file (đang là: {label}): mỗi lần nạp trang chỉ tải được một giấy.")
    return found


def check_visit(booking: dict[str, Any], visited: float | None, now: float, closed: bool) -> list[str]:
    """Lần ghé nhóm booking gần nhất (`booking` của status.json). `closed`: đã báo nhóm bảo hiểm chưa mở, câu đó nói luôn bộ đọc."""
    found = []
    if visited is None:
        found.append(f"{PREFIX}không đọc được giờ lần ghé nhóm booking (status.json).")
    elif now - visited > BOOKING_MINUTES * 60 and not closed:
        found.append(f"{PREFIX}bộ đọc nhóm booking không ghé từ {when(visited)} ({duration(now - visited)}; bình thường 15 phút một "
                     "lần): booking mới không về hao, trang Zalo Web hay container có thể đã đứng.")
    at = f" lúc {when(visited)}" if visited is not None else ""
    error = booking.get("error")
    if error:
        label = ERRORS.get(error, "lỗi khác, xem status.json trên hao") if isinstance(error, str) else "lỗi khác, xem status.json trên hao"
        found.append(f"{PREFIX}lần ghé nhóm booking{at} lỗi: {label}.")
    if booking.get("gap") is True:
        steps = booking.get("steps")
        count = f" ({steps} lần cuộn)" if type(steps) is int else ""
        found.append(f"{PREFIX}lần ghé nhóm booking{at} cuộn hết mức{count} mà chưa gặp tin đã đọc lần trước: có thể sót tin booking.")
    return found


def last_counts(path: Path, keys: tuple[str, ...]) -> dict[str, int] | None:
    """Số đếm ở dòng cuối của bản chép log (trước đó có thể có dòng `failed <băm> <lớp lỗi>` của stderr). None khi dòng cuối không
    phải object số đếm có đủ `keys`: lượt dừng giữa chừng (traceback, lỗi psql)."""
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").strip().splitlines()
        data = json.loads(lines[-1]) if lines else None
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or any(type(data.get(key)) is not int for key in keys):
        return None
    return data


def read_log(path: Path, now: float, *, step: str, cadence: str, limit: int, keys: tuple[str, ...]) -> tuple[list[str], float, dict[str, int]]:
    """(câu báo, giờ của lượt, số đếm) của bản chép một log. Có câu báo (bản chép thiếu, cũ hay không ra số đếm) thì phần riêng của
    từng bước bỏ qua số đếm."""
    written = modified(path)
    if written is None:
        return [f"{PREFIX}{step} ({cadence}) chưa có kết quả nào."], 0.0, {}
    if now - written > limit * 60:
        return [f"{PREFIX}{step} ({cadence}) không có kết quả mới từ {when(written)} ({duration(now - written)})."], written, {}
    counts = last_counts(path, keys)
    if counts is None:
        return [f"{PREFIX}{step} lượt {when(written)} dừng giữa chừng, không ra số đếm: xem {path.name} trên hao."], written, {}
    return [], written, counts


def check_import(path: Path, now: float) -> list[str]:
    found, written, counts = read_log(path, now, step="bước nhập", cadence="cron 5 phút", limit=IMPORT_MINUTES, keys=("failed", "waiting"))
    bad = counts.get("failed", 0) + counts.get("waiting", 0)
    if found or not bad:
        return found
    return [f"{PREFIX}bước nhập lượt {when(written)} còn {bad} giấy PDF đọc lỗi ({counts['failed']} lỗi ở lượt này, "
            f"{counts['waiting']} chờ đọc lại): giấy đó chưa vào web."]


def check_post(path: Path, now: float) -> list[str]:
    found, written, counts = read_log(path, now, step="bước ghi phí", cadence="cron 15 phút", limit=POST_MINUTES, keys=("failed",))
    if found or not counts.get("failed"):
        return found
    return [f"{PREFIX}bước ghi phí lượt {when(written)} có {counts['failed']} giấy ghi lỗi (đã quay lại, lượt sau ghi lại): xem "
            "post-last.log trên hao."]


def check(now: float, *, folder: Path | str | None = None, state_dir: Path | str | None = None, save_state: bool = True) -> list[str]:
    root = Path(folder or os.getenv("WEBDEBIT_INSURANCE_WATCH_DIR") or FOLDER)
    if not root.is_dir():
        return []
    copied = modified(root / "copied")
    if copied is None or now - copied > COPY_MINUTES * 60:
        since = f"dừng từ {when(copied)}" if copied is not None else "chưa chạy lần nào"
        return [f"{PREFIX}bước chép trạng thái cho máy canh (insurance_watch_copy.sh, crontab của aohanh, 5 phút) {since}: máy canh "
                "không thấy job; bước nhập và bước ghi phí chạy cùng crontab nên có thể cũng đã dừng."]
    state_path = Path(state_dir) / STATE_FILE if state_dir else None
    return [*check_status(root / "status.json", now, state_path, save_state), *check_import(root / "import-last.log", now),
            *check_post(root / "post-last.log", now)]
