#!/usr/bin/env python3
"""CRD-001: mỗi đêm lưu ETA và chữ gốc của cột "HOLD - NHẢ" trong file booking (specs/luu-giu-nha-moi-dem.md).

Usage: --booking-id ID --credentials SERVICE_ACCOUNT.json --output-dir /var/lib/webdebit-sheet-sync/giu-nha

File booking chỉ có trạng thái hôm nay và bản chụp 15 phút bị ghi đè, nên không ai biết container bị giữ từ bao giờ hay ETA đã dời mấy
lần. Mỗi ngày (giờ VN) một file `YYYY-MM-DD.json.gz`; chạy lại trong ngày thì thay file của ngày đó, file ngày khác không đụng tới.

Chỉ đọc Google Sheets, không mở DB, không suy ra đang giữ hay đã nhả: lưu chữ người ta gõ, nghĩa để bước đọc sau quyết.
- `hold`, `eta_raw`, `etd_raw` là chữ hiện ở chính ô đó trên Sheet ("28.12", không có năm); "" là ô trống, null là tab không có cột (không biết).
- `eta`, `etd` là ngày máy đọc được, lấy theo nhóm cùng tàu như bản chụp (`follow_ship`); "" có thể là chữ không đọc ra ngày hay tàu dời
  quá xa ngày đóng, năm 1900 là ô gõ số chứ không phải ngày, nên phải xem cùng hai cột chữ gốc.
- Chạy ba lượt mỗi tối: lượt sau lỗi, hay thiếu tab hoặc cột mà lượt trước có, thì giữ file của lượt trước và thoát mã 1.
- Tab thiếu cột thì vẫn lưu phần đọc được, ghi vào `missing` và thoát mã 1; máy canh đọc `missing` để báo.
- Không đọc được file, hay không có dòng nào, thì không ghi gì và thoát mã 1.
File có số container: ngoài Git, mode 600; không có tên khách, không có giá. Stdout chỉ có số đếm.
"""
from __future__ import annotations

import argparse
import datetime as dt
import gzip
import json
import os
import sys
import tempfile
import urllib.error
import urllib.request
import zlib
from collections.abc import Callable
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import booking_file_source as booking
import sheet_sync_runner as runner

VN = ZoneInfo("Asia/Ho_Chi_Minh")
DEFAULT_DIR = "/var/lib/webdebit-sheet-sync/giu-nha"
HOLD_HEADER = "HOLD - NHẢ"
COPIED = ("container", "booking", "vessel")


def tab_rows(tab: str, grid: list[list[str]], shown: list[list[Any]], struck: list[int]) -> tuple[list[dict[str, Any]], list[str]]:
    """Dòng có số cont hoặc booking của một tab tháng, và tên các cột cần lưu mà tab không có."""
    parsed, _ = booking.parse_month_rows(tab, grid, struck)
    if not parsed:
        return [], []
    header = [booking.header_name(cell) for cell in grid[0]]
    missing = [name for name in (HOLD_HEADER, "ETD", "ETA") if name not in header]

    def typed(line: int, name: str) -> str | None:
        return None if name in missing else booking.cell_text(booking._cell(shown, line - 1, header.index(name)))

    rows = []
    for row in parsed:
        if not (row["container"] or row["booking"]):
            continue   # bảng đếm cuối tab
        line = int(row["source_line"])
        rows.append({
            "tab": tab.strip(), "line": line, **{field: row[field] for field in COPIED}, "date": row["event_date"],
            "etd": None if "ETD" in missing else row["etd"], "eta": None if "ETA" in missing else row["eta"],
            "etd_raw": typed(line, "ETD"), "eta_raw": typed(line, "ETA"), "hold": typed(line, HOLD_HEADER),
            "struck": bool(row.get("struck")),
        })
    return rows, missing


def read_day(booking_id: str, access_token: str, now: dt.datetime,
             opener: Callable[..., Any] = urllib.request.urlopen) -> dict[str, Any]:
    tabs = booking.month_tabs(booking.sheet_titles(booking_id, access_token, opener))
    if not tabs:
        raise ValueError("booking month tabs missing")
    grids, struck, (shown, *_) = booking.read_grids(booking_id, access_token, opener, tabs, booking.MONTH_RANGE)
    rows: list[dict[str, Any]] = []
    missing: dict[str, list[str]] = {}
    for tab, grid, cells, lines in zip(tabs, grids, shown, struck, strict=True):
        found, absent = tab_rows(tab, grid, cells, lines)
        rows += found
        if absent:
            missing[tab.strip()] = absent
    if not rows:
        raise ValueError("booking file has no container rows")
    local = now.astimezone(VN)
    return {"version": 1, "day": local.date().isoformat(), "read_at": local.isoformat(timespec="seconds"), "missing": missing, "rows": rows}


def known(day: dict[str, Any]) -> set[tuple[str, str]]:
    """Các cặp (tab, cột) mà bản lưu đọc được."""
    return {(tab, name) for tab in {row["tab"] for row in day["rows"]} for name in (HOLD_HEADER, "ETD", "ETA")
            if name not in day["missing"].get(tab, ())}


def poorer(day: dict[str, Any], folder: Path) -> bool:
    """Bản mới thiếu tab hay cột mà file cùng ngày đang có: đè lên là mất hẳn phần đó."""
    try:
        saved = json.loads(gzip.decompress((folder / f"{day['day']}.json.gz").read_bytes()))
        return bool(known(saved) - known(day))
    except (OSError, EOFError, ValueError, KeyError, TypeError, AttributeError, zlib.error):
        return False   # chưa có file, hay file hỏng thì cứ thay


def write_day(day: dict[str, Any], folder: Path) -> Path:
    """Ghi nguyên một lần: máy canh và gói sao lưu không bao giờ gặp file dở."""
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    target = folder / f"{day['day']}.json.gz"
    data = json.dumps(day, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    descriptor, name = tempfile.mkstemp(dir=folder, prefix=".giu-nha-")   # mkstemp tạo sẵn mode 600
    temporary = Path(name)
    try:
        with os.fdopen(descriptor, "wb") as stream:
            stream.write(gzip.compress(data, mtime=0))
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)
    return target


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Save today's ETA and hold text of the booking file")
    parser.add_argument("--credentials", default=os.getenv("WEBDEBIT_GOOGLE_CREDENTIALS"))
    parser.add_argument("--booking-id", default=os.getenv("WEBDEBIT_BOOKING_SHEET_ID"))
    parser.add_argument("--output-dir", type=Path, default=Path(os.getenv("WEBDEBIT_HOLD_HISTORY_DIR") or DEFAULT_DIR))
    args = parser.parse_args(argv)
    if not args.credentials or not args.booking_id:
        parser.error("set --credentials/WEBDEBIT_GOOGLE_CREDENTIALS and --booking-id/WEBDEBIT_BOOKING_SHEET_ID")
    credentials = runner.load_credentials(args.credentials)
    try:
        day = runner.with_timeout_retry(
            lambda: read_day(args.booking_id, runner.exchange_token(credentials), dt.datetime.now(dt.UTC)))
        if poorer(day, args.output_dir):
            raise ValueError("thiếu tab hoặc cột mà lượt trước trong ngày có, giữ file lượt trước")
        target = write_day(day, args.output_dir)
    except (OSError, ValueError, KeyError, urllib.error.URLError) as exc:
        print(f"giu-nha: không lưu được ngày hôm nay: {type(exc).__name__}: {exc}", file=sys.stderr, flush=True)
        return 1
    rows = day["rows"]
    print(json.dumps({"day": day["day"], "rows": len(rows), "eta": sum(bool(row["eta"]) for row in rows),
                      "hold": sum(bool((row["hold"] or "").strip()) for row in rows), "tabs_missing_columns": len(day["missing"]),
                      "bytes": target.stat().st_size}))
    return 1 if day["missing"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
