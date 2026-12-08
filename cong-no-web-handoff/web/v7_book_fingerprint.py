"""TEN-MAT-HANG-01 (B3, specs/v7-ten-mat-hang.md): gợi ý sổ theo dấu vân cho chuyến booking bị giữ vì khác mặt hàng.

Mỗi sổ đi biển có bảng đếm các đặc trưng của những dòng booking máy đã đưa vào sổ (`COMMODITY_OK`): tên chủ hàng, tên gốc, số
khách, nơi đi, nơi đến, tuyến, hãng tàu, shipper, mặt hàng, loại sầu riêng. Điểm một sổ cho một dòng theo Bayes ngây thơ, như phép đo
8/12/2026 (đoán đúng sổ trong ba gợi ý 97,8%). Chỉ để xếp gợi ý: máy không tự đưa chuyến theo dấu vân (mục B4 của quyết định).
Không đọc file, không gọi DB.
"""

from __future__ import annotations

import math
import threading
from collections import Counter
from typing import Any

from v7_booking_name_match import _upper as _name
from v7_booking_name_match import name_key
from v7_booking_name_split import sea_book

TOP = 3
SMOOTH = 0.1
# Đặc trưng → lý do hiện cho người (mặt hàng, loại sầu riêng không nêu: ô chọn chỉ có sổ cùng mặt hàng).
REASONS = {"owner": "cùng tên", "base": "cùng tên", "numbers": "cùng số khách", "origin": "cùng nơi đi",
           "destination": "cùng nơi đến", "carrier": "cùng hãng tàu", "shipper": "cùng shipper"}


def features(row: dict[str, Any]) -> list[tuple[str, str]]:
    """Các cặp (đặc trưng, giá trị) có giá trị của một dòng booking."""
    key = name_key(row.get("customer_name"))
    origin, destination = _name(row.get("origin")), _name(row.get("destination"))
    pairs = [("owner", _name(row.get("customer_name"))), ("base", key.base), *(("numbers", n) for n in sorted(key.numbers)),
             ("origin", origin), ("destination", destination),
             ("route", f"{origin}>{destination}" if origin and destination else ""), ("carrier", _name(row.get("carrier"))),
             ("shipper", _name(row.get("shipper"))), ("commodity", _name(row.get("commodity"))),
             ("durian", _name(row.get("durian_type")))]
    return [(feature, value) for feature, value in pairs if value]


class Ranker:
    """Bảng đếm theo sổ, dựng một lần cho một bản hàng chờ."""

    def __init__(self, items: list[dict[str, Any]]):
        self.trips: Counter = Counter()
        self.counts: dict[int, Counter] = {}
        self.values: dict[str, set[str]] = {}
        for row in items:
            book = row.get("customer_id")
            if row.get("status") != "READY" or row.get("book_match") != "COMMODITY_OK" or type(book) is not int:
                continue
            self.trips[book] += 1
            seen = self.counts.setdefault(book, Counter())
            for pair in features(row):
                seen[pair] += 1
                self.values.setdefault(pair[0], set()).add(pair[1])
        self.total = sum(self.trips.values())

    def score(self, book: int, pairs: list[tuple[str, str]]) -> float:
        n, seen = self.trips[book], self.counts[book]
        value = math.log(n / self.total)
        for feature, item in pairs:
            known = self.values.get(feature, ())
            if item in known:   # giá trị chưa gặp ở sổ nào thì không cho biết gì
                value += math.log((seen[(feature, item)] + SMOOTH) / (n + SMOOTH * (len(known) + 1)))
        return value

    def suggest(self, row: dict[str, Any], customers: list[dict[str, Any]], exclude: int | None) -> list[dict[str, Any]]:
        """Tối đa ba sổ đi biển cùng mặt hàng với dòng (trừ sổ `exclude`), sổ đã có chuyến, điểm cao trước, kèm lý do."""
        commodity = _name(row.get("commodity"))
        if not commodity:
            return []
        pairs = features(row)
        books = [c for c in customers if sea_book(c) and c["id"] != exclude and self.trips[c["id"]]
                 and _name(c.get("commodity")) == commodity]
        ranked = sorted(books, key=lambda c: (-self.score(c["id"], pairs), c["id"]))[:TOP]
        out = []
        for customer in ranked:
            seen = self.counts[customer["id"]]
            reasons = list(dict.fromkeys(REASONS[f] for f, v in pairs if f in REASONS and seen[(f, v)]))
            out.append({"id": customer["id"], "name": customer.get("name"), "commodity": customer.get("commodity"),
                        "version": customer.get("version"), "reasons": reasons})
        return out


_HELD: list = [None, None]   # [hàng chờ, bảng đếm]: dựng lại khi hàng chờ đổi (cùng khóa bộ nhớ với `cached_queue`)
_LOCK = threading.Lock()


def ranker_for(queue: dict[str, Any]) -> Ranker:
    with _LOCK:
        if _HELD[0] is queue:
            return _HELD[1]
    ranker = Ranker(queue.get("items") or [])
    with _LOCK:
        _HELD[:] = [queue, ranker]
    return ranker


def needs_suggestion(row: dict[str, Any]) -> bool:
    """Dòng chờ ở sổ này vì khác mặt hàng sổ: chuyến mới hay khác sổ, máy không tự đưa vào."""
    return row.get("book_match") == "COMMODITY_MISMATCH" and row.get("sync_state") in ("NEW", "CONFLICT")
