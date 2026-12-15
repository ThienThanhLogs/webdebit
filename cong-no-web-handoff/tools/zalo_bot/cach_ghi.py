"""Cách ghi tên sổ, ngày và số trả dư trong kết quả công cụ, để mọi bộ trả lời viết giống web (ZALO-BOT-01 "Ba lỗi cách ghi", 16/12/2026).

Sửa ở kết quả công cụ chứ không ở lời dặn: model không nêu được ngày hay tên mà kết quả không có.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

# Khóa mang mã sổ và khóa mang tên của chính sổ đó trong kết quả công cụ.
BOOK_KEYS, NAME_KEYS = ("khach_id", "customer_id", "book_id", "id"), ("ten", "name", "customer")


def web_names(node: Any, shown: Callable[[int, str], str | None]) -> Any:
    """Kết quả công cụ với tên sổ như web đang hiện. API trả tên lúc lập sổ ở Tổng quan, Bảng thu, Báo cáo tháng…, nên cùng một khách có hai
    tên giữa hai câu. `shown(mã sổ, chữ)` trả tên web khi chữ đúng là tên cũ của mã sổ đó, không thì None: chữ khác giữ nguyên."""
    if isinstance(node, list):
        return [web_names(item, shown) for item in node]
    if not isinstance(node, dict):
        return node
    out = {key: web_names(value, shown) for key, value in node.items()}
    books = [book for key in BOOK_KEYS if isinstance(book := node.get(key), int) and not isinstance(book, bool)]
    for key in NAME_KEYS:
        text = node.get(key)
        if isinstance(text, str):
            out[key] = next((name for book in books if (name := shown(book, text))), text)
    return out


def fact_day(value: object, exact: object) -> object:
    """Ngày của một việc trong sổ; sổ chỉ biết tháng (`exact` false, API trả ngày cuối tháng) thì "YYYY-MM", để không câu nào nêu được ngày."""
    return value[:7] if exact is False and isinstance(value, str) else value


def last_paid(row: dict) -> dict:
    """Lần trả gần nhất của một khách. Cờ `tra_lan_cuoi_chinh_xac` chỉ có khi sổ chỉ biết tháng: danh sách 40 khách vốn sát trần ký tự."""
    exact = row.get("last_receipt_exact")
    return {"tra_lan_cuoi": fact_day(row.get("last_receipt_date"), exact), **({"tra_lan_cuoi_chinh_xac": False} if exact is False else {})}


def credit(value: object) -> dict:
    """Số dư âm của khách trả dư → `tra_du_vnd` dương để viết "trả dư 2.500.000 đ", không "dư -2.500.000 đ"; không dư thì không có khóa."""
    return {"tra_du_vnd": value[1:]} if isinstance(value, str) and re.fullmatch(r"-[1-9]\d{0,17}", value) else {}


def credit_rows(todo: object) -> object:
    """Khối việc chờ của Tổng quan với danh sách khách trả dư ghi bằng `tra_du_vnd`."""
    if not isinstance(todo, dict) or not isinstance(todo.get("credit"), list):
        return todo
    rows = [{key: value for key, value in row.items() if key != "credit_vnd"} | credit(row.get("credit_vnd")) if isinstance(row, dict) else row
            for row in todo["credit"]]
    return {**todo, "credit": rows}
