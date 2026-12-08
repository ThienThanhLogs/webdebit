"""THEO-DOI-01 mục 9 (3/12/2026 tối): ảnh Trước/Sau và bản bấm thử của thẻ việc, lưu trên `hao` cạnh `theo-doi.json`.

Phiên Claude đưa file lên qua `tools/the_viec.py tep` (POST JSON base64, như ảnh phiếu thu); màn Theo dõi việc chỉ hiện.
File ở `<thư mục Nhật ký>/theo-doi-tep/<mã việc>/<ô>.<đuôi>`, mode 600; xóa việc thì xóa cả thư mục. Đường GET nằm dưới
`/api/v7/admin` nên chỉ quản lý mở được (v7_role). Bản thử là HTML tự chứa do `preview/ban-thu.js` dựng từ giao diện thật và
dữ liệu giả; máy chủ trả nó kèm CSP hộp cát (nguồn mờ, không gọi mạng), nên bản thử không chạm được API sổ thật.

Lớp trộn vào `v7_theo_doi.Board`: dùng chung `state`, `lock`, `clock`, `path`, `_log`, `_save`, `_view`.
"""

from __future__ import annotations

import base64
import binascii
import os
import re
import shutil
import tempfile
from collections.abc import Callable
from pathlib import Path

from v7_api_tables import IMAGE_TYPES
from v7_api_validate import ApiError, bad

PATH = "/api/v7/admin/viec/tep"          # POST: đưa lên, thay hoặc xóa một file
PREFIX = PATH + "/"                      # GET <mã việc>/<ô>?v=<số>
FOLDER = "theo-doi-tep"
SLOTS = {"truoc": "ảnh trước", "sau": "ảnh sau", "ban-thu": "bản bấm thử"}
MAX_IMAGE, MAX_HTML = 3 * 1024 * 1024, 5 * 1024 * 1024
MAX_BODY = 8 * 1024 * 1024               # base64 của bản thử 5 MB cộng phần JSON
HTML = "text/html"
EXT = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", HTML: "html"}
KIND = {ext: kind for kind, ext in EXT.items()}
CARD_ID = re.compile(r"v\d{1,6}")
VERSION = re.compile(r"v=\d{1,12}")
# Bản thử chạy ở nguồn mờ (sandbox không có allow-same-origin): không đọc cookie, bộ nhớ hay API của web thật; connect-src
# 'none' chặn mọi lượt mạng, mọi file CSS/JS đã nhúng sẵn trong trang.
SANDBOX_CSP = ("sandbox allow-scripts allow-forms allow-modals; default-src 'none'; script-src 'unsafe-inline'; "
               "style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; "
               "form-action 'none'; base-uri 'none'; frame-ancestors 'none'")
IMAGE_CSP = "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'"


def _decode(body: dict) -> tuple[str, bytes]:
    """Kiểm loại và nội dung file gửi lên; trả (đuôi, dữ liệu). Thân rỗng là lệnh xóa (đuôi rỗng)."""
    raw = body.get("data_base64")
    if raw in ("", None):
        return "", b""
    kind = body.get("content_type")
    if not isinstance(raw, str) or kind not in EXT:
        bad("INVALID_REQUEST", "Chỉ nhận ảnh png, jpeg, webp hoặc một trang HTML.")
    try:
        data = base64.b64decode(raw, validate=True)
    except (binascii.Error, ValueError):
        bad()
    if kind == HTML:
        if body["slot"] != "ban-thu" or len(data) > MAX_HTML:
            bad("INVALID_REQUEST", "Bản bấm thử là một trang HTML, tối đa 5 MB, đặt ở ô ban-thu.")
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            bad("INVALID_REQUEST", "Bản bấm thử phải là chữ UTF-8.")
        if not text.lstrip("﻿ \r\n\t").lower().startswith("<!doctype html"):
            bad("INVALID_REQUEST", "Bản bấm thử phải bắt đầu bằng <!doctype html>.")
    else:
        signatures = IMAGE_TYPES[kind]
        if body["slot"] == "ban-thu" or len(data) > MAX_IMAGE or not data.startswith(signatures[0]) \
                or (len(signatures) > 1 and data[8:12] != signatures[1]):
            bad("INVALID_REQUEST", "Ảnh trước/sau là png, jpeg hoặc webp, tối đa 3 MB.")
    return EXT[kind], data


class CardFiles:
    def _inside(self, card_id: str, name: str = "") -> Path:
        """Thư mục của một việc, hoặc file `name` trong đó. Mã việc và ô đã kiểm trước khi tới đây; chặn thêm một lớp: đường
        thật phải nằm trong `theo-doi-tep/<mã việc>/`, nên dữ liệu người gửi không bao giờ dẫn ra ngoài thư mục của việc đó."""
        if not CARD_ID.fullmatch(card_id):
            bad()
        folder = os.path.join(os.path.realpath(self.path.parent / FOLDER), card_id)
        target = os.path.realpath(os.path.join(folder, name))
        # `raise` viết thẳng (không qua bad()) để công cụ quét CodeQL nhận ra đây là chốt chặn đường file.
        if not target.startswith(folder):
            raise ApiError(422, "INVALID_REQUEST", "Dữ liệu gửi không hợp lệ.")
        if target != folder and target[len(folder)] != os.sep:   # v1 không lọt sang thư mục v12
            raise ApiError(422, "INVALID_REQUEST", "Dữ liệu gửi không hợp lệ.")
        return Path(target)

    def drop_files(self, card_id: str) -> None:
        """Xóa việc: bỏ cả thư mục file của việc đó (không có thì thôi)."""
        shutil.rmtree(self._inside(card_id), ignore_errors=True)

    def _write(self, target: Path, data: bytes) -> None:
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            fd, tmp = tempfile.mkstemp(dir=target.parent, prefix=".tep-")
            with os.fdopen(fd, "wb") as handle:
                handle.write(data)
            os.chmod(tmp, 0o600)
            os.replace(tmp, target)
        except OSError as exc:
            raise ApiError(503, "BOARD_NOT_SAVED", "Máy chủ chưa lưu được file. Thử lại sau ít phút.") from exc

    def put_file(self, actor: str, body, namer: Callable[[str], str] = str) -> dict:
        """POST /api/v7/admin/viec/tep: {id, slot, content_type, data_base64}; data_base64 rỗng là xóa ô đó."""
        if not isinstance(body, dict) or body.get("slot") not in SLOTS or not isinstance(body.get("id"), str):
            bad()
        ext, data = _decode(body)
        merged, lanes = self.merged(), self.lanes()
        with self.lock:
            card = self.state["cards"].get(body["id"])
            if card is None:
                raise ApiError(404, "CARD_NOT_FOUND", "Không thấy việc này, có thể người khác vừa xóa. Tải lại trang.")
            slot, files = body["slot"], card.setdefault("files", {})
            old = files.get(slot)
            if old:
                self._inside(card["id"], f"{slot}.{old['ext']}").unlink(missing_ok=True)
            if ext:
                self._write(self._inside(card["id"], f"{slot}.{ext}"), data)
                files[slot] = {"ext": ext, "v": int(self.clock())}
                self._log(card, actor, ("Thay " if old else "Thêm ") + SLOTS[slot])
            elif old:
                del files[slot]
                self._log(card, actor, "Xóa " + SLOTS[slot])
            card["updated"] = int(self.clock())
            self._save()
            return self._view(merged, namer, lanes)

    def file_for(self, rest: str, query: str) -> tuple[str, Path]:
        """GET <mã việc>/<ô>: (loại nội dung, đường file). Không có thì 404; đường lạ hay query khác `v=<số>` thì 422."""
        card_id, _, slot = rest.partition("/")
        if not CARD_ID.fullmatch(card_id) or slot not in SLOTS or (query and not VERSION.fullmatch(query)):
            bad()
        with self.lock:
            card = self.state["cards"].get(card_id)
            entry = (card or {}).get("files", {}).get(slot)
        target = self._inside(card_id, f"{slot}.{entry['ext']}") if entry else None
        if target is None or not target.is_file():
            raise ApiError(404, "FILE_NOT_FOUND", "Việc này chưa có file đó.")
        return KIND[entry["ext"]], target

    @staticmethod
    def file_urls(card: dict) -> dict:
        """Đường GET cho màn, kèm `v` (giờ đưa lên) để đổi file là trình duyệt lấy bản mới."""
        return {slot: f"{PREFIX}{card['id']}/{slot}?v={entry['v']}" for slot, entry in (card.get("files") or {}).items()}


def headers_for(kind: str, length: int) -> list[tuple[str, str]]:
    """Header trả file: bản thử là HTML trong hộp cát; ảnh giữ một ngày (đường có `v`, đổi ảnh là đổi đường)."""
    html = kind == HTML
    return [("Content-Type", "text/html; charset=utf-8" if html else kind), ("Content-Length", str(length)),
            ("Cache-Control", "private, no-cache" if html else "private, max-age=86400"),
            ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer"), ("X-Frame-Options", "DENY"),
            ("Content-Security-Policy", SANDBOX_CSP if html else IMAGE_CSP)]
