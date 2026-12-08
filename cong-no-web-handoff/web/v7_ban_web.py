"""Mã bản giao diện (BAN-MOI-01, specs/v7-ban-moi.md): tab mở từ trước một lượt deploy biết nó đang chạy giao diện cũ.

Mã là 12 ký tự đầu SHA-256 của mọi file trang mà API phục vụ (HTML, JS, CSS trong ASSETS), tính một lần lúc tiến trình khởi
động. Lượt deploy chỉ đổi mã Python thì mã giữ nguyên: tab cũ vẫn đúng giao diện, không phải tải lại. Máy chủ gắn mã vào thẻ
<html data-ban="…"> của trang và header X-Ban-Web của mọi phản hồi; preview/ban-moi.js so hai mã và hiện băng "Tải lại trang".
"""

from __future__ import annotations

import hashlib
from collections.abc import Iterable
from pathlib import Path

HEADER = "X-Ban-Web"
_HTML_OPEN = b'<html lang="vi"'


def compute(folder: Path, names: Iterable[str]) -> str:
    """Mã của bộ file: tên, cỡ và nội dung từng file theo thứ tự tên. File đọc không được thì bỏ qua (trang thiếu file đã
    lỗi 404 riêng); không file nào đọc được thì trả chuỗi rỗng, tức tắt tính năng."""
    digest = hashlib.sha256()
    counted = 0
    for name in sorted(set(names)):
        try:
            data = (folder / name).read_bytes()
        except OSError:
            continue
        digest.update(f"{name}\0{len(data)}\0".encode() + data)
        counted += 1
    return digest.hexdigest()[:12] if counted else ""


def mark(html: bytes, ban: str) -> bytes:
    """Gắn data-ban vào thẻ <html> của trang. Không có mã hay trang không mở bằng <html lang="vi"> thì để nguyên."""
    if not ban or _HTML_OPEN not in html:
        return html
    return html.replace(_HTML_OPEN, _HTML_OPEN + f' data-ban="{ban}"'.encode(), 1)
