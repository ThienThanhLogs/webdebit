"""Lớp Handler của API V7: đọc yêu cầu có hạn, giữ kết nối (GIU-KET-NOI-01), xác thực danh tính, quyền, rồi chuyển cho `handle`.

Tách từ `v7_ledger_api.py` 9/12/2026. Phần gửi thân trả lời ở `v7_api_send.ResponseSender` (lớp cha). `handle` và `healthz` gọi
qua tên module (`v7_api_handle.handle`, `v7_api_guard.healthz`): test thay hai hàm đó thì vá ở module định nghĩa. Hằng hạn đọc
và xả thân đọc ở module này: test vá thì vá ở đây.
"""

from __future__ import annotations

import io
import select
import socket
import ssl
import sys
import time
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit

import v7_access
import v7_api_doixe
import v7_api_guard
import v7_api_handle
import v7_api_restart
import v7_api_sheet
import v7_ban_web
import v7_identity
import v7_insurance_queue
import v7_kiem_sau_deploy
import v7_role
import v7_theo_doi
import v7_theo_doi_tep
import v7_zalo_chat
from v7_api_assets import BAN_WEB
from v7_api_guard import (
    HEALTHZ_PATH,
    body_limit,
    checked_host,
    declared_length,
    healthz_allowed,
)
from v7_api_routes import presence_stream_query
from v7_api_send import EXPORT_PATH, ResponseSender
from v7_api_server import ThreadingHTTPServer
from v7_api_tables import MAX_IMAGE_BODY, PAGES
from v7_api_validate import ApiError, bad
from v7_psql import Psql

# Từ chối mà chưa đọc thân lệnh: đóng socket ngay thì phần thân tới sau làm Windows hủy luôn phản hồi lỗi đang
# chờ ở client (WinError 10053). Nên trả lời, gửi FIN rồi xả bỏ thân, có trần để từ chối không tốn tài nguyên.
DISCARD_MAX_BYTES = max(MAX_IMAGE_BODY, v7_theo_doi_tep.MAX_BODY)  # thân hợp lệ lớn nhất vẫn nhận được phản hồi
DISCARD_SECONDS = 2.0               # hạn tổng, client nhỏ giọt cũng không giữ luồng lâu hơn
DISCARD_CHUNK = 64 * 1024
# Audit 23/11/2026 (F3): phần đầu yêu cầu có hạn tuyệt đối, thân lệnh có hạn theo tốc độ tối thiểu chứ không phải 5 giây cho cả
# lần gửi.
HEAD_SECONDS = 10.0                 # dòng đầu + header: client nhỏ giọt từng byte không giữ luồng quá hạn này
UPLOAD_MIN_RATE = 16 * 1024         # thân lệnh: hạn = max(HEAD_SECONDS, cỡ / 16 KB/s)
# GIU-KET-NOI-01 (3/12/2026): cổng 8445 giữ kết nối giữa các yêu cầu, khỏi nối TCP và bắt tay TLS lại cho từng file. Kết nối rảnh
# chờ yêu cầu kế tối đa KEEP_ALIVE_SECONDS (hơn nhịp presence 10 giây), xem socket mỗi IDLE_POLL_SECONDS để đóng ngay khi API
# dừng êm hoặc server cần suất cho kết nối mới.
KEEP_ALIVE_SECONDS = 30.0
IDLE_POLL_SECONDS = 0.5


class _DeadlineReader(io.RawIOBase):
    """rfile của Handler (audit 23/11/2026, F3): mỗi lần recv có hạn = min(hạn nghỉ của lớp, thời gian còn tới mốc tuyệt đối).

    Hạn của socket chỉ tính cho từng lần recv, nên client gửi một byte mỗi 4 giây giữ luồng mãi. Mốc `read_deadline` do
    Handler đặt: HEAD_SECONDS cho phần đầu, theo cỡ cho thân lệnh, hạn xả cho thân bị từ chối.
    """

    def __init__(self, handler: Handler):
        super().__init__()
        self.handler = handler

    def readable(self) -> bool:
        return True

    def readinto(self, buffer) -> int:
        if self.handler.idle and not self.handler.next_request_arrived():
            return 0   # GIU-KET-NOI-01: kết nối rảnh đóng lặng lẽ, như khi client tự đóng
        left = self.handler.read_deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError("request read deadline")
        self.handler.connection.settimeout(min(self.handler.timeout, left))
        return self.handler.connection.recv_into(buffer)


class Handler(ResponseSender):
    runner: Psql
    server: ThreadingHTTPServer
    bind_host = "127.0.0.1"
    port = 8780
    default_actor = None
    dev_actor_mode: bool | None = None
    behind_tailscale_serve = False
    serve_hosts: tuple[str, ...] = ()
    allowed_logins: frozenset[str] | None = None  # ACCESS-01; None only outside Serve mode
    admin_logins: frozenset[str] | None = None  # QUYEN-01; None: every allowed login is admin
    localapi = None
    read_only_uids: frozenset[int] = frozenset()   # F4: uid cục bộ được dùng header danh tính chỉ để đọc (bot Zalo)
    demo = False
    real_copy = False
    body_taken = False
    response_started = False   # đầu trả lời đã gửi: lỗi sau đó chỉ còn cách đóng kết nối, không trả lời lần hai
    status_sent: int | None = None
    actor: str | None = None
    read_deadline = 0.0
    served = False       # GIU-KET-NOI-01: kết nối đã xong ít nhất một yêu cầu
    idle = False         # đang chờ yêu cầu kế trên kết nối giữ mở
    said_close = False   # trả lời đang dựng đã có header Connection
    # Audit 19/11/2026 (A10): StreamRequestHandler.setup đặt hạn này cho socket TRƯỚC khi đọc dòng đầu và header. Trước đây
    # hạn 5 giây chỉ đặt trong _request, tức sau khi header đã đọc xong: client gửi header dở dang giữ một luồng mãi mãi.
    # Hết hạn lúc đọc header thì handle_one_request đóng kết nối. Lúc chờ yêu cầu kế trên kết nối giữ mở (GIU-KET-NOI-01)
    # thì hạn là KEEP_ALIVE_SECONDS, xem next_request_arrived.
    timeout: float = 5

    def setup(self) -> None:
        super().setup()
        if getattr(self.server, "keep_alive", False):
            self.protocol_version = "HTTP/1.1"   # GIU-KET-NOI-01: chỉ cổng 8445; 8780 và bot Zalo vẫn HTTP/1.0
        self.read_deadline = time.monotonic() + HEAD_SECONDS
        self.rfile.close()
        self.rfile = io.BufferedReader(_DeadlineReader(self))

    def handle_one_request(self) -> None:
        if self.served:
            # GIU-KET-NOI-01: yêu cầu kế trên cùng kết nối; trạng thái của lượt trước không được rớt sang lượt này. Bỏ hẳn
            # header của lượt trước (unread_body_bytes đọc bằng getattr, thiếu là None) tới khi parse_request gán header mới.
            vars(self).pop("headers", None)
            self.body_taken = self.response_started = False
            self.status_sent = self.actor = None
            self.idle = True
        self.served = True
        try:
            super().handle_one_request()
        except OSError:   # client đi lúc đang gửi dòng đầu/header hoặc lúc kết nối rảnh (RST): đóng lặng lẽ, không traceback
            self.close_connection = True
            return
        if self.status_sent is None or self.status_sent >= 400 or self.unread_body_bytes():
            self.close_connection = True   # lỗi hoặc thân chưa đọc hết: phần còn lại không được đọc thành yêu cầu kế

    def parse_request(self) -> bool:
        self.idle = False   # dòng đầu đã tới: header và thân đọc theo hạn thường
        return super().parse_request()

    def next_request_arrived(self) -> bool:
        """GIU-KET-NOI-01: kết nối giữ mở chờ yêu cầu kế tối đa KEEP_ALIVE_SECONDS; False (đóng) sớm hơn khi API đang dừng êm
        hoặc server hết suất cho kết nối mới. Có dữ liệu thì hạn đọc phần đầu (HEAD_SECONDS) tính từ lúc này."""
        self.idle = False
        squeezed = getattr(self.server, "squeezed", None)
        pending = getattr(self.connection, "pending", None)   # TLS: dữ liệu đã giải mã nằm trong SSL, select không thấy
        deadline = time.monotonic() + KEEP_ALIVE_SECONDS
        while not (pending is not None and pending()):
            left = deadline - time.monotonic()
            if v7_api_restart.STOPPING.is_set() or (squeezed is not None and squeezed.is_set()) or left <= 0:
                return False
            try:
                readable, _, _ = select.select([self.connection], [], [], min(IDLE_POLL_SECONDS, left))
            except (OSError, ValueError):
                return False
            if readable:
                break
        self.read_deadline = time.monotonic() + HEAD_SECONDS
        return True

    def handle_expect_100(self) -> bool:
        # 100 Continue là trả lời tạm: không tính là đầu trả lời đã gửi, không gắn Connection: close.
        self.send_response_only(100)
        BaseHTTPRequestHandler.end_headers(self)
        return True

    def send_response(self, code: int, message: str | None = None) -> None:
        self.status_sent = code
        self.said_close = False
        super().send_response(code, message)

    def send_header(self, keyword: str, value: str) -> None:
        if keyword.lower() == "connection":
            self.said_close = True
        super().send_header(keyword, value)

    def end_headers(self) -> None:
        # GIU-KET-NOI-01: sắp đóng kết nối thì báo trước, client không gửi yêu cầu kế vào kết nối đó (send_header đặt
        # close_connection). Cổng HTTP/1.0 luôn đóng nên không cần.
        if (self.protocol_version >= "HTTP/1.1" and not self.said_close
                and (v7_api_restart.STOPPING.is_set() or self.close_connection
                     or (self.status_sent or 0) >= 400 or self.unread_body_bytes())):
            self.send_header("Connection", "close")
        if BAN_WEB:
            self.send_header(v7_ban_web.HEADER, BAN_WEB)   # BAN-MOI-01: tab mở trước lượt deploy biết mình đang chạy bản cũ
        self.response_started = True   # trước khi gửi: lỗi giữa chừng vẫn coi như client đã nhận một phần
        super().end_headers()

    def fail(self, status: int, value: dict) -> None:
        """Trả lời lỗi; đầu trả lời đã đi rồi thì chỉ đóng kết nối (thân đã hứa Content-Length, chèn JSON là hỏng file)."""
        if self.response_started:
            self.close_connection = True
            print(f"V7 API: bỏ dở trả lời {self.status_sent} {self.command} {urlsplit(self.path).path} "
                  f"({value.get('error')})", file=sys.stderr, flush=True)
            return
        self.reply(status, value)

    def unread_body_bytes(self) -> int:
        headers = getattr(self, "headers", None)  # dòng đầu hoặc header hỏng: chưa từng có headers
        if self.body_taken or headers is None:
            return 0
        lengths = headers.get_all("Content-Length", [])
        if headers.get("Transfer-Encoding") or len(lengths) > 1:
            return DISCARD_MAX_BYTES
        if not lengths:
            return 0
        declared = declared_length(lengths[0], DISCARD_MAX_BYTES)
        return DISCARD_MAX_BYTES if declared is None else min(declared, DISCARD_MAX_BYTES)

    def discard_unread_body(self) -> None:
        remaining = self.unread_body_bytes()
        if not remaining:
            return
        deadline = self.read_deadline = time.monotonic() + DISCARD_SECONDS
        try:
            self.connection.shutdown(socket.SHUT_WR)
            while remaining > 0 and (left := deadline - time.monotonic()) > 0:
                self.connection.settimeout(left)
                # read1 chứ không recv: một phần thân có thể đã nằm trong buffer của rfile lúc đọc header.
                chunk = self.rfile.read1(min(remaining, DISCARD_CHUNK))
                if not chunk:
                    return
                remaining -= len(chunk)
        except OSError:
            pass  # client đã đi hoặc hết hạn: phản hồi đã gửi xong, không còn gì để làm

    def finish(self) -> None:
        # Ở đây chứ không ở request(): cả phản hồi của lớp cha (501 khi không có do_X) cũng đi qua.
        self.discard_unread_body()
        super().finish()

    def request(self) -> None:
        started = time.monotonic()
        try:
            self._request()
        except OSError as exc:
            # Client ngắt giữa chừng (audit DevOps 31/10, #15), hoặc ghi quá hạn/TLS hỏng khi đang gửi (audit 23/11, F2):
            # một dòng log, không traceback, không trả lời nữa.
            self.close_connection = True
            print(f"V7 API: client ngắt kết nối ({type(exc).__name__}) {self.command} {urlsplit(self.path).path}",
                  file=sys.stderr, flush=True)
            return   # đã có một dòng cho yêu cầu này
        self.log_outcome(started)

    def log_outcome(self, started: float) -> None:
        """F11: một dòng journal cho mỗi POST và mỗi trả lời không 2xx/304 (không thân, không query: có thể chứa mã sổ)."""
        status = self.status_sent
        if self.command == "POST" or status is None or not (200 <= status < 300 or status == 304):
            print(f"V7 API: {self.command} {urlsplit(self.path).path} -> {status or 'không trả lời'} "
                  f"{self.actor or '-'} {(time.monotonic() - started) * 1000:.0f} ms", file=sys.stderr, flush=True)

    def _request(self) -> None:
        try:
            self.connection.settimeout(5)
            for name in ("Host", "Origin", "Content-Length", "Content-Type", "Tailscale-User-Login", "Sec-Fetch-Site"):
                if len(self.headers.get_all(name, [])) > 1:
                    raise ApiError(400, "INVALID_REQUEST", "Dữ liệu gửi không hợp lệ.")
            if self.headers.get("Transfer-Encoding"):
                raise ApiError(400, "INVALID_REQUEST", "Dữ liệu gửi không hợp lệ.")
            if urlsplit(self.path).path in (HEALTHZ_PATH, v7_kiem_sau_deploy.PATH):
                # Trước bước giải danh tính: kiểm sống sau deploy không có login Tailscale.
                if self.command != "GET" or not healthz_allowed(self.client_address[0], self.headers, self.port):
                    raise ApiError(403, "HEALTHZ_LOOPBACK_ONLY", "Chỉ kiểm sống từ chính máy chủ.")
                if urlsplit(self.path).path == HEALTHZ_PATH:
                    self.reply(*v7_api_guard.healthz(self.runner, time.time()))
                else:
                    self.reply(*self.deploy_check())
                return
            checked_host(self.headers.get("Host", ""), self.port, self.bind_host,
                         self.behind_tailscale_serve, self.serve_hosts)
            # Audit 23/11/2026 (F7): trang khác mở trong trình duyệt của người được phép không được gọi /api/ (kể cả GET:
            # không đọc được kết quả nhưng vẫn bắt máy chủ làm việc). Trình duyệt không gửi header này (curl, bot) thì cho qua.
            if (urlsplit(self.path).path.startswith("/api/")
                    and self.headers.get("Sec-Fetch-Site", "same-origin") not in ("same-origin", "none")):
                raise ApiError(403, "CROSS_SITE", "Yêu cầu từ trang khác bị chặn.")
            # QUYEN-02: danh sách có hiệu lực gộp phần cố định (cấu hình unit) với file sửa trên trang Người dùng.
            # Chưa đặt file thì giữ đúng danh sách của lớp Handler (test thay thuộc tính lớp).
            store = v7_access.STORE
            allowed_logins, admin_logins = (store.lists() if store is not None and store.path is not None
                                            else (self.allowed_logins, self.admin_logins))
            actor = self.server.dev_actor
            if actor is None:
                actor = v7_identity.resolve_actor(self.client_address[0], self.headers, self.localapi,
                                                  source_port=self.client_address[1], behind_tailscale_serve=self.behind_tailscale_serve,
                                                  allowed_logins=allowed_logins, local_port=self.connection.getsockname()[1],
                                                  read_only_uids=self.read_only_uids, write=self.command != "GET")
            self.actor = actor
            route = urlsplit(self.path)
            role = v7_role.role(actor, admin_logins)
            v7_role.CURRENT.set(role)   # mỗi yêu cầu đặt lại, trước mọi route (HOI-MAN-01 mục 8)
            if not v7_role.allowed(route.path, role, PAGES):
                if route.path in PAGES:
                    self.forbidden_page()
                    return
                raise ApiError(403, "ADMIN_ONLY", v7_role.FORBIDDEN_MESSAGE)
            if self.command == "GET" and route.path == "/api/v7/presence/stream":
                self.stream(actor, *presence_stream_query(route.query))
                return
            if self.asset(role):
                return
            if self.command == "GET" and route.path.startswith(v7_zalo_chat.MEDIA_PREFIX):
                # ZALO-GROUP-01: ảnh của gói chat, sau xác thực danh tính như mọi /api/v7/*.
                try:
                    kind, media = v7_zalo_chat.handle_media(route.path, route.query)
                except v7_zalo_chat.ChatError as exc:
                    raise ApiError(exc.status, exc.code, exc.message) from exc
                ranges = self.headers.get_all("Range", [])
                self.send_media(kind, media, ranges[0] if len(ranges) == 1 else None)
                return
            if self.command == "GET" and route.path.startswith(v7_theo_doi_tep.PREFIX):
                # THEO-DOI-01 mục 9: ảnh Trước/Sau và bản bấm thử của thẻ việc; v7_role đã chặn người không phải quản lý.
                kind, source = v7_theo_doi.board().file_for(route.path.removeprefix(v7_theo_doi_tep.PREFIX), route.query)
                data = source.read_bytes()
                self.send_response(200)
                for name, field in v7_theo_doi_tep.headers_for(kind, len(data)):
                    self.send_header(name, field)
                self.end_headers()
                self.send_body(data)
                return
            if self.command == "GET" and route.path.startswith(v7_insurance_queue.CERT_PREFIX):
                # BAO-HIEM-ZALO-01: PDF giấy bảo hiểm, sau xác thực danh tính như mọi /api/v7/*; chỉ giấy trong bản chụp hiện tại.
                if route.query:
                    bad()
                data = v7_api_sheet.insurance_cert(route.path.removeprefix(v7_insurance_queue.CERT_PREFIX))
                self.send_response(200)
                for name, field in (("Content-Type", "application/pdf"), ("Content-Length", str(len(data))),
                                    ("Content-Disposition", 'inline; filename="giay-bao-hiem.pdf"'),
                                    ("Cache-Control", "private, no-store"), ("X-Content-Type-Options", "nosniff"),
                                    ("Referrer-Policy", "no-referrer")):
                    self.send_header(name, field)
                self.end_headers()
                self.send_body(data)
                return
            if self.command == "GET" and route.path == v7_api_doixe.XLSX_PATH:
                self.send_doixe_xlsx(actor, route.query)
                return
            if self.command == "GET" and route.path == EXPORT_PATH:
                # XUAT-SO-01: file cả sổ, sau xác thực danh tính như mọi /api/v7/*.
                if route.query:
                    bad()
                self.send_export(actor)
                return
            raw = b""
            if self.command == "POST":
                limit = body_limit(urlsplit(self.path).path)
                length_value = declared_length(self.headers.get("Content-Length", ""), limit)
                if length_value is None:
                    bad()
                if length_value > limit:
                    raise ApiError(413, "BODY_TOO_LARGE", "Dữ liệu gửi quá lớn.")
                self.body_taken = True  # kể cả khi đọc hết giờ (408): client chậm không được giữ thêm luồng để xả
                # F3: hạn tuyệt đối theo cỡ thân (tối thiểu 16 KB/s), không phải 5 giây cho mỗi lần recv.
                self.read_deadline = time.monotonic() + max(HEAD_SECONDS, length_value / UPLOAD_MIN_RATE)
                raw = self.rfile.read(length_value)
                if len(raw) != length_value:
                    bad()
            status, value = v7_api_handle.handle(self.command, self.path, dict(self.headers), raw, self.runner,
                                                 port=self.port, host=self.bind_host, default_actor=self.default_actor,
                                                 actor=actor, demo=self.demo, real_copy=self.real_copy,
                                                 serve_hosts=self.serve_hosts, behind_tailscale_serve=self.behind_tailscale_serve,
                                                 allowed_logins=allowed_logins)
            self.reply(status, value)
        except v7_identity.IdentityError as exc:
            if exc.code == "LOGIN_NOT_ALLOWED":
                # ACCESS-01: the login goes to the journal (so the admin knows whom to add), never to the client.
                print(f"ACCESS-01: từ chối login ngoài danh sách: {exc.detail} (peer {self.client_address[0]})",
                      file=sys.stderr, flush=True)
                v7_access.DENIED.record(exc.detail)   # QUYEN-02: trang Người dùng cho vào bằng một bấm
                self.fail(403, {"error": exc.code,
                                "message": "Tài khoản này chưa được cấp quyền dùng sổ. Báo quản trị thêm vào danh sách."})
            else:
                if exc.code in ("UNTRUSTED_LOCAL_PEER", "READ_ONLY_PEER"):
                    # F4: tiến trình cục bộ không phải tailscaled gửi header danh tính; uid vào journal, không vào trả lời.
                    print(f"ACCESS-01: từ chối header danh tính từ tiến trình cục bộ ({exc.code}, {exc.detail}) "
                          f"{self.command} {urlsplit(self.path).path}", file=sys.stderr, flush=True)
                self.fail(403, {"error": exc.code})
        except TimeoutError:
            self.fail(408, {"error": "REQUEST_TIMEOUT", "message": "Yêu cầu gửi quá chậm."})
        except ApiError as exc:
            self.fail(exc.status, {"error": exc.code, "message": exc.message, **exc.extra})
        except (BrokenPipeError, ConnectionResetError, ssl.SSLError):
            raise  # request() ghi một dòng; không cố gửi 503 vào kết nối đã đứt
        except OSError:
            self.fail(503, {"error": "ASSET_UNAVAILABLE", "message": "Không đọc được trang thử."})
        except Exception as exc:  # noqa: BLE001  mọi lỗi lạ vẫn có trả lời 500, không traceback
            # F6: lỗi bất ngờ (ví dụ file của job khác hình dạng) vẫn có trả lời và mã lỗi; journal một dòng, không traceback.
            print(f"V7 API: lỗi bất ngờ {type(exc).__name__} {self.command} {urlsplit(self.path).path} {self.actor or '-'}",
                  file=sys.stderr, flush=True)
            self.fail(500, {"error": "INTERNAL", "message": "Máy chủ gặp lỗi. Báo quản trị kiểm."})

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = request

    def log_message(self, format: str, *args: object) -> None:
        pass
