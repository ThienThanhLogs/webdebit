"""VAT-MOT-CHUYEN-01 (specs/v7-so-vat.md): bỏ VAT của riêng một chuyến web hay dòng sổ gốc. Nợ giảm đúng VAT của chuyến đó, chuyến khác giữ
VAT, mọi đường đọc cùng số, tính lại thì về đúng nợ cũ. Chạy qua harness V7 dùng một lần (test_pg_v7_backend.py), dữ liệu giả."""
import json
import random

from pg_v7_harness import (
    VAT_MOT_CHUYEN_MIGRATION,
    VAT_MOT_CHUYEN_ROLLBACK,
    allocations,
    call,
    fixture_open_month,
    lit,
    new_book,
    reject_call,
    require,
    vat_from,
    version,
)
from test_pg_v7_backend_vat import (
    _legacy,
    _money,
    _paste,
    _round,
    _same_everywhere,
    _vat_of,
)

JAN, FEB = "2026-01-01", "2026-02-01"
PERSON = "nhap@fake.test"


def _web(trip):
    return json.dumps({"trip_id": trip})


def _old(row):
    return json.dumps({"legacy_row_id": row})


def _total(ledger):
    return int(ledger["total_outstanding_vnd"])


def _skipped(ledger):
    return {("web", t["id"]) for t in ledger["trips"] if t["vat_skip"]} | {("old", r["id"]) for r in ledger["legacy_rows"] if r["vat_skip"]}


def _report(pg, month, container):
    """Thành tiền của một chuyến web trong Báo cáo tháng."""
    text = pg.value(f"BEGIN; SET LOCAL sokhach.actor='harness'; SELECT sokhach.get_trip_month('{month}'); COMMIT")
    return next(row for row in json.loads(text)["trips"] if row["container"] == container)


def check_vat_mot_chuyen(pg) -> str:
    c, other = new_book(pg, (JAN, 0), (FEB, 0)), new_book(pg, (JAN, 0))
    for month in (JAN, FEB):
        fixture_open_month(pg, c, month)
    neo = int(pg.value("SELECT id FROM sokhach.fee_type WHERE name_key='neo'"))
    kept, trip, empty = _paste(pg, c, JAN, "mc-dan", [("MOTCHUYEN0001", "10000000", None), ("MOTCHUYEN0002", "12000007", None),
                                                    ("MOTCHUYEN0003", None, None)])
    late = _paste(pg, c, FEB, "mc-dan-2", [("MOTCHUYEN0004", "9000000", None)])[0]
    row = _legacy(pg, c, JAN, 1, 8000005, 8000005, "MOTCHUYEN0005")
    call(pg, "add_trip_fees", c, version(pg, c), "mc-phi", json.dumps([{"trip_id": trip}]), neo, 500000, None)
    # Sổ chưa có VAT: không có gì để bỏ.
    reject_call(pg, "set_row_vat", c, version(pg, c), "mc-chua-vat", _web(trip), True, error="VAT_NOT_SET")
    call(pg, "set_customer_vat", c, version(pg, c), "mc-vat", vat_from(pg, JAN, "row"), True)
    pid = call(pg, "record_receipt", c, version(pg, c), "mc-thu", "2026-03-01", "THU TIỀN", 33000000)["pid"]
    before = _same_everywhere(pg, c, JAN)
    vat = _round(12500007, 8)
    start = _vat_of(before)
    require(start["web", trip] == str(vat) and not _skipped(before), f"start: {start}")
    held = allocations(pg, c, pid)
    report, stamp = _report(pg, JAN, "MOTCHUYEN0002"), call(pg, "get_ledger_stamp", c)["stamp"]

    at = version(pg, c)
    result = call(pg, "set_row_vat", c, at, "mc-bo", _web(trip), True, actor=PERSON)
    require(result["trip_id"] == trip and result["skip"] is True and result["version"] == at + 1 and result["reallocated"], f"result {result}")
    require(call(pg, "set_row_vat", c, at, "mc-bo", _web(trip), True) == result, "retry changed the result")
    reject_call(pg, "set_row_vat", c, at, "mc-bo", _web(kept), True, error="IDEMPOTENCY_CONFLICT")
    reject_call(pg, "set_row_vat", c, at, "mc-cu", _web(kept), True, error="STALE_LEDGER")
    after = _same_everywhere(pg, c, JAN)
    require(_total(after) == _total(before) - vat, "debt did not fall by exactly this trip's VAT")
    require(_vat_of(after) == {**start, ("web", trip): "0"} and _skipped(after) == {("web", trip)}, f"other rows changed: {_vat_of(after)}")
    row_after = next(t for t in after["trips"] if t["id"] == trip)
    require(row_after["amount_vnd"] == "12500007", f"trip amount {row_after['amount_vnd']}")
    changed = _report(pg, JAN, "MOTCHUYEN0002")
    require(changed == {**report, "amount_vnd": "12500007"} != report, f"month report did not follow: {report} {changed}")
    # Phần phiếu thu dư ra ở tháng 1 tự chảy sang tháng 2 (nợ cũ trước), không mất đồng nào.
    moved = allocations(pg, c, pid)
    require(moved != held and sum(int(a) for _, _, a in moved) == 33000000, f"receipt not reallocated: {held} {moved}")
    require(call(pg, "get_ledger_stamp", c)["stamp"] != stamp, "the API cache would hide the change")
    event = json.loads(pg.value(f"SELECT to_jsonb(e) FROM sokhach.event e WHERE customer_id={c} AND kind='trip_edit' AND idempotency_key='mc-bo'"))
    said = {side: {k: event[side]["trip"][k] for k in ("id", "field", "value", "amount_vnd", "vat_skip")} for side in ("before", "after")}
    require(event["actor"] == PERSON and said == {
        "before": {"id": trip, "field": "vat_vnd", "value": str(vat), "amount_vnd": str(12500007 + vat), "vat_skip": False},
        "after": {"id": trip, "field": "vat_vnd", "value": None, "amount_vnd": "12500007", "vat_skip": True}}, f"history {event}")

    # Sửa giá, phụ phí, đổi mức VAT của tháng: chuyến vẫn không VAT; xem trước đổi VAT đúng bằng số thật đổi, không hỏi nhầm khoản gõ tay.
    call(pg, "edit_trip_price", c, version(pg, c), "mc-gia", trip, 6250000, 500000)
    require(_vat_of(_same_everywhere(pg, c, JAN))["web", trip] == "0", "price edit brought VAT back")
    ten = json.dumps([{"month": JAN, "onward": True, **{**json.loads(vat_from(pg, JAN, "row"))[0], "rate_pct": 10}}])
    preview = call(pg, "preview_customer_vat", c, ten)
    require(preview["typed_rows"] == 0, "a skipped trip was flagged as typed VAT")
    now = _total(call(pg, "get_ledger", c))
    call(pg, "set_customer_vat", c, version(pg, c), "mc-10", ten, False)
    ledger = _same_everywhere(pg, c, JAN)
    require(_vat_of(ledger)["web", trip] == "0" and _total(ledger) - now == int(preview["delta_vnd"]) != 0, "rate change on a book with a skipped trip")
    call(pg, "adjust_trip", c, version(pg, c), "mc-dc", trip, 7000000, "thử")   # đích là Thành tiền: chuyến không VAT thì đúng số gõ
    require(next(t for t in _same_everywhere(pg, c, JAN)["trips"] if t["id"] == trip)["vat_vnd"] == "0", "adjustment brought VAT back")

    # Chuyến chưa giá bỏ được trước; gõ giá sau thì vẫn không VAT. Trống vẫn là trống, không phải 0.
    call(pg, "set_row_vat", c, version(pg, c), "mc-trong", _web(empty), True)
    require(_vat_of(call(pg, "get_ledger", c))["web", empty] is None, "a trip without a price shows VAT 0")
    call(pg, "edit_trip_price", c, version(pg, c), "mc-trong-gia", empty, 3000000, None)
    require(_vat_of(_same_everywhere(pg, c, JAN))["web", empty] == "0", "price typed later got VAT")

    # Dòng sổ gốc.
    ledger = call(pg, "get_ledger", c)
    old_vat = int(_vat_of(ledger)["old", row])
    call(pg, "set_row_vat", c, version(pg, c), "mc-goc", _old(row), True)
    gone = _same_everywhere(pg, c, JAN)
    require(old_vat == _round(8000005, 10) and _vat_of(gone)["old", row] == "0" and _total(gone) == _total(ledger) - old_vat, "original-book row")
    event = json.loads(pg.value(f"SELECT to_jsonb(e) FROM sokhach.event e WHERE customer_id={c} AND idempotency_key='mc-goc' AND kind='legacy_edit'"))
    require([event[side]["legacy"][k] for side in ("before", "after") for k in ("field", "value", "container")]
            == ["vat_vnd", str(old_vat), "MOTCHUYEN0005", "vat_vnd", None, "MOTCHUYEN0005"], f"original-book history {event}")
    call(pg, "set_row_vat", c, version(pg, c), "mc-goc-lai", _old(row), False)
    require(_total(_same_everywhere(pg, c, JAN)) == _total(ledger), "undo on an original-book row")

    # Bấm ngẫu nhiên: nợ luôn bằng nợ khi mọi dòng có VAT trừ VAT của các dòng đang bỏ.
    for target in (_web(trip), _web(empty)):
        call(pg, "set_row_vat", c, version(pg, c), "mc-lai-" + target, target, False)
    full = _same_everywhere(pg, c, FEB)
    each, off, dice = _vat_of(full), set(), random.Random(25122026)
    for turn in range(24):
        key = dice.choice(sorted(each))
        off ^= {key}
        call(pg, "set_row_vat", c, version(pg, c), f"mc-xx-{turn}", (_web if key[0] == "web" else _old)(key[1]), key in off)
        ledger = _same_everywhere(pg, c, dice.choice((JAN, FEB)))
        require(_skipped(ledger) == off and _total(ledger) == _total(full) - sum(int(each[k]) for k in off), f"turn {turn}: {key} {off}")
    for n, key in enumerate(sorted(off)):
        call(pg, "set_row_vat", c, version(pg, c), f"mc-het-{n}", (_web if key[0] == "web" else _old)(key[1]), False)
    require(_total(_same_everywhere(pg, c, JAN)) == _total(full), "undo did not restore the exact debt")

    # Từ chối thì không ghi gì.
    saved, at = pg.value("SELECT count(*) FROM sokhach.vat_skip_rev"), version(pg, c)
    for n, (target, skip, error) in enumerate((
            (_web(trip), False, "NO_CHANGE"), (_web(trip), None, "INVALID_COMMAND"), (_web(999999999), True, "TRIP_NOT_FOUND"),
            (_old(999999999), True, "LEGACY_NOT_FOUND"), (json.dumps({"trip_id": "abc"}), True, "INVALID_COMMAND"), ("[]", True, "INVALID_COMMAND"),
            ("{}", True, "INVALID_COMMAND"), (json.dumps({"trip_id": trip, "legacy_row_id": row}), True, "INVALID_COMMAND"))):
        reject_call(pg, "set_row_vat", c, at, f"mc-sai-{n}", target, skip, error=error)
    for target, error in ((_web(trip), "TRIP_NOT_FOUND"), (_old(row), "LEGACY_NOT_FOUND")):   # chuyến của sổ khác
        reject_call(pg, "set_row_vat", other, version(pg, other), "mc-khac-" + error, target, True, error=error)
    require((pg.value("SELECT count(*) FROM sokhach.vat_skip_rev"), version(pg, c)) == (saved, at), "a refused command wrote something")

    # Khóa tháng chỉ chặn máy (BO-KHOA-THANG-01).
    call(pg, "set_month_lock", c, version(pg, c), "mc-khoa", FEB, True)
    reject_call(pg, "set_row_vat", c, version(pg, c), "mc-may", _web(late), True, error="MONTH_LOCKED")
    call(pg, "set_row_vat", c, version(pg, c), "mc-nguoi", _web(late), True, actor=PERSON)
    call(pg, "set_month_lock", c, version(pg, c), "mc-mo", FEB, False)

    pg.rejects("UPDATE sokhach.vat_skip_rev SET skip=false", message="immutable row")
    pg.rejects("DELETE FROM sokhach.vat_skip_rev", message="immutable row")
    signature = "sokhach.set_row_vat(bigint,bigint,text,jsonb,boolean)"
    pg.true(f"has_function_privilege('v7_app','{signature}','EXECUTE') AND NOT has_function_privilege('v7_reader','{signature}','EXECUTE') "
            "AND NOT has_function_privilege('v7_app','sokhach._vat_skip(bigint,bigint)','EXECUTE') "
            "AND NOT has_table_privilege('v7_app','sokhach.vat_skip_rev','SELECT')", "grants")
    # Ca sau chạy lại migration VAT-SO-03 (phép VAT chưa biết bỏ VAT một chuyến): sổ của ca này không để VAT.
    call(pg, "set_customer_vat", c, version(pg, c), "mc-tat", vat_from(pg, JAN, "none"), False)
    ledger = _same_everywhere(pg, c, JAN)
    require(not _skipped(ledger), "a book without VAT still marks trips")
    # Tháng đã tắt VAT mà vẫn tính lại một chuyến đang bỏ: nợ không đổi, Lịch sử có đủ Thành tiền hai bên.
    call(pg, "set_row_vat", c, version(pg, c), "mc-lai-sau-tat", _web(late), False)
    require(_total(_same_everywhere(pg, c, FEB)) == _total(ledger), "clearing the mark without VAT changed money")
    said = json.loads(pg.value(f"SELECT jsonb_build_array(before->'trip'->>'amount_vnd',after->'trip'->>'amount_vnd',after->'trip'->>'value') "
                               f"FROM sokhach.event WHERE customer_id={c} AND kind='trip_edit' AND idempotency_key='mc-lai-sau-tat'"))
    require(said == ["9000000", "9000000", "0"], f"history without VAT {said}")
    return "one trip or original row without VAT: debt, month report, receipts and history follow; later edits keep it off; undo restores the debt"


def check_vat_mot_chuyen_migration(pg) -> None:
    """Nâng lên không đổi một đồng ở sổ đang có VAT; phép mới lệch thì hủy cả lượt; đã có người bỏ VAT thì hoàn tác dừng."""
    forward, back = (path.read_text(encoding="utf-8") for path in (VAT_MOT_CHUYEN_MIGRATION, VAT_MOT_CHUYEN_ROLLBACK))

    def money():
        books, *rest = _money(pg)
        for book in books.values():
            for item in (*book["trips"], *book["legacy_rows"]):
                item.pop("vat_skip", None)
        return books, *rest
    pg.sql(back)
    before = money()
    require(any(int(t["vat_vnd"] or 0) for book in before[0].values() for t in book["trips"]), "fixture has no VAT")
    wrong = forward.replace("ORDER BY s.id DESC LIMIT 1),false)", "ORDER BY s.id DESC LIMIT 1),true)")
    require(wrong != forward, "tamper marker missing")
    pg.rejects(wrong, message="VAT_AMOUNT_CHANGED")
    pg.true("to_regclass('sokhach.vat_skip_rev') IS NULL", "rejected migration left the table")
    require(money() == before, "rejected migration changed money")
    pg.sql(forward)
    require(money() == before, "migration changed money")
    pg.sql(back)
    require(money() == before, "rollback changed money")
    pg.sql(forward)
    customer, trip = next((c, t["id"]) for c, book in before[0].items() for t in book["trips"] if int(t["vat_vnd"] or 0) and t["status"] == "confirmed")
    call(pg, "set_row_vat", customer, version(pg, customer), "mc-mig", _web(trip), True)
    now = money()
    require(now != before, "the command changed nothing")
    pg.rejects(back, message="VAT_SKIP_IN_USE")
    pg.sql(forward)   # chạy lại khi đã dùng vẫn giữ số
    require(money() == now and pg.value(f"SELECT count(*) FROM sokhach.vat_skip_rev WHERE trip_id={lit(trip)}") == "1", "rerun changed money")
