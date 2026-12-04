"""Sổ còn việc của trang Việc cần làm (VIEC-DOI-CHIEU-01), cho công cụ `viec_can_lam` của bot (ZALO-BOT-01, chốt 4/12/2026).

Trang và số trên menu đếm trong trình duyệt: `InboxTable.books` (`preview/viec-can-lam-table.js`) từ hộp chờ (`/api/v7/inbox`),
việc chờ của Tổng quan (`/api/v7/dashboard`) và sổ chưa phân loại (`/api/v7/dashboard/debt`); tab Số nợ lệch đếm bằng
`DoiChieuModel.openIds`. Bản Python này chép đúng hai phép đếm đó (đếm sổ, không phải tiền) và có test so với chính hàm JS trên cùng
dữ liệu giả (`tests/golden/viec-can-lam-so.json`), để bot nói đúng số menu và trang đang hiện.
"""

from __future__ import annotations

from . import mat_hang

# Ba nhóm cột của bảng Dọn chi tiết, cùng thứ tự với `groups` của trang.
GROUPS = (
    ("tien_vao_so", ("receipts", "prices", "missing", "removed")),
    ("chuyen", ("trips_new", "trips_check", "pending")),
    ("thiet_lap_so", ("baseline", "commodity", "transport", "ps", "text_diff")),
)
KEYS = tuple(key for _group, keys in GROUPS for key in keys)
# Tên việc bot nói, theo chữ của trang.
WORDS = {"receipts": "phieu_thu_tu_sheet", "prices": "gia_tu_sheet", "missing": "chuyen_chua_gia", "removed": "chuyen_sheet_da_xoa",
         "trips_new": "chuyen_moi_tu_sheet", "trips_check": "chuyen_can_xem", "pending": "chuyen_cho_kiem",
         "baseline": "chua_co_so_du_dau", "commodity": "chua_ghi_mat_hang", "transport": "chua_ghi_cang_bo",
         "ps": "phu_phi_ps", "text_diff": "o_chu_khac_sheet"}


def _int(value: object) -> int:
    return value if isinstance(value, int) and not isinstance(value, bool) else 0


def count(book: dict, key: str) -> int:
    """Như `count` của trang: ô là số, hoặc khối `{count}` / `{ready, review}`; thiếu là 0."""
    value = book.get(key)
    if isinstance(value, dict):
        return _int(value["count"]) if value.get("count") is not None else _int(value.get("ready")) + _int(value.get("review"))
    return _int(value)


def unsorted(debt: object) -> list[dict]:
    """Sổ "Chưa phân loại" như menu: thiếu mặt hàng, hay sầu riêng chưa ghi cảng/bộ."""
    rows = (debt or {}).get("customers") if isinstance(debt, dict) else None
    return [row for row in rows or [] if isinstance(row, dict)
            and mat_hang.commodity_key(row.get("commodity"), row.get("transport_mode")) == mat_hang.UNSORTED]


def books(data: object, dashboard: object, unsorted_rows: list[dict], show_matched: bool = False) -> list[dict]:
    """`InboxTable.books`: sổ còn ít nhất một việc. Mặc định như menu: bỏ sổ đã khớp Sheet, và chuyến chưa giá của sổ đó."""
    data = data if isinstance(data, dict) else {}
    found: dict[object, dict] = {}
    for book in data.get("books") or []:
        if isinstance(book, dict) and (show_matched or not book.get("sheet_matched")):
            found[book.get("customer_id")] = dict(book)

    def add(items: object, key: str) -> None:
        for item in items or []:
            if isinstance(item, dict):
                row = found.setdefault(item.get("customer_id"), {"customer_id": item.get("customer_id")})
                row[key] = item["count"] if item.get("count") is not None else 1

    reconcile = data.get("reconcile") if isinstance(data.get("reconcile"), dict) else {}
    settled = set() if show_matched else set(reconcile.get("matched_ids") or [])
    todo = dashboard.get("todo") if isinstance(dashboard, dict) and isinstance(dashboard.get("todo"), dict) else None
    if todo is not None:
        add([item for item in todo.get("missing_price") or [] if isinstance(item, dict) and item.get("customer_id") not in settled], "missing")
        add(todo.get("pending_review"), "pending")
        add(todo.get("no_baseline"), "baseline")
    add([row for row in unsorted_rows if not row.get("commodity")], "commodity")
    add([row for row in unsorted_rows if row.get("commodity")], "transport")
    return [book for book in found.values() if any(count(book, key) for key in KEYS)]


AHEAD_CHECK = frozenset({"ahead_old", "ahead_other_book"})


def open_ids(reconcile: object) -> set:
    """`DoiChieuModel.openIds`: khách của tab Số nợ lệch phải xem. Bỏ sổ tạo trên web, khách máy đã sửa, web đi trước (trừ khi
    có chuyến để lâu hay Sheet ghi ở tab sổ khác: vẫn phải xem)."""
    rows = reconcile.get("customers") if isinstance(reconcile, dict) else None
    found = set()
    for row in rows or []:
        if not isinstance(row, dict):
            continue
        reason = row.get("reason")
        check = any(isinstance(hint, dict) and hint.get("kind") in AHEAD_CHECK for hint in row.get("hints") or [])
        ahead = (reason == "WEB_AHEAD" or (reason == "FIXED" and row.get("status") != "KHOP")) and not check
        done = reason in ("FIXED", "BOOK_CREATED")
        if reason != "WEB_BOOK" and (check or (not done and not ahead)) and row.get("customer_id"):
            found.add(row["customer_id"])
    return found


def rank(book: dict) -> int:
    """Thứ tự của bảng Dọn chi tiết: sổ có chuyến Sheet đã xóa trước, rồi nhiều tiền phiếu thu sẵn sàng, nhiều chuyến chưa giá."""
    receipts = book.get("receipts") if isinstance(book.get("receipts"), dict) else {}
    ready = receipts.get("ready_amount_vnd")
    amount = int(ready) if isinstance(ready, str) and ready.lstrip("-").isdigit() else 0
    money = any(count(book, key) for key in GROUPS[0][1])
    return (1_000_000 if count(book, "removed") else 0) + amount // 100_000 + count(book, "missing") + (1 if money else 0)

