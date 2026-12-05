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


def pr(number, title="Việc", draft=False, body=None):
    return {"number": number, "title": title, "draft": draft, "body": body}


class BoardTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.net, self.merged, self.now = FakeGitHub(), {}, [1_796_263_200]   # 3/12/2026 09:00 giờ VN
        self.done, self.key, self.lanes = {}, None, {}

    def board(self):
        return td.Board(self.dir.name, opener=self.net, clock=lambda: self.now[0], merged=lambda: dict(self.merged),
                        done=lambda: dict(self.done), key=lambda: self.key, lanes=lambda: dict(self.lanes))

    def add(self, board, **body):
        return board.apply("an@x", {"op": "add", "title": "Báo cáo tháng: link sang trang Khách", **body})

    def card(self, view, cid):
        return next(c for c in view["cards"] if c["id"] == cid)

    def test_add_edit_move_delete_and_history(self):
        board = self.board()
        view = self.add(board, lane="quan-ly", note="  Cho sếp xem  ")   # mã mảng cũ vẫn nhận, đổi sang khu mới
        cid = view["id"]
        card = self.card(view, cid)
        self.assertEqual((card["col"], card["lane"], card["note"], card["prs"]), ("sap", "bao-cao", "Cho sếp xem", []))
        view = board.apply("sep@x", {"op": "edit", "id": cid, "title": "Báo cáo   tháng", "prs": [758, 758]}, namer=lambda who: who.upper())
        card = self.card(view, cid)
        self.assertEqual((card["title"], card["prs"]), ("Báo cáo tháng", [{"n": 758, "state": "unknown", "title": ""}]))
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
        self.assertEqual((card["col"], card["prs"]), ("dang", [{"n": 760, "state": "open", "title": "Theo dõi việc"}]))
        self.assertEqual(card["log"][-1][1:], ["Máy", "Chuyển sang Đang làm theo PR"])
        self.net.listing, self.merged = [], {760: "2026-12-03 15:42"}
        board.sync()
        card = self.card(board.view(), cid)
        self.assertEqual((card["col"], card["done_at"], card["prs"][0]["state"]), ("xong", "2026-12-03 15:42", "merged"))

    def test_started_is_first_time_card_enters_doing(self):
        # THEO-DOI-02: thời gian làm tính từ lần đầu việc vào Đang làm; thẻ cũ chưa lưu `started` lấy từ lịch sử
        board = self.board()
        cid = self.add(board)["id"]
        self.assertIsNone(self.card(board.view(), cid)["started"])
        self.now[0] += 600
        board.apply("an@x", {"op": "move", "id": cid, "col": "dang"})
        self.now[0] += 600
        board.apply("an@x", {"op": "move", "id": cid, "col": "dung"})
        board.apply("an@x", {"op": "move", "id": cid, "col": "dang"})
        self.assertEqual(self.card(board.view(), cid)["started"], 1_796_263_800)
        doing = self.add(board, col="dang")["id"]
        self.assertEqual(self.card(board.view(), doing)["started"], self.now[0])
        old = board.state["cards"][cid]
        del old["started"]
        self.assertEqual(self.card(board.view(), cid)["started"], 1_796_263_800)   # dòng "Chuyển sang Đang làm" đầu tiên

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
        self.assertEqual((card["col"], card["prs"]), ("dung", [{"n": 639, "state": "draft", "title": "SO-TIEN nháp"}]))

    def test_machine_adds_cards_for_prs_without_one(self):
        self.net.listing = [pr(764, "Nhật ký, Theo dõi việc: 403"), pr(763, "Nhật ký: X lên hao"), pr(758, "Báo cáo tháng: link (BAO-CAO-02)"),
                            pr(720, "Bump anthropic from 2.12.0 to 2.14.0"), pr(632, "Thu chi tự sinh", draft=True), pr(649)]
        self.done = {700: {"t": "Giá: bảng giá theo tuyến", "m": "2026-12-02 10:00"},
                     770: {"t": "Đội xe: chi phí dầu (sửa #765)", "m": "2026-12-03 08:10"}}
        board = self.board()
        self.add(board, prs=[649])
        board.sync()
        made = {c["prs"][0]["n"]: c for c in board.view()["cards"] if c["prs"] and c["prs"][0]["n"] != 649}
        # PR bot nâng thư viện, PR ghi nhật ký triển khai, PR đã có việc, PR merge trước ngày mở bảng: không thêm
        self.assertEqual(sorted(made), [632, 758, 764, 770])
        self.assertEqual({n: (c["col"], c["lane"], c["title"]) for n, c in made.items()}, {
            632: ("dung", "quan-tri", "Thu chi tự sinh"), 758: ("dang", "bao-cao", "Báo cáo tháng: link"),
            764: ("dang", "quan-tri", "Nhật ký, Theo dõi việc: 403"), 770: ("xong", "doi-xe", "Đội xe: chi phí dầu")})
        self.assertEqual(made[770]["done_at"], "2026-12-03 08:10")
        self.assertEqual(made[758]["log"][-1][1:], ["Máy", "Thêm vào Đang làm theo PR"])
        self.assertNotIn("open_prs", board.view())
        calls, count = self.net.calls, len(board.view()["cards"])
        board.sync()   # không đổi gì: GitHub trả 304, không thêm trùng
        self.assertEqual((self.net.calls, len(board.view()["cards"])), (calls + 1, count))
        self.assertIsNotNone(board.view()["checked_at"])

    def test_machine_card_gives_way_to_person_and_stays_deleted(self):
        self.net.listing = [pr(780, "Sổ khách: ô ghi chú"), pr(781, "Đội xe: dầu")]
        board = self.board()
        board.sync()
        self.assertEqual({c["title"] for c in board.view()["cards"]}, {"Sổ khách: ô ghi chú", "Đội xe: dầu"})
        # Claude thêm việc gắn PR 780: thẻ máy thêm cho 780 tự bỏ
        mine = self.add(board, title="Sổ khách gọn hơn", prs=[780])["id"]
        self.assertEqual([c["id"] for c in board.view()["cards"] if any(p["n"] == 780 for p in c["prs"])], [mine])
        # Gắn PR 781 vào một việc có sẵn bằng lệnh sửa: thẻ máy thêm cho 781 cũng bỏ
        other = self.add(board, title="Đội xe đợt 3")["id"]
        board.apply("an@x", {"op": "edit", "id": other, "prs": [781]})
        self.assertEqual(sorted(c["id"] for c in board.view()["cards"]), sorted([mine, other]))
        # Người xóa việc có PR: máy không thêm lại PR đó
        board.apply("an@x", {"op": "delete", "id": mine})
        board.sync()
        self.assertEqual([c["id"] for c in board.view()["cards"]], [other])

    def test_claude_rewrites_machine_titles_unless_person_renamed(self):
        """Lượt hỏi Claude viết tên và một dòng mô tả (mục 9); thẻ người đã đổi tên vẫn được hỏi mô tả nhưng giữ tên."""
        self.net.listing = [pr(790, "Sổ khách: ghi về log API câu báo chặn thao tác (GHI-CAU-BAO-01)",
                               body="Người nhập thấy câu báo | máy ghi lại\r\nđể biết vì sao bị chặn."), pr(791, "CI: chia test")]
        board = self.board()
        board.sync()   # chưa có key: giữ tên tạm, không hỏi Claude
        self.assertEqual(self.net.calls, 1)
        first, second = (c["id"] for c in board.view()["cards"])
        board.apply("sep@x", {"op": "edit", "id": second, "title": "Máy kiểm nhanh hơn"})
        asked = []

        def opener(request, timeout):
            if "anthropic" not in request.full_url:
                return self.net(request, timeout)
            body = json.loads(request.data)
            asked.append(body["messages"][0]["content"])
            schema = body["output_config"]["format"]["schema"]["properties"]["items"]["items"]["properties"]
            self.assertEqual(schema["id"]["enum"], [first, second])   # khuôn chỉ cho mã thẻ của lượt hỏi
            self.assertIn("mo_ta", schema)
            text = json.dumps({"items": [{"id": "v9", "mang": "gia", "ten": "bỏ qua", "mo_ta": "bỏ qua"},
                                         {"id": first, "mang": "bao-cao", "ten": "Sổ khách: báo rõ vì sao bị chặn",
                                          "mo_ta": "Bị chặn thì   thấy lý do."},
                                         {"id": second, "mang": "may", "ten": "Đổi tên", "mo_ta": "Kiểm máy xong sớm hơn."}]})
            return Response({"content": [{"type": "text", "text": text}]})

        board.opener, self.key = opener, "khoa-thu"
        board.sync()
        self.assertEqual(asked, [f"{first} | so-khach | Sổ khách: ghi về log API câu báo chặn thao tác | "
                                 "Người nhập thấy câu báo / máy ghi lại để biết vì sao bị chặn.\n"
                                 f"{second} | he-thong | CI: chia test | "])
        cards = {c["id"]: c for c in board.view()["cards"]}
        self.assertEqual((cards[first]["title"], cards[first]["lane"], cards[first]["summary"]),
                         ("Sổ khách: báo rõ vì sao bị chặn", "bao-cao", "Bị chặn thì thấy lý do."))
        self.assertEqual((cards[second]["title"], cards[second]["summary"]), ("Máy kiểm nhanh hơn", "Kiểm máy xong sớm hơn."))
        board.sync()   # đã có tên lời thường: không hỏi lại
        self.assertEqual(len(asked), 1)

    def test_claude_answer_keyed_wrong_keeps_temporary_title_until_next_try(self):
        """3/12/2026 trên hao: Claude trả khóa là mã quyết định thay vì mã thẻ; thẻ giữ tên tạm, 30 phút sau hỏi lại."""
        self.net.listing = [pr(790, "Debit note v4: dòng Adjustments riêng (DEBIT-NOTE-05)")]
        board = self.board()
        board.sync()
        card_id = board.view()["cards"][0]["id"]
        replies = [{"DEBIT-NOTE-05": ["gia", "Phiếu ghi nợ: tách dòng điều chỉnh"]},
                   {"items": [{"id": card_id, "mang": "gia", "ten": "Phiếu ghi nợ: tách dòng điều chỉnh"}]}]

        def opener(request, timeout):
            if "anthropic" not in request.full_url:
                return self.net(request, timeout)
            return Response({"content": [{"type": "text", "text": json.dumps(replies.pop(0))}]})

        board.opener, self.key = opener, "khoa-thu"
        board.sync()
        self.assertEqual(board.view()["cards"][0]["title"], "Debit note v4: dòng Adjustments riêng")
        self.now[0] += 1800
        board.sync()
        self.assertEqual(board.view()["cards"][0]["title"], "Phiếu ghi nợ: tách dòng điều chỉnh")
        self.assertEqual(replies, [])

    def test_add_without_lane_is_sorted_by_journal_rules(self):
        board = self.board()
        view = self.add(board, title="Đội xe: điều độ đợt 3")
        self.assertEqual(self.card(view, view["id"])["lane"], "doi-xe")

    def test_card_with_measured_pr_shows_khu_of_biggest_pr(self):
        """THEO-DOI-02 điểm 8: thẻ có PR đã đo hiện khu theo file của PR nhiều dòng code nhất, không theo khu chọn lúc thêm."""
        board = self.board()
        view = self.add(board, title="Sổ khách: phiếu thu", lane="so-khach", prs=[801, 802])
        self.assertEqual(self.card(view, view["id"])["lane"], "so-khach")
        self.lanes = {801: ("quan-tri", 40), 802: ("bao-cao", 300)}
        self.assertEqual(self.card(board.view(), view["id"])["lane"], "bao-cao")

    def test_broken_board_file_is_kept_aside_not_overwritten(self):
        # Mất điện lúc đang ghi: file cắt cụt, rỗng hoặc toàn byte 0. Trước đây bảng mở trống rồi lần lưu kế ghi đè luôn,
        # thẻ gõ tay (không có nguồn nào khác) mất hẳn. Giờ bản hỏng được dời sang tên khác để còn cứu.
        board = self.board()
        self.add(board)
        path = Path(self.dir.name) / td.FILE
        whole = path.read_bytes()
        for label, content in (("cắt cụt", whole[: len(whole) // 2]), ("rỗng", b""), ("byte 0", b"\x00" * 64), ("khác dạng", b"[]")):
            with self.subTest(label):
                self.now[0] += 1
                kept = path.with_name(f"theo-doi.hong-{self.now[0]}.json")
                path.write_bytes(content)
                with patch("sys.stderr", io.StringIO()) as journal:
                    again = self.board()
                self.assertEqual(again.state["cards"], {})
                self.assertEqual(kept.read_bytes(), content)
                self.assertIn(f"đã giữ lại thành {kept.name}", journal.getvalue())
                self.add(again)   # bảng trống lưu lại: bản hỏng vẫn còn nguyên
                self.assertEqual(kept.read_bytes(), content)
        path.unlink()
        before = sorted(item.name for item in Path(self.dir.name).iterdir())
        with patch("sys.stderr", io.StringIO()) as journal:
            self.assertEqual(self.board().state["cards"], {})   # chưa có file là chuyện thường: không giữ gì, không báo
        self.assertEqual((sorted(item.name for item in Path(self.dir.name).iterdir()), journal.getvalue()), (before, ""))

    def test_save_reaches_the_disk_before_the_rename(self):
        board = self.board()
        order = []
        with patch.object(td.os, "fsync", side_effect=lambda fd: order.append("fsync")), \
                patch.object(td.os, "replace", side_effect=lambda src, dst: order.append("replace")):
            self.add(board)
        self.assertEqual(order[:2], ["fsync", "replace"])

    def test_background_loop_survives_an_unexpected_error(self):
        # Lỗi kiểu lạ trong một nhịp: trước đây luồng nền chết, bảng việc không cập nhật tới khi API khởi động lại.
        class Stop(BaseException):
            """Dừng vòng lặp vô hạn của test ở chỗ chờ nhịp sau."""

        board = self.board()
        board.sync = Mock(side_effect=TypeError("x"))
        board.wake = Mock(wait=Mock(side_effect=Stop))
        with patch("sys.stderr", io.StringIO()) as journal, self.assertRaises(Stop):
            board.run_forever()
        self.assertEqual(board.state["error"], "Chưa kết nối được để cập nhật tiến độ, máy tự thử lại sau 5 phút")
        self.assertEqual(journal.getvalue(), "Theo dõi việc: lượt nền dừng vì lỗi TypeError\n")

    def test_github_errors_read_as_plain_sentences(self):
        reset = self.now[0] + 1800   # 09:30 giờ VN
        limited = HTTPError("u", 403, "rate", {"X-RateLimit-Reset": str(reset), "X-RateLimit-Remaining": "0"}, None)
        self.addCleanup(limited.close)
        board = td.Board(self.dir.name, opener=Mock(side_effect=limited), clock=lambda: self.now[0], merged=dict, done=dict,
                         key=lambda: None, lanes=dict)
        with self.assertRaises(HTTPError) as caught:
            board.sync()
        self.assertEqual(board._why(caught.exception), "Tạm chưa cập nhật được tiến độ, máy tự thử lại lúc 09:30")
        self.assertEqual(board.next_allowed, reset)
        board.sync()   # chưa tới giờ đặt lại lượt: không hỏi GitHub nữa
        self.assertEqual(board.opener.call_count, 1)
        broken = HTTPError("u", 502, "bad", {}, None)
        self.addCleanup(broken.close)
        self.assertEqual(board._why(broken), "Tạm chưa cập nhật được tiến độ (lỗi 502), máy tự thử lại sau 5 phút")
        self.assertEqual(board._why(TimeoutError()), "Chưa kết nối được để cập nhật tiến độ, máy tự thử lại sau 5 phút")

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
