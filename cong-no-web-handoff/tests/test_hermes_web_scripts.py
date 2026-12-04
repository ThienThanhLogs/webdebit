"""Container Hermes web trên hao (HERMES-WEB-01): cấu hình từ repo, compose khóa, cầu nối chờ socket công cụ của bộ não."""

from __future__ import annotations

import re
import socket
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[2] / "scripts"
sys.path.insert(0, str(SCRIPTS / "hermes-web"))
sys.path.insert(0, str(SCRIPTS / "hermes-hao"))
import boot  # noqa: E402
import so_bridge  # noqa: E402

WEB = SCRIPTS / "hermes-web"
DIGEST = re.compile(r"image: (nousresearch/hermes-agent@sha256:[0-9a-f]{64})")


class BootTests(unittest.TestCase):
    def test_repo_files_replace_the_volume_copies(self) -> None:
        home = Path(tempfile.mkdtemp())
        (home / "config.yaml").write_text("model: cũ\n", encoding="utf-8")
        self.assertEqual(boot.install(WEB, home), ["config.yaml", "SOUL.md"])
        for name in boot.FILES:
            self.assertEqual((home / name).read_bytes(), (WEB / name).read_bytes())
        self.assertTrue((home / "home").is_dir())
        self.assertEqual(sorted(path.name for path in home.iterdir()), ["SOUL.md", "config.yaml", "home"], "không sót file tạm")


class LockedContainerTests(unittest.TestCase):
    def test_compose_is_locked_and_only_reaches_anthropic(self) -> None:
        text = (WEB / "compose.yaml").read_text(encoding="utf-8")
        telegram = (SCRIPTS / "hermes-hao" / "compose.yaml").read_text(encoding="utf-8")
        self.assertEqual(DIGEST.findall(text), DIGEST.findall(telegram), "cùng bản Hermes với Hermes Telegram")
        for needle in ('user: "10000:10000"', "cap_drop: [ALL]", "no-new-privileges:true", "read_only: true", "internal: true",
                       'EGRESS_ALLOW: "api.anthropic.com"', "ipv4_address: 172.30.21.10", "/run/v7-hermes-web:/office/so:ro"):
            self.assertIn(needle, text)
        for banned in ("docker.sock", "EGRESS_PUBLIC", "EGRESS_RELAY", ".ssh", "/srv/", "privileged", "network_mode", "ports:"):
            self.assertNotIn(banned, text)
        mounts = re.findall(r"^\s+- (\S+:\S+)$", text, re.MULTILINE)
        self.assertTrue(all(mount.endswith(":ro") or mount == "hermes-web-home:/opt/data" for mount in mounts), mounts)

    def test_config_gives_only_the_ledger_tools_and_no_memory(self) -> None:
        text = (WEB / "config.yaml").read_text(encoding="utf-8")
        for needle in ("provider: anthropic", "default: claude-sonnet-5-5", "toolsets: [mcp-so]", "api_server: [mcp-so]",
                       "memory_enabled: false", "user_profile_enabled: false", "SO_SOCKET: /office/so/so.sock"):
            self.assertIn(needle, text)
        self.assertNotIn("base_url", text, "model gọi thẳng Anthropic qua egress, không qua router")


class BridgeWaitTests(unittest.TestCase):
    @unittest.skipUnless(hasattr(socket, "AF_UNIX"), "cần socket Unix")
    def test_waits_for_the_socket_then_gives_up(self) -> None:
        now = [0.0]
        naps = []

        def sleep(seconds: float) -> None:
            naps.append(seconds)
            now[0] += seconds

        missing = str(Path(tempfile.mkdtemp()) / "khong-co.sock")
        with self.assertRaises(FileNotFoundError):
            so_bridge.connect(missing, 2, clock=lambda: now[0], sleep=sleep)
        self.assertEqual(len(naps), 4)
        with self.assertRaises(FileNotFoundError):
            so_bridge.connect(missing, 0, clock=lambda: now[0], sleep=sleep)
        self.assertEqual(len(naps), 4, "không chờ thì báo hỏng ngay như Hermes Telegram")


if __name__ == "__main__":
    unittest.main()
