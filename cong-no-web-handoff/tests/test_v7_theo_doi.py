"""THEO-DOI-01: bảng việc cho sếp — thêm/sửa/kéo/xóa, thẻ chạy theo PR, route chỉ quản lý. Dữ liệu giả, không gọi mạng."""

import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_api_tables as tables  # noqa: E402
import v7_ledger_api as api  # noqa: E402
import v7_role  # noqa: E402
import v7_theo_doi as td  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402


class Response(io.BytesIO):
    def __init__(self, body, etag='"v1"'):
        super().__init__(json.dumps(body).encode())
        self.status, self.headers = 200, {"ETag": etag}

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


class FakeGitHub:
    """GET /pulls?state=open giả: trả `listing`, ETag đổi mỗi khi listing đổi; If-None-Match trùng thì 304."""

    def __init__(self):
        self.listing, self.calls = [], 0

    def __call__(self, request, timeout):
        self.calls += 1
        etag = f'"{len(json.dumps(self.listing))}-{json.dumps(self.listing).__hash__()}"'
        if request.headers.get("If-none-match") == etag:
            raise HTTPError(request.full_url, 304, "Not Modified", {}, None)
        return Response(self.listing, etag)


def pr(number, title="Việc", draft=False):
    return {"number": number, "title": title, "draft": draft}


class BoardTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.net, self.merged, self.now = FakeGitHub(), {}, [1_796_263_200]   # 3/12/2026 09:00 giờ VN

    def board(self):
        return td.Board(self.dir.name, opener=self.net, clock=lambda: self.now[0], merged=lambda: dict(self.merged))

    def add(self, board, **body):
        return board.apply("an@x", {"op": "add", "title": "Báo cáo tháng: link sang trang Khách", **body})

    def card(self, view, cid):
        return next(c for c in view["cards"] if c["id"] == cid)

    def test_add_edit_move_delete_and_history(self):
        board = self.board()
        view = self.add(board, lane="quan-ly", note="  Cho sếp xem  ")
        cid = view["id"]
        card = self.card(view, cid)
        self.assertEqual((card["col"], card["lane"], card["note"], card["prs"]), ("sap", "quan-ly", "Cho sếp xem", []))
        view = board.apply("sep@x", {"op": "edit", "id": cid, "title": "Báo cáo   tháng", "prs": [758, 758]}, namer=lambda who: who.upper())
        card = self.card(view, cid)
        self.assertEqual((card["title"], card["prs"]), ("Báo cáo tháng", [{"n": 758, "state": "unknown"}]))
        view = board.apply("sep@x", {"op": "move", "id": cid, "col": "xong"})
        self.assertEqual(self.card(view, cid)["done_at"], "2026-12-03 09:00")
        view = board.apply("sep@x", {"op": "move", "id": cid, "col": "dang"})
        card = self.card(view, cid)
        self.assertIsNone(card["done_at"])
        self.assertEqual([entry[2] for entry in card["log"]], ["Thêm vào Sắp làm", "Sửa tên, PR", "Chuyển sang Đã lên web", "Chuyển sang Đang làm"])
        self.assertEqual(card["log"][0][1], "an@x")
        reopened = self.board().view()   # đọc lại từ file
        self.assertEqual(self.card(reopened, cid)["col"], "dang")
        view = board.apply("an@x", {"op": "delete", "id": cid})
        self.assertEqual(view["cards"], [])
        with self.assertRaises(ApiError) as missing:
            board.apply("an@x", {"op": "move", "id": cid, "col": "sap"})
        self.assertEqual(missing.exception.status, 404)

    def test_rejects_bad_input(self):
        board = self.board()
        for body in ({"op": "add", "title": "  "}, {"op": "add", "title": "x" * 161}, {"op": "add", "title": "x", "col": "khac"},
                     {"op": "add", "title": "x", "lane": "tien"}, {"op": "add", "title": "x", "prs": ["758"]},
                     {"op": "add", "title": "x", "prs": [True]}, {"op": "add", "title": "x", "prs": list(range(1, 12))},
                     {"op": "add", "title": "x", "note": "y" * 2001}, {"op": "xoa"}, ["add"]):
            with self.subTest(body=body), self.assertRaises(ApiError) as caught:
                board.apply("an@x", body)
            self.assertEqual(caught.exception.status, 422)
        self.assertEqual(board.view()["cards"], [])

    def test_card_follows_pr_open_then_merged(self):
        board = self.board()
        cid = self.add(board, prs=[760])["id"]
        self.net.listing = [pr(760, "Theo dõi việc")]
        board.sync()
        card = self.card(board.view(), cid)
        self.assertEqual((card["col"], card["prs"]), ("dang", [{"n": 760, "state": "open"}]))
        self.assertEqual(card["log"][-1][1:], ["Máy", "Chuyển sang Đang làm theo PR"])
        self.net.listing, self.merged = [], {760: "2026-12-03 15:42"}
        board.sync()
        card = self.card(board.view(), cid)
        self.assertEqual((card["col"], card["done_at"], card["prs"][0]["state"]), ("xong", "2026-12-03 15:42", "merged"))

    def test_manual_drag_is_not_pulled_back_until_pr_changes(self):
        board = self.board()
        cid = self.add(board, prs=[761])["id"]
        self.net.listing = [pr(761)]
        board.sync()
        board.apply("sep@x", {"op": "move", "id": cid, "col": "quyet"})
        self.net.listing = [pr(761), pr(9)]   # danh sách đổi nhưng PR của thẻ vẫn mở
        board.sync()
        self.assertEqual(self.card(board.view(), cid)["col"], "quyet")
        self.net.listing, self.merged = [pr(9)], {761: "2026-12-04 10:00"}
        board.sync()
        self.assertEqual(self.card(board.view(), cid)["col"], "xong")

    def test_linking_pr_without_choosing_column_follows_pr_at_once(self):
        self.net.listing = [pr(762)]
        board = self.board()
        board.sync()
        cid = self.add(board)["id"]   # chưa có PR: Sắp làm
        view = board.apply("an@x", {"op": "edit", "id": cid, "prs": [762]})
        card = self.card(view, cid)
        self.assertEqual((card["col"], card["log"][-1][1:]), ("dang", ["Máy", "Chuyển sang Đang làm theo PR"]))
        # Thêm thẻ không nói cột: có PR đang mở thì vào Đang làm luôn
        self.assertEqual(self.card(view := self.add(board, prs=[762]), view["id"])["col"], "dang")
        # Gắn PR nhưng chọn cột khác trong cùng lần sửa: theo người
        other = self.add(board)["id"]
        view = board.apply("an@x", {"op": "edit", "id": other, "prs": [762], "col": "quyet"})
        self.assertEqual(self.card(view, other)["col"], "quyet")
        board.sync()
        self.assertEqual(self.card(board.view(), other)["col"], "quyet", "PR chưa đổi thì không kéo ngược")
        # Gắn PR đã merge: sang Đã lên web với ngày merge
        self.merged = {700: "2026-11-30 16:05"}
        done = self.add(board)["id"]
        card = self.card(board.apply("an@x", {"op": "edit", "id": done, "prs": [700]}), done)
        self.assertEqual((card["col"], card["done_at"]), ("xong", "2026-11-30 16:05"))

    def test_new_card_with_open_draft_stays_where_put(self):
        self.net.listing = [pr(639, "SO-TIEN nháp", draft=True)]
        board = self.board()
        board.sync()
        cid = self.add(board, col="dung", prs=[639])["id"]
        board.sync()
        card = self.card(board.view(), cid)
        self.assertEqual((card["col"], card["prs"]), ("dung", [{"n": 639, "state": "draft"}]))

    def test_unlinked_open_prs_listed_without_bot_bumps(self):
        self.net.listing = [pr(764, "Nhật ký, Theo dõi việc: 403"), pr(763, "Nhật ký: X lên hao"), pr(758, "Báo cáo tháng"),
                            pr(720, "Bump anthropic from 2.12.0 to 2.14.0"), pr(632, "Thu chi tự sinh", draft=True), pr(649)]
        board = self.board()
        board.sync()
        self.add(board, prs=[649])
        self.assertEqual(board.view()["open_prs"], [{"n": 764, "t": "Nhật ký, Theo dõi việc: 403", "draft": False},
                                                    {"n": 758, "t": "Báo cáo tháng", "draft": False}, {"n": 632, "t": "Thu chi tự sinh", "draft": True}])
        calls = self.net.calls
        board.sync()   # không đổi gì: GitHub trả 304
        self.assertEqual((self.net.calls, len(board.view()["open_prs"])), (calls + 1, 3))
        self.assertIsNotNone(board.view()["checked_at"])

    def test_github_errors_read_as_plain_sentences(self):
        reset = self.now[0] + 1800   # 09:30 giờ VN
        limited = HTTPError("u", 403, "rate", {"X-RateLimit-Reset": str(reset), "X-RateLimit-Remaining": "0"}, None)
        self.addCleanup(limited.close)
        board = td.Board(self.dir.name, opener=Mock(side_effect=limited), clock=lambda: self.now[0], merged=dict)
        with self.assertRaises(HTTPError) as caught:
            board.sync()
        self.assertEqual(board._why(caught.exception), "GitHub tạm hết lượt hỏi, máy tự hỏi lại sau 09:30")
        self.assertEqual(board.next_allowed, reset)
        board.sync()   # chưa tới giờ đặt lại lượt: không hỏi GitHub nữa
        self.assertEqual(board.opener.call_count, 1)
        broken = HTTPError("u", 502, "bad", {}, None)
        self.addCleanup(broken.close)
        self.assertEqual(board._why(broken), "GitHub trả lỗi 502, máy tự hỏi lại sau 5 phút")
        self.assertEqual(board._why(TimeoutError()), "Chưa tới được GitHub, máy tự hỏi lại sau 5 phút")

    def test_route_get_post_and_admin_only(self):
        board = self.board()
        args = {"port": 8780, "host": "127.0.0.1", "actor": "an@x"}
        headers = {"Host": "127.0.0.1:8780", "Origin": "http://127.0.0.1:8780", "Content-Type": "application/json"}
        runner = Mock()
        with patch.object(td, "board", return_value=board):
            status, body = api.handle("POST", "/api/v7/admin/viec", headers, json.dumps({"op": "add", "title": "Màn Theo dõi việc"}).encode(), runner, **args)
            self.assertEqual((status, body["cards"][0]["title"]), (200, "Màn Theo dõi việc"))
            status, body = api.handle("GET", "/api/v7/admin/viec", {"Host": "127.0.0.1:8780"}, b"", runner, **args)
            self.assertEqual((status, len(body["cards"])), (200, 1))
            with self.assertRaises(ApiError):
                api.handle("GET", "/api/v7/admin/viec?x=1", {"Host": "127.0.0.1:8780"}, b"", runner, **args)
            with self.assertRaises(ApiError):
                api.handle("POST", "/api/v7/admin/viec", headers, b"{khong phai json", runner, **args)
        runner.run.assert_not_called()
        self.assertFalse(v7_role.allowed("/api/v7/admin/viec", v7_role.USER, tables.PAGES))
        self.assertFalse(v7_role.allowed("/theo-doi-viec.html", v7_role.USER, tables.PAGES))
        self.assertTrue(v7_role.allowed("/theo-doi-viec.html", v7_role.ADMIN, tables.PAGES))
        self.assertEqual(api.ASSETS["/theo-doi-viec.html"][0], "theo-doi-viec.html")
        self.assertEqual(api.ASSETS["/theo-doi-viec-ui.js"][0], "theo-doi-viec-ui.js")


if __name__ == "__main__":
    unittest.main()
