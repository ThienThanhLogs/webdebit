"""Bot vừa hỏi "sổ nào": câu đáp ngắn không được mở sổ của khách hỏi trước đó (thẻ v410, 27/12/2026).

Hỏi khách A, rồi hỏi khách B, bot hỏi lại sổ nào của B, người hỏi gõ "chuối": lượt của A còn dòng "Sổ đã nói: … (sổ N)", nên có lúc model dùng thẳng mã sổ đó và
đọc nợ của A. Lượt hỏi lại nay lưu thêm một dòng (`line`): bot đang chờ, và mã các sổ lần tìm của chính lượt đó đưa ra. Mã lấy từ kết quả tìm, không đọc lại từ
câu bot viết: câu bot viết có vô số kiểu (bốn vòng review PR 1203). Dòng này chỉ ở ngữ cảnh, không gửi cho người hỏi.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

MARK = "Đang hỏi lại, chưa rõ sổ nào."
FOLLOW_MARK = " (câu đang được hỏi tiếp)"
NOTE = (f"Lượt cuối có dòng \"{MARK}\" nghĩa là bot còn chờ người hỏi chọn sổ: câu hỏi mới ngắn là chọn cho câu vừa hỏi, không phải khách hỏi trước đó. Tìm lại bằng "
        "tim_khach với tên ở câu đang chờ kèm chữ vừa chọn (mặt hàng, cảng/bộ). Chưa rõ sổ nào thì hỏi lại.")
_LINE = re.compile(rf"{re.escape(MARK)}(?: Đưa ra: sổ ([\d, ]+))?")


@dataclass(frozen=True)
class Waiting:
    asked: tuple[str, ...]        # các câu người hỏi gõ từ lúc bot bắt đầu hỏi lại, kể cả câu bot chưa trả lời được
    offered: frozenset[int]       # mã các sổ lượt hỏi lại gần nhất tìm ra


def line(offered: list[int]) -> str:
    return MARK + (f" Đưa ra: sổ {', '.join(map(str, offered))}" if offered else "")


def plain(said: str) -> str:
    """Câu đáp cũ không kèm dòng này: chữ trong đó không phải lời bot nói với người hỏi."""
    return "\n".join(part for part in said.split("\n") if not _LINE.fullmatch(part))


def own(history: list[tuple[str, str]] | tuple, asker: str | None = None) -> list[tuple[str, str]]:
    """Các lượt của chính người đang hỏi (`asker`: tên trong nhóm), kể cả lượt đang được trích. Không phải nhóm thì là mọi lượt."""
    return [turn for turn in history if asker is None or turn[0].startswith(f"[{asker}] ") or turn[0].endswith(FOLLOW_MARK)]


def waiting(history: list[tuple[str, str]] | tuple, asker: str | None = None) -> Waiting | None:
    """Bot có đang chờ chính người này chọn sổ không: lượt được đáp gần nhất của họ là lượt hỏi lại."""
    asked: list[str] = []
    offered: frozenset[int] | None = None
    for question, said in reversed(own(history, asker)):
        found = next((match for part in reversed(said.split("\n")) if (match := _LINE.fullmatch(part))), None)   # dòng của máy đứng cuối; model chép lại dòng cũ thì không tính
        if said and found is None:
            break
        asked.append(re.sub(r"^\[[^\]]*\] ", "", question.removesuffix(FOLLOW_MARK)))
        if found is not None and offered is None:
            offered = frozenset(int(ident) for ident in re.findall(r"\d+", found[1] or ""))
    return None if offered is None else Waiting(tuple(asked), offered)
