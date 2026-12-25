"""Cổng chọn sổ của một câu hỏi: công cụ theo khách chỉ chạy khi đã chắc sổ nào (F2; tách khỏi `model.py` 16/12/2026)."""

from __future__ import annotations

import re
from typing import Any

from . import calc, chon_so, tools

CUSTOMER_TOOLS = frozenset({"no_khach", "no_theo_thang", "so_khach_thang", "lich_su_so", "bang_gia", "hua_tra", "bang_thu",
                            "chi_tiet_viec", "so_cont_khach"})
# Kết quả không đóng (`BookGate.keep`): các sổ để hỏi lại, tiền của tài xế, ai làm gì (không có số tiền). Công cụ khác, kể cả thêm sau này, đều đóng.
OPEN = frozenset({"tim_khach", "doi_xe", "viec_da_lam"})
LEDGER_KEYS = ("khach_id", "customer_id", "book_id")
STAMP = ("trang", "link", "du_lieu_luc", "as_of")
CLOSED = "da_dong"   # khóa trong một kết quả đã bỏ dòng của khách khác; `ke_ds`, `anh_bang` không in lại từ bản tra gốc
CLOSED_NOTE = "đã bỏ số của từng khách vì chưa rõ người hỏi nói sổ nào: hỏi lại tên đầy đủ hay mã HTH"
# Câu hỏi về nhiều khách. Khi đó model tra một tên người hỏi không gõ là tên nó vừa thấy trong danh sách: danh sách không đóng.
MANY = re.compile(r"(?<![a-z])(?:ai|top|nhat|khach nao|so nao|(?:nhung|cac|moi|nhieu|tung|danh sach) (?:khach|so))(?![a-z])")


class BookGate:
    """F2: `tim_khach` chưa chắc sổ nào (`can_chon`) thì công cụ theo khách chỉ chạy cho sổ mà câu hỏi đã nêu: mã sổ, hay nguyên tên
    sổ và không sổ nào khác trong kết quả cũng chứa tên đó ("SAO" khi có cả "DUONG BO SAO": phải hỏi). Câu hỏi không nêu thì
    bot không tra sổ nào trong số đó.

    Một lần `tim_khach` chưa chắc, kể cả không ra sổ nào, thì sổ ngoài kết quả đó cũng chưa ai chọn (25/12/2026): từ đó công cụ theo khách
    chỉ chạy cho sổ một lần tìm khác ra chắc, hay sổ câu hỏi đã nêu; sổ đã đưa ra để hỏi thì vẫn chặn tới hết câu. Trước đó cổng bỏ qua kết quả rỗng nên model tự lấy một sổ trong danh
    sách nợ rồi trả lời như đã chắc.

    Tìm một tên khách mà chưa chắc thì `keep` còn đóng số của khách khác: công cụ đưa nhiều khách (danh sách nợ, Tổng quan, Bảng thu…) bỏ dòng của
    sổ chưa ai chọn, kể cả kết quả đã tra trước lần tìm đó. Số tổng của công ty giữ nguyên. Chỗ trống, số gõ tay, dòng máy in, ảnh, màn và phiếu
    nháp đều lấy từ các kết quả này; màn, phiếu, nút mở làm trước lần tìm đó thì `model.still_open` soát lại lúc gửi."""

    def __init__(self, question: str, history: list[tuple[str, str]] | tuple = ()):
        """`history`: các lượt trước (hỏi, đáp), để câu "đúng" chọn được sổ bot vừa hỏi lại và biết tên nào người hỏi đã nhắc."""
        self.raw, self.history = question, list(history)
        self.question = tools.fold(question)
        self.blocked: set[int] = set()
        self.unsure = False            # có lần `tim_khach` chưa chắc hay không ra sổ nào
        self.sure: set[int] = set()    # sổ `tim_khach` tìm ra chắc, hay câu hỏi đã nêu
        self.name = ""                 # tên của lần `tim_khach` gần nhất, đủ chữ người hỏi gõ
        self.shut = False              # có một tên khách chưa rõ sổ nào: số của khách khác đóng
        self.unclear: list[str] = []   # tên người hỏi gõ mà `tim_khach` chưa ra chắc sổ nào: câu trả lời được nhắc lại (`verify._echoes`)
        self._looking = ""             # tên của lần tìm đang chạy; rỗng khi model tự đặt tên

    def asked_name(self, args: object, rows: list[dict]) -> object:
        """Tham số của `tim_khach` với đủ chữ người hỏi gõ về khách (`chon_so.widen`), mã sổ người hỏi vừa xác nhận
        (`agreed`), hay dấu model tự sửa tên (`typed`): sổ tìm ra khi đó phải hỏi lại."""
        self._looking = ""
        if not isinstance(args, dict) or not isinstance(args.get("ten"), str):
            return args
        name = args["ten"]
        self.name = name
        last = next((turn for turn in reversed(self.history) if turn[1]), ("", ""))   # lượt bot chưa trả lời được không hỏi lại sổ nào
        picked = chon_so.agreed(self.raw, name, rows, *last)
        if picked is not None:
            return {"ten": name, tools.AGREED: picked}
        heard = chon_so.typed(name, self.raw, *(turn[1] for turn in self.history), asked_before=tuple(turn[0] for turn in self.history))
        self.name = chon_so.widen(self.raw, name, rows)[:100]
        self._looking = self.name if heard else ""
        return {"ten": self.name, **({} if heard else {tools.GUESSED: True})}

    def seen(self, name: str, result: dict) -> None:
        if name != "tim_khach":
            return
        rows = [row for row in result.get("khach") or [] if isinstance(row, dict) and isinstance(row.get("khach_id"), int)]
        ids = {row["khach_id"] for row in rows}
        if len(rows) == 1 and not result.get("can_chon"):
            self.sure |= ids
            return
        self.unsure = True
        from_list = MANY.search(chon_so.without_name(self.raw, self.name)) and not chon_so.typed(self.name, self.raw)   # model tra tên nó thấy trong danh sách
        self.shut = self.shut or (chon_so.is_name(self.name) and not from_list)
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
        return name in CUSTOMER_TOOLS and ident is not None and not self._chosen(ident)

    def closed_to(self, ident: object) -> bool:
        """Có tên khách chưa rõ sổ nào, và sổ này không phải sổ người hỏi đã chọn."""
        return self.shut and not self._chosen(ident)

    def _chosen(self, ident: object) -> bool:
        return ident not in self.blocked and (not self.unsure or ident in self.sure or self._typed_id(ident))

    def keep(self, name: str, args: dict, result: dict, results: list[dict], recipe: list[tuple[str, dict]]) -> dict:
        """Ghi một lần tra vào câu hỏi → phần đưa model đọc (kèm mã tN). Khi có tên khách chưa rõ (`shut`) thì mọi kết quả của câu, cả cũ lẫn
        mới, bỏ dòng của khách khác."""
        results.append(result)
        recipe.append((name, args))
        was_shut = self.shut
        self.seen(name, result)
        closed = []
        for index, item in enumerate(results if self.shut else ()):
            made, given = recipe[index] if index < len(recipe) else ("", {})
            left = {} if made == calc.NAME and not was_shut else self._without_others(made, given, item)   # phép tính cũ cộng từ số nay đã đóng
            if left != item:
                results[index] = {**left, CLOSED: CLOSED_NOTE}
                closed.append(f"t{index + 1}")
        reply = {"ma": f"t{len(results)}", **results[-1]}
        if closed and CLOSED not in reply:
            reply[CLOSED] = f"{', '.join(closed)}: {CLOSED_NOTE}, không dùng số đã đọc ở đó"
        return reply

    def _without_others(self, name: str, args: dict, result: dict) -> dict:
        typed_cont = name == "tim_container" and tools.cont_key(args.get("so")) in tools.cont_key(self.raw)
        if name in OPEN or typed_cont or CLOSED in result:
            return result
        own = _ledgers({key: value for key, value in result.items() if key in LEDGER_KEYS})
        if name == "danh_sach_khach" or (own and not self._any_chosen(own)):   # lọc còn một khách thì số tổng cũng là số của khách đó
            return {key: result[key] for key in STAMP if key in result}
        return result if own else self._rows(result)

    def _rows(self, node: Any) -> Any:
        if isinstance(node, list):
            return [self._rows(item) for item in node if not (books := _ledgers(item)) or self._any_chosen(books)]
        return {key: self._rows(value) for key, value in node.items()} if isinstance(node, dict) else node

    def _any_chosen(self, books: set[int]) -> bool:
        return any(self._chosen(ident) for ident in books)

    def refusal(self, args: object) -> dict:
        """Kết quả của một lần gọi bị chặn (`blocks`)."""
        if isinstance(args, dict) and args.get("khach_id") in self.blocked:
            return {"loi": "chua_chon_so", "goi_y": "nhiều sổ khớp tên: liệt kê tên và mã sổ để người hỏi chọn, chưa tra sổ nào"}
        return {"loi": "chua_chon_so", "goi_y": "sổ này do bạn tự chọn, không phải sổ tìm ra từ tên người hỏi gõ: nói chưa rõ sổ nào, hỏi tên đầy "
                                                "đủ hay mã HTH, không trả lời bằng số của sổ này"}


def _ledgers(row: object) -> set[int]:
    """Mã các sổ một dòng nói tới, kể cả ở khối con ("từ sổ", "sang sổ" của cấn trừ, đối tượng của khoản thu chi), không tính danh sách con."""
    if not isinstance(row, dict):
        return set()
    found = {row[key] for key in LEDGER_KEYS if type(row.get(key)) is int}
    if row.get("loai") == "so" and type(row.get("id")) is int:
        found.add(row["id"])
    return found.union(*(_ledgers(value) for value in row.values()))
