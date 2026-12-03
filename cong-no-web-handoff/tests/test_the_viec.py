"""THEO-DOI-01: công cụ gõ thẻ từ PC (tools/the_viec.py). Máy chủ giả, không gọi mạng."""

import base64
import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import the_viec  # noqa: E402

URL = "https://may.example.test:8443"
BOARD = {"cards": [{"id": "v3", "title": "Báo cáo tháng", "col": "dang", "prs": [{"n": 758, "state": "open"}], "done_at": None},
                   {"id": "v4", "title": "Đội xe đợt 3", "col": "dang", "prs": [], "done_at": None}]}


class Response(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


class Server:
    """Opener giả: ghi lại request, trả bảng (thêm `id` khi add)."""

    def __init__(self, fail=None):
        self.requests, self.fail = [], fail

    def __call__(self, request, timeout):
        body = json.loads(request.data) if request.data else None
        self.requests.append((request.get_method(), request.full_url, dict(request.header_items()), body))
        if self.fail:
            raise self.fail
        return Response(json.dumps({**BOARD, "id": "v4"} if body and body.get("op") == "add" else BOARD).encode())


def run(argv, server):
    return the_viec.run(the_viec.parser().parse_args(argv), opener=server)


@patch.dict("os.environ", {"WEBDEBIT_WEB_URL": URL + "/"})
class TheViecTest(unittest.TestCase):
    def test_add_posts_json_with_origin_of_the_web(self):
        server = Server()
        out = run(["them", "Đội xe đợt 3", "--cot", "dang", "--mang", "doi-xe", "--pr", "761", "--pr", "762"], server)
        method, url, headers, body = server.requests[0]
        self.assertEqual((method, url), ("POST", URL + "/api/v7/admin/viec"))
        self.assertEqual((headers["Origin"], headers["Content-type"]), (URL, "application/json"))
        self.assertEqual(body, {"op": "add", "title": "Đội xe đợt 3", "col": "dang", "lane": "doi-xe", "prs": [761, 762], "note": ""})
        self.assertEqual(out, "Đã thêm v4 vào Đang làm.")
        run(["them", "Bot Zalo"], server)
        self.assertNotIn("col", server.requests[-1][3], "không nói cột thì để máy chủ chọn theo PR")

    def test_pr_keeps_existing_numbers_and_move_edit(self):
        server = Server()
        self.assertIn("#758, #760", run(["pr", "v3", "760"], server))
        self.assertEqual(server.requests[0][0], "GET")
        self.assertNotIn("Origin", server.requests[0][2])
        self.assertEqual(server.requests[1][3], {"op": "edit", "id": "v3", "prs": [758, 760]})
        run(["chuyen", "v3", "quyet"], server)
        self.assertEqual(server.requests[-1][3], {"op": "move", "id": "v3", "col": "quyet"})
        run(["sua", "v3", "--ghi-chu", "Chờ sếp chọn"], server)
        self.assertEqual(server.requests[-1][3], {"op": "edit", "id": "v3", "note": "Chờ sếp chọn"})
        with self.assertRaises(the_viec.Fail):
            run(["sua", "v3"], server)
        with self.assertRaises(the_viec.Fail):
            run(["pr", "v99", "1"], server)
        self.assertIn("Đang làm (2)\n    v3  Báo cáo tháng  [#758:open]\n    v4  Đội xe đợt 3\n", run(["xem"], server))

    def test_pr_style_fields_and_files(self):
        """Mục 9: mô tả, chi tiết kỹ thuật (@file), trang trên web; ảnh Trước/Sau và bản thử gửi base64 tới đường tep."""
        server = Server()
        with tempfile.TemporaryDirectory() as folder:
            tech, shot, page = Path(folder, "kt.md"), Path(folder, "sau.PNG"), Path(folder, "ban-thu.html")
            tech.write_text("## Máy chủ\n- file cạnh theo-doi.json", encoding="utf-8")
            shot.write_bytes(b"\x89PNG\r\n\x1a\nxx")
            page.write_text("<!doctype html><p>Bản thử</p>", encoding="utf-8")
            run(["sua", "v3", "--mo-ta", "Mở việc thấy ảnh", "--ky-thuat", f"@{tech}", "--trang", "/theo-doi-viec.html"], server)
            self.assertEqual(server.requests[-1][3], {"op": "edit", "id": "v3", "summary": "Mở việc thấy ảnh",
                                                      "tech": "## Máy chủ\n- file cạnh theo-doi.json", "page": "/theo-doi-viec.html"})
            run(["sua", "v3", "--trang", "so-khach-v7-live.html"], server)   # không gạch đầu: công cụ tự thêm
            self.assertEqual(server.requests[-1][3], {"op": "edit", "id": "v3", "page": "/so-khach-v7-live.html"})
            with self.assertRaises(the_viec.Fail):   # Git Bash đã đổi /theo-doi-viec.html thành đường Windows
                run(["sua", "v3", "--trang", "C:/Program Files/Git/theo-doi-viec.html"], server)
            run(["them", "Việc mới", "--mo-ta", "Một dòng"], server)
            self.assertEqual(server.requests[-1][3]["summary"], "Một dòng")
            out = run(["tep", "v3", "--sau", str(shot), "--ban-thu", str(page), "--xoa", "truoc"], server)
            self.assertEqual(out, "v3: đưa lên ảnh sau, đưa lên bản bấm thử, xóa ảnh trước.")
            sent = server.requests[-3:]
            self.assertEqual({url for _, url, _, _ in sent}, {URL + "/api/v7/admin/viec/tep"})
            self.assertEqual(sent[0][3], {"id": "v3", "slot": "sau", "content_type": "image/png",
                                          "data_base64": base64.b64encode(b"\x89PNG\r\n\x1a\nxx").decode()})
            self.assertEqual((sent[1][3]["slot"], sent[1][3]["content_type"]), ("ban-thu", "text/html"))
            self.assertEqual(sent[2][3], {"id": "v3", "slot": "truoc", "content_type": "", "data_base64": ""})
            with self.assertRaises(the_viec.Fail):
                run(["tep", "v3", "--sau", str(tech)], server)   # .md không phải ảnh
            with self.assertRaises(the_viec.Fail):
                run(["tep", "v3"], server)
            with self.assertRaises(the_viec.Fail):
                run(["sua", "v3", "--ky-thuat", f"@{folder}/khong-co.md"], server)

    def test_errors_are_plain_sentences(self):
        refused = HTTPError(URL, 403, "Forbidden", {}, io.BytesIO(json.dumps({"error": "ADMIN_ONLY", "message": "Chỉ quản lý."}).encode()))
        self.addCleanup(refused.close)
        with self.assertRaises(the_viec.Fail) as caught:
            run(["xem"], Server(fail=refused))
        self.assertEqual(str(caught.exception), "Chỉ quản lý.")
        with self.assertRaises(the_viec.Fail) as caught:
            run(["xem"], Server(fail=URLError("down")))
        self.assertIn("Tailscale", str(caught.exception))
        with patch.dict("os.environ", {"WEBDEBIT_WEB_URL": ""}), redirect_stderr(io.StringIO()) as err:
            self.assertEqual(the_viec.main(["xem"]), 1)
        self.assertIn("WEBDEBIT_WEB_URL", err.getvalue())


if __name__ == "__main__":
    unittest.main()
