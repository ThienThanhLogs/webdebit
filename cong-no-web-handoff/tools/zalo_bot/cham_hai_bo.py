"""Chấm hai bộ trả lời trên cùng bộ câu mẫu, ở chế độ kênh Zalo (ZALO-BOT-01 "Chấm bộ cũ và Hermes cho Zalo", 11/12/2026).

Hermes web chỉ tra sổ được qua socket công cụ của bộ não đang chạy (mã phiên nằm trong RAM bộ não), nên bộ câu mẫu (`eval.py
--bo`) không tự gọi model mà hỏi qua socket kênh web của bộ não, một dòng mỗi chiều:

    bộ chấm → bộ não  {"v":1,"type":"cham_hoi","login":"…","text":"…","bo":"cu"|"hermes"[,"loi_dan":"…"][,"muc_nghi":"low"|"medium"|"high"][,"model":"claude-…"]}
    bộ não → bộ chấm  {"v":1,"type":"cham_dap","ok":true,"outcome":"…","text":"…","body":"…","tools":[…],"problems":[…],
                       "cost_nano_usd":n,"steps":n,"engine":"bot"|"hermes","so_tien":[n,…]}   hay {"v":1,"type":"cham_dap","ok":false,"loi":"…"}
    (`so_tien`: các số tiền, đồng, trong kết quả công cụ của câu đó; bộ chấm dùng để không gọi "sai số" một số có thật)

Câu hỏi như một câu chat riêng trên Zalo: không ngữ cảnh, không màn (`screens=False`, Hermes có dòng kênh Zalo), chữ trả về đã qua
`zalo_chu.gon` như lúc gửi Zalo. Chỉ login quyền quản lý trong danh sách hỏi. Nhật ký một dòng `kenh: cham` (không ghi chữ câu
hỏi). Không lưu ngữ cảnh, không gửi Zalo.

Từ 11/12/2026 (người dùng cho 30 USD để thử): tiền câu chấm tính vào hạn mức ngày riêng `cham-budget.json` (`CAP_USD`), không ăn
hạn mức ngày của người hỏi thật; `loi_dan` (tùy chọn) thay lời dặn thêm của quản lý cho riêng câu đó, để thử cách dặn mà không đổi
bot đang trả lời người thật. Từ 12/12/2026: `muc_nghi` (tùy chọn) đặt mức nghĩ cho riêng câu đó (bộ cũ: `effort` của Anthropic; Hermes:
`model_options.reasoning_effort`), để đo mức thấp hơn có nhanh hơn mà vẫn đúng không. Cũng 12/12/2026: `model` (tùy chọn, chỉ `bo: cu`) đặt
model của Anthropic cho riêng câu đó (Hermes chỉ chạy một model), để đo model rẻ hơn trên câu dễ mà không đổi bot đang chạy.
"""

from __future__ import annotations

import asyncio
import copy
import json
import socket
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from . import hermes, loi_dan, model, protocol, verify, zalo_chu
from .budget import Budget
from .config import EFFORTS, MODELS, User
from .protocol import ProtocolError

ENGINES = ("cu", "hermes")
MAX_TEXT_IN = 1000
READ_SECONDS = 150.0      # một câu Hermes có lúc gần 90 giây cộng phần dựng phiên
BUDGET_FILE = "cham-budget.json"
CAP_USD = 30              # trần ngày riêng của câu chấm (người dùng cho 30 USD thử 11/12, thêm 20 USD 12/12/2026); hạn mức người hỏi thật không đổi


@dataclass(frozen=True)
class Ask:
    login: str
    text: str
    engine: str
    note: str | None = None   # lời dặn thử cho riêng câu này; None: dùng lời dặn đang lưu
    effort: str | None = None   # mức nghĩ thử cho riêng câu này; None: như bộ đang chạy
    model: str | None = None    # model thử cho riêng câu này (chỉ bộ cũ); None: như bộ đang chạy


EVENTS = (Ask,)


def parse(kind: object, data: dict, login: str) -> Ask | None:
    """Dòng đã qua kiểm `v`, `login` ở `web.parse` → sự kiện; loại khác thì None."""
    if kind != "cham_hoi" or not {"v", "type", "login", "text", "bo"} <= set(data) <= {"v", "type", "login", "text", "bo", "loi_dan",
                                                                                     "muc_nghi", "model"}:
        return None
    text, engine = data["text"], data["bo"]
    if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT_IN:
        raise ProtocolError("bad_text")
    if engine not in ENGINES:
        raise ProtocolError("bad_engine")
    note = loi_dan.clean(data["loi_dan"]) if "loi_dan" in data else None
    if "loi_dan" in data and note is None:
        raise ProtocolError("bad_note")
    effort = data.get("muc_nghi")
    if "muc_nghi" in data and effort not in EFFORTS:
        raise ProtocolError("bad_effort")
    chosen = data.get("model")
    if "model" in data and (chosen not in MODELS or engine != "cu"):
        raise ProtocolError("bad_model")
    return Ask(login, text.strip(), engine, note, effort, chosen)


def _line(payload: dict) -> bytes:
    return (json.dumps({"v": protocol.VERSION, "type": "cham_dap", **payload}, ensure_ascii=False, separators=(",", ":"))
            + "\n").encode("utf-8")


async def handle(channel, event: Ask) -> bytes:
    """Một câu chấm. `channel` là `web.WebChannel`."""
    service = channel.service
    user = channel.user(event.login)
    if user is None or user.role != "admin":
        return _line({"ok": False, "loi": "khong_quyen"})
    answerer = engines(service).get(event.engine)
    if answerer is not None and event.note is not None:
        answerer = with_note(answerer, event.note)
    if answerer is not None and event.effort is not None:
        answerer = _clone(answerer, effort=event.effort)   # bộ dự phòng của Hermes giữ mức của nó
    if answerer is not None and event.model is not None:
        answerer = _clone(answerer, model=event.model)   # chỉ bộ cũ (`parse` chặn Hermes): giá theo model này, trong hạn mức chấm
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
    return _line({"ok": True, "outcome": result.outcome, "text": zalo_chu.gon(result.text, event.text), "body": result.body,
                  "tools": result.tools, "problems": result.problems, "cost_nano_usd": result.cost_nano_usd, "steps": result.steps,
                  "engine": result.engine, "so_tien": sorted(verify.result_money(result.results) | set(result.money))})


def engines(service) -> dict:
    """Bộ cũ và Hermes cho câu chấm: bản sao nông (dùng chung client, phiên, API) với hạn mức ngày riêng, dựng một lần mỗi bộ não;
    Hermes lỗi thì rơi về bản sao bộ cũ, cũng hạn mức riêng. Bộ trả lời không phải bộ thật (bản giả trong test) thì dùng nguyên."""
    found = getattr(service, "cham_bo", None)
    if found is None:
        found = {"cu": service.answerer, "hermes": service.hermes}
        if isinstance(service.answerer, model.Answerer):
            budget = Budget(service.cfg.state_dir / BUDGET_FILE, CAP_USD)
            found["cu"] = _clone(service.answerer, budget=budget)
            if isinstance(service.hermes, hermes.HermesAnswerer):
                found["hermes"] = _clone(service.hermes, budget=budget, fallback=found["cu"])
        service.cham_bo = found
    return found


def with_note(answerer, note: str):
    """Bản sao đọc lời dặn thử thay lời dặn đang lưu, cả bộ dự phòng của Hermes."""
    fallback = getattr(answerer, "fallback", None)
    fields = {"fallback": with_note(fallback, note)} if fallback is not None else {}
    return _clone(answerer, notes=lambda: note, **fields)


def _clone(answerer, **fields):
    clone = copy.copy(answerer)
    for name, value in fields.items():
        setattr(clone, name, value)
    return clone


class NoUnixSocket(OSError):
    """Máy này không có socket Unix (Windows): bộ chấm chỉ chạy trên hao."""


def exchange(path: Path, ask: dict) -> Any:
    """Một dòng hỏi, một dòng đáp qua socket kênh web của bộ não. Nối không được: `OSError`; dòng đáp hỏng: `ValueError`."""
    family = getattr(socket, "AF_UNIX", None)
    if family is None:
        raise NoUnixSocket("khong_co_socket_unix")
    line = json.dumps(ask, ensure_ascii=False).encode("utf-8") + b"\n"
    with socket.socket(family, socket.SOCK_STREAM) as conn:
        conn.settimeout(READ_SECONDS)
        conn.connect(str(path))
        conn.sendall(line)
        return json.loads(conn.makefile("rb").readline())


def _amounts(raw: object) -> list[int]:
    """`so_tien` của dòng đáp: danh sách số nguyên; dòng cũ không có hay sai khuôn là danh sách trống (bộ chấm coi như chưa biết)."""
    if not isinstance(raw, list) or not all(isinstance(item, int) and not isinstance(item, bool) for item in raw):
        return []
    return list(raw)


class BrainClient:
    """Phía bộ chấm: `answer(user, câu)` → `model.Answer`, hỏi bộ não qua socket kênh web. Lỗi nối hay bộ não từ chối: câu `error`."""

    def __init__(self, path: Path, engine: str, note: str | None = None, effort: str | None = None, model_name: str | None = None):
        self.path, self.engine, self.note, self.effort, self.model_name = path, engine, note, effort, model_name

    def answer(self, user: User, question: str) -> model.Answer:
        ask = {"v": protocol.VERSION, "type": "cham_hoi", "login": user.login, "text": question, "bo": self.engine}
        ask.update({"loi_dan": self.note} if self.note is not None else {})
        ask.update({"muc_nghi": self.effort} if self.effort is not None else {})
        ask.update({"model": self.model_name} if self.model_name is not None else {})
        try:
            data = exchange(self.path, ask)
        except NoUnixSocket:   # chỉ chạy trên hao; máy không có socket Unix thì báo lỗi như nối không được
            return model.Answer(model.FAILED, "error", problems=["khong_co_socket_unix"])
        except (OSError, ValueError) as error:
            return model.Answer(model.FAILED, "error", problems=[type(error).__name__])
        if not isinstance(data, dict) or not data.get("ok"):
            return model.Answer(model.FAILED, "error", problems=[str((data or {}).get("loi") or "khong_ro")])
        return model.Answer(str(data["text"]), str(data["outcome"]), body=str(data.get("body") or ""), tools=list(data["tools"]),
                            problems=list(data["problems"]), cost_nano_usd=int(data["cost_nano_usd"]), steps=int(data["steps"]),
                            engine=str(data["engine"]), money=_amounts(data.get("so_tien")))
