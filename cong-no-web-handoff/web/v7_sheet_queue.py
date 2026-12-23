"""Read-only projection of Sheet trips; every row stays outside ledger balance."""

from __future__ import annotations

import datetime as dt
import functools
import json
import os
import re
import unicodedata
from collections import Counter
from decimal import Decimal
from pathlib import Path
from typing import Any

import v7_normalize as normalize
from v7_booking_name_match import Matcher
from v7_booking_name_split import Routes

# Rows before this year sit in the opening balance; later years stay in scope with no upper bound.
QUEUE_FIRST_YEAR = 2026
# Ghi chú của chuyến biển máy (hay nút Duyệt) lấy từ CONT_NGUON; chuyến bộ ghi v7_road_queue.NOTE.
SYNC_NOTE = "Chuyến đồng bộ"
# BOOKING-GACH-01: dòng bị gạch ngang trên file booking là chuyến đã hủy (tools/booking_file_source.py đặt trạng thái này).
CANCELLED = "CANCELLED"
# Cột "Mặt hàng" của booking sheet ghi thế này thì không dùng để chọn sổ (đo trên hao 1/11/2026).
UNKNOWN_COMMODITY = {"KHÁC", "(CHƯA GHI)"}
# DU-CHUYEN-01: từ tháng này booking tự quyết container dùng lại là chuyến mới (như v7_inbox.AUTO_LOCKED_TRIPS_FROM); tháng cũ chủ sổ xem.
BOOKING_COUNT_FROM = "2026-10"
# BOOKING-GACH-01: máy chỉ tự xóa chuyến bị gạch ngang từ tháng này (như v7_inbox.AUTO_LOCKED_TRIPS_FROM); tháng cũ người chọn.
CANCELLED_DELETE_FROM = "2026-10"
# GIA-BOOKING-01: một phần của ô "Giá + phí (gốc)", tính bằng triệu đồng; phẩy hay chấm là dấu thập phân, tối đa sáu số lẻ (tới
# từng đồng). Cùng cách đọc với `price_vnd` của tools/v7_trip_source_match.py (web không import tools/, ARCH-02).
_BOOKING_PART = re.compile(r"(\d+(?:[.,]\d{1,6})?)(?:TR|TRIEU|TRIỆU|M)?")
# Gợi ý chỉ là số khi đơn giá trong 1 triệu – 1 tỷ đ (khoảng hỏi lại của GIA-DON-VI-01) và phụ phí không quá 1 tỷ đ.
BOOKING_UNIT_RANGE = (1_000_000, 1_000_000_000)


def booking_price_vnd(text: Any) -> tuple[int, int | None] | None:
    """Chữ giá booking → (đơn giá, phụ phí) VND nguyên. GIA-BOOKING-01.

    Đơn giá là phần đầu, phụ phí là tổng các phần sau dấu "+" ("38TR+1" → 38 và 1 triệu; "38TR+1+0,5" → 38 và 1,5 triệu).
    Không có phần sau "+" thì phụ phí là None, không phải 0. Có phần không phải số (chữ, USD, RMB, "HC", ghi chú trong
    ngoặc) hay đơn giá bằng 0 thì cả ô là None: người đọc chữ gốc, máy không đoán.
    """
    values = []
    for part in re.sub(r"\s+", "", unicodedata.normalize("NFC", str(text or ""))).upper().split("+"):
        match = _BOOKING_PART.fullmatch(part)
        if not match:
            return None
        values.append(int(Decimal(match.group(1).replace(",", ".")) * 1_000_000))   # ≤ 6 số lẻ: luôn tròn đồng
    unit, *fees = values
    if unit <= 0:
        return None
    return unit, (sum(fees) if fees else None)


def _name(value: Any) -> str:
    return " ".join(unicodedata.normalize("NFC", str(value or "")).strip().upper().split())


@functools.lru_cache(maxsize=1 << 16, typed=True)
def _container_cached(value: Any) -> str:
    return normalize.container_key(value)


def _container(value: Any) -> str:
    """Khóa container của ô. HIEU-NANG-03: nhớ theo giá trị và kiểu (`typed`: True, 1, 1.0 không lẫn nhau), vì một lần chiếu
    sổ lớn chuẩn hóa cùng vài nghìn ô hàng trăm nghìn lần (đo trên `hao` 1/12/2026). Ô không băm được thì tính thẳng."""
    try:
        return _container_cached(value)
    except TypeError:
        return normalize.container_key(value)


def _existing_text(value: Any) -> Any:
    """Giá trị web gửi xuống SQL để so trước–sau: chữ rỗng là None (K4); giá trị không phải chữ giữ nguyên để nơi nhận từ chối."""
    return normalize.text_or_none(value) if isinstance(value, str) else value


def _web_shipper(old: dict[str, Any]) -> Any:
    """Chủ hàng của dòng web để so với Sheet: dòng sổ gốc không có chủ hàng thì lấy hãng tàu; chữ rỗng là chưa có (K4)."""
    return _existing_text(old.get("shipper")) or (_existing_text(old.get("carrier")) if old["kind"] == "legacy" else None)


def _source_row(value: Any) -> int | None:
    match = re.fullmatch(r"sheet:[0-9a-f]{64}:(\d+)", str(value or ""))
    return int(match.group(1)) if match else None


def _row_year(value: Any) -> int | None:
    text = str(value or "").strip()[:10]
    try:
        return dt.date.fromisoformat(text).year
    except ValueError:
        return None


def read_snapshot(path: str | Path, label: str = "Sheet snapshot") -> dict[str, Any]:
    """One runner snapshot file: rows, a sha256 and a matching row_count. `label` starts every error message."""
    try:
        with open(path, encoding="utf-8") as stream:
            snapshot = json.load(stream)
    except (OSError, ValueError) as exc:
        raise ValueError(f"{label} unavailable") from exc
    if not isinstance(snapshot, dict) or not isinstance(snapshot.get("rows"), list):
        raise ValueError(f"{label} invalid")
    if not isinstance(snapshot.get("sha256"), str) or not re.fullmatch(r"[0-9a-f]{64}", snapshot["sha256"]):
        raise ValueError(f"{label} hash missing")
    if snapshot.get("row_count") != len(snapshot["rows"]):
        raise ValueError(f"{label} row count mismatch")
    return snapshot


def load_snapshot(path: str | Path) -> dict[str, Any]:
    return read_snapshot(path)


def load_baseline(path: str | Path) -> dict[str, Any]:
    try:
        with open(path, encoding="utf-8") as stream:
            baseline = json.load(stream)
    except (OSError, ValueError) as exc:
        raise ValueError("baseline references unavailable") from exc
    if not isinstance(baseline, dict) or type(baseline.get("cutover_id")) is not int:
        raise ValueError("baseline references invalid")
    if not isinstance(baseline.get("refs"), list) or not baseline["refs"] or baseline.get("count") != len(baseline["refs"]):
        raise ValueError("baseline reference count mismatch")
    return baseline


def _pick_book(name: str, commodity: str, names: dict[str, list[dict[str, Any]]],
               owners: dict[str, list[dict[str, Any]]]) -> tuple[dict[str, Any] | None, str]:
    """Sổ cho một dòng booking và `book_match` (specs/v7-hop-ngoai-le-p3b.md, luật chọn sổ).

    Nhóm sổ = sổ có tên sổ `name` cộng sổ có tên khách (`display_name`) `name`. Nhóm nhiều sổ thì chọn theo mặt hàng
    trong các sổ không phải đường bộ (dòng booking chỉ là BIỂN); không chọn được thì giữ sổ trùng tên như trước P3b.
    Dòng rơi vào sổ đường bộ là `ROAD_BOOK`: máy không đưa vào.
    """
    exact = names.get(name, [])
    match = exact[0] if len(exact) == 1 and exact[0].get("status") == "active" else None
    # Tên Sheet có thể nối thẳng tới tên một sổ (bí danh "KHÁCH H HTH1" → sổ "KHÁCH H-SR"): nhóm theo tên khách của sổ đó.
    owner = _name(match.get("display_name")) if match and match.get("display_name") else ""
    family = {c["id"]: c for c in exact + owners.get(name, []) + names.get(owner, []) + owners.get(owner, [])
              if c.get("status") == "active"}
    if len(family) == 1:
        match = next(iter(family.values()))
    elif family and commodity:
        same = [c for c in family.values() if _name(c.get("commodity")) == commodity and c.get("transport_mode") != "BO"]
        if len(same) == 1:
            match = same[0]
    if match is None:
        return None, ""
    if match.get("transport_mode") == "BO":
        return match, "ROAD_BOOK"
    book = _name(match.get("commodity"))
    if not commodity or commodity in UNKNOWN_COMMODITY or not book:
        return match, "COMMODITY_UNKNOWN"
    return match, "COMMODITY_OK" if book == commodity else "COMMODITY_MISMATCH"


def web_aliases(customers: list[dict[str, Any]]) -> dict[str, str]:
    """Tên chủ hàng booking → tên sổ theo bảng tên booking quản lý gán trên web (KHACH-WEB-01).

    Chỉ sổ đang hoạt động, chưa lưu trữ, không ghi là đi bộ: tên gán ở sổ bộ chỉ dẫn chuyến bộ (hàng chờ CONT_BO). Khóa chuẩn hóa như
    `_name` (cùng cách bảng WEB_GHEP_KHACH được đọc), nên tên gán trên web thắng tên cùng chữ ở bảng đó. Tên ở hai sổ (khác mặt hàng,
    TEN-MAT-HANG-01, hay hai sổ ra cùng một khóa) thì bỏ khóa đó ở đây (bảng WEB_GHEP_KHACH, nếu có, lại áp dụng): hàng chờ chọn sổ
    theo mặt hàng qua `v7_booking_name_split.Routes`. Khách lỗi dạng thì bỏ qua.
    """
    aliases: dict[str, str | None] = {}
    for customer in customers:
        if not isinstance(customer, dict) or customer.get("status") != "active" or not isinstance(customer.get("name"), str) \
                or customer.get("transport_mode") == "BO" or customer.get("archived"):
            continue
        for name in customer.get("booking_names") or ():
            key = _name(name) if isinstance(name, str) else ""
            if key:
                aliases[key] = customer["name"] if aliases.get(key, customer["name"]) == customer["name"] else None
    return {key: book for key, book in aliases.items() if book is not None}


def build_queue(snapshot: dict[str, Any], customers: list[dict[str, Any]], baseline: dict[str, Any]) -> dict[str, Any]:
    names: dict[str, list[dict[str, Any]]] = {}
    owners: dict[str, list[dict[str, Any]]] = {}
    for customer in customers:
        if isinstance(customer, dict) and type(customer.get("id")) is int and isinstance(customer.get("name"), str):
            names.setdefault(_name(customer["name"]), []).append(customer)
            if isinstance(customer.get("display_name"), str) and _name(customer["display_name"]) != _name(customer["name"]):
                owners.setdefault(_name(customer["display_name"]), []).append(customer)
    # KHACH-WEB-01: tên booking gán trên web thắng bảng WEB_GHEP_KHACH của file booking khi cùng một tên.
    aliases = {**(snapshot.get("customer_aliases") or {}), **web_aliases(customers)}
    # MAY-NHAN-TEN-01: tên không ứng sổ nào mà chỉ là cách viết khác của tên một sổ đi biển, cùng số, thì nhận vào sổ đó. Tên gán
    # trên web hay trong bảng ghép luôn thắng, vì đã ứng sổ trước bước này. Ghi riêng ở `name_variants` (tên → mã sổ), không thêm
    # trường vào dòng (dấu vân `removed_identity`, xem dưới).
    matcher = Matcher(customers, aliases)
    # TEN-MAT-HANG-01 (B2): dòng có sổ sai mặt hàng hay chưa có sổ thì xét mọi sổ tên dẫn tới, đúng một sổ cùng mặt hàng thì nhận.
    routes = Routes(customers, snapshot.get("customer_aliases"), matcher)
    name_variants: dict[str, int] = {}
    items = []
    # GIA-BOOKING-01: chữ giá booking của dòng READY theo số dòng nguồn. Để ngoài `items`: `removed_identity` băm cả dòng hàng
    # chờ, nên thêm một trường vào dòng là đổi dấu vân mọi chuyến "Giữ" đã chốt (và mỗi lần ô giá trên Sheet đổi).
    booking_prices: dict[Any, str] = {}
    # CONSIGNEE-01: chữ CONSIGNEE của dòng READY theo số dòng nguồn, để ngoài `items` vì cùng lý do với giá booking.
    consignees: dict[Any, str] = {}
    # DEBIT-NOTE-08: tên tàu, ETD, ETA của dòng READY, cũng để ngoài `items`.
    vessels: dict[Any, dict[str, str]] = {}
    # BOOKING-GACH-01: dòng chưa gắn được sổ mà tên có dẫn tới sổ (khách nhiều sổ, ô mặt hàng trống) thì tới những sổ nào, cũng để ngoài.
    row_books: dict[Any, list[int]] = {}
    skipped_out_of_scope = 0
    for source in snapshot["rows"]:
        if not isinstance(source, dict):
            raise ValueError("Sheet row invalid")
        year = _row_year(source.get("event_date") or source.get("source_date"))
        if source.get("status") == "READY" and (year is None or year < QUEUE_FIRST_YEAR):
            # Out of scope by year, but never silently: the API reports the count.
            skipped_out_of_scope += 1
            continue
        item = {key: source.get(key) for key in (
            "source_row", "container", "carrier", "event_date", "origin", "destination",
            "booking", "customer_name", "source_date", "status", "durian_type", "commodity")}
        if "shipper" in source:
            item["shipper"] = source.get("shipper")
        status = source.get("status") or "INVALID"
        reasons: list[str] = []
        owner = _name(aliases.get(_name(source.get("customer_name")), source.get("customer_name")))
        match, book_match = _pick_book(owner, _name(source.get("commodity")), names, owners)
        if match is None and owner and (variant := matcher.variant_book(owner)) is not None:
            match, book_match = _pick_book(_name(variant["name"]), _name(source.get("commodity")), names, owners)
            if match is not None:
                name_variants[owner] = variant["id"]
        commodity = _name(source.get("commodity"))
        if (book_match in ("", "COMMODITY_MISMATCH") and commodity not in UNKNOWN_COMMODITY
                and (split := routes.book_for(source.get("customer_name"), commodity)) is not None):
            match, book_match = split, "COMMODITY_OK"
        item["book_match"] = book_match or None
        if status != "READY":
            review_status = status
            reasons.append(status)
        else:
            if match is None:
                review_status = "NEEDS_CUSTOMER"
                reasons.append("CUSTOMER_MAPPING")
            else:
                review_status = "NEEDS_PRICE"
                reasons.extend(("PRICE_REQUIRED", "NEW_TRIP_REVIEW"))
            # Baseline was reconciled once at cutover. It remains provenance, not
            # a per-row realtime gate; source-row matching below handles changes.
        item.update({"customer_id": match["id"] if match else None,
                     "review_status": review_status, "review_reasons": reasons})
        items.append(item)
        if match is None and (books := routes.books_of(source.get("customer_name"))):
            row_books[source.get("source_row")] = sorted(book["id"] for book in books)
        price_text = str(source.get("booking_price") or "").strip()
        if status == "READY" and price_text:
            booking_prices[source.get("source_row")] = price_text
        consignee = str(source.get("consignee") or "").strip()
        if status == "READY" and consignee:
            consignees[source.get("source_row")] = consignee
        ship = {key: str(source.get(key) or "") for key in ("vessel", "etd", "eta")}
        if status == "READY" and any(ship.values()):
            vessels[source.get("source_row")] = ship
    return {"source": snapshot.get("source"), "snapshot_sha256": snapshot["sha256"],
            "snapshot_created_at": (snapshot.get("runner") or {}).get("created_at"),
            "baseline_cutover_id": baseline["cutover_id"], "items": items,
            "row_count": len(items), "ready_count": 0, "review_count": len(items),
            "skipped_out_of_scope": skipped_out_of_scope, "booking_prices": booking_prices, "consignees": consignees,
            "vessels": vessels,
            "source_drop": snapshot.get("source_drop"), "name_variants": name_variants, "row_books": row_books}


def _same_legacy_trip(ref: dict[str, Any], container: str, date: dt.date) -> bool:
    """An original-book row of another book is this trip: same container and within 3 days, or undated in the same month.

    Same rule as paste_trips (BASELINE_DATE_WINDOW, BASELINE_UNDATED_MONTH); a dated row further away is a reused container.
    """
    if _container(ref.get("container")) != container:
        return False
    if ref.get("event_date"):
        return abs((dt.date.fromisoformat(str(ref["event_date"])[:10]) - date).days) <= 3
    return str(ref.get("debt_month") or "")[:7] == date.isoformat()[:7]


def _day(value: Any) -> dt.date | None:
    try:
        return dt.date.fromisoformat(str(value or "")[:10])
    except ValueError:
        return None


def _tab_has_own_row(tab_rows: list[dict[str, Any]] | None, container: str, date: dt.date, same_container: list[dict[str, Any]]) -> bool:
    """CONTAINER-DUNG-LAI-01: container đã có trong sổ là chuyến mới chỉ khi tab khách ghi riêng chuyến đó.

    Tab có nhiều dòng container này hơn số dòng trong sổ, và có một dòng cách dòng Sheet không quá 3 ngày mà không sát dòng
    nào trong sổ. Không xét theo khoảng cách ngày: đo 4/11/2026, 15/17 dòng là một chuyến, nguồn và tab khác ngày, sai năm.
    """
    rows = [row for row in tab_rows or () if _container(row.get("container")) == container]
    if len(rows) <= len(same_container):
        return False
    old_days = [day for day in (_day(old.get("event_date")) for old in same_container) if day]
    days = [day for day in (_day(row.get("date")) for row in rows) if day]
    return any(abs((day - date).days) <= 3 and all(abs((day - old).days) > 3 for old in old_days) for day in days)


def _booking_has_own_row(booked: int, date: dt.date, same_container: list[dict[str, Any]]) -> bool:
    """DU-CHUYEN-01 (bỏ yêu cầu tab Sheet của CONTAINER-DUNG-LAI-01 từ tháng 10/2026): một dòng booking là một chuyến.

    `booked` là số dòng booking của sổ này có container đó, từ tháng đầu của sổ; nhiều hơn số dòng container đó trong sổ thì sổ
    thiếu chuyến, dòng chưa ghép được là chuyến mới. Đếm dòng, không so ngày, cùng lý do như luật tab: sổ có dòng ghi lệch ngày,
    sai năm. Chỉ từ BOOKING_COUNT_FROM: tháng cũ đã tính tiền theo Sheet, chuyến booking web chưa có thì chủ sổ quyết.
    """
    return date.isoformat()[:7] >= BOOKING_COUNT_FROM and booked > len(same_container)


def _first_month(ledger: dict[str, Any]) -> str:
    """Tháng (yyyy-mm) sớm nhất có chuyến trong sổ; dòng booking trước đó nằm trong số dư đầu kỳ, không phải chuyến của sổ."""
    months = [str(trip.get("month") or trip.get("event_date") or "")[:7] for trip in ledger.get("trips", [])]
    months += [str(row.get("month") or (row.get("current") or {}).get("debt_month") or "")[:7]
               for row in ledger.get("legacy_rows", []) if row.get("kind") == "trip"]
    return min((month for month in months if re.fullmatch(r"\d{4}-\d{2}", month)), default="")


def auto_enabled(kind: str) -> bool:
    """Máy (theo Sheet) có đang bật việc `kind` không: cờ `WEBDEBIT_AUTO_SHEET`, các tên ở v7_inbox.AUTO_KINDS."""
    return kind in {part.strip() for part in os.getenv("WEBDEBIT_AUTO_SHEET", "").split(",")}


# THEO-BOOKING-01: lần máy lấy ngày hay booking theo Sheet mà DB từ chối vì chuyến thành nghi trùng hay chuyến đã có tiền sang tháng
# khác, dạng (mã chuyến, ô, giá trị Sheet). Từ đó ô ấy là việc của người, máy không thử lại mỗi lượt. Chỉ ở RAM của API: khởi động
# lại thì máy thử một lần nữa. Là một nguồn của bộ nhớ chiếu (v7_api_sheet.projection_sources).
MACHINE_REFUSED: set[tuple[int, str, str]] = set()


def _from_sheet(trip: dict[str, Any], note: str = SYNC_NOTE) -> bool:
    """Chuyến web vào sổ từ dòng booking (máy dán hay người bấm Duyệt), không phải người gõ tay. `note` chọn chuyến biển hay chuyến bộ."""
    return trip.get("note") == note or (note == SYNC_NOTE and _source_row(trip.get("source_ref")) is not None)


def _dates_by_person(ledger: dict[str, Any]) -> set[int]:
    """Chuyến mà lần quyết ngày gần nhất là của người (login có `@`): sửa ô ngày, hoặc bấm Giữ web."""
    latest: dict[Any, bool] = {}
    for event in ledger.get("events") or []:   # get_ledger trả mới nhất trước
        kind, after = event.get("kind"), event.get("after") or {}
        row = (after.get("trip") if kind == "trip_edit" else after.get("target") if kind == "sheet_conflict_resolved" else None) or {}
        field = row.get("field") if kind == "trip_edit" else after.get("field")
        if field == "event_date" and (kind == "trip_edit" or row.get("kind") == "trip"):
            person = "@" in str(event.get("actor") or "")
            latest.setdefault(row.get("id"), person and (kind == "trip_edit" or after.get("decision") == "keep_web"))
    return {trip_id for trip_id, person in latest.items() if person}


def machine_fields(row: dict[str, Any], trip: dict[str, Any], ledger: dict[str, Any], by_person: set[int]) -> list[str]:
    """Trong hai ô ngày và booking, ô nào máy tự lấy theo Sheet khi khác sổ (THEO-BOOKING-01).

    Chỉ chuyến web vào sổ từ booking và ô Sheet có chữ, và dòng ấy chắc là chuyến này: cùng container, cùng số booking hoặc lệch ngày
    không quá 3 ngày. Số dòng Sheet trùng thôi chưa đủ, vì dòng trên Sheet có thể xê dịch. Ngày thì thêm: ngày trên web không phải do
    người gõ hay giữ, sang tháng khác chỉ khi chuyến chưa có tiền, và cả hai tháng từ BOOKING_COUNT_FROM (tháng cũ hơn sổ gốc là chuẩn,
    máy không mở khóa, MAY-KHOA-01). DB từ chối cặp nào (`MACHINE_REFUSED`) thì cặp đó để người.
    """
    if not _from_sheet(trip) or _container(row.get("container")) != _container(trip.get("container")):
        return []
    booking, sheet_day, web_day = _container(row.get("booking")), _day(row.get("event_date")), _day(trip.get("event_date"))
    near = sheet_day is not None and web_day is not None and abs((sheet_day - web_day).days) <= 3
    if not near and not (booking and booking == _container(trip.get("booking"))):
        return []
    fields = ["booking"] if booking else []
    old, new = str(trip.get("event_date") or "")[:7], str(row.get("event_date") or "")[:7]
    if min(old, new) >= BOOKING_COUNT_FROM and trip["id"] not in by_person and (old == new or not _has_money(trip, ledger)):
        fields.append("event_date")
    return [field for field in fields if (trip["id"], field, str(row.get(field)).strip()) not in MACHINE_REFUSED]


def project_customer(queue: dict[str, Any], ledger: dict[str, Any], other_customer_containers: set[str] | None = None,
                     other_legacy: list[dict[str, Any]] | None = None,
                     family_ids: set[int] | None = None, tab_rows: list[dict[str, Any]] | None = None,
                     machine: bool = False) -> dict[str, Any]:
    """Show only new or changed Sheet rows inside one customer ledger.

    `other_legacy` holds original-book rows of other books for the containers waiting here (list_legacy_trip_refs).
    A row that is already one of them is not offered as new (docs/ux-luong-du-lieu.md 3.3: same customer, other commodity book).
    When that book is one of `family_ids` (same customer, e.g. the old Sheet kept durian in the dragon fruit book) the trip
    is already counted there: nothing to do, the row is not shown at all.
    A container already in this book is a new trip when booking has more rows of it than the book (DU-CHUYEN-01), or when
    `tab_rows`, the rows of this book's customer tab (price snapshot), has a row of its own for it (CONTAINER-DUNG-LAI-01).
    `machine_fields` of a changed row names the date and booking cells the machine takes by itself (THEO-BOOKING-01); with
    `machine` off (the Sheet machine is not running) it stays empty and every difference is a person's, as before.
    """
    existing = []
    web_trips = {trip.get("id"): trip for trip in ledger.get("trips", [])}
    by_person = _dates_by_person(ledger)
    for trip in ledger.get("trips", []):
        existing.append({"kind": "trip", "id": trip.get("id"), "container": trip.get("container"),
                         "event_date": trip.get("event_date"), "carrier": trip.get("carrier"), "shipper": trip.get("shipper"),
                         "origin": trip.get("origin"), "destination": trip.get("destination"),
                         "booking": trip.get("booking"), "source_row": _source_row(trip.get("source_ref"))})
    for legacy in ledger.get("legacy_rows", []):
        if legacy.get("kind") != "trip":
            continue
        current = legacy.get("current") or {}
        display = legacy.get("display") or {}
        existing.append({"kind": "legacy", "id": legacy.get("id"),
                         "container": current.get("container") or display.get("container"),
                         "event_date": current.get("event_date") or display.get("date"),
                         "carrier": current.get("carrier") or display.get("carrier"),
                         "shipper": current.get("shipper") or display.get("shipper"),
                         "origin": current.get("origin") or display.get("from"),
                         "destination": current.get("destination") or display.get("to"),
                         "debt_month": current.get("debt_month") or legacy.get("month")})
    resolved = {}
    for event in ledger.get("events", []):
        if event.get("kind") != "sheet_conflict_resolved":
            continue
        after = event.get("after") or {}
        target = after.get("target") or {}
        field = after.get("field")
        if field and target.get("kind") in ("trip", "legacy") and type(target.get("id")) is int:
            # Keyed on target + field, not the Sheet row number: the source tab changed on 30/10/2026
            # (WEBDEBIT_EXPORT -> CONT_NGUON) and row numbers moved while decisions still hold.
            resolved[(target["kind"], target["id"], field)] = (after.get("target_value"), after.get("sheet_value"))
    visible, waiting = [], []
    matched = []
    # HIEU-NANG-03: dòng sổ theo khóa container, giữ thứ tự của `existing`. Vòng ghép dưới chỉ xét dòng cùng container, nên đi
    # thẳng tới nhóm đó cho cùng kết quả mà không so mọi dòng sổ với mọi dòng nguồn (sổ lớn: hàng trăm nghìn lần so).
    by_container: dict[str, list[dict[str, Any]]] = {}
    for old in existing:
        by_container.setdefault(_container(old.get("container")), []).append(old)
    removed, cancelled, unheld_ids = gone_trips(queue, ledger)
    first = _first_month(ledger)
    booked = Counter(_container(row.get("container")) for row in queue["items"]
                     if row.get("customer_id") == ledger.get("customer_id") and row.get("review_status") == "NEEDS_PRICE"
                     and str(row.get("event_date") or "")[:7] >= first)
    for row in queue["items"]:
        if row.get("customer_id") != ledger.get("customer_id"):
            continue
        if row.get("review_status") not in ("NEEDS_PRICE",):
            continue
        container = _container(row.get("container"))
        date = dt.date.fromisoformat(row["event_date"])
        booking = _container(row.get("booking"))
        direct_matches = [old for old in existing if old.get("source_row") == row.get("source_row")]
        matches = direct_matches if len(direct_matches) == 1 else []
        candidates = [] if matches else by_container.get(container, ())
        same_container = []
        for old in candidates:
            # BOOKING-GACH-01: dòng bị gạch, bị xóa không đếm ở `booked`, nên chuyến của nó (kể cả đã Giữ) cũng không đếm là chuyến của sổ.
            if old["kind"] == "trip" and old["id"] in unheld_ids:
                continue
            same_container.append(old)
            if not old.get("event_date"):
                continue
            try:
                old_date = dt.date.fromisoformat(str(old["event_date"])[:10])
            except ValueError:
                continue
            if (booking and old.get("booking") and booking == _container(old["booking"])) or abs((date - old_date).days) <= 3:
                matches.append(old)
        if not matches:
            # Dòng sổ gốc không ngày, cùng container, cùng tháng nợ là chuyến này (như BASELINE_UNDATED_MONTH của paste_trips):
            # hiện là lệch ngày để máy điền ngày theo Sheet, không phải "container đã dùng" (đo 3/11/2026: 57 dòng).
            undated = [old for old in same_container if old["kind"] == "legacy" and not old.get("event_date")
                       and str(old.get("debt_month") or "")[:7] == date.isoformat()[:7]]
            matches = undated if len(undated) == 1 else []
        matched.append((row, container, date, booking, matches, same_container))
    # Số dòng nguồn cùng nhận một dòng trong sổ: hai dòng nguồn nhận một dòng sổ gốc thì nguồn có hai chuyến, sổ có một.
    claims = Counter((old["kind"], old["id"]) for *_, matches, _ in matched if len(matches) == 1 for old in matches)
    for row, container, date, booking, matches, same_container in matched:
        auto: list[str] = []
        if container in (other_customer_containers or set()):
            state = "CONFLICT"
            reason = "OTHER_CUSTOMER"
            changed = []
        elif len(matches) == 1:
            old = matches[0]
            changed = [field for field in ("event_date", "origin", "destination")
                       if _name(row.get(field)) != _name(old.get(field))]
            if old["kind"] != "legacy" and _name(row.get("carrier")) != _name(old.get("carrier")):
                changed.append("carrier")
            old_shipper = _web_shipper(old)
            if row.get("shipper") and _name(row["shipper"]) != _name(old_shipper):
                changed.append("shipper")
            elif old["kind"] == "legacy" and not row.get("shipper"):
                changed.append("shipper_unavailable")
            # Một dòng nguồn, một chuyến: hai dòng nguồn cùng nhận một chuyến thì không biết theo dòng nào, để người.
            if machine and old["kind"] == "trip" and claims[("trip", old["id"])] == 1:
                auto = machine_fields(row, web_trips[old["id"]], ledger, by_person)
            # Sổ chưa có số booking mà Sheet nay đã có: máy điền thì hiện, còn lại thôi như trước (không hỏi người).
            if (old.get("booking") or "booking" in auto) and booking != _container(old.get("booking")):
                changed.append("booking")
            # CHUYEN-KHONG-HOI-01: dòng sổ gốc đã có ngày, lệch nguồn không quá 3 ngày, vẫn là chuyến này (luật ghép ở trên).
            # Ngày sổ gốc là ngày của Sheet sổ nợ: giữ, không hỏi. Chuyến web và dòng sổ gốc chưa có ngày không đổi.
            # Dòng sổ gốc bị hai dòng nguồn cùng nhận thì vẫn hỏi như cũ: bỏ ô ngày là để máy lấy chữ theo dòng này rồi dòng kia.
            old_day = _day(old.get("event_date")) if old["kind"] == "legacy" else None
            if (old_day and abs((date - old_day).days) <= 3 and "event_date" in changed
                    and claims[(old["kind"], old["id"])] == 1):
                changed.remove("event_date")
            # Booking máy tự lấy được thì "Đã xem, hết báo" cũ không giữ số cũ nữa: trước THEO-BOOKING-01 đó là nút duy nhất.
            changed = [field for field in changed if not (
                not (field == "booking" and field in auto)
                and (key := (old["kind"], old["id"], field)) in resolved
                and _name(old.get(field)) == _name(resolved[key][0])
                and _name(row.get(field)) == _name(resolved[key][1]))]
            if not changed:
                continue
            state = "CONFLICT"
            reason = "DIFFERENT_FIELDS"
        elif matches:
            state = "CONFLICT"
            reason = "AMBIGUOUS_MATCH"
            changed = []
        elif same_container and not (_booking_has_own_row(booked[container], date, same_container)
                                     or _tab_has_own_row(tab_rows, container, date, same_container)):
            # CHUYEN-KHONG-HOI-01: container đã có trong sổ, booking và tab khách đều chưa cho thấy chuyến riêng. Không có gì để làm
            # trên web: cùng một chuyến ghi khác ngày thì đã tính. Chỉ để xem, không vào `items`.
            waiting.append({**row, "sync_state": "WAITING", "sync_reason": "CONTAINER_REUSED_OR_CHANGED", "changed_fields": [],
                            "existing_kind": None, "existing_id": None, "existing_debt_month": None, "existing_values": None})
            continue
        elif same_legacy := [ref for ref in other_legacy or () if _same_legacy_trip(ref, container, date)]:
            if all(ref.get("customer_id") in (family_ids or ()) for ref in same_legacy):
                continue
            state = "CONFLICT"
            reason = "OTHER_BOOK_LEGACY"
            changed = []
        else:
            state = "NEW"
            reason = ""
            changed = []
        visible.append({**row, "sync_state": state, "sync_reason": reason,
                        "changed_fields": changed, "machine_fields": [field for field in changed if field in auto],
                        "existing_kind": old["kind"] if len(matches) == 1 and reason == "DIFFERENT_FIELDS" else None,
                        "existing_id": old["id"] if len(matches) == 1 and reason == "DIFFERENT_FIELDS" else None,
                        "existing_debt_month": old.get("debt_month") if len(matches) == 1 and reason == "DIFFERENT_FIELDS" else None,
                        "existing_values": {field: _web_shipper(old) if field == "shipper" else _existing_text(old.get(field))
                                            for field in changed} if len(matches) == 1 and reason == "DIFFERENT_FIELDS" else None})
    trip_types = {}
    by_row = {row.get("source_row"): row for row in queue["items"]
              if row.get("customer_id") == ledger.get("customer_id") and row.get("status") == "READY"
              and row.get("durian_type") in ("frozen", "fresh")}
    for trip in ledger.get("trips", []):
        row = by_row.get(_source_row(trip.get("source_ref")))
        if (row and type(trip.get("id")) is int and _container(trip.get("container")) == _container(row.get("container"))
                and str(trip.get("event_date") or "")[:10] == row.get("event_date")):
            trip_types[str(trip["id"])] = row["durian_type"]
    # Chuyến chỉ trùng container với một dòng bị gạch (ngày khác, booking khác) thì dòng gạch ấy có thể là của chuyến khác: vẫn xét sửa số.
    weak = [item for item in cancelled if item["trip_id"] not in unheld_ids]
    paired = _container_changes(visible, removed + weak, ledger)
    removed, cancelled = ([item for item in rows if item["trip_id"] not in paired] for rows in (removed, cancelled))
    return {"snapshot_sha256": queue["snapshot_sha256"], "items": visible, "trip_types": trip_types,
            "new_count": sum(row["sync_state"] == "NEW" for row in visible),
            "conflict_count": sum(row["sync_state"] == "CONFLICT" for row in visible),
            "waiting_items": waiting, "waiting_count": len(waiting),
            "removed_items": removed, "removed_count": len(removed), "cancelled_items": cancelled}


def _container_changes(visible: list[dict[str, Any]], removed: list[dict[str, Any]], ledger: dict[str, Any]) -> set[int]:
    """MAY-SUA-CONT-01: booking sửa số container của một dòng sau khi máy đã đưa chuyến vào sổ. Trả mã các chuyến đã ghép.

    Dòng chuyến mới (NEW) và chuyến web lấy từ nguồn mà nguồn không còn dòng của nó (`removed`) là một chuyến khi cùng số
    booking (khác rỗng) và ngày lệch không quá 3 ngày. Một booking chung nhiều container là thường (đo trên `hao` 4/12/2026: 40
    nhóm cùng booking cùng ngày), nên chỉ ghép khi mỗi bên có đúng một bên kia. Dòng thành CONFLICT `CONTAINER_CHANGED` trỏ vào
    chuyến cũ để máy sửa ô container (v7_inbox), không thêm chuyến thứ hai; chuyến cũ thôi báo "Sheet không còn dòng này".
    """
    new = [item for item in visible if item["sync_state"] == "NEW"]
    if not removed or not new:   # thường gặp: không đọc booking của mọi chuyến (HIEU-NANG-03)
        return set()
    ids = {gone["trip_id"] for gone in removed}
    bookings = {trip["id"]: _container(trip.get("booking")) for trip in ledger.get("trips", []) if trip.get("id") in ids}

    def same(item: dict[str, Any], gone: dict[str, Any]) -> bool:
        booking = bookings.get(gone["trip_id"])
        return bool(booking) and booking == _container(item.get("booking")) and abs(
            (dt.date.fromisoformat(str(item["event_date"])[:10]) - dt.date.fromisoformat(gone["event_date"])).days) <= 3

    paired = set()
    for gone in removed:
        rows = [item for item in new if same(item, gone)]
        if len(rows) != 1 or sum(same(rows[0], other) for other in removed) != 1:
            continue
        rows[0].update({"sync_state": "CONFLICT", "sync_reason": "CONTAINER_CHANGED", "changed_fields": ["container"],
                        "existing_kind": "trip", "existing_id": gone["trip_id"], "existing_debt_month": gone.get("month"),
                        "existing_values": {"container": gone["container"]}})
        paired.add(gone["trip_id"])
    return paired


def removed_trips(queue: dict[str, Any], ledger: dict[str, Any], *, note: str = SYNC_NOTE) -> list[dict[str, Any]]:
    """Web trips whose Sheet row is gone: the first half of `gone_trips`."""
    return gone_trips(queue, ledger, note=note)[0]


def _closest(lines: list[tuple[str, dt.date, str, str]], container: str, date: dt.date, booking: str) -> tuple[bool, ...]:
    """Dòng nguồn giống chuyến nhất, dạng (cùng booking, cùng ngày); () khi không dòng nào là của chuyến. Dòng của chuyến: cùng
    container, và cùng booking hoặc ngày lệch không quá 3 ngày."""
    return max(((bool(booking) and booking == other_booking, date == other_date) for other, other_date, other_booking, _ in lines
                if container == other and ((booking and booking == other_booking) or abs((date - other_date).days) <= 3)), default=())


TRIP_MONEY = ("unit_price_vnd", "other_fee_vnd", "amount_vnd", "domestic_vnd", "vat_vnd")   # mọi ô tiền của chuyến trong get_ledger


def _has_money(trip: dict[str, Any], ledger: dict[str, Any]) -> bool:
    """Chuyến đã có ai ghi tiền: một ô tiền, khoản phụ phí hay điều chỉnh của chuyến; số 0 cũng là đã ghi, chỉ NULL là chưa."""
    return (any(trip.get(field) is not None for field in TRIP_MONEY) or bool(trip.get("fee_lines"))
            or any(row.get("trip_id") == trip["id"] for row in ledger.get("adjustments") or []))


def gone_trips(queue: dict[str, Any], ledger: dict[str, Any], *,
               note: str = SYNC_NOTE) -> tuple[list[dict[str, Any]], list[dict[str, Any]], set[int]]:
    """Web trips taken from the Sheet that the booking no longer has, as (removed, cancelled, ids of the trips that must not hold
    back the next trip of their container: those of a crossed-out row, and those of a deleted row the machine leaves to a
    person; kept ones too. A trip the machine will delete holds it back until then).

    Removed: no row left (MAY-XOA-CHUYEN-01). Cancelled: the only row left is crossed out (BOOKING-GACH-01). In both,
    `machine_deletes` says whether the machine may delete the trip after an hour. It may not when the trip has money: a cancelled
    container can still owe a cancellation fee, which only a person can write down. A live row of this book wins over a
    crossed-out one; a live row of another book wins only when it fits the trip at least as well. A row without `customer_id` has only
    a name (`row_books`: the books it leads to), and a name is a guess: it may keep the trip or leave it to a person, never let the
    machine delete. The same name as the crossed-out row means the row was written again, so the trip stays.
    A crossed-out row that lost its date still makes the trip cancelled, not removed, unless it surely belongs to another book.
    The machine never deletes a trip someone once kept, in either list: a related row that changes only asks the person again.
    "Giữ" uses one fingerprint for both and `removed_identity` skips crossed-out rows, so a trip someone kept stays kept when the
    partner later deletes the crossed-out row.

    `note` picks the synced trips to check: sea trips (SYNC_NOTE) against CONT_NGUON, road trips (v7_road_queue.NOTE) against
    road.json (bổ sung 12/12/2026). A road row has no booking number, so only container and date (±3 days) keep a trip.
    """
    ready = [row for row in queue["items"] if row.get("status") == "READY"]
    # An empty read (tab renamed, runner failure) must not flag every trip.
    if not ready:
        return [], [], set()
    from v7_sheet_task_keep import (
        ever_kept,
        kept,
        removed_identity,
        trip_identity,
        web_value,
    )
    assignments = [event.get("after") or {} for event in ledger.get("events", [])
                   if event.get("kind") == "sheet_conflict_resolved" and (event.get("after") or {}).get("field") == "task_assignment"]
    # Băm cả hàng chờ (5.172 dòng, 210 ms mỗi lần mở sổ, đo trên `hao` 4/11/2026) chỉ để so với việc đã gán sang sổ khác.
    # Dòng bị gạch ngang không giữ chuyến người đã gán nữa (BOOKING-GACH-01).
    source_ids = {trip_identity(row) for row in queue["items"] if row.get("status") != CANCELLED} if assignments else set()
    assigned = {after.get("target", {}).get("id") for after in assignments if after.get("sheet_value") in source_ids}
    rows, elsewhere, nameless, crossed_out, crossed_containers = [], [], [], [], set()
    row_books = queue.get("row_books") or {}
    # Dòng nguồn mất hàng loạt trong một lượt chụp (tools/sheet_source_drop.py): lỗi nguồn, không phải dòng bị xóa, nên giữ chuyến.
    for pair in (queue.get("source_drop") or {}).get("missing") or []:
        try:
            rows.append((_container(pair[0]), dt.date.fromisoformat(str(pair[1])[:10]), "", ""))
        except (ValueError, TypeError, IndexError):
            continue
    for row in queue["items"]:
        # An unmapped row (name not matched) still exists on the Sheet: it keeps the trip, not flags it.
        # TEN-MAT-HANG-01 (A): so does a row the booking now gives another owner name that leads to a book the machine would
        # not paste it into (other commodity, road book), and an incomplete row (owner cell blank): the trip is not gone, only
        # its row changed. A row another book takes for sure (COMMODITY_OK) still moves the trip there.
        sure = row.get("customer_id") is not None
        mine = ledger.get("customer_id") in ([row["customer_id"]] if sure else row_books.get(row.get("source_row")) or [])
        other = sure and not mine
        if row.get("status") == "READY" and other and row.get("book_match") == "COMMODITY_OK":
            continue
        struck = row.get("status") == CANCELLED
        if struck and not other:   # dòng bị gạch mà mất ngày hay đổi ngày: chỉ còn container nói nó là dòng của chuyến nào
            crossed_containers.add(_container(row.get("container")))
        date = _day(row.get("event_date")) or (dt.date.min if struck else None)   # dòng gạch mất ngày vẫn nhận được bằng số booking
        if date is not None:
            (crossed_out if struck else rows if mine else elsewhere if other else nameless).append(
                (_container(row.get("container")), date, _container(row.get("booking")), _name(row.get("customer_name") or row.get("owner"))))
    removed, cancelled, unheld_ids = [], [], set()
    for trip in ledger.get("trips", []):
        if trip.get("id") in assigned:
            continue
        # get_ledger stopped returning source_ref on 22/10; the queue approval note still marks Sheet trips.
        from_sheet = _from_sheet(trip, note)
        container = _container(trip.get("container"))
        if (not from_sheet or not container or trip.get("deleted") or trip.get("status") == "rejected"
                or type(trip.get("id")) is not int):
            continue
        try:
            date = dt.date.fromisoformat(str(trip.get("event_date"))[:10])
        except ValueError:
            continue
        if date.year < QUEUE_FIRST_YEAR:
            continue
        booking = _container(trip.get("booking"))
        # Ca gốc 23/12/2026: dòng cũ bị gạch, container đi lại cho khách khác ở ngày khác mà mặt hàng chưa khớp sổ. Dòng mới ấy
        # không giữ chuyến khi dòng bị gạch mới đúng là dòng của chuyến (cùng booking, cùng ngày).
        # Chưa chắc của ai thì để người trả lời: dòng chưa gắn sổ ghi khác chủ hàng của dòng bị gạch, hay dòng của sổ khác mà cùng tên.
        crossed = _closest(crossed_out, container, date, booking)
        owners = {line[3] for line in crossed_out if line[3] and _closest([line], container, date, booking)}
        unplaced = [line for line in nameless if line[0] == container]
        strange = [line for line in unplaced if owners and line[3] and line[3] not in owners]
        own = _closest(rows, container, date, booking) or _closest([line for line in unplaced if line not in strange], container, date, booking)
        unsure = _closest([*strange, *(line for line in elsewhere if line[3] in owners)], container, date, booking)
        live = max(_closest(elsewhere, container, date, booking), unsure)
        if own or (live and live >= crossed):
            continue
        # Chỉ trùng container là khớp yếu: đủ để không giao chuyến cho máy như dòng bị xóa hẳn, không đủ để mở đường cho chuyến mới.
        is_cancelled = bool(crossed) or container in crossed_containers
        money = _has_money(trip, ledger)
        machine = not money and not unsure and not ever_kept(ledger, trip["id"])
        if crossed or not (is_cancelled or machine):
            unheld_ids.add(trip["id"])
        source = removed_identity(queue, ledger, trip)
        if kept(ledger, "removed", "trip", trip["id"], source, web_value(trip)):
            continue
        item = {"source_fingerprint": source, "trip_id": trip["id"], "container": trip.get("container"), "event_date": date.isoformat(),
                "month": trip.get("month"), "status": trip.get("status"), "amount_vnd": trip.get("amount_vnd")}
        if is_cancelled:
            machine = machine and str(trip.get("month") or "")[:7] >= CANCELLED_DELETE_FROM
        (cancelled if is_cancelled else removed).append({**item, "has_money": money, "machine_deletes": machine})
    return removed, cancelled, unheld_ids


def live_trips(ledger: dict[str, Any]) -> list[dict[str, Any]]:
    """Chuyến web chưa xóa, chưa loại (kể cả chuyến chờ kiểm): những chuyến giành dòng nguồn khi ghép."""
    return [trip for trip in ledger.get("trips") or [] if type(trip.get("id")) is int and not trip.get("deleted")
            and trip.get("status") != "rejected"]


def sole_source_rows(queue: dict[str, Any], ledger: dict[str, Any], trips: list[dict[str, Any]]) -> dict[int, Any]:
    """Mã chuyến → số dòng nguồn, chỉ khi ghép chắc (GIA-BOOKING-01, CONSIGNEE-01, DEBIT-NOTE-08).

    Ghép theo NGUON-CHUYEN-01 (1): cùng container, ngày lệch không quá 3 ngày, với dòng hàng chờ READY đã gắn đúng sổ này.
    Chuyến ghép đúng một dòng nguồn và dòng đó cũng chỉ ghép một chuyến trong `trips`: nhiều dòng hay nhiều chuyến thì không
    biết dòng nào của chuyến nào. Dòng sổ gốc không xét.
    """
    rows: dict[str, list[tuple[dict[str, Any], dt.date]]] = {}
    for row in queue["items"]:
        if row.get("customer_id") != ledger.get("customer_id") or row.get("status") != "READY":
            continue
        day, container = _day(row.get("event_date")), _container(row.get("container"))
        if day and container:
            rows.setdefault(container, []).append((row, day))
    matches: dict[int, list[dict[str, Any]]] = {}
    claims: Counter = Counter()
    for trip in trips:
        day = _day(trip.get("event_date"))
        found = [row for row, other in rows.get(_container(trip.get("container")), ()) if day and abs((day - other).days) <= 3]
        matches[trip["id"]] = found
        claims.update(row.get("source_row") for row in found)
    return {trip_id: found[0].get("source_row") for trip_id, found in matches.items()
            if len(found) == 1 and claims[found[0].get("source_row")] == 1}


def project_booking_prices(queue: dict[str, Any], ledger: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Giá chữ booking làm gợi ý cho chuyến web chưa có đơn giá của sổ (GIA-BOOKING-01); người bấm mới điền, máy không ghi.

    Chỉ chuyến đã xác nhận, chưa giá, ghép chắc một dòng nguồn (`sole_source_rows`). Chữ không đọc được thành số, hay số ngoài `BOOKING_UNIT_RANGE`, vẫn trả `text` để người đọc; hai số là None.
    """
    texts = queue.get("booking_prices") or {}
    trips = live_trips(ledger)
    # Hộp việc chiếu mọi sổ mỗi lượt: sổ không có chuyến chưa giá thì không duyệt hàng chờ.
    if not texts or not any(trip.get("status") == "confirmed" and trip.get("unit_price_vnd") is None for trip in trips):
        return {}
    sources = sole_source_rows(queue, ledger, trips)
    low, high = BOOKING_UNIT_RANGE
    result = {}
    for trip in trips:
        if trip.get("status") != "confirmed" or trip.get("unit_price_vnd") is not None or trip["id"] not in sources:
            continue
        text = texts.get(sources[trip["id"]])
        if not text:
            continue
        price = booking_price_vnd(text)
        if price and not (low <= price[0] <= high and (price[1] is None or price[1] <= high)):
            price = None
        result[str(trip["id"])] = {"text": text, "unit_price_vnd": str(price[0]) if price else None,
                                   "other_fee_vnd": str(price[1]) if price and price[1] is not None else None}
    return result


def plan_shipper_backfill(queue: dict[str, Any], ledger: dict[str, Any]) -> list[dict[str, Any]]:
    """Read-only proposals; only unique customer, container and exact date matches."""
    customer_id = ledger.get("customer_id")
    sources: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for row in queue["items"]:
        if row.get("customer_id") != customer_id or row.get("status") != "READY":
            continue
        if not row.get("carrier") or not row.get("shipper") or not row.get("event_date"):
            continue
        key = (_container(row.get("container")), str(row["event_date"])[:10])
        sources.setdefault(key, []).append(row)
    targets: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for row in ledger.get("trips", []):
        key = (_container(row.get("container")), str(row.get("event_date") or "")[:10])
        targets.setdefault(key, []).append({"kind": "trip", "id": row.get("id"), "data": row})
    for row in ledger.get("legacy_rows", []):
        if row.get("kind") != "trip":
            continue
        current = row.get("current") or {}
        display = row.get("display") or {}
        key = (_container(current.get("container") or display.get("container")),
               str(current.get("event_date") or display.get("date") or "")[:10])
        targets.setdefault(key, []).append({"kind": "legacy", "id": row.get("id"), "data": current or display})
    result = []
    for key, matches in sources.items():
        if not key[0] or len(matches) != 1 or len(targets.get(key, [])) != 1:
            continue
        source, target = matches[0], targets[key][0]
        old = target["data"]
        if old.get("shipper"):
            continue
        old_carrier = _name(old.get("carrier"))
        if old_carrier not in ("", _name(source["shipper"]), _name(source["carrier"])):
            continue
        result.append({"kind": target["kind"], "id": target["id"],
                       "source_row": source["source_row"],
                       "before": {"carrier": old.get("carrier"), "shipper": old.get("shipper")},
                       "after": {"carrier": source["carrier"], "shipper": source["shipper"]}})
    return result
