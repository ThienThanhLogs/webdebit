"""Chuẩn hóa ở biên, một chỗ duy nhất (KIEM-TAB-01, K4, specs/v7-kiem-tab-truoc-khi-ghi.md).

Hai luật, mọi nơi đọc Sheet hoặc gửi giá trị chữ xuống SQL dùng chung (số lớn dạng khoa học xem `plain_number`):

- Chữ mô tả (hãng tàu, chủ hàng, nơi đi, nơi đến): cắt khoảng trắng hai đầu; chuỗi rỗng là NULL (`text_or_none`). Không bao giờ áp cho
  trường tiền: ô tiền trống là NULL, không phải 0, và chuỗi "0" vẫn là chữ "0".
- Tên tab, tên sổ, tiêu đề cột khi so khớp: viết hoa, bỏ dấu, mọi ký tự ngoài A-Z0-9 thành một khoảng trắng (`normalized`).
- Mã container: một ô có đúng một mã theo mẫu 4 chữ + 7 số (ISO 6346) kèm chữ đi cùng ("MAUU5500001-mã chưa up") thì mã là phần ISO,
  phần còn lại là ghi chú (`split_container`). Ô có hai mã hoặc không có mã ISO thì giữ nguyên, không đoán.

SQL giữ cùng luật ở chỗ so trước–sau (`nullif(btrim(...),'')` trong `resolve_sheet_conflict` và `edit_trip_info`).
"""

from __future__ import annotations

import re
import unicodedata
from decimal import Decimal
from typing import Any

# Không nhận khúc giữa của chuỗi dài hơn ("FAKEU0000001" có năm chữ, "MAUU55000011" tám số): trước mã không có chữ hay số, sau mã không có số.
ISO_CONTAINER = re.compile(r"(?<![A-Z0-9])[A-Z]{4}[0-9]{7}(?![0-9])")
NUMBER_CELL = re.compile(r"[0-9]+(?:\.[0-9]+)?(?:E\+?[0-9]{1,2})?")
# Số từ 10 triệu trở lên như .xlsx ghi: một chữ số khác 0, phần lẻ, "E", số mũ 7–29. Biển số "50E12345" có hai chữ số trước E.
LARGE_NUMBER = re.compile(r"[1-9](?:\.[0-9]+)?E\+?(?:[7-9]|[12][0-9])")
# Ô chữ của dòng sổ gốc có thể đã chép từ ô số (nơi đi là dãy 12 chữ số), theo tên trong `display` và trong `current`.
LEGACY_TEXT_CELLS = (("display", ("container", "from", "to")), ("current", ("container", "origin", "destination")))


def normalized(value: str) -> str:
    """"Cont nguồn" -> "CONT NGUON": viết hoa, Đ thành D, bỏ dấu, mỗi chuỗi ký tự ngoài A-Z0-9 thành một khoảng trắng.

    Cùng luật với `normalized` của loader sổ gốc (tools/v7_load_real_copy.py; đổi loader thì Deploy hao dừng ở cổng nên không sửa
    file đó), test giữ hai hàm cho cùng kết quả. Luật ghép booking dùng bản này để lượt so sổ web với booking mỗi giờ không nạp loader
    (đợt 1 của specs/go-ma-theo-sheet-so-no.md)."""
    text = unicodedata.normalize("NFD", value.upper().replace("Đ", "D"))
    return re.sub(r"[^A-Z0-9]+", " ", "".join(char for char in text if not unicodedata.combining(char))).strip()


def plain_number(value: Any) -> Any:
    """Chuỗi số nguyên lớn viết theo ký hiệu khoa học ("3.0000000001E11") thành đủ chữ số; giá trị khác trả nguyên."""
    if isinstance(value, str) and LARGE_NUMBER.fullmatch(value):
        number = Decimal(value)
        if number == number.to_integral_value():
            return str(int(number))
    return value


def readable_legacy_row(row: Any) -> Any:
    """Bản để hiện của một dòng sổ gốc: dòng nạp trước 1/12/2026 còn giữ ô nơi đi, nơi đến, container dạng khoa học.
    Chỉ đổi chữ hiện ra, không sửa dict vào, không đụng ô tiền."""
    if not isinstance(row, dict):
        return row
    shown = dict(row)
    for part, keys in LEGACY_TEXT_CELLS:
        if isinstance(cells := row.get(part), dict):
            shown[part] = {**cells, **{key: plain_number(cells[key]) for key in keys if key in cells}}
    return shown


def text_or_none(value: Any) -> str | None:
    """Chữ đã cắt khoảng trắng hai đầu; rỗng hoặc None thì None. Chỉ cho trường chữ."""
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def container_code(value: Any) -> str | None:
    """Mã ISO duy nhất trong ô; không có hoặc nhiều hơn một thì None. Tìm trước trên chữ giữ các từ tách nhau ("chờ - TCNU1234567"),
    không thấy mới bỏ khoảng trắng ("TCNU 1234567")."""
    upper = " ".join(str(value or "").upper().split())
    for text in (upper, upper.replace(" ", "")):
        found = ISO_CONTAINER.findall(text)
        if found:
            return found[0] if len(found) == 1 else None
    return None


def split_container(value: Any) -> tuple[str, str]:
    """(mã container, ghi chú đi kèm). Ô không tách được thì mã là chính ô viết hoa bỏ khoảng trắng và ghi chú rỗng. Ghi chú giữ chữ
    như người gõ, đã bỏ khoảng trắng và dấu ngăn ở hai đầu; mã bị dấu xen giữa ("MAUU-5500001") thì không có ghi chú."""
    spaced = " ".join(str(value or "").split())
    code = container_code(spaced)
    if code is None:
        return "".join(spaced.split()).upper(), ""
    at = spaced.upper().find(code)
    rest = spaced[:at] + " " + spaced[at + len(code):] if at >= 0 else ""
    return code, " ".join(re.sub(r"^[\W_]+|[\W_]+$", "", rest.strip()).split())


def container_key(value: Any) -> str:
    """Khóa so khớp container giữa Sheet và web. Ô số dạng khoa học ("4.2E7", "42000000.0") đọc thành số nguyên; ô có đúng một mã ISO
    kèm chữ thì lấy mã ISO; còn lại là ô viết hoa bỏ khoảng trắng (chữ số đầu số 0 giữ nguyên)."""
    text = "".join(str(value or "").upper().split())
    if ("." in text or "E" in text) and NUMBER_CELL.fullmatch(text):
        number = Decimal(text)
        if number == number.to_integral_value():
            return str(int(number))
    return container_code(value) or text
