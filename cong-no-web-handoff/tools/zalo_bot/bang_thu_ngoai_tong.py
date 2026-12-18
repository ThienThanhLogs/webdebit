"""Phần ngoài tổng của trang Bảng thu cho công cụ `bang_thu`: phiếu đã hủy, cấn trừ giữa hai sổ, phiếu chưa rõ ngày của một khách.

Audit bot 18/12/2026: trang ghi một ngày có 2 phiếu tính tiền và 1 phiếu đã hủy; công cụ chỉ đưa tổng và phiếu tính tiền nên cả ba
model đáp "bảng không ghi phiếu hủy". Ở đây lọc các phần đó theo đúng phạm vi đang hỏi (ngày, khách hay cả tháng) như trang:
phiếu hủy theo ngày thu ghi trên phiếu (BT-02), cấn trừ theo ngày cấn trừ. API không gửi phần nào thì không có khóa đó: bot không
đọc được, khác với số đếm 0 là không có. Lý do hủy và ghi chú là chữ gõ tay, `tools.compact` bỏ (Q5). Hàm thuần, không gọi API.
"""

from __future__ import annotations

from collections.abc import Callable

VOID_NOTE = ("phieu_huy: phiếu đã hủy, xếp theo ngày thu ghi trên phiếu (date), không tính vào tổng nào; so_phieu_huy = 0 là không có "
             "phiếu hủy; lý do hủy không gửi bot, xem trên trang")
OFFSET_NOTE = "can_tru: cấn trừ giữa hai sổ (tu → sang), không phải tiền mới về, không cộng vào tổng"


def _rows(book: dict, key: str, day: str | None, customer: int | None, mine: Callable[[dict], bool]) -> list[dict] | None:
    rows = book.get(key)
    if not isinstance(rows, list):
        return None
    found = [row for row in rows if isinstance(row, dict)]
    if day:
        return [row for row in found if row.get("date") == day]
    return [row for row in found if mine(row)] if customer is not None else found


def parts(book: object, day: str | None, customer: int | None) -> tuple[dict[str, object], list[str]]:
    """(khóa thêm vào kết quả `bang_thu`, câu thêm vào `ghi_chu_bot`). Có `day` thì theo ngày (như công cụ: ngày đứng trước khách)."""
    out: dict[str, object] = {}
    notes: list[str] = []
    if not isinstance(book, dict):
        return out, notes
    voided = _rows(book, "voided", day, customer, lambda row: row.get("customer_id") == customer)
    if voided is not None:
        out.update(so_phieu_huy=len(voided), phieu_huy=voided)
        notes.append(VOID_NOTE)
    offsets = _rows(book, "offsets", day, customer,
                    lambda row: customer in (row.get("source_customer_id"), row.get("target_customer_id")))
    if offsets is not None:
        # Mỗi bên một khối có mã sổ đứng cạnh tên, để `cach_ghi.web_names` đổi sang tên web đang hiện như mọi dòng khác.
        out.update(so_can_tru=len(offsets), can_tru=[
            {"id": row.get("id"), "date": row.get("date"), "amount_vnd": row.get("amount_vnd"),
             "tu": {"customer_id": row.get("source_customer_id"), "name": row.get("source_name")},
             "sang": {"customer_id": row.get("target_customer_id"), "name": row.get("target_name")}} for row in offsets])
        notes.append(OFFSET_NOTE)
    if customer is not None and not day:   # cả tháng thì số đếm và tổng đã ở tong_thang (undated_count, undated_vnd)
        undated = _rows(book, "undated", None, customer, lambda row: row.get("customer_id") == customer)
        if undated:
            out["phieu_chua_ro_ngay"] = undated
    return out, notes
