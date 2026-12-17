"""Sổ web cộng VAT (VAT-SO-01, specs/v7-so-vat.md): mốc VAT theo sổ, nợ chuyến = trước thuế + VAT tròn từng chuyến, tháng khóa
không đổi, phân bổ lại phiếu. Chạy qua harness V7 dùng một lần (test_pg_v7_backend.py), dữ liệu giả."""
import json

from pg_v7_harness import (
    ROOT,
    assert_allocations,
    call,
    fixture_open_month,
    lit,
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
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-locked", "2025-12-01", "price", False, error="MONTH_LOCKED")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-bad", month, "half", False, error="INVALID_VAT")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-day", month[:8] + "15", "price", False, error="INVALID_VAT")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-off", month, "none", False, error="NO_CHANGE")

    # Trên đơn giá: 8% của 60000007 = 4800000,56 → 4800001. Chuyến chưa giá vẫn không có nợ; tháng cũ không VAT.
    events = int(pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={c}"))
    result = call(pg, "set_customer_vat", c, version(pg, c), "vat-price", month, "price", False)
    require(call(pg, "set_customer_vat", c, version(pg, c) - 1, "vat-price", month, "price", False) == result, "retry changed result")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "vat-same", month, "price", False, error="NO_CHANGE")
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
            and event["after"]["vat"] == {"from_month": month, "base": "price", "rate_pct": 8, "until_month": None,
                                          "delta_vnd": "4800001", "typed_rows": 0}, f"history: {event}")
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
    call(pg, "set_customer_vat", c, version(pg, c), "vat-row", month, "row", False)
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
    call(pg, "set_customer_vat", c, version(pg, c), "vat-none", month, "none", False)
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
    preview = call(pg, "preview_customer_vat", c, jan, "price")
    require(preview["until_month"] is None and preview["typed_rows"] == 1 and preview["delta_vnd"] == "4800161",
            f"preview: {preview}")
    months = {m["month"]: m for m in preview["months"]}
    require(months[jan]["legacy_rows"] == 2 and months[jan]["vat_after_vnd"] == "4800081" and months[jan]["typed_rows"] == 0
            and months[feb]["vat_after_vnd"] == "80" and months[feb]["typed_rows"] == 1, f"preview months: {months}")
    require(preview["total_before_vnd"] == str(total) and preview["total_after_vnd"] == str(total + 4800161), f"totals: {preview}")
    require(pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={c}") == events
            and call(pg, "get_ledger", c)["vat"] == [], "preview wrote something")

    reject_call(pg, "set_customer_vat", c, version(pg, c), "old-typed-no", jan, "price", False, error="VAT_ALREADY_TYPED")
    _lock(pg, c, feb, True)
    flags = [m["locked"] for m in call(pg, "preview_customer_vat", c, jan, "price")["months"] if m["month"] == feb]
    require(flags == [True], "preview does not flag the locked old month")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "old-locked", jan, "price", True, error="MONTH_LOCKED")
    _lock(pg, c, feb, False)
    call(pg, "set_customer_vat", c, version(pg, c), "old-price", jan, "price", True)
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
    call(pg, "set_customer_vat", c, version(pg, c), "old-row", jan, "row", False)
    require(_old(_same_everywhere(pg, c, jan))[plain] == "4800001", "insurance taxed on an old row")

    # Mốc sau đè: đặt từ tháng 1 chỉ đổi tới trước tháng 2, tháng 2 khóa cũng không chặn.
    call(pg, "set_customer_vat", c, version(pg, c), "old-feb", feb, "price", False)
    _lock(pg, c, feb, True)
    preview = call(pg, "preview_customer_vat", c, jan, "none")
    require(preview["until_month"] == feb and [m["month"] for m in preview["months"]] == [jan], f"range: {preview}")
    call(pg, "set_customer_vat", c, version(pg, c), "old-jan-off", jan, "none", False)
    ledger = _same_everywhere(pg, c, jan)
    require(_old(ledger) == {plain: None, typed: "80", unpriced: None}, f"range off: {_old(ledger)}")

    # Chuyến web có phụ phí đúng 8% đơn giá cũng phải xác nhận.
    ids = _paste(pg, c, month, "old-web", [("WEBTYPED00001", "1000", None)])
    call(pg, "set_customer_vat", c, version(pg, c), "old-web-off", month, "none", False)
    call(pg, "add_trip_fees", c, version(pg, c), "old-web-neo", json.dumps([{"trip_id": ids[0]}]), neo, 80, "vat tay")
    require(call(pg, "preview_customer_vat", c, month, "price")["typed_rows"] == 1, "typed web trip not flagged")
    reject_call(pg, "set_customer_vat", c, version(pg, c), "old-web-typed", month, "price", False, error="VAT_ALREADY_TYPED")
    for role in ("v7_app", "v7_reader"):
        pg.rejects("SELECT * FROM sokhach.v_charge_computed", user=role)
    return "VAT on old Sheet rows, preview equals applied delta, typed-VAT and locked-month guards, range ends at next mark, " \
           "every read path agrees"


def _outstanding(pg, customer):
    return int(pg.value("SELECT coalesce(sum(outstanding_vnd),0) FROM sokhach.v_outstanding_month "
                        f"WHERE customer_id={customer}"))


def check_vat_so_goc_migration(pg) -> None:
    """Mốc VAT đã có từ bản cũ: migration không ghi khi tháng khóa hoặc dòng còn khoản đúng 8% đơn giá."""
    rollback = (ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so-goc.rollback.sql").read_text(encoding="utf-8")
    forward = (ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so-goc.sql").read_text(encoding="utf-8")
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
