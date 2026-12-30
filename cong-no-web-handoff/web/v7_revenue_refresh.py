"""Nút ↻ của trang Doanh thu tính lại ngay (DOANH-THU-01 mục 7, specs/doanh-thu-ca-nam.md).

API không tự chạy lượt tính: POST chỉ ghi giờ bấm vào một file tín hiệu, unit `.path` trên `hao` thấy file đổi thì chạy đúng lượt mỗi giờ
(`tools/v7_booking_web_hourly.py`). Lượt tính nào bắt đầu đọc sổ từ lúc bấm trở đi là đã đáp ứng lần bấm đó. Chưa có file tín hiệu là máy
chưa cài: API trả `unavailable`, nút chỉ tải lại số đang có."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

SIGNAL = Path("office") / "doanh-thu.request"   # cạnh `doanh-thu.json`; `office` là thư mục API đã được ghi
RUNNING_LIMIT_SECONDS = 240   # một lượt đo được 37–54 giây; bấm giữa lượt mỗi giờ thì phải chờ thêm một lượt


def seconds(text: Any) -> int | None:
    """Giờ ISO thành giây tròn: `checked_at` của file chỉ ghi tới giây, nên giờ bấm cũng so ở mức giây."""
    try:
        found = datetime.fromisoformat(str(text))
    except ValueError:
        return None
    return int(found.timestamp()) if found.tzinfo else None


def requested_at(signal: Path) -> int | None:
    """Giờ bấm gần nhất. File trống (vừa cài) hay đọc không được là chưa ai bấm."""
    try:
        data = json.loads(signal.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return seconds(data.get("requested_at")) if isinstance(data, dict) else None


def pending(signal: Path, checked_at: str | None) -> bool:
    """Có lần bấm nào sau lúc lượt `checked_at` bắt đầu đọc sổ không."""
    asked, done = requested_at(signal), seconds(checked_at)
    return asked is not None and (done is None or asked > done)


def status(signal: Path, checked_at: str | None, now: datetime) -> dict[str, Any]:
    if not signal.is_file():
        return {"state": "unavailable"}
    if not pending(signal, checked_at):
        return {"state": "idle"}
    return {"state": "running" if now.timestamp() - (requested_at(signal) or 0) <= RUNNING_LIMIT_SECONDS else "failed"}


def request(signal: Path, checked_at: str | None, actor: str, now: datetime) -> dict[str, Any]:
    """Ghi giờ bấm, trừ khi đang có lượt chờ: hai người cùng bấm thì chung một lượt."""
    current = status(signal, checked_at, now)
    if current["state"] in ("unavailable", "running"):
        return current
    # Ghi thẳng, không đổi tên file, để unit `.path` thấy file đóng sau khi ghi.
    with signal.open("w", encoding="utf-8") as stream:
        json.dump({"requested_at": now.astimezone(UTC).isoformat(timespec="seconds"), "actor": actor}, stream, ensure_ascii=False)
    return status(signal, checked_at, now)
