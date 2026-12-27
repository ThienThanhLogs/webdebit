"""Chuyến có tiền đã sang tháng khác vì Sheet booking đổi ngày (THEO-BOOKING-01, bản 26/12/2026): Sổ khách ghi ở cả hai tháng.

Đọc từ Lịch sử nên nhãn còn sau khi tải lại trang. Chỉ thêm chữ cho màn, không tham gia phép cộng nào.
"""

from __future__ import annotations

from typing import Any


def _month_change(event: dict[str, Any]) -> tuple[Any, dict[str, Any] | None] | None:
    """(mã chuyến, nơi đã rời) khi sự kiện đổi tháng một chuyến web; nơi đã rời là None khi không phải do Sheet hay chuyến chưa tính nợ."""
    kind, before, after = event.get("kind"), event.get("before") or {}, event.get("after") or {}
    if not after.get("moved_from_month"):
        return None
    if kind == "trip_edit":
        return (after.get("trip") or {}).get("id"), None
    if kind != "sheet_conflict_resolved" or (after.get("target") or {}).get("kind") != "trip":
        return None
    left = None if after.get("moved_vnd") is None else {"month": after["moved_from_month"], "date": before.get("value"), "amount_vnd": after["moved_vnd"]}
    return after["target"].get("id"), left


def sheet_moves(ledger: dict[str, Any]) -> dict[Any, list[dict[str, Any]]]:
    """Mã chuyến → các tháng chuyến đã rời theo Sheet, mới nhất trước, mỗi tháng một lần, không gồm tháng chuyến đang ở.

    Đi ngược từ lần đổi tháng mới nhất và dừng ở lần đầu tiên do người đổi: từ đó trở về trước thì chuyến ở tháng này không phải do Sheet.
    Sheet đổi đi rồi đổi về tháng ban đầu thì không có gì để ghi."""
    now = {trip.get("id"): str(trip.get("month") or "")[:7] for trip in ledger.get("trips") or [] if isinstance(trip, dict) and not trip.get("deleted")}
    moves: dict[Any, list[dict[str, Any]]] = {}
    by_hand: set[Any] = set()
    first: dict[Any, str] = {}   # tháng đầu tiên của chuỗi đổi theo Sheet
    for event in ledger.get("events") or []:   # get_ledger trả mới nhất trước
        found = _month_change(event) if isinstance(event, dict) else None
        if found is None or found[0] not in now or found[0] in by_hand:
            continue
        trip, left = found
        if left is None:
            by_hand.add(trip)
            continue
        first[trip] = left["month"][:7]
        if first[trip] not in {now[trip], *(row["month"][:7] for row in moves.get(trip, []))}:
            moves.setdefault(trip, []).append(left)
    return {trip: rows for trip, rows in moves.items() if first[trip] != now[trip]}
