"""Doanh thu cả năm theo loại hàng, đường, khách và tháng (DOANH-THU-01, specs/doanh-thu-ca-nam.md).

Tính trong lượt so sổ web với booking mỗi giờ (`v7_booking_check.run_web_safely`): lượt đó đã đọc sổ mọi khách và ghép từng chuyến với
booking, nên không đọc DB hay booking thêm. Chỉ đọc sổ; ghi `doanh-thu.json` (mode 600, có tên sổ và số tiền) để API trả cho quản lý.

- Doanh thu của một sổ trong một tháng là Phát sinh của tháng đó (`charges_vnd` của `get_ledger`, cùng số Tổng quan, Báo cáo tháng): tiền
  ghi nợ cho khách, gồm phụ phí và VAT, theo tháng nợ của chuyến. Không phải tiền đã thu.
- Tiền từng chuyến vào loại hàng và đường của chuyến. Phần Phát sinh không nằm ở chuyến nào (dòng "VAT", "THUE", dòng trống số cont,
  điều chỉnh cả tháng) thành một dòng `goods` None. Vì vậy cộng mọi dòng của một sổ, một tháng luôn bằng đúng Phát sinh.
- Một chuyến là một cont. Dòng ghép được booking luôn đếm; dòng không ghép được mà cùng container đã đếm ở dòng khác quanh ngày đó là
  chuyến ghi hai lần hay phí thu thêm: không đếm thêm cont, tiền giữ nguyên vì sổ vẫn đang tính.
- Loại hàng, đường biển hay bộ lấy ở dòng booking đã ghép; không ghép được thì theo sổ. Sổ chỉ ghi "Sầu riêng", tươi hay đông lạnh chỉ có ở
  booking, nên chuyến sầu riêng không rõ loại đứng riêng, không đoán.
"""

from __future__ import annotations

import datetime as dt
from collections import defaultdict
from typing import Any

import v7_trip_source_match as match
from v7_normalize import normalized

VERSION = 1
FILE = "doanh-thu.json"
# Tên mặt hàng (bỏ dấu, viết hoa) của booking và của sổ -> mã; mặt hàng khác là "khac". Chữ hiện trên trang ở doanh-thu-model.js.
GOODS = {"CHUOI": "chuoi", "SAU RIENG": "sau", "THANH LONG": "thanh_long", "DUA": "dua", "XOAI": "xoai", "MIT": "mit"}
NO_GOODS = "CHUA GHI"   # booking để trống tên hàng: "(CHƯA GHI)"
DURIAN = {"fresh": "sau_tuoi", "frozen": "sau_dong"}
ROUTES = {"BIEN": "bien", "BO": "bo"}


def ledger_money(ledger: dict[str, Any]) -> dict[str, Any]:
    """Tiền của một sổ (`get_ledger`): từng dòng chuyến theo khóa `loại:id` như `web_rows`, và Phát sinh từng tháng.

    Chuyến web: `amount_vnd` đã gồm phụ phí và VAT, trống khi chưa có giá hoặc chờ kiểm. Dòng sổ gốc: `counted_vnd` cộng VAT; đơn giá
    trống mà tính 0 là chưa có giá, đơn giá 0 là có giá (như Báo cáo tháng)."""
    lines: dict[str, dict[str, Any]] = {}
    for trip in ledger.get("trips") or ():
        lines[f"trip:{trip.get('id')}"] = {"amount": int(trip.get("amount_vnd") or 0), "unpriced": trip.get("amount_vnd") is None}
    for row in ledger.get("legacy_rows") or ():
        current = row.get("current") or {}
        if row.get("kind") == "trip":
            counted = int(current.get("counted_vnd") or 0)
            lines[f"legacy:{row.get('id')}"] = {"amount": counted + int(row.get("vat_vnd") or 0),
                                               "unpriced": current.get("unit_price_vnd") is None and counted == 0}
    return {"lines": lines, "charges": {str(item["month"])[:7]: int(item["charges_vnd"]) for item in ledger.get("months") or ()}}


def goods_of(source: dict[str, Any] | None, book: dict[str, Any]) -> str:
    """Mã loại hàng: booking trước, booking không ghi thì theo mặt hàng của sổ, không có cả hai là "chua_ghi"."""
    for name, kind in (((source or {}).get("commodity"), (source or {}).get("durian_type")), (book.get("commodity"), None)):
        key = normalized(str(name or ""))
        if key and key != NO_GOODS:
            code = GOODS.get(key, "khac")
            return DURIAN.get(str(kind), code) if code == "sau" else code
    return "chua_ghi"


def _same_trip(a: tuple[str | None, str], b: tuple[str | None, str]) -> bool:
    """Hai dòng (ngày, tháng nợ) cùng container có thể là một chuyến: lệch không quá 3 ngày, thiếu ngày thì cùng tháng nợ."""
    return match.days(a[0], b[0]) <= match.PAIR_DAYS if a[0] and b[0] else a[1] == b[1]


def counted_rows(sheet: list[dict[str, Any]], s_pair: dict[int, int]) -> set[int]:
    """Chỉ số các dòng sổ được đếm là một cont."""
    seen: dict[str, list[tuple[str | None, str]]] = defaultdict(list)
    counted = set()
    for i in sorted(range(len(sheet)), key=lambda i: (i not in s_pair, not sheet[i]["amount"], i)):   # ghép booking trước, rồi dòng có tiền
        row = sheet[i]
        here = (row["date"], row["month"])
        if i in s_pair or (match.trip_like(row["cont"]) and not any(_same_trip(here, other) for other in seen[row["cont"]])):
            counted.add(i)
            seen[row["cont"]].append(here)
    return counted


def build(books: list[dict[str, Any]], sheet: list[dict[str, Any]], source: list[dict[str, Any]], s_pair: dict[int, int],
          now: dt.datetime) -> dict[str, Any]:
    """`books` là sổ của lượt mỗi giờ kèm `money` (`ledger_money`) và `commodity`; `sheet`, `source`, `s_pair` là dòng sổ, chuyến booking và
    kết quả ghép của `v7_booking_check`."""
    by_id = {book["id"]: book for book in books}
    cells: dict[tuple[Any, str, str | None, str | None], list[int]] = defaultdict(lambda: [0, 0, 0])   # cont, cont chưa giá, tiền
    placed: dict[tuple[Any, str], int] = defaultdict(int)
    counted = counted_rows(sheet, s_pair)
    for i, row in enumerate(sheet):
        if i not in s_pair and not match.trip_like(row["cont"]):
            continue   # "VAT", "THUE", ghi chú phí: vào phần không gắn cont
        book = by_id[row["customer_id"]]
        trip = source[s_pair[i]] if i in s_pair else None
        line = book["money"]["lines"][row["row"]]
        route = ROUTES.get((trip["family"] if trip else match.family_of(row["mode"])) or "", "khac")
        cell = cells[row["customer_id"], row["month"], goods_of(trip, book), route]
        cell[0] += i in counted
        cell[1] += i in counted and line["unpriced"]
        cell[2] += line["amount"]
        placed[row["customer_id"], row["month"]] += line["amount"]
    for book in books:
        months = book["money"]["charges"]
        for month in {*months, *(month for owner, month in placed if owner == book["id"])}:
            if rest := months.get(month, 0) - placed.get((book["id"], month), 0):
                cells[book["id"], month, None, None][2] += rest
    rows = [{"customer_id": customer, "month": month, "goods": goods, "route": route, "conts": conts, "unpriced": unpriced, "amount_vnd": str(amount)}
            for (customer, month, goods, route), (conts, unpriced, amount) in cells.items() if conts or amount]
    rows.sort(key=lambda row: (row["month"], row["customer_id"], row["goods"] or "~", row["route"] or "~"))
    used = {row["customer_id"] for row in rows}
    return {"version": VERSION, "checked_at": now.isoformat(timespec="seconds"),
            "books": {str(book["id"]): str(book.get("name") or "") for book in books if book["id"] in used}, "rows": rows}
