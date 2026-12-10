#!/usr/bin/env python3
"""Luật ghép chuyến sổ với chuyến booking (NGUON-CHUYEN-01, specs/v7-chuyen-theo-nguon.md GĐ1; DU-CHUYEN-01).

`v7_booking_check` dùng cho lượt so sổ web với booking mỗi giờ: dòng sổ (`web_rows`) và chuyến booking (hai bản chụp CONT_NGUON,
CONT_BO) đi qua `pair` rồi `review`. Không nạp loader sổ gốc, không đọc Sheet sổ nợ: đường `--xlsx` đọc bản tải Sheet sổ nợ gỡ ngày
10/12/2026 (đợt 2 của specs/go-ma-theo-sheet-so-no.md).

Rule (1): a book trip and a source trip pair when the container matches and the dates are at most 3 days apart; a
book row without a date pairs within its debt month, and failing that with a trip from the second half of the month before
(KIEM-BOOKING-01, 24/11/2026). Each source trip pairs once, smallest gap first. A road trip also pairs
by its "Số xe" cell when exactly one trip fits (KIEM-BOOKING-01, 16/11/2026).
"""
from __future__ import annotations

import pathlib
import re
import sys
from collections import Counter, defaultdict
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

# Lớp web (tools được phép gọi): chuẩn hóa chữ và số container dùng chung với API.
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "web"))
from v7_normalize import container_code, normalized

ISO = re.compile(r"[A-Z]{4}\d{7}")
# What a trip cell may hold besides a clean ISO code: a container typed with one letter or digit too many ("MAUU12345670"), or the
# truck plate of a road trip ("51C12345"). Anything else ("THUE", "VAT", "PHIKIEMDICHN", "50") is a fee line, not a trip to look up.
TRIP_KEY = re.compile(r"[A-Z]{3,5}\d{6,8}")
PLATE = re.compile(r"\d{2}[A-Z]{1,2}\d{4,6}")
PAIR_DAYS = 3   # rule (1), same window as BASELINE_DATE_WINDOW
NEAR_DAYS = 31  # unpaired, same container, 4-31 days apart: maybe a mistyped date, a person decides
# An undated Sheet row of month M also pairs a trip from the second half of month M-1, after every same-month pair (KIEM-BOOKING-01,
# 24/11/2026): the Sheet writes end-of-month trips at the top of the next month's block without a date. Measured 24/11/2026: 57 of the
# 106 "booking has it, the book does not" trips were dated 20-31 May and sat undated in the June block of the same tab.
LATE_DAY = 16
# First month each family has sources, measured 3/11/2026 (booking 2025 + CONT_NGUON + CONT_BO).
START = {"BIEN": "2025-01", "BO": "2025-03"}


def container_key(raw: Any) -> str:
    return container_code(raw) or re.sub(r"[^A-Z0-9]", "", str(raw or "").upper())


def trip_like(key: str) -> bool:
    return bool(TRIP_KEY.fullmatch(key) or PLATE.fullmatch(key))


def source_index(source: list[dict[str, Any]]) -> tuple[dict[str, list[int]], dict[str, list[int]]]:
    """Container -> source trips, plus the second key of a road trip (its "Số xe" cell): the Sheet sometimes writes the truck plate
    where the container goes, and CONT_BO sometimes has the two cells swapped (container under "Số xe")."""
    by_cont, by_alt = defaultdict(list), defaultdict(list)
    for j, b in enumerate(source):
        by_cont[b["cont"]].append(j)
        alt = container_key(b.get("ref")) if b["family"] == "BO" else ""
        if alt and alt != b["cont"] and trip_like(alt):
            by_alt[alt].append(j)
    return by_cont, by_alt


def _squashed(name: Any) -> str:
    """Letters and digits only: 'HTH 343' -> 'HTH343'."""
    return re.sub(r"[^A-Z0-9]", "", normalized(str(name or "")))


def same_owner(a: str, b: str) -> bool:
    """Two owner keys name one owner: a name inside the other (a short and a full name), or equal codes (HTH34 is not HTH343)."""
    return a == b or (a.isalpha() and b.isalpha() and (a in b or b in a))


def owner_in_tab(key: str, tab: str) -> bool:
    """The owner is written in the tab name itself; a code is looked for with its digits."""
    return len(key) >= 4 and key in (owner_key(tab) if key.isalpha() else _squashed(tab))


def owner_key(name: Any) -> str:
    """'NGUYỄN VĂN A 12', 'Nguyen Van A' and 'NGUYEN VAN A HTH12' compare equal: no marks, digits or HTH/TTH codes. An owner written
    only as a code keeps it ('HTH343'): dropping it left '' for every such owner, so HTH343 and HTH198 counted as one (8/12/2026)."""
    text = re.sub(r"\b(?:HTH|TTH)\s*\d+\b", " ", normalized(str(name or "")))
    return re.sub(r"[^A-Z]", "", text) or _squashed(name)


def mode_by_name(tab: str) -> str:
    """Biển hay bộ theo tên tab hoặc tên sổ: "… ĐƯỜNG BỘ", "… BỘ", "BÁN CƯỚC …", "HÀNG NHẬP …"; còn lại là cảng."""
    n = normalized(tab)
    if "DUONG BO" in n or n.endswith(" BO"):
        return "BO"
    if n.startswith("BAN CUOC"):
        return "BAN_CUOC"
    return "NHAP" if n.startswith("HANG NHAP") or "NHAP TRA VE" in n else "CANG"


def price_vnd(text: Any) -> int | None:
    """Booking price text '38TR+1' -> 39000000 (every part in millions); None when a part is not a number."""
    total = 0
    for part in str(text or "").upper().replace(" ", "").replace(",", ".").split("+"):
        m = re.fullmatch(r"(\d+(?:\.\d+)?)(?:TR|TRIEU|M)?", part)
        if not m:
            return None
        try:
            total += int(Decimal(m.group(1)) * 1_000_000)
        except InvalidOperation:
            return None
    return total


def days(a: str, b: str) -> int:
    return abs((date.fromisoformat(a) - date.fromisoformat(b)).days)


def next_month(month: str) -> str:
    year, number = int(month[:4]), int(month[5:7])
    return f"{year + number // 12}-{number % 12 + 1:02d}"


def pair(sheet: list[dict[str, Any]], source: list[dict[str, Any]]) -> tuple[dict[int, int], dict[int, int]]:
    """Rule (1), one-to-one, smallest gap first; dated pairs before undated (same debt month) ones, and last an undated row with a trip
    from the second half of the month before its block (`LATE_DAY`).

    On equal gaps a row carrying money wins over a 0đ copy, then a row whose month block holds the trip's date: the leftover row is
    then the one to question. A road trip's second key (`source_index`) pairs only when exactly one trip fits, since a truck makes
    many trips a month."""
    by_cont, by_alt = source_index(source)

    def rank(s: dict[str, Any], b: dict[str, Any], second: int) -> tuple | None:
        if s["date"]:
            gap = days(s["date"], b["date"])
            if gap > PAIR_DAYS:
                return None
            head = (0, gap)
        elif b["date"][:7] == s["month"]:
            head = (1, abs(int(b["date"][8:]) - 15))
        elif int(b["date"][8:]) >= LATE_DAY and next_month(b["date"][:7]) == s["month"]:
            head = (2, 31 - int(b["date"][8:]))   # the later in the month, the likelier it moved to the next block
        else:
            return None
        return (*head, second, not s["amount"], s["month"] != b["date"][:7])

    candidates = []
    for i, s in enumerate(sheet):
        for j in by_cont.get(s["cont"], ()):
            if (r := rank(s, source[j], 0)) is not None:
                candidates.append((r, i, j))
        alt = [(r, j) for j in by_alt.get(s["cont"], ()) if (r := rank(s, source[j], 1)) is not None]
        if len(alt) == 1:
            candidates.append((alt[0][0], i, alt[0][1]))
    s_pair: dict[int, int] = {}
    b_pair: dict[int, int] = {}
    for _, i, j in sorted(candidates):
        if i not in s_pair and j not in b_pair:
            s_pair[i], b_pair[j] = j, i
    return s_pair, b_pair


def family_of(mode: str) -> str | None:
    return {"CANG": "BIEN", "BO": "BO"}.get(mode)


def in_window(family: str | None, month: str, end: str, start: dict[str, str] | None = None) -> bool:
    return family is not None and (start or START)[family] <= month <= end


def swapped(day: str) -> str | None:
    d = date.fromisoformat(day)
    try:
        other = date(d.year, d.day, d.month)
    except ValueError:
        return None
    return other.isoformat() if other != d else None


def review(sheet, source, s_pair, b_pair, end, start=None) -> tuple[list[tuple[str, dict | None, dict | None, str]], dict[str, int]]:
    """Rows of can_xem.csv as (group, sheet row, source row, note), plus duplicate-group counts.

    `start` (family -> first month) overrides START when fewer sources are given (the hourly check on hao has no booking 2025).
    A source trip nobody paired gets `suggest_tab`/`suggest_from` (the book its owner pairs most, and that book's first month)."""
    out: list[tuple[str, dict | None, dict | None, str]] = []
    by_cont = source_index(source)[0]

    def closest(js, day, limit):
        best = min(((days(day, source[j]["date"]), j) for j in js), default=None)
        return best[1] if best and best[0] <= limit else None

    def where(j):
        s = sheet[b_pair[j]]
        return f"chuyến nguồn {source[j]['date']} đã ghép {s['tab']} dòng {s['row']}"

    def near_block(s):
        """Free trip of the row's container closest to its month block (within PAIR_DAYS of the block's edges), or None."""
        first = date.fromisoformat(s["month"] + "-01")
        last = (first + timedelta(days=32)).replace(day=1) - timedelta(days=1)
        best = None
        for j in by_cont.get(s["cont"], ()):
            if j in b_pair or j in used_near:
                continue
            when = date.fromisoformat(source[j]["date"])
            gap = max((first - when).days, (when - last).days, 0)
            if gap <= PAIR_DAYS and (best is None or gap < best[0]):
                best = (gap, j)
        return best[1] if best else None

    index = {id(s): i for i, s in enumerate(sheet)}
    groups = defaultdict(list)
    for s in sheet:
        if s["date"] and ISO.fullmatch(s["cont"]):
            groups[(s["cont"], s["date"])].append(s)
    in_dup, done, used_near, counts = set(), set(), set(), Counter()
    for (cont, day), group in groups.items():
        if sum(1 for s in group if s["amount"]) < 2:
            continue
        # A row typed with a date outside its month block, while a free trip of the container falls in that block: the date is the
        # typo (the row is that trip), not a second charge. Seen 16/11/2026: April block rows dated in May next to the May rows.
        for s in group:
            if s["amount"] and index[id(s)] not in s_pair and day[:7] != s["month"] and (j := near_block(s)) is not None:
                used_near.add(j)
                done.add(id(s))
                out.append(("LECH_NGAY", s, source[j], f"ghi nhầm ngày? khối tháng {s['month']}, chuyến nguồn {source[j]['date']}"))
        rows = [s for s in group if id(s) not in done]
        if sum(1 for s in rows if s["amount"]) > 1:
            near = sum(1 for j in by_cont.get(cont, ()) if days(day, source[j]["date"]) <= PAIR_DAYS)
            counts["nhom_trung"] += 1
            counts["nhom_trung_nguon_mot_chuyen"] += near == 1
            for s in rows:
                in_dup.add(id(s))
                out.append(("TRUNG", s, None, f"{len(rows)} dòng cùng container + ngày; nguồn có {near} chuyến ±3 ngày"))
    paired_js = defaultdict(list)
    for j in b_pair:
        paired_js[source[j]["cont"]].append(j)
    loose = Counter(s["cont"] for i, s in enumerate(sheet) if i not in s_pair and s["amount"] and id(s) not in done)
    for i, s in enumerate(sheet):
        if i in s_pair or id(s) in done:
            continue
        # A free source trip within 31 days explains the row better (mistyped date) than a swapped duplicate.
        free = closest([j for j in by_cont.get(s["cont"], ()) if j not in b_pair and j not in used_near], s["date"], NEAR_DAYS) if s["date"] else None
        if s["date"] and s["amount"] and id(s) not in in_dup:
            hit = closest(paired_js[s["cont"]], s["date"], PAIR_DAYS)
            code = "TRUNG_GAN"
            if hit is None:
                other = swapped(s["date"]) if free is None else None
                hit = closest(paired_js[s["cont"]], other, PAIR_DAYS) if other else None
                code = "TRUNG_DAO_NGAY"
            if hit is not None:
                # The row that took the trip (±3 days) is a 0đ copy and no other unpaired row of the container carries money: this
                # row is the one charging the trip, only its date is off.
                copy = code == "TRUNG_GAN" and not sheet[b_pair[hit]]["amount"] and loose[s["cont"]] == 1
                out.append(("LECH_NGAY", s, source[hit], f"{where(hit)} (0đ); dòng này mang tiền") if copy else (code, s, source[hit], where(hit)))
                continue
        if not in_window(family_of(s["mode"]), s["month"], end, start):
            continue
        if not trip_like(s["cont"]):
            out.append(("KHONG_PHAI_CONT", s, None, "ô container không phải số container hay biển số"))
        elif s["cont"] not in by_cont:
            out.append(("KHONG_NGUON", s, None, ""))
        elif free is not None:
            used_near.add(free)
            out.append(("LECH_NGAY", s, source[free], f"chưa ghép: lệch {days(s['date'], source[free]['date'])} ngày"))
    tab_owner, owner_tab, first = defaultdict(Counter), defaultdict(Counter), {}
    for s in sheet:
        first[s["tab"]] = min(first.get(s["tab"], "9999-99"), s["month"])
    for i, j in s_pair.items():
        tab_owner[sheet[i]["tab"]][owner_key(source[j]["owner"])] += 1
        owner_tab[owner_key(source[j]["owner"])][sheet[i]["tab"]] += 1
    for i, j in s_pair.items():
        s, b = sheet[i], source[j]
        if not s["date"]:
            later = " (sổ ghi ở khối tháng sau)" if s["month"] != b["date"][:7] else ""
            out.append(("NGAY_TU_NGUON", s, b, f"ngày theo nguồn {b['date']}{later}"))
        elif s["date"] != b["date"]:
            out.append(("LECH_NGAY", s, b, f"lệch {days(s['date'], b['date'])} ngày"))
        # The owner matches the book when it matches the book's main owner, or is written in the tab name itself: a tab may carry
        # trips of two booking owners (seen 16/11/2026: a tab named after its customer, mostly carrying another owner's trips).
        top, key = tab_owner[s["tab"]].most_common(1)[0][0], owner_key(b["owner"])
        if key and top and not same_owner(key, top) and not owner_in_tab(key, s["tab"]):
            out.append(("KHAC_KHACH", s, b, "chủ hàng nguồn khác khách của sổ"))
        price = price_vnd(b["price"]) if b["family"] == "BIEN" else None
        if price is not None and s["amount"] and price != s["amount"]:
            out.append(("GIA_KHAC", s, b, f"nguồn ghi {b['price']}"))
    for j, b in enumerate(source):
        month = b["date"][:7]
        if j in b_pair or j in used_near or not in_window(b["family"], month, end, start):
            continue
        tabs = owner_tab.get(owner_key(b["owner"]))
        main_tab = tabs.most_common(1)[0][0] if tabs else None
        b["suggest_tab"], b["suggest_from"] = main_tab, first[main_tab] if main_tab else None
        if month == end:
            group = "THANG_CUOI"
        elif main_tab is None:
            group = "CHU_HANG_CHUA_GHEP"
        else:
            group = "TRUOC_KHI_CO_SO" if month < first[main_tab] else "CHUA_TINH"
        out.append((group, None, b, f"sổ gợi ý {main_tab} (từ {first[main_tab]})" if main_tab else ""))
    return out, dict(counts)


