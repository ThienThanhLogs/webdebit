#!/usr/bin/env python3
"""Cổng ra duy nhất của container Hermes: chỉ cho CONNECT tới đúng máy chủ model, cổng 443 (MAY-CHAY-01).

Hermes nằm trên mạng internal không có đường ra; tiến trình này đứng ở cả hai mạng. Không đọc được nội dung vì chỉ chuyển TLS. Log chỉ có
tên máy và quyết định.

Hermes chat Telegram trên hao (HERMES-HAO-01) dùng thêm hai chế độ, bật bằng biến môi trường:
- `EGRESS_PUBLIC=1`: CONNECT tới mọi tên máy cổng 443 nếu mọi địa chỉ của nó là địa chỉ công khai; địa chỉ nội bộ, loopback, tailnet
  (100.64.0.0/10) bị chặn, nên Hermes duyệt web được mà không chạm được dịch vụ trên hao hay trong tailnet. Nối tới đúng địa chỉ đã kiểm.
- `EGRESS_RELAY=<cổng nghe>=<ip>:<cổng>,...`: chuyển thẳng một cổng tới một địa chỉ cố định (router model trên hao). Chỉ nhận IP, không
  phân giải tên.
"""

from __future__ import annotations

import ipaddress
import os
import re
import select
import socket
import socketserver
import sys
import threading
from collections.abc import Callable
from typing import ClassVar

HOST_NAME = re.compile(r"^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$")


Resolver = Callable[..., list]


def public_address(host: str, resolve: Resolver = socket.getaddrinfo) -> str | None:
    """Địa chỉ để nối nếu mọi địa chỉ của `host` là địa chỉ công khai; None nếu không phân giải được hoặc có địa chỉ nào nội bộ."""
    try:
        infos = resolve(host, 443, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError):
        return None
    addresses = [str(info[4][0]).split("%")[0] for info in infos]
    if not addresses:
        return None
    try:
        if not all(ipaddress.ip_address(address).is_global for address in addresses):
            return None
    except ValueError:
        return None
    return addresses[0]


def decide(request_line: str, allow: set[str], public: bool = False, resolve: Resolver = socket.getaddrinfo) -> tuple[str, int] | None:
    """(máy, cổng) nếu được đi, None nếu không. Chỉ khớp đúng tên trong danh sách, không khớp tên miền con, không nhận địa chỉ IP.
    `public`: tên ngoài danh sách vẫn đi được nếu mọi địa chỉ là công khai; trả về địa chỉ đã kiểm để không phân giải lại."""
    parts = request_line.split()
    if len(parts) != 3 or parts[0] != "CONNECT":
        return None
    host, _, port = parts[1].rpartition(":")
    host = host.lower()
    if port != "443" or not HOST_NAME.match(host):
        return None
    try:
        ipaddress.ip_address(host)
        return None
    except ValueError:
        pass
    if host in allow:
        return (host, 443)
    if public:
        address = public_address(host, resolve)
        return (address, 443) if address else None
    return None


def parse_relays(value: str) -> list[tuple[int, tuple[str, int]]]:
    """`20128=10.0.0.1:20128,...` → [(cổng nghe, (ip, cổng))]. Sai khuôn thì ValueError, để cổng ra không chạy với cấu hình mơ hồ."""
    relays = []
    for item in (part.strip() for part in value.split(",")):
        if not item:
            continue
        listen, _, target = item.partition("=")
        host, _, port = target.rpartition(":")
        address = ipaddress.ip_address(host.strip("[]"))
        listen_port, target_port = int(listen), int(port)
        if not (0 < listen_port < 65536 and 0 < target_port < 65536) or listen_port == PROXY_PORT:
            raise ValueError(item)
        relays.append((listen_port, (str(address), target_port)))
    return relays


def splice(left: socket.socket, right: socket.socket) -> None:
    """Chép hai chiều tới khi một bên đóng hoặc im 300 giây."""
    left.settimeout(None)
    right.settimeout(None)
    pipes = {left: right, right: left}
    try:
        while True:
            ready, _, _ = select.select(list(pipes), [], [], 300)
            if not ready:
                return
            for side in ready:
                data = side.recv(65536)
                if not data:
                    return
                pipes[side].sendall(data)
    except OSError:   # bên kia ngắt giữa chừng là chuyện thường của kết nối TLS
        return


class Handler(socketserver.StreamRequestHandler):
    timeout = 30
    allow: ClassVar[set[str]] = set()
    public: ClassVar[bool] = False

    def handle(self) -> None:
        try:
            line = self.rfile.readline(1024).decode("latin-1").strip()
            while self.rfile.readline(4096).strip():
                pass
        except OSError:
            return
        target = decide(line, self.allow, self.public)
        shown = line.split()[1][:80] if len(line.split()) > 1 else "?"
        if target is None:
            print(f"DENY {shown}", flush=True)
            self.wfile.write(b"HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n")
            return
        print(f"ALLOW {shown}", flush=True)
        try:
            upstream = socket.create_connection(target, timeout=15)
        except OSError:
            self.wfile.write(b"HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n")
            return
        with upstream:
            self.wfile.write(b"HTTP/1.1 200 Connection established\r\n\r\n")
            self.wfile.flush()
            splice(self.connection, upstream)


class RelayHandler(socketserver.BaseRequestHandler):
    target: ClassVar[tuple[str, int]] = ("127.0.0.1", 0)

    def handle(self) -> None:
        try:
            upstream = socket.create_connection(self.target, timeout=15)
        except OSError:
            print(f"RELAY_FAIL {self.server.server_address[1]}", flush=True)
            return
        with upstream:
            splice(self.request, upstream)


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


PROXY_PORT = 3128


def main() -> int:
    Handler.allow = {item.strip().lower() for item in os.environ.get("EGRESS_ALLOW", "").split(",") if item.strip()}
    Handler.public = os.environ.get("EGRESS_PUBLIC") == "1"
    relays = parse_relays(os.environ.get("EGRESS_RELAY", ""))
    print(f"egress: {len(Handler.allow)} máy được đi, công khai {'bật' if Handler.public else 'tắt'}, {len(relays)} cổng chuyển thẳng",
          flush=True)
    for listen, target in relays:
        handler = type(f"Relay{listen}", (RelayHandler,), {"target": target})
        relay = Server(("0.0.0.0", listen), handler)
        threading.Thread(target=relay.serve_forever, daemon=True).start()
    with Server(("0.0.0.0", PROXY_PORT), Handler) as server:
        server.serve_forever()
    return 0


if __name__ == "__main__":
    sys.exit(main())
