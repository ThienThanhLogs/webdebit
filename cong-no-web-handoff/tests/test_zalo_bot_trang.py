"""Trang Bot Zalo (ZALO-BOT-01, specs/bot-zalo-trang.md): tên người gửi và tên nhóm trong giao thức, hộp thư của bộ não, ba lệnh
của trang trên socket kênh web (tình trạng, xem cuộc, gửi) và API chỉ quản lý. Không cần Zalo, mạng hay socket thật."""

import asyncio
import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_bot_zalo  # noqa: E402
import v7_role  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402
from zalo_bot import brain, config, core, hop_thu, protocol, trang_zalo  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOW = dt.datetime(2026, 12, 11, 11, 0, tzinfo=VN).timestamp()
OWNER = config.User("1111", "chu@example.com", "admin")
GROUP = config.User("g:7777", "chu@example.com", "admin")


def line(**payload) -> bytes:
    return json.dumps({"v": 1, **payload}).encode()


def message_line(msg_id="m1", *, thread="1111", frm="1111", group=False, name="Chủ", text="còn nợ bao nhiêu", ts=None):
    payload = {"type": "message", "msg_id": msg_id, "thread_id": thread, "from_id": frm, "ts": int((NOW if ts is None else ts) * 1000),
               "kind": "text", "text": text}
    if group:
        payload["thread_type"] = "group"
        payload["quote"] = {"owner_id": "999", "msg_id": "b1"}   # trích lại tin bot gửi: không qua bộ lọc tin nhóm (11/12/2026)
    if name is not None:
        payload["from_name"] = name
    return line(**payload)


def service_with(folder: Path, clock):
    cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                        release_link=folder / "current")
    return brain.Service(cfg, {"1111": OWNER}, core.Memory(bot_msgs={"b1": int(NOW)}),
                         clock=clock, groups={"7777": GROUP})


class ProtocolNameTests(unittest.TestCase):
    def test_sender_name_is_optional_trimmed_and_cut(self):
        self.assertEqual(protocol.parse(message_line(name="  Chủ  ")).from_name, "Chủ")
        self.assertIsNone(protocol.parse(message_line(name=None)).from_name)
        self.assertIsNone(protocol.parse(message_line(name="   ")).from_name)
        self.assertEqual(len(protocol.parse(message_line(name="x" * 300)).from_name), protocol.MAX_NAME)

    def test_group_name_line_and_command(self):
        self.assertEqual(protocol.parse(line(type="group_name", thread_id="7777", name="Test")), protocol.GroupName("7777", "Test"))
        self.assertEqual(protocol.parse(line(type="group_name", thread_id="7777", name=None)), protocol.GroupName("7777", None))
        with self.assertRaises(protocol.ProtocolError):
            protocol.parse(line(type="group_name", thread_id="có dấu", name="x"))
        self.assertEqual(json.loads(protocol.group_name("7777")), {"v": 1, "type": "group_name", "thread_id": "7777"})


class InboxTests(unittest.TestCase):
    def setUp(self):
        self.store = hop_thu.Store(Path(self.enterContext(tempfile.TemporaryDirectory())) / hop_thu.DIR_NAME)
        self.now_ms = int(NOW * 1000)

    def test_keys_hide_zalo_ids(self):
        self.assertEqual((hop_thu.file_key(False, "1111"), hop_thu.file_key(True, "7777")), ("u-1111", "g-7777"))
        cid = hop_thu.chat_id("u-1111")
        self.assertRegex(cid, r"^[0-9a-f]{16}$")
        self.assertNotIn("1111", cid)
        with self.assertRaises(ValueError):
            hop_thu.file_key(False, "a/b")

    def test_append_read_last_and_ninety_days(self):
        old = self.now_ms - hop_thu.KEEP_MS - 1
        self.store.append("u-1111", hop_thu.row(old, "vao", "nguoi", "Chủ", "text", "cũ"), self.now_ms)
        self.store.append("u-1111", hop_thu.row(self.now_ms, "ra", "bot", None, "text", "mới"), self.now_ms)
        self.assertEqual([item["chu"] for item in self.store.read("u-1111", self.now_ms)], ["mới"])
        self.assertEqual(self.store.last_ms("u-1111", self.now_ms), self.now_ms)
        self.assertIsNone(self.store.last_ms("g-7777", self.now_ms))
        fresh = hop_thu.Store(self.store.folder)   # bộ não chạy lại: đọc giờ tin cuối từ file
        self.assertEqual(fresh.last_ms("u-1111", self.now_ms), self.now_ms)

    def test_long_text_is_cut_and_broken_lines_skipped(self):
        self.store.append("u-1111", hop_thu.row(self.now_ms, "vao", "nguoi", None, "text", "x" * 5000), self.now_ms)
        with (self.store.folder / "u-1111").open("a", encoding="utf-8") as handle:
            handle.write("{hỏng\n")
        rows = self.store.read("u-1111", self.now_ms)
        self.assertEqual((len(rows), len(rows[0]["chu"])), (1, hop_thu.MAX_TEXT))

    def test_file_is_trimmed_to_newest_rows(self):
        for index in range(hop_thu.TRIM_AT + 1):
            self.store.append("g-7777", hop_thu.row(self.now_ms + index, "vao", "nguoi", None, "text", str(index)), self.now_ms)
        rows = self.store.read("g-7777", self.now_ms + 10_000, limit=1000)
        self.assertEqual(len(rows), hop_thu.MAX_ROWS)
        self.assertEqual(rows[-1]["chu"], str(hop_thu.TRIM_AT))


class ServiceInboxTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.clock = [NOW]
        self.service = service_with(self.folder, lambda: self.clock[0])
        self.service.on_line(line(type="hello", kenh_version="0.5.0", own_id="999"))

    def rows(self, key):
        return self.service.inbox.read(key, int(self.clock[0] * 1000))

    def test_listed_chats_keep_question_name_and_bot_reply(self):
        out = self.service.on_line(message_line())
        self.assertEqual([json.loads(item)["type"] for item in out], ["send"])
        rows = self.rows("u-1111")
        self.assertEqual([(item["chieu"], item["tu"], item["ten"]) for item in rows], [("vao", "nguoi", "Chủ"), ("ra", "bot", None)])
        self.assertEqual(rows[0]["chu"], "còn nợ bao nhiêu")
        self.assertEqual(self.service.names["u-1111"], "Chủ")
        self.service.on_line(message_line("g1", thread="7777", frm="3333", group=True, name="Lan"))
        self.assertEqual([item["ten"] for item in self.rows("g-7777")], ["Lan", None])
        self.assertNotIn("g-7777", self.service.names)   # tên nhóm lấy từ Zalo, không lấy tên người nhắn

    def test_strangers_and_unlisted_groups_leave_nothing(self):
        self.service.on_line(message_line("s1", thread="5555", frm="5555", name="Lạ"))
        self.service.on_line(message_line("g9", thread="9999", frm="1111", group=True))
        self.assertFalse((self.folder / "state" / hop_thu.DIR_NAME / "u-5555").exists())
        self.assertFalse((self.folder / "state" / hop_thu.DIR_NAME / "g-9999").exists())
        self.assertNotIn("u-5555", self.service.names)

    def test_channel_online_asks_group_names_and_only_listed_names_are_kept(self):
        out = self.service.on_line(line(type="state", state="online"))
        self.assertEqual([json.loads(item) for item in out], [{"v": 1, "type": "group_name", "thread_id": "7777"},
                                                              {"v": 1, "type": "list_groups"}])   # kênh 0.4.0: mọi nhóm nick đang ở
        self.assertEqual(self.service.on_line(line(type="state", state="connecting")), [])
        self.service.on_line(line(type="group_name", thread_id="7777", name="Test"))
        self.service.on_line(line(type="group_name", thread_id="9999", name="Khách"))
        self.assertEqual(self.service.names, {"g-7777": "Test"})


class FakeWriter:
    """Kênh giả: lệnh `send` được báo `sent` ngay (hoặc báo lỗi), như kênh thật trả qua socket."""

    def __init__(self, service, ok=True, answer=True):
        self.service, self.ok, self.answer, self.lines = service, ok, answer, []

    def write(self, data):
        item = json.loads(data)
        self.lines.append(item)
        if item["type"] == "send" and self.answer:
            reply = line(type="sent", ref=item["ref"], ok=self.ok, code=None if self.ok else "zalo_error")
            asyncio.get_running_loop().call_soon(self.service.on_line, reply)

    async def drain(self):
        return None


class PageEventTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.clock = [NOW]
        self.service = service_with(self.folder, lambda: self.clock[0])
        self.service.kenh.set("online", None, NOW)
        self.channel = NS(service=self.service)
        self.group_chat = hop_thu.chat_id("g-7777")

    def run_event(self, event):
        return json.loads(asyncio.run(trang_zalo.handle(self.channel, event)))

    def test_parse_accepts_only_exact_shapes(self):
        self.assertEqual(trang_zalo.parse("zalo_tong_quan", {"v": 1, "type": "zalo_tong_quan", "login": "a@b.c"}, "a@b.c"),
                         trang_zalo.Overview("a@b.c"))
        sent = {"v": 1, "type": "zalo_gui", "login": "a@b.c", "id": self.group_chat, "chu": "  chào  "}
        self.assertEqual(trang_zalo.parse("zalo_gui", sent, "a@b.c"), trang_zalo.Send("a@b.c", self.group_chat, "chào"))
        for bad in ({**sent, "chu": " "}, {**sent, "chu": "x" * 2001}, {**sent, "id": "1111"}):
            with self.assertRaises(protocol.ProtocolError):
                trang_zalo.parse("zalo_gui", bad, "a@b.c")
        self.assertIsNone(trang_zalo.parse("zalo_gui", {**sent, "them": 1}, "a@b.c"))

    def test_overview_lists_only_listed_chats_with_names_and_today_counts(self):
        self.service.on_line(message_line())
        self.service.names["g-7777"] = "Test"
        reply = self.run_event(trang_zalo.Overview("chu@example.com"))
        self.assertTrue(reply["ok"])
        self.assertEqual([(row["loai"], row["ten"]) for row in reply["cuoc"]], [("rieng", "Chủ"), ("nhom", "Test")])
        self.assertEqual(reply["cuoc"][0]["tin_cuoi"], int(NOW * 1000))
        status = reply["tinh_trang"]
        self.assertEqual((status["kenh"]["trang_thai"], status["bat"], status["hom_nay"]["tin_toi"]), ("online", True, 1))
        self.assertEqual((status["hom_nay"]["tien_nano_usd"], status["hom_nay"]["tran_nano_usd"]), (0, 0))   # chưa có model
        self.assertNotIn("1111", json.dumps(reply["cuoc"]).replace(hop_thu.chat_id("u-1111"), ""))

    def test_unnamed_chat_shows_kind_and_last_digits(self):
        reply = self.run_event(trang_zalo.Overview("chu@example.com"))
        self.assertEqual(sorted(row["ten"] for row in reply["cuoc"]), ["Chat riêng …1111", "Nhóm …7777"])

    def test_send_goes_to_the_group_waits_for_the_channel_and_records_the_sender(self):
        async def scenario():
            self.service.writer = FakeWriter(self.service)
            return json.loads(await trang_zalo.handle(self.channel, trang_zalo.Send("chu@example.com", self.group_chat, "Họp 3 giờ")))

        reply = asyncio.run(scenario())
        self.assertTrue(reply["ok"])
        sent = [item for item in self.service.writer.lines if item["type"] == "send"]
        self.assertEqual([(item["thread_id"], item.get("thread_type"), item["text"]) for item in sent], [("7777", "group", "Họp 3 giờ")])
        self.assertEqual([(row["tu"], row["ten"], row["chu"]) for row in reply["cuoc"]["tin"]], [("web", "chu", "Họp 3 giờ")])
        self.assertEqual(self.service.waiting, {})

    def test_send_refusals(self):
        self.assertEqual(self.run_event(trang_zalo.Send("a@b.c", "0" * 16, "x"))["loi"], "khong_co")
        self.assertEqual(self.run_event(trang_zalo.Send("a@b.c", self.group_chat, "x"))["loi"], "kenh")   # chưa nối kênh

        async def failing(ok, answer):
            self.service.writer = FakeWriter(self.service, ok=ok, answer=answer)
            return json.loads(await trang_zalo.handle(self.channel, trang_zalo.Send("a@b.c", self.group_chat, "x")))

        self.assertEqual(asyncio.run(failing(False, True))["loi"], "zalo")
        with patch.object(trang_zalo, "SEND_WAIT", 0.05):
            self.assertEqual(asyncio.run(failing(True, False))["loi"], "zalo")   # kênh không báo
        for _ in range(4):
            asyncio.run(failing(True, True))
        self.assertEqual(asyncio.run(failing(True, True))["loi"], "nhip")       # 6 tin một phút mỗi cuộc
        # Hai tin không gửi được (Zalo lỗi, kênh im) vẫn tính nhịp nhưng không vào hộp thư; bốn tin gửi được thì có.
        self.assertEqual(len(self.service.inbox.read("g-7777", int(NOW * 1000))), 4)


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.sent = []
        self.reply = {}
        patcher = patch.object(v7_bot_zalo.v7_hoi, "HOI", NS(transport=self.transport))
        patcher.start()
        self.addCleanup(patcher.stop)
        self.chat = "ab" * 8

    def transport(self, payload, timeout):
        self.sent.append((payload, timeout))
        if isinstance(self.reply, Exception):
            raise self.reply
        return self.reply

    def status(self):
        return {"kenh": {"trang_thai": "online", "ma": None, "ban": "0.3.0", "tu_luc": 1, "tin_cuoi": None}, "bat": True,
                "hom_nay": {"tin_toi": 2, "tra_loi": 1, "khong_chac": 0, "loi": 0, "tien_nano_usd": 5, "tran_nano_usd": 10}}

    def test_channel_states_match_the_protocol(self):
        self.assertEqual(set(v7_bot_zalo.STATES), set(protocol.STATES))

    def test_admin_only(self):
        for path in (v7_bot_zalo.PATH, v7_bot_zalo.VIEW_PATH, v7_bot_zalo.SEND_PATH):
            self.assertTrue(v7_role.admin_api(path))
            self.assertFalse(v7_role.allowed(path, v7_role.USER, {}))
        self.assertFalse(v7_role.allowed("/bot-zalo.html", v7_role.USER, {"/bot-zalo.html": "bot-zalo.html"}))

    def test_overview_passes_the_login_and_checks_shape(self):
        self.reply = {"v": 1, "type": "zalo_tong_quan", "ok": True, "loi": None, "tinh_trang": self.status(),
                      "cuoc": [{"id": self.chat, "loai": "nhom", "ten": "Test", "tin_cuoi": 5}]}
        body = v7_bot_zalo.overview("chu@example.com")
        self.assertEqual(self.sent[0][0], {"v": 1, "type": "zalo_tong_quan", "login": "chu@example.com"})
        self.assertEqual(body["cuoc"][0]["ten"], "Test")
        self.reply["tinh_trang"]["kenh"]["trang_thai"] = "lạ"
        with self.assertRaises(ApiError) as caught:
            v7_bot_zalo.overview("chu@example.com")
        self.assertEqual(caught.exception.status, 503)
        self.reply = OSError("no socket")
        with self.assertRaises(ApiError):
            v7_bot_zalo.overview("chu@example.com")

    def test_view_drops_bad_messages_and_checks_the_id(self):
        good = {"luc": 1, "chieu": "vao", "tu": "nguoi", "ten": "Lan", "loai": "text", "chu": "hỏi"}
        self.reply = {"v": 1, "type": "zalo_cuoc", "ok": True, "loi": None,
                      "cuoc": {"id": self.chat, "loai": "nhom", "ten": "Test", "tin": [good, {**good, "tu": "khach"}]}}
        status, body = v7_bot_zalo.view(f"id={self.chat}", "chu@example.com")
        self.assertEqual((status, body["cuoc"]["tin"]), (200, [good]))
        for query in ("", "id=1111", f"id={self.chat}&id={self.chat}"):
            with self.assertRaises(ApiError):
                v7_bot_zalo.view(query, "chu@example.com")
        self.reply = {"v": 1, "type": "zalo_cuoc", "ok": False, "loi": "khong_co", "cuoc": None}
        with self.assertRaises(ApiError) as caught:
            v7_bot_zalo.view(f"id={self.chat}", "chu@example.com")
        self.assertEqual(caught.exception.code, "CUOC_KHONG_CO")

    def test_send_validates_body_and_maps_brain_refusals(self):
        for raw in (b"x", json.dumps({"id": self.chat}).encode(), json.dumps({"id": self.chat, "chu": " "}).encode(),
                    json.dumps({"id": self.chat, "chu": "x" * 2001}).encode(), json.dumps({"id": "1", "chu": "x"}).encode()):
            with self.assertRaises(ApiError) as caught:
                v7_bot_zalo.send(raw, "chu@example.com")
            self.assertEqual(caught.exception.status, 400)
        self.assertEqual(self.sent, [])
        expected = {"kenh": 409, "nhip": 429, "zalo": 502, "khong_co": 404, "la": 503}
        for code, status in expected.items():
            self.reply = {"v": 1, "type": "zalo_gui", "ok": False, "loi": code}
            with self.assertRaises(ApiError) as caught:
                v7_bot_zalo.send(json.dumps({"id": self.chat, "chu": "x"}).encode(), "chu@example.com")
            self.assertEqual(caught.exception.status, status)
        self.reply = {"v": 1, "type": "zalo_gui", "ok": True, "loi": None,
                      "cuoc": {"id": self.chat, "loai": "rieng", "ten": "Chủ", "tin": []}}
        status, body = v7_bot_zalo.send(json.dumps({"id": self.chat, "chu": "Họp"}).encode(), "chu@example.com")
        self.assertEqual((status, body["da_gui"]), (200, True))
        self.assertEqual(self.sent[-1], ({"v": 1, "type": "zalo_gui", "id": self.chat, "chu": "Họp", "login": "chu@example.com"},
                                         v7_bot_zalo.SEND_SECONDS))


if __name__ == "__main__":
    unittest.main()
