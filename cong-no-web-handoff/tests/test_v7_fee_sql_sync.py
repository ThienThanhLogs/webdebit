"""PR-A SQL copies must stay byte-for-byte aligned after LF normalization."""

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-10-28-v7-phu-phi-core-a.sql"
PR_B_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-10-29-v7-phu-phi-b.sql"
# PR-B P2 sau DA-THU-01, PR-B: _change_trip_fees của nó là bản rollback của GIU-GHI-CHU-PHI-01 phải trả về; get_ledger của nó là bản rollback của MO-SO-NHANH-02 phải trả về.
LEDGER_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-10-29-v7-phu-phi-b-p2.sql"
# MO-SO-NHANH-02 4/11/2026: bản chuẩn get_ledger và hai hàm Lịch sử bằng migration mới nhất thay chúng.
LEDGER_EVENTS_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-04-v7-ledger-events.sql"
LEDGER_EVENTS_ROLLBACK = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-04-v7-ledger-events.rollback.sql"
# MO-SO-NHANH-03 18/11/2026: get_ledger chuẩn = bản MO-SO-NHANH-02 cộng đúng một mệnh đề SET jit = off (migration ALTER FUNCTION).
LEDGER_JIT_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-18-v7-mo-so-tat-jit.sql"
# KHACH-MOI-01 19/11/2026: get_dashboard_debt chuẩn = bản của migration khach-moi-60-ngay (đã gồm SET jit = off của HIEU-NANG-02).
DASHBOARD_DEBT_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-19-v7-khach-moi-60-ngay.sql"
DASHBOARD_DEBT_JIT_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-18-v7-tong-quan-tat-jit.sql"
# v_adjustment_current: bản chuẩn bằng migration mới nhất thay nó (XOA-DC-THANG-01 sau PR-A).
# DIEU-CHINH-THEO-GIA-01 23/11/2026: điều chỉnh chuyến chỉ tính khi chuyến còn số tiền gốc.
VIEW_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-23-v7-dieu-chinh-theo-gia.sql"
# Audit SQL F4 23/11/2026: get_ledger, _ledger_events và schema_level bằng migration này thay các bản trước.
SO_GON_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-23-v7-so-gon.sql"
THANG_HIEN_TAI_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-25-v7-thang-hien-tai.sql"
# Gom nợ chuyến 30/11/2026 (spec v7-so-vat): hai view, delete_trip, adjust_trip, get_ledger, get_dashboard_debt,
# get_month_customers gọi sokhach._trip_amount; bản mới nhất của chúng ở migration này.
GOM_NO_CHUYEN_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-gom-no-chuyen.sql"
# VAT-SO-01 30/11/2026: view nợ, adjust_trip, reallocate, get_ledger, get_dashboard_debt, get_month_customers,
# _safety_fingerprints, schema_level cộng VAT; bản mới nhất ở migration này.
VAT_SO_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so.sql"
VAT_SO_GOC_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so-goc.sql"
SO_DOC_NHANH_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-01-v7-so-doc-nhanh.sql"
# Bản sau cùng của v_vat_row_legacy: nối không dùng so sánh hàng, giữ bảng băm sau pg_dump/pg_restore (PHUC-HOI-THU-01).
VIEW_SO_SANH_HANG_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-09-v7-view-so-sanh-hang.sql"
SO_DOC_NHANH_ROLLBACK = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-01-v7-so-doc-nhanh.rollback.sql"
# Rà đường ghi tiền 29/10/2026: bản chuẩn của sáu hàm này bằng migration mới nhất thay chúng.
AUDIT_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-10-29-v7-ra-ghi-tien.sql"
# CAN-DU-01 30/10/2026: record_receipt, get_receivables_detail và hai view nợ tháng bằng migration mới nhất thay chúng.
CAN_DU_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-10-30-v7-can-du.sql"
# Chặn trùng hàng chờ 1/11/2026: paste_trips và hai hàm mới bằng migration mới nhất thay chúng.
CHAN_TRUNG_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-01-v7-chan-trung-hang-cho.sql"
# Đọc theo container 4/11/2026: list_legacy_trip_refs bằng migration mới nhất thay nó.
CONTAINER_INDEX_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-04-v7-index-container.sql"
# KHOA-CHU-01 1/11/2026: edit_trip_info, _change_legacy, resolve_sheet_conflict bằng migration mới nhất thay chúng.
KHOA_CHU_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-01-v7-khoa-chu.sql"
# BANG-GIA-02 5/11/2026: save_price_table và hàm phụ của nó bằng migration mới nhất thay chúng.
GIA_TU_DOI_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-05-v7-gia-tu-doi.sql"
BANG_GIA_NOI_DEN_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-10-v7-bang-gia-noi-den.sql"
# BANG-GIA-04 13/11/2026: _lookup_price và save_price_table bằng migration mới nhất thay chúng.
NOI_DEN_TUY_CHON_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-13-v7-noi-den-tuy-chon.sql"
# BANG-GIA-05 13/11/2026: preview_price_table chỉ có ở migration này.
XEM_TRUOC_BANG_GIA_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-13-v7-xem-truoc-bang-gia.sql"
# COT-PHU-PHI-01 13/11/2026: bỏ giới hạn 3 cột, cột mặc định; set_book_fee_columns và create_book_from_sheet bằng migration này.
COT_MAC_DINH_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-13-v7-cot-phu-phi-mac-dinh.sql"
# COT-PHU-PHI-02 4/12/2026: bộ cột chung; _fee_columns, _change_fee_type bằng migration này, set_book_fee_columns bị bỏ.
COT_CHUNG_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-04-v7-cot-phu-phi-chung.sql"
# COT-PHU-PHI-03 4/12/2026: cột riêng của sổ; bốn hàm của COT-PHU-PHI-02 và set_book_fee_columns bằng migration này.
COT_RIENG_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-04-v7-cot-rieng-cua-so.sql"
# SOAT-TIEN-02 13/12/2026: _change_fee_type (khóa tên Bảo hiểm) bằng migration này thay bản COT-PHU-PHI-03.
KHOA_TEN_BAO_HIEM_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-13-v7-khoa-ten-bao-hiem.sql"
# COT-CUOC-TAU-01 16/12/2026: get_ledger (thêm domestic_vnd) và ba hàm cột phí (nhận loại Cước tàu) bằng migration này; set_trip_domestic,
# bảng trip_domestic_rev và loại Cước tàu chỉ có ở migration này.
COT_CUOC_TAU_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-16-v7-cot-cuoc-tau.sql"
COT_CUOC_TAU_ROLLBACK = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-16-v7-cot-cuoc-tau.rollback.sql"
# BO-KHOA-THANG-01 16/12/2026: _month_open, set_customer_vat, get_ledger, get_price_status (khóa tháng chỉ chặn máy) bằng migration này.
NGUOI_QUA_KHOA_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-16-v7-nguoi-qua-khoa-thang.sql"
NGUOI_QUA_KHOA_ROLLBACK = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-16-v7-nguoi-qua-khoa-thang.rollback.sql"
NGAY_THU_GOC_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-17-v7-ngay-thu-goc.sql"
NGAY_THU_GOC_ROLLBACK = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-17-v7-ngay-thu-goc.rollback.sql"
# CUOC-TAU-TRA-HO-01 18/12/2026: _vat_exempt, _vat_exempt_legacy, _change_fee_type, _change_legacy (8 tham số), get_ledger bằng migration này.
CUOC_TAU_TRA_HO_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-18-v7-cuoc-tau-tra-ho.sql"
CUOC_TAU_TRA_HO_ROLLBACK = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-18-v7-cuoc-tau-tra-ho.rollback.sql"
# VAT-SO-03 23/12/2026: mọi phép VAT, v_charge_computed, adjust_trip, get_ledger, get_dashboard_debt, get_trip_month và hai lệnh VAT ở đây.
VAT_TUNG_KHOAN_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-vat-tung-khoan.sql"
VAT_TUNG_KHOAN_ROLLBACK = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-vat-tung-khoan.rollback.sql"
# GIU-GHI-CHU-PHI-01 23/12/2026: bản chuẩn _change_trip_fees.
GIU_GHI_CHU_PHI_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-giu-ghi-chu-phi.sql"
GIU_GHI_CHU_PHI_ROLLBACK = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-giu-ghi-chu-phi.rollback.sql"
# HIEU-NANG-01 13/11/2026: get_read_stamp chỉ có ở migration này.
DAU_DOC_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-13-v7-dau-doc.sql"
# HIEU-NANG-03 1/12/2026: get_ledger_stamp chỉ có ở migration này.
DAU_THEO_SO_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-01-v7-dau-theo-so.sql"
# NUT-XOA-DONG-02 3/12/2026: delete_rows và preview_delete_rows chỉ có ở migration này.
XOA_NHIEU_DONG_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-03-v7-xoa-nhieu-dong.sql"
# XOA-PHI-MOT-LENH-01 23/12/2026: void_trip_fees chỉ có ở migration này.
XOA_NHIEU_PHI_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-xoa-nhieu-phi.sql"
# SUA-PHIEU-01 25/12/2026: bản chuẩn edit_receipt_meta, guard_receipt_change, get_dashboard.
SUA_PHIEU_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-26-v7-sua-phieu.sql"
# SUA-DC-THANG-01 8/12/2026: edit_month_adjustment chỉ có ở migration này.
SUA_DC_THANG_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-08-v7-sua-dieu-chinh-thang.sql"
# TONG-NO-THANG-01 8/12/2026: get_month_end_totals chỉ có ở migration này.
TONG_NO_THANG_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-08-v7-tong-no-cuoi-thang.sql"
BAO_CAO_THANG_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-16-v7-bao-cao-thang.sql"
# BAO-CAO-THANG-03 12/12/2026: get_trip_month kèm giá từng chuyến bằng migration này thay bản BAO-CAO-THANG-01.
BAO_CAO_THANG_GIA_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-12-v7-bao-cao-thang-gia.sql"
TIM_CONT_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-28-v7-tim-cont-khach-thang.sql"  # TIM-CONT-01, KHACH-THANG-01
# KHACH-THANG-02 28/11/2026: get_month_customers (thêm nợ đầu tháng, còn nợ cuối tháng) bằng migration này thay bản KHACH-THANG-01.
SO_THANG_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-28-v7-khach-thang-so-thang.sql"
# LUOI-AN-TOAN-01 18/11/2026: ba hàm của lưới an toàn chỉ có ở migration này.
LUOI_AN_TOAN_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-18-v7-luoi-an-toan.sql"
# KIEM-TAB-01 16/11/2026 (K4): edit_trip_info và resolve_sheet_conflict bằng migration này thay bản KHOA-CHU-01.
CHUAN_HOA_CHU_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-16-v7-chuan-hoa-chu.sql"
# Audit kiến trúc 19/11/2026 (A12, A08): edit_trip_info và record_mark bằng migration này thay bản KIEM-TAB-01 / ZALO-GROUP-01.
AUDIT_KIEN_TRUC_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-19-v7-audit-kien-truc.sql"
# Audit SQL 23/11/2026: paste_trips, edit_trip_info, _change_legacy (8 tham số), get_safety_net bằng migration này thay các bản trước.
AUDIT_SQL_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-11-23-v7-audit-sql.sql"
# Bảng PR-A mà migration sau đổi: (chuỗi trong bản PR-A, chuỗi trong schema-draft); migration sau phải có lệnh ALTER tương ứng.
LATER_TABLE_CHANGES = {
    "fee_type": [("UNIQUE(name_key));", "UNIQUE(name_key),\n default_position integer UNIQUE CHECK(default_position>0));")],
    "book_fee_column": [("CHECK(position BETWEEN 1 AND 3)", "CHECK(position>0)")],
}
# VAT-MOT-CHUYEN-01 25/12/2026: các phép và đường đọc VAT bằng migration này thay bản VAT-SO-03, _safety_fingerprints thay bản VAT-SO-01.
VAT_MOT_CHUYEN_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-25-v7-vat-mot-chuyen.sql"
VAT_MOT_CHUYEN_ROLLBACK = ROOT / "cong-no-web-handoff/tools/migrations/2026-12-25-v7-vat-mot-chuyen.rollback.sql"
# SK-001 (saw): bản chuẩn edit_trip_price, edit_trip_info, _change_legacy (bản có p_fee_event), edit_legacy_trip, _change_trip_fees
# và ba hàm phụ phí theo ô.
SO_DA_THAY_MIGRATION = ROOT / "cong-no-web-handoff/tools/migrations/2027-01-01-v7-so-da-thay.sql"
SO_DA_THAY_ROLLBACK = ROOT / "cong-no-web-handoff/tools/migrations/2027-01-01-v7-so-da-thay.rollback.sql"
FUNCTIONS = ROOT / "cong-no-web-handoff/tools/v7_backend_functions.sql"
SCHEMA = ROOT / "specs/v7-backend/schema-draft.sql"


def definition(source: str, kind: str, name: str) -> str:
    pattern = rf"(?ms)^CREATE OR REPLACE {kind} sokhach\.{name}\b.*?" + (r"\$\$;" if kind == "FUNCTION" else r";")
    found = re.search(pattern, source)
    if not found:
        raise AssertionError(f"missing {kind} {name}")
    return found.group().replace("\r\n", "\n")


def statements(path: Path) -> list[str]:
    """Các dòng lệnh của một migration, bỏ dòng trống và dòng chú thích."""
    return [line for line in path.read_text(encoding="utf-8").splitlines() if line and not line.startswith("--")]


def jit_off_migration(signature: str) -> list[str]:
    """Migration tắt JIT cho một hàm đọc chỉ có ALTER FUNCTION, dưới chủ hàm, trong một giao dịch."""
    return ["BEGIN;", "SET LOCAL ROLE sokhach_owner;", f"ALTER FUNCTION sokhach.{signature} SET jit = off;", "COMMIT;"]


class FeeSqlSync(unittest.TestCase):
    def test_destination_sync_checker_detects_missing_and_changed_definition(self):
        canonical = FUNCTIONS.read_text(encoding="utf-8")
        migration = NOI_DEN_TUY_CHON_MIGRATION.read_text(encoding="utf-8")
        saved = definition(migration, "FUNCTION", "_lookup_price")
        self.assertEqual(saved, definition(canonical, "FUNCTION", "_lookup_price"))
        self.assertNotEqual(saved.replace("NO_DESTINATION", "NO_ORIGIN"), definition(canonical, "FUNCTION", "_lookup_price"))
        with self.assertRaises(AssertionError):
            definition("", "FUNCTION", "_lookup_price")

    def test_migration_matches_canonical(self):
        migration = MIGRATION.read_text(encoding="utf-8")
        canonical = FUNCTIONS.read_text(encoding="utf-8")
        for name in ("_fee_cache_check", "_sync_trip_fee", "v7_fee_migration_dry_run",
                     "_compat_trip_fee"):
            with self.subTest(name=name):
                self.assertEqual(definition(migration, "FUNCTION", name),
                                 definition(canonical, "FUNCTION", name))
        saw, bo_saw = (path.read_text(encoding="utf-8") for path in (SO_DA_THAY_MIGRATION, SO_DA_THAY_ROLLBACK))
        with self.subTest(name="edit_trip_price", latest="so-da-thay"):
            self.assertEqual(definition(saw, "FUNCTION", "edit_trip_price"), definition(canonical, "FUNCTION", "edit_trip_price"))
            self.assertEqual(definition(bo_saw, "FUNCTION", "edit_trip_price"), definition(migration, "FUNCTION", "edit_trip_price"))
        gom = GOM_NO_CHUYEN_MIGRATION.read_text(encoding="utf-8")
        for kind, name in (("FUNCTION", "_trip_amount"), ("FUNCTION", "delete_trip"), ("VIEW", "v_adjustment_current")):
            with self.subTest(name=name, latest="gom-no-chuyen"):
                self.assertEqual(definition(gom, kind, name), definition(canonical, kind, name))
        vat = VAT_SO_MIGRATION.read_text(encoding="utf-8")
        with self.subTest(name="_vat", latest="vat-so"):
            self.assertEqual(definition(vat, "FUNCTION", "_vat"), definition(canonical, "FUNCTION", "_vat"))
        so_goc = VAT_SO_GOC_MIGRATION.read_text(encoding="utf-8")
        for kind, name in (("FUNCTION", "get_month_customers"), ("VIEW", "v_vat_row_web"), ("VIEW", "v_outstanding_month_raw")):
            with self.subTest(name=name, latest="vat-so-goc"):
                self.assertEqual(definition(so_goc, kind, name), definition(canonical, kind, name))
        # VAT-SO-03: mọi phép và đường đọc VAT ở migration tung-khoan; hoàn tác trả đúng bản liền trước của từng hàm, và phép cũ
        # (đã bỏ khỏi file chuẩn) cũng về đúng bản vat-so, vat-so-goc, cuoc-tau-tra-ho.
        khoan, bo_khoan = (path.read_text(encoding="utf-8") for path in (VAT_TUNG_KHOAN_MIGRATION, VAT_TUNG_KHOAN_ROLLBACK))
        tra_ho_truoc, ngay_thu_truoc, qua_khoa_truoc, gia_truoc = (path.read_text(encoding="utf-8") for path in (
            CUOC_TAU_TRA_HO_MIGRATION, NGAY_THU_GOC_MIGRATION, NGUOI_QUA_KHOA_MIGRATION, BAO_CAO_THANG_GIA_MIGRATION))
        for kind, name in (("FUNCTION", "_vat_exempt_types"), ("VIEW", "v_vat_mark"), ("FUNCTION", "_vat_set_at"), ("FUNCTION", "_vat_flip"),
                           ("FUNCTION", "_vat"), ("FUNCTION", "_row_vat"), ("FUNCTION", "_trip_total"), ("FUNCTION", "adjust_trip"),
                           ("FUNCTION", "get_dashboard_debt"), ("FUNCTION", "get_trip_month"), ("FUNCTION", "_vat_settings"),
                           ("FUNCTION", "_vat_want"), ("FUNCTION", "set_customer_vat")):
            with self.subTest(name=name, latest="vat-tung-khoan"):
                self.assertEqual(definition(khoan, kind, name), definition(canonical, kind, name))
        for before, kind, name in ((vat, "FUNCTION", "_vat_at"), (vat, "FUNCTION", "_trip_total"), (vat, "FUNCTION", "adjust_trip"),
                                   (so_goc, "FUNCTION", "_row_vat"), (so_goc, "FUNCTION", "_trip_vat"), (so_goc, "VIEW", "v_charge_computed"),
                                   (so_goc, "FUNCTION", "preview_customer_vat"), (tra_ho_truoc, "FUNCTION", "_vat_exempt"),
                                   (tra_ho_truoc, "FUNCTION", "_vat_exempt_legacy"), (tra_ho_truoc, "FUNCTION", "get_ledger"),
                                   (ngay_thu_truoc, "FUNCTION", "get_dashboard_debt"), (gia_truoc, "FUNCTION", "get_trip_month"),
                                   (qua_khoa_truoc, "FUNCTION", "set_customer_vat")):
            with self.subTest(name=name, latest="vat-tung-khoan hoàn tác"):
                self.assertEqual(definition(bo_khoan, kind, name), definition(before, kind, name))
        # VAT-MOT-CHUYEN-01: hoàn tác trả đúng bản liền trước của từng hàm.
        mot_chuyen, bo_mot_chuyen = (path.read_text(encoding="utf-8") for path in (VAT_MOT_CHUYEN_MIGRATION, VAT_MOT_CHUYEN_ROLLBACK))
        for name in ("_vat_skip", "set_row_vat"):
            with self.subTest(name=name, latest="vat-mot-chuyen"):
                self.assertEqual(definition(mot_chuyen, "FUNCTION", name), definition(canonical, "FUNCTION", name))
        for before, kind, name in ((khoan, "FUNCTION", "_trip_vat"), (khoan, "VIEW", "v_charge_computed"), (khoan, "FUNCTION", "get_ledger"),
                                   (khoan, "FUNCTION", "_vat_by_set"), (khoan, "FUNCTION", "preview_customer_vat"),
                                   (vat, "FUNCTION", "_safety_fingerprints")):
            with self.subTest(name=name, latest="vat-mot-chuyen"):
                self.assertEqual(definition(mot_chuyen, kind, name), definition(canonical, kind, name))
                self.assertEqual(definition(bo_mot_chuyen, kind, name), definition(before, kind, name))
        # CUOC-TAU-TRA-HO-01 thay ba hàm miễn VAT và khóa tên; hoàn tác trả đúng bản trước của từng hàm.
        tra_ho, bo_tra_ho = (path.read_text(encoding="utf-8") for path in (CUOC_TAU_TRA_HO_MIGRATION, CUOC_TAU_TRA_HO_ROLLBACK))
        for name, before in (("_vat_exempt", vat), ("_vat_exempt_legacy", so_goc),
                             ("_change_fee_type", KHOA_TEN_BAO_HIEM_MIGRATION.read_text(encoding="utf-8"))):
            with self.subTest(name=name, latest="cuoc-tau-tra-ho"):
                if name == "_change_fee_type":   # hai hàm miễn VAT đã được VAT-SO-03 thay
                    self.assertEqual(definition(tra_ho, "FUNCTION", name), definition(canonical, "FUNCTION", name))
                self.assertEqual(definition(bo_tra_ho, "FUNCTION", name), definition(before, "FUNCTION", name))
        qua_khoa, tra_khoa = (path.read_text(encoding="utf-8") for path in (NGUOI_QUA_KHOA_MIGRATION, NGUOI_QUA_KHOA_ROLLBACK))
        for name in ("_month_open", "get_price_status"):
            with self.subTest(name=name, latest="nguoi-qua-khoa-thang"):
                self.assertEqual(definition(qua_khoa, "FUNCTION", name), definition(canonical, "FUNCTION", name))
        with self.subTest(name="set_customer_vat", latest="nguoi-qua-khoa-thang hoàn tác"):   # trả đúng bản vat-so-goc
            self.assertEqual(definition(tra_khoa, "FUNCTION", "set_customer_vat"), definition(so_goc, "FUNCTION", "set_customer_vat"))
        with self.subTest(name="v_vat_row_legacy", latest="view-so-sanh-hang"):
            self.assertEqual(definition(VIEW_SO_SANH_HANG_MIGRATION.read_text(encoding="utf-8"), "VIEW", "v_vat_row_legacy"),
                             definition(canonical, "VIEW", "v_vat_row_legacy"))
        self.assertIn("FROM sokhach.v_charge_computed WHERE customer_id=p_customer",
                      definition(so_goc, "FUNCTION", "reallocate"))
        self.assertIn("sokhach._trip_total(p.unit_price_vnd,p.other_fee_vnd,t.container,t.id,vat.base,vat.rate_pct)",
                      definition(vat, "FUNCTION", "reallocate"))
        audit = AUDIT_MIGRATION.read_text(encoding="utf-8")
        for name in ("list_sheet_trip_refs", "guard_sheet_cross_customer"):
            with self.subTest(name=name):
                self.assertEqual(definition(audit, "FUNCTION", name), definition(canonical, "FUNCTION", name))
        gia_tu_doi = GIA_TU_DOI_MIGRATION.read_text(encoding="utf-8")
        for name in ("_reprice_from_table",):
            with self.subTest(name=name):
                self.assertEqual(definition(gia_tu_doi, "FUNCTION", name), definition(canonical, "FUNCTION", name))
        destination = BANG_GIA_NOI_DEN_MIGRATION.read_text(encoding="utf-8")
        for name in ("_price_table", "_price_trip_rows", "apply_price_table"):
            with self.subTest(name=name):
                self.assertEqual(definition(destination, "FUNCTION", name), definition(canonical, "FUNCTION", name))
        preview = XEM_TRUOC_BANG_GIA_MIGRATION.read_text(encoding="utf-8")
        with self.subTest(name="preview_price_table"):
            self.assertEqual(definition(preview, "FUNCTION", "preview_price_table"), definition(canonical, "FUNCTION", "preview_price_table"))
        stamp = DAU_DOC_MIGRATION.read_text(encoding="utf-8")
        with self.subTest(name="get_read_stamp"):
            self.assertEqual(definition(stamp, "FUNCTION", "get_read_stamp"), definition(canonical, "FUNCTION", "get_read_stamp"))
        with self.subTest(name="get_ledger_stamp", latest="vat-mot-chuyen"):   # hoàn tác trả đúng bản cot-cuoc-tau
            self.assertEqual(definition(mot_chuyen, "FUNCTION", "get_ledger_stamp"), definition(canonical, "FUNCTION", "get_ledger_stamp"))
            self.assertEqual(definition(bo_mot_chuyen, "FUNCTION", "get_ledger_stamp"),
                             definition(COT_CUOC_TAU_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", "get_ledger_stamp"))
            self.assertEqual(definition(COT_CUOC_TAU_ROLLBACK.read_text(encoding="utf-8"), "FUNCTION", "get_ledger_stamp"),
                             definition(DAU_THEO_SO_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", "get_ledger_stamp"))
        xoa_nhieu_dong = XOA_NHIEU_DONG_MIGRATION.read_text(encoding="utf-8")
        for name in ("delete_rows", "preview_delete_rows"):
            with self.subTest(name=name):
                self.assertEqual(definition(xoa_nhieu_dong, "FUNCTION", name), definition(canonical, "FUNCTION", name))
        with self.subTest(name="void_trip_fees"):
            self.assertEqual(definition(XOA_NHIEU_PHI_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", "void_trip_fees"),
                             definition(canonical, "FUNCTION", "void_trip_fees"))
        with self.subTest(name="edit_month_adjustment"):
            self.assertEqual(definition(SUA_DC_THANG_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", "edit_month_adjustment"),
                             definition(canonical, "FUNCTION", "edit_month_adjustment"))
        with self.subTest(name="get_month_end_totals"):
            self.assertEqual(definition(TONG_NO_THANG_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", "get_month_end_totals"),
                             definition(canonical, "FUNCTION", "get_month_end_totals"))
        with self.subTest(name="get_trip_month", latest="vat-tung-khoan"):
            self.assertNotEqual(definition(BAO_CAO_THANG_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", "get_trip_month"),
                                definition(canonical, "FUNCTION", "get_trip_month"))   # bản BAO-CAO-THANG-01 đã được thay
        tim_cont = TIM_CONT_MIGRATION.read_text(encoding="utf-8")
        with self.subTest(name="find_container"):
            self.assertEqual(definition(tim_cont, "FUNCTION", "find_container"), definition(canonical, "FUNCTION", "find_container"))
        with self.subTest(name="get_month_customers", latest="so-thang"):
            self.assertNotEqual(definition(SO_THANG_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", "get_month_customers"),
                                definition(canonical, "FUNCTION", "get_month_customers"))   # bản KHACH-THANG-02 đã bị gom nợ chuyến thay
        safety = LUOI_AN_TOAN_MIGRATION.read_text(encoding="utf-8")
        audit_sql = AUDIT_SQL_MIGRATION.read_text(encoding="utf-8")
        for name in ("paste_trips", "get_safety_net", "_trip_dup_reason", "_catalog_manifest"):
            with self.subTest(name=name, latest="audit-sql"):
                self.assertEqual(definition(audit_sql, "FUNCTION", name), definition(canonical, "FUNCTION", name))
        with self.subTest(name="schema_level", latest="vat-so-goc"):   # mỗi migration tăng mức: bản mới nhất thắng
            self.assertEqual(definition(VAT_SO_GOC_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", "schema_level"),
                             definition(canonical, "FUNCTION", "schema_level"))
        for name in ("_safety_events",):   # _safety_fingerprints: bản mới ở vat-so
            with self.subTest(name=name):
                self.assertEqual(definition(safety, "FUNCTION", name), definition(canonical, "FUNCTION", name))
        optional = NOI_DEN_TUY_CHON_MIGRATION.read_text(encoding="utf-8")
        for name in ("_lookup_price", "save_price_table"):
            with self.subTest(name=name):
                self.assertEqual(definition(optional, "FUNCTION", name), definition(canonical, "FUNCTION", name))
        chan_trung = CHAN_TRUNG_MIGRATION.read_text(encoding="utf-8")
        with self.subTest(name="_legacy_undated_match"):
            self.assertEqual(definition(chan_trung, "FUNCTION", "_legacy_undated_match"),
                             definition(canonical, "FUNCTION", "_legacy_undated_match"))
        container_index = CONTAINER_INDEX_MIGRATION.read_text(encoding="utf-8").replace("\r\n", "\n")
        # NGAY-THU-GOC-01 thay bản index-container; hoàn tác trả đúng bản đó.
        for path, expected in ((NGAY_THU_GOC_MIGRATION, canonical), (NGAY_THU_GOC_ROLLBACK, container_index)):
            self.assertEqual(definition(path.read_text(encoding="utf-8"), "FUNCTION", "list_legacy_trip_refs"),
                             definition(expected, "FUNCTION", "list_legacy_trip_refs"))
        indexes = re.findall(r"(?m)^CREATE INDEX IF NOT EXISTS .*_container_key .*;$", container_index)
        self.assertEqual(len(indexes), 2)
        for index in indexes:
            self.assertIn(index, canonical)
        khoa_chu = KHOA_CHU_MIGRATION.read_text(encoding="utf-8")
        chuan_hoa = CHUAN_HOA_CHU_MIGRATION.read_text(encoding="utf-8")
        audit = AUDIT_KIEN_TRUC_MIGRATION.read_text(encoding="utf-8")
        # THEO-BOOKING-01 (23/12/2026) thay resolve_sheet_conflict, v_trip_current; hoàn tác trả đúng bản liền trước của từng cái.
        theo, bo_theo = ((ROOT / f"cong-no-web-handoff/tools/migrations/2026-12-23-v7-theo-booking{tail}.sql").read_text(encoding="utf-8") for tail in ("", ".rollback"))
        self.assertEqual(definition(bo_theo, "FUNCTION", "resolve_sheet_conflict"), definition(chuan_hoa, "FUNCTION", "resolve_sheet_conflict"))
        self.assertEqual(definition(theo, "VIEW", "v_trip_current"), definition(SCHEMA.read_text(encoding="utf-8"), "VIEW", "v_trip_current"))
        # Bản 26/12/2026 (chuyến có tiền cũng sang tháng) thay resolve_sheet_conflict lần nữa; hoàn tác trả đúng bản 23/12.
        co_tien, bo_co_tien = ((ROOT / f"cong-no-web-handoff/tools/migrations/2026-12-26-v7-theo-booking-co-tien{tail}.sql").read_text(encoding="utf-8") for tail in ("", ".rollback"))
        self.assertEqual(definition(bo_co_tien, "FUNCTION", "resolve_sheet_conflict"), definition(theo, "FUNCTION", "resolve_sheet_conflict"))
        for name in ("edit_trip_info", "resolve_sheet_conflict"):
            with self.subTest(name=name):
                latest = saw if name == "edit_trip_info" else co_tien
                self.assertEqual(definition(latest, "FUNCTION", name), definition(canonical, "FUNCTION", name))
                if name == "edit_trip_info":   # hoàn tác so-da-thay trả đúng bản audit SQL
                    self.assertEqual(definition(bo_saw, "FUNCTION", name), definition(audit_sql, "FUNCTION", name))
                self.assertNotEqual(definition(khoa_chu, "FUNCTION", name), definition(canonical, "FUNCTION", name))   # bản KHOA-CHU-01 đã bị thay
        self.assertNotEqual(definition(chuan_hoa, "FUNCTION", "edit_trip_info"),
                            definition(canonical, "FUNCTION", "edit_trip_info"))   # bản KIEM-TAB-01 đã bị audit A12 thay
        self.assertNotEqual(definition(audit, "FUNCTION", "edit_trip_info"),
                            definition(canonical, "FUNCTION", "edit_trip_info"))   # bản A12 đã bị audit SQL (F8) thay
        # GHI-CHU-KHACH-01 (23/12/2026) thay record_mark, _mark_json (thêm ảnh); hoàn tác trả đúng bản trước của từng hàm.
        anh, bo_anh = ((ROOT / f"cong-no-web-handoff/tools/migrations/2026-12-23-v7-ghi-chu-khach-anh{tail}.sql").read_text(encoding="utf-8") for tail in ("", ".rollback"))
        zalo = (ROOT / "cong-no-web-handoff/tools/migrations/2026-11-01-v7-zalo-group.sql").read_text(encoding="utf-8")
        for name, before in (("record_mark", audit), ("_mark_json", zalo)):
            self.assertEqual(definition(anh, "FUNCTION", name), definition(canonical, "FUNCTION", name))
            self.assertEqual(definition(bo_anh, "FUNCTION", name), definition(before, "FUNCTION", name))
        overload = r"(?ms)^CREATE OR REPLACE FUNCTION sokhach\._change_legacy\([^)]*p_fee_event bigint(?:,p_saw jsonb DEFAULT NULL)?\).*?\$\$;"
        # so-da-thay thay bản CUOC-TAU-TRA-HO-01, bản đó thay bản NGAY-THU-GOC-01, rồi audit SQL; mỗi lượt hoàn tác trả đúng bản liền trước.
        ngay_thu, tra_ngay_thu = (path.read_text(encoding="utf-8") for path in (NGAY_THU_GOC_MIGRATION, NGAY_THU_GOC_ROLLBACK))
        for source, expected in ((saw, canonical), (bo_saw, tra_ho), (bo_tra_ho, ngay_thu), (tra_ngay_thu, audit_sql)):
            self.assertEqual(re.search(overload, source).group().replace("\r\n", "\n"),
                             re.search(overload, expected).group().replace("\r\n", "\n"))
        can_du = CAN_DU_MIGRATION.read_text(encoding="utf-8")
        for kind, name in (("FUNCTION", "record_receipt"), ("FUNCTION", "get_receivables_detail"),
                           ("VIEW", "v_outstanding_month")):
            with self.subTest(name=name):
                self.assertEqual(definition(can_du, kind, name), definition(canonical, kind, name))
        ledger_events = LEDGER_EVENTS_MIGRATION.read_text(encoding="utf-8")
        schema_copy = SCHEMA.read_text(encoding="utf-8")
        jit_off = " SET jit = off AS $$"
        for name in ("_ledger_events", "get_ledger", "get_ledger_events"):
            with self.subTest(name=name):
                expected = definition(canonical, "FUNCTION", name)
                self.assertEqual(definition(schema_copy, "FUNCTION", name), expected)
                if name in ("_ledger_events", "get_ledger"):   # audit SQL F4: bản mới nhất ở so-gon, get_ledger giữ SET jit = off
                    latest = SO_GON_MIGRATION
                    if name == "get_ledger":   # SK-C1, gom nợ chuyến, VAT-SO-01, VAT-SO-02, SO-DOC-NHANH, COT-CUOC-TAU-01, BO-KHOA-THANG-01, NGAY-THU-GOC-01, CUOC-TAU-TRA-HO-01, VAT-SO-03 rồi VAT-MOT-CHUYEN-01
                        self.assertEqual(expected.count(jit_off), 1)
                        latest = VAT_MOT_CHUYEN_MIGRATION
                        self.assertEqual(definition(bo_tra_ho, "FUNCTION", name), definition(ngay_thu, "FUNCTION", name))
                        self.assertEqual(definition(NGAY_THU_GOC_ROLLBACK.read_text(encoding="utf-8"), "FUNCTION", name),
                                         definition(NGUOI_QUA_KHOA_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", name))
                        self.assertEqual(definition(NGUOI_QUA_KHOA_ROLLBACK.read_text(encoding="utf-8"), "FUNCTION", name),
                                         definition(COT_CUOC_TAU_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", name))
                        self.assertEqual(definition(COT_CUOC_TAU_ROLLBACK.read_text(encoding="utf-8"), "FUNCTION", name),
                                         definition(SO_DOC_NHANH_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", name))
                        # Hoàn tác trả đúng bản vat-so-goc.
                        self.assertEqual(definition(SO_DOC_NHANH_ROLLBACK.read_text(encoding="utf-8"), "FUNCTION", name),
                                         definition(VAT_SO_GOC_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", name))
                    self.assertEqual(definition(latest.read_text(encoding="utf-8"), "FUNCTION", name), expected)
                    continue
                self.assertEqual(definition(ledger_events, "FUNCTION", name), expected)
        with self.subTest(name="get_ledger jit off"):
            self.assertEqual(statements(LEDGER_JIT_MIGRATION), jit_off_migration("get_ledger(bigint)"))
        with self.subTest(name="get_dashboard_debt"):   # KHACH-MOI-01: migration mới nhất mang cả SET jit = off
            expected = definition(canonical, "FUNCTION", "get_dashboard_debt")
            self.assertEqual(expected.count(jit_off), 1)
            self.assertEqual(definition(khoan, "FUNCTION", "get_dashboard_debt"), expected)
            self.assertEqual(definition(tra_ngay_thu, "FUNCTION", "get_dashboard_debt"),   # hoàn tác trả bản vat-so-goc
                             definition(VAT_SO_GOC_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", "get_dashboard_debt"))
        with self.subTest(name="get_dashboard_debt jit off"):
            self.assertEqual(statements(DASHBOARD_DEBT_JIT_MIGRATION), jit_off_migration("get_dashboard_debt()"))
        with self.subTest(name="get_ledger rollback"):
            self.assertEqual(definition(LEDGER_EVENTS_ROLLBACK.read_text(encoding="utf-8"), "FUNCTION", "get_ledger"),
                             definition(LEDGER_MIGRATION.read_text(encoding="utf-8"), "FUNCTION", "get_ledger"))
        schema = SCHEMA.read_text(encoding="utf-8")
        for name in ("fee_type", "book_fee_column", "trip_fee_line", "fee_type_audit"):
            with self.subTest(table=name):
                pattern = rf"(?ms)^CREATE TABLE IF NOT EXISTS sokhach\.{name}\b.*?;"
                created = re.search(pattern, migration).group().replace("\r\n", "\n")
                for before, after in LATER_TABLE_CHANGES.get(name, []):
                    self.assertIn(before, created)
                    created = created.replace(before, after)
                self.assertEqual(created, re.search(pattern, schema).group().replace("\r\n", "\n"))
        later_ddl = COT_MAC_DINH_MIGRATION.read_text(encoding="utf-8")
        for statement in ("ADD CONSTRAINT book_fee_column_position_check CHECK(position>0);",
                          "ADD COLUMN IF NOT EXISTS default_position integer UNIQUE CHECK(default_position>0);"):
            with self.subTest(later=statement):
                self.assertIn(statement, later_ddl)
        for pattern in (r"(?ms)^CREATE INDEX IF NOT EXISTS trip_fee_line_.*?;",
                        r"(?ms)^INSERT INTO sokhach\.fee_type\(name,kind,sign,system_key,sort\).*?;",
                        r"(?m)^DO \$\$ BEGIN ALTER TABLE sokhach\.trip_fee_line ADD CONSTRAINT fee_line_.*?END \$\$;"):
            for statement in re.findall(pattern, migration):
                with self.subTest(statement=statement.splitlines()[0]):
                    self.assertIn(statement.replace("\r\n", "\n"), schema.replace("\r\n", "\n"))
        for trigger in ("trip_fee_cache_check", "trip_price_cache_check", "fee_line_guard"):
            blocks = re.findall(r"(?ms)^DO \$\$ BEGIN IF NOT EXISTS\(SELECT 1 FROM pg_trigger.*?END \$\$;", migration)
            block = next(s for s in blocks if f"tgname='{trigger}'" in s)
            with self.subTest(trigger=trigger):
                self.assertIn(block.replace("\r\n", "\n"), canonical.replace("\r\n", "\n"))

    def test_pr_b_all_function_copies_match(self):
        canonical = FUNCTIONS.read_text(encoding="utf-8")
        schema = SCHEMA.read_text(encoding="utf-8")
        pattern = r"(?ms)^CREATE OR REPLACE FUNCTION sokhach\.(\w+)\(.*?\$\$;"
        later = LEDGER_MIGRATION.read_text(encoding="utf-8")
        replaced = {m.group(1) for m in re.finditer(pattern, later)}
        self.assertEqual(replaced, {"_change_trip_fees", "get_ledger"})
        # CUOC-TAU-TRA-HO-01 (sau NGAY-THU-GOC-01) thay _change_legacy bản 8 tham số, get_ledger và ba hàm miễn VAT, khóa tên: cả năm phải
        # có ở cả file chuẩn lẫn schema-draft, trừ hàm schema-draft không chép; lệnh tạo loại và đổi bảng cũng vậy.
        tra_ho_sql = CUOC_TAU_TRA_HO_MIGRATION.read_text(encoding="utf-8")
        tra_ho = {m.group(1): m.group() for m in re.finditer(pattern, tra_ho_sql)}
        self.assertEqual(list(tra_ho), ["_vat_exempt", "_vat_exempt_legacy", "_change_fee_type", "_change_legacy", "get_ledger"])
        khoa_chu = [tra_ho["_change_legacy"]]
        for statement in re.findall(r"(?ms)^(?:INSERT INTO sokhach\.fee_type|ALTER TABLE sokhach\.trip_domestic_rev|CREATE INDEX).*?;$", tra_ho_sql):
            with self.subTest(statement=statement.splitlines()[0]):
                self.assertIn(statement, schema)
        blocks = [m.group() for m in re.finditer(pattern, PR_B_MIGRATION.read_text(encoding="utf-8"))
                  if m.group(1) not in replaced | {"delete_trip"}   # delete_trip: bản mới ở gom-no-chuyen
                  and not (m.group(1) == "_change_legacy" and "p_fee_event bigint)" in m.group())]
        cot = [m.group() for m in re.finditer(pattern, COT_MAC_DINH_MIGRATION.read_text(encoding="utf-8"))]
        self.assertEqual([re.match(pattern, m).group(1) for m in cot], ["set_book_fee_columns", "create_book_from_sheet"])
        chung = [m.group() for m in re.finditer(pattern, COT_CHUNG_MIGRATION.read_text(encoding="utf-8"))]
        self.assertEqual([re.match(pattern, m).group(1) for m in chung],
                         ["_fee_columns", "_change_fee_type", "set_fee_columns", "get_fee_type_overview"])
        # COT-PHU-PHI-03 thay cả bốn hàm của COT-PHU-PHI-02 và trả lại set_book_fee_columns (cột riêng của sổ).
        rieng = [m.group() for m in re.finditer(pattern, COT_RIENG_MIGRATION.read_text(encoding="utf-8"))]
        self.assertEqual([re.match(pattern, m).group(1) for m in rieng],
                         ["_fee_columns", "_change_fee_type", "set_fee_columns", "set_book_fee_columns", "get_fee_type_overview"])
        replaced_later = {"set_book_fee_columns", "_fee_columns", "_change_fee_type"}
        blocks = [b for b in blocks if re.match(pattern, b).group(1) not in replaced_later]
        # SOAT-TIEN-02 thay _change_fee_type của COT-PHU-PHI-03, rồi CUOC-TAU-TRA-HO-01 thay bản đó.
        khoa_ten = [m.group() for m in re.finditer(pattern, KHOA_TEN_BAO_HIEM_MIGRATION.read_text(encoding="utf-8"))]
        self.assertEqual([re.match(pattern, m).group(1) for m in khoa_ten], ["_change_fee_type"])
        for text in (canonical, schema):
            self.assertNotIn(rieng[1], text)
            self.assertNotIn(khoa_ten[0], text)
        # COT-CUOC-TAU-01 thay ba hàm cột phí của COT-PHU-PHI-03 (nhận loại Cước tàu); hoàn tác trả đúng bản COT-PHU-PHI-03.
        cuoc_tau = [m.group() for m in re.finditer(pattern, COT_CUOC_TAU_MIGRATION.read_text(encoding="utf-8"))]
        names = [re.match(pattern, m).group(1) for m in cuoc_tau]
        self.assertEqual(names, ["_fee_columns", "set_book_fee_columns", "get_fee_type_overview", "set_trip_domestic", "get_ledger",
                                 "get_ledger_stamp"])
        rollback = COT_CUOC_TAU_ROLLBACK.read_text(encoding="utf-8")
        for block in (b for b in rieng if re.match(pattern, b).group(1) in names):
            self.assertIn(block, rollback)
            self.assertNotIn(block, canonical)
        self.assertNotIn(cuoc_tau[3], canonical)   # set_trip_domestic: so-da-thay thay bằng bản nhận saw (kiểm ở dưới)
        self.assertNotIn(cuoc_tau[5], canonical)   # get_ledger_stamp: VAT-MOT-CHUYEN-01 thay
        cuoc_tau_sql = COT_CUOC_TAU_MIGRATION.read_text(encoding="utf-8")
        for created in (re.search(r"(?ms)^CREATE TABLE IF NOT EXISTS sokhach\.trip_domestic_rev\(.*?_immutable_change\(\);$", cuoc_tau_sql),
                        re.search(r"(?ms)^INSERT INTO sokhach\.fee_type.*?;$", cuoc_tau_sql)):
            self.assertIn(created.group(), schema)
        rieng = [b for b in rieng if re.match(pattern, b).group(1) not in ("_change_fee_type", *names)] + cuoc_tau[:3]
        # VAT-SO-03 thay get_ledger của CUOC-TAU-TRA-HO-01; phần bảng customer_vat phải có ở schema-draft.
        khoan_sql = VAT_TUNG_KHOAN_MIGRATION.read_text(encoding="utf-8")
        khoan = {m.group(1): m.group() for m in re.finditer(pattern, khoan_sql)}
        for statement in re.findall(r"(?m)^ALTER TABLE sokhach\.customer_vat ADD .*;$", khoan_sql):
            with self.subTest(statement=statement[:80]):
                self.assertIn(statement, schema)
        mot_chuyen = {m.group(1): m.group() for m in re.finditer(pattern, VAT_MOT_CHUYEN_MIGRATION.read_text(encoding="utf-8"))}
        for block in (mot_chuyen["get_ledger"], khoan["get_ledger"]):   # VAT-MOT-CHUYEN-01 thay get_ledger của VAT-SO-03
            self.assertEqual(block in canonical, block is mot_chuyen["get_ledger"])
        rieng += [mot_chuyen["get_ledger"], tra_ho["_change_fee_type"]]
        # GIU-GHI-CHU-PHI-01 chỉ thay _change_trip_fees; hoàn tác trả đúng bản PR-B P2.
        giu_ghi_chu = [m.group() for m in re.finditer(pattern, GIU_GHI_CHU_PHI_MIGRATION.read_text(encoding="utf-8"))]
        truoc = [m.group() for m in re.finditer(pattern, later) if m.group(1) == "_change_trip_fees"]
        self.assertEqual([re.match(pattern, m).group(1) for m in giu_ghi_chu], ["_change_trip_fees"])
        self.assertEqual([m.group() for m in re.finditer(pattern, GIU_GHI_CHU_PHI_ROLLBACK.read_text(encoding="utf-8"))], truoc)
        self.assertNotIn(truoc[0], canonical)
        # so-da-thay thay bốn hàm phụ phí, set_trip_domestic, _change_trip_fees và _change_legacy (bản có p_fee_event) bằng bản nhận saw.
        saw = {m.group(1): m.group() for m in re.finditer(pattern, SO_DA_THAY_MIGRATION.read_text(encoding="utf-8"))}
        blocks = [saw[name] if (name := re.match(pattern, b).group(1)) in ("add_trip_fees", "set_trip_fee_type", "replace_trip_fee",
                                                                           "void_trip_fee")
                  else b for b in blocks]
        self.assertIn(saw["set_trip_domestic"], canonical)   # chỉ có ở file hàm, không chép sang schema-draft
        giu_ghi_chu, khoa_chu = [saw["_change_trip_fees"]], [saw["_change_legacy"]]
        blocks += giu_ghi_chu + khoa_chu + rieng
        with self.subTest(signature="create_book_from_sheet"):
            self.assertIn(cot[1], canonical)
        for text in (canonical, schema):   # bản COT-PHU-PHI-02 không còn là bản chuẩn
            for block in chung:
                self.assertNotIn(block, text)
        self.assertGreaterEqual(len(blocks), 18)
        for block in blocks:
            with self.subTest(signature=block.split(" RETURNS")[0]):
                self.assertIn(block, canonical)
                self.assertIn(block, schema)

    def test_sua_phieu_matches_canonical(self):
        # SUA-PHIEU-01: ba hàm trong migration đúng bản đang dùng; guard nằm ở schema-draft, hai hàm kia ở file hàm.
        canonical, schema = FUNCTIONS.read_text(encoding="utf-8"), SCHEMA.read_text(encoding="utf-8")
        up, down = (SUA_PHIEU_MIGRATION.with_name(SUA_PHIEU_MIGRATION.name.replace(".sql", tail)).read_text(encoding="utf-8")
                    for tail in (".sql", ".rollback.sql"))
        for name, source in (("edit_receipt_meta", canonical), ("get_dashboard", canonical), ("guard_receipt_change", schema)):
            with self.subTest(function=name):
                self.assertEqual(definition(up, "FUNCTION", name), definition(source, "FUNCTION", name))
                self.assertNotEqual(definition(down, "FUNCTION", name), definition(source, "FUNCTION", name))
        comment = next(line for line in up.splitlines() if line.startswith("COMMENT ON COLUMN sokhach.receipt.amount_vnd"))
        self.assertIn(comment, schema)

    def test_matrix_drawer_matches_canonical(self):
        migration = CAN_DU_MIGRATION.read_text(encoding="utf-8")
        self.assertEqual(definition(migration, "FUNCTION", "get_receivables_detail"),
                         definition(FUNCTIONS.read_text(encoding="utf-8"), "FUNCTION", "get_receivables_detail"))


if __name__ == "__main__":
    unittest.main()
