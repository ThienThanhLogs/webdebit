"""Chân câu trả lời và nút mở trang, dựng từ các kết quả công cụ mà bản nháp trích (ZALO-BOT-01 Phần 4). Model không viết các
dòng này và không gõ link.

Audit bot 18/12/2026:
- BOT-18: một sổ trích nhiều kết quả (số hiện tại, vài tháng) hiện nhiều dòng "Sổ:" lặp tên và mã. Giờ mỗi sổ một dòng, các kỳ
  nối bằng "; "; các kỳ của một trang không có sổ cũng chung một dòng "Kỳ:".
- BOT-16: câu cộng 7 ngày của Bảng thu trích 7 kết quả, dòng "Mở:" lấy link của kết quả đầu nên chỉ mở ngày đầu. Các link chỉ
  khác nhau ở `ngay=` gộp thành link không có ngày (mở cả tháng); chỉ một ngày thì vẫn mở đúng ngày.
- BOT-17: cộng hai sổ mà chỉ có một nút "Mở trang". Câu trích từ hai chỗ mở trở lên thì trang Hỏi đáp có nút cho từng chỗ
  (`opens`, tối đa 3 như `mo_dung_cho`), mỗi sổ hay trang một nút trước rồi mới tới tháng thứ hai của cùng sổ. Model tự đặt nút
  (`mo_dung_cho`) thì giữ nút của model.
"""

from __future__ import annotations

import datetime as dt
import re
from zoneinfo import ZoneInfo

from . import mo_cho, verify

VN = ZoneInfo("Asia/Ho_Chi_Minh")
DAY_PARAM = re.compile(r"([?&])ngay=(\d{4}-\d{2}-\d{2})(&|$)")
Place = tuple[str, list[dict]]   # (link, các kết quả được trích mở ở link đó)


def _clock(iso: object) -> str:
    try:
        at = dt.datetime.fromisoformat(str(iso))
    except ValueError:
        return str(iso)
    return at.astimezone(VN).strftime("%H:%M %d/%m")


def period(result: dict) -> str | None:
    """Kỳ của số trong một kết quả công cụ: tháng, ngày, khoảng ngày hay năm; None nếu kết quả không ghi kỳ."""
    if result.get("den_thang_no") and result.get("ngay_chot"):
        return f"kỳ nợ đến {result['den_thang_no']}, chốt ngày {result['ngay_chot']}"
    day = result.get("ngay")
    if isinstance(day, dict):
        day = day.get("date")
    if isinstance(result.get("thang"), str) and verify.format_date(result["thang"]):
        return f"tháng {verify.format_date(result['thang'])}"
    if isinstance(day, str) and verify.format_date(day):
        return f"ngày {verify.format_date(day)}"
    start, end = verify.format_date(result.get("tu_ngay")), verify.format_date(result.get("den_ngay"))
    if start and end:
        return f"{start}–{end}"
    if isinstance(result.get("nam"), (str, int)) and str(result["nam"]).isdigit():
        return f"năm {result['nam']}"
    return None


def cited(results: list[dict], draft: str) -> list[dict]:
    used = sorted({int(match.group(1)) for match in verify.PLACEHOLDER.finditer(draft)})
    return [results[i - 1] for i in used if 1 <= i <= len(results)]


def _picked(results: list[dict], draft: str) -> list[dict]:
    return [result for result in cited(results, draft) if isinstance(result, dict) and result.get("trang")]


def without_day(link: str) -> str:
    """Link bỏ tham số `ngay=YYYY-MM-DD`: trang mở cả tháng (Bảng thu) hay không lọc ngày (Lịch sử ghi sổ)."""
    return DAY_PARAM.sub(lambda match: match.group(1) if match.group(3) else "", link)


def places(picked: list[dict]) -> list[Place]:
    """Các chỗ mở của câu trả lời theo thứ tự trích. Link chỉ khác nhau ở ngày thành một chỗ không có ngày; mỗi sổ hay trang một
    chỗ trước, chỗ thứ hai của cùng sổ (tháng khác) xếp sau."""
    groups: dict[str, list[dict]] = {}
    for result in picked:
        link = result.get("link")
        if isinstance(link, str) and link:
            groups.setdefault(without_day(link), []).append(result)
    first: list[Place] = []
    later: list[Place] = []
    owners: set[tuple[str, object]] = set()
    for bare, found in groups.items():
        exact = {result["link"] for result in found}
        owner = (bare.split("?")[0], found[0].get("khach_id"))
        (later if owner in owners else first).append((exact.pop() if len(exact) == 1 else bare, found))
        owners.add(owner)
    return first + later


def _label(link: str, found: list[dict]) -> str:
    head = found[0]
    name = f"Sổ {head.get('ten') or 'mã ' + str(head['khach_id'])}" if isinstance(head.get("khach_id"), int) else str(head["trang"])
    day = DAY_PARAM.search(link)
    months = {result.get("thang") for result in found}
    month = verify.format_date(months.pop()) if len(months) == 1 else None
    when = f"ngày {verify.format_date(day.group(2))}" if day else (f"tháng {month}" if month else None)
    return (name + (f" · {when}" if when else ""))[:mo_cho.MAX_LABEL]


def footer(results: list[dict], draft: str) -> str:
    """Dòng sổ (tên, mã, các kỳ), kỳ của trang không có sổ, nguồn, giờ dữ liệu và link, chỉ từ các kết quả được trích. Không trích
    kết quả nào thì không có dòng nào (câu trả lời không có số thì không trông như đã kiểm). Không còn dòng "khớp Sheet": máy
    thôi đối chiếu với Sheet sổ nợ từ 1/12/2026 (WEB-CHINH-01)."""
    picked = _picked(results, draft)
    if not picked:
        return ""
    names: dict[int, str] = {}
    books: dict[int, list[str]] = {}
    pages: dict[str, list[str]] = {}
    for result in picked:
        when = period(result)
        book = result.get("khach_id")
        if isinstance(book, int):
            names[book] = names.get(book) or result.get("ten") or ""
            books.setdefault(book, []).append(when or "số hiện tại")
        elif when:
            pages.setdefault(result["trang"], []).append(when)
    lines = [f"Sổ: {names[book] or 'chưa rõ tên'} (mã {book}) · {'; '.join(dict.fromkeys(whens))}" for book, whens in books.items()]
    lines += [f"Kỳ: {'; '.join(dict.fromkeys(whens))} ({page})" for page, whens in pages.items()]
    lines.append(f"Nguồn: {', '.join(dict.fromkeys(result['trang'] for result in picked))} · dữ liệu lúc {_clock(picked[0].get('du_lieu_luc'))}")
    found = places(picked)
    return "\n".join([*lines, *([f"Mở: {found[0][0]}"] if found else [])])


def opens(results: list[dict], draft: str) -> list[dict]:
    """Nút mở cho từng chỗ được trích khi câu trả lời trích từ hai chỗ trở lên, khuôn `{"nhan", "link"}` như `mo_cho`. Chỉ link
    trong web (trang Hỏi đáp); kênh mang link đủ địa chỉ thì không có nút."""
    found = [(link, group) for link, group in places(_picked(results, draft)) if len(link) <= 500 and mo_cho.LINK.fullmatch(link)]
    if len(found) < 2:
        return []
    return [{"nhan": _label(link, group), "link": link} for link, group in found[:mo_cho.MAX_PLACES]]
