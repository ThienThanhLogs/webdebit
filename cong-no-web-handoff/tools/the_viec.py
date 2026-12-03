"""THEO-DOI-01: Claude (hoặc người làm) gõ thẻ lên màn Theo dõi việc từ PC, không cần mở trình duyệt.

Gọi API của `hao` qua Tailscale Serve: danh tính là login Tailscale của máy đang chạy (như khi mở web), nên chỉ máy của quản lý
ghi được. Địa chỉ web lấy từ biến môi trường `WEBDEBIT_WEB_URL` (dạng https://<máy>:<cổng>), không ghi vào repo.

    python cong-no-web-handoff/tools/the_viec.py xem
    python cong-no-web-handoff/tools/the_viec.py them "Báo cáo tháng: link sang trang Khách" --mang quan-ly --cot dang --pr 758
    python cong-no-web-handoff/tools/the_viec.py pr v3 760            # gắn thêm số PR; thẻ tự chạy theo PR
    python cong-no-web-handoff/tools/the_viec.py chuyen v3 quyet       # quyet | sap | dang | dung | xong
    python cong-no-web-handoff/tools/the_viec.py sua v3 --ghi-chu "Chờ sếp chọn A hay B"

Thẻ là lời thường cho sếp đọc: không ghi tên khách, số tiền, số container.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

PATH = "/api/v7/admin/viec"
COLS = {"quyet": "Cần sếp quyết", "sap": "Sắp làm", "dang": "Đang làm", "dung": "Tạm dừng", "xong": "Đã lên web"}
LANES = ("so-khach", "quan-ly", "may", "gia", "an-toan", "doi-xe")


class Fail(Exception):
    """Lỗi in cho người gõ lệnh (câu tiếng Việt), thoát mã 1."""


def base_url() -> str:
    url = os.getenv("WEBDEBIT_WEB_URL", "").strip().rstrip("/")
    if not url.startswith(("https://", "http://")):
        raise Fail("Chưa đặt WEBDEBIT_WEB_URL (địa chỉ web công nợ, dạng https://<máy>:<cổng>).")
    return url


def call(method: str, body: dict | None = None, *, opener=urlopen) -> dict:
    """GET hoặc POST tới API bảng việc; POST mang Origin đúng địa chỉ web như trình duyệt (máy chủ kiểm)."""
    url = base_url()
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode()
    headers = {"Accept": "application/json"}
    if data is not None:
        headers |= {"Content-Type": "application/json", "Origin": url}
    try:
        with opener(Request(url + PATH, data=data, headers=headers, method=method), timeout=20) as response:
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
    if board.get("open_prs"):
        lines.append("PR đang mở chưa có thẻ: " + ", ".join(f"#{p['n']} {p['t']}" for p in board["open_prs"]))
    return "\n".join(lines)


def run(args: argparse.Namespace, opener=urlopen) -> str:
    if args.lenh == "xem":
        return show(call("GET", opener=opener))
    if args.lenh == "them":
        body = {"op": "add", "title": args.ten, "lane": args.mang, "prs": args.pr, "note": args.ghi_chu}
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
    body = {"op": "edit", "id": args.id}
    for key, value in (("title", args.ten), ("note", args.ghi_chu), ("lane", args.mang)):
        if value is not None:
            body[key] = value
    if len(body) == 2:
        raise Fail("Cần ít nhất một trong --ten, --ghi-chu, --mang.")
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
    link.add_argument("id")
    link.add_argument("so", type=int, nargs="+")
    move = sub.add_parser("chuyen", help="chuyển việc sang cột khác")
    move.add_argument("id")
    move.add_argument("cot", choices=COLS)
    edit = sub.add_parser("sua", help="sửa tên, ghi chú hoặc mảng")
    edit.add_argument("id")
    edit.add_argument("--ten")
    edit.add_argument("--ghi-chu")
    edit.add_argument("--mang", choices=("", *LANES))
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
