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
    "bên", "phí", "phụ phí", "cước", "đợt", "kỳ", "quý", "hẹn", "hứa", "ai", "người", "phụ trách", "thanh toán", "chuyển khoản", "chuyển", "đóng", "thiếu", "check", "lịch sử", "đối chiếu", "cập nhật", "lần cuối", "nay", "giúp mình", "giùm mình", "dùm mình", "tuổi nợ", "nữa", "luôn", "thôi", "thêm", "tiếp", "nào", "hả", "à", "alo", "hello", "chào", "thế", "á", "nhá", "giờ", "bây giờ",
    "cơ", "ck", "bn", "nhiu", "hiện", "hiện tại", "mới", "vừa", "vat", "cấn trừ",
    *sorted(chon_so.YES - {"chuẩn", "dung"}), *sorted(chon_so.ASIDE - {"a", "do"}))
# Lời hỏi mà bỏ dấu thì hay là tên người: Minh, Gia, Quy, Trọng, Lai... Gõ thiếu dấu trong câu có dấu thì là tên.
_NAMES = frozenset({"minh", "gia", "quy", "ky", "trong", "tinh", "thi", "du", "lai", "tu", "cung", "tra", "nha", "hua", "ma", "de", "luc", "sao", "ban", "bao", "phi", "toi", "dau", "ai", "van", "khi", "in", "dung", "vang", "thoi", "them", "chao", "ha", "hien", "moi", "vua"})
_EITHER = frozenset({"minh", "dung", "vang", "ha", "hien", "moi", "vua"})   # câu không dấu cũng không đoán: tên khách hay "mình", "đúng", "hiện" thì hỏi lại
# Các chữ của `chon_so.COMMON` khi gõ đủ dấu. Gõ dấu khác thì là tên: "bảo", "hòa", "thắng".
_COMMON = frozenset({"còn", "nợ", "chị", "chỉ", "có", "cô", "chú", "chủ", "bác", "ông", "bà", "của", "và", "với", "trả", "tiền", "năm", "ngày", "tháng", "chưa", "rồi", "nhiêu", "nhiều", "là",
                     "đã", "đi", "hóa", "hoá", "hàng", "đường", "bộ", "bỏ", "khách", "số", "sổ", "công", "cộng", "tỷ", "triệu"})
_TITLES = frozenset({"a", "c", "e"})   # "a Tuấn" là "anh Tuấn"
_PHRASES = [[(ten_khach._plain(word), word) for word in phrase.split()] for phrase in _ASKING]


def _shown(text: str) -> list[str]:
    """Các từ như người hỏi gõ, còn chữ hoa; cùng thứ tự với `chon_so._pairs`."""
    return [text[found.start():found.end()] for found in chon_so.TOKEN.finditer(ten_khach._plain(text))]


def _strange(text: str, pairs: list[tuple[str, str]], capital: list[bool]) -> set[int]:
    """Chỗ các từ không phải lời hỏi, mặt hàng, số: tên riêng, hay lời hỏi chưa biết. Câu có gõ dấu thì chữ thiếu dấu hay là tên (`_NAMES`) không phải lời hỏi ("Minh"
    không phải "mình"); câu không dấu thì "minh" cũng chỉ là "mình" trong cụm "giup minh"."""
    found = set()
    for at, _left in ten_khach.rest_at(text):
        plain, typed = pairs[at]
        word = plain.rstrip("'")
        number_after = len(word) == 1 and at + 1 < len(pairs) and pairs[at + 1][0].isdigit()   # "T 11"
        goods = plain != word and typed.isascii() and not capital[at]                          # "dua" chưa rõ dừa hay đưa
        if word.isascii() and word.isalpha() and not number_after and not goods:
            found.add(at)
    for at in range(len(pairs)):
        for phrase in _PHRASES:
            part = pairs[at:at + len(phrase)]
            loose = len(phrase) > 1 or phrase[0][0] not in _NAMES or (text.isascii() and phrase[0][0] not in _EITHER)
            if len(part) == len(phrase) and not capital[at] and all(
                    typed == accented or (loose and typed.isascii() and plain.rstrip("'") == want) for (plain, typed), (want, accented) in zip(part, phrase, strict=True)):
                found -= set(range(at, at + len(phrase)))
    return found


def _common(plain: str, typed: str) -> bool:
    return plain in chon_so.COMMON | chon_so.UNITS and (typed.isascii() or typed in _COMMON)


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
    names, same_accent = {at for at, _word in ten_khach.rest_at(text)}, "".join(typed for _word, typed in chon_so._pairs(name))
    # Chữ của tên có ở nhiều chỗ: bỏ chỗ chỉ là lời hỏi ("Bảo Ngọc nợ bao nhiêu"), rồi chọn chỗ gõ đúng dấu, viết hoa như một tên.
    for likely in (lambda places: places & names, lambda places: "".join(pairs[at][1] for at in sorted(places)) == same_accent,
                   lambda places: not text.isupper() and shown[min(places)][:1].isupper()):
        spots = [places for places in spots if likely(places)] or spots

    def grow(places: set[int]) -> set[int]:
        strange = unknown - places
        odd = {at for at in strange if not _common(*pairs[at])}   # "trả", "chưa", "triệu" không làm câu khó hiểu hơn
        named = any(shown[at][:1].isupper() for at in places) and not text.isupper()

        def mine(at: int, before: bool) -> bool:
            """`before`: chữ này đứng trước tên. "Anh" đứng sau tên là một phần của tên ("Tuấn Anh"), không phải cách xưng hô."""
            if not before and pairs[at][1] == "anh":
                return True
            if at not in strange or (before and plain[at] in _TITLES):
                return False
            upper = capital[at] or (before and shown[at][:1].isupper() and not _common(*pairs[at]))   # "Kiệt Tuấn còn nợ": chữ đầu câu
            same = sum(1 for other in odd if not any(min(at, other) < cut <= max(at, other) for cut in cuts))   # chữ lạ trong cùng một ý
            return (named and upper) or (at in odd and same <= MAX_LOWER)

        kept = set(places)
        while more := {at for at in range(len(pairs)) if at not in kept
                       and ((at - 1 in kept and at not in cuts and mine(at, False)) or (at + 1 in kept and at + 1 not in cuts and mine(at, True)))}:
            kept |= more
        return kept

    grown = [grow(places) for places in spots]
    if all(plain[at] in chon_so.COMMON | _NAMES and shown[at].islower() and shown[at].isascii() for places in spots for at in places):
        # "kim chi chi bao nhieu": chữ đứng một mình có thể chỉ là lời hỏi
        spots, grown = zip(*([pair for pair in zip(spots, grown, strict=True) if pair[0] != pair[1]] or zip(spots, grown, strict=True)), strict=True)
    if any(kept == places for kept, places in zip(grown, spots, strict=True)):
        return name
    said = {plain[at].rstrip("'") for at in grown[0]}
    whole = "".join(chon_so.tokens(name)) in "".join(plain[at] for at in sorted(spots[0]))   # mọi chữ của tên đều ở trong câu
    added = [] if whole else [typed for word, typed in chon_so._pairs(name) if word.rstrip("'") not in said]   # mặt hàng model thêm thì giữ
    return " ".join([*(pairs[at][1] for at in sorted(grown[0])), *added])
