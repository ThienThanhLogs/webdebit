"""Cổng chọn sổ của một câu hỏi: công cụ theo khách chỉ chạy khi đã chắc sổ nào (F2; tách khỏi `model.py` 16/12/2026)."""

from __future__ import annotations

import re

from . import chon_so, tools

CUSTOMER_TOOLS = frozenset({"no_khach", "no_theo_thang", "so_khach_thang", "lich_su_so", "bang_gia", "hua_tra", "bang_thu",
                            "chi_tiet_viec", "so_cont_khach"})


class BookGate:
    """F2: `tim_khach` chưa chắc sổ nào (`can_chon`) thì công cụ theo khách chỉ chạy cho sổ mà câu hỏi đã nêu: mã sổ, hay nguyên tên
    sổ và không sổ nào khác trong kết quả cũng chứa tên đó ("SAO" khi có cả "DUONG BO SAO": phải hỏi). Câu hỏi không nêu thì
    bot không tra sổ nào trong số đó."""

    def __init__(self, question: str, history: list[tuple[str, str]] | tuple = ()):
        """`history`: các lượt trước (hỏi, đáp), để câu "đúng" chọn được sổ bot vừa hỏi lại và biết tên nào người hỏi đã nhắc."""
        self.raw, self.history = question, list(history)
        self.question = tools.fold(question)
        self.blocked: set[int] = set()

    def asked_name(self, args: object, rows: list[dict]) -> object:
        """Tham số của `tim_khach` với đủ chữ người hỏi gõ về khách (`chon_so.widen`), mã sổ người hỏi vừa xác nhận
        (`agreed`), hay dấu model tự sửa tên (`typed`): sổ tìm ra khi đó phải hỏi lại."""
        if not isinstance(args, dict) or not isinstance(args.get("ten"), str):
            return args
        name = args["ten"]
        last = next((turn for turn in reversed(self.history) if turn[1]), ("", ""))   # lượt bot chưa trả lời được không hỏi lại sổ nào
        picked = chon_so.agreed(self.raw, name, rows, *last)
        if picked is not None:
            return {"ten": name, tools.AGREED: picked}
        heard = chon_so.typed(name, self.raw, *(text for turn in self.history for text in turn))
        return {"ten": chon_so.widen(self.raw, name, rows)[:100], **({} if heard else {tools.GUESSED: True})}

    def seen(self, name: str, result: dict) -> None:
        if name != "tim_khach":
            return
        rows = [row for row in result.get("khach") or [] if isinstance(row, dict) and isinstance(row.get("khach_id"), int)]
        if len(rows) <= 1 and not result.get("can_chon"):
            return
        ids = {row["khach_id"] for row in rows}
        books = [{"id": row["khach_id"], "name": row.get("ten"), "commodity": row.get("mat_hang"), "transport_mode": row.get("van_chuyen")}
                 for row in rows]
        named = [row for row in rows if row.get("ten") and f" {tools.fold(row['ten'])} " in f" {self.question} "]
        longest = max((len(tools.fold(row["ten"])) for row in named), default=0)
        chosen = {row["khach_id"] for row in named if len(tools.fold(row["ten"])) == longest and chon_so.find(row["ten"], books)[1]}
        chosen |= {ident for ident in ids if re.search(rf"\bso\s+(?:ma\s+)?{ident}(?!\d)", self.question)}
        self.blocked |= ids - chosen if chosen else ids

    def blocks(self, name: str, args: object) -> bool:
        return name in CUSTOMER_TOOLS and isinstance(args, dict) and args.get("khach_id") in self.blocked
