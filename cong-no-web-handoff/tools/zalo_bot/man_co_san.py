"""Màn có sẵn (HERMES-WEB-01 mục 7, HOI-MAN-01 mục 4): câu hay gặp cần vài lần tra và một màn theo công thức cố định (tình hình
một khách, vì sao nợ tháng X thay đổi, so sánh hai khách, rủi ro công nợ, khách lỡ hẹn trả…). Model chỉ nêu mẫu và ý (khách,
tháng); bot tự tra bằng đúng công cụ của bot (`look`: `model.run_tool` với BookGate, quyền theo vai trò, `tinh` chỉ với số đã có),
kết quả nối vào danh sách kết quả của câu như lần tra của model (mã tN, bộ kiểm số, dòng Sổ/Nguồn, ghim màn dùng như cũ), rồi dựng
màn bằng `man.build` từ tham số `dung_man` đầy đủ. Tham số đó là màn của câu: câu sau sửa màn ("bỏ cột ngày") như màn model dựng.

Trước 12/12/2026 các công thức này nằm trong kỹ năng Hermes web (SOUL sát trần 20.000 ký tự) và model gọi từng công cụ rồi
`dung_man` (rủi ro công nợ 4 lần, khách lỡ hẹn 7 lần). Mỗi mẫu có vài màn dự phòng theo thứ tự: màn đầu dựng được thì dùng (khách hết
nợ không có tuổi nợ, thác nợ không khớp thì chỉ bảng phiếu thu…); không màn nào dựng được thì chỉ trả kết quả để trả lời bằng chữ.
Kênh chỉ hiện chữ (Zalo) cũng tra như vậy, không dựng màn. Câu trả về kèm gợi ý viết chữ với chỗ trống đúng mã tN.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

from . import cong_chon_so, man, verify

NAME = "man_co_san"
MONTH = re.compile(r"\d{4}-(0[1-9]|1[0-2])")
MAX_MONTHS = 6
PROMISE_BOOKS = 5            # khách lỡ hẹn: chỉ xem 5 khách quá hạn nhiều nhất (hứa trả chỉ tra được từng khách)
TIERS = ("Chưa tới hạn", "Đến hạn tháng này", "Trễ 1–2 tháng", "Trễ 3–6 tháng", "Trễ trên 6 tháng")
LIST_ARGS = ("loc", "xep", "mat_hang", "tre_thang", "so_sanh", "toi_da")
LIST_TITLES = {"tat_ca": "Khách đang nợ", "qua_han": "Khách quá hạn", "tre_lau": "Khách trễ từ 3 tháng", "can_chu_y": "Khách cần chú ý",
               "moi": "Khách mới"}
NO_SCREEN = "Không dựng được màn từ dữ liệu này: trả lời bằng chữ."
TEXT_ONLY = "Kênh chỉ hiện chữ: không có màn, trả lời bằng chữ từ các kết quả."

Look = Callable[[str, dict], tuple[int, dict]]


class Miss(Exception):
    """Một lần tra không được: `reply` là kết quả lỗi của công cụ (`loi`, có khi `goi_y`)."""

    def __init__(self, reply: dict):
        super().__init__(reply.get("loi"))
        self.reply = reply


class BadParam(ValueError):
    """Tham số của mẫu sai: `str(error)` là mã lỗi trả model."""


def _col(field: str, nhan: str) -> dict:
    return {"truong": field, "nhan": nhan}


def _name(result: dict, fallback: str = "khách") -> str:
    name = result.get("ten")
    return name.strip() if isinstance(name, str) and name.strip() else fallback


def _has(result: dict, path: str) -> bool:
    try:
        return verify._lookup(result, path.split(".")) is not None
    except KeyError:
        return False


def _rows(node: object) -> bool:
    return isinstance(node, list) and any(isinstance(row, dict) and set(row) != {"con_lai"} for row in node)


def _cards(i: int, result: dict, title: str) -> dict:
    """Thẻ còn nợ, quá hạn của một kết quả `no_khach` (khách hết nợ chỉ có còn nợ, khách trả dư chỉ có số dư)."""
    if "tra_du_vnd" in result:
        return {"loai": "the_so", "tieu_de": title, "o": [{"cho": f"t{i}.tra_du_vnd", "nhan": "Trả dư"}]}
    cells = [{"cho": f"t{i}.no_vnd", "nhan": "Còn nợ"}]
    if "qua_han_vnd" in result:
        cells.append({"cho": f"t{i}.qua_han_vnd", "nhan": "Quá hạn", "muc": "xau"})
    return {"loai": "the_so", "tieu_de": title, "o": cells}


def _owes(i: int, result: dict) -> str:
    return f"trả dư {{t{i}.tra_du_vnd}}" if "tra_du_vnd" in result else f"còn nợ {{t{i}.no_vnd}}"


def _ages(title: str, refs: list[str]) -> dict:
    return {"loai": "chong", "tieu_de": title, "o": [{"cho": ref, "nhan": nhan} for ref, nhan in zip(refs, TIERS, strict=True)]}


def _book_ages(i: int) -> dict:
    return _ages("Tuổi nợ", [f"t{i}.theo_han_vnd.{n}" for n in range(5)])


def _month_arg(params: dict, key: str = "thang") -> str:
    value = params.get(key)
    if not isinstance(value, str) or not MONTH.fullmatch(value):
        raise BadParam(f"{key}_sai (YYYY-MM)")
    return value


def _months(params: dict) -> list[str]:
    value = params.get("cac_thang")
    if (not isinstance(value, list) or not 1 <= len(value) <= MAX_MONTHS
            or not all(isinstance(m, str) and MONTH.fullmatch(m) for m in value)):
        raise BadParam(f"cac_thang_sai (1-{MAX_MONTHS} tháng YYYY-MM)")
    return sorted(set(value))


# ---- Các mẫu: (tham số, look) → (màn ứng viên theo thứ tự, gợi ý viết chữ) ----

def tinh_hinh_khach(p: dict, look: Look) -> tuple[list[dict], str]:
    k, result = look("no_khach", {"khach_id": p.get("khach_id")})
    title = f"Tình hình nợ {_name(result)}"
    cards = _cards(k, result, "Còn nợ")
    if "qua_han_vnd" not in result:
        return [cards | {"tieu_de": title}], f"Khách hết nợ hay đang trả dư: chỉ nói {_owes(k, result)}."
    ages = f", nhóm trễ nặng nhất còn nợ (trễ 3–6 tháng là {{t{k}.theo_han_vnd.3}})" if _has(result, "theo_han_vnd.3") else ""
    return ([{"loai": "nhieu", "tieu_de": title, "khoi": [cards, _book_ages(k)]}, cards | {"tieu_de": title}],
            f"Một câu: còn nợ {{t{k}.no_vnd}}, quá hạn {{t{k}.qua_han_vnd}}{ages}.")


def vi_sao_no_doi(p: dict, look: Look) -> tuple[list[dict], str]:
    month = _month_arg(p)
    s, ledger = look("so_khach_thang", {"khach_id": p.get("khach_id"), "thang": month})
    b, book = look("bang_thu", {"khach_id": p.get("khach_id"), "thang": month})
    shown = verify.format_date(month)
    flow = {"loai": "thac", "tieu_de": f"Nợ tháng {shown}", "o": [
        {"cho": f"t{s}.thang_nay.prior_months_vnd", "nhan": "Nợ các tháng trước", "vai": "dau"},
        {"cho": f"t{s}.thang_nay.charges_vnd", "nhan": "Phát sinh trong tháng", "vai": "tang"},
        {"cho": f"t{s}.thang_nay.received_vnd", "nhan": "Thu trong tháng", "vai": "giam"},
        {"cho": f"t{s}.thang_nay.end_of_month_vnd", "nhan": "Nợ cuối tháng", "vai": "cuoi"}]}
    receipts = {"loai": "bang", "tieu_de": "Phiếu thu", "nguon": f"t{b}.phieu_cua_khach",
                "cot": [_col("date", "Ngày tiền về"), _col("method", "Hình thức"), _col("amount_vnd", "Số tiền")]}
    title = f"Vì sao nợ tháng {shown} thay đổi"
    screens = ([{"loai": "nhieu", "tieu_de": title, "khoi": [flow, receipts]}, receipts | {"tieu_de": f"Phiếu thu tháng {shown}"}]
               if _rows(book.get("phieu_cua_khach")) else [flow | {"tieu_de": title}])
    if not all(_has(ledger, f"thang_nay.{key}") for key in ("charges_vnd", "received_vnd", "end_of_month_vnd")):
        return screens, "Sổ không có số của tháng này: nói chưa tra được, mời mở Sổ khách tháng đó."
    return screens, (f"Phát sinh {{t{s}.thang_nay.charges_vnd}} và thu {{t{s}.thang_nay.received_vnd}} trong tháng làm nợ tăng hay "
                     f"giảm, nợ cuối tháng {{t{s}.thang_nay.end_of_month_vnd}}. Phiếu thu tính theo ngày tiền về nên cộng phiếu có "
                     "thể khác Thu trong tháng của sổ; khác thì nói vậy.")


def so_sanh_khach(p: dict, look: Look) -> tuple[list[dict], str]:
    if p.get("khach_id") == p.get("khach_id_2"):
        raise BadParam("hai_khach_trung")
    a, left = look("no_khach", {"khach_id": p.get("khach_id")})
    b, right = look("no_khach", {"khach_id": p.get("khach_id_2")})
    title = f"So sánh {_name(left)} và {_name(right)}"
    cards_a, cards_b = _cards(a, left, _name(left)), _cards(b, right, _name(right))
    screens = [{"loai": "nhieu", "canh": True, "tieu_de": title, "khoi": [cards_a, cards_b]}]
    if "theo_han_vnd" in left and "theo_han_vnd" in right:
        screens.insert(0, {"loai": "nhieu", "canh": True, "tieu_de": title,
                           "khoi": [cards_a, _book_ages(a), cards_b, _book_ages(b)]})
    return screens, (f"Khách nào nợ nhiều hơn, quá hạn nhiều hơn; mỗi số tiền đi cùng tên sổ của nó trong cùng câu "
                     f"({{t{a}.ten}} {_owes(a, left)}, {{t{b}.ten}} {_owes(b, right)}).")


def no_tung_thang(p: dict, look: Look) -> tuple[list[dict], str]:
    n, result = look("no_theo_thang", {"khach_id": p.get("khach_id")})
    return ([{"loai": "cot", "tieu_de": f"Nợ còn của từng tháng {result.get('nam') or ''}".strip(), "nguon": f"t{n}.no_tung_thang",
              "cot": [_col("thang", "Tháng"), _col("con_no_vnd", "Còn nợ")]}],
            "Tháng còn nợ nhiều nhất, tháng cũ nhất còn nợ. Số là phần nợ phát sinh tháng đó còn chưa thu, không phải nợ cuối "
            f"tháng: nói \"nợ của tháng 9 còn …\" (tháng 9 là {{t{n}.theo_thang_vnd.9}}).")


def no_cuoi_thang_khach(p: dict, look: Look) -> tuple[list[dict], str]:
    found = [look("so_khach_thang", {"khach_id": p.get("khach_id"), "thang": month}) for month in _months(p)]
    last, result = found[-1]
    tail = (f" (tháng cuối {{t{last}.thang_nay.end_of_month_vnd}})" if _has(result, "thang_nay.end_of_month_vnd") else "")
    return ([{"loai": "cot", "tieu_de": "Nợ cuối tháng", "nguon": [f"t{i}" for i, _result in found],
              "cot": [_col("thang", "Tháng"), _col("thang_nay.end_of_month_vnd", "Nợ cuối tháng")]}],
            f"Nợ cuối tháng gần nhất{tail}, tăng hay giảm so với tháng đầu.")


def _ratio(look: Look, board: dict, key: str) -> int | None:
    """`tinh` `ti_le` phần `key` trên tổng nợ; thiếu số hay `tinh` từ chối thì bỏ phần tỉ lệ, không làm hỏng màn."""
    part, total = verify._as_vnd(board.get(key)), verify._as_vnd(board.get("tong_no_vnd"))
    if part is None or not total:
        return None
    try:
        return look("tinh", {"phep": "ti_le", "so": [str(part), str(total)]})[0]
    except Miss:
        return None


def _top_table(t: int) -> dict:
    return {"loai": "bang", "tieu_de": "Khách nợ nhiều nhất", "nguon": f"t{t}.khach_no_nhieu_nhat",
            "cot": [_col("name", "Khách"), _col("outstanding_vnd", "Còn nợ"), _col("oldest_open_month", "Nợ từ tháng")]}


def _board_ages(t: int) -> dict:
    return _ages("Tuổi nợ cả sổ", [f"t{t}.theo_han.{n}.receivable_vnd" for n in range(5)])


def rui_ro(p: dict, look: Look) -> tuple[list[dict], str]:
    t, board = look("tong_quan", {})
    over, long = _ratio(look, board, "qua_han_vnd"), _ratio(look, board, "qua_han_lau_vnd")
    def share(i: int | None) -> list[dict]:
        return [{"cho": f"t{i}.ti_le_phan_tram", "nhan": "tổng nợ"}] if i else []

    cards = {"loai": "the_so", "tieu_de": "Rủi ro", "o": [
        {"cho": f"t{t}.qua_han_vnd", "nhan": "Quá hạn", "muc": "xau",
         "phu": [*share(over), {"cho": f"t{t}.so_khach_qua_han", "nhan": "khách quá hạn"}]},
        {"cho": f"t{t}.tong_no_vnd", "nhan": "Tổng nợ", "phu": [{"cho": f"t{t}.so_khach_no", "nhan": "khách còn nợ"}]},
        {"cho": f"t{t}.qua_han_lau_vnd", "nhan": "Trễ từ 3 tháng", "muc": "xau", "phu": share(long)}]}
    title = "Rủi ro công nợ"
    screens = [{"loai": "nhieu", "tieu_de": title, "khoi": [cards, _board_ages(t), _top_table(t)]},
               {"loai": "nhieu", "tieu_de": title, "khoi": [cards, _board_ages(t)]}, cards | {"tieu_de": title}]
    def pct(i: int | None) -> str:
        return f" ({{t{i}.ti_le_phan_tram}}% tổng nợ)" if i else ""

    return screens, (f"Quá hạn {{t{t}.qua_han_vnd}}{pct(over)}, trễ từ 3 tháng {{t{t}.qua_han_lau_vnd}}{pct(long)}; "
                     "không kể lại bảng.")


def tuoi_no_so(p: dict, look: Look) -> tuple[list[dict], str]:
    t, _board = look("tong_quan", {})
    return [_board_ages(t)], f"Quá hạn {{t{t}.qua_han_vnd}} và nhóm trễ nặng nhất còn nợ (trễ trên 6 tháng là {{t{t}.theo_han.4.receivable_vnd}})."


def khach_no_nhieu_nhat(p: dict, look: Look) -> tuple[list[dict], str]:
    t, board = look("tong_quan", {})
    if not _rows(board.get("khach_no_nhieu_nhat")):
        return [], "Không có khách nào đang nợ: nói vậy."
    return [_top_table(t)], (f"Chỉ nêu khách đầu {{t{t}.khach_no_nhieu_nhat.0.name}} – {{t{t}.khach_no_nhieu_nhat.0.outstanding_vnd}} "
                             "và mời xem bảng (tối đa 10 khách; hỏi hơn thì mời mở Tổng quan).")


def no_theo_mat_hang(p: dict, look: Look) -> tuple[list[dict], str]:
    t, board = look("tong_quan", {})
    if not _rows(board.get("theo_mat_hang")):
        return [], "Tổng quan chưa có số theo mặt hàng: nói chưa có số, không tự cộng."
    bars = {"loai": "cot", "tieu_de": "Còn phải thu theo mặt hàng", "nguon": f"t{t}.theo_mat_hang",
            "cot": [_col("mat_hang", "Mặt hàng"), _col("con_phai_thu_vnd", "Còn phải thu")]}
    table = {"loai": "bang", "tieu_de": "Quá hạn theo mặt hàng", "nguon": f"t{t}.theo_mat_hang",
             "cot": [_col("mat_hang", "Mặt hàng"), _col("qua_han_vnd", "Quá hạn"), _col("so_khach", "Số khách")]}
    screens = [{"loai": "nhieu", "tieu_de": "Nợ theo mặt hàng", "khoi": [bars, table]}, bars] if p.get("chi_tiet") else [bars]
    return screens, (f"Mặt hàng còn phải thu nhiều nhất {{t{t}.theo_mat_hang.0.mat_hang}} – {{t{t}.theo_mat_hang.0.con_phai_thu_vnd}}; "
                     "mặt hàng nhỏ gộp vào Khác.")


def no_cty_theo_thang(p: dict, look: Look) -> tuple[list[dict], str]:
    t, _result = look("no_cuoi_thang", {})
    return ([{"loai": "cot", "tieu_de": "Tổng nợ cuối từng tháng", "nguon": f"t{t}.theo_thang", "kieu_ve": "duong",
              "cot": [_col("thang", "Tháng"), _col("no_cuoi_thang_vnd", "Nợ cuối tháng")]}],
            "Nợ cuối tháng gần nhất (tháng này chưa hết là số đến hôm nay), tăng hay giảm so với đầu khoảng.")


def thu_nhieu_thang(p: dict, look: Look) -> tuple[list[dict], str]:
    found = [look("bang_thu", {"thang": month})[0] for month in _months(p)]
    return ([{"loai": "cot", "tieu_de": "Tiền thu từng tháng", "nguon": [f"t{i}" for i in found],
              "cot": [_col("thang", "Tháng"), _col("tong_thang.total_vnd", "Đã thu")]}],
            f"Tháng thu nhiều nhất và số đó (tháng đầu là {{t{found[0]}.tong_thang.total_vnd}}); Bảng thu tính theo ngày tiền về.")


def thu_tung_ngay(p: dict, look: Look) -> tuple[list[dict], str]:
    t, result = look("bang_thu", {"thang": _month_arg(p)} if "thang" in p else {})
    screens = ([{"loai": "cot", "tieu_de": f"Tiền thu từng ngày {verify.format_date(result.get('thang')) or ''}".strip(),
                 "nguon": f"t{t}.theo_ngay", "cot": [_col("date", "Ngày"), _col("total_vnd", "Đã thu")]}]
               if _rows(result.get("theo_ngay")) else [])
    return screens, (f"Tháng {{t{t}.thang}} thu {{t{t}.tong_thang.total_vnd}} từ {{t{t}.tong_thang.count}} phiếu; ngày thu nhiều "
                     "nhất.")


def hua_lo_hen(p: dict, look: Look) -> tuple[list[dict], str]:
    d, listing = look("danh_sach_khach", {"loc": "qua_han", "xep": "qua_han", "toi_da": PROMISE_BOOKS})
    books = [row["khach_id"] for row in listing.get("khach") or [] if isinstance(row, dict) and isinstance(row.get("khach_id"), int)]
    missed = []
    for ident in books[:PROMISE_BOOKS]:
        try:
            i, result = look("hua_tra", {"khach_id": ident})
        except Miss:
            continue   # một sổ tra lỗi: bỏ sổ đó, vẫn xem các sổ khác
        if _rows(result.get("hua_lo_hen")):
            missed.append(f"t{i}.hua_lo_hen")
    seen = f"Chỉ xem {len(books)} khách quá hạn nhiều nhất (danh sách ở t{d}); khách khác thì hỏi theo tên."
    if not missed:
        return [], f"Không khách nào trong số đó lỡ hẹn trả: nói vậy. {seen}"
    return ([{"loai": "bang", "tieu_de": "Hứa trả đã lỡ hẹn", "nguon": missed,
              "cot": [_col("ten", "Khách"), _col("on_date", "Hẹn trả"), _col("amount_vnd", "Hứa trả"), _col("paid_vnd", "Đã về trong hạn")]}],
            f"Ai lỡ hẹn, hẹn ngày nào. {seen}")


def _list_columns(call: dict) -> list[dict]:
    """Cột bảng khách theo điều kiện lọc, xếp (tối đa 6): tên, còn nợ, rồi đúng các cột câu hỏi cần."""
    loc, xep = call.get("loc") or "tat_ca", call.get("xep") or "no"
    cols = [_col("ten", "Khách"), _col("no_vnd", "Còn nợ")]
    if "tre_thang" in call:   # phần nợ đã trễ theo đúng số tháng hỏi (tre_vnd), không phải cột "từ 3 tháng" cố định
        cols.append(_col("tre_vnd", "Đã trễ"))
    cols.append(_col("qua_han_vnd", "Quá hạn"))
    if loc in ("tre_lau", "can_chu_y") and "tre_thang" not in call:
        cols.append(_col("qua_han_lau_vnd", "Trễ từ 3 tháng"))
    if xep == "no_cu" or "tre_thang" in call:
        cols.append(_col("thang_no_cu_nhat", "Nợ từ tháng"))
    if xep == "lau_chua_tra":
        cols += [_col("tra_lan_cuoi", "Trả lần cuối"), _col("so_ngay_tu_lan_tra", "Số ngày chưa trả")]
    if call.get("mat_hang"):
        cols.append(_col("mat_hang", "Mặt hàng"))
    return cols[:6]


def list_title(call: dict) -> str:
    """Tên bảng khách theo điều kiện lọc; dùng chung với ảnh bảng trong chat (`anh_bang`)."""
    if "tre_thang" in call:
        title = f"Khách trễ {'từ' if call.get('so_sanh') == 'gte' else 'trên'} {call['tre_thang']} tháng"
    else:
        title = LIST_TITLES.get(call.get("loc") or "tat_ca", "Khách đang nợ")
    return title + (f" – {call['mat_hang']}" if isinstance(call.get("mat_hang"), str) else "")


def danh_sach_khach(p: dict, look: Look) -> tuple[list[dict], str]:
    call = {key: p[key] for key in LIST_ARGS if key in p}
    d, result = look("danh_sach_khach", call)
    title = list_title(call)
    if not _rows(result.get("khach")):
        return [], "Không khách nào khớp: nói vậy."
    late = f"nợ đã trễ {{t{d}.tong_tre_khop_vnd}} (tổng nợ {{t{d}.tong_no_khop_vnd}})" if _has(result, "tong_tre_khop_vnd") \
        else f"tổng nợ {{t{d}.tong_no_khop_vnd}}"
    return ([{"loai": "bang", "tieu_de": title, "nguon": f"t{d}.khach", "cot": _list_columns(call)}],
            f"{{t{d}.so_khach_khop}} khách khớp, {late}, khách đầu {{t{d}.khach.0.ten}}; còn "
            f"{{t{d}.so_khach_con_lai}} khách không lên bảng thì mời mở Tổng quan.")


MAU: dict[str, tuple[Callable[[dict, Look], tuple[list[dict], str]], str]] = {
    "tinh_hinh_khach": (tinh_hinh_khach, "khach_id: tình hình hay tuổi nợ một khách (thẻ còn nợ, quá hạn; thanh tuổi nợ)"),
    "vi_sao_no_doi": (vi_sao_no_doi, "khach_id, thang: vì sao nợ tháng đó tăng, giảm, thay đổi (thác nợ đầu → phát sinh → thu → "
                                     "nợ cuối; bảng phiếu thu)"),
    "so_sanh_khach": (so_sanh_khach, "khach_id (khách nêu trước), khach_id_2: so sánh nợ hai khách cạnh nhau"),
    "no_tung_thang": (no_tung_thang, "khach_id: nợ còn của từng tháng năm nay, biểu đồ nợ theo tháng của một khách"),
    "no_cuoi_thang_khach": (no_cuoi_thang_khach, "khach_id, cac_thang: số dư cuối tháng của một khách qua các tháng (chỉ khi hỏi "
                                                 "\"cuối tháng\")"),
    "rui_ro": (rui_ro, "rủi ro, tình hình nợ cả sổ (thẻ quá hạn, tổng nợ, trễ từ 3 tháng kèm phần trăm; tuổi nợ; khách nợ nhiều "
                       "nhất)"),
    "tuoi_no_so": (tuoi_no_so, "chỉ tuổi nợ cả sổ"),
    "khach_no_nhieu_nhat": (khach_no_nhieu_nhat, "khách nợ nhiều nhất, tối đa 10 (dù không nói \"danh sách\")"),
    "no_theo_mat_hang": (no_theo_mat_hang, "nợ theo mặt hàng (cột); chi_tiet true thêm bảng quá hạn, số khách"),
    "no_cty_theo_thang": (no_cty_theo_thang, "tổng nợ cả công ty cuối từng tháng, 12 tháng tới tháng này (đường)"),
    "thu_nhieu_thang": (thu_nhieu_thang, "cac_thang: tiền thu từng tháng (cột)"),
    "thu_tung_ngay": (thu_tung_ngay, "thang (mặc định tháng này): tiền thu từng ngày trong tháng (cột)"),
    "hua_lo_hen": (hua_lo_hen, "khách nào hứa trả mà lỡ hẹn, hỏi chung không nêu tên (chỉ xem 5 khách quá hạn nhiều nhất)"),
    "danh_sach_khach": (danh_sach_khach, "loc, xep, mat_hang, tre_thang, so_sanh, toi_da như công cụ danh_sach_khach: bảng khách "
                                         "theo điều kiện, bot chọn cột"),
}
NEEDS = {"tinh_hinh_khach": ("khach_id",), "vi_sao_no_doi": ("khach_id", "thang"), "so_sanh_khach": ("khach_id", "khach_id_2"),
         "no_tung_thang": ("khach_id",), "no_cuoi_thang_khach": ("khach_id", "cac_thang"), "thu_nhieu_thang": ("cac_thang",)}
_MONTH = {"type": "string", "description": "tháng YYYY-MM"}
TOOL = {
    "name": NAME,
    "description": (
        "Câu hay gặp có sẵn cách tra và màn: một lần gọi thay cho các lần tra và dung_man. Bot tự gọi các công cụ cần (kết quả có "
        "mã tN như khi bạn gọi, trả kèm), dựng màn bên phải trên trang Hỏi đáp (kênh chỉ chữ thì chỉ tra), và trả `goi_y` cách "
        "viết chữ với chỗ trống đúng mã. Kết quả đã có trong câu (cùng công cụ, cùng tham số) thì dùng lại, không tra lại. mau: "
        + "; ".join(f"{key} ({text})" for key, (_plan, text) in MAU.items()) + "."),
    "input_schema": {
        "type": "object",
        "properties": {
            "mau": {"type": "string", "enum": list(MAU)},
            "khach_id": {"type": "integer", "description": "mã sổ khách (tim_khach, hay \"(sổ N)\" trong câu)"},
            "khach_id_2": {"type": "integer", "description": "so_sanh_khach: khách thứ hai"},
            "thang": _MONTH,
            "cac_thang": {"type": "array", "items": _MONTH, "minItems": 1, "maxItems": MAX_MONTHS, "description": "các tháng"},
            "chi_tiet": {"type": "boolean"},
            "loc": {"type": "string", "enum": ["tat_ca", "qua_han", "tre_lau", "can_chu_y", "moi"]},
            "xep": {"type": "string", "enum": ["no", "qua_han", "lau_chua_tra", "no_cu"]},
            "mat_hang": {"type": "string"}, "tre_thang": {"type": "integer"},
            "so_sanh": {"type": "string", "enum": ["gt", "gte"]}, "toi_da": {"type": "integer"},
        },
        "required": ["mau"],
        "additionalProperties": False,
    },
}


def _listing(seen: list[tuple[int, str, dict, bool]]) -> list[dict]:
    """Kết quả gửi model: lần tra mới đủ nội dung; kết quả đã có trong câu chỉ mã (model đã thấy)."""
    out, done = [], set()
    for index, name, result, fresh in seen:
        if index in done:
            continue
        done.add(index)
        out.append({"ma": f"t{index}", "cong_cu": name, **(result if fresh else {"da_co": True})})
    return out


def run(args: object, results: list[dict], look: Callable[[str, dict], tuple[int, dict, bool]],
        screens: bool) -> tuple[dict | None, dict | None, dict]:
    """Một lần gọi `man_co_san` → (màn hay None, tham số `dung_man` đã dựng màn, câu trả về model). `look(công cụ, tham số)` tra hay
    dùng lại kết quả của câu → (mã N của tN, kết quả, có phải lần tra mới), lỗi thì ném `Miss`; `results` là danh sách kết quả
    của câu (look nối vào đó). `screens`: kênh có ngăn vẽ màn."""
    params: dict[str, Any] = dict(args) if isinstance(args, dict) else {}
    mau = params.get("mau")
    if mau not in MAU:
        return None, None, {"loi": f"mau_sai «{mau}»", "goi_y": "chọn mau trong danh sách, hay tự tra rồi gọi dung_man"}
    missing = [key for key in NEEDS.get(mau, ()) if key not in params]
    if missing:
        return None, None, {"loi": f"thieu_tham_so «{', '.join(missing)}»", "goi_y": "thêm tham số rồi gọi lại"}
    seen: list[tuple[int, str, dict, bool]] = []

    def tracked(name: str, call: dict) -> tuple[int, dict]:
        index, result, fresh = look(name, call)
        seen.append((index, name, result, fresh))
        return index, result

    try:
        candidates, hint = MAU[mau][0](params, tracked)
    except BadParam as error:
        return None, None, {"loi": str(error), "goi_y": "sửa tham số rồi gọi lại"}
    except Miss as miss:
        return None, None, {**miss.reply, "mau": mau, "goi_y": miss.reply.get("goi_y") or "sửa tham số, hay trả lời bằng kết quả đã có",
                            "ket_qua": _listing(seen)}
    if any(cong_chon_so.CLOSED in result for _index, _name, result, _fresh in seen):   # rỗng vì đã đóng, không phải vì không có khách nào
        return None, None, {"mau": mau, "da_dung": False, "goi_y": f"Không dùng được bảng này: {cong_chon_so.CLOSED_NOTE}.", "ket_qua": _listing(seen)}
    screen = used = None
    for candidate in candidates if screens else []:
        built, _reply = man.build(candidate, results)
        if built is not None:
            screen, used = built, candidate
            break
    lead = TEXT_ONLY if not screens else man.TIP if screen is not None else NO_SCREEN
    reply: dict[str, Any] = {"mau": mau, "da_dung": screen is not None}
    if screen is not None:
        reply |= {"loai": screen["loai"], **({"khoi": [block["loai"] for block in screen["khoi"]]} if screen["loai"] == "nhieu" else {})}
    return screen, used, {**reply, "goi_y": f"{lead} Chữ: {hint}", "ket_qua": _listing(seen)}
