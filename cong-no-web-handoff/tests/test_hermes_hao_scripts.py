"""Script của Hermes chat Telegram trên hao (HERMES-HAO-01): sửa cấu hình chép từ PC và cầu nối MCP tới socket tra sổ."""

from __future__ import annotations

import copy
import os
import socket
import sys
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts" / "hermes-hao"))
import adapt_config
import so_bridge

PC_CONFIG = {
    "model": {"default": "m", "provider": "custom:local", "base_url": "http://10.9.8.7:20128/v1"},
    "custom_providers": [{"name": "Local", "base_url": "http://10.9.8.7:20128/v1"}, {"name": "Khác", "base_url": "https://x.example/v1"}],
    "platform_toolsets": {"cli": ["hermes-cli"], "telegram": ["hermes-telegram"], "discord": ["hermes-discord"]},
    "platforms": {"telegram": {"enabled": True}},
}


class AdaptConfigTests(unittest.TestCase):
    def test_router_goes_through_egress_and_ledger_tools_are_added(self) -> None:
        config = copy.deepcopy(PC_CONFIG)
        changed = adapt_config.adapt(config)
        self.assertEqual(config["model"]["base_url"], adapt_config.ROUTER)
        self.assertEqual(config["custom_providers"][0]["base_url"], adapt_config.ROUTER)
        self.assertEqual(config["custom_providers"][1]["base_url"], "https://x.example/v1", "nhà cung cấp khác giữ nguyên")
        self.assertEqual(config["mcp_servers"]["so"]["args"], ["/office/so_bridge.py"])
        self.assertEqual(config["platform_toolsets"]["telegram"], ["hermes-telegram", "mcp-so"])
        self.assertEqual(config["platform_toolsets"]["cli"], ["hermes-cli", "mcp-so"])
        self.assertEqual(config["platform_toolsets"]["discord"], ["hermes-discord"], "nền tảng không dùng giữ nguyên")
        self.assertEqual(config["platforms"], PC_CONFIG["platforms"])
        self.assertIn("model.base_url", changed)

    def test_second_run_changes_nothing(self) -> None:
        config = copy.deepcopy(PC_CONFIG)
        adapt_config.adapt(config)
        again = copy.deepcopy(config)
        self.assertEqual(adapt_config.adapt(again), [])
        self.assertEqual(again, config)

    def test_missing_sections_get_defaults(self) -> None:
        config: dict = {}
        adapt_config.adapt(config)
        self.assertEqual(config["platform_toolsets"]["telegram"], ["hermes-telegram", "mcp-so"])
        self.assertIn("so", config["mcp_servers"])


class BridgeTests(unittest.TestCase):
    def test_pipes_both_ways_until_server_closes(self) -> None:
        bridge_side, server_side = socket.socketpair()
        in_read, in_write = os.pipe()
        out_read, out_write = os.pipe()

        def server() -> None:
            data = b""
            while chunk := server_side.recv(1024):   # đọc tới khi cầu nối báo hết (SHUT_WR)
                data += chunk
            server_side.sendall(b"tra loi:" + data)
            server_side.close()

        worker = threading.Thread(target=server)
        worker.start()
        os.write(in_write, b'{"id":1}\n')
        os.close(in_write)   # hết stdin: cầu nối báo máy chủ là không gửi nữa
        so_bridge.pipe(bridge_side, in_read, out_write)
        worker.join(5)
        os.close(out_write)
        self.assertEqual(os.read(out_read, 1024), b'tra loi:{"id":1}\n')
        for fd in (in_read, out_read):
            os.close(fd)
        bridge_side.close()


if __name__ == "__main__":
    unittest.main()
