"""Danh sách trong câu trả lời do máy in (ZALO-BOT-01 "Máy in danh sách", 16/12/2026).

Model chọn đúng bảng và cột, nhưng chép danh sách dài thì rớt dòng và đếm nhẩm lệch. Nên model chỉ viết một dòng

    [[ke tN.<danh sách> | <điều kiện> | <số dòng hay het>]] <mẫu một dòng, {trường} của dòng, {stt}>

(điều kiện ngăn bằng `|`; số dòng 0 là chỉ đếm, không in) và `expand` lấy đủ dòng (kể cả phần đã cắt khi đưa model: chạy lại công cụ trên dữ liệu đã đọc cho câu này), lọc, in từng dòng theo mẫu, rồi
tự ghi còn bao nhiêu. `{so_dong}` là số dòng khớp, `{tong.<trường>}` là tổng của mọi dòng khớp (nhiều dấu thì `{so_dong_2}`, `{tong_2.<trường>}` là
của dấu thứ hai). Số đếm model gõ tay ("15 chuyến") mà kết quả không có thì trả lại. Dòng in ra vẫn là chỗ trống `{tK.dong.0.ten}`
trỏ vào một kết quả dựng thêm ở cuối, nên `verify.fill` điền và `verify.check_text` kiểm như mọi số khác. Dòng `[[bang tN | <điều kiện>]]`
(ảnh bảng, `anh_bang`) cũng được đếm, cộng ở đây; `anh_bang` vẽ ảnh từ chính các dòng đó.
"""

from __future__ import annotations

import re
from typing import Any

from . import cong_chon_so, dem_theo, phan_trang, tools, verify
from .lookup import fold

ALL_ROWS = 30        # tới chừng này dòng thì in hết, dài hơn in `FIRST_ROWS` dòng đầu, trừ khi người hỏi xin đủ hay xin đúng số dòng
FIRST_ROWS = 10
MAX_PRINTED = 100    # một tin nhắn chỉ 2.000 ký tự: xin đủ cũng không quá chừng này dòng
MARK = re.compile(r"^[ \t]*(?:[-•*][ \t]+)?\[\[[ \t]*(?:k[eể][ \t]+t(\d{1,2})\.([A-Za-z0-9_.]+)|bang[ \t]+t(\d{1,2}))([^\]\n]*)\]\][ \t]*(.*)$",
                  re.MULTILINE | re.IGNORECASE)
FIELD = re.compile(r"\{(?!t\d{1,2}\.)([A-Za-z_]\w*(?:\.\w+)*)\}")
STATS = re.compile(r"\{(?:t\d{1,2}\.)?(?:so_dong(?:_(\d))?|tong(?:_(\d))?\.([A-Za-z_][\w.]*))\}")
# Số đếm gõ tay; tới 3 thì cho qua (kể tên được ngay trong câu: "2 khách: A và B").
HAND_COUNT = re.compile(r"(?<![\w.,/–-])(\d{1,4}) +(khách|chuyến|cont|container|phiếu|sổ|xe)(?!\w)", re.IGNORECASE)
HAND_OK = 3
RULE = re.compile(r"([A-Za-z_][\w.]*)\s*(>=|<=|!=|=|~|>|<)\s*(.+)")
GROUPED = re.compile(r"-?\d{1,3}(?:\.\d{3})+")
ISO = re.compile(r"\d{4}-\d{2}(?:-\d{2})?")
TYPED = re.compile(r"\d+(?!\d|\s*(?:tháng|ngày|năm))")          # số gõ tay trong mẫu sẽ lặp ở mọi dòng
FIRST_MARK = re.compile(r"^((?:top|hạng)\s+)?1(?=[.):])", re.IGNORECASE)
LEFT_SAID = re.compile(r"con_lai\}|(?:^|[\s,;(])còn (?:lại )?\d+ ", re.IGNORECASE)
INLINE = re.compile(r"[ \t]*(\[\[[ \t]*k[eể][ \t][^\]\n]*\]\])", re.IGNORECASE)
AT_START = re.compile(r"[ \t]*(?:[-•*][ \t]+)?\[\[[^\]\n]*\]\][ \t]*", re.IGNORECASE)
COUNT_ONLY = re.compile(r"\|[ \t]*0[ \t]*(?:\||\]\])")
# Người hỏi xin đủ danh sách (chữ bỏ dấu); "trả hết", "đầy đủ" khi xin đúng 5 khách không phải: số dòng model ghi vẫn thắng.
ASKED_ALL = re.compile(r"(?<![a-z])(?:ke|liet ke|ghi|xem|cho|in|gui) (?:ra )?(?:cho )?het(?![a-z])|tat ca|day du|cu the|danh sach day|(?<![a-z])du \d+ ")
BLANK = ("trong", "null", "khong co", "chua co")
EMPTY = "chưa có"
UNITS = {"khach": "khách", "khach_no_nhieu_nhat": "khách", "container_trung": "cont", "theo_khach": "khách", "cac_so": "khách", "chuyen": "chuyến", "phieu_thu": "phiếu", "phieu_cua_khach": "phiếu"}
# Số dòng công cụ báo chưa đưa ra, và trường đếm đủ của danh sách chỉ đưa phần đầu.
REST = {"khach": ("so_khach_con_lai", "so_khong_hien"), "bang_gia_chi_tiet": ("so_dong_gia_con_lai",), "cac_so": ("so_so_khong_hien",),
        "viec": ("con_lai",)}
TOTALS = {"container_trung": "so_container", "chi_tiet": "so_viec", "khach_no_nhieu_nhat": "so_khach_no", "cuoc_tro_chuyen": "so_ket_qua"}

# Đoạn lời dặn của kênh chỉ chữ (`model.ZALO_LINE`), cho cả bộ cũ và Hermes.
LINE = ("Danh sách từ 3 dòng do máy in, không tự kể từng dòng: viết riêng một dòng [[ke tN.<danh sách>]] rồi mẫu của một dòng, {trường} là "
        "trường của từng dòng, {stt} là số thứ tự. Ví dụ: [[ke t1.khach]] {ten} – {so_cont} cont. Trên danh sách ghi một dòng nêu tên sổ "
        "hay kỳ và tổng số. Máy lấy đủ cả các dòng không hiện trong kết quả (con_lai, da_cat, bo_qua_tiep; khỏi tra trang sau hay tra lại "
        "với toi_da lớn hơn) và tự ghi còn bao nhiêu, nên đừng viết còn bao nhiêu hay chưa đủ. Danh sách dài máy in 10 dòng đầu; người hỏi "
        "xin đủ (\"cụ thể\", \"kể hết\", \"tất cả\", \"đủ 32 khách\") thì [[ke t1.khach | het]], xin đúng 5 thì [[ke t1.khach | 5]]. "
        "Chỉ lấy dòng hợp điều kiện: [[ke t1.khach | so_cont>=3]], [[ke t1.chuyen | destination~hải phòng | event_date>=2026-12-10]], ô trống "
        "[[ke t1.chuyen | unit_price_vnd=trống]]; khi đó số dòng hợp viết {so_dong}, tổng của chúng viết {tong.so_cont}, không tự đếm hay "
        "cộng (nhiều dòng [[ke …]] thì {so_dong_2}, {tong_2.so_cont} là của dòng thứ hai). Chỉ hỏi có mấy, không cần kể thì thêm số dòng 0: "
        "[[ke t1.chuyen | unit_price_vnd=trống | 0]]. Không nói với người hỏi về dòng này hay kênh hiện được mấy dòng. ")


class MarkError(ValueError):
    """Dòng `[[ke …]]` sai; `str(error)` trả lại model kèm cái dùng được."""


def _at(node: object, path: str) -> object:
    """Giá trị ở đường dẫn, None khi không có."""
    try:
        return verify._lookup(node, path.split("."))
    except KeyError:
        return None


def _lists(node: object, path: str = "") -> list[str]:
    """Đường dẫn các danh sách dòng trong một kết quả, để chỉ lại cho model."""
    if not isinstance(node, dict):
        return []
    here = [f"{path}{key}" for key, value in node.items() if isinstance(value, list) and value and isinstance(value[0], dict)]
    return here + [found for key, value in node.items() for found in _lists(value, f"{path}{key}.")]


def _split(result: dict, path: str) -> tuple[list[dict], int]:
    """(các dòng thật của danh sách, số dòng công cụ báo chưa đưa ra)."""
    rows = [row for row in _at(result, path) or [] if isinstance(row, dict)]   # type: ignore[union-attr]
    hidden = sum(value for key in REST.get(path, ()) if isinstance(value := result.get(key), int))
    if rows and set(rows[-1]) == {"con_lai"}:
        hidden += rows.pop()["con_lai"]
    total = result.get(TOTALS.get(path, ""))
    return rows, max(hidden, total - len(rows)) if isinstance(total, int) else hidden


def rows_of(ctx: tools.Context, results: list[dict], recipe: list[tuple[str, dict]], index: int, path: str) -> tuple[list[dict], int]:
    """Đủ dòng của danh sách: chạy lại đúng lần tra đó không cắt (`phan_trang.whole`), vì phần đưa model có thể đã cắt. `ctx` giữ dữ liệu đã
    đọc cho câu này nên không đọc API lần nữa, trừ danh sách API tự chia trang (`bo_qua_tiep`). Không chạy lại được (kết quả dựng sẵn, lỗi)
    thì dùng phần đang có và số dòng còn thiếu."""
    rows, hidden = _split(results[index], path)
    name, args = recipe[index] if index < len(recipe) else ("", {})
    if name not in tools.BY_NAME:
        return rows, hidden
    if "toi_da" in tools.BY_NAME[name].params:
        args = {**args, "toi_da": phan_trang.WHOLE_ROWS}
    more: list[dict] = []
    with phan_trang.whole():
        while True:
            page, error = tools.run(ctx, name, args)
            if error or not isinstance(_at(page, path), list):
                return rows, hidden
            part, left = _split(page, path)
            more += part
            if not part or not page.get("bo_qua_tiep") or len(more) >= MAX_PRINTED:
                break
            args = {**args, "bo_qua": page["bo_qua_tiep"]}
    if path in TOTALS:
        left = max(page.get(TOTALS[path], 0) - (recipe[index][1].get("bo_qua") or 0) - len(more), 0)
    return (more, left) if len(more) >= len(rows) else (rows, hidden)


def _fields(rows: list[dict]) -> str:
    return ", ".join(sorted({key for row in rows[:20] for key in row if verify.placeholder_kind([key])}))


def number(text: str) -> int | None:
    return verify._as_vnd(text.replace(".", "") if GROUPED.fullmatch(text) else text)


def keep(value: object, op: str, want: str) -> bool:
    """Một ô có hợp điều kiện không. Ô trống chỉ hợp `=trống` và `!=`: NULL không phải 0."""
    if fold(want) in BLANK:
        return (value in (None, "")) == (op == "=")
    if value in (None, ""):
        return op == "!="
    text, left, right = str(value), verify._as_vnd(value), number(want)
    if op == "~":
        return fold(want) in fold(text)
    if left is None or right is None:
        if op in ("=", "!="):
            same = text[:len(want)] == want if ISO.fullmatch(want) else fold(text) == fold(want)
            return same == (op == "=")
        if not ISO.fullmatch(want):
            raise MarkError(f"điều kiện {op}{want} chỉ so được số hay ngày YYYY-MM-DD")
        left, right = text[:len(want)], want   # type: ignore[assignment]
    return {"=": left == right, "!=": left != right, ">=": left >= right, "<=": left <= right, ">": left > right, "<": left < right}[op]   # type: ignore[operator]


def parse(options: str, template: str) -> tuple[list[tuple[str, str, str]], int | None, bool, str]:
    """Phần sau tên danh sách → (điều kiện, số dòng xin, xin đủ, mẫu dòng)."""
    rules, count, every = [], None, False
    for part in (part.strip() for part in options.split("|")):
        if "{" in part:
            template = template or part
        elif part.isdigit():
            count = min(int(part), MAX_PRINTED)
        elif fold(part) in ("het", "tat ca", "du"):
            every = True
        elif found := RULE.fullmatch(part):
            rules.append((found.group(1), found.group(2), found.group(3).strip()))
        elif part:
            raise MarkError(f"không hiểu «{part}»: viết điều kiện như so_cont>=3, số dòng, hay het")
    return rules, count, every, template


def _template(text: str, index: int, path: str) -> str:
    """Mẫu dòng với `{trường}` trần: model hay viết cả đường dẫn của dòng đầu, hay gõ số thứ tự 1."""
    text = re.sub(rf"\{{t{index + 1}\.{re.escape(path)}\.(?:\d+\.|[A-Za-z]\.)?(\w+(?:\.\w+)*)\}}", r"{\1}", text.strip())
    text = FIRST_MARK.sub(r"\1{stt}", re.sub(r"^[-•*][ \t]+", "", text))
    if not FIELD.search(text):
        raise MarkError("thiếu mẫu dòng có {trường} ngay sau ]]")
    if typed := TYPED.search(verify.PLACEHOLDER.sub("", FIELD.sub("", text))):
        raise MarkError(f"mẫu dòng có số gõ tay «{typed.group(0)}», mọi dòng sẽ lặp số đó")
    return text


def _print(template: str, rows: list[dict], known: list[dict], source: dict, ref: str) -> list[str]:
    """Từng dòng theo mẫu. Trường lấy ở dòng; không dòng nào có thì lấy ở kết quả (tên sổ của một khách); ô trống ghi "chưa có"."""
    def cell(number: int, name: str) -> str:
        if name == "stt":
            return str(number + 1)
        if not verify.placeholder_kind(name.split(".")):
            raise MarkError(f"{{{name}}} không trích được; dòng có {_fields(known)}")
        if _at(rows[number], name) not in (None, ""):
            return f"{{{ref}.dong.{number}.{name}}}"
        if any(_at(row, name) not in (None, "") or name in row for row in known):
            return EMPTY
        if not isinstance(_at(source, name), (dict, list, type(None))):
            return f"{{{ref}.{name}}}"
        raise MarkError(f"không có {{{name}}}; dòng có {_fields(known)}")

    return [FIELD.sub(lambda found, number=number: cell(number, found.group(1)), template) for number in range(len(rows))]


def _sum(rows: list[dict], name: str) -> tuple[int, int]:
    """(tổng của trường ở mọi dòng khớp, số dòng chưa có số)."""
    if verify.placeholder_kind(name.split(".")) not in ("money", "count") or name.startswith("so_ngay") or name.endswith("_id"):
        raise MarkError(f"{{tong.{name}}} không cộng được, chỉ cộng trường tiền hay số đếm")
    values = [verify._as_vnd(_at(row, name)) for row in rows]
    if rows and all(value is None for value in values):
        raise MarkError(f"không có {{tong.{name}}}; dòng có {_fields(rows)}")
    return sum(value or 0 for value in values), sum(value is None for value in values)


def _nested(path: str, value: object) -> Any:
    for part in reversed(path.split(".")):
        value = {part: value}
    return value


def _merge(into: dict, more: dict) -> None:
    for key, value in more.items():
        if isinstance(value, dict) and isinstance(into.get(key), dict):
            _merge(into[key], value)
        else:
            into[key] = value


def _one_page(recipe: list[tuple[str, dict]], looks: dict[str, int], index: int) -> None:
    """Các trang của cùng một lần tra không in, không đếm riêng: dấu trên trang nào cũng đã lấy đủ, cộng các trang là tính trùng."""
    if not 0 <= index < len(recipe) or recipe[index][0] not in tools.BY_NAME:
        return
    name, args = recipe[index]
    key = f"{name} {sorted((key, str(value)) for key, value in args.items() if key not in ('bo_qua', 'toi_da', 'phien_du_lieu'))}"
    if looks.setdefault(key, index) != index:
        raise MarkError(f"t{looks[key] + 1} và t{index + 1} là các trang của cùng một danh sách; dùng riêng t{looks[key] + 1}, máy đã lấy đủ mọi trang")


def _block(ctx: tools.Context, found: re.Match, results: list[dict], recipe: list[tuple[str, dict]], ref: str,
           asked_all: bool) -> tuple[dict, list[dict], int, str]:
    """Một dòng `[[ke …]]` → (kết quả dựng thêm, các dòng khớp, số dòng chưa đọc được, chữ thay vào)."""
    picture = found.group(3) is not None
    index, path = int(found.group(1) or found.group(3)) - 1, "khach" if picture else found.group(2).strip(".")
    if not 0 <= index < len(results):
        raise MarkError(f"không có kết quả t{index + 1}, chỉ có t1 tới t{len(results)}")
    if cong_chon_so.CLOSED in results[index]:   # `rows_of` chạy lại công cụ nên sẽ in cả các dòng đã bỏ
        raise MarkError(f"t{index + 1} {cong_chon_so.CLOSED_NOTE}")
    if not isinstance(_at(results[index], path), list):
        raise MarkError(f"t{index + 1} không có danh sách {path}, chỉ có {', '.join(_lists(results[index])) or 'kết quả một dòng'}")
    rules, count, every, template = parse(found.group(4), found.group(5))
    rows, hidden = rows_of(ctx, results, recipe, index, path)
    for name, _op, _want in rules:
        if rows and not any(_at(row, name) is not None or name in row for row in rows):
            raise MarkError(f"không lọc được theo {name}; dòng có {_fields(rows)}")
    kept = [row for row in rows if all(keep(_at(row, name), op, want) for name, op, want in rules)]
    most = MAX_PRINTED if every or asked_all else len(kept) if len(kept) + hidden <= ALL_ROWS else FIRST_ROWS
    shown = [] if picture else kept[:most if count is None else count]
    source = {key: value for key, value in results[index].items() if not isinstance(value, (dict, list))}
    left = len(kept) - len(shown) + (0 if rules else hidden)
    made = {**source, "dong": shown, "so_dong": len(kept) + (0 if rules else hidden), "so_dong_con_lai": left,
            # mức tiền của điều kiện: model được nhắc lại "từ 500 triệu", số khác vẫn bị kiểm
            "nguong_vnd": [limit for name, _op, want in rules if name.endswith("_vnd") and (limit := number(want)) is not None]}
    if picture or count == 0:
        return made, kept, hidden, found.group(0) if picture else ""
    template = _template(template, index, path) if rows or template else template
    lines = _print(template, shown, rows, source, ref) or ["Không có."]
    if rules and hidden:
        lines.append("Chưa lọc được đủ danh sách.")
    elif left and count is None:
        unit, conts = UNITS.get(path.split(".")[-1], "dòng"), [row.get("so_cont") for row in kept[len(shown):]]
        if conts and not hidden and all(isinstance(cont, int) for cont in conts):
            made["so_cont_con_lai"] = sum(cont for cont in conts if cont)
            lines.append(f"Còn {{{ref}.so_dong_con_lai}} {unit}, {{{ref}.so_cont_con_lai}} cont.")
        else:
            lines.append(f"Còn {{{ref}.so_dong_con_lai}} {unit} nữa.")
    return made, kept, hidden, "\n".join(lines)


def _counts(node: object, key: str = "") -> set[int]:
    """Mọi số đếm trong kết quả công cụ (không gồm mã sổ, mã chuyến, năm)."""
    if isinstance(node, dict):
        return {value for name, child in node.items() for value in _counts(child, str(name))}
    if isinstance(node, list):
        return {value for child in node for value in _counts(child, key)}
    if not isinstance(node, int) or isinstance(node, bool) or key == "nam" or key.endswith("_id") or key.startswith("ma_"):
        return set()
    return {node} if verify.field_kind(key) in ("count", "name") else set()


def _typed_counts(pieces: list[str], known: set[int]) -> list[str]:
    return [f"dem_tay «{found.group(0)}» (không có trong kết quả: đừng tự đếm, dùng trường so_… hay {{so_dong}})"
            for piece in pieces for found in HAND_COUNT.finditer(verify.PLACEHOLDER.sub("§", piece))
            if int(found.group(1)) > HAND_OK and int(found.group(1)) not in known]


def _own_lines(draft: str) -> str:
    """Mỗi dấu `[[ke …]]` về đầu một dòng riêng: model hay viết giữa câu. Dấu chỉ để đếm (số dòng 0) dời xuống dưới câu, chữ quanh nó giữ nguyên;
    mẫu dòng viết ở hàng dưới thì kéo lên sau dấu."""
    lines: list[str] = []
    for raw in draft.split("\n"):
        marks = INLINE.findall(raw)
        counted = [mark for mark in marks if COUNT_ONLY.search(mark)]
        text = raw
        for mark in counted:
            text = text.replace(mark, "")
        if counted:
            text = re.sub(r"[ \t]{2,}", " ", text).strip()
        if len(marks) > len(counted) and not AT_START.match(text):
            text = INLINE.sub(r"\n\1", text).strip("\n")
        for piece in text.split("\n") if text or not marks else []:
            if lines and AT_START.fullmatch(lines[-1]) and "{" not in lines[-1] and not COUNT_ONLY.search(lines[-1]) and FIELD.search(piece):
                lines[-1] += " " + piece.strip()
            else:
                lines.append(piece)
        lines += counted
    return "\n".join(lines)


def expand(ctx: tools.Context | None, draft: str, results: list[dict], recipe: list[tuple[str, dict]], *,
           question: str = "", pictures: bool = False, text_only: bool = False) -> tuple[str, list[dict], list[str]]:
    """Bản nháp của model → (bản nháp đã in danh sách, kết quả kèm phần dựng thêm, lỗi trả lại model). Không có dòng `[[ke …]]` thì giữ nguyên;
    `results` không bị sửa. `pictures`: kênh gửi được ảnh, dòng `[[bang …]]` giữ lại cho `anh_bang.split` (dòng sai thì ở đó báo).
    `question`: câu người hỏi, để in đủ khi họ xin đủ mà model quên ghi `het`. `text_only`: kênh chỉ chữ (có lời dặn về
    `[[ke …]]`), số đếm gõ tay không có trong kết quả thì trả lại."""
    said = {int(value) for value in re.findall(r"\d{1,4}", question)}
    if "[[" not in draft and not STATS.search(draft):
        return draft, results, _typed_counts([draft], said | _counts(results)) if text_only else []
    draft, asked_all = _own_lines(draft), ASKED_ALL.search(fold(question)) is not None
    out, listed, blocks, problems, last = [], list(results), [], [], 0
    looks: dict[str, int] = {}
    for found in MARK.finditer(draft):
        out.append(draft[last:found.start()])
        last, ref, picture = found.end(), f"t{len(listed) + 1}", found.group(3) is not None
        try:
            _one_page(recipe, looks, int(found.group(1) or found.group(3)) - 1)
            made, kept, hidden, text = _block(ctx, found, results, recipe, ref, asked_all)   # type: ignore[arg-type]
        except MarkError as error:
            if picture and pictures:
                out.append(found.group(0))
            else:
                problems.append(f"ke_sai «{found.group(0).strip()[:80]}» ({error})")
            continue
        listed.append(made)
        blocks.append((len(out), ref, made, kept, hidden))
        out.append(text)
    out.append(draft[last:])
    places = {at for at, *_rest in blocks}
    printed = [at for at, _ref, made, *_rest in blocks if made["dong"]]
    if printed:   # phần còn lại máy đã ghi: bỏ dòng model tự ghi sau danh sách
        for number in range(printed[0] + 1, len(out)):
            if number not in places:
                out[number] = "\n".join(line for line in out[number].split("\n") if not LEFT_SAID.search(line) and not dem_theo.LEFT.search(line))

    def stat(found: re.Match) -> str:
        if not blocks:
            return found.group(0)
        order = int(found.group(1) or found.group(2) or 0)
        if order > len(blocks) or (not order and len(blocks) > 1):
            raise MarkError(f"có {len(blocks)} dấu: viết {{so_dong_1}} cho dấu thứ nhất, {{so_dong_2}} cho dấu thứ hai, {{tong_2.<trường>}} tương tự")
        _where, ref, made, kept, hidden = blocks[max(order, 1) - 1]
        name = found.group(3)
        if name is None:
            return f"{{{ref}.so_dong}}"
        if hidden:
            raise MarkError(f"chưa đủ dòng để cộng {{tong.{name}}}")
        total, missing = _sum(kept, name)
        if not isinstance(made.get("tong"), dict):
            made["tong"] = {}
        _merge(made["tong"], _nested(name, total))
        note = ""
        if missing:
            made["so_dong_thieu"] = missing
            note = f" (chưa kể {{{ref}.so_dong_thieu}} dòng chưa có số)"
        return f"{{{ref}.tong.{name}}}{note}"

    for number, piece in enumerate(out):
        if number in places:
            continue
        try:
            out[number] = STATS.sub(stat, piece)
        except MarkError as error:
            problems.append(f"ke_sai ({error})")
    text = "".join(out)
    if text_only:
        rules = {int(value) for found in MARK.finditer(draft) for value in re.findall(r"\d{1,4}", found.group(4))}
        problems += _typed_counts([piece for number, piece in enumerate(out) if number not in places],
                                  said | rules | _counts(listed) | {len(made["dong"]) for _at, _ref, made, *_rest in blocks})
    if not problems and (wrong := re.search(r"\[\[(?![ \t]*bang)[^\n]{0,60}|\{(?:so_dong(?:_\d)?|tong(?:_\d)?\.[\w.]+)\}", text)):
        problems.append(f"ke_sai «{wrong.group(0)}» ({{so_dong}} và {{tong.…}} chỉ dùng khi có dòng [[ke tN.<danh sách>]] <mẫu dòng>)")
    text = re.sub(r"\[\[(?![ \t]*bang)[^\n]*" if pictures else r"\[\[[^\n]*", "", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip(), listed, problems
