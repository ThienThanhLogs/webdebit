"""Câu trả lời có số tiền khi còn tên khách chưa ra sổ nào (`BookGate.missing`): mỗi số tiền phải là của một khách đã rõ (tách khỏi `cong_chon_so.py` 25/12/2026).

Lúc đó các kết quả khác đã đóng, nên số tiền còn lại trong sổ chỉ là của khách đã chắc. Bộ kiểm số cho qua vì số có thật; nhưng đặt không khéo thì người hỏi đọc
nó là nợ của tên chưa ra. Vậy tên đứng gần số tiền nhất phải là tên khách đã rõ: cùng vế, rồi phía trước trong câu, phía sau trong câu, các câu trước. Không có tên nào
thì cũng không được: chỉ nhận chỗ đã rõ, không đoán số đó là của ai (bản đoán bị phiên review chặn ba lần). Và câu phải nhắc tới tên chưa ra.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

from . import chon_so, ten_khach, verify

# Hết một vế: dấu câu, hay chữ nối sang ý khác ("KHACH B còn nợ 5 triệu nhưng chưa thấy SAO"). "KHACH B và SAO nợ 5 triệu" thì vẫn là một vế có cả hai tên.
CLAUSE = re.compile(r"[.,;:!?](?=\s|$)|[()\n。，；：！？]|(?<!\w)(?=(?:nhưng|còn|and (?:no|not|cannot)|but|và (?:không|chưa)|也?没|但)(?:(?!\w)|(?<=[没但])))", re.IGNORECASE)
ENDS = "\n.!?。！？"
# Nói chưa ra mà không nhắc tên: "không thấy khách còn lại", "cho biết tên đầy đủ hay mã HTH", "tên này gần giống KHACH B, phải không?".
UNFOUND = re.compile(r"(?<![a-z])(?:(?:khong|chua) (?:[a-z]+ ){1,3}(?:so|khach|ten)|(?:so|khach|ten|ben) nao|ten day du|ma hth|can (?:ro|biet)|gan giong|phai khong|co phai|xac nhan)(?![a-z])|哪")
# Nói chưa ra, ở chỗ nói về tên đó. UNKNOWN: chưa tra được, nên cùng vế có chữ nợ cũng đúng ("chưa rõ SAO nợ bao nhiêu"). ABSENT: chỉ đúng khi thứ không có là
# tên đó, không phải là nợ ("không có SAO", khác "SAO không có nợ").
UNKNOWN = re.compile(r"(?<![a-z])(?:(?:khong|chua) (?:(?:(?:tim|tra) )?ra|ro|khop|ton tai|xac dinh|biet|(?:tim|tra|xem|noi|tra loi) duoc|(?:co|thay) (?:so|ket qua))|(?:co|khop|ra) (?:\d+|hai|ba|nhieu|may) so"
                     r"|not found|no (?:book|customer)|(?:cannot|can't|don't) (?:find|see))(?![a-z])|[找查]不|[没有未][找查]到|不存在")
ABSENT = re.compile(r"(?<![a-z])(?:khong|chua) (?:(?:tim )?thay|co|phai)(?![a-z])|没有|不在")
OWES = re.compile(r"(?<![a-z])(?:no|qua han|thieu|(?:chua|phai) (?:pay|thu)|owes?|con(?= [\0\1]))(?![a-z])|欠")
# Nói chắc về nợ của ai đó mà không cần số: còn nợ, hết nợ, đã trả, cũng vậy. Câu hỏi gián tiếp thì không ("còn nợ bao nhiêu", "đã trả chưa").
FIRM = re.compile(r"(?<![a-z])(?:(?:khong|chua) (?:[a-z]+ ){0,5}(?:no|qua han)|(?:con|van|dang|sach|het|xong) no|(?:da|chua) (?:pay|thanh toan|chuyen)|(?:pay|toan|khoan) (?:het|du|xong|roi)|tat toan|(?:khong|chua) phai pay"
                  r"|cung (?:vay|the|no)|owes?|paid)(?![a-z])|[付结]清|[已未]付|[没不还]欠|没有欠")
INDIRECT = re.compile(r"(?<![a-z])(?:bao nhieu|(?:khong|chua)(?: thi|$))")
OTHER = re.compile(r"(?<![a-z])(?:ten (?:nay|kia)|(?:khach|ben) kia)(?![a-z])")   # chỉ tên chưa ra mà không gọi tên
LEDGER, APART = "\0", "\1"   # chỗ một số tiền trong câu: của sổ, hay của ảnh người hỏi gửi


@dataclass
class Clause:
    text: str
    sentence: int
    asked: bool = False   # câu này kết bằng dấu hỏi

    def __post_init__(self) -> None:
        self.fold = "".join(map(verify._fold_char, re.sub("trả(?! lời)", "pay", unicodedata.normalize("NFC", self.text.lower())))).strip()   # bỏ dấu thì "chưa trả được" thành "chưa tra được"
        self.names, self.words = ten_khach.own_words(self.text), ten_khach.words(self.text)
        self.unfound, self.owes = UNFOUND.search(self.fold) is not None, OWES.search(self.fold) is not None
        self.firm = APART not in self.text and FIRM.search(self.fold) is not None and not UNKNOWN.search(self.fold) and not INDIRECT.search(self.fold)
        self.money = LEDGER in self.text or APART in self.text


def _clauses(text: str) -> list[Clause]:
    out: list[Clause] = []
    start = sentence = 0
    for found in [*CLAUSE.finditer(text), None]:
        end, mark = (found.start(), found.group()) if found else (len(text), ".")
        if text[start:end].strip(" -*•"):
            out.append(Clause(text[start:end], sentence))
        if mark in ("?", "？"):
            for one in reversed(out):
                if one.sentence != sentence:
                    break
                one.asked = True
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
    """Lỗi của câu trả lời đã điền. `missing`: tên chưa ra → các chữ của nó (rỗng khi trùng một tên đã ra); `known`: chữ của các tên đã ra; `apart`: ảnh
    người hỏi gửi, có tên và số tiền của chính nó."""
    clauses = _clauses(_marked(text, list(apart))) if missing else []
    said = {word for result in apart for word in chon_so.tokens(" ".join(strings(result)))}
    problems = []
    for name, own in missing.items():
        problem = _problem(clauses, [_names(clause, name, own, known) or OTHER.search(clause.fold) is not None for clause in clauses], known, bool(own) and own <= said)
        problems += [f"{problem} «{name}»"] if problem else []
    return problems


def named(node: object, missing: dict[str, set[str]], known: list[set[str]] | tuple = ()) -> bool:
    """Có chữ nào trong màn (`man`) nhắc một tên chưa ra không."""
    return any(_names(Clause(text, 0), name, own, known) for text in strings(node) for name, own in missing.items())


def _names(clause: Clause, name: str, own: set[str], known: list[set[str]] | tuple) -> bool:
    """Vế này có nhắc tên chưa ra. Tên trùng chữ với một tên đã ra thì phải đủ cả tên ("907 chuối" cạnh "907 sầu riêng"), và không phải là một mẩu của tên đã ra."""
    if own:
        return own <= clause.names
    whole = ten_khach.words(name)
    return whole <= clause.words and not any(whole < words <= clause.names for words in known)


def _problem(clauses: list[Clause], mine: list[bool], known: list[set[str]] | tuple, in_apart: bool) -> str | None:
    clear = [not lost and any(words <= clause.names for words in known) for clause, lost in zip(clauses, mine, strict=True)]
    spots = range(len(clauses))
    about: list[bool] = []   # đang nói về tên chưa ra: từ vế có tên đó tới khi gọi tên một khách đã rõ
    for at in spots:
        about.append(mine[at] or (not clear[at] and at > 0 and about[at - 1]))
    denied = [about[at] and (UNKNOWN.search(clause.fold) is not None or (ABSENT.search(clause.fold) is not None and not any(
        near and one.owes for near, one in zip(about[:at + 1], clauses, strict=False) if one.sentence == clause.sentence))) for at, clause in enumerate(clauses)]
    told = [no or clause.unfound or (clause.asked and not clause.money and (about[at] or clause.owes)) for at, (clause, no) in enumerate(zip(clauses, denied, strict=True))]
    claimed = not in_apart and any(APART in clauses[at].text and _is_claimed(at, clauses, mine, clear, told, denied) for at in spots)
    firm = any(about[at] and clause.firm and not clause.asked for at, clause in enumerate(clauses))   # hỏi tên ở câu khác không làm "SAO đã trả hết" đúng lên
    if not firm and not claimed and not any(LEDGER in clause.text or clause.owes for clause in clauses):
        return None
    if not any(told):
        return "chua_noi_khong_thay_ten"
    if claimed or any(_is_debt(at, clauses) and not _is_clear(at, clauses, mine, clear, told) for at in spots):
        return "so_tien_gan_ten_chua_thay"
    return "chua_noi_khong_thay_ten" if firm else None


def _is_debt(at: int, clauses: list[Clause]) -> bool:
    """Vế này có số tiền của sổ, hay số trong ảnh mà câu nói là nợ ("Công nợ SAO: 5 triệu")."""
    return LEDGER in clauses[at].text or (APART in clauses[at].text and any(one.owes for one in clauses[:at + 1] if one.sentence == clauses[at].sentence))


def _is_claimed(at: int, clauses: list[Clause], mine: list[bool], clear: list[bool], told: list[bool], denied: list[bool]) -> bool:
    """Số trong ảnh đọc ra là của tên chưa rõ. "Ảnh ghi X chuyển 5 triệu" đúng khi X có trong ảnh; X không có ở đó thì câu gán tiền của người khác cho
    X, trừ khi câu nói là chưa thấy X; chỉ hỏi mã thì chưa đủ. Tên đứng trên cả danh sách ("X:" rồi các dòng) cũng tính."""
    here = clauses[at].sentence
    if any(denied[one] for one in range(len(clauses)) if clauses[one].sentence == here):
        return False
    for near in (*(one for one in range(at, -1, -1) if clauses[one].sentence == here), *(one for one in range(at + 1, len(clauses)) if clauses[one].sentence == here)):
        if told[near] or mine[near] or clear[near]:
            return mine[near] and not told[near]
    for sentence in range(here - 1, -1, -1):
        group = [one for one in range(at) if clauses[one].sentence == sentence]
        if any(told[one] or mine[one] or clear[one] for one in group):
            return any(mine[one] for one in group) and not any(told[one] for one in group)
    return False


def _is_clear(at: int, clauses: list[Clause], mine: list[bool], clear: list[bool], told: list[bool]) -> bool:
    """Tên gần số tiền ở vế `at` nhất là tên một khách đã rõ, và phía trước trong câu không nói tên chưa ra là khách đó: "SAO (KHACH B) còn nợ 5 triệu"."""
    here = clauses[at].sentence
    if any(mine[one] and not told[one] for one in range(at) if clauses[one].sentence == here):
        return False
    before, after = range(at - 1, -1, -1), range(at + 1, len(clauses))
    for near in (at, *(one for one in before if clauses[one].sentence == here), *(one for one in after if clauses[one].sentence == here),
                 *(one for one in before if clauses[one].sentence != here)):
        if mine[near] or clear[near]:
            return clear[near]
        if clauses[near].unfound:
            return False   # "Chưa thấy sổ nào tên này. Còn nợ 5 triệu."
    return False
