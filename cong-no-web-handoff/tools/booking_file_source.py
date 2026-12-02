"""Giai đoạn 2b (specs/v7-sheet-contract.md): đọc thẳng file booking của đối tác, không qua chuỗi IMPORTRANGE của CHAU_HAO.

Cho ra bản chụp cùng dạng `read_source` (CONT_NGUON → snapshot.json) và `read_road` (CONT_BO → road.json), theo công thức của
tab CONT_NGUON đọc ngày 2/12/2026, để đổi nguồn là thay đổi 0 chuyến READY:

- tab tháng "THÁNG mm/yyyy" từ tháng `FIRST_MONTH`, xếp theo tháng; tab tháng mới tự vào, không phải khai như CAU_HINH;
- cột tìm theo tên ở dòng 1 (viết hoa, gộp khoảng trắng) vì tab 12/2025 lệch vị trí cột; thiếu cột bắt buộc thì dừng;
- giữ dòng có số cont, chủ hàng hoặc ngày đóng như bộ lọc CONT_NGUON; bảng đếm cuối mỗi tab không có số cont nên thành INVALID;
- chủ hàng là chữ gốc làm sạch như TRIM(CLEAN()) của Sheet; DANH_MUC_KHACH rỗng ngày 2/12/2026 nên không đọc, đổi tên cho web
  vẫn ghi ở WEB_GHEP_KHACH (đọc từ CHAU_HAO như trước);
- mặt hàng theo từ khóa ở cột TEN HANG (`COMMODITY_KEYWORDS`, chép từ CAU_HINH cột X:Y);
- ô đọc chữ hiển thị (FORMATTED_VALUE): IMPORTRANGE mang cả định dạng số sang, nên ô chữ mà Sheet tự hiểu thành ngày (nhiệt độ
  "7/30", chủ hàng gõ như ngày) hiện ở CONT_NGUON đúng như ở file booking; riêng cột "NGÀY…" đọc giá trị gốc (UNFORMATTED_VALUE,
  ngày là số) rồi đổi ra dd/mm/yyyy như cột ngày của CONT_NGUON, kể cả số 0 thành 30/12/1899 ở bảng đếm cuối tab.

Chuyến bộ: tab "CONT BỘ" (CONT_BO trên CHAU_HAO là IMPORTRANGE A1:X của tab này), qua đúng `parse_road_values`.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import unicodedata
import urllib.parse
import urllib.request
from collections.abc import Callable
from typing import Any

import webdebit_export_connector as connector

API = "https://sheets.googleapis.com/v4/spreadsheets"
# Tháng đầu: như dòng đầu danh sách tab của CAU_HINH và WINDOW["BIEN"] của v7_booking_check (2/12/2026).
FIRST_MONTH = (2025, 12)
MONTH_TAB = re.compile(r"THÁNG\s+(\d{1,2})/(\d{4})")
MONTH_RANGE = "A1:AZ"   # như IMPORTRANGE của CONT_NGUON
ROAD_TAB, ROAD_RANGE = "CONT BỘ", "A1:X"   # như IMPORTRANGE của CONT_BO
# Cột bắt buộc của tab tháng, đủ ở cả 13 tab 12/2025–12/2026 (đo 2/12/2026). Tên sau khi viết hoa, gộp khoảng trắng.
SEA_COLUMNS = {"container": "SỐ CONT", "owner": "CHỦ HÀNG", "date": "NGÀY ĐÓNG HÀNG", "booking": "BOOKING",
               "shipper": "SHIPPER", "carrier": "HÃNG TÀU", "origin": "KHO", "destination": "CẢNG ĐẾN",
               "product_name": "TEN HANG"}
# Cột tùy chọn (`OPTIONAL_SOURCE_COLUMNS`), mẫu tên như công thức CONT_NGUON: "TEM/VENT" ở tab cũ, "TEMP/VENT" ở tab mới;
# cột giá là "GIÁ + NEO + ĐIỆN + GHÉP" (không bắt "ĐƠN GIÁ/…").
SEA_OPTIONAL = {"nha_xe": r"NHÀ XE", "seal": r"SỐ SEAL", "nhiet_do": r"TEMP?/VENT.*", "ten_tau": r"TÊN TÀU",
                "booking_price": r"GIÁ( \+.*)?"}
# CAU_HINH!X12:Y23 của CHAU_HAO ngày 2/12/2026, xét từ trên xuống; trống → "(CHƯA GHI)", không khớp → "KHÁC".
COMMODITY_KEYWORDS = (("BANANA", "CHUỐI"), ("DURIAN", "SẦU RIÊNG"), ("COCONUT", "DỪA"), ("MANGO", "XOÀI"),
                      ("JACKFRUIT", "MÍT"), ("POMELO|GRAPEFRUIT", "BƯỞI"), ("LONGAN", "NHÃN"), ("GINGER", "GỪNG"),
                      ("PASSION", "CHANH DÂY"), (r"PITAYA|DRAGON|\bWHITE\b|\bRED\b", "THANH LONG"), ("AVOCADO", "BƠ"),
                      ("SWEET POTATO", "KHOAI LANG"))
_EPOCH = dt.date(1899, 12, 30)   # ngày số 0 của Google Sheets
_LAST_SERIAL = (dt.date(9999, 12, 31) - _EPOCH).days


def cell_text(value: Any) -> str:
    """Ô thành chữ; số nguyên không kèm ".0"."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def date_text(value: Any) -> str:
    """Ô ngày: số ngày của Sheet thành dd/mm/yyyy, số 0 là 30/12/1899 như CONT_NGUON hiện; chữ gõ tay ("13/11/2026") giữ nguyên
    để parse_date đọc như trước."""
    if isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value <= _LAST_SERIAL:
        return (_EPOCH + dt.timedelta(days=int(value))).strftime("%d/%m/%Y")
    return cell_text(value)


def header_name(value: Any) -> str:
    return connector._SPACE_RE.sub(" ", unicodedata.normalize("NFC", cell_text(value))).strip().upper()


def _cell(grid: list[list[Any]], r: int, c: int) -> Any:
    return grid[r][c] if r < len(grid) and c < len(grid[r]) else None


def text_grid(shown: list[list[Any]], raw: list[list[Any]]) -> list[list[str]]:
    """Lưới chữ như CONT_NGUON hiện: chữ hiển thị (`shown`), riêng cột có tên bắt đầu "NGÀY" lấy số ngày gốc (`raw`) ra dd/mm/yyyy."""
    if not shown:
        return []
    dates = {i for i, cell in enumerate(shown[0]) if header_name(cell).startswith("NGÀY")}
    grid = [[cell_text(cell) for cell in shown[0]]]
    for r in range(1, max(len(shown), len(raw))):
        width = max(len(shown[r]) if r < len(shown) else 0, len(raw[r]) if r < len(raw) else 0)
        grid.append([date_text(_cell(raw, r, c)) if c in dates else cell_text(_cell(shown, r, c)) for c in range(width)])
    return grid


def clean_owner(text: str) -> str:
    """TRIM(CLEAN(SUBSTITUTE(ô, CHAR(160), " "))) của CONT_NGUON: bỏ ký tự điều khiển, gộp dấu cách."""
    return re.sub(" +", " ", re.sub(r"[\x00-\x1f]", "", text.replace("\xa0", " "))).strip()


def commodity(product_name: str) -> str:
    text = re.sub(" +", " ", product_name).strip(" ").upper()
    if not text:
        return "(CHƯA GHI)"
    # re.ASCII: \b như RE2 của Google Sheets.
    return next((name for pattern, name in COMMODITY_KEYWORDS if re.search(pattern, text, re.ASCII)), "KHÁC")


def month_tabs(titles: list[str]) -> list[str]:
    """Tab tháng từ FIRST_MONTH, xếp theo tháng. Hai tab cùng tháng thì dừng: đọc cả hai là mọi chuyến tháng đó thành trùng."""
    found: dict[tuple[int, int], str] = {}
    for title in titles:
        match = MONTH_TAB.fullmatch(title.strip())
        if not match or not 1 <= int(match[1]) <= 12 or (int(match[2]), int(match[1])) < FIRST_MONTH:
            continue
        key = (int(match[2]), int(match[1]))
        if key in found:
            raise ValueError(f"booking month tab repeated: {title.strip()}")
        found[key] = title
    return [found[key] for key in sorted(found)]


def parse_month_rows(tab: str, grid: list[list[str]]) -> tuple[list[dict[str, Any]], set[str]]:
    """Dòng chuyến của một tab tháng từ lưới `text_grid` (chưa gán source_row và trạng thái) và các cột tùy chọn tab có."""
    if len(grid) < 2:   # tab mới tạo chưa có dòng: không có chuyến, không phải lỗi
        return [], set()
    header = [header_name(cell) for cell in grid[0]]
    if any(name not in header for name in SEA_COLUMNS.values()):
        raise ValueError(f"booking tab header mismatch: {tab.strip()}")
    index = {field: header.index(name) for field, name in SEA_COLUMNS.items()}
    extra = {field: next(i for i, name in enumerate(header) if re.fullmatch(pattern, name))
             for field, pattern in SEA_OPTIONAL.items() if any(re.fullmatch(pattern, name) for name in header)}
    rows = []
    for line, raw in enumerate(grid[1:], start=2):
        cell = {field: raw[i] if i < len(raw) else "" for field, i in {**index, **extra}.items()}
        container, owner = connector.normalize_container(cell["container"]), clean_owner(cell["owner"])
        if not (container or owner or cell["date"]):
            continue
        kind = commodity(cell["product_name"])
        rows.append({
            "source_row": 0, "container": container, "carrier": cell["carrier"].strip(),
            "source_date": cell["date"].strip(), "event_date": connector.parse_date(cell["date"]),
            "origin": cell["origin"].strip(), "destination": cell["destination"].strip(),
            "booking": connector._SPACE_RE.sub("", cell["booking"].strip().upper()), "shipper": cell["shipper"].strip(),
            "customer_name": owner, "durian_type": connector.durian_type(cell["product_name"], kind), "commodity": kind,
            "source_tab": tab, "source_line": str(line), "source_flag": "",
            **{field: cell.get(field, "").strip() for field in connector.OPTIONAL_SOURCE_COLUMNS},
        })
    return rows, set(extra)


def _get_json(url: str, access_token: str, opener: Callable[..., Any]) -> dict[str, Any]:
    request = urllib.request.Request(url, headers={"Authorization": f"Bearer {access_token}"})
    with opener(request, timeout=60) as response:
        return json.loads(response.read().decode("utf-8"))


def _check_id(spreadsheet_id: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9_-]+", spreadsheet_id or ""):
        raise ValueError("invalid spreadsheet ID")
    return spreadsheet_id


def sheet_titles(spreadsheet_id: str, access_token: str, opener: Callable[..., Any]) -> list[str]:
    payload = _get_json(f"{API}/{_check_id(spreadsheet_id)}?fields=sheets.properties.title", access_token, opener)
    return [sheet["properties"]["title"] for sheet in payload.get("sheets", [])]


RENDERS = {"shown": [("valueRenderOption", "FORMATTED_VALUE")],
           "raw": [("valueRenderOption", "UNFORMATTED_VALUE"), ("dateTimeRenderOption", "SERIAL_NUMBER")]}


def batch_values(spreadsheet_id: str, access_token: str, opener: Callable[..., Any], ranges: list[str],
                 render: str) -> list[list[list[Any]]]:
    """Một lượt values:batchGet theo cách hiện `RENDERS[render]`, đúng thứ tự `ranges`."""
    query = urllib.parse.urlencode([("ranges", item) for item in ranges] + RENDERS[render])
    payload = _get_json(f"{API}/{_check_id(spreadsheet_id)}/values:batchGet?{query}", access_token, opener)
    found = payload.get("valueRanges")
    if not isinstance(found, list) or len(found) != len(ranges):
        raise ValueError("Google Sheets response missing valueRanges")
    return [item.get("values", []) for item in found]


def a1(tab: str, cells: str) -> str:
    return "'" + tab.replace("'", "''") + "'!" + cells


def read_grids(spreadsheet_id: str, access_token: str, opener: Callable[..., Any],
               ranges: list[str]) -> tuple[list[list[list[str]]], list[Any]]:
    """Lưới `text_grid` của từng vùng (hai lượt đọc: chữ hiển thị, giá trị gốc) và dữ liệu đã đọc để tính sha256."""
    shown = batch_values(spreadsheet_id, access_token, opener, ranges, "shown")
    raw = batch_values(spreadsheet_id, access_token, opener, ranges, "raw")
    return [text_grid(s, r) for s, r in zip(shown, raw, strict=True)], [shown, raw]


def _sha256(sources: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(sources, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8")).hexdigest()


def read_booking(booking_id: str, access_token: str, mapping_id: str,
                 opener: Callable[..., Any] = urllib.request.urlopen) -> dict[str, Any]:
    """snapshot.json từ file booking; cùng khóa với `read_source`. Ghép tên khách vẫn đọc WEB_GHEP_KHACH trên `mapping_id`."""
    tabs = month_tabs(sheet_titles(booking_id, access_token, opener))
    if not tabs:
        raise ValueError("booking month tabs missing")
    grids, read = read_grids(booking_id, access_token, opener, [a1(tab, MONTH_RANGE) for tab in tabs])
    rows: list[dict[str, Any]] = []
    present: set[str] = set()
    per_tab: dict[str, int] = {}
    for tab, grid in zip(tabs, grids, strict=True):
        tab_rows, extra = parse_month_rows(tab, grid)
        rows += tab_rows
        present |= extra
        per_tab[tab] = len(tab_rows)
    for number, row in enumerate(rows, start=2):   # như số dòng CONT_NGUON: cùng bộ lọc, cùng thứ tự tab
        row["source_row"] = number
    connector.mark_source_statuses(rows)
    mapping_values = connector._fetch_values(mapping_id, access_token, opener, connector.MAPPING_RANGE)
    return {
        "source": {"spreadsheet_id": booking_id, "range": MONTH_RANGE, "tabs": per_tab},
        "columns": sorted(present),
        "rows": rows,
        "row_count": len(rows),
        "sha256": _sha256({"booking": {"tabs": tabs, "values": read}, "customer_mapping": mapping_values}),
        "customer_aliases": connector.parse_review_mapping(mapping_values),
    }


def read_booking_road(booking_id: str, access_token: str, opener: Callable[..., Any] = urllib.request.urlopen) -> dict[str, Any]:
    """road.json từ tab "CONT BỘ" của file booking; cùng khóa với `read_road`."""
    grids, read = read_grids(booking_id, access_token, opener, [a1(ROAD_TAB, ROAD_RANGE)])
    rows = connector.parse_road_values(grids[0])
    return {"source": {"spreadsheet_id": booking_id, "range": a1(ROAD_TAB, ROAD_RANGE)}, "rows": rows,
            "row_count": len(rows), "sha256": _sha256({"road": read})}
