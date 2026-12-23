"""Chặn trước khi vào route của API V7: Host, trần thân lệnh, Content-Length, kiểm sống chỉ từ chính máy chủ.

Tách từ `v7_ledger_api.py` 9/12/2026, giữ nguyên điều kiện và mã lỗi.
"""

from __future__ import annotations

import ipaddress
import os

import v7_api_doixe
import v7_api_sheet
import v7_api_state
import v7_hoi
import v7_theo_doi_tep
from v7_api_tables import IMAGE_PATH, MARK_IMAGE_PATH, MAX_BODY, MAX_IMAGE_BODY
from v7_api_validate import ApiError
from v7_psql import Psql


def declared_length(value: str, limit: int) -> int | None:
    """Content-Length đã kiểm: sai thì None; vượt `limit` thì limit + 1, không đổi chuỗi số dài thành int."""
    if not value.isascii() or not value.isdecimal():
        return None
    digits = value.lstrip("0")
    return int(digits or "0") if len(digits) <= len(str(limit)) else limit + 1


def body_limit(path: str) -> int:
    """Trần thân POST: bản bấm thử của thẻ việc lớn nhất, câu hỏi kèm ảnh, ảnh chứng từ, lệnh lưu chặng đội xe (tới 200 dòng)."""
    if path == v7_theo_doi_tep.PATH:
        return v7_theo_doi_tep.MAX_BODY
    if path == v7_hoi.PATH:
        return v7_hoi.MAX_BODY   # câu hỏi Hỏi đáp có thể kèm một ảnh (HOI-MAN-01 mục 9)
    return MAX_IMAGE_BODY if path in (IMAGE_PATH, MARK_IMAGE_PATH) else v7_api_doixe.MAX_CHANG_BODY if path == v7_api_doixe.CHANG_PATH else MAX_BODY


def checked_host(value, port, host, behind_tailscale_serve=False, serve_hosts=()):
    if value.lower() in {f"127.0.0.1:{port}", f"localhost:{port}", f"{host}:{port}"}:
        return value.lower()
    if behind_tailscale_serve and value in serve_hosts:
        return value
    raise ApiError(400, "INVALID_HOST", "Địa chỉ truy cập không hợp lệ.")


HEALTHZ_PATH = "/healthz"


def healthz_allowed(client_ip: str, headers, port: int) -> bool:
    """Kiểm sống chỉ dành cho curl trên chính máy chủ: loopback, Host loopback, không danh tính/proxy.

    Qua Tailscale Serve thì Host là tên ts.net và có header `Tailscale-*`, nên bị từ chối (ACCESS-01 giữ nguyên).
    """
    names = {name.lower() for name in headers}
    return (loopback(client_ip)
            and headers.get("Host", "").lower() in {f"127.0.0.1:{port}", f"localhost:{port}"}
            and not any(name.startswith("tailscale-") or name in ("x-forwarded-for", "forwarded") for name in names))


def healthz(runner: Psql, now: float) -> tuple[int, dict]:
    """`SELECT 1` qua đúng runner psql của app, kèm tuổi bản chụp Sheet và tình trạng hộp việc (chỉ số đếm); DB lỗi thì 503
    (audit DevOps #6, #14). Hộp việc không làm đỏ kiểm sống: máy canh đọc và tự quyết báo (CANH-BAO-01, bổ sung 18/11/2026)."""
    times = []
    for path in v7_api_sheet.refresh_snapshot_paths():
        try:
            times.append(os.stat(path).st_mtime)
        except OSError:
            times.append(None)
    # Như nút Làm mới: tuổi tính theo bản cũ nhất trong các file (đã thôi dùng Sheet sổ nợ thì chỉ bản chụp chuyến); thiếu file thì null.
    # Không làm đỏ kiểm sống.
    age = None if None in times else max(0, int(now - min(times)))
    try:
        db_ok = runner.run("healthz", {}, "healthz") == 1
    except ApiError:
        db_ok = False
    body = {"ok": db_ok, "db": "ok" if db_ok else "error", "sheet_snapshot_age_seconds": age, "inbox": v7_api_state.INBOX.health(now)}
    return (200 if db_ok else 503), body


def loopback(host: str) -> bool:
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False
