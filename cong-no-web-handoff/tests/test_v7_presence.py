"""PRESENCE-01: who is online — RAM only, actor from server, SSE stream."""

import http.client
import json
import re
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_api_handle  # noqa: E402
import v7_api_routes  # noqa: E402
import v7_api_state  # noqa: E402
import v7_ledger_api as api  # noqa: E402
import v7_presence as presence  # noqa: E402

TAB_A, TAB_B, TAB_C = "tab-aaaaaaaa", "tab-bbbbbbbb", "tab-cccccccc"
BROWSER, OTHER_BROWSER = "a1" * 12, "b2" * 12


def body(tab, **fields):
    return json.dumps({"tab": tab, **fields}).encode()


def book(tab, customer=12, cell=None, pointer=None, page="so-khach"):
    return presence.parse(body(tab, page=page, customer_id=customer, month="2026-09", cell=cell, pointer=pointer))


CELL = {"row": "trip:4812", "col": "unit_price", "editing": True}
POINTER = {"row": "trip:4812", "col": "unit_price", "fx": 420, "fy": 600}


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


class ParseTest(unittest.TestCase):
    def test_accepts_full_report(self):
        report = book(TAB_A, cell=CELL, pointer=POINTER)
        self.assertEqual(report["cell"], CELL)
        self.assertEqual(report["pointer"], POINTER)
        self.assertEqual(presence.parse(body(TAB_A))["page"], None)
        self.assertEqual(presence.parse(body(TAB_A))["browser"], None)   # trình duyệt không chia luồng: như trước
        self.assertEqual(presence.parse(body(TAB_A, browser=BROWSER))["browser"], BROWSER)

    def test_pages_cover_html(self):
        # Trang khai data-presence mà API không nhận thì POST trả 400, thanh "đang xem" của trang đó lặng lẽ trống.
        declared = {m.group(1): page.name for page in sorted((ROOT / "preview").glob("*.html"))
                    for m in re.finditer(r'data-presence="([^"]+)"', page.read_text(encoding="utf-8"))}
        self.assertIn("khach", declared)
        self.assertEqual(sorted(set(declared) - set(presence.PAGES)), [])

    def test_rejects_bad_reports(self):
        bad = [
            b"[]", b"not json", body("short"), body(TAB_A, actor="someone@example.test"),
            body(TAB_A, page="admin"), body(TAB_A, customer_id=0), body(TAB_A, customer_id="12"),
            body(TAB_A, month="2026-13"), body(TAB_A, cell={"row": "trip:1", "col": "x"}),
            body(TAB_A, cell={**CELL, "editing": 1}), body(TAB_A, cell={**CELL, "row": "<script>"}),
            body(TAB_A, pointer={**POINTER, "fx": 0.5}), body(TAB_A, pointer={**POINTER, "fy": 1001}),
            body(TAB_A, pointer={**POINTER, "fx": True}),
            body(TAB_A, browser="short"), body(TAB_A, browser=12), body(TAB_A, browser="<script>alert(1)</script>"),
        ]
        for raw in bad:
            with self.subTest(raw=raw), self.assertRaises(presence.PresenceError):
                presence.parse(raw)
        with self.assertRaisesRegex(presence.PresenceError, "BODY_TOO_LARGE"):
            presence.parse(b" " * (presence.MAX_BODY + 1))


class PresenceTest(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.p = presence.Presence(clock=self.clock)

    def test_same_book_sees_cell_and_pointer_other_book_does_not(self):
        self.p.report("lan@example.test", book(TAB_A, cell=CELL, pointer=POINTER))
        self.p.report("minh@example.test", book(TAB_B))
        self.p.report("hoa@example.test", book(TAB_C, customer=99))
        same = self.p.view("minh@example.test", TAB_B)
        lan = next(person for person in same if person["name"] == "lan")
        self.assertEqual((lan["cell"], lan["pointer"], lan["customer_id"], lan["month"]), (CELL, POINTER, 12, "2026-09"))
        other = next(person for person in self.p.view("hoa@example.test", TAB_C) if person["name"] == "lan")
        self.assertEqual((other["cell"], other["pointer"], other["customer_id"]), (None, None, 12))
        self.p.report("hoa@example.test", book(TAB_C, page="dashboard", customer=None))
        self.assertEqual(next(person for person in self.p.view("hoa@example.test", TAB_C) if person["name"] == "lan")["cell"], None)

    def test_excludes_own_tab_and_hides_login(self):
        self.p.report("lan@example.test", book(TAB_A))
        self.p.report("lan@example.test", book(TAB_B))
        people = self.p.view("lan@example.test", TAB_A)
        self.assertEqual(len(people), 1)
        self.assertEqual(people[0]["name"], "lan")
        self.assertNotIn("example.test", json.dumps(people))
        self.assertEqual(people[0]["color"], next(iter(self.p.view("lan@example.test", TAB_B)))["color"])

    def test_views_give_each_tab_of_one_browser_its_own_list(self):
        # MOT-DUONG-01: một luồng cho cả trình duyệt mang danh sách riêng từng tab; chỉ tab cùng login, cùng trình duyệt.
        def tab_of(tab, browser, customer=12, cell=None):
            return presence.parse(body(tab, browser=browser, page="so-khach", customer_id=customer, month="2026-09", cell=cell))

        self.p.report("lan@example.test", tab_of(TAB_A, BROWSER))
        self.p.report("lan@example.test", tab_of(TAB_B, BROWSER, customer=99))
        self.p.report("lan@example.test", tab_of(TAB_C, OTHER_BROWSER))
        self.p.report("minh@example.test", tab_of("tab-dddddddd", BROWSER, cell=CELL))   # máy khác trùng mã: không lẫn
        views = self.p.views("lan@example.test", BROWSER)
        self.assertEqual(sorted(views), [TAB_A, TAB_B])
        for tab, people in views.items():
            self.assertEqual(people, self.p.view("lan@example.test", tab))
        minh_on_a = next(person for person in views[TAB_A] if person["name"] == "minh")
        minh_on_b = next(person for person in views[TAB_B] if person["name"] == "minh")
        self.assertEqual((minh_on_a["cell"], minh_on_b["cell"]), (CELL, None))   # ô chỉ cho tab cùng sổ
        self.assertEqual(self.p.views("lan@example.test", "c3" * 12), {})
        self.assertEqual(self.p.views("hoa@example.test", BROWSER), {})

    def test_pointer_and_entry_expire(self):
        self.p.report("lan@example.test", book(TAB_A, cell=CELL, pointer=POINTER))
        self.p.report("minh@example.test", book(TAB_B))
        self.clock.now += presence.POINTER_TTL + 0.1
        self.p.report("minh@example.test", book(TAB_B))
        lan = self.p.view("minh@example.test", TAB_B)[0]
        self.assertEqual((lan["cell"], lan["pointer"]), (CELL, None))
        self.clock.now += presence.TTL
        self.p.report("minh@example.test", book(TAB_B))
        self.assertEqual(self.p.view("minh@example.test", TAB_B), [])

    def test_still_mouse_keeps_pointer_between_heartbeats(self):
        # Chuột đứng yên, tab vẫn báo nhịp 10 giây: mũi tên không được tắt rồi hiện lại theo từng nhịp.
        self.p.report("minh@example.test", book(TAB_B))
        for _ in range(3):
            self.p.report("lan@example.test", book(TAB_A, pointer=POINTER))
            for _ in range(10):
                self.assertEqual(self.p.view("minh@example.test", TAB_B)[0]["pointer"], POINTER)
                self.clock.now += 1.0
            self.p.report("minh@example.test", book(TAB_B))

    def test_background_tab_stays_listed_when_browser_slows_its_timers(self):
        # Chrome cho tab ẩn lâu chạy hẹn giờ một lần mỗi phút: người đó không được biến mất rồi hiện lại.
        self.p.report("minh@example.test", book(TAB_B))
        for _ in range(3):
            self.p.report("lan@example.test", book(TAB_A))
            for _ in range(60):
                self.assertEqual(len(self.p.view("minh@example.test", TAB_B)), 1)
                self.clock.now += 1.0
                self.p.report("minh@example.test", book(TAB_B))

    def test_order_does_not_follow_latest_report(self):
        # Thứ tự đổi theo lần báo thì dãy vòng tròn vẽ lại liên tục và chú thích đang mở bị chớp.
        self.p.report("lan@example.test", book(TAB_A))
        self.p.report("hoa@example.test", book(TAB_C))
        self.p.report("minh@example.test", book(TAB_B))
        names = [person["name"] for person in self.p.view("minh@example.test", TAB_B)]
        for actor, tab in (("lan@example.test", TAB_A), ("hoa@example.test", TAB_C), ("lan@example.test", TAB_A)):
            self.clock.now += 1.0
            self.p.report(actor, book(tab))
            self.assertEqual([person["name"] for person in self.p.view("minh@example.test", TAB_B)], names)

    def test_leaving_removes_entry(self):
        self.p.report("lan@example.test", book(TAB_A))
        self.p.report("lan@example.test", presence.parse(body(TAB_A, page=None)))
        self.assertEqual(self.p.view("minh@example.test", TAB_B), [])

    def test_dev_actor_tabs_are_numbered(self):
        self.p.report("dev:local", book(TAB_A))
        self.p.report("dev:local", book(TAB_B))
        self.assertEqual(self.p.view("dev:local", TAB_A)[0]["name"], "Người dùng 2")
        self.assertEqual(self.p.view("dev:local", TAB_B)[0]["name"], "Người dùng 1")

    def test_short_names_from_file_reload_without_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "names.json"
            table = presence.NameTable(str(path))
            p = presence.Presence(clock=self.clock, names=table)
            p.report("Lan.Nguyen@example.test", book(TAB_A))
            self.assertEqual(p.view("minh@example.test", TAB_B)[0]["name"], "Lan.Nguyen")   # chưa có file: phần trước @
            path.write_text(json.dumps({"version": 1, "names": {"lan.nguyen@EXAMPLE.test": " Lan "}}), encoding="utf-8")
            self.assertEqual(p.view("minh@example.test", TAB_B)[0]["name"], "Lan")
            for bad in ({"version": 2, "names": {}}, {"version": 1, "names": {"lan.nguyen@example.test": "x" * 31}},
                        {"version": 1, "names": {"lan.nguyen@example.test": "Lan\nB"}}):
                path.write_text(json.dumps(bad), encoding="utf-8")
                self.assertEqual(p.view("minh@example.test", TAB_B)[0]["name"], "Lan.Nguyen")
            path.write_text("{hỏng", encoding="utf-8")
            self.assertEqual(p.view("minh@example.test", TAB_B)[0]["name"], "Lan.Nguyen")
            path.unlink()
            self.assertEqual(p.view("minh@example.test", TAB_B)[0]["name"], "Lan.Nguyen")

    def test_limits(self):
        with patch.object(presence, "MAX_TABS_PER_ACTOR", 2):
            self.p.report("lan@example.test", book(TAB_A))
            self.p.report("lan@example.test", book(TAB_B))
            self.p.report("lan@example.test", book(TAB_B))
            with self.assertRaisesRegex(presence.PresenceError, "TOO_MANY_TABS"):
                self.p.report("lan@example.test", book(TAB_C))
        with patch.object(presence, "MAX_STREAMS_PER_ACTOR", 1):
            self.assertTrue(self.p.open_stream("lan"))
            self.assertFalse(self.p.open_stream("lan"))
            self.assertTrue(self.p.open_stream("minh"))
            self.p.close_stream("lan")
            self.assertTrue(self.p.open_stream("lan"))
        # Chrome chỉ mở 6 kết nối HTTP/1.x tới một địa chỉ; trần mỗi người phải chừa chỗ cho yêu cầu thường (3/12/2026).
        self.assertLessEqual(presence.MAX_STREAMS_PER_ACTOR, 4)
        fresh = presence.Presence()
        self.assertEqual([fresh.open_stream("lan") for _ in range(5)], [True] * 4 + [False])


HEADERS = {"Host": "127.0.0.1:8780", "Origin": "http://127.0.0.1:8780", "Content-Type": "application/json"}


class BookChangeTest(unittest.TestCase):
    """SO-DOI-TUC-THI-01: tín hiệu sổ vừa đổi cho luồng SSE."""

    def test_changes_since_lists_books_and_null_when_unknown_or_too_far_behind(self):
        p = presence.Presence()
        start = p.change_mark()
        self.assertEqual(p.changes_since(start), (start, []))
        p.mark_changed(7, None, "x", 3, 7)
        seq, books = p.changes_since(start)
        self.assertEqual(books, [3, 7])
        self.assertEqual(p.changes_since(seq), (seq, []))
        p.mark_changed()   # lệnh không mang mã sổ
        self.assertEqual(p.changes_since(seq)[1], None)
        with patch.object(presence, "CHANGE_LOG", 2):
            small = presence.Presence()
            small.mark_changed(1, 2, 3)
            self.assertEqual(small.changes_since(0)[1], None)   # đã rơi khỏi sổ ghi: báo mọi sổ
            self.assertEqual(small.changes_since(1)[1], [2, 3])

    def test_write_marks_books_from_body_and_all_books_without_id(self):
        with patch.object(v7_api_state, "PRESENCE", presence.Presence()) as p, patch.object(v7_api_state.INBOX, "mark_dirty") as dirty:
            v7_api_handle.touch_inbox(json.dumps({"source_customer_id": 4, "target_customer_id": 9}).encode())
            dirty.assert_called_once_with(None, 4, 9)
            seq, books = p.changes_since(0)
            self.assertEqual(books, [4, 9])
            v7_api_handle.touch_inbox(b"not json")
            self.assertEqual(p.changes_since(seq)[1], None)
        self.assertEqual(v7_api_state.INBOX.on_written, v7_api_state.PRESENCE.mark_changed)   # máy dán chuyến cũng báo trang


class PresenceApiTest(unittest.TestCase):
    headers = HEADERS

    def call(self, method, path, raw=b"", actor="server@example.test", headers=None):
        return api.handle(method, path, headers or self.headers, raw, None, port=8780, host="127.0.0.1", actor=actor)

    def test_post_and_get_use_server_actor(self):
        with patch.object(v7_api_state, "PRESENCE", presence.Presence()):
            self.assertEqual(self.call("POST", "/api/v7/presence", body(TAB_A, page="so-khach", customer_id=1)),
                             (200, {"people": []}))
            status, value = self.call("GET", f"/api/v7/presence?tab={TAB_B}", actor="other@example.test")
            self.assertEqual(status, 200)
            self.assertEqual([person["name"] for person in value["people"]], ["server"])

    def test_rejects_bad_requests(self):
        with patch.object(v7_api_state, "PRESENCE", presence.Presence()):
            cases = [
                ("POST", "/api/v7/presence", body(TAB_A, actor="x"), None, 422),
                ("POST", "/api/v7/presence", b" " * 3000, None, 413),
                ("POST", "/api/v7/presence", body(TAB_A, page="so-khach"), {**self.headers, "Origin": "http://evil.test"}, 403),
                ("GET", "/api/v7/presence", b"", None, 422),
                ("GET", "/api/v7/presence?tab=short", b"", None, 422),
            ]
            for method, path, raw, headers, status in cases:
                with self.subTest(path=path, status=status), self.assertRaises(api.ApiError) as caught:
                    self.call(method, path, raw, headers=headers)
                self.assertEqual(caught.exception.status, status)

    def test_stream_query_takes_tab_and_optional_browser(self):
        self.assertEqual(v7_api_routes.presence_stream_query(f"tab={TAB_A}"), (TAB_A, None))
        self.assertEqual(v7_api_routes.presence_stream_query(f"tab={TAB_A}&browser={BROWSER}"), (TAB_A, BROWSER))
        for query in ("", f"browser={BROWSER}", f"tab={TAB_A}&browser=short", f"tab={TAB_A}&browser={BROWSER}&browser={BROWSER}",
                      f"tab={TAB_A}&browser={BROWSER}&x=1", f"tab={TAB_A}&tab={TAB_B}"):
            with self.subTest(query=query), self.assertRaises(api.ApiError) as caught:
                v7_api_routes.presence_stream_query(query)
            self.assertEqual(caught.exception.status, 422)


class PresenceStreamTest(unittest.TestCase):
    def test_stream_pushes_reports_from_other_tab(self):
        class TrialHandler(api.Handler):
            runner = None
            default_actor = "presence-test"
            dev_actor_mode = True

        with patch.object(v7_api_state, "PRESENCE", presence.Presence()), \
                api.ThreadingHTTPServer(("127.0.0.1", 0), TrialHandler) as server:
            TrialHandler.port = server.server_port
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            origin = f"http://127.0.0.1:{server.server_port}"
            try:
                stream = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=3)
                stream.request("GET", f"/api/v7/presence/stream?tab={TAB_A}")
                response = stream.getresponse()
                self.assertEqual(response.status, 200)
                self.assertEqual(response.getheader("Content-Type"), "text/event-stream; charset=utf-8")

                def next_event():
                    lines = []
                    while True:
                        line = response.fp.readline().decode().rstrip("\n")
                        if not line and lines:
                            return lines
                        if line:
                            lines.append(line)

                self.assertEqual(next_event(), ["event: presence", 'data: {"people":[]}'])
                started = time.monotonic()
                post = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=3)
                post.request("POST", "/api/v7/presence", body(TAB_B, page="so-khach", customer_id=5),
                             {"Origin": origin, "Content-Type": "application/json"})
                self.assertEqual(post.getresponse().status, 200)
                post.close()
                event = next_event()
                self.assertLess(time.monotonic() - started, 1.0)
                people = json.loads(event[1].removeprefix("data: "))["people"]
                self.assertEqual([(person["name"], person["customer_id"]) for person in people], [("Người dùng 1", 5)])
                started = time.monotonic()
                v7_api_state.PRESENCE.mark_changed(7)   # SO-DOI-TUC-THI-01: lệnh ghi sổ 7 tới trang ngay
                self.assertEqual(next_event(), ["event: books", 'data: {"customers":[7]}'])
                self.assertLess(time.monotonic() - started, 1.0)
                response.close()   # HTTP/1.0: http.client trao socket cho response, đóng cả hai mới thật đóng kết nối
                stream.close()
                # Tab đóng luồng (tab ẩn, đổi trang): máy chủ trả suất ngay, không đợi lần ping sau (15–30 giây).
                deadline = time.monotonic() + 3
                while v7_api_state.PRESENCE.streams and time.monotonic() < deadline:
                    time.sleep(0.05)
                self.assertEqual(v7_api_state.PRESENCE.streams, {})
                with patch.object(presence, "MAX_STREAMS", 0):
                    busy = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=3)
                    busy.request("GET", f"/api/v7/presence/stream?tab={TAB_C}")
                    reply = busy.getresponse()
                    self.assertEqual((reply.status, json.loads(reply.read())["error"]), (503, "PRESENCE_BUSY"))
                    busy.close()
            finally:
                server.shutdown()
                worker.join(timeout=3)

    def test_one_stream_carries_every_tab_of_the_browser(self):
        # MOT-DUONG-01: tab giữ luồng chung nhận danh sách riêng của từng tab cùng trình duyệt, kể cả tab mở sau.
        class TrialHandler(api.Handler):
            runner = None
            default_actor = "presence-test"
            dev_actor_mode = True

        with patch.object(v7_api_state, "PRESENCE", presence.Presence()), \
                api.ThreadingHTTPServer(("127.0.0.1", 0), TrialHandler) as server:
            TrialHandler.port = server.server_port
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            origin = f"http://127.0.0.1:{server.server_port}"

            def post(tab, **fields):
                connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=3)
                connection.request("POST", "/api/v7/presence", body(tab, browser=BROWSER, page="dashboard", **fields),
                                   {"Origin": origin, "Content-Type": "application/json"})
                self.assertEqual(connection.getresponse().status, 200)
                connection.close()

            try:
                post(TAB_A)
                post(TAB_B)
                stream = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=3)
                stream.request("GET", f"/api/v7/presence/stream?tab={TAB_A}&browser={BROWSER}")
                response = stream.getresponse()
                self.assertEqual(response.status, 200)

                def next_tabs():
                    while True:
                        line = response.fp.readline().decode().strip()
                        if line.startswith("data: ") and '"tabs"' in line:
                            return json.loads(line.removeprefix("data: "))["tabs"]

                tabs = next_tabs()
                self.assertEqual(sorted(tabs), [TAB_A, TAB_B])
                self.assertEqual([person["name"] for person in tabs[TAB_A]], ["Người dùng 2"])   # tab B, không có chính nó
                self.assertEqual([person["name"] for person in tabs[TAB_B]], ["Người dùng 1"])
                post(TAB_C)   # tab mở sau: luồng đang chạy mang luôn danh sách của nó, không phải nối lại
                self.assertEqual(sorted(next_tabs()), [TAB_A, TAB_B, TAB_C])
                self.assertEqual(v7_api_state.PRESENCE.streams, {"dev:presence-test": 1})
                response.close()
                stream.close()
            finally:
                server.shutdown()
                worker.join(timeout=3)


if __name__ == "__main__":
    unittest.main()
