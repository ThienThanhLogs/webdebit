"""Cổng chọn sổ của một câu hỏi: công cụ theo khách chỉ chạy khi đã chắc sổ nào (F2; tách khỏi `model.py` 16/12/2026)."""

from __future__ import annotations

import re
from typing import Any

from . import calc, chon_so, ten_khach, tools, verify

CUSTOMER_TOOLS = frozenset({"no_khach", "no_theo_thang", "so_khach_thang", "lich_su_so", "bang_gia", "hua_tra", "bang_thu",
                            "chi_tiet_viec", "so_cont_khach"})
# Kết quả không đóng (`BookGate.keep`): các sổ để hỏi lại, tiền của tài xế, ai làm gì (không có số tiền). Công cụ khác, kể cả thêm sau này, đều đóng.
OPEN = frozenset({"tim_khach", "doi_xe", "viec_da_lam"})
LEDGER_KEYS = ("khach_id", "customer_id", "book_id")
STAMP = ("trang", "link", "du_lieu_luc", "as_of")
CLOSED = "da_dong"   # khóa trong một kết quả đã bỏ dòng của khách khác; `ke_ds`, `anh_bang` không in lại từ bản tra gốc
CLOSED_NOTE = "đã bỏ số của từng khách vì chưa rõ người hỏi nói sổ nào: hỏi lại tên đầy đủ hay mã HTH"
# Câu trả lời nói chưa ra một tên ("không thấy", "chưa rõ sổ nào"), hay hỏi lại. "Không thấy phiếu thu" thì không phải.
NOT_FOUND = re.compile(r"(?<![a-z])(?:(?:khong|chua) (?:tim )?(?:thay|ra|ro|khop|xac dinh|nhan ra)(?! (?:phieu|chuyen|khoan|giao dich|tien|no|gia)(?![a-z]))"
                       r"|khong co (?:so|khach|ten|ai)|(?:so|khach|ben) nao|ten day du|ma hth)(?![a-z])|没|未|哪")
CLAUSE = re.compile(r"[.,;:!?](?=\s|$)|[()\n。，；：！？]")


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
        self.name = self.given = ""    # tên của lần `tim_khach` gần nhất: đủ chữ người hỏi gõ, và như model đưa
        self.shut = False              # có một tên khách chưa rõ sổ nào: số của khách khác đóng
        self.unclear: list[str] = []   # tên người hỏi gõ mà `tim_khach` chưa ra chắc sổ nào: câu trả lời được nhắc lại (`verify._echoes`)
        self._looking = ""             # tên của lần tìm đang chạy; rỗng khi model tự đặt tên
        self.lost: list[str] = []      # tên khách chưa rõ sổ nào, kể cả tên model tự sửa
        self.known: list[str] = []     # tên đã tìm ra chắc

    def asked_name(self, args: object, rows: list[dict]) -> object:
        """Tham số của `tim_khach` với đủ chữ người hỏi gõ về khách (`chon_so.widen`), mã sổ người hỏi vừa xác nhận
        (`agreed`), hay dấu model tự sửa tên (`typed`): sổ tìm ra khi đó phải hỏi lại."""
        self._looking = ""
        if not isinstance(args, dict) or not isinstance(args.get("ten"), str):
            return args
        name = args["ten"]
        self.name = self.given = name
        last = next((turn for turn in reversed(self.history) if turn[1]), ("", ""))   # lượt bot chưa trả lời được không hỏi lại sổ nào
        picked = chon_so.agreed(self.raw, name, rows, *last)
        if picked is not None:
            return {"ten": name, tools.AGREED: picked}
        heard = chon_so.typed(name, self.raw, *(turn[1] for turn in self.history), asked_before=tuple(turn[0] for turn in self.history))
        self.name = chon_so.widen(self.raw, name, rows)[:100]
        self._looking = self.name if heard else ""
        return {"ten": self.name, **({} if heard else {tools.GUESSED: True})}

    def seen(self, name: str, result: dict, results: list[dict] | tuple = ()) -> None:
        """`results`: các kết quả đã có trong câu, để biết tên vừa tìm có phải lấy từ một danh sách không."""
        if name != "tim_khach":
            return
        rows = [row for row in result.get("khach") or [] if isinstance(row, dict) and isinstance(row.get("khach_id"), int)]
        ids = {row["khach_id"] for row in rows}
        if len(rows) == 1 and not result.get("can_chon"):
            self.sure |= ids
            self.known.append(self.name)
            return
        self.unsure = True
        if ten_khach.is_name(self.name) and not self._found_before(self.name) and not self._from_list(results):
            self.shut = True
            self.lost.append(self.name)
        self.unclear += [self._looking] if self._looking else []
        books = [{"id": row["khach_id"], "name": row.get("ten"), "commodity": row.get("mat_hang"), "transport_mode": row.get("van_chuyen")}
                 for row in rows]
        named = [row for row in rows if row.get("ten") and f" {tools.fold(row['ten'])} " in f" {self.question} "]
        longest = max((len(tools.fold(row["ten"])) for row in named), default=0)
        chosen = {row["khach_id"] for row in named if len(tools.fold(row["ten"])) == longest and chon_so.find(row["ten"], books)[1]}
        chosen |= {ident for ident in ids if self._typed_id(ident)}
        self.sure |= chosen
        self.known += [row["ten"] for row in rows if row["khach_id"] in chosen and isinstance(row.get("ten"), str)]
        self.blocked |= ids - self.sure   # sổ đã tìm ra chắc thì vẫn chắc, dù một tên lạ gần giống gợi ý lại nó

    def _found_before(self, name: str) -> bool:
        return any(ten_khach.covers(known, name, self.raw) for known in self.known)

    def _from_list(self, results: list[dict] | tuple) -> bool:
        """Model tra một tên nó vừa thấy trong danh sách để trả lời câu hỏi về nhiều khách, không phải tên người hỏi nói. Phải thấy tên đó ở một dòng có
        mã sổ: chỉ xét câu hỏi thì "lần trả gần nhất" cũng mở danh sách cho mọi tên (phiên review PR 1186)."""
        own = ten_khach.own_words(self.given)
        return (bool(own) and ten_khach.asks_many(self.raw) and not ten_khach.said(self.given, self.raw)
                and any(own <= ten_khach.own_words(name) for name in _names_in(list(results))))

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
        self.seen(name, result, results)
        closed = []
        for index, item in enumerate(results if self.shut else ()):
            made, given = recipe[index] if index < len(recipe) else ("", {})
            left = {} if made == calc.NAME and not was_shut else self._without_others(made, given, item)   # phép tính cũ cộng từ số nay đã đóng
            if left != item or (CLOSED not in item and self._lists_others(made, given, item)):
                results[index] = {**left, CLOSED: CLOSED_NOTE}
                closed.append(f"t{index + 1}")
        reply = {"ma": f"t{len(results)}", **results[-1]}
        if closed and CLOSED not in reply:
            reply[CLOSED] = f"{', '.join(closed)}: {CLOSED_NOTE}, không dùng số đã đọc ở đó"
        return reply

    def missing(self, results: list[dict], recipe: list[tuple[str, dict]]) -> dict[str, set[str]]:
        """Tên người hỏi nói mà tới lúc trả lời vẫn chưa ra: không lần tìm nào khác ra chắc tên đó, cũng không phải số cont hay tài xế đã tra.
        Kèm các chữ để nhận ra tên đó trong câu trả lời; rỗng khi trùng một tên đã ra ("907 chuối" cạnh "907 sầu riêng")."""
        seen = []
        for (made, given), result in zip(recipe, results, strict=False):
            ident = result.get("khach_id")
            if ident is not None and made not in OPEN and self._chosen(ident):
                seen.append({str(ident), *ten_khach.own_words(result.get("ten"))})
            elif made == "doi_xe" or (made == "tim_container" and self._typed_cont(given)):
                seen.append(set(chon_so.tokens(" ".join(_strings(result)))))
        out = {}
        for name in self.lost:
            own = ten_khach.own_words(name)
            if not self._found_before(name) and not any(own <= words for words in seen):
                out[name] = set() if any(own <= ten_khach.own_words(known) for known in self.known) else own
        return out

    def _lists_others(self, name: str, args: dict, result: dict) -> bool:
        """Danh sách nhiều khách mà phần đang có chỉ còn sổ đã chọn: không bỏ dòng nào, nhưng `ke_ds` chạy lại công cụ thì sẽ có cả sổ khác."""
        own = [result.get("khach_id"), args.get("khach_id")]
        return not (name in OPEN or (name == "tim_container" and self._typed_cont(args)) or any(ident is not None for ident in own)) and _has_ledger_rows(result)

    def _typed_cont(self, args: dict) -> bool:
        return tools.cont_key(args.get("so")) in tools.cont_key(self.raw)

    def _without_others(self, name: str, args: dict, result: dict) -> dict:
        if name in OPEN or (name == "tim_container" and self._typed_cont(args)) or CLOSED in result:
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


def unfound(text: str, missing: dict[str, set[str]]) -> list[str]:
    """Số tiền trong câu trả lời khi còn tên chưa ra (`BookGate.missing`). Tổng nợ công ty hay nợ của khách khác đã rõ vẫn là số có thật, nên bộ
    kiểm số cho qua; nhưng để trống thì người hỏi đọc nó là nợ của tên họ hỏi. Vậy câu phải nói chưa thấy tên đó, và chỗ nhắc tên không kèm số."""
    amounts = verify.amounts(re.sub("['’]", " ", text)) if missing else []   # số trong nháy đơn cũng là số tiền
    if not amounts:
        return []
    for item in amounts:
        text = text[:item.start] + "\0" * (item.end - item.start) + text[item.end:]
    clauses = [part for part in CLAUSE.split(text) if part and part.strip(" -*•")]   # giữ dấu: "tháng" không phải Thắng
    untold = [NOT_FOUND.search("".join(map(verify._fold_char, part))) is None for part in clauses]
    if all(untold):
        return [f"chua_noi_khong_thay_ten «{name}»" for name in missing]
    problems = []
    for name, own in missing.items():
        for at, part in enumerate(clauses):
            if own and own <= ten_khach.own_words(part) and ("\0" in part or (untold[at] and all(untold[at + 1:at + 2]))):
                problems.append(f"so_tien_gan_ten_chua_thay «{name}»")
                break
    return problems


def _has_ledger_rows(node: object) -> bool:
    if isinstance(node, list):
        return any(_ledgers(item) or _has_ledger_rows(item) for item in node)
    return isinstance(node, dict) and any(_has_ledger_rows(value) for value in node.values())


def _names_in(node: object) -> list[str]:
    """Tên ở các dòng có mã sổ, trong mọi kết quả trừ các sổ `tim_khach` đưa ra để hỏi."""
    if isinstance(node, list):
        return [name for item in node if not (isinstance(item, dict) and "can_chon" in item) for name in _names_in(item)]
    if not isinstance(node, dict):
        return []
    here = [node[key] for key in ten_khach.NAME_KEYS if isinstance(node.get(key), str)] if any(type(node.get(key)) is int for key in LEDGER_KEYS) else []
    return [name for name in here if ten_khach.own_words(name)] + [name for value in node.values() for name in _names_in(value)]


def _strings(node: object) -> list[str]:
    if isinstance(node, dict):
        return [text for value in node.values() for text in _strings(value)]
    if isinstance(node, list):
        return [text for item in node for text in _strings(item)]
    return [node] if isinstance(node, str) else []


def _ledgers(row: object) -> set[int]:
    """Mã các sổ một dòng nói tới, kể cả ở khối con ("từ sổ", "sang sổ" của cấn trừ, đối tượng của khoản thu chi), không tính danh sách con."""
    if not isinstance(row, dict):
        return set()
    found = {row[key] for key in LEDGER_KEYS if type(row.get(key)) is int}
    if row.get("loai") == "so" and type(row.get("id")) is int:
        found.add(row["id"])
    return found.union(*(_ledgers(value) for value in row.values()))
