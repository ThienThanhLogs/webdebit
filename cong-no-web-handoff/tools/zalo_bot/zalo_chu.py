"""Chữ câu trả lời gửi lên Zalo (ZALO-BOT-01, mục "Giọng văn và bộ lọc trên Zalo", 11/12/2026 và 12/12/2026).

Zalo chỉ hiện chữ thô: dấu in đậm `**…**` hay tiêu đề `#` của câu viết cho web hiện nguyên ký tự. Bộ não làm gọn ngay trước lúc
gửi (`core.Brain.reply`). Câu lưu cho ngữ cảnh hỏi tiếp và chân "Sổ: tên (mã N)" để `model.books_said` đọc vẫn là bản gốc.

- Bỏ `**`, `__` và dấu `#` đầu dòng.
- "đ đ" ngay sau một số (model viết thêm "đ" sau số đã có đơn vị) → "đ".
- Bỏ cả chân câu trả lời của `model.footer`: dòng "Sổ: tên (mã N) · kỳ", "Kỳ: … (trang)", "Nguồn: … · dữ liệu lúc …" và
  "Mở: <link>" (người dùng chốt 11/12 bỏ Nguồn, Mở; 12/12 bỏ nốt Sổ, Kỳ: thừa trên Zalo). Câu model viết lệch khuôn và lưu ý giữ.
  Web vẫn có đủ chân.
- Số tiền từ 1 triệu viết gọn theo tỷ hoặc triệu, một chữ số lẻ, bỏ ",0" (người dùng chốt 12/12/2026); dưới 1 triệu giữ nguyên.
  Người hỏi xin số chính xác ("chính xác", "cụ thể", "từng đồng", "đầy đủ", "chi tiết", "số lẻ") thì giữ đủ từng đồng. Chỉ đổi
  cách hiện trên Zalo: số đã qua bộ kiểm số, sổ và web vẫn đủ từng đồng.
"""

from __future__ import annotations

import re

from .tools import fold

MARKS = re.compile(r"\*\*|__")
HEADING = re.compile(r"^#{1,6}[ \t]+", re.MULTILINE)
DOUBLE_DONG = re.compile(r"(\d)[ \t]*đ(?:[ \t]+đ)+(?!\w)")
# Đúng khuôn các dòng chân của `model.footer`; câu model viết không trùng khuôn này thì giữ.
FOOTER = (re.compile(r"Sổ: .+ \(mã \d+\)(?: · .+)?"), re.compile(r"Kỳ: .+ \([^()\n]+\)"),
          re.compile(r"Nguồn: .+ · dữ liệu lúc .+"), re.compile(r"Mở: https?://\S+"))
BLANKS = re.compile(r"\n{3,}")
# Số tiền nhóm chấm có đơn vị tiền ngay sau (khuôn của `verify.format_vnd`); số không đơn vị (mã, container, ngày) không đụng.
AMOUNT = re.compile(r"(?<![\d.,])(-?)(\d{1,3}(?:\.\d{3})+)[ \t]*(?:đồng|đ|VNĐ|VND)(?!\w)")
EXACT = re.compile(r"chinh xac|cu the|tung dong|day du|chi tiet|so le")
UNITS = ((10**9, "tỷ"), (10**6, "triệu"))


def wants_exact(question: str | None) -> bool:
    """Người hỏi xin số đủ từng đồng (xem đầu file)."""
    return bool(question) and EXACT.search(fold(question)) is not None


def _short(value: int) -> str | None:
    """Số đồng (không âm) → "21,5 tỷ", "85 triệu"; dưới 1 triệu → None (giữ nguyên). Làm tròn nửa lên ở chữ số lẻ đầu."""
    for size, unit in UNITS:
        if value >= size:
            tenths = (value * 10 + size // 2) // size
            if unit == "triệu" and tenths >= 10_000:   # 999,95 triệu trở lên tròn thành 1 tỷ
                return "1 tỷ"
            whole, part = divmod(tenths, 10)
            return f"{whole:,}".replace(",", ".") + (f",{part}" if part else "") + f" {unit}"
    return None


def tron(text: str) -> str:
    """Số tiền từ 1 triệu trong câu → tỷ/triệu (xem đầu file)."""
    def swap(found: re.Match) -> str:
        short = _short(int(found.group(2).replace(".", "")))
        return found.group(0) if short is None else found.group(1) + short
    return AMOUNT.sub(swap, text)


def gon(text: str, question: str | None = None) -> str:
    """Câu trả lời → chữ gửi Zalo (xem đầu file). `question`: câu người hỏi, để biết có xin số chính xác không."""
    text = DOUBLE_DONG.sub(r"\1 đ", HEADING.sub("", MARKS.sub("", text)))
    kept = "\n".join(line for line in text.split("\n") if not any(rule.fullmatch(line) for rule in FOOTER))
    kept = BLANKS.sub("\n\n", kept).strip()
    return kept if wants_exact(question) else tron(kept)
