"""THU-TU-TAU-01: thứ tự chuyến theo file booking, để Sổ khách và debit note xếp container cùng tàu, cùng lô liền nhau.

Đối tác xếp các dòng cùng tàu liền nhau trong file booking, nên số dòng của file (`source_row`) là thứ tự cần dùng; không gom lại theo tên
tàu. Chỉ để xếp chỗ khi hiện: không ghi DB, không đổi tiền, tháng hay dữ liệu. Vì vậy ghép rộng hơn `sole_source_rows`: không cần dòng
booking gắn đúng sổ, và cả dòng sổ gốc cũng ghép; ghép nhầm thì dòng chỉ đứng sai chỗ.
"""
from __future__ import annotations

import datetime as dt
from collections import Counter
from typing import Any

from v7_sheet_queue import _container, _day

PAIR_DAYS = 3   # cùng container, ngày lệch tối đa: như NGUON-CHUYEN-01 (1)

Index = dict[str, list[tuple[dt.date, int]]]
_HELD: dict[str, tuple[Any, Index]] = {}   # bảng tra của đúng đối tượng bản chụp mà cached_load đang giữ; thay một lần gán nên không cần khóa


def _index(snapshot: dict[str, Any]) -> Index:
    held = _HELD.get("index")
    if held is not None and held[0] is snapshot:
        return held[1]
    index: Index = {}
    for row in snapshot["rows"]:
        container, day = _container(row.get("container")), _day(row.get("event_date"))
        if container and day and type(row.get("source_row")) is int:
            index.setdefault(container, []).append((day, row["source_row"]))
    _HELD["index"] = (snapshot, index)
    return index


def _trips(ledger: dict[str, Any]) -> list[tuple[str, str, Any, Any]]:
    """(khóa dòng của trang, tháng, container, ngày) của mọi chuyến chưa xóa. Phí lẻ không có container nên không phải chuyến."""
    found = [(f"trip-{trip.get('id')}", trip.get("month"), trip.get("container"), trip.get("event_date"))
             for trip in ledger.get("trips") or [] if not trip.get("deleted")]
    for row in ledger.get("legacy_rows") or []:
        current = row.get("current") if row.get("editable") else None
        if row.get("kind") != "trip" or (current or {}).get("deleted"):
            continue
        shown = row.get("display") or {}
        container, day = (current.get("container"), current.get("event_date")) if current else (shown.get("container"), shown.get("date"))
        found.append((f"legacy-{row.get('id')}", row.get("month"), container, day))
    return [(key, str(month or "")[:7], container, day) for key, month, container, day in found if _container(container)]


def ship_order(snapshot: dict[str, Any], ledger: dict[str, Any]) -> dict[str, int]:
    """Khóa dòng chuyến → số dòng của nó trong file booking.

    Tháng nào booking có chưa tới nửa số chuyến (sổ xe, tháng trước khi có file booking) thì không trả dòng nào của tháng đó: trang xếp theo
    ngày như XEP-NGAY-01, thay vì tách vài chuyến lên đầu.
    """
    index = _index(snapshot)
    places: dict[str, tuple[str, int]] = {}
    total: Counter = Counter()
    for key, month, container, value in _trips(ledger):
        total[month] += 1
        day = _day(value)
        near = [(abs((day - other).days), row) for other, row in index.get(_container(container), ()) if abs((day - other).days) <= PAIR_DAYS] if day else []
        if near:
            places[key] = (month, min(near)[1])
    known = Counter(month for month, _ in places.values())
    return {key: row for key, (month, row) in places.items() if known[month] * 2 >= total[month]}
