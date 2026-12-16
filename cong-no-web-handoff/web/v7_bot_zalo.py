"""Trang Bot Zalo (ZALO-BOT-01, specs/bot-zalo-trang.md): API chuyển cho bộ não qua socket kênh web; hộp thư và danh sách cuộc
nằm ở bộ não (`tools/zalo_bot/trang_zalo.py`), API không giữ gì. Chỉ quản lý: tiền tố nằm trong `v7_role.ADMIN_API_PREFIXES`.

- `GET /api/v7/bot-zalo` → `{"tinh_trang": {...}, "cuoc": [{"id", "loai", "ten", "tin_cuoi"}]}`.
- `GET /api/v7/bot-zalo/cuoc?id=<16 hex>` → `{"cuoc": {"id", "loai", "ten", "tin": [...]}}`.
- `POST /api/v7/bot-zalo/gui` `{"id": "<16 hex>", "chu": "…"}` → `{"da_gui": true, "cuoc": {...}}` sau khi kênh báo đã gửi.
- `GET /api/v7/bot-zalo/anh?id=<16 hex>&ma=<64 hex>` → byte ảnh đã lưu của một tin trong cuộc (JPEG, PNG, WebP; loại kiểm lại bằng
  byte đầu ở đây), `nosniff`, cache riêng. Tin ảnh trong `tin[]` có `"anh": {"ma", "tt"}` (`co`, `dang_tai`, `loi`, `het`).
- `GET /api/v7/bot-zalo/nhom` → `{"nhom": [...], "lay_luc", "lich_su": [...]}`: mọi nhóm nick đang ở, nhóm nào bot đang trả lời.
- `POST /api/v7/bot-zalo/nhom` `{"id", "bat": true, "ten": "<gõ đúng tên nhóm>"}` hay `{"id", "bat": false}` → như GET sau khi đổi.
- `GET /api/v7/bot-zalo/cau-hong` → `{"cau": [...], "so_chua", "tu"}`: câu bot trả lời hỏng ở Zalo, WeChat và câu web của chính người xem.

Login người gửi là người API đã giải (ACCESS-01), không lấy từ thân yêu cầu. Không đụng DB. Dòng bộ não trả qua lại các kiểm khuôn
dưới đây; sai khuôn thì 503 như bộ não không chạy.
"""

from __future__ import annotations

import base64
import binascii
import json
import re
from urllib.parse import parse_qs

import v7_hoi
from v7_api_validate import ApiError

PATH = "/api/v7/bot-zalo"
VIEW_PATH = "/api/v7/bot-zalo/cuoc"
SEND_PATH = "/api/v7/bot-zalo/gui"
GROUPS_PATH = "/api/v7/bot-zalo/nhom"
IMAGE_PATH = "/api/v7/bot-zalo/anh"
BAD_PATH = "/api/v7/bot-zalo/cau-hong"
CHAT_ID = re.compile(r"^[0-9a-f]{16}$")
PHOTO_ID = re.compile(r"^[0-9a-f]{64}$")   # mã ảnh bộ não lưu (tools/zalo_bot/anh_luu.REF)
PHOTO_STATES = ("co", "dang_tai", "loi", "het")
# Ảnh bộ não trả: tối đa 1,5 MB như ảnh kênh tải (doc_anh.MAX_BYTES; tầng web không import bộ não), loại nhận theo byte đầu.
IMAGE_HEADS = {"image/jpeg": (b"\xff\xd8\xff",), "image/png": (b"\x89PNG\r\n\x1a\n",), "image/webp": (b"RIFF",)}
IMAGE_SECONDS = 10
IMAGE_REPLY_BYTES = v7_hoi.MAX_IMAGE_B64 + 4096
CODE = re.compile(r"^[a-z_]{1,40}$")
MAX_TEXT = 2000               # một tin Zalo (protocol.MAX_TEXT_OUT của bộ não)
MAX_NAME = 120
MAX_ROWS = 60
SEND_SECONDS = 20             # bộ não chờ kênh tối đa 15 giây
GROUP_SECONDS = 15            # bộ não chờ kênh trả danh sách nhóm tối đa 10 giây
MAX_GROUPS = 600
MAX_HISTORY = 50
MAX_TYPED = 200
GROUP_KEYS = ("id", "ten", "co_ten", "thanh_vien", "bat", "co_dinh", "roi_nhom", "bat_boi", "bat_luc")
BAD_SECONDS = 15              # bộ não đọc lại nhật ký và hộp thư mỗi lần xem
MAX_BAD = 100
BAD_REASONS = ("bao_sai", "chua_chac", "loi", "che", "nhan_sai", "chiu", "hoi_lai")   # cau_hong.REASONS của bộ não
BAD_ERRORS = {"doc": (500, "CAU_HONG_DOC_LOI", "Chưa đọc được nhật ký của bot. Bạn thử lại sau ít phút.")}
STATES = ("connecting", "online", "login_required", "login_pending", "kicked", "offline", "error", "sandbox_missing")   # protocol.STATES
DOWN = (503, "BOT_ZALO_TAT", "Bot Zalo chưa chạy hoặc không trả lời. Bạn thử lại sau ít phút.")
ERRORS = {
    "khong_co": (404, "CUOC_KHONG_CO", "Cuộc này không còn trong danh sách của bot."),
    "kenh": (409, "KENH_KHONG_CHAY", "Kênh Zalo đang không chạy, chưa gửi được. Tin vẫn giữ trong ô."),
    "nhip": (429, "QUA_NHIP", "Cuộc này vừa nhận 6 tin trong một phút. Đợi một phút rồi gửi lại."),
    "zalo": (502, "ZALO_LOI", "Zalo chưa nhận tin. Bạn thử gửi lại."),
}
PHOTO_ERRORS = {
    "khong_co": (404, "ANH_KHONG_CO", "Ảnh này không thuộc cuộc nào trong danh sách của bot."),
    "het": (404, "ANH_HET", "Ảnh này không còn trên máy chủ: đã quá 90 ngày hoặc chưa tải được."),
}
GROUP_ERRORS = {
    "khong_co": (404, "NHOM_KHONG_CO", "Nick Zalo của bot không còn ở nhóm này, hoặc chưa đọc được tên nhóm. Bấm Đọc lại rồi thử lại."),
    "ten_sai": (409, "TEN_NHOM_SAI", "Tên gõ vào chưa đúng tên nhóm. Gõ lại đúng từng chữ, kể cả dấu và chữ hoa."),
    "co_dinh": (409, "NHOM_CO_DINH", "Nhóm này bật trong cấu hình máy chủ, trang không tắt được."),
    "ghi": (500, "NHOM_GHI_LOI", "Bot chưa lưu được lựa chọn. Bạn thử lại."),
}


def _int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value < 10**14


def _ms(value: object) -> bool:
    return value is None or _int(value)


def _text(value: object, limit: int, empty: bool = True) -> bool:
    return (value is None and empty) or (isinstance(value, str) and len(value) <= limit)


def _send(message: dict, login: str, kind: str, timeout: float, errors: dict[str, tuple[int, str, str]] = ERRORS,
          **limit: int) -> dict:
    try:
        reply = v7_hoi.HOI.transport({"v": 1, **message, "login": login}, timeout, **limit)
        if not isinstance(reply, dict) or reply.get("v") != 1 or reply.get("type") != kind or not isinstance(reply.get("ok"), bool):
            raise ValueError("reply shape")
    except (OSError, ValueError):
        raise ApiError(*DOWN) from None
    if not reply["ok"]:
        code = reply.get("loi")
        raise ApiError(*(errors.get(code, DOWN) if isinstance(code, str) else DOWN))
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
    out = {name: row.get(name) for name in ("luc", "chieu", "tu", "ten", "loai", "chu")}
    photo = row.get("anh")
    if (isinstance(photo, dict) and set(photo) == {"ma", "tt"} and isinstance(photo["ma"], str) and PHOTO_ID.fullmatch(photo["ma"])
            and photo["tt"] in PHOTO_STATES):
        out["anh"] = {"ma": photo["ma"], "tt": photo["tt"]}   # mã ảnh sai khuôn thì bỏ mã, tin vẫn hiện như ảnh cũ "[ảnh]"
    return out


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


def image(query: str, login: str) -> tuple[str, bytes]:
    """Ảnh đã lưu của một tin trong cuộc: (loại, byte). Bộ não chỉ trả ảnh có mã nằm trong hộp thư của chính cuộc đó; ở đây kiểm
    lại base64, cỡ và byte đầu khớp loại, sai thì 503 như bộ não không trả lời."""
    try:
        params = parse_qs(query, keep_blank_values=True, max_num_fields=2)
    except ValueError:
        params = {}
    if set(params) != {"id", "ma"} or any(len(values) != 1 for values in params.values()):
        raise ApiError(400, "ANH_SAI", "Mã ảnh không hợp lệ.")
    wanted, ref = chat_id(params["id"][0]), params["ma"][0]
    if not PHOTO_ID.fullmatch(ref):
        raise ApiError(400, "ANH_SAI", "Mã ảnh không hợp lệ.")
    reply = _send({"type": "zalo_anh", "id": wanted, "ma": ref}, login, "zalo_anh", IMAGE_SECONDS, PHOTO_ERRORS,
                  limit=IMAGE_REPLY_BYTES)
    kind, data = reply.get("loai"), reply.get("du_lieu")
    try:
        if kind not in IMAGE_HEADS or not isinstance(data, str) or not 0 < len(data) <= v7_hoi.MAX_IMAGE_B64:
            raise ValueError("image shape")
        body = base64.b64decode(data, validate=True)
        if len(body) > v7_hoi.MAX_IMAGE_BYTES or not body.startswith(IMAGE_HEADS[kind]) or (kind == "image/webp" and body[8:12] != b"WEBP"):
            raise ValueError("image bytes")
    except (binascii.Error, ValueError):
        raise ApiError(*DOWN) from None
    return kind, body


def image_headers(kind: str, length: int) -> tuple[tuple[str, str], ...]:
    """Đầu trả lời của ảnh: loại đã kiểm, không đoán loại, chỉ trình duyệt của người xem giữ (ảnh có thể là chuyển khoản)."""
    return (("Content-Type", kind), ("Content-Length", str(length)), ("Cache-Control", "private, no-store"),
            ("X-Content-Type-Options", "nosniff"), ("Content-Disposition", "inline"), ("Referrer-Policy", "no-referrer"),
            ("Content-Security-Policy", "sandbox; default-src 'none'; frame-ancestors 'none'"))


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


def _group_row(row: object) -> dict:
    if (not isinstance(row, dict) or not isinstance(row.get("id"), str) or not CHAT_ID.fullmatch(row["id"])
            or not _text(row.get("ten"), MAX_NAME, empty=False) or not row["ten"]
            or not all(isinstance(row.get(name), bool) for name in ("co_ten", "bat", "co_dinh", "roi_nhom"))
            or not (row.get("thanh_vien") is None or _int(row["thanh_vien"]))
            or not _text(row.get("bat_boi"), MAX_NAME) or not _ms(row.get("bat_luc"))):
        raise ValueError("group shape")
    return {name: row.get(name) for name in GROUP_KEYS}


def _history_row(row: object) -> dict:
    if (not isinstance(row, dict) or not _int(row.get("luc")) or not _text(row.get("ai"), MAX_NAME, empty=False)
            or not isinstance(row.get("id"), str) or not CHAT_ID.fullmatch(row["id"])
            or not _text(row.get("ten"), MAX_NAME, empty=False) or not isinstance(row.get("bat"), bool)):
        raise ValueError("history shape")
    return {name: row[name] for name in ("luc", "ai", "id", "ten", "bat")}


def _groups(reply: dict) -> dict:
    try:
        rows, history = reply.get("nhom"), reply.get("lich_su")
        if (not isinstance(rows, list) or len(rows) > MAX_GROUPS or not isinstance(history, list) or len(history) > MAX_HISTORY
                or not _ms(reply.get("lay_luc"))):
            raise ValueError("groups shape")
        return {"nhom": [_group_row(row) for row in rows], "lay_luc": reply.get("lay_luc"), "lich_su": [_history_row(row) for row in history]}
    except ValueError:
        raise ApiError(*DOWN) from None


def groups(login: str) -> dict:
    """Mọi nhóm nick của bot đang ở (bộ não hỏi kênh nếu danh sách cũ hơn một phút) và nhóm nào bot đang trả lời."""
    return _groups(_send({"type": "zalo_nhom"}, login, "zalo_nhom", GROUP_SECONDS, GROUP_ERRORS))


def toggle(raw: bytes, login: str) -> tuple[int, dict]:
    """Bật bot cho một nhóm (phải gõ đúng tên nhóm) hay tắt. Bộ não so tên và ghi lịch sử kèm login người bấm."""
    try:
        body = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        body = None
    on = body.get("bat") if isinstance(body, dict) else None
    if not isinstance(body, dict) or not isinstance(on, bool) or set(body) != ({"id", "bat", "ten"} if on else {"id", "bat"}):
        raise ApiError(400, "NHOM_SAI", "Thiếu nhóm hoặc lựa chọn bật/tắt.")
    if not isinstance(body["id"], str) or not CHAT_ID.fullmatch(body["id"]):
        raise ApiError(400, "NHOM_SAI", "Mã nhóm không hợp lệ.")
    message = {"type": "zalo_nhom_doi", "id": body["id"], "bat": on}
    if on:
        typed = body["ten"]
        if not isinstance(typed, str) or not typed.strip() or len(typed) > MAX_TYPED:
            raise ApiError(400, "TEN_NHOM_SAI", "Gõ đúng tên nhóm để xác nhận bật bot.")
        message["ten"] = typed
    return 200, _groups(_send(message, login, "zalo_nhom_doi", GROUP_SECONDS, GROUP_ERRORS))


def _bad_row(row: object) -> dict:
    if (not isinstance(row, dict) or not isinstance(row.get("id"), str) or not CHAT_ID.fullmatch(row["id"]) or not _int(row.get("luc"))
            or row.get("cong") not in ("zalo", "wechat", "web") or row.get("loai") not in ("rieng", "nhom", "web")
            or not _text(row.get("ai"), MAX_NAME) or not _text(row.get("hoi"), MAX_TEXT, empty=False)
            or not _text(row.get("dap"), MAX_TEXT, empty=False) or not _text(row.get("sau"), MAX_TEXT)
            or not isinstance(row.get("ly_do"), list) or not row["ly_do"] or any(name not in BAD_REASONS for name in row["ly_do"])):
        raise ValueError("bad answer shape")
    done = row.get("xong")
    if done is not None and (not isinstance(done, dict) or not _int(done.get("luc")) or not _text(done.get("ghi_chu"), MAX_TYPED)):
        raise ValueError("mark shape")
    return {**{name: row.get(name) for name in ("id", "luc", "cong", "loai", "ai", "hoi", "dap", "ly_do", "sau")},
            "xong": None if done is None else {"luc": done["luc"], "ghi_chu": done.get("ghi_chu")}}


def bad_answers(login: str) -> dict:
    """Câu bot trả lời hỏng hoặc không chắc 14 ngày gần đây; câu chưa xử lý trước. Bộ não tính lại mỗi lần xem."""
    reply = _send({"type": "zalo_cau_hong"}, login, "zalo_cau_hong", BAD_SECONDS, BAD_ERRORS)
    try:
        rows = reply.get("cau")
        if not isinstance(rows, list) or len(rows) > MAX_BAD or not _int(reply.get("so_chua")) or not _int(reply.get("tu")):
            raise ValueError("bad answers shape")
        return {"cau": [_bad_row(row) for row in rows], "so_chua": reply["so_chua"], "tu": reply["tu"]}
    except ValueError:
        raise ApiError(*DOWN) from None
