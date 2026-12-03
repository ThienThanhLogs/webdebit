"""LAN-VAO-01: lần vào web gần nhất của từng login, cho cột trên trang Người dùng (QUYEN-02).

Nguồn là nhịp "đang xem" (PRESENCE-01, POST /api/v7/presence): chỉ trình duyệt đang mở trang V7 gửi; bot đọc qua uid chỉ
đọc không POST được nên không bị tính. Giữ lần mới nhất trong bộ nhớ và ghi file `lan-vao.json` cạnh file danh sách người
dùng tối đa một lần mỗi WRITE_GAP giây (ghi tạm rồi đổi tên): máy chủ khởi động lại thì mất tối đa chừng ấy. Chỉ giữ lần gần
nhất mỗi login, không giữ từng lượt; journal vẫn có đủ. File hỏng hay không ghi được thì chỉ báo journal, không làm hỏng yêu
cầu nào.
"""

from __future__ import annotations

import contextlib
import json
import os
import sys
import tempfile
import threading
import time
from datetime import date, datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

VN = ZoneInfo("Asia/Ho_Chi_Minh")
FILE_NAME = "lan-vao.json"
WRITE_GAP = 60.0


def file_next_to(access_file: str | os.PathLike | None) -> Path | None:
    """`lan-vao.json` nằm cùng thư mục với file danh sách người dùng (API đã được ghi ở đó); chưa đặt thì chỉ giữ bộ nhớ."""
    return Path(access_file).with_name(FILE_NAME) if access_file else None


class LastSeen:
    def __init__(self, path: str | os.PathLike | None = None, clock=time.time):
        self.path = Path(path) if path else None
        self.clock = clock
        self.lock = threading.Lock()
        self.logins: dict[str, str] = {}
        self.since: str | None = None
        self.saved_at: float | None = None
        self.write_failed = False
        self._read()

    def _read(self) -> None:
        if self.path is None:
            return
        try:
            doc = json.loads(self.path.read_text(encoding="utf-8"))
            logins, since = doc["logins"], doc["since"]
            if not isinstance(logins, dict) or not isinstance(since, str):
                raise ValueError("shape")
            date.fromisoformat(since)
            for login, at in logins.items():
                if not isinstance(login, str) or not isinstance(at, str):
                    raise ValueError("entry")
                datetime.fromisoformat(at)
            self.logins, self.since = dict(logins), since
        except FileNotFoundError:
            return
        except (OSError, ValueError, KeyError, TypeError) as exc:
            print(f"LAN-VAO-01: file lần vào hỏng ({type(exc).__name__}); tính lại từ trống", file=sys.stderr, flush=True)

    def touch(self, login: str) -> None:
        """Ghi nhận login vừa có tab đang mở; tới hạn thì ghi file (ngoài lock, chỉ một lượt mỗi WRITE_GAP)."""
        now = self.clock()
        with self.lock:
            at = datetime.fromtimestamp(now, VN).isoformat(timespec="seconds")
            self.logins[login] = at
            if self.since is None:
                self.since = at[:10]
            if self.path is None or (self.saved_at is not None and now - self.saved_at < WRITE_GAP):
                return
            self.saved_at = now
            doc = {"since": self.since, "logins": dict(self.logins)}
        self._write(doc)

    def _write(self, doc: dict[str, Any]) -> None:
        name = None
        try:
            descriptor, name = tempfile.mkstemp(dir=self.path.parent, prefix=".lan-vao-", suffix=".tmp")
            with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
                json.dump(doc, stream, ensure_ascii=False, indent=1)
            os.replace(name, self.path)
            self.write_failed = False
        except OSError as exc:
            if name is not None:
                with contextlib.suppress(OSError):
                    os.unlink(name)
            if not self.write_failed:   # một dòng cho cả chuỗi lỗi, không mỗi phút một dòng
                print(f"LAN-VAO-01: chưa ghi được file lần vào ({type(exc).__name__})", file=sys.stderr, flush=True)
            self.write_failed = True

    def annotate(self, body: dict[str, Any], online: set[str]) -> dict[str, Any]:
        """Gắn `last_seen`, `online` vào từng người của danh sách QUYEN-02 và `seen_since` vào thân trả lời."""
        with self.lock:
            logins, since = dict(self.logins), self.since
        for user in body.get("users", []):
            user["last_seen"] = logins.get(user["login"])
            user["online"] = user["login"] in online
        body["seen_since"] = since
        return body


SEEN = LastSeen()
