"""Chữ nào là tên một khách, chữ nào chỉ là lời hỏi (tách khỏi `chon_so.py` 25/12/2026, phiên review PR 1186).

Một cụm là lời hỏi khi các mẫu ở đây phủ hết nó ("top 5 khách nợ", "khách trễ hạn", "sầu riêng bộ"); còn thừa chữ nào thì chữ đó là tên. So có dấu khi
chữ có dấu, và chữ dễ nhầm chỉ tính trong cả cụm: bỏ dấu thì Tuấn là "tuần", Thắng là "tháng", Nhật là "nhất", nên "tuần này" là lời hỏi mà "Tuấn",
"tuan" là tên. Không chắc thì coi là tên: đoán thừa thì bot hỏi lại, đoán thiếu thì bot đưa số của khách khác.
"""

from __future__ import annotations

import difflib
import itertools
import re
import unicodedata

from . import chon_so

GOODS = ("sầu riêng", "thanh long", "chuối", "dừa", "dưa hấu", "xoài", "mít", "bưởi", "gừng", "gừng tươi", "khoai", "khoai lang", "bán cước",
         "sr", "srdl", "durian", "tl")
_PHRASES = (
    *GOODS, *(f"{goods} {mode}" for goods in (*GOODS, "nhãn") for mode in ("bộ", "cảng")), "đường bộ", "đi bộ", "hàng bộ", "đi cảng", "hàng cảng", "đường biển",
    "khách", "khách hàng", "kh", "sổ", "cty", "công ty", "công nợ", "nợ", "nhiều", "còn", "nào", "top", "những khách", "các khách", "các sổ", "các cty", "tất cả", "toàn bộ", "danh sách",
    "liệt kê", "bao nhiêu", "mấy khách", "mọi khách", "từng khách", "nhiều nhất", "lớn nhất", "cao nhất", "lâu nhất", "ít nhất", "thấp nhất", "cũ nhất",
    "mới nhất", "gần nhất", "nợ lâu", "nợ trễ", "nợ quá", "đang nợ", "tổng nợ", "tổng cộng", "quá hạn", "trễ hạn", "tới hạn", "đến hạn", "trong hạn", "hạn trả", "trễ hẹn", "lỡ hẹn",
    "chưa trả", "chưa thu", "đã trả", "trả nợ", "trả tiền", "trả trễ", "chưa giá", "chưa có giá", "cần chú ý", "cần nhắc", "cần đòi", "cần thu",
    "ai nợ", "ai đang", "ai còn", "ai chưa", "ai trả", "ai trễ", "ai quá", "là ai", "hôm nay", "hôm qua", "tuần này", "tuần trước", "tháng này", "tháng trước",
    "năm nay", "năm ngoái", "tháng #", "ngày #", "top #", "# khách", "# tháng", "# ngày", "# tuần", "# sổ",
    "who", "owes", "the", "most", "all", "customer", "customers", "overdue", "debt", "list")
# Một mình thì phải gõ đủ dấu mới là lời hỏi; không dấu thì có thể là tên (Tuấn, Thắng, Đặng, Tống, Mây, Nhung, Nhân).
_ACCENTED = ("tuần", "tháng", "ngày", "đang", "tổng", "tỷ", "mấy", "mọi", "từng", "những", "các", "quá", "trễ", "bộ", "cảng", "nhãn")
_HAN = re.compile("所有|全部|客户|公司|谁|哪个|哪些|哪|欠款|欠|最多|前|名单|榴莲|火龙果|香蕉|椰子|芒果|菠萝蜜|柚子|龙眼|逾期|多少|钱|还|今天|本月|这个月|上个月|的|吗|是|几|个|家|了")
# Câu hỏi về nhiều khách, trên câu đã bỏ dấu. "Lần trả gần nhất", "ai phụ trách khách X" vẫn hỏi một khách.
_MANY = re.compile(
    r"(?<![a-z])(?:top|(?:khach|so) (?:hang )?nao|(?:nhung|cac|moi|tung|may|tat ca(?: cac)?|toan bo|\d{1,2}) (?:khach|so|cty|cong ty)|nhieu khach|danh sach"
    r"|liet ke|khach (?:hang )?(?:dang |con )?(?:no (?:nhieu|lau|qua|tre|lon|cao)|qua han|tre|chua tra|can chu y|lo hen)|who|which|all customers|la ai)(?![a-z])"
    r"|(?:^|[,.;:?!\n]\s*)ai (?!phu trach|la|quan ly|nhap|ghi|sua)|谁|哪|所有|全部|最多|名单")
NAME_KEYS = ("ten", "name", "display_name", "khach", "ten_khach", "source_name", "target_name")
NEAR = 0.75   # "mau lin" và "mau linh"
MAX_JOIN = 4


def _plain(text: object) -> str:
    raw = unicodedata.normalize("NFC", str(text or "").lower())
    return "".join("d" if ch == "đ" else unicodedata.normalize("NFD", ch)[0] for ch in raw)


def _units() -> dict[str, list[tuple[tuple[str, str], ...]]]:
    found: dict[str, list[tuple[tuple[str, str], ...]]] = {}
    for phrase in _PHRASES:
        unit = tuple((_plain(word), word) for word in phrase.split())
        found.setdefault(unit[0][0], []).append(unit)
    return found


UNITS = _units()


def _fits(words: list[tuple[str, str]], unit: tuple[tuple[str, str], ...]) -> bool:
    """Có dấu thì so có dấu. Không dấu thì so không dấu; "dua'" (`chon_so.TWINS`, chưa rõ dừa hay đưa) chỉ tính trong cụm nhiều chữ: "dua hau"."""
    for (plain, typed), (want, accented) in zip(words, unit, strict=True):
        same = plain.isdigit() and len(plain) <= 2 if want == "#" else typed == accented if not typed.isascii() \
            else (plain.rstrip("'") if len(unit) > 1 else plain) == want
        if not same:
            return False
    return True


def rest(text: object) -> list[str]:
    """Các chữ còn lại sau khi bỏ lời hỏi, mặt hàng, cảng/bộ, theo thứ tự: tên riêng, mã ("HTH907" là "907"), số, chữ Hán. Rỗng là không nói tên
    khách nào."""
    parts = chon_so._pairs(text)
    best: list[list[str]] = [[] for _ in range(len(parts) + 1)]   # best[i]: phần thừa ít nhất của parts[i:]
    for at in range(len(parts) - 1, -1, -1):
        plain, typed = parts[at]
        best[at] = best[at + 1] if typed in _ACCENTED or re.fullmatch(r"20\d\d", plain) else [plain.rstrip("'"), *best[at + 1]]
        for unit in (*UNITS.get(plain.rstrip("'"), ()), *(UNITS["#"] if plain.isdigit() else ())):
            end = at + len(unit)
            if end <= len(parts) and len(best[end]) < len(best[at]) and _fits(parts[at:end], unit):
                best[at] = best[end]
    return [left for word in best[0] if (left := _HAN.sub("", re.sub(r"^[ht]th(?=\d)", "", word)))]


def is_name(text: object) -> bool:
    """Chữ đưa vào `tim_khach` có phần chỉ một khách. "sầu riêng cảng", "khách nợ nhiều nhất" thì không."""
    return bool(rest(text))


def own_words(text: object) -> set[str]:
    """Phần chỉ một khách trong một tên hay một câu."""
    return set(rest(text))


def words(text: object) -> set[str]:
    """`own_words` kèm mặt hàng và chữ "hth": để biết một lần tìm có phải một mẩu của tên khác không."""
    parts = chon_so.tokens(text)
    goods = {part for part in parts if part in chon_so.ALL_GOODS} | {pair for pair in map(" ".join, itertools.pairwise(parts)) if pair in chon_so.ALL_GOODS}
    return own_words(text) | goods | ({"hth"} if any(re.match(r"[ht]th\d", part) for part in parts) else set())


def asks_many(question: str) -> bool:
    """Câu hỏi về nhiều khách ("ai nợ", "top 5", "các khách")."""
    return _MANY.search(_plain(question)) is not None


def covers(known: str, name: str, question: str) -> bool:
    """Tên đã tìm ra (`known`) có phải chính là `name` không: `name` là một mẩu của nó ("hth" của "hth907"), hay là nó gõ dư chữ. Người hỏi nói riêng
    `name` thêm một lần nữa ("mau linh va linh") thì không."""
    whole, piece = words(known), words(name)
    left = rest(question)
    for word in rest(known):
        if word in left:
            left.remove(word)
    return bool(piece) and (piece <= whole or whole - {"hth"} <= piece) and not own_words(name) <= set(left)


def said(name: str, question: str) -> bool:
    """Người hỏi có gõ tên này không, kể cả viết liền, gõ thiếu hay sai một chữ. So từng cụm chữ còn lại của câu, nên "HIEU" không nằm trong "nhiều"."""
    want, heard = "".join(rest(name)), rest(question)
    chunks = {"".join(heard[at:at + size]) for size in range(1, MAX_JOIN + 1) for at in range(len(heard) - size + 1)}
    return want in chunks or (len(want) > 3 and any(difflib.SequenceMatcher(None, want, chunk).ratio() >= NEAR for chunk in chunks))
