"""Nút "mở đúng chỗ" dưới câu trả lời trên trang Hỏi đáp (HOI-LAM-01 mục 4, specs/hoi-web.md): bot nói tới một sổ, một tháng hay
vài chuyến thì trang có nút mở thẳng Sổ khách đúng tháng, các chuyến đó tô sẵn (Sổ khách đọc `?month=`, `?chuyen=<mã>,…`,
`?cont=<số>`, so-khach-v7-loc-ui.js). Chỉ kênh web có công cụ này.

Model không gõ link: nó trỏ 1-3 chỗ trong kết quả công cụ của câu này (`tN` hay `tN.<đường>` tới một mục hay một danh sách), bộ
não dựng link và nhãn từ chính dữ liệu đó:
- sổ: `khach_id`/`customer_id` của mục, không có thì của kết quả gốc; mọi mục của một chỗ phải cùng một sổ;
- tháng: `thang`/`month`/`debt_month` của mục (cùng một tháng), không có thì `thang` của kết quả gốc;
- chuyến: `ma_chuyen`/`trip_id` của mục, hay `id` của mục trong danh sách `chuyen` (chuyến web của `so_khach_thang`); mục không có mã chuyến
  mà cùng một số cont thì tô theo cont (`tim_container`); quá 20 chuyến thì chỉ mở tháng.
Chỗ không có sổ mà kết quả gốc có `link` trong web (Bảng thu, Báo cáo tháng…) thì nút mở link đó.

Nút: `{"nhan": "Sổ KHACH A · tháng 11/2026 · chuyến DEMU1234567", "link": "/so-khach-v7-live.html?customer=7&month=2026-11&chuyen=11"}`.
Gọi lại thì bộ nút sau thay bộ trước. Kết quả trả model không thành `tN` (như `dung_man`).
"""

from __future__ import annotations

import re
import urllib.parse

from . import phieu_nhap

NAME = "mo_dung_cho"
MAX_PLACES = 3
MAX_TRIPS = 20                 # Sổ khách đọc tối đa 20 mã chuyến (so-khach-v7-loc-ui.js)
MAX_LABEL = 120
MONTH = re.compile(r"^(\d{4})-(0[1-9]|1[0-2])")
LINK = re.compile(r"^/[a-z0-9-]+\.html(\?[A-Za-z0-9_.~%&=+-]*)?$")   # như API kiểm (web/v7_hoi_man.py)
CONT = re.compile(r"^[A-Za-z0-9 .-]{4,20}$")
BOOK_KEYS = ("khach_id", "customer_id")
NAME_KEYS = ("ten", "display_name", "name", "customer_name")
MONTH_KEYS = ("thang", "month", "debt_month")
TIP = ("Trang hiện các nút này dưới câu trả lời, bấm là mở đúng chỗ (sổ, tháng, chuyến được tô). Câu trả lời không chép link, "
       "chỉ cần nói \"bấm nút bên dưới\" khi hợp.")

TOOL = {
    "name": NAME,
    "description": (
        "Chỉ trên trang Hỏi đáp của web. Câu trả lời nói tới một sổ, một tháng hay vài chuyến cụ thể (chuyến thiếu giá, chờ kiểm, "
        "một số cont…): gọi sau khi tra để trang có nút mở thẳng Sổ khách đúng tháng, các chuyến đó tô sẵn. `cho`: 1-3 chỗ trong "
        "kết quả, mỗi chỗ một nút: cả kết quả (t1), một mục (t2.chuyen.0, t1.chi_tiet.3) hay một danh sách cùng sổ (t2.chuyen). Bot "
        "tự dựng link từ mã sổ, tháng, mã chuyến của chỗ đó; không gõ link. Không cần gọi khi chỉ có một sổ và nút Mở trang đã đủ."),
    "input_schema": {
        "type": "object",
        "properties": {
            "cho": {"type": "array", "minItems": 1, "maxItems": MAX_PLACES, "items": {"type": "string"},
                    "description": "Chỗ trong kết quả, dạng tN hay tN.duong (ví dụ t2.chuyen.0)."},
        },
        "required": ["cho"],
        "additionalProperties": False,
    },
}


class PlaceError(ValueError):
    """Mã lỗi ngắn trả lại model."""


def _int(value: object) -> int | None:
    return value if type(value) is int and value > 0 else None


def _first(item: dict, keys: tuple[str, ...]) -> object:
    return next((item[key] for key in keys if item.get(key) not in (None, "")), None)


def _month(value: object) -> str | None:
    match = MONTH.match(value) if isinstance(value, str) else None
    return f"{match.group(1)}-{match.group(2)}" if match else None


def _items(keys: list[str], node: object) -> list[tuple[dict, bool]]:
    """Các mục của chỗ trỏ tới, kèm cờ "mục nằm trong danh sách `chuyen`" (`id` của mục là mã chuyến web)."""
    in_trips = "chuyen" in keys
    if isinstance(node, dict):
        return [(node, in_trips)]
    rows = [row for row in node if isinstance(row, dict) and "con_lai" not in row] if isinstance(node, list) else []
    if not rows:
        raise PlaceError("cho_khong_phai_muc (trỏ tới một mục hay một danh sách mục)")
    return [(row, in_trips) for row in rows]


def _trip(item: dict, in_trips: bool) -> int | None:
    return _int(item.get("ma_chuyen")) or _int(item.get("trip_id")) or (_int(item.get("id")) if in_trips else None)


def _place(path: object, results: list[dict]) -> dict:
    try:
        root, keys, node = phieu_nhap._at(path, results)
    except phieu_nhap.DraftError as error:
        raise PlaceError(str(error)) from None
    items = _items(keys, node)
    books = {_int(_first(item, BOOK_KEYS)) or _int(_first(root, BOOK_KEYS)) for item, _ in items}
    if books == {None}:
        link = root.get("link")
        if not keys and isinstance(link, str) and len(link) <= 500 and LINK.fullmatch(link):
            label = str(root.get("trang") or "Mở trang")
            month = _month(root.get("thang"))
            return {"nhan": (label + (f" · tháng {month[5:]}/{month[:4]}" if month else ""))[:MAX_LABEL], "link": link}
        raise PlaceError("khong_co_so (chỗ này không có mã sổ hay trang để mở)")
    if len(books) != 1 or None in books:
        raise PlaceError("nhieu_so (mỗi chỗ một sổ: trỏ từng mục riêng)")
    book = books.pop()
    name = next((value.strip() for item, _ in items for value in [_first(item, NAME_KEYS)] if isinstance(value, str) and value.strip()),
                None) or (root.get("ten").strip() if isinstance(root.get("ten"), str) and root.get("ten").strip() else f"mã {book}")
    months = {_month(_first(item, MONTH_KEYS)) for item, _ in items} - {None}
    month = months.pop() if len(months) == 1 else (_month(root.get("thang")) if not months else None)
    trips = [_trip(item, in_trips) for item, in_trips in items]
    conts = {item.get("container").strip() for item, _ in items if isinstance(item.get("container"), str) and item["container"].strip()}
    query = {"customer": str(book)}
    if month:
        query["month"] = month
    label = f"Sổ {name}" + (f" · tháng {month[5:]}/{month[:4]}" if month else "")
    wanted = list(dict.fromkeys(trips))
    if all(trips) and len(wanted) <= MAX_TRIPS:
        query["chuyen"] = ",".join(str(trip) for trip in wanted)
        label += f" · chuyến {next(iter(conts))}" if len(wanted) == 1 and len(conts) == 1 else f" · {len(wanted)} chuyến"
    elif len(conts) == 1 and CONT.fullmatch(next(iter(conts))):
        query["cont"] = next(iter(conts))
        label += f" · cont {query['cont']}"
    link = "/so-khach-v7-live.html?" + urllib.parse.urlencode(query, quote_via=urllib.parse.quote)
    if len(link) > 500 or not LINK.fullmatch(link):
        raise PlaceError("link_khong_dung_duoc")
    return {"nhan": label[:MAX_LABEL], "link": link}


def build(args: object, results: list[dict]) -> tuple[list[dict] | None, dict]:
    """Tham số của model → (các nút, kết quả trả model). Sai thì nút None và kết quả có `loi`, `goi_y`."""
    try:
        if not isinstance(args, dict) or set(args) != {"cho"} or not isinstance(args["cho"], list):
            raise PlaceError("tham_so_sai")
        if not 1 <= len(args["cho"]) <= MAX_PLACES:
            raise PlaceError(f"so_cho_sai (1-{MAX_PLACES} chỗ)")
        buttons: list[dict] = []
        for path in args["cho"]:
            button = _place(path, results)
            if all(held["link"] != button["link"] for held in buttons):
                buttons.append(button)
    except PlaceError as error:
        return None, {"loi": str(error), "goi_y": "sửa chỗ rồi gọi lại, hoặc bỏ qua: câu trả lời vẫn có nút Mở trang"}
    return buttons, {"da_tao_nut": len(buttons), "nut": [button["nhan"] for button in buttons], "goi_y": TIP}
