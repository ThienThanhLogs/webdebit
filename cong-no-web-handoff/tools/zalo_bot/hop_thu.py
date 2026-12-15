"""Hộp thư của trang Bot Zalo (ZALO-BOT-01, specs/bot-zalo-trang.md): tin đi qua bot của từng cuộc trong danh sách người hỏi.

Mỗi cuộc một file JSON Lines `<state>/hop-thu/u-<mã Zalo>` (chat riêng) hay `g-<mã nhóm>`; thư mục 0700, file 0600, chỉ bộ não
đọc ghi. Một dòng một tin `{"luc": ms, "chieu": "vao"|"ra", "tu": "nguoi"|"bot"|"web", "ten": …, "loai": …, "chu": …}`; tin ảnh có
thêm `"anh": <mã ảnh 64 hex>` khi bộ não đã xin kênh tải để lưu (`anh_luu`, 11/12/2026; tin ảnh cũ không có khóa này). Giữ 90 ngày
như nhật ký hỏi đáp (Q6) và tối đa 500 tin mỗi cuộc. Trình duyệt chỉ thấy mã cuộc 16 hex (`chat_id`), không thấy mã Zalo.

Tin của nhóm ngoài danh sách và của người lạ không vào đây: bộ não chỉ ghi cuộc có trong danh sách (`brain.Service`).
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from pathlib import Path

DIR_NAME = "hop-thu"
KEEP_MS = 90 * 86_400_000
MAX_ROWS = 500
TRIM_AT = 600                 # quá số dòng này thì viết lại file còn MAX_ROWS dòng mới nhất trong 90 ngày
MAX_TEXT = 2000               # chữ một tin lưu lại (bằng một tin Zalo bot gửi; câu dài đã tách thành nhiều tin)
CHAT_ID = re.compile(r"^[0-9a-f]{16}$")
KEY = re.compile(r"^[ug]-[0-9A-Za-z_.:-]{1,64}$")   # đuôi theo khuôn mã của giao thức (protocol.ID)
PHOTO = re.compile(r"^[0-9a-f]{64}$")   # mã ảnh đã lưu (anh_luu.REF)
WAYS = ("vao", "ra")
WHO = ("nguoi", "bot", "web")


def file_key(group: bool, zalo_id: str) -> str:
    """Tên file của một cuộc. Mã đã qua khuôn `protocol.ID` (bộ não chạy trên Linux, tên file nhận mọi ký tự của khuôn đó)."""
    key = ("g-" if group else "u-") + zalo_id
    if not KEY.fullmatch(key):
        raise ValueError("bad key")
    return key


def chat_id(key: str) -> str:
    """Mã cuộc trình duyệt thấy: 16 hex đầu của sha256 tên file, không lộ mã Zalo."""
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]


def row(luc: int, chieu: str, tu: str, ten: str | None, loai: str, chu: str | None, anh: str | None = None) -> dict:
    if chieu not in WAYS or tu not in WHO or not (anh is None or PHOTO.fullmatch(anh)):
        raise ValueError("bad row")
    item = {"luc": luc, "chieu": chieu, "tu": tu, "ten": ten, "loai": loai, "chu": None if chu is None else chu[:MAX_TEXT]}
    return {**item, "anh": anh} if anh else item


def note_sent(service, commands: list[bytes], now: float) -> None:
    """Câu bot gửi (lệnh `send`, ảnh bảng `send_image`) → hộp thư của cuộc đó; ảnh bảng chỉ ghi là có ảnh."""
    for command in commands:
        data = json.loads(command)
        kind = {"send": "text", "send_image": "image"}.get(data.get("type"))
        if kind:
            key = file_key(data.get("thread_type") == "group", data["thread_id"])
            service.note_inbox(key, row(int(now * 1000), "ra", "bot", None, kind, data.get("text")))


def _valid(item: object) -> bool:
    return (isinstance(item, dict) and isinstance(item.get("luc"), int) and not isinstance(item.get("luc"), bool)
            and item.get("chieu") in WAYS and item.get("tu") in WHO and isinstance(item.get("loai"), str)
            and (item.get("ten") is None or isinstance(item.get("ten"), str))
            and (item.get("chu") is None or isinstance(item.get("chu"), str))
            and (item.get("anh") is None or (isinstance(item.get("anh"), str) and PHOTO.fullmatch(item["anh"]) is not None)))


class Store:
    def __init__(self, folder: Path):
        self.folder = folder
        self._counts: dict[str, int] = {}   # số dòng mỗi file từ lúc bộ não chạy, để biết khi nào cắt
        self._last: dict[str, int] = {}     # giờ tin cuối mỗi cuộc (ms)

    def _path(self, key: str) -> Path:
        if not KEY.fullmatch(key):
            raise ValueError("bad key")
        return self.folder / key

    def _load(self, key: str) -> list[dict]:
        try:
            lines = self._path(key).read_text(encoding="utf-8").splitlines()
        except FileNotFoundError:
            return []
        rows = []
        for line in lines:
            try:
                item = json.loads(line)
            except ValueError:
                continue   # dòng hỏng (mất điện giữa lúc ghi): bỏ dòng đó
            if _valid(item):
                rows.append(item)
        return rows

    def _write_all(self, key: str, rows: list[dict]) -> None:
        path = self._path(key)
        tmp = path.with_name(path.name + ".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.writelines(json.dumps(item, ensure_ascii=False) + "\n" for item in rows)
        os.replace(tmp, path)

    def append(self, key: str, item: dict, now_ms: int) -> None:
        """Thêm một tin. Lỗi ghi (`OSError`) để bộ não đếm, không làm hỏng việc trả lời."""
        self.folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        path = self._path(key)
        if key not in self._counts:
            self._counts[key] = len(self._load(key))
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
        with os.fdopen(fd, "a", encoding="utf-8") as handle:
            handle.write(json.dumps(item, ensure_ascii=False) + "\n")
        self._counts[key] += 1
        self._last[key] = max(self._last.get(key, 0), item["luc"])
        if self._counts[key] > TRIM_AT:
            kept = [old for old in self._load(key) if now_ms - old["luc"] <= KEEP_MS][-MAX_ROWS:]
            self._write_all(key, kept)
            self._counts[key] = len(kept)

    def read(self, key: str, now_ms: int, limit: int = 100) -> list[dict]:
        """Tối đa `limit` tin mới nhất trong 90 ngày, cũ trước mới sau."""
        return [item for item in self._load(key) if now_ms - item["luc"] <= KEEP_MS][-limit:]

    def last_ms(self, key: str, now_ms: int) -> int | None:
        """Giờ tin cuối của cuộc trong 90 ngày; chưa có tin thì None."""
        if key not in self._last:
            rows = self._load(key)
            self._last[key] = rows[-1]["luc"] if rows else 0
        last = self._last[key]
        return last if last and now_ms - last <= KEEP_MS else None
