"""Câu trả lời có số tiền khi còn tên khách chưa ra sổ nào (`BookGate.missing`): mỗi số tiền phải là của một khách đã rõ (tách khỏi `cong_chon_so.py` 25/12/2026).

Lúc đó các kết quả khác đã đóng, nên số tiền còn lại trong sổ chỉ là của khách đã chắc. Bộ kiểm số cho qua vì số có thật; nhưng đặt không khéo thì người hỏi đọc
nó là nợ của tên chưa ra. Vậy tên đứng gần số tiền nhất phải là tên khách đã rõ: cùng vế, rồi phía trước trong câu, phía sau trong câu, các câu trước. Không có tên nào
thì cũng không được: chỉ nhận chỗ đã rõ, không đoán số đó là của ai (bản đoán bị phiên review chặn ba lần). Và câu phải nhắc tới tên chưa ra.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from . import chon_so, ten_khach, verify

# Hết một vế: dấu câu, hay chữ nối sang ý khác ("KHACH B còn nợ 5 triệu nhưng chưa thấy SAO"). "KHACH B và SAO nợ 5 triệu" thì vẫn là một vế có cả hai tên.
CLAUSE = re.compile(r"[.,;:!?](?=\s|$)|[()\n。，；：！？]|(?<!\w)(?=(?:nhưng|còn|and (?:no|not|cannot)|but|và (?:không|chưa)|也?没|但)(?:(?!\w)|(?<=[没但])))", re.IGNORECASE)
ENDS = "\n.!?。！？"
# Nói chưa ra mà không nhắc tên: "chưa thấy sổ nào tên này", "cho biết tên đầy đủ hay mã HTH".
UNFOUND = re.compile(r"(?<![a-z])(?:(?:khong|chua) (?:[a-z]+ ){1,3}(?:so|khach|ten)|(?:so|khach|ten|ben) (?:nao|nay)|ten day du|ma hth|not found|(?:cannot|can't|couldn't|could not) find)(?![a-z])"
                     r"|[找查]不到|(?:没|没有|未)[找查]到|没有这个|哪")
OWES = re.compile(r"(?<![a-z])(?:no|qua han|thieu|chua (?:tra|thu)|phai (?:tra|thu)|owes?|con(?= [\0\1]))(?![a-z])|欠")
LEDGER, APART = "\0", "\1"   # chỗ một số tiền trong câu: của sổ, hay của kết quả không phải sổ khách (ảnh người hỏi gửi, đội xe, số cont người hỏi gõ)


@dataclass
class Clause:
    text: str
    sentence: int

    def __post_init__(self) -> None:
        self.fold = "".join(map(verify._fold_char, self.text))
        self.names, self.words = ten_khach.own_words(self.text), ten_khach.words(self.text)
        self.unfound = UNFOUND.search(self.fold) is not None
        # Số không phải của sổ khách thì không phải nợ, trừ khi câu nói là nợ.
        self.money = LEDGER in self.text or (APART in self.text and OWES.search(self.fold) is not None)


def _clauses(text: str) -> list[Clause]:
    out: list[Clause] = []
    start = sentence = 0
    for found in [*CLAUSE.finditer(text), None]:
        end, mark = (found.start(), found.group()) if found else (len(text), ".")
        if text[start:end].strip(" -*•"):
            out.append(Clause(text[start:end], sentence))
        sentence += bool(mark) and mark in ENDS
        start = found.end() if found else end
    return out


def strings(node: object) -> list[str]:
    if isinstance(node, dict):
        return [text for value in node.values() for text in strings(value)]
    if isinstance(node, list):
        return [text for value in node for text in strings(value)]
    return [node] if isinstance(node, str) else []


def _marked(text: str, apart: list[dict]) -> str:
    """Câu trả lời với mỗi số tiền thay bằng một dấu cùng độ dài."""
    free = verify.result_money(apart)
    for item in verify.amounts(re.sub("['’]", " ", text)):   # số trong nháy đơn cũng là số tiền
        text = text[:item.start] + (APART if item.value in free else LEDGER) * (item.end - item.start) + text[item.end:]
    return text


def check(text: str, missing: dict[str, set[str]], known: list[set[str]] | tuple = (), apart: list[dict] | tuple = ()) -> list[str]:
    """Lỗi của câu trả lời đã điền. `missing`: tên chưa ra → các chữ của nó (rỗng khi trùng một tên đã ra); `known`: chữ của các tên đã ra; `apart`: kết quả
    còn mở mà không phải của một sổ khách, có tên và số tiền của chính nó."""
    clauses = _clauses(_marked(text, list(apart))) if missing else []
    said = {word for result in apart for word in chon_so.tokens(" ".join(strings(result)))}
    problems = []
    for name, own in missing.items():
        problem = _problem(clauses, [_names(clause, name, own, known) for clause in clauses], known, bool(own) and own <= said)
        problems += [f"{problem} «{name}»"] if problem else []
    return problems


def _names(clause: Clause, name: str, own: set[str], known: list[set[str]] | tuple) -> bool:
    """Vế này có nhắc tên chưa ra. Tên trùng chữ với một tên đã ra thì phải đủ cả tên ("907 chuối" cạnh "907 sầu riêng"), và không phải là một mẩu của tên đã ra."""
    if own:
        return own <= clause.names
    whole = ten_khach.words(name)
    return whole <= clause.words and not any(whole < words <= clause.names for words in known)


def _problem(clauses: list[Clause], mine: list[bool], known: list[set[str]] | tuple, in_apart: bool) -> str | None:
    clear = [not lost and any(words <= clause.names for words in known) for clause, lost in zip(clauses, mine, strict=True)]
    told = {clause.sentence for clause, lost in zip(clauses, mine, strict=True) if clause.unfound or (lost and not clause.money)}
    # "Ảnh ghi X chuyển 5 triệu" đúng khi X có trong ảnh; X không có ở đó thì câu gán tiền của người khác cho X, trừ khi câu nói là chưa thấy X.
    claimed = [APART in clause.text and lost and not in_apart and not any(other.unfound for other in clauses if other.sentence == clause.sentence)
               for clause, lost in zip(clauses, mine, strict=True)]
    if not any(claimed) and not any(clause.money for clause in clauses):
        return None
    if not told:
        return "chua_noi_khong_thay_ten"
    if any(claimed) or any(clause.money and not _is_clear(at, clauses, mine, clear) for at, clause in enumerate(clauses)):
        return "so_tien_gan_ten_chua_thay"
    return None


def _is_clear(at: int, clauses: list[Clause], mine: list[bool], clear: list[bool]) -> bool:
    """Tên gần số tiền ở vế `at` nhất là tên một khách đã rõ."""
    here = clauses[at].sentence
    before, after = range(at - 1, -1, -1), range(at + 1, len(clauses))
    for near in (at, *(one for one in before if clauses[one].sentence == here), *(one for one in after if clauses[one].sentence == here),
                 *(one for one in before if clauses[one].sentence != here)):
        if mine[near] or clear[near]:
            return clear[near]
        if clauses[near].unfound and clauses[near].sentence != here:
            return False   # "Chưa thấy sổ nào tên này. Còn nợ 5 triệu."
    return False
