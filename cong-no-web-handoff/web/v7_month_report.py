"""Báo cáo tháng (BAO-CAO-THANG-01): tháng này có những khách nào, đi bao nhiêu cont, đối chiếu booking, Sheet sổ nợ và sổ web.

Booking và Sheet: file `booking-report.json` do phép kiểm booking ghi mỗi giờ trong lượt đối soát máy (`tools/v7_booking_check.py`),
mỗi chuyến đã có trạng thái theo tháng ngày chuyến. Web: hàm đọc `get_trip_month` (chuyến có container của mọi sổ đang hoạt động, rộng
ra 3 ngày hai đầu tháng). File này ghép chuyến web với dòng Sheet theo tên tab = tên sổ, cùng container, lệch không quá 3 ngày, rồi
đếm theo khách. Chuyến booking Sheet chưa ghi thì tab chỉ là sổ đoán: lấy chuyến web cùng container, lệch không quá 3 ngày ở bất kỳ
sổ nào và xếp dòng vào sổ đó, vì máy đặt chuyến theo mặt hàng hay chủ hàng (BAO-CAO-THANG-02). Chỉ đọc; số tiền là chuỗi VND
nguyên như mọi API, cộng bằng int.

Đã thôi dùng Sheet sổ nợ (WEB-CHINH-01, có file công tắc `debt-sheet-off`): chỉ so booking với sổ web (R2 của
specs/go-ma-theo-sheet-so-no.md, specs/v7-bao-cao-thang.md). File là `booking-report-web.json` do lượt so sổ web với booking ghi mỗi
giờ, `"compare": "web"`: mỗi dòng là một chuyến web (kèm mã sổ) hoặc một chuyến booking web chưa có. Dòng chuyến web ghép lại với
chuyến web lúc mở trang theo chính ngày chuyến web; chuyến web ghi sau lượt so là "chờ lượt so", không đếm là cần xem.

Tiền (BAO-CAO-THANG-03, chỉ báo cáo sổ web): mỗi chuyến web kèm tháng nợ, đơn giá, phụ phí, thành tiền như dòng chuyến của Sổ khách
(get_trip_month); mỗi khách kèm Phát sinh tháng của sổ (`charges_vnd`, get_month_customers, cùng số Tổng quan lọc tháng). Trang
cộng tiền các cont rồi đối chiếu với Phát sinh; đã thu, còn nợ để ở Tổng quan. `get_trip_month` tìm theo ngày chuyến nên không trả
chuyến không ghi ngày và chuyến ngày tháng khác, dù tiền của chúng nằm trong Phát sinh: sổ nào còn chênh thì đọc sổ đó (`get_ledger`)
và gửi các chuyến ấy ở `khac_ngay` (BAO-CAO-THANG-04), để trang không gọi tiền nguyên chuyến là "VAT, phí lẻ, khoản khác".
"""

from __future__ import annotations

import json
import os
import re
from collections import Counter, defaultdict
from collections.abc import Iterable
from datetime import date, datetime
from pathlib import Path
from typing import Any

import v7_booking_view
import v7_machine
import v7_normalize as normalize
from v7_api_validate import bad
from v7_book_match import debt_sheet_off

MONTH = re.compile(r"[0-9]{4}-(0[1-9]|1[0-2])")
PAIR_DAYS = 3   # cùng luật ghép của NGUON-CHUYEN-01 (1)
SHEET_TRIP = ("khop", "lech_ngay", "khong_booking", "ngoai")   # dòng Sheet là một chuyến có ngày
BOOKING_TRIP = ("khop", "lech_ngay", "thieu")
# Chuyến booking có thể "web chưa có". Báo cáo sổ web: dòng lệch ngày vốn là một chuyến web (chỉ lệch ngày), nên không bao giờ là web
# chưa có, kể cả khi ngày web rơi sang tháng khác và lúc mở trang không lấy lại được chuyến của nó.
WEB_MISSING = ("khop", "thieu")
FAMILY_OF_MODE = {"CANG": "BIEN", "BO": "BO"}
# Thứ tự lấy chuyến web lúc mở trang. Báo cáo Sheet: dòng có ngày trước, dòng không ngày sau, bản chép 0đ cuối. Báo cáo sổ web: dòng
# vốn là chuyến web lấy lại đúng chuyến của nó trước; chuyến booking web chưa có (`thieu`) chỉ lấy phần còn lại (chuyến ghi sau lượt so).
SHEET_ORDER = (("khop", "lech_ngay", "khong_booking", "ngoai", "thieu"), ("khong_ngay",), ("chep",))
WEB_ORDER = (("khop", "lech_ngay", "khong_booking", "ngoai"), ("khong_ngay",), ("thieu",))
# Chuyến web gắn vào dòng: ngày, nguồn và (BAO-CAO-THANG-03) trạng thái, tháng nợ, giá. DB chưa áp migration giá thì chỉ có hai khóa đầu.
WEB_FIELDS = ("date", "source", "status", "debt_month", "unit_price_vnd", "other_fee_vnd", "amount_vnd")


def _web(trip: dict[str, Any]) -> dict[str, Any]:
    return {key: trip[key] for key in WEB_FIELDS if key in trip}


def path() -> Path:
    """File báo cáo của lượt máy: đã thôi dùng Sheet sổ nợ thì báo cáo sổ web ↔ booking, chưa thôi thì Sheet ↔ booking như cũ."""
    if debt_sheet_off() is not None:
        return Path(os.getenv("WEBDEBIT_BOOKING_REPORT_WEB_PATH") or v7_machine.base_dir() / "booking-report-web.json")
    return Path(os.getenv("WEBDEBIT_BOOKING_REPORT_PATH") or v7_machine.base_dir() / "booking-report.json")


def container_key(raw: Any) -> str:
    """Như `v7_trip_source_match.container_key` (web không được nhập tools/, ARCH-02)."""
    return normalize.container_code(raw) or re.sub(r"[^A-Z0-9]", "", str(raw or "").upper())


def book_family(book: dict[str, Any]) -> str | None:
    """Biển hay bộ của một sổ như lượt so booking (`v7_booking_check.web_rows`, web không được nhập tools/, ARCH-02): ô cảng/bộ của sổ,
    sổ không ghi ô đó thì theo tên ("… ĐƯỜNG BỘ", "… BỘ"; còn lại là biển). None: bán cước, hàng nhập, không thuộc biển hay bộ."""
    if book.get("transport_mode") in FAMILY_OF_MODE:
        return FAMILY_OF_MODE[book["transport_mode"]]
    name = normalize.normalized(str(book.get("name") or ""))
    if "DUONG BO" in name or name.endswith(" BO"):
        return "BO"
    return None if name.startswith(("BAN CUOC", "HANG NHAP")) or "NHAP TRA VE" in name else "BIEN"


def name_key(name: Any) -> str:
    """Như trang Máy chạy (may-chay-booking.js): bỏ khoảng trắng thừa, giữ hoa thường và dấu."""
    return " ".join(str(name or "").split())


def parse_month(query: str, now: datetime) -> str:
    current = now.astimezone(v7_machine.VN).date().isoformat()[:7]
    if not query:
        return current
    fields = dict(part.split("=", 1) if "=" in part else (part, "") for part in query.split("&"))
    month = fields.get("month", "")
    if set(fields) != {"month"} or not MONTH.fullmatch(month) or month > current:
        bad("INVALID_MONTH", "Tháng phải có dạng YYYY-MM và không sau tháng hiện tại.")
    return month


def read_report() -> dict[str, Any] | None:
    try:
        data = json.loads(path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) and isinstance(data.get("months"), dict) else None


def report_state(report: dict[str, Any] | None, now: datetime) -> str:
    if report is None:
        return "none"
    try:
        checked = datetime.fromisoformat(str(report.get("checked_at")))
    except ValueError:
        return "none"
    if checked.tzinfo is None:
        return "none"
    return "stale" if checked < v7_booking_view.previous_slot(v7_booking_view.last_slot(now)) else "ok"


def _gap(a: str, b: str) -> int:
    return abs((date.fromisoformat(a) - date.fromisoformat(b)).days)


def _row_day(row: dict[str, Any]) -> str | None:
    return (row.get("booking") or {}).get("date") or row.get("date")


def build(month: str, report: dict[str, Any] | None, web: dict[str, Any], now: datetime) -> dict[str, Any]:
    state = report_state(report, now)
    covered = report is not None and str(report.get("start", "9999")) <= month <= str(report.get("end", ""))
    web_mode = report is not None and report.get("compare") == "web"   # báo cáo sổ web ↔ booking (đã thôi Sheet sổ nợ)
    rows = [dict(row) for row in (report or {}).get("months", {}).get(month, [])] if covered else []
    books = {book["id"]: book for book in web.get("books", [])}
    by_name: dict[str, Any] = {}
    for book in books.values():
        key = name_key(book["name"])
        by_name[key] = None if key in by_name else book["id"]   # hai sổ trùng tên thì không ghép
    trips = defaultdict(list)   # (book, container) -> chuyến web chưa ghép
    for trip in web.get("trips", []):
        if trip.get("date"):
            trips[(trip["customer_id"], container_key(trip["container"]))].append(trip)

    by_cont = defaultdict(list)   # container -> các sổ có chuyến web chưa ghép, cho dòng booking Sheet chưa ghi
    for book, cont in trips:
        by_cont[cont].append(book)

    def near(pool: list[dict[str, Any]], day: str | None) -> list[dict[str, Any]]:
        return [t for t in pool if (_gap(t["date"], day) <= PAIR_DAYS if day else t["date"][:7] == month)]

    def day_of(row: dict[str, Any]) -> str | None:
        """Dòng vốn là chuyến web (báo cáo sổ web) lấy lại chuyến theo chính ngày của nó, kể cả khi lệch ngày với booking."""
        return row.get("date") if web_mode and row["status"] != "thieu" else _row_day(row)

    def take(book: int | None, row: dict[str, Any]) -> dict[str, Any] | None:
        pool, day = trips.get((book, row["cont"])), day_of(row)
        found = near(pool or [], day)
        if not found:
            return None
        best = min(found, key=lambda t: (_gap(t["date"], day) if day else 0, t["date"]))
        pool.remove(best)
        return _web(best)

    def take_any(row: dict[str, Any]) -> int | None:
        """Sổ có chuyến web gần ngày booking nhất (cùng khoảng cách thì sổ id nhỏ trước, để kết quả không đổi theo thứ tự)."""
        day = _row_day(row)
        found = [(t, book) for book in by_cont.get(row["cont"], ()) for t in near(trips[(book, row["cont"])], day)]
        if not day or not found:
            return None
        best, book = min(found, key=lambda pair: (_gap(pair[0]["date"], day), pair[1], pair[0]["date"]))
        trips[(book, row["cont"])].remove(best)
        row["web"] = _web(best)
        return book

    for row in rows:
        own = row.get("customer_id")   # báo cáo sổ web: dòng chuyến web mang sẵn mã sổ
        row["book_id"] = own if own is not None else (by_name.get(name_key(row["tab"])) if row.get("tab") else None)
    # Dòng có ngày lấy chuyến web trước; dòng Sheet không ngày (ghép theo tháng) sau, để không giành chuyến của dòng có ngày cùng
    # container (đo 16/11/2026: dòng không ngày ở khối cũ lấy mất chuyến web của dòng đã tính ở khối sau); bản chép 0đ lấy phần còn lại.
    for status_group in WEB_ORDER if web_mode else SHEET_ORDER:
        for row in rows:
            if row["status"] in status_group:
                row["web"] = take(row["book_id"], row)
    # Sau cùng, chuyến booking Sheet chưa ghi mà sổ đoán không có: lấy chuyến web ở sổ khác và xếp dòng vào sổ đó (máy đã chọn sổ).
    for row in rows:
        if row["status"] == "thieu" and not row.get("web") and (book := take_any(row)) is not None:
            row["guess_tab"], row["book_id"], row["tab"] = row.get("tab"), book, (books.get(book) or {}).get("name")
    for (book, cont), pool in trips.items():
        for trip in pool:
            if trip["date"][:7] == month:
                info = books.get(book) or {}
                rows.append({"tab": info.get("name"), "book_id": book, "row": None, "block": None, "cont": cont,
                             # BC-01 (audit 17/12/2026): chuyến ghi sau lượt so của sổ không ghi cảng/bộ từng không có loại, nên ô
                             # Tổng của bảng đầu trang lớn hơn Biển cộng Bộ. Xếp loại như lượt so sẽ xếp.
                             "family": book_family(info), "amount_vnd": None, "date": None,
                             "status": "chi_web", "web": _web(trip)})

    # Dòng khớp của báo cáo sổ web vốn là một chuyến web. Chuyến đó không ghi ngày (dòng sổ gốc) thì `get_trip_month` không trả, nên
    # ở trên không lấy lại được: vẫn là web đã có, không phải web chưa có. Không gắn `web` vì không có ngày và tiền để gắn.
    for row in rows:
        if web_mode and row["status"] == "khop" and not row.get("date"):
            row["web_khong_ngay"] = True

    # BC-01 (audit 17/12/2026): chuyến booking chưa tới ngày thì máy tự ghi khi tới ngày (lý do `FUTURE`), không phải việc của người.
    today = now.astimezone(v7_machine.VN).date().isoformat()
    for row in rows:
        if web_mode and web_missing(row, web_mode) and (_row_day(row) or "") > today:
            row["cho_ngay"] = True

    groups: dict[str, dict[str, Any]] = {}
    for row in rows:
        key = name_key(row["tab"]) if row.get("tab") else f"? {(row.get('booking') or {}).get('owner') or ''}".strip()
        group = groups.setdefault(key, {"name": row.get("tab"), "owner": None if row.get("tab") else (row.get("booking") or {}).get("owner"),
                                        "book_id": row.get("book_id"), "rows": []})
        group["rows"].append(row)
    customers = []
    for group in groups.values():
        info = books.get(group["book_id"]) or {}
        counts = summary(group["rows"], covered, month, web_mode)
        families = sorted({row["family"] for row in group["rows"] if row["family"]}) or (
            [FAMILY_OF_MODE[info["transport_mode"]]] if info.get("transport_mode") in FAMILY_OF_MODE else [])
        group["rows"].sort(key=lambda row: (_row_day(row) or (row.get("web") or {}).get("date") or "9999", row["cont"]))
        customers.append({**group, **counts, "commodity": info.get("commodity"), "families": families})
    customers.sort(key=lambda item: (-item["issues"], -(item["booking"] or 0), -item["web"], name_key(item["name"] or item["owner"])))
    totals = {family: summary([row for row in rows if row["family"] == family], covered, month, web_mode) for family in ("BIEN", "BO")}
    totals["ALL"] = summary(rows, covered, month, web_mode)
    return {"month": month, "state": state if covered else ("none" if report is None else "outside"),
            **({"compare": "web"} if web_mode else {}),
            "checked_at": (report or {}).get("checked_at"), "now": now.isoformat(timespec="seconds"),
            "start": (report or {}).get("start"), "end": (report or {}).get("end"),
            "current": month == today[:7],
            "before_book": (report or {}).get("before_book", {}).get(month, 0) if covered else 0,
            "totals": totals, "customers": customers}


def web_missing(row: dict[str, Any], web: bool) -> bool:
    """Chuyến booking mà web chưa có (bảng tổng và danh sách lý do dùng chung): không chuyến web nào ghép, kể cả chuyến không ngày."""
    return row["status"] in (WEB_MISSING if web else BOOKING_TRIP) and not row.get("web") and not row.get("web_khong_ngay")


def summary(rows: list[dict[str, Any]], covered: bool, month: str, web: bool = False) -> dict[str, Any]:
    """Booking và Sheet đếm chuyến (bản chép 0đ và dòng không ngày không là chuyến); Web đếm chuyến web có ngày trong tháng, cộng
    chuyến web không ghi ngày mà khớp chuyến booking của tháng (`web_khong_ngay`).

    Báo cáo sổ web (`web`): không có số Sheet; cần xem là chuyến booking web chưa có, chuyến web booking không có, lệch ngày, không
    ngày. Chuyến web ghi sau lượt so (`chi_web`) chỉ chờ lượt so sau, chuyến booking chưa tới ngày (`cho_ngay`, vẫn nằm trong
    `web_chua`) máy tự ghi khi tới ngày: không phải việc cần xem."""
    def count(*statuses: str) -> int:
        return sum(1 for row in rows if row["status"] in statuses)

    out = {
        "booking": count(*BOOKING_TRIP) if covered else None,
        "sheet": count(*SHEET_TRIP) if covered and not web else None,
        "web": sum(1 for row in rows if row.get("web_khong_ngay") or (row.get("web") and row["web"]["date"][:7] == month)),
        "thieu": count("thieu"), "khong_booking": count("khong_booking"), "lech_ngay": count("lech_ngay"),
        "khong_ngay": count("khong_ngay"), "chep": count("chep"), "ngoai": count("ngoai"), "chi_web": count("chi_web"),
        "web_thieu": sum(1 for row in rows if row["status"] in SHEET_TRIP and not row.get("web")),
        # Chuyến booking không có chuyến web nào ghép (BAO-CAO-THANG-02); `thieu_web` là phần Sheet cũng chưa ghi, chưa nằm ở `web_thieu`.
        "web_chua": sum(1 for row in rows if web_missing(row, web)),
        "cho_ngay": sum(1 for row in rows if row.get("cho_ngay")),
        "thieu_web": sum(1 for row in rows if row["status"] == "thieu" and not row.get("web")),
        "amount_vnd": str(sum(int(row["amount_vnd"]) for row in rows
                              if row["status"] in (*SHEET_TRIP, "khong_ngay") and row.get("amount_vnd"))),
    }
    issues = ("web_chua", "khong_booking", "lech_ngay", "khong_ngay") if web else (
        "thieu", "khong_booking", "lech_ngay", "khong_ngay", "chi_web", "web_thieu")
    out["issues"] = sum(out[key] for key in issues) - out["cho_ngay"]
    return out


def add_charges(body: dict[str, Any], books: set[Any], month_customers: Any) -> None:
    """Phát sinh tháng của từng khách (BAO-CAO-THANG-03). Sổ đang hoạt động mà get_month_customers không trả (tháng không phát sinh,
    không thu, không nợ) là "0"; chủ hàng chưa có sổ web là None (trang hiện "—", không như 0)."""
    rows = month_customers.get("customers", []) if isinstance(month_customers, dict) else []
    charges = {item["customer_id"]: item["charges_vnd"] for item in rows}
    for item in body["customers"]:
        book = item.get("book_id")
        item["charges_vnd"] = charges.get(book, "0") if book in books else None


def other_day_trips(ledger: dict[str, Any], month: str, undated: Iterable[str] = ()) -> list[dict[str, Any]]:
    """Chuyến tính vào nợ `month` mà `get_trip_month` không trả cho tháng đó: không ghi ngày, ngày tháng khác, hoặc không ghi số cont.
    Tiền như `get_trip_month`: dòng sổ gốc đơn giá trống và tính 0 là chưa có giá (None). Dòng chỉ có phí (không cont, không đơn giá)
    là phí lẻ, không phải chuyến. Chuyến chưa có tiền chỉ trả khi không ghi ngày, để khớp dòng booking đang hiện; còn lại đã hiện ở
    tháng của ngày chuyến. `undated`: container của các dòng booking tháng này đã khớp chuyến không ghi ngày; chuyến đó tính vào nợ
    tháng khác thì cũng trả (tháng nợ gần nhất) để dòng có giá, trang không cộng vì khác tháng nợ."""
    trips = [(trip, trip.get("month"), trip.get("amount_vnd")) for trip in ledger.get("trips", []) if trip.get("status") != "rejected"]
    for row in ledger.get("legacy_rows", []):
        if row.get("kind") == "trip" and (old := row.get("current")):
            unpriced = old.get("unit_price_vnd") is None and int(old.get("counted_vnd") or 0) == 0
            trips.append((old, row.get("month"), None if unpriced else old.get("counted_vnd")))
    out, elsewhere = [], []
    for trip, debt_month, amount in trips:
        day, raw = trip.get("event_date"), str(trip.get("container") or "").strip()
        if (raw and str(day or "")[:7] == month) or (not raw and trip.get("unit_price_vnd") is None) or (not int(amount or 0) and (day or not raw)):
            continue
        item = {"cont": container_key(raw), "date": day, "status": trip.get("status"), "debt_month": debt_month,
                "unit_price_vnd": trip.get("unit_price_vnd"), "other_fee_vnd": trip.get("other_fee_vnd"), "amount_vnd": amount}
        if str(debt_month or "")[:7] == month:
            out.append(item)
        elif debt_month and not day:
            elsewhere.append(item)
    here = Counter(item["cont"] for item in out if not item["date"])
    for cont in undated:
        if here[cont]:
            here[cont] -= 1
        elif found := [item for item in elsewhere if item["cont"] == cont]:
            near = min(found, key=lambda item: (_gap(item["debt_month"], f"{month}-01"), item["debt_month"]))
            elsewhere.remove(near)
            out.append(near)
    return sorted(out, key=lambda trip: (trip["date"] or "9999", trip["cont"]))


def add_other_days(body: dict[str, Any], books: set[Any], read_ledger) -> None:
    """Gắn `khac_ngay` cho khách có Phát sinh khác tổng tiền các dòng, hoặc có dòng khớp booking mà web không ghi ngày. Khách đã khớp
    thì không đọc sổ."""
    month = body["month"]
    for item in body["customers"]:
        if item.get("book_id") not in books:
            continue
        webs = [row["web"] for row in item["rows"] if row.get("web")]
        counted = sum(int(web.get("amount_vnd") or 0) for web in webs
                      if web["date"][:7] == month and str(web.get("debt_month") or month)[:7] == month)
        undated = [row["cont"] for row in item["rows"] if row.get("web_khong_ngay")]
        if undated or int(item.get("charges_vnd") or 0) != counted:
            item["khac_ngay"] = other_day_trips(read_ledger(item["book_id"]), month, undated)


def handle_get(query: str, runner, reads, actor: str, now: datetime | None = None) -> dict[str, Any]:
    now = now or datetime.now(v7_machine.VN)
    month = parse_month(query, now)
    web = reads.run(runner, "get_trip_month", {"month": f"{month}-01"}, actor)
    web = web if isinstance(web, dict) else {}
    body = build(month, read_report(), web, now)
    if debt_sheet_off() is not None:   # chưa có báo cáo sổ web (lượt đầu chưa chạy): trang vẫn nói đúng là so booking với sổ web
        body["compare"] = "web"
    if body.get("compare") == "web":
        books = {book["id"] for book in web.get("books", [])}
        add_charges(body, books, reads.run(runner, "get_month_customers", {"month": f"{month}-01"}, actor))
        add_other_days(body, books, lambda book: reads.run(runner, "get_ledger", {"customer_id": book}, actor))
    return body
