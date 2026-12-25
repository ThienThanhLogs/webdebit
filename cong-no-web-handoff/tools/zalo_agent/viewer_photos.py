"""Lượt gắn ảnh của Zalo audit viewer, phần `photos` của nhịp tim (CANH-BAO-01, bổ sung 25/12/2026).

Từ 3/12 tới 25/12/2026 mọi lượt gắn ảnh đều lỗi mà không ai biết: viewer chỉ ghi lỗi vào `media-worker.json` của nó. Agent đọc file đó
(không ghi gì vào thư mục live-sync), rút ra mã và số đếm; ngưỡng báo nằm ở `v7_watchdog.check_zalo_photos` trên hao.

Trạng thái chỉ hết lỗi khi có một lượt xong. Viewer chạy lại thì đếm `failures` từ 0, file có lúc thiếu hay hỏng: nếu tin ngay con số
mới thì người dùng nhận email "đã ổn" rồi lại email lỗi. Mốc của lượt trước nằm trong `status.json`, như `error_since`.
"""
from __future__ import annotations

import re
from datetime import datetime

from .cursor import now_iso
from .status import error_since

FILE = "media-worker.json"
SEEN_GAP = 15 * 60   # giây: hai nhịp cách nhau quá chừng này là máy tắt, ngủ hay agent dừng: đoạn đó không tính vào thời gian chờ
# Câu lỗi cố định trong mã viewer (media_sync.py): đổi thẳng thành mã. Câu khác có thể mang đường dẫn hay tên file (lỗi của Windows), nên
# chỉ lấy tên lớp lỗi.
FIXED_TEXTS = frozenset({
    "new media file rejected", "new media file absent", "new image cache mapping absent", "media path outside root", "media source changed",
    "media signature changed", "duplicate media ID", "Media.db integrity check failed", "Media.db backup integrity check failed",
    "Media.db backup hash changed"})


def error_code(text: object) -> str:
    """Mã `[a-z_]{1,40}` từ `error` của viewer, dạng `TênLớp: câu lỗi`."""
    kind, _, detail = text.partition(": ") if isinstance(text, str) else ("", "", "")
    if detail in FIXED_TEXTS:
        return re.sub(r"[^a-z]+", "_", detail.lower())
    return kind.lower() if re.fullmatch(r"[A-Za-z]{1,40}", kind) else "unexpected"


def _whole(value: object) -> int:
    return value if isinstance(value, int) and not isinstance(value, bool) and value > 0 else 0


def _ended_at(worker: dict) -> str | None:
    stamp = _whole(worker.get("finished_epoch_ms"))
    try:
        return now_iso(stamp / 1000) if stamp else None
    except (OverflowError, OSError, ValueError):
        return None


def _watched(previous: dict, now: float) -> int:
    """Số giây từ nhịp tim trước, 0 khi không có nhịp trước hoặc cách quá `SEEN_GAP`."""
    try:
        gap = int(now) - int(datetime.fromisoformat(previous["at"]).timestamp())
    except (KeyError, TypeError, ValueError):
        return 0
    return gap if 0 <= gap <= SEEN_GAP else 0


def track(worker: object, previous: dict | None, now: float, attached: bool) -> dict:
    """`worker`: nội dung `media-worker.json` (None khi thiếu hay hỏng). `previous`: `status.json` nhịp trước.

    `failures`: số lượt lỗi liền kể từ lượt xong gần nhất. `waited_seconds`: số giây máy chạy với Zalo đang nối mà chưa có lượt nào xong
    thêm; PC tắt hay Zalo chưa mở thì đứng yên. Lượt không có gì để làm (viewer không ghi file) chỉ kéo dài khi cả ngày không có tin mới."""
    worker, previous = worker if isinstance(worker, dict) else {}, previous or {}
    before = previous.get("photos")
    before = before if isinstance(before, dict) else {}
    failures, error, last_ok = _whole(before.get("failures")), before.get("error"), before.get("last_ok_at")
    waited = _whole(before.get("waited_seconds")) + (_watched(previous, now) if attached else 0)
    if worker.get("status") == "ok":
        ended = _ended_at(worker)
        failures, error, waited = 0, None, waited if ended == last_ok else 0
        last_ok = ended
    elif worker.get("status") == "error":
        failures, error = max(failures, _whole(worker.get("failures")), 1), error_code(worker.get("error"))
    return {"failures": failures, "error": error, "error_since": error_since(before, error, now), "last_ok_at": last_ok, "waited_seconds": waited}
