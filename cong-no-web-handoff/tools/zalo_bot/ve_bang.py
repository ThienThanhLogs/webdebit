"""Vẽ bảng của `anh_bang` thành PNG cho điện thoại (specs/bot-wechat.md "Ảnh bảng"): ba cột, ảnh rộng 1080 điểm, màu theo
`preview/cong-no-theme.css`. Cần Pillow (venv của bot) và phông có cả chữ Việt lẫn chữ Hán; thiếu thì `available()` là False và bot
trả lời bằng chữ."""

from __future__ import annotations

import functools
import io
import os

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:  # venv chưa cài Pillow: bot vẫn chạy, không có ảnh
    Image = None

# (chữ thường, chữ đậm, số thứ tự phông trong file .ttc): Noto Sans CJK SC của gói fonts-noto-cjk có sẵn trên hao.
NOTO = "/usr/share/fonts/opentype/noto/NotoSansCJK-{}.ttc"
REGULAR, BOLD, FACE = NOTO.format("Regular"), NOTO.format("Bold"), 2

WIDTH = 1080
PAD = 40              # lề trái, phải
GAP = 28              # khoảng cách giữa hai cột
NAME_MIN = 340        # cột tên không hẹp hơn chừng này
BODY, SMALL, TITLE = 34, 28, 46
LINE = 46             # một dòng chữ trong ô
CELL = 15             # lề trên, dưới của một dòng bảng
NAME_LINES = 3        # đủ để hai công ty trùng phần đầu tên không bị cắt thành giống nhau
COLORS = 64           # ảnh ít màu: bảng màu 64 làm file nhỏ đi nhiều lần
PAGE, NAV, NAV_INK, HEAD, ZEBRA, TOTAL = "#ffffff", "#16324f", "#c3d1e0", "#f3f5f8", "#f8f9fb", "#eaf2fc"
INK, INK_2, INK_3, LATE, ACCENT = "#1a1a19", "#52514e", "#64625c", "#c8322f", "#1c5cab"


def available() -> bool:
    return Image is not None and os.path.isfile(REGULAR) and os.path.isfile(BOLD)


@functools.lru_cache(maxsize=8)
def _noto(bold: bool, size: int):
    return ImageFont.truetype(BOLD if bold else REGULAR, size, index=FACE)


def shown(kind: str, value: object) -> str:
    """Chữ của một ô: tiền nhóm chấm không kèm đơn vị (chân ảnh ghi đơn vị), trống là gạch ngang."""
    if value is None:
        return "–"
    return f"{value:,}".replace(",", ".") if kind == "tien" and isinstance(value, int) else str(value)


def wrap(text: str, font, width: float, lines: int = NAME_LINES) -> list[str]:
    """Ngắt tên dài ở khoảng trắng thành tối đa `lines` dòng; phần không vừa thì cắt, thêm dấu ba chấm."""
    out, rest = [], text.split()
    while rest and len(out) < lines:
        take = 1
        while take < len(rest) and font.getlength(" ".join(rest[:take + 1])) <= width:
            take += 1
        last = len(out) == lines - 1
        piece = " ".join(rest if last else rest[:take])
        rest = [] if last else rest[take:]
        if font.getlength(piece) > width:
            while piece and font.getlength(piece + "…") > width:
                piece = piece[:-1]
            piece = piece.rstrip() + "…"
        out.append(piece)
    return out or ["–"]


def subtitle(table: dict) -> str:
    count, matched = len(table["dong"]), table["khop"]
    people = f"{matched} khách" if count == matched else f"{count} trong {matched} khách"
    return " · ".join(part for part in (people, table["xep"], f"số lúc {table['luc']}" if table["luc"] else "") if part)


def png(table: dict, font=_noto) -> bytes:
    """`font(đậm, cỡ)` trả phông; test truyền phông có sẵn của Pillow."""
    if Image is None:
        raise RuntimeError("thiếu Pillow")
    body, strong, small = font(False, BODY), font(True, BODY), font(False, SMALL)
    heads, kinds = [head["nhan"] for head in table["cot"]], [head["kieu"] for head in table["cot"]]
    rows = [[row[0] or "–", *(shown(kind, value) for kind, value in zip(kinds[1:], row[1:], strict=True))] for row in table["dong"]]
    totals = ["" if value is None else shown("tien", value) for value in table["tong"]]
    numbers = [max([small.getlength(heads[i + 1]), strong.getlength(totals[i]), *(strong.getlength(row[i + 1]) for row in rows)]) for i in (0, 1)]
    right = [WIDTH - PAD - numbers[1] - GAP, WIDTH - PAD]   # mép phải của hai cột số
    order = body.getlength(str(table["tu"] + len(rows))) + 18
    left = PAD + order
    room = max(right[0] - numbers[0] - GAP - left, NAME_MIN)
    names = [wrap(row[0], body, room) for row in rows]
    heights = [len(name) * LINE + 2 * CELL for name in names]
    top, head, bar = 168, 64, LINE + 2 * CELL + 8
    canvas = Image.new("RGB", (WIDTH, top + head + sum(heights) + bar + 76), PAGE)
    draw = ImageDraw.Draw(canvas)

    def put(x: float, y: float, text: str, face, fill: str, anchor: str = "lm") -> None:
        draw.text((x, y), text, font=face, fill=fill, anchor=anchor)

    draw.rectangle((0, 0, WIDTH, top), fill=NAV)
    put(PAD, 64, wrap(table["tieu_de"], font(True, TITLE), WIDTH - 2 * PAD, 1)[0], font(True, TITLE), PAGE)
    put(PAD, 122, subtitle(table), small, NAV_INK)
    draw.rectangle((0, top, WIDTH, top + head), fill=HEAD)
    put(left, top + head / 2, heads[0], small, INK_2)
    for edge, text in zip(right, heads[1:], strict=True):
        put(edge, top + head / 2, text, small, INK_2, "rm")
    y = top + head
    late = INK if kinds[2] != "tien" else LATE
    for index, (row, name, height) in enumerate(zip(rows, names, heights, strict=True)):
        if index % 2:
            draw.rectangle((0, y, WIDTH, y + height), fill=ZEBRA)
        middle = y + height / 2
        put(PAD, middle, str(table["tu"] + index), small, INK_3)
        for at, text in enumerate(name):
            put(left, middle + (at - (len(name) - 1) / 2) * LINE, text, body, INK)
        put(right[0], middle, row[1], strong, INK, "rm")
        put(right[1], middle, row[2], body, late if row[2] not in ("0", "–") else INK_3, "rm")
        y += height
    draw.rectangle((0, y, WIDTH, y + bar), fill=TOTAL)
    put(PAD, y + bar / 2, f"Cả {table['khop']} khách", strong, ACCENT)
    for edge, text in zip(right, totals, strict=True):
        put(edge, y + bar / 2, text, strong, ACCENT, "rm")
    put(PAD, y + bar + 38, "Đơn vị: đồng · web công nợ", small, INK_3)
    out = io.BytesIO()
    canvas.quantize(COLORS).save(out, "PNG", optimize=True)
    return out.getvalue()
