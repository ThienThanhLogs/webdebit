"""Công cụ tính của bot (ZALO-BOT-01 Phần 3): cộng, trừ, tỉ lệ trên số nguyên VND hay số đếm, kết quả chính xác để model trích dẫn.

Chỉ nhận số đã có trong kết quả công cụ của chính lượt đó (hoặc kết quả tính trước trong lượt), để công cụ tính không
thành chỗ "rửa" một số bịa qua bộ kiểm số. Số đếm (số phiếu, số chuyến, số khách) chỉ nhận qua chỗ trống, không nhận số gõ tay.

Phép tính không tính vào trần lần tra của câu (`model.MAX_TOOL_CALLS`) mà có trần riêng `MAX_CALLS`: audit bot 18/12/2026, câu tra
7 ngày rồi cộng có phép cộng rơi vào lần gọi thứ 9, bị từ chối `qua_so_lan_tra`, bot đáp "máy cộng không chạy được".
"""

from __future__ import annotations

import re
from decimal import ROUND_HALF_UP, Decimal

from . import verify

OPS = ("cong", "tru", "ti_le")
MAX_VALUES = 50
MAX_CALLS = 8            # phép tính thành công mỗi câu
RESULT_KEYS = frozenset({"ket_qua_vnd", "ket_qua_so", "ti_le_phan_tram"})
DIGITS = {0: Decimal("1"), 1: Decimal("0.1"), 2: Decimal("0.01")}
NAME = "tinh"
HINT = "so là danh sách chỗ trống trỏ tới số tiền (hay toàn số đếm) trong kết quả đã tra, ví dụ {t1.no_vnd}"
TOOL = {"name": NAME, "description": "Cộng (cong), trừ (tru: số đầu trừ các số sau) hay tỉ lệ phần trăm (ti_le: số đầu trên số sau) "
        "các số tiền đã có trong kết quả công cụ của câu hỏi này; cũng cộng, trừ, tỉ lệ được các số đếm (số phiếu, số chuyến, số "
        "khách) khi mọi số đều là số đếm. Kết quả có mã tN như công cụ khác: ket_qua_vnd, ket_qua_so hay ti_le_phan_tram. Gọi "
        "tinh không tính vào số lần tra.",
        "input_schema": {"type": "object", "properties": {
            "phep": {"type": "string", "enum": list(OPS)},
            "so": {"type": "array", "items": {"type": "string"}, "description":
                   "chỗ trống trỏ tới số tiền hay số đếm, ví dụ [\"{t1.no_vnd}\", \"{t2.no_vnd}\"]"},
            "so_le": {"type": "integer", "minimum": 0, "maximum": 2, "description": "số chữ số thập phân của ti_le, mặc định 1"}},
            "required": ["phep", "so"], "additionalProperties": False}}


class CalcError(ValueError):
    """Phép tính sai: `str(error)` là mã ngắn."""


def _vnd(value: object) -> int:
    if isinstance(value, bool):
        raise CalcError("bad_value")
    if isinstance(value, int):
        return value
    if isinstance(value, str) and re.fullmatch(r"-?\d{1,18}", value):
        return int(value)
    raise CalcError("bad_value")


def calculate(op: object, values: object, allowed: set[int], digits: object = 1) -> dict[str, str]:
    """`cong`: tổng; `tru`: số đầu trừ các số sau; `ti_le`: số đầu chiếm bao nhiêu phần trăm số sau (`digits` chữ số thập phân).

    `allowed` là các giá trị tiền (trị tuyệt đối) có trong kết quả công cụ và phép tính trước của lượt."""
    if op not in OPS:
        raise CalcError("bad_op")
    if not isinstance(values, list) or not 1 <= len(values) <= MAX_VALUES:
        raise CalcError("bad_values")
    numbers = [_vnd(value) for value in values]
    if any(abs(number) not in allowed for number in numbers):
        raise CalcError("value_not_from_tools")
    if op == "cong":
        return {"ket_qua_vnd": str(sum(numbers))}
    if op == "tru":
        return {"ket_qua_vnd": str(numbers[0] - sum(numbers[1:]))}
    return ratio(numbers, digits)


def ratio(numbers: list[int], digits: object) -> dict[str, str]:
    """Số đầu chiếm bao nhiêu phần trăm số sau, làm tròn `digits` chữ số thập phân (0–2)."""
    if isinstance(digits, bool) or not isinstance(digits, int) or digits not in DIGITS:
        raise CalcError("bad_digits")
    if len(numbers) != 2 or numbers[1] == 0:
        raise CalcError("bad_values")
    percent = (Decimal(numbers[0]) * 100 / Decimal(numbers[1])).quantize(DIGITS[digits], rounding=ROUND_HALF_UP)
    return {"ti_le_phan_tram": str(percent).replace(".", ",")}


def _counts(op: object, values: list[object], results: list[dict], digits: object) -> dict[str, object] | None:
    """Phép tính trên số đếm: mọi `values` là chỗ trống trỏ tới trường đếm của kết quả. Có số không phải thế thì None (đường tiền)."""
    numbers = [verify.count_at(value, results) for value in values]
    if not numbers or any(number is None for number in numbers) or op not in OPS:
        return None
    found = [number for number in numbers if number is not None]
    if op == "ti_le":
        return dict(ratio(found, digits))
    return {"ket_qua_so": sum(found) if op == "cong" else found[0] - sum(found[1:])}


def run(args: object, results: list[dict]) -> tuple[dict, bool]:
    """Một lần model gọi `tinh` → (kết quả, có phải lỗi). `results`: kết quả công cụ đã có của câu, kể cả phép tính trước."""
    if not isinstance(args, dict):
        return {"loi": "tham_so_sai"}, True
    if sum(1 for result in results if isinstance(result, dict) and RESULT_KEYS & set(result)) >= MAX_CALLS:
        return {"loi": "qua_so_lan_tinh", "goi_y": "trả lời bằng các số đã tính"}, True
    values, digits = args.get("so"), args.get("so_le", 1)
    try:
        if isinstance(values, list) and 1 <= len(values) <= MAX_VALUES:
            counted = _counts(args.get("phep"), values, results, digits)
            if counted is not None:
                return counted, False
        money, _numbers = verify.collect_values(results)
        if isinstance(values, list):
            found = [verify.money_at(value, results) for value in values]
            money = money | {abs(value) for value in found if value is not None}   # trỏ vào kết quả có thật, không phải số gõ tay
            values = [value if at is None else at for value, at in zip(values, found, strict=True)]
        return calculate(args.get("phep"), values, money, digits), False
    except CalcError as error:
        return {"loi": str(error), "goi_y": HINT}, True
