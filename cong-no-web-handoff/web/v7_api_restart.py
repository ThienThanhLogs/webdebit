"""API khởi động lại không đứt (KHOI-DONG-LAI-01, specs/v7-api-khoi-dong-lai.md).

Mỗi lần merge là một lượt `Deploy hao` và một lần `systemctl restart` (3/12/2026: 21 lần trong ngày). Trước đây tiến trình cũ
chết ngay: yêu cầu đang chạy bị cắt, cổng đóng tới khi tiến trình mới nghe lại, trình duyệt báo "mất kết nối tới máy chủ".

- systemd giữ cổng qua lần khởi động lại (fd store): API tự bind như cũ rồi gửi socket nghe cho systemd giữ (`FDSTORE=1`, cần
  drop-in `FileDescriptorStoreMax`, `NotifyAccess=main`). Lần `restart` sau systemd trao lại socket đó qua LISTEN_FDS (giao thức
  sd_listen_fds); trong lúc tiến trình cũ dừng và tiến trình mới khởi động, kernel vẫn nhận kết nối vào hàng đợi, tiến trình mới
  nhận tiếp nên trình duyệt chỉ chờ chừng một hai giây. `systemctl stop` thì systemd bỏ socket, cổng đóng hẳn như trước (khác
  socket unit: kết nối tới sẽ tự bật lại API, kể cả giữa cửa sổ dừng ghi lúc sao lưu). Không có drop-in (máy dev, test) thì
  không có NOTIFY_SOCKET, API chạy như cũ.
- Dừng êm: SIGTERM thì thôi nhận kết nối, báo luồng SSE đóng (trình duyệt tự nối lại vào tiến trình mới), chờ yêu cầu đang chạy
  xong, tối đa DRAIN_SECONDS, rồi thoát. Không chờ lượt nền của hộp việc (luồng daemon, lượt sau làm lại như trước).
"""

from __future__ import annotations

import os
import signal
import socket
import sys
import threading
import time
from collections.abc import Callable, Iterable, MutableMapping
from typing import Any

SD_LISTEN_FDS_START = 3   # fd đầu tiên systemd trao (sd_listen_fds)
FD_NAME = "v7-api"        # tên socket trong fd store của systemd
DRAIN_SECONDS = 25.0      # dưới TimeoutStopSec mặc định 90 giây; xuất Excel cả sổ dài hơn thì bị cắt như trước
STOPPING = threading.Event()   # đã nhận SIGTERM: luồng SSE thoát vòng, không nhận yêu cầu mới


def inherited_sockets(env: MutableMapping[str, str] | None = None, pid: int | None = None,
                      start: int = SD_LISTEN_FDS_START) -> list[socket.socket]:
    """Socket systemd trao cho tiến trình này; không có thì danh sách rỗng. Xóa biến LISTEN_* để tiến trình con không nhận nhầm."""
    env = os.environ if env is None else env
    try:
        count, owner = int(env.get("LISTEN_FDS", "0")), int(env.get("LISTEN_PID", "0"))
    except ValueError:
        return []
    if count <= 0 or owner != (os.getpid() if pid is None else pid):
        return []
    for name in ("LISTEN_FDS", "LISTEN_PID", "LISTEN_FDNAMES"):
        env.pop(name, None)
    return [socket.socket(fileno=start + index) for index in range(count)]


def keep_in_systemd(sockets: list[socket.socket], env: MutableMapping[str, str] | None = None) -> bool:
    """Gửi socket nghe tự bind cho systemd giữ (sd_pid_notify_with_fds, `FDSTORE=1`). Socket systemd đã trao thì không gửi lại.
    `FDPOLL=0`: systemd không theo dõi socket nghe. Không có NOTIFY_SOCKET (máy dev, test, `hao` chưa có drop-in) hay hệ không có
    send_fds (Windows) thì thôi, API chạy như trước."""
    env = os.environ if env is None else env
    path = env.get("NOTIFY_SOCKET", "")
    if not sockets or not path or not hasattr(socket, "send_fds"):
        return False
    if path.startswith("@"):   # namespace trừu tượng của Linux
        path = "\0" + path[1:]
    message = f"FDSTORE=1\nFDPOLL=0\nFDNAME={FD_NAME}".encode()
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as notify:
            notify.connect(path)
            socket.send_fds(notify, [message], [sock.fileno() for sock in sockets])
    except OSError as error:
        print(f"V7 API: không gửi được cổng cho systemd giữ ({error}); lần khởi động lại sau cổng đóng vài giây như trước",
              file=sys.stderr, flush=True)
        return False
    return True


def take(sockets: list[socket.socket], host: str, port: int) -> socket.socket | None:
    """Lấy khỏi danh sách socket đang nghe đúng (host, port); thứ tự ListenStream trong unit không quan trọng."""
    for sock in sockets:
        name = sock.getsockname()
        if name[0] == host and name[1] == port:
            sockets.remove(sock)
            return sock
    return None


def adopt(server: Any, sock: socket.socket) -> None:
    """Thay socket server vừa tạo (bind_and_activate=False) bằng socket systemd đã bind và listen sẵn."""
    server.socket.close()
    server.socket = sock
    server.server_address = sock.getsockname()
    server.server_name, server.server_port = server.server_address[:2]


def stop_on_term(servers: Iterable[Any]) -> Callable[[int, Any], None]:
    """Cài SIGTERM: đặt STOPPING và dừng vòng nhận của mọi server (shutdown phải gọi từ luồng khác serve_forever)."""
    servers = list(servers)

    def handler(_signum: int, _frame: Any) -> None:
        if STOPPING.is_set():
            return
        STOPPING.set()
        print("V7 API: nhận SIGTERM, thôi nhận yêu cầu mới, chờ yêu cầu đang chạy", file=sys.stderr, flush=True)
        for server in servers:
            threading.Thread(target=server.shutdown, daemon=True, name="dung-em").start()

    signal.signal(signal.SIGTERM, handler)
    return handler


def finish(servers: Iterable[Any], workers: int, seconds: float = DRAIN_SECONDS) -> bool:
    """Sau SIGTERM: đợi các vòng nhận dừng hẳn, đóng socket nghe của tiến trình này, rồi chờ mọi luồng xử lý trả suất (`slots`
    của ThreadingHTTPServer), tức không còn yêu cầu nào đang chạy. Hết hạn thì False.

    Có fd store thì systemd còn giữ một bản socket: lúc `restart` kết nối mới xếp hàng chờ tiến trình sau. Không có thì cổng đóng
    ngay và kết nối mới bị từ chối như trước, chứ không nằm chờ trong hàng đợi rồi bị cắt lúc tiến trình thoát."""
    servers = list(servers)
    for server in servers:
        server.shutdown()        # gọi lại được: vòng đã dừng thì trả ngay
        server.socket.close()
    deadline = time.monotonic() + seconds
    for server in servers:
        for _ in range(workers):
            if not server.slots.acquire(timeout=max(0.0, deadline - time.monotonic())):
                return False
    return True


def exit_now(code: int = 0) -> None:
    """Thoát ngay sau `finish`, như SIGTERM giết tiến trình trước đây: không để Python chờ việc nền lúc tắt. ThreadPoolExecutor
    của lượt nền hộp việc xếp sẵn mọi sổ (253 sổ, khoảng 40 giây), và lúc tắt Python chạy hết hàng đó rồi mới thoát.
    API không có atexit nào phải chạy."""
    sys.stdout.flush()
    sys.stderr.flush()
    os._exit(code)
