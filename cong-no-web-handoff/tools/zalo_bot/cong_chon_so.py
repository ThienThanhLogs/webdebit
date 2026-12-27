"""Cổng chọn sổ của một câu hỏi: công cụ theo khách chỉ chạy khi đã chắc sổ nào (F2; tách khỏi `model.py` 16/12/2026)."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterator

from . import calc, cho_chon, chon_so, ten_bo_sot, ten_chua_ra, ten_khach, tools
from .tra_truoc import IMAGE

CUSTOMER_TOOLS = frozenset({"no_khach", "no_theo_thang", "so_khach_thang", "lich_su_so", "bang_gia", "hua_tra", "bang_thu",
                            "chi_tiet_viec", "so_cont_khach"})
# Kết quả không có số tiền nào của web, nên còn tên chưa rõ vẫn giữ: các sổ để hỏi lại, ai làm gì, tài liệu, việc làm web, ảnh người hỏi gửi. Công cụ
# khác, kể cả thêm sau này, chỉ giữ khi là của một sổ đã chắc.
OPEN = frozenset({"tim_khach", "viec_da_lam", "lan_cuoi_noi_chuyen", "khoang_thoi_gian", "tra_tai_lieu", "loai_phu_phi", "may_chay", "nhat_ky_web",
                  "viec_web", "nguoi_dung_web", IMAGE})
COMPANY = frozenset({"tong_thang"})   # số của cả công ty nằm trong kết quả của một khách (`bang_thu`)
LEDGER_KEYS = ("khach_id", "customer_id", "book_id")
STAMP = ("trang", "link", "du_lieu_luc", "as_of")
CLOSED = "da_dong"   # khóa của một kết quả đã đóng; `anh_bang` không vẽ lại từ bản tra gốc
CLOSED_NOTE = "đã đóng vì còn tên khách chưa rõ sổ nào: hỏi lại tên đầy đủ hay mã HTH trước, kể cả khi hỏi số của cả công ty"


class BookGate:
    """F2: `tim_khach` chưa chắc sổ nào (`can_chon`), kể cả không ra sổ nào, thì công cụ theo khách chỉ chạy cho sổ một lần tìm khác ra chắc hay sổ
    người hỏi gõ mã; sổ đã đưa ra để hỏi thì chặn tới hết câu, thà hỏi thừa một lần. Tên sổ có trong câu hỏi không đủ để mở sổ: có sổ Tuấn dừa mà hỏi "Tuấn chuối" là hỏi khách khác (người dùng chốt 26/12/2026).

    Còn một tên khách chưa rõ (`lost`) thì `keep` đóng mọi kết quả không phải của sổ đã chắc: danh sách nợ, Bảng thu, tiền của tài xế, cả số tổng của công ty, kể cả kết quả
    tra trước lần tìm đó. Đóng cả kết quả chứ không bỏ từng dòng, nên chỗ trống, số gõ tay, dòng máy in, ảnh, màn, màn đã ghim và phiếu nháp không còn đường
    nào tới số của khách khác; màn, phiếu, nút mở làm trước lần tìm đó thì `model.still_open` soát lại lúc gửi."""

    def __init__(self, question: str, history: list[tuple[str, str]] | tuple = (), asker: str | None = None):
        """`history`: các lượt trước (hỏi, đáp), để câu "đúng" chọn được sổ bot vừa hỏi lại và biết tên nào người hỏi đã nhắc. `asker`: tên người hỏi trong nhóm."""
        self.raw, self.history = question, [(asked, cho_chon.plain(said)) for asked, said in history]
        self.own = cho_chon.own(self.history, asker)   # trong nhóm: "đúng" là đáp câu bot hỏi chính người đó
        self.choices = None if ten_khach.asks_many(question) else cho_chon.waiting(history, asker)   # bot đang chờ chọn trong các sổ này; None là không hỏi lại
        self._offered = cho_chon.picked(self.choices or [], question)
        self._typed = [question, *cho_chon.unanswered(history, asker)]   # câu này, và các câu vừa hỏng mà "thử lại" hỏi lại
        self._agreed: set[int] = set()
        self.asking: list[dict] = []   # các sổ `tim_khach` của câu này đưa ra để hỏi lại
        self.question = tools.fold(question)
        self.blocked: set[int] = set()
        self.unsure = False            # có lần `tim_khach` chưa chắc hay không ra sổ nào
        self.found: list[tuple[str, int]] = []   # (tên, mã sổ) của các lần `tim_khach` ra chắc
        self.name = self.given = ""    # tên của lần `tim_khach` gần nhất: đủ chữ người hỏi gõ, và như model đưa
        self.unclear: list[str] = []   # tên người hỏi gõ mà `tim_khach` chưa ra chắc sổ nào: câu trả lời được nhắc lại (`verify._echoes`)
        self._looking = ""             # tên của lần tìm đang chạy; rỗng khi phần chỉ khách (`own_words`) không do người hỏi gõ
        self.lost: list[str] = []      # tên khách tìm chưa rõ sổ nào, kể cả tên model tự sửa

    @property
    def _sure(self) -> list[tuple[str, int]]:
        """Các lần tìm ra chắc, trừ tên chỉ là một mẩu của tên chưa rõ: hỏi "Tuấn Kiệt" mà model tìm thêm "Tuấn" thì sổ TUAN chưa phải khách đó, tìm trước
        hay sau cũng vậy."""
        return [(name, ident) for name, ident in self.found
                if not any(ten_khach.typed_extra(lost, name, self.raw) and ten_khach.covers(lost, name, self.raw) for lost in self.lost)]

    @property
    def shut(self) -> bool:
        """Còn tên khách chưa rõ sổ nào: chỉ dùng số của sổ đã chắc."""
        return bool(self.lost)

    def asked_name(self, args: object, rows: list[dict]) -> object:
        """Tham số của `tim_khach` với đủ chữ người hỏi gõ về khách (`chon_so.widen`), mã sổ người hỏi vừa xác nhận
        (`agreed`), hay dấu model tự sửa tên (`typed`): sổ tìm ra khi đó phải hỏi lại."""
        self._looking = ""
        if not isinstance(args, dict) or not isinstance(args.get("ten"), str):
            return args
        name = args["ten"]
        self.name = self.given = name
        last = next((turn for turn in reversed(self.own) if turn[1]), ("", ""))   # lượt bot chưa trả lời được không hỏi lại sổ nào
        picked = chon_so.agreed(self.raw, name, rows, *last)
        if picked is not None:
            self._agreed.add(picked)
            return {"ten": name, tools.AGREED: picked}
        bare = {raw for _plain, raw in chon_so._pairs(self.raw)} <= chon_so.YES | chon_so.ASIDE   # chỉ "đúng rồi": không nói khách nào, nên tên phải là của chính người đó
        turns = self.own if bare else self.history
        heard = (chon_so.typed(name, self.raw, *(turn[1] for turn in turns), asked_before=tuple(turn[0] for turn in turns))
                 and ten_khach.left_in(name, self.raw, *(text for turn in turns for text in turn[:2])))
        self.name = ten_bo_sot.restore(self.raw, chon_so.widen(self.raw, name, rows))[:100]
        spoken = {word for text in (self.raw, *(turn[0] for turn in self.history)) for word in ten_khach.rest(text)}
        self._looking = self.name if heard or ten_khach.own_words(self.name) <= spoken else ""   # "sổ 907", "907 dừa" khi người hỏi gõ "907 dua 50tr chua"
        return {"ten": self.name, **({} if heard else {tools.GUESSED: True})}

    def seen(self, name: str, result: dict, results: list[dict] | tuple = ()) -> None:
        """`results`: các kết quả đã có trước lần tìm này, để biết tên vừa tìm có phải lấy từ một danh sách không."""
        if name != "tim_khach":
            return
        rows = [row for row in result.get("khach") or [] if isinstance(row, dict) and isinstance(row.get("khach_id"), int)]
        ids = {row["khach_id"] for row in rows}
        if len(rows) == 1 and not result.get("can_chon"):
            self.found.append((self.name, rows[0]["khach_id"]))
            return
        self.unsure = True
        listed = self._from_list(results)
        self.asking += [row for row in rows if not listed and row["khach_id"] not in {kept["khach_id"] for kept in self.asking}]
        known = any(ten_khach.words(self.name) == ten_khach.words(lost) for lost in self.lost)   # cùng tên, gõ hoa hay thường
        if ten_khach.is_name(self.name) and not known and not self._found_before(self.name) and not listed:
            self.lost.append(self.name)
        self.unclear += [self._looking] if self._looking else []
        self.blocked |= {ident for ident in ids - {book for _name, book in self._sure} if not self._typed_id(ident)}   # sổ đã tìm ra chắc thì vẫn chắc, dù một tên lạ gần giống gợi ý lại nó

    def _found_before(self, name: str) -> bool:
        return any(ten_khach.covers(known, name, self.raw) for known, _ident in self._sure)

    def _from_list(self, results: list[dict] | tuple) -> bool:
        """Model tra một tên nó vừa thấy trong danh sách để trả lời câu hỏi về nhiều khách, không phải tên người hỏi nói. Phải thấy tên đó ở một dòng có
        mã sổ: chỉ xét câu hỏi thì "lần trả gần nhất" cũng mở danh sách cho mọi tên (phiên review PR 1186)."""
        own = ten_khach.own_words(self.given)
        return (bool(own) and ten_khach.asks_many(self.raw) and not ten_khach.said(self.given, self.raw)
                and any(own <= ten_khach.own_words(name) for _ident, name in _named_rows(list(results))))

    def _typed_id(self, ident: object) -> bool:
        """ "sổ 7", "so 7", không phải "phiếu số 7"."""
        return type(ident) is int and re.search(rf"\bs[ổo]\s+(?:m[ãa]\s+)?{ident}(?!\d)", unicodedata.normalize("NFC", self.raw.lower())) is not None

    def blocks(self, name: str, args: object) -> bool:
        ident = args.get("khach_id") if isinstance(args, dict) else None
        return name in CUSTOMER_TOOLS and ident is not None and not self._chosen(ident)

    def closed_to(self, ident: object) -> bool:
        """Có tên khách chưa rõ sổ nào hay bot đang chờ chọn sổ, và sổ này không phải sổ người hỏi đã chọn."""
        return (self.shut or self.choices is not None) and not self._chosen(ident)

    def _picked(self, ident: object) -> bool:
        """Bot vừa hỏi sổ nào (`cho_chon`): chỉ sổ trong các sổ vừa đưa ra hợp với chữ vừa gõ, sổ người hỏi vừa gõ mã hay số cont, vừa đáp "đúng", hay vừa gõ tên
        ngay trong câu này. Mã sổ của khách hỏi trước đó còn trong ngữ cảnh thì không."""
        return (self._typed_id(ident) or ident in self._agreed or ident in self._offered
                or any(ident == book and ten_khach.said(name, text) for name, book in self._sure for text in self._typed))

    def offer(self, body: str, results: list[dict]) -> str:
        """Dòng lưu cùng lượt khi câu trả lời hỏi lại sổ nào (`cho_chon.asked`); hỏi lại lần nữa mà không tìm lại thì vẫn là các sổ lần trước."""
        done = {result["khach_id"] for result in results if type(result.get("khach_id")) is int and self._chosen(result["khach_id"])}
        rows = self.asking or [{"khach_id": item.ident, "ten": item.name, "mat_hang": item.goods, "van_chuyen": item.mode} for item in self.choices or () if item.name]
        if not self.asking and self.choices is not None:   # "Có phải TUAN KIET không?" khi đang chờ chọn sổ KIET: nay chờ sổ vừa nêu
            known = {row["khach_id"]: row for row in cho_chon.spoken(self.history) if row["khach_id"] not in {kept["khach_id"] for kept in rows}}
            rows += list(known.values()) if cho_chon.asked(body, list(known.values()), lost=False, answered=True) else []
        return cho_chon.asked(body, [row for row in rows if row["khach_id"] not in done], lost=self.shut, answered=bool(done))

    def _chosen(self, ident: object) -> bool:
        """Đang chờ chọn sổ thì thêm điều kiện `_picked` chứ không thay điều kiện thường: lượt chờ chỉ làm cổng chặt hơn, không bao giờ mở sổ mà bình thường
        cổng chặn (ba vòng review PR 1203 đều vướng chỗ thay)."""
        sure = ident not in self.blocked and (not self.unsure or self._typed_id(ident) or any(ident == book for _name, book in self._sure))
        return sure and (self.choices is None or self._picked(ident))

    def keep(self, name: str, args: dict, result: dict, results: list[dict], recipe: list[tuple[str, dict]]) -> dict:
        """Ghi một lần tra vào câu hỏi → phần đưa model đọc (kèm mã tN). Còn tên khách chưa rõ (`shut`) thì đóng mọi kết quả của câu, cả cũ lẫn mới, trừ
        kết quả của sổ đã chắc."""
        results.append(result)
        recipe.append((name, args))
        was_shut = self.shut
        if name == "tim_container" and type(result.get("khach_id")) is int and tools.cont_key(result.get("tim")) in re.sub(r"[^0-9A-Z]", "", self.raw.upper()):
            self._agreed.add(result["khach_id"])   # người hỏi gõ số cont: chủ cont là sổ vừa được chỉ
        self.seen(name, result, results[:-1])
        closed = []
        for index, item in enumerate(results if self.shut else ()):
            made = recipe[index][0] if index < len(recipe) else ""
            if CLOSED in item or self._stays(made, item, was_shut):
                results[index] = {key: value for key, value in item.items() if key not in COMPANY or CLOSED in item}
            else:
                results[index] = {**{key: item[key] for key in STAMP if key in item}, CLOSED: CLOSED_NOTE}
                closed.append(f"t{index + 1}")
        reply = {"ma": f"t{len(results)}", **results[-1]}
        if closed and CLOSED not in reply:
            reply[CLOSED] = f"{', '.join(closed)}: {CLOSED_NOTE}, không dùng số đã đọc ở đó"
        return reply

    def _stays(self, name: str, result: dict, was_shut: bool) -> bool:
        if name == calc.NAME:
            return was_shut   # phép tính làm trước lần tìm chưa ra cộng từ số nay đã đóng
        return name in OPEN or any(self._chosen(result[key]) for key in LEDGER_KEYS if type(result.get(key)) is int)

    def missing(self, results: list[dict]) -> dict[str, set[str]]:
        """Tên người hỏi nói mà tới lúc trả lời vẫn chưa ra: không lần tìm nào khác ra chắc tên đó, cũng không phải sổ người hỏi gõ mã.
        Kèm các chữ để nhận ra tên đó trong câu trả lời, không tính chữ của tên đã ra: rỗng khi trùng cả ("907 chuối" cạnh "907 sầu riêng")."""
        goods = {row.get("khach_id"): row.get("mat_hang") for result in results for row in result.get("khach") or [] if isinstance(row, dict)}   # tên sổ thường không ghi mặt hàng
        seen = [{str(result["khach_id"]), *ten_khach.words(f"{result.get('ten')} {goods.get(result['khach_id']) or ''}")}
                for result in results if "khach_id" in result and self._chosen(result["khach_id"])]
        out, clear = {}, self._clear(results)
        for name in self.lost:
            own = ten_khach.own_words(name)
            if not self._found_before(name) and not any(ten_khach.words(name) <= words for words in seen):   # kèm mặt hàng: sổ "907 sầu riêng" không phải "907 chuối"
                out[name] = min((own - known for known in clear), key=len, default=own)
        return out

    def unfound(self, text: str, results: list[dict], recipe: list[tuple[str, dict]]) -> list[str]:
        """Lỗi của câu trả lời đã điền khi còn tên chưa ra (`ten_chua_ra`)."""
        pictures = [result for (made, _given), result in zip(recipe, results, strict=False) if made == IMAGE]
        return ten_chua_ra.check(text, self.missing(results), self._clear(results), pictures)

    def misnamed(self, screen: dict, results: list[dict]) -> bool:
        """Màn mang tên chưa ra: số trên màn là của khách đã rõ, đặt dưới tên đó thì đọc thành của tên đó."""
        return ten_chua_ra.named(screen, self.missing(results), self._clear(results))

    def _clear(self, results: list[dict]) -> list[set[str]]:
        """Chữ của tên các sổ đã chắc: tên đã tìm ra, và tên ở kết quả của sổ người hỏi gõ mã."""
        names = (*(name for name, _ident in self._sure), *(name for ident, name in _named_rows(results) if self._chosen(ident)))
        return [words for words in map(ten_khach.own_words, names) if words]

    def refusal(self, args: object) -> dict:
        """Kết quả của một lần gọi bị chặn (`blocks`)."""
        if self.choices is not None:
            names = ", ".join(f"{item.name} (sổ {item.ident})" for item in self.choices if item.name) or "chưa có sổ nào"
            return {"loi": "chua_chon_so", "goi_y": f"bot vừa hỏi sổ nào, đang chờ chọn trong: {names}. Sổ bạn gọi không phải sổ người hỏi vừa chọn: dùng đúng sổ hợp với "
                                                    "chữ vừa gõ, chưa rõ thì hỏi lại, không lấy sổ của khách hỏi trước đó"}
        if isinstance(args, dict) and args.get("khach_id") in self.blocked:
            return {"loi": "chua_chon_so", "goi_y": "nhiều sổ khớp tên: liệt kê tên và mã sổ để người hỏi chọn, chưa tra sổ nào"}
        return {"loi": "chua_chon_so", "goi_y": "sổ này do bạn tự chọn, không phải sổ tìm ra từ tên người hỏi gõ: nói chưa rõ sổ nào, hỏi tên đầy "
                                                "đủ hay mã HTH, không trả lời bằng số của sổ này"}


def _named_rows(node: object) -> Iterator[tuple[int, str]]:
    """(mã sổ, tên) ở mọi dòng có mã sổ."""
    if isinstance(node, list):
        for item in node:
            yield from _named_rows(item)
    elif isinstance(node, dict):
        ids = [node[key] for key in LEDGER_KEYS if type(node.get(key)) is int]
        yield from ((ident, node[key]) for ident in ids for key in ten_khach.NAME_KEYS if isinstance(node.get(key), str))
        for value in node.values():
            yield from _named_rows(value)
