"""HIEU-NANG-01: get_read_stamp đổi sau mọi lệnh ghi đã commit ở bất kỳ bảng sokhach nào, đứng yên khi chỉ đọc."""

from __future__ import annotations

import json
import re

from pg_v7_harness import (
    Pg,
    actor_sql,
    call,
    lit,
    new_book,
    require,
    trip_json,
    vat_from,
    version,
)


def stamp(pg: Pg) -> str:
    body = call(pg, "get_read_stamp")
    require(set(body) == {"as_of", "stamp"}, f"unexpected keys: {sorted(body)}")
    require(re.fullmatch(r"[0-9a-f]{32}", body["stamp"] or ""), f"stamp is not md5: {body}")
    require(body["as_of"] == pg.value("SELECT ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)::text"), f"as_of not VN date: {body}")
    return body["stamp"]


def check_read_stamp(pg: Pg) -> None:
    customer = new_book(pg, ("2026-01-01", 1000))
    first, at = stamp(pg), version(pg, customer)

    # Chỉ đọc (cả các hàm API giữ kết quả) và khóa dòng: dấu đứng yên, version không đổi.
    call(pg, "get_ledger", customer)
    call(pg, "get_dashboard_debt")   # get_dashboard tràn bigint với số tiền thử dồn của các case trước trong harness
    pg.sql(f"BEGIN; SELECT 1 FROM sokhach.customer WHERE id={customer} FOR UPDATE; COMMIT")
    require(stamp(pg) == first, "reads or row locks changed the stamp")
    require(version(pg, customer) == at, "reading must not bump customer.version")

    # Lệnh ghi tiền qua _begin_command.
    call(pg, "record_receipt", customer, version(pg, customer), "stamp-receipt", "2026-02-01", "THU TIỀN", 300, None)
    second = stamp(pg)
    require(second != first, "receipt did not change the stamp")

    # Lệnh dùng chung không tăng version của sổ nào: đổi tên loại phí.
    fee = call(pg, "add_fee_type", "stamp-fee", "FAKE STAMP FEE", "service")["id"]
    third = stamp(pg)
    require(third != second, "new fee type did not change the stamp")
    before = pg.value("SELECT sum(version) FROM sokhach.customer")
    call(pg, "rename_fee_type", "stamp-rename", fee, "FAKE STAMP RENAMED")
    require(pg.value("SELECT sum(version) FROM sokhach.customer") == before, "fixture: rename must not bump any version")
    fourth = stamp(pg)
    require(fourth != third, "fee type rename did not change the stamp")

    # UPDATE tại chỗ không đổi số dòng, DELETE không đổi xmin dòng còn lại: cả hai đổi dấu.
    pg.sql(f"UPDATE sokhach.fee_type SET name='FAKE STAMP RAW' WHERE id={fee}")
    fifth = stamp(pg)
    require(fifth != fourth, "in-place update did not change the stamp")
    pg.sql(f"DELETE FROM sokhach.fee_type_audit WHERE fee_type_id={fee}")
    require(stamp(pg) != fifth, "delete did not change the stamp")

    # Giao dịch hoàn tác không đổi dấu.
    settled = stamp(pg)
    pg.sql(f"BEGIN; UPDATE sokhach.fee_type SET name='FAKE STAMP ROLLED BACK' WHERE id={fee}; ROLLBACK")
    require(stamp(pg) == settled, "rolled back write changed the stamp")

    # Migration thay thân hàm hay view (CREATE OR REPLACE, cùng thân) không đổi dòng dữ liệu nào nhưng phải đổi dấu.
    body = pg.value("SELECT pg_get_functiondef('sokhach._legacy_date(text)'::regprocedure)")
    pg.sql(body)
    replaced = stamp(pg)
    require(replaced != settled, "function replace did not change the stamp")
    view = pg.value("SELECT pg_get_viewdef('sokhach.v_outstanding_month'::regclass)")
    pg.sql(f"CREATE OR REPLACE VIEW sokhach.v_outstanding_month AS {view}")
    settled = stamp(pg)
    require(settled != replaced, "view replace did not change the stamp")

    # Quyền: thiếu người làm bị chặn; app và reader gọi được, cùng dấu.
    pg.rejects("SELECT sokhach.get_read_stamp()", message="ACTOR_REQUIRED")
    for user in ("v7_app", "v7_reader"):
        body = json.loads(pg.value(actor_sql("SELECT sokhach.get_read_stamp()", "harness"), user=user))
        require(body["stamp"] == settled, f"{user} sees another stamp: {body}")


# HIEU-NANG-03: dấu theo sổ. Tính chất chính: get_ledger của sổ đổi thì dấu của sổ đổi (không giữ nhầm bản cũ); ghi sổ khác
# không liên quan thì dấu đứng yên (bộ nhớ của sổ không bị bỏ oan).
def book_stamp(pg: Pg, customer: int) -> str:
    body = call(pg, "get_ledger_stamp", customer)
    require(set(body) == {"as_of", "stamp"}, f"unexpected keys: {sorted(body)}")
    require(re.fullmatch(r"[0-9a-f]{32}", body["stamp"] or ""), f"stamp is not md5: {body}")
    return body["stamp"]


def _legacy_row(pg: Pg, customer: int) -> int:
    """Dòng sổ gốc như máy nạp ghi thẳng bảng."""
    cutover = pg.value(f"SELECT cutover_id FROM sokhach.cutover_customer WHERE customer_id={customer}")
    event = pg.value(f"SELECT id FROM sokhach.event WHERE customer_id={customer} AND kind='import'")
    display = json.dumps({"container": "FAKE-LS-OLD", "date": "2026-01-05", "from": "FAKE-A", "to": "FAKE-B", "carrier": "FAKE"})
    return int(pg.value("BEGIN; SET LOCAL ROLE sokhach_owner; "
        "ALTER TABLE sokhach.legacy_row DISABLE TRIGGER legacy_row_insert_guard; "
        "INSERT INTO sokhach.legacy_row(customer_id,cutover_id,debt_month,kind,display,source_total_vnd,source_tab,source_row,"
        f"created_by_event) VALUES({customer},{cutover},'2026-01-01','trip',{lit(display)},100,'FAKE',77,{event}) RETURNING id; "
        "ALTER TABLE sokhach.legacy_row ENABLE TRIGGER legacy_row_insert_guard; COMMIT").splitlines()[0])


def check_ledger_stamp(pg: Pg) -> None:
    month = pg.value("SELECT date_trunc('month', now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text")
    a, b, c = (new_book(pg, ("2026-01-01", 1000)) for _ in range(3))
    books = (a, b, c)

    def ledger(customer: int) -> str:
        return json.dumps(call(pg, "get_ledger", customer), sort_keys=True, ensure_ascii=False)

    seen = {x: (ledger(x), book_stamp(pg, x)) for x in books}

    def step(label: str, write, *, moved=(), still=()):
        result = write()
        for x in books:
            now_ledger, now_stamp = ledger(x), book_stamp(pg, x)
            old_ledger, old_stamp = seen[x]
            if now_ledger != old_ledger:
                require(now_stamp != old_stamp, f"{label}: get_ledger of book {x} changed but its stamp did not")
            require(x not in moved or now_ledger != old_ledger, f"{label}: fixture did not change book {x}")
            require(x not in still or now_stamp == old_stamp, f"{label}: unrelated book {x} lost its stamp")
            seen[x] = (now_ledger, now_stamp)
        return result

    # Đọc, khóa dòng, giao dịch hoàn tác: dấu đứng yên.
    call(pg, "get_dashboard_debt")
    pg.sql(f"BEGIN; SELECT 1 FROM sokhach.customer WHERE id={a} FOR UPDATE; COMMIT")
    pg.sql(f"BEGIN; UPDATE sokhach.customer SET name='FAKE LS ROLLED BACK' WHERE id={c}; ROLLBACK")
    step("reads", lambda: None, still=books)

    def on_a(label: str, name: str, *args, key: str):
        return step(label, lambda: call(pg, name, a, version(pg, a), key, *args), moved=(a,), still=(b, c))

    on_a("receipt", "record_receipt", month, "THU TIỀN", 300, None, key="ls-receipt")
    trip = on_a("paste", "paste_trips", month, trip_json(container="FAKE-LS-1", month=month), key="ls-paste")["trip_ids"][0]
    on_a("price", "edit_trip_price", trip, 250, None, key="ls-price")
    fee = step("fee type", lambda: call(pg, "add_fee_type", "ls-fee-type", "FAKE LS FEE", "service")["id"])
    on_a("trip fee", "add_trip_fees", json.dumps([{"trip_id": trip}]), fee, 20, "phí", key="ls-fee")
    on_a("adjust trip", "adjust_trip", trip, 200, "giảm", key="ls-adjust")
    on_a("adjust month", "adjust_month", month, 60, "điều chỉnh", key="ls-month")
    adjustment = int(pg.value(f"SELECT max(id) FROM sokhach.adjustment WHERE customer_id={a} AND trip_id IS NULL"))
    on_a("delete adjustment", "delete_month_adjustment", adjustment, key="ls-month-del")
    on_a("trip info", "edit_trip_info", trip, "destination", "FAKE-LS-DICH", key="ls-info")
    pid = json.loads(ledger(a))["receipts"][0]["pid"]
    on_a("void receipt", "void_receipt", pid, "nhập nhầm", key="ls-void")
    on_a("vat", "set_customer_vat", vat_from(pg, month, "price"), True, key="ls-vat")   # sổ đã có phụ phí gõ tay
    # COT-PHU-PHI-02: bộ cột chung đổi fee_columns của mọi sổ; trả bộ cũ cho các case sau.
    shared = [x["fee_type_id"] for x in call(pg, "get_ledger", a)["fee_columns"]]
    step("fee columns", lambda: call(pg, "set_fee_columns", "ls-cols", json.dumps(shared), json.dumps(shared + [fee])), moved=books)
    step("fee columns back", lambda: call(pg, "set_fee_columns", "ls-cols-back", json.dumps(shared + [fee]), json.dumps(shared)),
         moved=books)
    legacy = step("legacy row", lambda: _legacy_row(pg, a), moved=(a,), still=(b, c))
    on_a("legacy edit", "edit_legacy_trip", legacy, "destination", "FAKE-LS-X", key="ls-legacy")
    # Cấn trừ đổi cả hai sổ; tên sổ đối tác hiện trên sổ kia. Sổ nguồn phải có tiền thừa trước.
    step("credit on c", lambda: call(pg, "record_receipt", c, version(pg, c), "ls-c", month, "THU TIỀN", 1100, None),
         moved=(c,), still=(a, b))
    step("offset", lambda: call(pg, "record_offset", a, version(pg, a), c, version(pg, c), "ls-offset", month, 40, None),
         moved=(a, c), still=(b,))
    step("rename partner", lambda: pg.sql(f"UPDATE sokhach.customer SET name='FAKE LS RENAMED' WHERE id={c}"), moved=(a,))
    step("rename fee type", lambda: call(pg, "rename_fee_type", "ls-fee-rename", fee, "FAKE LS FEE 2"))   # sổ chỉ giữ mã loại phí
    step("other book", lambda: call(pg, "record_receipt", b, version(pg, b), "ls-b", month, "THU TIỀN", 5, None),
         moved=(b,), still=(a, c))
    on_a("delete trip", "delete_trip", trip, key="ls-del")
    on_a("lock month", "set_month_lock", month, "true", key="ls-lock")

    # Migration thay thân get_ledger (cùng thân) không đổi dòng dữ liệu nào nhưng phải đổi dấu.
    before = book_stamp(pg, b)
    pg.sql(pg.value("SELECT pg_get_functiondef('sokhach.get_ledger(bigint)'::regprocedure)"))
    require(book_stamp(pg, b) != before, "function replace did not change the book stamp")
    pg.sql("ALTER FUNCTION sokhach.get_ledger(bigint) SET jit = off")   # CREATE OR REPLACE ở trên xóa cấu hình hàm

    pg.rejects(f"SELECT sokhach.get_ledger_stamp({a})", message="ACTOR_REQUIRED")
    settled = book_stamp(pg, a)
    for user in ("v7_app", "v7_reader"):
        body = json.loads(pg.value(actor_sql(f"SELECT sokhach.get_ledger_stamp({a})", "harness"), user=user))
        require(body["stamp"] == settled, f"{user} sees another book stamp: {body}")
