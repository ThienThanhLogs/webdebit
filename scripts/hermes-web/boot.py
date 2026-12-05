#!/usr/bin/env python3
"""Khởi động Hermes web của webdebit (HERMES-WEB-01): chép cấu hình trong repo vào volume rồi chạy gateway của Hermes.

Cấu hình (`config.yaml`) và lời dặn (`SOUL.md`) là của repo, không phải của volume: mỗi lần container khởi động thì chép đè, nên sửa
trong repo rồi triển khai là đổi bot, và không ai sửa tay được lâu dài trong volume. Volume chỉ giữ phần Hermes tự ghi (phiên, nhật ký).

Kỹ năng của webdebit (`skills/<tên>/SKILL.md`) được ghép vào cuối `SOUL.md` trong volume: SOUL là phần đầu cố định của lời dặn mà
Hermes đọc mỗi phiên (có nhớ đệm), nên Hermes làm theo mọi kỹ năng mà không cần bộ công cụ kỹ năng của Hermes. Không bật bộ công
cụ đó vì nó kèm công cụ tạo/sửa kỹ năng và lời dặn bắt đọc lại kỹ năng mỗi câu (thêm lượt gọi model, thêm tiền).
Chỉ dùng thư viện chuẩn.

    HERMES_HOME=/opt/data python3 /office/hermes-web/boot.py
"""

from __future__ import annotations

import os
import re
import sys
import tempfile
from pathlib import Path

SOURCE = Path(__file__).resolve().parent
FILES = ("config.yaml", "SOUL.md")
HERMES = "/opt/hermes/.venv/bin/hermes"
# Hermes cắt file lời dặn dài hơn 20.000 ký tự (CONTEXT_FILE_MAX_CHARS của v0.23.6): SOUL ghép phải ngắn hơn.
SOUL_MAX_CHARS = 20_000
FRONT = re.compile(r"\A---\n(.*?)\n---\n(.*)\Z", re.DOTALL)
NAME = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def skill(path: Path) -> tuple[str, str, str]:
    """(tên, mô tả, thân) của một SKILL.md. Tên phải trùng tên thư mục; thân bỏ dòng tiêu đề `# ...` đầu tiên."""
    match = FRONT.match(path.read_text(encoding="utf-8").replace("\r\n", "\n"))
    if not match:
        raise ValueError(f"{path.parent.name}: thiếu phần đầu ---")
    head = dict(line.split(":", 1) for line in match.group(1).splitlines() if ":" in line)
    name, description = head.get("name", "").strip(), head.get("description", "").strip()
    if name != path.parent.name or not NAME.fullmatch(name) or not description:
        raise ValueError(f"{path.parent.name}: tên hay mô tả sai")
    body = re.sub(r"\A\s*# [^\n]*\n", "", match.group(2)).strip()
    return name, description, body


def soul(source: Path) -> str:
    """SOUL.md của repo, rồi từng kỹ năng theo thứ tự tên thư mục."""
    parts = [(source / "SOUL.md").read_text(encoding="utf-8").replace("\r\n", "\n").strip(), "# Kỹ năng của webdebit"]
    folder = source / "skills"
    for path in sorted(folder.glob("*/SKILL.md")) if folder.is_dir() else []:
        name, description, body = skill(path)
        parts.append(f"## Kỹ năng `{name}`: {description}\n\n{body}")
    text = "\n\n".join(parts) + "\n"
    if len(text) > SOUL_MAX_CHARS:
        raise ValueError(f"SOUL ghép dài {len(text)} ký tự, quá {SOUL_MAX_CHARS}")
    return text


def _write(home: Path, name: str, data: bytes) -> None:
    """Ghi qua file tạm rồi đổi tên một lần (Hermes không bao giờ đọc nửa file)."""
    handle, temp = tempfile.mkstemp(dir=home, prefix=f".{name}.")
    with os.fdopen(handle, "wb") as out:
        out.write(data)
    os.chmod(temp, 0o600)
    os.replace(temp, home / name)


def install(source: Path, home: Path) -> list[str]:
    """Chép `config.yaml` và ghi SOUL ghép kỹ năng vào `home`."""
    home.mkdir(parents=True, exist_ok=True)
    (home / "home").mkdir(exist_ok=True)
    text = soul(source)   # kỹ năng sai khuôn thì dừng trước khi ghi gì
    _write(home, "config.yaml", (source / "config.yaml").read_bytes())
    _write(home, "SOUL.md", text.encode("utf-8"))
    return list(FILES)


def main() -> int:
    home = Path(os.environ.get("HERMES_HOME", "/opt/data"))
    try:
        copied = install(SOURCE, home)
    except (OSError, ValueError) as error:
        print(f"hermes-web: không chép được cấu hình ({type(error).__name__}: {error})", file=sys.stderr)
        return 1
    print(f"hermes-web: đã chép {', '.join(copied)}", file=sys.stderr, flush=True)
    os.execv(HERMES, [HERMES, "gateway", "run"])
    return 0   # không tới đây: execv thay tiến trình


if __name__ == "__main__":
    raise SystemExit(main())
