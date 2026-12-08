"""TEN-MAT-HANG-01 (specs/v7-ten-mat-hang.md, B1–B2): một tên chủ hàng booking dẫn chuyến vào nhiều sổ theo mặt hàng.

Một khách có nhiều sổ theo mặt hàng (sầu riêng, chuối...) mà booking ghi cùng một tên cho mọi mặt hàng. Tên dẫn tới mọi sổ có
đường nối với nó (tên booking gán trên web, bảng WEB_GHEP_KHACH, tên sổ, tên khách, máy nhận tên viết khác); máy chọn sổ cùng mặt
hàng với dòng khi chỉ có đúng một sổ như vậy. Không đọc file, không gọi DB: hàm thuần trên danh sách sổ.
"""

from __future__ import annotations

from typing import Any

from v7_booking_name_match import Matcher
from v7_booking_name_match import _upper as _name


def sea_book(customer: Any) -> bool:
    """Sổ nhận chuyến biển: đang hoạt động, chưa lưu trữ, không ghi là đi bộ."""
    return isinstance(customer, dict) and type(customer.get("id")) is int and customer.get("status") == "active" \
        and not customer.get("archived") and customer.get("transport_mode") != "BO"


def can_share(a: dict[str, Any], b: dict[str, Any]) -> bool:
    """Hai sổ chung được một tên: đều có mặt hàng, không sổ nào đi bộ, khác mặt hàng (như DB `set_booking_name`)."""
    first, second = _name(a.get("commodity")), _name(b.get("commodity"))
    return bool(first and second) and first != second and "BO" not in (a.get("transport_mode"), b.get("transport_mode"))


class Routes:
    """Tên chủ hàng → mọi sổ đi biển tên đó dẫn tới."""

    def __init__(self, customers: list[dict[str, Any]], sheet_aliases: dict[str, Any] | None, matcher: Matcher | None = None):
        self.books = [c for c in customers if sea_book(c) and isinstance(c.get("name"), str)]
        self.sheet_aliases = {_name(key): _name(book) for key, book in (sheet_aliases or {}).items()
                              if isinstance(key, str) and isinstance(book, str)}
        self.matcher = matcher
        self.by_label: dict[str, list[dict[str, Any]]] = {}
        self.by_booking_name: dict[str, list[dict[str, Any]]] = {}
        for customer in self.books:
            for label in {_name(customer["name"]), _name(customer.get("display_name"))} - {""}:
                self.by_label.setdefault(label, []).append(customer)
            for name in customer.get("booking_names") or ():
                if isinstance(name, str) and _name(name):
                    self.by_booking_name.setdefault(_name(name), []).append(customer)

    def books_of(self, owner: Any) -> list[dict[str, Any]]:
        """Mọi sổ đi biển mà tên `owner` dẫn tới, theo thứ tự gặp, không trùng."""
        key = _name(owner)
        if not key:
            return []
        found = [*self.by_booking_name.get(key, ()), *self.by_label.get(key, ())]
        target = self.sheet_aliases.get(key)
        if target:
            found += self.by_label.get(target, [])
        if self.matcher is not None and (variant := self.matcher.variant_book(target or key)) is not None and sea_book(variant):
            found.append(variant)
        unique: dict[int, dict[str, Any]] = {}
        for customer in found:
            unique.setdefault(customer["id"], customer)
        return list(unique.values())

    def book_for(self, owner: Any, commodity: str) -> dict[str, Any] | None:
        """Sổ duy nhất cùng mặt hàng `commodity` (đã chuẩn hóa, đã biết) trong các sổ tên dẫn tới; không có hay nhiều sổ thì None."""
        same = [c for c in self.books_of(owner) if commodity and _name(c.get("commodity")) == commodity]
        return same[0] if len(same) == 1 else None

    def split_books(self, owner: Any) -> list[int]:
        """Mã các sổ tên dẫn tới khi đó là một khách tách sổ theo mặt hàng: từ hai sổ, mọi đôi `can_share`; không thì rỗng
        (tên dẫn tới một sổ, hay hai sổ không phân được theo mặt hàng: giữ luật chọn sổ cũ, tên web thắng bảng ghép)."""
        books = self.books_of(owner)
        if len(books) < 2 or not all(can_share(a, b) for i, a in enumerate(books) for b in books[i + 1:]):
            return []
        return [c["id"] for c in books]
