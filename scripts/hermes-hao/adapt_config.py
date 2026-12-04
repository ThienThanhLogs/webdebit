#!/usr/bin/env python3
"""Sửa cấu hình Hermes chép từ PC để chạy trong container trên hao (HERMES-HAO-01). Chạy một lần trong container, sau khi chép dữ liệu:

    docker compose --env-file /etc/webdebit-hermes/compose.env run --rm --no-deps -v ./adapt_config.py:/office/adapt_config.py:ro \
        --entrypoint /opt/hermes/.venv/bin/python3 hermes /office/adapt_config.py

Ba việc: model gọi router qua cổng chuyển thẳng của egress (container không thấy địa chỉ tailnet); thêm máy chủ MCP `so` (cầu nối tới
socket tra sổ chỉ đọc); bật bộ công cụ `mcp-so` cho Telegram và CLI. Giữ bản cũ ở `config.yaml.bak-pc`. Chỉ in tên mục đã đổi, không in
khóa hay địa chỉ.
"""

from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path
from typing import Any

ROUTER = "http://egress:20128/v1"
BRIDGE = {"command": "/opt/hermes/.venv/bin/python3", "args": ["/office/so_bridge.py"],
          "env": {"SO_SOCKET": "/office/so/so.sock", "PYTHONUTF8": "1"}}
PLATFORMS = ("cli", "telegram")


def adapt(config: dict[str, Any], router: str = ROUTER) -> list[str]:
    """Đổi `config` tại chỗ, trả về tên các mục đã đổi. Chạy lại lần hai thì không đổi gì."""
    changed: list[str] = []
    model = config.setdefault("model", {})
    old = model.get("base_url")
    if old and old != router:
        model["base_url"] = router
        changed.append("model.base_url")
    for index, provider in enumerate(config.get("custom_providers") or []):
        if isinstance(provider, dict) and old and old != router and provider.get("base_url") == old:
            provider["base_url"] = router
            changed.append(f"custom_providers.{index}.base_url")
    servers = config.get("mcp_servers") or {}
    if servers.get("so") != BRIDGE:
        servers["so"] = BRIDGE
        changed.append("mcp_servers.so")
    config["mcp_servers"] = servers
    toolsets = config.get("platform_toolsets") or {}
    for platform in PLATFORMS:
        items = list(toolsets.get(platform) or [f"hermes-{platform}"])
        if "mcp-so" not in items:
            toolsets[platform] = [*items, "mcp-so"]
            changed.append(f"platform_toolsets.{platform}")
    config["platform_toolsets"] = toolsets
    return changed


def main() -> int:
    # Image không có PyYAML; Hermes đọc/ghi cấu hình bằng `hermes_yaml` (ruamel) của chính nó. Bản round-trip giữ chú thích và thứ tự
    # trong cấu hình người dùng. Test chỉ cần adapt().
    sys.path.insert(0, os.environ.get("HERMES_SRC", "/opt/hermes"))
    import hermes_yaml

    editor = hermes_yaml.roundtrip_yaml()
    path = Path(os.environ.get("HERMES_HOME", "/opt/data")) / "config.yaml"
    config = editor.load(path.read_text(encoding="utf-8")) or {}
    changed = adapt(config, os.environ.get("ROUTER_URL", ROUTER))
    if changed:
        backup = path.with_name("config.yaml.bak-pc")
        if not backup.exists():
            shutil.copy2(path, backup)
        temp = path.with_name("config.yaml.tmp")   # ghi xong mới thay, lỗi giữa chừng không làm cụt cấu hình
        with temp.open("w", encoding="utf-8") as stream:
            editor.dump(config, stream)
        os.replace(temp, path)
    print("doi:", ", ".join(changed) if changed else "khong co gi")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
