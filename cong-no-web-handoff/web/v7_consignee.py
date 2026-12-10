"""CONSIGNEE-01 (người dùng chốt 10/12/2026): người nhận hàng (cột CONSIGNEE của file booking) hiện ở Sổ khách và debit note.

Chỉ sổ trong `CONSIGNEE_BOOKS`: khách của sổ đó mua bảo hiểm theo người nhận hàng nên cần đối chiếu. Chữ lấy nguyên từ booking
(máy không sửa, không ghi DB); chuyến web nhận chữ khi ghép chắc đúng một dòng booking của sổ (`sole_source_rows`, như giá
booking của GIA-BOOKING-01). Chuyến ghép không chắc hay dòng sổ gốc thì ô để trống.
"""
from __future__ import annotations

from typing import Any

from v7_sheet_queue import live_trips, sole_source_rows

# Mã sổ (sokhach.customer.id), không ghi tên khách trong repo. Thêm sổ: thêm mã ở đây.
CONSIGNEE_BOOKS = frozenset({107})


def shows_consignee(customer_id: Any) -> bool:
    return type(customer_id) is int and customer_id in CONSIGNEE_BOOKS


def project_consignees(queue: dict[str, Any], ledger: dict[str, Any]) -> dict[str, str]:
    """Mã chuyến (chuỗi) → chữ CONSIGNEE của dòng booking ghép chắc với chuyến; dòng không ghi CONSIGNEE thì không có khóa."""
    texts = queue.get("consignees") or {}
    trips = live_trips(ledger)
    if not texts or not trips:
        return {}
    return {str(trip_id): texts[source] for trip_id, source in sole_source_rows(queue, ledger, trips).items() if texts.get(source)}


def consignee_projection(runner: Any, ledger: dict[str, Any], actor: str) -> dict[str, Any] | None:
    """Phần chiếu `consignee` của sổ (`v7_api_sheet.PROJECTION_PARTS`); sổ ngoài `CONSIGNEE_BOOKS` là None: trang không có cột.

    Thiếu bản chụp booking thì cột vẫn hiện, ô trống (`unavailable`), để cột không lúc có lúc không.
    """
    if not shows_consignee(ledger.get("customer_id")):
        return None
    # Nhập trong hàm vì v7_api_sheet nhập module này; đọc qua module để bộ nhớ đệm và chỗ vá trong test dùng chung.
    import v7_api_sheet as sheet
    try:
        snapshot = sheet.cached_load(sheet.load_snapshot, sheet.SHEET_SNAPSHOT_PATH)
        baseline = sheet.cached_load(sheet.load_baseline, sheet.SHEET_BASELINE_PATH)
    except (ValueError, OSError):
        return {"unavailable": True, "trips": {}}
    customers = sheet.named_rows(runner.run("list_customers", {}, actor).get("customers", []))
    return {"trips": project_consignees(sheet.cached_queue(snapshot, customers, baseline), ledger)}
