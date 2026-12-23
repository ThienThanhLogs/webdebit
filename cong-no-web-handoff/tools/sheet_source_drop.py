"""Nguồn chuyến biển mất nhiều dòng cùng lúc: ghi lại các dòng mất vào bản chụp (`source_drop`) để web không báo "Sheet đã xóa".

Sự cố 2/12/2026: các dòng cuối tháng 11 chuyển sang tab "THÁNG 12/2026" của file booking, mà tab gộp CONT_NGUON chưa lấy được
tab đó. Một lượt chụp mất 63 dòng, web báo "Sheet đã xóa" cho 66 chuyến thật ở khoảng 20 sổ, và người dùng đã xóa 16 chuyến.

Luật (chạy trong `sheet_sync_runner`, so với bản chụp trước của cùng nguồn):
- Một lượt mất từ `DROP_MIN_ROWS` dòng READY trở lên (theo cặp container + ngày) thì đó là lỗi nguồn, không phải người xóa từng dòng:
  ghi các cặp đó vào `missing`, giữ tới `until` (`HOLD_HOURS` sau lần mất gần nhất).
- Lượt sau: cặp nào có lại trong nguồn thì bỏ khỏi `missing`; hết `missing` hoặc quá `until` thì bỏ hẳn `source_drop`, khi đó
  dòng nào vẫn mất sẽ được báo như thường.
- Mất ít dòng hơn ngưỡng là sửa thường: không ghi, bộ dò báo như cũ.
Web (`v7_sheet_queue.removed_trips`) bỏ qua chuyến khớp một cặp trong `missing`; máy canh báo nhóm tiền khi còn `source_drop`.
"""

from __future__ import annotations

import datetime as dt
from typing import Any

# Một lượt 15 phút mất từ 10 dòng chuyến trở lên. Lượt thường chỉ bớt 1–2 dòng (đếm số dòng mỗi lượt từ 20/11 tới 2/12/2026).
DROP_MIN_ROWS = 10
# Ba ngày, cùng khung "nguồn trống 3 ngày" của máy canh: đủ để người sửa cấu hình tab; quá hạn thì dòng vẫn mất được báo lại.
HOLD_HOURS = 72


def ready_keys(snapshot: dict[str, Any] | None, statuses: tuple[str, ...] = ("READY",)) -> set[tuple[str, str]]:
    """Cặp (container, ngày) của các dòng READY, đúng tập dòng mà bộ dò "Sheet đã xóa" coi là còn trên nguồn."""
    keys = set()
    for row in (snapshot or {}).get("rows") or []:
        if isinstance(row, dict) and row.get("status") in statuses and row.get("container"):
            keys.add((str(row["container"]), str(row.get("event_date") or "")[:10]))
    return keys


def _source(snapshot: dict[str, Any] | None) -> Any:
    return ((snapshot or {}).get("runner") or {}).get("source")


def _held(previous: dict[str, Any], now: dt.datetime) -> dict[str, Any] | None:
    held = previous.get("source_drop")
    if not isinstance(held, dict):
        return None
    try:
        if dt.datetime.fromisoformat(str(held["until"])) <= now:
            return None
    except (KeyError, ValueError, TypeError):
        return None
    return held


def source_drop(previous: dict[str, Any] | None, current: dict[str, Any], now: dt.datetime) -> dict[str, Any] | None:
    """`source_drop` cho bản chụp `current`, hoặc None. `previous` là bản chụp đang nằm trên đĩa (None khi chưa có hay hỏng)."""
    if not isinstance(previous, dict) or _source(previous) != _source(current):
        return None
    present = ready_keys(current, ("READY", "CANCELLED"))   # BOOKING-GACH-01: dòng vừa bị gạch ngang vẫn còn trên nguồn, không phải bị mất
    held = _held(previous, now)
    carried = {(str(pair[0]), str(pair[1])) for pair in (held or {}).get("missing") or []
               if isinstance(pair, list) and len(pair) == 2} - present
    vanished = ready_keys(previous) - present
    if len(vanished) >= DROP_MIN_ROWS:
        since = held["since"] if held and carried else now.isoformat()
        until = (now + dt.timedelta(hours=HOLD_HOURS)).isoformat()
        missing = carried | vanished
    elif carried:
        since, until, missing = held["since"], held["until"], carried
    else:
        return None
    return {"since": since, "until": until, "count": len(missing), "missing": [list(pair) for pair in sorted(missing)]}
