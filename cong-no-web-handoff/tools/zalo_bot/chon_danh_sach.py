"""Tên khách khớp nhiều sổ: máy đưa danh sách đánh số và tự đọc số người hỏi gõ, model không dính vào (thẻ v410; người dùng chọn bản phác "Numbered list",
27/12/2026). Chỉ kênh Zalo, WeChat.

Trước đây model viết câu "sổ nào?" và tự hiểu câu đáp, nên đáp "chuối" có lúc đọc nợ của khách hỏi trước đó. Nay:
- Câu chỉ tìm khách mà chưa chắc sổ, chưa đọc số nào (`BookGate.choices`): câu của model bị thay bằng danh sách.
- Câu kế của chính người đó là một số: hỏi lại câu trước, tên đã gõ thay bằng tên sổ vừa chọn, kèm "(sổ N)": bot tra sẵn sổ đó trước khi gọi model (`tra_truoc`).
  Cổng chọn sổ không đổi: model tìm đúng tên sổ nên tự ra chắc.
- Máy chỉ tự làm theo số. Chữ ("chuối", "bỏ", tên khách) không bao giờ tự mở sổ: là câu mới cho model, ngữ cảnh chỉ còn lượt hỏi sổ nào.
- Còn tên khách chưa rõ thì mã sổ trong các lượt trước của người hỏi bị xóa (giữ tên, tháng, câu hỏi): model không còn mã của khách cũ để mượn.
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
NUMBER = re.compile(r"(?:(?:ok|số|so|sổ|dòng|dong|cái|cai|thứ|thu|chọn|chon)\s+)*(\d{1,2})(?:\s+(?:nhé|nhe|nha|ạ|a|đi|di|em))*[\s.!?)]*")
BOOK_ID = re.compile(r"\s*\((?:s[ổo]|m[ãa])\s+\d+\)", re.IGNORECASE)   # chỉ dạng máy viết: "so 10 cont", "sổ 907 dừa" người gõ thì giữ


@dataclasses.dataclass(frozen=True)
class Pending:
    at: float
    msg_id: str                 # tin câu hỏi mà danh sách trả lời, để biết tin trích có phải danh sách này không
    question: str               # câu đang chờ chọn sổ
    typed: str                  # tên người hỏi gõ mà danh sách trả lời
    turn: tuple[str, str]       # lượt hỏi sổ nào
    books: tuple[int, ...]      # mã sổ, đúng thứ tự đánh số
    names: tuple[str, ...]      # tên sổ, cùng thứ tự


def line_of(row: dict) -> str:
    """Tên sổ, kèm mặt hàng và cảng/bộ còn thiếu trong tên."""
    name = str(row.get("ten") or "")
    seen = set(chon_so.tokens(name, label=True))
    extra = [text for text in (row.get("mat_hang"), TRANSPORT.get(str(row.get("van_chuyen")))) if text and not set(chon_so.tokens(text, label=True)) <= seen]
    return f"{name} · {', '.join(extra)}" if extra else name


def listing(typed: str, rows: list[dict], hidden: int) -> str:
    near = not any(row.get("kieu_khop") in SURE_KINDS for row in rows)
    head = f'Không thấy đúng tên "{typed}". Gần giống:' if near else f'Tên "{typed}" khớp {len(rows) + hidden} sổ. Sổ nào?'
    lines = [line_of(row) for row in rows]
    lines = [f"{line} (mã {row['khach_id']})" if lines.count(line) > 1 else line for line, row in zip(lines, rows, strict=True)]
    more = [f"Còn {hidden} sổ nữa: gõ tên đầy đủ hơn."] if hidden else []
    ending = "Đúng thì gõ 1." if len(rows) == 1 else "Gõ số để chọn."
    return "\n".join([head, *(f"{number}. {line}" for number, line in enumerate(lines, 1)), *more, ending])


def picked(reply: str, books: tuple[int, ...]) -> int | None:
    """Mã sổ câu đáp chọn bằng số thứ tự; câu khác thì None, coi như câu mới."""
    number = NUMBER.fullmatch(unicodedata.normalize("NFC", str(reply).strip().lower()))
    return books[int(number[1]) - 1] if number is not None and 0 < int(number[1]) <= len(books) else None


def named(question: str, typed: str, name: str) -> str:
    """Câu hỏi với tên đã gõ thay bằng tên sổ đã chọn. Tên không nằm đúng một chỗ trong câu thì để nguyên: thà hỏi lại còn hơn sửa nhầm chỗ."""
    text = unicodedata.normalize("NFC", question)
    found = list(re.finditer(rf"(?<!\w){re.escape(unicodedata.normalize('NFC', typed))}(?!\w)", text, re.IGNORECASE))
    return f"{text[:found[0].start()]}{name}{text[found[0].end():]}" if len(found) == 1 else question


def bare(text: str) -> str:
    """Chữ của một lượt trước, bỏ mã sổ."""
    return BOOK_ID.sub("", text)


def _keys(user: config.User, msg: protocol.Message) -> tuple[str, str]:
    """(cuộc như khóa ngữ cảnh, người hỏi). Nhóm: mỗi người một danh sách riêng."""
    return user.zalo_id, msg.from_id if msg.group else ""


def forget(service: brain.Service, user: config.User) -> None:
    """Lệnh làm mới: bỏ ngữ cảnh và mọi danh sách đang chờ của cuộc."""
    service._history.pop(user.zalo_id, None)
    service._lists.pop(user.zalo_id, None)


def waiting(service: brain.Service, user: config.User, msg: protocol.Message) -> bool:
    """Tin nhóm không gọi thẳng bot, sắp qua bộ lọc. Là số người đó đang chọn trong danh sách của mình thì trả lời luôn (bộ lọc dễ coi "1" là chuyện phiếm).
    Tin khác của họ thì bỏ danh sách, kể cả khi bộ lọc không cho qua: "2" gõ sau đó có thể đang đáp người khác trong nhóm."""
    chat, asker = _keys(user, msg)
    held = service._lists.get(chat, {}).get(asker)
    if held is None or msg.ts_ms / 1000 < held.at:
        return False
    if service.clock() - held.at <= KEEP_SECONDS and msg.quote is None and picked(msg.text or "", held.books) is not None:
        return True   # trích chính danh sách thì đã là gọi thẳng bot, không tới đây
    del service._lists[chat][asker]
    return False


def take(service: brain.Service, user: config.User, msg: protocol.Message, question: str, history: list, now: float, *, skip: bool) -> tuple[str, list, str]:
    """Trước khi gọi model: người này đang chờ chọn thì đọc câu đáp → (câu hỏi, ngữ cảnh, nhãn nhật ký "chon" | "bo" | "").
    Danh sách chỉ dùng cho tin ngay sau nó, kể cả tin ảnh (`skip`: không đọc câu đáp)."""
    chat, asker = _keys(user, msg)
    held = service._lists.get(chat, {}).get(asker)
    if held is not None and msg.ts_ms / 1000 < held.at:
        return question, history, ""   # gõ trước khi danh sách này hiện ra: không phải chọn từ nó, danh sách giữ cho tin kế
    pending = service._lists.get(chat, {}).pop(asker, None)
    if pending is None or skip or now - pending.at > KEEP_SECONDS:
        return question, history, ""
    quoted = msg.quote.msg_id if msg.quote is not None else None
    if msg.quote is not None and (quoted is None or service.brain.memory.bot_asks.get(quoted) != pending.msg_id):
        return question, history, "bo"   # đang hỏi tiếp một tin khác: ngữ cảnh giữ như thường
    ident = picked(msg.text or "", pending.books)
    if ident is None:
        return question, [pending.turn], "bo"
    # Đúng dạng "(sổ N)": `tra_truoc` tra sẵn sổ đó. Ngữ cảnh giữ lại để câu "còn Kiệt thì sao" còn nghĩa.
    asked_again = named(pending.question, pending.typed, pending.names[pending.books.index(ident)])
    return f"{asked_again} (sổ {ident})", [(bare(asked), bare(said)) for asked, said in history], "chon"


def offer(service: brain.Service, user: config.User, msg: protocol.Message, who: str | None, question: str, result: model.Answer, now: float, *,
          tag: str, skip: bool) -> tuple[model.Answer, str]:
    """Sau khi model trả lời: câu chỉ hỏi lại sổ nào thì thay bằng danh sách của máy → (câu trả lời, nhãn nhật ký; "hoi" là vừa đưa danh sách).
    `tag`: nhãn `take` trả. Lượt vừa chọn đã có số tra sẵn nên `choices` không đưa danh sách lần nữa."""
    chat, asker = _keys(user, msg)
    gate = None if skip else result.cong
    if gate is not None and gate.shut and chat in service._history:
        # Nhóm: chỉ lượt của chính người hỏi; ngữ cảnh của người khác giữ nguyên.
        service._history[chat] = [turn if who and not turn[1].startswith(f"[{who}] ") else (turn[0], bare(turn[1]), bare(turn[2]), *turn[3:])
                                  for turn in service._history[chat]]
    if gate is None or result.outcome not in ("answered", "not_sure"):
        return result, tag
    found = gate.choices(result.recipe[result.reused:])
    if found is None:
        return result, tag
    typed, rows, hidden = found
    text = listing(typed, rows, hidden)
    asked = bare(f"[{who}] {question}" if who else question)
    service._lists.setdefault(chat, {})[asker] = Pending(now, msg.msg_id, question, typed, (asked, text), tuple(row["khach_id"] for row in rows),
                                                         tuple(str(row.get("ten") or "") for row in rows))
    return dataclasses.replace(result, text=text, body=text, footer="", outcome="answered", bang=None), "hoi"
