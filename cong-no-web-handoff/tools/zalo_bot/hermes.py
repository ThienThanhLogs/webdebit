"""Bộ trả lời Hermes web (HERMES-WEB-01, specs/hermes-web.md): câu hỏi trên web của login trong `hermes_web` do Hermes thứ hai soạn.

Cùng khuôn với `model.Answerer.answer`, nên kênh web chỉ chọn bộ trả lời. Hermes (container `hermes-web` trên hao) chỉ suy nghĩ và
gọi công cụ; các cổng vẫn ở đây:

- vai trò dò trên web mỗi câu, công cụ chạy theo mã phiên mang login người hỏi (`hermes_tools.Sessions`);
- lời dặn là của bot (`model.SYSTEM`) cộng phần Hermes, không đổi giữa các câu để Hermes nhớ đệm; mã phiên nằm ở lượt người dùng;
- bản nháp qua bộ kiểm số của bot (`model.check_draft`), sai thì trả lại Hermes một lần trong cùng phiên Hermes (header
  `X-Hermes-Session-Id`, Hermes nạp lại kết quả công cụ đã có), dòng Sổ/Nguồn/Mở do bộ não thêm (`model.footer`);
- tiền tính vào cùng `Budget` của bot (10 USD/ngày chung): đọc token cộng dồn của phiên Hermes sau mỗi lượt, cộng phần tăng, nhớ
  đệm tính theo giá 1 giờ (cao hơn) cho chắc;
- Hermes không nối được thì câu đó do bộ trả lời cũ trả lời (`fallback`).
- Gọi theo luồng (`"stream": true`, `hermes_luong`): kênh web thấy phần nghĩ trong lúc Hermes tra (HOI-MAN-01 mục 6).
"""

from __future__ import annotations

import dataclasses
import errno
import http.client
import json
import re
import threading
import time
import urllib.error
import urllib.request
from collections.abc import Callable, Iterator
from typing import Any
from urllib.parse import quote

from . import (
    cau_de,
    hermes_luong,
    ke_ds,
    loi_dan,
    man_truoc,
    model,
    nguon_dan,
    tools,
    tra_truoc,
    verify,
)
from .budget import Budget
from .config import User
from .hermes_tools import Sessions
from .webapi import WebApi

NOTE = """
Riêng Hermes web của webdebit:
- Công cụ sổ là các công cụ của máy chủ MCP `so`. Mọi công cụ đó cần tham số `phien` bằng mã ở dòng "Mã phiên" đầu câu hỏi mới
  nhất. Công cụ báo `phien_sai` thì gọi lại với đúng mã đó.
- Làm theo các kỹ năng của webdebit ở phần "Kỹ năng của webdebit" trong lời dặn của bạn.
- Bạn không có công cụ nào khác: không lệnh máy, không file, không web, không trí nhớ.
- Dòng "Vai trò người hỏi" cho biết người hỏi là quản lý hay người dùng, để chọn lời và câu gợi ý.
- Công cụ báo `khong_co_cong_cu_nay` nghĩa là người hỏi không có quyền xem phần đó trên web: nói rõ như vậy.
"""
SYSTEM = model.SYSTEM + NOTE
DOWN_ERRNO = {errno.ECONNREFUSED, errno.EHOSTUNREACH, errno.ENETUNREACH}
DOWN_HTTP = {502, 503}
SESSION_ID = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")
ROLE_WORDS = {"admin": "quản lý", "user": "người dùng"}
TOKENS = ("input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens")
# Kênh Zalo: Hermes web luôn có công cụ màn, phiếu nháp, nút mở; trên Zalo không dùng. Phần còn lại chung với bộ cũ (`model.ZALO_LINE`).
TEXT_ONLY_LINE = ("Không dùng dung_man, phieu_thu_nhap, mo_dung_cho; không nhắc \"màn\", \"bảng bên cạnh\" hay nút. "
                  + model.ZALO_LINE)
STATUS_SECONDS = 5
MAX_REPLY = 1 << 20

Http = Callable[..., tuple[dict, dict]]


class HermesDown(OSError):
    """Không tới được Hermes web (container tắt, API chưa nghe): dùng bộ trả lời cũ."""


def http_json(method: str, url: str, key: str, body: dict | None = None, *, timeout: float,
              headers: dict[str, str] | None = None, think: Callable[[str], None] | None = None) -> tuple[dict, dict]:
    """Một yêu cầu JSON tới Hermes → (thân, header chữ thường). Không tới được: `HermesDown`; quá giờ: `TimeoutError`.

    `body` có `"stream": true`: đọc luồng SSE (`hermes_luong.read`, cả luồng trong `timeout`), chữ nghĩ gửi `think`, thân trả về
    cùng khuôn như không theo luồng. Luồng xong mà không có chữ nháp và `finish_reason` khác `stop` thì `HermesDown`, như Hermes trả
    502 khi không theo luồng; luồng đứt giữa chừng thì `hermes_luong.StreamCut`."""
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    streaming = isinstance(body, dict) and body.get("stream") is True
    request = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": f"Bearer {key}", "Content-Type": "application/json",
        **({"Accept": "text/event-stream"} if streaming else {}), **(headers or {})})
    deadline = time.monotonic() + timeout
    streamed: dict | None = None
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            got = {name.lower(): value for name, value in response.headers.items()}
            if streaming and got.get("content-type", "").startswith("text/event-stream"):
                try:
                    streamed = hermes_luong.read(_lines(response, deadline), think, deadline)
                except http.client.HTTPException as error:   # đứt giữa một mẩu (IncompleteRead)
                    raise hermes_luong.StreamCut(type(error).__name__) from None
            else:
                raw = response.read(MAX_REPLY + 1)
    except urllib.error.HTTPError as error:
        if error.code in DOWN_HTTP:
            raise HermesDown(f"http_{error.code}") from None
        raise
    except urllib.error.URLError as error:
        reason = error.reason
        if isinstance(reason, TimeoutError):
            raise TimeoutError("hermes") from None
        if isinstance(reason, OSError) and reason.errno in DOWN_ERRNO:
            raise HermesDown(type(reason).__name__) from None
        raise
    if streamed is not None:
        if not _draft(streamed) and streamed["choices"][0]["finish_reason"] not in (None, "stop"):
            raise HermesDown("agent_incomplete")
        return streamed, got
    if len(raw) > MAX_REPLY:
        raise ValueError("reply too large")
    reply = json.loads(raw)
    if not isinstance(reply, dict):
        raise ValueError("reply shape")
    reasoning = _message(reply).get("reasoning_content")
    if streaming and think is not None and isinstance(reasoning, str) and reasoning.strip():
        think(reasoning)   # Hermes trả JSON dù xin luồng: phần nghĩ về một lần ở cuối
    return reply, got


def _lines(response, deadline: float) -> Iterator[bytes]:
    """Dòng của luồng SSE; mỗi lần đọc chờ không quá phần còn lại tới `deadline`. Thời hạn của `urlopen` tính cho từng lần đọc: 12/12/2026
    Hermes đứng giữa luồng, dòng giữ kết nối thôi đến, câu chờ 140 giây dù hạn là 90."""
    sock = getattr(getattr(getattr(response, "fp", None), "raw", None), "_sock", None)   # http.client: fp = sock.makefile("rb")
    while True:
        if sock is not None:
            sock.settimeout(max(deadline - time.monotonic(), 0.05))
        line = response.readline()
        if not line:
            return
        yield line


def _message(reply: dict) -> dict:
    choices = reply.get("choices")
    message = choices[0].get("message") if isinstance(choices, list) and choices and isinstance(choices[0], dict) else None
    return message if isinstance(message, dict) else {}


def _draft(reply: dict) -> str:
    content = _message(reply).get("content")
    return content if isinstance(content, str) else ""


WATCH_SECONDS = 0.25        # nhịp xem phiên có công cụ mới (bước tra hiện dần trên web)


class StepWatch:
    """Báo tên công cụ Hermes vừa gọi cho kênh web (bước tra hiện dần). Hermes trả lời một lần ở cuối, công cụ đi qua MCP vào phiên
    (`Sessions.call` ghi `session.tools` trước khi chạy), nên một luồng nhỏ xem danh sách đó. Đọc không giữ khóa của phiên: khóa
    bị giữ suốt lúc công cụ chạy, giữ thì bước chỉ hiện khi công cụ đã xong."""

    def __init__(self, sessions: Sessions, ticket: str, progress: Callable[[str], None], sent: int = 0):
        self.sessions, self.ticket, self.progress = sessions, ticket, progress
        self.sent = sent   # bước kênh đã tự báo (ảnh kèm đọc trước): không báo lại
        self.done = threading.Event()
        self.thread = threading.Thread(target=self._loop, name="hermes-buoc", daemon=True)
        self.thread.start()

    def _flush(self) -> None:
        held = self.sessions.get(self.ticket)
        names = list(held.tools) if held is not None else []
        for name in names[self.sent:]:
            self.progress(name)
        self.sent = max(self.sent, len(names))

    def _loop(self) -> None:
        while not self.done.wait(WATCH_SECONDS):
            self._flush()

    def stop(self) -> None:
        """Dừng luồng rồi báo nốt các công cụ chưa báo (phiên còn mở). Gọi trước khi đóng phiên."""
        if self.done.is_set():
            return
        self.done.set()
        self.thread.join(1)
        if not self.thread.is_alive():
            self._flush()


# Số câu Hermes chạy cùng lúc; câu quá số này do bộ cũ trả lời ngay. Đo 11/12/2026 qua dòng chấm của bộ não: 1 câu 7 giây, 3 câu cùng
# lúc mỗi câu chừng 10 giây, 4 câu chừng 28 giây, 8 câu quá 90 giây cả 8 (Hermes kẹt ở khóa ghi state.db); bộ cũ 8 câu cùng lúc
# trung vị 3,4 giây, bộ câu chấm đúng 64/67 so với Hermes 65/67.
BUSY_MAX = 3
# Câu Hermes quá giờ hay lỗi thì chừng này giây sau đó bộ cũ trả lời mọi câu (vấn đề `hermes_nghi`). 12/12/2026 01:03: một luồng model
# đứng 276 giây trong Hermes, mọi câu Hermes khác đứng theo gần 5 phút (khóa ghi `state.db`): 9 câu "tra lâu quá" liền nhau.
REST_SECONDS = 180


class HermesAnswerer:
    def __init__(self, url: str, key: str, *, sessions: Sessions, budget: Budget, api: WebApi, model_name: str,
                 link_base: str = "", clock: Callable[[], float] = time.time, docs_root=None, fallback=None,
                 http: Http = http_json, notes: Callable[[], str] | None = None, effort: str | None = None):
        """`notes`: đọc lời dặn thêm của quản lý mỗi câu (`loi_dan.Store.text`, HOI-LOI-DAN-01); đặt trong lượt người hỏi, không
        vào SYSTEM hay SOUL (nhớ đệm, SOUL sát trần 20 000 ký tự).
        `effort`: mức nghĩ gửi kèm từng câu (`model_options.reasoning_effort` của Hermes v0.23.6); None thì theo `agent.reasoning_effort`
        trong `config.yaml` của container. Hiện chỉ câu chấm đặt (`cham_hai_bo`, `muc_nghi`)."""
        self.url = url.rstrip("/")
        self.key = key
        self.sessions = sessions
        self.budget = budget
        self.api = api
        self.model = model_name
        self.link_base = link_base
        self.clock = clock
        self.docs_root = docs_root
        self.fallback = fallback
        self.http = http
        self.notes = notes
        self.effort = effort
        self.slots = threading.BoundedSemaphore(BUSY_MAX)   # bản sao nông (câu chấm, lời dặn thử) dùng chung giới hạn này
        self.rest = [0.0]   # giờ (`clock`) Hermes được hỏi lại sau một câu quá giờ hay lỗi; bản sao nông dùng chung

    def answer(self, user: User, question: str, history: list[tuple[str, str]] | tuple = (), *,
               link_base: str | None = None, screens: bool = False, previous: man_truoc.Previous | None = None,
               progress: Callable[[str], None] | None = None, think: Callable[[str], None] | None = None,
               extra: list[tra_truoc.Lookup] | tuple = (), who: str | None = None) -> model.Answer:
        """Câu dễ trên Zalo (`cau_de.de`, không màn, không ảnh) thì bộ cũ trả lời (vấn đề `cau_de`); bộ cũ chưa chắc thì hỏi Hermes như
        dưới (`cau_de_chua_chac`, tiền cộng cả hai). Đã có `BUSY_MAX` câu Hermes đang chạy thì bộ cũ trả lời ngay (`hermes_ban`), không
        chờ; trong `REST_SECONDS` sau một câu Hermes quá giờ hay lỗi cũng vậy (`hermes_nghi`). Không có bộ cũ thì vẫn hỏi Hermes. Tham
        số như `_answer`."""
        args: dict[str, Any] = {"link_base": link_base, "screens": screens, "previous": previous, "progress": progress, "think": think,
                                "extra": extra, "who": who}
        if self.fallback is None or screens or extra or not cau_de.de(question):
            return self._pick(user, question, history, args)
        first = self._fall_back(user, question, history, **args)
        if first.outcome != "not_sure":
            first.problems = [*first.problems, "cau_de"]
            return first
        out = self._pick(user, question, history, args)
        out.cost_nano_usd += first.cost_nano_usd
        out.problems = [*out.problems, "cau_de_chua_chac"]
        return out

    def _pick(self, user: User, question: str, history, args: dict[str, Any]) -> model.Answer:
        """Hermes, hay bộ cũ khi Hermes đang bận hoặc đang nghỉ (xem `answer`)."""
        if self.fallback is not None and self.clock() < self.rest[0]:
            out = self._fall_back(user, question, history, **args)
            out.problems = [*out.problems, "hermes_nghi"]
            return out
        if not self.slots.acquire(blocking=False):
            if self.fallback is not None:
                out = self._fall_back(user, question, history, **args)
                out.problems = [*out.problems, "hermes_ban"]
                return out
            return self._answer(user, question, history, **args)
        try:
            out = self._answer(user, question, history, **args)
        finally:
            self.slots.release()
        if out.engine == "hermes" and out.outcome in ("too_slow", "error"):
            self.rest[0] = max(self.rest[0], self.clock() + REST_SECONDS)
        return out

    def _fall_back(self, user: User, question: str, history, *, link_base, screens, previous, progress, think, extra,
                   who) -> model.Answer:
        assert self.fallback is not None
        return self.fallback.answer(user, question, history, link_base=link_base, screens=screens, previous=previous,
                                    progress=progress, think=think, **({"extra": extra} if extra else {}),
                                    **({"who": who} if who else {}))

    def _answer(self, user: User, question: str, history: list[tuple[str, str]] | tuple = (), *,
                link_base: str | None = None, screens: bool = False, previous: man_truoc.Previous | None = None,
                progress: Callable[[str], None] | None = None, think: Callable[[str], None] | None = None,
                extra: list[tra_truoc.Lookup] | tuple = (), who: str | None = None) -> model.Answer:
        """`who`: như `model.Answerer.answer` (nhóm Zalo dùng chung ngữ cảnh).
        `screens`: kênh có ngăn vẽ màn (trang Hỏi đáp). Hermes web luôn có công cụ `dung_man`; không có cờ thì bỏ màn.
        `previous`: kết quả tra và màn của câu trước (`man_truoc`, chỉ khi có `screens`), mở phiên với các kết quả đó.
        `progress`: gọi với tên từng công cụ Hermes gọi, chậm nhất `WATCH_SECONDS` (kênh web hiện dần các bước tra); lần tra sẵn
        (`tra_truoc`, chạy trước khi gửi Hermes) báo ở lượt xem đầu tiên.
        `think`: gọi với từng đoạn chữ nghĩ (bản tóm tắt, chưa che số) Hermes gửi trong luồng.
        `extra`: kết quả kênh đã có trước (ảnh kèm đã đọc, `doc_anh`), vào phiên trước các sổ tra sẵn; kênh đã tự báo bước."""
        started = self.clock()
        history = model.open_turns(history, who)
        asker = dataclasses.replace(user, role=tools.web_role(self.api, user, started))
        base = self.link_base if link_base is None else link_base
        ctx = tools.Context(self.api, asker, now=started, link_base=base, docs_root=self.docs_root)
        out = model.Answer("", "error", engine="hermes")
        if not self.budget.allows(started):
            out.text, out.outcome = model.OVER_BUDGET, "over_budget"
            return out
        previous = previous if screens else None
        changed = model.presentation_answer(question, previous, started)
        if changed is not None:
            changed.engine = "hermes"
            return changed
        seed = list(previous.results) if previous is not None else []
        recipe = list(previous.recipe) if previous is not None else []
        out.reused = len(seed)
        ready = [*extra, *tra_truoc.run(ctx, question, recipe)]
        out.prefetched = len(ready)
        ticket = self.sessions.open(ctx, question, [*seed, *(lookup.result for lookup in ready)],
                                    [*recipe, *((lookup.name, lookup.args) for lookup in ready)], [lookup.name for lookup in ready],
                                    text_only=not screens, history=history, asker=who)
        watch = StepWatch(self.sessions, ticket, progress, sent=len(extra)) if progress is not None else None
        try:
            result = self._run(ticket, question, history, started, out, asker.role, previous, ready, think, screens, who)
            result.man = result.man if screens else None   # màn chỉ đi kèm kênh có ngăn vẽ (trang Hỏi đáp)
            result.viec = result.viec if screens else []   # phiếu nháp cũng vậy (HOI-LAM-01 mục 1)
            result.mo_them = result.mo_them if screens else []   # nút mở đúng chỗ cũng vậy (HOI-LAM-01 mục 4)
            return result
        except HermesDown:
            if self.fallback is None or out.steps > 1:
                out.text, out.outcome, out.problems = model.FAILED, "error", ["hermes_down"]
                return out
            if watch is not None:
                watch.stop()
            self.sessions.close(ticket)
            return self._fall_back(user, question, history, link_base=link_base, screens=screens, previous=previous,
                                   progress=progress, think=think, extra=extra, who=who)
        finally:
            if watch is not None:
                watch.stop()
            held = self.sessions.close(ticket)
            if held is not None:
                out.tools, out.results, out.recipe = list(held.tools), list(held.results), list(held.recipe)

    def _note(self) -> str:
        return loi_dan.block(self.notes()) if self.notes is not None else ""

    def _run(self, ticket: str, question: str, history, started: float, out: model.Answer, role: str,
             previous: man_truoc.Previous | None = None, ready: list[tra_truoc.Lookup] | tuple = (),
             think: Callable[[str], None] | None = None, screens: bool = True, who: str | None = None) -> model.Answer:
        # Vai trò chỉ để Hermes chọn lời (kỹ năng gioi-thieu, viec-quan-ly); công cụ vẫn chặn theo vai trò mang trong phiên.
        first = (f"Mã phiên: {ticket}\nVai trò người hỏi: {ROLE_WORDS.get(role, ROLE_WORDS['user'])}\n"
                 f"{'' if screens else TEXT_ONLY_LINE}\n"
                 f"{model.with_history(question, history, started, previous, ready, note=self._note(), asker=who)}")
        messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": first}]
        session_id: str | None = None
        charged: dict[str, dict[str, int]] = {}
        retried = False
        thinking = {"think": think} if think is not None else {}
        for step in (1, 2):
            out.steps = step
            left = model.DEADLINE - (self.clock() - started)
            if left <= 0:
                out.text, out.outcome = model.TOO_SLOW, "too_slow"
                return out
            if step > 1 and not self.budget.allows(self.clock()):
                out.text, out.outcome = model.OVER_BUDGET, "over_budget"
                return out
            headers = {"X-Hermes-Session-Id": session_id} if session_id else None
            try:
                reply, got = self.http("POST", f"{self.url}/v1/chat/completions", self.key,
                                       {"model": "hermes-agent", "stream": True, "messages": messages,
                                        **({"model_options": {"reasoning_effort": self.effort}} if self.effort else {})},
                                       timeout=max(left, model.MIN_CALL_SECONDS), headers=headers, **thinking)
            except (HermesDown, TimeoutError) as error:
                if isinstance(error, HermesDown):
                    raise
                out.text, out.outcome = model.TOO_SLOW, "too_slow"
                return out
            except (OSError, ValueError) as error:
                out.text, out.outcome, out.problems = model.FAILED, "error", [type(error).__name__]
                return out
            named = got.get("x-hermes-session-id")
            session_id = named if isinstance(named, str) and SESSION_ID.fullmatch(named) else session_id
            out.cost_nano_usd += self._charge(session_id, reply.get("usage"), charged)
            held = self.sessions.get(ticket)
            results = held.results if held is not None else []
            draft = verify.strip_urls(_draft(reply)).strip()
            if held is not None:
                held.man, held.man_args, held.viec, held.mo_them = model.still_open(held.gate, results, held.man, held.man_args, held.viec, held.mo_them)
            draft, listed, unread = ke_ds.expand(held.ctx if held is not None else None, draft, results, held.recipe if held is not None else [],
                                                  question=question, text_only=not screens)
            text, problems = model.check_draft(draft, listed, screen=held is not None and held.man is not None,
                                               gate=held.gate if held is not None else None, recipe=held.recipe if held is not None else ())
            problems = unread + problems
            if not problems or (retried and problems == ["chua_trich_so"]):
                tail = model.footer(listed, draft) if not problems else ""
                out.money = sorted(verify.result_money(listed))   # như `model.Answerer`
                out.text, out.outcome, out.body = "\n\n".join(part for part in (text, tail) if part), "answered", text
                out.footer, out.problems = tail, problems
                out.hoi_so = held.gate.still_asking(results) if held is not None else ""
                out.man, out.screen_args = (held.man, held.man_args) if held is not None else (None, None)
                out.viec = list(held.viec) if held is not None else []
                out.mo_them = (list(held.mo_them) if held is not None else []) or nguon_dan.opens(listed, draft)
                return out
            out.problems = problems
            if retried or not session_id:
                break
            retried = True
            messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": model.retry_note(problems)}]
        out.text, out.outcome = model.NOT_SURE, "not_sure"
        return out

    def _charge(self, session_id: str | None, usage: object, charged: dict[str, dict[str, int]]) -> int:
        """Tiền của lượt vừa rồi vào hạn mức chung. Token lấy từ phiên Hermes (cộng dồn) trừ phần đã tính; không đọc được thì tính
        cả `prompt_tokens` theo giá đầu vào (cao nhất)."""
        totals: dict[str, int] | None = None
        if session_id:
            try:
                reply, _ = self.http("GET", f"{self.url}/api/sessions/{quote(session_id, safe='')}", self.key, timeout=STATUS_SECONDS)
                row = reply.get("session")
                if isinstance(row, dict):
                    totals = {key: row.get(key) if isinstance(row.get(key), int) and row.get(key) > 0 else 0 for key in TOKENS}
            except (OSError, ValueError):
                totals = None
        if totals is None:
            usage = usage if isinstance(usage, dict) else {}
            spent = {"input_tokens": usage.get("prompt_tokens"), "output_tokens": usage.get("completion_tokens")}
        else:
            seen = charged.setdefault(session_id or "", {})
            delta = {key: max(totals[key] - seen.get(key, 0), 0) for key in TOKENS}
            seen.update(totals)
            spent = {"input_tokens": delta["input_tokens"], "output_tokens": delta["output_tokens"],
                     "cache_read_input_tokens": delta["cache_read_tokens"],
                     "cache_creation_input_tokens": delta["cache_write_tokens"],
                     "cache_creation": {"ephemeral_1h_input_tokens": delta["cache_write_tokens"]}}
        return self.budget.add(self.model, spent, self.clock())
