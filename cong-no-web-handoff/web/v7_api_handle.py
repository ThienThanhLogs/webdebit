"""`handle` của API V7: một yêu cầu đã qua Handler (Host, danh tính) đi tới route, bộ nhớ đọc, cờ demo/real_copy.

Tách từ `v7_ledger_api.py` 9/12/2026. `handle` đọc `validate`, `touch_inbox`, các bảng route qua tên của module này: test vá
(patch) hai hàm đó thì vá ở đây. Handler gọi `v7_api_handle.handle` qua tên module, nên test thay `handle` cũng vá ở đây.
"""

from __future__ import annotations

import json
import sys
from urllib.parse import parse_qs, urlsplit

import v7_api_state
import v7_api_zalo
import v7_identity
import v7_presence
from v7_api_guard import body_limit, checked_host
from v7_api_routes import POST_HANDLERS, QUIET_POSTS, get_handler
from v7_api_sheet import sheet_queue, with_display_names
from v7_api_validate import ApiError, bad, validate, validate_get
from v7_normalize import readable_legacy_row
from v7_psql import Psql
from v7_sheet_moves import sheet_moves

# Kết quả đọc được gắn cờ demo/real_copy để giao diện ghi rõ nguồn dữ liệu.

FLAGGED_READS = ("get_ledger", "list_customers", "list_offset_sources", "get_dashboard", "get_dashboard_debt", "get_receivables_matrix", "get_receipt_book")


def with_actor_names(ledger: dict) -> dict:
    """SO-GON-04 (L6): Lịch sử ghi tên ngắn người làm theo bảng tên của PRESENCE-01, không phải login. Chỉ thêm `actor_name`."""
    events = ledger.get("events")
    if not isinstance(events, list):
        return ledger
    names = v7_api_state.PRESENCE.names()
    return {**ledger, "events": [{**event, "actor_name": v7_presence.display_name(event["actor"], names)}
                                 if isinstance(event, dict) and isinstance(event.get("actor"), str) else event
                                 for event in events]}


def with_cell_notes(ledger: dict, runner, payload: dict, actor: str) -> dict:
    """GHI-CHU-CHUYEN-01: gắn `cell_notes` (ghi chú từng ô, người ghi là tên ngắn) vào mỗi chuyến và dòng sổ gốc của thân GET sổ.

    Đọc riêng, sau số sổ, cùng bộ nhớ và dấu theo sổ. Ghi chú hỏng hay DB chưa có hàm thì sổ vẫn trả đủ số, không có `cell_notes`,
    và màn không hiện chỗ ghi chú. Không sửa dict vào."""
    if not any(isinstance(ledger.get(part), list) for part in ("trips", "legacy_rows")):
        return ledger
    try:
        notes = v7_api_state.READS.run(runner, "get_cell_notes", payload, actor)
        names = v7_api_state.PRESENCE.names()
        held = {part: {row_id: {cell: {**note, "by": v7_presence.display_name(note["by"], names)} for cell, note in cells.items()}
                       for row_id, cells in notes[part].items()} for part in ("trips", "legacy_rows")}
    except Exception as exc:  # noqa: BLE001  ghi chú không được làm hỏng lượt mở sổ
        print(f"V7 API: không đọc được ghi chú ô ({getattr(exc, 'code', None) or type(exc).__name__})", file=sys.stderr, flush=True)
        return ledger
    return {**ledger, **{part: [{**row, "cell_notes": rows.get(str(row.get("id")), {})} if isinstance(row, dict) else row for row in ledger[part]]
                         for part, rows in held.items() if isinstance(ledger.get(part), list)}}


def book_only(method: str, path: str, query: str) -> bool:
    """`GET /api/v7/ledger?book=1`: trả số sổ ngay, không chờ tám phần chiếu Sheet/phí/booking.

    Lượt đọc ngay sau khi ghi dùng cờ này. Phần chiếu về ở lượt GET đầy đủ kế tiếp. Mở sổ và nhịp 60 giây vẫn đọc đủ."""
    return method == "GET" and path == "/api/v7/ledger" and parse_qs(query).get("book") == ["1"]


def public_ledger(ledger: dict) -> dict:
    """MO-SO-NHANH-02: thân GET sổ không có Lịch sử (nạp riêng khi mở khung) và ô Sheet thô `display.cells` (không màn nào đọc).

    Chỉ cắt ở tầng HTTP, sau khi chiếu hàng chờ: `sheet_projection` cần `events`, công cụ đọc `cells` qua runner. Không sửa dict vào.
    Cùng chỗ này, ô chữ của dòng sổ gốc còn dạng "3.0E11" hiện đủ chữ số (`readable_legacy_row`), cho trang và debit note, và chuyến
    sang tháng khác theo Sheet có thêm `sheet_moves` (các tháng đã rời), vì sau đây không còn `events` để biết.
    """
    body = {key: value for key, value in ledger.items() if key != "events"}
    if moves := sheet_moves(ledger):
        body["trips"] = [{**trip, "sheet_moves": moves[trip["id"]]} if isinstance(trip, dict) and trip.get("id") in moves else trip for trip in ledger["trips"]]
    rows = ledger.get("legacy_rows")
    if isinstance(rows, list):
        body["legacy_rows"] = [{**row, "display": {key: value for key, value in row["display"].items() if key != "cells"}}
                               if isinstance(row, dict) and isinstance(row.get("display"), dict) else row
                               for row in map(readable_legacy_row, rows)]
    return body


def with_mark_names(result: dict) -> dict:
    """GHI-CHU-KHACH-01: giấy nhớ ghi tên ngắn người viết như Lịch sử. Chỉ thêm `created_name` cạnh `created_by`."""
    if not result.get("marks"):
        return result
    names = v7_api_state.PRESENCE.names()
    return {**result, "marks": [{**mark, "created_name": v7_presence.display_name(mark["created_by"], names)} for mark in result["marks"]]}


def touch_inbox(raw: bytes) -> None:
    """Sau một lệnh ghi thành công: đánh dấu các sổ trong thân lệnh để hộp ngoại lệ tính lại ở lần đọc sau, và báo các trang
    đang mở sổ đó qua luồng SSE (SO-DOI-TUC-THI-01). Lệnh không mang mã sổ thì báo mọi sổ: sổ không đổi đọc lại trúng bộ nhớ."""
    try:
        body = json.loads(raw)
    except ValueError:
        body = None
    ids: tuple = ()
    if isinstance(body, dict):
        ids = tuple(body.get(key) for key in ("customer_id", "source_customer_id", "target_customer_id"))
        v7_api_state.INBOX.mark_dirty(*ids)
    v7_api_state.PRESENCE.mark_changed(*ids)


def handle(method: str, target: str, headers: dict[str, str], raw: bytes, runner: Psql, *,
           port: int, host: str, default_actor: str | None = None, actor: str | None = None,
           source_ip: str = "", source_port: int = 0, localapi=None, behind_tailscale_serve: bool = False,
           demo: bool = False, real_copy: bool = False, serve_hosts: tuple[str, ...] = (),
           allowed_logins: frozenset[str] | None = None, local_port: int = 0,
           read_only_uids: frozenset[int] = frozenset()) -> tuple[int, dict]:
    headers = {name.lower(): value for name, value in headers.items()}
    request_host = checked_host(headers.get("host", ""), port, host, behind_tailscale_serve, serve_hosts)
    if method == "POST":
        expected_origin = f"https://{request_host}" if behind_tailscale_serve and request_host in serve_hosts else f"http://{request_host}"
        if headers.get("origin") != expected_origin:
            raise ApiError(403, "INVALID_ORIGIN", "Nguồn yêu cầu không hợp lệ.")
        if headers.get("content-type", "").lower() != "application/json":
            raise ApiError(415, "INVALID_CONTENT_TYPE", "Cần gửi JSON.")
        parts = urlsplit(target)
        if len(raw) > body_limit(parts.path):
            raise ApiError(413, "BODY_TOO_LARGE", "Dữ liệu gửi quá lớn.")
        if parts.query:
            bad()
    elif method == "GET":
        parts = urlsplit(target)
    else:
        raise ApiError(405, "METHOD_NOT_ALLOWED", "Phương thức không được hỗ trợ.")
    # Danh tính giải một lần, sau kiểm Host/Origin/Content-Type/kích thước và trước khi đọc thân lệnh.
    # Handler luôn giải danh tính trước khi gọi vào đây, nên chỉ test hoặc công cụ gọi thẳng handle()
    # không truyền actor mới tới nhánh này.
    if actor is None:
        actor = v7_identity.resolve_actor(source_ip, headers, localapi, source_port=source_port,
                                          behind_tailscale_serve=behind_tailscale_serve, allowed_logins=allowed_logins,
                                          local_port=local_port, read_only_uids=read_only_uids, write=method != "GET")
    if method == "POST":
        quiet = QUIET_POSTS.get(parts.path)
        if quiet is not None:
            return quiet(raw, actor)
        # Bỏ dấu đọc lấy trước lệnh ghi. Bỏ lần nữa sau khi ghi xong, kể cả khi ghi lỗi, để GET sau không dùng dấu cũ.
        v7_api_state.READS.forget_stamp()
        try:
            special = POST_HANDLERS.get(parts.path)
            if special is not None:
                status, body = special(raw, runner, actor)
                touch_inbox(raw)
                v7_api_state.WARMER.poke()
                v7_api_state.BOOKS.poke()
                return status, body
            function, payload = validate(parts.path, raw)
        finally:
            v7_api_state.READS.forget_stamp()
    elif (get := get_handler(parts.path)) is not None:
        return get(parts, runner, actor)
    elif parts.path == "/api/v7/marks":
        function, payload = v7_api_zalo.parse_marks(parts.query)
    elif parts.path == "/api/v7/marks/image":
        function, payload = v7_api_zalo.parse_mark_image(parts.query)
    else:
        function, payload = validate_get(parts.path, parts.query)
    # HIEU-NANG-01: GET đọc nặng qua bộ nhớ theo dấu dữ liệu (các GET trong một nhịp ngắn dùng chung dấu, lệnh ghi của API bỏ
    # dấu đó nên đọc ngay sau ghi thấy bản mới); POST đi thẳng.
    if method == "GET":
        if function == "get_ledger" and not book_only(method, parts.path, parts.query):
            result = v7_api_state.full_ledger(runner, payload, actor)
            v7_api_state.BOOKS.seen(payload["customer_id"])
        else:
            result = v7_api_state.READS.run(runner, function, payload, actor)
    else:
        try:
            result = runner.run(function, payload, actor)
        finally:
            v7_api_state.READS.forget_stamp()
    if method == "POST" and function not in ("preview_price_table", "preview_delete_rows"):   # xem trước không ghi gì
        touch_inbox(raw)
        v7_api_state.WARMER.poke()
        v7_api_state.BOOKS.poke()
    if function == "list_customers" and parts.path == "/api/v7/customers":
        result = with_display_names(result)
    if parts.path == "/api/v7/sheet-queue":
        return 200, sheet_queue(result, parts.query)
    if function == "get_ledger":
        result = with_cell_notes(public_ledger(result), runner, payload, actor)   # bản đầy đủ đã gắn phần chiếu ở full_ledger
    if function in ("get_ledger_events", "get_activity", "get_fee_type_overview"):
        result = with_actor_names(result)
    if function == "get_marks":
        result = with_mark_names(result)
    if function == "list_offset_sources":
        result = {"sources": result}
    if demo and function in FLAGGED_READS:
        result = {**result, "demo": True}
    if real_copy and function in FLAGGED_READS:
        result = {**result, "real_copy": True}
    return 200, result
