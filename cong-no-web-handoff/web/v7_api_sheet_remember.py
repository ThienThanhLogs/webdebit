"""TEN-MAT-HANG-01 (B4, specs/v7-ten-mat-hang.md): "Vào sổ, nhớ tên" ở Việc cần làm.

Chuyến booking bị giữ ở sổ tên dẫn tới vì khác mặt hàng; người chọn một sổ gợi ý (dấu vân, `v7_book_fingerprint`) và bấm. Web gán
tên chủ hàng của dòng cho sổ đó (`set_booking_name`, một dòng Lịch sử ở sổ đích như gán ở trang Khách); lượt máy sau đưa chuyến vào
sổ (`v7_booking_name_split`). Không ghi chuyến, không đổi tiền.
"""

from __future__ import annotations

import json
import re
from typing import Any

import v7_api_khach as khach
import v7_api_sheet as sheet
from v7_api_tables import ERRORS, MAX_BIGINT
from v7_api_validate import ApiError, bad, no_duplicates, positive_int

FIELDS = {"customer_id", "expected_version", "source_fingerprint", "target_customer_id", "target_version", "idempotency_key", "name"}
STALE = "Dòng booking, sổ gợi ý hay tên chủ hàng đã đổi. Tải lại rồi thử lại."


def _request(raw: bytes) -> dict[str, Any]:
    try:
        request = json.loads(raw.decode("utf-8"), object_pairs_hook=no_duplicates)
    except (UnicodeError, ValueError, TypeError):
        bad()
    if not isinstance(request, dict) or set(request) != FIELDS:
        bad()
    key = request["idempotency_key"]
    if (any(not positive_int(request[k]) for k in ("customer_id", "target_customer_id"))
            or any(type(request[k]) is not int or not 0 <= request[k] <= MAX_BIGINT for k in ("expected_version", "target_version"))
            or not isinstance(request["source_fingerprint"], str) or not re.fullmatch(r"[0-9a-f]{64}", request["source_fingerprint"])
            or not isinstance(key, str) or not 1 <= len(key) <= 128 or not key.strip() or any(ord(c) < 32 for c in key)):
        bad()
    name = khach.booking_name(request["name"])
    if name is None:
        bad("INVALID_BOOKING_NAME", ERRORS["INVALID_BOOKING_NAME"][1])
    return {**request, "name": name}


def remember(raw: bytes, runner, actor: str) -> tuple[int, dict]:
    """POST /api/v7/admin/booking-names/remember: `{customer_id, expected_version, source_fingerprint, target_customer_id,
    target_version, idempotency_key, name}` → kết quả `set_booking_name` của sổ đích.

    `name` là ô chủ hàng của dòng như trang thấy; máy chủ chiếu lại sổ đang giữ, tìm dòng theo dấu vân (chuyến mới hay khác sổ, khác
    mặt hàng), sổ đích phải nằm trong gợi ý của dòng và tên phải đúng tên dòng. Tên đã ở sổ đích thì không chiếu lại: chuyển lệnh cho DB,
    bấm lại cùng khóa nhận kết quả cũ, khóa khác là NO_CHANGE (dòng đã rời sổ này sau lượt máy, chiếu lại sẽ báo đổi)."""
    request = _request(raw)
    customers = khach._customers(runner, actor)
    target = next((c for c in customers if c.get("id") == request["target_customer_id"]), None)
    if target is None:
        raise ApiError(409, "STALE_SHEET", STALE)
    command = {"customer_id": target["id"], "expected_version": request["target_version"],
               "idempotency_key": request["idempotency_key"], "name": request["name"], "remove": False}
    if request["name"] in (khach.booking_name(n) for n in target.get("booking_names") or ()):
        return 200, runner.run("set_booking_name", command, actor)
    ledger = runner.run("get_ledger", {"customer_id": request["customer_id"]}, actor)
    if ledger.get("version") != request["expected_version"]:
        raise ApiError(409, "STALE_LEDGER", ERRORS["STALE_LEDGER"][1])
    try:
        rows = [r for r in sheet.sheet_projection(runner, ledger, actor)["items"]
                if r.get("source_fingerprint") == request["source_fingerprint"] and r.get("suggested_books")]
    except ValueError as exc:
        raise ApiError(503, "SHEET_SNAPSHOT_UNAVAILABLE", "Không đọc được chuyến Sheet.") from exc
    if len(rows) != 1 or khach.booking_name(rows[0].get("customer_name")) != request["name"] \
            or target["id"] not in [c["id"] for c in rows[0]["suggested_books"]]:
        raise ApiError(409, "STALE_SHEET", STALE)
    reason = khach._routes(customers, khach._optional(sheet.load_price_snapshot, sheet.PRICE_SNAPSHOT_PATH)) \
        .booking(request["name"], target["id"], target["name"])
    if reason is not None:
        khach._refuse(reason, request["name"])
    return 200, runner.run("set_booking_name", command, actor)
