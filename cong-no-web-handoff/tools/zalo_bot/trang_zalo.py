"""Trang Bot Zalo trên socket kênh web (ZALO-BOT-01, specs/bot-zalo-trang.md): tình trạng, cuộc trò chuyện, nhắn qua nick phụ.

API (chỉ quản lý, `web/v7_bot_zalo.py`) gửi một dòng, bộ não trả một dòng cùng `type`, có `ok` và `loi`:

    {"v":1,"type":"zalo_tong_quan","login":"…"}                 → {"tinh_trang": {…}, "cuoc": [{"id","loai","ten","tin_cuoi"}]}
    {"v":1,"type":"zalo_cuoc","login":"…","id":"<16 hex>"}      → {"cuoc": {"id","loai","ten","tin": [...]}}
    {"v":1,"type":"zalo_gui","login":"…","id":"…","chu":"…"}    → {"cuoc": {…}} sau khi kênh báo đã gửi
    {"v":1,"type":"zalo_anh","login":"…","id":"…","ma":"<64 hex>"} → {"loai": "image/jpeg"|…, "du_lieu": "<base64>"}

Tin ảnh có mã ảnh (`anh_luu`) thì `tin[]` mang `"anh": {"ma", "tt"}`, `tt` là `co`, `dang_tai`, `loi`, `het` (anh_luu.STATES).
Ảnh chỉ trả khi mã nằm ở một dòng hộp thư của chính cuộc đó và cuộc còn trong danh sách (`khong_co`); file không còn thì `het`.

Cuộc chỉ là người ở mục `users` và nhóm ở mục `groups` của danh sách người hỏi: gửi tới chỗ khác không có đường (quyết định
"Trang Bot Zalo và nhắn từ web"). Login là người API đã giải; quyền quản lý do API chặn (`ADMIN_API_PREFIXES`).
"""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass

from . import anh_luu, hop_thu, protocol
from .protocol import ProtocolError

SEND_WAIT = 15            # giây chờ kênh báo `sent` cho tin gửi từ web
LIMIT = 50                # tin mỗi lần xem một cuộc: 50 × 2000 chữ vẫn dưới trần một dòng trả lời của API (v7_hoi.MAX_REPLY_BYTES)
ACCEPTED = ("ask", "fixed", "late", "image", "not_text", "disabled", "rate_limited",   # tin tới của cuộc trong danh sách
            "group_quiet", "group_bot", "group_cap", "fixed_quiet", "loc")
UNSURE = ("not_sure", "refused")
FAILED = ("error", "too_slow", "over_budget")


@dataclass(frozen=True)
class Overview:
    login: str


@dataclass(frozen=True)
class ViewChat:
    login: str
    chat_id: str


@dataclass(frozen=True)
class Send:
    login: str
    chat_id: str
    text: str


@dataclass(frozen=True)
class ViewPhoto:
    login: str
    chat_id: str
    ref: str


EVENTS = (Overview, ViewChat, Send, ViewPhoto)


def _chat_id(data: dict) -> str:
    value = data.get("id")
    if not isinstance(value, str) or not hop_thu.CHAT_ID.fullmatch(value):
        raise ProtocolError("bad_id")
    return value


def parse(kind: object, data: dict, login: str) -> Overview | ViewChat | Send | ViewPhoto | None:
    """Dòng đã qua kiểm `v`, `login` ở `web.parse` → sự kiện; loại khác thì None."""
    keys = set(data)
    if kind == "zalo_tong_quan" and keys == {"v", "type", "login"}:
        return Overview(login)
    if kind == "zalo_cuoc" and keys == {"v", "type", "login", "id"}:
        return ViewChat(login, _chat_id(data))
    if kind == "zalo_gui" and keys == {"v", "type", "login", "id", "chu"}:
        text = data["chu"]
        if not isinstance(text, str) or not text.strip() or len(text) > protocol.MAX_TEXT_OUT:
            raise ProtocolError("bad_text")
        return Send(login, _chat_id(data), text.strip())
    if kind == "zalo_anh" and keys == {"v", "type", "login", "id", "ma"}:
        ref = data["ma"]
        if not isinstance(ref, str) or not anh_luu.REF.fullmatch(ref):
            raise ProtocolError("bad_ref")
        return ViewPhoto(login, _chat_id(data), ref)
    return None


def _line(payload: dict) -> bytes:
    return (json.dumps({"v": protocol.VERSION, **payload}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def chats(service) -> dict[str, tuple[str, str, bool]]:
    """Mã cuộc → (tên file hộp thư, mã Zalo, là nhóm) của mọi cuộc trong danh sách người hỏi."""
    found = {}
    for zalo_id in service.users:
        key = hop_thu.file_key(False, zalo_id)
        found[hop_thu.chat_id(key)] = (key, zalo_id, False)
    for group_id in service.brain.groups:
        key = hop_thu.file_key(True, group_id)
        found[hop_thu.chat_id(key)] = (key, group_id, True)
    return found


def _name(service, key: str, zalo_id: str, group: bool) -> str:
    return service.names.get(key) or f"{'Nhóm' if group else 'Chat riêng'} …{zalo_id[-4:]}"


def _ms(value: float | None) -> int | None:
    return None if value is None else int(value * 1000)


def overview(service) -> dict:
    now = service.clock()
    now_ms = int(now * 1000)
    counts = service.counters.snapshot(now)
    budget = getattr(service.answerer, "budget", None)   # như web.py: bộ trả lời nào cũng có thể thiếu hạn mức
    spent, cap = budget.today(now) if budget is not None else (0, 0)
    kenh = service.kenh
    rows = []
    for cid, (key, zalo_id, group) in chats(service).items():
        rows.append({"id": cid, "loai": "nhom" if group else "rieng", "ten": _name(service, key, zalo_id, group),
                     "tin_cuoi": service.inbox.last_ms(key, now_ms)})
    rows.sort(key=lambda item: (-(item["tin_cuoi"] or 0), item["ten"]))
    return {"tinh_trang": {"kenh": {"trang_thai": kenh.state, "ma": kenh.code, "ban": kenh.version, "tu_luc": _ms(kenh.since),
                                    "tin_cuoi": _ms(kenh.last_event_at)},
                           "bat": service.cfg.enabled,
                           "hom_nay": {"tin_toi": sum(counts.get(name, 0) for name in ACCEPTED), "tra_loi": counts.get("answered", 0),
                                       "khong_chac": sum(counts.get(name, 0) for name in UNSURE),
                                       "loi": sum(counts.get(name, 0) for name in FAILED),
                                       "tien_nano_usd": spent, "tran_nano_usd": cap}},
            "cuoc": rows}


def view(service, cid: str) -> dict | None:
    found = chats(service).get(cid)
    if found is None:
        return None
    key, zalo_id, group = found
    rows = [_with_photo(service, item) for item in service.inbox.read(key, int(service.clock() * 1000), LIMIT)]
    return {"id": cid, "loai": "nhom" if group else "rieng", "ten": _name(service, key, zalo_id, group), "tin": rows}


def _with_photo(service, item: dict) -> dict:
    """Dòng hộp thư có mã ảnh → kèm tình trạng ảnh cho trang (có, đang tải, tải lỗi, không còn)."""
    ref = item.get("anh")
    if ref is None:
        return item
    try:
        state = service.photos.state(ref, service.clock() - item["luc"] / 1000)
    except (OSError, ValueError):
        state = "het"
    return {**item, "anh": {"ma": ref, "tt": state}}


async def photo(service, event: ViewPhoto) -> bytes:
    """Ảnh đã lưu của một tin trong cuộc đang xem: base64 cùng loại đã kiểm bằng byte đầu."""
    found = chats(service).get(event.chat_id)
    rows = service.inbox.read(found[0], int(service.clock() * 1000), hop_thu.TRIM_AT) if found else []
    if not any(item.get("anh") == event.ref for item in rows):
        return _line({"type": "zalo_anh", "ok": False, "loi": "khong_co"})
    try:
        image = await asyncio.to_thread(service.photos.load, event.ref)
    except (OSError, ValueError):
        image = None
    if image is None:
        return _line({"type": "zalo_anh", "ok": False, "loi": "het"})
    return _line({"type": "zalo_anh", "ok": True, "loi": None, "loai": image.kind, "du_lieu": image.data})


async def send(service, event: Send) -> bytes:
    """Gửi một tin quản lý gõ vào cuộc trong danh sách, chờ kênh báo đã gửi rồi ghi hộp thư kèm login người gửi."""
    now = service.clock()
    found = chats(service).get(event.chat_id)
    if found is None:
        return _line({"type": "zalo_gui", "ok": False, "loi": "khong_co"})
    key, zalo_id, group = found
    if service.writer is None or service.kenh.state != "online":
        return _line({"type": "zalo_gui", "ok": False, "loi": "kenh"})
    if not service.brain._allow(zalo_id, now):
        service.counters.add("web_gui_nhip", now)
        return _line({"type": "zalo_gui", "ok": False, "loi": "nhip"})
    ref = service.brain._ref()
    waiter = asyncio.get_running_loop().create_future()
    service.waiting[ref] = waiter
    try:
        await service.send([protocol.send(ref, zalo_id, event.text, None, group=group)], record=False)
        sent = await asyncio.wait_for(waiter, SEND_WAIT)
    except TimeoutError:
        sent = protocol.Sent(ref, False, "timeout")
    finally:
        service.waiting.pop(ref, None)
    done = service.clock()
    if not sent.ok:
        service.counters.add("web_gui_loi", done)
        return _line({"type": "zalo_gui", "ok": False, "loi": "zalo"})
    service.counters.add("web_gui", done)
    service.note_inbox(key, hop_thu.row(int(done * 1000), "ra", "web", event.login.split("@")[0], "text", event.text))
    service.write_log({"login": event.login, "outcome": "web_gui", "chat": event.chat_id, "chars": len(event.text)}, done)
    return _line({"type": "zalo_gui", "ok": True, "loi": None, "cuoc": view(service, event.chat_id)})


async def handle(channel, event: Overview | ViewChat | Send | ViewPhoto) -> bytes:
    service = channel.service
    if isinstance(event, Send):
        return await send(service, event)
    if isinstance(event, ViewPhoto):
        return await photo(service, event)
    # Đọc ngay trên vòng sự kiện: hộp thư mỗi cuộc tối đa 600 dòng, và bộ đệm giờ tin cuối của hộp thư không có khóa luồng.
    if isinstance(event, ViewChat):
        chat = view(service, event.chat_id)
        return _line({"type": "zalo_cuoc", "ok": chat is not None, "loi": None if chat else "khong_co", "cuoc": chat})
    return _line({"type": "zalo_tong_quan", "ok": True, "loi": None, **overview(service)})
