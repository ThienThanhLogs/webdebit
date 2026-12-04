"""Công cụ tra sổ của Hermes chat Telegram trên hao (HERMES-HAO-01): bộ công cụ của bot qua MCP, chỉ GET, vai trò theo web."""

from __future__ import annotations

import io
import json
import os
import sys
import tempfile
import unittest
import urllib.error
import urllib.parse
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import v7_hermes_so as so
import v7_office_mcp as office
from zalo_bot import tools
from zalo_bot.webapi import WebApi

LOGIN = "chu@example.com"
DATA = {
    "/api/v7/customers": {"customers": [{"id": 7, "name": "KHACH A", "display_name": "Khách A", "status": "active"}]},
    "/api/v7/activity": {"day": "2026-12-05", "total": 1, "events": [
        {"customer_id": 7, "customer": "Khách A", "kind": "trip", "actor": "nv@example.com", "actor_name": "Nhân viên", "at": "2026-12-05T09:00+07:00"}]},
}


class Opener:
    """API giả: ghi lại phương thức, login gửi kèm; đường dò vai trò trả 404 (admin) hay 403 (user) như web thật."""

    def __init__(self, role: str = "admin"):
        self.role, self.calls = role, []

    def open(self, request, timeout=None):
        self.calls.append((request.get_method(), request.full_url, request.get_header("Tailscale-user-login")))
        parts = urllib.parse.urlsplit(request.full_url)
        if parts.path == "/api/v7/admin/zalo-bot-role":
            raise urllib.error.HTTPError(request.full_url, 404 if self.role == "admin" else 403, "x", {}, None)
        if parts.path not in DATA:
            raise AssertionError(f"API giả không có {parts.path}")
        return io.BytesIO(json.dumps(DATA[parts.path]).encode("utf-8"))


def mcp(table: office.Table, method: str, **params) -> dict:
    return office.handle({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}, table, so.SERVER)


class HermesSoTests(unittest.TestCase):
    def setUp(self) -> None:
        tools.reset_cache()
        self.addCleanup(tools.reset_cache)

    def table(self, role: str = "admin", log=None) -> tuple[office.Table, Opener]:
        tools.reset_cache()   # vai trò theo login được giữ 60 giây trong tiến trình; mỗi bảng ở đây là một kết nối mới
        opener = Opener(role)
        return so.table(WebApi(opener=opener), LOGIN, clock=lambda: 1796000000.0, docs_root=None, log=log), opener

    def test_admin_sees_every_bot_tool_and_user_does_not_see_manager_tools(self) -> None:
        admin, _ = self.table("admin")
        user, _ = self.table("user")
        self.assertEqual(set(admin), {tool.name for tool in tools.TOOLS})
        self.assertEqual(set(user), {tool.name for tool in tools.TOOLS if not tool.admin})
        self.assertIn("viec_can_lam", admin)
        self.assertNotIn("viec_can_lam", user)
        listed = mcp(user, "tools/list")["result"]["tools"]
        self.assertEqual({item["name"] for item in listed}, set(user))
        self.assertTrue(all(item["inputSchema"]["type"] == "object" for item in listed))
        self.assertEqual(mcp(user, "tools/call", name="viec_can_lam", arguments={})["error"]["code"], -32602)

    def test_calls_only_get_with_the_configured_login_and_marks_data(self) -> None:
        lines: list[str] = []
        table, opener = self.table(log=lines.append)
        result = mcp(table, "tools/call", name="viec_da_lam", arguments={})["result"]
        self.assertFalse(result["isError"])
        body = json.loads(result["content"][0]["text"])
        self.assertIn("không ghi", body["ghi_chu"])
        self.assertIn("Nhân viên", json.dumps(body, ensure_ascii=False), "thấy tên người làm như bot")
        self.assertNotIn("nv@example.com", json.dumps(body), "không lộ login của người làm")
        self.assertEqual({method for method, _, _ in opener.calls}, {"GET"})
        self.assertEqual({login for _, _, login in opener.calls}, {LOGIN})
        self.assertEqual(lines, ["viec_da_lam ok"], "log chỉ có tên công cụ và kết quả")

    def test_tool_error_is_an_mcp_error_result_with_the_code(self) -> None:
        lines: list[str] = []
        table, _ = self.table(log=lines.append)
        result = mcp(table, "tools/call", name="tim_khach", arguments={"ten": ""})["result"]
        self.assertTrue(result["isError"])
        self.assertRegex(json.loads(result["content"][0]["text"]), r"^[a-z_]+$")
        self.assertTrue(lines[0].startswith("tim_khach loi "))

    def test_initialize_names_this_server(self) -> None:
        table, _ = self.table()
        self.assertEqual(mcp(table, "initialize")["result"]["serverInfo"], so.SERVER)

    def test_stdio_round_trip(self) -> None:
        table, _ = self.table()
        stream_in = io.StringIO(json.dumps({"jsonrpc": "2.0", "id": 5, "method": "tools/call",
                                            "params": {"name": "tim_khach", "arguments": {"ten": "Khách A"}}}) + "\n\nkhông phải json\n")
        stream_out = io.StringIO()
        self.assertEqual(office.serve(stream_in, stream_out, table, so.SERVER), 0)
        first, second = (json.loads(line) for line in stream_out.getvalue().splitlines())
        self.assertEqual(first["id"], 5)
        self.assertIn("Khách A", first["result"]["content"][0]["text"])
        self.assertEqual(second["error"]["code"], -32700)

    def test_stops_right_after_a_reply_once_told_to(self) -> None:
        """Bản phát hành đổi: trả xong lượt đang làm rồi mới dừng, lượt sau để tiến trình mới (Hermes nối lại) trả lời."""
        table, _ = self.table()
        lines = "".join(json.dumps({"jsonrpc": "2.0", "id": n, "method": "ping"}) + "\n" for n in (1, 2))
        stream_out = io.StringIO()
        asked: list[int] = []
        self.assertEqual(office.serve(io.StringIO(lines), stream_out, table, so.SERVER, lambda: not asked.append(1)), 0)
        self.assertEqual([json.loads(line)["id"] for line in stream_out.getvalue().splitlines()], [1])
        self.assertEqual(len(asked), 1)

    def test_release_moved_only_when_current_points_elsewhere(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            old, new = Path(tmp, "a"), Path(tmp, "b")
            old.mkdir()
            new.mkdir()
            self.assertFalse(so.release_moved(Path(tmp, "khong-co"), old), "không có current (chạy thử) thì không thoát")
            self.assertFalse(so.release_moved(old, old))
            self.assertTrue(so.release_moved(new, old))

    def test_refuses_to_start_without_a_valid_login(self) -> None:
        for value in ("", "khong co a cong"):
            with self.subTest(value=value), mock.patch.dict(os.environ, {so.LOGIN_ENV: value}), \
                    mock.patch("sys.stderr", new_callable=io.StringIO) as err:
                self.assertEqual(so.main(), 2)
                self.assertIn(so.LOGIN_ENV, err.getvalue())

    def test_refuses_an_api_that_is_not_local(self) -> None:
        with mock.patch.dict(os.environ, {so.LOGIN_ENV: LOGIN, so.API_ENV: "https://example.org"}), \
                mock.patch("sys.stderr", new_callable=io.StringIO):
            self.assertEqual(so.main(), 2)


if __name__ == "__main__":
    unittest.main()
