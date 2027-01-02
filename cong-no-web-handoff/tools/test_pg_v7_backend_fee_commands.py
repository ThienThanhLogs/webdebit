"""PR-B behavior; run only through disposable test_pg_v7_backend.py harness."""
import json

from pg_v7_harness import (
    ANH_GIAY_NHO_MIGRATION,
    AUDIT_KIEN_TRUC_MIGRATION,
    AUDIT_SQL_MIGRATION,
    DIEU_CHINH_THEO_GIA_MIGRATION,
    GOM_NO_CHUYEN_MIGRATION,
    KHOA_CHU_MIGRATION,
    KIEM_TAB_MIGRATION,
    ROOT,
    SO_DA_THAY_MIGRATION,
    SO_DA_THAY_ROLLBACK,
    SO_DOC_NHANH_MIGRATION,
    SO_GON_MIGRATION,
    SUA_PHIEU_MIGRATION,
    THANG_HIEN_TAI_MIGRATION,
    THEO_BOOKING_MIGRATION,
    THEO_BOOKING_TIEN_MIGRATION,
    VAT_SO_GOC_MIGRATION,
    VAT_SO_MIGRATION,
    actor_sql,
    call,
    fixture_open_month,
    lit,
    new_book,
    reject_call,
    require,
    trip_json,
    version,
)


def check_fee_commands(pg):
    c = new_book(pg, ("2026-01-01", 100))
    fixture_open_month(pg, c, "2026-01-01")
    rows = [json.loads(trip_json(container=f"FEE-{i}"))[0] for i in range(20)]
    for i, row in enumerate(rows):
        row["booking"] = f"FEE-{i}"
    ids = call(pg, "paste_trips", c, 0, "fee-paste", "2026-01-01", json.dumps(rows))["trip_ids"]
    targets = json.dumps([{"trip_id": i} for i in ids])
    ft = call(pg, "add_fee_type", "fee-new-type", "FAKE FEE", "service")["id"]
    other = int(pg.value("SELECT id FROM sokhach.fee_type WHERE system_key='other'"))
    initial = int(pg.value("SELECT id FROM sokhach.fee_type WHERE system_key='initial'"))
    discount = int(pg.value("SELECT id FROM sokhach.fee_type WHERE system_key='discount'"))
    # Count actual reallocate invocations without changing its money behavior.
    pg.sql("CREATE TABLE public.fee_calls(n int); INSERT INTO public.fee_calls VALUES(0); "
           "ALTER FUNCTION sokhach.reallocate(bigint,text) RENAME TO fee_original_reallocate; "
           "CREATE FUNCTION sokhach.reallocate(bigint,text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$ "
           "BEGIN UPDATE public.fee_calls SET n=n+1; RETURN sokhach.fee_original_reallocate($1,$2); END $$")
    try:
        before = int(pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={c}"))
        result = call(pg, "add_trip_fees", c, 1, "fee-batch", targets, ft, 10, "batch")
        require(pg.value("SELECT n FROM public.fee_calls") == "1", "batch did not allocate exactly once")
        require(int(pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={c}")) == before + 1, "batch event count")
        require(len(result["targets"]) == 20, "batch incomplete")
    finally:
        pg.sql("DROP FUNCTION sokhach.reallocate(bigint,text); ALTER FUNCTION sokhach.fee_original_reallocate(bigint,text) RENAME TO reallocate; DROP TABLE public.fee_calls")
    require(call(pg, "add_trip_fees", c, 1, "fee-batch", targets, ft, 10, "batch") == result, "batch retry changed")
    reject_call(pg, "add_trip_fees", c, version(pg, c), "fee-batch", targets, ft, 11, "batch", error="IDEMPOTENCY_CONFLICT")
    target = json.dumps({"trip_id": ids[0]})
    def add(key, amount=5, type_id=ft, book=c, selected=targets):
        return call(pg, "add_trip_fees", book, version(pg, book), key, selected, type_id, amount, None)
    def reject(key, error, amount=5, type_id=ft, book=c, selected=targets):
        reject_call(pg, "add_trip_fees", book, version(pg, book), key, selected, type_id, amount, None, error=error)
    add("fee-duplicate-type", selected=json.dumps([{"trip_id": ids[0]}]))
    call(pg, "set_trip_fee_type", c, version(pg, c), "fee-set", target, ft, 7)
    require(pg.value(f"SELECT count(*) FROM sokhach.trip_fee_line WHERE trip_id={ids[0]} AND fee_type_id={ft} AND voided_by_event IS NULL") == "1", "set kept old same-type lines")
    line = int(pg.value(f"SELECT id FROM sokhach.trip_fee_line WHERE trip_id={ids[0]} AND voided_by_event IS NULL"))
    call(pg, "replace_trip_fee", c, version(pg, c), "fee-replace", line, other, 7, "same total")
    require(next(t for t in call(pg, "get_ledger", c)["trips"] if t["id"] == ids[0])["other_fee_vnd"] == "7", "replace changed total")
    line = int(pg.value(f"SELECT id FROM sokhach.trip_fee_line WHERE trip_id={ids[0]} AND voided_by_event IS NULL"))
    v = version(pg, c)
    voided = call(pg, "void_trip_fee", c, v, "fee-void", line)
    require(call(pg, "void_trip_fee", c, v, "fee-void", line) == voided, "void retry failed")
    for key, book in (("fee-void-again", c), ("fee-void-stranger", new_book(pg, ("2026-01-01", 1)))):
        reject_call(pg, "void_trip_fee", book, version(pg, book), key, line, error="FEE_LINE_NOT_FOUND")
    reject_call(pg, "replace_trip_fee", c, version(pg, c), "fee-replace-voided", line, other, 7, None, error="FEE_LINE_NOT_FOUND")
    for key, amount, type_id, error in [("zero", 0, ft, "FEE_AMOUNT_INVALID"), ("sign", -1, ft, "FEE_SIGN_INVALID"),
                                       ("discount-sign", 1, discount, "FEE_SIGN_INVALID"), ("system", 1, initial, "FEE_TYPE_SYSTEM"),
                                       ("overflow", 9223372036854775808, ft, "out of range")]:
        reject(key, error, amount, type_id)
    # Sum overflow, not only bigint argument conversion.
    reject("sum-overflow", "FEE_AMOUNT_INVALID", 9223372036854775807, selected=json.dumps([{ "trip_id": ids[1]}]))
    reject_call(pg, "add_trip_fees", c, 0, "stale", targets, ft, 1, None, error="VERSION_CONFLICT")
    stranger = new_book(pg, ("2026-01-01", 1))
    reject("cross-customer", "TRIP_NOT_FOUND", book=stranger)
    locked = call(pg, "paste_trips", c, version(pg, c), "locked-paste", "2026-02-01",
                  json.dumps([{**rows[0], "booking": "FEE-LOCKED", "container": "FEE-LOCKED", "date": "01/02/2026"}]))["trip_ids"][0]
    reject("locked-batch", "MONTH_LOCKED", selected=json.dumps([{"trip_id": i} for i in ids] + [{"trip_id": locked}]))
    require(pg.value(f"SELECT count(*) FROM sokhach.trip_fee_line WHERE customer_id={c} AND created_by_event IN (SELECT id FROM sokhach.event WHERE idempotency_key='locked-batch')") == "0", "locked batch leaked")
    pending = call(pg, "paste_trips", c, version(pg, c), "pending-paste", "2026-01-01", json.dumps([rows[0]]))["trip_ids"][0]
    reject("pending", "TRIP_PENDING_REVIEW", selected=json.dumps([{"trip_id": pending}]))
    ledger_line = next(t for t in call(pg, "get_ledger", c)["trips"] if t["id"] == ids[1])["fee_lines"][0]
    require(set(ledger_line) == {"id", "fee_type_id", "amount_vnd", "note"}
            and ledger_line["fee_type_id"] == ft and ledger_line["amount_vnd"] == "10"
            and ledger_line["note"] == "batch", "ledger fee line contract")
    call(pg, "set_trip_fee_type", c, version(pg, c), "clear-fee-cell", json.dumps({"trip_id": ids[2]}), ft, None)
    require(next(t for t in call(pg, "get_ledger", c)["trips"] if t["id"] == ids[2])["fee_lines"] == [], "NULL did not clear type")
    # Sửa số ở ô cột (đặt loại = số) giữ ghi chú của khoản; ids[3] đang có một khoản 10 ghi chú "batch".
    call(pg, "set_trip_fee_type", c, version(pg, c), "fee-set-note", json.dumps({"trip_id": ids[3]}), ft, 12)
    edited = next(t for t in call(pg, "get_ledger", c)["trips"] if t["id"] == ids[3])
    require([(x["amount_vnd"], x["note"]) for x in edited["fee_lines"]] == [("12", "batch")] and edited["other_fee_vnd"] == "12",
            f"set dropped the fee note {edited['fee_lines']}")
    # Hai khoản cùng loại gộp thành một thì nối ghi chú theo thứ tự khoản, bỏ ghi chú trống và ghi chú lặp; khoản loại khác không đụng.
    trip3 = json.dumps({"trip_id": ids[3]})
    def fee_notes():
        return [(x["fee_type_id"], x["amount_vnd"], x["note"]) for x in next(t for t in call(pg, "get_ledger", c)["trips"] if t["id"] == ids[3])["fee_lines"]]
    for key, type_id, amount, note in (("note-2", ft, 5, "ghi thêm"), ("note-3", ft, 4, "batch"), ("note-4", ft, 3, None), ("note-5", ft, 2, " "), ("note-6", other, 1, "khác")):
        call(pg, "add_trip_fees", c, version(pg, c), f"fee-{key}", json.dumps([{"trip_id": ids[3]}]), type_id, amount, note)
    v = version(pg, c)
    joined = call(pg, "set_trip_fee_type", c, v, "fee-set-joined", trip3, ft, 20)
    require(sorted(fee_notes()) == sorted([(ft, "20", "batch; ghi thêm"), (other, "1", "khác")]), f"set did not join the notes {fee_notes()}")
    event = json.loads(pg.value(f"SELECT jsonb_build_object('before',\"before\",'after',\"after\") FROM sokhach.event WHERE id={joined['event_id']}"))
    require("batch; ghi thêm" in [x["note"] for x in event["after"]["targets"][0]["fee_lines"]] and len(event["before"]["targets"][0]["fee_lines"]) == 6,
            "history lost the notes of the merged fees")
    require(call(pg, "set_trip_fee_type", c, v, "fee-set-joined", trip3, ft, 20) == joined, "set retry changed after keeping the note")
    # Ghi chú nối quá 2000 ký tự thì từ chối, không cắt bớt.
    call(pg, "add_trip_fees", c, version(pg, c), "fee-note-long", json.dumps([{"trip_id": ids[3]}]), ft, 1, "x" * 1990)
    reject_call(pg, "set_trip_fee_type", c, version(pg, c), "fee-note-too-long", trip3, ft, 21, error="INVALID_COMMAND")
    # Xóa trắng ô bỏ cả khoản lẫn ghi chú; gõ lại số là khoản mới, không ghi chú.
    call(pg, "set_trip_fee_type", c, version(pg, c), "fee-note-clear", trip3, ft, None)
    require(fee_notes() == [(other, "1", "khác")], "clearing the cell kept a fee")
    call(pg, "set_trip_fee_type", c, version(pg, c), "fee-note-refill", trip3, ft, 12)
    require(sorted(fee_notes()) == sorted([(ft, "12", None), (other, "1", "khác")]), "refilled cell got an old note")
    # Dòng sổ gốc đi đường ghi riêng (_change_legacy): ghi chú cũng còn, tiền = đơn giá + số mới.
    from test_pg_v7_backend_vat import _legacy
    old_book = new_book(pg, ("2026-01-01", 100))
    fixture_open_month(pg, old_book, "2026-01-01")
    old_row = _legacy(pg, old_book, "2026-01-01", 1, 100, 100, "GHICHU000001")
    old_target = {"legacy_row_id": old_row}
    call(pg, "add_trip_fees", old_book, version(pg, old_book), "fee-old-note", json.dumps([old_target]), other, 10, "hai ngày")
    call(pg, "set_trip_fee_type", old_book, version(pg, old_book), "fee-old-set", json.dumps(old_target), other, 12)
    got = next(x for x in call(pg, "get_ledger", old_book)["legacy_rows"] if x["id"] == old_row)
    require([(x["amount_vnd"], x["note"]) for x in got["fee_lines"]] == [("12", "hai ngày")] and got["current"]["counted_vnd"] == "112",
            f"set on an original-book row {got['fee_lines']} {got['current']}")
    # COT-PHU-PHI-02: trang Loại phụ phí đếm chuyến và sổ có khoản chưa hủy của loại (ids[0] đã đổi loại rồi hủy, ids[2] đã xóa ô).
    row = next(t for t in call(pg, "get_fee_type_overview")["fee_types"] if t["id"] == ft)
    require((row["trips"], row["books"]) == (18, 1), f"overview usage {row['trips']}/{row['books']}")
    # Every successful command commits deferred cache checks; additionally compare every trip.
    pg.true("NOT EXISTS(SELECT 1 FROM sokhach.v_trip_current t LEFT JOIN LATERAL (SELECT sum(amount_vnd)::bigint total FROM sokhach.trip_fee_line WHERE trip_id=t.id AND voided_by_event IS NULL) f ON true WHERE (SELECT other_fee_vnd FROM sokhach.trip_price_rev WHERE trip_id=t.id ORDER BY id DESC LIMIT 1) IS DISTINCT FROM f.total)", "FEE_CACHE_MISMATCH")


def check_book_columns(pg, c, d, ft, defaults, columns, set_columns):
    """COT-PHU-PHI-03: cột riêng của một sổ, sau bộ chung; lệnh sổ (version, Lịch sử sổ), không đổi sổ khác."""
    ft2 = call(pg, "add_fee_type", "own-second-type", "FAKE OWN", "service")["id"]
    other = int(pg.value("SELECT id FROM sokhach.fee_type WHERE system_key='other'"))
    def own(book=c):
        return [x["fee_type_id"] for x in call(pg, "get_ledger", book)["fee_columns"] if x.get("book")]
    def set_own(key, ids, book=c, **kw):
        return call(pg, "set_book_fee_columns", book, version(pg, book), key, json.dumps(ids), **kw)
    def own_books():
        return {t["id"]: t["own_books"] for t in call(pg, "get_fee_type_overview")["fee_types"]}
    v, vd, stamp = version(pg, c), version(pg, d), call(pg, "get_ledger_stamp", c)["stamp"]
    result = set_own("own-add", [ft], actor="own-actor")
    require(result == {"fee_columns": [ft], "version": v + 1}, f"own result {result}")
    require(call(pg, "set_book_fee_columns", c, v, "own-add", json.dumps([ft])) == result, "own retry")
    reject_call(pg, "set_book_fee_columns", c, v, "own-add", json.dumps([ft2]), error="IDEMPOTENCY_CONFLICT")
    require(columns() == defaults + [ft] and own() == [ft] and columns(d) == defaults and version(pg, d) == vd,
            "own column only on its book")
    cols = call(pg, "get_ledger", c)["fee_columns"]
    require([x["position"] for x in cols] == list(range(1, len(defaults) + 2)) and "book" not in cols[0]
            and cols[-1]["book"] is True, "own column positions")
    require(call(pg, "get_ledger_stamp", c)["stamp"] != stamp, "own column kept the book stamp")
    event = json.loads(pg.value(f"SELECT to_jsonb(e) FROM sokhach.event e WHERE customer_id={c} AND idempotency_key='own-add'"))
    require(event["kind"] == "set_book_fee_columns" and event["actor"] == "own-actor"
            and event["before"] == {"fee_columns": []} and event["after"] == {"fee_columns": [ft]}, "own event")
    for key, ids, error in (("own-shared", [defaults[0]], "FEE_COLUMNS_CHANGED"), ("own-system", [other], "FEE_TYPE_INACTIVE"),
                            ("own-missing", [999999999], "FEE_TYPE_INACTIVE"), ("own-same", [ft], "NO_CHANGE"),
                            ("own-dup", [ft, ft], "INVALID_COMMAND"), ("own-text", [str(ft)], "INVALID_COMMAND"),
                            ("own-zero", [0], "INVALID_COMMAND")):
        reject_call(pg, "set_book_fee_columns", c, version(pg, c), key, json.dumps(ids), error=error)
    reject_call(pg, "set_book_fee_columns", c, version(pg, c), "own-object", "{}", error="INVALID_COMMAND")
    reject_call(pg, "set_book_fee_columns", c, version(pg, c) - 1, "own-stale", "[]", error="STALE_LEDGER")
    set_own("own-two", [ft, ft2])
    set_own("own-move", [ft2, ft])
    require(own() == [ft2, ft] and columns() == defaults + [ft2, ft], "own column order")
    counts = own_books()
    require((counts[ft], counts[ft2], counts[defaults[0]]) == (1, 1, 0), f"overview own books {counts[ft]}/{counts[ft2]}")
    # Dùng cho mọi sổ: loại vào bộ chung thì thôi là cột riêng; ẩn ở mọi sổ thì không hiện lại thành cột riêng.
    set_columns("own-promote", defaults, defaults + [ft])
    require(columns() == defaults + [ft, ft2] and own() == [ft2] and columns(d) == defaults + [ft], "promoted column")
    require(own_books()[ft] == 0, "promoted own books")
    reject_call(pg, "set_book_fee_columns", c, version(pg, c), "own-stale-shared", json.dumps([ft2, ft]), error="FEE_COLUMNS_CHANGED")
    set_columns("own-unpromote", defaults + [ft], defaults)
    require(own() == [ft2] and columns(d) == defaults, "hidden shared column came back as own")
    require(pg.value(f"SELECT count(*) FROM sokhach.book_fee_column WHERE fee_type_id={ft}") == "0", "hidden shared column rows")
    # Ngừng dùng bỏ cột riêng ở mọi sổ; dùng lại không tự thêm.
    set_own("own-again", [ft2, ft])
    call(pg, "set_fee_type_active", "own-off", ft2, False)
    require(own() == [ft], "inactive own column")
    call(pg, "set_fee_type_active", "own-on", ft2, True)
    require(own() == [ft], "reactivated own column")
    set_own("own-clear", [])
    require(own() == [] and columns() == defaults, "own columns cleared")
    return ft2


def check_fee_catalog(pg):
    result = call(pg, "add_fee_type", "catalog-key", "FAKE CATALOG", "service", actor="catalog-actor")
    ft = result["id"]
    require(call(pg, "add_fee_type", "catalog-key", "FAKE CATALOG", "service") == result, "catalog retry")
    reject_call(pg, "add_fee_type", "catalog-key", "changed", "service", error="IDEMPOTENCY_CONFLICT")
    reject_call(pg, "add_fee_type", "catalog-duplicate", " fake catalog ", "service", error="FEE_TYPE_DUPLICATE")
    call(pg, "rename_fee_type", "catalog-rename", ft, "FAKE RENAMED")
    call(pg, "set_fee_type_kind", "catalog-kind", ft, "pass_through")
    call(pg, "set_fee_type_active", "catalog-off", ft, False)
    require(pg.value(f"SELECT actor FROM sokhach.fee_type_audit WHERE fee_type_id={ft} ORDER BY id LIMIT 1") == "catalog-actor", "catalog actor")
    # COT-PHU-PHI-02: một bộ cột chung cho mọi sổ, bắt đầu từ bảy cột mặc định; sổ mới (kể cả không có dòng book_fee_column) thấy bộ đó.
    c, d = new_book(pg, ("2026-01-01", 1)), new_book(pg, ("2026-01-01", 1))
    def columns(book=c):
        return [x["fee_type_id"] for x in call(pg, "get_ledger", book)["fee_columns"]]
    def set_columns(key, expected, ids, **kw):
        return call(pg, "set_fee_columns", key, json.dumps(expected), json.dumps(ids), **kw)
    defaults = [int(x) for x in pg.value("SELECT string_agg(id::text,',' ORDER BY default_position) FROM sokhach.fee_type WHERE default_position IS NOT NULL").split(",")]
    require(len(defaults) == 7 and columns() == defaults == columns(d), "seven shared columns")
    other = int(pg.value("SELECT id FROM sokhach.fee_type WHERE system_key='other'"))
    for key, expected, ids, error in (("inactive-column", defaults, defaults + [ft], "FEE_TYPE_INACTIVE"),
                                      ("system-column", defaults, defaults + [other], "FEE_TYPE_INACTIVE"),
                                      ("stale-columns", defaults[1:], defaults + [ft], "FEE_COLUMNS_CHANGED"),
                                      ("same-columns", defaults, defaults, "NO_CHANGE"),
                                      ("duplicate-columns", defaults, [defaults[0], defaults[0]], "INVALID_COMMAND"),
                                      ("text-column", defaults, [str(defaults[0])], "INVALID_COMMAND")):
        reject_call(pg, "set_fee_columns", key, json.dumps(expected), json.dumps(ids), error=error)
    reject_call(pg, "set_fee_columns", "object-columns", json.dumps(defaults), "{}", error="INVALID_COMMAND")
    call(pg, "set_fee_type_active", "catalog-on", ft, True)
    stamp = call(pg, "get_ledger_stamp", d)["stamp"]
    versions = (version(pg, c), version(pg, d))
    added = set_columns("columns-add", defaults, defaults + [ft], actor="columns-actor")
    require(added == {"fee_columns": defaults + [ft]}, "columns result")
    require(set_columns("columns-add", defaults, defaults + [ft]) == added, "columns retry")
    reject_call(pg, "set_fee_columns", "columns-add", json.dumps(defaults), json.dumps(defaults[:1]), error="IDEMPOTENCY_CONFLICT")
    require(columns() == defaults + [ft] == columns(d), "shared columns on every book")
    require(call(pg, "get_ledger_stamp", d)["stamp"] != stamp, "column change kept the book stamp")
    require((version(pg, c), version(pg, d)) == versions, "column change bumped a book version")
    audit = json.loads(pg.value("SELECT to_jsonb(a) FROM sokhach.fee_type_audit a WHERE idempotency_key='columns-add'"))
    require(audit["fee_type_id"] is None and audit["actor"] == "columns-actor"
            and audit["before_value"] == {"fee_columns": defaults} and audit["after_value"] == {"fee_columns": defaults + [ft]},
            "columns audit")
    set_columns("columns-move", defaults + [ft], [ft] + defaults)
    require(columns() == [ft] + defaults, "column order")
    # Ngừng dùng bỏ cột của loại; dùng lại không tự thêm cột.
    call(pg, "set_fee_type_active", "catalog-off-again", ft, False)
    require(columns() == defaults, "inactive type kept its column")
    call(pg, "set_fee_type_active", "catalog-on-again", ft, True)
    require(columns() == defaults, "reactivated type got a column")
    overview = call(pg, "get_fee_type_overview")
    row = next(t for t in overview["fee_types"] if t["id"] == ft)
    require(row["name"] == "FAKE RENAMED" and row["kind"] == "pass_through" and (row["trips"], row["books"]) == (0, 0)
            and "name_key" not in row and row["default_position"] is None, "overview row")
    require([e["payload"]["command"] for e in overview["events"][:3]] == ["set_fee_type_active", "set_fee_type_active", "set_fee_columns"]
            and overview["events"][2]["after"] == {"fee_columns": [ft] + defaults}, "overview events newest first")
    require(len(call(pg, "get_fee_type_overview")["events"]) <= 50, "overview keeps 50 events")
    for name, value in (("rename_fee_type", "SYSTEM"), ("set_fee_type_kind", "pass_through"), ("set_fee_type_active", False)):
        reject_call(pg, name, "system-" + name, other, value, error="FEE_TYPE_SYSTEM")
    # SOAT-TIEN-02: phí Bảo hiểm miễn VAT theo tên loại (_vat_exempt), nên tên đó cố định: không đổi tên loại Bảo hiểm, không đặt
    # tên loại khác là Bảo hiểm; lệnh bị từ chối không ghi gì. Đổi mà name_key vẫn là "bảo hiểm" thì được.
    insured = int(pg.value("SELECT id FROM sokhach.fee_type WHERE name_key='bảo hiểm'"))
    insured_name = pg.value(f"SELECT name FROM sokhach.fee_type WHERE id={insured}")
    audits = pg.value("SELECT count(*) FROM sokhach.fee_type_audit")
    reject_call(pg, "rename_fee_type", "insured-rename", insured, "Bảo hiểm hàng", error="FEE_TYPE_NAME_LOCKED")
    reject_call(pg, "rename_fee_type", "insured-take", ft, " bảo hiểm ", error="FEE_TYPE_NAME_LOCKED")
    require(pg.value(f"SELECT name FROM sokhach.fee_type WHERE id={insured}") == insured_name
            and pg.value("SELECT count(*) FROM sokhach.fee_type_audit") == audits, "refused insurance rename wrote")
    call(pg, "rename_fee_type", "insured-same-key", insured, f" {insured_name} ")
    require(pg.value(f"SELECT name_key FROM sokhach.fee_type WHERE id={insured}") == "bảo hiểm", "same-key insurance rename")
    set_columns("no-columns", defaults, [])
    require(columns() == [], "zero columns")
    set_columns("columns-back", [], defaults)   # các case sau dùng bộ mặc định
    ft2 = check_book_columns(pg, c, d, ft, defaults, columns, set_columns)
    for name in ("trip_fee_line", "fee_type", "book_fee_column", "fee_type_audit"):
        pg.rejects(f"INSERT INTO sokhach.{name} DEFAULT VALUES", user="v7_app", message="permission denied")
    for name in ("add_trip_fees", "set_trip_fee_type", "replace_trip_fee", "void_trip_fee", "add_fee_type", "rename_fee_type", "set_fee_type_kind", "set_fee_type_active", "set_fee_columns", "set_book_fee_columns", "get_fee_types", "get_fee_type_overview"):
        pg.true(f"(SELECT has_function_privilege('v7_app',oid,'EXECUTE') FROM pg_proc WHERE pronamespace='sokhach'::regnamespace AND proname={lit(name)})", "new command not executable")
    pg.true("NOT has_function_privilege('v7_reader','sokhach.set_book_fee_columns(bigint,bigint,text,jsonb)','EXECUTE')", "reader can set book columns")
    require(json.loads(pg.value(actor_sql("SELECT sokhach.get_fee_types()"), user="v7_app"))["fee_types"], "app catalog read")
    require(json.loads(pg.value(actor_sql("SELECT sokhach.get_fee_type_overview()"), user="v7_app"))["fee_types"], "app overview read")
    # Migration reruns preserve financial rows and definitions.
    migration = (ROOT / "cong-no-web-handoff/tools/migrations/2026-10-29-v7-phu-phi-b.sql").read_text(encoding="utf-8")
    snapshot = pg.value("SELECT jsonb_agg(to_jsonb(v) ORDER BY customer_id,debt_month) FROM sokhach.v_outstanding_month v")
    p2 = (ROOT / "cong-no-web-handoff/tools/migrations/2026-10-29-v7-phu-phi-b-p2.sql").read_text(encoding="utf-8")
    chung_tu = (ROOT / "cong-no-web-handoff/tools/migrations/2026-10-29-v7-chung-tu.sql").read_text(encoding="utf-8")
    # SK-001: phu-phi-b tạo hàm SQL gọi _change_trip_fees, _change_legacy theo số tham số cũ; còn chữ ký có saw thì mơ hồ (42725)
    # ngay lúc tạo. Hoàn tác saw trước, áp lại sau file cũ cuối cùng.
    pg.sql(SO_DA_THAY_ROLLBACK.read_text(encoding="utf-8"))
    for _ in range(2):
        pg.sql(migration)
        pg.sql(p2)
    # Later migrations rewrite the same event constraints; reapply them so the shared DB stays canonical.
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-10-29-v7-bang-gia.sql").read_text(encoding="utf-8"))
    pg.sql(chung_tu)  # PR-B dựng lại ràng buộc event; CHUNG-TU-01 phải chạy sau như khi triển khai
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-10-29-v7-xoa-dieu-chinh-thang.sql").read_text(encoding="utf-8"))  # XOA-DC-THANG-01 dựng lại ràng buộc event sau CHUNG-TU-01
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-10-29-v7-ps-fee.sql").read_text(encoding="utf-8"))  # tách phụ phí PS chạy sau cùng
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-04-v7-ps-gop.sql").read_text(encoding="utf-8"))  # ps-fee trả _rewrite_trip_fees cũ; MAY-PS-01 trả về bản 4/11
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-06-v7-ps-phan-bo-lai.sql").read_text(encoding="utf-8"))  # SOAT-TIEN-01 (2): bản _rewrite_trip_fees hiện hành (6/12)
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-10-29-v7-ra-ghi-tien.sql").read_text(encoding="utf-8"))  # bảng giá cũ thay apply_price_table; trả về bản 29/10
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-10-30-v7-can-du.sql").read_text(encoding="utf-8"))  # ra-ghi-tien trả record_receipt cũ; CAN-DU-01 trả về bản 30/10
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-01-v7-chan-trung-hang-cho.sql").read_text(encoding="utf-8"))  # paste_trips hiện hành (1/11)
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-04-v7-index-container.sql").read_text(encoding="utf-8"))  # chan-trung trả list_legacy_trip_refs cũ
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-04-v7-ledger-events.sql").read_text(encoding="utf-8"))  # p2 trả get_ledger cũ; MO-SO-NHANH-02 trả về bản hiện hành
    pg.sql(SO_GON_MIGRATION.read_text(encoding="utf-8"))  # audit SQL F4: get_ledger, ba lệnh ghi Sheet, schema_level hiện hành
    pg.sql(THANG_HIEN_TAI_MIGRATION.read_text(encoding="utf-8"))  # SK-C1: get_ledger hiện hành
    pg.sql(GOM_NO_CHUYEN_MIGRATION.read_text(encoding="utf-8"))  # gom nợ chuyến: bản hiện hành
    pg.sql(VAT_SO_MIGRATION.read_text(encoding="utf-8"))  # VAT-SO-01: bản hiện hành
    pg.sql(VAT_SO_GOC_MIGRATION.read_text(encoding="utf-8"))  # VAT-SO-02: bản hiện hành
    pg.sql(SO_DOC_NHANH_MIGRATION.read_text(encoding="utf-8"))  # SO-DOC-NHANH: get_ledger hiện hành
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-18-v7-mo-so-tat-jit.sql").read_text(encoding="utf-8"))  # ledger-events xóa cấu hình hàm; MO-SO-NHANH-03 tắt lại JIT
    pg.sql(KHOA_CHU_MIGRATION.read_text(encoding="utf-8"))
    pg.sql(KIEM_TAB_MIGRATION.read_text(encoding="utf-8"))  # KIEM-TAB-01 thay edit_trip_info/resolve_sheet_conflict sau KHOA-CHU-01
    pg.sql(AUDIT_KIEN_TRUC_MIGRATION.read_text(encoding="utf-8"))  # audit 19/11: bản edit_trip_info/record_mark hiện hành
    pg.sql(AUDIT_SQL_MIGRATION.read_text(encoding="utf-8"))  # audit SQL 23/11: bản paste_trips/edit_trip_info/_change_legacy hiện hành
    pg.sql(SUA_PHIEU_MIGRATION.read_text(encoding="utf-8"))  # SUA-PHIEU-01: get_dashboard hiện hành
    pg.sql(DIEU_CHINH_THEO_GIA_MIGRATION.read_text(encoding="utf-8"))  # DIEU-CHINH-THEO-GIA-01: v_adjustment_current, schema_level hiện hành
    pg.sql(SO_GON_MIGRATION.read_text(encoding="utf-8"))  # audit SQL F4: get_ledger, ba lệnh ghi Sheet, schema_level hiện hành
    pg.sql(THANG_HIEN_TAI_MIGRATION.read_text(encoding="utf-8"))  # SK-C1: get_ledger hiện hành
    pg.sql(GOM_NO_CHUYEN_MIGRATION.read_text(encoding="utf-8"))  # gom nợ chuyến: bản hiện hành
    pg.sql(VAT_SO_MIGRATION.read_text(encoding="utf-8"))  # VAT-SO-01: bản hiện hành
    pg.sql(VAT_SO_GOC_MIGRATION.read_text(encoding="utf-8"))  # VAT-SO-02: bản hiện hành
    pg.sql(SO_DOC_NHANH_MIGRATION.read_text(encoding="utf-8"))  # SO-DOC-NHANH: get_ledger hiện hành
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-05-v7-gia-tu-doi.sql").read_text(encoding="utf-8"))  # bang-gia trả save_price_table cũ; BANG-GIA-02 trả về bản 5/11
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-10-v7-bang-gia-noi-den.sql").read_text(encoding="utf-8"))
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-13-v7-noi-den-tuy-chon.sql").read_text(encoding="utf-8"))  # BANG-GIA-04 thay _lookup_price, save_price_table
    # PR-B trả set_book_fee_columns, _fee_columns, _change_fee_type bản cũ; COT-PHU-PHI-02 bỏ lệnh đó, COT-PHU-PHI-03 trả lệnh cột
    # riêng và bốn hàm về bản hiện hành.
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-04-v7-cot-phu-phi-chung.sql").read_text(encoding="utf-8"))
    # COT-PHU-PHI-03 lần đầu (lệnh cột riêng chưa có) bỏ dòng của loại từng ở bộ chung mà nay không còn (ft qua own-promote),
    # giữ cột riêng thật (ft2 chưa từng ở bộ chung); chạy lại khi lệnh đã có thì không bỏ gì.
    cot_rieng = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-04-v7-cot-rieng-cua-so.sql").read_text(encoding="utf-8")
    def own(book):
        return [x["fee_type_id"] for x in call(pg, "get_ledger", book)["fee_columns"] if x.get("book")]
    pg.sql(f"INSERT INTO sokhach.book_fee_column(customer_id,fee_type_id,position) VALUES({c},{ft2},1),({d},{ft},1)")
    pg.sql(cot_rieng)
    require((own(c), own(d)) == ([ft2], []), "cot-rieng migration cleanup")
    pg.sql(f"INSERT INTO sokhach.book_fee_column(customer_id,fee_type_id,position) VALUES({d},{ft},1)")
    pg.sql(cot_rieng)
    require((own(c), own(d)) == ([ft2], [ft]), "cot-rieng migration rerun removed own columns")
    # COT-PHU-PHI-03 vừa trả _change_fee_type bản 4/12; SOAT-TIEN-02 trả về bản hiện hành (khóa tên Bảo hiểm).
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-13-v7-khoa-ten-bao-hiem.sql").read_text(encoding="utf-8"))
    # COT-CUOC-TAU-01: bản _fee_columns, set_book_fee_columns, get_fee_type_overview, get_ledger hiện hành (nhận loại Cước tàu).
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-16-v7-cot-cuoc-tau.sql").read_text(encoding="utf-8"))
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-16-v7-nguoi-qua-khoa-thang.sql").read_text(encoding="utf-8"))  # BO-KHOA-THANG-01: get_ledger
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-17-v7-ngay-thu-goc.sql").read_text(encoding="utf-8"))  # NGAY-THU-GOC-01: get_ledger, _change_legacy hiện hành
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-18-v7-cuoc-tau-tra-ho.sql").read_text(encoding="utf-8"))  # CUOC-TAU-TRA-HO-01: _vat_exempt, _change_fee_type, get_ledger hiện hành
    pg.sql(ANH_GIAY_NHO_MIGRATION.read_text(encoding="utf-8"))  # GHI-CHU-KHACH-01: _mark_json, record_mark hiện hành
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-vat-tung-khoan.sql").read_text(encoding="utf-8"))  # VAT-SO-03: phép VAT, get_ledger, set_customer_vat hiện hành
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-25-v7-vat-mot-chuyen.sql").read_text(encoding="utf-8"))  # VAT-MOT-CHUYEN-01: phép VAT, get_ledger hiện hành
    pg.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-giu-ghi-chu-phi.sql").read_text(encoding="utf-8"))  # GIU-GHI-CHU-PHI-01: p2 trả _change_trip_fees cũ
    pg.sql(THEO_BOOKING_MIGRATION.read_text(encoding="utf-8"))  # THEO-BOOKING-01: v_trip_current, resolve_sheet_conflict hiện hành
    pg.sql(THEO_BOOKING_TIEN_MIGRATION.read_text(encoding="utf-8"))  # THEO-BOOKING-01, bản 26/12/2026
    pg.sql(SO_DA_THAY_MIGRATION.read_text(encoding="utf-8"))  # SK-001: bỏ chữ ký cũ, bản nhận saw hiện hành
    pg.sql(f"DELETE FROM sokhach.book_fee_column WHERE customer_id IN ({c},{d}) AND fee_type_id IN ({ft},{ft2})")
    require(pg.value("SELECT jsonb_agg(to_jsonb(v) ORDER BY customer_id,debt_month) FROM sokhach.v_outstanding_month v") == snapshot, "migration changed money")
