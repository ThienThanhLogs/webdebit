"""THEO-DOI-01 mục 9: thẻ việc xem như một PR gọn — ảnh Trước/Sau, bản bấm thử, chi tiết kỹ thuật từ nội dung PR.

Dữ liệu giả, không gọi mạng thật: GitHub và Tailscale đều giả.
"""

import base64
import http.client
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
sys.path.insert(0, str(ROOT / "tests"))
import v7_api_guard  # noqa: E402
import v7_api_http  # noqa: E402
import v7_ledger_api as api  # noqa: E402
import v7_role  # noqa: E402
import v7_theo_doi as td  # noqa: E402
import v7_theo_doi_tep as tep  # noqa: E402
from test_v7_theo_doi import FakeGitHub, Response, pr  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402

PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 32
WEBP = b"RIFF\0\0\0\0WEBP" + b"\0" * 16
PAGE = "<!doctype html><html lang=\"vi\"><body><p>Bản thử · dữ liệu giả</p></body></html>".encode()


def setUpModule():
    # Như test_v7_ledger_api: mọi peer loopback coi như tailscaled (F4 kiểm riêng ở test_v7_peer_trust.py), chạy được trên Windows.
    peer = patch.object(api.v7_identity, "loopback_peer_uid", return_value=0)
    peer.start()
    unittest.addModuleCleanup(peer.stop)


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


class CardFilesTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.net, self.now = FakeGitHub(), [1_796_263_200]
        self.board = td.Board(self.dir.name, opener=self.net, clock=lambda: self.now[0], merged=dict, done=dict, key=lambda: None, lanes=dict)
        self.cid = self.board.apply("an@x", {"op": "add", "title": "Theo dõi việc: mở thẻ như một PR gọn"})["id"]

    def put(self, slot, kind, data, cid=None):
        return self.board.put_file("an@x", {"id": cid or self.cid, "slot": slot, "content_type": kind,
                                            "data_base64": b64(data) if data else ""})

    def card(self, view):
        return next(c for c in view["cards"] if c["id"] == self.cid)

    def test_upload_replace_remove_and_serve(self):
        self.put("truoc", "image/png", PNG)
        self.now[0] += 60
        view = self.put("sau", "image/webp", WEBP)
        view = self.put("ban-thu", "text/html", PAGE)
        files = self.card(view)["files"]
        self.assertEqual(files["truoc"], f"/api/v7/admin/viec/tep/{self.cid}/truoc?v=1796263200")
        self.assertEqual(set(files), {"truoc", "sau", "ban-thu"})
        kind, path = self.board.file_for(f"{self.cid}/sau", "v=1796263260")
        self.assertEqual((kind, path.read_bytes()), ("image/webp", WEBP))
        kind, path = self.board.file_for(f"{self.cid}/ban-thu", "")
        self.assertEqual((kind, path.name), ("text/html", "ban-thu.html"))
        # Đổi ảnh sang loại khác: file cũ đi, đường có v mới.
        self.now[0] += 60
        view = self.put("truoc", "image/jpeg", b"\xff\xd8\xff" + b"\0" * 8)
        self.assertTrue(self.card(view)["files"]["truoc"].endswith("v=1796263320"))
        folder = Path(self.dir.name) / "theo-doi-tep" / self.cid
        self.assertEqual(sorted(p.name for p in folder.iterdir()), ["ban-thu.html", "sau.webp", "truoc.jpg"])
        view = self.put("sau", "image/png", b"")
        self.assertNotIn("sau", self.card(view)["files"])
        with self.assertRaises(ApiError) as caught:
            self.board.file_for(f"{self.cid}/sau", "")
        self.assertEqual(caught.exception.code, "FILE_NOT_FOUND")
        texts = [text for _, _, text in self.card(view)["log"]]
        self.assertEqual(texts[1:], ["Thêm ảnh trước", "Thêm ảnh sau", "Thêm bản bấm thử", "Thay ảnh trước", "Xóa ảnh sau"])
        # Xóa việc: xóa cả thư mục file.
        self.board.apply("an@x", {"op": "delete", "id": self.cid})
        self.assertFalse(folder.exists())

    def test_rejects_bad_files_and_paths(self):
        bad_bodies = [
            ("truoc", "image/png", b"GIF89a" + b"\0" * 8),            # chữ ký không phải PNG
            ("truoc", "image/webp", b"RIFF\0\0\0\0WAVE"),             # RIFF mà không phải WEBP
            ("truoc", "text/html", PAGE),                              # HTML không ở ô ảnh
            ("ban-thu", "image/png", PNG),                             # ảnh không ở ô bản thử
            ("ban-thu", "text/html", b"<html><script>1</script>"),    # thiếu doctype
            ("ban-thu", "text/html", b"<!doctype html>\xff\xfe"),     # không phải UTF-8
            ("truoc", "image/png", PNG + b"\0" * tep.MAX_IMAGE),       # quá 3 MB
            ("truoc", "image/gif", PNG),                               # loại không nhận
            ("khac", "image/png", PNG),                                # ô lạ
        ]
        for slot, kind, data in bad_bodies:
            with self.subTest(slot=slot, kind=kind), self.assertRaises(ApiError):
                self.put(slot, kind, data)
        with self.assertRaises(ApiError):
            self.board.put_file("an@x", {"id": self.cid, "slot": "truoc", "content_type": "image/png", "data_base64": "không-phải-base64"})
        with self.assertRaises(ApiError) as caught:
            self.put("truoc", "image/png", PNG, cid="v999")
        self.assertEqual(caught.exception.code, "CARD_NOT_FOUND")
        for rest, query in (("../store.json/truoc", ""), (f"{self.cid}/../../x", ""), (f"{self.cid}/truoc", "v=1&x=2"),
                            (f"{self.cid}/truoc.png", "")):
            with self.subTest(rest=rest), self.assertRaises(ApiError):
                self.board.file_for(rest, query)
        for card_id, name in (("..", ""), ("v1/..", ""), (self.cid, "../../theo-doi.json"), (self.cid, "../v2/sau.png"),
                              (self.cid, f"../{self.cid}2/sau.png")):   # v1 không lọt sang v12
            with self.subTest(card_id=card_id, name=name), self.assertRaises(ApiError):   # lớp chặn cuối: ra ngoài thư mục việc
                self.board._inside(card_id, name)
        self.assertEqual(self.card(self.board.view())["files"], {})   # không lệnh nào ở trên để lại file

    def test_headers_sandbox_the_prototype(self):
        html = dict(tep.headers_for("text/html", 10))
        self.assertTrue(html["Content-Security-Policy"].startswith("sandbox allow-scripts allow-forms allow-modals;"))
        self.assertIn("connect-src 'none'", html["Content-Security-Policy"])
        self.assertNotIn("allow-same-origin", html["Content-Security-Policy"])
        self.assertEqual((html["Content-Type"], html["X-Frame-Options"]), ("text/html; charset=utf-8", "DENY"))
        image = dict(tep.headers_for("image/png", 10))
        self.assertEqual((image["Content-Type"], image["Cache-Control"]), ("image/png", "private, max-age=86400"))

    def test_summary_tech_page_fields(self):
        view = self.board.apply("an@x", {"op": "edit", "id": self.cid, "summary": "  Bấm thẻ  thấy ảnh trước và sau ",
                                         "page": "/theo-doi-viec.html", "tech": "## Máy chủ\r\n- file cạnh theo-doi.json"})
        card = self.card(view)
        self.assertEqual((card["summary"], card["page"], card["tech"], card["tech_auto"]),
                         ("Bấm thẻ thấy ảnh trước và sau", "/theo-doi-viec.html", "## Máy chủ\n- file cạnh theo-doi.json", False))
        self.assertEqual(card["log"][-1][2], "Sửa mô tả, chi tiết kỹ thuật, trang trên web")
        for body in ({"page": "//khac.example/x"}, {"page": "theo-doi-viec.html"}, {"page": "/a b"}, {"page": "/a\\b"},
                     {"summary": "x" * 301}, {"tech": "x" * 12001}, {"summary": 3}):
            with self.subTest(body=body), self.assertRaises(ApiError):
                self.board.apply("an@x", {"op": "edit", "id": self.cid, **body})


class PrTextTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.net, self.now, self.merged, self.details = FakeGitHub(), [1_796_263_200], {}, {}
        self.asked = []

        def opener(request, timeout):
            if "/pulls/" in request.full_url:
                number = int(request.full_url.rsplit("/", 1)[1])
                self.asked.append(number)
                if number not in self.details:
                    raise HTTPError(request.full_url, 404, "Not Found", {}, None)
                return Response(self.details[number])
            return self.net(request, timeout)

        self.board = td.Board(self.dir.name, opener=opener, clock=lambda: self.now[0], merged=lambda: dict(self.merged),
                              done=dict, key=lambda: None, lanes=dict)

    def test_tech_comes_from_pr_bodies_until_someone_types_it(self):
        self.details = {735: {"title": "Sổ khách: ô số lớn", "body": "## Màn\n- hiện đủ chữ số"}}
        self.merged = {735: "2026-12-02 10:00", 736: "2026-12-02 11:00"}
        cid = self.board.apply("an@x", {"op": "add", "title": "Ô số lớn hiện đủ", "prs": [735, 736, 790]})["id"]
        self.net.listing = [pr(790, "Theo dõi việc: mở thẻ kiểu PR", body="## Kiểm\n- test xanh")]
        self.board.sync()
        self.assertEqual(sorted(self.asked), [735, 736])     # PR mở lấy từ danh sách, không hỏi riêng
        card = next(c for c in self.board.view()["cards"] if c["id"] == cid)
        self.assertEqual(card["tech"], "## PR #735\n## Màn\n- hiện đủ chữ số\n\n## PR #790\n## Kiểm\n- test xanh")
        self.assertTrue(card["tech_auto"])
        self.assertEqual([p["title"] for p in card["prs"]], ["Sổ khách: ô số lớn", "", "Theo dõi việc: mở thẻ kiểu PR"])
        self.board.sync()
        self.assertEqual(sorted(self.asked), [735, 736])     # 404 giữ nội dung rỗng: không hỏi lại
        view = self.board.apply("an@x", {"op": "edit", "id": cid, "tech": "Claude ghi: đổi ô số."})
        card = next(c for c in view["cards"] if c["id"] == cid)
        self.assertEqual((card["tech"], card["tech_auto"]), ("Claude ghi: đổi ô số.", False))
        # Bỏ PR khỏi thẻ: nội dung PR đó rời bộ nhớ.
        self.board.apply("an@x", {"op": "edit", "id": cid, "prs": [790]})
        self.board.sync()
        self.assertEqual(set(self.board.state["bodies"]), {"790"})

    def test_fetch_is_capped_per_sync(self):
        self.merged = dict.fromkeys(range(700, 712), "2026-12-02 10:00")
        self.details = {n: {"title": f"Việc {n}", "body": "x"} for n in range(700, 712)}
        for start in (700, 710):
            self.board.apply("an@x", {"op": "add", "title": f"Lô {start}", "prs": list(range(start, min(start + 10, 712)))})
        self.board.sync()
        self.assertEqual(self.asked, list(range(711, 701, -1)))   # PR mới nhất trước: việc vừa xong có kỹ thuật ngay nhịp đầu
        self.board.sync()
        self.assertEqual(self.asked[10:], [701, 700])


class FileRouteTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.board = td.Board(self.dir.name, opener=FakeGitHub(), merged=dict, done=dict, key=lambda: None, lanes=dict)
        patcher = patch.object(td, "board", return_value=self.board)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_post_route_and_size_limit(self):
        headers = {"Host": "127.0.0.1:8780", "Origin": "http://127.0.0.1:8780", "Content-Type": "application/json"}
        cid = self.board.apply("an@x", {"op": "add", "title": "Màn Theo dõi việc"})["id"]
        body = json.dumps({"id": cid, "slot": "ban-thu", "content_type": "text/html", "data_base64": b64(PAGE)}).encode()
        status, view = api.handle("POST", tep.PATH, headers, body, Mock(), port=8780, host="127.0.0.1", actor="an@x")
        self.assertEqual((status, list(view["cards"][0]["files"])), (200, ["ban-thu"]))
        self.assertEqual(v7_api_guard.body_limit(tep.PATH), tep.MAX_BODY)
        self.assertGreaterEqual(v7_api_http.DISCARD_MAX_BYTES, tep.MAX_BODY)
        self.assertFalse(v7_role.allowed(f"{tep.PREFIX}{cid}/ban-thu", v7_role.USER, api.PAGES))
        self.assertFalse(v7_role.allowed(tep.PATH, v7_role.USER, api.PAGES))

    def test_http_get_serves_sandboxed_prototype_to_managers_only(self):
        cid = self.board.apply("an@x", {"op": "add", "title": "Màn Theo dõi việc"})["id"]
        self.board.put_file("an@x", {"id": cid, "slot": "ban-thu", "content_type": "text/html", "data_base64": b64(PAGE)})
        self.board.put_file("an@x", {"id": cid, "slot": "sau", "content_type": "image/png", "data_base64": b64(PNG)})
        authority = "demo.tail-example.ts.net:8443"

        class RoleHandler(api.Handler):
            behind_tailscale_serve = True
            serve_hosts = (authority,)
            allowed_logins = frozenset({"boss@example.test", "staff@example.test"})
            admin_logins = frozenset({"boss@example.test"})
            default_actor = None
            dev_actor_mode = False
        RoleHandler.runner, RoleHandler.localapi = Mock(), Mock()
        with api.ThreadingHTTPServer(("127.0.0.1", 0), RoleHandler) as server:
            RoleHandler.port = server.server_port
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()

            def get(login, path):
                conn = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)
                conn.request("GET", path, headers={"Host": authority, "Tailscale-User-Login": login})
                response = conn.getresponse()
                data = response.read()
                conn.close()
                return response.status, dict(response.getheaders()), data

            try:
                status, headers, data = get("boss@example.test", f"{tep.PREFIX}{cid}/ban-thu?v=1")
                self.assertEqual((status, data), (200, PAGE))
                self.assertEqual(headers["Content-Security-Policy"], tep.SANDBOX_CSP)
                status, headers, data = get("boss@example.test", f"{tep.PREFIX}{cid}/sau")
                self.assertEqual((status, headers["Content-Type"], data), (200, "image/png", PNG))
                self.assertEqual(get("boss@example.test", f"{tep.PREFIX}{cid}/truoc")[0], 404)
                status, _, data = get("staff@example.test", f"{tep.PREFIX}{cid}/ban-thu")
                self.assertEqual((status, json.loads(data)["error"]), (403, "ADMIN_ONLY"))
            finally:
                server.shutdown()
                worker.join(timeout=3)


if __name__ == "__main__":
    unittest.main()
