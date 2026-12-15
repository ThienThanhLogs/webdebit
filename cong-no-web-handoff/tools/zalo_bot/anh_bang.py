"""Ảnh bảng kèm câu trả lời là danh sách khách nợ (WECHAT-BOT-01 mục 7, specs/bot-wechat.md "Ảnh bảng").

Model viết một, hai câu tóm tắt rồi thêm dòng `[[bang tM]]`; bot bỏ dòng đó (`split`), dựng bảng từ đúng kết quả tra `tM`, vẽ ảnh
(`ve_bang`) và gửi qua kênh (`send`). Số trong bảng đi thẳng từ kết quả công cụ, không qua tay model. Ảnh không vẽ hay không gửi
được thì cùng các dòng đó đi bằng chữ (`as_text`), để người hỏi không chỉ nhận câu tóm tắt.
"""

from __future__ import annotations

import asyncio
import base64
import re

from . import man_co_san, man_khoi, protocol, tools, ve_bang, verify

TOOL = "danh_sach_khach"
MAX_ROWS = 30        # khách tối đa trong một ảnh
TEXT_ROWS = 10       # khách tối đa khi phải gửi bằng chữ
WAIT = 60            # giây chờ kênh báo đã gửi: xin chỗ, tải lên, gửi
MARK = re.compile(r"^[ \t]*\[\[[ \t]*bang[ \t]+t(\d{1,2})(?:[ \t]+(\d{1,2}))?[ \t]*\]\][ \t]*$", re.MULTILINE | re.IGNORECASE)
BAD = "anh_bang_sai «{}» (phải trỏ tới kết quả danh_sach_khach có khách; không thì bỏ dòng đó và kể bằng chữ)"
LINE = ("Kênh này gửi được ảnh bảng. Câu hỏi xin danh sách khách nợ (khách nào trễ từ 3 tháng, danh sách khách quá hạn, ai nợ nhiều nhất, "
        "ai lâu chưa trả nhất, 5 khách nợ nhiều nhất) thì tra danh_sach_khach, viết một hai câu tóm tắt: bao nhiêu khách, tổng bao nhiêu, ai "
        "đứng đầu; không liệt kê các khách còn lại. Rồi thêm một dòng cuối [[bang tM 10]]: tM là mã kết quả danh_sach_khach đó, 10 là số khách "
        "lên ảnh; người hỏi xin số khác thì ghi số đó, hỏi mọi khách khớp điều kiện thì bỏ số, chỉ ghi [[bang tM]]. Bot thay dòng đó bằng ảnh "
        "có tên, tổng nợ và số đang hỏi của từng khách, gồm cả khách chưa hiện trong kết quả, nên đừng mời xem tiếp. Mọi câu khác (hỏi có bao "
        "nhiêu khách, tổng bao nhiêu, một khách có tên, hay chỉ có một hai khách khớp) thì trả lời như thường, không có dòng đó. Không nói với "
        "người hỏi vì sao có ảnh hay không có ảnh.\n")
ORDER_SAID = {"no": "xếp theo tổng nợ", "qua_han": "xếp theo quá hạn", "lau_chua_tra": "lâu chưa trả trước", "no_cu": "nợ cũ trước"}


def _third(call: dict) -> tuple[str, str, str | None]:
    """Cột thứ ba theo điều câu hỏi đang hỏi: (trường, nhãn, trường tổng của mọi khách khớp)."""
    if "tre_thang" in call:
        return "tre_vnd", "Đã trễ", "tong_tre_khop_vnd"
    if call.get("loc") == "tre_lau":
        return "qua_han_lau_vnd", "Trễ từ 3 tháng", None
    if call.get("xep") == "lau_chua_tra":
        return "tra_lan_cuoi", "Trả lần cuối", None
    if call.get("xep") == "no_cu":
        return "thang_no_cu_nhat", "Nợ từ tháng", None
    return "qua_han_vnd", "Quá hạn", "tong_qua_han_khop_vnd"


def table(ctx: tools.Context, result: dict, call: dict, want: int | None = None) -> dict:
    """Bảng của một lần tra `danh_sach_khach`. Dòng lấy từ bản tra còn giữ trong bộ nhớ (`phan_trang`), nên model chỉ xem 10 khách mà
    ảnh vẫn đủ; `want` là số khách người hỏi xin. Không có khách nào thì `man_khoi.ManError`."""
    limit = min(want or MAX_ROWS, MAX_ROWS)
    page, error = tools.run(ctx, TOOL, {**call, "phien_du_lieu": result.get("phien_du_lieu"), "toi_da": limit})
    if error:
        page = {**result, "khach": (result.get("khach") or [])[:limit]}
    field, name, total = _third(call)
    title = man_co_san.list_title(call)
    drawn = man_khoi.table({"tieu_de": title, "nguon": "t1.khach", "cot": [
        {"truong": "ten", "nhan": "Khách"}, {"truong": "no_vnd", "nhan": "Tổng nợ"}, {"truong": field, "nhan": name}]}, [page], "bang")
    rows, matched = drawn["dong"], page.get("so_khach_khop")
    order = "xếp theo phần đã trễ" if "tre_thang" in call and page["xep"] == "qua_han" else ORDER_SAID[page["xep"]]
    first = page.get("bo_qua") or 0
    return {"tieu_de": title, "cot": drawn["cot"], "dong": rows, "tu": first + 1, "khop": matched if isinstance(matched, int) else len(rows),
            "xep": order, "luc": verify.format_date(result.get("du_lieu_luc")),
            "tong": [verify._as_vnd(page.get("tong_no_khop_vnd")), verify._as_vnd(page.get(total)) if total else None]}


def split(ctx: tools.Context, draft: str, results: list[dict], recipe: list[tuple[str, dict]]) -> tuple[str, dict | None, list[str]]:
    """Bản nháp của model → (chữ không còn dòng `[[bang …]]`, bảng hay None, lỗi trả lại model)."""
    marks = list(MARK.finditer(draft))
    if not marks:
        return draft, None, []
    clean, mark = MARK.sub("", draft).strip(), marks[-1]
    index = int(mark.group(1)) - 1
    try:
        if not 0 <= index < len(results) or recipe[index][0] != TOOL:
            raise man_khoi.ManError("khong_phai_danh_sach")
        return clean, table(ctx, results[index], recipe[index][1], int(mark.group(2) or 0) or None), []
    except man_khoi.ManError:
        return clean, None, [BAD.format(mark.group(0).strip())]


def _cell(kind: str, value: object) -> str:
    if value is None:
        return "chưa có"
    return verify.format_vnd(value) if kind == "tien" and isinstance(value, int) else str(value)


def as_text(table: dict) -> str:
    """Các khách của bảng bằng chữ, mỗi khách một dòng; `zalo_chu.gon` đổi sang triệu, tỷ khi gửi."""
    third = table["cot"][2]
    lines = [f"{name}: nợ {_cell('tien', debt)}, {third['nhan'].lower()} {_cell(third['kieu'], value)}"
             for name, debt, value in table["dong"][:TEXT_ROWS]]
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
        body = await asyncio.to_thread(ve_bang.png, table)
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
