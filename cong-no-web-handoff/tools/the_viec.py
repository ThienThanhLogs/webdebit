"""THEO-DOI-01: Claude (hoặc người làm) gõ thẻ lên màn Theo dõi việc từ PC, không cần mở trình duyệt.

Gọi API của `hao` qua Tailscale Serve: danh tính là login Tailscale của máy đang chạy (như khi mở web), nên chỉ máy của quản lý
ghi được. Địa chỉ web lấy từ biến môi trường `WEBDEBIT_WEB_URL` (dạng https://<máy>:<cổng>), không ghi vào repo.

    python cong-no-web-handoff/tools/the_viec.py xem
    python cong-no-web-handoff/tools/the_viec.py them "Báo cáo tháng: link sang trang Khách" --mang bao-cao --cot dang --pr 758
    python cong-no-web-handoff/tools/the_viec.py pr v3 760            # gắn thêm số PR; thẻ tự chạy theo PR
    python cong-no-web-handoff/tools/the_viec.py chuyen v3 quyet       # quyet | sap | dang | dung | xong
    python cong-no-web-handoff/tools/the_viec.py sua v3 --ghi-chu "Chờ sếp chọn A hay B"
    python cong-no-web-handoff/tools/the_viec.py sua v3 --mo-ta "Bấm vào việc thấy ảnh trước và sau" --trang theo-doi-viec.html
    python cong-no-web-handoff/tools/the_viec.py tep v3 --truoc truoc.png --sau sau.png --ban-thu ban-thu.html
    python cong-no-web-handoff/tools/the_viec.py tep v3 --xoa sau

Thẻ là lời thường cho sếp đọc: không ghi tên khách, số tiền, số container. Mở thẻ trên màn là hộp xem kiểu PR (mục 9): mô tả
một dòng (`--mo-ta`), ảnh Trước/Sau và bản bấm thử (`tep`, dựng bằng preview/ban-thu.js với dữ liệu giả), chi tiết kỹ thuật
(`--ky-thuat`, chữ hoặc @file; bỏ trống thì máy lấy nội dung PR), trang trên web cho việc đã lên (`--trang`, tên trang không cần gạch đầu).
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

PATH = "/api/v7/admin/viec"
COLS = {"quyet": "Cần sếp quyết", "sap": "Sắp làm", "dang": "Đang làm", "dung": "Tạm dừng", "xong": "Đã lên web"}
# Khu trên menu (THEO-DOI-02 điểm 8, như web/v7_khu_viec.py): Sổ khách, Tổng quan & báo cáo, Đội xe, Quản trị, Hệ thống
LANES = ("so-khach", "bao-cao", "doi-xe", "quan-tri", "he-thong")
FILE_PATH = PATH + "/tep"
SLOTS = {"truoc": "ảnh trước", "sau": "ảnh sau", "ban-thu": "bản bấm thử"}
KINDS = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".html": "text/html", ".htm": "text/html"}


class Fail(Exception):
    """Lỗi in cho người gõ lệnh (câu tiếng Việt), thoát mã 1."""


def base_url() -> str:
    url = os.getenv("WEBDEBIT_WEB_URL", "").strip().rstrip("/")
    if not url.startswith(("https://", "http://")):
        raise Fail("Chưa đặt WEBDEBIT_WEB_URL (địa chỉ web công nợ, dạng https://<máy>:<cổng>).")
    return url


def call(method: str, body: dict | None = None, *, opener=urlopen, path: str = PATH) -> dict:
    """GET hoặc POST tới API bảng việc; POST mang Origin đúng địa chỉ web như trình duyệt (máy chủ kiểm)."""
    url = base_url()
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode()
    headers = {"Accept": "application/json"}
    if data is not None:
        headers |= {"Content-Type": "application/json", "Origin": url}
    try:
        with opener(Request(url + path, data=data, headers=headers, method=method), timeout=120) as response:
            return json.loads(response.read())
    except HTTPError as exc:
        try:
            message = json.loads(exc.read()).get("message")
        except (ValueError, AttributeError):
            message = None
        raise Fail(message or f"Máy chủ trả lỗi {exc.code}.") from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise Fail(f"Không tới được máy chủ ({exc.__class__.__name__}). Kiểm Tailscale đang bật.") from exc


def find(board: dict, cid: str) -> dict:
    card = next((c for c in board["cards"] if c["id"] == cid), None)
    if card is None:
        raise Fail(f"Không thấy việc {cid}. Gõ `xem` để thấy mã việc.")
    return card


def show(board: dict) -> str:
    lines = []
    for col, name in COLS.items():
        cards = [c for c in board["cards"] if c["col"] == col]
        if col == "xong":
            cards = sorted(cards, key=lambda c: c.get("done_at") or "", reverse=True)[:10]
        lines.append(f"{name} ({len(cards)})")
        for card in cards:
            prs = " ".join(f"#{p['n']}:{p['state']}" for p in card["prs"])
            lines.append(f"  {card['id']:>4}  {card['title']}" + (f"  [{prs}]" if prs else ""))
    return "\n".join(lines)


def tech_text(value: str | None) -> str | None:
    """--ky-thuat: chữ, hoặc @đường-file (UTF-8) cho đoạn dài."""
    if value is None or not value.startswith("@"):
        return value
    try:
        return Path(value[1:]).read_text(encoding="utf-8")
    except OSError as exc:
        raise Fail(f"Không đọc được {value[1:]} ({exc.__class__.__name__}).") from exc


def page_path(value: str | None) -> str | None:
    """--trang: tên trang (theo-doi-viec.html) hoặc đường (/theo-doi-viec.html); công cụ tự thêm gạch đầu. Git Bash đổi đối số
    bắt đầu bằng / thành đường Windows (C:/Program Files/Git/...) trước khi tới Python, nên gõ không gạch là cách chắc."""
    if not value or value.startswith("/"):
        return value
    if re.match(r"[A-Za-z]:[\\/]", value):
        raise Fail("Git Bash đã đổi /<trang> thành đường Windows. Gõ --trang <trang>.html, không có gạch đầu.")
    return "/" + value


def extras(args: argparse.Namespace) -> dict:
    """Ba ô của hộp xem kiểu PR: mô tả một dòng, chi tiết kỹ thuật, trang trên web; chỉ gửi ô có nói."""
    pairs = (("summary", args.mo_ta), ("tech", tech_text(args.ky_thuat)), ("page", page_path(args.trang)))
    return {key: value for key, value in pairs if value is not None}


def upload(args: argparse.Namespace, opener) -> str:
    """tep: đưa lên ảnh Trước/Sau, bản bấm thử (base64 trong JSON, như ảnh phiếu thu); --xoa bỏ ô đó."""
    sends = [(slot, getattr(args, slot.replace("-", "_"))) for slot in SLOTS]
    sends = [(slot, file) for slot, file in sends if file] + [(slot, None) for slot in args.xoa]
    if not sends:
        raise Fail("Cần ít nhất một trong --truoc, --sau, --ban-thu, --xoa.")
    done = []
    for slot, file in sends:
        body = {"id": args.id, "slot": slot, "content_type": "", "data_base64": ""}
        if file:
            kind = KINDS.get(Path(file).suffix.lower())
            if not kind:
                raise Fail(f"{file}: chỉ nhận .png, .jpg, .webp (ảnh) hoặc .html (bản thử).")
            try:
                body |= {"content_type": kind, "data_base64": base64.b64encode(Path(file).read_bytes()).decode()}
            except OSError as exc:
                raise Fail(f"Không đọc được {file} ({exc.__class__.__name__}).") from exc
        call("POST", body, opener=opener, path=FILE_PATH)
        done.append(("đưa lên " if file else "xóa ") + SLOTS[slot])
    return f"{args.id}: " + ", ".join(done) + "."


def run(args: argparse.Namespace, opener=urlopen) -> str:
    if args.lenh == "xem":
        return show(call("GET", opener=opener))
    if args.lenh == "tep":
        return upload(args, opener)
    if args.lenh == "them":
        body = {"op": "add", "title": args.ten, "lane": args.mang, "prs": args.pr, "note": args.ghi_chu, **extras(args)}
        if args.cot:
            body["col"] = args.cot   # không nói cột: có PR đang mở thì Đang làm, không PR thì Sắp làm (máy chủ chọn)
        board = call("POST", body, opener=opener)
        return f"Đã thêm {board['id']} vào {COLS[find(board, board['id'])['col']]}."
    if args.lenh == "pr":
        card = find(call("GET", opener=opener), args.id)
        prs = sorted({p["n"] for p in card["prs"]} | set(args.so))
        call("POST", {"op": "edit", "id": args.id, "prs": prs}, opener=opener)
        return f"{args.id}: PR " + ", ".join(f"#{n}" for n in prs) + ". Thẻ tự chạy theo PR trong khoảng 5 phút."
    if args.lenh == "chuyen":
        call("POST", {"op": "move", "id": args.id, "col": args.cot}, opener=opener)
        return f"{args.id}: sang {COLS[args.cot]}."
    body = {"op": "edit", "id": args.id, **extras(args)}
    for key, value in (("title", args.ten), ("note", args.ghi_chu), ("lane", args.mang)):
        if value is not None:
            body[key] = value
    if len(body) == 2:
        raise Fail("Cần ít nhất một trong --ten, --ghi-chu, --mang, --mo-ta, --ky-thuat, --trang.")
    call("POST", body, opener=opener)
    return f"{args.id}: đã sửa."


def parser() -> argparse.ArgumentParser:
    top = argparse.ArgumentParser(prog="the_viec.py", description="Gõ thẻ lên màn Theo dõi việc (THEO-DOI-01).")
    sub = top.add_subparsers(dest="lenh", required=True)
    sub.add_parser("xem", help="in bảng việc theo cột")
    add = sub.add_parser("them", help="thêm việc")
    add.add_argument("ten")
    add.add_argument("--cot", choices=COLS, help="bỏ trống: có PR đang mở thì Đang làm, không PR thì Sắp làm")
    add.add_argument("--mang", choices=("", *LANES), default="")
    add.add_argument("--pr", type=int, action="append", default=[])
    add.add_argument("--ghi-chu", default="")
    link = sub.add_parser("pr", help="gắn thêm số PR vào việc")
    files = sub.add_parser("tep", help="đưa lên ảnh Trước/Sau, bản bấm thử (dữ liệu giả) hoặc xóa")
    files.add_argument("id")
    files.add_argument("--truoc", help="ảnh trước (.png, .jpg, .webp, tối đa 3 MB)")
    files.add_argument("--sau", help="ảnh sau")
    files.add_argument("--ban-thu", help="bản bấm thử .html do preview/ban-thu.js dựng (tối đa 5 MB)")
    files.add_argument("--xoa", choices=SLOTS, action="append", default=[])
    link.add_argument("id")
    link.add_argument("so", type=int, nargs="+")
    move = sub.add_parser("chuyen", help="chuyển việc sang cột khác")
    move.add_argument("id")
    move.add_argument("cot", choices=COLS)
    edit = sub.add_parser("sua", help="sửa tên, ghi chú, mảng, mô tả, chi tiết kỹ thuật hoặc trang trên web")
    edit.add_argument("id")
    edit.add_argument("--ten")
    edit.add_argument("--ghi-chu")
    edit.add_argument("--mang", choices=("", *LANES))
    for sub_parser in (add, edit):
        sub_parser.add_argument("--mo-ta", help="một dòng mô tả lời thường: người dùng thấy gì khác")
        sub_parser.add_argument("--ky-thuat", help="chi tiết kỹ thuật (chữ hoặc @file); để trống thì máy lấy nội dung PR")
        sub_parser.add_argument("--trang", help="trang trên web, ví dụ so-khach-v7-live.html (tự thêm /)")
    return top


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")   # PowerShell và Git Bash trên Windows in được chữ Việt
    try:
        print(run(parser().parse_args(argv)))
    except Fail as exc:
        print(exc, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
