"""Máy lấy theo Sheet các ô của chuyến đã có trong sổ, bằng đúng lệnh người bấm "Lấy Sheet" (decision use_sheet).

- Ô chữ: hãng tàu, shipper, nơi đi, nơi đến (HANG-CHO-01 Q1, KHOA-CHU-01).
- Số booking và ngày của chuyến web: `machine_fields` của hàng chờ (THEO-BOOKING-01); ngày sau hôm nay thì chờ tới ngày đó. Ngày sang tháng
  khác thì tiền của chuyến đi theo (bản 26/12/2026).
- Ngày của dòng sổ gốc không ngày, cùng tháng nợ (MAY-KHOA-01 việc A), sửa bằng `edit_legacy_trip`.

Còn lại để người quyết. Bật bằng `WEBDEBIT_AUTO_SHEET` có `text`. Nhịp chạy, mở và khóa lại tháng ở v7_inbox.
"""

from __future__ import annotations

import hashlib
import sys
from collections.abc import Callable
from typing import Any

from v7_api_validate import ApiError
from v7_sheet_queue import MACHINE_REFUSED

AUTO_FIELDS = {"carrier", "shipper", "origin", "destination"}
# DB trả hai mã này là câu trả lời, không phải lỗi máy: ô ấy thành việc của người (MACHINE_REFUSED), không thử lại mỗi lượt. Mã thứ hai chỉ
# còn ở DB chưa nâng (2026-12-26-v7-theo-booking-co-tien.sql).
REFUSALS = {"SHEET_DUPLICATE_TRIP", "SHEET_DATE_HAS_MONEY"}


def date_fill(item: dict[str, Any]) -> bool:
    """Dòng sổ gốc không ngày khớp dòng Sheet cùng tháng nợ: máy điền ngày theo Sheet, không đổi tiền (MAY-KHOA-01)."""
    month = str(item.get("event_date") or "")[:7]
    return ("event_date" in (item.get("changed_fields") or []) and item.get("existing_kind") == "legacy"
            and not (item.get("existing_values") or {}).get("event_date")
            and month != "" and str(item.get("existing_debt_month") or "")[:7] == month)


def take(runner, customer_id: int, ledger: dict[str, Any], projection: dict[str, Any], today: str, in_month: Callable[..., int],
         actor: str) -> tuple[list[dict[str, Any]], tuple[str, ApiError] | None]:
    """Lấy mọi ô máy được lấy của một sổ; trả (ô đã ghi, (bước, lỗi) nếu dừng giữa chừng).

    Ngày gom theo tháng: tháng khóa chỉ mở rồi khóa lại một lần cho mọi dòng của tháng đó. Mỗi ô một khóa chống ghi trùng cố định theo
    (bản chụp, dòng Sheet, đích, ô, giá trị Sheet). Khóa của ngày thêm phiên bản sổ: người gõ lại ngày cũ khi Sheet chưa đổi thì khóa cố
    định trả lại câu trả lời lần trước, không ghi gì mà máy vẫn tưởng đã ghi, và mở rồi khóa lại tháng ở mọi lượt.
    """
    written: list[dict[str, Any]] = []
    digest, version = projection.get("snapshot_sha256"), int(ledger["version"])
    prefix = f"auto:{digest}:{customer_id}"

    def command(name: str, at: int, key: str, body: dict[str, Any]) -> int:
        return runner.run(name, {"customer_id": customer_id, "expected_version": at,
                                 "idempotency_key": hashlib.sha256(key.encode()).hexdigest(), **body}, actor).get("version", at)

    def resolve(at: int, item: dict[str, Any], field: str) -> int:
        """Một ô lấy theo Sheet. DB từ chối vì phải để người thì ghi nhớ và giữ nguyên phiên bản sổ."""
        value, target_value = item[field], (item.get("existing_values") or {}).get(field)
        key = f"auto:{digest}:{item.get('source_row')}:{item['existing_kind']}:{item.get('existing_id')}:{field}:{value}"
        if field == "event_date":
            key += f":{at}"
        try:
            at = command("resolve_sheet_conflict", at, key, {
                "snapshot_sha256": digest, "source_row": item.get("source_row"), "target_kind": item["existing_kind"],
                "target_id": item.get("existing_id"), "field": field, "target_value": target_value, "sheet_value": value,
                "decision": "use_sheet"})
        except ApiError as exc:
            if exc.code not in REFUSALS:
                raise
            MACHINE_REFUSED.add((item["existing_id"], field, value.strip()))
            print(f"V7 máy (theo Sheet): sổ {customer_id}, ô {field} để người quyết ({exc.code})", file=sys.stderr, flush=True)
            return at
        written.append({"container": item.get("container"), "field": field, "before": target_value, "after": value.strip()})
        return at

    def fill(at: int, item: dict[str, Any]) -> int:
        """Điền ngày cho dòng sổ gốc chưa có ngày."""
        day = str(item["event_date"])[:10]
        at = command("edit_legacy_trip", at, f"auto:{digest}:{item.get('source_row')}:legacy:{item.get('existing_id')}:event_date:{day}",
                     {"legacy_row_id": item.get("existing_id"), "field": "event_date", "value": day})
        written.append({"container": item.get("container"), "field": "event_date", "before": None, "after": day})
        return at

    def move(at: int, item: dict[str, Any]) -> int:
        return resolve(at, item, "event_date")

    def in_months(at: int, months: tuple[str, ...], key: str, rows: list[dict[str, Any]], one: Callable[[int, dict[str, Any]], int]) -> int:
        """Ghi từng dòng khi mọi tháng trong `months` đang mở (đổi ngày sang tháng khác cần cả hai): mở lần lượt, khóa lại ngược thứ tự."""
        if months:
            return in_month(runner, customer_id, at, ledger, months[0], key, lambda now: in_months(now, months[1:], key, rows, one))
        for item in rows:
            at = one(at, item)
        return at

    fills: dict[tuple[str, ...], list[dict[str, Any]]] = {}
    moves: dict[tuple[str, ...], list[dict[str, Any]]] = {}   # tháng của chuyến và tháng của ngày Sheet → dòng
    trip_months = {trip.get("id"): str(trip.get("month") or "")[:7] for trip in ledger.get("trips") or []}
    step = "lấy chữ"
    try:
        for item in projection.get("items") or []:
            fields = item.get("changed_fields") or []
            if (item.get("sync_state") != "CONFLICT" or item.get("sync_reason") != "DIFFERENT_FIELDS" or not fields
                    or item.get("existing_kind") not in ("trip", "legacy")):
                continue
            undated, auto = date_fill(item), item.get("machine_fields") or []
            text = [field for field in fields if field not in auto and not (undated and field == "event_date")]
            if not set(text) <= AUTO_FIELDS | ({"shipper_unavailable"} if undated else set()):
                if not auto:
                    continue
                text = []   # còn ô phải để người: chỉ lấy ô của máy, ô chữ chờ người xem cả dòng như trước
            for field in text + [field for field in auto if field == "booking"]:
                if isinstance(item.get(field), str) and item[field].strip():
                    version = resolve(version, item, field)
            month = str(item.get("event_date") or "")[:7]
            if "event_date" in auto and str(item["event_date"])[:10] <= today:
                moves.setdefault(tuple(sorted({trip_months.get(item["existing_id"]) or month, month})), []).append(item)
            if undated:
                fills.setdefault((month,), []).append(item)
        # Gom theo tháng (đo 3/11/2026: điền từng dòng thì 57 dòng thành 76 cặp mở/khóa trên 28 sổ–tháng, Lịch sử rối).
        step = "điền ngày"
        for months in sorted(fills):
            version = in_months(version, months, f"{prefix}:event_date", fills[months], fill)
        step = "lấy ngày"
        for months in sorted(moves):
            version = in_months(version, months, f"{prefix}:trip_date", moves[months], move)
    except ApiError as exc:
        return written, (step, exc)
    return written, None
