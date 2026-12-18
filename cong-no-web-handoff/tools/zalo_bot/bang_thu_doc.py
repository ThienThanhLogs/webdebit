"""Dựng kết quả công cụ `bang_thu` từ dữ liệu trang Bảng thu (API receipt-book, mỗi tháng một bản): cả tháng, một ngày, một
khách, hay một khoảng ngày. Hàm thuần, không gọi API; `tools.bang_thu` đọc các tháng rồi đưa vào `read`.

Audit bot 18/12/2026:
- BOT-01: trang ghi một ngày có 2 phiếu tính tiền và 1 phiếu đã hủy; công cụ chỉ đưa tổng và phiếu tính tiền nên cả ba model đáp
  "bảng không ghi phiếu hủy". Phiếu hủy, cấn trừ, phiếu chưa rõ ngày lọc theo đúng phạm vi đang hỏi như trang: phiếu hủy theo
  ngày thu ghi trên phiếu (BT-02), cấn trừ theo ngày cấn trừ. API không gửi phần nào thì không có khóa đó: bot không đọc được,
  khác với số đếm 0 là không có.
- BOT-16, BOT-19: câu "7 ngày gần nhất" phải tra từng ngày rồi nhờ model cộng. Khoảng ngày (`tu_ngay`, `den_ngay`) cộng ở đây:
  tổng, số phiếu, từng ngày kể cả ngày không thu (0). Một ngày không đọc được số tiền thì tổng khoảng để trống, không cộng thiếu.
- BOT-08, BOT-19: phiếu web trả vào tháng nợ nào (`tra_vao_thang`, gộp theo tháng) đi cùng phiếu, không phải tra Sổ khách từng tháng.

Lý do hủy và ghi chú là chữ gõ tay, `clean` (`tools.compact`) bỏ (Q5).
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable

MAX_DAYS = 62   # nhiều nhất ba tháng một lần đọc; dài hơn thì hỏi từng tháng (tong_thang)
BASE_NOTE = "Bảng thu tính theo ngày tiền về, không theo tháng của Sheet"
VOID_NOTE = ("phieu_huy: phiếu đã hủy, xếp theo ngày thu ghi trên phiếu (date), không tính vào tổng nào; so_phieu_huy = 0 là không có "
             "phiếu hủy; lý do hủy không gửi bot, xem trên trang")
OFFSET_NOTE = "can_tru: cấn trừ giữa hai sổ (tu → sang), không phải tiền mới về, không cộng vào tổng"
RANGE_NOTE = ("tong_khoang, theo_ngay: bot đã cộng sẵn từ tu_ngay đến den_ngay, ngày không thu ghi 0, không cộng lại; phiếu chưa rõ "
              "ngày không nằm trong khoảng ngày nào")
PAID_NOTE = "tra_vao_thang của một phiếu: phiếu đó trả vào tháng nợ nào; phiếu không có khóa này là dòng thu sổ gốc, tháng nợ ở book_month"


def months(start: str | None, end: str | None, day: str | None = None) -> list[str]:
    """Các tháng YYYY-MM phải đọc cho khoảng ngày, cũ trước. Khoảng ngày sai thì ValueError mang mã lỗi cho model sửa tham số."""
    if day:
        raise ValueError("ngay_hoac_khoang_ngay")
    if not start or not end:
        raise ValueError("thieu_tu_ngay" if end else "thieu_den_ngay")
    try:
        first, last = dt.date.fromisoformat(start), dt.date.fromisoformat(end)
    except ValueError:   # đúng khuôn YYYY-MM-DD nhưng không có ngày đó (31/02)
        raise ValueError("khoang_ngay_sai") from None
    if first > last:
        raise ValueError("tu_ngay_sau_den_ngay")
    if (last - first).days >= MAX_DAYS:
        raise ValueError(f"khoang_ngay_qua_{MAX_DAYS}_ngay")
    out, at = [], first.replace(day=1)
    while at <= last:
        out.append(at.strftime("%Y-%m"))
        at = (at + dt.timedelta(days=32)).replace(day=1)
    return out


def _list(node: object, key: str) -> list[dict]:
    rows = node.get(key) if isinstance(node, dict) else None
    return [row for row in rows if isinstance(row, dict)] if isinstance(rows, list) else []


def _total(values: list) -> str | None:
    """Tổng các số tiền (chuỗi số nguyên của API). Có số không đọc được thì None: chưa biết, không coi là 0."""
    try:
        return str(sum(int(value) for value in values))
    except (TypeError, ValueError):
        return None


def _paid(row: dict) -> dict:
    """Dòng phiếu kèm `tra_vao_thang`: phân bổ của phiếu web gộp theo tháng nợ. Không có phân bổ đọc được thì dòng giữ nguyên."""
    by_month: dict[str, list] = {}
    for part in _list(row, "allocations"):
        month = part.get("month")
        if not isinstance(month, str) or len(month) < 7:
            return row
        by_month.setdefault(month[:7], []).append(part.get("amount_vnd"))
    sums = {month: _total(values) for month, values in by_month.items()}
    if not sums or None in sums.values():
        return row
    return {**row, "tra_vao_thang": [{"month": month, "amount_vnd": sums[month]} for month in sorted(sums)]}


def _receipts(day_row: dict, customer: int | None) -> list[dict]:
    return [_paid(row) for row in _list(day_row, "rows") if customer is None or row.get("customer_id") == customer]


def _span(books: list, start: str, end: str, customer: int | None, clean: Callable[[object], object]) -> dict:
    by_date = {row.get("date"): row for book in books for row in _list(book, "days")}
    first, last = dt.date.fromisoformat(start), dt.date.fromisoformat(end)
    days, receipts = [], []
    for back in range((last - first).days + 1):   # mới trước, như trang và như `theo_ngay` của cả tháng
        date = (last - dt.timedelta(days=back)).isoformat()
        hit = by_date.get(date, {})
        rows = _receipts(hit, customer)
        receipts += rows
        whole = customer is None and hit.get("total_vnd") is not None   # tổng ngày của máy chủ; lọc theo khách thì cộng từ phiếu
        days.append({"date": date, "total_vnd": _total([hit["total_vnd"]] if whole else [row.get("amount_vnd") for row in rows]),
                     "so_phieu": len(rows)})
    out = {"tu_ngay": start, "den_ngay": end,
           "tong_khoang": {"total_vnd": _total([day["total_vnd"] for day in days]), "count": len(receipts), "so_ngay": len(days),
                           "so_ngay_co_thu": sum(1 for day in days if day["so_phieu"])},
           "theo_ngay": days}
    if customer is not None:
        out.update(khach_id=customer, phieu_cua_khach=clean(receipts))
    return out


def _month(book: object, month: str, day: str | None, customer: int | None, clean: Callable[[object], object]) -> dict:
    days = _list(book, "days")
    out: dict[str, object] = {"thang": month, "tong_thang": clean(book.get("summary") if isinstance(book, dict) else None)}
    if day:
        hit = next((row for row in days if row.get("date") == day), {"date": day, "rows": []})
        out["ngay"] = clean({**hit, "rows": _receipts(hit, None)} if isinstance(hit.get("rows"), list) else hit)
    elif customer is not None:
        out.update(khach_id=customer, phieu_cua_khach=clean([row for item in days for row in _receipts(item, customer)]))
    else:
        out["theo_ngay"] = [{"date": item.get("date"), "total_vnd": item.get("total_vnd"), "so_phieu": len(item.get("rows", []))} for item in days]
    return out


def _outside(books: list, key: str, keep: Callable[[dict], bool]) -> list[dict] | None:
    """Các dòng của một phần ngoài tổng (`voided`, `offsets`, `undated`) qua mọi tháng đã đọc, mới trước. Có tháng API không gửi
    phần đó thì None: không biết, khác với danh sách rỗng."""
    lists = [book.get(key) if isinstance(book, dict) else None for book in reversed(books)]
    found = [rows for rows in lists if isinstance(rows, list)]
    if not lists or len(found) != len(lists):
        return None
    return [row for rows in found for row in rows if isinstance(row, dict) and keep(row)]


def read(books: list, month: str, day: str | None, span: tuple[str, str] | None, customer: int | None,
         clean: Callable[[object], object]) -> dict:
    """Kết quả `bang_thu` (chưa có dấu trang, giờ đọc): `books` là các bản tháng đã đọc, cũ trước; `span` là (tu_ngay, den_ngay) hay
    None. Có `day` thì theo ngày, không theo khách (như trước). `clean` lọc khóa gửi model cho các dòng lấy từ API."""
    customer = None if day else customer
    if span:
        out = _span(books, span[0], span[1], customer, clean)
    else:
        out = _month(books[-1] if books else None, month, day, customer, clean)
    notes = [BASE_NOTE, *([RANGE_NOTE] if span else [])]

    def inside(row: dict) -> bool:
        date = row.get("date")
        if span:
            return isinstance(date, str) and span[0] <= date <= span[1]
        return date == day if day else True

    voided = _outside(books, "voided", lambda row: inside(row) and (customer is None or row.get("customer_id") == customer))
    if voided is not None:
        out.update(so_phieu_huy=len(voided), phieu_huy=clean(voided))
        notes.append(VOID_NOTE)
    offsets = _outside(books, "offsets", lambda row: inside(row) and (
        customer is None or customer in (row.get("source_customer_id"), row.get("target_customer_id"))))
    if offsets is not None:
        # Mỗi bên một khối có mã sổ đứng cạnh tên, để `cach_ghi.web_names` đổi sang tên web đang hiện như mọi dòng khác.
        out.update(so_can_tru=len(offsets), can_tru=clean([
            {"id": row.get("id"), "date": row.get("date"), "amount_vnd": row.get("amount_vnd"),
             "tu": {"customer_id": row.get("source_customer_id"), "name": row.get("source_name")},
             "sang": {"customer_id": row.get("target_customer_id"), "name": row.get("target_name")}} for row in offsets]))
        notes.append(OFFSET_NOTE)
    if customer is not None and not span:   # cả tháng thì số đếm và tổng đã ở tong_thang (undated_count, undated_vnd)
        undated = _outside(books, "undated", lambda row: row.get("customer_id") == customer)
        if undated:
            out["phieu_chua_ro_ngay"] = clean([_paid(row) for row in undated])
    if "ngay" in out or "phieu_cua_khach" in out:   # phạm vi có từng phiếu
        notes.append(PAID_NOTE)
    return {**out, "ghi_chu_bot": ". ".join(notes)}
