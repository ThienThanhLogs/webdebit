"""Sửa màn bằng câu hỏi tiếp (HOI-MAN-01 mục 4, specs/hoi-web.md): câu sau dùng lại kết quả tra của câu trước để dựng lại màn.

Sau một câu trả lời trên trang Hỏi đáp, người hỏi hay nói tiếp "bỏ cột ngày", "chỉ lấy khách quá hạn", "xếp theo tháng". Kênh web
giữ kết quả công cụ của câu trả lời gần nhất (RAM, theo login) cùng tham số `dung_man` đã dựng màn. Câu sau mở phiên với các kết
quả đó ở đúng mã t1…tK, nên model chỉ cần gọi lại `dung_man` với tham số sửa; giá trị vẫn lấy thẳng từ kết quả, model không gõ số.

- Model không thấy lại số của kết quả cũ: lượt người dùng chỉ kể khuôn (tên trường, danh sách bao nhiêu dòng) và tham số màn trước.
- Kết quả dùng lại tối đa `REUSE_SECONDS` tính từ lúc tra (câu tiếp của câu tiếp không kéo dài hạn). Quá hạn thì chỉ còn tham số
  màn trước, model phải tra lại rồi mới dựng.
- "Câu mới" (Cuộc mới) xóa cùng ngữ cảnh.
"""

from __future__ import annotations

import datetime as dt
import json
import re
from copy import deepcopy
from dataclasses import dataclass
from zoneinfo import ZoneInfo

from . import verify
from .cong_chon_so import CLOSED
from .tra_truoc import IMAGE

VN = ZoneInfo("Asia/Ho_Chi_Minh")
REUSE_SECONDS = 600          # như STALE_SECONDS của bộ não: số cũ hơn 10 phút thì tra lại
MAX_RESULTS = 24             # 3 câu tiếp nhau, mỗi câu tối đa 8 lần tra
MAX_KEEP_BYTES = 400_000     # RAM mỗi login; quá thì không giữ
MAX_OUTLINE = 700            # ký tự khuôn của một kết quả trong lượt người dùng
MAX_ARGS = 3000              # ký tự tham số màn trước
SKIP_KEYS = frozenset({"trang", "link", "du_lieu_luc", "ghi_chu_bot", "da_cat"})


@dataclass(frozen=True)
class Previous:
    """Kết quả tra và tham số màn của câu trả lời gần nhất. `results` rỗng là đã quá hạn dùng lại, chỉ còn `screen_args`."""

    results: tuple[dict, ...]
    screen_args: dict | None
    at: float                # lúc tra kết quả cũ nhất (giờ máy)
    recipe: tuple = ()       # (công cụ, tham số) của từng kết quả, cùng thứ tự: màn dựng lại từ đây vẫn ghim được


def usable(previous: Previous | None, now: float) -> Previous | None:
    """Màn trước cho câu hỏi lúc `now`: kết quả quá `REUSE_SECONDS` thì bỏ, giữ tham số màn; không còn gì thì None."""
    if previous is None:
        return None
    if now - previous.at <= REUSE_SECONDS:
        return previous
    return Previous((), previous.screen_args, previous.at) if previous.screen_args else None


def keep(results: list[dict], screen_args: dict | None, reused: int, previous: Previous | None, now: float,
         recipe: list | tuple = ()) -> Previous | None:
    """Sau một câu `answered`: giữ gì cho câu sau. Câu có dùng lại kết quả cũ thì giữ hạn của kết quả cũ. Không tra gì thì None. Có kết quả đã
    đóng vì chưa rõ sổ nào (`BookGate.keep`) thì câu sau tra lại: khi đó người hỏi đã nói rõ, hay hỏi việc khác. Riêng kết quả đọc ảnh thì giữ,
    vì ảnh không lưu nên không đọc lại được."""
    if not results:
        return None
    at = previous.at if reused and previous is not None else now
    if any(CLOSED in item for item in results):
        images = [(result, step) for result, step in zip(results, recipe, strict=False) if step[0] == IMAGE]
        if images or screen_args is None:   # mã tN đổi rồi nên tham số màn cũ không dùng được nữa
            return Previous(tuple(result for result, _step in images), None, at, tuple(step for _result, step in images)) if images else None
        return Previous((), screen_args, at)
    kept = tuple(results)
    if len(kept) > MAX_RESULTS or len(json.dumps(kept, ensure_ascii=False, default=str).encode("utf-8")) > MAX_KEEP_BYTES:
        return Previous((), screen_args, at) if screen_args else None
    return Previous(kept, screen_args, at, tuple(recipe))


def _row_keys(rows: list[dict]) -> list[str]:
    keys: dict[str, None] = {}
    for row in rows:
        for key, value in row.items():
            if key == "con_lai":
                continue
            if isinstance(value, dict):
                keys.update({f"{key}.{sub}": None for sub, child in value.items()
                             if not isinstance(child, (dict, list)) and verify.field_kind(sub)})
            elif not isinstance(value, list) and verify.field_kind(key):
                keys[key] = None
    return list(keys)


def _outline(node: dict, depth: int = 0) -> list[str]:
    parts = []
    for key, value in node.items():
        if key in SKIP_KEYS:
            continue
        if isinstance(value, list):
            rows = [row for row in value if isinstance(row, dict) and "con_lai" not in row]
            if rows:
                parts.append(f"{key} (danh sách {len(rows)} dòng: {', '.join(_row_keys(rows)) or 'không có trường lên màn'})")
            elif value and verify.field_kind(key):
                parts.append(f"{key} (danh sách {len(value)} số, .0 tới .{len(value) - 1})")
        elif isinstance(value, dict):
            inner = _outline(value, depth + 1) if depth < 2 else []
            if inner:
                parts.append(f"{key} {{{', '.join(inner)}}}")
        elif verify.field_kind(key):
            parts.append(key)
    return parts


def outline(index: int, result: dict) -> str:
    """Khuôn một kết quả cho model: mã, trang, tên trường lên màn được; không có giá trị nào."""
    page = result.get("trang") if isinstance(result.get("trang"), str) else "kết quả"
    text = f"- t{index} ({page}): {', '.join(_outline(result)) or 'không có trường lên màn'}"
    return text if len(text) <= MAX_OUTLINE else text[:MAX_OUTLINE - 1] + "…"


def _clock(at: float) -> str:
    return dt.datetime.fromtimestamp(at, VN).strftime("%H:%M")


def note(previous: Previous, extra: int = 0) -> str:
    """Phần "màn trước" trong lượt người dùng gửi model (sau các lượt trước, trước câu hỏi mới). `extra`: số kết quả bot đã
    tra sẵn nối sau kết quả dùng lại (`tra_truoc`), để mã của kết quả tra tiếp đúng."""
    args = json.dumps(previous.screen_args, ensure_ascii=False) if previous.screen_args else ""
    args = args if len(args) <= MAX_ARGS else ""
    if not previous.results:
        return ("Màn câu trước (kết quả tra đã quá 10 phút, phải tra lại rồi mới dựng; mã tN trong đó là của câu trước): "
                f"dung_man {args}")
    lines = [f"Kết quả tra của câu trước (lúc {_clock(previous.at)}), dùng lại được với đúng mã, không cần tra lại:",
             *(outline(index, result) for index, result in enumerate(previous.results, 1))]
    if args:
        lines.append(f"Màn câu trước: dung_man {args}")
    seen_pages = set()
    for index, result in reversed(list(enumerate(previous.results, 1))):
        token = result.get("phien_du_lieu")
        if isinstance(token, str):
            if token in seen_pages:
                continue
            seen_pages.add(token)
        if isinstance(result.get("tiep_tu"), int) and result.get("tiep_tu") > 0:
            price = "bang_gia_chi_tiet" in result
            keys = (("khach_id", "phien_du_lieu") if price
                    else ("loc", "xep", "mat_hang", "tre_thang", "so_sanh", "phien_du_lieu"))
            paging = {key: result[key] for key in keys if result.get(key) is not None}
            paging["bo_qua"] = result["tiep_tu"]
            collection, tool = ("bang_gia_chi_tiet", "bang_gia") if price else ("khach", "danh_sach_khach")
            lines.append(f"Xem tiếp t{index}.{collection}: {tool} {json.dumps(paging, ensure_ascii=False)}; "
                         "giữ cùng bộ lọc và thứ tự, dựng màn từ trang tiếp theo. Không yêu cầu mở trang khác.")
    lines.append("Câu hỏi mới sửa màn (bỏ hay thêm cột, lọc dòng, xếp, đổi loại màn) thì gọi dung_man với tham số sửa, không tra "
                 f"lại. Câu cần số khác thì tra tiếp; kết quả mới có mã từ t{len(previous.results) + extra + 1}.")
    return "\n".join(lines)


def presentation(question: str, previous: Previous | None) -> tuple[dict | None, str] | None:
    """Only unambiguous presentation requests bypass the model; filters and values stay intact."""
    from . import man, tools

    text = tools.fold(question).strip(" .!?\n")
    if text in ("doi dang bieu do", "doi kieu bieu do", "doi cach ve") and previous is not None:
        return None, "Cột ngang, cột đứng hay đường? Chọn được ở Cách vẽ ngay trên màn, số liệu giữ nguyên."
    match = re.fullmatch(
        r"(?:hay |giup toi )?(?:doi|chuyen|ve lai|hien|cho xem)(?: lai)?(?: dang| kieu)?(?: bieu do)?"
        r"(?: nay)?(?: thanh| sang)? (bang|bang so lieu|bieu do cot|cot ngang|cot dung|bieu do duong|duong)"
        r"(?: nhe| di)?", text)
    if match is None or previous is None or previous.screen_args is None:
        return None
    if not previous.results:
        return None, "Dữ liệu của màn trước đã hết thời gian giữ. Hãy dùng Cách vẽ ngay trên màn đang mở để giữ nguyên số liệu."
    args = deepcopy(previous.screen_args)
    target = match.group(1)
    kind = "bang" if target in ("bang", "bang so lieu") else "cot"
    style = {"cot ngang": "ngang", "cot dung": "doc", "bieu do duong": "duong", "duong": "duong"}.get(target)
    blocks = args.get("khoi", []) if args.get("loai") == "nhieu" else [args]
    changed = False
    for block in blocks:
        if block.get("loai") not in ("bang", "cot"):
            continue
        if kind == "cot" and len(block.get("cot", [])) != 2:
            return None, "Bảng này có nhiều cột. Cần chọn cột nhãn và cột số để vẽ; tôi giữ nguyên bảng hiện tại."
        block["loai"] = kind
        block.pop("kieu_ve", None)
        if style:
            block["kieu_ve"] = style
        changed = True
    if not changed:
        return None, "Màn này chưa hỗ trợ đổi cách vẽ mà giữ nguyên toàn bộ dữ liệu."
    screen, _reply = man.build(args, list(previous.results))
    if screen is None:
        return None, "Chưa đổi được cách vẽ với đúng dữ liệu của màn trước. Tôi giữ nguyên màn hiện tại."
    return {"screen": screen, "args": args}, "Đã đổi cách vẽ, giữ nguyên khách, thời gian và số liệu của màn trước."
