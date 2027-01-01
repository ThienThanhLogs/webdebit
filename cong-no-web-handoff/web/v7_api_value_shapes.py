"""Hình dạng của một giá trị trong thân lệnh API V7: số tiền VND, ngày, và "số đã thấy" (saw). Chỉ trả đúng/sai; mã lỗi do nơi gọi.

Tách khỏi `v7_api_validate.py` 1/1/2027 để file đó không quá 600 dòng."""

from __future__ import annotations

import re
from datetime import datetime

from v7_api_tables import MAX_BIGINT


def vnd(value: object, *, signed: bool = False, nullable: bool = False) -> bool:
    if value is None:
        return nullable
    if not isinstance(value, str) or not re.fullmatch(r"(?:0|[1-9][0-9]*)" if not signed else r"(?:0|-?[1-9][0-9]*)", value):
        return False
    digits = value.lstrip("-")
    limit = str(MAX_BIGINT + (value.startswith("-")))
    return len(digits) < len(limit) or (len(digits) == len(limit) and digits <= limit)


def valid_date(value: object, *, month: bool = False, trip: bool = False) -> bool:
    if not isinstance(value, str):
        return False
    fmt = "%d/%m/%Y" if trip else "%Y-%m-%d"
    if not re.fullmatch(r"[0-9]{2}/[0-9]{2}/[0-9]{4}" if trip else r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        return False
    try:
        parsed = datetime.strptime(value, fmt).date()
    except ValueError:
        return False
    return not month or parsed.day == 1


# SK-001 (specs/so-khach-loi-nhap.md mục 2): trạng thái "ô trống" của từng loại ô. Đơn giá và ngày là `null` (dòng có, ô chưa
# có số), phụ phí là `missing` (chưa có khoản). Trống khác 0.
SAW_EMPTY = {"price": "null", "date": "null", "fee": "missing"}
SAW_MONTH = re.compile(r"[0-9]{4}-(0[1-9]|1[0-2])")


def saw_ok(value: object, kind: str, counted: bool | None) -> bool:
    """Hình dạng "số đã thấy"; SQL kiểm lại rồi mới so với ô. `month` là tháng nợ của dòng lúc gõ, lệnh nào cũng phải có. `kind`
    "price" dùng cho đơn giá và nội địa. `counted` (Thành tiền đang hiện của dòng sổ gốc): True là bắt buộc, False là cấm, None là
    lệnh chỉ mang mã khoản nên SQL mới biết dòng thuộc sổ gốc hay không."""
    if type(value) is not dict:
        return False
    month = value.get("month")
    if type(month) is not str or not SAW_MONTH.fullmatch(month):
        return False
    state, field = value.get("state"), "text" if kind == "date" else "vnd"
    keys = {"state", "month"}
    if state == "value":
        keys.add(field)
    elif state != SAW_EMPTY[kind]:
        return False
    if counted or (counted is None and "counted" in value):
        keys.add("counted")
    if set(value) != keys:
        return False
    if state == "value" and not (valid_date(value[field]) if kind == "date" else vnd(value[field], signed=kind == "fee")):
        return False
    return "counted" not in keys or vnd(value["counted"], signed=True)
