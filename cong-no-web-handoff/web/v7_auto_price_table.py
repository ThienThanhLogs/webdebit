"""BANG-GIA-06 (4/12/2026): máy tự điền giá theo bảng giá cho chuyến chưa có giá ở tháng đang mở.

Máy đi đúng lệnh của nút "Điền giá theo bảng" (`apply_price_table`). Server tra lại giá, không nhận giá từ máy; chỉ ghi
chuyến chưa có đơn giá (gõ tay thắng bảng), chặn chuyến chờ kiểm và tháng khóa, phân bổ lại phiếu thu theo nợ cũ trước,
ghi một dòng Lịch sử "Điền giá theo bảng" với người làm là ACTOR. Máy không mở tháng khóa: chuyến ở đó vẫn chờ người bấm
nút (người không bị khóa tháng chặn, BO-KHOA-THANG-01). Bật bằng `WEBDEBIT_AUTO_SHEET` có `table` (v7_inbox.AUTO_KINDS).
"""

from __future__ import annotations

import hashlib
from typing import Any

from v7_api_validate import ApiError
from v7_book_match import targets

ACTOR = "may-theo-bang-gia"   # người làm trong Lịch sử, hiện là "Máy (theo bảng giá)" (v7_presence.MACHINE_NAMES)
BATCH = 500   # trần trip_ids của apply_price_table (1–500 chuyến mỗi lệnh)
MAX_BATCHES = 4   # một sổ một lượt ghi tối đa chừng này lệnh; còn chuyến thì lượt sau làm tiếp


def has_candidates(ledger: dict[str, Any]) -> bool:
    """Sổ có chuyến đáng tra bảng giá: có container, đã xác nhận, chưa có đơn giá, tháng đang mở.

    Chỉ là bộ lọc rẻ trên `get_ledger` đã đọc, để lượt nền không gọi `get_price_status` cho mọi sổ. Chuyến tra được giá hay
    không là việc của server (`ready` trong `get_price_status`)."""
    return any(row["kind"] == "trip" and row["container"] and row["price"] is None and not row["locked"]
               and not row["pending"] for row in targets(ledger))


def fill(runner, customer_id: int) -> tuple[list[dict[str, Any]], ApiError | None]:
    """Điền giá theo bảng cho mọi chuyến `ready` của sổ; trả (chuyến đã ghi, lỗi nếu dừng giữa chừng).

    Mỗi lệnh đọc lại `get_price_status` để lấy phiên bản sổ và danh sách mới nhất. Khóa chống ghi trùng cố định theo
    (sổ, phiên bản, danh sách chuyến): API gọi lại sau khi lệnh đã ghi thì DB trả kết quả cũ, không ghi hai lần.
    Người vừa sửa sổ (STALE_LEDGER), tháng vừa khóa (MONTH_LOCKED) hay chuyến vừa đổi thì dừng sổ, lượt sau thử lại.
    """
    written: list[dict[str, Any]] = []
    try:
        for _ in range(MAX_BATCHES):
            status = runner.run("get_price_status", {"customer_id": customer_id}, ACTOR)
            ready = [row["trip_id"] for row in status.get("trips") or [] if row.get("ready")]
            if not ready:
                break
            batch = ready[:BATCH]
            digest = hashlib.sha256(f"{customer_id}:{status['version']}:{batch}".encode()).hexdigest()
            out = runner.run("apply_price_table", {"customer_id": customer_id, "expected_version": status["version"],
                                                   "idempotency_key": f"{ACTOR}:{digest}", "trip_ids": batch}, ACTOR)
            written.extend(out.get("trips") or [])
            if len(ready) <= BATCH:
                break
    except ApiError as exc:
        return written, exc
    return written, None
