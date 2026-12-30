"""Nút ↻ của trang Doanh thu tính lại ngay (DOANH-THU-01 mục 7, specs/doanh-thu-ca-nam.md).

API không tự chạy lượt tính: POST chỉ ghi giờ bấm vào một file tín hiệu, unit `.path` trên `hao` thấy file đổi thì chạy đúng lượt mỗi giờ
(`tools/v7_booking_web_hourly.py`). Lượt tính nào bắt đầu đọc sổ từ lúc bấm trở đi là đã đáp ứng lần bấm đó. Chưa có file tín hiệu là máy
chưa cài: API trả `unavailable`, nút chỉ tải lại số đang có.

Mọi lần bấm đều được ghi, kể cả khi đang tính: người bấm có thể vừa nhập giá sau lúc lượt đang chạy đọc sổ đó."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

SIGNAL = Path("office") / "doanh-thu.request"   # cạnh `doanh-thu.json`; `office` là thư mục API đã được ghi
RUNNING_LIMIT_SECONDS = 240   # một lượt đo được 37–54 giây; bấm giữa lượt đang chạy thì phải chờ thêm một lượt


def stamp(text: Any) -> float | None:
    """Giờ ISO có múi giờ thành số giây; sai dạng thì None."""
    try:
        found = datetime.fromisoformat(str(text))
    except ValueError:
        return None
    return found.timestamp() if found.tzinfo else None


def asked(signal: Path) -> tuple[float, float] | None:
    """Giờ của lần bấm đầu tiên còn chờ và lần bấm gần nhất. File trống (vừa cài) hay đọc không được là chưa ai bấm."""
    try:
        data = json.loads(signal.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or (last := stamp(data.get("requested_at"))) is None:
        return None
    return stamp(data.get("first_at")) or last, last


def pending(signal: Path, checked_at: str | None) -> bool:
    """Có lần bấm nào sau lúc lượt `checked_at` bắt đầu đọc sổ không."""
    times, done = asked(signal), stamp(checked_at)
    return times is not None and (done is None or times[1] > done)


def status(signal: Path, checked_at: str | None, now: datetime) -> dict[str, Any]:
    if not signal.is_file():
        return {"state": "unavailable"}
    times = asked(signal)
    if times is None or not pending(signal, checked_at):
        return {"state": "idle"}
    # Chờ tính từ lần bấm đầu, hoặc từ lượt gần nhất đã xong. Không tính từ lần bấm cuối: bấm liên tục sẽ che mất lượt hỏng.
    since = max(times[0], stamp(checked_at) or 0)
    return {"state": "running" if now.timestamp() - since <= RUNNING_LIMIT_SECONDS else "failed"}


def request(signal: Path, checked_at: str | None, actor: str, now: datetime) -> dict[str, Any]:
    """Ghi giờ bấm. Đang có người chờ thì chung lượt bắt đầu sau lần bấm này."""
    state, times = status(signal, checked_at, now)["state"], asked(signal)
    if state == "unavailable":
        return {"state": state}
    at = now.astimezone(UTC)
    first = datetime.fromtimestamp(times[0], UTC) if state == "running" and times else at
    # Ghi thẳng, không đổi tên file, để unit `.path` thấy file đóng sau khi ghi.
    with signal.open("w", encoding="utf-8") as stream:
        json.dump({"requested_at": at.isoformat(timespec="milliseconds"), "first_at": first.isoformat(timespec="milliseconds"), "actor": actor},
                  stream, ensure_ascii=False)
    return status(signal, checked_at, now)
