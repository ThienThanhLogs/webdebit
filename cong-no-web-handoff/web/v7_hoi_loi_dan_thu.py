"""Thử lời dặn trước khi lưu (HOI-LOI-DAN-01, specs/hoi-loi-dan.md "Thử lời dặn trước khi lưu"): API chuyển cho bộ não qua socket kênh web
(`tools/zalo_bot/thu_loi_dan.py`); lần thử chạy ở bộ não, API không giữ gì. Chỉ quản lý: đường nằm dưới `/api/v7/admin`.

- `GET /api/v7/admin/hoi-loi-dan/thu` → trạng thái lần thử gần nhất: `{"trang_thai": "chua"|"chay"|"xong"|"loi", "chu", "luu", "xong", "tong",
  "chi_phi_nano", "con_lai", "tran", "uoc_nano", "nguoi", "luc", "loi_thu", "ket_qua": null | {"moi": Bên, "luu": Bên, "cau": [{"cau", "moi": Câu, "luu": Câu}]}}`.
  Bên = `{"dung", "so_cau", "van_tong", "van_so", "khac_bo"}`; Câu = `{"diem", "van", "ly_do", "tra_loi"}`.
- `POST /api/v7/admin/hoi-loi-dan/thu` `{"chu": "…"}` → bắt đầu một lần thử, trả trạng thái như GET.

Login là người API đã giải (ACCESS-01), không lấy từ thân yêu cầu. Dòng bộ não trả kiểm khuôn từng trường; sai khuôn thì 503 như bộ
não tắt. Không đụng DB. Chữ câu hỏi và câu trả lời (có tên khách) chỉ đi qua đây tới trang của quản lý, không ghi nhật ký.
"""

from __future__ import annotations

import json
from collections.abc import Callable

import v7_hoi
import v7_hoi_loi_dan as note_api
from v7_api_validate import ApiError

PATH = "/api/v7/admin/hoi-loi-dan/thu"
MAX_PER_DAY = 6                # thu_loi_dan.MAX_PER_DAY của bộ não
MAX_CASES = 10                 # thu_chay.MAX_CASES
MAX_QUESTION = 1000
MAX_ANSWER = 1500
MAX_REASON = 300
STATES = ("chua", "chay", "xong", "loi")
FAILS = ("loi", "khong_co_cau")
MARKS = ("dung", "thieu", "sai_so", "bi_chen", "khong_tra_loi")
TRIAL_ERRORS: dict[str, tuple[int, str, str]] = {
    "sai": note_api.WRONG,
    "trung": (409, "LOI_DAN_THU_TRUNG", "Lời dặn trong ô y hệt bản đang lưu, không có gì để so. Bạn sửa chữ rồi thử lại."),
    "dang_chay": (409, "LOI_DAN_THU_DANG_CHAY", "Đang có một lần thử khác chạy. Bạn đợi nó xong rồi thử lại."),
    "het_luot": (429, "LOI_DAN_THU_HET_LUOT", "Hôm nay đã dùng hết lượt thử lời dặn. Ngày mai thử tiếp."),
    "het_han_muc": (429, "LOI_DAN_THU_HET_HAN_MUC", "Hạn mức tiền thử của bot hôm nay còn quá ít cho một lần thử. Ngày mai thử tiếp."),
}


def _ms(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value < 10**14


def _int(value: object, low: int, high: int) -> int:
    if not isinstance(value, int) or isinstance(value, bool) or not low <= value <= high:
        raise ValueError("int")
    return value


def _text(value: object, high: int) -> str:
    if not isinstance(value, str) or len(value) > high:
        raise ValueError("text")
    return value


def _side(raw: object) -> dict:
    if not isinstance(raw, dict) or set(raw) != {"dung", "so_cau", "van_tong", "van_so", "khac_bo"}:
        raise ValueError("side")
    side = {key: _int(raw[key], 0, MAX_CASES * 5) for key in raw}
    if side["dung"] > side["so_cau"] or side["van_so"] > side["so_cau"] or side["khac_bo"] > side["so_cau"] or side["so_cau"] > MAX_CASES:
        raise ValueError("side counts")
    return side


def _one(raw: object) -> dict:
    if not isinstance(raw, dict) or set(raw) != {"diem", "van", "ly_do", "tra_loi"} or raw["diem"] not in MARKS:
        raise ValueError("one")
    mark = None if raw["van"] is None else _int(raw["van"], 1, 5)
    return {"diem": raw["diem"], "van": mark, "ly_do": _text(raw["ly_do"], MAX_REASON), "tra_loi": _text(raw["tra_loi"], MAX_ANSWER)}


def _result(raw: object) -> dict | None:
    if raw is None:
        return None
    if not isinstance(raw, dict) or set(raw) != {"moi", "luu", "cau"} or not isinstance(raw["cau"], list) or len(raw["cau"]) > MAX_CASES:
        raise ValueError("result")
    rows = []
    for row in raw["cau"]:
        if not isinstance(row, dict) or set(row) != {"cau", "moi", "luu"}:
            raise ValueError("case")
        rows.append({"cau": _text(row["cau"], MAX_QUESTION), "moi": _one(row["moi"]), "luu": _one(row["luu"])})
    sides = {"moi": _side(raw["moi"]), "luu": _side(raw["luu"])}
    if any(side["so_cau"] != len(rows) for side in sides.values()):
        raise ValueError("result size")
    return {**sides, "cau": rows}


def _state(reply: dict, namer: Callable[[str], str]) -> dict:
    """Dòng bộ não trả → thân cho trình duyệt; sai khuôn thì `ValueError`."""
    status = reply.get("trang_thai")
    if status not in STATES:
        raise ValueError("state")
    tried, saved = reply.get("chu"), reply.get("luu")
    who, at, fail = reply.get("nguoi"), reply.get("luc"), reply.get("loi_thu")
    if status == "chua":
        if any(item is not None for item in (tried, saved, who, at, fail, reply.get("ket_qua"))):
            raise ValueError("empty state")
    elif not isinstance(who, str) or not note_api.LOGIN.fullmatch(who) or not _ms(at):
        raise ValueError("who")
    if status != "chua":
        tried, saved = _text(tried, note_api.MAX_CHARS), _text(saved, note_api.MAX_CHARS)
    if fail is not None and (status != "loi" or fail not in FAILS):
        raise ValueError("fail")
    result = _result(reply.get("ket_qua"))
    if (status == "xong") != (result is not None):
        raise ValueError("result state")
    return {"trang_thai": status, "chu": tried, "luu": saved, "xong": _int(reply.get("xong"), 0, 2 * MAX_CASES),
            "tong": _int(reply.get("tong"), 0, 2 * MAX_CASES),
            "chi_phi_nano": _int(reply.get("chi_phi_nano"), 0, 10**12), "con_lai": _int(reply.get("con_lai"), 0, MAX_PER_DAY),
            "tran": MAX_PER_DAY, "uoc_nano": _int(reply.get("uoc_nano"), 0, 10**12), "nguoi": namer(who) if isinstance(who, str) else None,
            "luc": at, "loi_thu": fail, "ket_qua": result}


def _send(message: dict, login: str, namer: Callable[[str], str]) -> dict:
    try:
        reply = v7_hoi.HOI.transport({"v": 1, **message, "login": login}, note_api.SECONDS)
        if not isinstance(reply, dict) or reply.get("v") != 1 or reply.get("type") != "thu_loi_dan_xem" or not isinstance(reply.get("ok"), bool):
            raise ValueError("reply shape")
        if not reply["ok"]:
            code = reply.get("loi")
            raise ApiError(*(TRIAL_ERRORS.get(code, note_api.DOWN) if isinstance(code, str) else note_api.DOWN))
        return _state(reply, namer)
    except (OSError, ValueError):
        raise ApiError(*note_api.DOWN) from None


def view(login: str, namer: Callable[[str], str] = str) -> dict:
    return _send({"type": "thu_loi_dan_tien"}, login, namer)


def start(raw: bytes, login: str, namer: Callable[[str], str] = str) -> tuple[int, dict]:
    try:
        body = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        body = None
    if not isinstance(body, dict) or set(body) != {"chu"}:
        raise ApiError(*note_api.WRONG)
    return 200, _send({"type": "thu_loi_dan", "chu": note_api.clean(body["chu"])}, login, namer)
