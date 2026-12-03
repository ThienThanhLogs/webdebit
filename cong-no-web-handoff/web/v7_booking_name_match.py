"""MAY-NHAN-TEN-01 (specs/v7-khach-web.md, mục "Máy nhận tên viết khác, gợi ý sổ"): tên chủ hàng booking chưa ứng sổ nào.

Hai việc, cùng một cách so tên:

1. `variant_book`: máy tự nhận tên khi chỉ là **cách viết khác của cùng một tên và cùng số** (thêm chữ Hán, mã HTH/TTH, dấu cách,
   đuôi mặt hàng của tên sổ), đúng một sổ đi biển khớp. Số đuôi khác thì không nhận: nhiều khách có sổ riêng cho từng số booking
   (đo trên `hao` 3/12/2026: luật cùng tên cùng số đúng 15/15 tên, luật bỏ số đuôi nhầm 14/42).
2. `suggest_book`: gợi ý sổ cho trang Khách khi không tự nhận được: cùng tên gốc, rồi lọc và xếp theo mặt hàng, nơi đi, shipper của
   các chuyến đã vào sổ. Chỉ gợi ý, người bấm Gán; không cùng tên gốc thì không gợi ý (nơi đi, shipper hay dùng chung nhiều khách).

Không đọc file, không gọi DB: hàm thuần trên danh sách sổ và các dòng booking đã đọc.
"""

from __future__ import annotations

import re
import unicodedata
from collections import Counter
from collections.abc import Iterable
from typing import Any, NamedTuple

MIN_BASE = 3   # tên gốc ngắn hơn (KK, A) quá dễ trùng nhầm
_CODE = re.compile(r"\b(?:HTH|TTH)\s*\d+\b")


def fold(value: Any) -> str:
    """Viết hoa, bỏ dấu (Đ thành D), gộp khoảng trắng."""
    text = unicodedata.normalize("NFD", str(value or "")).replace("đ", "d").replace("Đ", "D")
    return " ".join("".join(char for char in text if unicodedata.category(char) != "Mn").upper().split())


class NameKey(NamedTuple):
    base: str                 # chữ cái của tên, bỏ mã HTH/TTH, chữ Hán, số, dấu: "KHÁCH GIẢ 阿 318" → "KHACHGIA"
    ends: frozenset[int]      # vị trí cuối từng từ trong `base`, để "AGI" (A GI) không là đầu của "AGIANG" (A GIANG)
    numbers: frozenset[str]   # mọi nhóm số, kể cả số của mã HTH, bỏ số 0 đầu


def name_key(value: Any) -> NameKey:
    text = fold(value)
    words = re.findall(r"[A-Z]+", _CODE.sub(" ", text))
    ends, total = set(), 0
    for word in words:
        total += len(word)
        ends.add(total)
    return NameKey("".join(words), frozenset(ends), frozenset(str(int(group)) for group in re.findall(r"\d+", text)))


def same_name(a: NameKey, b: NameKey) -> bool:
    """Cùng tên gốc: bằng nhau, hoặc tên ngắn là đầu tên dài tới hết một từ ("KHACH GIA" và "KHACH GIA 321- VIET DUA")."""
    if len(a.base) < MIN_BASE or len(b.base) < MIN_BASE:
        return False
    if a.base == b.base:
        return True
    long, short = (a, b) if len(a.base) > len(b.base) else (b, a)
    return long.base.startswith(short.base) and len(short.base) in long.ends


def _upper(value: Any) -> str:
    return " ".join(unicodedata.normalize("NFC", str(value or "")).strip().upper().split())


def fits(customer: dict[str, Any], family: str) -> bool:
    """Sổ đang hoạt động, chưa lưu trữ, đúng đường: sổ đi bộ không nhận chuyến biển, sổ đi biển không nhận chuyến bộ."""
    return customer.get("status") == "active" and not customer.get("archived") \
        and customer.get("transport_mode") != ("BO" if family == "BIEN" else "CANG")


def book_labels(customers: Iterable[dict[str, Any]], aliases: dict[str, str] | None = None) -> dict[int, list[str]]:
    """Các tên dẫn chuyến vào từng sổ: tên sổ, tên khách, tên gán trên web, tên trong bảng ghép (WEB_GHEP_KHACH) trỏ vào sổ."""
    labels: dict[int, list[str]] = {}
    by_name: dict[str, list[int]] = {}
    for customer in customers:
        if not isinstance(customer, dict) or type(customer.get("id")) is not int or not isinstance(customer.get("name"), str):
            continue
        own = [customer["name"], customer.get("display_name"), *(customer.get("booking_names") or ())]
        labels[customer["id"]] = [label for label in own if isinstance(label, str) and label.strip()]
        for label in labels[customer["id"]][:2]:
            by_name.setdefault(_upper(label), []).append(customer["id"])
    for owner, book in (aliases or {}).items():
        for customer_id in by_name.get(_upper(book), ()):
            labels[customer_id].append(owner)
    return labels


class Matcher:
    """Tên các sổ đi biển đã tính sẵn khóa, dùng cho mọi dòng của một lượt hàng chờ."""

    def __init__(self, customers: Iterable[dict[str, Any]], aliases: dict[str, str] | None = None):
        customers = [c for c in customers if isinstance(c, dict)]
        labels = book_labels(customers, aliases)
        self.keys = [(c, [name_key(label) for label in labels.get(c["id"], ())]) for c in customers
                     if type(c.get("id")) is int and fits(c, "BIEN")]
        self._memo: dict[str, dict[str, Any] | None] = {}

    def variant_book(self, owner: str) -> dict[str, Any] | None:
        """Sổ duy nhất có tên cùng tên gốc và chứa mọi số của `owner`; tên không có số, hay khớp hai sổ trở lên: None."""
        if owner not in self._memo:
            key = name_key(owner)
            hits = {c["id"]: c for c, keys in self.keys if key.numbers
                    and any(key.numbers <= other.numbers and same_name(key, other) for other in keys)}
            self._memo[owner] = next(iter(hits.values())) if len(hits) == 1 else None
        return self._memo[owner]


class Profile:
    """Những gì chuyến biển đã vào một sổ cho biết: tên chủ hàng, mặt hàng, nơi đi, shipper."""

    def __init__(self) -> None:
        self.owners: set[str] = set()
        self.commodities: Counter = Counter()
        self.origins: set[str] = set()
        self.shippers: set[str] = set()
        self.trips = 0


def profiles(items: Iterable[dict[str, Any]], unknown_commodity: Iterable[str] = ()) -> dict[int, Profile]:
    """Hồ sơ từng sổ từ các dòng hàng chờ biển đã ứng sổ (`customer_id`). Mặt hàng "KHÁC", "(CHƯA GHI)" không tính."""
    skip = {fold(value) for value in unknown_commodity}
    out: dict[int, Profile] = {}
    for item in items:
        book = item.get("customer_id")
        if type(book) is not int or item.get("status") != "READY":
            continue
        profile = out.setdefault(book, Profile())
        profile.trips += 1
        if item.get("customer_name"):
            profile.owners.add(_upper(item["customer_name"]))
        if (commodity := fold(item.get("commodity"))) and commodity not in skip:
            profile.commodities[commodity] += 1
        if item.get("origin"):
            profile.origins.add(_upper(item["origin"]))
        if item.get("shipper"):
            profile.shippers.add(_upper(item["shipper"]))
    return out


def suggest_book(owner: str, family: str, customers: Iterable[dict[str, Any]], books: dict[int, Profile],
                 labels: dict[int, list[str]], seen: dict[str, set[str]] | None = None) -> dict[str, Any] | None:
    """Sổ gợi ý cho một tên chủ hàng chưa có sổ, kèm lý do; None khi không có sổ nào cùng tên gốc hay hai sổ ngang nhau.

    `seen`: các chuyến của tên này (chỉ chuyến biển): `commodities`, `origins`, `shippers`. Sổ cùng tên gốc mà khác mặt hàng thì bỏ.
    Sổ đã có chuyến thì phải trùng nơi đi hay shipper; sổ chưa có chuyến nào chỉ cần cùng tên (và không khác mặt hàng).
    Lý do: `name`, `number` (cùng số), `commodity`, `origin`, `shipper`. Tên sổ ghi số khác số booking thì `numbers` nêu hai số,
    vì nhiều khách có sổ riêng cho từng số."""
    key = name_key(owner)
    seen = seen or {}
    mine = {name: {(fold if name == "commodities" else _upper)(value) for value in seen.get(name) or ()} for name in ("commodities", "origins", "shippers")}
    ranked = []
    for customer in customers:
        if type(customer.get("id")) is not int or not fits(customer, family):
            continue
        profile = books.get(customer["id"]) or Profile()
        names = [name_key(label) for label in (*labels.get(customer["id"], ()), *profile.owners) if _upper(label) != _upper(owner)]
        same = [other for other in names if same_name(key, other)]
        if not same:
            continue
        reasons = ["name"]
        if key.numbers and any(key.numbers <= other.numbers for other in same):
            reasons.append("number")
        if family == "BIEN":
            book = fold(customer.get("commodity")) or (profile.commodities.most_common(1)[0][0] if profile.commodities else "")
            if book and mine["commodities"]:
                if book not in mine["commodities"]:
                    continue
                reasons.append("commodity")
            if mine["origins"] & profile.origins:
                reasons.append("origin")
            if mine["shippers"] & profile.shippers:
                reasons.append("shipper")
            if profile.trips and not {"origin", "shipper"} & set(reasons):
                continue
        ranked.append((len(reasons), "number" in reasons, profile.trips, customer, reasons))
    ranked.sort(key=lambda row: row[:3], reverse=True)
    if not ranked or (len(ranked) > 1 and ranked[0][:2] == ranked[1][:2]):
        return None
    _, _, _, customer, reasons = ranked[0]
    book_numbers = name_key(customer["name"]).numbers
    differ = bool(key.numbers and book_numbers and not key.numbers <= book_numbers)
    return {"customer_id": customer["id"], "reasons": reasons,
            "numbers": {"book": sorted(book_numbers, key=int), "owner": sorted(key.numbers, key=int)} if differ else None}
