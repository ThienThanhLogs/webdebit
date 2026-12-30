#!/usr/bin/env python3
"""Lượt so sổ web với booking mỗi giờ (DU-CHUYEN-01), từ khi thôi theo Sheet sổ nợ (WEB-CHINH-01, tắt máy ngày 1/12/2026).

Chạy trên hao dưới timer `v7-reconcile-auto` (giữ tên unit để máy canh và trang Máy chạy không đổi), và khi quản lý bấm tính lại ở trang
Doanh thu (unit `v7-doanh-thu-tinh-lai.path`), cùng biến môi trường bản chụp
booking của `sheet-sync.env`:

    v7_booking_web_hourly.py [--output /var/lib/webdebit-sheet-sync/booking-web.json]

Chỉ đọc DB (sổ mọi khách) và hai bản chụp booking (`snapshot.json` biển, `road.json` bộ); ghi `booking-web.json` và
`booking-report-web.json`, `doanh-thu.json` (mode 600). Không nạp mã đọc Sheet sổ nợ: loader sổ gốc, runner giá (đợt 1 của
specs/go-ma-theo-sheet-so-no.md, test giữ; lượt đối soát cũ `v7_reconcile_auto.py` gỡ ở đợt 2). Stdout chỉ có số đếm.
Biến `WEBDEBIT_BOOKING_CHECK=off` tắt nhanh không cần release mới.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

import v7_booking_check as booking_check
from v7_revenue_report import ledger_money

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))
import v7_revenue_refresh
from v7_book_match import targets
from v7_psql import PsqlDirect

ACTOR = "doi-soat-tu-dong"   # chỉ đọc; cùng tên người đọc với lượt đối soát cũ
MAX_ROUNDS = 3   # bấm liên tục trong lúc chạy cũng không giữ lượt này mãi


def read_money(ledger: dict) -> dict:
    """Tiền cho Doanh thu. Đọc không được thì trả mã lỗi: lượt so booking vẫn chạy, `write_revenue` giữ file cũ."""
    try:
        return ledger_money(ledger)
    except Exception as exc:  # noqa: BLE001  (lỗi thành mã, không in dữ liệu)
        return {"error": booking_check.failure_code(exc)}


def read_books(db) -> list[dict]:
    """Sổ mọi khách kèm chuyến (`targets` của `get_ledger`), dạng `booking_check.web_rows` cần, và tiền cho Doanh thu. Chỉ đọc."""
    books = []
    for row in db.run("list_customers", {}, ACTOR).get("customers", []):
        ledger = db.run("get_ledger", {"customer_id": row["id"]}, ACTOR)
        books.append({"id": row["id"], "name": row["name"], "transport_mode": row.get("transport_mode"), "commodity": row.get("commodity"),
                      "trips": targets(ledger), "money": read_money(ledger)})
    return books


def run(args: argparse.Namespace) -> int:
    """Một lượt: đọc sổ, ghép với booking, ghi kết quả. Lỗi ghép thành mã trong `booking-web.json` (giữ kết quả lượt đạt trước) và
    thoát 2 để máy canh thấy.

    Giờ của kết quả là lúc bắt đầu đọc sổ: giá nhập trong lúc đang đọc có thể chưa vào. Vì vậy ai bấm "tính lại" ở trang Doanh thu giữa lượt
    (kể cả lượt theo giờ) thì chạy thêm một lượt ngay, không trông vào unit `.path`: lúc service đang chạy nó có thể bỏ qua tín hiệu."""
    if not args.booking_check:
        print(json.dumps({"ok": True, "mode": "booking-only", "booking_web": {"skipped": "OFF"}}))
        return 0
    signal = args.output.parent / v7_revenue_refresh.SIGNAL
    for _ in range(MAX_ROUNDS):
        started, now = time.monotonic(), booking_check.now_vn()
        books = read_books(PsqlDirect(args.socket_dir, args.database, args.db_user))
        result = booking_check.run_web_safely(books, args.output, args.snapshot, args.road, now)
        print(json.dumps({"ok": "error" not in result, "mode": "booking-only", "booking_web": result, "seconds": round(time.monotonic() - started)}))
        if not v7_revenue_refresh.pending(signal, now.isoformat(timespec="milliseconds")):
            break
    return 2 if "error" in result else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--output", type=Path, default=booking_check.FOLDER / "booking-web.json",
                        help="kết quả so sổ web (API đọc); báo cáo tháng ghi cạnh nó (booking-report-web.json)")
    parser.add_argument("--socket-dir", default="/var/run/postgresql")
    parser.add_argument("--database", default="webdebit_v7")
    parser.add_argument("--db-user", default="v7_app")
    parser.add_argument("--snapshot", type=Path, default=Path(os.getenv("WEBDEBIT_SNAPSHOT_PATH") or booking_check.FOLDER / "snapshot.json"))
    parser.add_argument("--road", type=Path, default=Path(os.getenv("WEBDEBIT_ROAD_SNAPSHOT_PATH") or booking_check.FOLDER / "road.json"))
    args = parser.parse_args(argv)
    args.booking_check = os.getenv("WEBDEBIT_BOOKING_CHECK", "on") != "off"
    return run(args)


if __name__ == "__main__":
    raise SystemExit(main())
