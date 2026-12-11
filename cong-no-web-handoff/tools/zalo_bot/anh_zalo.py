"""Đọc ảnh gửi qua Zalo (ZALO-BOT-01, mục "Nhóm: bot tự nhận ra tin liên quan, đọc ảnh trên Zalo" 11/12/2026).

Ảnh không đi theo dòng `message`: bộ não quyết ảnh nào được đọc (`core.Brain.on_message`: chat riêng của người trong danh sách;
nhóm khi ảnh trích tin bot, chú thích qua bộ lọc là liên quan, hay cùng người vừa có tin chữ được trả lời trong 2 phút), rồi mới
đọc. Kênh tải từ CDN Zalo trong hộp cát mạng của nó và trả base64 trong dòng `image`; bộ não không tải URL nào, nên không có đường
để mã bên thứ ba chỉ bộ não (có quyền gọi API web) gọi tới địa chỉ khác. Từ 11/12/2026 mọi ảnh của cuộc trong danh sách được tải
một lần lúc tin tới và lưu cho trang Bot Zalo (`anh_luu`); lượt đọc lấy ảnh đã lưu, chỉ xin kênh khi chưa có (`fetch`).

Loạt ảnh của cùng một người trong một cuộc được gom: chờ `ALBUM_WAIT` giây sau ảnh cuối (tối đa `ALBUM_ROUNDS` lượt), đọc tối đa
`MAX_IMAGES` ảnh bằng `doc_anh.DocAnh` (mỗi ảnh một lượt Sonnet), rồi trả lời một câu như kênh web làm với câu có ảnh: kết quả
đọc là lần tra sẵn, số tiền vẫn qua bộ kiểm số, câu trả lời có dòng nhắc đối chiếu ảnh. Không đọc được ảnh nào: một câu ngắn
(hết hạn mức thì câu hết hạn mức), tối đa một lần mỗi 10 phút mỗi cuộc; nhóm mà không gọi thẳng bot thì im.
"""

from __future__ import annotations

import asyncio
import dataclasses
import re

from . import anh_luu, core, doc_anh, hop_thu, loc_nhom, model, protocol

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
    album = [_with_text(msg, caption)]
    service._albums[key] = album
    service._spawn(_run(service, user, key, album, check))


def _with_text(msg: protocol.Message, text: str | None) -> protocol.Message:
    """Tin ảnh với chữ là chú thích (rỗng thì None), hay câu hỏi đưa model."""
    return dataclasses.replace(msg, text=text or None)


async def _run(service, user, key: tuple[str, str], album: list[protocol.Message], check: bool) -> None:
    try:
        seen = 0
        for _ in range(ALBUM_ROUNDS):   # chờ tới khi một lượt không có ảnh mới
            await asyncio.sleep(service.album_wait)
            if len(album) == seen:
                break
            seen = len(album)
        _close(service, key, album)   # ảnh tới sau lúc này mở loạt mới
        if check and not (await loc_nhom.judge(service, user, album[0], album[0].text or "")).related:
            return   # chú thích không nói với bot: im, không tải, không đọc ảnh
        async with service._locks.setdefault(user.zalo_id, asyncio.Lock()):
            await _read(service, user, list(album))
    finally:
        _close(service, key, album)
        service._pending[user.zalo_id] = max(service._pending.get(user.zalo_id, 1) - 1, 0)


def _close(service, key: tuple[str, str], album: list[protocol.Message]) -> None:
    """Bỏ loạt khỏi chỗ gom, chỉ khi đó vẫn là loạt này (loạt mới của cùng người không bị xóa nhầm)."""
    if service._albums.get(key) is album:
        del service._albums[key]


async def fetch(service, msg: protocol.Message) -> doc_anh.Image | None:
    """Ảnh của một tin: ảnh đã lưu lúc tin tới (`anh_luu`), hay chờ lượt tải đang chạy, chỉ xin kênh khi chưa xin. Kênh đứt, chậm
    quá `FETCH_WAIT`, tải lỗi hay ảnh sai loại thì None (đếm theo mã; lượt tải lúc tin tới tự đếm)."""
    ref = anh_luu.ref_of(hop_thu.file_key(msg.group, msg.thread_id), msg.msg_id)
    try:
        stored = service.photos.load(ref)
        failed = stored is None and msg.msg_id not in service.photos.pending and service.photos.failed(ref)
    except OSError:
        stored, failed = None, False
    if stored is not None or failed:
        return stored   # đã có, hay lượt tải lúc tin tới đã lỗi (đã đếm): không tải lại
    if service.writer is None:
        return None
    asked = msg.msg_id in service.photos.pending   # ảnh trong hàng tải cho hộp thư: lượt lưu tự đếm lỗi
    waiter = asyncio.get_running_loop().create_future()
    service._images[msg.msg_id] = waiter
    try:
        if not service.photos.claim(msg.msg_id, service.clock()):   # kênh chưa được xin (hay ảnh còn chờ lượt): xin ngay
            await service.send([protocol.fetch_image(msg.msg_id)], record=False)
        got = await asyncio.wait_for(waiter, FETCH_WAIT)
    except TimeoutError:
        service.counters.add("anh_kenh_cham", service.clock())
        return None
    finally:
        service._images.pop(msg.msg_id, None)
    if not got.ok:
        if not asked:
            service.counters.add(f"anh_{got.code or 'loi'}", service.clock())
        return None
    image = doc_anh.from_zalo(got.data or "")
    if image is None and not asked:
        service.counters.add("anh_sai_loai", service.clock())
    return image


async def _short(service, first: protocol.Message, text: str, base: dict, problem: str, cost: int, started: float) -> None:
    """Không đọc được ảnh nào: một câu ngắn. Nhóm mà không gọi thẳng bot thì im; còn lại tối đa một lần mỗi 10 phút mỗi cuộc."""
    now = service.clock()
    direct = not first.group or service.brain.called(first)
    say = direct and service.brain.fixed_ok(first, now, private_too=True)
    commands = service.brain.reply(first, text, now)[0] if say else []
    await service.send(commands)
    service.counters.add("anh_loi", now)
    service.write_log({**base, "outcome": "error", "problems": [problem], "cost_nano_usd": cost,
                       "latency_ms": int((now - started) * 1000), "replies": len(commands)}, now)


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
    budget = getattr(service.doc_anh, "budget", None)
    if budget is not None and not budget.allows(started):
        await _short(service, first, model.OVER_BUDGET, base, "het_han_muc", 0, started)
        return
    await service.send([*service.brain.opening(first, started), protocol.typing(first.thread_id, group=first.group)])
    lookups, cost = [], 0
    for msg in events[:MAX_IMAGES]:
        if service.brain.room(first.thread_id, service.clock()) <= 0:
            break   # lượt gửi vừa hết: đọc thêm là tốn tiền mà câu trả lời không gửi được
        image = await fetch(service, msg)
        if image is None:
            continue
        seen, spent = await asyncio.to_thread(service.doc_anh, image)
        cost += spent
        if seen is not None:
            lookups.append(seen)
    if not lookups:
        await _short(service, first, core.IMAGE_UNREAD, base, "anh_khong_doc", cost, started)
        return
    caption = next((msg.text for msg in events if msg.text), None)
    question = caption or (core.IMAGE_QUESTION if len(events) == 1 else core.IMAGES_QUESTION)
    skipped = len(events) - MAX_IMAGES
    notes = (f"Mình đọc {MAX_IMAGES} ảnh đầu; {skipped} ảnh sau chưa đọc, gửi riêng nếu cần.",) if skipped > 0 else ()
    await service._answer(user, _with_text(first, question), extra=tuple(lookups), read_cost=cost, images=len(events),
                          notes=notes)
