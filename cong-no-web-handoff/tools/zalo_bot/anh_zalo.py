"""Đọc ảnh gửi qua Zalo (ZALO-BOT-01, mục "Nhóm: bot tự nhận ra tin liên quan, đọc ảnh trên Zalo" 11/12/2026).

Ảnh không đi theo dòng `message`: bộ não quyết ảnh nào được đọc (người trong danh sách; trong nhóm ảnh coi là liên quan, chú
thích qua bộ lọc tin nhóm), rồi mới xin kênh tải (`fetch_image`). Kênh tải từ CDN Zalo trong hộp cát mạng của nó và trả base64 trong dòng `image`; bộ não không tải URL nào, nên
không có đường để mã bên thứ ba chỉ bộ não (có quyền gọi API web) gọi tới địa chỉ khác. Ảnh chỉ nằm trong RAM tới khi đọc xong.

Loạt ảnh của cùng một người trong một cuộc được gom: chờ `ALBUM_WAIT` giây sau ảnh cuối (tối đa `ALBUM_ROUNDS` lượt), đọc tối đa
`MAX_IMAGES` ảnh bằng `doc_anh.DocAnh` (mỗi ảnh một lượt Sonnet), rồi trả lời một câu như kênh web làm với câu có ảnh: kết quả
đọc là lần tra sẵn, số tiền vẫn qua bộ kiểm số, câu trả lời có dòng nhắc đối chiếu ảnh. Không đọc được ảnh nào: một câu ngắn.
"""

from __future__ import annotations

import asyncio
import dataclasses
import re

from . import core, doc_anh, loc_nhom, protocol

ALBUM_WAIT = 4.0       # giây chờ ảnh kế của cùng người trước khi đọc cả loạt
ALBUM_ROUNDS = 4       # tối đa 4 lượt chờ (~16 giây) dù ảnh vẫn tới
MAX_IMAGES = 3         # mỗi loạt đọc tối đa 3 ảnh: chừng 0,03 USD tiền đọc, và cả loạt chỉ một câu trả lời
FETCH_WAIT = 20.0      # giây chờ kênh tải một ảnh
KENH_MIN = (0, 5, 0)   # kênh tải ảnh, gửi nhắc tên và tin được trích từ bản này
VERSION_PART = re.compile(r"^(\d+)\.(\d+)\.(\d+)")


def kenh_reads(version: str | None) -> bool:
    """Kênh bản này có `fetch_image` không (từ 0.5.0). Bản lạ thì không: bộ não trả câu chưa đọc ảnh như trước."""
    found = VERSION_PART.match(version or "")
    return found is not None and tuple(int(part) for part in found.groups()) >= KENH_MIN


def _key(msg: protocol.Message) -> tuple[str, str]:
    return msg.thread_id, msg.from_id


def join(service, msg: protocol.Message, caption: str | None) -> bool:
    """Ảnh của người đang có loạt gom dở: thêm vào loạt (True); không có loạt thì False."""
    album = service._albums.get(_key(msg))
    if album is None:
        return False
    album.append(_with_text(msg, caption))
    return True


def start(service, user, msg: protocol.Message, caption: str | None, *, check: bool = False) -> None:
    """Ảnh đầu của một loạt: mở loạt và chạy việc gom rồi đọc (người gọi đã tăng `_pending` của người hỏi). `check`: ảnh nhóm
    có chú thích mà không gọi thẳng bot: chú thích qua bộ lọc tin nhóm trước khi đọc (cả loạt theo ảnh đầu)."""
    key = _key(msg)
    service._albums[key] = [_with_text(msg, caption)]
    service._spawn(_run(service, user, key, check))


def _with_text(msg: protocol.Message, text: str | None) -> protocol.Message:
    """Tin ảnh với chữ là chú thích đã bỏ @tên bot (rỗng thì None), hay câu hỏi đưa model."""
    return dataclasses.replace(msg, text=text or None)


async def _run(service, user, key: tuple[str, str], check: bool) -> None:
    try:
        seen = 0
        for _ in range(ALBUM_ROUNDS):   # chờ tới khi một lượt không có ảnh mới
            await asyncio.sleep(service.album_wait)
            if len(service._albums[key]) == seen:
                break
            seen = len(service._albums[key])
        events = service._albums.pop(key)
        if check and not (await loc_nhom.judge(service, user, events[0], events[0].text or "")).related:
            return   # chú thích không nói với bot: im, không tải, không đọc ảnh
        async with service._locks.setdefault(user.zalo_id, asyncio.Lock()):
            await _read(service, user, events)
    finally:
        service._albums.pop(key, None)
        service._pending[user.zalo_id] = max(service._pending.get(user.zalo_id, 1) - 1, 0)


async def fetch(service, msg_id: str) -> doc_anh.Image | None:
    """Xin kênh ảnh của một tin; kênh đứt, chậm quá `FETCH_WAIT`, tải lỗi hay ảnh sai loại thì None (đếm theo mã)."""
    if service.writer is None:
        return None
    waiter = asyncio.get_running_loop().create_future()
    service._images[msg_id] = waiter
    try:
        await service.send([protocol.fetch_image(msg_id)], record=False)
        got = await asyncio.wait_for(waiter, FETCH_WAIT)
    except TimeoutError:
        service.counters.add("anh_kenh_cham", service.clock())
        return None
    finally:
        service._images.pop(msg_id, None)
    if not got.ok:
        service.counters.add(f"anh_{got.code or 'loi'}", service.clock())
        return None
    image = doc_anh.from_zalo(got.data or "")
    if image is None:
        service.counters.add("anh_sai_loai", service.clock())
    return image


async def _read(service, user, events: list[protocol.Message]) -> None:
    first = events[0]
    started = service.clock()
    group = {"group_id": first.thread_id, "from_id": first.from_id} if first.group else {}
    base = {"login": user.login, "msg_id": first.msg_id, "kind": "image", "anh": len(events), **group}
    if started - first.ts_ms / 1000 > core.STALE_SECONDS or service.brain.room(first.thread_id, started) <= 0:
        # Chờ quá lâu sau câu khác, hay hết lượt gửi: không đọc (tiền đọc ảnh mất mà không gửi được câu trả lời).
        service.counters.add("anh_bo", started)
        service.write_log({**base, "outcome": "late_queued" if started - first.ts_ms / 1000 > core.STALE_SECONDS else "rate_limited"},
                          started)
        return
    await service.send([*service.brain.opening(first, started), protocol.typing(first.thread_id, group=first.group)])
    lookups, cost = [], 0
    for msg in events[:MAX_IMAGES]:
        image = await fetch(service, msg.msg_id)
        if image is None:
            continue
        seen, spent = await asyncio.to_thread(service.doc_anh, image)
        cost += spent
        if seen is not None:
            lookups.append(seen)
    if not lookups:
        now = service.clock()
        commands, _complete = service.brain.reply(first, core.IMAGE_UNREAD, now)
        await service.send(commands)
        service.counters.add("anh_loi", now)
        service.write_log({**base, "outcome": "error", "problems": ["anh_khong_doc"], "cost_nano_usd": cost,
                           "latency_ms": int((now - started) * 1000), "replies": len(commands)}, now)
        return
    caption = next((msg.text for msg in events if msg.text), None)
    question = caption or (core.IMAGE_QUESTION if len(events) == 1 else core.IMAGES_QUESTION)
    skipped = len(events) - MAX_IMAGES
    notes = (f"Mình đọc {MAX_IMAGES} ảnh đầu; {skipped} ảnh sau chưa đọc, gửi riêng nếu cần.",) if skipped > 0 else ()
    await service._answer(user, _with_text(first, question), extra=tuple(lookups), read_cost=cost, images=len(events),
                          notes=notes)
