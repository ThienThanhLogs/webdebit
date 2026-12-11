"""Chữ câu trả lời gửi lên Zalo (ZALO-BOT-01, mục "Giọng văn và bộ lọc trên Zalo", 11/12/2026).

Zalo chỉ hiện chữ thô: dấu in đậm `**…**` hay tiêu đề `#` của câu viết cho web hiện nguyên ký tự. Bộ não làm gọn ngay trước lúc
gửi (`core.Brain.reply`). Câu lưu cho ngữ cảnh hỏi tiếp và chân "Sổ: tên (mã N)" để `model.books_said` đọc vẫn là bản gốc.

- Bỏ `**`, `__` và dấu `#` đầu dòng; không đổi chữ hay số nào khác.
- "đ đ" ngay sau một số (model viết thêm "đ" sau số đã có đơn vị) → "đ".
- Chân câu trả lời: các dòng "Sổ: tên (mã N) · kỳ" của cùng một sổ gộp thành một dòng "Sổ: tên · kỳ 1, kỳ 2", không ghi "mã N"
  (người hỏi trên Zalo không biết mã sổ là gì). Sổ không rõ tên thì ghi "sổ số N trên web".
- Bỏ dòng "Nguồn: … · dữ liệu lúc …" và dòng "Mở: <link>" của chân (người dùng chốt 11/12/2026: rườm trên Zalo); dòng "Sổ:",
  "Kỳ:" và lưu ý giữ nguyên. Web vẫn có đủ chân.
"""

from __future__ import annotations

import re

MARKS = re.compile(r"\*\*|__")
HEADING = re.compile(r"^#{1,6}[ \t]+", re.MULTILINE)
DOUBLE_DONG = re.compile(r"(\d)[ \t]*đ(?:[ \t]+đ)+(?!\w)")
BOOK_LINE = re.compile(r"Sổ: (.+) \(mã (\d+)\)(?: · (.+))?")
# Đúng khuôn dòng nguồn và dòng link của `model.footer`; câu model viết không trùng khuôn này thì giữ.
DROPPED = (re.compile(r"Nguồn: .+ · dữ liệu lúc .+"), re.compile(r"Mở: https?://\S+"))
UNKNOWN_NAME = "chưa rõ tên"


def _books(lines: list[str]) -> list[str]:
    """Gộp các dòng "Sổ:" cùng mã sổ vào chỗ dòng đầu của sổ đó; dòng khác giữ nguyên thứ tự."""
    out: list[str | None] = []
    first: dict[str, int] = {}
    names: dict[str, str] = {}
    periods: dict[str, list[str]] = {}
    for line in lines:
        found = BOOK_LINE.fullmatch(line)
        if found is None:
            out.append(line)
            continue
        name, book, when = found.groups()
        if book not in first:
            first[book] = len(out)
            out.append(None)
            periods[book] = []
        if name != UNKNOWN_NAME:
            names.setdefault(book, name)
        if when and when not in periods[book]:
            periods[book].append(when)
    for book, index in first.items():
        label = names.get(book) or f"sổ số {book} trên web"
        out[index] = f"Sổ: {label}" + (f" · {', '.join(periods[book])}" if periods[book] else "")
    return [line for line in out if line is not None]


def gon(text: str) -> str:
    """Câu trả lời → chữ gửi Zalo (xem đầu file)."""
    text = DOUBLE_DONG.sub(r"\1 đ", HEADING.sub("", MARKS.sub("", text)))
    kept = [line for line in text.split("\n") if not any(rule.fullmatch(line) for rule in DROPPED)]
    return "\n".join(_books(kept)).rstrip()
