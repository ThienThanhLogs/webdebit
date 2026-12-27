"""Tên khách khớp nhiều sổ: máy đưa danh sách đánh số và tự đọc câu chọn, model không dính vào (thẻ v410; người dùng chọn bản phác "Numbered list", 27/12/2026). Chỉ kênh Zalo, WeChat.

Trước đây model viết câu "sổ nào?" và tự hiểu câu đáp, nên đáp "chuối" có lúc đọc nợ của khách hỏi trước đó. Nay:
- Câu chỉ tìm khách mà chưa chắc sổ, chưa đọc số nào (`BookGate.choices`): câu của model bị thay bằng danh sách, ngữ cảnh trước đó bỏ, nên không còn mã sổ của khách cũ.
- Câu kế của chính người đó là một số, hay chữ khớp đúng một dòng: hỏi lại nguyên câu trước kèm "(sổ N)": bot tra sẵn sổ đó trước khi gọi model (`tra_truoc`), cổng nhận mã người hỏi chọn như cũ.
- Câu khác: là câu mới, ngữ cảnh chỉ còn lượt hỏi sổ nào.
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
NUMBER = re.compile(r"(?:(?:số|so|cái|cai|thứ|thu|chọn|chon)\s+)*(\d{1,2})(?:\s+(?:nhé|nhe|nha|ạ|a|đi|di))?[\s.!?]*")
FILLER = frozenset(["so", "cai", "con", "chon", "lay", "cua", "ben", "nhe", "nha", "a", "di", "em", "anh", "chi", "oi", "la", "roi", "xem", "hang", "duong"])


@dataclasses.dataclass(frozen=True)
class Pending:
    at: float
    question: str                          # câu đang chờ chọn sổ
    turn: tuple[str, str]                  # lượt hỏi sổ nào, ngữ cảnh duy nhất của câu kế
    books: tuple[tuple[int, str], ...]     # (mã sổ, dòng đã hiện), đúng thứ tự đánh số


def line_of(row: dict) -> str:
    """Tên sổ, kèm mặt hàng và cảng/bộ còn thiếu trong tên."""
    name = str(row.get("ten") or "")
    seen = set(chon_so.tokens(name, label=True))
    extra = [text for text in (row.get("mat_hang"), TRANSPORT.get(str(row.get("van_chuyen")))) if text and not set(chon_so.tokens(text, label=True)) <= seen]
    return f"{name} · {', '.join(extra)}" if extra else name


def listing(typed: str, rows: list[dict], hidden: int) -> str:
    quoted = f' "{typed}"' if typed else ""
    near = not any(row.get("kieu_khop") in SURE_KINDS for row in rows)
    head = f"Không thấy đúng tên{quoted}. Gần giống:" if near else f"Tên{quoted} khớp {len(rows) + hidden} sổ. Sổ nào?"
    more = [f"Còn {hidden} sổ nữa: gõ tên đầy đủ hơn."] if hidden else []
    return "\n".join([head, *(f"{number}. {line_of(row)}" for number, row in enumerate(rows, 1)), *more, "Gõ số để chọn."])


def picked(reply: str, books: tuple[tuple[int, str], ...]) -> int | None:
    """Mã sổ câu đáp chọn: số thứ tự, hay chữ khớp đúng một dòng ("chuối"). Không chắc thì None, coi như câu mới."""
    number = NUMBER.fullmatch(unicodedata.normalize("NFC", str(reply).strip().lower()))
    if number is not None:
        return books[int(number[1]) - 1][0] if 0 < int(number[1]) <= len(books) else None
    words = set(chon_so.tokens(reply))
    yes, aside = (set(chon_so.tokens(" ".join(some))) for some in (chon_so.YES, chon_so.ASIDE))
    if len(books) == 1 and words & yes and words <= yes | aside:   # "đúng rồi" cho danh sách một dòng
        return books[0][0]
    shown = [(ident, set(chon_so.tokens(line, label=True))) for ident, line in books]
    words -= FILLER - set().union(*(line for _ident, line in shown))
    if not words:
        return None
    fits = [ident for ident, line in shown if line == words] or [ident for ident, line in shown if words <= line]
    return fits[0] if len(fits) == 1 else None


def _keys(user: config.User, msg: protocol.Message) -> tuple[str, str]:
    """(cuộc như khóa ngữ cảnh, người hỏi). Nhóm: mỗi người một danh sách riêng."""
    return user.zalo_id, msg.from_id if msg.group else ""


def forget(service: brain.Service, user: config.User) -> None:
    """Lệnh làm mới: bỏ ngữ cảnh và mọi danh sách đang chờ của cuộc."""
    service._history.pop(user.zalo_id, None)
    service._lists.pop(user.zalo_id, None)


def take(service: brain.Service, user: config.User, msg: protocol.Message, question: str, history: list, now: float, *, skip: bool) -> tuple[str, list, str]:
    """Trước khi gọi model: người này đang chờ chọn thì đọc câu đáp → (câu hỏi, ngữ cảnh, nhãn nhật ký "chon" | "bo" | "").
    `skip`: lượt có ảnh, không đọc câu đáp."""
    chat, asker = _keys(user, msg)
    pending = None if skip else service._lists.get(chat, {}).pop(asker, None)
    if pending is None or now - pending.at > KEEP_SECONDS:
        return question, history, ""
    ident = picked(msg.text or "", pending.books)
    if ident is None:
        return question, [pending.turn], "bo"
    return f"{pending.question} (sổ {ident})", [pending.turn], "chon"   # đúng dạng "(sổ N)": `tra_truoc` tra sẵn sổ đó trước khi gọi model


def offer(service: brain.Service, user: config.User, msg: protocol.Message, who: str | None, question: str, result: model.Answer, now: float, *,
          tag: str, skip: bool) -> tuple[model.Answer, str]:
    """Sau khi model trả lời: câu chỉ hỏi lại sổ nào thì thay bằng danh sách của máy → (câu trả lời, nhãn nhật ký; "hoi" là vừa đưa danh sách).
    `tag`: nhãn `take` trả; vừa chọn xong ("chon") thì không đưa danh sách lần nữa."""
    chat, asker = _keys(user, msg)
    gate = None if skip or tag == "chon" or result.outcome not in ("answered", "not_sure") else result.cong
    found = gate.choices(result.recipe[result.reused + result.prefetched:]) if gate is not None else None
    if found is None:
        return result, tag
    typed, rows, hidden = found
    text = listing(typed, rows, hidden)
    service._history.pop(chat, None)   # mã sổ của khách hỏi trước không còn để mượn
    books = tuple((row["khach_id"], line_of(row)) for row in rows)
    service._lists.setdefault(chat, {})[asker] = Pending(now, question, (f"[{who}] {question}" if who else question, text), books)
    return dataclasses.replace(result, text=text, body=text, footer="", outcome="answered", bang=None), "hoi"
