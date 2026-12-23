"""GHI-CHU-CHUYEN-01 (specs/ghi-chu-chuyen.md): ghi chú từng ô của chuyến web và dòng sổ gốc. Có Lịch sử, chống lặp, bỏ được; không đổi
một đồng nào, không đổi thân get_ledger. Chạy qua harness V7 dùng một lần (test_pg_v7_backend.py), dữ liệu giả."""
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
from test_pg_v7_backend_vat import TODAY_MONTH, _legacy, _paste

CELLS = ("container", "carrier", "shipper", "consignee", "event_date", "route", "unit_price_vnd", "customs", "domestic", "other_fee_vnd",
         "vat_vnd", "amount_vnd")


def _notes(pg, c):
    return call(pg, "get_cell_notes", c)


def _event(pg, c, key):
    return json.loads(pg.value(f"SELECT to_jsonb(e) FROM sokhach.event e WHERE customer_id={c} AND idempotency_key='{key}'"))


def check_ghi_chu(pg) -> str:
    jan, month = "2026-01-01", pg.value(TODAY_MONTH)
    c, other = new_book(pg, (jan, 0)), new_book(pg, (jan, 0))
    fixture_open_month(pg, c, jan)
    row = _legacy(pg, c, jan, 1, 7000000, 7000000, "GHICHU0000001")
    trip, second = _paste(pg, c, month, "gc-paste", [("GHICHU0000002", "5000000", "100000"), ("GHICHU0000003", None, None)])
    call(pg, "record_receipt", c, version(pg, c), "gc-thu", month, "THU TIỀN", 6000000)
    fee = int(pg.value("SELECT id FROM sokhach.fee_type WHERE name_key='neo'"))
    web, old = json.dumps({"trip_id": trip}), json.dumps({"legacy_row_id": row})
    require(_notes(pg, c) == {"trips": {}, "legacy_rows": {}}, "new book has notes")

    def body():
        """Cả thân get_ledger trừ Lịch sử và version: ghi chú không được đổi một chữ số nào."""
        return {key: value for key, value in call(pg, "get_ledger", c).items() if key not in ("events", "version")}
    held, at, stamp = body(), version(pg, c), call(pg, "get_ledger_stamp", c)["stamp"]

    result = call(pg, "set_cell_note", c, at, "gc-1", web, "unit_price_vnd", "  giá tạm\nhỏi lại  ", actor="nhap@fake.test")
    require(result == {"trip_id": trip, "field": "unit_price_vnd", "note": "giá tạm\nhỏi lại", "version": at + 1}, f"note result {result}")
    require(call(pg, "set_cell_note", c, at, "gc-1", web, "unit_price_vnd", "giá tạm\nhỏi lại") == result, "note retry changed result")
    reject_call(pg, "set_cell_note", c, at, "gc-1", web, "unit_price_vnd", "khác", error="IDEMPOTENCY_CONFLICT")
    reject_call(pg, "set_cell_note", c, at, "gc-stale", web, "route", "x", error="STALE_LEDGER")
    require(call(pg, "get_ledger_stamp", c)["stamp"] != stamp, "note kept the book stamp: the API cache would hide it")
    got = _notes(pg, c)["trips"][str(trip)]
    require(set(got) == {"unit_price_vnd"} and got["unit_price_vnd"]["text"] == "giá tạm\nhỏi lại"
            and got["unit_price_vnd"]["by"] == "nhap@fake.test" and got["unit_price_vnd"]["at"], f"note read {got}")
    event = _event(pg, c, "gc-1")
    require(event["kind"] == "trip_edit" and event["actor"] == "nhap@fake.test" and [event[side]["trip"] for side in ("before", "after")]
            == [{"id": trip, "debt_month": month, "status": "confirmed", "field": "cell_note", "cell": "unit_price_vnd", "value": value}
                for value in (None, "giá tạm\nhỏi lại")], f"note event {event}")

    # Mọi ô, cả ô máy tính và cột phí; mỗi ô một ghi chú; dòng sổ gốc cũng vậy.
    for n, cell in enumerate((*CELLS, f"fee:{fee}")):
        for name, target in (("web", web), ("old", old)):
            if (name, cell) != ("web", "unit_price_vnd"):
                call(pg, "set_cell_note", c, version(pg, c), f"gc-{name}-{n}", target, cell, f"{name} {cell}")
    notes = _notes(pg, c)
    require(set(notes["trips"][str(trip)]) == set(notes["legacy_rows"][str(row)]) == {*CELLS, f"fee:{fee}"}, f"cells {notes}")
    require(set(notes["trips"]) == {str(trip)} and set(notes["legacy_rows"]) == {str(row)}, "note leaked to another row")
    event = _event(pg, c, "gc-old-0")
    require(event["kind"] == "legacy_edit" and event["before"]["legacy"]["container"] == "GHICHU0000001"
            and [event[side]["legacy"][key] for side in ("before", "after") for key in ("kind", "legacy_row_id", "field", "cell", "value", "counted_vnd")]
            == ["trip", row, "cell_note", "container", None, "7000000", "trip", row, "cell_note", "container", "old container", "7000000"],
            f"legacy note event {event}")

    # Sửa, bỏ, ghi lại; chuyến chưa giá (chờ kiểm) vẫn ghi được.
    call(pg, "set_cell_note", c, version(pg, c), "gc-edit", web, "route", "đổi ý")
    require(_notes(pg, c)["trips"][str(trip)]["route"]["text"] == "đổi ý", "edited note")
    call(pg, "set_cell_note", c, version(pg, c), "gc-clear", web, "route", " \n ")
    require("route" not in _notes(pg, c)["trips"][str(trip)], "cleared note still shows")
    require([_event(pg, c, "gc-clear")[side]["trip"]["value"] for side in ("before", "after")] == ["đổi ý", None], "cleared note history")
    reject_call(pg, "set_cell_note", c, version(pg, c), "gc-clear-2", web, "route", "", error="NO_CHANGE")
    call(pg, "set_cell_note", c, version(pg, c), "gc-long", json.dumps({"trip_id": second}), "route", "ă" * 500)

    saved, at = pg.value("SELECT count(*) FROM sokhach.cell_note_rev"), version(pg, c)
    for n, (target, cell, note, error) in enumerate((
            (web, "container", "web container", "NO_CHANGE"), (web, "route", "x" * 501, "INVALID_COMMAND"),
            (web, "stt", "x", "INVALID_FIELD"), (web, None, "x", "INVALID_FIELD"), (web, "fee:0", "x", "INVALID_FIELD"),
            (web, "fee:999999999", "x", "INVALID_FIELD"), (web, "route\n", "x", "INVALID_FIELD"),
            (json.dumps({"trip_id": 999999999}), "route", "x", "TRIP_NOT_FOUND"),
            (json.dumps({"legacy_row_id": 999999999}), "route", "x", "LEGACY_NOT_FOUND"),
            (json.dumps({"trip_id": "abc"}), "route", "x", "INVALID_COMMAND"), ("[]", "route", "x", "INVALID_COMMAND"),
            ("{}", "route", "x", "INVALID_COMMAND"),
            (json.dumps({"trip_id": trip, "legacy_row_id": row}), "route", "x", "INVALID_COMMAND"))):
        reject_call(pg, "set_cell_note", c, at, f"gc-bad-{n}", target, cell, note, error=error)
    for target, error in ((web, "TRIP_NOT_FOUND"), (old, "LEGACY_NOT_FOUND")):   # chuyến của sổ khác
        reject_call(pg, "set_cell_note", other, version(pg, other), "gc-other-" + error, target, "route", "x", error=error)
    require((pg.value("SELECT count(*) FROM sokhach.cell_note_rev"), version(pg, c)) == (saved, at), "refused note wrote something")

    require(body() == held, "a note changed the ledger body")
    assert_allocations(pg, c)

    # Khóa tháng chỉ chặn máy (BO-KHOA-THANG-01): người vẫn ghi chú được ở tháng khóa.
    call(pg, "set_month_lock", c, version(pg, c), "gc-lock", jan, True)
    reject_call(pg, "set_cell_note", c, version(pg, c), "gc-machine", old, "route", "máy", error="MONTH_LOCKED")
    call(pg, "set_cell_note", c, version(pg, c), "gc-person", old, "route", "người ghi", actor="nhap@fake.test")

    # Chuyến đã xóa thì không ghi thêm; chữ cũ vẫn nằm trong Lịch sử.
    call(pg, "delete_trip", c, version(pg, c), "gc-delete", trip)
    reject_call(pg, "set_cell_note", c, version(pg, c), "gc-deleted", web, "route", "x", error="TRIP_NOT_FOUND")
    pg.rejects("UPDATE sokhach.cell_note_rev SET note='x'", message="immutable row")
    pg.rejects("DELETE FROM sokhach.cell_note_rev", message="immutable row")
    signature = "sokhach.set_cell_note(bigint,bigint,text,jsonb,text,text)"
    pg.true(f"has_function_privilege('v7_app','{signature}','EXECUTE') AND NOT has_function_privilege('v7_reader','{signature}','EXECUTE') "
            "AND has_function_privilege('v7_app','sokhach.get_cell_notes(bigint)','EXECUTE') "
            "AND NOT has_function_privilege('v7_reader','sokhach.get_cell_notes(bigint)','EXECUTE') "
            "AND NOT has_table_privilege('v7_app','sokhach.cell_note_rev','SELECT')", "note grants")
    pg.rejects("SELECT sokhach.get_cell_notes(1)", user="v7_app")   # không có người đăng nhập thì không đọc được
    return "cell notes on every column of web and original rows: audited, idempotent, removable; ledger body identical; month lock stops machines only"
