"""Socket Unix mà bộ não nghe (tách từ `brain.py` 27/12/2026): dọn socket cũ còn sót, mở socket công cụ Hermes web và socket kênh web khi thư
mục của chúng đã được cài theo runbook."""

from __future__ import annotations

import asyncio
import os
import stat
import sys

from . import config, hermes_tools, web


def clear(path: os.PathLike) -> None:
    """Socket cũ của lượt chạy trước còn sót thì xóa; file khác cùng tên thì không đụng (lỗi cấu hình)."""
    try:
        mode = os.lstat(path).st_mode
    except FileNotFoundError:
        return
    if not stat.S_ISSOCK(mode):
        raise config.ConfigError("socket_path_not_socket")
    os.unlink(path)


async def serve_hermes(service, path: os.PathLike | None) -> hermes_tools.ToolSocket | None:
    """Socket công cụ sổ cho container hermes-web, chỉ khi có Hermes web và thư mục socket đã cài theo runbook."""
    if service.hermes is None or path is None:
        return None
    if not os.path.isdir(os.path.dirname(path)):
        print("zalo-bot: chưa có thư mục socket công cụ Hermes web, Hermes web không tra được sổ", file=sys.stderr)
        return None
    clear(path)
    return await hermes_tools.ToolSocket(service.hermes.sessions).start(str(path))


async def serve_web(service, path: os.PathLike | None) -> asyncio.AbstractServer | None:
    """Socket kênh web (HOI-WEB-01), chỉ khi thư mục của nó đã được cài theo runbook (nhóm của API, setgid)."""
    if path is None:
        return None
    if not os.path.isdir(os.path.dirname(path)):
        print("zalo-bot: chưa có thư mục socket kênh web, không mở ô chat trên web", file=sys.stderr)
        return None
    clear(path)
    server = await asyncio.start_unix_server(service.web.handle, path=str(path), limit=web.MAX_LINE + 1)   # dòng có ảnh kèm dài
    os.chmod(path, 0o660)
    return server
