"""GIU-KET-NOI-01: cổng 8445 giữ kết nối giữa các yêu cầu (HTTP/1.1 keep-alive), cổng 8780 vẫn HTTP/1.0.

Chạy trên socket thật (loopback) với Handler thật. Phần lớn test bật `keep_alive` trên server thường để khỏi cần chứng chỉ;
một test chạy cổng TLS thật khi có openssl.
"""

import http.client
import json
import os
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import v7_api_http
import v7_api_server
import v7_ledger_api as api
from test_v7_api_hardening import ServerCase, find_openssl, handler_class


class KeepAliveCase(ServerCase):
    def keep_alive_server(self, handler=None):
        server = self.plain(handler or handler_class())
        server.keep_alive = True   # như TailnetHTTPSServer, không cần chứng chỉ
        return server

    def connect(self, server, timeout=5):
        return http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=timeout)

    def ask(self, conn, server, path="/healthz", headers=None, method="GET", body=None):
        conn.request(method, path, body=body, headers={"Host": f"127.0.0.1:{server.server_port}", **(headers or {})})
        response = conn.getresponse()
        return response, response.read()

    def closed_within(self, sock, seconds):
        """Máy chủ đóng kết nối (recv trả rỗng hoặc bị reset) trong `seconds` giây."""
        sock.settimeout(seconds)
        try:
            return sock.recv(1) == b""
        except (ConnectionResetError, ConnectionAbortedError):
            return True
        except TimeoutError:
            return False

    def lock_body(self, server):
        origin = {"Origin": f"http://127.0.0.1:{server.server_port}", "Content-Type": "application/json"}
        body = json.dumps({"customer_id": 1, "expected_version": 0, "idempotency_key": "giu", "month": "2026-10-01",
                           "locked": True})
        return origin, body


class KeepAliveTest(KeepAliveCase):
    def test_two_requests_share_one_connection(self):
        self.quiet()
        server = self.keep_alive_server()
        conn = self.connect(server)
        self.addCleanup(conn.close)
        response, _ = self.ask(conn, server)
        self.assertEqual((response.status, response.version), (200, 11))
        first = conn.sock
        self.assertIsNotNone(first, "máy chủ đóng kết nối sau trả lời 200")
        response, data = self.ask(conn, server)
        self.assertEqual(response.status, 200)
        self.assertTrue(json.loads(data)["ok"])
        self.assertIs(conn.sock, first)

    def test_get_after_post_and_expect_continue_on_one_connection(self):
        self.quiet()
        server = self.keep_alive_server()
        conn = self.connect(server)
        self.addCleanup(conn.close)
        origin, body = self.lock_body(server)
        response, _ = self.ask(conn, server, "/api/v7/months/lock", origin, method="POST", body=body)
        self.assertEqual(response.status, 200)
        first = conn.sock
        response, _ = self.ask(conn, server, "/api/v7/months/lock", {**origin, "Expect": "100-continue"},
                               method="POST", body=body)
        self.assertEqual(response.status, 200)
        response, _ = self.ask(conn, server, "/api/v7/customers")
        self.assertEqual(response.status, 200)
        self.assertIs(conn.sock, first)

    def test_error_after_success_gets_its_own_reply_then_closes(self):
        self.quiet()
        server = self.keep_alive_server()
        conn = self.connect(server)
        self.addCleanup(conn.close)
        self.assertEqual(self.ask(conn, server)[0].status, 200)
        # Trước GIU-KET-NOI-01 trạng thái "đã gửi đầu trả lời" của lượt trước rớt sang: lượt lỗi chỉ bị cắt, không có JSON.
        response, data = self.ask(conn, server, "/api/v7/customers", {"Sec-Fetch-Site": "cross-site"})
        self.assertEqual(response.status, 403)
        self.assertEqual(json.loads(data)["error"], "CROSS_SITE")
        self.assertEqual(response.getheader("Connection"), "close")
        self.assertIsNone(conn.sock)

    def test_unread_body_closes_the_connection(self):
        self.quiet()
        server = self.keep_alive_server()
        conn = self.connect(server)
        self.addCleanup(conn.close)
        response, _ = self.ask(conn, server, body=b"abc")   # GET có thân: máy chủ không đọc, phần thân không được thành yêu cầu kế
        self.assertEqual(response.status, 200)
        self.assertEqual(response.getheader("Connection"), "close")
        self.assertIsNone(conn.sock)

    def test_idle_connection_closes_after_keep_alive_seconds(self):
        self.quiet()
        with patch.object(v7_api_http, "KEEP_ALIVE_SECONDS", 0.6):
            server = self.keep_alive_server()
            conn = self.connect(server)
            self.addCleanup(conn.close)
            self.ask(conn, server)
            started = time.monotonic()
            self.assertTrue(self.closed_within(conn.sock, 4))
            self.assertLess(time.monotonic() - started, 2)

    def test_stopping_closes_idle_connections_and_says_close(self):
        self.quiet()
        stopping = threading.Event()
        with patch.object(api.v7_api_restart, "STOPPING", stopping):
            server = self.keep_alive_server()
            conn = self.connect(server)
            self.addCleanup(conn.close)
            self.ask(conn, server)
            idle = conn.sock
            stopping.set()
            started = time.monotonic()
            self.assertTrue(self.closed_within(idle, 4))
            self.assertLess(time.monotonic() - started, 1.5, "kết nối rảnh giữ chậm lượt dừng êm")
            other = self.connect(server)
            self.addCleanup(other.close)
            response, _ = self.ask(other, server)
            self.assertEqual((response.status, response.getheader("Connection")), (200, "close"))

    def test_idle_connection_gives_its_slot_to_a_new_one(self):
        self.quiet()
        with patch.object(v7_api_server, "WORKERS", 1):
            server = self.keep_alive_server()
            holder = self.connect(server)
            self.addCleanup(holder.close)
            self.ask(holder, server)   # kết nối này rảnh, giữ suất duy nhất
            newcomer = self.connect(server)
            self.addCleanup(newcomer.close)
            started = time.monotonic()
            response, _ = self.ask(newcomer, server)
            self.assertEqual(response.status, 200)
            self.assertLess(time.monotonic() - started, 2, "kết nối mới phải đợi kết nối rảnh hết hạn")
            self.assertTrue(self.closed_within(holder.sock, 2))

    def test_plain_port_stays_http_1_0(self):
        self.quiet()
        server = self.plain(handler_class())
        conn = self.connect(server)
        self.addCleanup(conn.close)
        response, _ = self.ask(conn, server)
        self.assertEqual((response.status, response.version), (200, 10))
        self.assertIsNone(conn.sock)


class TailnetKeepAliveTest(ServerCase):
    """Cổng TLS thật (TailnetHTTPSServer) giữ kết nối qua hai yêu cầu."""

    @classmethod
    def setUpClass(cls):
        openssl = find_openssl()
        if openssl is None:
            raise unittest.SkipTest("không có openssl để tạo chứng chỉ thử")
        cls.folder = tempfile.TemporaryDirectory()
        cls.cert, cls.key = (os.path.join(cls.folder.name, name) for name in ("cert.pem", "key.pem"))
        subprocess.run([openssl, "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
                        "-keyout", cls.key, "-out", cls.cert, "-days", "1", "-subj", "/CN=localhost"],
                       check=True, capture_output=True, timeout=60)

    @classmethod
    def tearDownClass(cls):
        cls.folder.cleanup()

    def test_https_port_keeps_the_connection(self):
        self.quiet()
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(self.cert, self.key)
        handler = handler_class(behind_tailscale_serve=True, default_actor=None, dev_actor_mode=False,
                                allowed_logins=frozenset({"owner@example.test"}))
        server = api.TailnetHTTPSServer(("100.64.0.1", 0), handler, context, bind_and_activate=False)
        server.server_address = ("127.0.0.1", 0)
        server.server_bind()
        server.server_activate()
        self.start(server)
        client = ssl.create_default_context()
        client.check_hostname, client.verify_mode = False, ssl.CERT_NONE
        conn = http.client.HTTPSConnection("127.0.0.1", server.server_port, timeout=5, context=client)
        self.addCleanup(conn.close)
        socks = []
        for _ in range(2):
            conn.request("GET", "/healthz", headers={"Host": f"127.0.0.1:{server.server_port}"})
            response = conn.getresponse()
            response.read()
            self.assertEqual((response.status, response.version), (200, 11))
            socks.append(conn.sock)
        self.assertIsNotNone(socks[0])
        self.assertIs(socks[0], socks[1])


if __name__ == "__main__":
    unittest.main()
