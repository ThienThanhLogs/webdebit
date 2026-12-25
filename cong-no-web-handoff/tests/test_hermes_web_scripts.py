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


def fake_source(skills: dict[str, str]) -> Path:
    source = Path(unittest.enterModuleContext(tempfile.TemporaryDirectory()))
    (source / "config.yaml").write_text("model: mới\n", encoding="utf-8")
    (source / "SOUL.md").write_text("Bạn là trợ lý.\n", encoding="utf-8")
    for name, text in skills.items():
        (source / "skills" / name).mkdir(parents=True)
        (source / "skills" / name / "SKILL.md").write_text(text, encoding="utf-8")
    return source


class BootTests(unittest.TestCase):
    def test_repo_files_replace_the_volume_copies_and_skills_join_soul(self) -> None:
        home = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (home / "config.yaml").write_text("model: cũ\n", encoding="utf-8")
        self.assertEqual(boot.install(WEB, home), ["config.yaml", "SOUL.md"])
        self.assertEqual((home / "config.yaml").read_bytes(), (WEB / "config.yaml").read_bytes())
        soul = (home / "SOUL.md").read_text(encoding="utf-8")
        self.assertTrue(soul.startswith((WEB / "SOUL.md").read_text(encoding="utf-8").replace("\r\n", "\n").strip()))
        names = sorted(path.parent.name for path in (WEB / "skills").glob("*/SKILL.md"))
        self.assertEqual(re.findall(r"^## Kỹ năng `([a-z0-9-]+)`: \S", soul, re.MULTILINE), names)
        self.assertLess(len(soul), boot.SOUL_MAX_CHARS, "Hermes cắt lời dặn dài hơn 20.000 ký tự")
        self.assertTrue((home / "home").is_dir())
        self.assertEqual(sorted(path.name for path in home.iterdir()), ["SOUL.md", "config.yaml", "home"], "không sót file tạm")

    def test_every_skill_has_name_of_its_folder_and_a_description(self) -> None:
        paths = sorted((WEB / "skills").glob("*/SKILL.md"))
        self.assertGreaterEqual(len(paths), 9)
        for path in paths:
            name, description, body = boot.skill(path)
            self.assertEqual(name, path.parent.name)
            self.assertTrue(description and body and not body.startswith("# "), name)

    def test_one_book_debt_answer_stays_on_the_question(self) -> None:
        """ZALO-BOT-01 "Siêu gọn": hỏi nợ thì chỉ nói nợ. Câu mẫu cũ của kỹ năng dặn kể thêm quá hạn, lần trả cuối (câu Zalo 24/12/2026)."""
        text = " ".join((WEB / "skills" / "no-mot-khach" / "SKILL.md").read_text(encoding="utf-8").split())
        self.assertIn('Hỏi nợ, công nợ: chỉ "{t2.ten} còn nợ **{t2.no_vnd}**.", không thêm quá hạn hay lần trả', text)
        self.assertNotIn("nợ → quá hạn → lần trả cuối", text)

    def test_skills_in_name_order_without_their_title_line(self) -> None:
        source = fake_source({"b-hai": "---\nname: b-hai\ndescription: Thứ hai.\n---\n\n# Hai\n\nLàm B.\n",
                              "a-mot": "---\r\nname: a-mot\r\ndescription: Thứ nhất.\r\n---\r\n\r\nLàm A.\r\n"})
        self.assertEqual(boot.soul(source), "Bạn là trợ lý.\n\n# Kỹ năng của webdebit\n\n"
                                            "## Kỹ năng `a-mot`: Thứ nhất.\n\nLàm A.\n\n## Kỹ năng `b-hai`: Thứ hai.\n\nLàm B.\n")

    def test_bad_or_too_long_skill_stops_before_writing_anything(self) -> None:
        bad = {"khong-dau": "Làm A.\n", "ten-lech": "---\nname: ten-khac\ndescription: X.\n---\nLàm.\n",
               "thieu-mo-ta": "---\nname: thieu-mo-ta\n---\nLàm.\n", "qua-dai": "---\nname: qua-dai\ndescription: X.\n---\n" + "a" * 20_000}
        for name, text in bad.items():
            home = Path(self.enterContext(tempfile.TemporaryDirectory()))
            (home / "config.yaml").write_text("model: cũ\n", encoding="utf-8")
            with self.assertRaises(ValueError, msg=name):
                boot.install(fake_source({name: text}), home)
            self.assertEqual((home / "config.yaml").read_text(encoding="utf-8"), "model: cũ\n", name)
            self.assertFalse((home / "SOUL.md").exists(), name)


class LockedContainerTests(unittest.TestCase):
    def test_compose_is_locked_and_only_reaches_anthropic(self) -> None:
        text = (WEB / "compose.yaml").read_text(encoding="utf-8")
        telegram = (SCRIPTS / "hermes-hao" / "compose.yaml").read_text(encoding="utf-8")
        self.assertEqual(DIGEST.findall(text), DIGEST.findall(telegram), "cùng bản Hermes với Hermes Telegram")
        for needle in ('user: "10000:10000"', "cap_drop: [ALL]", "no-new-privileges:true", "read_only: true", "internal: true",
                       'EGRESS_ALLOW: "api.anthropic.com"', "ipv4_address: 172.30.21.10", "/run/v7-hermes-web:/office/so:ro",
                       "mem_limit: 1536m"):
            self.assertIn(needle, text)
        for banned in ("docker.sock", "EGRESS_PUBLIC", "EGRESS_RELAY", ".ssh", "/srv/", "privileged", "network_mode", "ports:"):
            self.assertNotIn(banned, text)
        mounts = re.findall(r"^\s+- (\S+:\S+)$", text, re.MULTILINE)
        self.assertTrue(all(mount.endswith(":ro") or mount == "hermes-web-home:/opt/data" for mount in mounts), mounts)
        self.assertIn("./skills:/office/hermes-web/skills:ro", mounts, "boot.py đọc kỹ năng cạnh nó")

    def test_config_gives_only_the_ledger_tools_and_no_memory(self) -> None:
        text = (WEB / "config.yaml").read_text(encoding="utf-8")
        for needle in ("provider: anthropic", "default: claude-sonnet-5-5", "toolsets: [mcp-so]", "api_server: [mcp-so]",
                       "cli: [mcp-so]", "memory_enabled: false", "user_profile_enabled: false", "SO_SOCKET: /office/so/so.sock",
                       "cache_ttl: 1h", "project_discovery: false"):
            self.assertIn(needle, text)
        self.assertNotIn("base_url", text, "model gọi thẳng Anthropic qua egress, không qua router")
        self.assertRegex(text, r"background_review:\n\s+enabled: false", "không có lượt tự rút kinh nghiệm ngoài hạn mức")
        toolsets = re.findall(r"(?:^|\s)(?:toolsets|api_server|cli): \[([^\]]*)\]", text)
        self.assertTrue(toolsets and all(item == "mcp-so" for item in toolsets), toolsets)   # không có bộ "skills" (tự sửa kỹ năng)


class BridgeWaitTests(unittest.TestCase):
    @unittest.skipUnless(hasattr(socket, "AF_UNIX"), "cần socket Unix")
    def test_waits_for_the_socket_then_gives_up(self) -> None:
        now = [0.0]
        naps = []

        def sleep(seconds: float) -> None:
            naps.append(seconds)
            now[0] += seconds

        missing = str(Path(self.enterContext(tempfile.TemporaryDirectory())) / "khong-co.sock")
        with self.assertRaises(FileNotFoundError):
            so_bridge.connect(missing, 2, clock=lambda: now[0], sleep=sleep)
        self.assertEqual(len(naps), 4)
        with self.assertRaises(FileNotFoundError):
            so_bridge.connect(missing, 0, clock=lambda: now[0], sleep=sleep)
        self.assertEqual(len(naps), 4, "không chờ thì báo hỏng ngay như Hermes Telegram")


if __name__ == "__main__":
    unittest.main()
