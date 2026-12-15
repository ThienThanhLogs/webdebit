"""Công cụ tầng A của bot (ZALO-BOT-01 Phần 3): mỗi công cụ đọc API web đang chạy qua `WebApi` (chỉ GET) và rút gọn kết quả.

Mỗi kết quả có `trang`, `link`, `du_lieu_luc` (giờ bot đọc, giờ VN) và `as_of` của máy chủ nếu có; kết quả về một khách có
thêm mã và tên sổ. Tiền là chuỗi số nguyên trong trường tên `*_vnd`, để bộ kiểm số điền và đối chiếu (verify.py). Dữ liệu gửi
model đi qua danh sách khóa giữ lại của từng công cụ (`KEEP`, spec Phần 5, Q5): mã, tiền, ngày, trạng thái, số đếm, tên sổ
khách, và từ 5/12/2026 (Q5 nới, ZALO-BOT-01) chữ nghiệp vụ: số container, booking, nơi đi/nơi đến, shipper, hãng tàu
(`TRIP_TEXT`), tên ngắn người làm (`actor_name`, không phải email), tên tài xế, biển số, giá trị trước → sau của thao tác
sửa sổ. Vẫn không đi ra ngoài: email/login, ghi chú, lý do và số tham chiếu gõ tay, chữ tin chat, ảnh, và mọi khóa API mới thêm
nếu không thêm vào `KEEP`. Tên trò chuyện Zalo (`lan_cuoi_noi_chuyen`) và tên địa điểm bảng giá (`bang_gia`) như Q5 cũ.
Web là sổ chính thức và máy đã thôi đối chiếu với Sheet sổ nợ từ 1/12/2026 (WEB-CHINH-01), nên bot không còn công cụ hay chân
"khớp Sheet".
Công cụ admin chỉ được đưa cho người quyền admin (QUYEN-01); API còn mở `/inbox`, `/activity` cho mọi
login nên bot tự giữ quyền theo trang. Mỗi kết quả tối đa khoảng 12 KB; dài hơn thì cắt danh sách và báo `da_cat`.
"""

from __future__ import annotations

import contextlib
import datetime as dt
import json
import re
import time
import urllib.parse
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from zoneinfo import ZoneInfo

from . import bang_gia as price_rows
from . import cach_ghi, chon_so, lookup, mat_hang, phan_trang, so_con_viec, tai_lieu
from .config import User
from .lookup import fold
from .webapi import ApiError, Route, WebApi

VN = ZoneInfo("Asia/Ho_Chi_Minh")
MAX_CHARS = 12_000
MAX_ROWS = 30
INBOX_TTL = 60          # /inbox có thể đẩy lượt tính lại của máy sớm hơn: bot giữ kết quả 60 giây
DIGITS = re.compile(r"\d{1,9}")
MONTH = re.compile(r"\d{4}-(0[1-9]|1[0-2])")
DAY = re.compile(r"\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])")
MONTH01 = re.compile(r"\d{4}-(0[1-9]|1[0-2])-01")
YEAR = re.compile(r"20\d{2}")
# Khóa giữ lại khi gửi model, theo công cụ (F7): mọi khóa khác bị bỏ, kể cả khóa API thêm sau này. Khóa `*_vnd` (tiền) luôn giữ.
# Không có trong danh sách: email/login người làm (`actor`), mã tin/trò chuyện Zalo, ghi chú (`note`, `ghi_chu`), lý do gõ tay
# (`void_reason`, `review_reason`, `ly_do`), số tham chiếu phiếu (`reference`), ảnh.
KEEP_COMMON = frozenset({"id", "pid", "customer_id", "month", "date", "event_date", "status", "kind", "label", "at", "count", "total"})
# Chữ nghiệp vụ của chuyến, gửi từ 5/12/2026 (Q5 nới, ZALO-BOT-01): người dùng muốn bot trả lời đủ như trên web.
TRIP_TEXT = frozenset({"container", "booking", "origin", "destination", "shipper", "carrier"})
# Phần "trước → sau" của Lịch sử sổ: khung của các loại thao tác (như so-khach-v7-lich-su-cau.js đọc), không có chữ gõ tay.
EVENT_SHAPE = frozenset({"before", "after", "trip", "trips", "price", "receipt", "legacy", "field", "value", "target_value", "targets",
                         "vat", "locked", "decision", "method", "unit", "transport_mode", "commodity_name", "booking_name_added",
                         "booking_name_removed", "moved_to_month", "moved_from_month", "debt_month", "trip_id", "adjustment",
                         "batch_count", "fee_type_id", "price_table", "openings", "source"})
KEEP = {
    "tong_quan": frozenset({"tier", "name", "commodity", "transport_mode", "oldest_open_month", "trips", "receipts", "voids",
                            "missing_price", "pending_review", "no_baseline", "credit"}),
    "no_khach": frozenset(),
    "no_theo_thang": frozenset({"counterparty_customer_id", "counterparty_name", "historical", "method"}) | TRIP_TEXT,
    "so_khach_thang": frozenset({"counterparty_customer_id", "counterparty_name", "voided_on", "offset_pair_id", "trip_id",
                                 "fee_lines", "fee_type_id", "has_typed_fee", "is_fee_only", "is_missing_price", "method"}) | TRIP_TEXT,
    "lich_su_so": frozenset({"counterparty_customer_id", "counterparty_name", "actor_name"}) | EVENT_SHAPE | TRIP_TEXT,
    "bang_gia": frozenset({"valid_from", "valid_to", "rates", "tier", "location", "destination", "any_destination", "trip_id",
                           "from_table", "ready", "differs", "lookup", "reason"}) | TRIP_TEXT,
    "bang_thu": frozenset({"customers", "undated_count", "today_count", "has_sheet", "rows", "name", "book_month", "source", "method"}),
    "hua_tra": frozenset({"on_date", "message_at", "created_at", "created_on", "cancelled_at", "receipt_pid", "actor_name"}),
    "bao_cao_thang": frozenset({"BIEN", "BO", "ALL", "booking", "sheet", "web", "thieu", "khong_booking", "lech_ngay", "khong_ngay",
                                "chep", "ngoai", "chi_web", "web_thieu", "web_chua", "thieu_web", "issues", "name", "book_id",
                                "commodity", "family", "reason", "machine_book", "cont", "owner"}),
    "viec_da_lam": frozenset({"customer", "actor_name"}),
    "may_chay": frozenset({"state", "mode", "started_at", "finished_at", "stage", "done", "reason", "name", "every", "last", "next",
                           "started", "ended", "silent_minutes", "selected_groups", "quiet_minutes", "idle_minutes", "push_error_minutes",
                           "processors", "lag", "minutes", "error", "error_minutes", "pending", "done_1h", "stalled_minutes"}),
    "doi_xe": frozenset({"vai", "xe_id", "chua_hoan", "nhom", "thue_ngoai", "tai_xe_id", "chang", "chua_phi", "the", "ung", "dot",
                         "ngay", "luc", "so_dong", "loai", "tra", "km", "sau_khoa", "da_bo",
                         # Q5 nới 5/12/2026: tên tài xế, biển số, cont, nơi lấy/hạ, khách của chặng, người ghi (tên ngắn).
                         "nguoi", "xe", "ten", "ten_day_du", "bien_so", "container", "noi_lay", "noi_ha", "kho", "khach", "tu", "den",
                         "loai_phi", "actor_name"}),
}
# Trường chữ tự do có thể nằm trong "trước → sau" của thao tác sửa ô (field = tên ô): giá trị của các ô này không gửi.
FREE_TEXT_FIELDS = frozenset({"note", "ghi_chu", "reference", "void_reason", "review_reason", "ly_do"})


ROUTES = {
    "customers": Route("/api/v7/customers"),
    "dashboard": Route("/api/v7/dashboard"),
    "debt": Route("/api/v7/dashboard/debt"),
    "matrix": Route("/api/v7/receivables/matrix", {"year": YEAR}),
    "detail": Route("/api/v7/receivables/detail", {"customer": DIGITS, "month": MONTH01}),
    "ledger": Route("/api/v7/ledger", {"customer": DIGITS}),
    "events": Route("/api/v7/ledger/events", {"customer": DIGITS}),
    "price_table": Route("/api/v7/price-table", {"customer": DIGITS}),
    "price_status": Route("/api/v7/price-table/status", {"customer": DIGITS}),
    "receipt_book": Route("/api/v7/receipt-book", {"month": MONTH01}),
    "marks": Route("/api/v7/marks", {"customer": DIGITS}),
    "report": Route("/api/v7/report/month", {"month": MONTH}),
    "report_missing": Route("/api/v7/report/month/missing", {"month": MONTH}),
    "conversations": Route("/api/v7/zalo/conversations", {"q": re.compile(r"[^\x00-\x1f&#]{1,100}")}),
    "containers": Route("/api/v7/containers/find", {"q": re.compile(r"[A-Z0-9.-]{4,20}")}),
    "duplicate_containers": Route("/api/v7/containers/duplicates", {"offset": re.compile(r"\d{1,6}")}),
    "month_end": Route("/api/v7/month-end-totals", {"from": MONTH01, "to": MONTH01}),
    "inbox": Route("/api/v7/inbox"),
    "activity": Route("/api/v7/activity", {"day": DAY}, admin=True),
    "machine": Route("/api/v7/machine/now", admin=True),
    "booking": Route("/api/v7/machine/booking", admin=True),
    "doixe": Route("/api/v7/doixe", {"thang": MONTH01}, admin=True),
    "doixe_so": Route("/api/v7/doixe/so", {"loai": re.compile(r"nguoi|xe"), "id": DIGITS, "thang": MONTH01}, admin=True),
    "doixe_bang_ke": Route("/api/v7/doixe/bang-ke", {"thang": MONTH01}, admin=True),
    "cash_chat": Route("/api/v7/cash-chat", {"from": DAY, "to": DAY}, admin=True),
    "nhat_ky": Route("/api/v7/nhat-ky", admin=True),
    "viec": Route("/api/v7/admin/viec", admin=True),
    "users": Route("/api/v7/admin/users", admin=True),
    "fee_types": Route("/api/v7/admin/fee-types", admin=True),
    # Dò vai trò trên web (F11): đường không có thật dưới tiền tố admin. Web kiểm vai trò trước khi tìm đường, nên login
    # user nhận 403 còn admin nhận 404; không handler nào chạy, không đọc dữ liệu.
    "role_probe": Route("/api/v7/admin/zalo-bot-role"),
}
ROLE_TTL = 60
_roles: dict[str, tuple[float, str]] = {}


def web_role(api: WebApi, user: User, now: float) -> str:
    """Vai trò của người hỏi theo web (trang Người dùng, QUYEN-02), giữ 60 giây. `role` trong file bot chỉ hạ được quyền:
    file ghi user thì luôn là user. Không hỏi được web thì coi là user (an toàn hơn), không giữ kết quả lỗi."""
    if user.role == "user":
        return "user"
    hit = _roles.get(user.login)
    if hit is not None and now - hit[0] < ROLE_TTL:
        return hit[1]
    try:
        api.get(ROUTES["role_probe"], login=user.login, role="user")
        role = "admin"
    except ApiError as error:
        if error.code not in ("not_found", "forbidden"):
            return "user"
        role = "admin" if error.code == "not_found" else "user"
    _roles[user.login] = (now, role)
    return role


class _InboxCache:
    """Kết quả /inbox gần nhất, dùng chung giữa các câu hỏi trong `INBOX_TTL` giây."""

    at = 0
    data: object = None


def reset_cache() -> None:
    _InboxCache.at, _InboxCache.data = 0, None
    _roles.clear()
    phan_trang.reset()


class ToolError(ValueError):
    """Tham số sai hay không có dữ liệu: `str(error)` là mã ngắn, trả về model như kết quả lỗi."""


@dataclass
class Context:
    api: WebApi
    user: User
    now: float = field(default_factory=time.time)
    link_base: str = ""
    memo: dict[tuple, object] = field(default_factory=dict)
    docs_root: Path | None = None       # gốc bản phát hành có docs/ và specs/ (tầng B); None: chưa có tài liệu

    def get(self, key: str, **params: str) -> object:
        cache_key = (key, tuple(sorted(params.items())))
        if cache_key not in self.memo:
            if key == "inbox" and _InboxCache.data is not None and self.now - _InboxCache.at < INBOX_TTL:
                self.memo[cache_key] = _InboxCache.data
            else:
                self.memo[cache_key] = self.api.get(ROUTES[key], params, login=self.user.login, role=self.user.role)
                if key == "inbox":
                    _InboxCache.at, _InboxCache.data = int(self.now), self.memo[cache_key]
        return self.memo[cache_key]

    def link(self, path: str) -> str:
        return f"{self.link_base}{path}"

    def stamp(self, page: str, path: str | None, data: object = None) -> dict:
        out = {"trang": page, "link": self.link(path) if path else None,
               "du_lieu_luc": dt.datetime.fromtimestamp(self.now, VN).isoformat(timespec="minutes")}
        if isinstance(data, dict) and isinstance(data.get("as_of"), str):
            out["as_of"] = data["as_of"]
        return out


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    params: dict[str, dict]
    required: tuple[str, ...]
    run: Callable[[Context, dict], dict]
    admin: bool = False

    def schema(self) -> dict:
        return {"name": self.name, "description": self.description,
                "input_schema": {"type": "object", "properties": self.params, "required": list(self.required), "additionalProperties": False}}


CODE_KEYS = frozenset({"reason", "error"})
CODE = re.compile(r"[A-Za-z0-9_]{1,60}")


def _code_only(key: object, value: object) -> object:
    """Q5 (24/11/2026): lý do, lỗi chỉ gửi khi là mã máy; chữ khác (lý do gõ tay, thông báo lỗi) thành None."""
    if key in CODE_KEYS and isinstance(value, str) and not CODE.fullmatch(value):
        return None
    return value


def compact(node: object, tool: str, rows: int = MAX_ROWS) -> object:
    """Chỉ giữ khóa trong `KEEP_COMMON | KEEP[tool]` và khóa tiền `*_vnd`, ở mọi tầng; danh sách dài cắt ở `rows` phần tử kèm số đếm.

    Khóa lý do và lỗi (`CODE_KEYS`) chỉ mang mã máy (Q5: không gửi ghi chú tự do)."""
    keep = KEEP_COMMON | KEEP[tool]

    def walk(value: object) -> object:
        if isinstance(value, dict):
            # Sửa một ô chữ tự do (ghi chú, số tham chiếu…): bỏ giá trị, giữ tên ô để vẫn biết "đã sửa ghi chú".
            field_name = value.get("field")
            hidden = {"value", "target_value"} if isinstance(field_name, str) and field_name in FREE_TEXT_FIELDS else set()
            return {key: _code_only(key, walk(child)) for key, child in value.items()
                    if (key in keep or str(key).endswith("_vnd")) and key not in hidden}
        if isinstance(value, list):
            kept = [walk(item) for item in value[:rows]]
            return kept if len(value) <= rows else [*kept, {"con_lai": len(value) - rows}]
        return value

    return walk(node)


def counts(node: object) -> dict[str, int]:
    """Bảng mã trạng thái → số đếm (khóa là mã do máy đặt): chỉ giữ giá trị số nguyên."""
    if not isinstance(node, dict):
        return {}
    return {str(key): value for key, value in node.items() if isinstance(value, int) and not isinstance(value, bool)}


def fit(result: dict, limit: int = MAX_CHARS) -> dict:
    """Cắt đôi danh sách dài nhất tới khi kết quả dưới `limit` ký tự JSON; có cắt thì đặt `da_cat`."""
    def size(value: object) -> int:
        return len(json.dumps(value, ensure_ascii=False))

    def lists(node: object, path: tuple = ()) -> list[tuple[int, tuple]]:
        found: list[tuple[int, tuple]] = []
        if isinstance(node, dict):
            for key, value in node.items():
                found += lists(value, (*path, key))
        elif isinstance(node, list):
            found.append((size(node), path))
            for index, value in enumerate(node):
                found += lists(value, (*path, index))
        return found

    while size(result) > limit:
        candidates = [item for item in lists(result) if item[1]]
        if not candidates:
            break
        _size, path = max(candidates, key=lambda item: item[0])
        parent = result
        for part in path[:-1]:
            parent = parent[part]
        items = parent[path[-1]]
        if len(items) <= 1:
            break
        parent[path[-1]] = items[: max(len(items) // 2, 1)]
        result["da_cat"] = True
    return result


def _customer_id(args: dict) -> int:
    value = args.get("khach_id")
    if not isinstance(value, int) or isinstance(value, bool) or not 0 < value < 10**9:
        raise ToolError("khach_id_sai")
    return value


def _pattern(args: dict, key: str, pattern: re.Pattern, *, required: bool = False) -> str | None:
    value = args.get(key)
    if value is None and not required:
        return None
    if not isinstance(value, str) or not pattern.fullmatch(value):
        raise ToolError(f"{key}_sai")
    return value


def _vn_today(ctx: Context) -> dt.date:
    return dt.datetime.fromtimestamp(ctx.now, VN).date()


def _names(ctx: Context) -> dict[int, dict]:
    data = ctx.get("customers")
    rows = data.get("customers", []) if isinstance(data, dict) else []
    return {row["id"]: row for row in rows if isinstance(row, dict) and isinstance(row.get("id"), int)}


def _name(ctx: Context, customer: int) -> str | None:
    """Tên sổ để nói với người hỏi (`chon_so.labels`): hai sổ không trùng tên."""
    shown = ctx.memo.get(("ten_so",))
    if not isinstance(shown, dict):
        shown = ctx.memo[("ten_so",)] = chon_so.labels(list(_names(ctx).values()))
    return shown.get(customer)


def _web_name(ctx: Context, book: int, text: str) -> str | None:
    """Tên web của sổ khi `text` là tên cũ của nó (`cach_ghi.web_names`); không đọc được danh sách khách thì giữ tên cũ."""
    with contextlib.suppress(ApiError):
        return _name(ctx, book) if (_names(ctx).get(book) or {}).get("name") == text else None
    return None


def _book(ctx: Context, customer: int, page: str, path: str, data: object) -> dict:
    return {**ctx.stamp(page, path, data), "khach_id": customer, "ten": _name(ctx, customer)}


# ---- Công cụ người dùng thường (sáu trang của QUYEN-01) ----

# Bot thêm vào tham số (`model.BookGate.asked_name`), không có trong lược đồ model thấy: mã sổ người hỏi vừa đáp "đúng", và tên do model tự sửa.
AGREED, GUESSED = "so_da_xac_nhan", "ten_tu_sua"


def tim_khach(ctx: Context, args: dict) -> dict:
    query = args.get("ten")
    if not isinstance(query, str) or not 1 <= len(query.strip()) <= 100:
        raise ToolError("ten_sai")
    agreed = _names(ctx).get(args[AGREED]) if AGREED in args else None
    picked, sure = ([(agreed, "xac_nhan", 100)], True) if agreed else chon_so.find(query, list(_names(ctx).values()))
    sure = sure and not args.get(GUESSED)
    found = [{"khach_id": row["id"], "ten": _name(ctx, row["id"]), "mat_hang": row.get("commodity"), "van_chuyen": row.get("transport_mode"),
              "trang_thai": row.get("status"), "kieu_khop": match, "score": score} for row, match, score in picked]
    near = bool(args.get(GUESSED)) or (bool(found) and all(item["kieu_khop"] not in ("exact", "full", "ma_so") for item in found))
    tip = ("Không có sổ nào đủ các chữ này: nói không thấy đúng tên đó, rồi hỏi có phải một trong các sổ gần giống" if near else
           "Nhiều sổ khớp: ghi tên từng sổ kèm mặt hàng, cảng/bộ và hỏi người dùng muốn sổ nào")
    return {**ctx.stamp("Tìm khách", None), "so_ket_qua": len(found), "khach": found[:10],
            "can_chon": bool(found) and not sure, "so_khong_hien": max(0, len(found) - 10), **({"goi_y": tip} if found and not sure else {})}


def tong_quan(ctx: Context, args: dict) -> dict:
    board, debt = ctx.get("dashboard"), ctx.get("debt")
    summary = debt.get("summary", {}) if isinstance(debt, dict) else {}
    return {**ctx.stamp("Tổng quan", "/dashboard-v7.html", debt),
            "tong_no_vnd": (board.get("receivable") or {}).get("total_vnd"), "so_khach_no": (board.get("receivable") or {}).get("customers"),
            "qua_han_vnd": summary.get("overdue_vnd"), "qua_han_lau_vnd": summary.get("long_overdue_vnd"),
            "so_khach_qua_han": summary.get("overdue_customers"), "theo_han": compact(debt.get("due_tiers"), "tong_quan"),
            "khach_no_nhieu_nhat": compact(board.get("top_debtors"), "tong_quan", 10),
            "thu_thang_nay_theo_thang_sheet_vnd": (debt.get("this_month") or {}).get("received_vnd"),
            "hom_nay": compact(board.get("today"), "tong_quan"), "viec_cho": cach_ghi.credit_rows(compact(board.get("todo"), "tong_quan")),
            "theo_mat_hang": mat_hang.by_commodity(debt),
            "ghi_chu_bot": "theo_mat_hang như khối Công nợ theo mặt hàng của Tổng quan: chỉ sầu riêng tách cảng/bộ; mặt hàng có tổng "
                           "dưới 1% tổng nợ gộp vào 'Khác' (gom = các mặt hàng trong đó); 'Chưa phân loại' là sổ thiếu mặt hàng hay sầu "
                           "riêng chưa ghi cảng/bộ; qua_han_vnd là phần quá hạn dương. null: trang không vẽ khối (tổng không khớp), "
                           "không có số theo mặt hàng. viec_cho.credit: khách đang trả dư, name và tra_du_vnd."}


LIST_FILTERS = {"tat_ca": lambda row: True, "qua_han": lambda row: _vnd(row.get("overdue_vnd")) > 0,
                "tre_lau": lambda row: _vnd(row.get("long_overdue_vnd")) > 0, "can_chu_y": lambda row: row.get("risk") == "high",
                "moi": lambda row: bool(row.get("is_new"))}
LIST_ORDERS = {"no": lambda row: -_vnd(row.get("outstanding_vnd")), "qua_han": lambda row: -_vnd(row.get("overdue_vnd")),
               "lau_chua_tra": lambda row: -(row.get("pay_days") if isinstance(row.get("pay_days"), int) else -1),
               "no_cu": lambda row: str(row.get("oldest_open_month") or "9999")}
LIST_MAX = 40


def _page_result(result: dict, token: str, offset: int, limit: int, *, prices: bool = False) -> dict:
    key = "bang_gia_chi_tiet" if prices else "khach"
    rows = result[key]
    picked = rows[offset:offset + limit]
    total_key, count_key, rest_key = (("so_dong_gia", "so_dong_gia_tra_ve", "so_dong_gia_con_lai") if prices
                                     else ("so_khach_khop", "so_khach_tra_ve", "so_khach_con_lai"))
    return {**result, key: picked, "phien_du_lieu": token, "bo_qua": offset,
            total_key: len(rows), count_key: len(picked), rest_key: max(0, len(rows) - offset - len(picked)),
            "tiep_tu": offset + len(picked) if offset + len(picked) < len(rows) else None}


def _vnd(value: object) -> int:
    """Số tiền chuỗi của API → số nguyên để lọc, xếp, cộng; trống hay hỏng là 0 (chỉ dùng cho lọc và tổng của danh sách)."""
    return int(value) if isinstance(value, str) and re.fullmatch(r"-?\d{1,18}", value) else value if isinstance(value, int) else 0


def danh_sach_khach(ctx: Context, args: dict) -> dict:
    """Mọi khách đang nợ (danh sách của Tổng quan, không chỉ 10 khách đầu), lọc theo quá hạn, mức chú ý, mặt hàng và xếp."""
    loc, xep = args.get("loc") or "tat_ca", args.get("xep") or ("qua_han" if "tre_thang" in args else "no")
    if loc not in LIST_FILTERS or xep not in LIST_ORDERS:
        raise ToolError("loc_hay_xep_sai")
    limit = args.get("toi_da", 20)
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= LIST_MAX:
        raise ToolError("toi_da_sai")
    offset = args.get("bo_qua", 0)
    if isinstance(offset, bool) or not isinstance(offset, int) or not 0 <= offset < 10**6:
        raise ToolError("bo_qua_sai")
    goods = args.get("mat_hang")
    if goods is not None and (not isinstance(goods, str) or not goods.strip() or len(goods) > 60):
        raise ToolError("mat_hang_sai")
    owner, query = (ctx.user.login, ctx.user.role), ("danh_sach_khach", loc, xep, goods, args.get("tre_thang"), args.get("so_sanh", "gt"))
    token = args.get("phien_du_lieu")
    if token is not None or offset:
        return _page_result(phan_trang.get(token, owner, query, ctx.now), token, offset, limit)
    debt = ctx.get("debt")
    rows = [row for row in debt.get("customers", []) if isinstance(row, dict) and isinstance(row.get("customer_id"), int)]
    rows = [row for row in rows if LIST_FILTERS[loc](row) and (goods is None or mat_hang.matches(goods, row.get("commodity"), row.get("transport_mode")))]
    time_filter, late = {}, {}
    if "tre_thang" in args:
        months = args["tre_thang"]
        comparison = args.get("so_sanh", "gt")
        if isinstance(months, bool) or not isinstance(months, int) or not 0 <= months <= 120 or comparison not in ("gt", "gte"):
            raise ToolError("tre_thang_sai")
        today = _vn_today(ctx)
        # Same month-age rule as get_dashboard_debt; do not approximate the 3-6 month bucket.
        cutoff = lookup.shift_month(today.replace(day=1), -(months + 1 + (comparison == "gt")))
        stop = cutoff.isoformat()
        if any(not isinstance(row.get("months"), list) for row in rows):
            raise ToolError("thieu_chi_tiet_thang_no")
        rows = [row for row in rows if any(_vnd(m.get("outstanding_vnd")) > 0 and m.get("month", "9999") <= stop for m in row["months"])]
        late = {row["customer_id"]: sum(_vnd(m.get("outstanding_vnd")) for m in row["months"] if m.get("month", "9999") <= stop) for row in rows}
        time_filter = {"den_thang_no": cutoff.strftime("%Y-%m"), "ngay_chot": today.isoformat(), "so_thang": months, "tre_thang": months,
                       "so_sanh": comparison, "tong_tre_khop_vnd": str(sum(late.values())), "cach_hieu": "Trễ theo tháng như Tổng "
                       "quan: tháng nợ cộng một tháng là tháng đến hạn; nợ đã trễ: tre_vnd từng khách, tong_tre_khop_vnd cả nhóm"}
    order = (lambda row: -late[row["customer_id"]]) if late and xep == "qua_han" else LIST_ORDERS[xep]   # lọc trễ N tháng: xếp theo phần đã trễ
    rows.sort(key=lambda row: (order(row), row["customer_id"]))
    picked = [{"khach_id": row["customer_id"], "ten": _name(ctx, row["customer_id"]) or row.get("name"), "mat_hang": row.get("commodity"),
               "no_vnd": row.get("outstanding_vnd"),
               "qua_han_vnd": row.get("overdue_vnd"), "qua_han_lau_vnd": row.get("long_overdue_vnd"), "thang_no_cu_nhat": row.get("oldest_open_month"),
               **cach_ghi.last_paid(row), "so_ngay_tu_lan_tra": row.get("pay_days"), "muc": row.get("risk")}
              | ({"tre_vnd": str(late[row["customer_id"]])} if late else {}) for row in rows]
    result = {**ctx.stamp("Tổng quan", "/dashboard-v7.html", debt), **time_filter, "loc": loc, "xep": xep, "mat_hang": goods,
              "tong_no_khop_vnd": str(sum(_vnd(row.get("outstanding_vnd")) for row in rows)),
              "tong_qua_han_khop_vnd": str(sum(_vnd(row.get("overdue_vnd")) for row in rows)), "khach": picked,
              "ghi_chu_bot": ("kể từng khách thì mỗi khách ghi cả tổng nợ no_vnd lẫn phần đã trễ tre_vnd, nói rõ số nào là gì; " if late else "")
                             + "chỉ khách đang nợ (tên khách trả dư: tong_quan viec_cho.credit); tong_*_khop_vnd cộng mọi khách khớp, không chỉ "
                             "các dòng trả về; muc: high cần chú ý, watch nên theo dõi, ok không quá hạn; qua_han_lau_vnd trễ từ 3 tháng"}
    token = phan_trang.put(owner, query, ctx.now, result)
    return _page_result(result, token, offset, limit)


def no_khach(ctx: Context, args: dict) -> dict:
    customer = _customer_id(args)
    debt = ctx.get("debt")
    row = next((r for r in debt.get("customers", []) if isinstance(r, dict) and r.get("customer_id") == customer), None)
    out = _book(ctx, customer, "Sổ khách", f"/so-khach-v7-live.html?customer={customer}", debt)
    if row is None:
        total = ctx.get("ledger", customer=str(customer)).get("total_outstanding_vnd")
        credit = cach_ghi.credit(total)
        return {**out, "no_vnd": total, **credit,
                "ghi_chu_bot": "khách không có trong danh sách đang nợ của Tổng quan" + ("; đang trả dư: nói trả dư tra_du_vnd" if credit else "")}
    return {**out, "no_vnd": row.get("outstanding_vnd"), "qua_han_vnd": row.get("overdue_vnd"), "theo_han_vnd": row.get("tiers_vnd"),
            "thang_no_cu_nhat": row.get("oldest_open_month"), **cach_ghi.last_paid(row), "so_ngay_tu_lan_tra": row.get("pay_days"),
            "chuyen_gan_nhat": cach_ghi.fact_day(row.get("last_trip_date"), row.get("last_trip_exact")),
            "so_ngay_tu_chuyen": row.get("trip_days"), "muc": row.get("risk"), "theo_thang": compact(row.get("months"), "no_khach", 24)}


def _month_rows(year: str, months: object, last: int) -> list[dict] | None:
    """Bảng tháng → số của ma trận (`{"9": "…"}`) thành dòng `{"thang": "YYYY-MM", "con_no_vnd"}` từ tháng 1 tới tháng `last`
    (tháng hiện tại), để `dung_man` vẽ được cột đứng theo tháng: khối `cot` chỉ đọc danh sách dòng. Số là phần nợ phát sinh
    tháng đó còn chưa thu, như trang Công nợ theo tháng, không phải số dư cuối tháng. Tháng chưa tới không có dòng."""
    if not isinstance(months, dict):
        return None
    return [{"thang": f"{year}-{month:02d}", "con_no_vnd": months.get(str(month))} for month in range(1, last + 1)]


def no_theo_thang(ctx: Context, args: dict) -> dict:
    customer = _customer_id(args)
    month = _pattern(args, "thang", MONTH)
    if month:
        data = ctx.get("detail", customer=str(customer), month=f"{month}-01")
        return {**_book(ctx, customer, "Công nợ theo tháng", f"/so-khach-v7-live.html?customer={customer}&month={month}", data),
                "thang": month, **compact({key: data.get(key) for key in ("outstanding_vnd", "charges_vnd", "received_vnd",
                                                                            "allocated_vnd", "credit_applied_vnd")}, "no_theo_thang"),
                "phieu_thu": compact(data.get("receipts"), "no_theo_thang"), "chuyen": compact(data.get("trips"), "no_theo_thang")}
    today = _vn_today(ctx)
    year = str(today.year)
    data = ctx.get("matrix", year=year)
    row = next((r for r in data.get("customers", []) if isinstance(r, dict) and r.get("customer_id") == customer), None)
    months = (row or {}).get("months")
    return {**_book(ctx, customer, "Công nợ theo tháng", f"/cong-no-theo-thang.html?khach={customer}", data), "nam": year,
            "theo_thang_vnd": months, "no_tung_thang": _month_rows(year, months, today.month),
            "tong_nam_vnd": (row or {}).get("total_year_vnd"),
            "tong_moi_nam_vnd": (row or {}).get("total_all_vnd"), "thang_no_cu_nhat": (row or {}).get("oldest_open_month")}


def _in_month(row: dict, month: str) -> bool:
    return any(isinstance(value, str) and value.startswith(month) for key, value in row.items() if "date" in key or "month" in key)


VAT_BASES = {"price": "trên đơn giá", "row": "trên cả chuyến (giá và phụ phí, trừ bảo hiểm)"}


def _vat(ledger: object, month: str | None) -> dict:
    """VAT của sổ ở một tháng (VAT-SO-01), như `vatAt` của trang Sổ khách: mốc cuối có tháng bắt đầu không sau tháng đó; không có là không tính."""
    marks = ledger.get("vat") if isinstance(ledger, dict) else None
    if not isinstance(marks, list) or month is None:
        return {}   # không đọc được thì không nói có hay không
    last = None
    for mark in marks:
        if isinstance(mark, dict) and str(mark.get("from_month") or "9999")[:7] <= month:
            last = mark if last is None or str(mark["from_month"]) >= str(last["from_month"]) else last
    base = VAT_BASES.get(str((last or {}).get("base")))
    return {"vat": "có", "vat_tinh": base, "vat_pct": (last or {}).get("rate_pct"), "vat_tu_thang": str((last or {}).get("from_month"))[:7]} if base else {"vat": "không"}


def so_khach_thang(ctx: Context, args: dict) -> dict:
    customer = _customer_id(args)
    month = _pattern(args, "thang", MONTH, required=True)
    data = ctx.get("ledger", customer=str(customer))

    def pick(key: str) -> list[dict]:
        return [row for row in data.get(key, []) if isinstance(row, dict) and _in_month(row, month)]

    summary = next((row for row in data.get("months", []) if isinstance(row, dict) and str(row.get("month", "")).startswith(month)), None)
    # Ổ khóa tháng của sổ này (V7-SO, khóa tháng 24/10/2026), như trang Sổ khách đọc (so-khach-v7-entry-ui.js): tháng có dòng
    # trạng thái thì theo dòng đó; không có dòng thì chỉ tháng hiện tại (`today_month`, giờ VN) mở. Thiếu `today_month` thì null.
    locks = {str(row.get("month", ""))[:7]: row.get("locked") for row in data.get("month_locks") or [] if isinstance(row, dict)}
    today = str(data.get("today_month") or "")[:7]
    locked = locks.get(month)
    if not isinstance(locked, bool):
        locked = month != today if MONTH.fullmatch(today) else None
    return {**_book(ctx, customer, "Sổ khách", f"/so-khach-v7-live.html?customer={customer}&month={month}", data), "thang": month,
            "thang_khoa": locked, **_vat(data, month),
            "tong_no_vnd": data.get("total_outstanding_vnd"), "thang_nay": compact(summary, "so_khach_thang"),
            "chuyen": compact(pick("trips"), "so_khach_thang"), "phieu_thu": compact(pick("receipts"), "so_khach_thang"),
            "dieu_chinh": compact(pick("adjustments"), "so_khach_thang")}


def lich_su_so(ctx: Context, args: dict) -> dict:
    customer = _customer_id(args)
    today = _vn_today(ctx)
    start = _pattern(args, "tu_ngay", DAY) or (today - dt.timedelta(days=7)).isoformat()
    end = _pattern(args, "den_ngay", DAY) or today.isoformat()
    data = ctx.get("events", customer=str(customer))
    rows = [row for row in data.get("events", []) if isinstance(row, dict) and start <= str(row.get("at", ""))[:10] <= end]
    rows.sort(key=lambda row: str(row.get("at", "")), reverse=True)
    return {**_book(ctx, customer, "Sổ khách: Lịch sử", f"/so-khach-v7-live.html?customer={customer}", data), "tu_ngay": start,
            "den_ngay": end, "so_thao_tac": len(rows), "thao_tac": compact(rows, "lich_su_so", 50)}


def bang_gia(ctx: Context, args: dict) -> dict:
    customer = _customer_id(args)
    offset, limit = args.get("bo_qua", 0), args.get("toi_da", 40)
    if isinstance(offset, bool) or not isinstance(offset, int) or not 0 <= offset < 10**6:
        raise ToolError("bo_qua_sai")
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 40:
        raise ToolError("toi_da_sai")
    owner, query = (ctx.user.login, ctx.user.role), ("bang_gia", customer)
    token = args.get("phien_du_lieu")
    if token is not None or offset:
        return _page_result(phan_trang.get(token, owner, query, ctx.now), token, offset, limit, prices=True)
    table, status = ctx.get("price_table", customer=str(customer)), ctx.get("price_status", customer=str(customer))
    differs = [row for row in status.get("trips", []) if isinstance(row, dict) and row.get("differs")]
    periods = (table.get("price_table") or {}).get("periods")
    rows = price_rows.rows(periods)
    rows.sort(key=lambda row: tuple(row[key] or "" for key in ("location", "destination", "loai", "tu_ngay", "den_ngay")))
    picked = rows
    result = {**_book(ctx, customer, "Sổ khách: Bảng giá", f"/so-khach-v7-live.html?customer={customer}", status),
            "co_bang_gia": status.get("has_table"), "bang_gia": compact(periods, "bang_gia"),
            "bang_gia_chi_tiet": picked, "bo_qua": offset, "so_dong_gia": len(rows), "so_dong_gia_tra_ve": len(picked),
            "so_dong_gia_con_lai": max(0, len(rows) - offset - len(picked)),
            "tiep_tu": offset + len(picked) if offset + len(picked) < len(rows) else None,
            "chuyen_khac_bang_gia": compact(differs, "bang_gia"), "so_chuyen_san_sang": status.get("ready_count"),
            "tien_san_sang_vnd": status.get("ready_total_vnd"), "so_chuyen_can_ap_lai": status.get("reapply_count")}
    token = phan_trang.put(owner, query, ctx.now, result)
    return _page_result(result, token, offset, limit, prices=True)


def bang_thu(ctx: Context, args: dict) -> dict:
    month = _pattern(args, "thang", MONTH) or _vn_today(ctx).strftime("%Y-%m")
    day = _pattern(args, "ngay", DAY)
    customer = args.get("khach_id")
    if customer is not None:
        customer = _customer_id(args)
    data = ctx.get("receipt_book", month=f"{month}-01")
    days = [row for row in data.get("days", []) if isinstance(row, dict)]
    out = {**ctx.stamp("Bảng thu", f"/bang-thu.html?month={month}" + (f"&ngay={day}" if day else ""), data), "thang": month,
           "tong_thang": compact(data.get("summary"), "bang_thu"), "ghi_chu_bot": "Bảng thu tính theo ngày tiền về, không theo tháng của Sheet"}
    if day:
        hit = next((row for row in days if row.get("date") == day), {"date": day, "rows": []})
        out["ngay"] = compact(hit, "bang_thu")
    elif customer is not None:
        out["khach_id"] = customer
        out["phieu_cua_khach"] = compact([row for d in days for row in d.get("rows", []) if isinstance(row, dict) and row.get("customer_id") == customer],
                                         "bang_thu")
    else:
        out["theo_ngay"] = [{"date": d.get("date"), "total_vnd": d.get("total_vnd"), "so_phieu": len(d.get("rows", []))} for d in days]
    return out


def hua_tra(ctx: Context, args: dict) -> dict:
    """Hứa trả, báo chuyển của một khách. `hua_lo_hen`: lời hứa sổ đã chấm `missed` (quá ngày hẹn mà tiền về trong hạn chưa đủ, như
    thẻ Tình hình), mỗi dòng mang tên khách để `dung_man` gộp được một bảng từ nhiều khách (câu "khách nào hứa trả mà quá hẹn")."""
    customer = _customer_id(args)
    data = ctx.get("marks", customer=str(customer))
    book = _book(ctx, customer, "Sổ khách: Tình hình", f"/so-khach-v7-live.html?customer={customer}&the=tinh-hinh", data)
    marks = data.get("marks") if isinstance(data.get("marks"), list) else []
    missed = [{"ten": book["ten"], "on_date": mark.get("on_date"), "amount_vnd": mark.get("amount_vnd"), "paid_vnd": mark.get("paid_vnd")}
              for mark in marks if isinstance(mark, dict) and mark.get("kind") == "promise" and mark.get("status") == "missed"]
    return {**book, "hua_va_bao_chuyen": compact(data.get("marks"), "hua_tra"), "hua_lo_hen": compact_rows(missed)}


def bao_cao_thang(ctx: Context, args: dict) -> dict:
    month = _pattern(args, "thang", MONTH) or _vn_today(ctx).strftime("%Y-%m")
    data = ctx.get("report", month=month)
    customers = [{key: value for key, value in row.items() if key != "rows"} for row in data.get("customers", []) if isinstance(row, dict)]
    out = {**ctx.stamp("Báo cáo tháng", f"/bao-cao-thang.html?month={month}", data), "thang": month, "trang_thai": data.get("state"),
           "booking_luc": data.get("checked_at"), "tong": compact(data.get("totals"), "bao_cao_thang"),
           "theo_khach": compact(customers, "bao_cao_thang")}
    if args.get("thieu") is True:
        out["chuyen_thieu"] = compact(ctx.get("report_missing", month=month).get("rows"), "bao_cao_thang")
    return out


def so_cont_khach(ctx: Context, args: dict) -> dict:
    """Số cont từng khách đi trong một tháng (16/12/2026), đếm như cột Web của Báo cáo tháng: chuyến có số cont, ngày chuyến trong
    tháng, trên mọi sổ. Danh sách đủ khách rồi mới cắt theo `toi_da`; có `khach_id` thì chỉ khách đó (không có chuyến là 0)."""
    month = _pattern(args, "thang", MONTH) or _vn_today(ctx).strftime("%Y-%m")
    limit = args.get("toi_da", 10)
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= LIST_MAX:
        raise ToolError("toi_da_sai")
    only = _customer_id(args) if args.get("khach_id") is not None else None
    data = ctx.get("report", month=month)
    customers = data.get("customers") if isinstance(data, dict) else None
    if not isinstance(customers, list):
        raise ToolError("khong_co_bao_cao_thang")
    rows, unbooked = [], 0
    for item in customers:
        trips = [trip for row in item.get("rows") or [] if isinstance(trip := row.get("web"), dict) and str(trip.get("date", "")).startswith(month)]
        book = item.get("book_id")
        unbooked += item.get("web_chua") or 0
        if book is None or not trips or only not in (None, book):
            continue
        rows.append({"khach_id": book, "ten": _name(ctx, book) or item.get("name"), "mat_hang": item.get("commodity"), "so_cont": len(trips),
                     "so_cont_cho_kiem": sum(trip.get("status") == "pending_review" for trip in trips)})
    rows.sort(key=lambda row: (-row["so_cont"], fold(row["ten"] or "")))
    note = ("so_cont đếm chuyến có số cont, ngày chuyến trong tháng, đã vào sổ web (gồm so_cont_cho_kiem chưa tính tiền); không gồm dịch vụ lẻ "
            "không có cont. so_cont_booking_chua_vao_so: cont booking báo mà sổ web chưa có, mọi khách. "
            "Kể từng khách thì mở đầu bằng tong_so_cont, so_khach; còn khách chưa kể thì cuối câu ghi so_khach_con_lai, so_cont_con_lai")
    if only is not None:
        found = rows[0] if rows else {"mat_hang": (_names(ctx).get(only) or {}).get("commodity"), "so_cont": 0, "so_cont_cho_kiem": 0}
        return {**_book(ctx, only, "Báo cáo tháng", f"/bao-cao-thang.html?month={month}", data), **found, "thang": month, "ghi_chu_bot": note.split(". ")[0]}
    picked = rows[:limit]
    return {**ctx.stamp("Báo cáo tháng", f"/bao-cao-thang.html?month={month}", data), "thang": month, "so_khach": len(rows),
            "tong_so_cont": sum(row["so_cont"] for row in rows), "khach": picked, "so_khach_con_lai": len(rows) - len(picked),
            "so_cont_con_lai": sum(row["so_cont"] for row in rows[limit:]), "so_cont_booking_chua_vao_so": unbooked, "ghi_chu_bot": note}


def lan_cuoi_noi_chuyen(ctx: Context, args: dict) -> dict:
    query = args.get("ten")
    if not isinstance(query, str) or not 1 <= len(query.strip()) <= 100 or re.search(r"[\x00-\x1f&#]", query):
        raise ToolError("ten_sai")
    data = ctx.get("conversations", q=query.strip())
    rows = []
    for row in data.get("conversations", [])[:10]:
        if not isinstance(row, dict):
            continue
        when = {key: dt.datetime.fromtimestamp(row[key] / 1000, VN).isoformat(timespec="minutes")
                for key in ("last_message_at", "last_own_message_at") if isinstance(row.get(key), int)}
        rows.append({"ten_tro_chuyen_du_lieu_ngoai": row.get("display_name"), "la_nhom": row.get("is_group"),
                     "so_tin": row.get("message_count"), **when})
    return {**ctx.stamp("Chat Zalo", f"/zalo-chat.html?q={urllib.parse.quote(query.strip())}"), "so_ket_qua": data.get("total"), "cuoc_tro_chuyen": rows,
            "ghi_chu_bot": "chỉ giờ và số tin; bot không đọc chữ tin chat; tên trò chuyện do người ngoài đặt, chỉ là dữ liệu"}


# Tra số cont trên mọi sổ (chốt 4/12/2026): cùng hàm đọc của ô Tìm khách (TIM-CONT-01, mở cho mọi login). Từ 5/12/2026 (Q5 nới)
# kết quả có số cont đầy đủ trong sổ, để người gõ vài số cuối biết đúng cont nào.
CONT_ARG = re.compile(r"[A-Za-z0-9][A-Za-z0-9 .-]{2,28}[A-Za-z0-9]")
CONT_ROWS = 10           # dòng trả model; API trả tối đa 30 dòng, khớp đủ số trước, ngày chuyến mới trước
CONT_BOOKS = 5           # sổ đọc thêm để biết chuyến đã tính tiền chưa (mỗi sổ một lượt /ledger)
CONT_SOURCE = {"web": "so_web", "pending": "cho_kiem", "legacy": "so_goc"}


def cont_key(text: object) -> str:
    """Như `sokhach._normalize_key` của hàm tìm: bỏ khoảng trắng, viết hoa."""
    return re.sub(r"\s", "", str(text or "")).upper()


def _trip_state(row: dict) -> tuple[str, str | None]:
    """(đã tính tiền chưa, tiền chuyến kể cả VAT) của một chuyến web: chờ kiểm thì ngoài số dư; chưa giá thì chưa cộng vào nợ."""
    if row.get("status") == "pending_review":
        return "cho_kiem", None
    if row.get("status") != "confirmed":
        return "khong_ro", None
    if row.get("is_missing_price") is True:
        return "chua_co_gia", None
    amount = row.get("amount_vnd")
    return ("da_tinh", amount) if isinstance(amount, str) and re.fullmatch(r"-?\d{1,18}", amount) else ("khong_ro", None)


def _cont_state(ctx: Context, item: dict, used: set[tuple]) -> tuple[str, str | None]:
    """Chuyến trong sổ khớp dòng tìm được (cùng cont, tháng nợ, ngày chuyến), mỗi chuyến chỉ khớp một dòng. Dòng sổ gốc (chuyến có
    trong bản mốc lúc chuyển sổ) chỉ báo `so_goc`. Không đọc được sổ hay không thấy chuyến thì `khong_ro`, không đoán."""
    if item.get("source") == "legacy":
        return "so_goc", None
    try:
        ledger = ctx.get("ledger", customer=str(item["customer_id"]))
    except ApiError:
        return "khong_ro", None
    key = cont_key(item.get("container"))
    for row in ledger.get("trips") or [] if isinstance(ledger, dict) else []:
        if not isinstance(row, dict):
            continue
        mark = (item["customer_id"], row.get("id"))
        if (mark not in used and cont_key(row.get("container")) == key and row.get("month") == item.get("debt_month")
                and row.get("event_date") == item.get("date")):
            used.add(mark)
            return _trip_state(row)
    return "khong_ro", None


def tim_container(ctx: Context, args: dict) -> dict:
    raw = args.get("so")
    if not isinstance(raw, str) or not CONT_ARG.fullmatch(raw.strip()) or not 4 <= len(cont_key(raw)) <= 20:
        raise ToolError("so_sai")
    key = cont_key(raw)
    data = ctx.get("containers", q=key)
    items = [row for row in data.get("items") or [] if isinstance(row, dict)
             and isinstance(row.get("customer_id"), int) and not isinstance(row["customer_id"], bool)]
    books = list(dict.fromkeys(row["customer_id"] for row in items[:CONT_ROWS]))[:CONT_BOOKS]
    used: set[tuple] = set()
    rows = []
    for item in items[:CONT_ROWS]:
        customer = item["customer_id"]
        state, amount = _cont_state(ctx, item, used) if customer in books else ("khong_ro", None)
        rows.append({"khach_id": customer, "ten": _name(ctx, customer), "thang": str(item.get("debt_month") or "")[:7] or None,
                     "ngay": item.get("date"), "container": item.get("container"), "khop_du_so": cont_key(item.get("container")) == key,
                     "nguon": CONT_SOURCE.get(item.get("source"), "khong_ro"), "tinh_tien": state,
                     **({"tien_chuyen_vnd": amount} if amount is not None else {})})
    out: dict = {"tim": key, "so_chuyen": len(items), "con_nua": data.get("more") is True, "chuyen": rows,
                 "ghi_chu_bot": "container: số cont trong sổ; khop_du_so = false: số đó chỉ chứa chuỗi tìm. nguon: so_web "
                                "chuyến nhập trên web, cho_kiem chuyến chờ kiểm, so_goc dòng chuyến sổ gốc (có trong bản mốc lúc chuyển "
                                "sổ). tinh_tien: da_tinh đã cộng vào nợ (tien_chuyen_vnd gồm VAT), chua_co_gia chưa có giá nên chưa "
                                "cộng, cho_kiem chờ kiểm (ngoài số dư), so_goc tiền tính theo sổ gốc (xem trên Sổ khách), khong_ro "
                                "không đọc được. con_nua = true: còn chuyến khác, hỏi người dùng gõ đủ số cont."}
    if len({row["container"] for row in rows}) == 1:
        out["container"] = rows[0]["container"]   # câu trả lời hay nhắc lại số cont
    owners = {row["khach_id"] for row in rows}
    if len(owners) == 1:
        customer = rows[0]["khach_id"]
        path = f"/so-khach-v7-live.html?customer={customer}"
        if len({row["thang"] for row in rows}) == 1 and rows[0]["thang"]:
            path += f"&month={rows[0]['thang']}"
            if all(row["khop_du_so"] for row in rows):
                path += f"&cont={urllib.parse.quote(key)}"
        return {**_book(ctx, customer, "Sổ khách", path, data), **out}
    return {**ctx.stamp("Tìm khách (số cont)", None, data), **out}


# ---- Tầng B: tra quy tắc và tài liệu (PR-3b) ----

def tra_tai_lieu(ctx: Context, args: dict) -> dict:
    query = args.get("tu_khoa")
    if not isinstance(query, str) or not 2 <= len(query.strip()) <= 200:
        raise ToolError("tu_khoa_sai")
    try:
        found, best = tai_lieu.search(query, ctx.docs_root)
    except ValueError as error:
        raise ToolError(str(error)) from None
    return {**ctx.stamp("Tài liệu dự án", None), "tu_khoa": query.strip(), "so_doan_khop": found, "doan": best,
            "ghi_chu_bot": "đoạn trích tài liệu trong repo; quyết định ĐỀ XUẤT hay CÒN MỞ chưa là chính sách"}


# ---- Công cụ admin ----

def viec_da_lam(ctx: Context, args: dict) -> dict:
    day = _pattern(args, "ngay", DAY)
    data = ctx.get("activity", **({"day": day} if day else {}))
    events = [row for row in data.get("events", []) if isinstance(row, dict)]
    kinds: dict[str, int] = {}
    for row in events:
        kinds[str(row.get("kind"))] = kinds.get(str(row.get("kind")), 0) + 1
    by_person = sum(1 for row in events if row.get("actor_name"))
    # LICH-SU-GHI-SO-01: màn là trang Lịch sử ghi sổ trên menu; link mở đúng ngày đã hỏi.
    return {**ctx.stamp("Lịch sử ghi sổ", "/lich-su-ghi-so.html" + (f"?ngay={day}" if day else "")), "ngay": data.get("day"), "tong": data.get("total"), "theo_loai": kinds,
            "so_viec_nguoi_lam": by_person, "so_viec_may_lam": len(events) - by_person,
            "thao_tac": compact([{key: row.get(key) for key in ("customer_id", "customer", "kind", "at", "actor_name")} for row in events],
                                "viec_da_lam")}


def may_chay(ctx: Context, args: dict) -> dict:
    # Lượt đối soát với Sheet sổ nợ gỡ 10/12/2026; kiểm booking là phía sổ web (`web_check`, DU-CHUYEN-01).
    now, booking = ctx.get("machine"), ctx.get("booking")
    web = booking.get("web_check") if isinstance(booking.get("web_check"), dict) else {}
    return {**ctx.stamp("Máy chạy", "/may-chay.html"),
            "viec": compact(now.get("jobs"), "may_chay"), "may_zalo": compact(now.get("zalo"), "may_chay"),
            "kiem_booking": {"state": web.get("state"), "checked_at": web.get("checked_at"), "dem": counts(web.get("counts"))}}


def doi_xe(ctx: Context, args: dict) -> dict:
    month = _pattern(args, "thang", MONTH) or _vn_today(ctx).strftime("%Y-%m")
    kind = _pattern(args, "loai", re.compile(r"nguoi|xe"))
    path = f"/doi-xe.html?thang={month}"
    if kind:
        ident = args.get("id")
        if not isinstance(ident, int) or isinstance(ident, bool) or not 0 < ident < 10**9:
            raise ToolError("id_sai")
        data = ctx.get("doixe_so", loai=kind, id=str(ident), thang=f"{month}-01")
        return {**ctx.stamp("Đội xe", f"{path}&{kind}={ident}"), "thang": month,
                **compact({k: data.get(k) for k in ("nguoi", "xe", "the", "ung", "dot", "chang")}, "doi_xe"),
                **({"so_du_vnd": data["so_du_vnd"]} if "so_du_vnd" in data else {})}
    data, bang_ke = ctx.get("doixe", thang=f"{month}-01"), ctx.get("doixe_bang_ke", thang=f"{month}-01")
    return {**ctx.stamp("Đội xe", path), "thang": month, "tai_xe": compact(data.get("nguoi"), "doi_xe"), "xe": _fleet_rows(data.get("xe")),
            "cong_no_bang_ke_vnd": bang_ke.get("cong_no_vnd")}


# Số đếm theo xe của màn Đội xe tháng (`chang`, `chua_phi` của API): tên rõ nghĩa, đuôi `so_` để model trích qua chỗ trống như số
# đếm. Ngày 7/12/2026 bot trả lời "màn chỉ cho biết chặng chưa phí, không đếm chuyến theo xe" vì `chang` không nói nó là gì.
FLEET_COUNTS = {"chang": "so_chang", "chua_phi": "so_chang_chua_phi"}


def _legs(row: dict) -> int:
    value = row.get("chang")
    return value if isinstance(value, int) and not isinstance(value, bool) else 0


def _fleet_rows(rows: object) -> object:
    """Xe trong tháng, xe chạy nhiều chặng lên trước (hỏi "xe nào chạy nhiều nhất" đọc ngay dòng đầu)."""
    if not isinstance(rows, list):
        return compact(rows, "doi_xe")
    kept = compact(sorted((row for row in rows if isinstance(row, dict)), key=lambda row: -_legs(row)), "doi_xe")
    return [{FLEET_COUNTS.get(key, key): value for key, value in row.items()} if isinstance(row, dict) else row for row in kept]


def thu_chi(ctx: Context, args: dict) -> dict:
    start, end = _pattern(args, "tu_ngay", DAY), _pattern(args, "den_ngay", DAY)
    data = ctx.get("cash_chat", **{k: v for k, v in (("from", start), ("to", end)) if v})
    totals = data.get("totals") or {}
    items = [{"huong": row.get("direction"), "so_tien_vnd": str(row["amount_vnd"]) if isinstance(row.get("amount_vnd"), int) else None,
              "trang_thai": row.get("status"), "doi_tuong": _target(row.get("target")), "ngay": row.get("day")}
             for row in data.get("items", []) if isinstance(row, dict)]
    return {**ctx.stamp("Thu chi", "/thu-chi.html"), "tu_ngay": data.get("from"), "den_ngay": data.get("to"),
            "tong": {key: str(value) for key, value in totals.items() if isinstance(value, int) and not isinstance(value, bool)},
            "dem": counts(data.get("counts")), "khoan": items[:MAX_ROWS], "ghi_chu_bot": "không có chữ gốc tin chat hay ảnh"}


def _target(target: object) -> dict | None:
    if not isinstance(target, dict):
        return None
    # Loại đối tượng do web đặt (v7_cash_chat.TARGET_KINDS: so, xe, tai_xe); nhãn là tên sổ, biển số hay tên tài xế theo danh
    # mục của web, không phải chữ tin chat. Q5 nới 5/12/2026 cho gửi cả ba (trước đó chỉ định gửi tên sổ).
    out = {"loai": target.get("kind"), "id": target.get("id")}
    if target.get("kind") in ("so", "xe", "tai_xe") and isinstance(target.get("label"), str):
        out["ten"] = target["label"]
    return out


def nhat_ky_web(ctx: Context, args: dict) -> dict:
    data = ctx.get("nhat_ky")
    days = data.get("days") if isinstance(data.get("days"), dict) else {}
    recent = sorted(days.items(), reverse=True)[:7]
    return {**ctx.stamp("Nhật ký công việc", "/nhat-ky-cong-viec.html"),
            "ngay": [{"ngay": day, "so_thay_doi": len((info or {}).get("changes") or []) if isinstance((info or {}).get("changes"), list) else None,
                     "tom_tat": (info or {}).get("headline")} for day, info in recent]}


# Hôm nay cần sửa gì (chốt 4/12/2026): đếm như menu Quản trị và trang Việc cần làm (so_con_viec.py, test so với JS).
# Từ 7/12/2026 kèm mọi sổ còn việc (tới MAX_ROWS), không còn chỉ 10 sổ nhiều việc nhất: người dùng hỏi "list chi tiết" thì bot
# chỉ thấy vài sổ. `loai` (tên việc như trong theo_viec, bỏ "so_") để chỉ lấy sổ có việc đó.
TODO_KINDS = {word: key for key, word in so_con_viec.WORDS.items()}


def viec_can_lam(ctx: Context, args: dict) -> dict:
    kind = _pattern(args, "loai", re.compile("|".join(TODO_KINDS)))
    inbox, board, debt = ctx.get("inbox"), ctx.get("dashboard"), ctx.get("debt")
    rows = so_con_viec.books(inbox, board, so_con_viec.unsorted(debt))
    by_key = {f"so_{so_con_viec.WORDS[key]}": {"so_so": sum(1 for book in rows if so_con_viec.count(book, key)),
                                       "so_viec": sum(so_con_viec.count(book, key) for book in rows)}
              for key in so_con_viec.KEYS if any(so_con_viec.count(book, key) for book in rows)}
    rows.sort(key=lambda book: (-so_con_viec.rank(book), fold(_name(ctx, book.get("customer_id")) or "")))
    shown = [book for book in rows if so_con_viec.count(book, TODO_KINDS[kind])] if kind else rows
    listed = [{"khach_id": book.get("customer_id"), "ten": _name(ctx, book.get("customer_id")),
               "viec": {f"so_{so_con_viec.WORDS[key]}": so_con_viec.count(book, key) for key in so_con_viec.KEYS if so_con_viec.count(book, key)}}
              for book in shown[:MAX_ROWS]]
    auto = inbox.get("auto") if isinstance(inbox.get("auto"), dict) else {}
    return {**ctx.stamp("Việc cần làm", "/viec-can-lam.html", board),
            "dang_tinh": inbox.get("state") == "computing", "so_so_chua_tinh_duoc": len(inbox.get("failed") or []),
            "so_so_con_viec": len(rows), "theo_viec": by_key, "loai": kind, "cac_so": listed,
            "so_so_khong_hien": len(shown) - len(listed),
            "may_hom_nay": {"so_o_chu": auto.get("today_count"), "so_chuyen_moi": auto.get("today_trips"),
                            "so_gia_theo_bang_gia": auto.get("today_table"),
                            "so_phu_phi_ps": auto.get("today_ps")},
            "ghi_chu_bot": "so_so_con_viec là số sổ trên menu Quản trị; theo_viec: so_so là số sổ có việc đó, so_viec là số mục. "
                           "cac_so là từng sổ còn việc (có loai thì chỉ sổ có việc đó), sổ nhiều việc trước, kèm số mục từng việc; "
                           "so_so_khong_hien > 0 thì còn sổ chưa kèm. Hỏi chi tiết từng chuyến và lý do: chi_tiet_viec, không dò tháng. "
                           "dang_tinh = true hay so_so_chua_tinh_duoc > 0: số có thể thiếu."}


# Theo dõi việc (THEO-DOI-01, thêm 6/12/2026 cho mục tiêu bot hỏi đáp toàn diện): thẻ việc cho sếp, chữ do Claude hay người
# dùng viết theo luật thẻ (không tên khách, không số tiền, không số cont). Gửi tên, mô tả, ghi chú cần chọn, cột, khu, ngày, số PR;
# không gửi chi tiết kỹ thuật, lịch sử thẻ, ảnh.
VIEC_COLS = {"quyet": "Cần sếp quyết", "dang": "Đang làm", "sap": "Sắp làm", "dung": "Tạm dừng", "xong": "Đã lên web"}
VIEC_LANES = {"so-khach": "Sổ khách", "bao-cao": "Tổng quan & báo cáo", "doi-xe": "Đội xe", "quan-tri": "Quản trị", "he-thong": "Hệ thống"}
PR_STATES = {"open": "đang mở", "draft": "nháp", "merged": "đã merge"}
VIEC_DONE_SHOWN = 10        # không lọc cột thì chỉ kèm 10 việc lên web gần nhất


def _text(value: object, limit: int) -> str | None:
    return value.strip()[:limit] or None if isinstance(value, str) else None


def _vn_minute(value: object) -> str | None:
    """Giây epoch (thẻ việc) hoặc chuỗi giờ ISO (lần vào web) → "YYYY-MM-DD HH:MM" giờ VN; chuỗi "YYYY-MM-DD HH:MM" giữ nguyên."""
    if isinstance(value, int) and not isinstance(value, bool) and value > 0:
        return dt.datetime.fromtimestamp(value, VN).strftime("%Y-%m-%d %H:%M")
    if isinstance(value, str):
        try:
            moment = dt.datetime.fromisoformat(value)
        except ValueError:
            return None
        return (moment.astimezone(VN) if moment.tzinfo else moment).strftime("%Y-%m-%d %H:%M")
    return None


def viec_web(ctx: Context, args: dict) -> dict:
    col = _pattern(args, "cot", re.compile("|".join(VIEC_COLS)))
    data = ctx.get("viec")
    cards = [card for card in data.get("cards") or [] if isinstance(card, dict) and card.get("col") in VIEC_COLS]

    def recent(card: dict) -> str:
        return (card.get("done_at") if card.get("col") == "xong" else _vn_minute(card.get("updated"))) or ""

    def shown(card: dict) -> dict:
        prs = [pr for pr in card.get("prs") or [] if isinstance(pr, dict) and isinstance(pr.get("n"), int)]
        return {"ten": _text(card.get("title"), 160), "mo_ta": _text(card.get("summary"), 240),
                "can_chon": _text(card.get("note"), 240), "cot": VIEC_COLS[card["col"]], "khu": VIEC_LANES.get(card.get("lane")),
                "bat_dau_luc": _vn_minute(card.get("started")),
                "len_web_luc": _vn_minute(card.get("done_at")) if card["col"] == "xong" else None,
                "pr": [{"so": pr["n"], "trang_thai": PR_STATES.get(pr.get("state"), "chưa rõ")} for pr in prs[:5]]}

    # Mới trước trong từng cột (sắp xếp ổn định: giờ trước, cột sau); giờ trống xuống cuối.
    picked = sorted((card for card in cards if card["col"] == col or (col is None and card["col"] != "xong")), key=recent, reverse=True)
    picked.sort(key=lambda card: list(VIEC_COLS).index(card["col"]))
    if col is None:
        picked += sorted((card for card in cards if card["col"] == "xong"), key=recent, reverse=True)[:VIEC_DONE_SHOWN]
    rows = [shown(card) for card in picked[:MAX_ROWS]]
    return {**ctx.stamp("Theo dõi việc", "/theo-doi-viec.html"),
            "theo_cot": [{"cot": name, "so_viec": sum(1 for card in cards if card["col"] == key)} for key, name in VIEC_COLS.items()],
            "viec": rows, **({"con_lai": len(picked) - len(rows)} if len(picked) > len(rows) else {}),
            "tien_do_pr_luc": _vn_minute(data.get("checked_at")), "loi_cap_nhat": _text(data.get("error"), 160),
            "ghi_chu_bot": "theo_cot đếm mọi thẻ theo cột. Không có `cot` thì viec gồm mọi việc chưa xong và tối đa 10 việc lên web gần nhất; "
                           "can_chon là điều sếp cần chọn (cột Cần sếp quyết)."}


# Người dùng web (QUYEN-02, LAN-VAO-01; thêm 6/12/2026): ai đang mở web, lần vào gần nhất. Tên là tên đặt trên trang Người dùng,
# chưa đặt thì phần trước @ của login như tên ngắn người làm (`actor_name`); không gửi login đầy đủ hay email.
ROLE_WORDS = {"admin": "quản lý", "user": "nhân viên"}


def nguoi_dung_web(ctx: Context, args: dict) -> dict:
    data = ctx.get("users")
    today = _vn_today(ctx).isoformat()
    rows = []
    for user in data.get("users") or []:
        if not isinstance(user, dict) or not isinstance(user.get("login"), str):
            continue
        seen = _vn_minute(user.get("last_seen"))
        rows.append({"ten": _text(user.get("name"), 40) or user["login"].split("@", 1)[0][:40] or None,
                     "vai_tro": ROLE_WORDS.get(user.get("role"), "chưa rõ"), "dang_mo": user.get("online") is True,
                     "vao_gan_nhat_luc": seen, "vao_hom_nay": bool(seen and seen.startswith(today)),
                     **({"la_nguoi_hoi": True} if user.get("me") is True else {})})
    # Đang mở trước, rồi vào gần nhất trước, rồi theo tên (sắp xếp ổn định, khóa phụ trước).
    rows.sort(key=lambda row: fold(row["ten"] or ""))
    rows.sort(key=lambda row: row["vao_gan_nhat_luc"] or "", reverse=True)
    rows.sort(key=lambda row: not row["dang_mo"])
    return {**ctx.stamp("Người dùng", "/nguoi-dung.html"), "so_nguoi": len(rows),
            "so_dang_mo": sum(row["dang_mo"] for row in rows), "so_vao_hom_nay": sum(row["vao_hom_nay"] for row in rows),
            "nguoi": compact_rows(rows), "ngay_bat_dau_dem": data.get("seen_since") if isinstance(data.get("seen_since"), str) else None,
            "ghi_chu_bot": "dang_mo: đang có tab web mở. vao_gan_nhat_luc trống: chưa vào từ ngay_bat_dau_dem (ngày máy bắt đầu ghi lần vào)."}


FEE_KINDS = {"service": "phí dịch vụ", "pass_through": "chi hộ"}      # chữ của trang (loai-phu-phi-ui.js)
FEE_SIGNS = {"positive": "cộng", "negative": "trừ", "any": "cộng hay trừ"}


def loai_phu_phi(ctx: Context, args: dict) -> dict:
    """Trang Loại phụ phí (COT-PHU-PHI-02): mỗi loại tên, dịch vụ hay chi hộ, cộng hay trừ vào tiền chuyến, còn dùng không, bao nhiêu
    chuyến và sổ đang có phụ phí đó. Không gửi nhật ký sửa loại (`events`: người sửa, trước → sau)."""
    data = ctx.get("fee_types")
    rows = [{"ten": _text(row.get("name"), 60), "loai": FEE_KINDS.get(row.get("kind"), "chưa rõ"),
             "dau": FEE_SIGNS.get(row.get("sign"), "chưa rõ"), "dang_dung": row.get("active") is True,
             "so_chuyen": row.get("trips") if isinstance(row.get("trips"), int) else None,
             "so_so": row.get("books") if isinstance(row.get("books"), int) else None}
            for row in data.get("fee_types") or [] if isinstance(row, dict)]
    return {**ctx.stamp("Loại phụ phí", "/loai-phu-phi.html"), "so_loai": len(rows),
            "so_dang_dung": sum(row["dang_dung"] for row in rows), "loai_phu_phi": compact_rows(rows),
            "ghi_chu_bot": "loai: phí dịch vụ hay chi hộ, như trang Loại phụ phí. dau: phụ phí cộng hay trừ vào tiền chuyến (cộng "
                           "hay trừ: tùy dòng). so_chuyen, so_so: chuyến và sổ khách đang có phụ phí đó (không tính dòng đã hủy)."}


def compact_rows(rows: list) -> list:
    """Cắt danh sách ở MAX_ROWS dòng kèm số dòng còn lại (như `compact`, cho danh sách tự dựng)."""
    return rows if len(rows) <= MAX_ROWS else [*rows[:MAX_ROWS], {"con_lai": len(rows) - MAX_ROWS}]


def _offset(args: dict) -> int:
    value = args.get("bo_qua", 0)
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= 999999:
        raise ToolError("bo_qua_sai")
    return value


def chi_tiet_viec(ctx: Context, args: dict) -> dict:
    customer, offset = _customer_id(args), _offset(args)
    kind = _pattern(args, "loai", re.compile("|".join(TODO_KINDS)))
    inbox, board, debt = ctx.get("inbox"), ctx.get("dashboard"), ctx.get("debt")
    books = so_con_viec.books(inbox, board, so_con_viec.unsorted(debt))
    book = next((row for row in books if row.get("customer_id") == customer), {})
    ledger = ctx.get("ledger", customer=str(customer))
    if not isinstance(ledger.get("trips"), list):
        raise ToolError("thieu_chi_tiet_chuyen")
    rows = lookup.task_rows(ledger, book)
    rows = [row for row in rows if not kind or row["loai"] == kind]
    return {**_book(ctx, customer, "Việc cần làm", f"/so-khach-v7-live.html?customer={customer}", ledger),
            "pham_vi": "Mọi tháng của sổ", "so_viec": len(rows), "chi_tiet": rows[offset:offset + 20],
            "bo_qua_tiep": offset + 20 if len(rows) > offset + 20 else None,
            "nguon_chua_doc_duoc": [key for key in ("sheet_sync", "sheet_road", "ps_fees")
                                   if (ledger.get(key) or {}).get("unavailable")],
            "dang_tinh": inbox.get("state") == "computing", "so_so_chua_tinh_duoc": len(inbox.get("failed") or []),
            "ghi_chu_bot": "Không suy chuyến từ số đếm. ma_chuyen trống: việc cấp sổ hoặc dòng nguồn chưa vào sổ; "
                           "lý do không rõ phải nói chưa rõ. nguon_chua_doc_duoc có mục: kết quả thiếu, không nói đã hết việc. "
                           "Không tự kết luận cont trùng là ghi nợ hai lần."}


def container_trung(ctx: Context, args: dict) -> dict:
    data = ctx.get("duplicate_containers", offset=str(_offset(args)))
    rows = [{"container": row["container"], "so_khach": row["customers"], "so_chuyen": row["trips"]}
            for row in data["items"]]
    return {**ctx.stamp("Container nhiều khách", "/dashboard-v7.html", data), "so_container": data["total"],
            "container_trung": rows, "bo_qua_tiep": data.get("next_offset"),
            "pham_vi": "Mọi tháng, mọi sổ đang hoạt động, gồm chuyến web/chờ kiểm và sổ gốc còn hiệu lực",
            "ghi_chu_bot": "Trùng ở ít nhất hai khách khác nhau, chưa phải kết luận nhập trùng. Dùng tim_container để xem chuyến; "
                           "bo_qua_tiep có giá trị thì còn trang kết quả."}


def _month_index(month: str) -> int:
    return int(month[:4]) * 12 + int(month[5:7]) - 1


def no_cuoi_thang(ctx: Context, args: dict) -> dict:
    """TONG-NO-THANG-01: tổng nợ cuối từng tháng của mọi sổ, mặc định 12 tháng tới tháng này. Kiểm khoảng trước khi gọi API
    (cùng luật SQL) để model nhận mã lỗi rõ thay vì lỗi 400 chung."""
    now = _vn_today(ctx)
    current = f"{now.year}-{now.month:02d}"
    den = _pattern(args, "den", MONTH) or current
    tu = _pattern(args, "tu", MONTH)
    if den > current:
        raise ToolError("thang_chua_toi")
    if tu is not None and (tu > den or _month_index(den) - _month_index(tu) > 35):
        raise ToolError("khoang_thang_sai_toi_da_36")
    data = ctx.get("month_end", **{"to": f"{den}-01", **({"from": f"{tu}-01"} if tu else {})})
    rows = [{"thang": row["month"][:7], "no_cuoi_thang_vnd": row["receivable_vnd"], "so_khach_con_no": row["receivable_customers"],
             "tra_du_vnd": str(abs(int(row["credit_vnd"]))), "so_khach_tra_du": row["credit_customers"],
             "so_du_rong_vnd": row["end_of_month_vnd"], "so_du_dau_thang_vnd": row["prior_months_vnd"],
             "phat_sinh_vnd": row["charges_vnd"], "da_thu_vnd": row["received_vnd"]} for row in data["months"]]
    return {**ctx.stamp("Tổng quan", "/dashboard-v7.html", data), "tu": data["from"][:7], "den": data["to"][:7],
            "thang_hien_tai": data["current_month"][:7], "theo_thang": rows,
            "ghi_chu_bot": "no_cuoi_thang_vnd cộng các khách còn nợ cuối tháng, như Tổng nợ trên Tổng quan; tra_du_vnd là phần khách "
                           "trả dư (tên hôm nay: tong_quan viec_cho.credit); so_du_rong_vnd = no_cuoi_thang_vnd − tra_du_vnd = so_du_dau_thang_vnd + phat_sinh_vnd "
                           "− da_thu_vnd. Tháng hiện tại chưa hết: số là đến hôm nay. Mọi sổ đang hoạt động, tính như thanh tháng Sổ khách."}


def khoang_thoi_gian(ctx: Context, args: dict) -> dict:
    phrase = args.get("cau")
    if not isinstance(phrase, str) or len(phrase) > 100:
        raise ToolError("cau_sai")
    try:
        result = lookup.calendar_range(_vn_today(ctx), phrase)
    except ValueError as error:
        raise ToolError(str(error)) from error
    return {**ctx.stamp("Khoảng thời gian", None), **result}


ID_PARAM = {"khach_id": {"type": "integer", "description": "mã sổ khách (lấy bằng tim_khach)"}}
MONTH_PARAM = {"type": "string", "description": "tháng YYYY-MM"}
DAY_PARAM = {"type": "string", "description": "ngày YYYY-MM-DD"}
TOOLS: tuple[Tool, ...] = (
    Tool("chi_tiet_viec", "Đúng chuyến và lý do cần xử lý của một sổ từ Việc cần làm, mọi tháng trong một lượt. "
         "Có phân trang bo_qua; không dùng so_khach_thang để dò từng tháng.",
         {**ID_PARAM, "loai": {"type": "string", "enum": list(TODO_KINDS)}, "bo_qua": {"type": "integer"}},
         ("khach_id",), chi_tiet_viec, admin=True),
    Tool("container_trung", "Tìm container có ở nhiều khách trên toàn sổ, mọi tháng, không cần biết trước số cont. "
         "Gọi tiếp bo_qua_tiep nếu còn; không tự kết luận nhập trùng.", {"bo_qua": {"type": "integer"}}, (), container_trung),
    Tool("no_cuoi_thang", "Tổng nợ cuối từng tháng của cả công ty (mọi khách), mặc định 12 tháng tới tháng này; `tu`, `den` "
         "YYYY-MM, tối đa 36 tháng, không quá tháng này. Mỗi tháng: nợ cuối tháng và số khách còn nợ, khách trả dư, số dư ròng, "
         "đầu tháng, phát sinh, đã thu; tháng này chưa hết là số đến hôm nay. Dùng cho câu nợ cuối tháng, nợ tăng hay giảm qua các "
         "tháng, vẽ biểu đồ theo tháng.",
         {"tu": MONTH_PARAM, "den": MONTH_PARAM}, (), no_cuoi_thang),
    Tool("khoang_thoi_gian", "Đổi 'hai tháng vừa rồi', 'trên 3 tháng', 'từ 3 tháng' ra mốc lịch giờ Việt Nam. "
         "Nêu khoảng đã dùng. Riêng trễ nợ dùng danh_sach_khach tre_thang/so_sanh, không dùng tuổi ngày chuyến.",
         {"cau": {"type": "string"}}, ("cau",), khoang_thoi_gian),
    Tool("tim_khach", "Tìm sổ khách theo tên (không cần dấu) hay mã sổ (\"sổ 12\"). Dùng trước mọi công cụ cần khach_id. Đưa đủ chữ người hỏi gõ về "
         "khách: tên, mã HTH, mặt hàng, cảng/đường bộ. can_chon=false là chắc đúng sổ: trả lời luôn; can_chon=true thì hỏi lại.",
         {"ten": {"type": "string"}}, ("ten",), tim_khach),
    Tool("tong_quan", "Tổng nợ mọi khách, nợ theo hạn trả, quá hạn, nợ theo mặt hàng, khách nợ nhiều nhất, khách nào đang trả dư "
         "(trả nhiều hơn nợ; tên và số tiền ở viec_cho.credit), việc chờ, hôm nay (trang Tổng quan).", {}, (), tong_quan),
    Tool("danh_sach_khach", "Danh sách mọi khách đang nợ (không chỉ 10 khách đầu của tong_quan): lọc `loc` (tat_ca, qua_han, tre_lau "
         "= trễ từ 3 tháng, can_chu_y, moi), `mat_hang` (chữ, không cần dấu; thêm cảng/bộ được: 'sầu riêng cảng'), "
         "xếp `xep` (no, qua_han, lau_chua_tra, no_cu; có tre_thang thì mặc định qua_han, xếp theo phần đã trễ), `toi_da` 1-40 dòng (mặc định 20). Xem tiếp ngay trong chat: giữ "
         "loc/xep/mat_hang và đặt bo_qua bằng tiep_tu của kết quả trước, kèm đúng phien_du_lieu để giữ nguyên bản dữ liệu (hạn 10 phút), tới khi tiep_tu là null; "
         "không yêu cầu mở trang khác. Có tổng nợ và tổng quá hạn của mọi khách khớp.",
         {"loc": {"type": "string", "enum": list(LIST_FILTERS)}, "xep": {"type": "string", "enum": list(LIST_ORDERS)},
          "mat_hang": {"type": "string"}, "toi_da": {"type": "integer"},
          "bo_qua": {"type": "integer", "minimum": 0, "maximum": 999999},
          "phien_du_lieu": {"type": "string", "description": "Mã bản dữ liệu từ kết quả trước, bắt buộc khi xem tiếp."},
          "tre_thang": {"type": "integer", "description": "Lọc trễ nợ theo số tháng chính xác, ví dụ 3"},
          "so_sanh": {"type": "string", "enum": ["gt", "gte"], "description": "gt: trên; gte: từ/ít nhất"}}, (), danh_sach_khach),
    Tool("no_khach", "Một khách còn nợ bao nhiêu, quá hạn bao nhiêu, trả lần cuối khi nào, chuyến gần nhất, nợ từng tháng.",
         ID_PARAM, ("khach_id",), no_khach),
    Tool("no_theo_thang", "Nợ của một khách theo tháng trong năm nay: phần nợ phát sinh mỗi tháng còn chưa thu (`theo_thang_vnd` "
         "tháng → số; `no_tung_thang` cùng số ấy thành dòng `thang`, `con_no_vnd` để vẽ cột), không phải số dư cuối tháng; có "
         "`thang` thì chi tiết tháng đó (phát sinh, đã thu, chuyến kèm số cont, nơi đi/đến, phiếu).",
         {**ID_PARAM, "thang": MONTH_PARAM}, ("khach_id",), no_theo_thang),
    Tool("so_khach_thang", "Chuyến (số cont, booking, nơi đi/đến, shipper, hãng tàu, giá), phiếu thu, điều chỉnh của một khách trong "
         "một tháng (trang Sổ khách); `thang_khoa`: tháng đó của sổ khóa hay mở (theo từng sổ; chưa mở/khóa tay thì chỉ tháng hiện tại "
         "mở); `vat`: sổ có tính VAT ở tháng đó không, tính trên gì. Câu \"tháng X (tháng trước) còn nợ bao nhiêu\" dùng `no_theo_thang` có `thang`; số dư cuối tháng chỉ khi hỏi \"cuối tháng\".", {**ID_PARAM, "thang": MONTH_PARAM}, ("khach_id", "thang"), so_khach_thang),
    Tool("lich_su_so", "Ai sửa gì trong sổ một khách: tên người làm (Máy là máy tự ghi), loại thao tác, giá trị trước → sau, lúc nào; "
         "mặc định 7 ngày gần nhất, tối đa 50 thao tác. Không có chữ ghi chú hay lý do gõ tay.",
         {**ID_PARAM, "tu_ngay": DAY_PARAM, "den_ngay": DAY_PARAM}, ("khach_id",), lich_su_so),
    Tool("bang_gia", "Bảng giá của một khách và các chuyến khác bảng giá. bang_gia_chi_tiet là bảng phẳng theo location "
         "(tỉnh/nơi đi giữ nguyên nguồn), tu_ngay, den_ngay, loai, unit_price_vnd; gia_truoc_vnd và thay_doi_vnd do code tính "
         "so với kỳ trước cùng nơi đi, nơi đến và loại giá. NULL là chưa có cơ sở so sánh; không tự tính hay coi NULL là 0. "
         "Bảng chi tiết phân trang toi_da 1-40 dòng (mặc định 40); xem tiếp giữ khach_id, đặt bo_qua bằng tiep_tu "
         "của kết quả trước kèm đúng phien_du_lieu (giữ nguyên bản dữ liệu 10 phút), tới khi tiep_tu là null. "
         "Xem tiếp trong chat, không yêu cầu mở trang khác.",
         {**ID_PARAM, "toi_da": {"type": "integer", "minimum": 1, "maximum": 40},
          "bo_qua": {"type": "integer", "minimum": 0, "maximum": 999999},
          "phien_du_lieu": {"type": "string", "description": "Mã bản dữ liệu từ kết quả trước, bắt buộc khi xem tiếp."}}, ("khach_id",), bang_gia),
    Tool("bang_thu", "Tiền thu theo ngày tiền về: tổng tháng, một ngày, hoặc phiếu của một khách trong tháng (trang Bảng thu).",
         {"thang": MONTH_PARAM, "ngay": DAY_PARAM, **ID_PARAM}, (), bang_thu),
    Tool("hua_tra", "Một khách hứa trả khi nào, đã báo chuyển chưa, hứa có giữ không (`status` kept giữ, missed lỡ hẹn, pending "
         "chưa tới hẹn); `hua_lo_hen` là các lời hứa đã lỡ hẹn, mỗi dòng có tên khách. Chỉ tra từng khách.",
         ID_PARAM, ("khach_id",), hua_tra),
    Tool("so_cont_khach", "Từng khách đi bao nhiêu cont trong một tháng, nhiều trước; kèm tổng số cont và số khách. Có `khach_id` thì số cont của "
         "riêng khách đó. Mọi câu đếm cont, đếm chuyến theo khách dùng công cụ này, không tự đếm dòng của công cụ khác.",
         {"thang": MONTH_PARAM, "toi_da": {"type": "integer", "description": "1-40 khách, mặc định 10"},
          "khach_id": ID_PARAM["khach_id"]}, (), so_cont_khach),
    Tool("bao_cao_thang", "Số chuyến theo booking, Sheet, web của một tháng; `thieu` = true để kèm danh sách chuyến thiếu (chậm hơn).",
         {"thang": MONTH_PARAM, "thieu": {"type": "boolean"}}, (), bao_cao_thang),
    Tool("lan_cuoi_noi_chuyen", "Lần cuối nhắn với khách trên Zalo (chỉ giờ và số tin, không có chữ tin).",
         {"ten": {"type": "string"}}, ("ten",), lan_cuoi_noi_chuyen),
    Tool("tim_container", "Tra một số cont trên mọi sổ (gõ đủ số hoặc vài số cuối, ít nhất 4 ký tự): số cont đầy đủ, của khách nào, "
         "tháng nợ, ngày chuyến, đã tính tiền chưa. Không cần tim_khach trước.",
         {"so": {"type": "string", "description": "số cont hoặc vài số cuối"}}, ("so",), tim_container),
    Tool("tra_tai_lieu", "Tra quy tắc nghiệp vụ, quyết định, spec, cách dùng từng màn (có gì, vào bằng đường nào, bấm gì) và việc "
         "phải làm khi web dừng, theo từ khóa (không cần dấu): dùng cho câu hỏi "
         "'vì sao', 'luật là gì', 'trang này dùng làm gì', 'làm thế nào'. Trả đoạn trích kèm file nguồn và mã quyết định.",
         {"tu_khoa": {"type": "string"}}, ("tu_khoa",), tra_tai_lieu),
    Tool("viec_da_lam", "Ai (tên người làm, hay máy) đã ghi gì vào sổ nào trong một ngày (mặc định hôm nay).", {"ngay": DAY_PARAM}, (),
         viec_da_lam, admin=True),
    Tool("may_chay", "Máy có chạy không: lượt kiểm booking, các việc định kỳ, máy Zalo.", {}, (), may_chay, admin=True),
    Tool("doi_xe", "Đội xe trong tháng: từng tài xế (tên) còn ứng bao nhiêu; từng xe (biển số) chạy bao nhiêu chặng (`so_chang`, xe "
         "nhiều chặng lên trước) và còn bao nhiêu chặng chưa phí (`so_chang_chua_phi`); có `loai` (nguoi|xe) "
         "và `id` thì sổ của người hay xe đó (chặng kèm cont, nơi lấy/hạ). Hỏi theo tên tài xế hay biển số: gọi không có `loai` "
         "để tìm id trước.",
         {"thang": MONTH_PARAM, "loai": {"type": "string", "enum": ["nguoi", "xe"]}, "id": {"type": "integer"}}, (), doi_xe, admin=True),
    Tool("thu_chi", "Khoản thu, chi, ứng khách báo qua Zalo, gắn với sổ, xe hay tài xế nào, và trạng thái đối chiếu với sổ (không có "
         "chữ tin hay ảnh).", {"tu_ngay": DAY_PARAM, "den_ngay": DAY_PARAM}, (), thu_chi, admin=True),
    Tool("nhat_ky_web", "Web mới thêm gì trong 7 ngày gần nhất.", {}, (), nhat_ky_web, admin=True),
    Tool("viec_can_lam", "Hôm nay cần sửa gì (trang Việc cần làm): bao nhiêu sổ còn việc như số trên menu, từng loại việc, danh sách "
         "từng sổ còn việc kèm số mục mỗi việc, máy đã làm gì hôm nay. `loai` để chỉ lấy sổ có một việc (vd chuyen_moi_tu_sheet, "
         "chuyen_can_xem, phu_phi_ps); hỏi chi tiết nhiều loại thì gọi một lần không có `loai`.",
         {"loai": {"type": "string", "enum": list(TODO_KINDS)}}, (), viec_can_lam, admin=True),
    Tool("viec_web", "Việc làm web cho sếp theo dõi (trang Theo dõi việc): việc đang làm, sắp làm, tạm dừng, việc chờ sếp quyết và "
         "cần chọn gì, việc đã lên web gần đây, PR của từng việc. `cot` (quyet|dang|sap|dung|xong) để chỉ lấy một cột.",
         {"cot": {"type": "string", "enum": list(VIEC_COLS)}}, (), viec_web, admin=True),
    Tool("nguoi_dung_web", "Ai dùng web (trang Người dùng): tên, quản lý hay nhân viên, ai đang mở web, lần vào gần nhất, bao nhiêu "
         "người vào hôm nay.", {}, (), nguoi_dung_web, admin=True),
    Tool("loai_phu_phi", "Các loại phụ phí (trang Loại phụ phí): tên, phí dịch vụ hay chi hộ, cộng hay trừ vào tiền chuyến, còn dùng "
         "không, bao nhiêu chuyến và bao nhiêu sổ đang có phụ phí đó. Không có giá: giá phụ phí theo từng chuyến, xem so_khach_thang.",
         {}, (), loai_phu_phi, admin=True),
)
BY_NAME = {tool.name: tool for tool in TOOLS}


CHECK_CODE = re.compile(r"[^a-z_]")


def self_check(api: WebApi, user: User, now: float, docs_root: Path | None = None) -> list[str]:
    """Tự kiểm mỗi ngày (spec Phần 6, không gọi model): chạy từng công cụ trên API thật với một khách mẫu đang nợ.
    Trả danh sách "công_cụ:mã_lỗi" của công cụ lỗi; rỗng là mọi công cụ còn đọc đúng khuôn. Bỏ `lan_cuoi_noi_chuyen` (cần bản
    xuất chat Zalo, thiếu thì API trả 503 mà không phải lỗi) và danh sách chuyến thiếu (chậm)."""
    ctx = Context(api, user, now=now, docs_root=docs_root)
    failed: list[str] = []

    def attempt(name: str, args: dict) -> None:
        result, error = run(ctx, name, args)
        if error:
            failed.append(f"{name}:{CHECK_CODE.sub('_', str(result.get('loi', 'loi')).lower())[:40]}")

    attempt("tong_quan", {})
    try:
        debt = ctx.get("debt")
        sample = next((row["customer_id"] for row in debt.get("customers", [])
                       if isinstance(row, dict) and isinstance(row.get("customer_id"), int) and not isinstance(row["customer_id"], bool)), None)
    except (ApiError, AttributeError):
        sample = None
    if sample is not None:
        month = dt.datetime.fromtimestamp(now, VN).strftime("%Y-%m")
        for name, args in (("no_khach", {}), ("no_theo_thang", {}), ("so_khach_thang", {"thang": month}), ("lich_su_so", {}),
                           ("bang_gia", {}), ("hua_tra", {})):
            attempt(name, {"khach_id": sample, **args})
    for name in ("bang_thu", "bao_cao_thang", "no_cuoi_thang", *(tool.name for tool in TOOLS if tool.admin and not tool.required)):
        if user.role == "admin" or not BY_NAME[name].admin:
            attempt(name, {})
    attempt("tim_khach", {"ten": "a"})
    attempt("tim_container", {"so": "ZZZZ0000"})      # số không có thật: chỉ kiểm API còn trả đúng khuôn
    if docs_root is not None:
        attempt("tra_tai_lieu", {"tu_khoa": "công nợ"})
    return failed


def for_role(role: str) -> list[Tool]:
    return [tool for tool in TOOLS if role == "admin" or not tool.admin]


def run(ctx: Context, name: str, args: object) -> tuple[dict, bool]:
    """Chạy một công cụ → (kết quả, có phải lỗi). Lỗi là mã ngắn để model sửa tham số hay báo không tra được."""
    tool = BY_NAME.get(name)
    if tool is None or (tool.admin and ctx.user.role != "admin"):
        return {"loi": "khong_co_cong_cu_nay"}, True
    if not isinstance(args, dict):
        return {"loi": "tham_so_sai"}, True
    try:
        result = tool.run(ctx, args)
        if "phien_du_lieu" not in result:   # bản tra nhiều trang đã giữ tên web: trang sau không đọc lại danh sách khách
            result = cach_ghi.web_names(result, lambda book, text: _web_name(ctx, book, text))
        result = fit(result)
        if name == "danh_sach_khach":
            # fit may shorten the page: the next page must start after rows actually delivered.
            delivered = len(result["khach"])
            next_offset = result["bo_qua"] + delivered
            result.update(so_khach_tra_ve=delivered, so_khach_con_lai=max(0, result["so_khach_khop"] - next_offset),
                          tiep_tu=next_offset if next_offset < result["so_khach_khop"] else None)
        elif name == "bang_gia":
            delivered = len(result["bang_gia_chi_tiet"])
            next_offset = result["bo_qua"] + delivered
            result.update(so_dong_gia_tra_ve=delivered, so_dong_gia_con_lai=max(0, result["so_dong_gia"] - next_offset),
                          tiep_tu=next_offset if next_offset < result["so_dong_gia"] else None)
        page_key = {"chi_tiet_viec": "chi_tiet", "container_trung": "container_trung"}.get(name)
        if page_key and result.get("da_cat"):
            result["bo_qua_tiep"] = _offset(args) + len(result[page_key])
        return result, False
    except (ToolError, phan_trang.PageError) as error:
        return {"loi": str(error)}, True
    except ApiError as error:
        return {"loi": f"api_{error.code}"}, True
    except (KeyError, TypeError, AttributeError, ValueError):
        return {"loi": "du_lieu_api_la"}, True
