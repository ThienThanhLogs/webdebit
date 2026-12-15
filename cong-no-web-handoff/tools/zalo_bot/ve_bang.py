"""Vẽ bảng của `anh_bang` thành PNG cho điện thoại (specs/bot-wechat.md "Ảnh bảng"), theo đúng màn Tổng quan ở khổ điện thoại:
thanh tên, dải tổng có thanh hạn trả, rồi bảng khách. Mọi số đo dưới đây là px trong `preview/dashboard-v7.css` (phần `.tq`), ảnh vẽ
gấp `S` lần cho nét; đổi màu hay cỡ ở file CSS đó thì đổi ở đây. Cần Pillow (venv của bot) và hai phông Noto trên `hao`; thiếu thì
`available()` là False và bot trả lời bằng chữ."""

from __future__ import annotations

import functools
import io
import itertools
import os
import unicodedata
from typing import Any

try:
    from PIL import Image, ImageDraw, ImageFont
    PILLOW = True
except ImportError:  # venv chưa cài Pillow: bot vẫn chạy, không có ảnh
    PILLOW = False

# Web dùng Segoe UI, phông của Windows, không cài lên Linux được; Noto Sans là phông cùng kiểu có sẵn (gói fonts-noto-core).
# Chữ Hán trong tên khách lấy phông CJK (gói fonts-noto-cjk, số 2 trong file là bản giản thể).
LATIN = "/usr/share/fonts/truetype/noto/NotoSans-{}.ttf"
HAN = "/usr/share/fonts/opentype/noto/NotoSansCJK-{}.ttc"
HAN_FACE, HAN_FROM = 2, chr(0x2E80)

WIDTH, PAGE_W = 1080, 450      # điểm ảnh, và bề rộng trang tính bằng px
S = WIDTH / PAGE_W
EDGE, CARD_PAD, STRIP_PAD = 12, 12, 16
NAME_MIN = 120                 # cột tên không hẹp hơn chừng này
LINE = 20                      # một dòng chữ 14px
HEAD, ROW = 36, 45             # đầu cột và một dòng bảng, gồm đường kẻ
GAP = 14                       # khoảng cách giữa hai cột
NAME_LINES = 4                 # đủ để hai công ty trùng phần đầu tên không bị cắt thành giống nhau

PAGE, SURFACE, LINE_EDGE, ROW_EDGE = "#f3f5f8", "#ffffff", "#e3e7ec", "#eef0f3"
STRIP, STRIP_EDGE, BIG, PILL_EDGE = "#f5f8fc", "#dce5ef", "#0d2a4d", "#d7dce3"
INK, INK_M, INK_L, BLUE, RED, AMBER = "#1a1a19", "#52514e", "#64625c", "#1c5cab", "#b42318", "#8a5300"
TIERS = ("#a9cdf5", "#1c5cab", "#e8a33d", "#d64541", "#9b1c1c")
TIER_INK = (INK, INK, AMBER, RED, RED)
RISK = {"high": ("#d64541", "Rủi ro cao"), "watch": ("#e8a33d", "Theo dõi"), "ok": ("#2f9e8a", "Không quá hạn")}
DAY_TONE = {"bad": ("#fdecea", RED), "warn": ("#fdf0d8", AMBER)}


def available() -> bool:
    return PILLOW and all(os.path.isfile(path.format(weight)) for path in (LATIN, HAN) for weight in ("Regular", "Bold"))


@functools.lru_cache(maxsize=32)
def _noto(bold: bool, size: float, han: bool = False):
    path = (HAN if han else LATIN).format("Bold" if bold else "Regular")
    return ImageFont.truetype(path, size, index=HAN_FACE if han else 0)


def money(value: int, *, exact: bool = False) -> str:
    """Như `short` của `preview/cong-no-format.js`: "1,17 tỷ", "915,4 triệu", "860.000 đ". `exact`: đủ từng đồng, không kèm đơn vị."""
    size, sign = abs(value), "−" if value < 0 else ""
    if exact:
        return f"{sign}{size:,}".replace(",", ".")
    for unit, digits, name, least in ((10**9, 2, "tỷ", 10**9 - 50_000), (10**6, 1, "triệu", 10**6)):
        if size >= least:
            whole, part = divmod((size * 10**digits * 2 + unit) // (unit * 2), 10**digits)
            tail = f"{part:0{digits}d}".rstrip("0")
            return f"{sign}{whole:,}".replace(",", ".") + (f",{tail}" if tail else "") + f" {name}"
    return f"{sign}{size:,} đ".replace(",", ".")


def ago(days: int | None, yellow: int, red: int) -> tuple[str, str]:
    """Ô "Trả gần nhất" của Tổng quan (`dayCell`): chữ và mức màu."""
    if days is None:
        return "chưa có", "bad"
    text = "hôm nay" if days == 0 else f"{days // 30} tháng trước" if days > 90 else f"{days} ngày trước"
    return text, "bad" if days > red else "warn" if days > yellow else ""


def wrap(text: str, measure, width: float, lines: int = NAME_LINES) -> list[str]:
    """Ngắt tên dài ở khoảng trắng thành tối đa `lines` dòng; phần không vừa thì cắt, thêm dấu ba chấm."""
    out, rest = [], text.split()
    while rest and len(out) < lines:
        take = 1
        while take < len(rest) and measure(" ".join(rest[:take + 1])) <= width:
            take += 1
        last = len(out) == lines - 1
        piece = " ".join(rest if last else rest[:take])
        rest = [] if last else rest[take:]
        if measure(piece) > width:
            while piece and measure(piece + "…") > width:
                piece = piece[:-1]
            piece = piece.rstrip() + "…"
        out.append(piece)
    return out or ["–"]


class Pen:
    """Bút vẽ theo px của trang; chữ đặt theo giữa dòng."""

    def __init__(self, font, height: float = 1):
        self.font = font
        self.canvas = Image.new("RGB", (WIDTH, round(height * S)), PAGE)
        self.draw = ImageDraw.Draw(self.canvas)

    def _runs(self, text: str, size: float, bold: bool) -> list[tuple[str, Any]]:
        text = unicodedata.normalize("NFC", text)
        return [("".join(piece), self.font(bold, size * S, han)) for han, piece in itertools.groupby(text, lambda ch: ch >= HAN_FROM)]

    def width(self, text: str, size: float = 14, bold: bool = False) -> float:
        return sum(font.getlength(piece) for piece, font in self._runs(text, size, bold)) / S

    def text(self, x: float, y: float, text: str, size: float = 14, fill: str = INK, *, bold: bool = False, right: bool = False) -> float:
        """Viết và trả về mép phải; `right`: `x` là mép phải của chữ."""
        at = (x - self.width(text, size, bold) if right else x) * S
        for piece, font in self._runs(text, size, bold):
            self.draw.text((at, (y + .36 * size) * S), piece, font=font, fill=fill, anchor="ls")
            at += font.getlength(piece)
        return at / S

    def rect(self, x: float, y: float, w: float, h: float, fill: str) -> None:
        left, top = round(x * S), round(y * S)
        self.draw.rectangle((left, top, max(round((x + w) * S) - 1, left), max(round((y + h) * S) - 1, top)), fill=fill)

    def line(self, x: float, y: float, w: float, color: str) -> None:
        """Kẻ mảnh, dòng nào cũng dày 2 điểm ảnh."""
        self.draw.rectangle((round(x * S), round(y * S), round((x + w) * S) - 1, round(y * S) + 1), fill=color)

    def _mask(self, w: int, h: int, r: int):
        """Mặt nạ bo góc: góc vẽ to gấp 4 rồi thu lại cho mịn."""
        mask = Image.new("L", (w, h), 255)
        r = min(r, w // 2, h // 2)
        if r > 0:
            disc = Image.new("L", (8 * r, 8 * r), 0)
            ImageDraw.Draw(disc).ellipse((0, 0, 8 * r - 1, 8 * r - 1), fill=255)
            disc = disc.resize((2 * r, 2 * r), Image.Resampling.LANCZOS)
            for x, left in ((0, 0), (w - r, r)):
                for y, top in ((0, 0), (h - r, r)):
                    mask.paste(disc.crop((left, top, left + r, top + r)), (x, y))
        return mask

    def rounded(self, x: float, y: float, w: float, h: float, r: float, fill: str, edge: str | None = None) -> None:
        for inset, color in (((0, edge), (1, fill)) if edge else ((0, fill),)):
            box = [round(v * S) for v in (x + inset, y + inset, x + w - inset, y + h - inset)]
            size = (max(box[2] - box[0], 1), max(box[3] - box[1], 1))
            self.canvas.paste(color, (box[0], box[1], box[0] + size[0], box[1] + size[1]), self._mask(*size, round((r - inset) * S)))

    def bar(self, x: float, y: float, w: float, h: float, r: float, parts: list[tuple[str, int]], gap: float) -> None:
        """Thanh chia phần theo tiền, khe `gap`, cả thanh bo góc; phần quá nhỏ vẫn rộng 3px để thấy được."""
        room, total = w - gap * (len(parts) - 1), sum(value for _color, value in parts)
        least = [max(room * value / total, 3) for _color, value in parts]
        tile = Image.new("RGB", (round(w * S), round(h * S)), STRIP)
        pen, at = ImageDraw.Draw(tile), 0.0
        for (color, _value), wide in zip(parts, (item * room / sum(least) for item in least), strict=True):
            pen.rectangle((round(at * S), 0, round((at + wide) * S) - 1, tile.height), fill=color)
            at += wide + gap
        self.canvas.paste(tile, (round(x * S), round(y * S)), self._mask(tile.width, tile.height, round(r * S)))

    def people(self, x: float, y: float, color: str) -> None:
        """Biểu tượng người 16px của web (`ICON.people`), góc trái trên ở (x, y)."""
        k = 16 / 24 * S * 4
        tile = Image.new("L", (round(16 * S) * 4,) * 2, 0)
        pen, stroke = ImageDraw.Draw(tile), round(2.2 * k)
        pen.ellipse((8 * k - stroke / 2, 4 * k - stroke / 2, 16 * k + stroke / 2, 12 * k + stroke / 2), outline=255, width=stroke)
        pen.arc((4 * k - stroke / 2, 14 * k - stroke / 2, 20 * k + stroke / 2, 26 * k + stroke / 2), 180, 360, fill=255, width=stroke)
        small = tile.resize((tile.width // 4,) * 2, Image.Resampling.LANCZOS)
        self.canvas.paste(color, (round(x * S), round(y * S), round(x * S) + small.width, round(y * S) + small.height), small)


def _strip_height(table: dict) -> float:
    return 16 + 20 + 38 + (12 + 24 + 6 + 18 + 8 + 2 * 54 if table["han"] else 0) + 14


def _strip(pen: Pen, table: dict, top: float, exact: bool) -> None:
    """Dải tổng của mọi khách khớp: số đang hỏi, số khách, thanh và năm ô hạn trả."""
    ages = (table["han"] or {}).get("tien")
    left, right = EDGE + STRIP_PAD, PAGE_W - EDGE - STRIP_PAD
    pen.rounded(EDGE, top, PAGE_W - 2 * EDGE, _strip_height(table), 14, STRIP, STRIP_EDGE)
    y, free, main = top + 16, right, table["lon"]
    label, big = table["cot"][main + 1]["nhan"], money(table["tong"][main], exact=exact)
    if main == 0:
        owed = money(table["tong"][1], exact=exact)
        pen.text(right, y + 10, table["cot"][2]["nhan"], 13, INK_M, right=True)
        pen.text(right, y + 39, owed, 18, bold=True, right=True)
        free -= pen.width(owed, 18, True) + 10
    size = next((size for size in (30, 26, 22) if left + pen.width(big, size, True) <= free), 18)
    end = pen.text(left, y + 39, big, size, BIG, bold=True) + 10
    count = f"{table['khop']} khách"
    pill = 41 + pen.width(count, bold=True)
    if end + pill <= free:
        pen.rounded(end, y + 24, pill, 30, 15, SURFACE, PILL_EDGE)
        pen.people(end + 10, y + 31, INK_M)
        pen.text(end + 31, y + 39, count, bold=True)
    else:                      # số đủ từng đồng dài hết dòng: số khách lên cạnh nhãn
        label += f" · {count}"
    pen.text(left, y + 10, label, bold=True, fill=INK_M)
    if not ages:
        return
    y += 58 + 12
    within, late = sum(ages[:2]), sum(ages[2:])
    room = right - left - 3
    cut = min(max(room * within / (within + late), 124), room - 124)   # vạch nào cũng đủ chỗ cho chữ của nó
    pen.rect(left, y + 22, cut, 2, BLUE)
    pen.rect(left + cut + 3, y + 22, room - cut, 2, RED)
    pen.text(pen.text(left, y + 10, "Trong hạn ", 13, BLUE), y + 10, money(within), 13, BLUE, bold=True)
    number = pen.width(money(late), 13, True)
    pen.text(right, y + 10, money(late), 13, RED, bold=True, right=True)
    pen.text(right - number, y + 10, "Quá hạn ", 13, RED, right=True)
    y += 24 + 6
    pen.bar(left, y, right - left, 18, 6, [(color, value) for color, value in zip(TIERS, ages, strict=True) if value > 0], 3)
    y += 18 + 8
    cell = (right - left) / 3
    for index, (name, value) in enumerate(zip(table["han"]["nhan"], ages, strict=True)):
        x, at = left + cell * (index % 3), y + 54 * (index // 3)
        pen.rounded(x, at + 10, 9, 9, 2, TIERS[index])
        pen.text(x + 15, at + 14, name, fill=INK_M)
        pen.text(x, at + 37, money(value), 18, TIER_INK[index], bold=True)


def _cells(table: dict, exact: bool) -> list[tuple[str, str, str, str | None]]:
    """Mỗi khách: tên, ô đang hỏi, ô còn nợ, mức màu của ô số ngày (None: ô đang hỏi không phải số ngày)."""
    def said(value: object) -> str:
        return "chưa có" if value is None else money(value, exact=exact) if isinstance(value, int) else str(value)

    since = table["ngay"]
    days = [ago(value, since["vang"], since["do"]) for value in since["so"]] if since else [("", None)] * len(table["dong"])
    return [(name or "–", day or ("–" if asked == 0 else said(asked)), said(owed), tone)
            for (name, asked, owed), (day, tone) in zip(table["dong"], days, strict=True)]


def _list(pen: Pen, table: dict, cells: list, names: list[list[str]], heights: list[int], at: dict, y: float) -> float:
    """Đầu cột và các dòng khách; trả về mép dưới của dòng cuối."""
    inner, wide = EDGE + CARD_PAD, PAGE_W - 2 * (EDGE + CARD_PAD)
    heads = [head["nhan"] for head in table["cot"]]
    pen.text(at["ten"], y + 18, heads[0], fill=INK_M, bold=True)
    for index, edge in enumerate(at["so"]):
        chosen, head = table["cot_xep"] == index, heads[index + 1]
        pen.text(edge, y + 18, head, fill=INK if chosen else INK_M, bold=True, right=True)
        if chosen:
            pen.line(edge - pen.width(head, bold=True), y + 27, pen.width(head, bold=True), INK)
    pen.line(inner, y + HEAD - 1, wide, LINE_EDGE)
    y += HEAD
    plain = RED if table["cot"][1]["kieu"] == "tien" else INK
    for index, ((_name, asked, owed, tone), name, height) in enumerate(zip(cells, names, heights, strict=True)):
        middle, edge, risk = y + (height - 1) / 2, at["so"][0], RISK.get(table["muc"][index])
        pen.text(at["stt"], middle, str(table["tu"] + index), fill=INK_L, right=True)
        if risk:
            pen.rounded(at["stt"] + 10, middle - 4.5, 9, 9, 4.5, risk[0])
        for line, text in enumerate(name):
            pen.text(at["ten"], middle + (line - (len(name) - 1) / 2) * LINE, text, bold=True)
        if tone is None:
            pen.text(edge, middle, asked, fill=INK_L if asked == "–" else plain, bold=asked != "–", right=True)
        else:
            back, ink = DAY_TONE.get(tone, (None, INK_M))
            if back:
                chip = pen.width(asked, bold=True) + 16
                pen.rounded(edge - chip, middle - 11, chip, 22, 10, back)
            pen.text(edge - 8, middle, asked, fill=ink, bold=bool(back), right=True)
        pen.text(at["so"][1], middle, owed, fill=INK_M, right=True)
        pen.line(inner, y + height - 1, wide, ROW_EDGE)
        y += height
    return y


def png(table: dict, *, exact: bool = False, font=_noto) -> bytes:
    """`exact`: người hỏi xin số chính xác, bảng ghi đủ từng đồng. `font(đậm, cỡ, chữ Hán)` trả phông; test truyền phông có sẵn của Pillow."""
    if not PILLOW:
        raise RuntimeError("thiếu Pillow")
    pen, cells = Pen(font), _cells(table, exact)
    asked = max(pen.width(text, bold=True) for text in (table["cot"][1]["nhan"], *(cell[1] for cell in cells)))
    asked += 16 if table["ngay"] else 0   # lề của viên màu
    owed = max(pen.width(text, bold=True) for text in (table["cot"][2]["nhan"], *(cell[2] for cell in cells)))
    right, number = PAGE_W - EDGE - CARD_PAD - 6, EDGE + CARD_PAD + pen.width(str(table["tu"] + len(cells) - 1))
    at = {"stt": number, "ten": number + 28, "so": (right - owed - GAP, right)}
    room = max(at["so"][0] - asked - GAP - at["ten"], NAME_MIN)
    names = [wrap(cell[0], lambda text: pen.width(text, bold=True), room) for cell in cells]
    heights = [max(ROW, len(name) * LINE + 11) for name in names]
    title = wrap(table["tieu_de"], lambda text: pen.width(text, 18, True), PAGE_W - 2 * (EDGE + 4), 2)
    levels = [RISK[level] for level in RISK if level in table["muc"]]
    note = " · ".join(text for text in (f"Hiện {len(cells)} trong {table['khop']} khách" if len(cells) < table["khop"] else "",
                                        "Đơn vị: đồng" if exact else "") if text)
    bar, strip = 14 + 24 * len(title) + 20 + 12, _strip_height(table)
    body = CARD_PAD + HEAD + sum(heights) + 10 + 22 * (bool(levels) + bool(note)) + 8
    pen = Pen(font, bar + EDGE + strip + 16 + body + EDGE)

    pen.rect(0, 0, PAGE_W, bar, SURFACE)
    pen.line(0, bar - 1, PAGE_W, LINE_EDGE)
    for index, text in enumerate(title):
        pen.text(EDGE + 4, 14 + 24 * index + 12, text, 18, bold=True)
    when = f"Số lúc {table['luc']}" if table["luc"] else ""
    pen.text(EDGE + 4, bar - 22, " · ".join(part for part in (when, table["xep"]) if part), 13, INK_L)
    _strip(pen, table, bar + EDGE, exact)
    y = bar + EDGE + strip + 16
    pen.rounded(EDGE, y, PAGE_W - 2 * EDGE, body, 12, SURFACE, LINE_EDGE)
    y = _list(pen, table, cells, names, heights, at, y + CARD_PAD) + 10
    x = EDGE + CARD_PAD
    for color, name in levels:
        pen.rounded(x, y + 6.5, 9, 9, 4.5, color)
        x = pen.text(x + 15, y + 11, name, 13, INK_M) + 16
    if note:
        pen.text(EDGE + CARD_PAD, y + 11 + (22 if levels else 0), note, 13, INK_L)
    out = io.BytesIO()
    pen.canvas.save(out, "PNG", optimize=True)   # đủ màu: bảng 256 màu gộp mất nền nhạt và các màu chiếm ít chỗ (đo 15/12/2026)
    return out.getvalue()
