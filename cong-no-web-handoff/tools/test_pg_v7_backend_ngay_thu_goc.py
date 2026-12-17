"""NGAY-THU-GOC-01 (17/12/2026): sửa ngày thu của khoản thu sổ gốc.

Ngày đổi trên sổ, Bảng thu và Tổng quan, có Lịch sử trước → sau; ô của sổ gốc, số dư, tháng nợ và phân bổ phiếu giữ nguyên.
Chạy qua harness V7 dùng một lần (test_pg_v7_backend.py), dữ liệu giả."""
import json
from datetime import date

from pg_v7_harness import call, reject_call, require, version
from test_pg_v7_backend_bang_thu import _book, _rows, _with_sheet_rows


def check_ngay_thu_goc(pg) -> str:
    # 46032 là 10/01/2026: người gõ 1/10/2026, Sheet hiểu tháng/ngày. Tháng 7 đang khóa (không có hàng trong month_state).
    serial = str((date(2026, 1, 10) - date(1899, 12, 30)).days)
    c = _with_sheet_rows(pg, [("2026-07-01", 100, f"{serial}.0", "2026-01-10 00:00:00"), ("2026-07-01", 50, "20/07/2026", "20/07/2026")],
                         [1000] * 7, container="FAKE-NTG-1")   # dòng thu thật mang container của hàng Sheet nó nằm cùng
    call(pg, "record_receipt", c, version(pg, c), "ntg-thu", "2026-08-05", "THU TIỀN", 300)

    def rows():
        return {r["source_total_vnd"]: r for r in call(pg, "get_ledger", c)["legacy_rows"] if r["kind"] == "receipt"}

    def money():
        ledger = call(pg, "get_ledger", c)
        return json.dumps([ledger["months"], ledger["total_outstanding_vnd"], ledger["receipts"], ledger["adjustments"]], sort_keys=True)

    def booked(month):
        return [(r["date"], r["amount_vnd"], r["note"], r["book_month"]) for r in _rows(_book(pg, month)) if r["customer_id"] == c and r["source"] == "sheet"]

    def last_pay():
        row = next(x for x in call(pg, "get_dashboard_debt")["customers"] if x["customer_id"] == c)
        return row["last_receipt_date"], row["last_receipt_exact"]

    target = rows()["100"]
    other = rows()["50"]
    source = pg.value(f"SELECT to_jsonb(l) FROM sokhach.legacy_row l WHERE id={target['id']}")
    before = money()
    require(target["current"] is None and booked("2026-01-01") == [("2026-01-10", "100", None, "2026-07-01")], f"fixture: {target}")

    for bad, value, error in (("carrier", "X", "LEGACY_NOT_TRIP"), ("unit_price_vnd", "1", "LEGACY_NOT_TRIP"),
                              ("event_date", "2026-02-30", "INVALID_DATE"), ("event_date", "2099-01-01", "FUTURE_DATE"),
                              ("event_date", "2026-01-10", "NO_CHANGE")):
        reject_call(pg, "edit_legacy_trip", c, version(pg, c), f"ntg-bad-{error}", target["id"], bad, value, error=error)
    # Máy (actor không có @) cũng sửa được ở tháng khóa: không phải tiền, như sửa phiếu thu.
    old_version = version(pg, c)
    result = call(pg, "edit_legacy_trip", c, old_version, "ntg-sua", target["id"], "event_date", "2026-10-01")
    require(result["reallocated"] == [] and version(pg, c) == old_version + 1, f"date edit must not reallocate: {result}")
    require(call(pg, "edit_legacy_trip", c, old_version, "ntg-sua", target["id"], "event_date", "2026-10-01") == result, "retry differs")

    got = rows()["100"]
    require(got["current"] == {"event_date": "2026-10-01"} and got["month"] == "2026-07-01" and got["display"] == target["display"]
            and got["editable"] is False, f"ledger row: {got}")
    require(rows()["50"] == other, "the other receipt changed")
    require(pg.value(f"SELECT to_jsonb(l) FROM sokhach.legacy_row l WHERE id={target['id']}") == source, "source row changed")
    require(money() == before, "date edit moved money")
    require(booked("2026-01-01") == [] and booked("2026-10-01") == [("2026-10-01", "100", None, "2026-07-01")], "receipt book kept the old date")
    event = json.loads(pg.value("SELECT jsonb_build_array(kind,actor,\"before\"->'legacy',\"after\"->'legacy') FROM sokhach.event "
                                f"WHERE customer_id={c} AND idempotency_key='ntg-sua'"))
    require(event[:2] == ["legacy_edit", "harness"] and event[2]["kind"] == "receipt"
            and (event[2]["field"], event[2]["value"], event[3]["value"]) == ("event_date", "2026-01-10", "2026-10-01")
            and event[2]["month"] == event[3]["month"] == "2026-07-01" and event[2]["counted_vnd"] == event[3]["counted_vnd"] == "100",
            f"history: {event}")
    # Bản sửa mang container của hàng Sheet, nhưng khoản thu không thành một chuyến khi hỏi theo container.
    require(call(pg, "list_legacy_trip_refs", json.dumps(["FAKE-NTG-1"])) == {"items": []}, "a receipt row is listed as a trip after its date edit")
    # Lần trả gần nhất của Tổng quan: phiếu web 5/8 nhường chỗ cho khoản thu sổ gốc vừa sửa thành 1/10.
    require(last_pay() == ("2026-10-01", True), f"dashboard: {last_pay()}")

    # Sửa lại lần nữa rồi xóa: lần sửa mới nhất thắng, xóa vẫn cộng lại đúng số đã trừ (XOA-THU-GOC-01).
    call(pg, "edit_legacy_trip", c, version(pg, c), "ntg-sua-2", target["id"], "event_date", "2026-09-30")
    require(booked("2026-09-01") == [("2026-09-30", "100", None, "2026-07-01")] and booked("2026-10-01") == [], "second edit ignored")
    total = int(call(pg, "get_ledger", c)["total_outstanding_vnd"])
    call(pg, "delete_legacy_trip", c, version(pg, c), "ntg-xoa", target["id"], actor="nguoi-nhap@example.test")
    require(int(call(pg, "get_ledger", c)["total_outstanding_vnd"]) == total + 100 and "100" not in rows()
            and booked("2026-09-01") == [], "delete after a date edit")
    return "original-book receipt date edit: ledger, receipt book, dashboard and History; money, month and source row untouched"
