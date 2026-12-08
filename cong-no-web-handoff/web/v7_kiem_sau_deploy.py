"""Kiểm sau deploy (BAN-MOI-01 mục 2 và 3, specs/v7-ban-moi.md).

`/healthz` chỉ chứng minh tiến trình sống và psql tới DB chạy. Một lượt deploy còn có thể làm hỏng trang (file JS/CSS mà
trang gọi lại thiếu trong gói), đường đọc chính (mã Python mới gọi hàm SQL mà DB chưa có, bước xử lý sau khi đọc lỗi) hay
trả số sai mà không lỗi gì (danh sách khách thiếu, mở sổ này ra sổ khác). `GET /healthz/sau-deploy` theo đúng luật
chỉ-loopback của `/healthz`, đọc thử những thứ đó qua đúng đường của trang rồi đối chiếu vài bất biến rẻ trên chính các trả
lời đó. `scripts/deploy/hao-release.sh` gọi nó sau khi kiểm sống đạt; lỗi thì quay lại bản cũ.

Chỉ đọc: không ghi DB hay file. Số sổ đang dùng của lượt đạt trước do script deploy giữ và gửi lên ở `?so_truoc=`. Lỗi chi
tiết ghi vào journal của dịch vụ; trả lời chỉ có tên bước, tên lỗi, mã bất biến và số sổ đang dùng, không có tên khách, số
tiền hay mã sổ (log `Deploy hao` của repo public).
"""

from __future__ import annotations

import re
import sys
import time
from collections.abc import Callable, Iterable
from urllib.parse import parse_qs

from v7_book_export_check import Findings, check_book, overview_figures
from v7_book_export_rows import vnd

PATH = "/healthz/sau-deploy"
ACTOR = "kiem-sau-deploy"
# Ít hơn lượt đạt trước quá một phần mười số sổ (và quá DROP_FLOOR sổ) thì coi là tụt bất thường.
DROP_FLOOR, DROP_DIVISOR = 5, 10


class Broken(Exception):
    """Bất biến không đạt: mã ASCII đi ra trả lời, chi tiết (không có số tiền) vào journal."""

    def __init__(self, codes: list[str], detail: str = ""):
        super().__init__(detail or ", ".join(codes))
        self.codes = codes


def previous_books(query: str) -> int | None:
    """Số sổ đang dùng của lượt đạt trước, từ `?so_truoc=`; thiếu hoặc không phải số thì không so."""
    value = parse_qs(query).get("so_truoc", [""])[0]
    return int(value) if re.fullmatch(r"[0-9]{1,7}", value) else None


def books_in_use(listing: object) -> list[dict]:
    """Dòng của các sổ đang dùng (có số dư đầu), mỗi mã sổ một lần, theo thứ tự danh sách."""
    rows = listing.get("customers") if isinstance(listing, dict) else None
    return list({row["id"]: row for row in rows or []
                 if isinstance(row, dict) and isinstance(row.get("id"), int) and row.get("status") == "active"}.values())


def check_count(count: int, previous: int | None) -> None:
    if not count:
        raise Broken(["KHACH_RONG"])
    if previous and count < previous - max(DROP_FLOOR, previous // DROP_DIVISOR):
        raise Broken(["KHACH_TUT"], f"số sổ đang dùng {count}, lượt đạt trước {previous}")


def check_overview(dashboard: dict, debt: dict) -> None:
    """Thẻ Tổng nợ, bảng hạn trả và cộng từng sổ trong danh sách khách nợ phải ra một số, cùng số sổ."""
    receivable, rows = dashboard["receivable"], debt["customers"]
    totals = {vnd(receivable["total_vnd"]), vnd(debt["receivable_vnd"]), sum(vnd(row["outstanding_vnd"]) for row in rows)}
    if len(totals) != 1 or receivable["customers"] != len(rows):
        raise Broken(["TONG_NO_LECH"])


def check_sample(book: int, ledger: dict, dashboard: dict, debt: dict) -> None:
    """Sổ mở ra đúng sổ đã hỏi và khớp Tổng quan, cùng phép tự kiểm từng sổ của bản xuất cả sổ (XUAT-SO-01)."""
    if ledger.get("customer_id") != book or ledger.get("status") != "active":
        raise Broken(["SO_SAI"], f"hỏi sổ {book}, nhận sổ khác hoặc sổ chưa có số dư đầu")
    found = Findings()
    check_book(found, book, ledger, overview_figures(dashboard, debt))
    if not found.ok:
        raise Broken(list(found.failed), f"sổ {book}: {', '.join(found.failed)}")


def sample_book(books: list[dict], debt: object) -> int | None:
    """Sổ mẫu: sổ còn nợ đầu tiên theo danh sách (số khác 0 thì phép so mới nói được gì), không thì sổ đang dùng đầu tiên."""
    shown = [row["id"] for row in books if not row.get("archived")]
    rows = debt.get("customers") if isinstance(debt, dict) else None
    debtors = {row.get("customer_id") for row in rows or [] if isinstance(row, dict)}
    return next((book for book in shown if book in debtors), shown[0] if shown else None)


def run(assets: Iterable[str], read_asset: Callable[[str], object], get: Callable[[str], tuple[int, object]],
        ban: str, previous: int | None = None) -> tuple[int, dict]:
    """Chạy lần lượt các bước, bước lỗi không chặn bước sau; 200 khi mọi bước đạt, không thì 503.

    `get(target)` trả (mã HTTP, thân) như API trả cho trang; `read_asset(name)` đọc một file giao diện như lúc phục vụ."""
    checks: list[dict] = []
    failed: list[str] = []

    def step(code: str, what: str, fn: Callable[[], object]) -> object:
        started = time.monotonic()
        try:
            result, error = fn(), None
        except Exception as exc:  # noqa: BLE001 - mọi lỗi đều là "chưa đạt"; tên lỗi vào trả lời, chi tiết vào journal
            result, error = None, type(exc).__name__
            failed.extend(exc.codes if isinstance(exc, Broken) else [code])
            print(f"BAN-MOI-01: kiểm sau deploy, {what} lỗi {error}: {exc}", file=sys.stderr, flush=True)
        checks.append({"what": what, "ok": error is None, "ms": round((time.monotonic() - started) * 1000),
                       **({"error": error} if error else {})})
        return result

    def has_ban() -> None:
        if not ban:
            raise ValueError("không tính được mã bản giao diện")

    def read_all() -> None:
        missing = []
        for name in sorted(set(assets)):
            try:
                read_asset(name)
            except OSError:
                missing.append(name)
        if missing:
            raise FileNotFoundError(", ".join(missing[:5]) + (f" và {len(missing) - 5} file khác" if len(missing) > 5 else ""))

    def read(target: str) -> Callable[[], object]:
        def go() -> object:
            status, body = get(target)
            if status != 200:
                raise RuntimeError(f"{target} trả {status}")
            return body
        return go

    step("BAN_GIAO_DIEN", "mã bản giao diện", has_ban)
    step("FILE_GIAO_DIEN", "file giao diện", read_all)
    customers = step("DOC_KHACH", "danh sách khách", read("/api/v7/customers"))
    dashboard = step("DOC_TONG_QUAN", "Tổng quan", read("/api/v7/dashboard"))
    debt = step("DOC_HAN_TRA", "bảng hạn trả", read("/api/v7/dashboard/debt"))
    books = books_in_use(customers)
    if customers is not None:
        step("KHACH_RONG", "số sổ đang dùng", lambda: check_count(len(books), previous))
    overview = dashboard is not None and debt is not None
    if overview:
        step("TONG_NO_LECH", "tổng nợ", lambda: check_overview(dashboard, debt))
    sample = sample_book(books, debt)
    if sample is not None:
        ledger = step("DOC_SO", "sổ khách", read(f"/api/v7/ledger?customer={sample}"))
        if ledger is not None and overview:
            step("SO_LECH_TONG_QUAN", "sổ khớp Tổng quan", lambda: check_sample(sample, ledger, dashboard, debt))
    step("DOC_VIEC", "số Việc cần làm", read("/api/v7/todo-badge"))
    ok = all(check["ok"] for check in checks)
    return (200 if ok else 503), {"ok": ok, "ban": ban, "so_dang_dung": len(books), "hong": failed, "checks": checks}
