"""Script của Hermes chat Telegram trên hao (HERMES-HAO-01): sửa cấu hình chép từ PC, vá plugin WeChat, cầu nối MCP tới socket tra sổ."""

from __future__ import annotations

import asyncio
import copy
import os
import socket
import sys
import tempfile
import threading
import unittest
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts" / "hermes-hao"))
import adapt_config
import patch_weixin_poll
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


# Nguyên văn `_get_updates` của plugin weixin 2.0.0 và 2.0.2 (NousResearch/hermes-official-plugins, MIT).
WEIXIN_GET_UPDATES = '''
async def _get_updates(session, *, base_url: str, token: str, sync_buf: str, timeout_ms: int):
    try:
        return await _api_post(session, base_url=base_url, endpoint=EP_GET_UPDATES, payload={"get_updates_buf": sync_buf}, token=token, timeout_ms=timeout_ms)
    except TimeoutError:
        return {"ret": 0, "msgs": [], "get_updates_buf": sync_buf}
'''


def poll_once(source: str, timeout_ms: int, *, message_at_ms: int | None = None) -> dict:
    """Một lượt chờ tin qua cổng giả: có tin lúc `message_at_ms`; không có thì cổng cắt ở 15 giây bằng HTTP 524 như trên hao."""
    async def gateway(session, *, base_url, endpoint, payload, token, timeout_ms):
        if message_at_ms is not None and message_at_ms < min(timeout_ms, 15_000):
            return {"ret": 0, "msgs": ["tin"], "get_updates_buf": "moi"}
        if timeout_ms < 15_000:
            raise TimeoutError
        raise RuntimeError("iLink POST ilink/bot/getupdates HTTP 524: ")

    scope: dict = {"_api_post": gateway, "EP_GET_UPDATES": "ilink/bot/getupdates"}
    exec(compile(source, "adapter.py", "exec"), scope)
    return asyncio.run(scope["_get_updates"](None, base_url="https://x.example", token="t", sync_buf="cu", timeout_ms=timeout_ms))


class PatchWeixinPollTests(unittest.TestCase):
    def test_idle_poll_is_an_error_before_and_no_message_after(self) -> None:
        with self.assertRaisesRegex(RuntimeError, "HTTP 524"):
            poll_once(WEIXIN_GET_UPDATES, 35_000)
        patched = patch_weixin_poll.patch(WEIXIN_GET_UPDATES)
        # 60 giây: máy chủ trả `longpolling_timeout_ms` thì adapter dùng số đó thay hằng số 35 giây.
        for timeout_ms in (35_000, 60_000):
            self.assertEqual(poll_once(patched, timeout_ms), {"ret": 0, "msgs": [], "get_updates_buf": "cu"})

    def test_messages_and_shorter_timeouts_are_untouched(self) -> None:
        patched = patch_weixin_poll.patch(WEIXIN_GET_UPDATES)
        self.assertEqual(poll_once(patched, 35_000, message_at_ms=13_000)["msgs"], ["tin"])
        self.assertEqual(poll_once(patched, 5_000, message_at_ms=6_000)["msgs"], [], "máy chủ xin chờ ngắn hơn thì giữ số đó")

    def test_file_is_patched_once_and_unknown_code_is_left_alone(self) -> None:
        with tempfile.TemporaryDirectory() as folder, redirect_stdout(StringIO()), redirect_stderr(StringIO()):
            path = Path(folder) / "adapter.py"
            path.write_bytes(WEIXIN_GET_UPDATES.encode())
            self.assertEqual(patch_weixin_poll.main([str(path)]), 0)
            once = path.read_bytes()
            self.assertEqual(once.decode(), patch_weixin_poll.patch(WEIXIN_GET_UPDATES))
            self.assertEqual(patch_weixin_poll.main([str(path)]), 0)
            self.assertEqual(path.read_bytes(), once, "chạy lần hai không đổi gì")
            for other in (WEIXIN_GET_UPDATES.replace("sync_buf}, token", "sync_buf, 'x': 1}, token"), WEIXIN_GET_UPDATES * 2):
                path.write_bytes(other.encode())
                self.assertEqual(patch_weixin_poll.main([str(path)]), 1)
                self.assertEqual(path.read_bytes(), other.encode())
            self.assertEqual([item.name for item in Path(folder).iterdir()], ["adapter.py"], "không để lại file tạm")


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
