#!/usr/bin/env python3
"""V7 contract checks in one disposable PostgreSQL container with fake rows."""

# Cases live in test_pg_v7_backend_<group>.py; disposable PostgreSQL setup in pg_v7_harness.py.

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import time
import uuid
from pathlib import Path

from pg_v7_harness import (
    CHAN_TRUNG_MIGRATION,
    DATABASE,
    FUNCTIONS,
    IMAGE,
    KHOA_CHU_MIGRATION,
    LABEL_RUN,
    LABEL_TEST,
    LABEL_VALUE,
    LOCKED_TRIP_MIGRATION,
    MATRIX_MIGRATION,
    MH_MIGRATION,
    NHAP_MIGRATION,
    REVIEW_MIGRATION,
    ROOT,
    SCHEMA,
    SHEET_MIGRATION,
    SO_DA_THAY_MIGRATION,
    SO_DA_THAY_ROLLBACK,
    SYNC_MIGRATION,
    THEO_BOOKING_TIEN_MIGRATION,
    THEO_BOOKING_TIEN_ROLLBACK,
    VAT_MOT_CHUYEN_MIGRATION,
    VAT_MOT_CHUYEN_ROLLBACK,
    VAT_TUNG_KHOAN_MIGRATION,
    VAT_TUNG_KHOAN_ROLLBACK,
    ZALO_GROUP_MIGRATION,
    HarnessError,
    Pg,
    PsqlSession,
    actor_sql,
    allocations,
    assert_allocations,
    call,
    case,
    import_book,
    inspect_owned,
    inspect_volume,
    lit,
    months,
    new_book,
    reject_call,
    require,
    run,
    seed,
    trip_json,
    version,
)
from test_pg_v7_backend_activity import check_activity
from test_pg_v7_backend_anh_giay_nho import check_anh_giay_nho
from test_pg_v7_backend_audit_kien_truc import check_audit_kien_truc
from test_pg_v7_backend_audit_sql import check_audit_sql
from test_pg_v7_backend_bang_thu import check_bang_thu
from test_pg_v7_backend_bao_cao_thang import check_bao_cao_thang_gia
from test_pg_v7_backend_bo_khoa_thang import check_bo_khoa_thang
from test_pg_v7_backend_can_du import check_can_du
from test_pg_v7_backend_cash_review import check_cash_review
from test_pg_v7_backend_chan_trung import check_chan_trung
from test_pg_v7_backend_cuoc_tau import check_cuoc_tau, check_cuoc_tau_tra_ho
from test_pg_v7_backend_dashboard_debt import check_dashboard_debt
from test_pg_v7_backend_doc_nhat_quan import check_doc_nhat_quan
from test_pg_v7_backend_doi_no import check_doi_no
from test_pg_v7_backend_dump_restore import check_dump_restore
from test_pg_v7_backend_fee_commands import check_fee_catalog, check_fee_commands
from test_pg_v7_backend_ghi_chu import check_ghi_chu
from test_pg_v7_backend_jit_off import (
    check_dashboard_debt_jit_off,
    check_ledger_jit_off,
)
from test_pg_v7_backend_khach_web import check_khach_web
from test_pg_v7_backend_khoa_chu import check_khoa_chu
from test_pg_v7_backend_kiem_tab import check_kiem_tab
from test_pg_v7_backend_ledger_events import check_ledger_events
from test_pg_v7_backend_locks import (
    check_csm_locks,
    check_csm_migration,
    check_locks,
)
from test_pg_v7_backend_migrate import check_tool as check_migrate_tool
from test_pg_v7_backend_ngay_thu_goc import check_ngay_thu_goc
from test_pg_v7_backend_offset import (
    check_ct_01,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_02,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_03,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_04,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_05,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_06,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_07,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_08,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_09,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_10,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_11,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_12,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_13,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_14,  # noqa: F401  (CHECKS.update looks it up in globals())
    check_ct_15,  # noqa: F401  (CHECKS.update looks it up in globals())
)
from test_pg_v7_backend_opening import (
    check_cutover_gate,
    check_dashboard,
    check_golden,
    check_import_behavior,
    check_model,
    check_model_edges,
    check_monthly_identity,
    check_opening_fifo,
    check_opening_import,
)
from test_pg_v7_backend_price import check_price_table
from test_pg_v7_backend_ps_fee import check_ps_fee, check_ps_fee_vat_row
from test_pg_v7_backend_ra_ghi_tien import check_ra_ghi_tien
from test_pg_v7_backend_read_stamp import check_ledger_stamp, check_read_stamp
from test_pg_v7_backend_receipt_images import check_receipt_images
from test_pg_v7_backend_receipts import (
    check_atomic,
    check_concurrent,
    check_csm_reference,
    check_da_thu,
    check_delete_month_adjustment,
    check_edit_month_adjustment,
    check_future_receipt,
    check_idempotency,
    check_invariant_rejections,
    check_negative_receipt,
    check_pid_order,
    check_snapshots,
    check_sua_phieu,
    check_sua_phieu_hom_nay,
    check_void,
    check_void_get,
)
from test_pg_v7_backend_schema import (
    check_actor,
    check_events,
    check_evidence,
    check_fee,
    check_gate_view,
    check_immutable,
    check_import_guard,
    check_legacy,
    check_negative,
    check_numbers,
    check_roles,
)
from test_pg_v7_backend_sheet_fee import (
    check_fee_intent_after_price,
    check_ledger_fee,
    check_sheet_cross_customer,
)
from test_pg_v7_backend_sheet_keep import check_sheet_keep
from test_pg_v7_backend_so_da_thay import check_so_da_thay
from test_pg_v7_backend_so_da_thay_hai_may import check_so_da_thay_hai_may
from test_pg_v7_backend_tao_so import check_tao_so
from test_pg_v7_backend_thang_hien_tai import check_thang_hien_tai
from test_pg_v7_backend_theo_booking import check_theo_booking
from test_pg_v7_backend_tim_cont import check_tim_cont
from test_pg_v7_backend_tong_no_thang import check_tong_no_thang
from test_pg_v7_backend_trips import (
    check_adjustment_source,
    check_dedup,
    check_field_adjustment,
    check_input,
    check_nhap_sheet,
    check_shipper_write_sync,
    check_trip_review,
)
from test_pg_v7_backend_vat import (
    check_vat,
    check_vat_so_goc,
    check_vat_so_goc_migration,
    check_vat_tung_khoan,
    check_vat_tung_khoan_migration,
)
from test_pg_v7_backend_vat_mot_chuyen import (
    check_vat_mot_chuyen,
    check_vat_mot_chuyen_migration,
)
from test_pg_v7_backend_xoa_dong import check_delete_rows
from test_pg_v7_backend_xoa_phi import check_void_trip_fees
from test_pg_v7_backend_zalo_group import check_zalo_group

# Other V7 tools import these from here.
__all__ = ['DATABASE', 'FUNCTIONS', 'IMAGE', 'LABEL_RUN', 'LABEL_TEST', 'LABEL_VALUE', 'ROOT', 'SCHEMA', 'SHEET_MIGRATION', 'HarnessError', 'Pg', 'PsqlSession', 'actor_sql', 'allocations', 'assert_allocations', 'call', 'case', 'import_book', 'inspect_owned', 'inspect_volume', 'lit', 'months', 'new_book', 'reject_call', 'require', 'run', 'trip_json', 'version']


# IDs retain section 7 numbering; suffixes split schema checks from missing commands.
CASES = [
    case("DASH.01", "BEHAVIOR", "Dashboard returns stable empty contract", check="dashboard", functions=("get_dashboard",)),
    # Ngay sau DASH.01, trước case trips tạo sổ giả MAX_BIGINT làm get_dashboard tràn số khi cộng tổng.
    case("DASH.03", "BEHAVIOR", "Debt overview: due tiers, risk, last receipt/trip, month flow equals get_ledger",
         check="dashboard_debt", functions=("get_dashboard_debt",)),
    case("SUA-PHIEU.02", "BEHAVIOR", "Received today follows an edited receipt amount", check="sua_phieu_hom_nay",
         functions=("get_dashboard", "edit_receipt_meta")),
    case("CSM.01", "BEHAVIOR", "Optional reference, edit, duplicate warning and idempotency", check="csm_reference", functions=("record_receipt", "edit_receipt_meta")),
    case("CSM.02", "BEHAVIOR", "Every month lock command has one atomic audit event", check="csm_locks", functions=("set_month_lock", "get_ledger")),
    case("CSM.03", "BEHAVIOR", "Atomic CSM migration preserves old rows and retries", check="csm_migration", functions=("record_receipt", "set_month_lock")),
    case("7.24", "BEHAVIOR", "M2-11 duplicate quarantine and money guards", check="dedup", functions=("paste_trips",)),
    case("7.25", "BEHAVIOR", "NEWTRIP-01 review: confirm/reject pending trip with reason", check="trip_review",
         functions=("review_trip", "get_ledger", "paste_trips")),
    case("7.01", "BEHAVIOR", "Import 11 opening months and historical PH-101", check="opening_import", functions=("get_ledger", "import_cutover")),
    case("7.02", "BEHAVIOR", "JS model operation parity and monthly tuples", check="model", functions=("paste_trips", "record_receipt", "reallocate")),
    case("7.02b", "BEHAVIOR", "Advance, price edit, paste after receipt, missing price, adjustment after void", check="model_edges", functions=("paste_trips", "edit_trip_price", "adjust_month", "void_receipt")),
    case("7.sheet", "BEHAVIOR", "Sheet cross-customer duplicate and NULL price", check="sheet_cross_customer", functions=("paste_trips", "list_sheet_trip_refs")),
    case("7.03", "BEHAVIOR", "Atomic failure after allocation write", check="atomic", functions=("record_receipt",)),
    case("7.03b", "BEHAVIOR", "Reject allocation, advance and event invariant corruption", check="invariant_rejections", functions=("record_receipt", "_check_allocations")),
    case("7.04", "BEHAVIOR", "Idempotency before stale version", check="idempotency", functions=("record_receipt",)),
    case("7.05", "BEHAVIOR", "Concurrent receipts and stale version", check="concurrent", functions=("record_receipt",)),
    case("7.05b", "BEHAVIOR", "Same-date mixed-case pid uses JS/C order", check="pid_order", functions=("reallocate",)),
    case("7.06", "SCHEMA", "Immutable money rows and role DML denial", check="immutable"),
    case("7.07", "BEHAVIOR", "Void every original line, snapshots, rollback", check="void", functions=("void_receipt",)),
    case("7.08", "BEHAVIOR", "VN month lock after customer lock", check="locks", functions=("set_month_lock", "edit_trip_price", "paste_trips")),
    case("7.09a", "SCHEMA", "App and reader DB role boundaries", check="roles"),
    case("7.09b", "BEHAVIOR", "Actor, hostile search_path, allowed EXECUTE", check="actor", functions=("get_ledger", "record_receipt")),
    case("7.09c", "BEHAVIOR", "Trial actor comes from session; no per-person ACL", check="actor", functions=("get_ledger",)),
    case("7.10a", "SCHEMA", "Bigint, NULL and integer constraints", check="numbers"),
    case("7.10b", "BEHAVIOR", "Reject -0 and oversized user input", check="input", functions=("paste_trips",)),
    case("7.11a", "SCHEMA", "Draft/one-sided active view gate, monthly buckets", check="gate_view"),
    case("7.11b", "BEHAVIOR", "FIFO monthly gate and nonzero opening anchor", check="cutover_gate", functions=("import_cutover", "verify_cutover_customer", "verify_cutover", "activate_cutover", "activate_cutover_customer")),
    case("7.11c", "SKIPPED_OPEN", "Complete source population evidence", open_reason="frozen source row and customer completeness cannot be proven by submitted aggregates and hashes"),
    case("7.12", "BEHAVIOR", "FIFO through opening and adjustment", check="opening_fifo", functions=("record_receipt", "adjust_month", "reallocate")),
    case("7.13", "SCHEMA", "Legacy rows excluded and immutable", check="legacy"),
    case("7.14a", "SCHEMA", "Import-once indexes and customer uniqueness", check="import_guard"),
    case("7.14b", "BEHAVIOR", "Retry import, totals, NO_BASELINE, concurrent import/verify", check="import_behavior", functions=("import_cutover", "verify_cutover_customer")),
    case("7.15a", "SCHEMA", "Negative opening remains signed in active view", check="negative"),
    case("7.15b", "BEHAVIOR", "Receipt lines skip negative bucket, months net its credit (CAN-DU-01); void preserves other receipts", check="negative_receipt", functions=("record_receipt", "void_receipt")),
    case("7.15c", "SKIPPED_OPEN", "Cross-ledger negative transfer and refund", open_reason="cross-ledger transfer and refund policy remain open"),
    case("7.16a", "SCHEMA", "Event snapshot and same-customer FK checks", check="events"),
    case("7.16b", "BEHAVIOR", "Reallocation snapshots and rollback of seven commands", check="snapshots", functions=("record_receipt", "edit_receipt_meta", "void_receipt", "adjust_trip", "adjust_month", "edit_trip_price", "paste_trips")),
    case("7.17", "SCHEMA", "Evidence freeze by trigger and concurrent direct DML", check="evidence"),
    case("7.18a", "SCHEMA", "NULL fee storage and three SQL view amount cases", check="fee"),
    case("7.18b", "BEHAVIOR", "get_ledger missing-price flag and JS tripAmount parity", check="ledger_fee", functions=("get_ledger",)),
    case("7.xx", "BEHAVIOR", "Golden anonymous V7 fixture", check="golden", functions=("get_ledger",)),
    case("7.19", "BEHAVIOR", "Monthly identity includes active signed opening and adjustments", check="monthly_identity", functions=("get_ledger",)),
    case("7.20", "BEHAVIOR", "Locked field edits use current price; NULL fee; legacy amount; retry", check="field_adjustment", functions=("adjust_trip",)),
    case("7.21", "BEHAVIOR", "VN receipt today accepted; tomorrow rejected without version change", check="future_receipt", functions=("record_receipt", "edit_receipt_meta")),
    case("7.22", "BEHAVIOR", "Void GET identifies only allocations current at void time", check="void_get", functions=("get_ledger", "void_receipt", "reallocate")),
    case("7.23", "BEHAVIOR", "Typed adjustment values survive audit tampering and latest price revision", check="adjustment_source", functions=("adjust_trip",)),
    case("7.26", "BEHAVIOR", "Shipper survives paste, review and edits in the ledger reader", check="shipper_write_sync", functions=("paste_trips", "edit_trip_info", "review_trip")),
    case("7.27", "BEHAVIOR", "Typed fee intent lands on the effective fee after a price revision", check="fee_intent_after_price", functions=("adjust_trip", "edit_trip_price")),
    case("PRB.01", "BEHAVIOR", "PR-B fee commands atomic batch, signs, locks, legacy delta and cache", check="fee_commands", functions=("add_trip_fees", "set_trip_fee_type", "replace_trip_fee", "void_trip_fee")),
    case("PRB.02", "BEHAVIOR", "PR-B catalog audit, columns, idempotency and grants", check="fee_catalog", functions=("add_fee_type", "rename_fee_type", "set_fee_type_kind", "set_fee_type_active", "set_fee_columns", "set_book_fee_columns", "get_fee_types", "get_fee_type_overview")),
    case("BANG-GIA.01", "BEHAVIOR", "Price table by effective date: lookup, save guards, batch apply, source, migration",
         check="price_table", functions=("save_price_table", "preview_price_table", "apply_price_table", "get_price_table", "get_price_status")),
    case("DA-THU.01", "BEHAVIOR", "Month totals like the Sheet: received by receipt date, cumulative not rewritten", check="da_thu",
         functions=("get_ledger", "record_receipt", "void_receipt")),
]


# CT-2SO acceptance map. Detailed Docker scenarios stay isolated from legacy fixture cases.
for _n, _title in [
    (1, "pair write preserves total and audit"), (2, "source credit overflow"),
    (3, "pair write rollback"), (4, "same source contention"),
    (5, "cross pair lock ordering"), (6, "pair idempotency"),
    (7, "void from either side"), (8, "date edit both sides"),
    (9, "paired method immutable"), (10, "outside ledger remains single receipt"),
    (11, "source list filters and A-Z order"), (12, "Vietnam future date"),
    (13, "legacy CẤN TRỪ remains unlinked"), (14, "per-book PH sequence"),
    (15, "target overpayment becomes advance"),
]:
    CASES.append(case(f"CT-2SO.{_n:02d}", "BEHAVIOR", _title, check=f"ct_{_n:02d}",
                      functions=("record_offset", "void_offset", "edit_offset_date",
                                 "list_offset_sources")))


CASES.append(case("CHUNG-TU.01", "BEHAVIOR", "Receipt images: attach, warn, remove with reason, void keeps, money unchanged",
                  check="receipt_images", functions=("attach_receipt_image", "remove_receipt_image", "list_receipt_images",
                                                     "get_receipt_image", "find_receipt_image")))
CASES.append(case("NHAP-SHEET.01", "BEHAVIOR", "Append-only edits, deletion, exact legacy examples, moved debt and FIFO",
                  check="nhap_sheet", functions=("edit_trip_info", "delete_trip", "edit_legacy_trip", "delete_legacy_trip")))
# Chạy sau CHUNG-TU.01: case đó chạy lại migration chứng từ, ràng buộc event cũ không nhận event adjust_month_delete đã ghi.
CASES.append(case("XOA-DC-THANG.01", "BEHAVIOR", "Delete month adjustment: reversal pair hidden, FIFO restored, audit, locked month",
                  check="delete_month_adjustment", functions=("delete_month_adjustment", "adjust_month", "get_ledger")))
CASES.append(case("SUA-DC-THANG.01", "BEHAVIOR", "Edit month adjustment: add new then reverse old in one command, FIFO, audit, "
                  "same-key retry, no-op/zero/stale/locked rejected without writes, month with only that adjustment",
                  check="edit_month_adjustment", functions=("edit_month_adjustment", "adjust_month", "delete_month_adjustment", "get_ledger")))
CASES.append(case("SUA-PHIEU.01", "BEHAVIOR", "Edit a saved receipt, amount included: same number, split again oldest debt first, one audit row "
                  "old/new, image kept, same-key retry; no-op/zero/stale/voided/offset rejected without writes; guard blocks any other path",
                  check="sua_phieu", functions=("edit_receipt_meta", "reallocate")))
CASES.append(case("NUT-XOA-DONG.02", "BEHAVIOR", "Delete many rows in one command: all or nothing, sub-command audit, same-key retry; "
                  "preview equals the real delete and leaves no version, event, key or allocation; stale, locked, void preview",
                  check="delete_rows", functions=("delete_rows", "preview_delete_rows", "delete_trip", "delete_legacy_trip",
                                                  "delete_month_adjustment", "void_receipt", "get_ledger")))
# Chạy cuối: migration PS là bản mới nhất dựng lại ràng buộc event, gồm cả adjust_month_delete lẫn rewrite_trip_fees.
CASES.append(case("PS-FEE.01", "BEHAVIOR", "PS fee split keeps totals, legacy TOTAL, no reallocation; stale lines and locks rejected",
                  check="ps_fee", functions=("rewrite_trip_fees",)))
# Rà đường ghi tiền 29/10/2026: chạy cuối, migration của nó là bản mới nhất của paste_trips/record_receipt/apply_price_table.
CASES.append(case("RA-GHI-TIEN.01", "BEHAVIOR", "Audit 29/10: future paste date, receipt FIFO by date, typed price kept, Sheet functions canonical",
                  check="ra_ghi_tien", functions=("paste_trips", "record_receipt", "apply_price_table",
                                                  "list_sheet_trip_refs", "resolve_sheet_conflict")))
# CAN-DU-01 30/10/2026: chạy sau RA-GHI-TIEN.01, migration của nó là bản mới nhất của record_receipt.
CASES.append(case("NHAC-NO.01", "BEHAVIOR", "Reminder log: record 'đã nhắc' per customer/source/day, dedupe, group by customer, no version bump",
                   check="doi_no", functions=("record_reminder", "get_reminders")))
CASES.append(case("CAN-DU.01", "BEHAVIOR", "Credit of negative months applied to oldest debt; totals and receipt lines unchanged",
                  check="can_du", functions=("record_receipt", "get_receivables_detail")))
# Chặn trùng hàng chờ 1/11/2026: chạy sau RA-GHI-TIEN.01, migration của nó là bản mới nhất của paste_trips.
CASES.append(case("CHAN-TRUNG.01", "BEHAVIOR", "Undated original-book row holds a same-month paste; legacy refs listed by container",
                  check="chan_trung", functions=("paste_trips", "list_legacy_trip_refs", "_legacy_undated_match")))
# KHOA-CHU-01 1/11/2026: chạy cuối, migration của nó là bản mới nhất của edit_trip_info/_change_legacy/resolve_sheet_conflict.
CASES.append(case("KHOA-CHU.01", "BEHAVIOR", "Locked month: four text fields editable with audit; money, date, container, delete still locked",
                  check="khoa_chu", functions=("edit_trip_info", "_change_legacy", "resolve_sheet_conflict")))
# BO-KHOA-THANG-01 16/12/2026: KHOA-CHU.01 ở trên kiểm máy (actor không có @) còn bị khóa tháng chặn.
CASES.append(case("BO-KHOA-THANG.01", "BEHAVIOR", "Locked month blocks machines only: a signed-in person writes every money command, the flag and the machine price rules stay",
                  check="bo_khoa_thang", functions=("_month_open", "set_customer_vat", "get_ledger", "edit_trip_price", "delete_rows")))
CASES.append(case("NGAY-THU-GOC.01", "BEHAVIOR", "Original-book receipt date: edited with audit on ledger, receipt book and dashboard; money, month and source row untouched",
                  check="ngay_thu_goc", functions=("_change_legacy", "get_ledger", "get_receipt_book", "get_dashboard_debt", "list_legacy_trip_refs")))

# KIEM-TAB-01 16/11/2026 (K4): chạy sau KHOA-CHU.01, migration của nó là bản mới nhất của edit_trip_info/resolve_sheet_conflict.
CASES.append(case("KIEM-TAB.01", "BEHAVIOR", "Empty string and NULL are one value for text fields in Sheet resolution and trip edit; money untouched",
                  check="kiem_tab", functions=("edit_trip_info", "resolve_sheet_conflict")))

# Audit kiến trúc 19/11/2026 (A12, A08): chạy sau KIEM-TAB.01 và ZALO-GROUP.01, migration của nó là bản mới nhất của hai hàm.
CASES.append(case("AUDIT-KT.01", "BEHAVIOR", "Trip edit holds undated original-row duplicates like paste; mark key rejects changed content",
                  check="audit_kien_truc", functions=("edit_trip_info", "record_mark")))

# Audit kiến trúc 19/11/2026 (A01): đầu giao dịch của GET (v7_psql.begin_sql) giữ get_ledger trong một ảnh dữ liệu.
CASES.append(case("AUDIT-KT.02", "BEHAVIOR", "GET ledger read stays in one snapshot across a concurrent receipt; READ COMMITTED control mixes",
                  check="doc_nhat_quan", functions=("get_ledger",)))

# ZALO-GROUP-01 1/11/2026: gắn group ↔ sổ, dấu tin; trạng thái tính từ phiếu thu, không đổi số tiền.
CASES.append(case("ZALO-GROUP.01", "BEHAVIOR", "Zalo group links and message marks: status from receipts, cancel with reason, no money change",
                  check="zalo_group", functions=("link_zalo", "unlink_zalo", "get_zalo_links", "record_mark", "cancel_mark", "get_marks")))
# ZALO-THU-CHI-01 PR-3 21/11/2026: xác nhận/sửa/loại khoản thu chi báo trong nhóm Zalo; chỉ thêm dòng, không đổi số tiền.
CASES.append(case("ZALO-THU-CHI.03", "BEHAVIOR", "Cash report reviews: repeated click writes once, not_cash needs a reason, no money change, app/reader rights",
                  check="cash_review", functions=("record_cash_review", "get_cash_reviews")))

CASES.append(case("MAY-TAO-SO.01", "BEHAVIOR", "Create one book from a Sheet tab atomically through the cutover gates", check="tao_so", functions=("create_book_from_sheet",)))
CASES.append(case("KHACH-WEB.01", "BEHAVIOR", "Manager creates a book and maps booking owner names on the web", check="khach_web", functions=("create_customer", "set_booking_name")))
# SK-C1 25/11/2026: get_ledger luôn có dòng tháng hiện tại (giờ VN); tổng, phân bổ và tháng khác không đổi.
CASES.append(case("SK-C1.01", "BEHAVIOR", "Ledger always has the current month row: prior = end of last month, zero charges, totals unchanged", check="thang_hien_tai", functions=("get_ledger",)))
CASES.append(case("VAT-SO.01", "BEHAVIOR", "Per-book VAT: unit price or whole trip, per-trip rounding, locked month, history, adjustment, off",
                  check="vat", functions=("set_customer_vat", "get_ledger", "adjust_trip")))
CASES.append(case("VAT-SO.02", "BEHAVIOR", "VAT on old Sheet rows: preview equals write, typed-VAT and locked-month guards, one charge view",
                  check="vat_so_goc", functions=("preview_customer_vat", "set_customer_vat", "get_ledger", "get_month_customers")))
CASES.append(case("VAT-SO.04", "BEHAVIOR", "VAT per month and per fee at 8% or 10%: random settings on web and original-book rows match an independent "
                  "calculation, preview equals write, single months restore the next one, later fees follow the default (VAT-SO-03)",
                  check="vat_tung_khoan", functions=("preview_customer_vat", "set_customer_vat", "_vat_want", "get_ledger", "adjust_trip")))
CASES.append(case("VAT-SO.05", "BEHAVIOR", "No VAT for one trip or one original-book row: every total, report and receipt allocation follows, other rows "
                  "keep VAT, later price, fee and rate changes keep it off, undo restores the exact debt (VAT-MOT-CHUYEN-01)",
                  check="vat_mot_chuyen", functions=("set_row_vat", "_vat_skip", "get_ledger", "preview_customer_vat", "get_trip_month")))
CASES.append(case("VAT-SO.03", "BEHAVIOR", "PS fee split on a whole-row VAT book: moving a fee to or from the VAT-exempt type changes "
                  "month money, so the same command reallocates; no month over-allocated (SOAT-TIEN-01)",
                  check="ps_fee_vat_row", functions=("rewrite_trip_fees", "reallocate", "set_customer_vat")))
# TIM-CONT-01, KHACH-THANG-01 28/11/2026: tìm chuyến theo số cont; khách theo tháng cộng như thẻ Thu tháng và ma trận. Chỉ đọc.
CASES.append(case("TIM-CONT.01", "BEHAVIOR", "Find trips by container across books; month customers match dashboard flow, matrix and ledger month bar", check="tim_cont", functions=("find_container", "get_month_customers")))
CASES.append(case("TONG-NO-THANG.01", "BEHAVIOR", "Month-end debt of every active book per month equals the sum of ledger month bars; receivable and credit split like the dashboard; range checks; read only", check="tong_no_thang", functions=("get_month_end_totals",)))
CASES.append(case("COT-CUOC-TAU.01", "BEHAVIOR", "Ocean fee always subtracts (row VAT, FIFO) and can be one book's own column, never shared; "
                  "domestic share of a trip is audited, leaves money unchanged, refuses locked months",
                  check="cuoc_tau", functions=("set_trip_domestic", "set_trip_fee_type", "set_book_fee_columns", "get_ledger")))
CASES.append(case("CUOC-TAU-TRA-HO.01", "BEHAVIOR", "Ocean freight paid on behalf is owed without VAT and its name is locked; domestic share of an "
                  "original-book row is audited, leaves money unchanged, refuses locked months",
                  check="cuoc_tau_tra_ho", functions=("edit_legacy_trip", "_change_legacy", "_vat_exempt_types", "_vat_flip", "rename_fee_type", "get_ledger")))
CASES.append(case("GHI-CHU.01", "BEHAVIOR", "Cell notes on web trips (any status) and original-book rows: audited, retried, removed; money, "
                  "allocations and the ledger body unchanged; machines blocked by the month lock, people not",
                  check="ghi_chu", functions=("set_cell_note", "get_cell_notes")))
CASES.append(case("GIAY-NHO.01", "BEHAVIOR", "Customer note pictures: stored once per book, kept through edits, refused for other books, bad types and "
                  "oversize; money and book versions unchanged",
                  check="anh_giay_nho", functions=("add_mark_image", "get_mark_image", "record_mark")))
# THEO-BOOKING-01: migration của nó là bản mới nhất của v_trip_current/resolve_sheet_conflict.
CASES.append(case("THEO-BOOKING.01", "BEHAVIOR", "A web trip takes the Sheet booking or date with History; a paid trip moves month like a hand move, "
                  "receipts reallocated; a new duplicate, a blank or future value is refused whole",
                  check="theo_booking", functions=("resolve_sheet_conflict", "edit_trip_info", "review_trip")))
# Sổ của ca này có VAT, nên chạy sau CAN-DU.01, KHOA-CHU.01: các ca đó chạy lại migration cũ, bản view chưa biết VAT.
CASES.append(case("XOA-PHI-MOT-LENH.01", "BEHAVIOR", "Void many fee lines in one command: same money as one by one (VAT, legacy row, FIFO), one "
                  "event listing every line, one reallocation, all or nothing, same-key retry",
                  check="void_trip_fees", functions=("void_trip_fees", "void_trip_fee", "get_ledger")))
CASES.append(case("BAO-CAO-THANG.03", "BEHAVIOR", "Month report trips carry status, debt month, unit price, fee and amount equal to the ledger trip rows (row VAT included, pending and unpriced stay null); legacy rows priced like _legacy_current; read only", check="bao_cao_thang_gia", functions=("get_trip_month",)))
CASES.append(case("VCL-GIU.01", "BEHAVIOR", "Keep one Sheet task with audit, unchanged money, retry and validation", check="sheet_keep", functions=("keep_sheet_task",)))

# BANG-THU-01 4/11/2026: tiền về theo ngày qua mọi sổ, chỉ đọc; không đổi số nợ.
CASES.append(case("BANG-THU.01", "BEHAVIOR", "Receipt book: money by payment date, undated rows apart, totals equal the ledgers, read only",
                  check="bang_thu", functions=("get_receipt_book", "_legacy_pay_date")))

# MO-SO-NHANH-02 4/11/2026: Lịch sử đọc riêng, cùng dữ liệu với get_ledger; app đọc được, reader không.
CASES.append(case("MO-SO-NHANH.02", "BEHAVIOR", "get_ledger_events returns the same events and version as get_ledger, read only, app only",
                  check="ledger_events", functions=("get_ledger_events", "_ledger_events", "get_ledger")))

# MO-SO-NHANH-03 18/11/2026: get_ledger lập kế hoạch không JIT (sổ 104 mất ~3 giây biên dịch LLVM mỗi lần mở).
CASES.append(case("MO-SO-NHANH.03", "BEHAVIOR", "get_ledger plans every statement without JIT even when the session forces JIT",
                  check="ledger_jit_off", functions=("get_ledger",)))

# HIEU-NANG-02 18/11/2026: get_dashboard_debt lập kế hoạch không JIT (~0,5 giây biên dịch LLVM mỗi lần gọi trên hao).
CASES.append(case("HIEU-NANG.02", "BEHAVIOR", "get_dashboard_debt plans its statements without JIT even when the session forces JIT",
                  check="dashboard_debt_jit_off", functions=("get_dashboard_debt",)))

# HOAT-DONG-01 9/11/2026: việc đã ghi theo ngày, mọi sổ, cả máy lẫn người; chỉ đọc, chỉ app.
CASES.append(case("HOAT-DONG.01", "BEHAVIOR", "Activity of one VN day across books, machine and people, same shape as Lịch sử, read only, app only",
                  check="activity", functions=("get_activity",)))

# HIEU-NANG-01 13/11/2026: dấu dữ liệu cho bộ nhớ đọc của API; đổi sau mọi lệnh ghi, đứng yên khi đọc.
CASES.append(case("HIEU-NANG.01", "BEHAVIOR", "Read stamp changes after every committed write to any sokhach table, not on reads, locks or rollbacks",
                  check="read_stamp", functions=("get_read_stamp",)))
# HIEU-NANG-03 1/12/2026: dấu theo sổ; get_ledger của sổ đổi thì dấu đổi, ghi sổ khác thì dấu đứng yên.
CASES.append(case("HIEU-NANG.03", "BEHAVIOR", "Book stamp changes whenever that book's get_ledger changes and stays put on "
                  "writes to unrelated books", check="ledger_stamp", functions=("get_ledger_stamp",)))

# SK-001 (saw): chạy sau các case chạy lại migration cũ; case tự nâng lại bản này nên chữ ký cũ sống lại được bỏ trước các case dưới.
CASES.append(case("SK001-SAW.01", "BEHAVIOR", "Seen value: compared after the book lock, CELL_CHANGED writes nothing, older version "
                  "accepted, same hash without saw, blank is not zero, fee lines untouched by a price edit", check="so_da_thay",
                  functions=("edit_trip_price", "edit_trip_info", "edit_legacy_trip", "set_trip_fee_type", "replace_trip_fee",
                             "void_trip_fee", "_begin_command", "_saw_check")))
CASES.append(case("SK001-SAW.02", "BEHAVIOR", "Two writers: a conflict blocks only its cell; a moved or deleted row writes nothing; the "
                  "same fee is added once; original-row domestic ignores a price change; month lock stops machines only",
                  check="so_da_thay_hai_may", functions=("edit_trip_price", "edit_legacy_trip", "add_trip_fees", "set_trip_domestic",
                                                         "_change_trip_fees", "_change_legacy", "_saw_month")))

# Audit SQL lõi tiền 23/11/2026: chạy sau mọi case chạy lại migration cũ, vì nó so bảng băm của DB với tools/v7_catalog_manifest.json.
CASES.append(case("AUDIT-SQL.01", "BEHAVIOR", "Catalog manifest = fresh schema; undated fee rows need an open, non-future month; "
                  "one duplicate-reason function for paste, trip edit and original-row edit; book lock NO KEY UPDATE; archive via command",
                  check="audit_sql", functions=("paste_trips", "edit_trip_info", "edit_legacy_trip", "_begin_command",
                                                "set_customer_archived", "schema_level", "_catalog_manifest")))
# Diễn tập phục hồi 9/12/2026: bản sao lưu (pg_dump -Fc) phục hồi ra đúng định nghĩa view và bảng băm catalog; chạy sau mọi case.
CASES.append(case("PHUC-HOI.01", "BEHAVIOR", "pg_dump -Fc then pg_restore keeps pg_get_viewdef of every view and the whole "
                  "catalog manifest", check="dump_restore", functions=("_catalog_manifest",)))

CHECKS = {"so_da_thay": check_so_da_thay, "so_da_thay_hai_may": check_so_da_thay_hai_may,"vat_mot_chuyen": check_vat_mot_chuyen,"sua_phieu": check_sua_phieu, "sua_phieu_hom_nay": check_sua_phieu_hom_nay, "theo_booking": check_theo_booking, "anh_giay_nho": check_anh_giay_nho, "ghi_chu": check_ghi_chu, "ngay_thu_goc": check_ngay_thu_goc, "cuoc_tau": check_cuoc_tau, "cuoc_tau_tra_ho": check_cuoc_tau_tra_ho, "ps_fee_vat_row": check_ps_fee_vat_row, "audit_sql": check_audit_sql, "dump_restore": check_dump_restore, "audit_kien_truc": check_audit_kien_truc, "doc_nhat_quan": check_doc_nhat_quan, "kiem_tab": check_kiem_tab, "read_stamp": check_read_stamp, "ledger_stamp": check_ledger_stamp, "activity": check_activity, "ledger_events": check_ledger_events, "ledger_jit_off": check_ledger_jit_off, "dashboard_debt_jit_off": check_dashboard_debt_jit_off, "tao_so": check_tao_so, "khach_web": check_khach_web, "thang_hien_tai": check_thang_hien_tai, "vat": check_vat, "vat_so_goc": check_vat_so_goc, "vat_tung_khoan": check_vat_tung_khoan, "tim_cont": check_tim_cont, "tong_no_thang": check_tong_no_thang, "bao_cao_thang_gia": check_bao_cao_thang_gia, "bang_thu": check_bang_thu, "sheet_keep": check_sheet_keep, "can_du": check_can_du, "chan_trung": check_chan_trung, "khoa_chu": check_khoa_chu, "bo_khoa_thang": check_bo_khoa_thang, "zalo_group": check_zalo_group, "cash_review": check_cash_review, "dashboard": check_dashboard, "dashboard_debt": check_dashboard_debt, "doi_no": check_doi_no, "ps_fee": check_ps_fee, "ra_ghi_tien": check_ra_ghi_tien, "receipt_images": check_receipt_images, "price_table": check_price_table, "nhap_sheet": check_nhap_sheet, "csm_reference": check_csm_reference, "csm_locks": check_csm_locks, "csm_migration": check_csm_migration,
          "fee_commands": check_fee_commands, "fee_catalog": check_fee_catalog,
          "dedup": check_dedup, "trip_review": check_trip_review, "monthly_identity": check_monthly_identity, "da_thu": check_da_thu, "delete_month_adjustment": check_delete_month_adjustment, "edit_month_adjustment": check_edit_month_adjustment, "delete_rows": check_delete_rows, "void_trip_fees": check_void_trip_fees, "field_adjustment": check_field_adjustment,
          "adjustment_source": check_adjustment_source, "shipper_write_sync": check_shipper_write_sync,
          "fee_intent_after_price": check_fee_intent_after_price,
          "future_receipt": check_future_receipt, "void_get": check_void_get,
          "immutable": check_immutable, "roles": check_roles, "numbers": check_numbers,
          "gate_view": check_gate_view, "legacy": check_legacy, "import_guard": check_import_guard,
          "negative": check_negative, "events": check_events, "evidence": check_evidence,
           "fee": check_fee, "model": check_model, "model_edges": check_model_edges,
           "sheet_cross_customer": check_sheet_cross_customer,
           "atomic": check_atomic,
           "invariant_rejections": check_invariant_rejections,
           "idempotency": check_idempotency, "concurrent": check_concurrent,
           "pid_order": check_pid_order,
          "void": check_void, "locks": check_locks, "actor": check_actor,
          "input": check_input, "opening_fifo": check_opening_fifo,
          "negative_receipt": check_negative_receipt, "snapshots": check_snapshots,
          "ledger_fee": check_ledger_fee, "golden": check_golden,
          "opening_import": check_opening_import, "cutover_gate": check_cutover_gate,
          "import_behavior": check_import_behavior}


CHECKS.update({f"ct_{n:02d}": globals()[f"check_ct_{n:02d}"] for n in range(1, 16)})


def check_migration(pg: Pg) -> None:
    from v7_load_baseline_refs import apply
    from v7_load_real_copy import LoadError
    old_ref = "460882d9d5d60c3fc8eeac5161a0058219dc09d4"
    # Dedicated database; shared roles already exist in this disposable cluster.
    old_schema = run(["git", "show", old_ref + ":specs/v7-backend/schema-draft.sql"], cwd=ROOT).stdout
    old_functions = run(["git", "show", old_ref + ":cong-no-web-handoff/tools/v7_backend_functions.sql"], cwd=ROOT).stdout
    old_schema = re.sub(r"^CREATE ROLE .*;\n", "", old_schema, flags=re.M)
    db = "webdebit_v7_migration_test"
    pg.sql(f"CREATE DATABASE {db}", database="postgres")
    applied: set[str] = set()
    class CopyPg(Pg):
        def sql(self, sql, **kwargs):
            applied.add(sql)
            return super().sql(sql, **{**kwargs, "database": db})
    copy = CopyPg(pg.name, pg.run_id)
    copy.sql(old_schema)
    copy.sql(old_functions)
    # Real old fixture, with 236 fake customer identities; no financial source data.
    seed(copy, references=False)
    copy.sql("INSERT INTO sokhach.customer(name) SELECT 'FAKE '||g FROM generate_series(2,236) g")
    copy.sql("UPDATE sokhach.cutover_customer SET status='verified' WHERE customer_id=1; "
             "UPDATE sokhach.cutover SET status='verified' WHERE id=1; "
             "UPDATE sokhach.cutover SET status='active' WHERE id=1; "
             "UPDATE sokhach.cutover_customer SET status='active' WHERE customer_id=1")
    snapshot = copy.value("SELECT jsonb_agg(row_to_json(s)) FROM (SELECT c.id,v.debt_month,v.outstanding_vnd "
                          "FROM sokhach.customer c LEFT JOIN sokhach.v_outstanding_month v ON v.customer_id=c.id ORDER BY c.id,v.debt_month) s")
    migration = (ROOT / "specs/v7-backend/migrations/001-m2-11-dedup.sql").read_text(encoding="utf-8")
    copy.rejects(migration.replace("COMMIT;", "DO $$ BEGIN RAISE EXCEPTION 'FAKE_MIGRATION_FAULT'; END $$; COMMIT;"),
                 message="FAKE_MIGRATION_FAULT")
    copy.true("NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='sokhach' AND table_name='trip' AND column_name='status')",
              "failed migration did not roll back")
    copy.sql(migration)
    copy.sql(migration)  # idempotent
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-10-21-v7-csm.sql").read_text(encoding="utf-8"))
    review = REVIEW_MIGRATION.read_text(encoding="utf-8")
    copy.rejects(review.replace("COMMIT;", "DO $$ BEGIN RAISE EXCEPTION 'REVIEW_MIGRATION_FAULT'; END $$; COMMIT;"),
                 message="REVIEW_MIGRATION_FAULT")
    copy.true("NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='sokhach' "
              "AND table_name='trip' AND column_name='reviewed_by_event')", "failed review migration did not roll back")
    copy.sql(review)
    nhap = NHAP_MIGRATION.read_text(encoding="utf-8")
    copy.rejects(nhap.replace("COMMIT;", "DO $$ BEGIN RAISE EXCEPTION 'NHAP_FAULT'; END $$; COMMIT;"), message="NHAP_FAULT")
    copy.true("to_regclass('sokhach.trip_info_rev') IS NULL", "failed NHAP migration left revision table")
    drift = """WITH e AS (INSERT INTO sokhach.event(customer_id,kind,actor,"before","after")
        VALUES(1,'adjust_month','fake','{"month":"2026-01-01"}','{"adjustment":1}') RETURNING id)
        INSERT INTO sokhach.adjustment(customer_id,debt_month,amount_vnd,actor,created_by_event)
        SELECT 1,'2026-01-01',1,'fake',id FROM e;
"""
    balance_check = "DO $$ BEGIN\n IF EXISTS(SELECT 1 FROM nhap_sheet_before"
    require(balance_check in nhap, "migration balance checker marker missing")
    copy.rejects(nhap.replace(balance_check, drift+balance_check), message="NHAP_SHEET_BALANCE_CHANGED")
    copy.true("to_regclass('sokhach.trip_info_rev') IS NULL", "balance mismatch did not rollback schema")
    copy.sql(nhap)
    copy.sql(nhap)
    mh = MH_MIGRATION.read_text(encoding="utf-8")
    copy.rejects(mh.replace("COMMIT;", "DO $$ BEGIN RAISE EXCEPTION 'MH_FAULT'; END $$; COMMIT;"), message="MH_FAULT")
    copy.true("position('commodity' in pg_get_functiondef('sokhach.list_customers()'::regprocedure))=0",
              "failed MH migration left new list_customers")
    copy.sql(mh)
    copy.sql(mh)
    dashboard = (ROOT / "cong-no-web-handoff/tools/migrations/2026-10-24-v7-dashboard.sql").read_text(encoding="utf-8")
    copy.rejects(dashboard.replace("COMMIT;", "DO $$ BEGIN RAISE EXCEPTION 'DASHBOARD_FAULT'; END $$; COMMIT;"),
                 message="DASHBOARD_FAULT")
    copy.sql(dashboard)
    copy.sql(dashboard)
    copy.sql(LOCKED_TRIP_MIGRATION.read_text(encoding="utf-8"))
    copy.sql(LOCKED_TRIP_MIGRATION.read_text(encoding="utf-8"))
    sheet = SHEET_MIGRATION.read_text(encoding="utf-8")
    copy.sql(sheet)
    copy.sql(sheet)
    matrix = MATRIX_MIGRATION.read_text(encoding="utf-8")
    copy.sql(matrix)
    copy.sql(matrix)
    # Cùng thứ tự với CSM.03: mỗi file chạy hai lần để chứng minh chạy lại được.
    for filename in ("2026-10-26-v7-receivables-detail.sql", "2026-10-27-v7-shipper-write-sync.sql",
                     "2026-10-28-v7-legacy-receipt-delete.sql", "2026-10-25-v7-sheet-conflict.sql",
                     "2026-10-27-v7-sheet-conflict-date-booking.sql", "2026-10-28-v7-phu-phi-core-a.sql",
                     "2026-10-28-v7-da-thu-theo-ngay-thu.sql", "2026-10-29-v7-phu-phi-b.sql",
                     "2026-10-29-v7-phu-phi-b-p2.sql", "2026-10-29-v7-matrix-drawer-so-goc.sql",
                     "2026-10-29-v7-matrix-drawer-receipts.sql", "2026-10-29-v7-bang-gia.sql",
                     "2026-10-29-v7-chung-tu.sql", "2026-10-29-v7-xoa-dieu-chinh-thang.sql",
                     "2026-10-29-v7-ps-fee.sql", "2026-10-29-v7-tong-quan-quan-ly-no.sql",
                     "2026-10-29-v7-ra-ghi-tien.sql", "2026-10-30-v7-can-du.sql"):
        source = (ROOT / "cong-no-web-handoff/tools/migrations" / filename).read_text(encoding="utf-8")
        copy.sql(source)
        copy.sql(source)
    doi_no = (ROOT / "cong-no-web-handoff/tools/migrations/2026-10-30-v7-doi-no.sql").read_text(encoding="utf-8")
    copy.sql(doi_no)
    copy.sql(doi_no)  # NHAC-NO-01: idempotent
    copy.sql(CHAN_TRUNG_MIGRATION.read_text(encoding="utf-8"))
    copy.sql(KHOA_CHU_MIGRATION.read_text(encoding="utf-8"))
    copy.sql(CHAN_TRUNG_MIGRATION.read_text(encoding="utf-8"))  # chặn trùng hàng chờ: chạy lại được
    copy.sql(KHOA_CHU_MIGRATION.read_text(encoding="utf-8"))
    copy.sql(ZALO_GROUP_MIGRATION.read_text(encoding="utf-8"))
    copy.sql(ZALO_GROUP_MIGRATION.read_text(encoding="utf-8"))  # ZALO-GROUP-01 chỉ thêm bảng/hàm ghi chú, chạy lại được
    for filename in ("2026-11-02-v7-giu-viec-sheet.sql", "2026-11-02-v7-lay-gia-sheet.sql", "2026-11-02-v7-gan-mat-hang.sql", "2026-11-02-v7-chon-so-chuyen.sql", "2026-11-02-v7-hoan-tac-lo.sql", "2026-11-04-v7-ps-gop.sql", "2026-11-04-v7-bang-thu.sql", "2026-11-04-v7-bang-thu-2.sql", "2026-11-04-v7-gan-cang-bo.sql", "2026-11-04-v7-tao-so.sql", "2026-11-04-v7-index-container.sql", "2026-11-04-v7-ledger-events.sql", "2026-11-05-v7-gia-tu-doi.sql", "2026-11-06-v7-ngay-tra-that.sql", "2026-11-09-v7-thu-thang-theo-so.sql", "2026-11-09-v7-hoat-dong.sql", "2026-11-09-v7-ps-khong-thu.sql", "2026-11-10-v7-bang-gia-noi-den.sql", "2026-11-13-v7-noi-den-tuy-chon.sql", "2026-11-13-v7-xem-truoc-bang-gia.sql", "2026-11-13-v7-cot-phu-phi-mac-dinh.sql", "2026-11-13-v7-dau-doc.sql", "2026-11-16-v7-bao-cao-thang.sql", "2026-11-16-v7-chuan-hoa-chu.sql", "2026-11-16-v7-nguon-het-bao.sql", "2026-11-18-v7-luoi-an-toan.sql", "2026-11-18-v7-mo-so-tat-jit.sql", "2026-11-18-v7-tong-quan-tat-jit.sql", "2026-11-18-v7-doi-xe.sql", "2026-11-18-v7-doi-xe-phieu-chi.sql", "2026-11-18-v7-doi-xe-thu.sql",
                     "2026-11-18-v7-doi-xe-thu-doc-ghi-chu.sql", "2026-11-19-v7-doi-xe-dieu-do.sql", "2026-11-19-v7-khach-moi.sql",
                     "2026-11-19-v7-doi-xe-tai-chinh-chang.sql",
                     "2026-11-19-v7-audit-kien-truc.sql", "2026-11-19-v7-khach-moi-60-ngay.sql",
                     "2026-11-19-v7-tach-phi-loai-moi.sql", "2026-11-21-v7-cash-report-review.sql",
                     "2026-11-23-v7-doi-xe-sua-audit.sql", "2026-11-23-v7-audit-sql.sql",
                     "2026-11-23-v7-dieu-chinh-theo-gia.sql",
                     "2026-11-23-v7-so-gon.sql", "2026-11-24-v7-doi-xe-sau-khoa.sql", "2026-11-24-v7-khach-web.sql",
                     "2026-11-25-v7-thang-hien-tai.sql", "2026-11-28-v7-tim-cont-khach-thang.sql",
                     "2026-11-28-v7-khach-thang-so-thang.sql", "2026-11-30-v7-gom-no-chuyen.sql", "2026-11-30-v7-vat-so.sql", "2026-11-30-v7-vat-so-goc.sql", "2026-12-01-v7-so-doc-nhanh.sql",
                     "2026-12-01-v7-dau-theo-so.sql", "2026-12-03-v7-xoa-nhieu-dong.sql", "2026-12-04-v7-cot-phu-phi-chung.sql",
                     "2026-12-04-v7-cot-rieng-cua-so.sql",
                     "2026-12-06-v7-ps-phan-bo-lai.sql"):
        source = (ROOT / "cong-no-web-handoff/tools/migrations" / filename).read_text(encoding="utf-8")
        copy.sql(source)
        copy.sql(source)
    # COT-PHU-PHI-02: mọi sổ đọc cùng bộ cột chung, đúng bảy cột mặc định theo thứ tự chứng từ; COT-PHU-PHI-03: sổ chép từ bộ
    # mặc định không có cột riêng nào (dòng book_fee_column đều là loại đang ở bộ chung).
    require(copy.value("SELECT count(*) FROM sokhach.customer c WHERE (SELECT string_agg(f.name,',' ORDER BY (x->>'position')::int) "
                       "FROM jsonb_array_elements(sokhach._fee_columns(c.id)) x JOIN sokhach.fee_type f ON f.id=(x->>'fee_type_id')::bigint)"
                       " IS DISTINCT FROM 'Lưu bãi,Ghép,Điện,Neo,Health + KĐ,Phí hủy,Sửa bill'") == "0", "shared fee columns")
    # COT-PHU-PHI-01: book_fee_column (dòng của loại đang ở bộ chung không đọc, giữ để hoàn tác) vẫn đúng bảy cột mặc định.
    require(copy.value("SELECT count(*) FROM sokhach.customer c WHERE (SELECT string_agg(f.name,',' ORDER BY b.position) "
                       "FROM sokhach.book_fee_column b JOIN sokhach.fee_type f ON f.id=b.fee_type_id WHERE b.customer_id=c.id)"
                       " IS DISTINCT FROM 'Lưu bãi,Ghép,Điện,Neo,Health + KĐ,Phí hủy,Sửa bill'") == "0", "default fee columns")
    # MO-SO-NHANH-02: rollback chạy được, rồi nâng lại về đúng bản chuẩn (so catalog ở dưới).
    ledger_events = (ROOT / "cong-no-web-handoff/tools/migrations/2026-11-04-v7-ledger-events.sql").read_text(encoding="utf-8")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-04-v7-ledger-events.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regprocedure('sokhach.get_ledger_events(bigint)') IS NULL AND to_regprocedure('sokhach._ledger_events(bigint)') IS NULL",
              "rollback left the new functions")
    copy.sql(ledger_events)
    # MO-SO-NHANH-03: CREATE OR REPLACE get_ledger ở trên xóa cấu hình hàm; runbook bắt chạy lại file JIT sau đó.
    copy.true("'jit=off' <> ALL(coalesce((SELECT proconfig FROM pg_proc WHERE oid='sokhach.get_ledger(bigint)'::regprocedure),'{}'))",
              "re-running ledger-events should reset get_ledger config")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-18-v7-mo-so-tat-jit.sql").read_text(encoding="utf-8"))
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-23-v7-so-gon.sql").read_text(encoding="utf-8"))  # F4: get_ledger hiện hành
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-25-v7-thang-hien-tai.sql").read_text(encoding="utf-8"))  # SK-C1: get_ledger hiện hành
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-gom-no-chuyen.sql").read_text(encoding="utf-8"))  # gom nợ chuyến: bản hiện hành
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so.sql").read_text(encoding="utf-8"))  # VAT-SO-01: bản hiện hành
    # VAT-SO-02: rollback bỏ view và lệnh mới (chạy được khi chưa áp), trước mọi thao tác với migration cũ hơn.
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so-goc.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regclass('sokhach.v_charge_computed') IS NULL AND "
              "to_regprocedure('sokhach.preview_customer_vat(bigint,date,text)') IS NULL AND "
              "to_regprocedure('sokhach.set_customer_vat(bigint,bigint,text,date,text)') IS NOT NULL",
              "vat-so-goc rollback left objects")
    # Gom nợ chuyến 30/11/2026: rollback chạy được và bỏ hàm, rồi nâng lại; số dư và catalog so ở dưới.
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-gom-no-chuyen.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regprocedure('sokhach._trip_amount(bigint,bigint,text)') IS NULL", "gom rollback left _trip_amount")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-gom-no-chuyen.sql").read_text(encoding="utf-8"))
    # VAT-SO-01: rollback bỏ bảng và lệnh, rồi nâng lại; số dư và catalog so ở dưới.
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regclass('sokhach.customer_vat') IS NULL AND "
              "to_regprocedure('sokhach.set_customer_vat(bigint,bigint,text,date,text)') IS NULL", "vat rollback left objects")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so.sql").read_text(encoding="utf-8"))
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so-goc.sql").read_text(encoding="utf-8"))  # VAT-SO-02: bản hiện hành
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-01-v7-so-doc-nhanh.sql").read_text(encoding="utf-8"))  # SO-DOC-NHANH: get_ledger hiện hành
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so-goc.sql").read_text(encoding="utf-8"))
    # SO-DOC-NHANH: rollback trả get_ledger bản vat-so-goc, rồi nâng lại; catalog so ở dưới.
    so_doc_nhanh = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-01-v7-so-doc-nhanh.sql").read_text(encoding="utf-8")
    copy.sql(so_doc_nhanh)
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-01-v7-so-doc-nhanh.rollback.sql").read_text(encoding="utf-8"))
    copy.true("position('outstanding AS MATERIALIZED' in pg_get_functiondef('sokhach.get_ledger(bigint)'::regprocedure))=0",
              "so-doc-nhanh rollback left the new get_ledger")
    copy.sql(so_doc_nhanh)
    # HIEU-NANG-03: rollback bỏ hàm dấu theo sổ, rồi nâng lại; catalog so ở dưới.
    dau_theo_so = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-01-v7-dau-theo-so.sql").read_text(encoding="utf-8")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-01-v7-dau-theo-so.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regprocedure('sokhach.get_ledger_stamp(bigint)') IS NULL", "dau-theo-so rollback left the function")
    copy.sql(dau_theo_so)
    # NUT-XOA-DONG-02: rollback bỏ hai hàm xóa nhiều dòng/tính thử, rồi nâng lại; catalog so ở dưới.
    xoa_nhieu_dong = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-03-v7-xoa-nhieu-dong.sql").read_text(encoding="utf-8")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-03-v7-xoa-nhieu-dong.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regprocedure('sokhach.delete_rows(bigint,bigint,text,jsonb)') IS NULL AND "
              "to_regprocedure('sokhach.preview_delete_rows(bigint,bigint,text,jsonb)') IS NULL",
              "xoa-nhieu-dong rollback left objects")
    copy.sql(xoa_nhieu_dong)
    # COT-PHU-PHI-02: rollback trả lệnh đổi cột theo sổ và bỏ hai hàm mới, rồi nâng lại; catalog so ở dưới.
    cot_chung = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-04-v7-cot-phu-phi-chung.sql").read_text(encoding="utf-8")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-04-v7-cot-phu-phi-chung.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regprocedure('sokhach.set_fee_columns(text,jsonb,jsonb)') IS NULL AND "
              "to_regprocedure('sokhach.get_fee_type_overview()') IS NULL AND "
              "to_regprocedure('sokhach.set_book_fee_columns(bigint,bigint,text,jsonb)') IS NOT NULL",
              "cot-phu-phi-chung rollback left objects")
    copy.sql(cot_chung)
    # COT-PHU-PHI-03: nâng lại sau bản 02, rollback trả bốn hàm bản 02 và bỏ lệnh cột riêng, rồi nâng lại; catalog so ở dưới.
    cot_rieng = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-04-v7-cot-rieng-cua-so.sql").read_text(encoding="utf-8")
    copy.sql(cot_rieng)
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-04-v7-cot-rieng-cua-so.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regprocedure('sokhach.set_book_fee_columns(bigint,bigint,text,jsonb)') IS NULL AND "
              "position('book_fee_column' in pg_get_functiondef('sokhach._fee_columns(bigint)'::regprocedure))=0",
              "cot-rieng rollback left objects")
    copy.sql(cot_rieng)
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-07-v7-bot-container-trung.sql").read_text(encoding="utf-8"))
    # SUA-DC-THANG-01: nâng hai lượt, rollback bỏ hàm sửa điều chỉnh, rồi nâng lại; catalog so ở dưới.
    sua_dc = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-08-v7-sua-dieu-chinh-thang.sql").read_text(encoding="utf-8")
    copy.sql(sua_dc)
    copy.sql(sua_dc)
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-08-v7-sua-dieu-chinh-thang.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regprocedure('sokhach.edit_month_adjustment(bigint,bigint,text,bigint,bigint,text)') IS NULL",
              "sua-dieu-chinh-thang rollback left the function")
    copy.sql(sua_dc)
    # TEN-MAT-HANG-01: nâng hai lượt, rollback trả khóa chính name, rồi nâng lại; catalog và ràng buộc so ở dưới.
    ten_nhieu_so = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-08-v7-ten-nhieu-so.sql").read_text(encoding="utf-8")
    copy.sql(ten_nhieu_so)
    copy.sql(ten_nhieu_so)
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-08-v7-ten-nhieu-so.rollback.sql").read_text(encoding="utf-8"))
    copy.true("(SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname='booking_name_pkey'"
              " AND conrelid='sokhach.booking_name'::regclass)='PRIMARY KEY (name)'", "ten-nhieu-so rollback left the key")
    copy.sql(ten_nhieu_so)
    # TONG-NO-THANG-01: hàm đọc mới; nâng hai lượt, rollback bỏ hàm, rồi nâng lại; catalog so ở dưới.
    tong_no = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-08-v7-tong-no-cuoi-thang.sql").read_text(encoding="utf-8")
    copy.sql(tong_no)
    copy.sql(tong_no)
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-08-v7-tong-no-cuoi-thang.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regprocedure('sokhach.get_month_end_totals(date,date)') IS NULL", "tong-no-cuoi-thang rollback left the function")
    copy.sql(tong_no)
    # MIGRATION-GHI: bảng ghi migration; nâng hai lượt, rollback bỏ bảng, rồi nâng lại; lệnh áp v7_migrate.py thử ở dưới.
    bang_ghi = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-08-v7-bang-ghi-migration.sql").read_text(encoding="utf-8")
    copy.sql(bang_ghi)
    copy.sql(bang_ghi)
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-08-v7-bang-ghi-migration.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regclass('sokhach.schema_migration') IS NULL", "bang-ghi-migration rollback left the table")
    copy.sql(bang_ghi)
    # Diễn tập phục hồi 9/12/2026: v_vat_row_legacy bỏ so sánh hàng; nâng hai lượt, rollback trả bản cũ, rồi nâng lại; catalog
    # so ở dưới, dump→restore so ở case PHUC-HOI.01.
    so_sanh_hang = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-09-v7-view-so-sanh-hang.sql").read_text(encoding="utf-8")
    copy.sql(so_sanh_hang)
    copy.sql(so_sanh_hang)
    flat = copy.value("SELECT pg_get_viewdef('sokhach.v_vat_row_legacy'::regclass)")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-09-v7-view-so-sanh-hang.rollback.sql").read_text(encoding="utf-8"))
    require(copy.value("SELECT pg_get_viewdef('sokhach.v_vat_row_legacy'::regclass)") != flat,
            "view-so-sanh-hang rollback left the plain AND join")
    copy.sql(so_sanh_hang)
    # BAO-CAO-THANG-03: get_trip_month trả giá từng chuyến; nâng hai lượt, rollback trả bản không giá, rồi nâng lại; catalog so ở dưới.
    gia = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-12-v7-bao-cao-thang-gia.sql").read_text(encoding="utf-8")
    copy.sql(gia)
    copy.sql(gia)
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-12-v7-bao-cao-thang-gia.rollback.sql").read_text(encoding="utf-8"))
    copy.true("position('amount_vnd' in pg_get_functiondef('sokhach.get_trip_month(date)'::regprocedure))=0",
              "bao-cao-thang-gia rollback left the trip prices")
    copy.sql(gia)
    # SOAT-TIEN-02: _change_fee_type khóa tên Bảo hiểm; nâng hai lượt, rollback trả bản đổi tên được, rồi nâng lại; catalog so ở dưới.
    khoa_ten = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-13-v7-khoa-ten-bao-hiem.sql").read_text(encoding="utf-8")
    copy.sql(khoa_ten)
    copy.sql(khoa_ten)
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-13-v7-khoa-ten-bao-hiem.rollback.sql").read_text(encoding="utf-8"))
    copy.true("position('FEE_TYPE_NAME_LOCKED' in pg_get_functiondef('sokhach._change_fee_type(text,text,bigint,text,text)'::regprocedure))=0",
              "khoa-ten-bao-hiem rollback left the name lock")
    copy.sql(khoa_ten)
    # COT-CUOC-TAU-01: loại Cước tàu, bảng và lệnh cước nội địa; nâng hai lượt, rollback trả năm hàm và bỏ phần mới, rồi nâng lại;
    # danh mục có sẵn loại trùng tên thì dừng. Catalog so ở dưới.
    cuoc_tau = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-16-v7-cot-cuoc-tau.sql").read_text(encoding="utf-8")
    copy.sql("INSERT INTO sokhach.fee_type(name,kind,sign,sort) VALUES('CƯỚC TÀU','service','positive',99)")
    copy.rejects(cuoc_tau, message="FEE_TYPE_NAME_TAKEN")
    copy.sql("DELETE FROM sokhach.fee_type WHERE name='CƯỚC TÀU'")
    copy.sql(cuoc_tau)
    copy.sql(cuoc_tau)
    copy.true("(SELECT count(*)=1 FROM sokhach.fee_type WHERE system_key='ocean' AND sign='negative')", "ocean fee type missing")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-16-v7-cot-cuoc-tau.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regclass('sokhach.trip_domestic_rev') IS NULL AND "
              "to_regprocedure('sokhach.set_trip_domestic(bigint,bigint,text,bigint,bigint)') IS NULL AND "
              "NOT EXISTS(SELECT 1 FROM sokhach.fee_type WHERE system_key='ocean') AND "
              "position('domestic_vnd' in pg_get_functiondef('sokhach.get_ledger(bigint)'::regprocedure))=0 AND "
              "position('trip_domestic_rev' in pg_get_functiondef('sokhach.get_ledger_stamp(bigint)'::regprocedure))=0",
              "cot-cuoc-tau rollback left objects")
    copy.sql(cuoc_tau)
    # BO-KHOA-THANG-01: khóa tháng chỉ chặn máy; nâng hai lượt, rollback trả bốn hàm bản trước, rồi nâng lại. Catalog so ở dưới.
    four = ("SELECT jsonb_agg(md5(pg_get_functiondef(x::regprocedure)) ORDER BY x) FROM unnest(ARRAY['sokhach.get_ledger(bigint)',"
             "'sokhach._month_open(bigint,date,timestamptz)','sokhach.set_customer_vat(bigint,bigint,text,date,text,boolean)',"
            "'sokhach.get_price_status(bigint)']) x")
    before_lock_change = copy.value(four)
    qua_khoa = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-16-v7-nguoi-qua-khoa-thang.sql").read_text(encoding="utf-8")
    copy.sql(qua_khoa)
    copy.sql(qua_khoa)
    copy.true("position('@' in pg_get_functiondef('sokhach._month_open(bigint,date,timestamptz)'::regprocedure))>0", "month lock still blocks people")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-16-v7-nguoi-qua-khoa-thang.rollback.sql").read_text(encoding="utf-8"))
    require(copy.value(four) == before_lock_change, "nguoi-qua-khoa-thang rollback did not restore the four functions")
    copy.sql(qua_khoa)
    # NGAY-THU-GOC-01: sửa ngày khoản thu sổ gốc; nâng hai lượt, rollback trả năm hàm bản trước, rồi nâng lại. Catalog so ở dưới.
    five = ("SELECT jsonb_agg(md5(pg_get_functiondef(x::regprocedure)) ORDER BY x) FROM unnest(ARRAY['sokhach.get_ledger(bigint)',"
            "'sokhach._change_legacy(bigint,bigint,text,bigint,text,text,boolean,bigint)','sokhach.get_dashboard_debt()',"
            "'sokhach.get_receipt_book(date)','sokhach.list_legacy_trip_refs(jsonb)']) x")
    before_pay_date = copy.value(five)
    ngay_thu = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-17-v7-ngay-thu-goc.sql").read_text(encoding="utf-8")
    copy.sql(ngay_thu)
    copy.sql(ngay_thu)
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-17-v7-ngay-thu-goc.rollback.sql").read_text(encoding="utf-8"))
    require(copy.value(five) == before_pay_date, "ngay-thu-goc rollback did not restore the five functions")
    copy.sql(ngay_thu)
    # CUOC-TAU-TRA-HO-01: loại Cước tàu trả hộ, cước nội địa của dòng sổ gốc; nâng hai lượt, rollback trả năm hàm và bỏ phần mới, rồi
    # nâng lại; loại người dùng tự đặt trùng tên mà đang có khoản thì dừng. Catalog so ở dưới.
    paid = ("SELECT jsonb_agg(md5(pg_get_functiondef(x::regprocedure)) ORDER BY x) FROM unnest(ARRAY['sokhach.get_ledger(bigint)',"
            "'sokhach._change_legacy(bigint,bigint,text,bigint,text,text,boolean,bigint)','sokhach._vat_exempt(bigint)',"
            "'sokhach._vat_exempt_legacy(bigint)','sokhach._change_fee_type(text,text,bigint,text,text)']) x")
    before_paid = copy.value(paid)
    tra_ho = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-18-v7-cuoc-tau-tra-ho.sql").read_text(encoding="utf-8")
    copy.sql(tra_ho)
    copy.sql(tra_ho)
    copy.true("(SELECT count(*)=1 FROM sokhach.fee_type WHERE name='Cước tàu trả hộ' AND sign='positive' AND system_key IS NULL)", "paid ocean fee type missing")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-18-v7-cuoc-tau-tra-ho.rollback.sql").read_text(encoding="utf-8"))
    require(copy.value(paid) == before_paid, "cuoc-tau-tra-ho rollback did not restore the five functions")
    copy.true("NOT EXISTS(SELECT 1 FROM sokhach.fee_type WHERE name_key='cước tàu trả hộ') AND NOT EXISTS(SELECT 1 FROM pg_attribute "
              "WHERE attrelid='sokhach.trip_domestic_rev'::regclass AND attname='legacy_row_id' AND NOT attisdropped)", "cuoc-tau-tra-ho rollback left objects")
    copy.sql(tra_ho)
    # GHI-CHU-CHUYEN-01: bảng, lệnh và hàm đọc ghi chú ô; nâng hai lượt, rollback bỏ cả ba, dừng khi đã có ghi chú, rồi nâng lại.
    ghi_chu, bo_ghi_chu = ((ROOT / f"cong-no-web-handoff/tools/migrations/2026-12-23-v7-ghi-chu-o{tail}.sql").read_text(encoding="utf-8")
                           for tail in ("", ".rollback"))
    copy.sql(ghi_chu)
    copy.sql(ghi_chu)
    copy.sql(bo_ghi_chu)
    copy.true("to_regclass('sokhach.cell_note_rev') IS NULL AND NOT EXISTS(SELECT 1 FROM pg_proc "
              "WHERE pronamespace='sokhach'::regnamespace AND proname IN ('set_cell_note','get_cell_notes'))", "ghi-chu-o rollback left objects")
    copy.sql(ghi_chu)
    # Bản sao này không có chuyến nào: bỏ khóa ngoại trong đúng giao dịch này để có một dòng ghi chú thật cho rollback gặp.
    copy.rejects("BEGIN; SET LOCAL session_replication_role=replica; INSERT INTO sokhach.cell_note_rev(customer_id,trip_id,cell,note,"
                 "created_by_event) VALUES (1,1,'route','FAKE',1); SET LOCAL session_replication_role=origin; "
                 + bo_ghi_chu.replace("BEGIN;", "", 1), message="CELL_NOTES_IN_USE")
    # GHI-CHU-KHACH-01: bảng ảnh giấy nhớ, cột image_id, hai hàm và record_mark mới; cùng cách kiểm.
    anh, bo_anh = ((ROOT / f"cong-no-web-handoff/tools/migrations/2026-12-23-v7-ghi-chu-khach-anh{tail}.sql").read_text(encoding="utf-8")
                   for tail in ("", ".rollback"))
    copy.sql(anh)
    copy.sql(anh)
    copy.sql(bo_anh)
    copy.true("to_regclass('sokhach.mark_image') IS NULL AND NOT EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='sokhach'::regnamespace "
              "AND proname IN ('add_mark_image','get_mark_image')) AND NOT EXISTS(SELECT 1 FROM pg_attribute WHERE NOT attisdropped "
              "AND attrelid='sokhach.contact_mark'::regclass AND attname='image_id')", "ghi-chu-khach-anh rollback left objects")
    copy.sql(anh)
    copy.rejects("BEGIN; SET LOCAL session_replication_role=replica; INSERT INTO sokhach.mark_image(customer_id,sha256,content_type,data,created_by) "
                 "VALUES (1,repeat('a',64),'image/png','x','FAKE'); SET LOCAL session_replication_role=origin; "
                 + bo_anh.replace("BEGIN;", "", 1), message="MARK_IMAGES_IN_USE")
    # XOA-PHI-MOT-LENH-01: hàm xóa nhiều khoản phụ phí; nâng hai lượt, rollback bỏ hàm, rồi nâng lại. Catalog so ở dưới.
    xoa_phi = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-xoa-nhieu-phi.sql").read_text(encoding="utf-8")
    copy.sql(xoa_phi)
    copy.sql(xoa_phi)
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-xoa-nhieu-phi.rollback.sql").read_text(encoding="utf-8"))
    copy.true("to_regprocedure('sokhach.void_trip_fees(bigint,bigint,text,jsonb)') IS NULL AND "
              "to_regprocedure('sokhach.void_trip_fee(bigint,bigint,text,bigint)') IS NOT NULL", "xoa-nhieu-phi rollback left the function")
    copy.sql(xoa_phi)
    # VAT-SO-03: nâng hai lượt, rollback trả đúng phép VAT và sáu hàm bản trước, bỏ phần mới, rồi nâng lại. Catalog so ở dưới; số tiền
    # của sổ đang có VAT kiểm ở check_vat_tung_khoan_migration.
    vat_khoan, bo_vat_khoan = (path.read_text(encoding="utf-8") for path in (VAT_TUNG_KHOAN_MIGRATION, VAT_TUNG_KHOAN_ROLLBACK))
    everything = ("SELECT jsonb_build_object('functions',(SELECT jsonb_object_agg(oid::regprocedure::text,pg_get_functiondef(oid)||coalesce(proacl::text,'')) "
                  "FROM pg_proc WHERE pronamespace='sokhach'::regnamespace),'views',(SELECT jsonb_object_agg(viewname,definition) FROM pg_views "
                  "WHERE schemaname='sokhach'),'constraints',(SELECT jsonb_object_agg(conname,pg_get_constraintdef(oid)) FROM pg_constraint "
                  "WHERE conrelid='sokhach.customer_vat'::regclass),'columns',(SELECT jsonb_agg(attname ORDER BY attnum) FROM pg_attribute "
                  "WHERE attrelid='sokhach.customer_vat'::regclass AND attnum>0 AND NOT attisdropped))")
    before_vat = json.loads(copy.value(everything))
    copy.sql(vat_khoan)
    copy.sql(vat_khoan)
    copy.sql(bo_vat_khoan)
    after_vat = json.loads(copy.value(everything))
    require(after_vat == before_vat, "vat-tung-khoan rollback did not restore: "
            f"{[(k, x) for k in before_vat for x in (before_vat[k] if isinstance(before_vat[k], dict) else [k]) if before_vat[k] != after_vat[k]][:9]}")
    copy.sql(bo_vat_khoan)
    copy.sql(vat_khoan)
    # GIU-GHI-CHU-PHI-01: thay thân _change_trip_fees; nâng hai lượt, rollback trả đúng bản trước, rồi nâng lại. Catalog so ở dưới.
    fee_body = "SELECT md5(pg_get_functiondef('sokhach._change_trip_fees(bigint,bigint,text,text,jsonb,bigint,bigint,text,bigint)'::regprocedure))"
    before_note = copy.value(fee_body)
    giu_ghi_chu = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-giu-ghi-chu-phi.sql").read_text(encoding="utf-8")
    copy.sql(giu_ghi_chu)
    copy.sql(giu_ghi_chu)
    require(copy.value(fee_body) != before_note, "giu-ghi-chu-phi did not change the fee command")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-giu-ghi-chu-phi.rollback.sql").read_text(encoding="utf-8"))
    require(copy.value(fee_body) == before_note, "giu-ghi-chu-phi rollback did not restore the fee command")
    copy.sql(giu_ghi_chu)
    # THEO-BOOKING-01: cột booking của bản sửa chuyến, view và hàm lấy theo Sheet; nâng hai lượt, rollback trả view, hàm, cột về bản trước.
    # Đã có booking sửa theo Sheet thì rollback dừng.
    theo_booking = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-theo-booking.sql").read_text(encoding="utf-8")
    bo_theo_booking = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-23-v7-theo-booking.rollback.sql").read_text(encoding="utf-8")
    old_view = copy.value("SELECT pg_get_viewdef('sokhach.v_trip_current'::regclass)")
    copy.sql(theo_booking)
    copy.sql(theo_booking)
    copy.sql(bo_theo_booking)
    require(copy.value("SELECT pg_get_viewdef('sokhach.v_trip_current'::regclass)") == old_view, "theo-booking rollback left another view")
    copy.true("NOT EXISTS(SELECT FROM information_schema.columns WHERE table_schema='sokhach' AND table_name='trip_info_rev' "
              "AND column_name='booking')", "theo-booking rollback left the column")
    copy.sql(theo_booking)
    copy.rejects("BEGIN; SET LOCAL session_replication_role=replica; INSERT INTO sokhach.trip_info_rev(trip_id,customer_id,debt_month,status,"
                 "created_by_event,booking) VALUES (1,1,'2026-01-01','confirmed',1,'FAKE'); SET LOCAL session_replication_role=origin; "
                 + bo_theo_booking.replace("BEGIN;", "", 1), message="BOOKING_REVISIONS_IN_USE")
    # VAT-MOT-CHUYEN-01: bảng, lệnh bỏ VAT một chuyến và phép VAT mới; nâng hai lượt, rollback trả đúng mọi hàm và view, rồi nâng lại. Số tiền
    # và lúc rollback phải dừng kiểm ở check_vat_mot_chuyen_migration.
    mot_chuyen, bo_mot_chuyen = (path.read_text(encoding="utf-8") for path in (VAT_MOT_CHUYEN_MIGRATION, VAT_MOT_CHUYEN_ROLLBACK))
    before_skip = copy.value(everything)
    copy.sql(mot_chuyen)
    copy.sql(mot_chuyen)
    copy.sql(bo_mot_chuyen)
    require(json.loads(copy.value(everything)) == json.loads(before_skip), "vat-mot-chuyen rollback did not restore the functions and views")
    copy.true("to_regclass('sokhach.vat_skip_rev') IS NULL", "vat-mot-chuyen rollback left the table")
    copy.sql(bo_mot_chuyen)
    copy.sql(mot_chuyen)
    # SUA-PHIEU-01: thay ba hàm (edit_receipt_meta thêm tham số cuối); nâng hai lượt, rollback trả đúng ba bản trước, rồi nâng lại.
    three = ("SELECT string_agg(p.oid::regprocedure::text||md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,''),' ' ORDER BY p.proname,p.oid::regprocedure::text) "
             "FROM pg_proc p WHERE p.pronamespace='sokhach'::regnamespace AND p.proname IN ('edit_receipt_meta','guard_receipt_change','get_dashboard')")
    before_edit = copy.value(three)
    sua_phieu = (ROOT / "cong-no-web-handoff/tools/migrations/2026-12-26-v7-sua-phieu.sql").read_text(encoding="utf-8")
    copy.sql(sua_phieu)
    copy.sql(sua_phieu)
    require(copy.value(three) != before_edit and copy.value("SELECT count(*) FROM pg_proc WHERE proname='edit_receipt_meta'") == "1",
            "sua-phieu left the old command beside the new one")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-26-v7-sua-phieu.rollback.sql").read_text(encoding="utf-8"))
    require(copy.value(three) == before_edit, f"sua-phieu rollback did not restore the three functions: {before_edit} / {copy.value(three)}")
    copy.sql(sua_phieu)
    # THEO-BOOKING-01, bản 26/12/2026: chỉ thay resolve_sheet_conflict; nâng hai lượt, rollback trả đúng mọi hàm và view, rồi nâng lại.
    co_tien, bo_co_tien = (path.read_text(encoding="utf-8") for path in (THEO_BOOKING_TIEN_MIGRATION, THEO_BOOKING_TIEN_ROLLBACK))
    before_money = copy.value(everything)
    copy.sql(co_tien)
    copy.sql(co_tien)
    require(copy.value(everything) != before_money, "theo-booking-co-tien did not change the Sheet command")
    copy.sql(bo_co_tien)
    require(json.loads(copy.value(everything)) == json.loads(before_money), "theo-booking-co-tien rollback did not restore the functions and views")
    copy.sql(co_tien)
    # SK-001 (saw): sáu lệnh và hai hàm trong nhận saw, chữ ký cũ bị bỏ; nâng hai lượt, rollback trả đúng mọi hàm kèm quyền, rồi nâng lại.
    da_thay, bo_da_thay = (path.read_text(encoding="utf-8") for path in (SO_DA_THAY_MIGRATION, SO_DA_THAY_ROLLBACK))
    before_saw = json.loads(copy.value(everything))
    copy.sql(da_thay)
    copy.sql(da_thay)
    require(json.loads(copy.value(everything)) != before_saw, "so-da-thay did not change any function")
    copy.sql(bo_da_thay)
    require(json.loads(copy.value(everything)) == before_saw, "so-da-thay rollback did not restore the functions and grants")
    copy.sql(da_thay)
    # Chuỗi trên viết tay nên dễ thiếu file mới; migration chỉ đổi dữ liệu thì so catalog không phát hiện được.
    outside_chain = {"2026-10-16-ledger-f2f3.sql",  # DB legacy webdebit_ledger, không thuộc V7
                     "2026-10-24-v7-shipper.sql", "2026-10-26-v7-ledger-shipper-read.sql"}  # chạy ở cuối hàm này
    migrations = (ROOT / "cong-no-web-handoff/tools/migrations").glob("*.sql")
    not_applied = sorted(p.name for p in migrations if p.name not in outside_chain
                         and not p.name.endswith(".rollback.sql")
                         and p.read_text(encoding="utf-8") not in applied)
    require(not not_applied, f"add to the check_migration chain in deploy order: {not_applied}")
    require(copy.value("SELECT jsonb_agg(row_to_json(s)) FROM (SELECT c.id,v.debt_month,v.outstanding_vnd "
                       "FROM sokhach.customer c LEFT JOIN sokhach.v_outstanding_month v ON v.customer_id=c.id ORDER BY c.id,v.debt_month) s") == snapshot,
            "migration changed fake 236-customer balances")
    for what, query in (
        ("function definitions", "SELECT jsonb_object_agg(oid::regprocedure::text,pg_get_functiondef(oid)) "
                                 "FROM pg_proc WHERE pronamespace='sokhach'::regnamespace"),
        ("columns", "SELECT jsonb_object_agg(table_name||'.'||column_name,jsonb_build_array(data_type,is_nullable,column_default)) "
                    "FROM information_schema.columns WHERE table_schema='sokhach'"),
        ("views", "SELECT jsonb_object_agg(viewname,definition) FROM pg_views WHERE schemaname='sokhach'"),
        ("constraints", "SELECT jsonb_object_agg(conrelid::regclass::text||'.'||conname,pg_get_constraintdef(oid)) "
                        "FROM pg_constraint WHERE connamespace='sokhach'::regnamespace"),
        # Audit SQL 23/11/2026 (F1): trigger (kèm cờ bật/tắt) và index cũng phải như bản cài mới.
        ("triggers", "SELECT jsonb_object_agg(tgrelid::regclass::text||'.'||tgname,pg_get_triggerdef(oid)||' '||tgenabled::text) "
                     "FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN "
                     "(SELECT oid FROM pg_class WHERE relnamespace='sokhach'::regnamespace)"),
        ("indexes", "SELECT jsonb_object_agg(indexrelid::regclass::text,pg_get_indexdef(indexrelid)) FROM pg_index "
                    "WHERE indrelid IN (SELECT oid FROM pg_class WHERE relnamespace='sokhach'::regnamespace)"),
    ):
        migrated, fresh = json.loads(copy.value(query)), json.loads(pg.value(query))
        if what == "views":
            # SELECT * trong LATERAL của v_trip_current bung theo thứ tự cột vật lý: cột thêm bằng ALTER nằm cuối,
            # schema mới có thể đặt giữa. View bên ngoài đọc theo tên nên chỉ so tập cột của danh sách bung đó.
            migrated, fresh = ({k: re.sub(r"SELECT (?:x\.\w+,\s+)+x\.\w+",
                                          lambda m: "SELECT " + ",".join(sorted(re.findall(r"x\.\w+", m[0]))), v)
                                for k, v in side.items()} for side in (migrated, fresh))
        differ = sorted(k for k in migrated.keys() | fresh.keys() if migrated.get(k) != fresh.get(k))
        require(not differ, f"migration {what} differ from fresh schema: {differ}")
    copy.sql("CREATE ROLE v7_loader LOGIN IN ROLE sokhach_owner; "
             f"REVOKE CONNECT ON DATABASE {db} FROM PUBLIC; GRANT CONNECT ON DATABASE {db} TO v7_loader,v7_app")
    checker = (ROOT / "cong-no-web-handoff/tools/v7_post_deploy_check.sql").read_text(encoding="utf-8")
    # Bảng băm của release (v7_schema_snapshot.py sinh từ bản cài mới): checker đọc bằng `cat` như trên hao, nên chép vào container.
    manifest = (ROOT / "cong-no-web-handoff/tools/v7_catalog_manifest.json").read_text(encoding="utf-8")
    run(["docker", "exec", "-i", pg.name, "sh", "-c", "cat > /tmp/v7_catalog_manifest.json"], input_text=manifest)
    copy.sql(f"\\set db_v7 {db}\n\\set loader_role v7_loader\n\\set expect_customers 236\n"
             "\\set manifest /tmp/v7_catalog_manifest.json\n" + checker)
    # Chạy lại một migration cũ kéo hàm khác về bản cũ (audit SQL F1): checker phải đỏ và chỉ đúng tên hàm, rồi xanh khi nâng lại.
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-19-v7-audit-kien-truc.sql").read_text(encoding="utf-8"))
    copy.rejects(f"\\set db_v7 {db}\n\\set loader_role v7_loader\n\\set manifest /tmp/v7_catalog_manifest.json\n" + checker,
                 message="catalog differs from repo manifest: functions (2): edit_trip_info(bigint,bigint,text,bigint,text,text), record_mark(jsonb);")
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-23-v7-audit-sql.sql").read_text(encoding="utf-8"))
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-23-v7-dieu-chinh-theo-gia.sql").read_text(encoding="utf-8"))
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-23-v7-so-gon.sql").read_text(encoding="utf-8"))
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-25-v7-thang-hien-tai.sql").read_text(encoding="utf-8"))  # SK-C1: get_ledger hiện hành
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-gom-no-chuyen.sql").read_text(encoding="utf-8"))  # gom nợ chuyến: bản hiện hành
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so.sql").read_text(encoding="utf-8"))  # VAT-SO-01: bản hiện hành
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so-goc.sql").read_text(encoding="utf-8"))  # VAT-SO-02: bản hiện hành
    copy.sql((ROOT / "cong-no-web-handoff/tools/migrations/2026-12-01-v7-so-doc-nhanh.sql").read_text(encoding="utf-8"))  # SO-DOC-NHANH: get_ledger hiện hành
    copy.sql(so_sanh_hang)  # v_vat_row_legacy hiện hành (vat-so-goc ở trên dựng lại bản so sánh hàng)
    copy.sql(cuoc_tau)  # COT-CUOC-TAU-01: get_ledger hiện hành
    copy.sql(qua_khoa)  # BO-KHOA-THANG-01: _month_open, set_customer_vat, get_ledger, get_price_status hiện hành
    copy.sql(ngay_thu)  # NGAY-THU-GOC-01: _change_legacy, get_ledger, get_dashboard_debt, get_receipt_book hiện hành
    copy.sql(tra_ho)  # CUOC-TAU-TRA-HO-01: _vat_exempt, _change_fee_type, _change_legacy, get_ledger hiện hành
    copy.sql(anh)  # GHI-CHU-KHACH-01: _mark_json, record_mark hiện hành
    copy.sql(vat_khoan)  # VAT-SO-03: phép VAT, bốn hàm đọc, xem trước và lệnh đặt VAT hiện hành
    copy.sql(mot_chuyen)  # VAT-MOT-CHUYEN-01: phép VAT, get_ledger, xem trước hiện hành
    copy.sql(sua_phieu)  # SUA-PHIEU-01: get_dashboard hiện hành
    copy.sql(da_thay)  # SK-001: bỏ chữ ký cũ vừa sống lại, _begin_command và các lệnh nhận saw hiện hành
    copy.sql(f"\\set db_v7 {db}\n\\set loader_role v7_loader\n\\set manifest /tmp/v7_catalog_manifest.json\n" + checker)
    # MIGRATION-GHI: lệnh áp có ghi bảng chạy thật trên DB vừa nâng (sao lưu, cùng giao dịch, ghi bù, từ chối chạy lại).
    check_migrate_tool(pg, db)
    # Loader conflict/retry and balance checks use isolated reference-only cutover.
    copy.sql("ALTER TABLE sokhach.baseline_trip_ref DISABLE TRIGGER baseline_trip_ref_immutable; "
             "DELETE FROM sokhach.baseline_trip_ref; "
             "ALTER TABLE sokhach.baseline_trip_ref ENABLE TRIGGER baseline_trip_ref_immutable; "
             "SELECT 1")
    from v7_load_direct import DirectPg
    refs = [("ALT:FAKE:20260101", "FAKE", "2026-01-01")]
    direct = DirectPg("/var/run/postgresql", db, "v7_loader", psql_command=pg.psql_command())
    try:
        require(apply(direct, refs, "a" * 64, 1) == "LOADED", "loader failed")
        # Temp table is per-call; drop before exercising idempotent retry in same transaction.
        direct.sql("DROP TABLE incoming_refs")
        require(apply(direct, refs, "a" * 64, 1) == "UNCHANGED", "loader retry duplicated")
        direct.close(commit=True)
    except Exception:
        direct.close()
        raise
    rejected = DirectPg("/var/run/postgresql", db, "v7_loader", psql_command=pg.psql_command())
    try:
        try:
            apply(rejected, refs, "b" * 64, 1)
        except LoadError:
            pass
        else:
            raise HarnessError("wrong manifest accepted")
    finally:
        rejected.close()
    require(copy.value("SELECT count(*) FROM sokhach.baseline_trip_ref") == "1", "loader failure changed references")
    # A legacy trip without container gets no reference: counted via skipped, never silently dropped.
    copy.sql("ALTER TABLE sokhach.legacy_row DISABLE TRIGGER legacy_row_insert_guard; "
             "INSERT INTO sokhach.legacy_row(customer_id,cutover_id,debt_month,kind,display,source_tab,source_row,created_by_event) "
             "VALUES (1,1,'2026-01-01','trip','{\"fake\":true,\"container\":\"\",\"date\":null}','FAKE',9,1); "
             "ALTER TABLE sokhach.legacy_row ENABLE TRIGGER legacy_row_insert_guard")
    for skipped, expect in ((0, None), (1, "UNCHANGED")):
        nocontainer = DirectPg("/var/run/postgresql", db, "v7_loader", psql_command=pg.psql_command())
        try:
            try:
                got = apply(nocontainer, refs, "a" * 64, 1, skipped)
            except LoadError:
                got = None
        finally:
            nocontainer.close()
        require(got == expect, f"no-container legacy trip handling wrong for skipped={skipped}")
    require(copy.value("SELECT count(*) FROM sokhach.baseline_trip_ref") == "1", "no-container trip got a reference")
    check_dedup(copy)
    # Reproduce deployment order: the locked-trip migration replaced the earlier shipper reader.
    shipper = (ROOT / "cong-no-web-handoff/tools/migrations/2026-10-24-v7-shipper.sql").read_text(encoding="utf-8")
    ledger_shipper = (ROOT / "cong-no-web-handoff/tools/migrations/2026-10-26-v7-ledger-shipper-read.sql").read_text(encoding="utf-8")
    reader = "pg_get_functiondef('sokhach.get_ledger(bigint)'::regprocedure)"
    balances = "SELECT jsonb_agg(row_to_json(s)) FROM (SELECT c.id,v.debt_month,v.outstanding_vnd "
    balances += "FROM sokhach.customer c LEFT JOIN sokhach.v_outstanding_month v ON v.customer_id=c.id ORDER BY c.id,v.debt_month) s"
    before_repair = copy.value(balances)
    copy.sql(shipper)
    copy.sql(LOCKED_TRIP_MIGRATION.read_text(encoding="utf-8"))
    copy.true(f"position('shipper' in {reader})=0", "locked-trip migration did not reproduce missing shipper")
    copy.sql(ledger_shipper)
    copy.sql(ledger_shipper)  # read-only function repair is idempotent
    copy.true(f"position('shipper' in {reader})>0", "ledger reader still omits shipper")
    copy.sql(SYNC_MIGRATION.read_text(encoding="utf-8"))
    copy.true(f"position('shipper' in {reader})>0", "write sync migration lost shipper reader")
    require(copy.value(balances) == before_repair,
            "shipper reader repair changed fake balances")
    copy.sql(da_thay)  # các migration cũ vừa chạy lại kéo chữ ký cũ về; các ca dưới gọi lệnh không saw
    # Mốc đã có từ VAT-SO-01: tháng khóa hoặc khoản đúng 8% đơn giá thì migration không được ghi.
    check_vat_so_goc_migration(copy)
    check_vat_tung_khoan_migration(copy)
    check_vat_mot_chuyen_migration(copy)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--list", action="store_true", help="list cases without Docker")
    ap.add_argument("--report", type=Path, help="write JSON report")
    ap.add_argument("--migration-test", action="store_true")
    ap.add_argument("--m2-11-only", action="store_true", help="focused development checks")
    ap.add_argument("--fee-migration-only", action="store_true", help="focused PR-A migration checks")
    ap.add_argument("--sheet-keep-only", action="store_true", help="focused row-scoped Sheet keep checks")
    ap.add_argument("--bang-thu-only", action="store_true", help="focused receipt book checks")
    ap.add_argument("--tao-so-only", action="store_true", help="focused machine-created book checks")
    ap.add_argument("--khach-web-only", action="store_true", help="focused web-created book and booking name checks")
    ap.add_argument("--activity-only", action="store_true", help="focused activity-by-day checks")
    ap.add_argument("--vat-only", action="store_true", help="focused per-book VAT checks (VAT-SO-01)")
    ap.add_argument("--giay-nho-only", action="store_true", help="focused customer note picture checks (GHI-CHU-KHACH-01)")
    ap.add_argument("--theo-booking-only", action="store_true", help="focused Sheet booking and date checks (THEO-BOOKING-01)")
    ap.add_argument("--ghi-chu-only", action="store_true", help="focused cell note checks (GHI-CHU-CHUYEN-01)")
    ap.add_argument("--bao-cao-thang-only", action="store_true", help="focused month report trip price checks (BAO-CAO-THANG-03)")
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--expect-red", action="store_true", default=True,
                      help="default: missing command functions may fail")
    mode.add_argument("--strict", action="store_true", help="require every case to pass")
    args = ap.parse_args()
    selected = [c for c in CASES if (not args.m2_11_only or c["id"] == "7.24")
                and (not args.sheet_keep_only or c["id"] == "VCL-GIU.01")
                and (not args.bang_thu_only or c["id"] == "BANG-THU.01")
                and (not args.tao_so_only or c["id"] == "MAY-TAO-SO.01")
                and (not args.khach_web_only or c["id"] == "KHACH-WEB.01")
                and (not args.activity_only or c["id"] == "HOAT-DONG.01")
                and (not args.vat_only or c["id"].startswith("VAT-SO."))
                and (not args.bao_cao_thang_only or c["id"] == "BAO-CAO-THANG.03")
                and (not args.giay_nho_only or c["id"] in ("GIAY-NHO.01", "ZALO-GROUP.01"))
                and (not args.ghi_chu_only or c["id"] == "GHI-CHU.01")
                and (not args.theo_booking_only or c["id"] == "THEO-BOOKING.01")
                and (not args.fee_migration_only or c["id"] == "CSM.03")]
    if args.list:
        for c in CASES:
            print(f"{c['id']}\t{c['label']}\t{c['title']}")
        return 0
    run_id = uuid.uuid4().hex
    name = f"webdebit-v7-test-{run_id}"
    volume = name
    report = {"run_id": run_id, "image": IMAGE, "schema": str(SCHEMA),
              "schema_sha256": hashlib.sha256(SCHEMA.read_bytes().replace(b"\r\n", b"\n")).hexdigest(),
              "functions": str(FUNCTIONS),
              "functions_sha256": hashlib.sha256(FUNCTIONS.read_bytes().replace(b"\r\n", b"\n")).hexdigest(),
              "sql_hash_normalization": "CRLF to LF",
              "cases": [], "cleanup": "not_started"}
    volume_created = False
    container_id = None
    fatal = None
    try:
        require(shutil.which("docker") is not None, "Docker CLI unavailable")
        run(["docker", "volume", "create", "--label", f"{LABEL_TEST}={LABEL_VALUE}",
             "--label", f"{LABEL_RUN}={run_id}", volume])
        volume_created = True
        inspect_volume(volume, run_id)
        run(["docker", "run", "--detach", "--name", name, "--label", f"{LABEL_TEST}={LABEL_VALUE}",
             "--label", f"{LABEL_RUN}={run_id}", "--network", "none", "--volume",
             f"{volume}:/var/lib/postgresql", "--env", "POSTGRES_HOST_AUTH_METHOD=trust", IMAGE], timeout=240)
        container_id = inspect_owned(name, volume, run_id)
        require(container_id is not None, "container absent after Docker run")
        report["container_id"] = container_id
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            logs = run(["docker", "logs", name], check=False, timeout=10)
            if "PostgreSQL init process complete; ready for start up." in logs.stdout + logs.stderr:
                break
            time.sleep(0.25)  # readiness polling only; never contention evidence
        else:
            raise HarnessError("PostgreSQL init marker timed out")
        # The init marker precedes the final restart; wait until the server accepts connections.
        while time.monotonic() < deadline:
            if run(["docker", "exec", name, "pg_isready", "-U", "postgres"], check=False, timeout=10).returncode == 0:
                break
            time.sleep(0.25)  # readiness polling only; never contention evidence
        else:
            raise HarnessError("PostgreSQL readiness timed out")
        pg = Pg(name, run_id)
        require(pg.sql("SELECT current_database()", database="postgres").stdout.strip() == "postgres",
                "unexpected initial database")
        inspect_owned(name, volume, run_id, container_id)
        inspect_volume(volume, run_id)
        pg.sql(f"CREATE DATABASE {DATABASE}", database="postgres")
        marker = f"codex_v7_run_id={run_id}"
        pg.sql(f"COMMENT ON DATABASE {DATABASE} IS '{marker}'")
        require(pg.value("SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()") == marker,
                "database marker mismatch")
        inspect_owned(name, volume, run_id, container_id)
        inspect_volume(volume, run_id)
        run(["docker", "exec", "-i", *pg.env, name, "psql", "-X", "-v", "ON_ERROR_STOP=1",
             "-U", "postgres", "-d", DATABASE], input_text=SCHEMA.read_text(encoding="utf-8"))
        run(["docker", "exec", "-i", *pg.env, name, "psql", "-X", "-v", "ON_ERROR_STOP=1",
             "-U", "postgres", "-d", DATABASE], input_text=FUNCTIONS.read_text(encoding="utf-8"))
        pg.sql(SHEET_MIGRATION.read_text(encoding="utf-8"))
        report["postgres_version"] = pg.value("SHOW server_version")
        pg.sql("CREATE ROLE v7_app LOGIN IN ROLE sokhach_app; CREATE ROLE v7_reader LOGIN IN ROLE sokhach_reader")
        if args.migration_test:
            check_migration(pg)
            report["migration"] = "pass"
        seed(pg)
        # Existing schema checks share customer 1; run before isolated behavioral books.
        ordered = sorted(selected, key=lambda c: 0 if c["label"] == "SCHEMA" else 1)
        for c in ordered:
            row = {"id": c["id"], "label": c["label"], "result": "fail", "reason": ""}
            try:
                if c["label"] == "SKIPPED_OPEN":
                    row.update(result="skipped", reason=c["open_reason"])
                elif c["label"] in ("NEEDS_FUNCTION", "BEHAVIOR"):
                    missing = [f for f in c["functions"] if pg.value(
                        f"SELECT count(*) FROM pg_proc WHERE pronamespace='sokhach'::regnamespace AND proname='{f}'") == "0"]
                    if missing:
                        row["reason"] = "function does not exist: " + ", ".join(missing)
                    else:
                        require(c["check"] in CHECKS, "function present but no behavioral assertion")
                        row["executed"] = True
                        evidence = CHECKS[c["check"]](pg)
                        row.update(result="pass", reason=evidence or "PostgreSQL behavioral assertion passed")
                else:
                    evidence = CHECKS[c["check"]](pg)
                    row.update(result="pass", reason=evidence or "PostgreSQL schema assertion passed")
            except (HarnessError, OSError, ValueError, KeyError, TypeError, AssertionError,
                    subprocess.TimeoutExpired) as exc:
                row["reason"] = str(exc)
            report["cases"].append(row)
        position = {c["id"]: i for i, c in enumerate(CASES)}
        report["cases"].sort(key=lambda row: position[row["id"]])
    except (HarnessError, OSError, ValueError) as exc:
        fatal = str(exc)
        report["error"] = fatal
    finally:
        try:
            owned = inspect_owned(name, volume, run_id, container_id) if volume_created else None
            if owned:
                run(["docker", "rm", "--force", owned])
            if volume_created:
                inspect_volume(volume, run_id)
                run(["docker", "volume", "rm", volume])
            report["cleanup"] = "verified_and_removed" if volume_created else "nothing_created"
        except (HarnessError, OSError, ValueError) as exc:
            report["cleanup"] = "failed: " + str(exc)
            fatal = str(exc)
        if len(report["cases"]) < len(selected):
            done = {c["id"] for c in report["cases"]}
            for c in selected:
                if c["id"] not in done:
                    report["cases"].append({
                        "id": c["id"], "label": c["label"],
                        "result": "skipped" if c["label"] == "SKIPPED_OPEN" else "fail",
                        "reason": c["open_reason"] if c["label"] == "SKIPPED_OPEN"
                        else "harness did not reach case: " + (fatal or "unknown setup failure")})
        counts = {label: {result: sum(c["label"] == label and c["result"] == result for c in report["cases"])
                          for result in ("pass", "fail", "skipped")}
                  for label in ("SCHEMA", "BEHAVIOR", "NEEDS_FUNCTION", "SKIPPED_OPEN")}
        report["summary"] = counts
        report["exit_code"] = int(bool(fatal) or len(report["cases"]) != len(selected)
                                  or any(c["result"] != "pass" for c in report["cases"]
                                         if args.strict or c["label"] in ("SCHEMA", "BEHAVIOR")
                                         or c.get("executed")))
        if args.report:
            args.report.parent.mkdir(parents=True, exist_ok=True)
            args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return report["exit_code"]


if __name__ == "__main__":
    sys.exit(main())
