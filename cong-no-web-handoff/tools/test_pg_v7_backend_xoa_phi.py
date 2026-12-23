"""XOA-PHI-MOT-LENH-01 (23/12/2026): xóa nhiều khoản phụ phí một lệnh (`void_trip_fees`).

Run only through disposable test_pg_v7_backend.py harness."""

from __future__ import annotations

import json
from contextlib import contextmanager

from pg_v7_harness import (
    Pg,
    assert_allocations,
    call,
    fixture_open_month,
    lit,
    new_book,
    reject_call,
    require,
    trip_json,
    vat_from,
    version,
)
from test_pg_v7_backend_khoa_chu import _legacy, _lock
from test_pg_v7_backend_xoa_dong import _footprint

MONTHS = ("2026-01-01", "2026-02-01")


@contextmanager
def _count_reallocate(pg: Pg):
    """Đếm số lần phân bổ lại thật, không đổi cách tính tiền (như case PRB.01)."""
    pg.sql("CREATE TABLE public.void_calls(n int); INSERT INTO public.void_calls VALUES(0); "
           "ALTER FUNCTION sokhach.reallocate(bigint,text) RENAME TO void_original_reallocate; "
           "CREATE FUNCTION sokhach.reallocate(bigint,text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$ "
           "BEGIN UPDATE public.void_calls SET n=n+1; RETURN sokhach.void_original_reallocate($1,$2); END $$")
    try:
        yield lambda: int(pg.value("SELECT n FROM public.void_calls"))
    finally:
        pg.sql("DROP FUNCTION sokhach.reallocate(bigint,text); "
               "ALTER FUNCTION sokhach.void_original_reallocate(bigint,text) RENAME TO reallocate; DROP TABLE public.void_calls")


def _book(pg: Pg, key: str, first: int, second: int) -> tuple[int, list[int], int]:
    """Sổ có VAT cả chuyến, bốn chuyến web ở hai tháng, một dòng sổ gốc, tám khoản phụ phí hai loại và hai phiếu thu."""
    c = new_book(pg, ("2026-01-01", 100))
    for month in MONTHS:
        fixture_open_month(pg, c, month)
    trips = []
    for n in range(4):
        month = MONTHS[n // 2]
        trips += call(pg, "paste_trips", c, version(pg, c), f"{key}-paste-{n}", month,
                      trip_json("1000", container=f"{key}-{n}", month=month))["trip_ids"]
    legacy = _legacy(pg, c, {"container": f"{key}-L", "date": "2026-01-05", "from": "KHO A", "to": "CANG B",
                             "carrier": "HT", "unit_price": "100"}, 41)
    call(pg, "set_customer_vat", c, version(pg, c), f"{key}-vat", vat_from(pg, "2026-02-01", "row"), True)
    every = [{"trip_id": trip} for trip in trips] + [{"legacy_row_id": legacy}]
    call(pg, "add_trip_fees", c, version(pg, c), f"{key}-fee-1", json.dumps(every), first, 200, None)
    call(pg, "add_trip_fees", c, version(pg, c), f"{key}-fee-2", json.dumps([every[0], every[2], every[4]]), second, 50, "thử")
    call(pg, "record_receipt", c, version(pg, c), f"{key}-pay-1", "2026-02-02", "THU TIỀN", 2300)
    call(pg, "record_receipt", c, version(pg, c), f"{key}-pay-2", "2026-02-03", "THU TIỀN", 2600)
    return c, trips, legacy


def _lines(pg: Pg, customer: int) -> list[int]:
    return json.loads(pg.value("SELECT coalesce(jsonb_agg(id ORDER BY id),'[]'::jsonb) FROM sokhach.trip_fee_line "
                               f"WHERE customer_id={customer} AND voided_by_event IS NULL"))


def _money(pg: Pg, customer: int) -> dict:
    """Mọi số tiền của sổ, bỏ mã riêng của từng sổ để so hai sổ giống nhau."""
    ledger = call(pg, "get_ledger", customer)
    allocations = json.loads(pg.value(
        "SELECT coalesce(jsonb_agg(jsonb_build_array(r.amount_vnd::text,l.debt_month,l.kind,l.amount_vnd::text) "
        "ORDER BY r.id,l.debt_month,l.kind,l.amount_vnd),'[]'::jsonb) FROM sokhach.receipt_line l JOIN sokhach.receipt r ON r.id=l.receipt_id "
        f"WHERE r.customer_id={customer} AND l.superseded_by_event IS NULL"))
    return {"total": ledger["total_outstanding_vnd"], "months": ledger["months"], "allocations": allocations,
            "trips": [(row["amount_vnd"], row["other_fee_vnd"], row.get("vat_vnd"), len(row["fee_lines"])) for row in ledger["trips"]],
            "legacy": [(row["current"]["counted_vnd"], len(row["fee_lines"])) for row in ledger["legacy_rows"]]}


def check_void_trip_fees(pg: Pg) -> None:
    first = call(pg, "add_fee_type", "xp-type-1", "FAKE XOA PHI 1", "service")["id"]
    second = call(pg, "add_fee_type", "xp-type-2", "FAKE XOA PHI 2", "service")["id"]
    one, *_ = _book(pg, "XPA", first, second)
    many, trips, legacy = _book(pg, "XPB", first, second)
    require(_money(pg, one) == _money(pg, many), "twin books differ before voiding")
    lines, twin = _lines(pg, many), _lines(pg, one)
    require(len(lines) == len(twin) == 8, f"fixture fee lines: {lines} {twin}")

    # 1. Thân lệnh sai: không ghi gì.
    footprint = _footprint(pg, many)
    for key, bad in (("empty", []), ("dup", [lines[0], lines[0]]), ("text", [str(lines[0])]), ("zero", [0]), ("null", [None]),
                     ("fraction", [1.5]), ("object", {"id": lines[0]}), ("too-many", list(range(1, 502)))):
        reject_call(pg, "void_trip_fees", many, version(pg, many), f"xp-{key}", json.dumps(bad), error="INVALID_COMMAND")

    # 2. Tất cả hoặc không: một khoản đã xóa, của sổ khác, hay sổ vừa đổi thì không khoản nào mất.
    v = version(pg, many)
    reject_call(pg, "void_trip_fees", many, v, "xp-stranger", json.dumps([*lines[:3], twin[0]]), error="FEE_LINE_NOT_FOUND")
    reject_call(pg, "void_trip_fees", many, v - 1, "xp-stale", json.dumps(lines), error="VERSION_CONFLICT")
    _lock(pg, many, "2026-02-01")   # tháng khóa chặn máy (người làm không có @): khoản tháng mở cũng giữ nguyên
    reject_call(pg, "void_trip_fees", many, v, "xp-locked", json.dumps(lines), error="MONTH_LOCKED")
    fixture_open_month(pg, many, "2026-02-01")
    require(_footprint(pg, many) == footprint, "rejected batch wrote something")

    # 3. Xóa một phần: khoản còn lại của cùng chuyến giữ nguyên. Sổ kia xóa từng khoản bằng lệnh cũ.
    part, twin_part = [lines[0], lines[1], lines[4]], [twin[0], twin[1], twin[4]]
    events = int(pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={many} AND kind='void_trip_fee'"))
    with _count_reallocate(pg) as calls:
        result = call(pg, "void_trip_fees", many, v, "xp-part", json.dumps(part))
        require(calls() == 1, f"batch reallocated {calls()} times")
    require(result["voided"] == 3 and result["version"] == v + 1 == version(pg, many), f"batch result wrong: {result}")
    require(int(pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={many} AND kind='void_trip_fee'")) == events + 1,
            "batch wrote more than one void event")
    for n, line in enumerate(twin_part):
        call(pg, "void_trip_fee", one, version(pg, one), f"xp-one-{n}", line)
    require(_money(pg, many) == _money(pg, one), f"batch differs from one by one: {_money(pg, many)} vs {_money(pg, one)}")
    require(_lines(pg, many) == [line for line in lines if line not in part], "batch removed the wrong lines")
    assert_allocations(pg, many)

    # 4. Một sự kiện Lịch sử ghi đủ mọi khoản đã xóa, theo thứ tự chọn, trước → sau từng chuyến.
    event = json.loads(pg.value(f"SELECT to_jsonb(e) FROM sokhach.event e WHERE e.id={result['event_id']}"))
    before, after = event["before"]["targets"], event["after"]["targets"]
    require(event["kind"] == "void_trip_fee" and event["actor"] == "harness" and event["idempotency_key"] == "xp-part"
            and event["before"]["batch_count"] == event["after"]["batch_count"] == 3, f"event head wrong: {event}")
    require([row.get("trip_id") or row.get("legacy_row_id") for row in before] == [trips[0], trips[1], legacy]
            and [row.get("trip_id") or row.get("legacy_row_id") for row in after] == [trips[0], trips[1], legacy], "event targets wrong")
    gone = [line["id"] for old, new in zip(before, after, strict=True)
            for line in old["fee_lines"] if line["id"] not in {kept["id"] for kept in new["fee_lines"]}]
    require(gone == part, f"event does not list every voided line: {gone}")
    require((before[2]["counted_vnd"], after[2]["counted_vnd"]) == ("350", "150"), f"legacy counted trail wrong: {before[2]} {after[2]}")

    # 5. Gửi lại cùng khóa trả kết quả cũ; cùng khóa khác khoản thì từ chối; khoản đã xóa không xóa lại được.
    require(call(pg, "void_trip_fees", many, v, "xp-part", json.dumps(part)) == result and version(pg, many) == v + 1, "same-key retry wrote again")
    footprint = _footprint(pg, many)
    reject_call(pg, "void_trip_fees", many, v + 1, "xp-part", json.dumps(lines[5:6]), error="IDEMPOTENCY_CONFLICT")
    reject_call(pg, "void_trip_fees", many, v + 1, "xp-again", json.dumps([lines[2], lines[0]]), error="FEE_LINE_NOT_FOUND")
    require(_footprint(pg, many) == footprint, "rejected retry wrote something")

    # 6. Xóa hết: phụ phí chuyến về trống (không phải 0), dòng sổ gốc về đơn giá, số tiền vẫn khớp sổ xóa từng khoản.
    rest = _lines(pg, many)
    call(pg, "void_trip_fees", many, version(pg, many), "xp-rest", json.dumps(rest))
    for n, line in enumerate(_lines(pg, one)):
        call(pg, "void_trip_fee", one, version(pg, one), f"xp-one-rest-{n}", line)
    money = _money(pg, many)
    require(money == _money(pg, one), "final money differs from one by one")
    require(all(fee is None and count == 0 for _, fee, _, count in money["trips"]) and money["legacy"] == [("100", 0)],
            f"fees left after voiding all: {money}")
    assert_allocations(pg, many)

    # 7. Chuyến đang chờ kiểm: cả lệnh bị từ chối như lệnh xóa một khoản.
    fee = json.dumps([{"trip_id": trip} for trip in trips[:2]])
    call(pg, "add_trip_fees", many, version(pg, many), "xp-again-fee", fee, first, 10, None)
    pg.sql("INSERT INTO sokhach.trip_info_rev(trip_id,customer_id,debt_month,event_date,container,carrier,shipper,origin,destination,status,created_by_event) "
           "SELECT t.id,t.customer_id,t.debt_month,t.event_date,t.container,t.carrier,t.shipper,t.origin,t.destination,'pending_review',"
           f"(SELECT max(id) FROM sokhach.event WHERE customer_id={many}) FROM sokhach.v_trip_current t WHERE t.id={trips[1]}")
    footprint = _footprint(pg, many)
    reject_call(pg, "void_trip_fees", many, version(pg, many), "xp-pending", json.dumps(_lines(pg, many)), error="TRIP_PENDING_REVIEW")
    require(_footprint(pg, many) == footprint, "pending trip batch wrote something")
    pg.true(f"NOT EXISTS (SELECT 1 FROM sokhach.idempotency WHERE customer_id={many} AND key IN ({lit('xp-pending')},{lit('xp-locked')}))",
            "rejected batch left an idempotency key")
