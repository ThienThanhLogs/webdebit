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
    "năm nay", "năm ngoái", "trong tháng", "trong tháng này", "trong tháng #", "hiện tại", "hiện nay", "bây giờ", "trả chậm", "khách mới", "khách cũ", "khách lớn", "nợ xấu", "có nợ", "cả công ty", "hàng khô",
    "nợ cao nhất", "nợ cao", "nợ lớn", *(f"{side} ## {unit}" for side in ("trên", "dưới", "hơn", "từ") for unit in ("triệu", "tỷ", "tr")), "tháng #", "ngày #", "top #", "# khách", "# tháng", "# ngày", "# tuần", "# sổ",
    "who", "owes", "the", "most", "all", "customer", "customers", "overdue", "debt", "list")
# Một mình thì phải gõ đủ dấu mới là lời hỏi; không dấu thì có thể là tên (Tuấn, Thắng, Đặng, Tống, Mây, Nhung, Nhân).
_ACCENTED = ("tuần", "tháng", "ngày", "đang", "tổng", "tỷ", "mấy", "mọi", "từng", "những", "các", "quá", "trễ", "bộ", "cảng", "nhãn", "có")
# Cả cụm mà không dấu thì trùng tên: Cao Nhật, Tống Công, Trà Châm, Trọng Thắng, Tú, Hớn.
_ACCENTED_PHRASES = frozenset({"cao nhất", "tổng cộng", "trả chậm", "trong tháng", *(f"{side} ## {unit}" for side in ("hơn", "từ") for unit in ("triệu", "tỷ", "tr"))})
_TITLES = {"anh": "anh", "chi": "chị", "em": "em", "co": "cô", "chu": "chú", "bac": "bác", "ong": "ông", "ba": "bà"}
_HAN = re.compile("所有|全部|客户|公司|谁|哪个|哪些|哪|欠款|欠|最多|前|名单|榴莲|火龙果|香蕉|椰子|芒果|菠萝蜜|柚子|龙眼|逾期|多少|钱|还|排名|今天|本月|这个月|上个月|的|吗|是|几|个|家|了")


def _plain(text: object) -> str:
    raw = unicodedata.normalize("NFC", str(text or "").lower())
    return "".join("d" if ch == "đ" else unicodedata.normalize("NFD", ch)[0] for ch in raw)


_GOODS_PLAIN = [_plain(goods) for goods in (*GOODS, "nhãn")]
# Câu hỏi về nhiều khách, trên câu đã bỏ dấu. "Lần trả gần nhất", "ai phụ trách khách X" vẫn hỏi một khách.
_MANY = re.compile(
    r"(?<![a-z])(?:top|(?:khach|so) (?:(?:hang|" + "|".join(map(re.escape, _GOODS_PLAIN)) + r") )?nao|(?:nhung|cac|moi|tung|may|tat ca(?: cac)?|toan bo|\d{1,2}) (?:khach|so|cty|cong ty)|nhieu khach|danh sach"
    r"|liet ke|khach (?:hang )?(?:dang |con )?(?:no (?:nhieu|lau|qua|tre|lon|cao)|qua han|tre|chua tra|can chu y|lo hen)|who|which|all customers)(?![a-z])"
    r"|(?:^|[,.;:?!\n]\s*)ai (?!phu trach|la|quan ly|nhap|ghi|sua)|谁|哪|所有|全部|最多|名单")
# Các chữ này đứng sau tên một khách ("Zorbax là ai", "lolo ai còn nợ") thì vẫn hỏi khách đó: chỉ tính khi phía trước chưa nói tên nào.
_WHO = re.compile(r"(?<![a-z])(?:(?:cong ty|cty|don vi|ben|chu hang) nao|(?:la|nhung) ai|ai (?:no|dang|con|chua|tre|qua|tra|da|co))(?![a-z])")
_LEAD = re.compile(r"(?<![a-z])(?:biet|xem|hoi)\s*$")   # "cho biết ai còn nợ"
NAME_KEYS = ("ten", "name", "display_name", "khach", "ten_khach", "source_name", "target_name")
NEAR = 0.75   # "mau lin" và "mau linh"
MAX_JOIN = 4


def _units() -> dict[str, list[tuple[tuple[str, str], ...]]]:
    """Chữ đầu → các cụm (chữ bỏ dấu, chữ có dấu); cụm phải gõ đủ dấu thì chữ bỏ dấu để trống."""
    found: dict[str, list[tuple[tuple[str, str], ...]]] = {}
    for phrase in _PHRASES:
        unit = tuple(("" if phrase in _ACCENTED_PHRASES and not word.startswith("#") else _plain(word), word) for word in phrase.split())
        found.setdefault(_plain(unit[0][1]), []).append(unit)
    return found


UNITS = _units()


def _fits(words: list[tuple[str, str]], unit: tuple[tuple[str, str], ...]) -> bool:
    """Có dấu thì so có dấu. Không dấu thì so không dấu; "dua'" (`chon_so.TWINS`, chưa rõ dừa hay đưa) chỉ tính trong cụm nhiều chữ: "dua hau"."""
    for (plain, typed), (want, accented) in zip(words, unit, strict=True):
        if want in ("#", "##"):
            same = plain.isdigit() and len(plain) <= (2 if want == "#" else 4)
        else:
            same = typed == accented or (typed.isascii() and (plain.rstrip("'") if len(unit) > 1 else plain) == want)
        if not same:
            return False
    return True


def rest(text: object) -> list[str]:
    """Các chữ còn lại sau khi bỏ lời hỏi, mặt hàng, cảng/bộ, theo thứ tự: tên riêng, mã ("HTH907" là "907"), số, chữ Hán. Rỗng là không nói tên
    khách nào."""
    return [word for _at, word in rest_at(text)]


def rest_at(text: object) -> list[tuple[int, str]]:
    """`rest` kèm chỗ của từng chữ (từ thứ mấy của `chon_so._pairs`): "Bảo" trong "Bảo nợ bao nhiêu" là chữ đầu, không phải chữ trong "bao nhiêu"."""
    parts = chon_so._pairs(text)
    best: list[list[tuple[int, str]]] = [[] for _ in range(len(parts) + 1)]   # best[i]: phần thừa ít nhất của parts[i:]
    for at in range(len(parts) - 1, -1, -1):
        plain, typed = parts[at]
        year = at and parts[at - 1][0].isdigit() and re.fullmatch(r"20\d\d", plain)   # "10/2026"; "2000 chuối" thì là mã khách
        best[at] = best[at + 1] if typed in _ACCENTED or year else [(at, plain.rstrip("'")), *best[at + 1]]
        for unit in (*UNITS.get(plain.rstrip("'"), ()), *(UNITS["#"] if plain.isdigit() else ())):
            end = at + len(unit)
            if end <= len(parts) and len(best[end]) < len(best[at]) and _fits(parts[at:end], unit):
                best[at] = best[end]
    return [(at, left) for at, word in best[0] if (left := _HAN.sub("", re.sub(r"^[ht]th(?=\d)", "", word)))]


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
    raw, plain = unicodedata.normalize("NFC", question.lower()), _plain(question)
    return _MANY.search(plain) is not None or any(not rest(raw[:found.start()]) or _LEAD.search(plain[:found.start()]) for found in _WHO.finditer(plain))


def typed_extra(name: str, known: str, question: str) -> bool:
    """Người hỏi có gõ một chữ của `name` mà tên sổ `known` không có không: hỏi "Tuấn Kiệt" thì sổ TUAN là của khách khác. Chữ dư do model tự thêm thì không tính."""
    heard, mine = rest(question), rest(name)
    same = words(known) | _titles(question, set(chon_so.tokens(known)))
    for run, parts in _runs(mine):   # viết liền hay viết rời cũng là một: "MAULINH" và "MAU LINH"
        same |= set(parts) if run in {joined for joined, _parts in _runs(rest(known))} else set()
    return any(said(word, question) or (len(word) > 1 and any(word in part for part in heard)) for word in set(mine) - same)


def _runs(parts: list[str]) -> list[tuple[str, list[str]]]:
    """Mỗi cụm chữ đứng cạnh nhau, viết liền, kèm các chữ của nó."""
    return [("".join(parts[at:at + size]), parts[at:at + size]) for size in range(1, MAX_JOIN + 1) for at in range(len(parts) - size + 1)]


def _titles(question: str, names: set[str]) -> set[str]:
    """Cách xưng hô đứng ngay trước tên ("anh Tuấn"). Câu có dấu mà chữ này gõ không dấu ("Chu Tuấn") thì là họ."""
    pairs, plain = chon_so._pairs(question), question.isascii()
    return {word for (word, typed), (after, _typed) in itertools.pairwise(pairs) if after in names and word in _TITLES and (plain or typed == _TITLES[word])}


def left_in(name: str, *texts: str) -> bool:
    """Chữ của `name` có còn trong các câu này sau khi bỏ lời hỏi không: CONG chỉ có trong "công nợ", BAO chỉ có trong "bao nhiêu" thì không ai gõ tên đó.
    Tên nhiều chữ mà đứng liền nhau trong câu ("bảo công nợ nhiêu") thì là gõ rồi."""
    mine, left = rest(name), [rest(text) for text in texts]
    if any(run == "".join(mine) and len(parts) > 1 for text in texts for run, parts in _runs(chon_so.tokens(text))):
        return True
    heard = {run for parts in left for run, _parts in _runs(parts)}
    glued = {part for run, parts in _runs(mine) if len(parts) > 1 and any(run in spoken for spoken in left) for part in parts}
    return all(word in heard | glued for word in mine if word.isascii() and word.isalpha())


def covers(known: str, name: str, question: str) -> bool:
    """Tên đã tìm ra (`known`) có phải chính là `name` không: `name` là một mẩu của nó ("hth" của "hth907"), hay là nó kèm chữ model tự thêm. Người hỏi nói
    riêng `name` thêm một lần nữa ("mau linh va linh"), hay gõ thêm chữ `known` không có, thì không."""
    whole, piece = words(known), words(name)
    left = rest(question)
    for word in rest(known):
        if word in left:
            left.remove(word)
    return bool(piece) and (piece <= whole or whole - {"hth"} <= piece) and not own_words(name) <= set(left) and not typed_extra(name, known, question)


def said(name: str, question: str) -> bool:
    """Người hỏi có gõ tên này không, kể cả viết liền, gõ thiếu hay sai một chữ. So từng cụm chữ còn lại của câu, nên "HIEU" không nằm trong "nhiều"."""
    want, heard = "".join(rest(name)), rest(question)
    chunks = {run for run, _parts in _runs(heard)}
    return want in chunks or (len(want) > 3 and any(difflib.SequenceMatcher(None, want, chunk).ratio() >= NEAR for chunk in chunks))
