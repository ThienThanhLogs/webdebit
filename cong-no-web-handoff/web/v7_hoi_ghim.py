"""Ghim màn trên trang Hỏi đáp (HOI-MAN-01 mục 5, specs/hoi-web.md): API chuyển cho bộ não qua socket kênh web; danh sách ghim
nằm ở bộ não (`tools/zalo_bot/ghim.py`), API không giữ gì của ghim.

- `GET /api/v7/hoi/ghim` → `{"ghim": [{"id", "tieu_de", "loai", "luc"}]}`: màn đã ghim của login này, cũ trước mới sau.
- `POST /api/v7/hoi/ghim` `{"ma": "<16 hex>"}` → `{"id": "<8 hex>", "ghim": […]}`: ghim màn của một câu đã trả lời cho chính login này.
  Bộ não giữ màn gần nhất theo login, cả qua lần khởi động lại, và tự từ chối mã không có trong danh sách của login đó; API chỉ
  chặn sớm mã đang tra dở hay mã nó biết là của login khác. Mã câu ở RAM của API mất khi API khởi động lại (Deploy hao), nên
  không thấy mã thì vẫn chuyển cho bộ não. Màn đã ghim rồi thì trả mã cũ.
- `POST /api/v7/hoi/ghim/bo` `{"id": "<8 hex>"}` → `{"ghim": […]}`.
- `POST /api/v7/hoi/ghim/mo` `{"id": "<8 hex>"}` → `{"ma": "…"}` như một câu hỏi: bộ não tra lại số mới rồi dựng màn; trình duyệt
  hỏi kết quả ở `/api/v7/hoi/tra-loi` như mọi câu.

Login là người API đã giải (ACCESS-01), không lấy từ thân yêu cầu. Không đụng DB hay sổ.
"""

from __future__ import annotations

import json
import re

import v7_hoi
from v7_api_validate import ApiError

PATH = "/api/v7/hoi/ghim"
UNPIN_PATH = "/api/v7/hoi/ghim/bo"
OPEN_PATH = "/api/v7/hoi/ghim/mo"
PIN_ID = re.compile(r"^[0-9a-f]{8}$")
MAX_PINS = 12
DOWN = (503, "GHIM_LOI", "Chưa đọc được màn đã ghim. Bạn thử lại sau ít phút.")
ERRORS = {
    "khong_con": (409, "GHIM_KHONG_CON", "Màn này đã cũ (đã qua 10 câu hoặc quá một ngày). Bạn hỏi lại rồi ghim."),
    "day": (409, "GHIM_DAY", f"Đã ghim đủ {MAX_PINS} màn. Bỏ ghim một màn ở màn chào rồi ghim lại."),
    "tat": (403, "GHIM_TAT", "Ô hỏi đáp chưa bật cho tài khoản này."),
    "anh": (409, "GHIM_ANH", "Màn này dựng từ ảnh gửi kèm. Ảnh không được lưu nên không ghim được."),   # HOI-MAN-01 mục 9
}


def _field(raw: bytes, key: str, pattern: re.Pattern) -> str:
    try:
        body = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        body = None
    value = body.get(key) if isinstance(body, dict) and set(body) == {key} else None
    if not isinstance(value, str) or not pattern.fullmatch(value):
        raise ApiError(400, "GHIM_SAI", "Mã màn không hợp lệ.")
    return value


def _rows(value: object) -> list[dict]:
    """Danh sách ghim bộ não gửi → thân cho trình duyệt; sai khuôn thì `ValueError`."""
    if not isinstance(value, list) or len(value) > MAX_PINS:
        raise ValueError("pins shape")
    rows = []
    for row in value:
        if (not isinstance(row, dict) or set(row) != {"id", "tieu_de", "loai", "luc"} or not isinstance(row["id"], str)
                or not PIN_ID.fullmatch(row["id"]) or not all(isinstance(row[key], str) and len(row[key]) <= 200 for key in row)):
            raise ValueError("pin shape")
        rows.append(dict(row))
    return rows


def _send(message: dict, login: str) -> tuple[dict, list[dict]]:
    try:
        reply = v7_hoi.HOI.transport({"v": 1, **message, "login": login}, v7_hoi.PING_SECONDS)
        if not isinstance(reply, dict) or reply.get("v") != 1 or reply.get("type") != "web_pinned" or not isinstance(reply.get("ok"), bool):
            raise ValueError("reply shape")
        if not reply["ok"]:
            raise ApiError(*ERRORS.get(reply.get("loi"), DOWN))
        return reply, _rows(reply.get("ghim"))
    except (OSError, ValueError):
        raise ApiError(*DOWN) from None


def listing(login: str) -> dict:
    _reply, rows = _send({"type": "web_pins"}, login)
    return {"ghim": rows}


def pin(raw: bytes, login: str) -> tuple[int, dict]:
    ma = _field(raw, "ma", v7_hoi.MA)
    hoi = v7_hoi.HOI
    with hoi.lock:
        hoi._prune(hoi.clock())
        done, job = hoi.answered.get(ma), hoi.jobs.get(ma)
    if job is not None or (done is not None and done.login != login):   # đang tra dở, hay mã của login khác
        raise ApiError(404, "HOI_KHONG_CO", "Không có câu trả lời này để ghim. Bạn hỏi lại rồi ghim.")
    reply, rows = _send({"type": "web_pin", "ref": ma}, login)
    pin_id = reply.get("id")
    if not isinstance(pin_id, str) or not PIN_ID.fullmatch(pin_id):
        raise ApiError(*DOWN)
    return 200, {"id": pin_id, "ghim": rows}


def unpin(raw: bytes, login: str) -> tuple[int, dict]:
    _reply, rows = _send({"type": "web_unpin", "id": _field(raw, "id", PIN_ID)}, login)
    return 200, {"ghim": rows}


def open_pin(raw: bytes, login: str) -> tuple[int, dict]:
    """Thân `{"id"[, "cuoc"]}`: `cuoc` là mã cuộc trang Hỏi đáp đặt (HOI-MAN-01 mục 7), màn mở ra thành một lượt của cuộc đó."""
    try:
        body = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        body = None
    if not isinstance(body, dict) or set(body) not in ({"id"}, {"id", "cuoc"}):
        raise ApiError(400, "GHIM_SAI", "Mã màn không hợp lệ.")
    pin_id = body["id"]
    if not isinstance(pin_id, str) or not PIN_ID.fullmatch(pin_id):
        raise ApiError(400, "GHIM_SAI", "Mã màn không hợp lệ.")
    return v7_hoi.HOI.start(login, {"type": "web_open", "id": pin_id, **v7_hoi.chat_field(body)})
