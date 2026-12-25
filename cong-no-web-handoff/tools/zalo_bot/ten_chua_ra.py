"""Câu trả lời có số tiền khi còn tên khách chưa ra sổ nào (`BookGate.missing`): mỗi số tiền đọc ra là của ai (tách khỏi `cong_chon_so.py` 25/12/2026).

Tổng nợ công ty hay nợ của khách khác đã rõ vẫn là số có thật nên bộ kiểm số cho qua; nhưng đặt không khéo thì người hỏi đọc nó là nợ của tên họ hỏi. Vậy câu phải
nói tên đó chưa ra (hay hỏi sổ nào), và không số tiền nào thuộc về tên đó. Một số tiền thuộc về tên ở cùng vế, không có thì tên nhắc gần nhất phía trước, không có
nữa thì tên ngay sau trong cùng câu. "KHACH B còn nợ 5 triệu. SAO có 2 sổ: …, bạn hỏi sổ nào?" vì vậy là đúng; "Không thấy SAO. Còn nợ 5 triệu" thì không.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from . import chon_so, ten_khach, verify

# "Không thấy", "chưa rõ", "không có", so trên chữ bỏ dấu. Chỉ là nói chưa ra tên khi sau đó hết vế, là chính tên đó, hay là sổ, khách, danh sách: "chưa rõ ngày
# trả", "không có phiếu thu trong sổ" thì không phải.
NOT_SEEN = re.compile(r"(?<![a-z])(?:khong|chua) (?:(?:tim )?(?:thay|ra|ro|khop|xac dinh|nhan ra)|tim|co)(?: duoc)?(?![a-z])")
OTHER_THING = re.compile(r"\s*(?:phiếu|chuyến|khoản|giao dịch|tiền|số tiền|nợ|giá|ngày|hạn|hẹn|lịch|lý do|thời gian|vì sao|cont|booking)(?!\w)")
ABOUT = re.compile(r"""(?<!\w)(?:sổ|khách(?! (?:này|đó|ấy))|tên|bên|ai|mã|danh sách|hệ thống)(?!\w)|["“”«]""")
WHICH_BOOK = re.compile(r"(?<!\w)(?:không có (?:sổ|khách|tên|ai)|(?:sổ|khách|bên) nào(?! (?:nữa|khác|thêm|không))|tên đầy đủ|mã hth)(?!\w)"
                        r"|[找查]不到|(?:没|没有|未)[找查]到|没有这个|哪|not found|(?:cannot|can't|couldn't|could not) find")
MANY_BOOKS = re.compile(r"(?<![a-z])(?:(?:co|khop|ra) (?:\d+|hai|ba|may|nhieu) so|nhieu so)(?![a-z])")   # "SAO có 2 sổ": chưa chọn được, nhưng chưa phải lời hỏi
WHICH = re.compile(r"(?<!\w)(?:hay(?! không)|nào|phải|sổ|tên|mã)(?!\w)")   # câu hỏi về chính tên đó; còn dấu: "sổ" không phải "số"
COMPANY = re.compile(r"(?<![a-z])(?:cong ty|cty|tat ca|toan bo|\d+ khach)(?![a-z])")
TOTAL = re.compile(r"(?<![a-z])tong(?![a-z])")
OWES = re.compile(r"(?<![a-z])(?:no|qua han|thieu|chua (?:tra|thu)|phai (?:tra|thu)|owes?|con(?= [\0\1]))(?![a-z])|欠")
CLAUSE = re.compile(r"[.,;:!?](?=\s|$)|[()\n。，；：！？]")
ENDS = "\n.!?。！？"
LEDGER, PICTURE = "\0", "\1"   # chỗ một số tiền trong câu: của sổ, hay đọc từ ảnh người hỏi gửi


@dataclass
class Clause:
    text: str
    sentence: int
    question: bool = False

    def __post_init__(self) -> None:
        self.fold = "".join(map(verify._fold_char, self.text))
        self.names = ten_khach.own_words(self.text)


def _clauses(text: str) -> list[Clause]:
    out: list[Clause] = []
    start = sentence = 0
    for found in [*CLAUSE.finditer(text), None]:
        end, mark = (found.start(), found.group()) if found else (len(text), ".")
        if text[start:end].strip(" -*•"):
            out.append(Clause(text[start:end], sentence))
        if mark in ENDS:
            for clause in out:
                clause.question |= clause.sentence == sentence and mark in "?？"
            sentence += 1
        start = found.end() if found else end
    return out


def strings(node: object) -> list[str]:
    if isinstance(node, dict):
        return [text for value in node.values() for text in strings(value)]
    if isinstance(node, list):
        return [text for value in node for text in strings(value)]
    return [node] if isinstance(node, str) else []


def _marked(text: str, images: list[dict]) -> str:
    """Câu trả lời với mỗi số tiền thay bằng một dấu cùng độ dài."""
    read = {int(value) for image in images if str(value := image.get("so_tien_vnd") or "").isdigit()}
    for item in verify.amounts(re.sub("['’]", " ", text)):   # số trong nháy đơn cũng là số tiền
        text = text[:item.start] + (PICTURE if item.value in read else LEDGER) * (item.end - item.start) + text[item.end:]
    return text


def check(text: str, missing: dict[str, set[str]], known: list[set[str]] | tuple = (), images: list[dict] | tuple = ()) -> list[str]:
    """Lỗi của câu trả lời đã điền. `missing`: tên chưa ra → các chữ của nó (rỗng khi trùng một tên đã ra); `known`: chữ của các tên đã ra; `images`: kết
    quả đọc ảnh, có người chuyển và số tiền của chính người đó."""
    clauses = _clauses(_marked(text, list(images))) if missing else []
    problems = []
    for name, own in missing.items():
        in_picture = bool(own) and any(own <= set(chon_so.tokens(" ".join(strings(image)))) for image in images)
        problem = _Reading(clauses, name, own, list(known), in_picture).problem()
        problems += [f"{problem} «{name}»"] if problem else []
    return problems


class _Reading:
    """Câu trả lời đọc theo một tên chưa ra."""

    def __init__(self, clauses: list[Clause], name: str, own: set[str], known: list[set[str]], in_picture: bool):
        self.clauses, self.name, self.own, self.in_picture = clauses, name, own, in_picture
        self.mine = [bool(own) and own <= clause.names for clause in clauses]
        asked = {clause.sentence for clause in clauses if clause.question and self._asks(clause.sentence)}
        self.told = [clause.sentence in asked or self._says_unfound(clause) for clause in clauses]
        self.others = [COMPANY.search(clause.fold) is not None or any(words <= clause.names for words in known) for clause in clauses]
        self.owes = [OWES.search(clause.fold) is not None for clause in clauses]
        # Số đọc từ ảnh không phải nợ trong sổ, trừ khi câu nói là nợ.
        self.money = [LEDGER in clause.text or (PICTURE in clause.text and owes) for clause, owes in zip(clauses, self.owes, strict=True)]

    def _asks(self, sentence: int) -> bool:
        """"907 là ZETA 907 hay LOLO 907?": hỏi sổ nào mà không có chữ của `WHICH_BOOK`. Câu hỏi có số tiền thì không tính."""
        text = " ".join(clause.text for clause in self.clauses if clause.sentence == sentence)
        return bool(self.own) and self.own <= ten_khach.own_words(text) and WHICH.search(text.lower()) is not None and LEDGER not in text and PICTURE not in text

    def _says_unfound(self, clause: Clause) -> bool:
        if WHICH_BOOK.search(clause.text.lower()):
            return True
        for found in NOT_SEEN.finditer(clause.fold):
            after = clause.text[found.end():].lower()
            named = ten_khach.words(after)
            if OTHER_THING.match(after) is None and (not after.strip(" -*•") or ABOUT.search(after) or (self.own or ten_khach.words(self.name)) <= named):
                return True
        return False

    def problem(self) -> str | None:
        spots = [at for at, clause in enumerate(self.clauses) if self.money[at] or PICTURE in clause.text]
        if not any(self.money[at] or self._claims_picture(at) for at in spots):
            return None
        if not any(self.told) and not any(self.own <= clause.names and MANY_BOOKS.search(clause.fold) for clause in self.clauses):
            return "chua_noi_khong_thay_ten"
        if any(self._claims_picture(at) or (self.money[at] and self._is_mine(at)) for at in spots):
            return "so_tien_gan_ten_chua_thay"
        return None

    def _claims_picture(self, at: int) -> bool:
        """ "Ảnh ghi X chuyển 5 triệu" đúng khi X có trong ảnh; X không có ở đó thì câu gán tiền của người khác cho X."""
        return PICTURE in self.clauses[at].text and self.mine[at] and not self.in_picture and not self.told[at]

    def _is_mine(self, at: int) -> bool:
        if self.mine[at]:
            return not (self.told[at] and self.others[at])
        if self.others[at]:
            return False
        named = TOTAL.search(self.clauses[at].fold) is not None or self._goods(at)   # "Tổng nợ", "Nợ sầu riêng": nói của ai rồi, trừ khi nằm dưới tên đó
        for before in range(at - 1, -1, -1):
            if self.mine[before] and not self.told[before]:
                return True
            if self.told[before]:
                return self.owes[at] and not named
            if self.others[before] or TOTAL.search(self.clauses[before].fold) or self._goods(before):
                return False
        if named:
            return False
        return self.owes[at] or self._named_next(at)

    def _named_next(self, at: int) -> bool:
        """Số tiền đứng trước mọi tên: của tên này khi nó ở cùng câu ("5 triệu, của X")."""
        for later in range(at + 1, len(self.clauses)):
            if self.others[later] or self.told[later]:
                return False
            if self.mine[later]:
                return self.clauses[later].sentence == self.clauses[at].sentence
        return False

    def _goods(self, at: int) -> bool:
        text = self.clauses[at].text
        return bool(ten_khach.words(text) - ten_khach.own_words(text) - {"hth"})
