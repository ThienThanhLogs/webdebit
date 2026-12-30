"""GET /api/v7/revenue?year=YYYY (DOANH-THU-01, specs/doanh-thu-ca-nam.md): doanh thu và số cont cả năm. Chỉ quản lý, chỉ đọc.
GET, POST /api/v7/revenue/refresh: tình trạng và yêu cầu tính lại ngay (`v7_revenue_refresh`).

Số nằm trong `doanh-thu.json` do lượt so sổ web với booking ghi mỗi giờ (`tools/v7_revenue_report.py`); ở đây chỉ lọc theo năm và nói số
còn mới không, cùng luật "cũ" với Báo cáo tháng. Tiền là chuỗi VND nguyên."""

from __future__ import annotations

import json
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Any

import v7_machine
import v7_revenue_refresh as refresh
from v7_api_validate import ApiError, bad
from v7_month_report import report_state

YEAR = re.compile(r"year=(20[0-9]{2})")


def path() -> Path:
    return Path(os.getenv("WEBDEBIT_REVENUE_PATH") or v7_machine.base_dir() / "doanh-thu.json")


def read_report() -> dict[str, Any] | None:
    try:
        data = json.loads(path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) and isinstance(data.get("rows"), list) and isinstance(data.get("books"), dict) else None


def default_year(today: str, rows: list[dict[str, Any]]) -> str:
    """Năm mở sẵn khi người xem chưa chọn: năm nay; riêng tháng 1 là năm vừa xong nếu có số, vì năm mới gần như chưa có gì."""
    last = str(int(today[:4]) - 1)
    return last if today[5:7] == "01" and any(row["month"][:4] == last for row in rows) else today[:4]


def handle_get(query: str, now: datetime | None = None) -> dict[str, Any]:
    now = now or datetime.now(v7_machine.VN)
    today = now.astimezone(v7_machine.VN).date().isoformat()
    found = YEAR.fullmatch(query) if query else None
    if (query and not found) or (found and found[1] > today[:4]):
        bad("INVALID_YEAR", "Năm phải có dạng YYYY và không sau năm nay.")
    report = read_report()
    rows = report["rows"] if report else []
    year = found[1] if found else default_year(today, rows)
    mine = [row for row in rows if row["month"][:4] == year]
    used = {str(row["customer_id"]) for row in mine}
    return {"year": year, "state": report_state(report, now), "checked_at": (report or {}).get("checked_at"), "now": now.isoformat(timespec="seconds"),
            "month": today[:7], "years": sorted({today[:4], *(row["month"][:4] for row in rows)}),
            "books": {key: name for key, name in report["books"].items() if key in used} if report else {}, "rows": mine}


def handle_refresh(raw: bytes | None, actor: str, now: datetime | None = None) -> dict[str, Any]:
    """`raw` None là GET: hỏi tình trạng. POST thân `{}`: xin tính lại ngay."""
    now = now or datetime.now(v7_machine.VN)
    signal, checked_at = path().parent / refresh.SIGNAL, (read_report() or {}).get("checked_at")
    if raw is None:
        return refresh.status(signal, checked_at, now)
    try:
        body = json.loads(raw)
    except ValueError:
        bad()
    if body != {}:
        bad()
    try:
        return refresh.request(signal, checked_at, actor, now)
    except OSError as exc:
        raise ApiError(503, "REVENUE_REFRESH_UNAVAILABLE", "Chưa gửi được yêu cầu tính lại.") from exc
