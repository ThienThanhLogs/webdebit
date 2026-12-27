"""Công cụ sổ cho Hermes web (HERMES-WEB-01, specs/hermes-web.md): công cụ của bot chạy trong bộ não, theo mã phiên của từng câu.

Hermes web là một tiến trình phục vụ mọi người hỏi, nên công cụ không thể mang một login cố định như Hermes Telegram
(`v7_hermes_so.py`). Thay vào đó, mỗi câu hỏi bộ não mở một phiên (`Sessions.open`) mang login và vai trò của người hỏi câu đó, đưa
mã phiên vào lượt người dùng gửi Hermes, và mọi công cụ đòi tham số `phien`. Mã sai, cũ hay đã đóng thì công cụ báo `phien_sai`,
không tra gì. Hermes không khai được login: nó chỉ chọn công cụ và tham số.

Mỗi lần gọi đi qua đúng đường của vòng model của bot (`model.run_tool`: trần 8 lần, `tinh` chỉ với số đã có, `BookGate`, công cụ
quản lý chỉ cho vai trò admin). Kết quả có mã `tN` và được giữ trong phiên để bộ kiểm số của bộ não dùng khi Hermes viết xong.

Container nối tới đây qua socket `/run/v7-hermes-web/so.sock` (cầu nối `scripts/hermes-hao/so_bridge.py`), mỗi dòng một thông điệp
JSON-RPC của MCP (`v7_office_mcp.handle`). Không log tham số hay kết quả.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import os
import re
import secrets
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import v7_office_mcp

from . import calc, man, man_co_san, mo_cho, model, phieu_nhap, tools
from .cong_chon_so import CLOSED

SERVER = {"name": "webdebit-so-web", "version": "1"}
TICKET = re.compile(r"^[0-9a-f]{16}$")
TTL = 120                  # phiên tự hết sau 2 phút, kể cả khi bộ não quên đóng (câu chỉ được 90 giây)
MAX_OPEN = 64              # trần RAM; mỗi người tối đa 3 câu chờ và hỏi từng câu một
MAX_LINE = 1 << 20
CLOSE_SECONDS = 2
PHIEN = {"type": "string", "description": "Mã phiên ở dòng \"Mã phiên\" đầu câu hỏi đang trả lời (16 ký tự)."}
WRONG = {"loi": "phien_sai", "goi_y": "dùng đúng mã phiên ở đầu câu hỏi mới nhất"}


@dataclass
class Session:
    ctx: tools.Context
    gate: model.BookGate
    expires: float
    results: list[dict] = field(default_factory=list)
    tools: list[str] = field(default_factory=list)
    calls: int = 0
    man: dict | None = None        # màn của `dung_man` (HOI-MAN-01 mục 4): màn sau thay màn trước
    man_args: dict | None = None   # tham số đã dựng `man`: câu sau sửa màn từ đây (man_truoc)
    recipe: list[tuple[str, dict]] = field(default_factory=list)   # (công cụ, tham số) của từng kết quả: ghim màn
    question: str = ""             # câu đang trả lời: `phieu_thu_nhap` chỉ nhận số tiền người hỏi đã gõ trong câu
    viec: list[dict] = field(default_factory=list)   # phiếu thu nháp (HOI-LAM-01 mục 1)
    mo_them: list[dict] = field(default_factory=list)   # nút mở đúng chỗ (HOI-LAM-01 mục 4): bộ sau thay bộ trước
    text_only: bool = False        # kênh chỉ hiện chữ (Zalo): `dung_man`, `phieu_thu_nhap`, `mo_dung_cho` báo lỗi, không chạy
    lock: threading.Lock = field(default_factory=threading.Lock)


WEB_ONLY = {man.NAME, phieu_nhap.NAME, mo_cho.NAME}
NOT_HERE = {"loi": "khong_co_cong_cu_nay", "goi_y": "kênh này chỉ hiện chữ: trả lời bằng chữ, không vẽ màn, không phiếu nháp, không nút mở"}


def with_phien(schema: dict) -> dict:
    """Khuôn tham số của một công cụ, thêm `phien` bắt buộc."""
    return {**schema, "properties": {**schema.get("properties", {}), "phien": PHIEN},
            "required": [*schema.get("required", []), "phien"]}


class Sessions:
    def __init__(self, clock: Callable[[], float] = time.time):
        self.clock = clock
        self._open: dict[str, Session] = {}
        self._lock = threading.Lock()

    def open(self, ctx: tools.Context, question: str, seed: tuple[dict, ...] | list[dict] = (), recipe: tuple | list = (),
             called: tuple | list = (), text_only: bool = False, history: list[tuple[str, str]] | tuple = (),
             asker: str | None = None) -> str:
        """Phiên mới cho một câu hỏi, mang login và vai trò trong `ctx`. `seed`: kết quả dùng lại của câu trước (`man_truoc`) rồi
        kết quả bot đã tra sẵn (`tra_truoc`), giữ mã t1…tK; kết quả mới nối tiếp. `recipe`: (công cụ, tham số) của các kết quả
        đó. `called`: tên các lần tra sẵn, tính vào số lần tra của phiên như lần Hermes gọi. `history`, `asker`: các lượt trước, tên người hỏi trong nhóm (`model.BookGate`). `text_only`: kênh chỉ hiện chữ (Zalo), các công
        cụ chỉ có trên trang Hỏi đáp (`WEB_ONLY`) bị từ chối. Trả mã phiên."""
        now = self.clock()
        ticket = secrets.token_hex(8)
        with self._lock:
            for old in [key for key, held in self._open.items() if held.expires <= now]:
                del self._open[old]
            while len(self._open) >= MAX_OPEN:
                del self._open[min(self._open, key=lambda key: self._open[key].expires)]
            self._open[ticket] = Session(ctx, model.BookGate(question, history, asker), now + TTL, results=list(seed), tools=list(called),
                                         calls=len(called), recipe=list(recipe), question=question,
                                         text_only=text_only)
        return ticket

    def get(self, ticket: object) -> Session | None:
        if not isinstance(ticket, str) or not TICKET.fullmatch(ticket):
            return None
        with self._lock:
            held = self._open.get(ticket)
        return held if held is not None and held.expires > self.clock() else None

    def close(self, ticket: str) -> Session | None:
        with self._lock:
            return self._open.pop(ticket, None)

    def call(self, name: str, args: dict[str, Any]) -> dict:
        """Một lần Hermes gọi công cụ `name`. Lỗi của công cụ (mã phiên sai, quá số lần tra, sổ chưa chọn, tham số sai, API báo
        lỗi…) trả về như một kết quả thường `{"loi": …, "goi_y": …}` cho model đọc, không thành lỗi MCP: Hermes đếm lỗi MCP theo
        cả máy chủ `so` và 3 lỗi liền nhau thì ngắt công cụ 60 giây cho mọi người hỏi (cầu dao, `tools/mcp/client.py` của Hermes,
        không chỉnh được). Ngày 7/12/2026 một câu "khách nào hứa trả" chạm trần 8 lần tra, 3 lượt `qua_so_lan_tra` liền làm ba
        câu sau của người khác không tra được gì. Chỉ lỗi bất ngờ (lỗi code) mới còn là lỗi MCP."""
        args = dict(args)
        session = self.get(args.pop("phien", None))
        if session is None:
            return dict(WRONG)
        if session.text_only and name in WEB_ONLY:
            return dict(NOT_HERE)   # không tính vào số lần tra
        with session.lock:
            session.calls += name != calc.NAME   # phép tính không ăn lần tra (trần riêng ở calc.py)
            session.tools.append(name)
            if name == man.NAME:
                built, reply = model.run_screen(args, session.results, session.calls)
                if built is not None:
                    session.man, session.man_args = built, args
                return reply
            if name == man_co_san.NAME:
                if session.calls > model.MAX_TOOL_CALLS:
                    return {"loi": "qua_so_lan_tra", "goi_y": "trả lời bằng kết quả đã có"}
                built, used, reply = man_co_san.run(args, session.results, lambda tool, call: _look(session, tool, call),
                                                    not session.text_only)
                if built is not None:
                    session.man, session.man_args = built, used
                return reply
            if name == mo_cho.NAME:
                opened, reply = model.run_open(args, session.results, session.calls)
                if opened is not None:
                    session.mo_them = opened
                return reply
            if name == phieu_nhap.NAME:
                result, error = model.run_draft(args, session.results, session.calls, session.question,
                                                tools._vn_today(session.ctx), session.viec, session.gate)
            else:
                result, error = model.run_tool(session.ctx, name, args, session.results, session.calls, session.gate)
            if error:
                return result
            return session.gate.keep(name, args, result, session.results, session.recipe)

    def table(self) -> v7_office_mcp.Table:
        """Mọi công cụ của bot, `tinh`, `dung_man`, `man_co_san`, `phieu_thu_nhap` và `mo_dung_cho`. Công cụ quản lý vẫn liệt kê vì một Hermes
        phục vụ mọi người; người vai trò user gọi thì `tools.run` trả `khong_co_cong_cu_nay`."""
        definitions = [tool.schema() for tool in tools.TOOLS] + [model.CALC_TOOL, man.TOOL, man_co_san.TOOL, phieu_nhap.TOOL, mo_cho.TOOL]

        def make(name: str) -> Callable[[dict[str, Any]], Any]:
            return lambda args: self.call(name, args)

        return {item["name"]: (item["description"], with_phien(item["input_schema"]), make(item["name"])) for item in definitions}


def _look(session: Session, name: str, args: dict) -> tuple[int, dict, bool]:
    """Một lần tra của `man_co_san` trong phiên: kết quả đã có trong câu (cùng công cụ, cùng tham số: lần tra sẵn, câu trước, lần
    model đã gọi) thì dùng lại; không thì chạy như một lần Hermes gọi (`model.run_tool`, trần số lần theo lần gọi `man_co_san`),
    nối vào kết quả và công thức của phiên. Lỗi ném `man_co_san.Miss`. Gọi khi đang giữ khóa của phiên."""
    for index, (done, done_args) in enumerate(session.recipe):
        if done == name and done_args == args and index < len(session.results) and CLOSED not in session.results[index]:
            return index + 1, session.results[index], False
    result, error = model.run_tool(session.ctx, name, args, session.results, session.calls, session.gate)
    if error:
        raise man_co_san.Miss(result)
    session.gate.keep(name, dict(args), result, session.results, session.recipe)
    return len(session.results), session.results[-1], True


def _parse(line: bytes) -> dict | None:
    try:
        message = json.loads(line)
    except (ValueError, UnicodeDecodeError):
        return None
    return message if isinstance(message, dict) else None


class ToolSocket:
    """Socket MCP cho container Hermes web. Mỗi kết nối là một phiên MCP mà Hermes giữ mở lâu dài; mỗi lượt chạy ở luồng riêng vì
    công cụ gọi API. `close` đóng cả các kết nối đang mở, không thì bộ não chờ Hermes mãi khi tắt."""

    def __init__(self, sessions: Sessions):
        self.table = sessions.table()
        self.writers: set[asyncio.StreamWriter] = set()
        self.server: asyncio.AbstractServer | None = None

    async def start(self, path: str) -> ToolSocket:
        self.server = await asyncio.start_unix_server(self.handle, path=path, limit=MAX_LINE)
        os.chmod(path, 0o660)
        return self

    async def handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        self.writers.add(writer)
        try:
            while line := await reader.readline():
                if not line.strip():
                    continue
                message = _parse(line)
                if message is None:
                    reply = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "JSON hỏng"}}
                else:
                    reply = await asyncio.to_thread(v7_office_mcp.handle, message, self.table, SERVER)
                if reply is not None:
                    writer.write((json.dumps(reply, ensure_ascii=False) + "\n").encode("utf-8"))
                    await writer.drain()
        except (ConnectionError, OSError, ValueError, asyncio.LimitOverrunError):
            pass
        finally:
            self.writers.discard(writer)
            writer.close()
            with contextlib.suppress(ConnectionError, OSError):
                await writer.wait_closed()

    async def close(self) -> None:
        """Đóng socket và mọi kết nối. Kết nối vừa nhận mà luồng xử lý chưa chạy thì chưa nằm trong `writers`: Python 3.13+ đóng
        được bằng `close_clients`, bản cũ hơn thì chờ có hạn rồi thôi (bộ não đang thoát)."""
        if self.server is None:
            return
        self.server.close()
        if hasattr(self.server, "close_clients"):
            self.server.close_clients()
        for writer in list(self.writers):
            writer.close()
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(self.server.wait_closed(), CLOSE_SECONDS)
