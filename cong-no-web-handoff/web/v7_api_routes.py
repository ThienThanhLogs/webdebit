"""Bảng định tuyến của API V7: route POST và GET ngoài bảng ROUTES của `v7_api_tables`, mỗi route trỏ thẳng tới hàm.

Tách từ `v7_ledger_api.py` 9/12/2026. `v7_api_handle.handle` tra các bảng này; route mới thêm một dòng ở đây.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any
from urllib.parse import SplitResult, parse_qs

import v7_access
import v7_api_doixe
import v7_api_khach
import v7_api_sheet
import v7_api_sheet_remember
import v7_api_state
import v7_api_zalo
import v7_booking_view
import v7_bot_zalo
import v7_cash_chat
import v7_client_log
import v7_company_info
import v7_debit_note_config
import v7_hoi
import v7_hoi_cuoc
import v7_hoi_ghim
import v7_hoi_loi_dan
import v7_hoi_loi_dan_thu
import v7_insurance_queue
import v7_last_seen
import v7_machine
import v7_month_missing
import v7_month_report
import v7_nhat_ky
import v7_noi_wechat
import v7_presence
import v7_ps_audit
import v7_revenue
import v7_role
import v7_theo_doi
import v7_theo_doi_tep
import v7_todo_badge
import v7_zalo_chat
from v7_api_sheet import (
    approve_ps_fees,
    approve_sheet,
    assign_road_trip,
    assign_sheet_trip,
    keep_sheet_task,
    refresh_sheet,
    resolve_sheet_conflict,
)
from v7_api_tables import ERRORS, MARK_IMAGE_PATH
from v7_api_validate import ApiError, bad, positive_int, validate_get
from v7_psql import Psql


def presence_tab(query: str) -> str:
    values = parse_qs(query, keep_blank_values=True)
    if set(values) != {"tab"} or len(values["tab"]) != 1 or not v7_presence.TAB.fullmatch(values["tab"][0]):
        bad()
    return values["tab"][0]


def file_reply(path: str, query: str, actor: str) -> tuple[tuple[tuple[str, str], ...], bytes] | None:
    """GET trả byte, không phải JSON: (đầu trả lời, thân), hay None khi không phải đường loại này. Gọi sau xác thực danh tính và
    sau `v7_role` (đường chỉ quản lý đã bị chặn với người dùng thường)."""
    if path == v7_bot_zalo.IMAGE_PATH:
        # ZALO-BOT-01: ảnh đã lưu của tin đi qua bot (tiền tố /api/v7/bot-zalo: chỉ quản lý).
        kind, data = v7_bot_zalo.image(query, actor)
        return v7_bot_zalo.image_headers(kind, len(data)), data
    if path.startswith(v7_insurance_queue.CERT_PREFIX):
        # BAO-HIEM-ZALO-01: PDF giấy bảo hiểm; chỉ giấy trong bản chụp hiện tại.
        if query:
            bad()
        data = v7_api_sheet.insurance_cert(path.removeprefix(v7_insurance_queue.CERT_PREFIX))
        return (("Content-Type", "application/pdf"), ("Content-Length", str(len(data))),
                ("Content-Disposition", 'inline; filename="giay-bao-hiem.pdf"'), ("Cache-Control", "private, no-store"),
                ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer")), data
    return None


def presence_stream_query(query: str) -> tuple[str, str | None]:
    """`tab`, và `browser` khi cả trình duyệt dùng chung một luồng (MOT-DUONG-01)."""
    values = parse_qs(query, keep_blank_values=True)
    if set(values) not in ({"tab"}, {"tab", "browser"}) or any(
            len(value) != 1 or not v7_presence.TAB.fullmatch(value[0]) for value in values.values()):
        bad()
    return values["tab"][0], values.get("browser", [None])[0]


def report_presence(raw: bytes, actor: str) -> tuple[int, dict]:
    try:
        report = v7_presence.parse(raw)
        v7_api_state.PRESENCE.report(actor, report)
        v7_last_seen.SEEN.touch(actor)   # LAN-VAO-01: lần vào gần nhất trên trang Người dùng
        if report["page"] == "so-khach":
            v7_api_state.BOOKS.seen(report["customer_id"])   # HIEU-NANG-04: tab đang mở sổ (cả ngay sau khi API khởi động lại)
    except v7_presence.PresenceError as exc:
        if str(exc) == "BODY_TOO_LARGE":
            raise ApiError(413, "BODY_TOO_LARGE", "Dữ liệu gửi quá lớn.") from exc
        if str(exc) == "TOO_MANY_TABS":
            raise ApiError(429, "TOO_MANY_TABS", "Đang mở quá nhiều tab.") from exc
        bad()
    return 200, {"people": v7_api_state.PRESENCE.view(actor, report["tab"])}


def handle_reminder(raw: bytes, runner: Psql, actor: str) -> tuple[int, dict]:
    # NHAC-NO-01: ghi mốc "đã nhắc" đòi nợ. Ghi chú ngoài đường tiền: không version/idempotency.
    try:
        body = json.loads(raw)
    except ValueError:
        body = None
    if (not isinstance(body, dict) or set(body) != {"customer_id", "source"}
            or not positive_int(body.get("customer_id"))
            or body.get("source") not in ("copy-button", "manual", "zalo")):
        bad("INVALID_REMINDER", ERRORS["INVALID_REMINDER"][1])
    return 200, runner.run("record_reminder", {"customer_id": body["customer_id"], "source": body["source"]}, actor)


# POST ngoài bảng ROUTES: thân JSON riêng, không qua validate(); mỗi hàm tự kiểm và trả (status, body).
POST_HANDLERS = {
    "/api/v7/sheet/trips/assign": assign_sheet_trip,
    "/api/v7/sheet/road/assign": assign_road_trip,
    "/api/v7/sheet/tasks/keep": keep_sheet_task,
    "/api/v7/sheet/approve": approve_sheet,
    "/api/v7/sheet/resolve": resolve_sheet_conflict,
    "/api/v7/ps/fees": approve_ps_fees,
    "/api/v7/ps/decision": v7_ps_audit.decide,
    "/api/v7/sheet/refresh": lambda raw, runner, actor: refresh_sheet("POST", raw, actor),
    "/api/v7/reminders": handle_reminder,
    "/api/v7/zalo/link": v7_api_zalo.handle_link,
    "/api/v7/zalo/unlink": lambda raw, runner, actor: v7_api_zalo.handle_link(raw, runner, actor, unlink=True),
    "/api/v7/marks": v7_api_zalo.handle_mark,
    "/api/v7/marks/cancel": v7_api_zalo.handle_cancel,
    MARK_IMAGE_PATH: v7_api_zalo.handle_image,   # GHI-CHU-KHACH-01
    "/api/v7/cash-chat/review": v7_cash_chat.handle_review,   # ZALO-THU-CHI-01 PR-3: chỉ quản lý (v7_role), không ghi tiền
    "/api/v7/machine/office": v7_machine.handle_office,
    **v7_api_doixe.POST_HANDLERS,   # CHI-PHI-XE-01: đội xe
    "/api/v7/admin/users": v7_access.handle_users,   # QUYEN-02: trang Người dùng, chỉ quản lý (v7_role)
    "/api/v7/admin/customers": v7_api_khach.handle_create,   # KHACH-WEB-01: trang Khách, chỉ quản lý (v7_role)
    "/api/v7/admin/booking-names": v7_api_khach.handle_booking_name,   # KHACH-WEB-01
    "/api/v7/admin/booking-names/remember": v7_api_sheet_remember.remember,   # TEN-MAT-HANG-01: Việc cần làm, "Vào sổ, nhớ tên"
}
MACHINE_READS = {"/api/v7/machine": v7_machine.now_view, "/api/v7/machine/now": v7_machine.now_view, "/api/v7/machine/summary": v7_machine.summary}

# Bảng định tuyến (5/12/2026): mỗi route mới thêm một dòng vào QUIET_POSTS, POST_HANDLERS hoặc GET_HANDLERS, không thêm nhánh
# vào `handle`. Như POST_HANDLERS, bảng giữ thẳng hàm (test thay một dòng bằng patch.dict). Đối tượng toàn cục mà test thay cả
# đối tượng (`v7_api_state.READS`, `.INBOX`, `.PRESENCE`, `v7_hoi.HOI`) thì tra lúc gọi, trong lambda hoặc hàm của file này.


def _display_names():
    """Tên ngắn người làm theo bảng tên của PRESENCE-01, đọc bảng một lần cho cả lượt yêu cầu."""
    names = v7_api_state.PRESENCE.names()
    return lambda login: v7_presence.display_name(login, names)


# POST "im lặng": không ghi sổ, nên không bỏ dấu đọc, không đánh dấu hộp ngoại lệ, không đánh thức luồng tính sẵn (HIEU-NANG-03).
# Presence gửi gần mỗi giây khi có người mở (đo trên hao 2/12/2026): nếu nó đánh thức luồng nền thì luồng không bao giờ có
# 2 giây yên và Tổng quan chờ tới 15 giây mới được tính sẵn sau một lệnh ghi thật. Mỗi hàm nhận (raw, actor), trả (status, body).
QUIET_POSTS = {
    # THEO-DOI-01: bảng việc cho sếp, ngoài DB (theo-doi.json cạnh Nhật ký); v7_role đã chặn người không phải quản lý.
    "/api/v7/admin/viec": lambda raw, actor: v7_theo_doi.post(raw, actor, _display_names()),
    # THEO-DOI-01 mục 9: ảnh Trước/Sau, bản bấm thử của thẻ việc; file cạnh theo-doi.json, ngoài DB, chỉ quản lý (v7_role).
    v7_theo_doi_tep.PATH: lambda raw, actor: v7_theo_doi.post_file(raw, actor, _display_names()),
    "/api/v7/presence": report_presence,   # PRESENCE-01: chỉ giữ trong RAM, không ghi DB
    "/api/v7/revenue/refresh": lambda raw, actor: (200, v7_revenue.handle_refresh(raw, actor)),   # DOANH-THU-01: file tín hiệu, chỉ quản lý
    # HOI-WEB-01: câu hỏi ô chat chuyển cho bộ não bot; nút "Báo sai" chỉ ghi nhật ký bộ não. HOI tra lúc gọi (test thay HOI).
    # Quản lý chọn được mức model cho câu (HOI-MAN-01 mục 8); người dùng gửi kèm thì API bỏ.
    v7_hoi.PATH: lambda raw, actor: v7_hoi.HOI.post(raw, actor, admin=v7_role.is_admin()),
    v7_hoi.FLAG_PATH: lambda raw, actor: v7_hoi.HOI.flag(raw, actor),  # noqa: PLW0108
    # HOI-MAN-01 mục 5: ghim màn; danh sách ghim ở bộ não, API chỉ chuyển và kiểm mã câu là của login này.
    v7_hoi_ghim.PATH: v7_hoi_ghim.pin,
    v7_hoi_ghim.UNPIN_PATH: v7_hoi_ghim.unpin,
    v7_hoi_ghim.OPEN_PATH: v7_hoi_ghim.open_pin,
    # HOI-MAN-01 mục 7: xóa một cuộc hỏi đã lưu; các cuộc ở bộ não, API chỉ chuyển theo login đã giải.
    v7_hoi_cuoc.DELETE_PATH: v7_hoi_cuoc.delete,
    # HOI-LOI-DAN-01: lời dặn thêm cho bot, lưu ở bộ não; dưới /api/v7/admin nên v7_role chỉ cho quản lý.
    v7_hoi_loi_dan.PATH: lambda raw, actor: v7_hoi_loi_dan.save(raw, actor, _display_names()),
    v7_hoi_loi_dan_thu.PATH: lambda raw, actor: v7_hoi_loi_dan_thu.start(raw, actor, _display_names()),   # thử lời dặn trước khi lưu
    v7_bot_zalo.SEND_PATH: v7_bot_zalo.send,   # trang Bot Zalo (chỉ quản lý): nick của bot gửi tin vào cuộc trong danh sách
    v7_bot_zalo.GROUPS_PATH: v7_bot_zalo.toggle,   # trang Bot Zalo: bật/tắt bot cho một nhóm (gõ đúng tên nhóm khi bật)
    v7_noi_wechat.PATH: v7_noi_wechat.work,   # WECHAT-BOT-01 mục 8: người đang xem quét QR nối WeChat của mình, hoặc gỡ
    v7_noi_wechat.ADMIN_PATH: v7_noi_wechat.allow,   # ai được dùng bot WeChat, chỉ quản lý
    v7_client_log.PATH: v7_client_log.post,   # GHI-CAU-BAO-01: chỉ in một dòng vào log
}


def _no_query(read):
    """GET không nhận tham số: có chuỗi truy vấn thì `bad()` như mọi route; `read(runner, actor)` trả thân 200."""
    def route(parts, runner, actor):
        if parts.query:
            bad()
        return 200, read(runner, actor)
    return route


def _customer_id(query: str) -> int:
    """Mã sổ của GET chỉ nhận `customer_id`, kiểm y như GET sổ."""
    return validate_get("/api/v7/ledger", query)[1]["customer_id"]


def _sheet_refresh_status(parts, runner, actor):
    """Trạng thái lượt đọc Sheet ngay (specs/v7-sheet-refresh.md); thân GET không dùng."""
    if parts.query:
        bad()
    return refresh_sheet("GET", b"", actor)


def _machine_read(parts, runner, actor):
    """MAY-CHAY-01: đọc file của job, không qua DB. Bản cho Hermes (`/summary`) không được có chữ lấy từ Sheet, nên việc của
    hộp chờ chỉ đi cùng hai route cho trang."""
    if parts.query:
        bad()
    body = MACHINE_READS[parts.path]()
    return 200, body if parts.path == "/api/v7/machine/summary" else {**body, "auto": v7_api_state.INBOX.auto_today()}


def _debit_note_config(parts, runner, actor):
    """DEBIT-NOTE-03: file cấu hình ngoài DB (mẫu, công ty, ngân hàng, tên phí)."""
    try:
        return v7_debit_note_config.handle_get(parts.query)
    except v7_debit_note_config.ConfigError as exc:
        raise ApiError(exc.status, exc.code, exc.message) from exc


def _company_info(parts, runner, actor):
    """THONG-TIN-CTY-01: bản chụp Sheet thông tin khách hàng do timer ghi, ngoài DB."""
    try:
        return v7_company_info.handle_get(parts.query)
    except v7_company_info.InfoError as exc:
        raise ApiError(exc.status, exc.code, exc.message) from exc


def _zalo_chat(parts, runner, actor):
    """ZALO-CHAT-01: đọc bản xuất chat ngoài DB."""
    try:
        status, body = v7_zalo_chat.handle_get(parts.path, parts.query)
    except v7_zalo_chat.ChatError as exc:
        raise ApiError(exc.status, exc.code, exc.message) from exc
    if parts.path == "/api/v7/zalo/report":
        # Giờ dựng gói chỉ đổi lúc dựng lại đầy đủ; tin lên liên tục qua delta. Trang Chat Zalo cần nhịp tim máy Zalo để ghi
        # "cập nhật lúc …" cho đúng và "lần cuối" khi máy im (ZALO-THU-CHI-01 "Bị chặn"), cùng luật trang Thu chi.
        body = {**body, "zalo": v7_machine.zalo_brief()}
    return status, body


def _doixe_read(parts, runner, actor):
    """CHI-PHI-XE-01: đọc đội xe (schema doixe), thẳng runner như mọi đọc không nằm trong bộ nhớ đọc; tên ngắn cho người làm.
    DOI-XE-CHANG-01: mục Chặng gộp bản chụp booking (ngoài DB) với get_dieu_do và get_chang_tai_chinh."""
    names = _display_names()
    result = v7_api_doixe.read_route(parts.path, parts.query, runner, actor)
    if result is None:
        function, payload = v7_api_doixe.parse_get(parts.path, parts.query)
        result = runner.run(function, payload, actor)
    return 200, v7_api_doixe.with_names(result, names)


# GET ngoài bảng GET_ROUTES của v7_api_validate: không qua validate_get() và phần đuôi chung của `handle` (bộ nhớ đọc, cờ
# demo/real_copy). Mỗi hàm nhận (parts, runner, actor) — `parts` là urlsplit của đích — tự kiểm query và trả (status, body).
# Mọi route vẫn sau kiểm Host và xác thực danh tính; route chỉ quản lý thì v7_role chặn trước khi tới đây.
GetRoute = Callable[[SplitResult, Psql, str], tuple[int, Any]]   # (parts, runner, actor) → (status, thân)
GET_HANDLERS: dict[str, GetRoute] = {
    "/api/v7/sheet/refresh": _sheet_refresh_status,
    "/api/v7/presence": lambda parts, runner, actor: (200, {"people": v7_api_state.PRESENCE.view(actor, presence_tab(parts.query))}),
    "/api/v7/ps/audit": v7_ps_audit.audit,
    "/api/v7/inbox": _no_query(lambda runner, actor: v7_api_state.INBOX.view(runner)),
    # HOI-WEB-01: login này có được hỏi không (bộ não quyết theo danh sách hỏi của nó); không có bộ não thì không có nút.
    v7_hoi.PATH: _no_query(lambda runner, actor: v7_hoi.HOI.status(actor)),
    # Chi phí từng câu chỉ đưa quản lý (HOI-MAN-01 mục 8).
    v7_hoi.ANSWER_PATH: lambda parts, runner, actor: v7_hoi.HOI.answer(parts.query, actor, admin=v7_role.is_admin()),
    v7_hoi_ghim.PATH: _no_query(lambda runner, actor: v7_hoi_ghim.listing(actor)),
    v7_hoi_cuoc.PATH: _no_query(lambda runner, actor: v7_hoi_cuoc.listing(actor)),   # HOI-MAN-01 mục 7: lịch sử cuộc hỏi
    v7_hoi_cuoc.VIEW_PATH: lambda parts, runner, actor: v7_hoi_cuoc.view(parts.query, actor),
    v7_hoi_loi_dan.PATH: _no_query(lambda runner, actor: v7_hoi_loi_dan.view(actor, _display_names())),   # HOI-LOI-DAN-01, chỉ quản lý
    v7_hoi_loi_dan_thu.PATH: _no_query(lambda runner, actor: v7_hoi_loi_dan_thu.view(actor, _display_names())),   # trạng thái lần thử
    v7_bot_zalo.PATH: _no_query(lambda runner, actor: v7_bot_zalo.overview(actor)),   # trang Bot Zalo, chỉ quản lý
    v7_bot_zalo.VIEW_PATH: lambda parts, runner, actor: v7_bot_zalo.view(parts.query, actor),
    v7_bot_zalo.GROUPS_PATH: _no_query(lambda runner, actor: v7_bot_zalo.groups(actor)),   # trang Bot Zalo: nhóm của nick
    v7_bot_zalo.BAD_PATH: _no_query(lambda runner, actor: v7_bot_zalo.bad_answers(actor)),   # trang Bot Zalo: câu bot trả lời hỏng
    v7_noi_wechat.PATH: _no_query(lambda runner, actor: v7_noi_wechat.mine(actor)),   # trang Nối WeChat (WECHAT-BOT-01 mục 8)
    v7_noi_wechat.ADMIN_PATH: _no_query(lambda runner, actor: v7_noi_wechat.everyone(actor)),   # ai được dùng, chỉ quản lý
    # Số đệm menu Quản trị: ba nguồn của Việc cần làm, chỉ phần hàm đếm cần.
    "/api/v7/todo-badge": lambda parts, runner, actor: (
        200, v7_todo_badge.handle_get(parts.query, runner, v7_api_state.READS, v7_api_state.INBOX, actor)),
    # KIEM-BOOKING-01 + DU-CHUYEN-01: kết quả kiểm Sheet sổ nợ và sổ web so với booking (hai file của lượt đối soát). Dòng
    # "tháng này chưa lên sổ" của phần Sheet được gắn chuyến web qua get_trip_month (bộ nhớ đọc).
    "/api/v7/machine/booking": _no_query(lambda runner, actor: v7_booking_view.check()),
    # ZALO-THU-CHI-01: khoản thu/chi/ứng báo trong nhóm Zalo đã chọn, đối chiếu chỉ đọc với phiếu thu và Đội xe; tin chat không
    # vào model. Luồng 3: danh sách sổ, xe, tài xế cho ô "Gắn sổ/xe" (list_customers và doixe_get_tong).
    "/api/v7/cash-chat": lambda parts, runner, actor: (200, v7_cash_chat.handle_get(parts.query, runner, actor)),
    "/api/v7/cash-chat/targets": lambda parts, runner, actor: (200, v7_cash_chat.handle_targets(parts.query, runner, actor)),
    # BAO-CAO-THANG-01: chuyến theo tháng ngày chuyến, booking ↔ Sheet (file của phép kiểm booking) ↔ web (get_trip_month).
    "/api/v7/report/month": lambda parts, runner, actor: (
        200, v7_month_report.handle_get(parts.query, runner, v7_api_state.READS, actor)),
    # BAO-CAO-THANG-02: chuyến booking có mà web chưa có, kèm lý do máy giữ; trang chỉ gọi khi người dùng mở danh sách.
    "/api/v7/report/month/missing": lambda parts, runner, actor: (
        200, v7_month_missing.handle_get(parts.query, runner, v7_api_state.READS, actor)),
    # DOANH-THU-01: doanh thu và số cont cả năm, file của lượt so booking mỗi giờ; chỉ quản lý (ADMIN_API_PREFIXES).
    "/api/v7/revenue": lambda parts, runner, actor: (200, v7_revenue.handle_get(parts.query)),
    "/api/v7/revenue/refresh": _no_query(lambda runner, actor: v7_revenue.handle_refresh(None, actor)),
    **dict.fromkeys(MACHINE_READS, _machine_read),
    "/api/v7/debit-note/config": _debit_note_config,
    "/api/v7/company-info": _company_info,
    # QUYEN-02: danh sách login được vào sổ, ngoài DB. LAN-VAO-01: kèm lần vào gần nhất và ai đang có tab mở (nhịp "đang xem").
    "/api/v7/admin/users": _no_query(lambda runner, actor: v7_last_seen.SEEN.annotate(
        v7_access.view_users(actor), v7_api_state.PRESENCE.online())),
    # KHACH-WEB-01: mọi sổ kèm tên chủ hàng booking và chủ hàng chưa có sổ.
    "/api/v7/admin/customers": _no_query(v7_api_khach.view),
    # THEO-DOI-01: thẻ việc + PR đang mở (luồng nền đọc GitHub), ngoài DB.
    "/api/v7/admin/viec": _no_query(lambda runner, actor: v7_theo_doi.view(_display_names())),
    # NHAT-KY-01: PR đã merge của repo do luồng nền đọc từ GitHub, ngoài DB.
    "/api/v7/nhat-ky": _no_query(lambda runner, actor: v7_nhat_ky.view()),
}


def get_handler(path: str) -> GetRoute | None:
    """Hàm của một GET tự trả thân: tra đúng đường trong GET_HANDLERS, rồi hai họ đường theo tiền tố; None thì đi đường đọc chung."""
    handler = GET_HANDLERS.get(path)
    if handler is not None:
        return handler
    # /api/v7/zalo/links (ZALO-GROUP-01) là bảng gắn sổ trong DB nên đi đường đọc DB như mọi route.
    if path.startswith("/api/v7/zalo/") and path != "/api/v7/zalo/links":
        return _zalo_chat
    if path == v7_api_doixe.PREFIX or path.startswith(v7_api_doixe.PREFIX + "/"):
        return _doixe_read
    return None
