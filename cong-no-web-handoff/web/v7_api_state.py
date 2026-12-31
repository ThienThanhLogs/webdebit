"""Đối tượng sống suốt tiến trình API V7, chỉ trong RAM: người đang mở trang, bộ nhớ đọc, luồng tính sẵn, hộp ngoại lệ.

Tách từ `v7_ledger_api.py` 9/12/2026. Module khác đọc các tên này qua `v7_api_state.<TÊN>` lúc gọi, không `from … import`:
test thay cả đối tượng (`patch.object(v7_api_state, "READS", …)`) thì mọi đường gọi đều thấy bản thay.
"""

from __future__ import annotations

import os
import time
from typing import cast

import v7_api_sheet
import v7_inbox
import v7_missing_fees
import v7_presence
import v7_read_cache
import v7_read_warm
import v7_read_warm_books
import v7_sheet_refresh
from v7_api_sheet import ledger_projections
from v7_psql import Psql

PRESENCE = v7_presence.Presence()   # PRESENCE-01: chỉ trong RAM của tiến trình
READS = v7_read_cache.ReadCache()   # HIEU-NANG-01: kết quả đọc nặng theo dấu dữ liệu, chỉ cho GET
WARMER = v7_read_warm.Warmer(READS)   # HIEU-NANG-03: tính sẵn Tổng quan sau lệnh ghi và khi dữ liệu đổi


def full_ledger(runner: Psql, payload: dict, actor: str) -> dict:
    """GET sổ đầy đủ: số sổ qua bộ nhớ theo sổ, rồi tám phần chiếu qua bộ nhớ chiếu. Luồng tính sẵn sổ (HIEU-NANG-04) gọi đúng
    hàm này nên lượt mở sổ của người dùng sau đó trúng cả hai bộ nhớ."""
    stamp = READS.current_stamp(runner, actor)   # trước khi đọc sổ: bộ nhớ chiếu khóa theo dấu này (attach_projections)
    return v7_api_sheet.attach_projections(runner, READS.run(runner, "get_ledger", payload, actor), actor, READS, stamp)


# HIEU-NANG-04: tính sẵn các sổ vừa có người mở khi phần chiếu trượt (lệnh ghi, lượt chụp Sheet, máy khác ghi DB, khởi động).
BOOKS = v7_read_warm_books.BookWarmer(
    stamp=lambda runner: READS.current_stamp(runner, v7_read_warm.ACTOR, fresh=True),
    sources=v7_api_sheet.projection_sources,
    warm=lambda runner, customer_id: full_ledger(cast(Psql, runner), {"customer_id": customer_id}, v7_read_warm.ACTOR))


# BAO-THIEU-PHI-01: chuyến có thể thiếu phí, chỉ đọc; đi kèm hộp việc ở `inbox_view`.
MISSING_FEES = v7_missing_fees.MissingFees(
    lambda: v7_api_sheet.cached_load(v7_api_sheet.load_insurance_snapshot, v7_api_sheet.INSURANCE_SNAPSHOT_PATH),
    v7_api_sheet.INSURANCE_INDEX)


# Hộp ngoại lệ P1 (specs/v7-hop-ngoai-le-p1.md): kết quả chiếu của mọi sổ, tính nền, chỉ trong RAM của tiến trình.
def _inbox_projections(runner, ledger, actor):
    """Hộp thư chiếu thẳng, không qua bộ nhớ chiếu của GET, và không mang cờ nội bộ `_projection_failed`."""
    body = ledger_projections(runner, ledger, actor)
    body.pop("_projection_failed", None)
    MISSING_FEES.note(runner, ledger, actor)
    return body


INBOX = v7_inbox.Inbox(
    _inbox_projections,
    lambda: (v7_api_sheet.SHEET_SNAPSHOT_PATH, v7_api_sheet.PRICE_SNAPSHOT_PATH, v7_api_sheet.PS_SNAPSHOT_PATH)
    # road.json (chuyến bộ, NGUON-CHUYEN-01) chỉ có khi runner bật: thiếu file không được làm hộp thành "chưa đọc được".
    + tuple(path for path in (v7_api_sheet.ROAD_SNAPSHOT_PATH,) if os.path.exists(path)),
    # Giờ "Sheet lúc …" ở Việc cần làm: cùng bộ bản chụp với nút Làm mới và /healthz (R1). Đã thôi Sheet sổ nợ thì `prices.json` đứng
    # yên; tính theo cặp cũ thì đồng hồ kẹt ở giờ 30/11 (diễn tập tắt máy trên bản sao, 29/11/2026).
    lambda: v7_sheet_refresh.status(v7_api_sheet.SHEET_REFRESH_PATH, v7_api_sheet.refresh_snapshot_paths(), time.time()),
    insurance=v7_api_sheet.insurance_orphans) # BAO-HIEM-ZALO-01: không vào khóa làm mới của hộp (bản chụp riêng)
INBOX.on_written = PRESENCE.mark_changed   # SO-DOI-TUC-THI-01: máy dán chuyến, ghi giá, khóa lại tháng cũng báo trang


def inbox_view(runner: Psql) -> dict:
    """GET /api/v7/inbox. Hộp việc trước: nó đọc lại sổ vừa ghi, nên phí vừa nhập hết dòng nhắc ngay trong lượt này."""
    return {**INBOX.view(runner), "missing_fees": MISSING_FEES.view()}
