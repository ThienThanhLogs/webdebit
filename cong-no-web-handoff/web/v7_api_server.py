"""Máy chủ của API V7: cổng HTTP loopback (8780) và cổng HTTPS trên IP tailnet (8445, bắt tay TLS trong luồng xử lý).

Tách từ `v7_ledger_api.py` 9/12/2026. Hằng `WORKERS`, `TLS_HANDSHAKE_SECONDS` đọc ở module này: test vá thì vá ở đây.
"""

from __future__ import annotations

import ipaddress
import socket
import ssl
import sys
import threading
from http.server import ThreadingHTTPServer as HTTPServer

from v7_api_guard import loopback

# Audit 23/11/2026 (F1): bắt tay TLS của cổng 8445 chạy trong luồng xử lý, tối đa 5 giây (trước đây chạy trong luồng nhận kết nối,
# một kết nối im làm treo cả cổng).
TLS_HANDSHAKE_SECONDS = 5.0
WORKERS = 96                        # luồng xử lý tối đa mỗi cổng; SSE tối đa 40 (v7_presence) vẫn còn chỗ cho trang


class ThreadingHTTPServer(HTTPServer):
    # socketserver mặc định chỉ xếp hàng 5 kết nối; trang sổ nạp 33 file cùng lúc qua Tailscale Serve, kết nối thứ 6
    # trở đi bị bỏ rồi chờ 1 giây mới kết nối lại (đo trên `hao` 1/11/2026: 3.842 lần bỏ, trang chờ 1,9 giây).
    request_queue_size = 128
    keep_alive = False   # GIU-KET-NOI-01: chỉ TailnetHTTPSServer (8445) giữ kết nối giữa các yêu cầu

    def __init__(self, server_address, handler, *, default_actor=None, dev_actor_mode=None,
                 bind_and_activate=True, tailnet_https=False):
        name = handler.default_actor if default_actor is None else default_actor
        mode = handler.dev_actor_mode if dev_actor_mode is None else dev_actor_mode
        # ponytail: legacy local tools opt in by named actor; remove after callers pass explicit mode.
        enabled = name is not None if mode is None else mode
        if (enabled or handler.behind_tailscale_serve) and not loopback(server_address[0]) and not tailnet_https:
            raise ValueError("dev actor and Tailscale Serve require a loopback bind")
        if tailnet_https and (enabled or not handler.behind_tailscale_serve or
                             ipaddress.ip_address(server_address[0]) not in ipaddress.ip_network("100.64.0.0/10")):
            raise ValueError("tailnet HTTPS requires verified identity and no dev actor")
        if enabled and handler.behind_tailscale_serve:
            # F8: mọi người tới được Serve sẽ là `dev:<tên>` có quyền ghi; hai chế độ không bao giờ đi cùng nhau.
            raise ValueError("dev actor cannot be combined with Tailscale Serve mode")
        self.dev_actor = None
        if enabled:
            if not isinstance(name, str) or not name.strip() or len(name) > 252 or any(ord(c) < 32 for c in name):
                raise ValueError("invalid dev actor")
            self.dev_actor = "dev:" + name.strip()
        self.slots = threading.BoundedSemaphore(WORKERS)
        self.squeezed = threading.Event()   # đặt khi kết nối mới chờ suất: kết nối giữ mở đang rảnh nhường chỗ
        super().__init__(server_address, handler, bind_and_activate=bind_and_activate)
        if enabled:
            print("WARNING: insecure dev actor enabled; identity verification bypassed (loopback only)", file=sys.stderr)

    def process_request(self, request, client_address) -> None:
        # F3: tối đa WORKERS luồng xử lý. Hết chỗ thì luồng nhận kết nối chờ: kết nối mới nằm ở hàng đợi của kernel
        # (request_queue_size) thay vì mở luồng không giới hạn; mọi hạn đọc/ghi bảo đảm chỗ được trả lại.
        # GIU-KET-NOI-01: trong lúc chờ, kết nối giữ mở đang rảnh thấy `squeezed` và đóng (trong IDLE_POLL_SECONDS), không bắt
        # kết nối mới đợi hết KEEP_ALIVE_SECONDS. Chỉ luồng nhận kết nối chờ ở đây nên một Event là đủ.
        if not self.slots.acquire(blocking=False):
            self.squeezed.set()
            try:
                self.slots.acquire()
            finally:
                self.squeezed.clear()
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address) -> None:
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


class TailnetHTTPSServer(ThreadingHTTPServer):
    """Cổng HTTPS trực tiếp trên IP tailnet (8445): luồng nhận kết nối chỉ accept TCP, bắt tay TLS trong luồng xử lý.

    Audit 23/11/2026 (F1): trước đây socket nghe được bọc TLS, nên accept() bắt tay ngay trong luồng nhận kết nối, không
    có hạn: một kết nối TCP im (máy quét cổng, điện thoại mất sóng giữa chừng) làm treo cả cổng cho mọi người. Nay mỗi
    bắt tay có hạn tuyệt đối TLS_HANDSHAKE_SECONDS (hạn của socket tính cho cả lần do_handshake), hỏng thì đóng lặng lẽ.

    GIU-KET-NOI-01 (3/12/2026): cổng này nói HTTP/1.1 và giữ kết nối giữa các yêu cầu (xem Handler.next_request_arrived).
    """

    keep_alive = True

    def __init__(self, server_address, handler, context: ssl.SSLContext, *, bind_and_activate=True):
        self.tls_context = context
        super().__init__(server_address, handler, tailnet_https=True, bind_and_activate=bind_and_activate)

    def finish_request(self, request: socket.socket, client_address) -> None:
        try:
            request.settimeout(TLS_HANDSHAKE_SECONDS)
            secure = self.tls_context.wrap_socket(request, server_side=True)
        except OSError:   # gồm ssl.SSLError, TimeoutError, client đóng giữa chừng; shutdown_request đóng socket gốc
            return
        try:
            super().finish_request(secure, client_address)
        finally:
            self.shutdown_request(secure)   # socket gốc đã tách sang `secure`; lớp cha chỉ còn đóng vỏ rỗng
