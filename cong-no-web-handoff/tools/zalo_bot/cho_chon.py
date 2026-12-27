"""Bot vừa hỏi "sổ nào": nhớ các sổ đã đưa ra để câu đáp ngắn chỉ mở các sổ đó (thẻ v410, 27/12/2026).

Hỏi khách A, rồi hỏi khách B, bot hỏi lại sổ nào của B, người hỏi gõ "chuối": lượt của A còn dòng "Sổ đã nói: … (sổ N)", nên có lúc model dùng thẳng mã sổ đó và
đọc nợ của A. Lượt hỏi lại nay lưu thêm một dòng (`MARK`) ghi các sổ vừa đưa ra; `BookGate` đọc dòng đó và chỉ mở sổ trong đó, sổ người hỏi vừa
gõ tên, hay sổ gõ mã. Dòng này chỉ ở ngữ cảnh, không gửi cho người hỏi.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

from . import chon_so, ten_khach

MARK = "Đang hỏi chọn sổ:"
FOLLOW_MARK = " (câu đang được hỏi tiếp)"
NONE = "chưa đưa ra sổ nào"
NOTE = (f"Lượt cuối có dòng \"{MARK}\" nghĩa là bot còn chờ người hỏi chọn sổ: câu hỏi mới ngắn là chọn trong đúng các sổ đó cho câu vừa hỏi, không phải khách "
        "hỏi trước đó. Chưa rõ sổ nào thì hỏi lại.")
_ITEM = re.compile(r"(?P<ten>.+) \(sổ (?P<id>\d+)\)(?: · (?P<hang>[^·]*) ·(?P<di>[^·]*))?")   # phần cuối trống khi sổ chưa ghi cảng/bộ
ALL_OF_THEM = re.compile(r"\bto[àa]n\s+b[ộo]\b|\bbỏ\b")   # "toàn bộ", "bỏ": không phải hàng đi bộ
NOT_THIS = re.compile(r"\b(?:không|khong|ko|k)\s+(?:phải|phai)\b")
REFUSED = re.compile(r"\s*(?:không|khong|ko|k|sai)(?:\s+(?:phải|phai|đúng|dung))?\s*(?:[,.!;]|$)")
QUOTED = re.compile(r'["“”][^"“”]*["“”]')
_SAID = re.compile(r"Sổ đã nói: (.+) \(sổ (\d+)\)")


@dataclass(frozen=True)
class Choice:
    ident: int
    name: str
    goods: str = ""
    mode: str = ""

    @property
    def goods_said(self) -> set[str]:
        return chon_so._kinds(chon_so.tokens(f"{self.name} {self.goods}", label=True)) - set(chon_so.MODES)

    def fits(self, kinds: set[str]) -> bool:
        """Sổ này có hợp với mặt hàng, cảng/bộ vừa nhắc không: khớp một trong các mặt hàng và một trong cảng/bộ là đủ ("chuối và dừa" là hai sổ); sổ chưa
        ghi thì coi là hợp."""
        mine, modes = self.goods_said, kinds & set(chon_so.MODES)
        goods = kinds - modes
        return (not goods or not mine or bool(goods & mine)) and (not modes or not self.mode or self.mode in modes)


def fitting(choices: list[Choice], kinds: set[str]) -> set[int]:
    """Mã các sổ hợp với chữ người hỏi vừa gõ. Nhắc nhiều mặt hàng mà có sổ mang đủ thì chỉ sổ đó. Sổ không có tên là sổ đã trả lời trong lượt trước: chỉ
    mở lại khi câu đáp không nhắc mặt hàng, cảng/bộ."""
    fits = [item for item in choices if (item.fits(kinds) if item.name else not kinds)]
    goods = kinds - set(chon_so.MODES)
    whole = [item for item in fits if len(goods) > 1 and goods <= item.goods_said]
    return {item.ident for item in whole or fits}


def picked(choices: list[Choice], question: str) -> set[int]:
    """Mã các sổ vừa đưa ra còn hợp với câu vừa gõ. Bot chỉ nêu một sổ mà người hỏi đáp "không" thì không sổ nào; "không phải chuối" thì chưa rõ chọn sổ nào
    trong các sổ còn lại nên không lọc."""
    raw = unicodedata.normalize("NFC", question.lower())
    if len([item for item in choices if item.name]) == 1 and REFUSED.match(raw):
        return set()
    return fitting(choices, set() if NOT_THIS.search(raw) else chon_so._kinds(chon_so.tokens(ALL_OF_THEM.sub(" ", raw))))


def line(rows: list[dict]) -> str:
    """Dòng lưu cùng lượt, từ các dòng `khach` của `tim_khach`."""
    items = [f"{row['ten']} (sổ {row['khach_id']}) · {row.get('mat_hang') or ''} · {row.get('van_chuyen') or ''}" for row in rows]
    return f"{MARK} {' | '.join(items) or NONE}"


def asked(body: str, rows: list[dict], *, lost: bool, answered: bool) -> str:
    """Dòng của một câu trả lời, rỗng khi câu đó không hỏi lại sổ nào. `rows`: các sổ đưa ra để hỏi; `lost`: còn tên chưa rõ sổ nào; `answered`: câu đã có số
    của một sổ đã chắc. Câu trả lời nêu tên vài sổ thì chỉ lấy các sổ đó, kể cả khi hỏi gọn: "KIET: Chuối hay Dừa?" là hai sổ."""
    labels = {row["khach_id"]: chon_so.tokens(row.get("ten"), label=True) for row in rows}
    for text in (QUOTED.sub(" | ", body), body):   # tên người hỏi gõ, bot nhắc lại trong ngoặc kép, không phải sổ đưa ra; trừ khi tên sổ chỉ có ở đó
        rest = said = f" {' '.join(chon_so.tokens(text, label=True))} "
        whole: set[int] = set()
        for label in sorted({" ".join(label) for label in labels.values() if label}, key=len, reverse=True):   # nhãn dài trước: "SAO" không khớp trong "SAO MAI"
            if f" {label} " in rest:
                whole |= {ident for ident, own in labels.items() if " ".join(own) == label}
                rest = rest.replace(f" {label} ", " | ")
        if whole:
            break
    loose = chon_so._kinds(rest.split())   # mặt hàng, cảng/bộ nhắc rời, không nằm trong nhãn của sổ nào: "hay Dừa?"
    named = [row for row in rows if row["khach_id"] in whole
             or (chon_so._kinds(labels[row["khach_id"]]) & loose and ten_khach.own_words(row.get("ten")) <= set(said.split()))]
    asks = "?" in body
    if not (named and asks if answered else named or lost or (rows and asks)):
        return ""
    return line(named or rows)


def _lines(said: str) -> list[str]:
    return [part for part in said.split("\n") if part.startswith(MARK)]


def plain(said: str) -> str:
    """Câu đáp cũ không kèm dòng này: chữ trong đó không phải lời bot nói với người hỏi."""
    return "\n".join(part for part in said.split("\n") if not part.startswith(MARK))


def own(history: list[tuple[str, str]] | tuple, asker: str | None = None) -> list[tuple[str, str]]:
    """Các lượt của chính người đang hỏi (`asker`: tên trong nhóm), kể cả lượt đang được trích. Không phải nhóm thì là mọi lượt."""
    return [turn for turn in history if asker is None or turn[0].startswith(f"[{asker}] ") or turn[0].endswith(FOLLOW_MARK)]


def unanswered(history: list[tuple[str, str]] | tuple, asker: str | None = None) -> list[str]:
    """Các câu của chính người hỏi mà bot chưa trả lời được, từ sau lượt được đáp gần nhất: "thử lại" là hỏi lại các câu đó."""
    out: list[str] = []
    for question, said in reversed(own(history, asker)):
        if said:
            break
        out.append(re.sub(r"^\[[^\]]*\] ", "", question))
    return out


def spoken(history: list[tuple[str, str]] | tuple) -> list[dict]:
    """Các sổ bot đã trả lời ở các lượt trước (dòng "Sổ đã nói")."""
    return [{"khach_id": int(ident), "ten": name} for _question, said in history for name, ident in _SAID.findall(said)]


def waiting(history: list[tuple[str, str]] | tuple, asker: str | None = None) -> list[Choice] | None:
    """Các sổ người hỏi đang được chọn: của lượt được đáp gần nhất của chính người đó (`asker`: tên trong nhóm) hay lượt đang được
    trích, kèm sổ đã trả lời trong cùng lượt (tên trống). None là bot không đang hỏi lại."""
    said = next((said for _question, said in reversed(own(history, asker)) if said), "")
    found = _lines(said)
    if not found:
        return None
    items = [match for part in found[-1][len(MARK):].split(" | ") if (match := _ITEM.fullmatch(part.strip()))]
    return [*(Choice(int(item["id"]), item["ten"], (item["hang"] or "").strip(), (item["di"] or "").strip()) for item in items),
            *(Choice(int(ident), "") for _name, ident in _SAID.findall(said))]
