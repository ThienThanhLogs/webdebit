"""COT-CUOC-TAU-01 (specs/v7-cot-cuoc-tau.md): loại Cước tàu luôn trừ, làm được cột riêng của một sổ nhưng không vào bộ chung; cước nội
địa của chuyến chỉ để tách đơn giá, không đổi nợ. CUOC-TAU-TRA-HO-01: cước công ty trả hộ cộng vào nợ, không VAT, tên bị khóa; dòng sổ gốc
cũng có cước nội địa. Chạy qua harness V7 dùng một lần (test_pg_v7_backend.py), dữ liệu giả."""
import json

from pg_v7_harness import (
    assert_allocations,
    call,
    fixture_open_month,
    new_book,
    reject_call,
    require,
    vat_from,
    version,
)
from test_pg_v7_backend_vat import TODAY_MONTH, _legacy, _paste, _same_everywhere


def _trip(pg, c, trip):
    return next(t for t in call(pg, "get_ledger", c)["trips"] if t["id"] == trip)


def _own(pg, c):
    return [x["fee_type_id"] for x in call(pg, "get_ledger", c)["fee_columns"] if x.get("book")]


def check_cuoc_tau(pg) -> str:
    month = pg.value(TODAY_MONTH)
    ocean = json.loads(pg.value("SELECT to_jsonb(f) FROM sokhach.fee_type f WHERE system_key='ocean'"))
    require((ocean["name"], ocean["sign"], ocean["kind"], ocean["active"], ocean["default_position"])
            == ("Cước tàu", "negative", "service", True, None), f"ocean fee type {ocean}")
    neo, other = (int(pg.value(f"SELECT id FROM sokhach.fee_type WHERE {which}")) for which in ("name_key='neo'", "system_key='other'"))
    c, d = new_book(pg, ("2026-01-01", 0)), new_book(pg, ("2026-01-01", 0))

    # Cột riêng của một sổ: được; bộ cột chung, đổi tên, ngừng dùng: không; loại hệ thống khác vẫn không làm cột được.
    call(pg, "set_book_fee_columns", c, version(pg, c), "ct-column", json.dumps([ocean["id"]]))
    require((_own(pg, c), _own(pg, d)) == ([ocean["id"]], []), "ocean column only on its book")
    require([x["fee_type_id"] for x in call(pg, "get_ledger", c)["fee_columns"] if x.get("ocean")] == [ocean["id"]], "ocean column mark")
    reject_call(pg, "set_book_fee_columns", c, version(pg, c), "ct-other", json.dumps([ocean["id"], other]), error="FEE_TYPE_INACTIVE")
    shared = json.loads(pg.value("SELECT jsonb_agg(id ORDER BY default_position) FROM sokhach.fee_type WHERE default_position IS NOT NULL"))
    reject_call(pg, "set_fee_columns", "ct-shared", json.dumps(shared), json.dumps([*shared, ocean["id"]]), error="FEE_TYPE_INACTIVE")
    reject_call(pg, "rename_fee_type", "ct-rename", ocean["id"], "FAKE", error="FEE_TYPE_SYSTEM")
    reject_call(pg, "set_fee_type_active", "ct-off", ocean["id"], False, error="FEE_TYPE_SYSTEM")
    own_books = {t["id"]: t["own_books"] for t in call(pg, "get_fee_type_overview")["fee_types"]}
    require(own_books[ocean["id"]] == 1 and own_books[other] == 0, "overview counts the ocean column")

    # Cùng phép với file Excel của người lập sổ: (trọn gói + phát sinh - cước tàu) x 1,08; VAT tính trên cả chuyến.
    call(pg, "set_customer_vat", c, version(pg, c), "ct-vat", vat_from(pg, month, "row"), False)
    trip, plain = _paste(pg, c, month, "ct-paste", [("CUOCTAU000001", "40000000", None), ("CUOCTAU000002", "30000000", None)])
    target = json.dumps({"trip_id": trip})
    call(pg, "set_trip_fee_type", c, version(pg, c), "ct-neo", target, neo, 1000000)
    call(pg, "record_receipt", c, version(pg, c), "ct-thu", month, "THU TIỀN", 50000000)
    reject_call(pg, "set_trip_fee_type", c, version(pg, c), "ct-plus", target, ocean["id"], 20000000, error="FEE_SIGN_INVALID")
    call(pg, "set_trip_fee_type", c, version(pg, c), "ct-minus", target, ocean["id"], -20000000)
    row = _trip(pg, c, trip)
    require((row["other_fee_vnd"], row["vat_vnd"], row["amount_vnd"]) == ("-19000000", "1680000", "22680000"), f"ocean fee total {row}")
    require(row["domestic_vnd"] is None and _trip(pg, c, plain)["domestic_vnd"] is None, "new trips have a domestic share")
    require(call(pg, "get_ledger", c)["total_outstanding_vnd"] == "5080000", "book total after ocean fee")
    assert_allocations(pg, c)

    # Cước nội địa: không đổi một đồng nào của sổ, có version và Lịch sử như sửa ô chuyến; NULL là xóa ô.
    def money():
        ledger = call(pg, "get_ledger", c)
        return [ledger[k] for k in ("months", "total_outstanding_vnd", "receipts")] + [
            [(t["amount_vnd"], t["vat_vnd"], t["other_fee_vnd"], t["fee_lines"]) for t in ledger["trips"]]]
    before, at = money(), version(pg, c)
    stamp = call(pg, "get_ledger_stamp", c)["stamp"]
    result = call(pg, "set_trip_domestic", c, at, "ct-nd", trip, 13500000, actor="nd-actor")
    require(result == {"trip_id": trip, "domestic_vnd": "13500000", "version": at + 1}, f"domestic result {result}")
    require(call(pg, "set_trip_domestic", c, at, "ct-nd", trip, 13500000) == result, "domestic retry changed result")
    reject_call(pg, "set_trip_domestic", c, at, "ct-nd", trip, 1, error="IDEMPOTENCY_CONFLICT")
    require(_trip(pg, c, trip)["domestic_vnd"] == "13500000" and money() == before, "domestic share changed money")
    require(call(pg, "get_ledger_stamp", c)["stamp"] != stamp, "domestic share kept the book stamp")
    event = json.loads(pg.value(f"SELECT to_jsonb(e) FROM sokhach.event e WHERE customer_id={c} AND idempotency_key='ct-nd'"))
    require(event["kind"] == "trip_edit" and event["actor"] == "nd-actor" and event["before"]["trip"]["value"] is None
            and event["after"]["trip"] | {"status": None} == {"id": trip, "field": "domestic_vnd", "value": "13500000",
                                                              "debt_month": month, "status": None}, f"domestic event {event}")
    saved = int(pg.value("SELECT count(*) FROM sokhach.trip_domestic_rev"))
    for key, args, error in (("same", (trip, 13500000), "NO_CHANGE"), ("zero", (trip, 0), "INVALID_VND"), ("minus", (trip, -1), "INVALID_VND"),
                             ("missing", (999999999, 1), "TRIP_NOT_FOUND"), ("empty", (plain, None), "NO_CHANGE")):
        reject_call(pg, "set_trip_domestic", c, version(pg, c), "ct-nd-" + key, *args, error=error)
    reject_call(pg, "set_trip_domestic", d, version(pg, d), "ct-nd-book", trip, 1, error="TRIP_NOT_FOUND")
    reject_call(pg, "set_trip_domestic", c, at, "ct-nd-stale", trip, 1, error="STALE_LEDGER")
    call(pg, "set_trip_domestic", c, version(pg, c), "ct-nd-clear", trip, None)
    require(_trip(pg, c, trip)["domestic_vnd"] is None and money() == before, "cleared domestic share")
    require(int(pg.value("SELECT count(*) FROM sokhach.trip_domestic_rev")) == saved + 1, "rejected command wrote a row")
    pg.rejects(f"UPDATE sokhach.trip_domestic_rev SET domestic_vnd=1 WHERE trip_id={trip}", message="immutable row")

    # Tháng khóa thì không ghi.
    fixture_open_month(pg, c, "2026-01-01")
    old, = _paste(pg, c, "2026-01-01", "ct-old", [("CUOCTAU000003", "1000", None)])
    call(pg, "set_month_lock", c, version(pg, c), "ct-lock", "2026-01-01", True)
    reject_call(pg, "set_trip_domestic", c, version(pg, c), "ct-nd-locked", old, 1, error="MONTH_LOCKED")
    for role in ("v7_app", "v7_reader"):
        pg.rejects("SELECT * FROM sokhach.trip_domestic_rev", user=role)
    pg.true("has_function_privilege('v7_app','sokhach.set_trip_domestic(bigint,bigint,text,bigint,bigint,jsonb)','EXECUTE') AND NOT "
            "has_function_privilege('v7_reader','sokhach.set_trip_domestic(bigint,bigint,text,bigint,bigint,jsonb)','EXECUTE')",
            "domestic grants")
    return "ocean fee subtracts with row VAT and FIFO; own column only; domestic share audited, money unchanged, locked month refused"


def check_cuoc_tau_tra_ho(pg) -> str:
    jan, month = "2026-01-01", pg.value(TODAY_MONTH)
    c = new_book(pg, (jan, 70000000))
    fixture_open_month(pg, c, jan)
    paid = json.loads(pg.value("SELECT to_jsonb(f) FROM sokhach.fee_type f WHERE name='Cước tàu trả hộ'"))
    require((paid["sign"], paid["kind"], paid["active"], paid["system_key"], paid["default_position"])
            == ("positive", "pass_through", True, None, None), f"paid ocean fee type {paid}")
    ocean, neo = (int(pg.value(f"SELECT id FROM sokhach.fee_type WHERE {which}")) for which in ("system_key='ocean'", "name_key='neo'"))

    # Tên cố định như Bảo hiểm: VAT nhận loại này theo tên.
    audits = pg.value("SELECT count(*) FROM sokhach.fee_type_audit")
    reject_call(pg, "rename_fee_type", "th-rename", paid["id"], "Cước trả hộ", error="FEE_TYPE_NAME_LOCKED")
    reject_call(pg, "rename_fee_type", "th-take", neo, " cước tàu TRẢ HỘ ", error="FEE_TYPE_NAME_LOCKED")
    reject_call(pg, "rename_fee_type", "th-swap", paid["id"], "Bảo hiểm", error="FEE_TYPE_NAME_LOCKED")
    require(pg.value("SELECT count(*) FROM sokhach.fee_type_audit") == audits, "refused rename wrote")
    call(pg, "set_book_fee_columns", c, version(pg, c), "th-column", json.dumps([neo, ocean, paid["id"]] if neo not in
         json.loads(pg.value("SELECT coalesce(jsonb_agg(id),'[]') FROM sokhach.fee_type WHERE default_position IS NOT NULL")) else [ocean, paid["id"]]))

    # Dòng sổ gốc: (trọn gói - cước tàu + phí) x 1,08 + cước trả hộ; nợ không đổi so với số sổ gốc đang tính.
    row = _legacy(pg, c, jan, 1, 70000000, 70000000, "TRAHO0000001")
    target = json.dumps({"legacy_row_id": row})
    call(pg, "record_receipt", c, version(pg, c), "th-thu", month, "THU TIỀN", 30000000)
    before = _same_everywhere(pg, c, jan)
    for key, kind, args in (("gia", "edit_legacy_trip", (row, "unit_price_vnd", "65000000")),
                            ("nd", "edit_legacy_trip", (row, "domestic_vnd", "15000000")),
                            ("cuoc", "set_trip_fee_type", (target, ocean, -43400000)),
                            ("ho", "set_trip_fee_type", (target, paid["id"], 43400000)),
                            ("neo", "set_trip_fee_type", (target, neo, 3029630))):
        call(pg, kind, c, version(pg, c), "th-" + key, *args)
    call(pg, "set_customer_vat", c, version(pg, c), "th-vat", vat_from(pg, jan, "row"), False)
    ledger = _same_everywhere(pg, c, jan)
    got = next(x for x in ledger["legacy_rows"] if x["id"] == row)
    # 65000000 - 43400000 + 3029630 = 24629630; VAT 1970370; cộng 43400000 trả hộ.
    require((got["domestic_vnd"], got["vat_vnd"], got["current"]["counted_vnd"]) == ("15000000", "1970370", "68029630"), f"legacy row {got}")
    require(int(ledger["total_outstanding_vnd"]) == int(before["total_outstanding_vnd"]) == 40000000, "book total moved")

    # Cước nội địa của dòng sổ gốc: không đổi một đồng nào của sổ, không thêm bản sửa dòng, có Lịch sử; xóa trắng là xóa ô.
    def money():
        ledger = call(pg, "get_ledger", c)
        return [ledger[k] for k in ("months", "total_outstanding_vnd", "receipts", "adjustments")] + [
            [(x["current"], x["vat_vnd"], x["fee_lines"]) for x in ledger["legacy_rows"]]]
    held, at, revs = money(), version(pg, c), pg.value(f"SELECT count(*) FROM sokhach.legacy_trip_rev WHERE legacy_row_id={row}")
    stamp = call(pg, "get_ledger_stamp", c)["stamp"]
    result = call(pg, "edit_legacy_trip", c, at, "th-nd-2", row, "domestic_vnd", "16000000", actor="nd-actor")
    require((result["version"], result["reallocated"]) == (at + 1, []), f"domestic result {result}")
    require(call(pg, "edit_legacy_trip", c, at, "th-nd-2", row, "domestic_vnd", "16000000") == result, "domestic retry changed result")
    require(money() == held and pg.value(f"SELECT count(*) FROM sokhach.legacy_trip_rev WHERE legacy_row_id={row}") == revs, "legacy domestic changed money")
    require(call(pg, "get_ledger_stamp", c)["stamp"] != stamp, "legacy domestic kept the book stamp")
    event = json.loads(pg.value(f"SELECT to_jsonb(e) FROM sokhach.event e WHERE customer_id={c} AND idempotency_key='th-nd-2'"))
    require(event["kind"] == "legacy_edit" and event["actor"] == "nd-actor" and event["before"]["legacy"]["container"] == "TRAHO0000001"
            and [event[side]["legacy"][key] for side in ("before", "after") for key in ("field", "value", "counted_vnd")]
            == ["domestic_vnd", "15000000", "68029630", "domestic_vnd", "16000000", "68029630"], f"domestic event {event}")
    saved = pg.value("SELECT count(*) FROM sokhach.trip_domestic_rev")
    for key, value, error in (("same", "16000000", "NO_CHANGE"), ("zero", "0", "INVALID_VND"), ("minus", "-1", "INVALID_VND"), ("text", "x", "INVALID_VND")):
        reject_call(pg, "edit_legacy_trip", c, version(pg, c), "th-nd-" + key, row, "domestic_vnd", value, error=error)
    call(pg, "set_month_lock", c, version(pg, c), "th-lock", jan, True)
    reject_call(pg, "edit_legacy_trip", c, version(pg, c), "th-nd-locked", row, "domestic_vnd", "1", error="MONTH_LOCKED")
    call(pg, "set_month_lock", c, version(pg, c), "th-open", jan, False)
    require(pg.value("SELECT count(*) FROM sokhach.trip_domestic_rev") == saved, "rejected command wrote a row")
    call(pg, "edit_legacy_trip", c, version(pg, c), "th-nd-clear", row, "domestic_vnd", "")
    require(next(x for x in call(pg, "get_ledger", c)["legacy_rows"] if x["id"] == row)["domestic_vnd"] is None and money() == held, "cleared legacy domestic")
    pg.rejects("INSERT INTO sokhach.trip_domestic_rev(customer_id,domestic_vnd,created_by_event) "
               f"SELECT customer_id,1,created_by_event FROM sokhach.trip_domestic_rev WHERE legacy_row_id={row} LIMIT 1", message="trip_domestic_rev_one_target")

    # Chuyến web cũng không chịu VAT trên cước trả hộ (mốc VAT tháng 1 áp tới tháng này).
    trip, = _paste(pg, c, month, "th-paste", [("TRAHO0000002", "50000000", None)])
    web = json.dumps({"trip_id": trip})
    call(pg, "set_trip_fee_type", c, version(pg, c), "th-web-cuoc", web, ocean, -30000000)
    call(pg, "set_trip_fee_type", c, version(pg, c), "th-web-ho", web, paid["id"], 12000000)
    got = next(x for x in call(pg, "get_ledger", c)["trips"] if x["id"] == trip)
    require((got["vat_vnd"], got["amount_vnd"]) == ("1600000", "33600000"), f"web trip {got}")
    assert_allocations(pg, c)
    # Bỏ các khoản trả hộ: ca sau chạy lại migration VAT cũ rồi migration này, và migration này dừng khi loại đang có khoản.
    for line in json.loads(pg.value(f"SELECT jsonb_agg(id) FROM sokhach.trip_fee_line WHERE fee_type_id={paid['id']} AND voided_by_event IS NULL")):
        call(pg, "void_trip_fee", c, version(pg, c), f"th-void-{line}", line)
    return "paid ocean fee owed without VAT on web and original rows, name locked; original-row domestic share audited, money unchanged"
