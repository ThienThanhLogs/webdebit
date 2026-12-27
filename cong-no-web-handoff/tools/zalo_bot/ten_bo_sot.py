"""Chữ của tên khách người hỏi gõ mà model bỏ sót khi tìm (thẻ v392, 27/12/2026).

Hỏi "Tuấn Kiệt" mà model chỉ tìm "Tuấn" thì sổ TUAN ra "chắc" và bot đọc nợ của khách khác. `chon_so.widen` chỉ thêm lại chữ có trong tên một sổ,
nên không thấy "Kiệt" khi chưa sổ nào tên đó. `restore` thêm lại cả chữ lạ đứng sát tên; tìm đủ tên thì không ra sổ chắc và bot hỏi lại như thường.

Chữ lạ là một phần của tên khi viết hoa giữa câu, hay khi câu không còn chữ lạ nào khác ngoài tối đa hai chữ (câu gõ thường: "tuan kiet con no"). Đoán
thừa thì bot hỏi lại một lần, đoán thiếu thì như trước khi có file này.
"""

from __future__ import annotations

import re
import unicodedata

from . import chon_so, ten_khach

JOIN = re.compile(r"[/&+]")   # "Tuấn/Hiếu": hai khách
MAX_LOWER = 2   # câu gõ thường: nhiều chữ lạ hơn thì là lời hỏi chưa biết, không phải tên
# Lời hỏi hay đứng sát tên khách, ngoài các cụm `ten_khach` đã biết. Viết hoa giữa câu thì vẫn có thể là tên ("Tuấn Thu").
_ASKING = (
    "như thế nào", "thế nào", "ra sao", "làm sao", "vì sao", "tại sao", "sao", "so sánh", "so với", "thay đổi", "tăng", "giảm", "tình hình", "tình trạng", "kiểm tra", "cụ thể", "chi tiết",
    "hỏi", "tính", "tìm", "báo", "gửi", "in", "mở", "ghi", "sửa", "gì", "ở", "đâu", "khi", "lúc", "bao giờ", "được", "không", "nhỉ", "ơi", "hay", "hoặc", "thì", "mà", "để", "giá", "bảng giá",
    "phiếu", "chuyến", "container", "booking", "debit", "debit note", "note", "số", "dư", "đầu kỳ", "cuối kỳ", "phát sinh", "sẽ", "vẫn", "cũng", "lại", "này", "kia", "về", "từ", "đến", "tới", "trong", "theo",
    "bên", "phí", "phụ phí", "cước", "đợt", "kỳ", "quý", "hẹn", "hứa", "ai", "người", "phụ trách", "giúp mình", "giùm mình", "dùm mình", "tuổi nợ", *sorted(chon_so.ASIDE - {"a", "do"}))
_PHRASES = [[(ten_khach._plain(word), word) for word in phrase.split()] for phrase in _ASKING]


def _shown(text: str) -> list[str]:
    """Các từ như người hỏi gõ, còn chữ hoa; cùng thứ tự với `chon_so._pairs`."""
    return [text[found.start():found.end()] for found in chon_so.TOKEN.finditer(ten_khach._plain(text))]


def _strange(text: str, pairs: list[tuple[str, str]], capital: list[bool]) -> set[int]:
    """Chỗ các từ không phải lời hỏi, mặt hàng, số: tên riêng, hay lời hỏi chưa biết. Câu có gõ dấu thì một chữ thiếu dấu không phải lời hỏi ("Minh" không
    phải "mình"); câu không dấu thì "minh" cũng chỉ là "mình" trong cụm "giup minh"."""
    left, found = ten_khach.rest(text), set()
    for at, (plain, typed) in enumerate(pairs):
        word = plain.rstrip("'")
        if word not in left:
            continue
        left.remove(word)
        number_after = len(word) == 1 and at + 1 < len(pairs) and pairs[at + 1][0].isdigit()   # "T 11"
        goods = plain != word and typed.isascii() and not capital[at]                          # "dua" chưa rõ dừa hay đưa
        if word.isascii() and word.isalpha() and not number_after and not goods:
            found.add(at)
    for at in range(len(pairs)):
        for phrase in _PHRASES:
            part = pairs[at:at + len(phrase)]
            loose = len(phrase) > 1 or (text.isascii() and phrase[0][0] != "minh")
            if len(part) == len(phrase) and not capital[at] and all(
                    typed == accented or (loose and typed.isascii() and plain.rstrip("'") == want) for (plain, typed), (want, accented) in zip(part, phrase, strict=True)):
                found -= set(range(at, at + len(phrase)))
    return found


def _places(plain: list[str], name: str) -> list[set[int]]:
    """Những chỗ có các chữ của `name` trong câu: liền nhau thì mọi chỗ, không thì một chỗ gần nhau nhất, khi model bỏ một chữ ở giữa ("Tuấn dừa" của "Tuấn
    Kiệt dừa") hay thêm mặt hàng câu không có."""
    whole, start = [], 0
    while (span := chon_so._span(plain[start:], name)) is not None:
        whole.append(set(range(start + span[0], start + span[1])))
        start += span[1]
    if whole:
        return whole
    for wanted in (chon_so.tokens(name), ten_khach.rest(name)):
        found = []
        for start in range(len(plain)):
            spots: list[int] = []
            for word in wanted:
                at = next((at for at in range(spots[-1] + 1 if spots else start, len(plain)) if plain[at].rstrip("'") == word.rstrip("'")), None)
                if at is None:
                    break
                spots.append(at)
            if spots and len(spots) == len(wanted):
                found.append(spots)
        if found:
            return [set(min(found, key=lambda spots: spots[-1] - spots[0]))]
    return []


def restore(question: object, name: str) -> str:
    """`name` (đã qua `chon_so.widen`) thêm lại các chữ lạ người hỏi gõ sát các chữ của nó. Không qua dấu câu hay dấu nối hai khách ("Tuấn/Hiếu"). Tên không có
    trong câu, hay có chỗ đứng một mình ("Mẫu Linh và Linh"), thì giữ nguyên."""
    text = unicodedata.normalize("NFC", str(question or ""))
    pairs, shown = chon_so._pairs(text), _shown(text)
    plain = [word for word, _typed in pairs]
    spots = _places(plain, name)
    if not spots or len(shown) != len(pairs):
        return name
    cuts = {0, *(len(chon_so._pairs(text[:found.start()])) for sign in (chon_so.BREAK, JOIN) for found in sign.finditer(text))}
    capital = [word[:1].isupper() and not text.isupper() and at not in cuts for at, word in enumerate(shown)]   # chữ hoa đầu câu không nói gì
    unknown = _strange(text, pairs, capital)

    def grow(places: set[int]) -> set[int]:
        strange = unknown - places
        odd = {at for at in strange if plain[at] not in chon_so.COMMON | chon_so.UNITS}   # "trả", "chưa", "triệu" không làm câu khó hiểu hơn
        named = any(shown[at][:1].isupper() for at in places) and not text.isupper()

        def mine(at: int, before: bool) -> bool:
            """`before`: chữ này đứng trước tên. "Anh" đứng sau tên là một phần của tên ("Tuấn Anh"), không phải cách xưng hô."""
            if not before and pairs[at][1] == "anh":
                return True
            if at not in strange:
                return False
            upper = capital[at] or (before and shown[at][:1].isupper() and plain[at] not in chon_so.COMMON)   # "Kiệt Tuấn còn nợ": chữ đầu câu
            same = sum(1 for other in odd if not any(min(at, other) < cut <= max(at, other) for cut in cuts))   # chữ lạ trong cùng một ý
            return (named and upper) or (at in odd and same <= MAX_LOWER)

        kept = set(places)
        while more := {at for at in range(len(pairs)) if at not in kept
                       and ((at - 1 in kept and at not in cuts and mine(at, False)) or (at + 1 in kept and at + 1 not in cuts and mine(at, True)))}:
            kept |= more
        return kept

    grown = [grow(places) for places in spots]
    if any(kept == places for kept, places in zip(grown, spots, strict=True)):
        return name
    said = {plain[at].rstrip("'") for at in grown[0]}
    whole = "".join(chon_so.tokens(name)) in "".join(plain[at] for at in sorted(spots[0]))   # mọi chữ của tên đều ở trong câu
    added = [] if whole else [typed for word, typed in chon_so._pairs(name) if word.rstrip("'") not in said]   # mặt hàng model thêm thì giữ
    return " ".join([*(pairs[at][1] for at in sorted(grown[0])), *added])
