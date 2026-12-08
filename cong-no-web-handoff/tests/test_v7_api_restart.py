"""KHOI-DONG-LAI-01: API khởi động lại không đứt — nhận cổng systemd giữ (LISTEN_FDS), dừng êm khi SIGTERM. Không DB thật."""

import http.client
import os
import shutil
import socket
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))

import v7_api_restart as restart
import v7_api_state
import v7_ledger_api as api
import v7_presence as presence

TAB = "a" * 24


class TrialHandler(api.Handler):
    runner = None
    default_actor = "restart-test"
    dev_actor_mode = True
    started = None   # threading.Event: yêu cầu chậm đã vào xử lý
    slow = 0.0

    def _request(self) -> None:
        if self.path.startswith("/api/v7/presence?") and type(self).slow:
            type(self).started.set()
            time.sleep(type(self).slow)
        super()._request()


def listener() -> socket.socket:
    return socket.create_server(("127.0.0.1", 0))


def get(port: int, path: str = f"/api/v7/presence?tab={TAB}") -> int:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    try:
        connection.request("GET", path)
        response = connection.getresponse()
        response.read()
        return response.status
    finally:
        connection.close()


class InheritedSocketsTest(unittest.TestCase):
    def test_no_or_foreign_or_broken_env_means_bind_as_before(self):
        pid = os.getpid()
        for env in ({}, {"LISTEN_FDS": "1", "LISTEN_PID": str(pid + 1)}, {"LISTEN_FDS": "x", "LISTEN_PID": str(pid)},
                    {"LISTEN_FDS": "0", "LISTEN_PID": str(pid)}):
            with self.subTest(env=env):
                self.assertEqual(restart.inherited_sockets(dict(env), pid), [])

    def test_takes_the_fds_systemd_passed_and_clears_the_env(self):
        with listener() as source:
            fd = source.dup().detach()
            env = {"LISTEN_FDS": "1", "LISTEN_PID": str(os.getpid()), "LISTEN_FDNAMES": "v7-api", "PATH": "x"}
            got = restart.inherited_sockets(env, start=fd)
            try:
                self.assertEqual([sock.getsockname() for sock in got], [source.getsockname()])
                self.assertEqual(env, {"PATH": "x"})   # tiến trình con (psql) không nhận nhầm fd
            finally:
                for sock in got:
                    sock.close()

    def test_take_matches_address_not_order(self):
        with listener() as first, listener() as second:
            pool = [first, second]
            host, port = second.getsockname()
            self.assertIs(restart.take(pool, host, port), second)
            self.assertEqual(pool, [first])
            self.assertIsNone(restart.take(pool, host, port))



@unittest.skipUnless(hasattr(socket, "send_fds") and hasattr(socket, "AF_UNIX"), "send_fds chỉ có trên Unix")
class KeepInSystemdTest(unittest.TestCase):
    def notify_socket(self) -> tuple[socket.socket, str]:
        folder = tempfile.mkdtemp()
        self.addCleanup(lambda: shutil.rmtree(folder, ignore_errors=True))
        path = os.path.join(folder, "notify")
        receiver = socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
        receiver.bind(path)
        receiver.settimeout(3)
        self.addCleanup(receiver.close)
        return receiver, path

    def test_sends_bound_listeners_to_the_fd_store(self):
        receiver, path = self.notify_socket()
        with listener() as first, listener() as second:
            self.assertTrue(restart.keep_in_systemd([first, second], {"NOTIFY_SOCKET": path}))
            message, fds, _flags, _addr = socket.recv_fds(receiver, 4096, 4)
            kept = [socket.socket(fileno=fd) for fd in fds]
            try:
                self.assertEqual(message.decode().splitlines(), ["FDSTORE=1", "FDPOLL=0", f"FDNAME={restart.FD_NAME}"])
                self.assertEqual([sock.getsockname() for sock in kept], [first.getsockname(), second.getsockname()])
            finally:
                for sock in kept:
                    sock.close()

    def test_without_notify_socket_or_sockets_nothing_is_sent(self):
        receiver, path = self.notify_socket()
        with listener() as sock:
            self.assertFalse(restart.keep_in_systemd([sock], {}))
            self.assertFalse(restart.keep_in_systemd([], {"NOTIFY_SOCKET": path}))
        receiver.settimeout(0.1)
        with self.assertRaises(TimeoutError):
            receiver.recv(64)

    def test_unreachable_notify_socket_only_logs(self):
        with listener() as sock, patch("sys.stderr") as stderr:
            self.assertFalse(restart.keep_in_systemd([sock], {"NOTIFY_SOCKET": "/nonexistent/notify"}))
        self.assertIn("không gửi được cổng", "".join(call.args[0] for call in stderr.write.call_args_list))

class AdoptAndDrainTest(unittest.TestCase):
    def setUp(self):
        self.stopping = patch.object(restart, "STOPPING", threading.Event())
        self.stopping.start()
        self.addCleanup(self.stopping.stop)
        self.presence = patch.object(v7_api_state, "PRESENCE", presence.Presence())
        self.presence.start()
        self.addCleanup(self.presence.stop)
        TrialHandler.started, TrialHandler.slow = threading.Event(), 0.0

    def server(self) -> tuple[api.ThreadingHTTPServer, int]:
        sock = listener()
        server = api.ThreadingHTTPServer(sock.getsockname(), TrialHandler, bind_and_activate=False)
        restart.adopt(server, sock)
        self.addCleanup(server.server_close)
        TrialHandler.port = server.server_port
        return server, server.server_port

    def serve(self, server) -> threading.Thread:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(lambda: (worker.is_alive() and server.shutdown(), worker.join(timeout=3)))
        return worker

    def test_connection_made_while_nobody_accepts_is_served_by_the_next_process(self):
        # Giữa hai tiến trình: socket systemd đã listen, chưa ai accept. Kết nối và yêu cầu chờ trong hàng đợi, không bị từ chối.
        server, port = self.server()
        result = {}
        early = threading.Thread(target=lambda: result.setdefault("status", get(port)))
        early.start()
        time.sleep(0.3)
        self.assertNotIn("status", result)
        self.serve(server)
        early.join(timeout=5)
        self.assertEqual(result, {"status": 200})

    def test_sigterm_stops_accepting_and_waits_for_the_request_in_flight(self):
        server, port = self.server()
        worker = self.serve(server)
        TrialHandler.slow = 0.6
        result = {}
        busy = threading.Thread(target=lambda: result.setdefault("status", get(port)))
        busy.start()
        self.assertTrue(TrialHandler.started.wait(3))
        with patch.object(restart.signal, "signal") as install:
            restart.stop_on_term([server])
        handler = install.call_args.args[1]
        handler(15, None)
        handler(15, None)   # SIGTERM lần hai không làm gì thêm
        self.assertTrue(restart.STOPPING.is_set())
        worker.join(timeout=3)
        self.assertFalse(worker.is_alive(), "vẫn nhận kết nối sau SIGTERM")
        self.assertTrue(restart.finish([server], api.WORKERS, 5))
        busy.join(timeout=3)
        self.assertEqual(result, {"status": 200})   # yêu cầu đang chạy được trả lời đủ, không bị cắt

    def test_drain_gives_up_after_its_deadline(self):
        server, port = self.server()
        self.serve(server)
        TrialHandler.slow = 1.5
        busy = threading.Thread(target=lambda: get(port), daemon=True)
        busy.start()
        self.assertTrue(TrialHandler.started.wait(3))
        started = time.monotonic()
        self.assertFalse(restart.finish([server], api.WORKERS, 0.2))
        self.assertLess(time.monotonic() - started, 1.0)
        busy.join(timeout=5)   # để yêu cầu chậm xong trước khi dọn server

    def sigterm(self, server) -> None:
        with patch.object(restart.signal, "signal") as install:
            restart.stop_on_term([server])
        install.call_args.args[1](15, None)

    def test_restart_hands_waiting_connections_to_the_next_process(self):
        # Như `systemctl restart` có fd store: systemd giữ một bản socket (held), mỗi tiến trình API nhận một bản sao.
        held = listener()
        self.addCleanup(held.close)
        processes = []
        for _ in range(2):
            server = api.ThreadingHTTPServer(held.getsockname(), TrialHandler, bind_and_activate=False)
            restart.adopt(server, held.dup())
            self.addCleanup(server.server_close)
            processes.append(server)
        first, second = processes
        port = TrialHandler.port = first.server_port
        worker = self.serve(first)
        TrialHandler.slow = 0.6
        result = {}
        busy = threading.Thread(target=lambda: result.setdefault("busy", get(port)))
        busy.start()
        self.assertTrue(TrialHandler.started.wait(3))
        self.sigterm(first)
        worker.join(timeout=3)
        TrialHandler.slow = 0.0
        late = threading.Thread(target=lambda: result.setdefault("late", get(port)))   # tới lúc tiến trình cũ đang dừng
        late.start()
        self.assertTrue(restart.finish([first], api.WORKERS, 5))
        time.sleep(0.3)
        self.assertEqual(result, {"busy": 200})   # yêu cầu đang chạy xong đủ; yêu cầu mới chờ, không bị từ chối
        restart.STOPPING.clear()                  # tiến trình mới
        self.serve(second)
        late.join(timeout=5)
        busy.join(timeout=5)
        self.assertEqual(result, {"busy": 200, "late": 200})

    def test_without_the_fd_store_the_port_closes_instead_of_stranding_connections(self):
        server, port = self.server()
        self.serve(server)
        self.sigterm(server)
        self.assertTrue(restart.finish([server], api.WORKERS, 5))
        with self.assertRaises(OSError):   # bị từ chối ngay như trước, không nằm chờ rồi bị cắt
            get(port)

    def test_open_sse_stream_closes_when_stopping(self):
        server, port = self.server()
        self.serve(server)
        stream = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        self.addCleanup(stream.close)
        stream.request("GET", f"/api/v7/presence/stream?tab={TAB}")
        response = stream.getresponse()
        self.addCleanup(response.close)
        self.assertEqual(response.status, 200)
        self.assertEqual(response.fp.readline().decode().strip(), "event: presence")
        restart.STOPPING.set()
        started = time.monotonic()
        while response.fp.readline():
            pass   # đọc tới khi máy chủ đóng luồng
        self.assertLess(time.monotonic() - started, 2.5)


if __name__ == "__main__":
    unittest.main()
