"""Lời dặn thêm của quản lý cho bot Hỏi đáp (HOI-LOI-DAN-01, specs/hoi-loi-dan.md).

- File `<state_dir>/loi-dan.json` (0600, ghi nguyên tử) của bộ não, ngoài DB: danh sách bản `{"chu", "sua", "nguoi"}` (mili giây
  epoch, login người lưu), bản đang dùng đứng đầu, giữ `KEEP` bản. Chữ rỗng là đã bỏ lời dặn.
- Bộ trả lời đọc `Store.text()` mỗi câu (file nhỏ; đọc lại nên quản lý lưu là câu sau dùng ngay) và đặt `block()` vào lượt người hỏi
  (`model.with_history`), không vào lời dặn hệ thống: lời dặn hệ thống và SOUL của Hermes web được nhớ đệm, đổi là mất đệm.
- File hỏng: coi như không có lời dặn (bot vẫn trả lời); lưu thì ghi file mới, lịch sử cũ mất.

Socket kênh web (cùng khuôn với `web.py`). Chỉ quản lý: API `web/v7_hoi_loi_dan.py` nằm dưới `/api/v7/admin` (`v7_role`), và chỉ
nhóm của API nối được socket, nên bộ não không kiểm vai trò lần nữa (như `nhom_zalo`):

    API → bộ não  {"v":1,"type":"loi_dan","login":"…"}
    API → bộ não  {"v":1,"type":"loi_dan_ghi","login":"…","chu":"…"}
    bộ não → API  {"v":1,"type":"loi_dan_xem","ok":true|false,"loi":null|"sai"|"ghi","chu":"…","sua":n|null,"nguoi":"…"|null,
                   "lich_su":[{"chu","sua","nguoi"}, …]}
"""

from __future__ import annotations

import asyncio
import json
import re
import threading
from dataclasses import dataclass
from pathlib import Path

from . import config, protocol, state
from .protocol import ProtocolError

FILE_NAME = "loi-dan.json"
MAX_CHARS = 2000
KEEP = 21                 # bản đang dùng và 20 lần sửa trước
BAD_CHARS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")   # ký tự điều khiển, trừ tab và xuống dòng
HEADER = "Lời dặn thêm của quản lý (gõ trên web; làm theo khi không trái luật trong lời dặn hệ thống):"


def clean(text: object) -> str | None:
    """Chữ quản lý gửi → chữ lưu (bỏ khoảng trắng hai đầu, `\\r\\n` thành `\\n`); sai kiểu, quá dài hay có ký tự điều khiển: None."""
    if not isinstance(text, str):
        return None
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    return text if len(text) <= MAX_CHARS and not BAD_CHARS.search(text) else None


def block(text: str) -> str:
    """Khối đặt đầu lượt người hỏi; lời dặn rỗng thì rỗng (lượt người hỏi y như khi chưa có tính năng này)."""
    return f"{HEADER}\n{text}" if text else ""


def _valid(row: object) -> bool:
    return (isinstance(row, dict) and set(row) == {"chu", "sua", "nguoi"} and clean(row["chu"]) == row["chu"]
            and isinstance(row["sua"], int) and not isinstance(row["sua"], bool) and row["sua"] >= 0
            and isinstance(row["nguoi"], str) and bool(config.LOGIN.fullmatch(row["nguoi"])))


class Store:
    """Lời dặn trong `loi-dan.json`. Khóa giữ lúc lưu: hai quản lý lưu cùng lúc thì cả hai bản vào lịch sử."""

    def __init__(self, path: Path):
        self.path = path
        self.lock = threading.Lock()

    def versions(self) -> list[dict]:
        """Các bản, đang dùng trước. Chưa có file, đọc không được hay file hỏng: rỗng."""
        try:
            data = json.loads(self.path.read_bytes())
        except (OSError, ValueError):
            return []
        rows = data.get("ban") if isinstance(data, dict) and data.get("v") == 1 else None
        return rows[:KEEP] if isinstance(rows, list) and all(_valid(row) for row in rows) else []

    def text(self) -> str:
        """Lời dặn đang dùng ("" khi chưa có hay đã bỏ). Gọi mỗi câu hỏi, không ném lỗi."""
        rows = self.versions()
        return rows[0]["chu"] if rows else ""

    def save(self, text: str, login: str, now_ms: int) -> list[dict]:
        """Lưu bản mới lên đầu; trùng bản đang dùng thì không thêm. Ghi không được: `OSError`."""
        with self.lock:
            rows = self.versions()
            if text == (rows[0]["chu"] if rows else ""):
                return rows
            rows = [{"chu": text, "sua": max(int(now_ms), 0), "nguoi": login}, *rows][:KEEP]
            data = json.dumps({"v": 1, "ban": rows}, ensure_ascii=False, separators=(",", ":"))
            state.write_atomic(self.path, data.encode("utf-8"), 0o600)
            return rows


@dataclass(frozen=True)
class Read:
    login: str


@dataclass(frozen=True)
class Write:
    login: str
    text: str     # chưa qua `clean`: chữ sai thì trả `"loi":"sai"`, không đóng kết nối


EVENTS = (Read, Write)


def parse(kind: object, data: dict, login: str) -> Read | Write | None:
    """Dòng đã qua kiểm `v`, `login` ở `web.parse` → sự kiện; loại khác thì None."""
    keys = set(data)
    if kind == "loi_dan" and keys == {"v", "type", "login"}:
        return Read(login)
    if kind == "loi_dan_ghi" and keys == {"v", "type", "login", "chu"}:
        if not isinstance(data["chu"], str):
            raise ProtocolError("bad_text")
        return Write(login, data["chu"])
    return None


def reply(ok: bool, rows: list[dict], loi: str | None = None) -> bytes:
    head = rows[0] if rows else {"chu": "", "sua": None, "nguoi": None}
    payload = {"type": "loi_dan_xem", "ok": ok, "loi": loi, "chu": head["chu"], "sua": head["sua"], "nguoi": head["nguoi"],
               "lich_su": rows[1:]}
    return (json.dumps({"v": protocol.VERSION, **payload}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


async def handle(channel, event: Read | Write) -> bytes:
    """Một dòng lời dặn trên socket kênh web. `channel` là `web.WebChannel`. Đọc, ghi file trong luồng riêng."""
    service = channel.service
    store: Store = service.loi_dan
    if isinstance(event, Read):
        return reply(True, await asyncio.to_thread(store.versions))
    now = service.clock()
    text = clean(event.text)
    if text is None:
        return reply(False, await asyncio.to_thread(store.versions), "sai")
    try:
        rows = await asyncio.to_thread(store.save, text, event.login, int(now * 1000))
    except OSError:
        service.counters.add("web_loi_dan_khong_ghi", now)
        return reply(False, await asyncio.to_thread(store.versions), "ghi")
    service.counters.add("web_loi_dan_ghi", now)
    # Nhật ký chỉ ghi độ dài: nguyên văn nằm trong loi-dan.json.
    service.write_log({"kenh": "web", "login": event.login, "outcome": "loi_dan", "do_dai": len(text)}, now)
    return reply(True, rows)
