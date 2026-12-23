"""THEO-BOOKING-01 (23/12/2026): số booking và ngày của chuyến web lấy theo Sheet bằng `resolve_sheet_conflict`, không đổi tiền.

Run only through disposable test_pg_v7_backend.py harness."""

from __future__ import annotations

import json

from pg_v7_harness import (
    THEO_BOOKING_MIGRATION,
    Pg,
    assert_allocations,
    call,
    fixture_open_month,
    months,
    new_book,
    reject_call,
    require,
    trip_json,
    version,
)
from test_pg_v7_backend_khoa_chu import CATALOG, _legacy, _lock
from test_pg_v7_backend_xoa_dong import _footprint

SHA = "f" * 64
PERSON = "nguoi-nhap@example.test"
VIEW = "SELECT pg_get_viewdef('sokhach.v_trip_current'::regclass)"


def _trip(pg: Pg, customer: int, key: str, container: str, day: str, booking: str | None, price: str | None = None) -> int:
    row = json.loads(trip_json(price, container=container))[0] | {
        "date": f"{day[8:10]}/{day[5:7]}/{day[:4]}", "booking": booking, "note": "Chuyến đồng bộ"}
    return call(pg, "paste_trips", customer, version(pg, customer), key, day[:7] + "-01", json.dumps([row]))["trip_ids"][0]


def _now(pg: Pg, trip: int) -> tuple:
    return tuple(json.loads(pg.value("SELECT json_build_array(booking,event_date,debt_month,status,container,shipper) "
                                     f"FROM sokhach.v_trip_current WHERE id={trip}")))


def check_theo_booking(pg: Pg) -> str:
    fresh, view = pg.value(CATALOG), pg.value(VIEW)
    migration = THEO_BOOKING_MIGRATION.read_text(encoding="utf-8")
    pg.sql(migration)
    pg.sql(migration)
    require(pg.value(CATALOG) == fresh and pg.value(VIEW) == view, "theo-booking migration rerun changed the canonical schema")

    c = new_book(pg, ("2026-08-01", 500))
    for month in ("2026-09-01", "2026-10-01"):
        fixture_open_month(pg, c, month)
    priced = _trip(pg, c, "tb-priced", "TBAA0000001", "2026-09-10", "BK-1", "100")
    empty = _trip(pg, c, "tb-empty", "TBAA0000002", "2026-09-30", None)
    call(pg, "record_receipt", c, version(pg, c), "tb-receipt", "2026-10-05", "THU TIỀN", 550)
    money, before = months(pg, c), call(pg, "get_ledger", c)["total_outstanding_vnd"]

    def args(key, trip, field, web, sheet, decision="use_sheet", kind="trip"):
        return "resolve_sheet_conflict", c, version(pg, c), key, SHA, 7, kind, trip, field, web, sheet, decision

    def same_money(what):
        require(months(pg, c) == money and call(pg, "get_ledger", c)["total_outstanding_vnd"] == before, f"{what} changed money")
        assert_allocations(pg, c)

    # 1. Booking: lấy số mới, kể cả ở tháng khóa và khi web đang trống; tiền không đổi, Lịch sử có cũ và mới.
    _lock(pg, c, "2026-09-01")
    first = args("tb-booking", priced, "booking", "BK-1", " BK-2 ")
    done = call(pg, *first)
    require(call(pg, *first) == done, "same-key retry is not the same answer")
    call(pg, *args("tb-booking-fill", empty, "booking", None, "BK-9"))
    require(_now(pg, priced)[0] == "BK-2" and _now(pg, empty)[0] == "BK-9", "booking did not follow the Sheet")
    event = json.loads(pg.value("SELECT json_build_object('b',\"before\",'a',\"after\") FROM sokhach.event "
                                f"WHERE customer_id={c} AND idempotency_key='tb-booking'"))
    require(event["b"]["value"] == "BK-1" and event["a"]["target_value"] == "BK-2" and event["a"]["decision"] == "use_sheet",
            f"booking event lacks old and new: {event}")
    trips = {t["id"]: t for t in call(pg, "get_ledger", c)["trips"]}
    require(trips[priced]["booking"] == "BK-2" and trips[priced]["unit_price_vnd"] == "100", "ledger does not show the new booking")
    # Sửa ô khác (bản sửa mới không mang booking) vẫn giữ booking đã sửa; sửa lần nữa thì lấy bản mới nhất.
    fixture_open_month(pg, c, "2026-09-01")
    call(pg, "edit_trip_info", c, version(pg, c), "tb-shipper", priced, "shipper", "CHU HANG")
    call(pg, "edit_trip_info", c, version(pg, c), "tb-cont", priced, "container", "TBAA0000003")
    require(_now(pg, priced)[0] == "BK-2" and _now(pg, priced)[4:] == ("TBAA0000003", "CHU HANG"), "a later edit lost the corrected booking")
    call(pg, *args("tb-booking-again", priced, "booking", "BK-2", "BK-3"))
    require(_now(pg, priced)[0] == "BK-3", "the latest booking does not win")
    same_money("booking")
    # Chặn trùng khi dán đọc booking đã sửa: booking cũ không còn là của chuyến này.
    probe = new_book(pg, ("2026-08-01", 0))
    fixture_open_month(pg, probe, "2026-09-01")
    moved = _trip(pg, probe, "tb-p1", "TBBB0000001", "2026-09-01", "OLD")
    call(pg, "resolve_sheet_conflict", probe, version(pg, probe), "tb-p2", SHA, 7, "trip", moved, "booking", "OLD", "NEW", "use_sheet")
    require(_now(pg, _trip(pg, probe, "tb-p3", "TBBB0000001", "2026-09-15", "OLD"))[3] == "confirmed", "the old booking still blocks a paste")
    require(_now(pg, _trip(pg, probe, "tb-p4", "TBBB0000001", "2026-09-25", "NEW"))[3] == "pending_review", "the new booking does not catch a duplicate")

    # 2. Ngày trong tháng: chuyến đã có giá vẫn lấy, nợ từng tháng y nguyên, phiếu thu không phân bổ lại.
    call(pg, *args("tb-day", priced, "event_date", "2026-09-10", "2026-09-12"))
    require(_now(pg, priced)[:4] == ("BK-3", "2026-09-12", "2026-09-01", "confirmed"), "date did not follow the Sheet")
    same_money("date in the same month")
    require(pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={c} AND idempotency_key='tb-day'") == "1",
            "a date inside the month must not reallocate receipts")

    # 3. Sang tháng khác: chuyến chưa có tiền thì sang; có đơn giá, phụ phí hay điều chỉnh thì từ chối nguyên vẹn.
    call(pg, *args("tb-month", empty, "event_date", "2026-09-30", "2026-10-01"))
    require(_now(pg, empty)[1:4] == ("2026-10-01", "2026-10-01", "confirmed"), "unpriced trip did not move month")
    event = json.loads(pg.value(f"SELECT \"after\" FROM sokhach.event WHERE customer_id={c} AND idempotency_key='tb-month'"))
    require((event["moved_from_month"], event["moved_to_month"]) == ("2026-09-01", "2026-10-01"), "month move missing from History")
    require(call(pg, "get_ledger", c)["total_outstanding_vnd"] == before, "moving an unpriced trip changed money")
    fee_only = _trip(pg, c, "tb-fee", "TBAA0000004", "2026-09-29", "BK-4")
    fee_type = pg.value("SELECT id FROM sokhach.fee_type WHERE name='Neo'")
    call(pg, "set_trip_fee_type", c, version(pg, c), "tb-fee-set", json.dumps({"trip_id": fee_only}), fee_type, 30)
    for key, trip, web in (("tb-money", priced, "2026-09-12"), ("tb-money-fee", fee_only, "2026-09-29")):
        footprint = _footprint(pg, c)
        reject_call(pg, *args(key, trip, "event_date", web, "2026-10-02"), error="SHEET_DATE_HAS_MONEY")
        reject_call(pg, *args(key, trip, "event_date", web, "2026-10-02"), error="SHEET_DATE_HAS_MONEY", actor=PERSON)
        require(_footprint(pg, c) == footprint, "a refused month move left something behind")

    # 4. Khóa tháng chặn máy ở ngày, cả tháng đi lẫn tháng đến; người thì qua (BO-KHOA-THANG-01). Ngày sai, ngày sau hôm nay bị từ chối.
    _lock(pg, c, "2026-09-01")
    reject_call(pg, *args("tb-lock-from", priced, "event_date", "2026-09-12", "2026-09-13"), error="MONTH_LOCKED")
    call(pg, *args("tb-lock-person", priced, "event_date", "2026-09-12", "2026-09-13"), actor=PERSON)
    reject_call(pg, *args("tb-lock-to", empty, "event_date", "2026-10-01", "2026-09-30"), error="MONTH_LOCKED")
    fixture_open_month(pg, c, "2026-09-01")
    tomorrow = pg.value("SELECT ((clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date+1)::text")
    reject_call(pg, *args("tb-future", priced, "event_date", "2026-09-13", tomorrow), error="FUTURE_DATE")
    reject_call(pg, *args("tb-bad", priced, "event_date", "2026-09-13", "13/09/2026"), error="INVALID_DATE")
    reject_call(pg, *args("tb-stale", priced, "event_date", "2026-09-10", "2026-09-14"), error="STALE_LEDGER")

    # 5. Lấy theo Sheet mà thành nghi trùng: từ chối, không tự đưa chuyến ra khỏi nợ (edit_trip_info thì đưa sang CHỜ KIỂM).
    other = _trip(pg, c, "tb-other", "TBAA0000003", "2026-09-20", "BK-5", "100")
    footprint = _footprint(pg, c)
    reject_call(pg, *args("tb-dup-day", priced, "event_date", "2026-09-13", "2026-09-17"), error="SHEET_DUPLICATE_TRIP")
    reject_call(pg, *args("tb-dup-booking", priced, "booking", "BK-3", "bk-5"), error="SHEET_DUPLICATE_TRIP")
    require(_footprint(pg, c) == footprint and _now(pg, other)[3] == "confirmed", "a refused duplicate left something behind")
    # Người đã kết luận hai chuyến không trùng thì không hỏi lại; chuyến đang chờ kiểm lấy theo Sheet mà vẫn chờ kiểm.
    near = _trip(pg, c, "tb-near", "TBAA0000003", "2026-09-22", "BK-6")
    require(_now(pg, near)[3] == "pending_review", "fixture: the near trip must wait for review")
    call(pg, *args("tb-pending", near, "booking", "BK-6", "BK-7"))
    require(_now(pg, near)[0] == "BK-7" and _now(pg, near)[3] == "pending_review", "taking the Sheet booking changed the review status")
    call(pg, "review_trip", c, version(pg, c), "tb-review", near, "confirm", "hai chuyến khác nhau")
    call(pg, *args("tb-reviewed", near, "event_date", "2026-09-22", "2026-09-21"))
    require(_now(pg, near)[1:4] == ("2026-09-21", "2026-09-01", "confirmed"), "a reviewed trip is asked again")

    # 6. Ô trống trên Sheet không xóa gì; ngày dòng sổ gốc vẫn sửa bằng lệnh riêng; giữ web như cũ.
    legacy = _legacy(pg, c, {"container": "TBCC0000001", "date": "2026-01-05", "unit_price": "100"}, 41)
    for call_args in (args("tb-blank", priced, "booking", "BK-3", " "),
                      args("tb-legacy-date", legacy, "event_date", "2026-01-05", "2026-01-06", kind="legacy"),
                      args("tb-legacy-booking", legacy, "booking", None, "BK", kind="legacy")):
        reject_call(pg, *call_args, error="INVALID_SHEET_RESOLUTION")
    call(pg, *args("tb-keep", priced, "booking", "BK-3", "", decision="keep_web"))
    require(_now(pg, priced)[0] == "BK-3", "keep_web changed the booking")
    pg.rejects("INSERT INTO sokhach.trip_info_rev(trip_id,customer_id,debt_month,status,created_by_event,booking) "
               f"SELECT {priced},{c},'2026-09-01','confirmed',max(id),' ' FROM sokhach.event WHERE customer_id={c}",
               message="trip_info_rev_booking_check")
    assert_allocations(pg, c)
    return "booking and date follow the Sheet with History; money, allocations and review status unchanged; a paid month move or a new duplicate is refused whole"
