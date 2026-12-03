"""NUT-XOA-DONG-02 (3/12/2026): xóa nhiều dòng một lệnh (`delete_rows`) và tính thử số nợ trước → sau (`preview_delete_rows`).

Run only through disposable test_pg_v7_backend.py harness."""

from __future__ import annotations

import json

from pg_v7_harness import (
    Pg,
    assert_allocations,
    call,
    lit,
    new_book,
    reject_call,
    require,
    trip_json,
    version,
)
from test_pg_v7_backend_khoa_chu import _legacy, _lock


def _rows(*rows: tuple[str, int]) -> str:
    return json.dumps([{"kind": kind, "id": row_id} for kind, row_id in rows])


def _footprint(pg: Pg, customer: int) -> str:
    """Mọi thứ tính thử không được để lại: sổ đọc ra, phiên bản, sự kiện, khóa chống trùng, dòng phân bổ (kể cả dòng đã thay)."""
    ledger = json.dumps(call(pg, "get_ledger", customer), sort_keys=True)
    rest = pg.value("SELECT jsonb_build_object("
        f"'version',(SELECT version FROM sokhach.customer WHERE id={customer}),"
        f"'events',(SELECT count(*) FROM sokhach.event WHERE customer_id={customer}),"
        f"'keys',(SELECT count(*) FROM sokhach.idempotency WHERE customer_id={customer}),"
        "'lines',(SELECT coalesce(jsonb_agg(jsonb_build_array(l.id,l.debt_month,l.kind,l.amount_vnd::text,l.superseded_by_event)"
        " ORDER BY l.id),'[]'::jsonb) FROM sokhach.receipt_line l JOIN sokhach.receipt r ON r.id=l.receipt_id"
        f" WHERE r.customer_id={customer}))::text")
    return ledger + rest


def _month_numbers(pg: Pg, customer: int) -> dict[str, tuple[str, str, str]]:
    return {row["month"]: (row["charges_vnd"], row["received_vnd"], row["end_of_month_vnd"])
            for row in call(pg, "get_ledger", customer)["months"]}


def _book(pg: Pg) -> tuple[int, int, int, int, int]:
    """Sổ một tháng mở có hai chuyến web, một dòng sổ gốc, một điều chỉnh cả tháng và một phiếu thu tháng sau."""
    c = new_book(pg, ("2026-01-01", 100))
    call(pg, "set_month_lock", c, version(pg, c), "xd-open", "2026-01-01", "false")
    trips = []
    for n, amount in enumerate(("30", "40"), 1):
        row = json.loads(trip_json(amount, container=f"XD-{n}"))[0]
        trips += call(pg, "paste_trips", c, version(pg, c), f"xd-paste-{n}", "2026-01-01", json.dumps([row]))["trip_ids"]
    legacy = _legacy(pg, c, {"container": "XD-L", "date": "2026-01-05", "from": "KHO A", "to": "CANG B",
                             "carrier": "HT", "unit_price": "100"}, 41)
    adjustment = call(pg, "adjust_month", c, version(pg, c), "xd-adjust", "2026-01-01", 5, "thử")["adjustment_id"]
    call(pg, "record_receipt", c, version(pg, c), "xd-receipt", "2026-02-02", "THU TIỀN", 150)
    return c, trips[0], trips[1], legacy, adjustment


def check_delete_rows(pg: Pg) -> None:
    c, trip, other_trip, legacy, adjustment = _book(pg)
    rows = _rows(("trip", trip), ("legacy", legacy), ("adjustment", adjustment))

    # 1. Thân lệnh sai: không ghi gì.
    for key, bad in (("xd-empty", "[]"), ("xd-dup", _rows(("trip", trip), ("trip", trip))),
                     ("xd-receipt-kind", json.dumps([{"kind": "receipt", "id": 1}])),
                     ("xd-text-id", json.dumps([{"kind": "trip", "id": str(trip)}])),
                     ("xd-zero-id", _rows(("trip", 0))), ("xd-too-many", _rows(*(("trip", n) for n in range(1, 52))))):
        reject_call(pg, "delete_rows", c, version(pg, c), key, bad, error="INVALID_COMMAND")

    # 2. Tính thử: số tháng sau khi xóa, không để lại dấu vết; cùng khóa dùng lại được cho lệnh thật.
    before = _month_numbers(pg, c)
    footprint = _footprint(pg, c)
    v = version(pg, c)
    preview = call(pg, "preview_delete_rows", c, v, "xd-del", rows)
    require(_footprint(pg, c) == footprint, "preview wrote version, event, idempotency key or allocation")
    changed = {row["month"] for row in preview["months"]}
    require("2026-01-01" in changed and preview["total_before"] != preview["total_after"], f"preview missed the month: {preview}")
    require(all((row["charges_before"], row["received_before"], row["end_before"]) == before[row["month"]]
                for row in preview["months"]), "preview before numbers differ from get_ledger")

    # 3. Lệnh thật cùng khóa: xóa cả ba dòng, phiên bản +1 mỗi lệnh con và +1 lệnh ngoài; gửi lại cùng khóa trả kết quả cũ.
    result = call(pg, "delete_rows", c, v, "xd-del", rows)
    require(result["deleted"] == json.loads(rows) and result["version"] == v + 4 == version(pg, c), f"delete result wrong: {result}")
    require(call(pg, "delete_rows", c, v, "xd-del", rows) == result and version(pg, c) == v + 4, "same-key retry wrote again")
    # Mỗi lệnh con có thể ghi hơn một sự kiện cùng khóa con, như khi xóa riêng.
    keys = pg.value("SELECT string_agg(DISTINCT idempotency_key,',' ORDER BY idempotency_key) FROM sokhach.event "
                    f"WHERE customer_id={c} AND idempotency_key LIKE 'xd-del#%'")
    require(keys.split(",") == ["xd-del#1", "xd-del#2", "xd-del#3"], f"sub-command audit keys wrong: {keys}")

    # 4. Số tính thử = số thật sau khi xóa (tháng có đổi), tháng không có trong kết quả thì không đổi.
    after = _month_numbers(pg, c)
    for row in preview["months"]:
        require((row["charges_after"], row["received_after"], row["end_after"]) == after.get(row["month"], (None, None, None)),
                f"preview differs from real delete for {row['month']}: {row} vs {after.get(row['month'])}")
    require(all(after.get(month) == numbers for month, numbers in before.items() if month not in changed),
            "unchanged month moved")
    require(call(pg, "get_ledger", c)["total_outstanding_vnd"] == preview["total_after"], "preview total differs from real delete")
    ledger = call(pg, "get_ledger", c)
    live = lambda rows: [row["id"] for row in rows if not row.get("deleted") and not (row.get("current") or {}).get("deleted")]  # noqa: E731
    require(live(ledger["trips"]) == [other_trip] and legacy not in live(ledger["legacy_rows"])
            and adjustment not in live(ledger["adjustments"]), "deleted rows still shown")
    assert_allocations(pg, c)

    # 5. Tất cả hoặc không: một dòng không còn thì không dòng nào bị xóa, không sự kiện, phiên bản giữ nguyên.
    footprint = _footprint(pg, c)
    for name in ("preview_delete_rows", "delete_rows"):
        reject_call(pg, name, c, version(pg, c), f"xd-missing-{name}", _rows(("trip", other_trip), ("trip", trip)),
                    error="TRIP_NOT_FOUND")
    require(_footprint(pg, c) == footprint, "rejected batch deleted part of the rows")

    # 6. Sổ vừa đổi, tháng khóa: tính thử báo đúng lỗi của lệnh thật.
    reject_call(pg, "preview_delete_rows", c, version(pg, c) - 1, "xd-stale", _rows(("trip", other_trip)), error="STALE_LEDGER")
    require(_footprint(pg, c) == footprint, "stale preview changed data")
    _lock(pg, c, "2026-01-01")
    footprint = _footprint(pg, c)   # khóa tháng tự ghi phiên bản và sự kiện
    for name in ("preview_delete_rows", "delete_rows"):
        reject_call(pg, name, c, version(pg, c), f"xd-locked-{name}", _rows(("trip", other_trip)), error="MONTH_LOCKED")
    require(_footprint(pg, c) == footprint, "locked reject changed data")

    # 7. Tính thử hủy phiếu (phiếu trả nợ tháng khóa vẫn hủy được): tháng ngày thu chỉ có phiếu đó nên thôi có trong sổ (số
    # "sau" là null, trang hiện "không còn dòng nào"); tổng còn nợ tăng đúng số phiếu; phiếu vẫn còn, không để lại dấu vết.
    pid = pg.value(f"SELECT pid FROM sokhach.receipt WHERE customer_id={c} AND voided_on IS NULL")
    voided = call(pg, "preview_delete_rows", c, version(pg, c), "xd-void", json.dumps([{"kind": "receipt", "pid": pid}]))
    paid = next((row for row in voided["months"] if row["month"] == "2026-02-01"), None)
    require(paid is not None and paid["received_before"] == "150"
            and (paid["charges_after"], paid["received_after"], paid["end_after"]) == (None, None, None),
            f"void preview missed the receipt month: {voided}")
    require(int(voided["total_after"]) - int(voided["total_before"]) == 150, f"void preview total wrong: {voided}")
    require(_footprint(pg, c) == footprint, "void preview wrote data")
    reject_call(pg, "preview_delete_rows", c, version(pg, c), "xd-void-bad", json.dumps([{"kind": "receipt", "pid": 7}]),
                error="INVALID_COMMAND")
    pg.true(f"NOT EXISTS (SELECT 1 FROM sokhach.idempotency WHERE customer_id={c} AND key IN "
            f"({lit('xd-void')},{lit('xd-stale')}))", "preview left an idempotency key")
