"""Phần gửi trả lời của Handler API V7: JSON, file giao diện, file xuất, media có Range, luồng SSE, kiểm sau deploy.

Tách từ `v7_ledger_api.py` 9/12/2026. `ResponseSender` là lớp cha của `v7_api_http.Handler`; giá trị thuộc tính lớp (runner, cổng,
chế độ) đặt ở Handler, ở đây chỉ khai kiểu. Hằng thời gian của thân trả lời và media đọc ở module này: test vá thì vá ở đây.
"""

from __future__ import annotations

import gzip
import json
import os
import select
import sys
import threading
import time
from datetime import datetime  # XUAT-SO-01 lấy giờ của file
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

import v7_api_doixe
import v7_api_handle
import v7_api_restart
import v7_api_state
import v7_book_export
import v7_doixe_xlsx
import v7_kiem_sau_deploy
import v7_role
import v7_zalo_chat
from v7_api_assets import BAN_WEB, GZIP_MIN_BYTES, accepts_gzip, asset_versions
from v7_api_guard import checked_host
from v7_api_sheet import with_display_names
from v7_api_tables import ASSETS, PAGES
from v7_api_validate import ApiError
from v7_psql import Psql

# XUAT-SO-01: file cả sổ, một lượt mỗi lúc trong tiến trình (mỗi lượt đọc mọi sổ trong một giao dịch).
EXPORT_PATH = "/api/v7/xuat-so.xlsx"
EXPORT_LOCK = threading.Lock()
XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
VN = ZoneInfo("Asia/Ho_Chi_Minh")
STREAM_PING = 15.0
STREAM_MAX_SECONDS = 600.0          # luồng SSE tự đóng, trình duyệt tự nối lại
STREAM_MIN_GAP = 0.1                # tối đa 10 lần đẩy mỗi giây
# Media trang Chat (23/11/2026): gửi từng khúc, hạn đặt lại cho từng khúc (~4 KB/s trở lên vẫn nhận đủ), không phải cho cả file.
MEDIA_CHUNK = 64 * 1024
MEDIA_CHUNK_SECONDS = 15.0
# Trần tổng cho một lần gửi: client nhỏ giọt ~4 KB/s không giữ luồng hàng giờ với video lớn. Hạn = max(60 giây, cỡ / 32 KB/s).
MEDIA_MIN_SECONDS = 60.0
MEDIA_MIN_RATE = 32 * 1024
MEDIA_CLOCK = time.monotonic        # test thay đồng hồ để kiểm trần mà không phải chờ
# Thân trả lời (audit 23/11/2026, F2): gửi từng lát, hạn đặt lại cho từng lát; trần tổng theo cỡ.
BODY_CHUNK = 256 * 1024             # thân trả lời gửi từng lát, hạn đặt lại cho từng lát (~8,7 KB/s trở lên vẫn nhận đủ)
BODY_CHUNK_SECONDS = 30.0
BODY_MIN_SECONDS = 60.0             # trần tổng một thân trả lời = max(60 giây, cỡ / 32 KB/s)
BODY_MIN_RATE = 32 * 1024


class ResponseSender(BaseHTTPRequestHandler):
    """Gửi thân trả lời; dùng `send_response`/`send_header`/`end_headers` của Handler (GIU-KET-NOI-01, BAN-MOI-01)."""

    runner: Psql
    bind_host: str
    port: int
    behind_tailscale_serve: bool
    serve_hosts: tuple[str, ...]
    demo: bool
    real_copy: bool

    def send_body(self, data: bytes) -> None:
        """Thân trả lời theo lát (audit 23/11/2026, F2): hạn đặt lại cho từng lát, trần tổng theo cỡ.

        Hạn của socket áp cho cả lần sendall: một lần ghi 8 MB trên mạng điện thoại bị cắt sau 5 giây. Ghi từng lát thì
        client chậm mà đều vẫn nhận đủ; client đứng im quá BODY_CHUNK_SECONDS hoặc quá trần tổng thì kết nối bị đóng.
        """
        view = memoryview(data)
        deadline = time.monotonic() + max(BODY_MIN_SECONDS, len(data) / BODY_MIN_RATE)
        try:
            for start in range(0, len(view), BODY_CHUNK):
                left = deadline - time.monotonic()
                if left <= 0:
                    raise TimeoutError("response write deadline")
                self.connection.settimeout(min(BODY_CHUNK_SECONDS, left))
                self.wfile.write(view[start:start + BODY_CHUNK])
        finally:
            self.connection.settimeout(self.timeout)

    def asset(self, role: str = v7_role.ADMIN) -> bool:
        route = urlsplit(self.path).path
        if self.command != "GET" or route not in ASSETS:
            return False
        checked_host(self.headers.get("Host", ""), self.port, self.bind_host,
                     self.behind_tailscale_serve, self.serve_hosts)
        name, kind = ASSETS[route]
        data, packed, etag = asset_versions(name, marked=role == v7_role.USER and route in PAGES)
        # MO-SO-NHANH-01 (4/11/2026): trình duyệt giữ file và chỉ hỏi "còn mới không" (ETag → 304) thay vì tải lại
        # 650 KB JS/CSS mỗi lần mở sổ; no-cache (không phải no-store) nên sau deploy lượt mở kế đã lấy bản mới.
        # Bản gzip có ETag riêng vì là một biểu diễn khác (Vary: Accept-Encoding).
        gz = len(packed) < len(data) and accepts_gzip(self.headers.get("Accept-Encoding"))
        if gz:
            data, etag = packed, etag[:-1] + '-gz"'
        caching = (("ETag", etag), ("Cache-Control", "private, no-cache"), ("Vary", "Accept-Encoding"))
        if etag in [tag.strip() for tag in self.headers.get("If-None-Match", "").split(",")]:
            self.send_response(304)
            for header, value in caching:
                self.send_header(header, value)
            self.end_headers()
            return True
        self.send_response(200)
        for header, value in (("Content-Type", kind), ("Content-Length", str(len(data))),
                              *((("Content-Encoding", "gzip"),) if gz else ()), *caching,
                              ("X-Content-Type-Options", "nosniff"),
                              ("Referrer-Policy", "no-referrer"), ("X-Frame-Options", "DENY"),
                              ("Content-Security-Policy", "default-src 'none'; script-src 'self'; "
                               "style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' blob:; media-src 'self'; base-uri 'none'; frame-ancestors 'none'")):
            self.send_header(header, value)
        self.end_headers()
        self.send_body(data)
        return True

    def forbidden_page(self) -> None:
        """QUYEN-01: người dùng gõ địa chỉ trang quản lý thì thấy một câu và link về Tổng quan, không phải JSON."""
        data = v7_role.FORBIDDEN_PAGE
        self.send_response(403)
        for name, field in (("Content-Type", "text/html; charset=utf-8"), ("Content-Length", str(len(data))),
                            ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"),
                            ("X-Frame-Options", "DENY"),
                            ("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'")):
            self.send_header(name, field)
        self.end_headers()
        self.send_body(data)

    def reply(self, status: int, value: dict) -> None:
        data = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        # JSON lớn (sổ 400 KB) nén nhanh khi trình duyệt nhận gzip: mức 1 đủ nhỏ 5–8 lần, vài mili giây.
        gz = len(data) >= GZIP_MIN_BYTES and accepts_gzip(self.headers.get("Accept-Encoding"))
        if gz:
            data = gzip.compress(data, compresslevel=1, mtime=0)
        self.send_response(status)
        for name, field in (("Content-Type", "application/json; charset=utf-8"), ("Content-Length", str(len(data))),
                            *((("Content-Encoding", "gzip"),) if gz else ()), ("Vary", "Accept-Encoding"),
                            ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff")):
            self.send_header(name, field)
        self.end_headers()
        self.send_body(data)

    def send_export(self, actor: str) -> None:
        """XUAT-SO-01: dựng file cả sổ rồi gửi; kết quả tự kiểm ở header `X-Xuat-So`, journal ghi một dòng số đếm."""
        if not EXPORT_LOCK.acquire(blocking=False):
            raise ApiError(429, "EXPORT_BUSY", "Đang có một lượt xuất khác. Chờ khoảng một phút rồi bấm lại.")
        started = time.monotonic()
        prefix = "so-web-du-lieu-gia" if self.demo else "so-web-ban-sao" if self.real_copy else "so-web"
        try:
            result = v7_book_export.export(self.runner, actor, datetime.now(VN), names=with_display_names, prefix=prefix)
        except ApiError:
            raise
        except Exception as exc:   # dữ liệu sổ khác hình dạng đã biết hay lỗi dựng file: báo gọn, không gửi nửa file
            print(f"XUAT-SO-01: {actor} xuất lỗi {type(exc).__name__}", file=sys.stderr, flush=True)
            raise ApiError(503, "EXPORT_FAILED", "Chưa xuất được cả sổ. Báo quản trị kiểm.") from exc
        finally:
            EXPORT_LOCK.release()
        found = ",".join(problem["code"] for problem in result.problems) or "khớp"
        print(f"XUAT-SO-01: {actor} tải cả sổ: {result.books} sổ, kiểm {found}, {len(result.data)} byte, "
              f"{time.monotonic() - started:.1f} giây", file=sys.stderr, flush=True)
        self.send_response(200)
        for name, field in (("Content-Type", XLSX_TYPE), ("Content-Length", str(len(result.data))),
                            ("Content-Disposition", f'attachment; filename="{result.filename}"'),
                            ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"),
                            ("X-Xuat-So", result.header())):
            self.send_header(name, field)
        self.end_headers()
        self.send_body(result.data)

    def send_doixe_xlsx(self, actor: str, query: str) -> None:
        """DOI-XE-THU-01: file Excel bảng kê tháng gửi HTH, dựng từ đúng dữ liệu đọc của màn Bảng kê."""
        function, payload = v7_api_doixe.parse_get(v7_api_doixe.XLSX_PATH, query)
        data = self.runner.run(function, payload, actor)
        try:
            filename, body = v7_doixe_xlsx.build(data)
        except (v7_doixe_xlsx.ExportError, KeyError, TypeError, ValueError) as exc:
            print(f"DOI-XE-THU-01: {actor} xuất bảng kê lỗi {type(exc).__name__}: {exc}", file=sys.stderr, flush=True)
            raise ApiError(503, "EXPORT_FAILED", "Chưa xuất được bảng kê. Báo quản trị kiểm.") from exc
        self.send_response(200)
        for name, field in (("Content-Type", XLSX_TYPE), ("Content-Length", str(len(body))),
                            ("Content-Disposition", f'attachment; filename="{filename}"'),
                            ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff")):
            self.send_header(name, field)
        self.end_headers()
        self.send_body(body)

    def stream(self, actor: str, tab: str, browser: str | None = None) -> None:
        """SSE: đẩy toàn bộ danh sách người khác mỗi khi đổi, ping khi im lặng (PRESENCE-01). Có `browser` (MOT-DUONG-01) thì
        một luồng cho mọi tab của trình duyệt đó: gói presence là `{"tabs": {mã tab: danh sách của tab đó}}`."""
        presence = v7_api_state.PRESENCE
        if not presence.open_stream(actor):
            raise ApiError(503, "PRESENCE_BUSY", "Quá nhiều kết nối. Trang sẽ tự hỏi định kỳ.")
        try:
            self.close_connection = True
            self.connection.settimeout(20)
            self.send_response(200)
            for name, field in (("Content-Type", "text/event-stream; charset=utf-8"), ("Cache-Control", "no-store"),
                                ("X-Content-Type-Options", "nosniff"), ("X-Accel-Buffering", "no")):
                self.send_header(name, field)
            self.end_headers()
            started = last_write = time.monotonic()
            version, last, seen = -1, None, presence.change_mark()
            # KHOI-DONG-LAI-01: API đang dừng êm thì đóng luồng, trình duyệt tự nối lại vào tiến trình mới.
            while time.monotonic() - started < STREAM_MAX_SECONDS and not v7_api_restart.STOPPING.is_set():
                version = presence.wait(version, 1.0)
                if self.stream_client_gone():
                    break
                people = {"tabs": presence.views(actor, browser)} if browser else {"people": presence.view(actor, tab)}
                seen, books = presence.changes_since(seen)
                now = time.monotonic()
                chunks = []
                if books is None or books:
                    # SO-DOI-TUC-THI-01: trang đang mở sổ trong danh sách (null: mọi sổ) đọc lại ngay, không đợi nhịp 60 giây.
                    data = json.dumps({"customers": books}, separators=(",", ":"))
                    chunks.append(f"event: books\ndata: {data}\n\n".encode())
                if people != last:
                    data = json.dumps(people, ensure_ascii=False, separators=(",", ":"))
                    chunks.append(f"event: presence\ndata: {data}\n\n".encode())
                    last = people
                if not chunks and now - last_write >= STREAM_PING:
                    chunks.append(b": ping\n\n")
                if not chunks:
                    continue
                self.wfile.write(b"".join(chunks))
                self.wfile.flush()
                last_write = now
                time.sleep(STREAM_MIN_GAP)
        except OSError:
            pass
        finally:
            presence.close_stream(actor)

    def deploy_check(self) -> tuple[int, dict]:
        """BAN-MOI-01 mục 2, 3: đọc thử file giao diện và vài đường đọc chính như trang gọi (vai quản lý, login riêng), đối chiếu bất biến."""
        v7_role.CURRENT.set(v7_role.ADMIN)
        host = self.headers.get("Host", "")

        def get(target: str) -> tuple[int, object]:
            return v7_api_handle.handle("GET", target, {"Host": host}, b"", self.runner, port=self.port, host=self.bind_host,
                                        actor=v7_kiem_sau_deploy.ACTOR, serve_hosts=self.serve_hosts,
                                        behind_tailscale_serve=self.behind_tailscale_serve)

        return v7_kiem_sau_deploy.run((name for name, _ in ASSETS.values()), asset_versions, get, BAN_WEB,
                                      v7_kiem_sau_deploy.previous_books(urlsplit(self.path).query))

    def stream_client_gone(self) -> bool:
        """Luồng SSE: sau yêu cầu trình duyệt không gửi gì nữa, nên socket đọc được tức là nó đã đóng (FIN, close_notify).

        Trước đây chỉ biết khi lần ghi ping sau hỏng (15–30 giây), trong lúc đó luồng chết vẫn chiếm suất MAX_STREAMS_PER_ACTOR;
        tab ẩn trả luồng (presence.js) nên đổi tab nhanh dễ chạm trần. Nay mỗi vòng (≤ 1 giây) xem socket một lần."""
        try:
            readable, _, _ = select.select([self.connection], [], [], 0)
        except (OSError, ValueError):
            return True
        return bool(readable)

    def send_media(self, kind: str, path: os.PathLike[str], range_header: str | None) -> None:
        """Media của trang Chat: một khoảng Range → 206, ngoài cỡ → 416, còn lại 200; gửi từng khúc từ file.

        Safari iOS chỉ phát <video>/<audio> khi máy chủ nhận `Range` (nó hỏi `bytes=0-1` trước). Hạn 5 giây của
        _request áp cho cả lần sendall, nên video lớn trên mạng chậm bị cắt: ở đây hạn được đặt lại cho từng khúc.
        """
        with open(path, "rb") as handle:
            size = os.fstat(handle.fileno()).st_size   # cỡ của chính file đang mở, không phải của lần stat trước
            status, first, last = 200, 0, size - 1
            try:
                window = v7_zalo_chat.byte_range(range_header, size)
            except v7_zalo_chat.RangeNotSatisfiable:
                status = 416
            else:
                if window is not None:
                    status, (first, last) = 206, window
            length = 0 if status == 416 else last - first + 1
            fields = [("Content-Type", kind), ("Accept-Ranges", "bytes"), ("Content-Length", str(length)),
                      ("Cache-Control", "private, max-age=86400"), ("X-Content-Type-Options", "nosniff")]
            if status == 416:
                fields.append(("Content-Range", f"bytes */{size}"))
            elif status == 206:
                fields.append(("Content-Range", f"bytes {first}-{last}/{size}"))
            # Đã hứa Content-Length: bỏ dở giữa chừng thì chỉ có đóng kết nối là báo được cho client. Đặt trước đầu trả lời để
            # cổng giữ kết nối (GIU-KET-NOI-01) báo Connection: close.
            self.close_connection = True
            self.send_response(status)
            for name, field in fields:
                self.send_header(name, field)
            self.end_headers()
            if not length:
                return
            handle.seek(first)
            remaining = length
            deadline = MEDIA_CLOCK() + max(MEDIA_MIN_SECONDS, length / MEDIA_MIN_RATE)
            try:
                while remaining:
                    left = deadline - MEDIA_CLOCK()
                    chunk = handle.read(min(remaining, MEDIA_CHUNK)) if left > 0 else b""
                    if not chunk:   # quá trần tổng, hoặc file ngắn đi giữa chừng: dừng, không giữ luồng/treo client
                        return
                    self.connection.settimeout(min(MEDIA_CHUNK_SECONDS, left))
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
            except TimeoutError:
                pass   # client đứng quá hạn khúc: đầu trả lời đã đi, không chèn JSON 408 vào thân
            finally:
                self.connection.settimeout(self.timeout)   # kết nối đóng sau trả lời media, đặt lại hạn thường cho phần dọn dẹp
