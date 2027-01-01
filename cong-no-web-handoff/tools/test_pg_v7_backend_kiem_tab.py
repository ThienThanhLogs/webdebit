"""KIEM-TAB-01 (16/11/2026), K4: chuỗi rỗng và NULL là cùng một giá trị "chưa có" ở ô chữ mô tả; tiền không bị đụng.

Ca thật: chuyến có shipper '' làm nút "Theo Sheet" luôn báo STALE_LEDGER, vì phần đọc coi '' là trống (gửi NULL) còn SQL so '' với NULL.
Run only through disposable test_pg_v7_backend.py harness."""
import json

from pg_v7_harness import (
    ANH_GIAY_NHO_MIGRATION,
    AUDIT_KIEN_TRUC_MIGRATION,
    AUDIT_SQL_MIGRATION,
    COT_CUOC_TAU_MIGRATION,
    CUOC_TAU_TRA_HO_MIGRATION,
    DIEU_CHINH_THEO_GIA_MIGRATION,
    GOM_NO_CHUYEN_MIGRATION,
    KHOA_CHU_MIGRATION,
    KIEM_TAB_MIGRATION,
    NGAY_THU_GOC_MIGRATION,
    NGUOI_QUA_KHOA_MIGRATION,
    SO_DA_THAY_MIGRATION,
    SO_DOC_NHANH_MIGRATION,
    SO_GON_MIGRATION,
    SUA_PHIEU_MIGRATION,
    THANG_HIEN_TAI_MIGRATION,
    THEO_BOOKING_MIGRATION,
    THEO_BOOKING_TIEN_MIGRATION,
    VAT_MOT_CHUYEN_MIGRATION,
    VAT_SO_GOC_MIGRATION,
    VAT_SO_MIGRATION,
    VAT_TUNG_KHOAN_MIGRATION,
    call,
    fixture_open_month,
    months,
    new_book,
    reject_call,
    require,
    trip_json,
    version,
)
from test_pg_v7_backend_khoa_chu import CATALOG, _legacy

SHA = "e" * 64


def check_kiem_tab(pg) -> str:
    # Migration chỉ thay thân hai hàm: chạy hai lượt trên lược đồ chuẩn không đổi catalog; bản trước (KHOA-CHU-01) rồi chạy lại bản này
    # trả về đúng bản chuẩn.
    fresh = pg.value(CATALOG)
    migration = KIEM_TAB_MIGRATION.read_text(encoding="utf-8")
    audit = AUDIT_KIEN_TRUC_MIGRATION.read_text(encoding="utf-8")  # audit 19/11 thay edit_trip_info sau bản này
    pg.sql(migration)
    pg.sql(migration)
    pg.sql(audit)
    pg.sql(AUDIT_SQL_MIGRATION.read_text(encoding="utf-8"))  # audit SQL 23/11: bản paste_trips/edit_trip_info/_change_legacy hiện hành
    pg.sql(SUA_PHIEU_MIGRATION.read_text(encoding="utf-8"))  # SUA-PHIEU-01: get_dashboard hiện hành
    pg.sql(DIEU_CHINH_THEO_GIA_MIGRATION.read_text(encoding="utf-8"))  # DIEU-CHINH-THEO-GIA-01: v_adjustment_current, schema_level hiện hành
    pg.sql(SO_GON_MIGRATION.read_text(encoding="utf-8"))  # audit SQL F4: get_ledger, ba lệnh ghi Sheet, schema_level hiện hành
    pg.sql(THANG_HIEN_TAI_MIGRATION.read_text(encoding="utf-8"))  # SK-C1: get_ledger hiện hành
    pg.sql(GOM_NO_CHUYEN_MIGRATION.read_text(encoding="utf-8"))  # gom nợ chuyến: bản hiện hành
    pg.sql(VAT_SO_MIGRATION.read_text(encoding="utf-8"))  # VAT-SO-01: bản hiện hành
    pg.sql(VAT_SO_GOC_MIGRATION.read_text(encoding="utf-8"))  # VAT-SO-02: bản hiện hành
    pg.sql(SO_DOC_NHANH_MIGRATION.read_text(encoding="utf-8"))  # SO-DOC-NHANH: get_ledger hiện hành
    pg.sql(COT_CUOC_TAU_MIGRATION.read_text(encoding="utf-8"))  # COT-CUOC-TAU-01: get_ledger, cột phí hiện hành
    pg.sql(NGUOI_QUA_KHOA_MIGRATION.read_text(encoding="utf-8"))  # BO-KHOA-THANG-01: _month_open, set_customer_vat, get_ledger hiện hành
    pg.sql(NGAY_THU_GOC_MIGRATION.read_text(encoding="utf-8"))  # NGAY-THU-GOC-01: _change_legacy, get_ledger, get_receipt_book, get_dashboard_debt hiện hành
    pg.sql(CUOC_TAU_TRA_HO_MIGRATION.read_text(encoding="utf-8"))  # CUOC-TAU-TRA-HO-01: _vat_exempt, _change_fee_type, _change_legacy, get_ledger hiện hành
    pg.sql(ANH_GIAY_NHO_MIGRATION.read_text(encoding="utf-8"))  # GHI-CHU-KHACH-01: _mark_json, record_mark hiện hành
    pg.sql(VAT_TUNG_KHOAN_MIGRATION.read_text(encoding="utf-8"))  # VAT-SO-03: phép VAT, get_ledger, set_customer_vat hiện hành
    pg.sql(VAT_MOT_CHUYEN_MIGRATION.read_text(encoding="utf-8"))  # VAT-MOT-CHUYEN-01: phép VAT, get_ledger hiện hành
    pg.sql(THEO_BOOKING_MIGRATION.read_text(encoding="utf-8"))  # THEO-BOOKING-01: v_trip_current, resolve_sheet_conflict hiện hành
    pg.sql(THEO_BOOKING_TIEN_MIGRATION.read_text(encoding="utf-8"))  # THEO-BOOKING-01, bản 26/12/2026
    pg.sql(SO_DA_THAY_MIGRATION.read_text(encoding="utf-8"))  # SK-001: bỏ chữ ký cũ vừa sống lại, bản nhận saw hiện hành
    require(pg.value(CATALOG) == fresh, "kiem-tab migration rerun changed function catalog")
    pg.sql(KHOA_CHU_MIGRATION.read_text(encoding="utf-8"))
    # KHOA-CHU tạo thêm chữ ký cũ nên cả catalog chắc chắn khác; phải thấy thân của một hàm đang có cũng bị đổi.
    old_bodies = json.loads(pg.value(CATALOG))
    require(any(old_bodies.get(name) != body for name, body in json.loads(fresh).items()),
            "khoa-chu bodies must differ from the canonical ones (otherwise this check proves nothing)")
    pg.sql(migration)
    pg.sql(audit)
    pg.sql(AUDIT_SQL_MIGRATION.read_text(encoding="utf-8"))  # audit SQL 23/11: bản paste_trips/edit_trip_info/_change_legacy hiện hành
    pg.sql(SUA_PHIEU_MIGRATION.read_text(encoding="utf-8"))  # SUA-PHIEU-01: get_dashboard hiện hành
    pg.sql(DIEU_CHINH_THEO_GIA_MIGRATION.read_text(encoding="utf-8"))  # DIEU-CHINH-THEO-GIA-01: v_adjustment_current, schema_level hiện hành
    pg.sql(SO_GON_MIGRATION.read_text(encoding="utf-8"))  # audit SQL F4: get_ledger, ba lệnh ghi Sheet, schema_level hiện hành
    pg.sql(THANG_HIEN_TAI_MIGRATION.read_text(encoding="utf-8"))  # SK-C1: get_ledger hiện hành
    pg.sql(GOM_NO_CHUYEN_MIGRATION.read_text(encoding="utf-8"))  # gom nợ chuyến: bản hiện hành
    pg.sql(VAT_SO_MIGRATION.read_text(encoding="utf-8"))  # VAT-SO-01: bản hiện hành
    pg.sql(VAT_SO_GOC_MIGRATION.read_text(encoding="utf-8"))  # VAT-SO-02: bản hiện hành
    pg.sql(SO_DOC_NHANH_MIGRATION.read_text(encoding="utf-8"))  # SO-DOC-NHANH: get_ledger hiện hành
    pg.sql(COT_CUOC_TAU_MIGRATION.read_text(encoding="utf-8"))  # COT-CUOC-TAU-01: get_ledger, cột phí hiện hành
    pg.sql(NGUOI_QUA_KHOA_MIGRATION.read_text(encoding="utf-8"))  # BO-KHOA-THANG-01: _month_open, set_customer_vat, get_ledger hiện hành
    pg.sql(NGAY_THU_GOC_MIGRATION.read_text(encoding="utf-8"))  # NGAY-THU-GOC-01: _change_legacy, get_ledger, get_receipt_book, get_dashboard_debt hiện hành
    pg.sql(CUOC_TAU_TRA_HO_MIGRATION.read_text(encoding="utf-8"))  # CUOC-TAU-TRA-HO-01: _vat_exempt, _change_fee_type, _change_legacy, get_ledger hiện hành
    pg.sql(ANH_GIAY_NHO_MIGRATION.read_text(encoding="utf-8"))  # GHI-CHU-KHACH-01: _mark_json, record_mark hiện hành
    pg.sql(VAT_TUNG_KHOAN_MIGRATION.read_text(encoding="utf-8"))  # VAT-SO-03: phép VAT, get_ledger, set_customer_vat hiện hành
    pg.sql(VAT_MOT_CHUYEN_MIGRATION.read_text(encoding="utf-8"))  # VAT-MOT-CHUYEN-01: phép VAT, get_ledger hiện hành
    pg.sql(THEO_BOOKING_MIGRATION.read_text(encoding="utf-8"))  # THEO-BOOKING-01: v_trip_current, resolve_sheet_conflict hiện hành
    pg.sql(THEO_BOOKING_TIEN_MIGRATION.read_text(encoding="utf-8"))  # THEO-BOOKING-01, bản 26/12/2026
    pg.sql(SO_DA_THAY_MIGRATION.read_text(encoding="utf-8"))  # SK-001
    require(pg.value(CATALOG) == fresh, "kiem-tab migration did not restore the canonical bodies")

    c = new_book(pg, ("2026-01-01", 100))
    fixture_open_month(pg, c, "2026-01-01")
    rows = [json.loads(trip_json(container=f"KT-{n}", shipper=value))[0] for n, value in enumerate(("", "", None), 1)]
    trips = call(pg, "paste_trips", c, version(pg, c), "kt-paste", "2026-01-01", json.dumps(rows))["trip_ids"]
    require(pg.value(f"SELECT shipper IS NOT DISTINCT FROM '' FROM sokhach.v_trip_current WHERE id={trips[0]}") == "t",
            "fixture: the trip must carry the empty string, not NULL")
    legacy = _legacy(pg, c, {"container": "KT-L", "date": "2026-01-05", "from": "KHO A", "to": "CANG B", "carrier": "HT",
                             "shipper": "", "unit_price": "100"}, 41)
    before = months(pg, c)

    # 1. Phần đọc của web gửi NULL cho chủ hàng '': giữ web hoặc lấy Sheet đều chạy, không báo "Sổ đã thay đổi".
    call(pg, "resolve_sheet_conflict", c, version(pg, c), "kt-keep", SHA, 7, "trip", trips[0], "shipper", None, "CHU HANG M", "keep_web")
    call(pg, "resolve_sheet_conflict", c, version(pg, c), "kt-use", SHA, 8, "trip", trips[1], "shipper", None, "CHU HANG M", "use_sheet")
    require(pg.value(f"SELECT shipper FROM sokhach.v_trip_current WHERE id={trips[1]}") == "CHU HANG M", "use_sheet did not write the Sheet shipper")
    # Khoảng trắng cũng là "chưa có"; chuyến shipper NULL nhận cả hai cách ghi.
    call(pg, "resolve_sheet_conflict", c, version(pg, c), "kt-blank", SHA, 9, "trip", trips[2], "shipper", "  ", "CHU HANG M", "keep_web")
    # Giá trị web thật sự khác vẫn là STALE_LEDGER: chỉ gộp rỗng với NULL, không nới so sánh.
    reject_call(pg, "resolve_sheet_conflict", c, version(pg, c), "kt-stale", SHA, 7, "trip", trips[0], "shipper", "KHAC", "CHU HANG M",
                "keep_web", error="STALE_LEDGER")

    # 2. Dòng sổ gốc không có chủ hàng thì web lấy hãng tàu, kể cả khi chủ hàng là '' hay toàn khoảng trắng (khớp phần đọc của web).
    call(pg, "resolve_sheet_conflict", c, version(pg, c), "kt-legacy", SHA, 10, "legacy", legacy, "shipper", "HT", "CHU HANG M", "use_sheet")
    reject_call(pg, "resolve_sheet_conflict", c, version(pg, c), "kt-legacy-stale", SHA, 11, "legacy", legacy, "shipper", "HT", "KHAC",
                "keep_web", error="STALE_LEDGER")   # sau khi lấy Sheet, chủ hàng là CHU HANG M, không còn là hãng tàu

    # 3. Sửa ô chữ rỗng thành rỗng không phải thay đổi; sửa thành giá trị thật vẫn ghi.
    reject_call(pg, "edit_trip_info", c, version(pg, c), "kt-nochange", trips[0], "shipper", "   ", error="NO_CHANGE")
    reject_call(pg, "edit_trip_info", c, version(pg, c), "kt-nochange-null", trips[2], "shipper", "", error="NO_CHANGE")
    call(pg, "edit_trip_info", c, version(pg, c), "kt-edit", trips[0], "shipper", "NGUOI GUI")
    require(pg.value(f"SELECT shipper FROM sokhach.v_trip_current WHERE id={trips[0]}") == "NGUOI GUI", "real shipper edit not written")

    # 4. Chữ rỗng không lan sang trường tiền: tiền không đổi sau mọi lệnh ở trên.
    require(months(pg, c) == before, "text normalisation changed month totals")
    return "empty string and NULL are one value for text fields in resolve_sheet_conflict/edit_trip_info; real differences still STALE_LEDGER; money unchanged"
