"""Sổ web cộng VAT (VAT-SO-01, VAT-SO-02, VAT-SO-03, specs/v7-so-vat.md): bộ khoản chịu VAT theo tháng, nợ chuyến = trước thuế + VAT tròn
từng chuyến, tháng khóa không đổi, phân bổ lại phiếu. Chạy qua harness V7 dùng một lần (test_pg_v7_backend.py), dữ liệu giả."""
import json
import random

from pg_v7_harness import (
    ROOT,
    SO_DA_THAY_MIGRATION,
    VAT_TUNG_KHOAN_MIGRATION,
    VAT_TUNG_KHOAN_ROLLBACK,
    assert_allocations,
    call,
    fixture_open_month,
    lit,
    new_book,
    reject_call,
    require,
    vat_from,
    vat_set,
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


def _one(pg, month, base="price", rate=8):
    """Đặt riêng một tháng."""
    return json.dumps([{"month": month, "onward": False, **vat_set(pg, base, rate)}])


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
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-locked", _one(pg, "2025-12-01"), False, error="MONTH_LOCKED")
    good = {"month": month, "onward": True, **vat_set(pg, "price")}
    for n, bad in enumerate((None, {}, "x", [1], [{**good, "rate_pct": 9}], [{**good, "rate_pct": "8"}], [{**good, "rate_pct": 8.0}],
                             [{**good, "price": 1}], [{**good, "other": None}], [{**good, "except": [0]}], [{**good, "except": ["1"]}], [{**good, "except": [1.5]}],
                             [{**good, "except": [999999]}], [{**good, "except": {}}], [{**good, "month": month[:8] + "15"}], [{**good, "month": month[:7]}],
                             [{**good, "month": "2026-13-01"}], [{**good, "month": 202601}], [{**good, "onward": "true"}], [{**good, "extra": 1}],
                             [{k: v for k, v in good.items() if k != "other"}], [good, {**good, "onward": False}],
                             [good, {**good, "month": "2099-01-01"}], [{**good, "month": "2026-01-01"}, {**good, "month": "2026-02-01", "onward": False}])):
        for name, args in (("set_customer_vat", (version(pg, c), f"vat-bad-{n}", json.dumps(bad), False)), ("preview_customer_vat", (json.dumps(bad),))):
            reject_call(pg, name, c, *args, error="INVALID_VAT")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-null", vat_from(pg, month, "price"), None, error="INVALID_VAT")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-empty", "[]", False, error="NO_CHANGE")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-off", vat_from(pg, month, "none"), False, error="NO_CHANGE")

    # Trên đơn giá: 8% của 60000007 = 4800000,56 → 4800001. Chuyến chưa giá vẫn không có nợ; tháng cũ không VAT.
    events = int(pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={c}"))
    result = call(pg, "set_customer_vat", c, version(pg, c), "vat-price", vat_from(pg, month, "price"), False)
    require(call(pg, "set_customer_vat", c, version(pg, c) - 1, "vat-price", vat_from(pg, month, "price"), False) == result, "retry changed result")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-same", vat_from(pg, month, "price"), False, error="NO_CHANGE")
    ledger = call(pg, "get_ledger", c)
    trips = _trips(ledger)
    require(trips["VATPRICE00001"] == ("64800108", "4800001"), f"price VAT: {trips}")
    require(trips["VATNOPRICE001"] == (None, None) and trips["VATOLD0000001"] == ("1000", "0"), f"VAT leaked: {trips}")
    price, none = vat_set(pg, "price"), vat_set(pg, "none")
    require(ledger["vat"] == [{"from_month": month, "base": "price", **price}], f"vat list: {ledger['vat']}")
    require(ledger["vat_exempt"] == vat_set(pg, "row")["except"] and len(ledger["vat_exempt"]) == 2, f"exempt types: {ledger['vat_exempt']}")
    require(int(_charges(ledger, month)) == int(_charges(before, month)) + 4800001, "month charges without VAT")
    require(ledger["total_outstanding_vnd"] == "4800001", f"total after VAT: {ledger['total_outstanding_vnd']}")
    # Một dòng Lịch sử trước → sau (kèm dòng phân bổ lại nếu có), phiếu vẫn khớp nợ cũ trước.
    event = json.loads(pg.value(f"SELECT jsonb_build_object('kind',kind,'before',\"before\",'after',\"after\") FROM sokhach.event "
                                f"WHERE customer_id={c} AND kind='customer_attr' ORDER BY id DESC LIMIT 1"))
    span = {"from": month, "to": None}
    require(event["before"]["vat"] == {"ranges": [{**span, **none}]}
            and event["after"]["vat"] == {"ranges": [{**span, **price}], "delta_vnd": "4800001", "typed_rows": 0}, f"history: {event}")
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
    call(pg, "set_customer_vat", c, version(pg, c), "vat-row", vat_from(pg, month, "row"), False)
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
    call(pg, "set_customer_vat", c, version(pg, c), "vat-none", vat_from(pg, month, "none"), False)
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


def _legacy(pg, c, month, row, unit, total, container):
    """Dòng chuyến sổ gốc giả ở mốc nạp đang hiệu lực của sổ."""
    cutover = pg.value(f"SELECT cutover_id FROM sokhach.cutover_customer WHERE customer_id={c}")
    event = pg.value(f"SELECT id FROM sokhach.event WHERE customer_id={c} AND kind='import'")
    display = {"container": container, "date": month[:8] + "05", "unit_price": str(unit)}
    return int(pg.value("BEGIN; SET LOCAL ROLE sokhach_owner; "
        "ALTER TABLE sokhach.legacy_row DISABLE TRIGGER legacy_row_insert_guard; "
        "INSERT INTO sokhach.legacy_row(customer_id,cutover_id,debt_month,kind,display,source_total_vnd,source_tab,source_row,created_by_event) "
        f"VALUES({c},{cutover},{lit(month)},'trip',{lit(json.dumps(display))},{total},'FAKE',{row},{event}) RETURNING id; "
        "ALTER TABLE sokhach.legacy_row ENABLE TRIGGER legacy_row_insert_guard; COMMIT").splitlines()[0])


def _old(ledger):
    return {row["id"]: row["vat_vnd"] for row in ledger["legacy_rows"]}


def _lock(pg, c, month, locked):
    at = version(pg, c)
    call(pg, "set_month_lock", c, at, f"lock-{month}-{locked}-{at}", month, locked)


def _same_everywhere(pg, c, month):
    """Sổ, kỳ nợ và khách theo tháng phải cùng số: mọi đường đọc đi qua v_charge_computed."""
    ledger = call(pg, "get_ledger", c)
    require(pg.value(f"SELECT coalesce(sum(outstanding_vnd),0) FROM sokhach.v_outstanding_month WHERE customer_id={c}")
            == ledger["total_outstanding_vnd"], "ledger total differs from outstanding buckets")
    listed = json.loads(pg.value(f"BEGIN; SET LOCAL sokhach.actor='harness'; SELECT sokhach.get_month_customers('{month}'); COMMIT"))
    # Tháng không phát sinh, không thu, không còn nợ thì danh sách không có sổ: coi phát sinh là 0.
    row = next((r for r in listed["customers"] if r["customer_id"] == c), {"charges_vnd": "0"})
    require(row["charges_vnd"] == _charges(ledger, month), f"month customers differ: {row} {_charges(ledger, month)}")
    assert_allocations(pg, c)
    return ledger


def check_vat_so_goc(pg) -> str:
    """VAT-SO-02: VAT cộng cả dòng sổ gốc, xem trước đúng bằng số ghi, chặn tính hai lần và tháng khóa."""
    month = pg.value(TODAY_MONTH)
    jan, feb = "2026-01-01", "2026-02-01"
    c = new_book(pg, (jan, 0), (feb, 0))
    fixture_open_month(pg, c, jan)
    fixture_open_month(pg, c, feb)
    plain = _legacy(pg, c, jan, 1, 60000007, 60000007, "OLDA0000001")
    small = _legacy(pg, c, jan, 2, 1000, 1000, "OLDB0000002")
    typed = _legacy(pg, c, feb, 3, 1000, 1000, "OLDC0000003")
    unpriced = _legacy(pg, c, feb, 4, "", 0, "OLDD0000004")   # chưa có giá: không nợ, không VAT
    neo = int(pg.value("SELECT id FROM sokhach.fee_type WHERE name_key='neo'"))
    insured = int(pg.value("SELECT id FROM sokhach.fee_type WHERE name_key='bảo hiểm'"))
    # Tháng 2 đã gõ VAT tay thành phụ phí đúng 8% đơn giá.
    call(pg, "add_trip_fees", c, version(pg, c), "old-typed", json.dumps([{"legacy_row_id": typed}]), neo, 80, "vat tay")
    call(pg, "record_receipt", c, version(pg, c), "old-thu", month, "THU TIỀN", 500)
    before = _same_everywhere(pg, c, jan)
    require(set(_old(before).values()) == {None}, f"book without VAT has old-row VAT: {_old(before)}")
    total = int(before["total_outstanding_vnd"])

    # Xem trước không ghi gì; đúng số sẽ ghi: 4800001 + 80 (tháng 1), 80 (tháng 2, một dòng nghi VAT gõ tay).
    events = pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={c}")
    preview = call(pg, "preview_customer_vat", c, vat_from(pg, jan, "price"))
    require(preview["typed_rows"] == 1 and preview["delta_vnd"] == "4800161", f"preview: {preview}")
    require([(item["key"], item["name"], item.get("note")) for item in preview["items"]]
            == [("price", "Đơn giá", None), (str(neo), "Neo", None), ("other", "Phí mới sau này", None)], f"items: {preview['items']}")
    require(pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={c}") == events
            and call(pg, "get_ledger", c)["vat"] == [], "preview wrote something")

    reject_call(pg, "set_customer_vat", c, version(pg, c), "old-typed-no", vat_from(pg, jan, "price"), False, error="VAT_ALREADY_TYPED")
    _lock(pg, c, feb, True)
    reject_call(pg, "set_customer_vat", c, version(pg, c), "old-locked", vat_from(pg, jan, "price"), True, error="MONTH_LOCKED")
    _lock(pg, c, feb, False)
    call(pg, "set_customer_vat", c, version(pg, c), "old-price", vat_from(pg, jan, "price"), True)
    ledger = _same_everywhere(pg, c, jan)
    require(_old(ledger) == {plain: "4800001", small: "80", typed: "80", unpriced: None}, f"old-row VAT: {_old(ledger)}")
    require(int(ledger["total_outstanding_vnd"]) == total + 4800161, "applied delta differs from preview")
    require(int(_charges(ledger, jan)) == int(_charges(before, jan)) + 4800081, "January charges without old-row VAT")
    allocated = pg.value(f"SELECT string_agg(DISTINCT l.debt_month::text, ',') FROM sokhach.receipt_line l "
                         f"JOIN sokhach.receipt r ON r.id=l.receipt_id WHERE r.customer_id={c} AND l.superseded_by_event IS NULL")
    require(allocated == jan, f"receipt not on the oldest VAT debt: {allocated}")

    # Bỏ khoản VAT gõ tay ở tháng đang VAT: nợ giảm đúng khoản đó, VAT tự động vẫn còn (đúng việc ngày 30/11).
    line = int(pg.value(f"SELECT id FROM sokhach.trip_fee_line WHERE legacy_row_id={typed} AND voided_by_event IS NULL"))
    call(pg, "void_trip_fee", c, version(pg, c), "old-void", line)
    ledger = _same_everywhere(pg, c, feb)
    require(int(ledger["total_outstanding_vnd"]) == total + 4800081 and _old(ledger)[typed] == "80", "typed fee removal")

    # Sửa đơn giá: VAT theo giá mới; xóa dòng: mất cả tiền lẫn VAT.
    call(pg, "edit_legacy_trip", c, version(pg, c), "old-edit", small, "unit_price_vnd", "2000")
    ledger = _same_everywhere(pg, c, jan)
    require(_old(ledger)[small] == "160" and int(ledger["total_outstanding_vnd"]) == total + 4800081 + 1080, "VAT after price edit")
    call(pg, "delete_legacy_trip", c, version(pg, c), "old-delete", small)
    ledger = _same_everywhere(pg, c, jan)
    require(small not in _old(ledger) and int(ledger["total_outstanding_vnd"]) == total + 4800081 - 1000 - 80, "VAT after delete")

    # Trên cả chuyến: khoản Bảo hiểm không chịu VAT, dòng sổ gốc cũng vậy.
    call(pg, "add_trip_fees", c, version(pg, c), "old-bh", json.dumps([{"legacy_row_id": plain}]), insured, 40, "giấy")
    call(pg, "set_customer_vat", c, version(pg, c), "old-row", vat_from(pg, jan, "row"), False)
    require(_old(_same_everywhere(pg, c, jan))[plain] == "4800001", "insurance taxed on an old row")

    # Đặt riêng tháng 1: tháng 2 giữ bộ cũ dù chưa có mốc nào ở tháng 2, và tháng 2 khóa cũng không chặn.
    call(pg, "set_customer_vat", c, version(pg, c), "old-price-again", vat_from(pg, jan, "price"), False)
    _lock(pg, c, feb, True)
    call(pg, "set_customer_vat", c, version(pg, c), "old-jan-off", json.dumps([{"month": jan, "onward": False, **vat_set(pg, "none")}]), False)
    ledger = _same_everywhere(pg, c, jan)
    require(_old(ledger) == {plain: None, typed: "80", unpriced: None}, f"range off: {_old(ledger)}")

    # Chuyến web có phụ phí đúng 8% đơn giá cũng phải xác nhận.
    ids = _paste(pg, c, month, "old-web", [("WEBTYPED00001", "1000", None)])
    call(pg, "set_customer_vat", c, version(pg, c), "old-web-off", vat_from(pg, month, "none"), False)
    call(pg, "add_trip_fees", c, version(pg, c), "old-web-neo", json.dumps([{"trip_id": ids[0]}]), neo, 80, "vat tay")
    require(call(pg, "preview_customer_vat", c, vat_from(pg, month, "price"))["typed_rows"] == 1, "typed web trip not flagged")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "old-web-typed", vat_from(pg, month, "price"), False, error="VAT_ALREADY_TYPED")
    for role in ("v7_app", "v7_reader"):
        pg.rejects("SELECT * FROM sokhach.v_charge_computed", user=role)
    return "VAT on old Sheet rows, preview equals applied delta, typed-VAT and locked-month guards, one month leaves the next as it was, " \
           "every read path agrees"


def _outstanding(pg, customer):
    return int(pg.value("SELECT coalesce(sum(outstanding_vnd),0) FROM sokhach.v_outstanding_month "
                        f"WHERE customer_id={customer}"))


def check_vat_so_goc_migration(pg) -> None:
    """Mốc VAT đã có từ bản cũ: migration không ghi khi tháng khóa hoặc dòng còn khoản đúng 8% đơn giá."""
    rollback = (ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so-goc.rollback.sql").read_text(encoding="utf-8")
    forward = (ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so-goc.sql").read_text(encoding="utf-8")
    pg.sql(VAT_TUNG_KHOAN_ROLLBACK.read_text(encoding="utf-8"))  # các lệnh dưới đây là bản trước VAT-SO-03
    pg.sql(forward)
    pg.sql(rollback)
    month = "2026-01-01"
    customer = new_book(pg, (month, 0))
    fixture_open_month(pg, customer, month)
    row = _legacy(pg, customer, month, 1, 1000, 1000, "MIGVAT0000001")
    call(pg, "record_receipt", customer, version(pg, customer), "mig-thu", "2026-11-01", "THU TIỀN", 500)
    call(pg, "set_customer_vat", customer, version(pg, customer), "mig-vat", month, "price")
    before = _outstanding(pg, customer)
    _lock(pg, customer, month, True)
    pg.rejects(forward, message="MONTH_LOCKED")
    pg.true("to_regclass('sokhach.v_charge_computed') IS NULL", "locked month committed the migration")
    require(_outstanding(pg, customer) == before, "locked month changed the balance")
    _lock(pg, customer, month, False)
    neo = int(pg.value("SELECT id FROM sokhach.fee_type WHERE name_key='neo'"))
    call(pg, "add_trip_fees", customer, version(pg, customer), "mig-typed",
         json.dumps([{"legacy_row_id": row}]), neo, 80, "vat tay")
    with_fee = _outstanding(pg, customer)
    pg.rejects(forward, message="VAT_ALREADY_TYPED")
    pg.true("to_regclass('sokhach.v_charge_computed') IS NULL", "typed fee committed the migration")
    require(_outstanding(pg, customer) == with_fee, "typed fee row changed during the rejected migration")
    line = int(pg.value(f"SELECT id FROM sokhach.trip_fee_line WHERE legacy_row_id={row} AND voided_by_event IS NULL"))
    call(pg, "void_trip_fee", customer, version(pg, customer), "mig-void", line)
    cleared = _outstanding(pg, customer)
    pg.sql(forward)
    require(_outstanding(pg, customer) == cleared + 80, "migration did not add VAT on the old row")
    pg.true("to_regclass('sokhach.v_charge_computed') IS NOT NULL", "migration did not install the charge view")
    _lock(pg, customer, month, True)
    pg.rejects(rollback, message="MONTH_LOCKED")
    require(_outstanding(pg, customer) == cleared + 80, "locked rollback changed the balance")
    _lock(pg, customer, month, False)
    pg.sql(rollback)
    require(_outstanding(pg, customer) == cleared, "rollback left the old-row VAT in place")
    pg.true("to_regclass('sokhach.v_charge_computed') IS NULL", "rollback left the charge view")
    pg.sql(forward)
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-01-v7-so-doc-nhanh.sql").read_text(encoding="utf-8"))
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-16-v7-cot-cuoc-tau.sql").read_text(encoding="utf-8"))
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-16-v7-nguoi-qua-khoa-thang.sql").read_text(encoding="utf-8"))  # _month_open, set_customer_vat, get_ledger
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-17-v7-ngay-thu-goc.sql").read_text(encoding="utf-8"))  # NGAY-THU-GOC-01: get_ledger, _change_legacy hiện hành
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-18-v7-cuoc-tau-tra-ho.sql").read_text(encoding="utf-8"))  # CUOC-TAU-TRA-HO-01: _vat_exempt, _change_fee_type, get_ledger hiện hành
    pg.sql(SO_DA_THAY_MIGRATION.read_text(encoding="utf-8"))  # SK-001: hai file trên trả _change_legacy cũ, ca sau gọi lệnh không saw


# ---- VAT-SO-03: từng tháng, từng khoản, 8% hay 10% ----
MONTHS = ("2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01", "2026-05-01")
NOTHING = {"rate_pct": 8, "price": False, "other": False, "except": []}


def _round(base, rate):
    """Tròn tới đồng, nửa lên, số âm đối xứng; viết lại độc lập với sokhach._vat."""
    whole, rest = divmod(abs(base) * rate, 100)
    return (1 if base >= 0 else -1) * (whole + (rest >= 50))


def _expected(row, chosen):
    """VAT phải có của một dòng: cộng đúng các khoản chịu VAT rồi tròn một lần. row: đơn giá, số đang tính nợ, [(loại, tiền)]."""
    unit, pre_tax, fees = row
    if pre_tax is None:
        return None
    base = (unit or 0) if chosen["price"] else 0
    base += sum(amount for kind, amount in fees if chosen["other"] != (kind in chosen["except"]))
    # Phần không ghi vào đơn giá hay loại phí nào (dòng sổ gốc chép số cộng từ Sheet) đi theo "phụ phí nói chung".
    base += (pre_tax - (unit or 0) - sum(amount for _, amount in fees)) if chosen["other"] else 0
    return _round(base, chosen["rate_pct"])


def _set_after(chosen, settings, month):
    """Bộ khoản của một tháng sau khi đặt: mô hình riêng của test, chosen là {tháng: bộ} của mọi tháng đang xét."""
    hits = [s for s in settings if s["month"] == month or (s["onward"] and s["month"] <= month)]
    picked = max(hits, key=lambda s: s["month"]) if hits else chosen[month]
    return {"rate_pct": picked["rate_pct"], "price": picked["price"], "other": picked["other"], "except": sorted(set(picked["except"]))}


def _vat_of(ledger):
    return {**{("web", t["id"]): t["vat_vnd"] for t in ledger["trips"]}, **{("old", r["id"]): r["vat_vnd"] for r in ledger["legacy_rows"]}}


def check_vat_tung_khoan(pg) -> str:
    """Đặt bộ khoản ngẫu nhiên nhiều lượt; mỗi lượt so VAT từng dòng với phép tính viết riêng, số xem trước với số thật tăng."""
    c = new_book(pg, *((month, 0) for month in MONTHS))
    for month in MONTHS:
        fixture_open_month(pg, c, month)
    types = {name: int(pg.value(f"SELECT id FROM sokhach.fee_type WHERE name_key={lit(name)}"))
             for name in ("neo", "lưu bãi", "bảo hiểm", "cước tàu trả hộ", "giảm trừ", "cước tàu")}
    rows = {}   # khóa dòng → (tháng, đơn giá, số đang tính nợ, [(loại, tiền)])
    amounts = {"neo": 350001, "lưu bãi": 612345, "bảo hiểm": 300007, "cước tàu trả hộ": 4500003, "giảm trừ": -200049, "cước tàu": -1250013}
    for n, month in enumerate(MONTHS):
        unit = 12000007 + n * 1111111
        web = _paste(pg, c, month, f"tk-{n}", [(f"KHOANW00000{n}", str(unit), None), (f"KHOANX00000{n}", None, None)])
        old = _legacy(pg, c, month, 10 + n, unit - 5, unit - 5, f"KHOANG00000{n}")
        pick = [name for k, name in enumerate(types) if (k + n) % 5 != 0]
        for name in pick:
            for target, key in ((web[0], "trip_id"), (old, "legacy_row_id")):
                call(pg, "add_trip_fees", c, version(pg, c), f"tk-{n}-{name}-{key}", json.dumps([{key: target}]), types[name], amounts[name], "thử")
        fees = [(types[name], amounts[name]) for name in pick]
        rows["web", web[0]] = (month, unit, unit + sum(a for _, a in fees), fees)
        rows["web", web[1]] = (month, None, None, [])
        rows["old", old] = (month, unit - 5, unit - 5 + sum(a for _, a in fees), fees)
    # Dòng sổ gốc chép số cộng khác đơn giá, không có khoản phí nào: phần lệch theo "phụ phí nói chung".
    odd = _legacy(pg, c, MONTHS[0], 30, 7000000, 7345678, "KHOANH000000")
    rows["old", odd] = (MONTHS[0], 7000000, 7345678, [])
    call(pg, "record_receipt", c, version(pg, c), "tk-thu", "2026-06-01", "THU TIỀN", 30000000)

    items = call(pg, "preview_customer_vat", c, "[]")["items"]
    keys = [item["key"] for item in items]
    require(keys[0] == "price" and keys[-3:] == ["other", str(types["bảo hiểm"]), str(types["cước tàu trả hộ"])]
            and sorted(keys) == sorted(["price", "other", *map(str, types.values())]) and items[-2]["note"] == "đã gồm VAT", f"items: {items}")
    dice = random.Random(20261223)
    chosen = {month: dict(NOTHING) for month in (*MONTHS, "2099-01-01")}   # tháng cuối thay cho "về sau"
    saved = 0
    for turn in range(40):
        months = sorted(dice.sample(MONTHS, dice.randint(1, 4)))
        settings = [{"month": month, "onward": month == months[-1] and dice.random() < 0.5, "rate_pct": dice.choice((8, 10)),
                     "price": dice.random() < 0.6, "other": dice.random() < 0.5, "except": dice.sample(sorted(types.values()), dice.randint(0, 4))}
                    for month in months]
        dice.shuffle(settings)
        after = {month: _set_after(chosen, settings, month) for month in chosen}
        before = _same_everywhere(pg, c, MONTHS[dice.randrange(5)])
        preview = call(pg, "preview_customer_vat", c, json.dumps(settings))
        args = (c, version(pg, c), f"tk-turn-{turn}", json.dumps(settings), True)
        if after == chosen:
            reject_call(pg, "set_customer_vat", *args, error="NO_CHANGE")
            continue
        call(pg, "set_customer_vat", *args)
        saved += 1
        ledger = _same_everywhere(pg, c, MONTHS[dice.randrange(5)])
        for month in chosen:
            require(json.loads(pg.value(f"SELECT sokhach._vat_want({c},'[]','{month}')")) == after[month], f"turn {turn} {month}: stored set differs")
        got = _vat_of(ledger)
        for key, (month, unit, pre_tax, fees) in rows.items():
            want, off = _expected((unit, pre_tax, fees), after[month]), after[month] == {**NOTHING, "rate_pct": after[month]["rate_pct"]}
            # Tháng không tính khoản nào: chuyến web trả "0", dòng sổ gốc để trống (như trước VAT-SO-03).
            want = None if want is None or (off and key[0] == "old") else str(want)
            require(got[key] == want, f"turn {turn} {key} {month} {after[month]}: got {got[key]} want {want}")
        delta = int(ledger["total_outstanding_vnd"]) - int(before["total_outstanding_vnd"])
        event = json.loads(pg.value(f"SELECT \"after\"->'vat' FROM sokhach.event WHERE customer_id={c} AND kind='customer_attr' ORDER BY id DESC LIMIT 1"))
        require(int(preview["delta_vnd"]) == delta == int(event["delta_vnd"]), f"turn {turn}: preview {preview['delta_vnd']} written {delta} history {event}")
        spans = {month: next((r for r in event["ranges"] if r["from"] <= month and (r["to"] is None or month <= r["to"])), None) for month in chosen}
        said = {month: {k: span[k] for k in NOTHING} for month, span in spans.items() if span is not None}
        require(said == {m: after[m] for m in chosen if after[m] != chosen[m]},
                f"turn {turn}: history ranges {event['ranges']}")
        chosen = after
    require(saved >= 30, f"only {saved} random settings were written")

    # Đặt lại đúng ba cách cũ thì ghi bằng tên cách cũ, không phải 'custom': rollback vẫn mở khi chỉ dùng ba cách đó ở mức 8%.
    for n, base in enumerate(("row", "price", "none")):
        call(pg, "set_customer_vat", c, version(pg, c), f"tk-base-{n}", vat_from(pg, MONTHS[0], base), True)
        ledger = call(pg, "get_ledger", c)
        last = max((v for v in ledger["vat"]), key=lambda v: v["from_month"])
        require(pg.value(f"SELECT base||tax_price::text FROM sokhach.customer_vat WHERE customer_id={c} ORDER BY id DESC LIMIT 1") in ("", None)
                and [v for v in ledger["vat"] if v["from_month"] == MONTHS[0]][-1]["base"] == base and last["rate_pct"] == 8, f"{base} not stored by name: {last}")

    # 10%: khoản gõ tay đúng 10% đơn giá cũng phải hỏi. Loại phí thêm sau này theo "phí mới sau này". Sửa theo ô bị chặn ở tháng có VAT.
    d = new_book(pg, ("2026-01-01", 0))
    fixture_open_month(pg, d, "2026-01-01")
    trip = _paste(pg, d, "2026-01-01", "tk10-dan", [("KHOANM0000001", "1000005", None)])[0]
    call(pg, "add_trip_fees", d, version(pg, d), "tk10-tay", json.dumps([{"trip_id": trip}]), types["neo"], 100001, "vat tay 10%")
    whole = json.dumps([{"month": "2026-01-01", "onward": True, **vat_set(pg, "row", 10)}])
    reject_call(pg, "set_customer_vat", d, version(pg, d), "tk10-no", whole, False, error="VAT_ALREADY_TYPED")
    call(pg, "set_customer_vat", d, version(pg, d), "tk10", whole, True)
    require(call(pg, "get_ledger", d)["trips"][0]["vat_vnd"] == str(_round(1100006, 10)), "10% on the whole trip")
    late = call(pg, "add_fee_type", "tk10-loai", "PHI THEM SAU", "service")["id"]
    call(pg, "add_trip_fees", d, version(pg, d), "tk10-late", json.dumps([{"trip_id": trip}]), late, 55555, None)
    require(call(pg, "get_ledger", d)["trips"][0]["vat_vnd"] == str(_round(1155561, 10)), "a later fee type did not follow the default")
    only = json.dumps([{"month": "2026-01-01", "onward": True, "rate_pct": 10, "price": False, "other": False, "except": [late]}])
    call(pg, "set_customer_vat", d, version(pg, d), "tk10-only", only, False)
    require(call(pg, "get_ledger", d)["trips"][0]["vat_vnd"] == "5556", "VAT on one fee only")
    reject_call(pg, "adjust_trip", d, version(pg, d), "tk10-field", trip, None, "x", "unit_price_vnd", 5, error="INVALID_ADJUSTMENT")
    _same_everywhere(pg, d, "2026-01-01")
    call(pg, "set_customer_vat", d, version(pg, d), "tk10-off", vat_from(pg, "2026-01-01", "none"), False)
    call(pg, "set_fee_type_active", "tk10-ngung", late, False)
    # Bỏ các khoản cước trả hộ như check_cuoc_tau_tra_ho: ca sau chạy lại migration CUOC-TAU-TRA-HO-01, bản đó dừng khi loại đang có khoản.
    for line in json.loads(pg.value(f"SELECT jsonb_agg(id) FROM sokhach.trip_fee_line WHERE customer_id={c} AND fee_type_id={types['cước tàu trả hộ']} "
                                    "AND voided_by_event IS NULL")):
        call(pg, "void_trip_fee", c, version(pg, c), f"tk-void-{line}", line)
    return f"{saved} random settings over {len(rows)} rows and {len(MONTHS)} months match the independent calculation; preview, history and debt agree"


def _money(pg):
    """Mọi số tiền của mọi sổ: từng dòng tính lúc đọc, từng kỳ nợ, từng dòng phân bổ phiếu, version sổ, và sổ như web đọc (trừ trường mới)."""
    books = json.loads(pg.value("SELECT coalesce(json_agg(DISTINCT customer_id),'[]') FROM sokhach.customer_vat"))
    ledgers = {c: call(pg, "get_ledger", c) for c in books}
    for ledger in ledgers.values():
        ledger.pop("vat_exempt", None)
        ledger["vat"] = [{k: v[k] for k in ("from_month", "base", "rate_pct")} for v in ledger["vat"]]
    return (ledgers, *(pg.value(f"SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),'[]') FROM {source} x") for source in
                       ("sokhach.v_charge_computed", "sokhach.v_outstanding_month", "sokhach.receipt_line", "(SELECT id,version FROM sokhach.customer)")))


def check_vat_tung_khoan_migration(pg) -> None:
    """Sổ đã đặt VAT bằng lệnh bản cũ: nâng lên không đổi một đồng; phép mới lệch thì cả lượt bị hủy; rollback dừng khi đã dùng bộ tự chọn."""
    forward, back = (path.read_text(encoding="utf-8") for path in (VAT_TUNG_KHOAN_MIGRATION, VAT_TUNG_KHOAN_ROLLBACK))
    pg.true("to_regclass('sokhach.v_vat_mark') IS NULL", "expected the previous VAT functions")
    fee = {name: int(pg.value(f"SELECT id FROM sokhach.fee_type WHERE name_key={lit(name)}")) for name in ("neo", "bảo hiểm", "cước tàu trả hộ")}
    for n, bases in enumerate((("price",), ("row",), ("row", "none", "price"), ("price", "row"), ("row", "none"))):
        c = new_book(pg, *((month, 0) for month in MONTHS[:3]))
        for k, month in enumerate(MONTHS[:3]):
            fixture_open_month(pg, c, month)
            web = _paste(pg, c, month, f"nc-{n}-{k}", [(f"NANGCAP{n}{k}001", str(9000007 + k), None), (f"NANGCAP{n}{k}002", None, None)])[0]
            old = _legacy(pg, c, month, 1 + k, 8000013 + k, 8000013 + k, f"NANGCAP{n}{k}003")
            _legacy(pg, c, month, 11 + k, 8000013, 8123456, f"NANGCAP{n}{k}004")   # số chép khác đơn giá, không tách được loại
            for name, amount in (("neo", 250003), ("bảo hiểm", 310009), ("cước tàu trả hộ", 4000001)):
                for key, target in (("trip_id", web), ("legacy_row_id", old)):
                    call(pg, "add_trip_fees", c, version(pg, c), f"nc-{n}-{k}-{name}-{key}", json.dumps([{key: target}]), fee[name], amount, None)
        for k, base in enumerate(bases):
            call(pg, "set_customer_vat", c, version(pg, c), f"nc-vat-{n}-{k}", MONTHS[k], base, True)
        call(pg, "record_receipt", c, version(pg, c), f"nc-thu-{n}", "2026-06-01", "THU TIỀN", 21000000)
    before = _money(pg)
    require("NANGCAP" in json.dumps(before[0]) and any(int(t["vat_vnd"] or 0) for led in before[0].values() for t in led["trips"]), "fixture has no VAT")
    wrong = forward.replace("coalesce(v.tax_other,v.base='row') AS other", "true AS other")
    require(wrong != forward, "tamper marker missing")
    pg.rejects(wrong, message="VAT_AMOUNT_CHANGED")
    require(_money(pg) == before, "rejected migration changed money")
    pg.true("to_regclass('sokhach.v_vat_mark') IS NULL", "rejected migration left objects")
    pg.sql(forward)
    require(_money(pg) == before, "migration changed money")
    pg.sql(back)
    require(_money(pg) == before, "rollback changed money")
    pg.sql(forward)
    call(pg, "set_customer_vat", c, version(pg, c), "nc-moi", json.dumps(
        [{"month": MONTHS[1], "onward": False, "rate_pct": 8, "price": True, "other": False, "except": [fee["neo"]]}]), True)
    now = _money(pg)
    pg.rejects(back, message="VAT_SET_IN_USE")
    pg.sql(forward)   # chạy lại khi đã có bộ tự chọn vẫn không đổi số
    require(_money(pg) == now, "rerun changed money")
