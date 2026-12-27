"""Phiếu thu nháp của bot trên trang Hỏi đáp (HOI-LAM-01 mục 1, specs/hoi-web.md): người hỏi muốn ghi phiếu thu thì bot soạn
sẵn phiếu, trang hiện nút mở Sổ khách với khung Ghi phiếu thu đã điền (đường điền sẵn của PHIEU-WEB-01 mục 4). Bot không ghi gì:
người hỏi kiểm lại trong khung rồi tự bấm Xem lại, Ghi. Chỉ kênh web có công cụ này.

Model không gõ số và không chọn sổ bằng tay:
- `khach` trỏ tới một mục có `khach_id` trong kết quả công cụ của câu này (`tim_khach`, `danh_sach_khach`…); kết quả tìm còn
  `can_chon` (nhiều sổ khớp, tên chưa chắc) thì từ chối, như `BookGate`.
- `so_tien` là chỗ một trường tiền dương trong kết quả (số đọc từ ảnh `doc_anh`), hoặc chữ số của đúng số tiền người hỏi đã gõ
  trong câu ("5 triệu", "5.000.000", "5tr").
- `ngay` (tùy chọn) là chỗ một trường ngày trong kết quả, không sau hôm nay giờ VN; trống thì ô ngày trong khung để trống, người hỏi gõ ngày.
Tham chiếu tự lấy từ ảnh khi số tiền đọc từ ảnh (nội dung, mã giao dịch), không thì trống.

Mỗi câu tối đa `MAX_DRAFTS` phiếu (một lần chuyển chia nhiều sổ); gọi lại cho cùng sổ thì phiếu sau thay phiếu trước. Kết quả
trả model là một kết quả tN như công cụ khác, để câu trả lời trích `{tN.so_tien_vnd}`, `{tN.ten}` qua bộ kiểm số.

    {"loai": "phieu_thu", "khach_id": 12, "ten": "…", "so_tien_vnd": "5000000", "ngay": "2026-12-08" | null, "tham_chieu": "…"}
"""

from __future__ import annotations

import datetime as dt
import re
import unicodedata

from . import verify

NAME = "phieu_thu_nhap"
KIND = "phieu_thu"
MAX_DRAFTS = 4
MAX_VND = 1_000_000_000_000    # một số tiền không quá một nghìn tỷ đồng (SOAT-TIEN-01 (1))
MAX_REFERENCE = 200
PATH = re.compile(r"^t(\d{1,2})((?:\.[A-Za-z0-9_]{1,40}){0,6})$")
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
DIGITS = re.compile(r"^[1-9]\d{0,12}$")
BARE = re.compile(r"(?<![\d.,])\d{4,13}(?![\d.,])")   # số trơn người hỏi gõ, "thu 5000000"
# Mã khách không được dính vào số tiền đứng sau nó (`_apart`).
CODE = re.compile(r"(?<!\w)([^\W\d_]+)\d+(?:[.,]\s*|\s+)(?=\d)")   # "hth907,500tr", "khách907 500.000"
UNIT = r"(?:tr(?:iệu|ieu|đ|d)?|t[ỷy]|t[ỉi]|ngh[ìi]n|ng[àa]n|k|m|b)(?![^\W\d_])"
PAIR = re.compile(rf"(?<![\w.,/])(\d{{1,3}}) (?=\d{{3}}(?:(?P<nhom>[.,]\d{{3}})|(?P<cach>(?: \d{{3}})+(?!\d))|(?P<don_vi>\s*{UNIT})))", re.IGNORECASE)
WHO = re.compile(r"(?<!\w)(?:kh[áa]ch(?:\s+h[àa]ng)?|kh|s[ổốo]|m[ãa](?:\s+s[ốo])?|ng[àa]y|th[áa]ng)\s*$", re.IGNORECASE)
NAME_KEYS = ("ten", "display_name", "name", "customer_name")
ID_KEYS = ("khach_id", "customer_id")
REFERENCE_KEYS = ("noi_dung", "ma_giao_dich")
TIP = ("Trang hiện nút «Mở sổ để ghi» dưới câu trả lời: Sổ khách mở với khung Ghi phiếu thu đã điền sẵn. Bot CHƯA ghi gì. "
       "Câu trả lời nói rõ phiếu mới là nháp, người hỏi kiểm khách, ngày, số tiền rồi tự bấm Xem lại, Ghi; không nói đã ghi.")

TOOL = {
    "name": NAME,
    "description": (
        "Chỉ trên trang Hỏi đáp của web. Người hỏi muốn ghi phiếu thu (\"ghi phiếu thu 5 triệu cho khách A\", gửi ảnh chuyển khoản "
        "và nhờ ghi): bot KHÔNG ghi được sổ, mà soạn phiếu nháp để người hỏi tự ghi. Tìm sổ trước (`tim_khach`; nhiều sổ khớp thì "
        "hỏi lại, không soạn). `khach`: chỗ mục có khach_id (ví dụ t1.khach.0). `so_tien`: chỗ trường tiền đọc từ ảnh (ví dụ "
        "t1.so_tien_vnd), hoặc chữ số của đúng số tiền người hỏi gõ trong câu (\"5 triệu\" → \"5000000\"); không tự đặt số. `ngay` "
        "(tùy chọn): chỗ trường ngày, ví dụ ngày trong ảnh; không có thì để trống. Một lần chuyển chia nhiều sổ: mỗi sổ một lần "
        "gọi. Trang hiện nút mở Sổ khách với khung Ghi phiếu thu điền sẵn; người hỏi kiểm lại rồi tự bấm Ghi."),
    "input_schema": {
        "type": "object",
        "properties": {
            "khach": {"type": "string", "description": "Chỗ một mục có khach_id, dạng tN.duong (ví dụ t1.khach.0)."},
            "so_tien": {"type": "string", "description": "Chỗ trường tiền (tN.…_vnd) hoặc chữ số số tiền người hỏi đã gõ."},
            "ngay": {"type": "string", "description": "Tùy chọn: chỗ trường ngày (tN.…ngay)."},
        },
        "required": ["khach", "so_tien"],
        "additionalProperties": False,
    },
}


class DraftError(ValueError):
    """Mã lỗi ngắn trả lại model."""


def _at(path: object, results: list[dict]) -> tuple[dict, list[str], object]:
    """Chỗ `tN.a.b` → (kết quả gốc tN, các khóa, giá trị). Sai chỗ thì `DraftError`."""
    match = PATH.fullmatch(path) if isinstance(path, str) else None
    if match is None or not 1 <= int(match.group(1)) <= len(results):
        raise DraftError(f"cho_sai «{path}»")
    root = results[int(match.group(1)) - 1]
    keys = [key for key in match.group(2).split(".") if key]
    node: object = root
    for key in keys:
        if isinstance(node, list) and key.isdigit() and int(key) < len(node):
            node = node[int(key)]
        elif isinstance(node, dict) and key in node:
            node = node[key]
        else:
            raise DraftError(f"cho_khong_co «{path}»")
    return root, keys, node


def _book(path: object, results: list[dict]) -> tuple[int, str]:
    root, _keys, item = _at(path, results)
    if root.get("can_chon") is True:
        raise DraftError("chua_chon_so (nhiều sổ khớp hay tên chưa chắc: hỏi người dùng muốn sổ nào, chưa soạn phiếu)")
    if not isinstance(item, dict):
        raise DraftError("khach_phai_la_mot_muc (chỗ trỏ tới một mục có khach_id, ví dụ t1.khach.0)")
    book = next((item[key] for key in ID_KEYS if type(item.get(key)) is int and item[key] > 0), None)
    name = next((item[key].strip() for key in NAME_KEYS if isinstance(item.get(key), str) and item[key].strip()), None)
    if book is None or name is None:
        raise DraftError("khach_thieu_ma_hay_ten")
    return book, name[:200]


def _apart(question: str) -> str:
    """Câu người hỏi với mã khách tách khỏi số tiền đứng sau. Ở đây đọc thừa một số là cho phép soạn phiếu với số đó (khác bộ kiểm câu trả lời, đọc thừa
    chỉ chặn), nên chỗ không chắc thì bỏ cả hai số để bot hỏi lại: "907 500tr" có thể là khách 907 hay 1.500 triệu viết cách."""
    text = unicodedata.normalize("NFC", question)
    text = CODE.sub(lambda m: m[0] if verify.about_money(m[1]) else f"{m[1]} ; ", text)

    def split(match: re.Match[str]) -> str:
        named = WHO.search(text, 0, match.start()) is not None
        if match["cach"] and (not named or text.startswith("000", match.end())):
            return match[0]   # "thu 907 500 000", "khách 500 000 000": một số viết cách
        return f"{match[1]} ; " if named or match["nhom"] else f"{match[1]} ; X"   # X dính vào số sau: thành mã, không phải tiền

    return PAIR.sub(split, text)


def _typed(question: str) -> set[int]:
    """Số tiền người hỏi gõ trong câu: có đơn vị hay nhóm chữ số (bộ kiểm số đọc), hoặc số trơn từ 4 chữ số."""
    question = _apart(question)
    return verify.typed_amounts(question) | {int(raw) for raw in BARE.findall(question)}


def _amount(raw: object, results: list[dict], question: str) -> tuple[int, dict | None]:
    """→ (số tiền, kết quả ảnh nếu số đọc từ ảnh)."""
    if isinstance(raw, str) and raw.startswith("t") and PATH.fullmatch(raw):
        root, keys, value = _at(raw, results)
        if not keys or not keys[-1].endswith("_vnd"):
            raise DraftError("so_tien_phai_la_truong_tien (…_vnd)")
        if isinstance(value, str) and DIGITS.fullmatch(value):
            value = int(value)
        if type(value) is not int:
            raise DraftError("so_tien_trong (ảnh chưa đọc được số tiền: hỏi người dùng số tiền)")
        image = root if "so_tien_vnd" in root and "ma_giao_dich" in root else None
        amount = value
    else:
        text = raw.replace(".", "").replace(",", "").replace(" ", "") if isinstance(raw, str) else ""
        if not DIGITS.fullmatch(text):
            raise DraftError("so_tien_sai (chỗ trường tiền hay chữ số)")
        amount, image = int(text), None
        if amount not in _typed(question):
            raise DraftError("so_tien_khong_co_trong_cau (chỉ dùng số tiền người hỏi đã gõ hay số trong kết quả, không tự đặt)")
    if not 0 < amount <= MAX_VND:
        raise DraftError("so_tien_ngoai_khoang (phải dương, không quá một nghìn tỷ đồng)")
    return amount, image


def _day(raw: object, results: list[dict], today: dt.date) -> str | None:
    if raw is None or raw == "":
        return None
    _root, keys, value = _at(raw, results)
    if not keys or verify.field_kind(keys[-1]) != "date" or not isinstance(value, str) or not DAY.fullmatch(value[:10]):
        raise DraftError("ngay_phai_la_truong_ngay (YYYY-MM-DD)")
    try:
        day = dt.date.fromisoformat(value[:10])
    except ValueError:
        raise DraftError("ngay_sai") from None
    if day > today:
        raise DraftError("ngay_sau_hom_nay (phiếu thu không ghi ngày tương lai)")
    return day.isoformat()


def _reference(image: dict | None) -> str:
    if image is None:
        return ""
    parts = [image[key].strip() for key in REFERENCE_KEYS if isinstance(image.get(key), str) and image[key].strip()]
    return (" · ".join(parts) + " (ảnh Hỏi đáp)")[:MAX_REFERENCE] if parts else "Ảnh Hỏi đáp"


def build(args: object, results: list[dict], question: str, today: dt.date) -> tuple[dict | None, dict]:
    """Tham số của model → (phiếu nháp cho trang, kết quả trả model). Sai thì phiếu None và kết quả có `loi`, `goi_y`."""
    try:
        if not isinstance(args, dict) or not set(args) <= {"khach", "so_tien", "ngay"}:
            raise DraftError("tham_so_sai")
        book, name = _book(args.get("khach"), results)
        amount, image = _amount(args.get("so_tien"), results, question)
        day = _day(args.get("ngay"), results, today)
    except DraftError as error:
        return None, {"loi": str(error), "goi_y": "sửa tham số rồi gọi lại, hoặc hỏi lại người dùng"}
    draft = {"loai": KIND, "khach_id": book, "ten": name, "so_tien_vnd": str(amount), "ngay": day, "tham_chieu": _reference(image)}
    reply = {"phieu_nhap": True, "khach_id": book, "ten": name, "so_tien_vnd": str(amount), "ngay": day, "goi_y": TIP}
    return draft, reply


def run(args: object, results: list[dict], question: str, today: dt.date, drafts: list[dict]) -> tuple[dict, bool]:
    """Một lần gọi công cụ: soạn phiếu, đưa vào `drafts` của câu (cùng sổ thì thay phiếu trước). → (kết quả trả model, có lỗi)."""
    draft, reply = build(args, results, question, today)
    if draft is None:
        return reply, True
    for index, held in enumerate(drafts):
        if held["khach_id"] == draft["khach_id"]:
            drafts[index] = draft
            return reply, False
    if len(drafts) >= MAX_DRAFTS:
        return {"loi": f"qua_{MAX_DRAFTS}_phieu", "goi_y": "mỗi câu tối đa 4 phiếu nháp"}, True
    drafts.append(draft)
    return reply, False
