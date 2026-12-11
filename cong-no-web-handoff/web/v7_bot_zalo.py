"""Trang Bot Zalo (ZALO-BOT-01, specs/bot-zalo-trang.md): API chuyển cho bộ não qua socket kênh web; hộp thư và danh sách cuộc
nằm ở bộ não (`tools/zalo_bot/trang_zalo.py`), API không giữ gì. Chỉ quản lý: tiền tố nằm trong `v7_role.ADMIN_API_PREFIXES`.

- `GET /api/v7/bot-zalo` → `{"tinh_trang": {...}, "cuoc": [{"id", "loai", "ten", "tin_cuoi"}]}`.
- `GET /api/v7/bot-zalo/cuoc?id=<16 hex>` → `{"cuoc": {"id", "loai", "ten", "tin": [...]}}`.
- `POST /api/v7/bot-zalo/gui` `{"id": "<16 hex>", "chu": "…"}` → `{"da_gui": true, "cuoc": {...}}` sau khi kênh báo đã gửi.

Login người gửi là người API đã giải (ACCESS-01), không lấy từ thân yêu cầu. Không đụng DB. Dòng bộ não trả qua lại các kiểm khuôn
dưới đây; sai khuôn thì 503 như bộ não không chạy.
"""

from __future__ import annotations

import json
import re
from urllib.parse import parse_qs

import v7_hoi
from v7_api_validate import ApiError

PATH = "/api/v7/bot-zalo"
VIEW_PATH = "/api/v7/bot-zalo/cuoc"
SEND_PATH = "/api/v7/bot-zalo/gui"
CHAT_ID = re.compile(r"^[0-9a-f]{16}$")
CODE = re.compile(r"^[a-z_]{1,40}$")
MAX_TEXT = 2000               # một tin Zalo (protocol.MAX_TEXT_OUT của bộ não)
MAX_NAME = 120
MAX_ROWS = 60
SEND_SECONDS = 20             # bộ não chờ kênh tối đa 15 giây
STATES = ("connecting", "online", "login_required", "login_pending", "kicked", "offline", "error", "sandbox_missing")   # protocol.STATES
DOWN = (503, "BOT_ZALO_TAT", "Bot Zalo chưa chạy hoặc không trả lời. Bạn thử lại sau ít phút.")
ERRORS = {
    "khong_co": (404, "CUOC_KHONG_CO", "Cuộc này không còn trong danh sách của bot."),
    "kenh": (409, "KENH_KHONG_CHAY", "Kênh Zalo đang không chạy, chưa gửi được. Tin vẫn giữ trong ô."),
    "nhip": (429, "QUA_NHIP", "Cuộc này vừa nhận 6 tin trong một phút. Đợi một phút rồi gửi lại."),
    "zalo": (502, "ZALO_LOI", "Zalo chưa nhận tin. Bạn thử gửi lại."),
}


def _int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value < 10**14


def _ms(value: object) -> bool:
    return value is None or _int(value)


def _text(value: object, limit: int, empty: bool = True) -> bool:
    return (value is None and empty) or (isinstance(value, str) and len(value) <= limit)


def _send(message: dict, login: str, kind: str, timeout: float) -> dict:
    try:
        reply = v7_hoi.HOI.transport({"v": 1, **message, "login": login}, timeout)
        if not isinstance(reply, dict) or reply.get("v") != 1 or reply.get("type") != kind or not isinstance(reply.get("ok"), bool):
            raise ValueError("reply shape")
    except (OSError, ValueError):
        raise ApiError(*DOWN) from None
    if not reply["ok"]:
        code = reply.get("loi")
        raise ApiError(*(ERRORS.get(code, DOWN) if isinstance(code, str) else DOWN))
    return reply


def _status(value: object) -> dict:
    if not isinstance(value, dict) or not isinstance(value.get("kenh"), dict) or not isinstance(value.get("hom_nay"), dict):
        raise ValueError("status shape")
    kenh, today = value["kenh"], value["hom_nay"]
    if (kenh.get("trang_thai") not in STATES or not (kenh.get("ma") is None or (isinstance(kenh["ma"], str) and CODE.fullmatch(kenh["ma"])))
            or not _text(kenh.get("ban"), 20) or not _ms(kenh.get("tu_luc")) or not _ms(kenh.get("tin_cuoi"))
            or not isinstance(value.get("bat"), bool)):
        raise ValueError("status shape")
    counts = ("tin_toi", "tra_loi", "khong_chac", "loi", "tien_nano_usd", "tran_nano_usd")
    if not all(_int(today.get(name)) for name in counts):
        raise ValueError("today shape")
    return {"kenh": {name: kenh.get(name) for name in ("trang_thai", "ma", "ban", "tu_luc", "tin_cuoi")}, "bat": value["bat"],
            "hom_nay": {name: today[name] for name in counts}}


def _chat_row(row: object) -> dict:
    if (not isinstance(row, dict) or not isinstance(row.get("id"), str) or not CHAT_ID.fullmatch(row["id"])
            or row.get("loai") not in ("rieng", "nhom") or not _text(row.get("ten"), MAX_NAME, empty=False)
            or not _ms(row.get("tin_cuoi"))):
        raise ValueError("chat shape")
    return {"id": row["id"], "loai": row["loai"], "ten": row["ten"], "tin_cuoi": row.get("tin_cuoi")}


def _message(row: object) -> dict | None:
    """Một tin bộ não gửi; sai khuôn thì None (bỏ tin đó, tin khác vẫn hiện)."""
    if (not isinstance(row, dict) or not _int(row.get("luc")) or row.get("chieu") not in ("vao", "ra")
            or row.get("tu") not in ("nguoi", "bot", "web") or not _text(row.get("ten"), MAX_NAME)
            or not (isinstance(row.get("loai"), str) and CODE.fullmatch(row["loai"])) or not _text(row.get("chu"), MAX_TEXT)):
        return None
    return {name: row.get(name) for name in ("luc", "chieu", "tu", "ten", "loai", "chu")}


def _chat(value: object, wanted: str) -> dict:
    try:
        if not isinstance(value, dict) or not isinstance(value.get("tin"), list):
            raise ValueError("chat shape")
        head = _chat_row({**value, "tin_cuoi": None})
        if head["id"] != wanted:
            raise ValueError("chat shape")
    except ValueError:
        raise ApiError(*DOWN) from None
    rows = [row for row in map(_message, value["tin"][-MAX_ROWS:]) if row is not None]
    return {"id": head["id"], "loai": head["loai"], "ten": head["ten"], "tin": rows}


def chat_id(value: object) -> str:
    if not isinstance(value, str) or not CHAT_ID.fullmatch(value):
        raise ApiError(400, "CUOC_SAI", "Mã cuộc không hợp lệ.")
    return value


def overview(login: str) -> dict:
    reply = _send({"type": "zalo_tong_quan"}, login, "zalo_tong_quan", v7_hoi.PING_SECONDS)
    try:
        rows = reply.get("cuoc")
        if not isinstance(rows, list) or len(rows) > 200:
            raise ValueError("chats shape")
        return {"tinh_trang": _status(reply.get("tinh_trang")), "cuoc": [_chat_row(row) for row in rows]}
    except ValueError:
        raise ApiError(*DOWN) from None


def view(query: str, login: str) -> tuple[int, dict]:
    try:
        params = parse_qs(query, keep_blank_values=True, max_num_fields=1)
    except ValueError:
        params = {}
    values = params.get("id", [])
    if set(params) != {"id"} or len(values) != 1:
        raise ApiError(400, "CUOC_SAI", "Mã cuộc không hợp lệ.")
    wanted = chat_id(values[0])
    reply = _send({"type": "zalo_cuoc", "id": wanted}, login, "zalo_cuoc", v7_hoi.PING_SECONDS)
    return 200, {"cuoc": _chat(reply.get("cuoc"), wanted)}


def send(raw: bytes, login: str) -> tuple[int, dict]:
    try:
        body = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        body = None
    if not isinstance(body, dict) or set(body) != {"id", "chu"}:
        raise ApiError(400, "CHU_SAI", "Thiếu cuộc hoặc chữ cần gửi.")
    wanted = chat_id(body["id"])
    text = body["chu"]
    if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT:
        raise ApiError(400, "CHU_SAI", f"Tin phải có chữ và không quá {MAX_TEXT} ký tự.")
    reply = _send({"type": "zalo_gui", "id": wanted, "chu": text}, login, "zalo_gui", SEND_SECONDS)
    return 200, {"da_gui": True, "cuoc": _chat(reply.get("cuoc"), wanted)}
