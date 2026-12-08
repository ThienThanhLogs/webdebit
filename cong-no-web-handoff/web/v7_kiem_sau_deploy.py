"""Kiểm sau deploy (BAN-MOI-01 mục 2, specs/v7-ban-moi.md).

`/healthz` chỉ chứng minh tiến trình sống và psql tới DB chạy. Một lượt deploy còn có thể làm hỏng trang (file JS/CSS mà
trang gọi lại thiếu trong gói) hay đường đọc chính (mã Python mới gọi hàm SQL mà DB chưa có, bước xử lý sau khi đọc lỗi).
`GET /healthz/sau-deploy` theo đúng luật chỉ-loopback của `/healthz` và đọc thử những thứ đó qua đúng đường của trang.
`scripts/deploy/hao-release.sh` gọi nó sau khi kiểm sống đạt; lỗi thì quay lại bản cũ.

Chỉ đọc: không ghi DB hay file. Lỗi chi tiết ghi vào journal của dịch vụ; trả lời chỉ có tên bước và tên lỗi, không có dữ liệu sổ.
"""

from __future__ import annotations

import sys
import time
from collections.abc import Callable, Iterable

PATH = "/healthz/sau-deploy"
ACTOR = "kiem-sau-deploy"


def run(assets: Iterable[str], read_asset: Callable[[str], object], get: Callable[[str], tuple[int, object]],
        ban: str) -> tuple[int, dict]:
    """Chạy lần lượt các bước, bước lỗi không chặn bước sau; 200 khi mọi bước đạt, không thì 503.

    `get(target)` trả (mã HTTP, thân) như API trả cho trang; `read_asset(name)` đọc một file giao diện như lúc phục vụ."""
    checks: list[dict] = []

    def step(what: str, fn: Callable[[], object]) -> object:
        started = time.monotonic()
        try:
            result, error = fn(), None
        except Exception as exc:  # noqa: BLE001 - mọi lỗi đều là "chưa đạt"; tên lỗi vào trả lời, chi tiết vào journal
            result, error = None, type(exc).__name__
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

    step("mã bản giao diện", has_ban)
    step("file giao diện", read_all)
    customers = step("danh sách khách", read("/api/v7/customers"))
    step("Tổng quan", read("/api/v7/dashboard"))
    rows = customers.get("customers") if isinstance(customers, dict) else None
    first = next((row.get("id") for row in rows or [] if isinstance(row, dict) and isinstance(row.get("id"), int)), None)
    if first is not None:
        step("sổ khách", read(f"/api/v7/ledger?customer={first}"))
    step("số Việc cần làm", read("/api/v7/todo-badge"))
    ok = all(check["ok"] for check in checks)
    return (200 if ok else 503), {"ok": ok, "ban": ban, "checks": checks}
