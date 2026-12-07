"""Bộ kiểm màn bot dựng ở API Hỏi đáp (HOI-MAN-01 mục 4, khuôn ở tools/zalo_bot/man.py và man_khoi.py): màn bộ não gửi kèm
câu trả lời → bản giữ đúng khuôn, hay None (chỉ bỏ màn, câu trả lời chữ vẫn về). Trang vẽ bằng textContent; ở đây chặn để một
bộ não hỏng không đẩy được dữ liệu lạ hay quá lớn ra trình duyệt."""

from __future__ import annotations

import re

# Nút "Mở trang": chỉ trang .html của chính web, không có giao thức, không "//", không khoảng trắng hay ký tự HTML.
LINK = re.compile(r"^/[a-z0-9-]+\.html(\?[A-Za-z0-9_.~%&=+-]*)?$")
PERCENT = re.compile(r"^-?\d{1,6}(,\d{1,2})?$")
MAN_KIEU = frozenset({"chu", "tien", "so", "ngay", "ti_le"})
MAN_ROWS = {"bang": 500, "cot": 500}
MAN_COLUMNS = 8
MAN_ITEMS = {"the_so": (1, 4), "chong": (2, 6), "thac": (3, 8)}
MAN_BLOCKS = 4
VAI = ("dau", "tang", "giam", "cuoi")


def _text(value: object, limit: int) -> bool:
    return isinstance(value, str) and bool(value.strip()) and len(value) <= limit


def _cell(kieu: str, value: object) -> bool:
    """Ô: null (trống), số nguyên cho tiền và số đếm, "36,1" cho tỉ lệ, chữ ngắn cho chữ và ngày."""
    if value is None:
        return True
    if kieu in ("tien", "so"):
        return isinstance(value, int) and not isinstance(value, bool) and abs(value) < 10**15
    if kieu == "ti_le":
        return isinstance(value, str) and bool(PERCENT.fullmatch(value))
    return _text(value, 200)


def _head(item: object) -> bool:
    return isinstance(item, dict) and set(item) == {"nhan", "kieu"} and _text(item["nhan"], 40) and item["kieu"] in MAN_KIEU


def _value(item: object, extra: frozenset = frozenset()) -> bool:
    """Ô {"nhan", "kieu", "gia_tri"} cộng các khóa được phép thêm của loại khối."""
    return (isinstance(item, dict) and {"nhan", "kieu", "gia_tri"} <= set(item) <= {"nhan", "kieu", "gia_tri"} | extra
            and _head({"nhan": item["nhan"], "kieu": item["kieu"]}) and _cell(item["kieu"], item["gia_tri"]))


def _card(card: dict) -> bool:
    parts = card.get("phu", [])
    return (card.get("muc", "xau") == "xau" and isinstance(parts, list) and len(parts) <= 2
            and all(_value(part) for part in parts))


def _items(loai: str, items: object) -> bool:
    low, high = MAN_ITEMS[loai]
    if not isinstance(items, list) or not low <= len(items) <= high:
        return False
    if loai == "the_so":
        return all(_value(card, frozenset({"phu", "muc"})) and _card(card) for card in items)
    if loai == "chong":
        kinds = {item.get("kieu") if isinstance(item, dict) else None for item in items}
        return (all(_value(item) for item in items) and kinds in ({"tien"}, {"so"})
                and all(item["gia_tri"] is None or item["gia_tri"] >= 0 for item in items))
    if not all(_value(item, frozenset({"vai"})) and item.get("vai") in VAI and item["kieu"] == "tien"
               and item["gia_tri"] is not None for item in items):
        return False
    roles = [item["vai"] for item in items]
    if roles[0] != "dau" or roles[-1] != "cuoi" or any(role not in ("tang", "giam") for role in roles[1:-1]):
        return False
    total = items[0]["gia_tri"] + sum(item["gia_tri"] if item["vai"] == "tang" else -item["gia_tri"] for item in items[1:-1])
    return total == items[-1]["gia_tri"]


def _rows(man: dict) -> dict | None:
    heads, rows, rest = man["cot"], man["dong"], man["con"]
    width = 2 if man["loai"] == "cot" else None
    if (not isinstance(heads, list) or not 1 <= len(heads) <= MAN_COLUMNS or (width and len(heads) != width)
            or not all(_head(head) for head in heads)):
        return None
    if not isinstance(rows, list) or len(rows) > MAN_ROWS[man["loai"]] or not all(
            isinstance(row, list) and len(row) == len(heads) and all(_cell(head["kieu"], cell) for head, cell in zip(heads, row, strict=True))
            for row in rows):
        return None
    if isinstance(rest, bool) or not isinstance(rest, int) or not 0 <= rest < 10**6:
        return None
    return {"cot": [dict(head) for head in heads], "dong": [list(row) for row in rows], "con": rest}


def clean_man(man: object, nested: bool = False) -> dict | None:
    """Màn (hay một khối của màn `nhieu`) → bản giữ đúng khuôn, hay None."""
    if not isinstance(man, dict) or not _text(man.get("tieu_de"), 80):
        return None
    source, link = man.get("nguon"), man.get("mo")
    if not (source is None or _text(source, 200)) or not (link is None or isinstance(link, str)):
        return None
    loai = man.get("loai")
    base = {"loai": loai, "tieu_de": man["tieu_de"], "nguon": source,
            "mo": link if isinstance(link, str) and len(link) <= 500 and LINK.fullmatch(link) else None}
    row_keys = {"loai", "tieu_de", "cot", "dong", "con", "nguon", "mo"}
    if loai in MAN_ROWS and set(man) in (row_keys, row_keys | {"kieu_ve"}):
        if "kieu_ve" in man:
            if loai != "cot" or man["kieu_ve"] not in ("ngang", "doc", "duong"):
                return None
            base["kieu_ve"] = man["kieu_ve"]
        body = _rows(man)
        return None if body is None else {**base, **body}
    if loai in MAN_ITEMS and set(man) == {"loai", "tieu_de", "o", "nguon", "mo"}:
        if not _items(loai, man["o"]):
            return None
        return {**base, "o": [{**item, "phu": [dict(p) for p in item["phu"]]} if "phu" in item else dict(item) for item in man["o"]]}
    keys = {"loai", "tieu_de", "khoi", "nguon", "mo"}
    if loai == "nhieu" and not nested and set(man) in (keys, keys | {"canh"}):
        # Bộ não chỉ gửi "canh" khi là true; giá trị khác là màn hỏng.
        blocks, side = man["khoi"], man.get("canh")
        if not isinstance(blocks, list) or not 2 <= len(blocks) <= MAN_BLOCKS or ("canh" in man and side is not True):
            return None
        cleaned = [clean_man(block, nested=True) for block in blocks]
        if any(block is None for block in cleaned):
            return None
        if side is None:
            return {**base, "khoi": cleaned}
        # So sánh cạnh nhau: 2 hay 4 khối, nửa đầu (bên trái) và nửa sau (bên phải) cùng loại khối theo thứ tự.
        half = len(cleaned) // 2
        kinds = [block["loai"] for block in cleaned]
        return {**base, "khoi": cleaned, "canh": True} if len(cleaned) % 2 == 0 and kinds[:half] == kinds[half:] else None
    return None
