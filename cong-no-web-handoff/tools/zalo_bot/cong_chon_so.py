"""Cổng chọn sổ của một câu hỏi: công cụ theo khách chỉ chạy khi đã chắc sổ nào (F2; tách khỏi `model.py` 16/12/2026)."""

from __future__ import annotations

import re

from . import chon_so, tools

CUSTOMER_TOOLS = frozenset({"no_khach", "no_theo_thang", "so_khach_thang", "lich_su_so", "bang_gia", "hua_tra", "bang_thu",
                            "chi_tiet_viec", "so_cont_khach"})


class BookGate:
    """F2: `tim_khach` chưa chắc sổ nào (`can_chon`) thì công cụ theo khách chỉ chạy cho sổ mà câu hỏi đã nêu: mã sổ, hay nguyên tên
    sổ và không sổ nào khác trong kết quả cũng chứa tên đó ("SAO" khi có cả "DUONG BO SAO": phải hỏi). Câu hỏi không nêu thì
    bot không tra sổ nào trong số đó.

    Một lần `tim_khach` chưa chắc, kể cả không ra sổ nào, thì sổ ngoài kết quả đó cũng chưa ai chọn (25/12/2026): từ đó công cụ theo khách
    chỉ chạy cho sổ một lần tìm khác ra chắc, hay sổ câu hỏi đã nêu; sổ đã đưa ra để hỏi thì vẫn chặn tới hết câu. Trước đó cổng bỏ qua kết quả rỗng nên model tự lấy một sổ trong danh
    sách nợ rồi trả lời như đã chắc."""

    def __init__(self, question: str, history: list[tuple[str, str]] | tuple = ()):
        """`history`: các lượt trước (hỏi, đáp), để câu "đúng" chọn được sổ bot vừa hỏi lại và biết tên nào người hỏi đã nhắc."""
        self.raw, self.history = question, list(history)
        self.question = tools.fold(question)
        self.blocked: set[int] = set()
        self.unsure = False            # có lần `tim_khach` chưa chắc hay không ra sổ nào
        self.sure: set[int] = set()    # sổ `tim_khach` tìm ra chắc, hay câu hỏi đã nêu
        self.unclear: list[str] = []   # tên người hỏi gõ mà `tim_khach` chưa ra chắc sổ nào: câu trả lời được nhắc lại (`verify._echoes`)
        self._looking = ""             # tên của lần tìm đang chạy; rỗng khi model tự đặt tên

    def asked_name(self, args: object, rows: list[dict]) -> object:
        """Tham số của `tim_khach` với đủ chữ người hỏi gõ về khách (`chon_so.widen`), mã sổ người hỏi vừa xác nhận
        (`agreed`), hay dấu model tự sửa tên (`typed`): sổ tìm ra khi đó phải hỏi lại."""
        self._looking = ""
        if not isinstance(args, dict) or not isinstance(args.get("ten"), str):
            return args
        name = args["ten"]
        last = next((turn for turn in reversed(self.history) if turn[1]), ("", ""))   # lượt bot chưa trả lời được không hỏi lại sổ nào
        picked = chon_so.agreed(self.raw, name, rows, *last)
        if picked is not None:
            return {"ten": name, tools.AGREED: picked}
        heard = chon_so.typed(name, self.raw, *(turn[1] for turn in self.history), asked_before=tuple(turn[0] for turn in self.history))
        whole = chon_so.widen(self.raw, name, rows)[:100]
        self._looking = whole if heard else ""
        return {"ten": whole, **({} if heard else {tools.GUESSED: True})}

    def seen(self, name: str, result: dict) -> None:
        if name != "tim_khach":
            return
        rows = [row for row in result.get("khach") or [] if isinstance(row, dict) and isinstance(row.get("khach_id"), int)]
        ids = {row["khach_id"] for row in rows}
        if len(rows) == 1 and not result.get("can_chon"):
            self.sure |= ids
            return
        self.unsure = True
        self.unclear += [self._looking] if self._looking else []
        books = [{"id": row["khach_id"], "name": row.get("ten"), "commodity": row.get("mat_hang"), "transport_mode": row.get("van_chuyen")}
                 for row in rows]
        named = [row for row in rows if row.get("ten") and f" {tools.fold(row['ten'])} " in f" {self.question} "]
        longest = max((len(tools.fold(row["ten"])) for row in named), default=0)
        chosen = {row["khach_id"] for row in named if len(tools.fold(row["ten"])) == longest and chon_so.find(row["ten"], books)[1]}
        chosen |= {ident for ident in ids if self._typed_id(ident)}
        self.sure |= chosen
        self.blocked |= ids - chosen

    def _typed_id(self, ident: object) -> bool:
        return type(ident) is int and re.search(rf"\bso\s+(?:ma\s+)?{ident}(?!\d)", self.question) is not None

    def blocks(self, name: str, args: object) -> bool:
        ident = args.get("khach_id") if isinstance(args, dict) else None
        if name not in CUSTOMER_TOOLS or ident is None:
            return False
        return ident in self.blocked or (self.unsure and ident not in self.sure and not self._typed_id(ident))

    def refusal(self, args: object) -> dict:
        """Kết quả của một lần gọi bị chặn (`blocks`)."""
        if isinstance(args, dict) and args.get("khach_id") in self.blocked:
            return {"loi": "chua_chon_so", "goi_y": "nhiều sổ khớp tên: liệt kê tên và mã sổ để người hỏi chọn, chưa tra sổ nào"}
        return {"loi": "chua_chon_so", "goi_y": "sổ này do bạn tự chọn, không phải sổ tìm ra từ tên người hỏi gõ: nói chưa rõ sổ nào, hỏi tên đầy "
                                                "đủ hay mã HTH, không trả lời bằng số của sổ này"}
