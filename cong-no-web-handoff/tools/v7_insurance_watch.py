"""Máy canh: job giấy bảo hiểm Zalo trên hao còn chạy (BAO-HIEM-ZALO-01 F3, F4; CANH-BAO-01 bổ sung 9/12/2026; specs/v7-bao-hiem-zalo.md).

Kênh bot Zalo (`zalo_bot/kenh/giay.js`) tải giấy và đọc nhóm booking, để `status.json` ở `/srv/v7/zalo-giay` cho `aohanh`; cron nhập
(5 phút) và cron ghi phí (15 phút) chạy dưới `aohanh`, log trong `/home/aohanh`, mà máy canh chạy dưới `v7app` với
`ProtectHome=true`. Nên `insurance_watch_copy.sh` (crontab của `aohanh`, 5 phút) chép `status.json`, `import-last.log`,
`post-last.log` sang `/srv/v7/insurance/watch/` (nhóm `v7app`): giữ giờ sửa, bỏ qua file rỗng, không theo symlink, tối đa 1 MiB, chỉ
chép log khi không lượt nào giữ `job.lock`, rồi chạm `copied`. Mục này chỉ đọc thư mục đó và báo khi:
- bước chép dừng (`copied` cũ quá 20 phút): chỉ câu này, vì các bản chép khác cũ theo;
- kênh bot chưa đọc lại hai nhóm quá 45 phút (kênh ngắt, bị đá, chưa quét QR), lần đọc cuối lỗi, hay lần đọc cuối chưa tới tin đã
  đọc lần trước (`gap`);
- còn giấy PDF kênh bot chưa tải được (`waiting`);
- bước nhập không có kết quả quá 30 phút, dừng giữa chừng, hay còn PDF đọc lỗi (`failed` + `waiting`);
- bước ghi phí không có kết quả quá 45 phút, dừng giữa chừng, hay có giấy ghi lỗi (`failed`).
Thư mục không có là chưa cài: im. Nội dung báo chỉ có giờ, số đếm và trạng thái: không tên hay mã nhóm, không chữ lỗi tự do.
"""

from __future__ import annotations

import datetime as dt
import json
import os
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

VN = ZoneInfo("Asia/Ho_Chi_Minh")
FOLDER = "/srv/v7/insurance/watch"
PREFIX = "Giấy bảo hiểm Zalo: "
COPY_MINUTES = 20       # bước chép 5 phút một lần: lỡ ba lượt liền
VISIT_MINUTES = 45      # kênh đọc lại 15 phút một lần khi đang nối
IMPORT_MINUTES = 30     # cron 5 phút; lượt trùng phút với bước ghi thường mất khóa
POST_MINUTES = 45       # cron 15 phút; một lượt mất khóa sau một lượt nhập dài là bình thường
# Mã lỗi giay.js tự đặt; chữ lạ thì không đưa vào câu báo.
ERRORS = {"zalo_error": "Zalo không trả tin cũ của nhóm", "not_saved": "không ghi được file"}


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
    """Giờ ISO có múi (`new Date().toISOString()` của kênh bot) thành epoch; sai khuôn hay thiếu múi thì None."""
    if not isinstance(value, str):
        return None
    try:
        moment = dt.datetime.fromisoformat(value)
    except ValueError:
        return None
    return moment.timestamp() if moment.tzinfo is not None else None


def check_status(path: Path, now: float) -> list[str]:
    """Lần đọc lại hai nhóm gần nhất của kênh bot (`visit`) và số giấy chưa tải được (`waiting`)."""
    try:
        status = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        status = None
    status = status if isinstance(status, dict) else {}
    visit = status.get("visit")
    visit = visit if isinstance(visit, dict) else {}
    visited = stamp(visit.get("at"))
    if visited is None:
        return [f"{PREFIX}không đọc được trạng thái kênh bot Zalo (status.json)."]
    found = []
    if now - visited > VISIT_MINUTES * 60:
        found.append(f"{PREFIX}kênh bot Zalo chưa đọc lại hai nhóm từ {when(visited)} ({duration(now - visited)}; bình thường 15 phút một "
                     "lần): giấy mới và booking mới chưa về, xem trang Bot Zalo.")
    if error := visit.get("error"):
        label = ERRORS.get(error, "lỗi khác") if isinstance(error, str) else "lỗi khác"
        found.append(f"{PREFIX}lần đọc lại hai nhóm lúc {when(visited)} lỗi: {label}.")
    if visit.get("gap") is True:
        found.append(f"{PREFIX}lần đọc lại hai nhóm lúc {when(visited)} chưa tới tin đã đọc lần trước: có thể sót giấy hay booking.")
    waiting = status.get("waiting")
    if type(waiting) is int and waiting > 0:
        found.append(f"{PREFIX}còn {waiting} giấy PDF kênh bot chưa tải được: giấy đó chưa vào web, kênh thử lại 15 phút một lần.")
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


def check(now: float, *, folder: Path | str | None = None) -> list[str]:
    root = Path(folder or os.getenv("WEBDEBIT_INSURANCE_WATCH_DIR") or FOLDER)
    if not root.is_dir():
        return []
    copied = modified(root / "copied")
    if copied is None or now - copied > COPY_MINUTES * 60:
        since = f"dừng từ {when(copied)}" if copied is not None else "chưa chạy lần nào"
        return [f"{PREFIX}bước chép trạng thái cho máy canh (insurance_watch_copy.sh, crontab của aohanh, 5 phút) {since}: máy canh "
                "không thấy job; bước nhập và bước ghi phí chạy cùng crontab nên có thể cũng đã dừng."]
    return [*check_status(root / "status.json", now), *check_import(root / "import-last.log", now),
            *check_post(root / "post-last.log", now)]
