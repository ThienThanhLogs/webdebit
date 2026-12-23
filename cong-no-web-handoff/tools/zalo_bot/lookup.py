"""Deterministic name matching, calendar ranges and task detail projection."""

import calendar
import datetime as dt
import re
import unicodedata
from difflib import SequenceMatcher


def fold(text: str) -> str:
    """Chữ thường, bỏ dấu tiếng Việt, gộp khoảng trắng: để tìm tên khách không phân biệt dấu."""
    plain = unicodedata.normalize("NFD", text.lower().replace("đ", "d"))
    return " ".join("".join(ch for ch in plain if unicodedata.category(ch) != "Mn").split())


def words(value: str) -> str:
    value = unicodedata.normalize("NFKD", value.lower().replace("đ", "d"))
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in value if not unicodedata.combining(c))).strip()


def name_match(query: str, names: list) -> tuple[int, str]:
    needle = words(query)
    best = (0, "")
    if not needle:
        return best
    for name in names:
        if not isinstance(name, str) or not (text := words(name)):
            continue
        if needle == text:
            candidate = (100, "exact")
        elif needle in text:
            candidate = (90, "partial")
        elif len(needle.replace(" ", "")) >= 2 and needle.replace(" ", "") == "".join(w[0] for w in text.split()):
            candidate = (80, "initials")
        elif len(needle) >= 4 and (ratio := SequenceMatcher(None, needle, text).ratio()) >= 0.78:
            candidate = (int(ratio * 75), "fuzzy")
        else:
            continue
        best = max(best, candidate)
    return best


def shift_month(day: dt.date, count: int) -> dt.date:
    index = day.year * 12 + day.month - 1 + count
    year, month = divmod(index, 12)
    return dt.date(year, month + 1, min(day.day, calendar.monthrange(year, month + 1)[1]))


def calendar_range(today: dt.date, phrase: str) -> dict:
    text = words(phrase)
    text = re.sub(r"\bhai\b", "2", text)
    text = re.sub(r"\bba\b", "3", text)
    if match := re.fullmatch(r"(\d{1,2}) thang (vua roi|gan day)", text):
        count = int(match[1])
        if not 1 <= count <= 24:
            raise ValueError("khoang_thoi_gian_sai")
        start = shift_month(today.replace(day=1), -count)
        end = today.replace(day=1) - dt.timedelta(days=1)
        return {"tu_ngay": start.isoformat(), "den_ngay": end.isoformat(),
                "cach_hieu": "Các tháng lịch đã kết thúc, không gồm tháng hiện tại"}
    if match := re.fullmatch(r"(tren|hon|tu|it nhat) (\d{1,2}) thang", text):
        count = int(match[2])
        if not 1 <= count <= 24:
            raise ValueError("khoang_thoi_gian_sai")
        return {"ngay_moc": shift_month(today, -count).isoformat(), "so_thang": count,
                "so_sanh": "lt" if match[1] in ("tren", "hon") else "lte",
                "cach_hieu": "So ngày với mốc lùi theo tháng lịch; phải xác định ngày chuyến, lần trả hay hạn nợ"}
    raise ValueError("can_lam_ro_thoi_gian")


REASONS = {
    "MISSING_PRICE": "Chưa có đơn giá, chưa cộng vào nợ",
    "PENDING_REVIEW": "Chờ kiểm, chưa cộng vào nợ; nguồn chưa nêu mã lý do cụ thể",
    "OTHER_CUSTOMER": "Container có ở khách khác",
    "OTHER_BOOK_LEGACY": "Container có trong sổ gốc của khách khác",
    "COMMODITY_UNKNOWN": "Chưa rõ mặt hàng để chọn sổ",
    "DIFFERENT_FIELDS": "Thông tin nguồn khác thông tin trong sổ",
    "CONTAINER_CHANGED": "Booking đã đổi số container",
    "NEEDS_BOOK": "Cần chọn sổ nhận chuyến",
    "BASELINE_DATE_WINDOW": "Ngày chuyến gần chuyến trong mốc mở sổ, cần kiểm trùng",
    "BASELINE_UNDATED_MONTH": "Mốc mở sổ có chuyến thiếu ngày cùng tháng, cần kiểm trùng",
    "BASELINE_CODE_MATCH": "Mã booking và container trùng chuyến trong mốc mở sổ",
    "WEB_DUPLICATE": "Nghi trùng chuyến đã có trong sổ web",
    "BATCH_DUPLICATE": "Nghi trùng chuyến khác trong cùng lô nhập",
    "SOURCE_REMOVED": "Nguồn không còn dòng chuyến này, cần đối chiếu trước khi xử lý",
    "SOURCE_CANCELLED": "Booking gạch ngang dòng chuyến này (đã hủy); chuyến đã có tiền thì người chọn Xóa hay Giữ trong sổ",
    "CONFLICT": "Giá hoặc thông tin nguồn khác trong sổ, cần đối chiếu",
    "AMBIGUOUS": "Khớp nhiều chuyến, máy chưa xác định được chuyến cần ghi",
    "NO_DATE": "Thiếu ngày nghiệp vụ",
    "MONTH_LOCKED": "Tháng đang khóa",
}


def task_rows(ledger: dict, book: dict) -> list[dict]:
    out = []

    def add(row, kind, code, ident=None):
        safe_code = code if isinstance(code, str) and re.fullmatch(r"[A-Z][A-Z0-9_]{0,59}", code) else None
        out.append({"loai": kind, "ma_chuyen": ident,
                    "ma_dong_goc": row.get("target_id") if row.get("target_kind") == "legacy" else row.get("legacy_row_id"),
                    "thang": row.get("month") or row.get("debt_month") or row.get("existing_debt_month"),
                    "ngay": row.get("event_date") or row.get("date"),
                    **{key: row.get(key) for key in ("container", "booking", "origin", "destination")},
                    "ma_ly_do": safe_code, "ly_do_xu_ly": REASONS.get(safe_code, "Cần đối chiếu trong sổ; không suy đoán lý do"),
                    "amount_vnd": row.get("amount_vnd")})

    for row in ledger.get("trips") or []:
        if row.get("status") == "pending_review":
            add(row, "chuyen_cho_kiem", row.get("review_reason") or "PENDING_REVIEW", row.get("id"))
        elif (row.get("status") == "confirmed" and row.get("unit_price_vnd") is None
              and row.get("is_missing_price", not (row.get("other_fee_vnd") is not None and not row.get("container")))):
            add(row, "chuyen_chua_gia", "MISSING_PRICE", row.get("id"))
    for key in ("sheet_sync", "sheet_road"):
        for row in (ledger.get(key) or {}).get("items") or []:
            if row.get("sync_state") in ("NEW", "CONFLICT") and not row.get("closed"):
                kind = "chuyen_moi_tu_sheet" if row["sync_state"] == "NEW" else "chuyen_can_xem"
                fields = set(row.get("changed_fields") or [])
                # THEO-BOOKING-01: ngày, booking máy tự lấy theo Sheet không phải chuyến cần người xem.
                if (row.get("sync_reason") == "DIFFERENT_FIELDS" and fields
                        and fields - set(row.get("machine_fields") or []) <= {"origin", "destination", "shipper", "carrier", "shipper_unavailable"}):
                    kind = "o_chu_khac_sheet"
                add(row, kind, row.get("sync_reason"), row.get("trip_id") or row.get("existing_trip_id"))
    for key, kind, label in (("baseline", "chua_co_so_du_dau", "Chưa có số dư đầu"),
                             ("commodity", "chua_ghi_mat_hang", "Chưa ghi mặt hàng"),
                             ("transport", "chua_ghi_cang_bo", "Chưa ghi cảng/bộ")):
        if book.get(key):
            out.append({"loai": kind, "ly_do_xu_ly": label, "ma_chuyen": None})
    for source, field, kind in (("sheet_sync", "removed_items", "chuyen_booking_da_bo"),
                                ("sheet_sync", "cancelled_items", "chuyen_booking_da_bo"),
                                ("ps_fees", "review", "phu_phi_ps"),
                                ("ps_fees", "ready", "phu_phi_ps")):
        for row in (ledger.get(source) or {}).get(field) or []:
            code = {"removed_items": "SOURCE_REMOVED", "cancelled_items": "SOURCE_CANCELLED"}.get(field) or row.get("status")
            ident = row.get("trip_id") or (row.get("target_id") if row.get("target_kind") == "trip" else None)
            add(row, kind, code, ident)
    return out
