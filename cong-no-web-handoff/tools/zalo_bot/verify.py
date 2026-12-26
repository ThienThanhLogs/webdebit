"""Bộ kiểm số (ZALO-BOT-01 Phần 4): số trong câu trả lời phải lấy đúng từ kết quả công cụ của chính lượt đó.

1. **Điền chỗ trống.** Model không gõ số tiền mà viết `{t2.tong_no_vnd}` hay `{t1.rows.0.no_vnd}`: kết quả công cụ thứ 2, đường
   dẫn trong JSON (số là vị trí trong danh sách). Bot điền giá trị; trường `*_vnd` là tiền, định dạng như web (`1.234.567 đ`);
   phần tử của danh sách hay bảng tiền (`{t2.theo_han_vnd.3}`, `{t1.theo_thang_vnd.11}`) cũng là tiền (`placeholder_kind`).
   Chỉ trích được các loại trường trong danh sách cho phép (`field_kind`): tiền, tên sổ, ngày/tháng, số đếm, tỉ lệ. Trường
   chữ khác (tên trò chuyện Zalo, lý do, tóm tắt…) không trích được, để chữ người ngoài đặt không đi qua chỗ trống mà né bộ kiểm.
   Chỗ trống trỏ tới trường không có hay không được phép thì bản nháp bị trả lại.
2. **Kiểm mọi số còn lại theo danh sách trắng.** Chữ được chuẩn hóa trước (bỏ dấu, chữ số toàn khổ, nhóm bằng `.`, `,`, khoảng
   trắng hay `'`), rồi mỗi số phải thuộc một trường hợp được phép:
   - số có đơn vị tiền (`đ`, `đồng`, `VND`) hay đơn vị lớn (`nghìn`, `k`, `triệu`, `tr`, `trđ`, `M`, `tỷ`, `tỉ`, `B`, kể cả viết
     liền `1tỷ2`) phải bằng một giá trị tiền trong kết quả công cụ; số làm tròn phải có ít nhất hai chữ số có nghĩa, có chữ
     "khoảng/gần/hơn…" ngay trước và đúng chiều ("hơn" thì số thật không nhỏ hơn, "gần" thì không lớn hơn); `0 đ` gõ tay luôn bị
     chặn (số 0 phải là chỗ trống); số âm gõ tay phải có đúng giá trị âm đó;
   - số nhóm chữ số không kèm đơn vị, và số trơn từ 4 chữ số, phải trùng một giá trị trong kết quả công cụ (năm 2000–2099 được);
   - số nhỏ (tới 3 chữ số) trơn phải trùng một số trong kết quả công cụ (kể cả số tháng của trường tháng/ngày "2026-09"), hoặc
     đứng cạnh từ đếm ("3 chuyến", "tháng 10", "mùng 1", "lúc 15", "3 đến 6 tháng");
   - phần trăm phải trùng một tỉ lệ trong kết quả công cụ (công cụ `tinh`).
   Phần bot vừa điền từ trường tiền và tên được che trước khi kiểm; ngày, giờ dạng dd/mm/yyyy, hh:mm(:ss), yyyy-mm-dd cũng được che.
   Tên sổ có chữ số mà model gõ lại đúng như trường tên trong kết quả công cụ cũng được che (`name_patterns`, 4/12/2026), và số
   thứ tự đầu dòng ("1. ", "2) ") không phải số liệu. Từ 25/12/2026 cũng qua: ngày đầu của khoảng ngày ("21–25/12", `_day_ranges`),
   và số tới 3 chữ số trong ngoặc kép nhắc lại tên người hỏi gõ mà tìm chưa ra sổ, khi câu không có số tiền nào (`_echoes`). Hai chỗ
   đó không áp cho số có đơn vị tiền, số nhóm chữ số, số từ 4 chữ số.

Giới hạn (spec Phần 4): bộ kiểm chặn số không có nguồn, không bắt được số thật đặt sai chỗ khi model chọn sai trường; dòng
"Sổ: …" và "Kỳ: …" bot tự thêm (model.py) để người đọc thấy số đó của sổ nào, kỳ nào.
"""

from __future__ import annotations

import datetime as dt
import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

from .ten_khach import own_words

VN = ZoneInfo("Asia/Ho_Chi_Minh")
PLACEHOLDER = re.compile(r"\{t(\d{1,2})((?:\.[A-Za-z0-9_]{1,40}){1,6})\}")
# Đơn vị lớn, viết trên chữ đã bỏ dấu: trđ → trd, tỷ → ty.
UNITS = {"nghin": 10**3, "ngan": 10**3, "k": 10**3, "trieu": 10**6, "trd": 10**6, "tr": 10**6, "m": 10**6,
         "ty": 10**9, "ti": 10**9, "b": 10**9}
# Chữ trước số làm tròn: hai phía, hay một phía (hơn/trên: số thật ≥ số ghi; gần/dưới: số thật ≤ số ghi).
APPROX = re.compile(r"(khoảng|khoang|xấp xỉ|xap xi|chừng|tầm|cỡ|độ|gần|gan|dưới|duoi|hơn|hon|trên|tren)\s*$")
ABOVE = ("hơn", "hon", "trên", "tren")
BELOW = ("gần", "gan", "dưới", "duoi")
DATE = re.compile(r"\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:[+-]\d{2}:\d{2}|Z)?)?\b|\b\d{1,2}/\d{1,2}(?:/\d{2,4})?\b"
                  r"|\b\d{1,2}/\d{4}\b|\b\d{1,2}:\d{2}(?::\d{2})?\b|\b\d{4}-\d{2}\b")
NUMBER = re.compile(
    r"(?<![\w.,'’])(-\s?)?"
    r"(\d{1,3}(?:([.,'’ ])\d{3})(?:\3\d{3})*(?![\d])|\d+(?:[.,]\d+)?)"     # nhóm 3 chữ số cùng một dấu, hoặc số trơn/thập phân
    r"(?:\s*(nghin|ngan|trieu|trd|tr|ty|ti|k|m|b)(?:(\d{1,3})(?![\d.,])|(?![a-z])))?")
CURRENCY = re.compile(r"\s*(đồng|vnđ|vnd|đ|dong|d)(?![a-zà-ỹđ0-9])")
AMOUNT_AFTER = re.compile(r"\s*(triệu|trieu|tỷ|tỉ|ty|nghìn|ngàn|nghin|tr|k|đồng|đ|vnd)(?![a-zà-ỹđ])")
# Số tiền viết bằng chữ ("năm trăm triệu"): đơn vị lớn có dấu đứng một mình, không sau chữ số. "tỉ lệ" không phải tiền.
SCALE_WORD = re.compile(r"(?<![a-zà-ỹđ])(triệu|tỷ|tỉ(?! lệ)|nghìn|ngàn)(?![a-zà-ỹđ])")
PERCENT = re.compile(r"\s*(%|phần trăm|phan tram)")
COUNT_AFTER = re.compile(
    r"\s*(chuyen|khach|so|phieu|thang|ngay|tuan|nam|gio|phut|giay|lan|cont|container|xe|tai xe|nguoi|tin|nhom|muc|dong|hang|"
    r"cau|viec|booking|buoc|ky|lo|tab|tieng|cot|loai|mat hang|file|trang|thao tac|dieu chinh|khoan|cuoc|bang|ban|"
    r"loi|canh bao|van de|tac vu|dich vu|luot|h)(?![a-z])")
# "2 chỗ cần xem": so trên chữ còn dấu, vì bỏ dấu thì "chỗ" lẫn với "cho" ("trả 300 cho khách" không phải số đếm).
COUNT_AFTER_MARKED = re.compile(r"\s*chỗ(?![a-zà-ỹđ])")
# Khoảng hai số nhỏ trước từ đếm ("trễ 3–6 tháng", "1-2 chuyến", "3 đến 6 tháng"): số đầu khoảng cũng là số đếm.
RANGE_AFTER = re.compile(r"\s*(?:[-–—]|den|toi)\s*\d{1,3}(?![\d.,])")
# "mùng 1", "lúc 15", "11 giờ 38" (12/12/2026: 9 bản nháp bị trả lại vì giờ, ngày âm lịch viết kiểu này). "giờ" chỉ sau một số: "giờ còn
# 300" (giờ là bây giờ) vẫn kiểm.
COUNT_BEFORE = re.compile(r"(thang|ngay|nam|quy|tuan|lan|lan thu|ma|so|top|hang|buoc|muc|ky|thu|phien|tab|trang|nhom|lo|mung|luc|\d\s*gio)\s*$")
# "hạng 11–19", "top 11 - 19": số cuối khoảng thứ hạng (16/12/2026 số 19 bị bắt, câu thành "Chưa chắc số này"). Chỉ thứ hạng.
RANK_RANGE_BEFORE = re.compile(r"(?<![a-z])(top|hang)\s*\d{1,3}\s*(?:[-–—]|den|toi)\s*$")
# Ngày đầu của khoảng ngày viết gọn: "(21–25/12)", "từ 21 đến 25/12". Viết rời thì phải có chữ mở đầu: "nợ 12 – 25/12 trả" không phải.
DAY_RANGE = re.compile(r"(?<![\w.,/:–—-])(\d{1,2})(\s*[-–—]\s*|\s+(?:den|toi)\s+(?:ngay\s+)?)(?=(\d{1,2})/(\d{1,2})(?!\d))")
DAY_LEAD = re.compile(r"(?:\(|(?<![a-z])(?:tu|ngay))\s*$")
# Chữ ngay trước một số làm số đó thành số tiền dù không có đơn vị ("còn nợ 900").
MONEY_BEFORE = re.compile(r"(?<![a-z])(?:no|thieu|tra|thu|con|tien|du|ung|am|la|tong|bang|het|them|duoc|khoang|chung|tam|gan|hon|tren|duoi|"
                          r"toi|den|xap xi)\W*$")
QUOTED = re.compile(r'["“”«]([^"“”«»\n]{1,80})["“”»]')
YEARS = range(2000, 2100)
URL = re.compile(r"(?i)\b(?:https?://|www\.)\S+")
# Số thứ tự đầu dòng của danh sách ("1. Tên", "2) Tên"): không phải số liệu. Chỉ tới 2 chữ số, ngay sau là ". " hay ") ".
LIST_MARK = re.compile(r"[.)][ \t]")
LIST_BULLET = " \t-*•"

# Trường trích được qua chỗ trống (theo tên khóa cuối của đường dẫn).
NAME_FIELDS = frozenset({"ten", "name", "display_name", "customer_name", "mat_hang", "van_chuyen",
                         # Q5 nới 5/12/2026: chữ nghiệp vụ do web, booking hay người nhập đặt (người làm, tài xế, xe, chuyến). Trích
                         # được qua chỗ trống; chép đúng như kết quả thì chữ số trong đó (biển số, số booking) không là số liệu.
                         "actor_name", "ten_day_du", "tai_xe", "bien_so", "so_xe", "container", "cont", "booking", "origin",
                         "destination", "shipper", "carrier", "noi_lay", "noi_ha", "kho", "khach",
                         # nơi của một dòng giá trong bảng giá (`bang_gia`); 7/12/2026 màn bảng giá báo «location» không lên màn được
                         "location",
                         # tên sổ ở từng thao tác của Lịch sử ghi sổ (`viec_da_lam`); 7/12/2026: 3 lần bản nháp bị trả lại vì thiếu
                         "customer",
                         # hình thức phiếu thu (THU TIỀN, CẤN TRỪ, ỨNG TRƯỚC, KHÁC): chữ cố định của web, lên được màn bot dựng
                         "method",
                         # chữ cố định do bot đặt (6/12/2026): cột và khu của thẻ việc (viec_web), vai trò người dùng (nguoi_dung_web),
                         # dịch vụ hay chi hộ của loại phụ phí (loai_phu_phi, 7/12/2026)
                         "cot", "khu", "vai_tro", "loai", "ly_do_xu_ly", "cach_hieu"})
# `last`, `next`: lượt chạy trước, sau của việc định kỳ (`may_chay`); 11/12/2026 bộ chấm thấy bot không nói được giờ lượt kiểm booking.
MONTH_FIELDS = frozenset({"thang", "month", "den_thang_no", "thang_no_cu_nhat"})   # cùng các trường `*_month`; giá trị có thể là ngày mùng 1
# `started`, `ended`: lần chạy của việc định kỳ (`may_chay`); `valid_from`, `valid_to`: hiệu lực dòng bảng giá (`bang_gia`). 12/12/2026: bản
# nháp trỏ các trường này bị trả lại "không trích được", Hermes phải viết lại lần hai.
DATE_FIELDS = frozenset({"thang", "ngay", "tu_ngay", "den_ngay", "den_thang_no", "tra_lan_cuoi", "chuyen_gan_nhat", "thang_no_cu_nhat", "luc",
                         "as_of", "month", "date", "day", "at", "checked_at", "finished_at", "started_at", "last", "next",
                         "started", "ended", "valid_from", "valid_to",
                         # ngày hủy phiếu thu (`bang_thu` `phieu_huy`, `so_khach_thang`): audit bot 18/12/2026
                         "voided_on"})
# Số đếm API đặt tên tiếng Anh (`tong_quan` hôm nay: chuyến, phiếu, phiếu hủy; `bang_thu` tháng: số khách trả). 7/12/2026: bản nháp
# trỏ `tong_thang.customers`, `hom_nay.trips` bị trả lại "không trích được", Hermes phải viết lại lần hai. Số chuyến theo booking, Sheet,
# web, số thiếu, số việc của Báo cáo tháng (`bao_cao_thang` `tong.ALL.web`): 11/12/2026 bộ chấm thấy bot không nói được số chuyến tháng.
COUNT_FIELDS = frozenset({"nam", "tong", "khach_id", "customer_id", "ma_chuyen", "ma_dong_goc", "count", "total", "ready_count", "reapply_count",
                          "customers", "trips", "receipts", "voids", "booking", "sheet", "web", "thieu", "issues",
                          # các cột còn lại của tổng Báo cáo tháng (`v7_month_report.summary`), đều là số chuyến (12/12/2026)
                          "khong_booking", "lech_ngay", "khong_ngay", "chep", "ngoai", "chi_web", "web_thieu", "web_chua", "thieu_web",
                          # số dòng chưa đưa ra ở cuối danh sách đã cắt (`tools.compact`)
                          "con_lai"})


class FillError(ValueError):
    """Chỗ trống trỏ tới trường không có hay không được trích. `str(error)` là chỗ trống đó (kèm lý do), để trả lại model sửa."""


@dataclass(frozen=True)
class Problem:
    # unknown_amount | zero_typed | rounded_without_approx | rounded_too_coarse | unknown_number | unknown_percent
    code: str
    text: str          # đoạn chữ có số bị bắt, để trả lại model


def format_vnd(value: int) -> str:
    sign = "-" if value < 0 else ""
    return f"{sign}{abs(value):,}".replace(",", ".") + " đ"


def strip_urls(text: str) -> str:
    """Bỏ link model tự viết: link duy nhất trong câu trả lời là dòng "Mở:" bot thêm từ kết quả công cụ."""
    return URL.sub("", text)


def field_kind(key: str) -> str | None:
    """Loại trường được trích qua chỗ trống: money | name | date | count | percent; None là không được trích."""
    if key.endswith("_vnd"):
        return "money"
    if key.startswith("tong_so_"):   # tổng của một số đếm (`so_cont_khach.tong_so_cont`)
        return "count"
    if key in NAME_FIELDS:
        return "name"
    if key in DATE_FIELDS or key.endswith(("_luc", "_at", "_date", "_month")) or key.startswith("ngay_"):
        return "date"
    if key.startswith("ti_le") or key.endswith("_pct"):
        return "percent"
    if key in COUNT_FIELDS or key.startswith(("so_", "dem_")) or key.endswith(("_count", "_days", "_so")):
        return "count"
    return None


def placeholder_kind(path: list[str]) -> str | None:
    """Loại trường của một chỗ trống theo đường dẫn. Phần tử của danh sách hay bảng tiền (`theo_han_vnd.3`, `theo_thang_vnd.11`)
    là tiền, như ô màn bot dựng (`man_khoi`); phần tử dưới khóa loại khác thì không trích được, để chữ trong một danh sách tên
    không đi qua chỗ trống mà né bộ kiểm số."""
    if path[-1].isdigit():
        key = next((part for part in reversed(path) if not part.isdigit()), "")
        return "money" if field_kind(key) == "money" else None
    return field_kind(path[-1])


def _lookup(result: object, path: list[str]) -> object:
    node = result
    for part in path:
        if isinstance(node, list) and part.isdigit() and int(part) < len(node):
            node = node[int(part)]
        elif isinstance(node, dict) and part in node:
            node = node[part]
        else:
            raise KeyError(part)
    return node


def _as_vnd(value: object) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, str) and re.fullmatch(r"-?\d{1,18}", value):
        return int(value)
    return None


def format_date(value: object) -> str | None:
    """"2026-10" → "10/2026", "2026-10-05" → "05/10/2026", giờ ISO → "HH:MM dd/mm/yyyy" giờ VN; khác khuôn: None."""
    if not isinstance(value, str):
        return None
    text = value.strip()
    if re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", text):
        return f"{text[5:7]}/{text[:4]}"
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        try:
            return dt.date.fromisoformat(text).strftime("%d/%m/%Y")
        except ValueError:
            return None
    try:
        at = dt.datetime.fromisoformat(text)
    except ValueError:
        return None
    if at.tzinfo is not None:
        at = at.astimezone(VN)
    return at.strftime("%H:%M %d/%m/%Y")


def _render(kind: str, value: object) -> str | None:
    if kind == "money":
        money = _as_vnd(value)
        return format_vnd(money) if money is not None else None
    if kind == "name":
        return value.strip() if isinstance(value, str) and value.strip() else None
    if kind == "date":
        return format_date(value)
    if kind == "count":
        number = _as_vnd(value)
        return str(number) if number is not None else None
    if kind == "percent" and isinstance(value, (int, str)) and not isinstance(value, bool) \
            and re.fullmatch(r"-?\d{1,6}(?:[.,]\d{1,3})?", str(value)):
        return str(value).replace(".", ",")
    return None


def _where(result: object, key: str, index: int) -> str:
    """Chỗ trống trỏ nhầm tầng ("{t1.container}" khi số cont nằm trong `chuyen`): tối đa ba chỗ có trường cùng tên, để model sửa đúng trong lượt
    trả lại duy nhất (16/12/2026: câu "cont này của khách nào" hay thành "Chưa chắc số này")."""
    found: list[str] = []

    def walk(node: object, path: str) -> None:
        items = node.items() if isinstance(node, dict) else enumerate(node) if isinstance(node, list) else ()
        for name, value in items:
            if len(found) < 3 and str(name) == key and not isinstance(value, (dict, list)) and value is not None:
                found.append(f"{{t{index}{path}.{name}}}")
            walk(value, f"{path}.{name}")

    if not key.isdigit():
        walk(result, "")
    return f" (trường này ở {', '.join(found)})" if found else ""


def fill(draft: str, results: list[object]) -> tuple[str, list[tuple[int, int]]]:
    """Điền chỗ trống bằng giá trị trong kết quả công cụ (đánh số từ 1 theo thứ tự gọi). Trả chữ đã điền và các khoảng được
    che khi kiểm số: phần điền từ trường tiền và tên. Ngày, số đếm, tỉ lệ vẫn đi qua bộ kiểm như chữ model viết."""
    out: list[str] = []
    spans: list[tuple[int, int]] = []
    last = 0
    length = 0
    for match in PLACEHOLDER.finditer(draft):
        index, path = int(match.group(1)), match.group(2).lstrip(".").split(".")
        if not 1 <= index <= len(results):
            raise FillError(match.group(0))
        try:
            value = _lookup(results[index - 1], path)
        except KeyError:
            raise FillError(match.group(0) + _where(results[index - 1], path[-1], index)) from None
        kind = placeholder_kind(path)
        if kind is None:
            raise FillError(f"{match.group(0)} (trường này không trích được; tiền, tên sổ, ngày, số đếm mới được)")
        if kind == "name" and path[-1] in COUNT_FIELDS and isinstance(value, int) and not isinstance(value, bool):
            kind = "count"   # `booking`: số booking (chữ) ở chuyến, số chuyến theo booking (số) ở Báo cáo tháng
        if kind == "date" and (path[-1] in MONTH_FIELDS or path[-1].endswith("_month")) and isinstance(value, str) \
                and re.fullmatch(r"\d{4}-\d{2}-01", value.strip()):
            value = value.strip()[:7]   # tháng lưu là ngày mùng 1 (`debt_month`): "08/2026", không "từ tháng 01/08/2026" (12/12/2026)
        text = _render(kind, value) if not isinstance(value, (dict, list)) else None
        if text is None:
            raise FillError(match.group(0))
        before = draft[last:match.start()]
        out.append(before)
        length += len(before)
        out.append(text)
        if kind in ("money", "name"):
            spans.append((length, length + len(text)))
        length += len(text)
        last = match.end()
    out.append(draft[last:])
    return "".join(out), spans


def money_at(value: object, results: list, kind: str = "money") -> int | None:
    """Số tiền mà một chỗ trống trỏ tới (`{t1.no_vnd}`, model hay viết thiếu ngoặc `t1.no_vnd`); None khi `value` không phải chỗ
    trống, trỏ tới trường không có hay không phải tiền. Cho tham số của `tinh`: cùng cách trỏ với câu trả lời."""
    text = value.strip() if isinstance(value, str) else ""
    match = PLACEHOLDER.fullmatch(text if text.startswith("{") else "{" + text + "}")
    if match is None or not 1 <= int(match.group(1)) <= len(results):
        return None
    path = match.group(2).lstrip(".").split(".")
    try:
        return _as_vnd(_lookup(results[int(match.group(1)) - 1], path)) if placeholder_kind(path) == kind else None
    except KeyError:
        return None


def count_at(value: object, results: list) -> int | None:
    """Số đếm mà một chỗ trống trỏ tới (`{t1.ngay.count}`, `{t2.so_phieu_huy}`), cho `tinh` cộng trừ số đếm; None như `money_at`."""
    return money_at(value, results, "count")


def collect_values(results: Iterable[object]) -> tuple[set[int], set[int]]:
    """(giá trị tiền, mọi số nguyên) có trong kết quả công cụ, trị tuyệt đối: tiền là trường `*_vnd`; số nguyên gồm cả số đếm, mã."""
    money, numbers, _signed, _percents = _collect(results)
    return money, numbers


def _collect(results: Iterable[object]) -> tuple[set[int], set[int], set[int], set[Decimal]]:
    money: set[int] = set()
    numbers: set[int] = set()
    signed: set[int] = set()
    percents: set[Decimal] = set()

    def walk(node: object, key: str = "") -> None:
        if isinstance(node, dict):
            for child_key, child in node.items():
                walk(child, str(child_key))
        elif isinstance(node, list):
            for child in node:
                walk(child, key)
        else:
            if field_kind(key) == "percent" and isinstance(node, (int, str)) and not isinstance(node, bool):
                number = _decimal(str(node))
                if number is not None:
                    percents.add(abs(number))
            if field_kind(key) == "date" and isinstance(node, str):
                # Tháng có trong kết quả ("2026-09", "2026-09-01"): "tháng 9, 10 và 11", "(9 đến 11)" là số tháng có nguồn (12/12/2026).
                month = re.match(r"\d{4}-(0[1-9]|1[0-2])(?:-|$)", node.strip())
                if month:
                    numbers.add(int(month.group(1)))
            value = _as_vnd(node)
            if value is None:
                return
            numbers.add(abs(value))
            if key.endswith("_vnd"):
                money.add(abs(value))
                signed.add(value)

    for result in results:
        walk(result)
    return money, numbers, signed, percents


def name_patterns(results: Iterable[object]) -> list[re.Pattern[str]]:
    """Mẫu tìm tên sổ có chữ số trong kết quả công cụ (chỉ trường tên `NAME_FIELDS`, không lấy chữ người ngoài đặt): model gõ
    lại tên (kể cả bỏ dấu gạch hay đổi khoảng trắng) thì chữ số trong tên không phải số liệu. Tên phải có ít nhất một từ có chữ
    cái, để một chuỗi chỉ toàn số không thành giấy thông hành cho số trơn."""
    names: set[str] = set()

    def walk(node: object, key: str = "") -> None:
        if isinstance(node, dict):
            for child_key, child in node.items():
                walk(child, str(child_key))
        elif isinstance(node, list):
            for child in node:
                walk(child, key)
        elif key in NAME_FIELDS and isinstance(node, str) and len(node) <= 200 and any(ch.isdigit() for ch in node):
            names.add(node)

    for result in results:
        walk(result)
    patterns = []
    for name in sorted(names):
        tokens = re.findall(r"\w+", "".join(_fold_char(ch) for ch in name))
        if any(ch.isdigit() for token in tokens for ch in token) and any(not token.isdigit() for token in tokens):
            patterns.append(re.compile(r"(?<!\w)" + r"\W+".join(map(re.escape, tokens)) + r"(?!\w)"))
    return patterns


def _blank(text: str, spans: Iterable[tuple[int, int]]) -> str:
    chars = list(text)
    for start, end in spans:
        chars[start:end] = " " * (end - start)
    return "".join(chars)


def _list_mark(fold: str, item: _Number) -> bool:
    """`item` là số thứ tự đầu dòng: trước nó trong dòng chỉ có khoảng trắng hay gạch đầu dòng, sau là ". " hay ") "."""
    if item.currency or item.percent or item.grouped or item.unit > 1 or item.decimals or len(item.digits) > 2:
        return False
    line_start = fold.rfind("\n", 0, item.start) + 1
    return not fold[line_start:item.start].strip(LIST_BULLET) and LIST_MARK.match(fold, item.end) is not None


def _fold_char(ch: str) -> str:
    """Một ký tự → một ký tự: chữ số toàn khổ về ASCII, chữ thường, bỏ dấu tiếng Việt (đ → d). Giữ nguyên độ dài để vị trí khớp."""
    norm = unicodedata.normalize("NFKC", ch)
    if len(norm) != 1:
        return "_"
    low = norm.lower()
    if low == "đ":
        return "d"
    base = unicodedata.normalize("NFD", low)[0]
    return base if base.isascii() else low


def _decimal(text: str) -> Decimal | None:
    try:
        return Decimal(text.replace(",", "."))
    except InvalidOperation:
        return None


def _day_ranges(masked: str) -> list[tuple[int, int]]:
    """Chỗ của ngày đầu trong "21–25/12", "từ 21 đến 25/12/2026". Phải là hai ngày tăng dần của một tháng và không dính tới tiền."""
    fold = "".join(_fold_char(ch) for ch in masked)
    found = []
    for match in DAY_RANGE.finditer(fold):
        date = DATE.match(masked, match.end())
        if date is None or AMOUNT_AFTER.match(masked, date.end()):
            continue
        if len(match.group(2)) > 1 and not DAY_LEAD.search(fold[max(match.start() - 12, 0):match.start()]):
            continue
        if 1 <= int(match.group(1)) < int(match.group(3)) <= 31 and 1 <= int(match.group(4)) <= 12:
            found.append(match.span(1))
    return found


def _echoes(text: str, low: str, fold: str, unclear: Iterable[str]) -> list[tuple[int, int]]:
    """Chỗ nhắc lại một tên tìm chưa ra sổ ('không có sổ nào khớp "907 chuoi"'): ngoặc kép có đúng phần chỉ khách của tên đó ("900" không thay "khách mẫu
    900"), sau ngoặc không phải đơn vị tiền. Câu có số tiền, dù đúng nguồn, thì không: '"907 chuoi" còn nợ 5 triệu' là gán nợ của khách khác."""
    names = [own for name in unclear for form in (name, "".join(map(_fold_char, name))) if (own := own_words(form)) and own >= own_words(name)]   # "907 nhan" là 907 nhãn; "con 907" không là Côn 907
    if not names or typed_amounts(re.sub("['’]", " ", text)):
        return []
    return [found.span(1) for found in QUOTED.finditer(fold) if not AMOUNT_AFTER.match(low, found.end())
            and (own_words(found[1]) in names or own_words(text[found.start(1):found.end(1)]) in names)]


def _masked(text: str, spans: list[tuple[int, int]]) -> str:
    """Chữ thường, chữ số ASCII; thay phần bot vừa điền và các ngày, giờ bằng khoảng trắng cùng độ dài."""
    chars = [unicodedata.normalize("NFKC", ch).lower() if len(unicodedata.normalize("NFKC", ch)) == 1 else "_" for ch in text]
    for start, end in spans:
        chars[start:end] = " " * (end - start)
    masked = "".join(chars)
    masked = _blank(masked, _day_ranges(masked))
    # Ngày ngay trước đơn vị tiền ("12/11 triệu") không phải ngày: để bộ kiểm thấy số.
    return DATE.sub(lambda m: m.group(0) if AMOUNT_AFTER.match(masked, m.end()) else " " * len(m.group(0)), masked)


@dataclass(frozen=True)
class _Number:
    start: int
    end: int
    value: Decimal          # giá trị đồng (đã nhân đơn vị) hoặc số trơn
    digits: str             # chữ số gốc, để đếm chữ số có nghĩa
    decimals: int
    unit: int               # 1 nếu không có đơn vị lớn
    grouped: bool
    currency: bool
    percent: bool
    negative: bool


def _numbers(low: str, fold: str) -> list[_Number]:
    found = []
    for match in NUMBER.finditer(fold):
        sign, raw, sep, unit_word, tail = match.group(1), match.group(2), match.group(3), match.group(4), match.group(5)
        unit = UNITS[unit_word] if unit_word else 1
        if unit_word and sep and raw.count(sep) == 1:
            raw = raw.replace(sep, ",")           # "1,500 tỷ" là 1,5 tỷ, không phải 1500 tỷ
            sep = None
        if tail:
            raw = f"{raw},{tail}" if not re.search(r"[.,]", raw) else raw + tail   # "1tỷ2" là 1,2 tỷ
        grouped = bool(sep)
        digits = re.sub(r"\D", "", raw)
        if grouped:
            number, decimals = Decimal(digits), 0
        else:
            number = _decimal(raw)
            if number is None:
                continue
            exponent = number.as_tuple().exponent
            decimals = -exponent if isinstance(exponent, int) and exponent < 0 else 0
        end = match.end()
        currency = percent = False
        after = CURRENCY.match(low, end)
        if after and not unit_word:
            currency, end = True, after.end()
        elif after and unit_word:
            end = after.end()
        else:
            after = PERCENT.match(low, end)
            if after and not unit_word:
                percent, end = True, after.end()
        found.append(_Number(match.start(), end, number * unit, digits.lstrip("0") or "0", decimals, unit, grouped, currency or unit > 1,
                             percent, bool(sign)))
    return found


def check(text: str, spans: list[tuple[int, int]], money: set[int], numbers: set[int], *,
          signed: set[int] | None = None, percents: set[Decimal] | None = None,
          names: Iterable[re.Pattern[str]] = (), unclear: Iterable[str] = ()) -> list[Problem]:
    """Các số gõ tay không có nguồn trong `text` đã điền, theo thứ tự xuất hiện. Rỗng là qua. `names`: tên sổ có chữ số
    (`name_patterns`) được che như phần bot điền. `unclear`: tên người hỏi gõ mà tìm chưa ra sổ, được nhắc lại (`_echoes`)."""
    low = _masked(text, spans)
    fold = "".join(_fold_char(ch) for ch in low)
    # Tên ngay trước đơn vị tiền ("KHO 402 đ") không che: số trong tên không được mượn làm số tiền.
    named = [match.span() for pattern in names for match in pattern.finditer(fold) if not AMOUNT_AFTER.match(low, match.end())]
    if named:
        low, fold = _blank(low, named), _blank(fold, named)
    signed = signed if signed is not None else set(money)
    percents = percents or set()
    found: list[tuple[int, Problem]] = []

    def snippet(item: _Number) -> str:
        return text[max(item.start - 12, 0):item.end].strip()

    def add(position: int, problems: list[Problem]) -> None:
        found.extend((position, problem) for problem in problems)

    items = _numbers(low, fold)
    echoes = _echoes(text, low, fold, unclear)
    for word in SCALE_WORD.finditer(low):
        if not any(item.start <= word.start() < item.end for item in items):
            add(word.start(), [Problem("amount_in_words", text[max(word.start() - 24, 0):word.end()].strip())])
    for item in items:
        before = low[max(item.start - 12, 0):item.start]
        if item.percent:
            if item.value not in percents:
                add(item.start, [Problem("unknown_percent", snippet(item))])
            continue
        if item.currency:
            add(item.start, _check_amount(item, before, money, signed, snippet(item)))
            continue
        integral = item.value == item.value.to_integral_value()
        value = int(item.value) if integral else None
        if item.grouped or len(item.digits) >= 4:
            if value is not None and (value in money or value in numbers or (not item.grouped and value in YEARS)):
                continue
            add(item.start, [Problem("unknown_number", snippet(item))])
            continue
        if value is not None and value in numbers:
            continue
        if _list_mark(fold, item):
            continue
        if any(start <= item.start and item.end <= end for start, end in echoes) and not MONEY_BEFORE.search(fold[max(item.start - 12, 0):item.start]):
            continue
        span = RANGE_AFTER.match(fold, item.end)
        after = span.end() if span else item.end
        if (COUNT_AFTER.match(fold, after) or COUNT_AFTER_MARKED.match(low, after)
                or COUNT_BEFORE.search(fold[max(item.start - 12, 0):item.start])
                or RANK_RANGE_BEFORE.search(fold[max(item.start - 20, 0):item.start] + ("-" if item.negative else ""))):
            continue
        add(item.start, [Problem("unknown_number", snippet(item))])
    problems = [problem for _position, problem in sorted(found, key=lambda pair: pair[0])]
    return problems


def _check_amount(item: _Number, before: str, money: set[int], signed: set[int], text: str) -> list[Problem]:
    amount = item.value
    exact = amount == amount.to_integral_value()
    if exact and int(amount) == 0:
        return [Problem("zero_typed", text)]
    if exact and (int(amount) in money if not item.negative else -int(amount) in signed):
        return []
    if item.unit == 1:
        return [Problem("unknown_amount", text)]
    step = Decimal(item.unit) / (Decimal(10) ** item.decimals)
    word = APPROX.search(before)
    marker = word.group(1) if word else ""

    def fits(value: int) -> bool:
        real = Decimal(value)
        if marker in ABOVE:
            return amount <= real < amount + step
        if marker in BELOW:
            return amount - step < real <= amount
        return abs(real - amount) <= step / 2

    if not any(fits(value) for value in money):
        return [Problem("unknown_amount", text)]
    if not word:
        return [Problem("rounded_without_approx", text)]
    if len(item.digits.rstrip("0") if item.decimals else item.digits) < 2:
        return [Problem("rounded_too_coarse", text)]
    return []


def result_money(results: Iterable[object]) -> set[int]:
    """Số tiền (đồng, trị tuyệt đối) trong kết quả công cụ: bộ chấm dùng để phân biệt số có thật nhưng không phải đáp án mẫu với số bịa."""
    return _collect(list(results))[0]


def amounts(text: str) -> list[_Number]:
    """Mọi số tiền trong câu trả lời đã điền (có đơn vị tiền hoặc nhóm chữ số), gõ tay hay bot điền; `typed_amounts`: giá trị của chúng."""
    low = _masked(text, [])
    return [item for item in _numbers(low, "".join(map(_fold_char, low))) if item.currency or item.grouped]


def typed_amounts(text: str) -> set[int]:
    return {int(item.value) for item in amounts(text) if item.value == item.value.to_integral_value()}


def check_text(text: str, spans: list[tuple[int, int]], results: Iterable[object], unclear: Iterable[str] = ()) -> list[Problem]:
    """Gọn cho model.py: gom giá trị từ kết quả công cụ rồi kiểm."""
    results = list(results)
    money, numbers, signed, percents = _collect(results)
    return check(text, spans, money, numbers, signed=signed, percents=percents, names=name_patterns(results), unclear=unclear)
