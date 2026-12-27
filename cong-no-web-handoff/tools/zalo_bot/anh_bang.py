"""Ảnh bảng kèm câu trả lời là danh sách khách nợ (WECHAT-BOT-01 mục 7, specs/bot-wechat.md "Ảnh bảng").

Model viết một, hai câu tóm tắt rồi thêm dòng `[[bang tM]]`; bot bỏ dòng đó (`split`), dựng bảng từ đúng kết quả tra `tM`, vẽ ảnh
(`ve_bang`) và gửi qua kênh (`send`). Số trong bảng đi thẳng từ kết quả công cụ, không qua tay model. Ảnh không vẽ hay không gửi
được thì cùng các dòng đó đi bằng chữ (`as_text`), để người hỏi không chỉ nhận câu tóm tắt.
"""

from __future__ import annotations

import asyncio
import base64
import calendar
import datetime as dt
import re
from typing import Any

from . import (
    cong_chon_so,
    ke_ds,
    man_co_san,
    man_khoi,
    protocol,
    tools,
    ve_bang,
    verify,
    zalo_chu,
)

TOOL = "danh_sach_khach"
MAX_ROWS = 30        # khách tối đa trong một ảnh
TEXT_ROWS = 10       # khách tối đa khi phải gửi bằng chữ
WAIT = 60            # giây chờ kênh báo đã gửi: xin chỗ, tải lên, gửi
MARK = re.compile(r"^[ \t]*\[\[[ \t]*bang[ \t]+t(\d{1,2})([^\]\n]*)\]\][ \t]*$", re.MULTILINE | re.IGNORECASE)
BAD = ("anh_bang_sai «{}» (phải trỏ tới kết quả danh_sach_khach có khách; lọc được no_vnd, qua_han_vnd, qua_han_lau_vnd, "
       "tre_vnd, so_ngay_tu_lan_tra; không thì bỏ dòng đó và kể bằng chữ)")
# Cột lọc được ở dòng `[[bang tM | no_vnd>=500000000]]` và chữ ghi vào tên bảng.
FILTERS = {"no_vnd": "còn nợ", "qua_han_vnd": "quá hạn", "qua_han_lau_vnd": "trễ từ 3 tháng", "tre_vnd": "đã trễ", "so_ngay_tu_lan_tra": "số ngày chưa trả"}
SAID_OPS = {">=": "từ", ">": "trên", "<=": "không quá", "<": "dưới"}
LINE = ("Kênh này gửi được ảnh bảng. Câu hỏi xin danh sách khách nợ (khách nào trễ từ 3 tháng, danh sách khách quá hạn, ai nợ nhiều nhất, "
        "ai lâu chưa trả nhất, 5 khách nợ nhiều nhất) thì tra danh_sach_khach, viết một hai câu tóm tắt: bao nhiêu khách, tổng bao nhiêu, ai "
        "đứng đầu; không liệt kê các khách còn lại. Rồi thêm một dòng cuối [[bang tM]], tM là mã kết quả danh_sach_khach đó: bot thay dòng này "
        "bằng ảnh có tên, tổng nợ và số đang hỏi của mọi khách khớp, gồm cả khách chưa hiện trong kết quả, nên đừng mời xem tiếp. Chỉ ghi thêm "
        "số khách khi hỏi ai nhất ([[bang tM 10]]) hay xin đúng số khách ([[bang tM 5]]). Hỏi theo mức tiền thì lọc ngay ở dòng đó: [[bang tM | no_vnd>500000000]] "
        "(no_vnd, qua_han_vnd, tre_vnd); số khách hợp mức viết {so_dong}, tổng nợ của họ viết {tong.no_vnd}. Mọi câu khác (hỏi có bao nhiêu khách, tổng bao "
        "nhiêu, một khách có tên, cần gọi hay cần đòi ai, hay chỉ có một hai khách khớp) thì trả lời như thường, không có dòng đó. Không nói với người hỏi vì sao có "
        "ảnh hay không có ảnh.\n")
ORDER_SAID = {"no": "xếp theo tổng nợ", "qua_han": "xếp theo quá hạn", "lau_chua_tra": "lâu chưa trả trước", "no_cu": "nợ cũ trước"}
SORTED_BY = {"qua_han": "qua_han_vnd", "lau_chua_tra": "tra_lan_cuoi", "no_cu": "thang_no_cu_nhat"}   # cột gạch chân như Tổng quan


def _asked(call: dict) -> tuple[str, str, str | None]:
    """Cột tiền theo điều câu hỏi đang hỏi: (trường, nhãn, trường tổng của mọi khách khớp)."""
    if "tre_thang" in call:
        return "tre_vnd", "Đã trễ", "tong_tre_khop_vnd"
    if call.get("loc") == "tre_lau":
        return "qua_han_lau_vnd", "Trễ từ 3 tháng", None
    if call.get("xep") == "lau_chua_tra":
        return "tra_lan_cuoi", "Trả gần nhất", None
    if call.get("xep") == "no_cu":
        return "thang_no_cu_nhat", "Nợ từ tháng", None
    return "qua_han_vnd", "Quá hạn", "tong_qua_han_khop_vnd"


def _matched(ctx: tools.Context, page: dict, call: dict) -> list[dict]:
    """Mọi khách khớp lần tra, kể cả phần chưa đưa model; không lấy được đủ thì danh sách rỗng."""
    rows, part = [], {"tiep_tu": 0}
    while part["tiep_tu"] is not None:
        part, error = tools.run(ctx, TOOL, {**call, "phien_du_lieu": page.get("phien_du_lieu"), "toi_da": tools.LIST_MAX, "bo_qua": part["tiep_tu"]})
        if error or not part["khach"]:
            return []
        rows += part["khach"]
    return rows


def _filtered(ctx: tools.Context, result: dict, call: dict, rules: list[tuple[str, str, str]]) -> dict:
    """Kết quả tra chỉ còn khách hợp điều kiện của dòng `[[bang …]]`, tổng cộng lại theo đúng các khách đó."""
    if any(name not in FILTERS or op not in SAID_OPS for name, op, _want in rules):
        raise man_khoi.ManError("loc_sai")
    rows = [row for row in _matched(ctx, result, call) if all(ke_ds.keep(row.get(name), op, want) for name, op, want in rules)]
    sums = {key: str(sum(verify._as_vnd(row.get(field)) or 0 for row in rows))
            for key, field in (("tong_no_khop_vnd", "no_vnd"), ("tong_qua_han_khop_vnd", "qua_han_vnd"), ("tong_tre_khop_vnd", "tre_vnd")) if key in result}
    return {**result, **sums, "khach": rows, "so_khach_khop": len(rows), "bo_qua": 0}


def _said_rules(rules: list[tuple[str, str, str]]) -> str:
    """", còn nợ trên 500.000.000 đ": phần tên bảng cho biết ảnh đã lọc theo mức nào."""
    out = ""
    for name, op, typed in rules:
        want, limit = typed, ke_ds.number(typed)
        if name.endswith("_vnd") and limit is not None:
            even = limit % (10**8 if limit >= 10**9 else 10**5) == 0   # viết gọn không mất số lẻ: 500 triệu, 1,5 tỷ
            want = (zalo_chu.short(limit) if even else None) or verify.format_vnd(limit)
        out += f", {FILTERS[name]} {SAID_OPS[op]} {want}"
    return out


def _due(ctx: tools.Context, page: dict, ids: list[int]) -> dict | None:
    """Nợ của mọi khách khớp chia theo năm nhóm hạn trả của Tổng quan. Không cộng ra đúng tổng nợ của bản tra thì None: ảnh bỏ phần
    này, không vẽ số lệch (bản tra giữ từ câu trước, sổ đã đổi)."""
    if not ids:
        return None
    try:
        debt: Any = ctx.get("debt")
        tiers = {row["customer_id"]: [int(value) for value in row["tiers_vnd"]] for row in debt["customers"]}
        sums = [sum(column) for column in zip(*(tiers[ident] for ident in ids), strict=True)]
        day = dt.date.fromisoformat(debt["as_of"])
    except (tools.ApiError, KeyError, TypeError, ValueError):
        return None
    total = sum(sums)
    if len(sums) != 5 or total <= 0 or total != verify._as_vnd(page.get("tong_no_khop_vnd")) or not 0 <= sum(sums[:2]) <= total:
        return None
    end = calendar.monthrange(day.year, day.month)[1]
    return {"nhan": ["Chưa đến hạn", f"Hạn {end}/{day.month}", "1–2 tháng", "3–6 tháng", "> 6 tháng"], "tien": sums}


def _days(ctx: tools.Context, rows: list[dict]) -> dict | None:
    """Số ngày từ lần trả gần nhất của từng dòng, kèm ngưỡng tô màu của Tổng quan (`rule`): quá số đầu vàng, quá số sau đỏ."""
    try:
        debt: Any = ctx.get("debt")
        rule = debt["rule"]
        return {"so": [row["so_ngay_tu_lan_tra"] for row in rows], "vang": int(rule["active_trip_days"]), "do": int(rule["no_pay_days"])}
    except (tools.ApiError, KeyError, TypeError, ValueError):
        return None


def table(ctx: tools.Context, result: dict, call: dict, want: int | None = None, rules: list[tuple[str, str, str]] | tuple = ()) -> dict:
    """Bảng của một lần tra `danh_sach_khach`. Dòng lấy từ bản tra còn giữ trong bộ nhớ (`phan_trang`), nên model chỉ xem 10 khách mà
    ảnh vẫn đủ; `want` là số khách người hỏi xin, `rules` là điều kiện lọc thêm. Không có khách nào thì `man_khoi.ManError`."""
    limit, rules = min(want or MAX_ROWS, MAX_ROWS), list(rules)
    if rules:
        page = _filtered(ctx, result, call, rules)
        ids, page = [row["khach_id"] for row in page["khach"]], {**page, "khach": page["khach"][:limit]}
    else:
        page, error = tools.run(ctx, TOOL, {**call, "phien_du_lieu": result.get("phien_du_lieu"), "toi_da": limit})
        if error:
            page = {**result, "khach": (result.get("khach") or [])[:limit]}
        ids = [row["khach_id"] for row in _matched(ctx, page, call)]
    field, label, total = _asked(call)
    title = man_co_san.list_title(call) + _said_rules(rules)
    drawn = man_khoi.table({"tieu_de": title, "nguon": "t1.khach", "cot": [
        {"truong": "ten", "nhan": "Khách"}, {"truong": field, "nhan": label}, {"truong": "no_vnd", "nhan": "Còn nợ"}]}, [page], "bang")
    rows, matched, by = drawn["dong"], page.get("so_khach_khop"), page["xep"]
    if field == "thang_no_cu_nhat":   # tháng, không phải ngày mùng 1
        rows = [[name, month[3:] if month else None, debt] for name, month, debt in rows]
    late = "tre_thang" in call and by == "qua_han"
    first = page.get("bo_qua") or 0
    shown = page["khach"][:len(rows)]
    return {"tieu_de": title, "cot": drawn["cot"], "dong": rows, "tu": first + 1, "khop": matched if isinstance(matched, int) else len(rows),
            "xep": "xếp theo phần đã trễ" if late else ORDER_SAID[by], "cot_xep": 1 if by == "no" else 0 if late or SORTED_BY[by] == field else None,
            "luc": verify.format_date(result.get("du_lieu_luc")), "muc": [row.get("muc") for row in shown],
            "ngay": _days(ctx, shown) if field == "tra_lan_cuoi" else None, "han": _due(ctx, page, ids),
            "lon": 0 if total and ("tre_thang" in call or "qua_han" in (call.get("loc"), by)) else 1,
            "tong": [verify._as_vnd(page.get(total)) if total else None, verify._as_vnd(page.get("tong_no_khop_vnd"))]}


def split(ctx: tools.Context, draft: str, results: list[dict], recipe: list[tuple[str, dict]]) -> tuple[str, dict | None, list[str]]:
    """Bản nháp của model → (chữ không còn dòng `[[bang …]]`, bảng hay None, lỗi trả lại model)."""
    marks = list(MARK.finditer(draft))
    if not marks:
        return draft, None, []
    clean, mark = MARK.sub("", draft).strip(), marks[-1]
    index = int(mark.group(1)) - 1
    try:
        if not 0 <= index < len(results) or recipe[index][0] != TOOL or cong_chon_so.CLOSED in results[index]:
            raise man_khoi.ManError("khong_phai_danh_sach")
        rules, count, _every, _template = ke_ds.parse(mark.group(2), "")
        return clean, table(ctx, results[index], recipe[index][1], count, rules), []
    except (man_khoi.ManError, ke_ds.MarkError):
        return clean, None, [BAD.format(mark.group(0).strip())]


def _cell(kind: str, value: object) -> str:
    if value is None:
        return "chưa có"
    return verify.format_vnd(value) if kind == "tien" and isinstance(value, int) else str(value)


def as_text(table: dict) -> str:
    """Các khách của bảng bằng chữ, mỗi khách một dòng; `zalo_chu.gon` đổi sang triệu, tỷ khi gửi."""
    asked = table["cot"][1]
    lines = [f"{name}: nợ {_cell('tien', debt)}, {asked['nhan'].lower()} {_cell(asked['kieu'], value)}"
             for name, value, debt in table["dong"][:TEXT_ROWS]]
    rest = table["khop"] - (table["tu"] - 1) - len(lines)
    return "\n".join([*lines, *([f"Còn {rest} khách nữa."] if rest > 0 else [])])


def said(table: dict | None) -> str:
    """Dòng cho ngữ cảnh câu sau: tên khách theo thứ tự trong ảnh, không kèm số tiền."""
    if table is None:
        return ""
    return "(Đã gửi ảnh bảng, theo thứ tự: " + "; ".join(f"{n}. {row[0]}" for n, row in enumerate(table["dong"], table["tu"])) + ")"


def ready(service, answerer) -> bool:
    """Câu này được kèm ảnh không: kênh khai gửi được ảnh, máy vẽ được, và bộ trả lời là bộ của bot (Hermes không đọc `LINE`)."""
    return service.sends_pictures and answerer is service.answerer and ve_bang.available()


async def _deliver(service, msg: protocol.Message, table: dict) -> str:
    try:
        body = await asyncio.to_thread(ve_bang.png, table, exact=zalo_chu.wants_exact(msg.text))
    except Exception:  # noqa: BLE001 (lỗi vẽ bất ngờ: danh sách đi bằng chữ, nhật ký ghi mã)
        return "ve_loi"
    if service.writer is None:
        return "kenh"
    command = service.brain.picture(msg, base64.b64encode(body).decode("ascii"), service.clock())
    if command is None:
        return "nhip"
    ref, line = command
    waiter = asyncio.get_running_loop().create_future()
    service.waiting[ref] = waiter
    try:
        await service.send([line])
        sent = await asyncio.wait_for(waiter, WAIT)
    except TimeoutError:
        return "timeout"
    finally:
        service.waiting.pop(ref, None)
    return "ok" if sent.ok else sent.code or "send_failed"


async def send(service, msg: protocol.Message, table: dict) -> str:
    """Vẽ và gửi ảnh bảng, chờ kênh báo đã gửi. Trả `ok` hay mã lỗi; lỗi thì gửi danh sách đó bằng chữ."""
    code = await _deliver(service, msg, table)
    if code != "ok":
        commands, _complete = service.brain.reply(msg, as_text(table), service.clock())
        await service.send(commands)
    service.counters.add("anh_bang" if code == "ok" else "anh_bang_loi", service.clock())
    return code
