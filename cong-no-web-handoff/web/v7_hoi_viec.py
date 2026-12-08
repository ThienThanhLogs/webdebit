"""Bộ kiểm phiếu thu nháp bot soạn ở API Hỏi đáp (HOI-LAM-01 mục 1, khuôn ở tools/zalo_bot/phieu_nhap.py): `viec` bộ não gửi kèm
câu trả lời → danh sách phiếu đúng khuôn, hay None. Phiếu sai khuôn thì bỏ phiếu đó, câu trả lời vẫn về. Phiếu chỉ là dữ liệu điền
sẵn khung Ghi phiếu thu của Sổ khách; API không ghi gì, người hỏi tự bấm Ghi ở Sổ khách (đường ghi phiếu thường, kiểm lại mọi thứ).
"""

from __future__ import annotations

import datetime as dt
import re

KIND = "phieu_thu"
KEYS = frozenset({"loai", "khach_id", "ten", "so_tien_vnd", "ngay", "tham_chieu"})
MAX_DRAFTS = 4
AMOUNT = re.compile(r"^[1-9]\d{0,12}$")
MAX_VND = 1_000_000_000_000    # một số tiền không quá một nghìn tỷ đồng (SOAT-TIEN-01 (1))
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _draft(item: object) -> dict | None:
    if not isinstance(item, dict) or set(item) != KEYS or item["loai"] != KIND:
        return None
    book, name, amount, day, reference = item["khach_id"], item["ten"], item["so_tien_vnd"], item["ngay"], item["tham_chieu"]
    if type(book) is not int or not 0 < book < 2**31:
        return None
    if not isinstance(name, str) or not name.strip() or len(name) > 200:
        return None
    if not isinstance(amount, str) or not AMOUNT.fullmatch(amount) or int(amount) > MAX_VND:
        return None
    if day is not None:
        if not isinstance(day, str) or not DAY.fullmatch(day):
            return None
        try:
            dt.date.fromisoformat(day)
        except ValueError:
            return None
    if not isinstance(reference, str) or len(reference) > 500:
        return None
    return {"loai": KIND, "khach_id": book, "ten": name.strip(), "so_tien_vnd": amount, "ngay": day, "tham_chieu": reference}


def clean_viec(raw: object) -> list[dict] | None:
    """`viec` của bộ não → 1-4 phiếu đúng khuôn, mỗi sổ một phiếu; không còn phiếu nào thì None."""
    if not isinstance(raw, list):
        return None
    out: list[dict] = []
    for item in raw[:MAX_DRAFTS]:
        draft = _draft(item)
        if draft is not None and all(held["khach_id"] != draft["khach_id"] for held in out):
            out.append(draft)
    return out or None
