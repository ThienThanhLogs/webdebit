"""Tên khách khớp nhiều sổ: máy đưa danh sách đánh số và tự đọc số người hỏi gõ, model không dính vào (thẻ v410; người dùng chọn bản phác "Numbered list",
27/12/2026). Chỉ chat riêng Zalo, WeChat: trong nhóm một số gõ ra không biết đang đáp ai, nên nhóm chạy như cũ (người dùng chốt 28/12/2026).

Trước đây model viết câu "sổ nào?" và tự hiểu câu đáp, nên đáp "chuối" có lúc đọc nợ của khách hỏi trước đó. Nay:
- Câu chỉ tìm khách mà chưa chắc sổ, chưa đọc số nào (`BookGate.choices`): câu của model bị thay bằng danh sách.
- Câu kế là một số: hỏi lại câu trước, thêm "(sổ N)" ngay sau tên: bot tra sẵn sổ đó trước khi gọi model (`tra_truoc`). Cổng chọn sổ không đổi.
- Máy chỉ tự làm theo số. Chữ ("chuối", "bỏ", tên khách) không bao giờ tự mở sổ: là câu mới cho model, ngữ cảnh chỉ còn lượt hỏi sổ nào.
- Còn tên khách chưa rõ thì mã sổ trong các lượt trước bị xóa (giữ tên, tháng, câu hỏi): model không còn mã của khách cũ để mượn.
"""

from __future__ import annotations

import dataclasses
import re
import unicodedata
from typing import TYPE_CHECKING

from . import chon_so

if TYPE_CHECKING:
    from . import brain, config, model, protocol

KEEP_SECONDS = 7200   # bằng tuổi ngữ cảnh: quá đó thì "1" không còn là chọn
SURE_KINDS = {"exact", "full", "ma_so"}
TRANSPORT = {"BO": "đường bộ", "CANG": "cảng"}
# "sổ 2" sau danh sách đánh số là dòng 2, không phải sổ mã 2. Số lớn hơn số dòng thì là câu mới (người hỏi gõ mã sổ).
NUMBER = re.compile(r"(?:(?:ok|số|so|sổ|dòng|dong|cái|cai|chọn|chon)\s+)*(\d{1,2})(?:\s+(?:nhé|nhe|nha|ạ|a|đi|di|em))*[\s.!?)]*")
BOOK_ID = re.compile(r"\s*\((?:s[ổo]|m[ãa])\s+\d+\)", re.IGNORECASE)   # chỉ dạng máy viết: "so 10 cont", "sổ 907 dừa" người gõ thì giữ


@dataclasses.dataclass(frozen=True)
class Pending:
    at: float
    msg_id: str                 # tin câu hỏi mà danh sách trả lời, để biết tin trích có phải danh sách này không
    question: str               # câu đang chờ chọn sổ
    typed: str                  # tên model đã tìm, là tên người hỏi gõ
    holding: tuple[int, ...]    # sổ mang đủ chữ của tên đó; sổ khác (gõ sai tên) thì câu hỏi lại phải mang tên sổ
    turn: tuple[str, str]       # lượt hỏi sổ nào
    books: tuple[int, ...]      # mã sổ, đúng thứ tự đánh số
    names: tuple[str, ...]      # tên sổ, cùng thứ tự


def line_of(row: dict) -> str:
    """Tên sổ, kèm mặt hàng và cảng/bộ còn thiếu trong tên."""
    name = str(row.get("ten") or "")
    seen = set(chon_so.tokens(name, label=True))
    extra = [text for text in (row.get("mat_hang"), TRANSPORT.get(str(row.get("van_chuyen")))) if text and not set(chon_so.tokens(text, label=True)) <= seen]
    return f"{name} · {', '.join(extra)}" if extra else name


def holds(row: dict, typed: str) -> bool:
    return set(chon_so.tokens(typed, label=True)) <= set(chon_so.tokens(line_of(row), label=True))


def listing(typed: str, rows: list[dict], hidden: int) -> str:
    # Chỉ kết quả tìm mới nói được là thấy hay không. `typed` là tên model tìm, có thể ngắn hơn tên người hỏi gõ ("Tuấn" của "Tuấn Khoa"): không sổ nào chắc
    # thì không được nói tên đó "khớp", cũng không nói chính nó "không thấy".
    near = not any(row.get("kieu_khop") in SURE_KINDS for row in rows)
    head = f'Không có sổ nào đúng hẳn tên bạn gõ. Gần với "{typed}":' if near else f'Tên "{typed}" khớp {len(rows) + hidden} sổ. Sổ nào?'
    lines = [line_of(row) for row in rows]
    lines = [f"{line} (mã {row['khach_id']})" if lines.count(line) > 1 else line for line, row in zip(lines, rows, strict=True)]
    more = [f"Còn {hidden} sổ nữa: gõ tên đầy đủ hơn."] if hidden else []
    ending = "Đúng thì gõ 1." if len(rows) == 1 else "Gõ số để chọn."
    return "\n".join([head, *(f"{number}. {line}" for number, line in enumerate(lines, 1)), *more, ending])


def picked(reply: str, books: tuple[int, ...]) -> int | None:
    """Mã sổ câu đáp chọn bằng số thứ tự; câu khác thì None, coi như câu mới."""
    number = NUMBER.fullmatch(unicodedata.normalize("NFC", str(reply).strip().lower()))
    return books[int(number[1]) - 1] if number is not None and 0 < int(number[1]) <= len(books) else None


def plain(text: str) -> str:
    """Chữ thường không dấu, giữ đúng số ký tự để vị trí tìm được dùng cho câu gốc."""
    return "".join(unicodedata.normalize("NFD", char)[0] for char in text.lower()).replace("đ", "d")


def asked_again(pending: Pending, ident: int) -> str:
    """Câu đang chờ, thêm "(sổ N)" ngay sau tên đã tìm: đứng cuối câu thì "Kiệt với Lan (sổ 7)" gán sổ cho Lan. Chỉ khi sổ đó không mang đủ chữ của tên (gõ sai) mới thay đúng tên đó
    bằng tên sổ; chữ khác của câu ("trước", "sau", "trừ") giữ nguyên. Tên không nằm đúng một chỗ thì chỉ thêm "(sổ N)" cuối câu."""
    text, typed = unicodedata.normalize("NFC", pending.question), unicodedata.normalize("NFC", pending.typed)
    found = list(re.finditer(rf"(?<!\w){re.escape(typed)}(?!\w)", text, re.IGNORECASE))
    if not found:   # người hỏi gõ không dấu mà model tìm tên có dấu; chỉ dò không dấu khi không chỗ nào đúng dấu ("lần" không phải "Lan")
        found = list(re.finditer(rf"(?<!\w){re.escape(plain(typed))}(?!\w)", plain(text)))
    if len(found) != 1:
        return f"{pending.question} (sổ {ident})"
    start, end = found[0].span()
    name = text[start:end] if ident in pending.holding else pending.names[pending.books.index(ident)]
    return f"{text[:start]}{name} (sổ {ident}){text[end:]}"


def bare(text: str) -> str:
    """Chữ của một lượt trước, bỏ mã sổ."""
    return BOOK_ID.sub("", text)


def forget(service: brain.Service, user: config.User) -> None:
    """Lệnh làm mới: bỏ ngữ cảnh và danh sách đang chờ."""
    service._history.pop(user.zalo_id, None)
    service._lists.pop(user.zalo_id, None)


def take(service: brain.Service, user: config.User, msg: protocol.Message, question: str, history: list, now: float, *, skip: bool) -> tuple[str, list, str]:
    """Trước khi gọi model: chat riêng đang chờ chọn thì đọc câu đáp → (câu hỏi, ngữ cảnh, nhãn nhật ký "chon" | "bo" | "").
    Danh sách chỉ dùng cho tin ngay sau nó, kể cả tin ảnh (`skip`: không đọc câu đáp)."""
    held = None if msg.group else service._lists.get(user.zalo_id)
    if held is None or msg.ts_ms / 1000 < held.at:
        return question, history, ""   # nhóm, chưa có danh sách, hay gõ trước khi danh sách hiện ra (giữ cho tin kế)
    del service._lists[user.zalo_id]
    if skip or now - held.at > KEEP_SECONDS:
        return question, history, ""
    quoted = msg.quote.msg_id if msg.quote is not None else None
    if msg.quote is not None and (quoted is None or service.brain.memory.bot_asks.get(quoted) != held.msg_id):
        return question, history, "bo"   # đang hỏi tiếp một tin khác: ngữ cảnh giữ như thường
    ident = picked(msg.text or "", held.books)
    if ident is None:
        return question, [held.turn], "bo"
    # Ngữ cảnh giữ lại để câu "còn Kiệt thì sao" còn nghĩa; mã sổ trong đó đã bị xóa lúc đưa danh sách (`offer`).
    return asked_again(held, ident), history, "chon"


def offer(service: brain.Service, user: config.User, msg: protocol.Message, question: str, result: model.Answer, now: float, *,
          tag: str, skip: bool) -> tuple[model.Answer, str]:
    """Sau khi model trả lời: câu chỉ hỏi lại sổ nào thì thay bằng danh sách của máy → (câu trả lời, nhãn nhật ký; "hoi" là vừa đưa danh sách).
    `tag`: nhãn `take` trả. Lượt vừa chọn đã có số tra sẵn nên `choices` không đưa danh sách lần nữa."""
    gate = None if skip or msg.group else result.cong
    if gate is None:
        return result, tag
    if gate.shut and user.zalo_id in service._history:
        service._history[user.zalo_id] = [(turn[0], bare(turn[1]), bare(turn[2]), *turn[3:]) for turn in service._history[user.zalo_id]]
    found = gate.choices(result.recipe[result.reused:]) if result.outcome in ("answered", "not_sure") else None
    if found is None:
        return result, tag
    typed, rows, hidden = found
    text = listing(typed, rows, hidden)
    service._lists[user.zalo_id] = Pending(now, msg.msg_id, question, typed, tuple(row["khach_id"] for row in rows if holds(row, typed)), (bare(question), text),
                                           tuple(row["khach_id"] for row in rows), tuple(str(row.get("ten") or "") for row in rows))
    return dataclasses.replace(result, text=text, body=text, footer="", outcome="answered", bang=None), "hoi"
