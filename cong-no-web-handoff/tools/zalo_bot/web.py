"""Kênh web của bộ não (HOI-WEB-01, specs/hoi-web.md): API web hỏi thay người đang mở web, qua một socket riêng.

Mỗi yêu cầu một kết nối, mỗi chiều một dòng JSON:

    API → bộ não  {"v":1,"type":"web_ping","login":"…"}
    bộ não → API  {"v":1,"type":"web_pong","bat":true}
    API → bộ não  {"v":1,"type":"web_ask","ref":"<16 hex>","login":"…","text":"…"[,"buoc":true]}
    bộ não → API  {"v":1,"type":"web_step","ref":"…","tool":"<tên công cụ>"}   (0..n dòng, chỉ khi có "buoc": true)
    bộ não → API  {"v":1,"type":"web_step","ref":"…","tool":"nghi","chu":"…"}   (phần nghĩ, xen giữa các bước)
    bộ não → API  {"v":1,"type":"web_answer","ref":"…","outcome":"…","text":"…","notes":["…"],"link":"/…"|null[,"man":{…}]}
    API → bộ não  {"v":1,"type":"web_flag","ref":"<16 hex>","login":"…"}
    bộ não → API  {"v":1,"type":"web_flagged","ref":"…","ok":true|false[,"loi":"khong_co"]}

`man` (HOI-MAN-01 mục 4) chỉ có khi câu `answered` kèm một màn của công cụ `dung_man` (khuôn ở `man.py`); kênh web luôn có công cụ
này, kênh Zalo không.

`web_step` (6/12/2026): mỗi lần vòng model gọi một công cụ, bộ não gửi ngay tên công cụ đó để trang hiện dần các bước tra như khung
chat của Claude Code; chỉ tên, không tham số hay kết quả. Tối đa `MAX_STEPS` dòng mỗi câu.

Phần nghĩ (HOI-MAN-01 mục 6): bản tóm tắt chữ nghĩ của model đi trên cùng dòng `web_step`, tên `nghi` cộng `chu` (đã che số ở
`nghi.clean`), đúng chỗ giữa các bước; tối đa `MAX_THINKS` đoạn và `MAX_THINK_CHARS` chữ mỗi câu. API cũ coi đó là một bước
tên lạ, nên đổi bản không hỏng câu nào.

Ghim màn (HOI-MAN-01 mục 5) đi cùng socket: `web_pins`, `web_pin`, `web_unpin`, `web_open` (cũng nhận `buoc`, báo từng lần tra
lại); khuôn và cách làm ở `ghim.py`.

`web_flag` là nút "Báo sai" dưới một câu trả lời (chốt 4/12/2026): bộ não ghi một dòng nhật ký `outcome: "flagged"` cùng `ref` của
lượt trả lời để xem lại, đếm `web_flagged`. Bộ não tự kiểm mã đó là câu `answered` của chính login này trong nhật ký, trong
`FLAG_KEEP_SECONDS` (không thì `"loi":"khong_co"`): mã câu trong RAM của API mất khi Deploy hao khởi động lại API, nhật ký thì còn.
Mã đã báo rồi thì trả `ok` mà không ghi dòng thứ hai.

Ai nối được socket là khai được login, nên socket nằm trong thư mục chỉ nhóm của API vào được (runbook); kênh Zalo (mã bên
thứ ba) không ở nhóm đó. Dòng sai khuôn thì đóng kết nối, đếm `web_bad_line`, không trả lời.

Kênh web dùng chung với kênh Zalo: vòng model (`model.Answerer`), hạn mức ngày, ngữ cảnh 10 lượt, tối đa 3 câu chờ mỗi người,
nhật ký và bộ đếm của `brain.Service`. Khóa của một người là `web:<login>`, tách khỏi Zalo id.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import re
import threading
from dataclasses import dataclass

from . import config, core, ghim, man_truoc, model, nghi, protocol, tools
from .protocol import ProtocolError

REF = re.compile(r"^[0-9a-f]{16}$")
MAX_TEXT_IN = 1000          # API web đã chặn câu dài hơn; bộ não kiểm lại
MAX_STEPS = 40              # dòng `web_step` mỗi câu
FLAG_KEEP_SECONDS = 86_400  # câu trả lời còn báo sai được một ngày, như v7_hoi.FLAG_KEEP_SECONDS
MAX_THINKS = 24             # đoạn nghĩ mỗi câu (dòng `web_step` tên `nghi`, ngoài `MAX_STEPS`)
MAX_THINK_CHARS = 6000      # tổng chữ nghĩ mỗi câu
TOOL_NAME = re.compile(r"^[a-z_]{1,40}$")
ASK_KEYS = {"v", "type", "ref", "login", "text"}
READ_SECONDS = 5            # API gửi dòng ngay khi nối; chậm hơn là kết nối lạ
OFF = "Ô hỏi đáp chưa bật cho tài khoản này."


@dataclass(frozen=True)
class Ping:
    login: str


@dataclass(frozen=True)
class Ask:
    ref: str
    login: str
    text: str
    steps: bool = False     # API muốn nhận `web_step` trước câu trả lời


@dataclass(frozen=True)
class Flag:
    ref: str
    login: str


def parse(line: bytes) -> Ping | Ask | Flag | ghim.ListPins | ghim.Pin | ghim.Unpin | ghim.Open:
    """Một dòng từ API → `Ping`, `Ask` hoặc `Flag`. Sai khuôn: `ProtocolError` với mã ngắn, không chứa dữ liệu của dòng."""
    if len(line) > protocol.MAX_LINE:
        raise ProtocolError("line_too_long")
    try:
        data = json.loads(line)
    except (ValueError, UnicodeDecodeError):
        raise ProtocolError("bad_json") from None
    if not isinstance(data, dict) or data.get("v") != protocol.VERSION:
        raise ProtocolError("bad_version")
    login = data.get("login")
    if not isinstance(login, str) or not config.LOGIN.fullmatch(login):
        raise ProtocolError("bad_login")
    kind = data.get("type")
    if kind == "web_ping" and set(data) == {"v", "type", "login"}:
        return Ping(login)
    if kind == "web_ask" and set(data) in (ASK_KEYS, ASK_KEYS | {"buoc"}):
        ref, text, steps = data["ref"], data["text"], data.get("buoc", False)
        if not isinstance(ref, str) or not REF.fullmatch(ref):
            raise ProtocolError("bad_ref")
        if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT_IN:
            raise ProtocolError("bad_text")
        if not isinstance(steps, bool):
            raise ProtocolError("bad_steps")
        return Ask(ref, login, text.strip(), steps)
    if kind == "web_flag" and set(data) == {"v", "type", "ref", "login"}:
        if not isinstance(data["ref"], str) or not REF.fullmatch(data["ref"]):
            raise ProtocolError("bad_ref")
        return Flag(data["ref"], login)
    pinning = ghim.parse(kind, data, login)
    if pinning is not None:
        return pinning
    raise ProtocolError("bad_type")


def _line(payload: dict) -> bytes:
    return (json.dumps({"v": protocol.VERSION, **payload}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def pong(on: bool) -> bytes:
    return _line({"type": "web_pong", "bat": on})


def flagged(ref: str, ok: bool, loi: str | None = None) -> bytes:
    return _line({"type": "web_flagged", "ref": ref, "ok": ok, **({"loi": loi} if loi else {})})


def step(ref: str, tool: str, chu: str | None = None) -> bytes:
    return _line({"type": "web_step", "ref": ref, "tool": tool, **({"chu": chu} if chu is not None else {})})


class StepWriter:
    """Báo bước cho vòng model: gọi `note(tool)` từ luồng của vòng model, dòng `web_step` ghi ra kết nối trên vòng sự kiện, tối đa
    `MAX_STEPS`, bỏ tên lạ. `flush()` (trên vòng sự kiện) ghi nốt các bước chưa ghi: gọi ngay trước dòng trả lời, để bước luôn đi
    trước câu trả lời dù lịch của vòng sự kiện chạy việc nào trước (API ngừng đọc ở dòng trả lời). Mỗi bước ghi đúng một lần, theo thứ
    tự. Kết nối đã đóng hay vòng sự kiện đã dừng thì im lặng: bước tra chỉ để xem, không được làm hỏng câu trả lời. `think(chu)`
    như `note` cho phần nghĩ: che số, cắt đoạn (`nghi.clean`), xếp cùng hàng với các bước nên giữ đúng thứ tự."""

    def __init__(self, ref: str, writer: asyncio.StreamWriter):
        self.ref, self.writer = ref, writer
        self.loop = asyncio.get_running_loop()
        self.lock = threading.Lock()
        self.lines: list[bytes] = []
        self.sent = 0
        self.steps = 0
        self.thinks = 0
        self.think_chars = 0

    def note(self, tool: str) -> None:
        with self.lock:
            if (self.steps >= MAX_STEPS or not isinstance(tool, str) or not TOOL_NAME.fullmatch(tool)
                    or tool == nghi.TOOL):
                return
            self.steps += 1
            self.lines.append(step(self.ref, tool))
        self._wake()

    def think(self, text: str) -> None:
        chu = nghi.clean(text)
        with self.lock:
            if not chu or self.thinks >= MAX_THINKS or self.think_chars + len(chu) > MAX_THINK_CHARS:
                return
            self.thinks += 1
            self.think_chars += len(chu)
            self.lines.append(step(self.ref, nghi.TOOL, chu))
        self._wake()

    def _wake(self) -> None:
        with contextlib.suppress(RuntimeError):
            self.loop.call_soon_threadsafe(self.flush)

    def flush(self) -> None:
        with self.lock:
            fresh, self.sent = self.lines[self.sent:], len(self.lines)
        with contextlib.suppress(RuntimeError, OSError):
            for line in fresh:
                self.writer.write(line)


def reply(ref: str, outcome: str, text: str, notes: list[str] | tuple = (), link: str | None = None, screen: dict | None = None) -> bytes:
    payload = {"type": "web_answer", "ref": ref, "outcome": outcome, "text": text, "notes": list(notes), "link": link}
    return _line({**payload, "man": screen} if screen else payload)


def split(answer: model.Answer) -> tuple[str, list[str], str | None]:
    """Chữ trả lời, các dòng chân (sổ, nguồn, lưu ý) và đường "Mở" trong web. Đường không bắt đầu bằng một "/" thì bỏ."""
    if answer.outcome != "answered":
        return answer.text, [], None
    notes: list[str] = []
    link: str | None = None
    for raw in answer.footer.splitlines():
        row = raw.strip()
        if row.startswith("Mở:"):
            path = row.removeprefix("Mở:").strip()
            if link is None and path.startswith("/") and not path.startswith("//"):
                link = path
        elif row:
            notes.append(row)
    return answer.body or answer.text, notes, link


class WebChannel:
    """Xử lý socket kênh web. `service` là `brain.Service`; `users` là người hỏi web theo login (`config.load_web_users`)."""

    def __init__(self, service, users: dict[str, config.User]):
        self.service = service
        self.users = users

    def user(self, login: str) -> config.User | None:
        """Người được hỏi: bộ não bật, có model và login trong danh sách hỏi web (dòng riêng hoặc dòng `"*"`)."""
        service = self.service
        if not service.cfg.enabled or service.answerer is None:
            return None
        return config.web_asker(self.users, login)

    async def handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        service = self.service
        try:
            try:
                line = await asyncio.wait_for(reader.readline(), READ_SECONDS)
                event = parse(line)
            except (ProtocolError, ValueError, asyncio.LimitOverrunError, TimeoutError):
                service.counters.add("web_bad_line", service.clock())
                return
            if isinstance(event, Ping):
                writer.write(pong(self.user(event.login) is not None))
            elif isinstance(event, Flag):
                writer.write(self.flag(event))
            elif isinstance(event, ghim.EVENTS):
                writer.write(await ghim.handle(self, event, writer))
            else:
                writer.write(await self.ask(event, writer))
            await writer.drain()
        except (ConnectionError, OSError):
            service.counters.add("web_reply_lost", service.clock())
        finally:
            writer.close()
            with contextlib.suppress(ConnectionError, OSError):
                await writer.wait_closed()

    def flag(self, event: Flag) -> bytes:
        """Nút "Báo sai": một dòng nhật ký trỏ về lượt trả lời bằng `ref`, để người xem lại. Login ngoài danh sách hỏi thì không ghi.
        Chỉ câu `answered` của chính login này trong một ngày, đọc ở nhật ký nên qua được lần khởi động lại. Không cần cờ trả lời
        hay model: báo sai một câu đã trả lời trước khi bot tắt vẫn có ích."""
        service = self.service
        now = service.clock()
        user = config.web_asker(self.users, event.login)
        if user is None:
            service.counters.add("web_off", now)
            return flagged(event.ref, False)
        try:
            seen = service.logbook.outcomes("web", user.login, event.ref, now - FLAG_KEEP_SECONDS, now)
        except OSError:
            return flagged(event.ref, False)   # đọc nhật ký không được: API báo "chưa báo được", bấm lại sau
        if "answered" not in seen:
            return flagged(event.ref, False, "khong_co")
        if "flagged" in seen:
            return flagged(event.ref, True)
        service.counters.add("web_flagged", now)
        return flagged(event.ref, service.write_log({"kenh": "web", "login": user.login, "ref": event.ref, "outcome": "flagged"}, now))

    async def ask(self, event: Ask, writer: asyncio.StreamWriter | None = None) -> bytes:
        service = self.service
        asked_at = service.clock()
        user = self.user(event.login)
        if user is None:
            service.counters.add("web_off", asked_at)
            return reply(event.ref, "off", OFF)
        key = f"web:{user.login}"
        if service._pending.get(key, 0) >= core.MAX_PENDING:
            service.counters.add("web_busy", asked_at)
            service.write_log({"kenh": "web", "login": user.login, "ref": event.ref, "outcome": "busy"}, asked_at)
            return reply(event.ref, "busy", core.BUSY_REPLY)
        service._pending[key] = service._pending.get(key, 0) + 1
        try:
            async with service._locks.setdefault(key, asyncio.Lock()):
                return await self._answer(user, key, event, asked_at, writer)
        finally:
            service._pending[key] = max(service._pending.get(key, 1) - 1, 0)

    async def _answer(self, user: config.User, key: str, event: Ask, asked_at: float,
                      writer: asyncio.StreamWriter | None = None) -> bytes:
        service = self.service
        started = service.clock()
        base = {"kenh": "web", "login": user.login, "ref": event.ref}
        if started - asked_at > core.STALE_SECONDS:
            # Câu chờ sau câu khác quá 10 phút: không trả lời số cũ, nhờ hỏi lại (như kênh Zalo, F9).
            service.counters.add("web_late_queued", started)
            service.write_log({**base, "outcome": "late_queued"}, started)
            return reply(event.ref, "late_queued", core.LATE)
        if tools.fold(event.text).strip(" .!?") in core.RESET_WORDS:
            service._history.pop(key, None)
            service._previous.pop(key, None)
            service.counters.add("web_reset", started)
            service.write_log({**base, "outcome": "reset"}, started)
            return reply(event.ref, "reset", core.RESET_REPLY)
        history = service.recent(key, started)
        # Câu hỏi tiếp sửa màn: kết quả tra của câu trả lời trước (còn hạn) mở lại ở t1…tK (HOI-MAN-01 mục 4, man_truoc).
        previous = man_truoc.usable(service._previous.get(key), started) if history else None
        answerer = service.web_answerer(user.login)   # Hermes web cho login trong `hermes_web` (HERMES-WEB-01)
        # Chỉ truyền `progress`, `think` khi API xin bước: bộ trả lời không có các tham số đó (bản giả) vẫn chạy như trước.
        progress = StepWriter(event.ref, writer) if event.steps and writer is not None else None
        steps = {"progress": progress.note, "think": progress.think} if progress is not None else {}
        try:
            result = await asyncio.to_thread(answerer.answer, user, event.text, history, link_base="", screens=True,
                                             previous=previous, **steps)
        except Exception:  # noqa: BLE001 (lỗi bất ngờ trong vòng model: trả câu cố định, bộ não vẫn chạy)
            result = model.Answer(model.FAILED, "error", problems=["unexpected"])
        if progress is not None:
            progress.flush()   # bước nào chưa ghi thì ghi ngay, trước dòng trả lời mà handle() sắp ghi
        now = service.clock()
        service.counters.add(f"web_{result.outcome}", now)
        if answerer is not service.answerer:
            service.counters.add("web_hermes" if result.engine == "hermes" else "web_hermes_down", now)
        if result.outcome == "answered" and result.body:
            service._history.setdefault(key, []).append((now, event.text, result.body))
            kept = man_truoc.keep(result.results, result.screen_args, result.reused, previous, now, result.recipe)
            if kept is not None:
                service._previous[key] = kept
            service.pins.remember(user.login, event.ref, ghim.recipe_of(result))   # nút Ghim của màn này
        service.write_log({**base, "outcome": result.outcome, "bo": result.engine, "question": event.text, "tools": result.tools,
                           "problems": result.problems, "model": service.cfg.model, "cost_nano_usd": result.cost_nano_usd,
                           "steps": result.steps, "latency_ms": int((now - started) * 1000), "context_turns": len(history),
                           "man": (result.man or {}).get("loai"), "ket_qua_truoc": result.reused,
                           "tra_truoc": result.prefetched}, now)
        text, notes, link = split(result)
        return reply(event.ref, result.outcome, text, notes, link, result.man if result.outcome == "answered" else None)
