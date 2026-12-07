"""Từng khối của màn bot dựng (HOI-MAN-01 mục 4, `man.py` là công cụ): tham số model → khuôn gửi web. Giá trị lấy thẳng từ kết
quả công cụ qua chỗ `tN.<đường>`, không qua tay model; loại ô theo tên trường như bộ kiểm số (`verify.field_kind`).

    bang, cot  {"cot": [{"nhan", "kieu"}], "dong": [[ô, …]], "con": <số dòng không lên màn>}   tham số thêm `loc`, `xep`
    the_so     {"o": [{"nhan", "kieu", "gia_tri", "phu"?: [{"nhan", "kieu", "gia_tri"}], "muc"?: "xau"}]}
    chong      {"o": [{"nhan", "kieu", "gia_tri"}]}             một thanh chia phần (tuổi nợ), các phần cùng kiểu, không âm
    thac       {"o": [{"nhan", "kieu", "gia_tri", "vai"}]}      nợ đầu → tăng/giảm → nợ cuối; máy kiểm đầu + tăng − giảm = cuối

Mọi khối có thêm "loai", "tieu_de", "nguon" (trang, giờ dữ liệu), "mo" (đường "Mở trang"). Ô: chuỗi (chu, ngay, ti_le), số
nguyên (tien, so) hoặc null (trống, web hiện "—", không phải 0)."""

from __future__ import annotations

import re
from decimal import Decimal

from . import tools, verify

# Keep the same data for both representations; the browser reveals it in smaller pages.
MAX_ROWS = {"bang": 500, "cot": 500}
MAX_COLUMNS = 8
MAX_SOURCES = 12
MAX_ITEMS = {"the_so": (1, 4), "chong": (2, 6), "thac": (3, 8)}
MAX_PARTS = 2
MAX_TEXT = 200
MAX_LABEL = 40
MAX_TITLE = 80
KIEU = {"money": "tien", "count": "so", "date": "ngay", "name": "chu", "percent": "ti_le"}
SOURCE = re.compile(r"^t(\d{1,2})((?:\.[A-Za-z0-9_]{1,40}){0,6})$")
FIELD = re.compile(r"^[A-Za-z0-9_]{1,40}(?:\.[A-Za-z0-9_]{1,40}){0,2}$")
PERCENT = re.compile(r"^-?\d{1,6}(,\d{1,2})?$")
VAI = ("dau", "tang", "giam", "cuoi")


class ManError(ValueError):
    """Tham số màn sai: `str(error)` là mã lỗi ngắn kèm chỗ sai, trả lại model sửa."""


def label(value: object, limit: int = MAX_LABEL) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ManError("nhan_trong")
    return value.strip()[:limit]


def _locate(ref: object, results: list[dict]) -> tuple[dict, object]:
    """`tN.đường` → (kết quả tN, giá trị ở đường đó)."""
    match = SOURCE.fullmatch(ref) if isinstance(ref, str) else None
    if match is None:
        raise ManError(f"cho_sai «{ref}»")
    index = int(match.group(1))
    if not 1 <= index <= len(results) or not isinstance(results[index - 1], dict):
        raise ManError(f"khong_co_ket_qua «{ref}»")
    path = [part for part in match.group(2).split(".") if part]
    try:
        node = verify._lookup(results[index - 1], path)
    except KeyError:
        raise ManError(f"khong_co_truong «{ref}»") from None
    return results[index - 1], node


def _kieu(path: str) -> str:
    """Loại ô theo tên trường cuối không phải số thứ tự (`theo_han_vnd.3` là tiền)."""
    key = next((part for part in reversed(path.split(".")) if not part.isdigit()), "")
    kind = KIEU.get(verify.field_kind(key) or "")
    if kind is None:
        raise ManError(f"truong_khong_len_man «{key}» (chỉ tiền _vnd, tên, ngày, số đếm, tỉ lệ)")
    return kind


def _cell(kieu: str, value: object) -> str | int | None:
    """Giá trị một ô theo kiểu; không đọc được thì null (trống), không đoán."""
    if value is None or isinstance(value, (dict, list)):
        return None
    if kieu in ("tien", "so"):
        number = verify._as_vnd(value)
        return number if number is not None and abs(number) < 10**15 else None
    if kieu == "ngay":
        return verify.format_date(value)
    if kieu == "ti_le":
        return value if isinstance(value, str) and PERCENT.fullmatch(value) else None
    if isinstance(value, str):
        return value.strip()[:MAX_TEXT] or None
    return None


def _pick(item: object, field: str) -> tuple[bool, object]:
    node = item
    for part in field.split("."):
        if isinstance(node, dict) and part in node:
            node = node[part]
        else:
            return False, None
    return True, node


def _footer(result: dict) -> tuple[str | None, str | None]:
    """Dòng nguồn (trang, giờ dữ liệu) và đường "Mở trang" của kết quả màn trỏ tới, như dòng chân của câu trả lời."""
    page = result.get("trang") if isinstance(result.get("trang"), str) else None
    when = verify.format_date(result.get("du_lieu_luc"))
    source = (f"{page} · dữ liệu lúc {when}" if when else page)[:MAX_TEXT] if page else None
    link = result.get("link")
    ok = isinstance(link, str) and link.startswith("/") and not link.startswith("//") and len(link) <= 500
    return source, link if ok else None


def _block(loai: str, args: dict, first: dict, body: dict) -> dict:
    source, link = _footer(first)
    return {"loai": loai, "tieu_de": label(args.get("tieu_de"), MAX_TITLE), **body, "nguon": source, "mo": link}


def _rows(nguon: object, results: list[dict]) -> tuple[dict, list[dict], int]:
    """`nguon` một chỗ hay danh sách chỗ → (kết quả của chỗ đầu, các dòng nối theo thứ tự chỗ, số dòng công cụ đã cắt). Chỗ là
    danh sách thì lấy mọi dòng; chỗ là một mục (một phần tử, hay cả kết quả `tN` của một lần tra) thì thành một dòng. Mục
    `{"con_lai": N}` cuối danh sách đã cắt (`tools.compact`) không thành dòng, N cộng vào số dòng không lên màn. Dòng nguồn và
    "Mở trang" theo kết quả của chỗ đầu."""
    refs = [nguon] if isinstance(nguon, str) else nguon
    if not isinstance(refs, list) or not 1 <= len(refs) <= MAX_SOURCES:
        raise ManError(f"so_nguon_sai (1-{MAX_SOURCES} chỗ)")
    first, rows, cut = None, [], 0
    customer_rest = {}
    price_rest = {}
    for ref in refs:
        result, node = _locate(ref, results)
        node = [node] if isinstance(node, dict) else node
        if not isinstance(node, list) or not node or not all(isinstance(row, dict) for row in node):
            raise ManError(f"nguon_khong_phai_danh_sach «{ref}»")
        if node is result.get("khach") and isinstance(result.get("so_khach_con_lai"), int):
            query = (result.get("loc"), result.get("xep"), result.get("mat_hang"), result.get("phien_du_lieu"))
            remaining = max(0, result["so_khach_con_lai"])
            customer_rest[query] = min(customer_rest.get(query, remaining), remaining)
        if node is result.get("bang_gia_chi_tiet") and isinstance(result.get("so_dong_gia_con_lai"), int):
            customer = (result.get("khach_id"), result.get("phien_du_lieu"))
            remaining = max(0, result["so_dong_gia_con_lai"])
            price_rest[customer] = min(price_rest.get(customer, remaining), remaining)
        for row in node:
            if set(row) == {"con_lai"}:
                cut += row["con_lai"] if isinstance(row["con_lai"], int) and row["con_lai"] > 0 else 0
            else:
                rows.append(row)
        first = result if first is None else first
    if not rows:
        raise ManError(f"nguon_khong_phai_danh_sach «{refs[0]}»")
    return first, rows, cut + sum(customer_rest.values()) + sum(price_rest.values())


def _field(field: object) -> tuple[str, str]:
    if not isinstance(field, str) or not FIELD.fullmatch(field):
        raise ManError(f"truong_sai «{field}»")
    return field, _kieu(field)


def _filter(rule: object, rows: list[dict]) -> list[dict]:
    """`loc` của bang, cot: chỉ giữ dòng hợp một điều kiện trên một trường. Model không gõ số: phép trên tiền, số đếm chỉ là có,
    trống, dương, âm; `la` so chữ (tên chứa chữ đó, không phân biệt dấu) hay ngày (bắt đầu bằng "2026-11", hay đúng "11/2026")."""
    if rule is None:
        return rows
    if not isinstance(rule, dict):
        raise ManError("loc_sai")
    field, kieu = _field(rule.get("truong"))
    op, text = rule.get("phep"), rule.get("chu")

    def number(row: dict) -> int | None:
        value = _cell(kieu, _pick(row, field)[1])
        return value if isinstance(value, int) else None

    if op in ("duong", "am") and kieu not in ("tien", "so"):
        raise ManError(f"loc_sai_kieu «{op}» (dương, âm chỉ cho tiền hay số đếm)")
    if op == "la" and (kieu not in ("chu", "ngay") or not isinstance(text, str) or not 1 <= len(text.strip()) <= MAX_LABEL):
        raise ManError("loc_la_sai (la chỉ cho tên hay ngày, kèm `chu` 1-40 ký tự)")
    if op == "co":
        keep = [row for row in rows if _cell(kieu, _pick(row, field)[1]) not in (None, 0, "")]
    elif op == "trong":
        keep = [row for row in rows if _cell(kieu, _pick(row, field)[1]) in (None, 0, "")]
    elif op == "duong":
        keep = [row for row in rows if (number(row) or 0) > 0]
    elif op == "am":
        keep = [row for row in rows if (number(row) or 0) < 0]
    elif op == "la":
        want = tools.fold(text)
        keep = [row for row in rows if _matches(kieu, _pick(row, field)[1], text.strip(), want)]
    else:
        raise ManError(f"phep_loc_sai «{op}»")
    if not keep:
        raise ManError("loc_khong_con_dong (không dòng nào hợp điều kiện: nói bằng chữ, không cần màn)")
    return keep


def _matches(kieu: str, value: object, text: str, want: str) -> bool:
    if kieu == "ngay":
        return isinstance(value, str) and (value.startswith(text) or verify.format_date(value) == text)
    return isinstance(value, str) and want in tools.fold(value)


def _sort(rule: object, rows: list[dict]) -> list[dict]:
    """`xep` của bang, cot: xếp dòng theo một trường, tăng hay giảm; ô trống luôn cuối. Ngày xếp theo chữ ISO gốc, tỉ lệ "36,1"
    theo số."""
    if rule is None:
        return rows
    if not isinstance(rule, dict) or rule.get("chieu") not in ("tang", "giam"):
        raise ManError("xep_sai (chieu tang hay giam)")
    field, kieu = _field(rule.get("truong"))

    def key(row: dict) -> object:
        raw = _pick(row, field)[1]
        if kieu == "ngay":
            return raw if isinstance(raw, str) and verify.format_date(raw) else None
        value = _cell(kieu, raw)
        if kieu == "ti_le" and value is not None:
            return Decimal(value.replace(",", "."))
        return tools.fold(value) if isinstance(value, str) and kieu == "chu" else value

    filled = [row for row in rows if key(row) is not None]
    blank = [row for row in rows if key(row) is None]
    return sorted(filled, key=key, reverse=rule["chieu"] == "giam") + blank


def table(args: dict, results: list[dict], loai: str) -> dict:
    result, rows, cut = _rows(args.get("nguon"), results)
    rows = _sort(args.get("xep"), _filter(args.get("loc"), rows))
    columns = args.get("cot")
    if not isinstance(columns, list) or not 1 <= len(columns) <= MAX_COLUMNS or (loai == "cot" and len(columns) != 2):
        raise ManError("so_cot_sai (bang 1-8 cột, cot đúng 2 cột)")
    heads, fields = [], []
    for column in columns:
        field, kieu = _field(column.get("truong") if isinstance(column, dict) else None)
        if not any(_pick(row, field)[0] for row in rows):
            raise ManError(f"khong_co_truong «{field}»")
        heads.append({"nhan": label(column.get("nhan")), "kieu": kieu})
        fields.append(field)
    if loai == "cot" and (heads[0]["kieu"] not in ("chu", "ngay") or heads[1]["kieu"] not in ("tien", "so")):
        raise ManError("cot_sai_kieu (cột 1 là tên hay ngày, cột 2 là tiền hay số đếm)")
    shown = rows[:MAX_ROWS[loai]]
    body = [[_cell(head["kieu"], _pick(row, field)[1]) for head, field in zip(heads, fields, strict=True)] for row in shown]
    screen = _block(loai, args, result, {"cot": heads, "dong": body, "con": len(rows) - len(shown) + cut})
    if "kieu_ve" in args:
        if loai != "cot" or args["kieu_ve"] not in ("ngang", "doc", "duong"):
            raise ManError("kieu_ve_sai (chỉ cot: ngang, doc, duong)")
        screen["kieu_ve"] = args["kieu_ve"]
    return screen


def _value(item: object, results: list[dict], key: str = "cho") -> tuple[dict, dict, dict]:
    """Một mục `{"cho": "tN.<đường>", "nhan": …}` → (mục, kết quả tN, ô {"nhan", "kieu", "gia_tri"})."""
    ref = item.get(key) if isinstance(item, dict) else None
    result, value = _locate(ref, results)
    if isinstance(value, (dict, list)):
        raise ManError(f"cho_khong_phai_mot_so «{ref}»")
    kieu = _kieu(str(ref))
    return item, result, {"nhan": label(item.get("nhan")), "kieu": kieu, "gia_tri": _cell(kieu, value)}


def _items(args: dict, results: list[dict], loai: str) -> tuple[dict, list[tuple[dict, dict]]]:
    low, high = MAX_ITEMS[loai]
    items = args.get("o")
    if not isinstance(items, list) or not low <= len(items) <= high:
        raise ManError(f"so_o_sai ({loai} {low}-{high} ô)")
    picked = [_value(item, results) for item in items]
    return picked[0][1], [(item, cell) for item, _result, cell in picked]


def cards(args: dict, results: list[dict]) -> dict:
    """Thẻ số; mỗi thẻ có thể có dòng phụ (tối đa 2 phần "số nhãn", ví dụ "36,1% tổng nợ · 9 khách") và `muc` "xau" (tô đỏ)."""
    first, items = _items(args, results, "the_so")
    out = []
    for item, cell in items:
        parts = item.get("phu", [])
        if not isinstance(parts, list) or len(parts) > MAX_PARTS:
            raise ManError(f"phu_sai (tối đa {MAX_PARTS} phần)")
        if parts:
            cell["phu"] = [_value(part, results)[2] for part in parts]
        if item.get("muc") == "xau":
            cell["muc"] = "xau"
        out.append(cell)
    return _block("the_so", args, first, {"o": out})


def stack(args: dict, results: list[dict]) -> dict:
    """Một thanh chia phần theo thứ tự ô (ví dụ 5 nhóm tuổi nợ, nhẹ tới nặng); các phần cùng kiểu tiền hay số đếm, không âm."""
    first, items = _items(args, results, "chong")
    cells = [cell for _item, cell in items]
    if {cell["kieu"] for cell in cells} not in ({"tien"}, {"so"}):
        raise ManError("chong_sai_kieu (các phần cùng là tiền hay cùng là số đếm)")
    if any(cell["gia_tri"] is not None and cell["gia_tri"] < 0 for cell in cells):
        raise ManError("chong_so_am")
    return _block("chong", args, first, {"o": cells})


def flow(args: dict, results: list[dict]) -> dict:
    """Nợ tăng, giảm: ô đầu `vai` "dau", ô cuối "cuoi", giữa là "tang" hay "giam", đều là tiền và có số. Máy kiểm
    đầu + các khoản tăng − các khoản giảm = cuối; lệch thì không dựng (chọn sai ô hay thiếu khoản)."""
    first, items = _items(args, results, "thac")
    roles = [item.get("vai") for item, _cell in items]
    if roles[0] != "dau" or roles[-1] != "cuoi" or any(role not in ("tang", "giam") for role in roles[1:-1]):
        raise ManError("vai_sai (ô đầu dau, ô cuối cuoi, giữa tang hay giam)")
    cells = []
    for role, (_item, cell) in zip(roles, items, strict=True):
        if cell["kieu"] != "tien" or cell["gia_tri"] is None:
            raise ManError(f"thac_can_tien «{cell['nhan']}»")
        cells.append({**cell, "vai": role})
    total = cells[0]["gia_tri"] + sum(c["gia_tri"] if c["vai"] == "tang" else -c["gia_tri"] for c in cells[1:-1])
    if total != cells[-1]["gia_tri"]:
        raise ManError("thac_khong_khop (đầu + tăng − giảm khác cuối: thiếu khoản hay chọn sai ô)")
    return _block("thac", args, first, {"o": cells})


BUILDERS = {"bang": lambda a, r: table(a, r, "bang"), "cot": lambda a, r: table(a, r, "cot"), "the_so": cards, "chong": stack,
            "thac": flow}
