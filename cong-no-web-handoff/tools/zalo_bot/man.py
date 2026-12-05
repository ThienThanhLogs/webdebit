"""Màn của bot trên trang Hỏi đáp (HOI-MAN-01 mục 4, specs/hoi-web.md): model gọi công cụ `dung_man` để kèm câu trả lời một màn
ở ngăn bên phải (bảng, cột hoặc thẻ số). Chỉ kênh web có công cụ này.

Model chỉ chọn loại màn, danh sách (`tN.<đường>`) hay ô (`tN.<đường tới một trường>`) và nhãn cột trong kết quả công cụ của
chính câu hỏi đó. Bảng và cột ghép được dòng từ nhiều kết quả (`nguon` là danh sách chỗ): câu "6 tháng gần đây" tra 6 lần, mỗi
kết quả thành một dòng. Giá trị trên màn lấy thẳng từ kết quả công cụ, không qua tay model: số tiền là số nguyên của trường `_vnd`, ngày
và tên chép như bộ kiểm số điền chỗ trống (`verify.field_kind`). Trường không trích được qua chỗ trống thì cũng không lên màn.

Màn là dữ liệu có khuôn, không HTML; web tự vẽ bằng textContent. Khuôn (API kiểm lại ở `v7_hoi.clean_man`):

    {"loai": "bang" | "cot", "tieu_de": "…", "cot": [{"nhan": "…", "kieu": "chu" | "tien" | "so" | "ngay"}, …],
     "dong": [[ô, …], …], "con": <số dòng không lên màn>, "nguon": "…", "mo": "/…html…" | null}
    {"loai": "the_so", "tieu_de": "…", "o": [{"nhan": "…", "kieu": …, "gia_tri": ô}, …], "nguon": "…", "mo": …}

Ô là chuỗi (chu, ngay), số nguyên (tien, so) hoặc null (trống, web hiện "—", không phải 0).
"""

from __future__ import annotations

import re

from . import verify

NAME = "dung_man"
MAX_ROWS = {"bang": 50, "cot": 12}
MAX_COLUMNS = 6
MAX_SOURCES = 12
MAX_CARDS = 4
MAX_TEXT = 200
MAX_LABEL = 40
MAX_TITLE = 80
KIEU = {"money": "tien", "count": "so", "date": "ngay", "name": "chu"}
SOURCE = re.compile(r"^t(\d{1,2})((?:\.[A-Za-z0-9_]{1,40}){0,6})$")
FIELD = re.compile(r"^[A-Za-z0-9_]{1,40}(?:\.[A-Za-z0-9_]{1,40}){0,2}$")
TIP = "Màn đã hiện bên phải câu trả lời. Câu trả lời chữ vẫn tự đủ ý (số chính, kết luận), ngắn hơn, không chép lại cả màn."

TOOL = {
    "name": NAME,
    "description": (
        "Chỉ trên trang Hỏi đáp của web: kèm câu trả lời một màn xem bên phải, dựng từ kết quả công cụ đã có của câu hỏi này. "
        "Dùng khi câu trả lời có danh sách từ 3 dòng (khách, tháng, phiếu thu, chuyến) hay vài con số nên xem cạnh nhau; câu một "
        "số thì không cần. loai=bang: bảng từ danh sách `nguon` (ví dụ t1.khach_no_nhieu_nhat), mỗi cột một trường của từng dòng; "
        "dòng nằm ở nhiều kết quả (mỗi tháng một lần tra) thì `nguon` là danh sách chỗ, ví dụ [\"t1\", \"t2\", \"t3\"]: chỗ là "
        "danh sách thì lấy mọi dòng, chỗ là một mục hay cả kết quả thì thành một dòng (cột ví dụ thang, tong_thang.total_vnd); "
        "loai=cot: biểu đồ cột ngang, đúng 2 cột (nhãn là tên hay ngày, giá trị là tiền hay số đếm); loai=the_so: 1-4 thẻ số, mỗi "
        "thẻ trỏ một trường (ví dụ t2.no_vnd). Chỉ trường tiền (_vnd), tên, ngày, số đếm lên được màn. Bot lấy giá trị, bạn không "
        "gõ số. Mỗi câu trả lời một màn; gọi lại thì màn sau thay màn trước."),
    "input_schema": {
        "type": "object",
        "properties": {
            "loai": {"type": "string", "enum": ["bang", "cot", "the_so"]},
            "tieu_de": {"type": "string", "description": "Tên màn ngắn, ví dụ \"Khách nợ nhiều nhất\"."},
            "nguon": {"anyOf": [{"type": "string"}, {"type": "array", "items": {"type": "string"}, "maxItems": MAX_SOURCES}],
                      "description": "bang, cot: danh sách trong kết quả (tN.duong.toi.danh_sach), hoặc danh sách chỗ ghép dòng từ "
                                     "nhiều kết quả (mỗi chỗ một danh sách hay một mục, ví dụ [\"t1\", \"t2\"])."},
            "cot": {"type": "array", "description": "bang (1-6 cột), cot (đúng 2 cột): trường của mỗi dòng và nhãn cột.",
                    "items": {"type": "object", "properties": {"truong": {"type": "string"}, "nhan": {"type": "string"}},
                              "required": ["truong", "nhan"], "additionalProperties": False}},
            "o": {"type": "array", "description": "the_so (1-4 thẻ): chỗ của số dạng tN.duong.toi.truong và nhãn thẻ.",
                  "items": {"type": "object", "properties": {"cho": {"type": "string"}, "nhan": {"type": "string"}},
                            "required": ["cho", "nhan"], "additionalProperties": False}},
        },
        "required": ["loai", "tieu_de"],
        "additionalProperties": False,
    },
}


class ManError(ValueError):
    """Tham số màn sai: `str(error)` là mã lỗi ngắn kèm chỗ sai, trả lại model sửa."""


def _label(value: object, limit: int) -> str:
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


def _kieu(key: str) -> str:
    kind = KIEU.get(verify.field_kind(key) or "")
    if kind is None:
        raise ManError(f"truong_khong_len_man «{key}» (chỉ tiền _vnd, tên, ngày, số đếm)")
    return kind


def _cell(kieu: str, value: object) -> str | int | None:
    """Giá trị một ô theo kiểu cột; không đọc được thì null (trống), không đoán."""
    if value is None or isinstance(value, (dict, list)):
        return None
    if kieu in ("tien", "so"):
        number = verify._as_vnd(value)
        return number if number is not None and abs(number) < 10**15 else None
    if kieu == "ngay":
        return verify.format_date(value)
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


def _rows(nguon: object, results: list[dict]) -> tuple[dict, list[dict]]:
    """`nguon` một chỗ hay danh sách chỗ → (kết quả của chỗ đầu, các dòng nối theo thứ tự chỗ). Chỗ là danh sách thì lấy mọi
    dòng; chỗ là một mục (một phần tử, hay cả kết quả `tN` của một lần tra) thì thành một dòng. Dòng nguồn và "Mở trang" theo
    kết quả của chỗ đầu."""
    refs = [nguon] if isinstance(nguon, str) else nguon
    if not isinstance(refs, list) or not 1 <= len(refs) <= MAX_SOURCES:
        raise ManError(f"so_nguon_sai (1-{MAX_SOURCES} chỗ)")
    first, rows = None, []
    for ref in refs:
        result, node = _locate(ref, results)
        node = [node] if isinstance(node, dict) else node
        if not isinstance(node, list) or not node or not all(isinstance(row, dict) for row in node):
            raise ManError(f"nguon_khong_phai_danh_sach «{ref}»")
        rows.extend(node)
        first = result if first is None else first
    return first, rows


def _table(args: dict, results: list[dict], loai: str) -> dict:
    result, rows = _rows(args.get("nguon"), results)
    columns = args.get("cot")
    if not isinstance(columns, list) or not 1 <= len(columns) <= MAX_COLUMNS or (loai == "cot" and len(columns) != 2):
        raise ManError("so_cot_sai (bang 1-6 cột, cot đúng 2 cột)")
    heads, fields = [], []
    for column in columns:
        field = column.get("truong") if isinstance(column, dict) else None
        if not isinstance(field, str) or not FIELD.fullmatch(field):
            raise ManError(f"truong_sai «{field}»")
        kieu = _kieu(field.rsplit(".", 1)[-1])
        if not any(_pick(row, field)[0] for row in rows):
            raise ManError(f"khong_co_truong «{field}»")
        heads.append({"nhan": _label(column.get("nhan"), MAX_LABEL), "kieu": kieu})
        fields.append(field)
    if loai == "cot" and (heads[0]["kieu"] not in ("chu", "ngay") or heads[1]["kieu"] not in ("tien", "so")):
        raise ManError("cot_sai_kieu (cột 1 là tên hay ngày, cột 2 là tiền hay số đếm)")
    shown = rows[:MAX_ROWS[loai]]
    body = [[_cell(head["kieu"], _pick(row, field)[1]) for head, field in zip(heads, fields, strict=True)] for row in shown]
    source, link = _footer(result)
    return {"loai": loai, "tieu_de": _label(args.get("tieu_de"), MAX_TITLE), "cot": heads, "dong": body,
            "con": len(rows) - len(shown), "nguon": source, "mo": link}


def _cards(args: dict, results: list[dict]) -> dict:
    cards = args.get("o")
    if not isinstance(cards, list) or not 1 <= len(cards) <= MAX_CARDS:
        raise ManError("so_the_sai (1-4 thẻ)")
    out, first = [], None
    for card in cards:
        ref = card.get("cho") if isinstance(card, dict) else None
        result, value = _locate(ref, results)
        if isinstance(value, (dict, list)):
            raise ManError(f"cho_khong_phai_mot_so «{ref}»")
        kieu = _kieu(str(ref).rsplit(".", 1)[-1])
        out.append({"nhan": _label(card.get("nhan"), MAX_LABEL), "kieu": kieu, "gia_tri": _cell(kieu, value)})
        first = first or result
    source, link = _footer(first)
    return {"loai": "the_so", "tieu_de": _label(args.get("tieu_de"), MAX_TITLE), "o": out, "nguon": source, "mo": link}


def build(args: object, results: list[dict]) -> tuple[dict | None, dict]:
    """Tham số `dung_man` của model → (màn, câu trả về model). Sai thì màn None và câu trả về có `loi`, `goi_y`."""
    try:
        if not isinstance(args, dict):
            raise ManError("tham_so_sai")
        loai = args.get("loai")
        if loai in MAX_ROWS:
            screen = _table(args, results, loai)
            return screen, {"da_dung": True, "loai": loai, "so_dong": len(screen["dong"]), "con": screen["con"], "goi_y": TIP}
        if loai == "the_so":
            screen = _cards(args, results)
            return screen, {"da_dung": True, "loai": loai, "so_the": len(screen["o"]), "goi_y": TIP}
        raise ManError(f"loai_sai «{loai}»")
    except ManError as error:
        return None, {"loi": str(error), "goi_y": "sửa tham số rồi gọi lại, hoặc trả lời bằng chữ không cần màn"}
