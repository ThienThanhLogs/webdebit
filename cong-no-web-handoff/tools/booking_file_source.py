"""Giai đoạn 2b (specs/v7-sheet-contract.md): đọc thẳng file booking của đối tác, không qua chuỗi IMPORTRANGE của CHAU_HAO.

Cho ra bản chụp cùng dạng `read_source` (CONT_NGUON → snapshot.json) và `read_road` (CONT_BO → road.json), theo công thức của
tab CONT_NGUON đọc ngày 2/12/2026, để đổi nguồn là thay đổi 0 chuyến READY:

- tab tháng "THÁNG mm/yyyy" từ tháng `FIRST_MONTH`, xếp theo tháng; tab tháng mới tự vào, không phải khai như CAU_HINH; tên tab
  không phân biệt hoa thường, dấu, số 0 đầu, dấu "/", "-" hay "." (`month_key`), vì đối tác gõ tay tên tab mỗi tháng;
- cột tìm theo tên ở dòng 1 (viết hoa, gộp khoảng trắng) vì tab 12/2025 lệch vị trí cột; thiếu cột bắt buộc thì dừng;
- giữ dòng có số cont, chủ hàng hoặc ngày đóng như bộ lọc CONT_NGUON; bảng đếm cuối mỗi tab không có số cont nên thành INVALID;
- chủ hàng là chữ gốc làm sạch như TRIM(CLEAN()) của Sheet; DANH_MUC_KHACH rỗng ngày 2/12/2026 nên không đọc, đổi tên cho web
  vẫn ghi ở WEB_GHEP_KHACH (đọc từ CHAU_HAO như trước);
- mặt hàng theo từ khóa ở cột TEN HANG (`COMMODITY_KEYWORDS`, chép từ CAU_HINH cột X:Y);
- ô đọc chữ hiển thị (FORMATTED_VALUE): IMPORTRANGE mang cả định dạng số sang, nên ô chữ mà Sheet tự hiểu thành ngày (nhiệt độ
  "7/30", chủ hàng gõ như ngày) hiện ở CONT_NGUON đúng như ở file booking; riêng cột "NGÀY…" đọc giá trị gốc (UNFORMATTED_VALUE,
  ngày là số) rồi đổi ra dd/mm/yyyy như cột ngày của CONT_NGUON, kể cả số 0 thành 30/12/1899 ở bảng đếm cuối tab;
- tên tàu, ETD, ETA (DEBIT-NOTE-08): đối tác chỉ ghi ở dòng đầu nhóm cùng tàu, các dòng dưới lấy theo nhóm (`follow_ship`); ETD, ETA
  cũng đọc giá trị gốc vì chữ hiển thị là "4.11", không có năm;
- hai lượt đọc đó không cùng một lúc: cột "SỐ CONT" của hai lượt phải khớp từng dòng, không thì file vừa chèn, xóa hay xếp lại dòng
  giữa hai lượt và ghép lại sẽ gán ngày của dòng này cho chuyến khác; đọc lại một lần, vẫn lệch thì dừng (`read_grids`).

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
from collections.abc import Callable, Collection
from typing import Any

import webdebit_export_connector as connector

API = "https://sheets.googleapis.com/v4/spreadsheets"
# Tháng đầu: như dòng đầu danh sách tab của CAU_HINH và WINDOW["BIEN"] của v7_booking_check (2/12/2026).
FIRST_MONTH = (2025, 12)
# Tên tab tháng sau khi bỏ dấu, viết hoa (`month_key`): "THÁNG 12/2026", "Tháng 01/2027", "THANG 1-2027" đều là một tháng.
MONTH_TAB = re.compile(r"THANG\s*(\d{1,2})\s*[/.-]\s*(\d{4})")
CONTAINER_HEADER = "SỐ CONT"   # cột so giữa các lượt đọc; có ở cả tab tháng lẫn tab "CONT BỘ"
# BOOKING-GACH-01: dòng bị gạch ngang là chuyến đã hủy, khi mọi ô có chữ ở ba cột này đều gạch (có ở cả tab tháng lẫn "CONT BỘ").
STRUCK_HEADERS = (CONTAINER_HEADER, "CHỦ HÀNG", "NGÀY ĐÓNG HÀNG")
STRUCK_FIELDS = "sheets(properties(title),data(startColumn,rowData(values(formattedValue,effectiveFormat(textFormat(strikethrough))))))"
READ_ATTEMPTS = 2   # file đổi giữa các lượt đọc thì đọc lại tất cả một lần
MONTH_RANGE = "A1:AZ"   # như IMPORTRANGE của CONT_NGUON
ROAD_TAB, ROAD_RANGE = "CONT BỘ", "A1:X"   # như IMPORTRANGE của CONT_BO
# Cột bắt buộc của tab tháng, đủ ở cả 13 tab 12/2025–12/2026 (đo 2/12/2026). Tên sau khi viết hoa, gộp khoảng trắng.
SEA_COLUMNS = {"container": "SỐ CONT", "owner": "CHỦ HÀNG", "date": "NGÀY ĐÓNG HÀNG", "booking": "BOOKING",
               "shipper": "SHIPPER", "carrier": "HÃNG TÀU", "origin": "KHO", "destination": "CẢNG ĐẾN",
               "product_name": "TEN HANG"}
# Cột tùy chọn (`OPTIONAL_SOURCE_COLUMNS`), mẫu tên như công thức CONT_NGUON: "TEM/VENT" ở tab cũ, "TEMP/VENT" ở tab mới;
# cột giá là "GIÁ + NEO + ĐIỆN + GHÉP" (không bắt "ĐƠN GIÁ/…").
SEA_OPTIONAL = {"nha_xe": r"NHÀ XE", "seal": r"SỐ SEAL", "nhiet_do": r"TEMP?/VENT.*", "ten_tau": r"TÊN TÀU",
                "booking_price": r"GIÁ( \+.*)?", "consignee": r"CONSIGNEE"}
# DEBIT-NOTE-08: ETD, ETA của tab tháng, chỉ để tính `vessel`, `etd`, `eta` của dòng; tab thiếu cột thì để trống.
SHIP_DATES = {"etd": "ETD", "eta": "ETA"}
# Ô TÊN TÀU còn là chỗ đối tác ghi chú ("DELAY 17-19/11", "SOONER 29-28/11", "MỚI ADD", "CÓ HOÁ ĐƠN ĐẦU VÀO"). Tên tàu thật luôn là chữ
# không dấu và kết thúc bằng số chuyến có chữ số ("WAN HAI 283 N122"); đo cả 13 tab 12/2025–12/2026 ngày 16/12/2026.
VESSEL = re.compile(r"[A-Z0-9][A-Z0-9 ./&'-]* (?=[A-Z0-9./-]*\d)[A-Z0-9./-]{2,}")
VESSEL_NOTE = re.compile(r"^(DELAY|SOONER|EARLY|HOLD|ADD|PKL|XK|UTXK)\b|\d ?[-/] ?\d+ ?/ ?\d")
# Dòng lấy theo nhóm chỉ nhận khi tàu chạy từ ngày đóng hàng tới 21 ngày sau; ngoài khoảng đó là nhóm mới chưa ai điền tàu.
SHIP_LEAD_DAYS = 21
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
    """Lưới chữ như CONT_NGUON hiện: chữ hiển thị (`shown`), riêng cột có tên bắt đầu "NGÀY" và ETD, ETA lấy số ngày gốc (`raw`) ra
    dd/mm/yyyy."""
    if not shown:
        return []
    dates = {i for i, cell in enumerate(shown[0]) if header_name(cell).startswith("NGÀY") or header_name(cell) in SHIP_DATES.values()}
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


def month_key(title: str) -> tuple[int, int] | None:
    """(năm, tháng) của tab tháng; tên khác hẳn dạng "THÁNG m/yyyy" (bản sao, tab tổng hợp) thì None.

    Bỏ dấu, viết hoa trước khi so: đối tác gõ tay tên tab mỗi tháng, gõ "Tháng 01/2027" hay "THANG 1-2027" mà máy bỏ qua là cả tháng
    không vào web, chỉ máy canh báo sau vài ngày."""
    plain = "".join(ch for ch in unicodedata.normalize("NFD", title) if not unicodedata.combining(ch))
    match = MONTH_TAB.fullmatch(plain.strip().upper())
    if not match or not 1 <= int(match[1]) <= 12:
        return None
    return int(match[2]), int(match[1])


def month_tabs(titles: list[str]) -> list[str]:
    """Tab tháng từ FIRST_MONTH, xếp theo tháng. Hai tab cùng tháng thì dừng: đọc cả hai là mọi chuyến tháng đó thành trùng."""
    found: dict[tuple[int, int], str] = {}
    for title in titles:
        key = month_key(title)
        if key is None or key < FIRST_MONTH:
            continue
        if key in found:
            raise ValueError(f"booking month tab repeated: {title.strip()}")
        found[key] = title
    return [found[key] for key in sorted(found)]


def vessel_name(text: str) -> str:
    """Tên tàu kèm số chuyến ("WAN HAI 283 N122"); ô trống hay ghi chú thì chuỗi rỗng."""
    name = header_name(text)
    return name if VESSEL.fullmatch(name) and not VESSEL_NOTE.search(name) else ""


def follow_ship(group: dict[str, Any] | None, cell: dict[str, str]) -> tuple[dict[str, Any], dict[str, str]]:
    """Nhóm cùng tàu sau dòng này và tên tàu, ETD, ETA của chính dòng (DEBIT-NOTE-08).

    Đối tác xếp các dòng cùng tàu liền nhau, ghi tên tàu và ETD ở dòng đầu, ghi ETA lại khi cảng đến khác. Nhóm mới bắt đầu ở dòng có
    tên tàu khác, đổi hãng tàu, hay tự ghi ETD khác (tàu khác chưa ghi tên). ETA chỉ theo dòng cùng cảng đến. Không chắc thì để trống."""
    name, carrier, port = vessel_name(cell["ten_tau"]), header_name(cell["carrier"]), header_name(cell["destination"])
    etd, eta = connector.parse_date(cell["etd"]) or "", connector.parse_date(cell["eta"]) or ""
    if (group is None or group["carrier"] != carrier or (name and name != group["vessel"])
            or (etd and group["etd"] and etd != group["etd"])):
        group = {"carrier": carrier, "vessel": name, "etd": "", "eta": {}}
    group["etd"] = group["etd"] or etd
    if eta:
        group["eta"][port] = eta
    ship = {"vessel": group["vessel"], "etd": group["etd"], "eta": group["eta"].get(port, "")}
    if not (name or etd):
        packed = connector.parse_date(cell["date"])
        lead = (dt.date.fromisoformat(ship["etd"]) - dt.date.fromisoformat(packed)).days if ship["etd"] and packed else -1
        if not 0 <= lead <= SHIP_LEAD_DAYS:
            ship = {"vessel": "", "etd": "", "eta": eta}
    return group, ship


def parse_month_rows(tab: str, grid: list[list[str]], struck: Collection[int] = ()) -> tuple[list[dict[str, Any]], set[str]]:
    """Dòng chuyến của một tab tháng từ lưới `text_grid` (chưa gán source_row và trạng thái) và các cột tùy chọn tab có.

    `struck`: số dòng trên tab bị gạch ngang (`struck_lines`); dòng đó mang `struck` để `mark_source_statuses` đặt CANCELLED."""
    if len(grid) < 2:   # tab mới tạo chưa có dòng: không có chuyến, không phải lỗi
        return [], set()
    header = [header_name(cell) for cell in grid[0]]
    if any(name not in header for name in SEA_COLUMNS.values()):
        raise ValueError(f"booking tab header mismatch: {tab.strip()}")
    index = {field: header.index(name) for field, name in SEA_COLUMNS.items()}
    extra = {field: next(i for i, name in enumerate(header) if re.fullmatch(pattern, name))
             for field, pattern in SEA_OPTIONAL.items() if any(re.fullmatch(pattern, name) for name in header)}
    ship_dates = {field: header.index(name) for field, name in SHIP_DATES.items() if name in header}
    blank = dict.fromkeys(("ten_tau", *SHIP_DATES), "")
    rows, group = [], None
    for line, raw in enumerate(grid[1:], start=2):
        cell = {**blank, **{field: raw[i] if i < len(raw) else "" for field, i in {**index, **extra, **ship_dates}.items()}}
        group, ship = follow_ship(group, cell)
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
            **ship,
            **({"struck": True} if line in struck else {}),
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


def moved_line(shown: list[list[Any]], raw: list[list[Any]]) -> int | None:
    """Số dòng trên tab đầu tiên mà cột "SỐ CONT" của hai lượt đọc khác nhau, hoặc None khi khớp.

    Chỉ so ô có giá trị gốc là chữ (số cont luôn là chữ), sau khi chuẩn hóa như khóa chuyến (`normalize_container`: bỏ khoảng trắng,
    viết hoa): ô nhãn ở bảng đếm cuối tab có định dạng kiểu kế toán, chữ hiển thị đệm dấu cách hai đầu (đo trên file thật 2/12/2026).
    Chèn, xóa hay xếp lại dòng giữa hai lượt làm các dòng phía dưới lệch nhau; chèn, xóa cột thì ô tiêu đề ở vị trí đó lệch. Dòng thêm
    ở cuối không làm lệch dòng nào nên không chặn. Không có cột "SỐ CONT" thì không so được: bước đọc tiêu đề sau đó tự dừng."""
    header = [header_name(cell) for cell in shown[0]] if shown else []
    if CONTAINER_HEADER not in header:
        return None
    column = header.index(CONTAINER_HEADER)
    for r in range(min(len(shown), len(raw))):
        value = _cell(raw, r, column)
        if (isinstance(value, str) and connector.normalize_container(cell_text(_cell(shown, r, column)))
                != connector.normalize_container(value)):
            return r + 1
    return None


def column_letter(index: int) -> str:
    return (chr(64 + index // 26) if index >= 26 else "") + chr(65 + index % 26)


def struck_columns(spreadsheet_id: str, access_token: str, opener: Callable[..., Any], tabs: list[str],
                   shown: list[list[list[Any]]]) -> list[dict[str, list[dict[str, Any]]]]:
    """Ô (chữ, định dạng gạch ngang) của các cột STRUCK_HEADERS ở từng tab, đủ số dòng của lượt đọc chữ (BOOKING-GACH-01).

    `values:batchGet` không trả định dạng, nên đọc bằng `spreadsheets.get` với đúng ba cột. Tab trống hay thiếu cột thì bỏ qua: bước đọc
    tiêu đề sau đó tự dừng. Google bỏ `startColumn` khi là cột A."""
    columns = [{name: header.index(name) for name in STRUCK_HEADERS if name in header}
               for grid in shown for header in [[header_name(cell) for cell in grid[0]] if len(grid) > 1 else []]]
    ranges = [a1(tab, f"{column_letter(c)}1:{column_letter(c)}{len(grid)}")
              for tab, grid, found in zip(tabs, shown, columns, strict=True) for c in found.values()]
    if not ranges:
        return [{} for _ in tabs]
    query = urllib.parse.urlencode([("ranges", item) for item in ranges] + [("fields", STRUCK_FIELDS)])
    payload = _get_json(f"{API}/{_check_id(spreadsheet_id)}?{query}", access_token, opener)
    by_tab = {sheet["properties"]["title"]: {block.get("startColumn", 0): block.get("rowData", []) for block in sheet.get("data", [])}
              for sheet in payload.get("sheets", [])}
    out, texts = [], []
    for tab, found in zip(tabs, columns, strict=True):
        blocks = by_tab.get(tab, {})
        if any(c not in blocks for c in found.values()):   # không biết ô nào bị gạch thì dừng, không coi là không gạch
            raise ValueError(f"booking tab format missing: {tab.strip()}")
        cells = {name: [(row.get("values") or [{}])[0] for row in blocks[c]] for name, c in found.items()}
        texts += [cell for column in cells.values() for cell in column if str(cell.get("formattedValue") or "").strip()]
        out.append(cells)
    # File thật ghi rõ gạch hay không ở mọi ô có chữ (đo 23/12/2026): không ô nào ghi thì là câu trả lời thiếu, cũng dừng.
    if texts and not any("strikethrough" in ((cell.get("effectiveFormat") or {}).get("textFormat") or {}) for cell in texts):
        raise ValueError("booking formats missing")
    return out


def struck_lines(cells: dict[str, list[dict[str, Any]]]) -> list[int]:
    """Số dòng trên tab bị gạch ngang: mọi ô có chữ ở các cột STRUCK_HEADERS đều gạch. Gạch lẻ một ô hay vài chữ trong ô thì không tính
    (Google chỉ đặt `strikethrough` của ô khi cả ô bị gạch). Dòng tiêu đề không tính."""
    out = []
    for r in range(1, max(map(len, cells.values()), default=0)):
        row = [column[r] for column in cells.values() if r < len(column) and str(column[r].get("formattedValue") or "").strip()]
        if row and all(((cell.get("effectiveFormat") or {}).get("textFormat") or {}).get("strikethrough") for cell in row):
            out.append(r + 1)
    return out


def struck_moved_line(grid: list[list[Any]], cells: dict[str, list[dict[str, Any]]]) -> int | None:
    """Như `moved_line`, giữa lượt đọc chữ và lượt đọc định dạng: lệch dòng là gạch nhầm chuyến khác."""
    if CONTAINER_HEADER not in cells:
        return None
    column = [header_name(cell) for cell in grid[0]].index(CONTAINER_HEADER)
    found = cells[CONTAINER_HEADER]
    for r in range(len(grid)):
        text = found[r].get("formattedValue") if r < len(found) else ""
        if connector.normalize_container(cell_text(_cell(grid, r, column))) != connector.normalize_container(cell_text(text)):
            return r + 1
    return None


def read_grids(spreadsheet_id: str, access_token: str, opener: Callable[..., Any], tabs: list[str],
               cells: str) -> tuple[list[list[list[str]]], list[list[int]], list[Any]]:
    """Lưới `text_grid` của vùng `cells` ở từng tab, số dòng bị gạch ngang của từng tab và dữ liệu đã đọc để tính sha256.

    Ba lượt đọc (chữ hiển thị, giá trị gốc, định dạng) cách nhau vài giây; người nhập sửa file ở giữa thì cột "SỐ CONT" lệch
    (`moved_line`, `struck_moved_line`): đọc lại tất cả, quá READ_ATTEMPTS vẫn lệch thì dừng, bản chụp trước giữ nguyên, lượt timer sau
    đọc lại."""
    ranges = [a1(tab, cells) for tab in tabs]
    for _ in range(READ_ATTEMPTS):
        shown = batch_values(spreadsheet_id, access_token, opener, ranges, "shown")
        raw = batch_values(spreadsheet_id, access_token, opener, ranges, "raw")
        moved = [(item, line) for item, s, r in zip(ranges, shown, raw, strict=True) if (line := moved_line(s, r))]
        if moved:
            continue
        formats = struck_columns(spreadsheet_id, access_token, opener, tabs, shown)
        moved = [(item, line) for item, s, f in zip(ranges, shown, formats, strict=True) if (line := struck_moved_line(s, f))]
        if not moved:
            struck = [struck_lines(found) for found in formats]
            return [text_grid(s, r) for s, r in zip(shown, raw, strict=True)], struck, [shown, raw, struck]
    item, line = moved[0]
    raise ValueError(f"booking file changed between reads: {item} row {line}")


def _sha256(sources: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(sources, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8")).hexdigest()


def read_booking(booking_id: str, access_token: str, mapping_id: str,
                 opener: Callable[..., Any] = urllib.request.urlopen) -> dict[str, Any]:
    """snapshot.json từ file booking; cùng khóa với `read_source`. Ghép tên khách vẫn đọc WEB_GHEP_KHACH trên `mapping_id`."""
    tabs = month_tabs(sheet_titles(booking_id, access_token, opener))
    if not tabs:
        raise ValueError("booking month tabs missing")
    grids, struck, read = read_grids(booking_id, access_token, opener, tabs, MONTH_RANGE)
    rows: list[dict[str, Any]] = []
    present: set[str] = set()
    per_tab: dict[str, int] = {}
    for tab, grid, lines in zip(tabs, grids, struck, strict=True):
        tab_rows, extra = parse_month_rows(tab, grid, lines)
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
    grids, struck, read = read_grids(booking_id, access_token, opener, [ROAD_TAB], ROAD_RANGE)
    rows = connector.parse_road_values(grids[0], struck[0])
    for row in rows:   # DOANH-THU-01: như chuyến biển, để tách sầu riêng tươi và đông lạnh
        if "product_name" in row:
            name = row.pop("product_name")
            row["commodity"] = commodity(name)
            row["durian_type"] = connector.durian_type(name, row["commodity"])
    return {"source": {"spreadsheet_id": booking_id, "range": a1(ROAD_TAB, ROAD_RANGE)}, "rows": rows,
            "row_count": len(rows), "sha256": _sha256({"road": read})}
