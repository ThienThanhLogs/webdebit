"""Chữ của file booking hiện theo chuyến web, chỉ ở sổ được chọn; máy không sửa, không ghi DB.

- CONSIGNEE-01 (người dùng chốt 10/12/2026): người nhận hàng (cột CONSIGNEE) ở Sổ khách và debit note của sổ trong
  `CONSIGNEE_BOOKS`: khách của sổ đó mua bảo hiểm theo người nhận hàng nên cần đối chiếu.
- DEBIT-NOTE-08 (người dùng chốt 16/12/2026): tên tàu, ETD, ETA ở debit note của sổ trong `VESSEL_BOOKS`.
- THU-TU-TAU-01 (người dùng chốt 24/12/2026): thứ tự chuyến theo dòng của file booking, mọi sổ; cách ghép riêng ở `v7_ship_order`.

Chuyến web nhận chữ khi ghép chắc đúng một dòng booking của sổ (`sole_source_rows`, như giá booking của GIA-BOOKING-01). Chuyến ghép
không chắc hay dòng sổ gốc thì ô để trống.
"""
from __future__ import annotations

from typing import Any

from v7_sheet_queue import live_trips, sole_source_rows
from v7_ship_order import ship_order

# Mã sổ (sokhach.customer.id), không ghi tên khách trong repo. Thêm sổ: thêm mã ở đây.
CONSIGNEE_BOOKS = frozenset({107})
VESSEL_BOOKS = frozenset({149})


def project_rows(queue: dict[str, Any], ledger: dict[str, Any], key: str) -> dict[str, Any]:
    """Mã chuyến (chuỗi) → phần `queue[key]` của dòng booking ghép chắc với chuyến; dòng không có thì không có khóa."""
    found = queue.get(key) or {}
    trips = live_trips(ledger)
    if not found or not trips:
        return {}
    return {str(trip_id): found[source] for trip_id, source in sole_source_rows(queue, ledger, trips).items() if found.get(source)}


def _projection(runner: Any, ledger: dict[str, Any], actor: str, books: frozenset[int], key: str) -> dict[str, Any] | None:
    """Phần chiếu của sổ (`v7_api_sheet.PROJECTION_PARTS`); sổ ngoài `books` là None: trang và debit note không có cột.

    Thiếu bản chụp booking thì ô trống kèm `unavailable`, để cột không lúc có lúc không mà không ai biết vì sao.
    """
    customer_id = ledger.get("customer_id")
    if type(customer_id) is not int or customer_id not in books:
        return None
    # Nhập trong hàm vì v7_api_sheet nhập module này; đọc qua module để bộ nhớ đệm và chỗ vá trong test dùng chung.
    import v7_api_sheet as sheet
    try:
        snapshot = sheet.cached_load(sheet.load_snapshot, sheet.SHEET_SNAPSHOT_PATH)
        baseline = sheet.cached_load(sheet.load_baseline, sheet.SHEET_BASELINE_PATH)
    except (ValueError, OSError):
        return {"unavailable": True, "trips": {}}
    customers = sheet.named_rows(runner.run("list_customers", {}, actor).get("customers", []))
    return {"trips": project_rows(sheet.cached_queue(snapshot, customers, baseline), ledger, key)}


def consignee_projection(runner: Any, ledger: dict[str, Any], actor: str) -> dict[str, Any] | None:
    return _projection(runner, ledger, actor, CONSIGNEE_BOOKS, "consignees")


def vessel_projection(runner: Any, ledger: dict[str, Any], actor: str) -> dict[str, Any] | None:
    return _projection(runner, ledger, actor, VESSEL_BOOKS, "vessels")


def ship_order_projection(_runner: Any, ledger: dict[str, Any], _actor: str) -> dict[str, int]:
    """THU-TU-TAU-01, mọi sổ: số dòng booking của từng chuyến. Không đọc được bản chụp thì để lỗi đi lên: phần này thành None và trang
    giữ thứ tự đang có."""
    import v7_api_sheet as sheet
    return ship_order(sheet.cached_load(sheet.load_snapshot, sheet.SHEET_SNAPSHOT_PATH), ledger)
