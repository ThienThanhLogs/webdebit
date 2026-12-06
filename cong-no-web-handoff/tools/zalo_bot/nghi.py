"""Phần nghĩ của bot trên trang Hỏi đáp (HOI-MAN-01 mục 6, specs/hoi-web.md mục Phần nghĩ).

Claude trả bản tóm tắt phần nghĩ (`thinking: {type: adaptive, display: summarized}`). Chữ này không qua bộ kiểm số: câu trả lời chỉ
có chỗ trống để bot điền và kiểm số, còn phần nghĩ model tự viết, có thể chép hay tính sai. Vì vậy trước khi rời bộ não (`clean`)
mọi số có thể là tiền, tỉ lệ hay số tính ra đều thành `MASK`; ngày, năm và số nhỏ không đơn vị (sổ 12, 3 khách, tháng 11, t1) giữ
nguyên. Số đúng nằm ở câu trả lời.

`Gom` gom các mẩu chữ nghĩ đến dần (Hermes theo luồng) thành đoạn, chỉ cắt ở chỗ xuống dòng hay hết câu để không chẻ đôi một số.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable

TOOL = "nghi"           # tên dành riêng trên dòng `web_step` (không công cụ nào mang tên này): dòng có thêm `chu`
MASK = "•••"
MAX_CHARS = 1000        # mỗi đoạn gửi đi
GOM_CHARS = 600         # đoạn đang gom dài tới chừng này thì gửi ở chỗ cắt gần nhất

# Ngày giữ nguyên: 06/12/2026, 6/12, 12/2026, 2026-12-06, 6-12-2026.
_DATE = r"\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}/\d{4}|\d{1,2}/\d{1,2}"
# Một số: chữ số liền, có thể tách bằng chấm, phẩy (nhóm nghìn, thập phân) hay khoảng trắng đứng trước đúng 3 chữ số (nhóm nghìn).
_NUMBER = r"\d+(?:[.,]\d+|[ \u00a0\u202f]\d{3}(?!\d))*"
TOKEN = re.compile(rf"(?<!\d)(?:(?P<date>{_DATE})(?!\d)|(?P<num>{_NUMBER}))")
# Đơn vị đứng sau số làm số đó thành tiền hay tỉ lệ ("500 triệu", "5k", "35%"); "5 khách", "3 trường", "2 đơn" không phải.
_WORD_END = r"(?![a-zà-ỹđ])"
UNIT = re.compile(rf"\s*(?:đồng|đ{_WORD_END}|vnđ|vnd|nghìn|ngàn|triệu|tr{_WORD_END}|tỷ|tỉ|k{_WORD_END}|%|phần trăm)", re.IGNORECASE)
CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")


def _hide(match: re.Match) -> str:
    if match.group("date"):
        return match.group(0)
    number = match.group("num")
    small = number.isdigit() and (len(number) <= 3 or (len(number) == 4 and 2000 <= int(number) <= 2099))
    if small and not UNIT.match(match.string, match.end()):
        return number
    return MASK


def mask(text: str) -> str:
    """Che mọi số có thể là tiền: có dấu tách, từ 4 chữ số (trừ năm 2000–2099), hay có đơn vị tiền, tỉ lệ theo sau."""
    return TOKEN.sub(_hide, text)


def clip(text: str, limit: int = MAX_CHARS) -> str:
    if len(text) <= limit:
        return text
    cut = max(text.rfind(" ", 0, limit), text.rfind("\n", 0, limit))
    return text[:cut if cut > limit // 2 else limit - 1].rstrip() + "…"


def clean(text: object) -> str:
    """Chữ nghĩ → đoạn gửi trang: bỏ ký tự điều khiển và dấu in đậm `**` (trang không in đậm), gộp dòng trống, che số rồi cắt
    còn `MAX_CHARS`. Trống thì ""."""
    if not isinstance(text, str):
        return ""
    text = CONTROL.sub("", text.replace("\r\n", "\n").replace("\r", "\n")).replace("**", "")
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return clip(mask(text)) if text else ""


def of_blocks(content: Iterable[object] | None) -> str:
    """Chữ các khối `thinking` trong một lượt trả lời của Messages API (khối `redacted_thinking` không có chữ)."""
    parts = (getattr(block, "thinking", None) for block in content or () if getattr(block, "type", None) == "thinking")
    return "\n\n".join(part.strip() for part in parts if isinstance(part, str) and part.strip())


class Gom:
    """Gom các mẩu chữ nghĩ đến dần thành đoạn rồi gọi `send` (chưa che số; `web.StepWriter.think` che). Đoạn dài tới `size` thì
    cắt ở chỗ xuống dòng hay hết câu gần cuối nhất; `flush` gửi nốt phần còn lại (Hermes bắt đầu gọi công cụ, viết câu trả lời, hết
    luồng)."""

    def __init__(self, send: Callable[[str], None], size: int = GOM_CHARS):
        self.send, self.size, self.buffer = send, size, ""

    def add(self, piece: object) -> None:
        if not isinstance(piece, str) or not piece:
            return
        self.buffer += piece
        if len(self.buffer) < self.size:
            return
        cut = self._cut()
        if cut:
            ready, self.buffer = self.buffer[:cut].strip(), self.buffer[cut:]
            if ready:
                self.send(ready)

    def _cut(self) -> int:
        text = self.buffer
        for mark in ("\n\n", "\n", ". ", "! ", "? "):
            at = text.rfind(mark)
            if at > 0:
                return at + len(mark)
        return len(text) if len(text) >= 3 * self.size else 0   # mãi không có chỗ cắt: gửi cả (hiếm)

    def flush(self) -> None:
        ready, self.buffer = self.buffer.strip(), ""
        if ready:
            self.send(ready)
