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

MAX_LOWER = 2   # câu gõ thường: nhiều chữ lạ hơn thì là lời hỏi chưa biết, không phải tên
# Lời hỏi hay đứng sát tên khách, ngoài các cụm `ten_khach` đã biết. Viết hoa giữa câu thì vẫn có thể là tên ("Tuấn Thu").
_ASKING = (
    "như thế nào", "thế nào", "ra sao", "làm sao", "vì sao", "tại sao", "sao", "so sánh", "so với", "thay đổi", "tăng", "giảm", "tình hình", "tình trạng", "kiểm tra", "cụ thể", "chi tiết",
    "hỏi", "tính", "tìm", "báo", "gửi", "in", "mở", "ghi", "sửa", "gì", "ở", "đâu", "khi", "lúc", "bao giờ", "được", "không", "nhỉ", "ơi", "hay", "hoặc", "thì", "mà", "để", "giá", "bảng giá",
    "phiếu", "chuyến", "container", "booking", "debit", "debit note", "note", "số", "dư", "đầu kỳ", "cuối kỳ", "phát sinh", "sẽ", "vẫn", "cũng", "lại", "này", "kia", "về", "từ", "đến", "tới", "trong", "theo",
    "bên", "phí", "phụ phí", "cước", "đợt", "kỳ", "quý", "hẹn", "hứa", "ai", "người", "phụ trách", *sorted(chon_so.ASIDE - {"a", "do"}))
_PHRASES = [[(ten_khach._plain(word), word) for word in phrase.split()] for phrase in _ASKING]


def _shown(text: str) -> list[str]:
    """Các từ như người hỏi gõ, còn chữ hoa; cùng thứ tự với `chon_so._pairs`."""
    return [text[found.start():found.end()] for found in chon_so.TOKEN.finditer(ten_khach._plain(text))]


def _strange(text: str, pairs: list[tuple[str, str]], capital: list[bool]) -> set[int]:
    """Chỗ các từ không phải lời hỏi, mặt hàng, số: tên riêng, hay lời hỏi chưa biết."""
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
            if len(part) == len(phrase) and not capital[at] and all(
                    typed == accented or (typed.isascii() and plain.rstrip("'") == want) for (plain, typed), (want, accented) in zip(part, phrase, strict=True)):
                found -= set(range(at, at + len(phrase)))
    return found


def restore(question: object, name: str) -> str:
    """`name` (đã qua `chon_so.widen`) thêm lại các chữ lạ người hỏi gõ sát trước, sát sau nó. Không qua dấu câu; tên không có trong câu thì giữ nguyên."""
    text = unicodedata.normalize("NFC", str(question or ""))
    pairs, shown = chon_so._pairs(text), _shown(text)
    span = chon_so._span([plain for plain, _typed in pairs], name)
    if span is None or len(shown) != len(pairs):
        return name
    cuts = {0, *(len(chon_so._pairs(text[:found.start()])) for found in chon_so.BREAK.finditer(text))}
    capital = [word[:1].isupper() and not text.isupper() and at not in cuts for at, word in enumerate(shown)]   # chữ hoa đầu câu không nói gì
    strange = _strange(text, pairs, capital) - set(range(*span))
    named = any(word[:1].isupper() for word in shown[span[0]:span[1]]) and not text.isupper()

    def mine(at: int) -> bool:
        word = pairs[at][0]
        if at not in strange:
            return False
        return (named and capital[at]) or (word not in chon_so.COMMON and len(strange) <= MAX_LOWER)

    low, high = span
    while high < len(pairs) and high not in cuts and mine(high):
        high += 1
    while low > 0 and low not in cuts and mine(low - 1):
        low -= 1
    if named and low > 0 and low not in cuts and low - 1 in strange and shown[low - 1][:1].isupper() and pairs[low - 1][0] not in chon_so.COMMON:
        low -= 1   # "Kiệt Tuấn còn nợ": chữ đầu câu
    return re.sub(r"\s+", " ", " ".join([*(typed for _plain, typed in pairs[low:span[0]]), name, *(typed for _plain, typed in pairs[span[1]:high])]))
