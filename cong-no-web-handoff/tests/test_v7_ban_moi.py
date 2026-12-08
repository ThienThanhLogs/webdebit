"""BAN-MOI-01 (specs/v7-ban-moi.md): mã bản giao diện gắn vào trang và header; kiểm sau deploy đọc thử qua /healthz/sau-deploy."""

import http.client
import io
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_ban_web  # noqa: E402
import v7_kiem_sau_deploy  # noqa: E402
import v7_ledger_api as api  # noqa: E402
import v7_role  # noqa: E402


def setUpModule():
    # Như test_v7_api_healthz: peer loopback coi như tailscaled (F4 kiểm riêng ở test_v7_peer_trust.py).
    peer = patch.object(api.v7_identity, "loopback_peer_uid", return_value=0)
    peer.start()
    unittest.addModuleCleanup(peer.stop)


AUTHORITY = "demo.tail-example.ts.net:8443"


class BanWebTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name)
        (self.folder / "a.js").write_text("console.log(1)", encoding="utf-8")
        (self.folder / "b.html").write_text('<html lang="vi"><body></body></html>', encoding="utf-8")

    def test_code_follows_content_and_names_not_order(self):
        first = v7_ban_web.compute(self.folder, ["a.js", "b.html"])
        self.assertRegex(first, r"^[0-9a-f]{12}$")
        self.assertEqual(v7_ban_web.compute(self.folder, ["b.html", "a.js", "a.js"]), first)
        (self.folder / "a.js").write_text("console.log(2)", encoding="utf-8")
        self.assertNotEqual(v7_ban_web.compute(self.folder, ["a.js", "b.html"]), first)

    def test_missing_files_are_skipped_and_nothing_readable_turns_feature_off(self):
        self.assertEqual(v7_ban_web.compute(self.folder, ["a.js", "khong-co.js"]), v7_ban_web.compute(self.folder, ["a.js"]))
        self.assertEqual(v7_ban_web.compute(self.folder, ["khong-co.js"]), "")
        self.assertEqual(v7_ban_web.compute(self.folder, []), "")

    def test_mark_adds_attribute_once_and_keeps_user_role(self):
        page = b'<!doctype html>\n<html lang="vi">\n<head></head></html>'
        self.assertEqual(v7_ban_web.mark(page, "abc123abc123"),
                         b'<!doctype html>\n<html lang="vi" data-ban="abc123abc123">\n<head></head></html>')
        both = v7_ban_web.mark(v7_role.mark_html(page), "abc123abc123")
        self.assertIn(b'data-ban="abc123abc123"', both)
        self.assertIn(b'data-role="user"', both)
        self.assertEqual(v7_ban_web.mark(page, ""), page)
        self.assertEqual(v7_ban_web.mark(b"<p>khong phai trang</p>", "abc"), b"<p>khong phai trang</p>")

    def test_served_pages_carry_process_code_and_scripts_do_not(self):
        self.assertRegex(api.BAN_WEB, r"^[0-9a-f]{12}$")
        html, _, etag = api.asset_versions("khach.html")
        self.assertIn(f'<html lang="vi" data-ban="{api.BAN_WEB}"'.encode(), html)
        user_html, _, user_etag = api.asset_versions("khach.html", marked=True)
        self.assertIn(f'data-ban="{api.BAN_WEB}"'.encode(), user_html)
        self.assertNotEqual(etag, user_etag)
        script, _, _ = api.asset_versions("ban-moi.js")
        self.assertEqual(script, (api.PREVIEW / "ban-moi.js").read_bytes())

    def test_every_page_with_menu_loads_banner_before_page_scripts(self):
        # Trang có menu chung đều nạp ban-moi.js ngay sau cong-no-net.js (bọc fetch trước script của trang) và ban-moi.css;
        # Sổ khách nạp qua gói.
        pages = [name for name in sorted(set(api.PAGES.values())) if "app-nav.js" in (api.PREVIEW / name).read_text(encoding="utf-8")]
        self.assertGreaterEqual(len(pages), 15)
        for name in pages:
            text = (api.PREVIEW / name).read_text(encoding="utf-8")
            with self.subTest(page=name):
                self.assertIn('<link rel="stylesheet" href="ban-moi.css">', text)
                scripts = [line.strip() for line in text.splitlines() if line.strip().startswith("<script src=")]
                self.assertEqual(scripts[scripts.index('<script src="cong-no-net.js"></script>') + 1], '<script src="ban-moi.js"></script>')
        pack = json.loads((api.PREVIEW / "so-khach-v7-live.pack.json").read_text(encoding="utf-8"))
        self.assertEqual(pack["js"][pack["js"].index("cong-no-net.js") + 1], "ban-moi.js")
        self.assertIn("ban-moi.css", pack["css"])
        self.assertIn("ban-moi.js", api.ASSETS["/ban-moi.js"])


class DeployCheckRunTest(unittest.TestCase):
    """v7_kiem_sau_deploy.run với đọc giả: thứ tự bước, sổ của khách đầu, lỗi một bước không chặn bước sau."""

    def run_check(self, answers=None, assets=("a.js", "b.css"), missing=(), ban="abc123abc123"):
        answers = answers or {}
        self.targets = []

        def get(target):
            self.targets.append(target)
            answer = answers.get(target.split("?")[0], (200, {}))
            if isinstance(answer, Exception):
                raise answer
            return answer

        def read_asset(name):
            if name in missing:
                raise FileNotFoundError(name)
            return b"x"

        with patch.object(sys, "stderr", io.StringIO()) as log:
            status, body = v7_kiem_sau_deploy.run(assets, read_asset, get, ban)
        self.log = log.getvalue()
        return status, body

    def test_all_reads_ok_is_200_and_ledger_uses_first_customer(self):
        status, body = self.run_check({"/api/v7/customers": (200, {"customers": [{"id": 7, "name": "x"}, {"id": 9}]})})
        self.assertEqual(status, 200)
        self.assertTrue(body["ok"])
        self.assertEqual(body["ban"], "abc123abc123")
        self.assertEqual([check["what"] for check in body["checks"]],
                         ["mã bản giao diện", "file giao diện", "danh sách khách", "Tổng quan", "sổ khách", "số Việc cần làm"])
        self.assertEqual(self.targets, ["/api/v7/customers", "/api/v7/dashboard", "/api/v7/ledger?customer=7",
                                        "/api/v7/todo-badge"])
        self.assertTrue(all(isinstance(check["ms"], int) for check in body["checks"]))

    def test_failed_read_is_503_names_error_only_and_later_steps_still_run(self):
        status, body = self.run_check({"/api/v7/customers": (200, {"customers": [{"id": 7}]}),
                                       "/api/v7/dashboard": api.ApiError(500, "SQL_ERROR", "Lỗi máy chủ."),
                                       "/api/v7/ledger": (404, {})})
        self.assertEqual(status, 503)
        failed = {check["what"]: check["error"] for check in body["checks"] if not check["ok"]}
        self.assertEqual(failed, {"Tổng quan": "ApiError", "sổ khách": "RuntimeError"})
        self.assertEqual(self.targets[-1], "/api/v7/todo-badge")
        self.assertIn("BAN-MOI-01: kiểm sau deploy, Tổng quan lỗi ApiError", self.log)

    def test_missing_asset_or_code_fails_and_no_customer_skips_ledger(self):
        status, body = self.run_check(missing=("b.css",), ban="")
        self.assertEqual(status, 503)
        self.assertEqual([check["what"] for check in body["checks"] if not check["ok"]], ["mã bản giao diện", "file giao diện"])
        self.assertIn("b.css", self.log)
        self.assertNotIn("/api/v7/ledger", " ".join(self.targets))


class HttpTest(unittest.TestCase):
    def serve(self):
        class ServeHandler(api.Handler):
            behind_tailscale_serve = True
            serve_hosts = (AUTHORITY,)
            allowed_logins = frozenset({"serve-user@example.test"})
            default_actor = None
            dev_actor_mode = False

        ServeHandler.runner = object()
        ServeHandler.localapi = None
        server = api.ThreadingHTTPServer(("127.0.0.1", 0), ServeHandler)
        ServeHandler.port = server.server_port
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()

        def stop():
            server.shutdown()
            worker.join(timeout=3)
            server.server_close()
        self.addCleanup(stop)
        return server.server_port

    def request(self, port, path, headers):
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        self.addCleanup(conn.close)
        conn.request("GET", path, headers=headers)
        response = conn.getresponse()
        return response.status, response.getheader(v7_ban_web.HEADER), json.loads(response.read())

    def test_deploy_check_is_loopback_only_reads_as_admin_and_header_rides_every_reply(self):
        port = self.serve()
        seen = []

        def fake_handle(method, target, headers, raw, runner, **options):
            seen.append((method, target, headers, options["actor"], v7_role.CURRENT.get()))
            if target == "/api/v7/customers":
                return 200, {"customers": [{"id": 3}]}
            return 200, {}

        loopback = {"Host": f"127.0.0.1:{port}"}
        with patch.object(api, "handle", fake_handle):
            status, header, body = self.request(port, "/healthz/sau-deploy", loopback)
            self.assertEqual((status, header), (200, api.BAN_WEB))
            self.assertTrue(body["ok"], body)
            self.assertEqual([item[1] for item in seen], ["/api/v7/customers", "/api/v7/dashboard", "/api/v7/ledger?customer=3",
                                                         "/api/v7/todo-badge"])
            self.assertTrue(all(item[0] == "GET" and item[2] == loopback and item[3] == "kiem-sau-deploy"
                                and item[4] == v7_role.ADMIN for item in seen))
            seen.clear()
            status, header, body = self.request(port, "/healthz/sau-deploy",
                                                {**loopback, "Tailscale-User-Login": "serve-user@example.test"})
            self.assertEqual((status, header, body["error"]), (403, api.BAN_WEB, "HEALTHZ_LOOPBACK_ONLY"))
            self.assertEqual(seen, [])


if __name__ == "__main__":
    unittest.main()
