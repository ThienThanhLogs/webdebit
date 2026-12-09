"""Bộ kiểm việc bot làm sẵn ở API Hỏi đáp (HOI-LAM-01), mục nào sai khuôn thì bỏ mục đó, câu trả lời vẫn về:

- `viec` (mục 1, khuôn ở tools/zalo_bot/phieu_nhap.py): phiếu thu nháp → danh sách phiếu đúng khuôn, hay None. Phiếu chỉ là dữ liệu
  điền sẵn khung Ghi phiếu thu của Sổ khách; API không ghi gì, người hỏi tự bấm Ghi ở Sổ khách (đường ghi phiếu thường, kiểm lại mọi
  thứ).
- `mo_them` (mục 4, khuôn ở tools/zalo_bot/mo_cho.py): 1-3 nút mở đúng chỗ, mỗi nút một nhãn và một đường trong web (cùng luật link
  với nút Mở trang); chỉ là link, không quyền gì thêm.
"""

from __future__ import annotations

import datetime as dt
import re

from v7_hoi_man import LINK

KIND = "phieu_thu"
KEYS = frozenset({"loai", "khach_id", "ten", "so_tien_vnd", "ngay", "tham_chieu"})
MAX_DRAFTS = 4
AMOUNT = re.compile(r"^[1-9]\d{0,12}$")
MAX_VND = 1_000_000_000_000    # một số tiền không quá một nghìn tỷ đồng (SOAT-TIEN-01 (1))
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MAX_OPENS = 3
MAX_LABEL = 120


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


def clean_mo_them(raw: object) -> list[dict] | None:
    """`mo_them` của bộ não → 1-3 nút `{"nhan", "link"}` đúng khuôn, không trùng link; không còn nút nào thì None."""
    if not isinstance(raw, list):
        return None
    out: list[dict] = []
    for item in raw[:MAX_OPENS]:
        if not isinstance(item, dict) or set(item) != {"nhan", "link"}:
            continue
        label, link = item["nhan"], item["link"]
        if (isinstance(label, str) and label.strip() and len(label) <= MAX_LABEL and isinstance(link, str) and len(link) <= 500
                and LINK.fullmatch(link) and all(held["link"] != link for held in out)):
            out.append({"nhan": label.strip(), "link": link})
    return out or None
