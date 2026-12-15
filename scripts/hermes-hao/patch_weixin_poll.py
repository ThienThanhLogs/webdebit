#!/usr/bin/env python3
"""Vá plugin WeChat (`weixin`) của Hermes chat Telegram trên hao (HERMES-HAO-01): mỗi lượt chờ tin dừng ở 14 giây.

Plugin xin chờ tới 35 giây, nhưng cổng `ilinkai.wechat.com` (TencentEdgeOne) cắt ở khoảng 15 giây và trả HTTP 524 khi không có tin. Plugin
coi 524 là lỗi: cứ ba lượt thì nghỉ 30 giây, nên tin tới có thể chậm thêm 30 giây. Dừng trước cổng thì rơi vào nhánh `except TimeoutError`
có sẵn, nghĩa là "không có tin", và chờ tiếp ngay. Giới hạn đặt ở chỗ gọi vì máy chủ có thể trả `longpolling_timeout_ms` ghi đè hằng số.

Chạy lại sau mỗi lần cập nhật plugin (bản 2.0.0 và 2.0.2 cùng có dòng này). Chạy lần hai không đổi gì; plugin đổi dòng này thì dừng, không
ghi. Cách chạy ở runbook, mục Hermes chat Telegram.

    patch_weixin_poll.py <thư mục plugin weixin>/adapter.py
"""

from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path

POLL_LIMIT_MS = 14_000
CALL = 'endpoint=EP_GET_UPDATES, payload={"get_updates_buf": sync_buf}, token=token, timeout_ms='
OLD = CALL + "timeout_ms)"
NEW = CALL + f"min(timeout_ms, {POLL_LIMIT_MS:_}))"


def patch(source: str) -> str:
    """Mã adapter đã vá; đã vá rồi thì trả nguyên. Không thấy đúng một chỗ cần vá thì ValueError."""
    if source.count(NEW) == 1 and OLD not in source:
        return source
    if source.count(OLD) != 1 or NEW in source:
        raise ValueError("không thấy đúng một lời gọi getupdates như đã biết; plugin đã đổi, đọc lại trước khi vá")
    return source.replace(OLD, NEW)


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print("dùng: patch_weixin_poll.py <adapter.py>", file=sys.stderr)
        return 2
    path = Path(argv[0])
    source = path.read_bytes().decode("utf-8")
    try:
        patched = patch(source)
    except ValueError as error:
        print(f"KHÔNG VÁ: {error}", file=sys.stderr)
        return 1
    if patched == source:
        print("đã vá từ trước, không đổi gì")
        return 0
    compile(patched, str(path), "exec")
    temp = path.with_name(path.name + ".tmp")   # ghi xong mới thay, lỗi giữa chừng không làm cụt adapter
    temp.write_bytes(patched.encode("utf-8"))
    shutil.copymode(path, temp)
    os.replace(temp, path)
    print(f"đã vá: mỗi lượt chờ tin tối đa {POLL_LIMIT_MS // 1000} giây")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
