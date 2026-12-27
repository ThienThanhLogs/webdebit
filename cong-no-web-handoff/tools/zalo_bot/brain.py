"""Tiến trình bộ não `v7-zalo-bot` (ZALO-BOT-01): nghe socket Unix của kênh, trả lời theo `core.Brain`, ghi nhịp tim mỗi phút.
Có thư mục socket kênh web thì nghe thêm socket đó cho ô chat trên web (HOI-WEB-01, `web.py`). Có cấu hình Hermes web
(HERMES-WEB-01) thì login trong mục `hermes_web` được Hermes web trả lời, và bộ não nghe thêm socket công cụ cho container đó.

    v7_zalo_bot.py [--check]

`--check` chỉ đọc cấu hình rồi in số người trong danh sách và cờ bật (không in id hay login), dùng khi cài.

Mỗi lúc chỉ giữ một kết nối kênh; kênh mới nối thì kết nối cũ bị đóng. Dòng sai khuôn bị bỏ và đếm (`bad_line`).
Bản phát hành đổi (`current` trỏ chỗ khác) thì tiến trình tự thoát để systemd chạy lại bằng mã mới, vì lệnh deploy chỉ được
khởi động lại API.
"""

from __future__ import annotations

import argparse
import asyncio
import collections
import contextlib
import dataclasses
import datetime as dt
import functools
import os
import signal
import stat
import sys
import time
from collections.abc import Callable

from . import (
    VERSION,
    anh_bang,
    anh_luu,
    anh_zalo,
    chon_danh_sach,
    config,
    core,
    cuoc,
    doc_anh,
    ghim,
    hermes,
    hermes_tools,
    hop_thu,
    loc_gemini,
    loc_nhom,
    loi_dan,
    man_truoc,
    model,
    nhom_zalo,
    noi_wechat,
    protocol,
    state,
    tools,
    web,
)
from .budget import Budget
from .core import BUSY_REPLY, MAX_PENDING, RESET_REPLY, RESET_WORDS
from .webapi import WebApi

HEARTBEAT = 60
FIXED_OUTCOMES = ("error", "too_slow", "over_budget")   # câu trả lời là câu cố định của bộ trả lời (model.FAILED, …)
PRUNE_EVERY = 86_400
TYPING_EVERY = 8          # giây: báo đang gõ lại trong lúc tra
HISTORY_TURNS = 10        # ngữ cảnh: 10 lượt gần nhất trong 2 giờ, theo từng người (spec Phần 2)
HISTORY_SECONDS = 7200
TOOL_CHECK_AT = (6, 30)   # giờ VN tự kiểm công cụ đọc API mỗi ngày, không gọi model


class Service:
    def __init__(self, cfg: config.Config, users: dict[str, config.User], memory: core.Memory, clock: Callable[[], float] = time.time,
                 answerer: model.Answerer | None = None, web_users: dict[str, config.User] | None = None,
                 hermes_answerer: hermes.HermesAnswerer | None = None, hermes_logins: frozenset[str] = frozenset(),
                 doc: doc_anh.DocAnh | None = None, groups: dict[str, config.User] | None = None,
                 loc: loc_nhom.LocNhom | loc_gemini.LocGemini | None = None):
        self.cfg = cfg
        self.tiers = web.tier_answerers(answerer)   # mức model quản lý chọn trên trang Hỏi đáp (HOI-MAN-01 mục 8)
        self.doc_anh = doc   # đọc ảnh gửi kèm trên trang Hỏi đáp (HOI-MAN-01 mục 9); None: câu có ảnh báo chưa đọc được
        self.users = users
        self.web = web.WebChannel(self, web_users or {})
        self.clock = clock
        self.answerer = answerer
        self.hermes = hermes_answerer
        self.hermes_logins = hermes_logins
        self.brain = core.Brain(users, enabled=cfg.enabled, memory=memory, answering=answerer is not None, groups=groups)
        self.kenh = state.KenhView(since=clock())
        self.counters = state.Counters()
        self.logbook = state.LogBook(cfg.log_dir)
        self.writer: asyncio.StreamWriter | None = None
        self.sends_pictures = False   # kênh đang nối khai gửi được ảnh (`hello`): danh sách khách kèm ảnh bảng (anh_bang)
        self.release = os.path.realpath(cfg.release_link)
        self.stop = asyncio.Event()
        self.error: str | None = None
        self._pruned_at = 0.0
        self._tasks: set[asyncio.Task] = set()
        self._locks: dict[str, asyncio.Lock] = {}
        self._pending: dict[str, int] = {}
        self._history: dict[str, list[tuple]] = {}        # (lúc, câu hỏi, câu đáp[, mã tin câu hỏi]); Zalo có mã tin, web không
        self._askers: dict[str, dict[str, str]] = {}      # nhóm → từ id → tên trong ngữ cảnh (`label`)
        self._lists: dict[str, dict] = {}                 # cuộc → người hỏi → danh sách sổ đang chờ chọn (`chon_danh_sach`)
        self._previous: dict[str, man_truoc.Previous] = {}   # kênh web: kết quả và màn của câu trả lời gần nhất (sửa màn)
        self.pins = ghim.Store(cfg.state_dir / ghim.FILE_NAME, clock)   # kênh web: màn đã ghim (HOI-MAN-01 mục 5)
        self.chats = cuoc.Store(cfg.state_dir / cuoc.DIR_NAME)   # kênh web: lịch sử cuộc hỏi (HOI-MAN-01 mục 7)
        self.loi_dan = loi_dan.Store(cfg.state_dir / loi_dan.FILE_NAME)   # lời dặn thêm của quản lý (HOI-LOI-DAN-01)
        self.api = WebApi(cfg.api_base)
        self.tool_check: dict | None = None
        self._tool_check_day: str | None = None
        self.inbox = hop_thu.Store(cfg.state_dir / hop_thu.DIR_NAME)   # trang Bot Zalo: tin đi qua bot của cuộc trong danh sách
        self.names: dict[str, str] = {}                                # tên file hộp thư → tên Zalo (người gửi, tên nhóm)
        self.waiting: dict[str, asyncio.Future] = {}                   # ref tin gửi từ trang Bot Zalo → chờ kênh báo `sent`
        self.fixed_groups = frozenset(self.brain.groups)               # nhóm ở mục `groups` của cấu hình: trang không tắt được
        self.picks = nhom_zalo.Picks(cfg.state_dir / nhom_zalo.FILE_NAME)   # nhóm bật/tắt trên trang Bot Zalo
        self.listing = nhom_zalo.Listing()                             # mọi nhóm nick đang ở, lượt kênh trả gần nhất
        nhom_zalo.merge(self)
        self.noi = noi_wechat.Noi(self)                                # người nối WeChat từ web, gộp vào `users` (WECHAT-BOT-01 mục 8)
        self._albums: dict[tuple[str, str], list[protocol.Message]] = {}   # loạt ảnh đang gom của (cuộc, người gửi), anh_zalo
        self._images: dict[str, asyncio.Future] = {}                       # mã tin → chờ kênh trả dòng `image`
        self.album_wait = anh_zalo.ALBUM_WAIT
        self.photos = anh_luu.Store(cfg.state_dir / anh_luu.DIR_NAME)      # ảnh tin đi qua bot, cho trang Bot Zalo (anh_luu)
        self.loc = loc                                                     # bộ lọc tin nhóm không gọi thẳng bot; None: im
        self._checking: dict[str, asyncio.Semaphore] = {}                  # nhóm → chỗ lọc (`loc_nhom.MAX_CHECKING`)
        self._check_times: dict[str, collections.deque] = {}               # nhóm → lúc các lượt lọc trong phút qua

    def _spawn(self, coroutine) -> None:
        task = asyncio.get_running_loop().create_task(coroutine)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    def web_answerer(self, login: str):
        """Bộ trả lời cho một câu của login (web và Zalo, ZALO-BOT-01 "Zalo dùng Hermes"): Hermes web nếu login nằm trong
        `hermes_web` (hay mục có `"*"`), không thì bộ cũ."""
        if self.hermes is not None and (login in self.hermes_logins or config.EVERYONE in self.hermes_logins):
            return self.hermes
        return self.answerer

    def recent(self, zalo_id: str, now: float, followed: str | None = None) -> list[tuple[str, str]]:
        """Ngữ cảnh của một người (nhóm: chung cả nhóm): tối đa 10 lượt trong 2 giờ qua, cũ trước mới sau; lượt hỏng (`cuoc.UNANSWERED`)
        có câu đáp rỗng. `followed`: mã tin câu hỏi của câu trả lời đang được trích (hỏi tiếp); lượt đó (nếu còn trong 2 giờ) đứng cuối, kể cả khi đã có người hỏi chen."""
        alive = [turn for turn in self._history.get(zalo_id, []) if now - turn[0] <= HISTORY_SECONDS]
        kept = alive[-HISTORY_TURNS:]
        self._history[zalo_id] = kept
        shown = list(kept)
        target = next((turn for turn in alive if followed and len(turn) > 3 and turn[3] == followed), None)
        if target is not None:
            shown = [turn for turn in kept if turn is not target][-(HISTORY_TURNS - 1):] + [target]
        return [(turn[1] + (model.FOLLOW_MARK if turn is target else ""), turn[2]) for turn in shown]

    def mark_flagged(self, question_msg_id: str, note: str) -> None:
        """Câu trả lời bị báo sai vẫn ở ngữ cảnh, kèm dòng báo sai để câu hỏi tiếp không lặp lại chỗ sai. Lượt hỏng không có gì để báo."""
        line = f"(Người hỏi báo câu trả lời này sai: {note[:core.FLAG_NOTE_IN_TURN]})"
        for key, turns in self._history.items():
            self._history[key] = [(*turn[:2], f"{turn[2]}\n{line}", *turn[3:]) if len(turn) > 3 and turn[2] and turn[3] == question_msg_id else turn
                                  for turn in turns]

    def label(self, msg: protocol.Message) -> str:
        """Tên người hỏi trong ngữ cảnh nhóm: tên hiển thị Zalo, không có thì "Người N" theo thứ tự thấy trong nhóm. Không đưa mã Zalo."""
        names = self._askers.setdefault(msg.thread_id, {})
        if msg.from_id not in names:
            clean = " ".join((msg.from_name or "").replace("[", " ").replace("]", " ").split())[:40]
            names[msg.from_id] = clean or f"Người {len(names) + 1}"
        return names[msg.from_id]

    def on_line(self, line: bytes) -> list[bytes]:
        """Một dòng từ kênh → các dòng trả lại kênh. Không ném lỗi vì dữ liệu kênh."""
        now = self.clock()
        try:
            event = protocol.parse(line)
        except protocol.ProtocolError:
            self.counters.add("bad_line", now)
            return []
        self.kenh.seen(now)
        if isinstance(event, protocol.Hello):
            self.kenh.version, self.sends_pictures = event.kenh_version, event.gui_anh
            if event.own_id:   # kênh gửi lại `hello` khi đã đăng nhập; dòng lúc mới nối chưa có uid thì giữ uid cũ
                self.brain.own_id = event.own_id
            self.brain.read_images = self.doc_anh is not None and anh_zalo.kenh_reads(event.kenh_version)
            return self.noi.on_hello(event)
        if isinstance(event, (protocol.Qr, protocol.QrScanned, protocol.LoginDone, protocol.Accounts)):
            return self.noi.on_event(event, now)
        if isinstance(event, protocol.ImageData):
            anh_luu.on_image(self, event, now)   # ảnh xin lúc tin tới: lưu cho trang Bot Zalo
            waiter = self._images.get(event.msg_id)
            if waiter is not None and not waiter.done():
                waiter.set_result(event)
            return []
        if isinstance(event, protocol.State):
            self.kenh.set(event.state, event.code, now)
            if event.state != "online":
                return []
            # Kênh vừa chạy: hỏi tên các nhóm trong danh sách (dòng `group_name`) và mọi nhóm nick đang ở (các dòng `groups`,
            # kênh 0.4.0; kênh cũ bỏ lệnh lạ) cho trang Bot Zalo.
            self.listing.asked(now)
            return [*(protocol.group_name(group_id) for group_id in self.brain.groups), protocol.list_groups()]
        if isinstance(event, protocol.GroupPage):
            nhom_zalo.on_page(self, event, now)
            return []
        if isinstance(event, protocol.GroupName):
            if event.thread_id in self.brain.groups and event.name:
                self.names[hop_thu.file_key(True, event.thread_id)] = event.name
            return []
        if isinstance(event, protocol.Sent):
            self.counters.add("sent_ok" if event.ok else "sent_failed", now)
            if event.ok and event.msg_id and event.ref not in self.waiting:
                # Mã tin bot vừa trả lời (kênh 0.5.0; không tính tin quản lý gõ trên trang): trích lại tin này là gọi thẳng bot.
                self.brain.bot_sent(event.msg_id, now, event.ref)
                self.save_memory()
            waiter = self.waiting.get(event.ref)
            if waiter is not None and not waiter.done():
                waiter.set_result(event)
            return []
        outcome = self.brain.on_message(event, now)
        self.counters.add(outcome.counter, now)
        if outcome.log is not None:
            self.write_log(outcome.log, now)
        if outcome.counter == "zalo_flagged" and outcome.log and outcome.log.get("msg_id"):
            self.mark_flagged(outcome.log["msg_id"], outcome.log.get("ghi_chu") or "")
        if outcome.counter != "duplicate":
            self.save_memory()
        self.note_message(event, outcome.counter, now)
        if outcome.ask is not None:
            user = outcome.ask
            if event.kind == "image" and anh_zalo.join(self, event, outcome.question):
                return []   # ảnh kế trong loạt đang gom: không báo gõ thêm
            if outcome.check and event.kind != "image" and not chon_danh_sach.waiting(self, user, event):
                self._spawn(loc_nhom.run(self, user, event, outcome.question or ""))   # tin nhóm không gọi bot: lọc trước
                return []
            commands = self.ask(user, event, outcome.question, outcome.commands, now, check=outcome.check)
        else:
            commands = outcome.commands
        hop_thu.note_sent(self, commands, now)
        return commands

    def ask(self, user: config.User, event: protocol.Message, question: str | None, commands: list[bytes], now: float, *,
            check: bool = False) -> list[bytes]:
        """Nhận một câu cần tra (`commands`: báo đang gõ): quá 3 câu chờ thì nhờ đợi, không thì mở việc tra ở luồng riêng.
        Trả các lệnh gửi ngay; lệnh `send` trong đó chưa vào hộp thư (người gọi ghi)."""
        if self._pending.get(user.zalo_id, 0) >= MAX_PENDING:
            # Nhóm: câu nhờ đợi là câu cố định, tối đa một lần mỗi 10 phút mỗi nhóm.
            busy, _complete = self.brain.reply(event, BUSY_REPLY, now) if self.brain.fixed_ok(event, now) else ([], True)
            self.counters.add("busy", now)
            self.write_log({"login": user.login, "msg_id": event.msg_id, "kind": event.kind, "outcome": "busy"}, now)
            return [command for command in commands if b'"typing"' not in command] + busy
        self._pending[user.zalo_id] = self._pending.get(user.zalo_id, 0) + 1
        if event.group:
            self.brain.answering_to(event, now)   # cầu dao 20 câu/giờ mỗi người gửi; mở 2 phút cho ảnh theo sau tin chữ
        if event.kind == "image":
            anh_zalo.start(self, user, event, question, check=check)   # loạt ảnh của một người: gom rồi trả lời một lần
        else:
            self._spawn(self.answer(user, dataclasses.replace(event, text=core.without_own_name(event, self.brain.own_id))))
        return commands

    def note_inbox(self, key: str, item: dict) -> None:
        """Một tin vào hộp thư trang Bot Zalo; ghi không được thì chỉ đếm, việc trả lời vẫn chạy."""
        try:
            self.inbox.append(key, item, int(self.clock() * 1000))
        except OSError:
            self.counters.add("hop_thu_loi", self.clock())

    def note_message(self, msg: protocol.Message, counter: str, now: float) -> None:
        """Tin tới của cuộc trong danh sách → hộp thư (người lạ, nhóm ngoài danh sách, tin trùng thì không); tin ảnh kèm mã ảnh."""
        if counter in ("duplicate", "stranger", "group_other", "not_private"):
            return
        key = hop_thu.file_key(msg.group, msg.thread_id)
        if not msg.group and msg.from_name:
            self.names[key] = msg.from_name   # chat riêng: tên cuộc là tên Zalo của người đó
        photo = anh_luu.request(self, key, msg, now, fetches=anh_zalo.kenh_reads(self.kenh.version))   # tin ảnh: tải để lưu
        self.note_inbox(key, hop_thu.row(msg.ts_ms, "vao", "nguoi", msg.from_name, msg.kind, msg.text, photo))

    def write_log(self, record: dict, now: float) -> bool:
        """Một dòng nhật ký hỏi đáp; ghi không được thì đặt lỗi cho nhịp tim và trả False."""
        try:
            self.logbook.write(record, now)
        except OSError:
            self.error = "log_write_failed"
            return False
        return True

    async def send(self, commands: list[bytes], *, record: bool = True) -> None:
        """Gửi lệnh qua kết nối kênh hiện tại; kênh đang đứt thì câu trả lời mất (đếm `reply_lost`), người dùng hỏi lại.
        `record`: ghi câu bot gửi vào hộp thư; tin gửi từ trang Bot Zalo tự ghi sau khi kênh báo đã gửi (`trang_zalo.send`)."""
        if not commands:
            return
        writer = self.writer
        if writer is None:
            self.counters.add("reply_lost", self.clock())
            return
        if record:
            hop_thu.note_sent(self, commands, self.clock())
        for command in commands:
            writer.write(command)
        with contextlib.suppress(ConnectionError, OSError):
            await writer.drain()

    async def answer(self, user: config.User, msg: protocol.Message) -> None:
        """Tra một câu hỏi bằng model ở luồng riêng (mỗi người một câu một lúc), báo đang gõ mỗi 8 giây, rồi gửi và ghi nhật ký."""
        lock = self._locks.setdefault(user.zalo_id, asyncio.Lock())
        try:
            async with lock:
                await self._answer(user, msg)
        finally:
            self._pending[user.zalo_id] = max(self._pending.get(user.zalo_id, 1) - 1, 0)

    async def _answer(self, user: config.User, msg: protocol.Message, *, extra: tuple = (), read_cost: int = 0, images: int = 0,
                      notes: tuple[str, ...] = ()) -> None:
        """`extra`: kết quả đọc ảnh (`doc_anh`) của loạt ảnh, `read_cost` tiền đã đọc, `images` số ảnh trong loạt (anh_zalo)."""
        started = self.clock()
        question = msg.text or ""
        group = {"group_id": msg.thread_id, "from_id": msg.from_id} if msg.group else {}
        spent = {"anh": images, "cost_nano_usd": read_cost} if images else {}   # tiền đọc ảnh đã tiêu dù không trả lời
        if started - msg.ts_ms / 1000 > core.STALE_SECONDS:
            # Câu chờ sau câu khác quá 10 phút: không trả lời số cũ, nhờ hỏi lại (F9); nhóm: câu cố định mỗi 10 phút một lần.
            commands, _complete = self.brain.reply(msg, core.LATE, started) if self.brain.fixed_ok(msg, started) else ([], True)
            await self.send(commands)
            self.counters.add("late_queued", started)
            self.write_log({"login": user.login, "msg_id": msg.msg_id, "kind": msg.kind, "outcome": "late_queued", **spent, **group}, started)
            return
        if tools.fold(question).strip(" .!?") in RESET_WORDS:
            chon_danh_sach.forget(self, user)
            commands, _complete = self.brain.reply(msg, RESET_REPLY, started)
            await self.send(commands)
            self.counters.add("reset", started)
            self.write_log({"login": user.login, "msg_id": msg.msg_id, "kind": msg.kind, "outcome": "reset", **spent, **group}, started)
            return
        if self.brain.room(msg.thread_id, started) <= 0:
            # Hết lượt gửi (6 tin/phút): không gọi model, vì câu trả lời không gửi được mà vẫn tốn tiền.
            self.counters.add("rate_limited", started)
            self.write_log({"login": user.login, "msg_id": msg.msg_id, "kind": msg.kind, "outcome": "rate_limited", "replies": 0, **spent, **group}, started)
            return
        quoted = msg.quote.msg_id if msg.quote is not None else None
        history = self.recent(user.zalo_id, started, self.brain.memory.bot_asks.get(quoted) if quoted else None)
        who = self.label(msg) if msg.group else None
        question, history, listed = chon_danh_sach.take(self, user, msg, question, history, started, skip=bool(extra))
        # Zalo chỉ hiện chữ: Hermes chạy với `screens=False` (không màn, phiếu nháp, nút mở; công cụ đó báo lỗi trong phiên).
        answerer = self.web_answerer(user.login)
        ask = answerer.answer
        # Bộ trả lời giả trong test không có tham số `extra`: chỉ truyền khi có ảnh đã đọc.
        options = {**({"extra": extra} if extra else {}), **({"who": who} if who else {}),
                   **({"pictures": True} if anh_bang.ready(self, answerer) else {})}
        call = functools.partial(ask, user, question, history, **options)
        job = asyncio.ensure_future(asyncio.to_thread(call))
        while not job.done():
            await asyncio.wait({job}, timeout=TYPING_EVERY)
            if not job.done():
                await self.send([protocol.typing(msg.thread_id, group=msg.group)])
        try:
            result = job.result()
        except Exception:  # noqa: BLE001 (lỗi bất ngờ trong vòng model: trả câu cố định, bộ não vẫn chạy)
            result = model.Answer(model.FAILED, "error", problems=["unexpected"])
        now = self.clock()
        result, listed = chon_danh_sach.offer(self, user, msg, who, question, result, now, tag=listed, skip=bool(extra))
        text = result.text
        if extra and result.outcome == "answered":
            text = "\n\n".join([text, *notes, doc_anh.NOTE])   # số đọc từ ảnh là máy đọc: nhắc đối chiếu
        silent = msg.group and result.outcome in FIXED_OUTCOMES and not self.brain.fixed_ok(msg, now)   # nhóm: câu hết hạn mức, lỗi, quá giờ 10 phút một lần
        commands, complete = ([], True) if silent else self.brain.reply(dataclasses.replace(msg, text=question) if listed == "chon" else msg, text, now)   # "chính xác" ở câu đầu vẫn tính
        await self.send(commands)
        self.counters.add(result.outcome, now)
        if answerer is self.hermes:
            self.counters.add("hermes" if result.engine == "hermes" else "hermes_down", now)
        said = model.said_in_turn(result)
        if said is not None:
            self._history.setdefault(user.zalo_id, []).append((now, f"[{who}] {question}" if who else question, said, msg.msg_id))
        drawn = await anh_bang.send(self, msg, result.bang) if result.bang and result.outcome == "answered" else None
        used = getattr(answerer, "model", None)   # model thật của câu: bộ Hermes mang tên model của nó (như nhật ký kênh web)
        used = used if isinstance(used, str) and used else self.cfg.model
        self.write_log({"login": user.login, "msg_id": msg.msg_id, "kind": msg.kind, "outcome": result.outcome, "bo": result.engine,
                        "question": msg.text, "truncated": msg.truncated, "tools": result.tools, "problems": result.problems, "model": used,
                        "cost_nano_usd": result.cost_nano_usd + read_cost, "steps": result.steps,
                        "latency_ms": int((now - started) * 1000), "context_turns": len(history), "replies": len(commands),
                        **({} if complete else {"rate_limited": True}), **({"anh": images} if images else {}),
                        **({"anh_bang": drawn} if drawn else {}), **({"ds": listed} if listed else {}), **group}, now)

    def _admin(self) -> config.User | None:
        return next((user for user in self.users.values() if user.role == "admin"), None)

    async def check_tools(self) -> None:
        """Tự kiểm công cụ đọc API mỗi ngày (không gọi model, không tốn tiền model), để biết sớm khi API đổi khuôn."""
        user = self._admin()
        if user is None:
            return
        failed = await asyncio.to_thread(tools.self_check, self.api, user, self.clock(), self.cfg.docs_root)
        self.tool_check = {"at": state.now_iso(self.clock()), "failed": failed}
        self.write_status()

    def save_memory(self) -> None:
        try:
            state.save_memory(self.cfg.memory_file, self.brain.memory)
        except OSError:
            self.error = "memory_write_failed"

    def write_status(self) -> None:
        data = state.status(now=self.clock(), version=VERSION, enabled=self.cfg.enabled, users=len(self.users), kenh=self.kenh,
                            counters=self.counters, error=self.error, tool_check=self.tool_check)
        try:
            state.write_status(self.cfg.status_file, data)
        except OSError:
            print("zalo-bot: không ghi được status.json", file=sys.stderr)

    async def handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        now = self.clock()
        if self.writer is not None:
            self.counters.add("kenh_replaced", now)
            self.writer.close()
        self.writer = writer
        self.kenh.attach(now)
        anh_luu.attach(self, now)   # lệnh tải ảnh gửi qua kết nối cũ: gửi lại
        try:
            while True:
                try:
                    line = await reader.readline()
                except (ValueError, asyncio.LimitOverrunError):
                    self.counters.add("bad_line", self.clock())   # dòng quá dài: đóng kết nối, kênh tự nối lại
                    break
                if not line:
                    break
                for command in self.on_line(line):
                    writer.write(command)
                await writer.drain()
        except (ConnectionError, OSError):
            pass
        finally:
            if self.writer is writer:
                self.writer = None
                self.kenh.detach(self.clock())
            writer.close()
            with contextlib.suppress(ConnectionError, OSError):
                await writer.wait_closed()

    def tick(self) -> None:
        """Việc mỗi phút: nhịp tim, dọn nhật ký mỗi ngày, phát hiện bản phát hành mới."""
        now = self.clock()
        self.write_status()
        with contextlib.suppress(OSError):
            anh_luu.tick(self, now)   # ảnh kênh chưa trả sau 60 giây: coi là tải lỗi; gửi tiếp hàng chờ
        if now - self._pruned_at >= PRUNE_EVERY:
            self._pruned_at = now
            self.brain.memory.prune(now)
            self.save_memory()
            with contextlib.suppress(OSError):
                self.logbook.prune(now)
            with contextlib.suppress(OSError):
                self.photos.prune(now)   # ảnh quá 90 ngày
        if os.path.realpath(self.cfg.release_link) != self.release:
            print("zalo-bot: bản phát hành đổi, thoát để systemd chạy lại", file=sys.stderr)
            self.stop.set()
        clock = dt.datetime.fromtimestamp(now, state.VN)
        if clock.date().isoformat() != self._tool_check_day and (clock.hour, clock.minute) >= TOOL_CHECK_AT and self._admin():
            try:
                asyncio.get_running_loop()
            except RuntimeError:
                return            # gọi ngoài vòng sự kiện (test): bỏ lượt tự kiểm
            self._tool_check_day = clock.date().isoformat()
            self._spawn(self.check_tools())

    async def heartbeat(self) -> None:
        while not self.stop.is_set():
            self.tick()
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(self.stop.wait(), HEARTBEAT)


def _clear_socket(path: os.PathLike) -> None:
    """Socket cũ của lượt chạy trước còn sót thì xóa; file khác cùng tên thì không đụng (lỗi cấu hình)."""
    try:
        mode = os.lstat(path).st_mode
    except FileNotFoundError:
        return
    if not stat.S_ISSOCK(mode):
        raise config.ConfigError("socket_path_not_socket")
    os.unlink(path)


def make_answerer(cfg: config.Config) -> model.Answerer | None:
    """Có model trong cấu hình thì dựng vòng gọi model (cần venv có SDK và ANTHROPIC_API_KEY), không thì trả câu cố định."""
    if not cfg.model:
        return None
    try:
        client = model.make_client()
    except ImportError:
        raise config.ConfigError("sdk_missing") from None
    return model.Answerer(client, model=cfg.model, effort=cfg.effort, budget=Budget(cfg.state_dir / "budget.json", cfg.cap_usd),
                          api=WebApi(cfg.api_base), link_base=cfg.link_base, docs_root=cfg.docs_root,
                          notes=loi_dan.Store(cfg.state_dir / loi_dan.FILE_NAME).text)   # đọc mỗi câu (HOI-LOI-DAN-01)


def make_hermes(cfg: config.Config, answerer: model.Answerer | None) -> hermes.HermesAnswerer | None:
    """Hermes web (HERMES-WEB-01) khi có URL và khóa. Cần bộ trả lời cũ: dùng chung hạn mức ngày và làm dự phòng khi Hermes tắt."""
    if not cfg.hermes_url or answerer is None:
        return None
    return hermes.HermesAnswerer(cfg.hermes_url, cfg.hermes_key, sessions=hermes_tools.Sessions(), budget=answerer.budget,
                                 api=WebApi(cfg.api_base), model_name=answerer.model, link_base=cfg.link_base,
                                 docs_root=cfg.docs_root, fallback=answerer, notes=answerer.notes)


async def _serve_hermes(service: Service, path: os.PathLike | None) -> hermes_tools.ToolSocket | None:
    """Socket công cụ sổ cho container hermes-web, chỉ khi có Hermes web và thư mục socket đã cài theo runbook."""
    if service.hermes is None or path is None:
        return None
    if not os.path.isdir(os.path.dirname(path)):
        print("zalo-bot: chưa có thư mục socket công cụ Hermes web, Hermes web không tra được sổ", file=sys.stderr)
        return None
    _clear_socket(path)
    return await hermes_tools.ToolSocket(service.hermes.sessions).start(str(path))


async def _serve_web(service: Service, path: os.PathLike | None) -> asyncio.AbstractServer | None:
    """Socket kênh web (HOI-WEB-01), chỉ khi thư mục của nó đã được cài theo runbook (nhóm của API, setgid)."""
    if path is None:
        return None
    if not os.path.isdir(os.path.dirname(path)):
        print("zalo-bot: chưa có thư mục socket kênh web, không mở ô chat trên web", file=sys.stderr)
        return None
    _clear_socket(path)
    server = await asyncio.start_unix_server(service.web.handle, path=str(path), limit=web.MAX_LINE + 1)   # dòng có ảnh kèm dài
    os.chmod(path, 0o660)
    return server


async def serve(cfg: config.Config, users: dict[str, config.User], *, ready: Callable[[Service], None] | None = None,
                answerer: model.Answerer | None = None, web_users: dict[str, config.User] | None = None,
                hermes_answerer: hermes.HermesAnswerer | None = None, hermes_logins: frozenset[str] = frozenset(),
                doc: doc_anh.DocAnh | None = None, groups: dict[str, config.User] | None = None,
                loc: loc_nhom.LocNhom | loc_gemini.LocGemini | None = None) -> int:
    """Chạy tới khi nhận SIGTERM/SIGINT hoặc bản phát hành đổi. `ready` (cho test) nhận `Service` khi socket đã nghe."""
    service = Service(cfg, users, state.load_memory(cfg.memory_file), answerer=answerer, web_users=web_users,
                      hermes_answerer=hermes_answerer, hermes_logins=hermes_logins, doc=doc, groups=groups, loc=loc)
    _clear_socket(cfg.socket)
    server = await asyncio.start_unix_server(service.handle, path=str(cfg.socket), limit=protocol.MAX_IMAGE_LINE + 1)   # dòng ảnh dài
    os.chmod(cfg.socket, 0o660)
    web_server = await _serve_web(service, cfg.web_socket)
    hermes_server = await _serve_hermes(service, cfg.hermes_socket)
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, service.stop.set)
    beat = asyncio.create_task(service.heartbeat())
    if ready is not None:
        ready(service)
    await service.stop.wait()
    for task in list(service._tasks):
        task.cancel()
    server.close()
    if web_server is not None:
        web_server.close()
    if service.writer is not None:
        service.writer.close()
    await server.wait_closed()
    if web_server is not None:
        await web_server.wait_closed()
        with contextlib.suppress(FileNotFoundError):
            os.unlink(cfg.web_socket)
    if hermes_server is not None:
        await hermes_server.close()
        with contextlib.suppress(FileNotFoundError):
            os.unlink(cfg.hermes_socket)
    await beat
    with contextlib.suppress(FileNotFoundError):
        os.unlink(cfg.socket)
    service.kenh.detach(service.clock())
    service.save_memory()
    service.write_status()
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Bộ não bot Zalo hỏi đáp công nợ (ZALO-BOT-01).")
    parser.add_argument("--check", action="store_true", help="chỉ kiểm cấu hình, không chạy")
    args = parser.parse_args(argv)
    try:
        cfg = config.from_env()
        users = config.load_users(cfg.users_file)
        web_users = config.load_web_users(cfg.users_file)
        hermes_logins = config.load_hermes_logins(cfg.users_file)
        groups = config.load_groups(cfg.users_file)
    except config.ConfigError as error:
        print(f"zalo-bot: cấu hình sai ({error})", file=sys.stderr)
        return 2
    if args.check:
        brain_mode = f"model {cfg.model}, mức {cfg.effort}, trần {cfg.cap_usd} USD/ngày" if cfg.model else "câu cố định"
        named = len(web_users) - (config.EVERYONE in web_users)
        askers = f"mọi login web cho vào ({named} login có dòng riêng)" if config.EVERYONE in web_users else f"{named} login"
        hermes_mode = ("tắt" if not cfg.hermes_url else "mọi người hỏi web" if config.EVERYONE in hermes_logins
                       else f"{len(hermes_logins)} login")
        filter_mode = "tắt" if not cfg.model else f"{loc_gemini.MODEL}, dự phòng Haiku" if cfg.gemini_key else "Haiku"
        print(f"zalo-bot: {len(users)} người trong danh sách, {len(groups)} nhóm Zalo, {askers} hỏi trên web; "
              f"trả lời {'bật' if cfg.enabled else 'tắt'}; {brain_mode}; Hermes web: {hermes_mode}; "
              f"lọc tin nhóm: {filter_mode}")
        return 0
    if os.name != "posix":
        print("zalo-bot: chỉ chạy trên Linux (socket Unix)", file=sys.stderr)
        return 2
    try:
        answerer = make_answerer(cfg)
        # Đọc ảnh gửi kèm (HOI-MAN-01 mục 9) dùng chung khóa và hạn mức ngày với bộ trả lời cũ: một lượt Sonnet mỗi ảnh.
        doc = doc_anh.DocAnh(answerer.client, answerer.budget) if answerer is not None else None
        loc = loc_gemini.make(cfg.gemini_key, answerer.client, answerer.budget) if answerer is not None else None   # lọc tin nhóm
        return asyncio.run(serve(cfg, users, answerer=answerer, web_users=web_users,
                                 hermes_answerer=make_hermes(cfg, answerer), hermes_logins=hermes_logins, doc=doc,
                                 groups=groups, loc=loc))
    except config.ConfigError as error:
        print(f"zalo-bot: cấu hình sai ({error})", file=sys.stderr)
        return 2
