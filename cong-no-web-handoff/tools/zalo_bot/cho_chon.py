"""Bot vừa hỏi "sổ nào": nhớ các sổ đã đưa ra để câu đáp ngắn chỉ mở các sổ đó (thẻ v410, 27/12/2026).

Hỏi khách A, rồi hỏi khách B, bot hỏi lại sổ nào của B, người hỏi gõ "chuối": lượt của A còn dòng "Sổ đã nói: … (sổ N)", nên có lúc model dùng thẳng mã sổ đó và
đọc nợ của A. Lượt hỏi lại nay lưu thêm một dòng (`MARK`) ghi các sổ vừa đưa ra; `BookGate` đọc dòng đó và chỉ mở sổ trong đó, sổ người hỏi vừa
gõ tên, hay sổ gõ mã. Dòng này chỉ ở ngữ cảnh, không gửi cho người hỏi.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from . import chon_so

MARK = "Đang hỏi chọn sổ:"
FOLLOW_MARK = " (câu đang được hỏi tiếp)"
NONE = "chưa đưa ra sổ nào"
NOTE = (f"Lượt cuối có dòng \"{MARK}\" nghĩa là bot còn chờ người hỏi chọn sổ: câu hỏi mới ngắn là chọn trong đúng các sổ đó cho câu vừa hỏi, không phải khách "
        "hỏi trước đó. Chưa rõ sổ nào thì hỏi lại.")
_ITEM = re.compile(r"(?P<ten>.+) \(sổ (?P<id>\d+)\)(?: · (?P<hang>[^·]*) · (?P<di>[^·]*))?")
_SAID = re.compile(r"Sổ đã nói: .+ \(sổ (\d+)\)")


@dataclass(frozen=True)
class Choice:
    ident: int
    name: str
    goods: str = ""
    mode: str = ""

    def fits(self, kinds: set[str]) -> bool:
        """Mặt hàng, cảng/bộ người hỏi vừa gõ có hợp với sổ này không; sổ chưa ghi thì coi là hợp."""
        mine = chon_so._kinds(chon_so.tokens(f"{self.name} {self.goods}", label=True)) - set(chon_so.MODES)
        goods, modes = kinds - set(chon_so.MODES), kinds & set(chon_so.MODES)
        return (not goods or not mine or goods <= mine) and (not modes or not self.mode or modes == {self.mode})


def line(rows: list[dict]) -> str:
    """Dòng lưu cùng lượt, từ các dòng `khach` của `tim_khach`."""
    items = [f"{row['ten']} (sổ {row['khach_id']}) · {row.get('mat_hang') or ''} · {row.get('van_chuyen') or ''}" for row in rows]
    return f"{MARK} {' | '.join(items) or NONE}"


def asked(body: str, rows: list[dict], *, lost: bool, answered: bool) -> str:
    """Dòng của một câu trả lời, rỗng khi câu đó không hỏi lại sổ nào. `rows`: các sổ đưa ra để hỏi; `lost`: còn tên chưa rõ sổ nào; `answered`: câu đã có số
    của một sổ đã chắc. Câu trả lời nêu tên vài sổ thì chỉ lấy các sổ đó."""
    words = f" {' '.join(chon_so.tokens(body, label=True))} "
    named = [row for row in rows if f" {' '.join(chon_so.tokens(row.get('ten'), label=True))} " in words]
    asks = "?" in body
    if not (named and asks if answered else named or lost or (rows and asks)):
        return ""
    return line(named or rows)


def _lines(said: str) -> list[str]:
    return [part for part in said.split("\n") if part.startswith(MARK)]


def plain(said: str) -> str:
    """Câu đáp cũ không kèm dòng này: chữ trong đó không phải lời bot nói với người hỏi."""
    return "\n".join(part for part in said.split("\n") if not part.startswith(MARK))


def waiting(history: list[tuple[str, str]] | tuple, asker: str | None = None) -> list[Choice] | None:
    """Các sổ người hỏi đang được chọn: của lượt được đáp gần nhất của chính người đó (`asker`: tên trong nhóm) hay lượt đang được
    trích, kèm sổ đã trả lời trong cùng lượt (tên trống). None là bot không đang hỏi lại."""
    said = next((said for question, said in reversed(history)
                 if said and (asker is None or question.startswith(f"[{asker}] ") or question.endswith(FOLLOW_MARK))), "")
    found = _lines(said)
    if not found:
        return None
    items = [match for part in found[-1][len(MARK):].split(" | ") if (match := _ITEM.fullmatch(part.strip()))]
    return [*(Choice(int(item["id"]), item["ten"], (item["hang"] or "").strip(), (item["di"] or "").strip()) for item in items),
            *(Choice(int(ident), "") for ident in _SAID.findall(said))]
