"""BO-KHOA-THANG-01 (16/12/2026): khóa tháng chỉ chặn máy. Cùng một lệnh ở cùng tháng khóa: máy nhận MONTH_LOCKED, người đăng nhập
(actor là login có @) ghi được, có Lịch sử; cờ khóa và luật giá của máy giữ nguyên.

Chạy qua harness V7 dùng một lần (test_pg_v7_backend.py), dữ liệu giả."""
import json

from pg_v7_harness import (
    assert_allocations,
    call,
    lit,
    months,
    new_book,
    reject_call,
    require,
    vat_from,
    version,
)

PERSON = "nguoi-nhap@example.test"
MACHINES = ("may-theo-sheet", "may-theo-bang-gia", "claude", "harness")
JAN, FEB = "2026-01-01", "2026-02-01"
TABLE = {"tt_shippers": [], "locations": [{"name": "KHO GIA"}], "periods": [{"valid_from": "2026-01-01", "valid_to": None, "rates": [
    {"location": "KHO GIA", "destination": "FAKE-B", "tier": "khach", "unit_price_vnd": "300"}]}]}


def _legacy(pg, customer: int, display: dict, row: int) -> int:
    cutover = pg.value(f"SELECT cutover_id FROM sokhach.cutover_customer WHERE customer_id={customer}")
    event = pg.value(f"SELECT id FROM sokhach.event WHERE customer_id={customer} AND kind='import'")
    return int(pg.value("BEGIN; SET LOCAL ROLE sokhach_owner; "
        "ALTER TABLE sokhach.legacy_row DISABLE TRIGGER legacy_row_insert_guard; "
        "INSERT INTO sokhach.legacy_row(customer_id,cutover_id,debt_month,kind,display,source_total_vnd,source_tab,source_row,created_by_event) "
        f"VALUES({customer},{cutover},'{JAN}','trip',{lit(json.dumps(display))},100,'FAKE',{row},{event}) RETURNING id; "
        "ALTER TABLE sokhach.legacy_row ENABLE TRIGGER legacy_row_insert_guard; COMMIT").splitlines()[0])


def _row(container: str, unit: str | None, origin: str = "FAKE-A", month: str = JAN, day: int = 5) -> dict:
    return {"container": container, "carrier": "FAKE", "date": f"{day:02d}/{month[5:7]}/{month[:4]}", "from": origin, "to": "FAKE-B",
            "unitPriceVnd": unit, "otherFeeVnd": None, "note": "", "src": "FAKE", "booking": container}


def check_bo_khoa_thang(pg) -> str:
    c = new_book(pg, (JAN, 1000), (FEB, 500))
    rows = [_row("BK-GIA", "100"), _row("BK-CONT", "100"), _row("BK-NGAY", "100"), _row("BK-XOA", "100"), _row("BK-PHI", "100"),
            _row("BK-DC", "100"), _row("BK-BANG", None, "KHO GIA"), _row("BK-GOP", "100"), _row("BK-KIEM", "100")]
    ids = dict(zip([r["container"] for r in rows],
                   call(pg, "paste_trips", c, version(pg, c), "bk-paste", JAN, json.dumps(rows))["trip_ids"], strict=True))
    old_edit = _legacy(pg, c, {"container": "BK-L1", "date": "2026-01-09", "from": "KHO A", "to": "CANG B", "unit_price": "100"}, 51)
    old_delete = _legacy(pg, c, {"container": "BK-L2", "date": "2026-01-09", "from": "KHO A", "to": "CANG B", "unit_price": "100"}, 52)
    held = call(pg, "paste_trips", c, version(pg, c), "bk-held", JAN, json.dumps([_row("BK-KIEM", "100", day=6)]))   # trùng cont, cách 1 ngày
    require(len(held["pending_review"]) == 1, f"fixture trip not held for review: {held}")
    call(pg, "record_receipt", c, version(pg, c), "bk-thu", "2026-02-10", "THU TIỀN", 1200)
    call(pg, "save_price_table", c, version(pg, c), "bk-bang", json.dumps(TABLE))
    neo = int(pg.value("SELECT id FROM sokhach.fee_type WHERE name_key='neo'"))
    # Một tháng khóa vì có cờ, một tháng khóa vì không có hàng nào trong month_state (mặc định).
    call(pg, "set_month_lock", c, version(pg, c), "bk-lock", JAN, "true")
    pg.true(f"NOT EXISTS(SELECT 1 FROM sokhach.month_state WHERE customer_id={c} AND month='{FEB}')", "fixture: February already has a flag")
    flags = f"SELECT jsonb_agg(to_jsonb(s) ORDER BY s.month) FROM sokhach.month_state s WHERE s.customer_id={c}"
    locked_before = pg.value(flags)

    ledger = call(pg, "get_ledger", c)
    require(all(t["info_editable"] is True and t["editable"] is (t["status"] == "confirmed") for t in ledger["trips"]),
            "ledger still reports locked trips as read-only")
    require({m["month"]: m["locked"] for m in ledger["month_locks"]} == {JAN: True}, "machine lock flags changed")

    # Mỗi lệnh đụng tiền, ngày, container hay xóa: máy bị chặn, không để lại gì; người ghi được ngay, không mở khóa trước.
    commands = [
        ("edit_trip_price", (ids["BK-GIA"], 150, None)),
        ("edit_trip_info", (ids["BK-CONT"], "container", "BK-CONT2")),
        ("edit_trip_info", (ids["BK-NGAY"], "event_date", "2026-02-03")),   # từ tháng khóa sang tháng khóa khác
        ("set_trip_domestic", (ids["BK-GIA"], 20)),
        ("add_trip_fees", (json.dumps([{"trip_id": ids["BK-PHI"]}]), neo, 30, None)),
        ("adjust_trip", (ids["BK-DC"], 120, "chốt lại")),
        ("adjust_month", (FEB, 70, "điều chỉnh thử")),
        ("apply_price_table", (json.dumps([ids["BK-BANG"]]),)),
        ("review_trip", (held["trip_ids"][0], "confirm", "đã đối chiếu")),
        ("edit_legacy_trip", (old_edit, "unit_price_vnd", "130")),
        ("delete_legacy_trip", (old_delete,)),
        ("delete_trip", (ids["BK-XOA"],)),
        ("delete_rows", (json.dumps([{"kind": "trip", "id": ids["BK-GOP"]}]),)),
        ("set_customer_vat", (vat_from(pg, JAN, "price"), False)),
    ]
    # Bảng giá: người thấy chuyến tháng khóa đang chờ điền giá (nút Điền giá theo bảng), máy thì không.
    def waiting(actor):
        status = call(pg, "get_price_status", c, actor=actor)
        return [row["trip_id"] for row in status["trips"] if row["ready"]], status["ready_count"], status["ready_total_vnd"], status["reapply_count"]
    require(waiting(PERSON) == ([ids["BK-BANG"]], 1, "300", 0), f"person does not see the priceable trip: {waiting(PERSON)}")
    require(waiting("may-theo-bang-gia") == ([], 0, "0", 0), f"machine sees a locked trip to price: {waiting('may-theo-bang-gia')}")
    events = f"SELECT count(*) FROM sokhach.event WHERE customer_id={c}"
    for n, (name, args) in enumerate(commands):
        before = (version(pg, c), pg.value(events), months(pg, c))
        for actor in MACHINES:
            reject_call(pg, name, c, version(pg, c), f"bk-may-{n}", *args, error="MONTH_LOCKED", actor=actor)
        require((version(pg, c), pg.value(events), months(pg, c)) == before, f"{name}: rejected machine write left a trace")
        call(pg, name, c, version(pg, c), f"bk-nguoi-{n}", *args, actor=PERSON)
        last = json.loads(pg.value(f"SELECT jsonb_build_object('actor',actor,'after',\"after\") FROM sokhach.event WHERE customer_id={c} "
                                   "ORDER BY id DESC LIMIT 1"))
        require(last["actor"] == PERSON and last["after"], f"{name}: person's write has no audit: {last}")
        assert_allocations(pg, c)
    adjustment = next(a["id"] for a in call(pg, "get_ledger", c)["adjustments"] if a["amount_vnd"] == "70")
    reject_call(pg, "edit_month_adjustment", c, version(pg, c), "bk-may-sua-dc", adjustment, 80, "sửa lại", error="MONTH_LOCKED",
                actor="may-theo-sheet")
    adjustment = call(pg, "edit_month_adjustment", c, version(pg, c), "bk-nguoi-sua-dc", adjustment, 80, "sửa lại",
                      actor=PERSON)["new_adjustment_id"]
    reject_call(pg, "delete_month_adjustment", c, version(pg, c), "bk-may-xoa-dc", adjustment, error="MONTH_LOCKED", actor="may-theo-sheet")
    call(pg, "delete_month_adjustment", c, version(pg, c), "bk-nguoi-xoa-dc", adjustment, actor=PERSON)
    assert_allocations(pg, c)

    live = {t["id"]: t for t in call(pg, "get_ledger", c)["trips"]}
    require(live[ids["BK-GIA"]]["unit_price_vnd"] == "150" and live[ids["BK-CONT"]]["container"] == "BK-CONT2"
            and live[ids["BK-NGAY"]]["month"] == FEB and live[ids["BK-BANG"]]["unit_price_vnd"] == "300"
            and ids["BK-XOA"] not in live and ids["BK-GOP"] not in live, f"person's edits not in the ledger: {live}")
    # VAT áp cả tháng cũ: 8% của đơn giá 150 = 12.
    require(live[ids["BK-GIA"]]["vat_vnd"] == "12", f"VAT did not reach the locked month: {live[ids['BK-GIA']]}")

    # Cờ khóa của máy không đổi, không có dòng mở/khóa nào thêm vào Lịch sử.
    require(pg.value(flags) == locked_before, "person's writes changed the machine lock flags")
    require(pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={c} AND kind='month_lock'") == "1", "extra lock events")

    # Giá bảng đổi vẫn không tự kéo tháng khóa, kể cả khi người lưu bảng; người muốn đổi thì áp lại từng chuyến.
    new_table = json.loads(json.dumps(TABLE))
    new_table["periods"][0]["rates"][0]["unit_price_vnd"] = "330"
    saved = call(pg, "save_price_table", c, version(pg, c), "bk-bang-2", json.dumps(new_table), actor=PERSON)
    require(saved["locked_trips"] == 1 and not saved["repriced_trips"], f"price table moved a locked month by itself: {saved}")
    price = next(t for t in call(pg, "get_ledger", c)["trips"] if t["id"] == ids["BK-BANG"])
    require(price["unit_price_vnd"] == "300", "locked trip repriced")
    require((waiting(PERSON)[3], waiting("may-theo-bang-gia")[3]) == (1, 0), "re-apply count: person 1, machine 0")
    call(pg, "apply_price_table", c, version(pg, c), "bk-ap-lai", json.dumps([ids["BK-BANG"]]), actor=PERSON)
    price = next(t for t in call(pg, "get_ledger", c)["trips"] if t["id"] == ids["BK-BANG"])
    require(price["unit_price_vnd"] == "330", "person could not re-apply the table to a locked month")
    assert_allocations(pg, c)
    # Tắt VAT ở tháng khóa cũng ghi được. Ca sau chạy lại migration 2026-11-30-v7-vat-so-goc.sql: bản đó dừng khi dòng sổ gốc ở
    # tháng khóa đổi số, nên sổ giả này không để VAT lại.
    call(pg, "set_customer_vat", c, version(pg, c), "bk-tat-vat", vat_from(pg, JAN, "none"), False, actor=PERSON)
    assert_allocations(pg, c)
    return f"{len(commands) + 2} money commands: machines MONTH_LOCKED, person writes with audit; lock flags and table auto-price unchanged"
