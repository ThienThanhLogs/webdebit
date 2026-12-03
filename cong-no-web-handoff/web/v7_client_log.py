"""GHI-CAU-BAO-01: trang Sổ khách báo câu chặn thao tác, câu dồn xuống dòng trạng thái, trả lời hộp hỏi và lỗi JS.

API chỉ in một dòng vào log (journald của v7-ledger-api) để tra khi người nhập báo "sửa không được"; không ghi DB, không đụng
sổ. Thân lệnh: {"kind": "notice"|"status"|"ask"|"js", "page": "/so-khach-v7-live.html", "customer_id": 232|null, "text": "…"}.
Trang đã đổi số từ 5 chữ số thành "#"; máy chủ không tin trang nên đổi lại, bỏ ký tự điều khiển và cắt câu.
"""

from __future__ import annotations

import json
import re
import sys
import threading
import time

from v7_api_validate import CONTROL_CHARS, bad, positive_int

PATH = "/api/v7/client-log"
KINDS = frozenset({"notice", "status", "ask", "js"})
KEYS = frozenset({"kind", "page", "customer_id", "text"})
MAX_TEXT = 300
PER_MINUTE = 30   # mỗi người; trang lỗi lặp không làm ngập log
PAGE = re.compile(r"/(?:[a-z0-9-]{1,60}\.html)?")
LONG_NUMBER = re.compile(r"\d[\d.,]*")

_LOCK = threading.Lock()
_SENT: dict[str, list[float]] = {}


def mask(text: str) -> str:
    """Một dòng, không ký tự điều khiển, dãy từ 5 chữ số trở lên (số tiền, số container) thành "#", tối đa MAX_TEXT ký tự."""
    flat = " ".join(CONTROL_CHARS.sub(" ", text).split())
    hidden = LONG_NUMBER.sub(lambda run: "#" if len(re.sub(r"[.,]", "", run.group())) >= 5 else run.group(), flat)
    return hidden[:MAX_TEXT]


def parse(raw: bytes) -> dict:
    try:
        body = json.loads(raw)
    except ValueError:
        bad()
    if type(body) is not dict or set(body) != KEYS:
        bad()
    kind, page, customer, text = body["kind"], body["page"], body["customer_id"], body["text"]
    if kind not in KINDS or not isinstance(page, str) or not PAGE.fullmatch(page):
        bad()
    if customer is not None and not positive_int(customer):
        bad()
    if not isinstance(text, str) or not text.strip() or len(text) > 2 * MAX_TEXT:
        bad()
    return {"kind": kind, "page": page, "customer_id": customer, "text": mask(text)}


def allow(actor: str, now: float) -> bool:
    with _LOCK:
        recent = [at for at in _SENT.get(actor, ()) if now - at < 60.0]
        if len(recent) >= PER_MINUTE:
            _SENT[actor] = recent
            return False
        recent.append(now)
        _SENT[actor] = recent
        return True


def post(raw: bytes, actor: str, now: float | None = None, out=None) -> tuple[int, dict]:
    """POST /api/v7/client-log: in một dòng CAU-BAO vào log; quá trần thì bỏ im lặng, vẫn trả ok."""
    report = parse(raw)
    if allow(actor, time.monotonic() if now is None else now):
        customer = report["customer_id"] if report["customer_id"] is not None else "-"
        print(f"CAU-BAO: {actor} {report['kind']} {report['page']} sổ={customer} | {report['text']}",
              file=out or sys.stderr, flush=True)
    return 200, {"ok": True}
