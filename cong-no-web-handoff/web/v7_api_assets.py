"""File giao diện của API V7: mã bản (BAN-MOI-01), bản gzip và ETag giữ trong tiến trình (MO-SO-NHANH-01).

Tách từ `v7_ledger_api.py` 9/12/2026. `asset_versions` đọc `PREVIEW` của module này: test đổi thư mục thì vá ở đây.
"""

from __future__ import annotations

import gzip
import hashlib
import re
import threading

import v7_ban_web
import v7_role
from v7_api_tables import ASSETS, PREVIEW

# BAN-MOI-01 (8/12/2026): mã bản giao diện của tiến trình, gắn vào trang và header mọi phản hồi (v7_ban_web).
BAN_WEB = v7_ban_web.compute(PREVIEW, (name for name, _ in ASSETS.values()))

# MO-SO-NHANH-01 (4/11/2026): file JS/CSS đọc một lần rồi giữ (nguyên bản, bản gzip, ETag) trong tiến trình; đọc lại khi
# mtime hoặc kích thước đổi. Deploy thay cả thư mục release và khởi động lại dịch vụ nên bộ nhớ này không giữ bản cũ.
GZIP_MIN_BYTES = 1024
_ASSET_CACHE: dict[str, tuple[tuple[int, int], bytes, bytes, str]] = {}
_ASSET_LOCK = threading.Lock()


def accepts_gzip(accept_encoding: str | None) -> bool:
    """`Accept-Encoding` có gzip và không bị tắt bằng q=0."""
    for token in (accept_encoding or "").split(","):
        name, _, params = token.strip().partition(";")
        if name.strip().lower() == "gzip" and not re.search(r"q\s*=\s*0(?:\.0+)?\s*$", params):
            return True
    return False


def asset_versions(name: str, marked: bool = False) -> tuple[bytes, bytes, str]:
    """(nguyên bản, bản gzip, ETag) của một file preview; file dưới GZIP_MIN_BYTES giữ bản gzip bằng nguyên bản.

    marked (QUYEN-01): bản trang HTML cho người dùng, thẻ <html> có data-role="user"; giữ riêng trong bộ nhớ đệm và
    ETag khác bản quản lý, nên trình duyệt không lấy nhầm bản của vai trò kia."""
    path = PREVIEW / name
    stat = path.stat()
    key = (stat.st_mtime_ns, stat.st_size)
    slot = name + "#user" if marked else name
    with _ASSET_LOCK:
        held = _ASSET_CACHE.get(slot)
        if held is not None and held[0] == key:
            return held[1:]
    data = path.read_bytes()
    if name.endswith(".html"):
        data = v7_ban_web.mark(data, BAN_WEB)   # BAN-MOI-01; trước data-role để thẻ vẫn mở bằng `lang="vi" data-role=…`
    if marked:
        data = v7_role.mark_html(data)
    packed = gzip.compress(data, compresslevel=6, mtime=0) if len(data) >= GZIP_MIN_BYTES else data
    etag = '"' + hashlib.sha256(data).hexdigest()[:32] + '"'
    with _ASSET_LOCK:
        _ASSET_CACHE[slot] = (key, data, packed, etag)
    return data, packed, etag
