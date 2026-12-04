#!/usr/bin/env python3
"""Khởi động Hermes web của webdebit (HERMES-WEB-01): chép cấu hình trong repo vào volume rồi chạy gateway của Hermes.

Cấu hình (`config.yaml`) và lời dặn (`SOUL.md`) là của repo, không phải của volume: mỗi lần container khởi động thì chép đè, nên sửa
trong repo rồi triển khai là đổi bot, và không ai sửa tay được lâu dài trong volume. Volume chỉ giữ phần Hermes tự ghi (phiên, nhật ký).
Chỉ dùng thư viện chuẩn.

    HERMES_HOME=/opt/data python3 /office/hermes-web/boot.py
"""

from __future__ import annotations

import os
import shutil
import sys
import tempfile
from pathlib import Path

SOURCE = Path(__file__).resolve().parent
FILES = ("config.yaml", "SOUL.md")
HERMES = "/opt/hermes/.venv/bin/hermes"


def install(source: Path, home: Path) -> list[str]:
    """Chép các file cấu hình vào `home`, mỗi file qua file tạm rồi đổi tên một lần (Hermes không bao giờ đọc nửa file)."""
    home.mkdir(parents=True, exist_ok=True)
    (home / "home").mkdir(exist_ok=True)
    copied = []
    for name in FILES:
        handle, temp = tempfile.mkstemp(dir=home, prefix=f".{name}.")
        os.close(handle)
        shutil.copyfile(source / name, temp)
        os.chmod(temp, 0o600)
        os.replace(temp, home / name)
        copied.append(name)
    return copied


def main() -> int:
    home = Path(os.environ.get("HERMES_HOME", "/opt/data"))
    try:
        copied = install(SOURCE, home)
    except OSError as error:
        print(f"hermes-web: không chép được cấu hình ({type(error).__name__})", file=sys.stderr)
        return 1
    print(f"hermes-web: đã chép {', '.join(copied)}", file=sys.stderr, flush=True)
    os.execv(HERMES, [HERMES, "gateway", "run"])
    return 0   # không tới đây: execv thay tiến trình


if __name__ == "__main__":
    raise SystemExit(main())
