"""Khóa so dòng nguồn (booking, PS, bảo hiểm, lịch sử tab Sheet) với chuyến của một sổ web, và công tắc thôi dùng Sheet sổ nợ.

Tách từ `v7_price_queue.py` khi gỡ hàng chờ giá theo Sheet sổ nợ (đợt 3 của specs/go-ma-theo-sheet-so-no.md, 11/12/2026): hàng chờ chuyến
bộ, PS, bảo hiểm, trang Khách và bảng giá vẫn dùng các hàm này.

Tên tab được đặt theo bản tải .xlsx của Google, còn Sheets API trả tên gốc (audit 29/10/2026): bản tải bỏ "/" và "'" trong tên tab ("KHACH
A/B" thành "KHACH AB"; các ký tự khác Excel cấm trong tên sheet cũng bỏ ở đây). `name_key` so hai dạng như nhau.
"""

from __future__ import annotations

import datetime as dt
import os
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

import v7_normalize as normalize
from v7_sheet_queue import read_snapshot

DATE_WINDOW_DAYS = 3
XLSX_DROPPED = str.maketrans("", "", "/\\?*[]:'")


@lru_cache(maxsize=4096)
def _normal_name(text: str) -> str:
    return " ".join(text.translate(XLSX_DROPPED).split())


def name_key(value: Any) -> str:
    # Mở một sổ gọi hơn 11.000 lần cho vài trăm tên tab, nên nhớ kết quả theo chuỗi (hàm thuần).
    return _normal_name(str(value or ""))


def container_key(value: Any) -> str:
    """Khóa container nguồn–web; luật chung ở `v7_normalize.container_key` (số khoa học, mã ISO kèm chữ ghi chú)."""
    return normalize.container_key(value)


def iso(value: Any) -> dt.date | None:
    try:
        return dt.date.fromisoformat(str(value or "")[:10])
    except ValueError:
        return None


def money(value: Any) -> int | None:
    if type(value) is int:
        return value
    if isinstance(value, str) and re.fullmatch(r"-?[0-9]+", value.strip()):
        return int(value)
    return None


# WEB-CHINH-01, tắt máy ngày 1/12/2026: file đánh dấu này có thì Sheet sổ nợ đã thôi dùng. Nội dung là ngày thôi dùng (yyyy-mm-dd).
# API (Làm mới, Máy chạy, báo cáo tháng) và máy canh cùng đọc file này. Đặt trong /etc/webdebit để gói cấu hình (`v7-backup-config`) giữ
# nó khi dựng lại máy. Gỡ ở đợt 5 của specs/go-ma-theo-sheet-so-no.md (nhánh "đã thôi" thành mặc định).
DEBT_SHEET_OFF_PATH = os.getenv("WEBDEBIT_DEBT_SHEET_OFF_PATH") or "/etc/webdebit/debt-sheet-off"
SHEET_OFF_DATE = re.compile(r"20[0-9]{2}-[01][0-9]-[0-3][0-9]")


def debt_sheet_off(path: str | None = None) -> str | None:
    """Ngày thôi dùng Sheet sổ nợ (yyyy-mm-dd), "?" khi có file mà không đọc được ngày, None khi chưa thôi. Có file mà đọc lỗi cũng coi
    là đã thôi: hiện việc cũ như việc đang chờ hại hơn là giấu chúng."""
    try:
        with open(path or DEBT_SHEET_OFF_PATH, encoding="utf-8") as stream:
            text = stream.read(64).strip()[:10]
    except FileNotFoundError:
        return None
    except (OSError, UnicodeError):
        return "?"
    return text if SHEET_OFF_DATE.fullmatch(text) else "?"


def load_price_snapshot(path: str | Path) -> dict[str, Any]:
    """`prices.json`: bản chụp tab khách Sheet sổ nợ, đứng yên từ 1/12/2026. Chỉ còn làm lịch sử tab (chuyến bộ, trang Khách, container
    dùng lại) tới đợt 4 của specs/go-ma-theo-sheet-so-no.md."""
    return read_snapshot(path, "Sheet price snapshot")


def owners(customers: list[dict]) -> dict[str, tuple[Any, str]]:
    """Tab name -> (customer key, "name" | "alias"). Ledger names win; a name or alias on two books is dropped."""
    primary: dict[str, set] = {}
    for customer in customers:
        primary.setdefault(name_key(customer["name"]), set()).add(customer["key"])
    extra: dict[str, set] = {}
    for customer in customers:
        for alias in [customer.get("display_name"), *(customer.get("aliases") or [])]:
            if isinstance(alias, str) and alias.strip() and name_key(alias) not in primary:
                extra.setdefault(name_key(alias), set()).add(customer["key"])
    return {key: (next(iter(keys)), basis) for basis, found in (("name", primary), ("alias", extra))
            for key, keys in found.items() if len(keys) == 1}


def targets(ledger: dict) -> list[dict]:
    """Chuyến web và dòng sổ gốc (chuyến) còn sống của sổ, có container: khóa container, ngày, giá, phụ phí, tháng khóa."""
    locks = {str(row.get("month"))[:7]: row.get("locked") for row in ledger.get("month_locks", [])}
    today = str(ledger.get("today_month") or "")[:7]

    def locked(month: Any) -> bool:
        key = str(month or "")[:7]
        return locks.get(key, key != today)

    out = []
    for trip in ledger.get("trips", []):
        if trip.get("deleted") or trip.get("status") == "rejected":
            continue
        out.append({"kind": "trip", "id": trip.get("id"), "container": container_key(trip.get("container")),
                    "date": iso(trip.get("event_date")), "price": money(trip.get("unit_price_vnd")),
                    "fee": money(trip.get("other_fee_vnd")), "typed_fee": bool(trip.get("has_typed_fee")), "locked": locked(trip.get("month")),
                    "month": str(trip.get("month") or "")[:7], "total": None, "pending": trip.get("status") == "pending_review"})
    for row in ledger.get("legacy_rows", []):
        current = row.get("current") or {}
        if row.get("kind") != "trip" or current.get("deleted"):
            continue
        month = current.get("month") or row.get("month")
        out.append({"kind": "legacy", "id": row.get("id"), "container": container_key(current.get("container")),
                    "date": iso(current.get("event_date")), "price": money(current.get("unit_price_vnd")),
                    "fee": money(current.get("other_fee_vnd")), "typed_fee": bool(current.get("has_typed_fee", row.get("has_typed_fee"))), "locked": locked(month),
                    "month": str(month or "")[:7], "total": money(current.get("counted_vnd")), "pending": False})
    return [target for target in out if target["container"]]


def book_rows(snapshot: dict, customer: Any, customers: list[dict]) -> list[dict]:
    """Rows of the customer tab that belongs to this book."""
    owned = owners([{**c, "key": c["id"]} for c in customers if type(c.get("id")) is int])
    return [row for row in snapshot["rows"] if owned.get(name_key(row.get("customer_tab")), (None,))[0] == customer]
