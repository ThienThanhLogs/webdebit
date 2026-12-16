"""Chọn nhóm cho bot trên trang Bot Zalo (ZALO-BOT-01 "Chọn nhóm trên trang", specs/bot-zalo-trang.md).

- Danh sách nhóm: kênh 0.4.0 trả mọi nhóm nick đang ở (`list_groups` → các dòng `groups`). Bộ não giữ lượt mới nhất trong bộ nhớ,
  không ghi tên nhóm ra đĩa hay nhật ký: tên nhóm có thể có tên khách.
- Nhóm bật từ trang: file `<state_dir>/nhom-bat.json` (0600) của bộ não, gộp với mục `groups` của file cấu hình. Nhóm trong file
  cấu hình là "cố định": trang không tắt được. Bật phải gõ đúng tên nhóm kênh trả; mỗi lần bật/tắt ghi lịch sử (mã nhóm, login, giờ)
  vào file này và một dòng nhật ký không có tên nhóm.

Socket web (chỉ quản lý, API `web/v7_bot_zalo.py`):

    {"v":1,"type":"zalo_nhom","login":"…"}                                          → {"nhom": [...], "lay_luc", "lich_su": [...]}
    {"v":1,"type":"zalo_nhom_doi","login":"…","id":"<16 hex>","bat":true,"ten":"…"}  → như trên sau khi đổi (`bat` false: không có `ten`)
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import os
import sys
import unicodedata
from dataclasses import dataclass
from pathlib import Path

from . import config, hop_thu, protocol
from .protocol import ProtocolError
from .trang_zalo import _chat_id, _line, _ms

FILE_NAME = "nhom-bat.json"
FRESH_SECONDS = 300       # danh sách nhóm cũ hơn 5 phút thì hỏi kênh (Zalo) lại khi trang đọc
LIST_WAIT = 10            # giây chờ kênh trả đủ danh sách
MAX_GROUPS = 500
HISTORY = 50              # dòng lịch sử bật/tắt giữ trong file
SHOWN_HISTORY = 20
MAX_TYPED = 200


@dataclass(frozen=True)
class ListGroups:
    login: str


@dataclass(frozen=True)
class Toggle:
    login: str
    chat_id: str
    on: bool
    typed: str | None


EVENTS = (ListGroups, Toggle)


def parse(kind: object, data: dict, login: str) -> ListGroups | Toggle | None:
    """Dòng đã qua kiểm `v`, `login` ở `web.parse` → sự kiện; loại khác thì None."""
    keys = set(data)
    if kind == "zalo_nhom" and keys == {"v", "type", "login"}:
        return ListGroups(login)
    if kind != "zalo_nhom_doi":
        return None
    if data.get("bat") is True and keys == {"v", "type", "login", "id", "bat", "ten"}:
        typed = data["ten"]
        if not isinstance(typed, str) or len(typed) > MAX_TYPED:
            raise ProtocolError("bad_name")
        return Toggle(login, _chat_id(data), True, typed)
    if data.get("bat") is False and keys == {"v", "type", "login", "id", "bat"}:
        return Toggle(login, _chat_id(data), False, None)
    raise ProtocolError("bad_toggle")


def _group_id(value: object) -> bool:
    return isinstance(value, str) and bool(protocol.ID.fullmatch(value)) and len(value) <= 62   # mã người hỏi "g:<mã>" ≤ 64


class Picks:
    """Nhóm bật từ trang và lịch sử bật/tắt. File hỏng hay sai khuôn: coi như chưa bật nhóm nào (bot trả lời ít đi, không nhiều lên)."""

    def __init__(self, path: Path):
        self.path = path
        self.groups: dict[str, dict] = {}     # mã nhóm → {"login", "luc"}
        self.history: list[dict] = []         # {"luc", "login", "group_id", "bat"}, cũ trước mới sau
        self.broken = False
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return
        except (OSError, ValueError):
            self.broken = True
            return
        rows = data.get("nhom") if isinstance(data, dict) else None
        if not isinstance(rows, dict):
            self.broken = True
            return
        for gid, row in rows.items():
            if _group_id(gid) and isinstance(row, dict) and isinstance(row.get("login"), str) \
                    and config.LOGIN.fullmatch(row["login"]) and isinstance(row.get("luc"), int):
                self.groups[gid] = {"login": row["login"], "luc": row["luc"]}
        for row in data.get("lich_su") or []:
            if isinstance(row, dict) and _group_id(row.get("group_id")) and isinstance(row.get("bat"), bool) \
                    and isinstance(row.get("luc"), int) and isinstance(row.get("login"), str):
                self.history.append({name: row[name] for name in ("luc", "login", "group_id", "bat")})
        self.history = self.history[-HISTORY:]

    def set(self, group_id: str, on: bool, login: str, now_ms: int) -> None:
        """Bật/tắt một nhóm và ghi file (ghi file tạm rồi thay, quyền 0600). Ghi lỗi: giữ nguyên như trước, ném OSError."""
        groups = dict(self.groups)
        if on:
            groups[group_id] = {"login": login, "luc": now_ms}
        else:
            groups.pop(group_id, None)
        history = [*self.history, {"luc": now_ms, "login": login, "group_id": group_id, "bat": on}][-HISTORY:]
        tmp = self.path.with_name(self.path.name + ".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump({"nhom": groups, "lich_su": history}, handle, ensure_ascii=False)
        os.replace(tmp, self.path)
        self.groups, self.history = groups, history


class Listing:
    """Lượt danh sách nhóm mới nhất kênh trả, ghép từ các dòng `groups`."""

    def __init__(self):
        self.entries: dict[str, protocol.GroupEntry] | None = None   # None: chưa lấy được lần nào
        self.at: float | None = None
        self.asked_at: float | None = None
        self._building: list[protocol.GroupEntry] = []
        self._waiters: list[asyncio.Future] = []

    def asked(self, now: float) -> None:
        self.asked_at = now
        self._building = []

    def on_page(self, page: protocol.GroupPage, now: float) -> bool:
        """Ghép một dòng; True khi vừa xong một lượt đủ."""
        if not page.ok:
            self._building = []
            self._wake()
            return False
        self._building.extend(page.groups)
        if not page.last:
            return False
        self.entries = {entry.thread_id: entry for entry in self._building[:MAX_GROUPS]}
        self.at, self._building = now, []
        self._wake()
        return True

    def _wake(self) -> None:
        for waiter in self._waiters:
            if not waiter.done():
                waiter.set_result(None)
        self._waiters = []

    async def wait(self, seconds: float) -> None:
        waiter = asyncio.get_running_loop().create_future()
        self._waiters.append(waiter)
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(waiter, seconds)


def merge(service) -> None:
    """Lúc chạy: nhóm bật từ trang vào danh sách trả lời của bộ não (nhóm cấu hình giữ người hỏi của cấu hình)."""
    if service.picks.broken:
        print("zalo-bot: nhom-bat.json hỏng, coi như chưa bật nhóm nào trên trang", file=sys.stderr)
    for gid, row in service.picks.groups.items():
        service.brain.groups.setdefault(gid, config.User(f"g:{gid}", row["login"], "admin"))


def on_page(service, page: protocol.GroupPage, now: float) -> None:
    if service.listing.on_page(page, now):
        for entry in (service.listing.entries or {}).values():
            if entry.thread_id in service.brain.groups and entry.name:
                service.names[hop_thu.file_key(True, entry.thread_id)] = entry.name


async def fresh(service) -> None:
    """Danh sách cũ hơn FRESH_SECONDS và kênh đang chạy: hỏi kênh rồi chờ tối đa LIST_WAIT giây (đang hỏi dở thì chỉ chờ)."""
    listing, now = service.listing, service.clock()
    if listing.at is not None and now - listing.at < FRESH_SECONDS:
        return
    if service.writer is None or service.kenh.state != "online":
        return
    if listing.asked_at is None or now - listing.asked_at >= LIST_WAIT:
        listing.asked(now)
        await service.send([protocol.list_groups()], record=False)
    await listing.wait(LIST_WAIT)


def _sort_key(name: str) -> str:
    """Xếp tên nhóm theo chữ cái tiếng Việt thường gặp: bỏ dấu, đ như d ("Đội xe" trước "Kế toán")."""
    plain = unicodedata.normalize("NFD", name.casefold().replace("đ", "d"))
    return "".join(char for char in plain if not unicodedata.combining(char))


def _short(login: str) -> str:
    return login.split("@")[0]


def _ids(service) -> dict[str, str]:
    """Mã cuộc trình duyệt thấy → mã nhóm, cho mọi nhóm nick đang ở cộng nhóm bot đang trả lời."""
    known = set(service.listing.entries or {}) | set(service.brain.groups)
    return {hop_thu.chat_id(hop_thu.file_key(True, gid)): gid for gid in known}


def rows(service) -> dict:
    entries = service.listing.entries
    found = entries or {}
    names = {}
    out = []
    for cid, gid in _ids(service).items():
        entry = found.get(gid)
        name = (entry.name if entry else None) or service.names.get(hop_thu.file_key(True, gid))
        names[gid] = name or f"Nhóm …{gid[-4:]}"
        pick = service.picks.groups.get(gid)
        out.append({"id": cid, "ten": names[gid], "co_ten": bool(entry and entry.name), "thanh_vien": entry.members if entry else None,
                    "bat": gid in service.brain.groups, "co_dinh": gid in service.fixed_groups,
                    "roi_nhom": entries is not None and entry is None,
                    "bat_boi": _short(pick["login"]) if pick else None, "bat_luc": pick["luc"] if pick else None})
    out.sort(key=lambda row: (not row["bat"], _sort_key(row["ten"])))
    history = [{"luc": row["luc"], "ai": _short(row["login"]), "id": hop_thu.chat_id(hop_thu.file_key(True, row["group_id"])),
                "ten": names.get(row["group_id"], f"Nhóm …{row['group_id'][-4:]}"), "bat": row["bat"]}
               for row in reversed(service.picks.history[-SHOWN_HISTORY:])]
    return {"nhom": out, "lay_luc": _ms(service.listing.at), "lich_su": history}


def _answer(service, error: str | None = None) -> bytes:
    return _line({"type": "zalo_nhom_doi", "ok": error is None, "loi": error, **({} if error else rows(service))})


def toggle(service, event: Toggle) -> bytes:
    gid = _ids(service).get(event.chat_id)
    if gid is None:
        return _answer(service, "khong_co")
    if gid in service.fixed_groups:
        return _answer(service, "co_dinh")
    if event.on == (gid in service.brain.groups):
        return _answer(service)   # đã đúng như muốn (bấm hai lần, hai tab)
    now = service.clock()
    entry = (service.listing.entries or {}).get(gid)
    name = entry.name if entry else None
    if event.on:
        if not name:
            return _answer(service, "khong_co")   # chỉ bật nhóm nick đang ở và đã có tên để so
        if (event.typed or "").strip() != name:
            return _answer(service, "ten_sai")
    try:
        service.picks.set(gid, event.on, event.login, int(now * 1000))
    except OSError:
        service.counters.add("nhom_ghi_loi", now)
        return _answer(service, "ghi")
    if event.on and name:
        service.brain.groups[gid] = config.User(f"g:{gid}", event.login, "admin")
        service.names[hop_thu.file_key(True, gid)] = name
    else:
        service.brain.groups.pop(gid, None)
    service.write_log({"login": event.login, "outcome": "nhom_bat" if event.on else "nhom_tat", "group_id": gid}, now)
    return _answer(service)


async def handle(channel, event: ListGroups | Toggle) -> bytes:
    service = channel.service
    await fresh(service)
    if isinstance(event, Toggle):
        return toggle(service, event)
    return _line({"type": "zalo_nhom", "ok": True, "loi": None, **rows(service)})
