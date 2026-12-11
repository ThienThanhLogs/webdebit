"""Lời dặn thêm cho bot Hỏi đáp (HOI-LOI-DAN-01, specs/hoi-loi-dan.md): API chuyển cho bộ não qua socket kênh web; lời dặn nằm ở bộ
não (`tools/zalo_bot/loi_dan.py`), API không giữ gì. Chỉ quản lý: đường nằm dưới `/api/v7/admin` (`v7_role.ADMIN_API_PREFIXES`).

- `GET /api/v7/admin/hoi-loi-dan` → `{"chu", "sua", "nguoi", "lich_su": [{"chu", "sua", "nguoi"}], "tran"}`.
- `POST /api/v7/admin/hoi-loi-dan` `{"chu": "…"}` → như GET sau khi lưu. Chữ rỗng là bỏ lời dặn.

`sua` là mili giây epoch hay null; `nguoi` là tên ngắn (bảng tên PRESENCE-01) của login bộ não ghi. Login người lưu là người API đã
giải (ACCESS-01), không lấy từ thân yêu cầu. Không đụng DB. Dòng bộ não trả qua lại kiểm khuôn; sai khuôn thì 503 như bộ não tắt.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable

import v7_hoi
from v7_api_validate import ApiError

PATH = "/api/v7/admin/hoi-loi-dan"
MAX_CHARS = 2000              # loi_dan.MAX_CHARS của bộ não
MAX_VERSIONS = 21
LOGIN = re.compile(r"^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,255}$")   # config.LOGIN của bộ não
BAD_CHARS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")
SECONDS = 5
DOWN: tuple[int, str, str] = (503, "LOI_DAN_LOI", "Bot chưa chạy hoặc không trả lời, chưa đọc hay lưu được lời dặn. Bạn thử lại sau ít phút.")
WRONG: tuple[int, str, str] = (400, "LOI_DAN_SAI", "Lời dặn tối đa 2.000 chữ và không có ký tự lạ.")
ERRORS: dict[str, tuple[int, str, str]] = {"sai": WRONG, "ghi": (500, "LOI_DAN_GHI_LOI", "Bot chưa lưu được lời dặn. Bạn bấm Lưu lại.")}


def clean(text: object) -> str:
    """Chữ trình duyệt gửi → chữ gửi bộ não (như `loi_dan.clean`); sai thì 400."""
    if not isinstance(text, str):
        raise ApiError(*WRONG)
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if len(text) > MAX_CHARS or BAD_CHARS.search(text):
        raise ApiError(*WRONG)
    return text


def _ms(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value < 10**14


def _version(chu: object, sua: object, nguoi: object, namer: Callable[[str], str]) -> dict:
    """Một bản bộ não gửi → thân cho trình duyệt; sai khuôn thì `ValueError`. Bản rỗng chưa lưu lần nào: `sua`, `nguoi` null."""
    if not isinstance(chu, str) or len(chu) > MAX_CHARS:
        raise ValueError("text")
    if sua is None and nguoi is None:
        return {"chu": chu, "sua": None, "nguoi": None}
    if not _ms(sua) or not isinstance(nguoi, str) or not LOGIN.fullmatch(nguoi):
        raise ValueError("version")
    return {"chu": chu, "sua": sua, "nguoi": namer(nguoi)}


def _send(message: dict, login: str, namer: Callable[[str], str]) -> dict:
    try:
        reply = v7_hoi.HOI.transport({"v": 1, **message, "login": login}, SECONDS)
        if not isinstance(reply, dict) or reply.get("v") != 1 or reply.get("type") != "loi_dan_xem" or not isinstance(reply.get("ok"), bool):
            raise ValueError("reply shape")
        if not reply["ok"]:
            code = reply.get("loi")
            raise ApiError(*(ERRORS.get(code, DOWN) if isinstance(code, str) else DOWN))
        rows = reply.get("lich_su")
        if not isinstance(rows, list) or len(rows) >= MAX_VERSIONS or not all(isinstance(row, dict) for row in rows):
            raise ValueError("history shape")
        head = _version(reply.get("chu"), reply.get("sua"), reply.get("nguoi"), namer)
        history = [_version(row.get("chu"), row.get("sua"), row.get("nguoi"), namer) for row in rows]
        if any(row["sua"] is None for row in history):
            raise ValueError("history row")
    except (OSError, ValueError):
        raise ApiError(*DOWN) from None
    return {**head, "lich_su": history, "tran": MAX_CHARS}


def view(login: str, namer: Callable[[str], str] = str) -> dict:
    return _send({"type": "loi_dan"}, login, namer)


def save(raw: bytes, login: str, namer: Callable[[str], str] = str) -> tuple[int, dict]:
    try:
        body = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        body = None
    if not isinstance(body, dict) or set(body) != {"chu"}:
        raise ApiError(*WRONG)
    return 200, _send({"type": "loi_dan_ghi", "chu": clean(body["chu"])}, login, namer)
