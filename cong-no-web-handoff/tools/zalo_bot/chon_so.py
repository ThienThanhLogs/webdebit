"""Chọn sổ khách theo tên người hỏi gõ (ZALO-BOT-01, 16/12/2026: người dùng chốt "quan trọng là chính xác").

Một sổ chỉ được coi là **chắc** khi đủ ba điều:
1. Mọi từ người hỏi gõ đều có trong sổ đó: tên sổ, tên hiển thị, tên gọi khác, tên trên booking, mã HTH, mặt hàng, cảng/bộ.
   "mau linh hn" có chữ "hn" không sổ nào có thì chưa chắc; "trúc chuối" mà sổ Trúc là sổ dừa thì không phải sổ đó.
2. Phần tên riêng của sổ (bỏ mã, mặt hàng, cảng/bộ) được gõ đủ: "gia" chưa đủ cho "GIA LỢI MẪU". Hoặc gõ mã ba số kèm mặt hàng, không
   gõ tên ("907 sầu riêng", như "HTH907 sầu riêng"); chỉ mã, hay còn sổ cùng mã chưa ghi mặt hàng hay cảng/bộ, thì chưa chắc.
3. Không sổ nào khác cũng chứa hết các từ đó. Ngoại lệ: gõ đúng nguyên nhãn một sổ kèm mặt hàng, mã hay chữ Hán ("KK - DỪA").

Không chắc thì trả các sổ gần giống, bot hỏi lại. `widen` thêm lại mã, mặt hàng, cảng/bộ đứng cạnh tên trong câu hỏi mà model bỏ
sót khi gọi `tim_khach`, để luật trên xét đủ chữ người hỏi gõ.

`label`: tên sổ dùng trong câu trả lời. Nhiều sổ dùng chung tên hiển thị (một khách, mỗi mặt hàng một sổ), và Zalo không có dòng
"Sổ: …" nên tên trùng thì dùng tên sổ đầy đủ như trang Tổng quan.
"""

from __future__ import annotations

import re
import unicodedata
from collections import Counter

from . import lookup

HAN = "\u3400-\u9fff\uf900-\ufaff"
TOKEN = re.compile(rf"[ht]th[0-9]+|[a-z]+|[0-9]+|[{HAN}]+")
GOODS = {"sau rieng": ("sr", "srdl", "durian"), "thanh long": ("tl",), "gung tuoi": ("gung",), "khoai lang": ("khoai",)}
MODES = {"BO": ("duong bo", "di bo", "hang bo", "bo"), "CANG": ("di cang", "hang cang", "cang", "duong bien")}
FILLERS = frozenset({"khach", "so", "cong", "ty", "cty", "kh"})
UNITS = frozenset({"trieu", "tr", "ty", "ti", "k", "nghin", "ngan", "dong", "d", "cont", "chuyen", "ngay", "thang", "nam", "khach", "phieu"})
NOT_CODE = frozenset({"ma", "so", "tra", "tren", "duoi", "thu", "gan", "hon"})   # "mã 108", "trả 500": số sau không phải mã HTH
# Chữ thường gặp cạnh tên khách, không phải một phần của tên dù trùng chữ trong tên một sổ nào đó.
COMMON = frozenset({"con", "no", "chi", "anh", "em", "co", "chu", "bac", "ong", "ba", "cua", "cho", "va", "voi", "tra", "thu", "tien", "nam", "ngay",
                    "thang", "chua", "roi", "bao", "nhieu", "la", "da", "di", "hoa", "hang", "xe", "cont", "duong", "bo", *FILLERS})
YES = frozenset(["đúng", "dung", "ừ", "ừm", "ờ", "u", "uh", "uhm", "um", "phải", "vâng", "dạ", "ok", "oke", "okay", "yes", "chuẩn", "对", "是", "是的"])
# Chữ đi kèm câu xác nhận: "đúng rồi nha", "ừ xem giúp mình đi".
ASIDE = frozenset(["rồi", "roi", "đó", "do", "đấy", "ấy", "vậy", "nhé", "nha", "nhe", "ạ", "a", "anh", "em", "bạn", "bot", "xem", "tra", "đi", "di",
                   "giúp", "mình", "cho"])
CODE = re.compile(r"[0-9]{3}")   # số của mã HTH, người hỏi hay gõ trơn
BOOK_ID = re.compile(r"(?:so|ma|ma so|so ma)\s+(\d{1,9})")
# Bỏ dấu thì "đưa", "nhận", "buổi" trùng "dừa", "nhãn", "bưởi". Gõ dấu khác thì không phải mặt hàng. Gõ không dấu thì chỉ tính là mặt hàng khi
# chữ liền sau cho thấy rõ (`TWIN_GOODS`): hết ý hay hỏi nợ, có thể qua chữ cảng/bộ. Chữ đi sau "đưa" thì vô kể ("dua 50tr chua", "dua bo chung tu
# chua", "dua di cang"), nên còn lại là chưa rõ và mang thêm dấu ' để không khớp vào mặt hàng (phiên review PR 1173, 25/12/2026).
TWINS = {"dua": "dừa", "nhan": "nhãn", "buoi": "bưởi"}
TWIN_GOODS = re.compile(r"(?:(?:(?:duong )?(?:bo|cang)|duong bien)(?: |$))?(?:$|no$|(?:(?:no|con) bao nhieu|no nhieu|con no)\b)")
BREAK = re.compile(r"[,;?!\n，。、；？！]|\.(?=\s|$)")   # hết một ý: chữ phía bên kia không thuộc tên
# Chữ hỏi nợ model đưa cả vào làm tên ("CONG NO 907 SAU RIENG NO BAO NHIEU"), ở đầu và ở cuối; "bảo", "nở" là chữ của tên.
ASK = {"cong": "công", "no": "nợ", "con": "còn", "bao": "bao", "nhieu": "nhiêu"}
ASK_FRONT = (("cong", "no"), ("con", "no"), ("no",))
ASK_END = (("con", "bao", "nhieu"), ("bao", "nhieu"), ("no", "nhieu"), ("con", "no"), ("no",))
# Chữ model hay đưa vào `tim_khach` mà không phải tên một khách ("khách nợ nhiều nhất", "công nợ hôm nay"). Không ghi chữ là tên người hay gặp.
NOT_NAMES = FILLERS | {"no", "nhieu", "nhat", "it", "nao", "hom", "nay", "qua", "tuan", "thang", "top", "lau", "tre", "dang", "con", "bao", "tong", "bo"}
MAX_JOIN = 4
MAX_NEAR = 6


def _pairs(text: object, *, label: bool = False) -> list[tuple[str, str]]:
    """(từ bỏ dấu, từ như người hỏi gõ) theo thứ tự; từ, số, mã liền ("hth207") và cụm chữ Hán. "đưa" thành "dua'" (`TWINS`).
    `label`: tên sổ hay câu của bot, không có "đưa", "nhận" gõ thiếu dấu; câu của người hỏi thì không dùng."""
    raw = unicodedata.normalize("NFC", str(text or "").lower())
    plain = "".join("d" if ch == "đ" else unicodedata.normalize("NFD", ch)[0] for ch in raw)   # mỗi ký tự một ký tự: giữ vị trí
    out = []
    for found in TOKEN.finditer(plain):
        word, typed = found[0], raw[found.start():found.end()]
        if word in TWINS and typed != TWINS[word]:
            after = TOKEN.findall(BREAK.split(plain[found.end():], maxsplit=1)[0])[:5]
            if not typed.isascii() or not (label or after[:1] == [word] or TWIN_GOODS.match(" ".join(after))):
                word += "'"
        out.append((word, typed))
    return out


def tokens(text: object, *, label: bool = False) -> list[str]:
    return [plain for plain, _ in _pairs(text, label=label)]


def _names(row: dict) -> list[str]:
    found = [row.get("name"), row.get("display_name"), *(row.get("aliases") or []), *(row.get("booking_names") or [])]
    return list(dict.fromkeys(name for name in found if isinstance(name, str) and tokens(name)))


def _goods(row: dict) -> set[str]:
    goods = " ".join(tokens(row.get("commodity")))
    return {goods, *GOODS.get(goods, ())} if goods else set()


ALL_GOODS = frozenset({"sau rieng", "thanh long", "chuoi", "dua", "xoai", "mit", "buoi", "nhan", "gung tuoi", "khoai lang", "ban cuoc",
                       *(word for words in GOODS.values() for word in words)})
# "bo" một mình là chữ trong tên ("SAO BO") hay "bỏ", "bơ": chỉ `covers` (cảng/bộ của đúng sổ) và "bộ" gõ đủ dấu mới tính.
QUALIFIERS = (ALL_GOODS | {word for words in MODES.values() for word in words}) - {"bo"}
# Chữ có dấu chỉ tính khi đúng các từ này: "nhận", "đưa", "buổi" bỏ dấu trùng "nhãn", "dừa", "bưởi".
ACCENTED = frozenset(["sầu", "riêng", "thanh", "long", "chuối", "dừa", "xoài", "mít", "bưởi", "nhãn", "gừng", "tươi", "khoai", "lang", "bán", "cước", "đường", "bộ", "đi", "hàng", "cảng", "biển"])


SHORT = frozenset(word for words in GOODS.values() for word in words)   # cách viết tắt, đã tính vào tên mặt hàng


class Book:
    """Các từ của một sổ, tính sẵn để so."""

    def __init__(self, row: dict):
        self.row = row
        self.words: set[str] = set()
        self.cores: list[list[str]] = []
        self.labels: list[list[str]] = []
        for name in _names(row):
            parts = tokens(name, label=True)
            self.labels.append(parts)
            for size in range(1, MAX_JOIN + 1):
                for at in range(len(parts) - size + 1):
                    self.words.add("".join(parts[at:at + size]))
            self.words.update(found[0] for part in parts if (found := re.findall(r"(?<=[a-z])\d+$", part)))
            for piece in re.split(r"[/;]", name):   # "A KHANG 913 / A KHANG 976": một ô nhiều tên, mỗi tên tính riêng
                if words := tokens(piece, label=True):
                    self.cores.append(_core(words) or words[:1])   # tên chỉ có mã ("HTH998") hay chỉ có chữ Hán: lấy chữ đầu
        self.extra = _goods(row) | set(MODES.get(str(row.get("transport_mode") or ""), ()))

    def covers(self, query: list[str]) -> list[str] | None:
        """Các từ của `query` khớp vào TÊN sổ; None nếu còn từ không có ở đâu trong sổ."""
        hits: list[str] = []
        at = 0
        while at < len(query):
            for size in range(min(MAX_JOIN, len(query) - at), 0, -1):
                part = query[at:at + size]
                if " ".join(part) in self.extra:
                    break
                if "".join(part) in self.words:
                    hits += part
                    break
            else:
                if query[at] not in FILLERS:
                    return None
                size = 1
            at += size
        return hits

    def whole(self, hits: list[str]) -> bool:
        """Người hỏi gõ đủ phần tên riêng của một tên của sổ (viết liền hay rời đều được)."""
        typed = "".join(hits)
        return any("".join(core) in typed for core in self.cores)

    def precise(self, query: list[str]) -> bool:
        """Gõ đúng các từ của một nhãn (không kể thứ tự: "NEBO XOÀI" và "XOÀI NEBO" là một), và nhãn đó có thêm mặt hàng, cảng/bộ, mã
        hay chữ Hán ngoài tên riêng."""
        return _core(query) != query and any(sorted(label) == sorted(query) for label in self.labels)

    def alike(self, query: list[str]) -> bool:
        """Như `precise` nhưng bỏ qua chữ Hán: người gõ "NEBO XOÀI" có thể đang nói sổ "NEBO 星 - XOÀI"."""
        return any(_latin(label) == _latin(query) for label in self.labels)


def _latin(parts: list[str]) -> list[str]:
    return sorted(part for part in parts if part.isascii())


def _core(parts: list[str]) -> list[str]:
    """Tên riêng trong một nhãn: bỏ mặt hàng, cảng/bộ, mã, số, chữ Hán."""
    out: list[str] = []
    at = 0
    while at < len(parts):
        size = next((size for size in (2, 1) if at + size <= len(parts) and " ".join(parts[at:at + size]) in QUALIFIERS), 0)
        if not size and parts[at].isascii() and parts[at].rstrip("'").isalpha():
            out.append(parts[at])
        at += size or 1
    return out


def is_name(text: object) -> bool:
    """Chữ đưa vào `tim_khach` có phần chỉ một khách: tên riêng, mã, số, chữ Hán. "sầu riêng cảng", "khách nợ nhiều nhất" thì không."""
    parts = " ".join(tokens(text)).replace("danh sach", "").split()
    return not set(_core(parts)) <= NOT_NAMES or any(not (part.isascii() and part.rstrip("'").isalpha()) for part in parts)


def words(text: object) -> set[str]:
    """Các chữ của một tên, kể cả mặt hàng, không kể chữ hỏi nợ; "HTH907" và "907" là một."""
    return {part.removeprefix("hth") for part in tokens(text)} - NOT_NAMES - {""}


def own_words(text: object) -> set[str]:
    """Phần chỉ một khách trong một tên hay một câu: tên riêng, số của mã, chữ Hán; bỏ mặt hàng, cảng/bộ và chữ hỏi nợ."""
    parts = tokens(text)
    return {word for word in {*_core(parts), *(part.removeprefix("hth") for part in parts if not part.rstrip("'").isalpha() or not part.isascii())}
            if word not in NOT_NAMES}


def without_name(question: str, name: str) -> str:
    """Câu hỏi bỏ các chữ của một tên khách: tên có chữ "ai", "nhất" không bị đọc thành câu hỏi về nhiều khách."""
    own = set(_core(tokens(name))) - FILLERS
    return " ".join(part for part in tokens(question) if part not in own)


def _named(hits: list[str]) -> bool:
    """Có phần tên thật (từ 2 chữ cái, mã HTH, chữ Hán), không chỉ một số hay một chữ cái."""
    return any(len(part) >= 2 and not part.isdigit() and part not in QUALIFIERS for part in hits)


def _code_and_goods(asked: list[str]) -> str | None:
    """Mã trong câu chỉ có một mã ba số và mặt hàng, không chữ tên riêng nào ("907 sầu riêng"); khác thì None. "sổ 907" có thể là mã sổ
    của web nên không tính."""
    codes = [part for part in asked if CODE.fullmatch(part)]
    if len(codes) != 1 or "so" in asked or not set(_core(asked)) <= FILLERS or not _kinds(asked) - set(MODES):
        return None
    return codes[0]


def _bare(whole: list[tuple[str, str]]) -> list[tuple[str, str]]:
    """Bỏ chữ hỏi nợ ở hai đầu (`ASK_FRONT`, `ASK_END`)."""
    words = tuple(word if typed in (word, ASK.get(word)) else "" for word, typed in whole)
    low = next((len(front) for front in ASK_FRONT if words[:len(front)] == front), 0)
    high = len(words)
    while size := next((len(end) for end in ASK_END if words[low:high][-len(end):] == end), 0):
        high -= size
    return whole[low:high]


def _maybe(row: dict, asked: list[str]) -> bool:
    """Sổ chưa ghi mặt hàng hay cảng/bộ có thể là sổ người hỏi nói: điền thứ họ gõ vào chỗ trống thì khớp."""
    kinds = _kinds(asked)
    goods, mode = next(iter(kinds - set(MODES)), None), next(iter(kinds & set(MODES)), None)
    return Book({**row, "commodity": row.get("commodity") or goods, "transport_mode": row.get("transport_mode") or mode}).covers(asked) is not None


def find(query: object, rows: list[dict]) -> tuple[list[tuple[dict, str, int]], bool]:
    """(các sổ [(dòng, kiểu khớp, điểm)], chắc hay chưa). Chắc thì đúng một sổ; chưa chắc thì các sổ để hỏi lại, gần nhất trước."""
    kept = _bare(_pairs(query))
    asked = [word for word, _ in kept]
    if not asked:
        return [], False
    query = " ".join(typed for _, typed in kept)
    books = [Book(row) for row in rows]
    whole = tokens(query, label=True)
    # Gõ đúng nguyên một nhãn thì chữ trong nhãn không phải "đưa" thiếu dấu, trừ khi "đưa" đứng cuối vì "bao nhieu" vừa bị bỏ.
    if not asked[-1].endswith("'") and any(whole in book.labels for book in books):
        asked = whole
    code = _code_and_goods(asked)
    full: list[tuple[Book, list[str]]] = []
    unknown: list[tuple[Book, list[str]]] = []   # sổ cùng mã còn để trống mặt hàng hay cảng/bộ
    for book in books:
        hits = book.covers(asked)
        if hits is not None and (code or _named(hits)):
            full.append((book, hits))
        elif code in book.words and _maybe(book.row, asked):
            unknown.append((book, [code]))
    by_id = BOOK_ID.fullmatch(" ".join(asked))
    if by_id:
        full = [(book, [by_id[1]]) for book in books if book.row.get("id") == int(by_id[1])]
        coded = [(book, [by_id[1]]) for book in books if by_id[1] in book.words and book.row.get("id") != int(by_id[1])]
        if len(full) == 1 and not coded:
            return [(full[0][0].row, "ma_so", 100)], True
        return [(book.row, "ma_so", 90) for book, _ in full + coded], False
    exact = [book for book, _ in full if book.precise(asked)]
    if len(exact) == 1 and all(book is exact[0] for book, _ in full if book.alike(asked)):
        return [(exact[0].row, "exact", 100)], True
    if full:
        sure = len(full) == 1 and not unknown and (code is not None or full[0][0].whole(full[0][1]))
        ranked = sorted(full + unknown, key=lambda item: (asked not in item[0].labels, not item[0].whole(item[1]), item[0].row["id"]))
        return [(book.row, "exact" if asked in book.labels else "full", 95 if book.whole(hits) else 85) for book, hits in ranked], sure
    return _near(query, asked, books), False


def _near(query: object, asked: list[str], books: list[Book]) -> list[tuple[dict, str, int]]:
    """Không sổ nào có đủ các từ: vài sổ gần giống để hỏi lại. Tính theo số từ tên trùng, rồi chữ đầu và gõ sai chính tả."""
    found = []
    words = [part for part in asked if part not in FILLERS]
    for book in books:
        hits = [part for part in words if part in book.words and part not in QUALIFIERS]
        share = len(hits) / max(1, len([part for part in words if part not in QUALIFIERS]))
        score, kind = (int(share * 75), "partial") if share >= 0.5 and _named(hits) else (0, "")
        other, other_kind = lookup.name_match(str(query), _names(book.row))
        if other_kind in ("initials", "fuzzy", "partial") and min(other, 80) > score:
            score, kind = min(other, 80), other_kind
        if score:
            found.append((book.row, kind, score))
    if not found:   # "907 xoài", "907 hn": không sổ nào đủ, đưa các sổ mang mã đó để hỏi
        found = [(book.row, "partial", 50) for book in books if any(CODE.fullmatch(part) and part in book.words for part in words)]
    found.sort(key=lambda item: (-item[2], item[0]["id"]))
    # "mau linh hn": chỉ một sổ được gõ đủ tên riêng thì hỏi đúng sổ đó ("Sổ …?"), người hỏi chỉ cần đáp "đúng".
    typed = {book.row["id"] for book in books if book.whole([part for part in words if part in book.words])}
    best = [item for item in found if item[0]["id"] in typed]
    return best if len(best) == 1 else found[:MAX_NEAR]


def tip(kinds: list[str], guessed: bool) -> str:
    """Lời dặn model khi `find` chưa chắc. `kinds`: kiểu khớp của các sổ tìm ra; `guessed`: tên do model tự sửa."""
    if not kinds:
        return ("Không sổ nào có tên này, chưa sổ nào được chọn. Người hỏi đang nói một khách thì nói không thấy tên đó, hỏi tên đầy đủ hay mã HTH; không tự chọn một sổ "
                "trong danh sách")
    if guessed or not set(kinds) & {"exact", "full", "ma_so"}:
        return "Không có sổ nào đủ các chữ này: nói không thấy đúng tên đó, rồi hỏi có phải một trong các sổ gần giống"
    return "Nhiều sổ khớp: ghi tên từng sổ kèm mặt hàng, cảng/bộ và hỏi người dùng muốn sổ nào"


def _span(plain: list[str], name: object) -> tuple[int, int] | None:
    """Chỗ của tên trong câu hỏi, viết liền hay rời đều được ("maulinh", "mau linh")."""
    part = "".join(tokens(name))
    return next(((start, end) for start in range(len(plain)) for end in range(start + 1, len(plain) + 1)
                 if "".join(plain[start:end]) == part), None) if part else None


def widen(question: object, name: object, rows: list[dict] | tuple = ()) -> str:
    """Tên model đưa vào `tim_khach`, thêm lại chữ người hỏi gõ sát trước hay sau tên đó mà model bỏ sót: chữ cũng thuộc tên một sổ
    trong `rows` ("qq" của "qq a test"), rồi mã, mặt hàng, cảng/bộ. Không lấy qua dấu phẩy: "sầu riêng, 907" là hai ý."""
    whole = _pairs(question)
    plain = [word for word, _ in whole]
    text = str(question or "")
    cuts = {len(_pairs(text[:found.start()])) for found in BREAK.finditer(text)}   # hết ý ngay trước từ thứ mấy
    span = _span(plain, name)
    if span is None:
        return str(name or "")
    low, high = span
    books = [book for book in map(Book, rows) if book.covers(plain[low:high]) is not None]
    grown = bool(books)
    while grown:
        grown = False
        for start, end, word in ((low - 1, high, low - 1), (low, high + 1, high)):
            if start < 0 or end > len(plain) or (high if word == high else low) in cuts or plain[word] in COMMON or plain[word].isdigit():
                continue
            if any(plain[word] in (book.covers(plain[start:end]) or ()) for book in books):
                low, high, grown = start, end, True
                break
    while size := _qualifier(whole, high, cuts, forward=True):
        high += size
    while size := _qualifier(whole, low, cuts, forward=False):
        low -= size
    back = [typed if word.endswith("'") else word for word, typed in whole]   # "nhân" giữ dấu để không thành nhãn
    return " ".join([*back[low:span[0]], str(name), *back[span[1]:high]])


def _qualifier(whole: list[tuple[str, str]], at: int, cuts: set[int], *, forward: bool) -> int:
    """Số từ của một mã, mặt hàng hay cảng/bộ bắt đầu ở `at` (hoặc kết thúc ngay trước `at`); 0 nếu không phải."""
    for size in (2, 1):
        low, high = (at, at + size) if forward else (at - size, at)
        if low < 0 or high > len(whole) or cuts & set(range(low, high) if forward else range(low + 1, high + 1)):
            continue
        phrase = " ".join(plain for plain, _ in whole[low:high])
        typed = [raw for _, raw in whole[low:high]]
        if (phrase in QUALIFIERS and all(raw.isascii() or raw in ACCENTED for raw in typed)) or typed == ["bộ"]:
            return size
        if size == 1 and re.fullmatch(r"[ht]th[0-9]+", phrase):
            return 1
        if size == 1 and re.fullmatch(r"[0-9]{3}", phrase):
            after = whole[high][0] if high < len(whole) else ""
            return 0 if after in UNITS or (low and whole[low - 1][0] in NOT_CODE) else 1
    return 0


def agreed(question: object, name: object, rows: list[dict], before: object, reply: object) -> int | None:
    """Người hỏi chỉ đáp "đúng", "ừ" cho câu bot vừa hỏi lại ("Sổ …?", `reply`): mã sổ, nếu câu bot nêu đúng một sổ và tên model đưa là của
    sổ đó hay là tên người hỏi gõ ở câu trước (`before`). Câu đáp có chữ khác, hay câu bot nêu hai sổ ("A hay B?") thì None (chọn như thường)."""
    typed, asked = [raw for _, raw in _pairs(question)], tokens(name)
    if not asked or not set(typed) & YES or not set(typed) <= YES | ASIDE:
        return None
    plain = re.sub(r'["“”][^"“”]*["“”]', " ", str(reply or ""))   # bỏ tên người hỏi gõ mà bot nhắc lại trong ngoặc kép
    left, found = f" {' '.join(tokens(plain, label=True))} ", []
    if " hay " in left or " hoac " in left:
        return None
    for ident, shown in sorted(labels(rows).items(), key=lambda item: -len(item[1] or "")):   # nhãn dài trước: "SAO" không khớp trong "DUONG BO SAO"
        spot = f" {' '.join(tokens(shown, label=True))} "
        if spot.strip() and spot in left:
            found.append(ident)
            left = left.replace(spot, " | ")
    row = next((row for row in rows if found == [row["id"]]), None)
    if row is None or f" {' '.join(asked)} " in left:
        return None
    return found[0] if Book(row).covers(asked) is not None or _span(tokens(before), name) is not None else None


def typed(name: object, question: object, *before: object, asked_before: tuple = ()) -> bool:
    """Tên model đưa vào `tim_khach` có đủ trong câu hỏi hay các lượt trước (`before`: câu bot, `asked_before`: câu người hỏi) không: chữ tên riêng,
    mã, chữ Hán, và mặt hàng, cảng/bộ (viết khác cũng được: "sr" là sầu riêng). Model tự sửa hay tự thêm chữ ("208" thành "207") thì không: sổ tìm ra phải hỏi lại."""
    parts, asked = tokens(name), tokens(question)
    if any(word in parts and f"{word}'" in asked and word not in asked for word in TWINS):
        return False   # câu hỏi nói "đưa": chữ "dừa" bot kể ở câu trước không phải lời người hỏi
    heard = [*asked, *(word for text in asked_before for word in tokens(text)), *(word for text in before for word in tokens(text, label=True))]
    whole = "".join(heard)
    own = [*_core(parts), *(re.sub(r"^[ht]th", "", part) for part in parts if not (part.isascii() and part.isalpha()))]
    return all(part in whole for part in own) and _kinds(parts) <= _kinds(heard)


def _kinds(parts: list[str]) -> set[str]:
    """Các mặt hàng và cảng/bộ được nhắc, quy về một cách viết."""
    phrases = {" ".join(parts[at:at + size]) for size in (1, 2) for at in range(len(parts) - size + 1)}
    return {kind for kind in ALL_GOODS | set(MODES) if phrases & {kind, *GOODS.get(kind, ()), *MODES.get(kind, ())}} - SHORT


def labels(rows: list[dict]) -> dict[int, str]:
    """Mã sổ → tên sổ trong câu trả lời: tên hiển thị; trùng tên hiển thị với sổ khác, hay khác hẳn tên sổ, thì tên sổ đầy đủ (thêm mặt hàng
    nếu tên chưa có), để người đọc biết đúng sổ nào."""
    shown = {row["id"]: tokens(row.get("display_name") or row.get("name")) for row in rows}
    times = Counter(map(tuple, shown.values()))
    out = {}
    for row in rows:
        name, display = row.get("name"), row.get("display_name")
        twin = times[tuple(shown[row["id"]])] > 1
        text = name if name and (twin or not set(shown[row["id"]]) & set(tokens(name))) else display or name
        goods = row.get("commodity")
        if twin and text and goods and not any(f" {word} " in f" {' '.join(tokens(text))} " for word in _goods(row)):
            text = f"{text} ({goods})"
        out[row["id"]] = text
    return out
