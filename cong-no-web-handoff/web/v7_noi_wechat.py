"""Nối WeChat từ web (WECHAT-BOT-01 mục 8, specs/noi-wechat.md): API chuyển cho bộ não bot WeChat qua socket kênh web của nó. Ai được
dùng, ai đang nối nằm ở bộ não (`tools/zalo_bot/noi_wechat.py`), API không giữ gì, không đụng DB.

- `GET /api/v7/noi-wechat` → `{"duoc", "kenh", "noi", "phien"}` của login đang xem. `noi` là WeChat đang nối (`luc`, `co_dinh`, `tt`,
  `het_phien`, `tin_cuoi`) hay null; `phien` là lượt quét đang chờ (`tt`, `ma`: chữ phải vẽ thành QR, `loi`) hay null.
- `POST /api/v7/noi-wechat` `{"viec": "bat_dau"|"thoi"|"go"}` → như GET sau khi làm.
- `GET /api/v7/admin/noi-wechat` (chỉ quản lý) → `{"nguoi": [...], "kenh", "tien_nano_usd", "tran_nano_usd"}`: mọi người vào được web,
  kèm người bộ não còn giữ mà không vào được web nữa (`vao_web` false).
- `POST /api/v7/admin/noi-wechat` `{"ai": "<login>", "bat": true|false}` → như GET sau khi đổi. Tắt thì gỡ luôn WeChat của người đó.

Login là login API đã giải (ACCESS-01), không lấy từ thân yêu cầu: mã QR chỉ trả cho người đã xin, và người quét được ghép với đúng
login đó. Dòng bộ não trả qua lại các kiểm khuôn dưới đây; sai khuôn thì 503 như bộ não không chạy.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any

import v7_access
import v7_hoi
from v7_api_validate import ApiError

PATH = "/api/v7/noi-wechat"
ADMIN_PATH = "/api/v7/admin/noi-wechat"
SOCKET_ENV = "WEBDEBIT_WECHAT_SOCKET"
SOCKET_FILE = "/run/v7-wechat-web/web.sock"
SECONDS = 10
MAX_PEOPLE = 300
WORK = {"bat_dau": "noi_bat_dau", "thoi": "noi_thoi", "go": "noi_go"}
LINK = re.compile(r"^[!-~]{1,400}$")   # protocol.QR_LINK của bộ não
STATES = ("connecting", "online", "login_required", "login_pending", "kicked", "offline", "error", "sandbox_missing")   # protocol.STATES
SCANS = ("cho_ma", "cho_quet", "da_quet", "loi")
REASONS = ("het_gio", "dong", "chua_duoc", "nick_khac", "ghi", "loi")
DOWN = (503, "BOT_WECHAT_TAT", "Bot WeChat chưa chạy hoặc không trả lời. Bạn thử lại sau ít phút.")
ERRORS = {
    "chua_duoc": (403, "NOI_CHUA_DUOC", "Bạn chưa được bật bot WeChat. Nhờ quản lý bật ở trang Nối WeChat."),
    "kenh": (503, "KENH_WECHAT_TAT", "Kênh WeChat đang không chạy, chưa tạo được mã. Bạn thử lại sau ít phút."),
    "dong": (409, "NOI_DONG", "Đang có nhiều người cùng quét mã. Đợi một phút rồi bấm lại."),
    "co_dinh": (409, "NOI_CO_DINH", "Người này được thêm trong cấu hình máy chủ, trang không đổi được."),
    "ghi": (500, "NOI_GHI_LOI", "Bot chưa lưu được. Bạn thử lại."),
}
TRANSPORT = v7_hoi.unix_transport(os.environ.get(SOCKET_ENV) or SOCKET_FILE)


def _int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value < 10**14


def _shape(ok: bool) -> None:
    if not ok:
        raise ValueError("shape")


def _link(value: Any) -> dict | None:
    if value is None:
        return None
    _shape(isinstance(value, dict) and (value.get("luc") is None or _int(value["luc"])) and value.get("tt") in STATES
           and isinstance(value.get("co_dinh"), bool) and isinstance(value.get("het_phien"), bool)
           and (value.get("tin_cuoi") is None or _int(value["tin_cuoi"])))
    return {name: value[name] for name in ("luc", "co_dinh", "tt", "het_phien", "tin_cuoi")}


def _scan(value: Any) -> dict | None:
    if value is None:
        return None
    _shape(isinstance(value, dict) and value.get("tt") in SCANS)
    code, reason = value.get("ma"), value.get("loi")
    _shape((isinstance(code, str) and LINK.fullmatch(code) is not None) if value["tt"] == "cho_quet" else code is None)
    _shape(reason in REASONS if value["tt"] == "loi" else reason is None)
    return {"tt": value["tt"], "ma": code, "loi": reason}


def _send(kind: str, login: str, part: str, read, **extra) -> dict:
    """Gửi một dòng cho bộ não, trả phần `part` của câu trả lời đã qua `read`."""
    try:
        reply = TRANSPORT({"v": 1, "type": kind, **extra, "login": login}, SECONDS)
        _shape(isinstance(reply, dict) and reply.get("v") == 1 and reply.get("type") == kind and isinstance(reply.get("ok"), bool))
        if reply["ok"]:
            return read(reply.get(part))
    except (OSError, ValueError, KeyError, TypeError):
        raise ApiError(*DOWN) from None
    code = reply.get("loi")
    raise ApiError(*(ERRORS.get(code, DOWN) if isinstance(code, str) else DOWN))


def _mine(value: dict) -> dict:
    _shape(isinstance(value["duoc"], bool) and isinstance(value["kenh"], bool))
    return {"duoc": value["duoc"], "kenh": value["kenh"], "noi": _link(value["noi"]), "phien": _scan(value["phien"])}


def _everyone(value: dict) -> dict:
    _shape(isinstance(value["kenh"], bool) and _int(value["tien_nano_usd"]) and _int(value["tran_nano_usd"])
           and isinstance(value["nguoi"], list) and len(value["nguoi"]) <= MAX_PEOPLE)
    people = {}
    for row in value["nguoi"]:
        _shape(isinstance(row["login"], str) and isinstance(row["co_dinh"], bool) and (row["boi"] is None or isinstance(row["boi"], str))
               and (row["luc"] is None or _int(row["luc"])))
        people[row["login"]] = {"co_dinh": row["co_dinh"], "boi": row["boi"], "luc": row["luc"], "noi": _link(row["noi"])}
    return {**{name: value[name] for name in ("kenh", "tien_nano_usd", "tran_nano_usd")}, "nguoi": people}


def _body(raw: bytes, keys: set[str]) -> dict:
    try:
        body = json.loads(raw)
    except ValueError:
        body = None
    if not isinstance(body, dict) or set(body) != keys:
        raise ApiError(400, "INVALID_REQUEST", "Dữ liệu gửi không hợp lệ.")
    return body


def mine(actor: str) -> dict:
    return _send("noi_xem", actor, "toi", _mine)


def work(raw: bytes, actor: str) -> tuple[int, dict]:
    body = _body(raw, {"viec"})
    if not isinstance(body["viec"], str) or body["viec"] not in WORK:
        raise ApiError(400, "INVALID_REQUEST", "Dữ liệu gửi không hợp lệ.")
    return 200, _send(WORK[body["viec"]], actor, "toi", _mine)


def _joined(state: dict, users: list[dict]) -> dict:
    """Người vào được web (trang Người dùng) ghép với người bộ não giữ; người đã bị bỏ khỏi web vẫn hiện để gỡ WeChat."""
    left = dict(state["nguoi"])
    nobody = {"co_dinh": False, "boi": None, "luc": None, "noi": None}
    rows = [{"login": user["login"], "ten": user["name"], "vai_tro": user["role"], "me": user["me"], "vao_web": True, "duoc": user["login"] in left,
             **left.pop(user["login"], nobody)} for user in users]
    rows += [{"login": login, "ten": None, "vai_tro": None, "me": False, "vao_web": False, "duoc": True, **row} for login, row in left.items()]
    return {**state, "nguoi": rows}


def everyone(actor: str) -> dict:
    users = v7_access.view_users(actor)["users"]
    return _joined(_send("noi_ds", actor, "ds", _everyone), users)


def allow(raw: bytes, actor: str) -> tuple[int, dict]:
    body = _body(raw, {"ai", "bat"})
    if not isinstance(body["ai"], str) or not isinstance(body["bat"], bool):
        raise ApiError(400, "INVALID_REQUEST", "Dữ liệu gửi không hợp lệ.")
    who = v7_access.normalize_login(body["ai"])
    users = v7_access.view_users(actor)["users"]
    if body["bat"] and all(user["login"] != who for user in users):
        raise ApiError(404, "NOI_KHONG_CO", "Người này chưa vào được web. Thêm ở trang Người dùng trước.")
    return 200, _joined(_send("noi_quyen", actor, "ds", _everyone, ai=who, bat=body["bat"]), users)
