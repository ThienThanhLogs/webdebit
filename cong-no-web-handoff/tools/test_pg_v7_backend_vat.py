"""Sổ web cộng VAT (VAT-SO-01, specs/v7-so-vat.md): mốc VAT theo sổ, nợ chuyến = trước thuế + VAT tròn từng chuyến, tháng khóa
không đổi, phân bổ lại phiếu. Chạy qua harness V7 dùng một lần (test_pg_v7_backend.py), dữ liệu giả."""
import json

from pg_v7_harness import (
    assert_allocations,
    call,
    fixture_open_month,
    new_book,
    reject_call,
    require,
    version,
)

TODAY_MONTH = "SELECT date_trunc('month',clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date"


def _paste(pg, c, month, key, rows):
    items = [{"container": container, "carrier": "FAKE", "date": f"01/{month[5:7]}/{month[:4]}", "from": "FAKE-A",
              "to": "FAKE-B", "unitPriceVnd": unit, "otherFeeVnd": fee, "note": "", "src": "FAKE"} for container, unit, fee in rows]
    return call(pg, "paste_trips", c, version(pg, c), key, month, json.dumps(items))["trip_ids"]


def _trips(ledger):
    return {t["container"] or "": (t["amount_vnd"], t["vat_vnd"]) for t in ledger["trips"]}


def _charges(ledger, month):
    return next(m["charges_vnd"] for m in ledger["months"] if m["month"] == month)


def check_vat(pg) -> str:
    month = pg.value(TODAY_MONTH)
    c = new_book(pg, ("2026-01-01", 0))
    fixture_open_month(pg, c, "2026-01-01")
    _paste(pg, c, "2026-01-01", "vat-old", [("VATOLD0000001", "1000", None)])
    ids = _paste(pg, c, month, "vat-now", [("VATPRICE00001", "60000007", "100"), ("VATNOPRICE001", None, None)])
    call(pg, "record_receipt", c, version(pg, c), "vat-thu", month, "THU TIỀN", 60001107)
    before = call(pg, "get_ledger", c)
    require(before["vat"] == [], f"new book has VAT settings: {before['vat']}")
    require(_trips(before)["VATPRICE00001"] == ("60000107", "0") and _trips(before)["VATNOPRICE001"] == (None, None),
            f"book without VAT changed: {_trips(before)}")
    require(before["total_outstanding_vnd"] == "0", f"total before VAT: {before['total_outstanding_vnd']}")

    # Chặn: tháng khóa (tháng không phải tháng hiện tại, chưa mở), cơ sở lạ, tắt khi chưa bật.
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-locked", "2025-12-01", "price", error="MONTH_LOCKED")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-bad", month, "half", error="INVALID_VAT")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-day", month[:8] + "15", "price", error="INVALID_VAT")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-off", month, "none", error="NO_CHANGE")

    # Trên đơn giá: 8% của 60000007 = 4800000,56 → 4800001. Chuyến chưa giá vẫn không có nợ; tháng cũ không VAT.
    events = int(pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={c}"))
    result = call(pg, "set_customer_vat", c, version(pg, c), "vat-price", month, "price")
    require(call(pg, "set_customer_vat", c, version(pg, c) - 1, "vat-price", month, "price") == result, "retry changed result")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-same", month, "price", error="NO_CHANGE")
    ledger = call(pg, "get_ledger", c)
    trips = _trips(ledger)
    require(trips["VATPRICE00001"] == ("64800108", "4800001"), f"price VAT: {trips}")
    require(trips["VATNOPRICE001"] == (None, None) and trips["VATOLD0000001"] == ("1000", "0"), f"VAT leaked: {trips}")
    require(ledger["vat"] == [{"from_month": month, "base": "price", "rate_pct": 8}], f"vat list: {ledger['vat']}")
    require(int(_charges(ledger, month)) == int(_charges(before, month)) + 4800001, "month charges without VAT")
    require(ledger["total_outstanding_vnd"] == "4800001", f"total after VAT: {ledger['total_outstanding_vnd']}")
    # Một dòng Lịch sử trước → sau (kèm dòng phân bổ lại nếu có), phiếu vẫn khớp nợ cũ trước.
    event = json.loads(pg.value(f"SELECT jsonb_build_object('kind',kind,'before',\"before\",'after',\"after\") FROM sokhach.event "
                                f"WHERE customer_id={c} AND kind='customer_attr' ORDER BY id DESC LIMIT 1"))
    require(event["before"]["vat"] == {"from_month": month, "base": "none"}
            and event["after"]["vat"] == {"from_month": month, "base": "price", "rate_pct": 8}, f"history: {event}")
    require(int(pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={c}")) >= events + 1, "no history row")
    assert_allocations(pg, c)
    require(pg.value(f"SELECT coalesce(sum(outstanding_vnd),0) FROM sokhach.v_outstanding_month WHERE customer_id={c}") == "4800001",
            "outstanding buckets without VAT")
    # Tổng quan (khách theo tháng) cùng số phát sinh với sổ.
    listed = json.loads(pg.value(f"BEGIN; SET LOCAL sokhach.actor='harness'; SELECT sokhach.get_month_customers('{month}'); COMMIT"))
    row = next(r for r in listed["customers"] if r["customer_id"] == c)
    require(row["charges_vnd"] == _charges(ledger, month), f"month customers without VAT: {row}")

    # Trên cả chuyến: (60000007 + 100 + 40 Bảo hiểm) − 40 Bảo hiểm (đã gồm VAT) → 8% của 60000107 = 4800008,56 → 4800009.
    insured = int(pg.value("SELECT id FROM sokhach.fee_type WHERE name_key='bảo hiểm'"))
    call(pg, "add_trip_fees", c, version(pg, c), "vat-bh", json.dumps([{"trip_id": ids[0]}]), insured, 40, "giấy")
    call(pg, "set_customer_vat", c, version(pg, c), "vat-row", month, "row")
    trips = _trips(call(pg, "get_ledger", c))
    require(trips["VATPRICE00001"] == ("64800156", "4800009"), f"row VAT: {trips}")

    # Điều chỉnh chuyến theo Thành tiền đang hiện (đã gồm VAT); sửa theo ô đơn giá không dùng ở tháng có VAT.
    call(pg, "adjust_trip", c, version(pg, c), "vat-adj", ids[0], 64800000, "làm tròn", None, None)
    require(_trips(call(pg, "get_ledger", c))["VATPRICE00001"][0] == "64800156", "adjustment is not part of trip amount")
    require(pg.value(f"SELECT amount_vnd FROM sokhach.adjustment WHERE customer_id={c} ORDER BY id DESC LIMIT 1") == "-156",
            "adjustment delta not against VAT-inclusive amount")
    reject_call(pg, "adjust_trip", c, version(pg, c), "vat-field", ids[0], None, "x", "unit_price_vnd", 50000000,
                error="INVALID_ADJUSTMENT")

    # Tắt từ tháng hiện tại: số về trước thuế (điều chỉnh vẫn giữ), mốc cũ còn trong danh sách.
    call(pg, "set_customer_vat", c, version(pg, c), "vat-none", month, "none")
    ledger = call(pg, "get_ledger", c)
    require(_trips(ledger)["VATPRICE00001"] == ("60000147", "0"), f"VAT off: {_trips(ledger)}")
    require([v["base"] for v in ledger["vat"]] == ["price", "row", "none"], f"vat history: {ledger['vat']}")
    assert_allocations(pg, c)

    # Bảng mốc chỉ thêm dòng; vai app không đọc thẳng.
    pg.rejects(f"UPDATE sokhach.customer_vat SET base='row' WHERE customer_id={c}", message="immutable row")
    for role in ("v7_app", "v7_reader"):
        pg.rejects("SELECT * FROM sokhach.customer_vat", user=role)
    return "VAT on unit price and whole trip (insurance excluded), per-trip rounding, locked month, NO_CHANGE, retry, history, " \
           "adjustment against VAT total, VAT off, append-only table"
