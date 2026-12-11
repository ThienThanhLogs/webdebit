"""Luật đọc ngày và tham chiếu của phiếu thu ghi theo Sheet sổ nợ (THU-SHEET-01).

Hàng chờ phiếu thu theo Sheet (nút "Ghi … phiếu thu từ Sheet", máy, phiếu không ngày) đã gỡ ở đợt 3 của
specs/go-ma-theo-sheet-so-no.md (11/12/2026). Phiếu đã ghi vẫn mang tham chiếu và đuôi ghi chú dưới đây: SQL `_legacy_pay_date`
và Bảng thu (BANG-THU-01) đọc ngày giống hệt `pay_date` (`tests/test_v7_bang_thu.py`, `tools/test_pg_v7_backend_bang_thu.py`).
"""

from __future__ import annotations

import datetime as dt
import re
from typing import Any

SERIAL = re.compile(r"[0-9]{5}(?:\.0+)?")
DAY_FIRST = re.compile(r"(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)")
# Ngày nằm giữa ghi chú ("DA TT 30/10/2026", kiểm Sheet 3/11/2026); không nhận khi dính chữ số phía trước ("22210/2026").
DAY_FIRST_ANYWHERE = re.compile(r"(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)")
ISO = re.compile(r"(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)")


def pay_date(note: Any) -> dt.date | None:
    """Date cell (serial), a date at the start of the note, else the first dd/mm/yyyy inside it; anything else is no date."""
    text = str(note or "").strip()
    try:
        if SERIAL.fullmatch(text):
            return dt.date(1899, 12, 30) + dt.timedelta(days=int(text.split(".")[0]))
        if match := ISO.match(text):
            year, month, day = map(int, match.groups())
        elif match := DAY_FIRST.match(text) or DAY_FIRST_ANYWHERE.search(text):
            day, month, year = map(int, match.groups())
        else:
            return None
        return dt.date(year, month, day)
    except (ValueError, OverflowError):
        return None


def reference(note: str) -> str:
    return ("Sheet: " + note if note else "Sheet")[:500]


def review_reference(source: str) -> str:
    return "Sheet #" + source + ": "


# Đuôi ghi chú của phiếu máy đối soát ghi khi dòng Sheet không ngày (ngày cuối tháng khối). Máy đã gỡ ngày 10/12/2026 (đợt 2 của
# specs/go-ma-theo-sheet-so-no.md) nhưng phiếu cũ còn mang đuôi này: SQL `get_receipt_book` (Bảng thu) nhận và bỏ đúng chuỗi này.
NO_DATE_NOTE = " · ngày theo cuối tháng khối Sheet"
