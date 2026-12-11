"""Chấm hai bộ trả lời trên cùng bộ câu mẫu, ở chế độ kênh Zalo (ZALO-BOT-01 "Chấm bộ cũ và Hermes cho Zalo", 11/12/2026).

Hermes web chỉ tra sổ được qua socket công cụ của bộ não đang chạy (mã phiên nằm trong RAM bộ não), nên bộ câu mẫu (`eval.py
--bo`) không tự gọi model mà hỏi qua socket kênh web của bộ não, một dòng mỗi chiều:

    bộ chấm → bộ não  {"v":1,"type":"cham_hoi","login":"…","text":"…","bo":"cu"|"hermes"}
    bộ não → bộ chấm  {"v":1,"type":"cham_dap","ok":true,"outcome":"…","text":"…","body":"…","tools":[…],"problems":[…],
                       "cost_nano_usd":n,"steps":n,"engine":"bot"|"hermes"}   hay {"v":1,"type":"cham_dap","ok":false,"loi":"…"}

Câu hỏi như một câu chat riêng trên Zalo: không ngữ cảnh, không màn (`screens=False`, Hermes có dòng kênh Zalo), chữ trả về đã qua
`zalo_chu.gon` như lúc gửi Zalo. Chỉ login quyền quản lý trong danh sách hỏi. Tiền tính vào hạn mức ngày chung của bot; nhật ký
một dòng `kenh: cham` (không ghi chữ câu hỏi). Không lưu ngữ cảnh, không gửi Zalo.
"""

from __future__ import annotations

import asyncio
import json
import socket
from dataclasses import dataclass
from pathlib import Path

from . import model, protocol, zalo_chu
from .config import User
from .protocol import ProtocolError

ENGINES = ("cu", "hermes")
MAX_TEXT_IN = 1000
READ_SECONDS = 150.0      # một câu Hermes có lúc gần 90 giây cộng phần dựng phiên


@dataclass(frozen=True)
class Ask:
    login: str
    text: str
    engine: str


EVENTS = (Ask,)


def parse(kind: object, data: dict, login: str) -> Ask | None:
    """Dòng đã qua kiểm `v`, `login` ở `web.parse` → sự kiện; loại khác thì None."""
    if kind != "cham_hoi" or set(data) != {"v", "type", "login", "text", "bo"}:
        return None
    text, engine = data["text"], data["bo"]
    if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT_IN:
        raise ProtocolError("bad_text")
    if engine not in ENGINES:
        raise ProtocolError("bad_engine")
    return Ask(login, text.strip(), engine)


def _line(payload: dict) -> bytes:
    return (json.dumps({"v": protocol.VERSION, "type": "cham_dap", **payload}, ensure_ascii=False, separators=(",", ":"))
            + "\n").encode("utf-8")


async def handle(channel, event: Ask) -> bytes:
    """Một câu chấm. `channel` là `web.WebChannel`."""
    service = channel.service
    user = channel.user(event.login)
    if user is None or user.role != "admin":
        return _line({"ok": False, "loi": "khong_quyen"})
    answerer = service.hermes if event.engine == "hermes" else service.answerer
    if answerer is None:
        return _line({"ok": False, "loi": "khong_co_bo_nay"})
    started = service.clock()
    try:
        result = await asyncio.to_thread(answerer.answer, user, event.text, ())
    except Exception:  # noqa: BLE001 (lỗi bất ngờ: báo như câu lỗi, bộ não vẫn chạy)
        result = model.Answer(model.FAILED, "error", problems=["unexpected"])
    now = service.clock()
    service.counters.add("cham", now)
    service.write_log({"kenh": "cham", "login": user.login, "outcome": result.outcome, "bo": result.engine, "tools": result.tools,
                       "problems": result.problems, "cost_nano_usd": result.cost_nano_usd, "steps": result.steps,
                       "latency_ms": int((now - started) * 1000)}, now)
    return _line({"ok": True, "outcome": result.outcome, "text": zalo_chu.gon(result.text), "body": result.body,
                  "tools": result.tools, "problems": result.problems, "cost_nano_usd": result.cost_nano_usd, "steps": result.steps,
                  "engine": result.engine})


class BrainClient:
    """Phía bộ chấm: `answer(user, câu)` → `model.Answer`, hỏi bộ não qua socket kênh web. Lỗi nối hay bộ não từ chối: câu `error`."""

    def __init__(self, path: Path, engine: str):
        self.path, self.engine = path, engine

    def answer(self, user: User, question: str) -> model.Answer:
        line = json.dumps({"v": protocol.VERSION, "type": "cham_hoi", "login": user.login, "text": question, "bo": self.engine},
                          ensure_ascii=False).encode("utf-8") + b"\n"
        family = getattr(socket, "AF_UNIX", None)   # chỉ chạy trên hao; máy không có socket Unix thì báo lỗi như nối không được
        if family is None:
            return model.Answer(model.FAILED, "error", problems=["khong_co_socket_unix"])
        try:
            with socket.socket(family, socket.SOCK_STREAM) as conn:
                conn.settimeout(READ_SECONDS)
                conn.connect(str(self.path))
                conn.sendall(line)
                data = json.loads(conn.makefile("rb").readline())
        except (OSError, ValueError) as error:
            return model.Answer(model.FAILED, "error", problems=[type(error).__name__])
        if not isinstance(data, dict) or not data.get("ok"):
            return model.Answer(model.FAILED, "error", problems=[str((data or {}).get("loi") or "khong_ro")])
        return model.Answer(str(data["text"]), str(data["outcome"]), body=str(data.get("body") or ""), tools=list(data["tools"]),
                            problems=list(data["problems"]), cost_nano_usd=int(data["cost_nano_usd"]), steps=int(data["steps"]),
                            engine=str(data["engine"]))
