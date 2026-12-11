"""Câu dễ trên Zalo cho bộ cũ trả lời (ZALO-BOT-01 "Nhanh hơn", người dùng chốt 12/12/2026: "fine tune làm việc 1 và 3").

Đo cùng bộ 68 câu (12/12/2026): bộ cũ trả lời câu tra một khách, tìm cont, thu theo kỳ, tổng nợ trong 1–5 giây và đúng hết; Hermes
mất 4–12 giây. Bộ cũ chỉ sai ở câu phân tích (nợ trễ trên 3 tháng, có khách nào trả dư, tháng 13). Nên câu khớp một khuôn dưới đây
thì `hermes.HermesAnswerer` hỏi bộ cũ trước; khuôn cố ý hẹp, câu không chắc là câu dễ thì vẫn hỏi Hermes như cũ.

- Có số cont (4 chữ cái + 7 chữ số): dễ.
- Bắt đầu bằng "tổng nợ" và không hỏi theo tuổi nợ, mặt hàng, tháng hay xác nhận một số: dễ.
- Có chữ hỏi phân tích, so sánh, danh sách, xác nhận, việc ghi/sửa, hay tháng không có thật (13 trở lên): khó.
- Hỏi nợ, quá hạn, lần trả cuối, tuổi nợ của một khách: dễ.
- Hỏi thu được bao nhiêu trong một kỳ (tháng này, tháng N, hôm qua…): dễ.
- Còn lại: khó.

So trên chữ đã `tools.fold` (thường, bỏ dấu, gộp khoảng trắng).
"""

from __future__ import annotations

import re

from .tools import fold

MAX_CHARS = 160   # câu dài thường gồm nhiều ý: để Hermes
CONTAINER = re.compile(r"\b[a-z]{4}\d{7}\b")
TOTAL = re.compile(r"^(tong no|tong cong no)\b")
TOTAL_HARD = re.compile(r"\b(tre|qua han|tren|duoi|tu \d|thang|mat hang|hang|khach nao|tuoi|so sanh|so voi|top|dung khong|"
                        r"dung chua|phai khong|xac nhan)\b")
HARD = re.compile(r"\b(tong|khach nao|cac khach|nhung khach|bao nhieu khach|co khach|top|nhieu nhat|it nhat|lau nhat|so sanh|"
                  r"so voi|ca so|mat hang|tre|tren \d|tu \d|duoi \d|vi sao|tai sao|chuyen|booking|dung khong|dung chua|phai khong|"
                  r"xac nhan|ghi|xoa|sua|tao|gui|bo qua|thang (0|1[3-9]|[2-9]\d))\b")
ONE_BOOK = re.compile(r"\b(con no|no bao nhi|qua han bao nhi|tra (tien |no )?(lan )?cuoi|tra (no|tien) chua|da tra|tuoi no)")
COLLECT = re.compile(r"\b(thu duoc|thu bao nhi|da thu)")
PERIOD = re.compile(r"\b(thang nay|thang truoc|thang \d{1,2}|hom qua|hom nay|tuan nay|tuan truoc)\b")


def de(question: str) -> bool:
    """Câu dễ cho bộ cũ (xem đầu file)."""
    text = fold(question)
    if not text or len(text) > MAX_CHARS:
        return False
    if CONTAINER.search(text):
        return True
    if TOTAL.search(text):
        return TOTAL_HARD.search(text) is None
    if HARD.search(text):
        return False
    return ONE_BOOK.search(text) is not None or (COLLECT.search(text) is not None and PERIOD.search(text) is not None)
