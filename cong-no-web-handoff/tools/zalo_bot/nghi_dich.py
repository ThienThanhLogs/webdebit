"""Dịch phần nghĩ sang tiếng Việt trước khi gửi trang Hỏi đáp (HOI-MAN-01 mục 6; người dùng chọn 7/12/2026 "Dịch sang tiếng Việt").

Bản tóm tắt phần nghĩ theo ngôn ngữ model nghĩ: lời nhắn dài của bot kéo nó về tiếng Anh, dặn "nghĩ bằng tiếng Việt" không giữ được
(đo trên hao 6/12/2026). Nên mỗi đoạn, sau khi đã che số (`nghi.clean`), đi qua một lượt Haiku chỉ để dịch:

- Đoạn đã là tiếng Việt (nhiều chữ có dấu) thì để nguyên, không gọi model.
- Tiền tính vào hạn mức ngày của bot như mọi lượt gọi (`Budget.add`); hết hạn mức thì để nguyên chữ gốc.
- Lỗi, quá giờ, bản dịch trống: để nguyên chữ gốc. Phần nghĩ chỉ để xem, không được làm hỏng hay chậm hẳn câu trả lời.
- Bản dịch che số lần nữa ở chỗ gọi (`web.StepWriter.think`): model dịch không biết số thật, nhưng có thể tự viết ra một số.
"""

from __future__ import annotations

import re
import time
from collections.abc import Callable

from .budget import Budget

MODEL = "claude-haiku-5-5"
TIMEOUT_SECONDS = 8.0
MAX_TOKENS = 1200          # đoạn nghĩ tối đa 1000 chữ (nghi.MAX_CHARS); tiếng Việt chừng 1,5 token mỗi chữ
VIET_SHARE = 0.08          # tỉ lệ chữ cái có dấu tiếng Việt từ mức này trở lên: coi là tiếng Việt (tiếng Anh gần 0, tiếng Việt quá 0,2)
VIET_LETTERS = set("àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ")
SYSTEM = (
    "Bạn dịch phần nghĩ của một trợ lý tra sổ công nợ sang tiếng Việt cho người dùng Việt Nam đọc. "
    "Dịch sát nghĩa, câu ngắn, giọng tự nhiên như người đang tự nghĩ. "
    "Giữ nguyên: ký hiệu •••, tên khách, mã sổ, số ngày tháng, tên công cụ viết thường có gạch dưới. "
    "Không thêm ý, không thêm số, không trả lời câu hỏi, không chào. Chỉ trả về bản dịch."
)
_LETTER = re.compile(r"[^\W\d_]")


def is_vietnamese(text: str) -> bool:
    letters = _LETTER.findall(text.lower())
    if not letters:
        return True    # không có chữ cái (chỉ số, ký hiệu): không cần dịch
    return sum(1 for letter in letters if letter in VIET_LETTERS) / len(letters) >= VIET_SHARE


def _usage(usage: object) -> dict:
    keys = ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")
    return {key: getattr(usage, key, 0) or 0 for key in keys}


class Dich:
    """Gọi `dich(chu)` → (chữ để hiện, tiền nano-USD đã tiêu). Gọi từ luồng của vòng model; chặn tới lúc dịch xong hay quá giờ."""

    def __init__(self, client, budget: Budget, clock: Callable[[], float] = time.time):
        self.client, self.budget, self.clock = client, budget, clock

    def __call__(self, text: str) -> tuple[str, int]:
        if not isinstance(text, str) or not text.strip() or is_vietnamese(text) or not self.budget.allows(self.clock()):
            return text, 0
        try:
            response = self.client.messages.create(model=MODEL, max_tokens=MAX_TOKENS, system=SYSTEM,
                                                   messages=[{"role": "user", "content": text}], timeout=TIMEOUT_SECONDS)
        except Exception:  # noqa: BLE001 - mạng, quá giờ, hết hạn mức phía Anthropic: để nguyên chữ gốc
            return text, 0
        spent = self.budget.add(MODEL, _usage(getattr(response, "usage", None)), self.clock())
        parts = [getattr(block, "text", "") for block in getattr(response, "content", None) or () if getattr(block, "type", None) == "text"]
        out = "".join(part for part in parts if isinstance(part, str)).strip()
        return (out or text), spent
