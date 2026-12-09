"""Lịch sử cuộc hỏi trên trang Hỏi đáp (HOI-MAN-01 mục 7, specs/hoi-web.md): API chuyển cho bộ não qua socket kênh web; các cuộc
nằm ở bộ não (`tools/zalo_bot/cuoc.py`), API không giữ gì.

- `GET /api/v7/hoi/cuoc` → `{"cuoc": [{"id", "tieu_de", "sua", "so_cau"}]}`: cuộc của login này, mới sửa trước.
- `GET /api/v7/hoi/cuoc/xem?id=<16 hex>` → `{"cuoc": {"id", "tieu_de", "sua", "luot": [...]}}`: các lượt của một cuộc để trang vẽ
  lại. API kiểm lại từng lượt như câu trả lời vừa về (`clean_answer`, `clean_man`); lượt sai khuôn thì bỏ lượt đó.
- `POST /api/v7/hoi/cuoc/xoa` `{"id": "<16 hex>"}` → `{"cuoc": [...]}`.
- Mã cuộc do trang đặt đi kèm câu hỏi (`POST /api/v7/hoi` `{"cau_hoi", "cuoc"}`) và mở màn đã ghim (`/api/v7/hoi/ghim/mo`).

Login là người API đã giải (ACCESS-01), không lấy từ thân yêu cầu: không đọc, không xóa được cuộc của login khác. Không đụng DB.
"""

from __future__ import annotations

import json
import re
from urllib.parse import parse_qs

import v7_hoi
from v7_api_validate import ApiError

PATH = "/api/v7/hoi/cuoc"
VIEW_PATH = "/api/v7/hoi/cuoc/xem"
DELETE_PATH = "/api/v7/hoi/cuoc/xoa"
CHAT_ID = re.compile(r"^[0-9a-f]{16}$")
PIN_ID = re.compile(r"^[0-9a-f]{8}$")
MAX_CHATS = 50
MAX_TURNS = 15
MAX_TITLE = 200
DOWN = (503, "CUOC_LOI", "Chưa đọc được các cuộc hỏi đã lưu. Bạn thử lại sau ít phút.")
ERRORS = {
    "khong_co": (404, "CUOC_KHONG_CO", "Không còn cuộc hỏi này (đã xóa hoặc quá 90 ngày)."),
    "tat": (403, "CUOC_TAT", "Ô hỏi đáp chưa bật cho tài khoản này."),
}


def chat_id(value: object) -> str:
    if not isinstance(value, str) or not CHAT_ID.fullmatch(value):
        raise ApiError(400, "CUOC_SAI", "Mã cuộc hỏi không hợp lệ.")
    return value


def _int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value < 10**14


def _rows(value: object) -> list[dict]:
    """Danh sách cuộc bộ não gửi → thân cho trình duyệt; sai khuôn thì `ValueError`."""
    if not isinstance(value, list) or len(value) > MAX_CHATS:
        raise ValueError("chats shape")
    rows = []
    for row in value:
        if (not isinstance(row, dict) or set(row) != {"id", "tieu_de", "sua", "so_cau"} or not isinstance(row["id"], str)
                or not CHAT_ID.fullmatch(row["id"]) or not isinstance(row["tieu_de"], str) or len(row["tieu_de"]) > MAX_TITLE
                or not _int(row["sua"]) or not _int(row["so_cau"])):
            raise ValueError("chat shape")
        rows.append(dict(row))
    return rows


def _steps(value: object) -> list[str]:
    if not isinstance(value, list):
        raise ValueError("steps shape")
    return [name for name in value if isinstance(name, str) and v7_hoi.TOOL.fullmatch(name)][:v7_hoi.MAX_STEPS]


def _thinks(value: object) -> list[dict]:
    """Đoạn nghĩ đã che số ở bộ não: giữ đúng khuôn và trần như lúc câu trả lời vừa về (`v7_hoi.Job._think`)."""
    if not isinstance(value, list):
        raise ValueError("thinks shape")
    kept, used = [], 0
    for row in value[:v7_hoi.MAX_THINKS]:
        if not isinstance(row, dict) or not _int(row.get("sau")) or row["sau"] > v7_hoi.MAX_STEPS or not isinstance(row.get("chu"), str):
            continue
        text = row["chu"].strip()[:v7_hoi.MAX_THINK_CHARS]
        if text and used + len(text) <= v7_hoi.MAX_THINK_TOTAL:
            kept.append({"sau": row["sau"], "chu": text})
            used += len(text)
    return kept


def clean_turn(turn: object) -> dict:
    """Một lượt bộ não gửi → thân cho trình duyệt; sai khuôn thì `ValueError`. Câu trả lời qua đúng các kiểm của câu vừa về."""
    if not isinstance(turn, dict):
        raise ValueError("turn shape")
    question, ref, pin = turn.get("hoi"), turn.get("ref"), turn.get("ghim")
    if (not isinstance(question, str) or not question.strip() or len(question) > v7_hoi.MAX_QUESTION + 200
            or not _int(turn.get("luc")) or not _int(turn.get("tra")) or not isinstance(turn.get("bao_sai"), bool)
            or not (ref is None or (isinstance(ref, str) and v7_hoi.MA.fullmatch(ref)))
            or not (pin is None or (isinstance(pin, str) and PIN_ID.fullmatch(pin)))):
        raise ValueError("turn shape")
    answer = v7_hoi.clean_answer({"v": 1, "type": "web_answer", "ref": ref, "outcome": turn.get("ket_qua"), "text": turn.get("tra_loi"),
                                  "notes": turn.get("ghi_chu"), "link": turn.get("mo"), "man": turn.get("man"),
                                  "viec": turn.get("viec"), "mo_them": turn.get("mo_them")}, ref)
    return {"hoi": question, "luc": turn["luc"], "tra": turn["tra"], "ma": ref if answer["ket_qua"] == "answered" else None,
            **answer, "buoc": _steps(turn.get("buoc")), "nghi": _thinks(turn.get("nghi")), "ghim": pin, "da_bao": turn["bao_sai"]}


def _send(message: dict, login: str, kind: str) -> dict:
    try:
        reply = v7_hoi.HOI.transport({"v": 1, **message, "login": login}, v7_hoi.PING_SECONDS)
        if not isinstance(reply, dict) or reply.get("v") != 1 or reply.get("type") != kind or not isinstance(reply.get("ok"), bool):
            raise ValueError("reply shape")
    except (OSError, ValueError):
        raise ApiError(*DOWN) from None
    if not reply["ok"]:
        raise ApiError(*ERRORS.get(reply.get("loi"), DOWN))
    return reply


def _listed(reply: dict) -> dict:
    try:
        return {"cuoc": _rows(reply.get("cuoc"))}
    except ValueError:
        raise ApiError(*DOWN) from None


def listing(login: str) -> dict:
    return _listed(_send({"type": "web_chats"}, login, "web_chat_list"))


def view(query: str, login: str) -> tuple[int, dict]:
    try:
        params = parse_qs(query, keep_blank_values=True, max_num_fields=1)
    except ValueError:
        params = {}
    values = params.get("id", [])
    if set(params) != {"id"} or len(values) != 1:
        raise ApiError(400, "CUOC_SAI", "Mã cuộc hỏi không hợp lệ.")
    wanted = chat_id(values[0])
    chat = _send({"type": "web_chat", "id": wanted}, login, "web_chat_one").get("cuoc")
    if (not isinstance(chat, dict) or chat.get("id") != wanted or not isinstance(chat.get("tieu_de"), str)
            or not _int(chat.get("sua")) or not isinstance(chat.get("luot"), list)):
        raise ApiError(*DOWN)
    turns = []
    for turn in chat["luot"][-MAX_TURNS:]:
        try:
            turns.append(clean_turn(turn))
        except ValueError:
            continue   # lượt hỏng (bản cũ, sai khuôn): bỏ lượt đó, các lượt khác vẫn hiện
    return 200, {"cuoc": {"id": wanted, "tieu_de": chat["tieu_de"][:MAX_TITLE], "sua": chat["sua"], "luot": turns}}


def delete(raw: bytes, login: str) -> tuple[int, dict]:
    try:
        body = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        body = None
    value = body.get("id") if isinstance(body, dict) and set(body) == {"id"} else None
    return 200, _listed(_send({"type": "web_chat_del", "id": chat_id(value)}, login, "web_chat_list"))
