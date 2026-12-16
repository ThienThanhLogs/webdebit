"""Bounded, owner-scoped snapshots for reading the next page without changing data."""

from __future__ import annotations

import contextlib
import contextvars
import copy
import json
import secrets
import threading
from collections.abc import Iterator

TTL = 600
MAX_SNAPSHOTS = 64
MAX_BYTES = 400_000
WHOLE_ROWS = 2000     # trần dòng khi máy tự in danh sách (`ke_ds`), thay các trần dành cho phần đưa model
WHOLE_CHARS = 400_000
_whole = contextvars.ContextVar("whole", default=False)
_lock = threading.Lock()
_snapshots: dict[str, tuple[float, tuple, tuple, dict]] = {}


class PageError(ValueError):
    """Missing, expired or mismatched continuation: restart explicitly from page zero."""


@contextlib.contextmanager
def whole() -> Iterator[None]:
    """Trong khối này công cụ trả đủ dòng (tới `WHOLE_ROWS`), không cắt theo phần đưa model."""
    token = _whole.set(True)
    try:
        yield
    finally:
        _whole.reset(token)


def cap(rows: int, full: int = WHOLE_ROWS) -> int:
    return max(rows, full) if _whole.get() else rows


def reset() -> None:
    with _lock:
        _snapshots.clear()


def put(owner: tuple, query: tuple, now: float, result: dict) -> str:
    if len(json.dumps(result, ensure_ascii=False).encode("utf-8")) > MAX_BYTES:
        raise PageError("phan_trang_qua_lon")
    token = secrets.token_hex(16)
    with _lock:
        for key in [key for key, entry in _snapshots.items() if now - entry[0] > TTL]:
            del _snapshots[key]
        while len(_snapshots) >= MAX_SNAPSHOTS:
            del _snapshots[next(iter(_snapshots))]
        _snapshots[token] = (now, owner, query, copy.deepcopy(result))
    return token


def get(token: object, owner: tuple, query: tuple, now: float) -> dict:
    if not isinstance(token, str) or len(token) != 32:
        raise PageError("thieu_phien_du_lieu")
    with _lock:
        entry = _snapshots.get(token)
        if entry is None or entry[1] != owner or entry[2] != query:
            raise PageError("phien_du_lieu_khong_hop_le")
        if now - entry[0] > TTL:
            del _snapshots[token]
            raise PageError("phien_du_lieu_het_han")
        return copy.deepcopy(entry[3])
