"""Giá từng chuyến của Báo cáo tháng (BAO-CAO-THANG-03), specs/v7-bao-cao-thang.md.

Chỉ chạy qua harness V7 dùng một lần (test_pg_v7_backend.py), dữ liệu giả. get_trip_month chỉ đọc: không đổi version sổ.
Đơn giá, phụ phí, thành tiền, trạng thái, tháng nợ của chuyến web phải trùng dòng chuyến get_ledger (cả VAT theo dòng); dòng sổ
gốc lấy như _legacy_current."""
import json
from collections import Counter

from pg_v7_harness import (
    call,
    fixture_open_month,
    new_book,
    require,
    trip_json,
    vat_from,
    version,
)
from test_pg_v7_backend_tim_cont import _legacy_trip

MONTH = "2026-02-01"
KEYS = ("status", "debt_month", "unit_price_vnd", "other_fee_vnd", "amount_vnd")


def _paste(pg, book: int, key: str, container: str, amount: str | None) -> dict:
    row = json.loads(trip_json(amount, container=container, month=MONTH))[0] | {"date": "10/02/2026"}
    return call(pg, "paste_trips", book, version(pg, book), key, MONTH, json.dumps([row]))


def _ledger_trips(pg, book: int) -> Counter:
    """Chuyến có container của get_ledger: (container, ngày, trạng thái, tháng nợ, đơn giá, phụ phí, thành tiền). Đếm theo bộ vì
    một sổ có thể có hai chuyến cùng container, cùng ngày (chuyến trùng chờ kiểm)."""
    return Counter((t["container"], t["event_date"], t["status"], t["month"], t["unit_price_vnd"], t["other_fee_vnd"], t["amount_vnd"])
                   for t in call(pg, "get_ledger", book)["trips"] if t["container"])


def _rows(trips: list) -> Counter:
    return Counter((t["container"], t["date"], *(t[key] for key in KEYS)) for t in trips)


def check_bao_cao_thang_gia(pg) -> None:
    a = new_book(pg, ("2026-01-01", 0))
    fixture_open_month(pg, a, MONTH)
    call(pg, "set_customer_vat", a, version(pg, a), "bct-vat", vat_from(pg, MONTH, "row"), False)
    _paste(pg, a, "bct-gia", "FAKE-BCT-1001", "1200000")
    _paste(pg, a, "bct-trong", "FAKE-BCT-1002", None)
    again = _paste(pg, a, "bct-trung", "FAKE-BCT-1001", "1200000")
    require(again["pending_review"], f"duplicate container waits for review: {again}")
    c = new_book(pg, ("2026-01-01", 0))
    _legacy_trip(pg, c, MONTH, "FAKE-BCT-2001", 902)
    stamp = (version(pg, a), version(pg, c))

    body = call(pg, "get_trip_month", MONTH)
    mine = [t for t in body["trips"] if t["customer_id"] == a]
    require(len(mine) == 3, f"three web trips of the new book: {mine}")
    require(_rows(mine) == _ledger_trips(pg, a), f"same price as the ledger rows: {mine}")
    by_state = {(t["container"], t["status"]): t for t in mine}
    priced = by_state[("FAKE-BCT-1001", "confirmed")]
    require(priced["unit_price_vnd"] == "1200000" and int(priced["amount_vnd"]) > 1200000, f"row VAT is in the amount: {priced}")
    blank = by_state[("FAKE-BCT-1002", "confirmed")]
    require(blank["unit_price_vnd"] is None and blank["amount_vnd"] is None, f"no price stays null, not 0: {blank}")
    pending = next(t for t in mine if t["status"] == "pending_review")
    require(pending["amount_vnd"] is None and pending["debt_month"] == MONTH, f"pending trip has no amount: {pending}")

    legacy = [t for t in body["trips"] if t["customer_id"] == c]
    require([(t["source"], t["status"], t["debt_month"], t["unit_price_vnd"], t["amount_vnd"]) for t in legacy]
            == [("legacy", None, MONTH, None, "50")], f"legacy row priced like _legacy_current: {legacy}")

    # Mọi chuyến web trong cửa sổ của tháng (cả sổ của các ca khác, có sổ tính VAT) đều trùng dòng chuyến get_ledger.
    for book in {t["customer_id"] for t in body["trips"] if t["source"] == "web"}:
        web = _rows([t for t in body["trips"] if t["customer_id"] == book and t["source"] == "web"])
        require(not web - _ledger_trips(pg, book), f"book {book}: trips not matching a ledger row: {web - _ledger_trips(pg, book)}")
    require((version(pg, a), version(pg, c)) == stamp, "get_trip_month is read only")
