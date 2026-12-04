#!/usr/bin/env python3
"""Cầu nối MCP trong container Hermes (HERMES-HAO-01): stdin/stdout của Hermes ↔ socket tra sổ `so.sock` do systemd trên hao mở.

Chỉ chuyển byte, không hiểu nội dung. Máy chủ công cụ thật (`cong-no-web-handoff/tools/v7_hermes_so.py`) chạy ngoài container dưới user
chỉ đọc; container không có đường nào khác tới sổ. Chỉ dùng thư viện chuẩn.

    SO_SOCKET=/office/so/so.sock python3 so_bridge.py
"""

from __future__ import annotations

import contextlib
import os
import socket
import sys
import threading
import time

CHUNK = 65536


def _write_all(fd: int, data: bytes) -> None:
    while data:
        data = data[os.write(fd, data):]


def pipe(conn: socket.socket, fd_in: int, fd_out: int) -> None:
    """Chép hai chiều tới khi máy chủ đóng kết nối; hết stdin thì báo cho máy chủ biết là không gửi nữa."""

    def upstream() -> None:
        with contextlib.suppress(OSError):
            while chunk := os.read(fd_in, CHUNK):
                conn.sendall(chunk)
        with contextlib.suppress(OSError):
            conn.shutdown(socket.SHUT_WR)

    threading.Thread(target=upstream, daemon=True).start()
    while chunk := conn.recv(CHUNK):
        _write_all(fd_out, chunk)


def connect(path: str, wait: float, *, clock=time.monotonic, sleep=time.sleep) -> socket.socket:
    """Nối socket; chưa có hay chưa nghe thì thử lại tới `wait` giây. Hermes web (HERMES-WEB-01) cần chờ: socket do bộ não mở và mất
    vài giây mỗi lần bộ não khởi động lại theo bản phát hành; Hermes nối hỏng ba lần liền thì "đỗ" công cụ tới 5 phút."""
    deadline = clock() + wait
    while True:
        conn = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            conn.connect(path)
            return conn
        except (FileNotFoundError, ConnectionRefusedError):
            conn.close()
            if clock() >= deadline:
                raise
            sleep(0.5)
        except OSError:
            conn.close()
            raise


def main() -> int:
    path = os.environ.get("SO_SOCKET", "/office/so/so.sock")
    try:
        conn = connect(path, float(os.environ.get("SO_WAIT_SECONDS") or 0))
    except (OSError, ValueError) as error:
        print(f"so_bridge: không nối được {path} ({type(error).__name__})", file=sys.stderr)
        return 1
    with conn:
        pipe(conn, sys.stdin.fileno(), sys.stdout.fileno())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
