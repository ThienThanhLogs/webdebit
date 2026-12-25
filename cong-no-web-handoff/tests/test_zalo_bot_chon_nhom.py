"""Trang Bot Zalo, tab Nhóm Zalo (ZALO-BOT-01 "Chọn nhóm trên trang", specs/bot-zalo-trang.md): dòng `groups` của kênh, danh
sách nhóm của bộ não, nhóm bật từ trang (file của bộ não, gõ đúng tên mới bật, nhóm cấu hình cố định) và API chỉ quản lý.
Không cần Zalo, mạng hay socket thật."""

import asyncio
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_bot_zalo  # noqa: E402
import v7_role  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402
from zalo_bot import brain, config, core, hop_thu, nhom_zalo, protocol  # noqa: E402

NOW = 1_796_000_000.0
FIXED = config.User("g:7777", "chu@example.com", "admin")


def line(**payload) -> bytes:
    return json.dumps({"v": 1, **payload}).encode()


def page(groups, *, ok=True, last=True) -> bytes:
    return line(type="groups", ok=ok, groups=groups, last=last)


def entry(thread_id, name, members=3):
    return {"thread_id": thread_id, "name": name, "members": members}


def make_service(folder: Path, clock):
    cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                        release_link=folder / "current")
    (folder / "state").mkdir(exist_ok=True)
    return brain.Service(cfg, {"1111": config.User("1111", "chu@example.com", "admin")}, core.Memory(),
                         clock=clock, groups={"7777": FIXED})


class ChannelWriter:
    """Kênh giả: lệnh `list_groups` được trả một lượt danh sách qua `on_line`, như kênh thật qua socket."""

    def __init__(self, service, pages):
        self.service, self.pages, self.lines = service, pages, []

    def write(self, data):
        item = json.loads(data)
        self.lines.append(item)
        if item["type"] == "list_groups":
            for raw in self.pages:
                asyncio.get_running_loop().call_soon(self.service.on_line, raw)

    async def drain(self):
        return None


class ProtocolTests(unittest.TestCase):
    def test_groups_page_and_command(self):
        got = protocol.parse(page([entry("8888", "  Đội xe  ", 12), entry("9999", None, None)], last=False))
        self.assertEqual(got, protocol.GroupPage(True, (protocol.GroupEntry("8888", "Đội xe", 12), protocol.GroupEntry("9999", None, None)), False))
        self.assertEqual(json.loads(protocol.list_groups()), {"v": 1, "type": "list_groups"})
        bad = (page([entry(str(i), "x") for i in range(protocol.GROUP_PAGE + 1)]), page([entry("../x", "x")]),
               page([entry("8888", "x", -1)]), page([entry("8888", "x", True)]), line(type="groups", ok=True, groups=[], last="có"),
               line(type="groups", ok="có", groups=[], last=True), page(["8888"]))
        for raw in bad:
            with self.assertRaises(protocol.ProtocolError):
                protocol.parse(raw)


class PicksTests(unittest.TestCase):
    def setUp(self):
        self.path = Path(self.enterContext(tempfile.TemporaryDirectory())) / nhom_zalo.FILE_NAME

    def test_missing_file_is_empty_and_set_persists_with_history(self):
        picks = nhom_zalo.Picks(self.path)
        self.assertEqual((picks.groups, picks.history, picks.broken), ({}, [], False))
        picks.set("8888", True, "chu@example.com", 1000)
        picks.set("8888", False, "ke@example.com", 2000)
        picks.set("9999", True, "chu@example.com", 3000)
        again = nhom_zalo.Picks(self.path)
        self.assertEqual(again.groups, {"9999": {"login": "chu@example.com", "luc": 3000}})
        self.assertEqual([(row["group_id"], row["bat"], row["login"]) for row in again.history],
                         [("8888", True, "chu@example.com"), ("8888", False, "ke@example.com"), ("9999", True, "chu@example.com")])
        if sys.platform != "win32":
            self.assertEqual(self.path.stat().st_mode & 0o777, 0o600)

    def test_broken_or_odd_file_enables_nothing(self):
        self.path.write_text("{hỏng", encoding="utf-8")
        self.assertEqual((nhom_zalo.Picks(self.path).groups, nhom_zalo.Picks(self.path).broken), ({}, True))
        self.path.write_text(json.dumps({"nhom": {"../x": {"login": "a@b.c", "luc": 1}, "8888": {"login": "không phải login", "luc": 1},
                                                  "9999": {"login": "a@b.c", "luc": 1}}}), encoding="utf-8")
        self.assertEqual(list(nhom_zalo.Picks(self.path).groups), ["9999"])

    def test_history_is_capped(self):
        picks = nhom_zalo.Picks(self.path)
        for i in range(nhom_zalo.HISTORY + 5):
            picks.set("8888", i % 2 == 0, "a@b.c", i)
        self.assertEqual(len(nhom_zalo.Picks(self.path).history), nhom_zalo.HISTORY)


class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.clock = [NOW]
        self.service = make_service(self.folder, lambda: self.clock[0])
        self.service.kenh.set("online", None, NOW)
        self.channel = NS(service=self.service)
        self.chat = {gid: hop_thu.chat_id(f"g-{gid}") for gid in ("7777", "8888", "9999")}

    def load_list(self):
        self.service.on_line(page([entry("7777", "Nội bộ"), entry("8888", "Đội xe")], last=False))
        self.service.on_line(page([entry("9999", "Kế toán", None)]))

    def run_event(self, event):
        return json.loads(asyncio.run(nhom_zalo.handle(self.channel, event)))

    def toggle(self, gid, on, typed=None, login="chu@example.com"):
        return self.run_event(nhom_zalo.Toggle(login, self.chat[gid], on, typed))

    def test_parse_accepts_only_exact_shapes(self):
        base = {"v": 1, "type": "zalo_nhom_doi", "login": "a@b.c", "id": self.chat["8888"]}
        self.assertEqual(nhom_zalo.parse("zalo_nhom", {"v": 1, "type": "zalo_nhom", "login": "a@b.c"}, "a@b.c"), nhom_zalo.ListGroups("a@b.c"))
        self.assertEqual(nhom_zalo.parse("zalo_nhom_doi", {**base, "bat": True, "ten": "Đội xe"}, "a@b.c"),
                         nhom_zalo.Toggle("a@b.c", self.chat["8888"], True, "Đội xe"))
        self.assertEqual(nhom_zalo.parse("zalo_nhom_doi", {**base, "bat": False}, "a@b.c"), nhom_zalo.Toggle("a@b.c", self.chat["8888"], False, None))
        for bad in ({**base, "bat": True}, {**base, "bat": False, "ten": "x"}, {**base, "bat": "có", "ten": "x"},
                    {**base, "bat": True, "ten": "x" * 201}, {**base, "id": "7777", "bat": False}):
            with self.assertRaises(protocol.ProtocolError):
                nhom_zalo.parse("zalo_nhom_doi", bad, "a@b.c")
        self.assertIsNone(nhom_zalo.parse("zalo_tong_quan", {"v": 1, "type": "zalo_tong_quan", "login": "a@b.c"}, "a@b.c"))

    def test_list_joins_pages_marks_fixed_and_names_listed_groups(self):
        self.load_list()
        reply = self.run_event(nhom_zalo.ListGroups("chu@example.com"))
        self.assertTrue(reply["ok"])
        rows = {row["ten"]: row for row in reply["nhom"]}
        self.assertEqual([row["ten"] for row in reply["nhom"]], ["Nội bộ", "Đội xe", "Kế toán"])   # bot bật lên đầu
        self.assertEqual((rows["Nội bộ"]["bat"], rows["Nội bộ"]["co_dinh"], rows["Đội xe"]["bat"]), (True, True, False))
        self.assertEqual((rows["Đội xe"]["thanh_vien"], rows["Kế toán"]["thanh_vien"]), (3, None))
        self.assertEqual(reply["lay_luc"], int(NOW * 1000))
        self.assertEqual(self.service.names, {"g-7777": "Nội bộ"})   # chỉ tên nhóm bot đang trả lời, cho tab Trò chuyện
        self.assertNotIn("8888", json.dumps(reply["nhom"]))          # trình duyệt chỉ thấy mã cuộc, không thấy mã Zalo

    def test_failed_page_keeps_the_old_list(self):
        self.load_list()
        self.service.on_line(page([entry("5555", "Mới")], last=False))
        self.service.on_line(page([], ok=False))
        self.assertEqual(sorted(self.service.listing.entries), ["7777", "8888", "9999"])

    def test_enable_needs_the_exact_name_then_answers_logs_and_keeps_history(self):
        self.load_list()
        self.assertEqual(self.toggle("8888", True, "đội xe")["loi"], "ten_sai")
        self.assertEqual(self.toggle("8888", True, "Đội  xe")["loi"], "ten_sai")
        self.assertNotIn("8888", self.service.brain.groups)
        with patch.object(self.service, "write_log") as log:
            reply = self.toggle("8888", True, " Đội xe ")
        self.assertTrue(reply["ok"])
        self.assertEqual(self.service.brain.groups["8888"], config.User("g:8888", "chu@example.com", "admin"))
        self.assertEqual(log.call_args.args[0], {"login": "chu@example.com", "outcome": "nhom_bat", "group_id": "8888"})   # không tên nhóm
        row = next(item for item in reply["nhom"] if item["ten"] == "Đội xe")
        self.assertEqual((row["bat"], row["bat_boi"], row["bat_luc"]), (True, "chu", int(NOW * 1000)))
        self.assertEqual([(item["ten"], item["bat"], item["ai"]) for item in reply["lich_su"]], [("Đội xe", True, "chu")])
        self.assertEqual(self.service.names["g-8888"], "Đội xe")
        # Tin trong nhóm vừa bật được bộ não nhận như nhóm trong danh sách, không bị bỏ như nhóm lạ.
        self.service.brain.enabled = False
        self.service.brain.own_id = "999"
        outcome = self.service.brain.on_message(protocol.Message("m1", "8888", "4444", int(NOW * 1000), "text", "@Bot hỏi", False, True,
                                                                 mentions=(protocol.Mention("999", 0, 4),)), NOW)
        self.assertEqual(outcome.counter, "disabled")
        # Lần chạy sau: nhóm bật từ trang vẫn bật (file của bộ não).
        again = make_service(self.folder, lambda: self.clock[0])
        self.assertIn("8888", again.brain.groups)

    def test_disable_and_refusals(self):
        self.load_list()
        self.toggle("8888", True, "Đội xe")
        self.assertTrue(self.toggle("8888", False)["ok"])
        self.assertNotIn("8888", self.service.brain.groups)
        self.assertEqual(self.toggle("7777", False)["loi"], "co_dinh")          # nhóm cấu hình: trang không tắt được
        self.assertEqual(self.run_event(nhom_zalo.Toggle("a@b.c", "0" * 16, False, None))["loi"], "khong_co")
        history = len(self.service.picks.history)
        self.assertTrue(self.toggle("8888", False)["ok"])                       # đã tắt: không ghi thêm lịch sử
        self.assertEqual(len(self.service.picks.history), history)
        with patch.object(self.service.picks, "set", side_effect=OSError("đầy")):
            self.assertEqual(self.toggle("9999", True, "Kế toán")["loi"], "ghi")
        self.assertNotIn("9999", self.service.brain.groups)

    def test_cannot_enable_a_group_without_a_list_or_a_name(self):
        self.assertEqual(self.toggle("7777", False)["loi"], "co_dinh")
        self.service.on_line(page([entry("8888", None)]))
        self.assertEqual(self.toggle("8888", True, "")["loi"], "khong_co")

    def test_group_the_nick_left_still_shows_while_enabled(self):
        self.load_list()
        self.toggle("8888", True, "Đội xe")
        self.clock[0] += nhom_zalo.FRESH_SECONDS + 1
        self.service.on_line(page([entry("7777", "Nội bộ")]))
        rows = {row["id"]: row for row in self.run_event(nhom_zalo.ListGroups("a@b.c"))["nhom"]}
        self.assertEqual((rows[self.chat["8888"]]["roi_nhom"], rows[self.chat["8888"]]["bat"], rows[self.chat["8888"]]["ten"]),
                         (True, True, "Đội xe"))
        self.assertTrue(self.toggle("8888", False)["ok"])                       # tắt được dù nick đã rời

    def test_stale_list_is_asked_again_and_waited_for(self):
        async def scenario():
            self.service.writer = ChannelWriter(self.service, [page([entry("8888", "Đội xe")])])
            return json.loads(await nhom_zalo.handle(self.channel, nhom_zalo.ListGroups("a@b.c")))

        reply = asyncio.run(scenario())
        self.assertEqual([item["type"] for item in self.service.writer.lines], ["list_groups"])
        self.assertIn("Đội xe", [row["ten"] for row in reply["nhom"]])
        asyncio.run(scenario())                                                 # còn mới: không hỏi Zalo lại
        self.assertEqual(len(self.service.writer.lines), 0)

    def test_channel_down_answers_from_memory_without_waiting(self):
        self.service.kenh.set("offline", None, NOW)
        with patch.object(nhom_zalo, "LIST_WAIT", 5):
            reply = self.run_event(nhom_zalo.ListGroups("a@b.c"))
        self.assertEqual((reply["lay_luc"], [row["ten"] for row in reply["nhom"]]), (None, ["Nhóm …7777"]))


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.sent = []
        self.reply = {}
        patcher = patch.object(v7_bot_zalo.v7_hoi, "HOI", NS(transport=self.transport))
        patcher.start()
        self.addCleanup(patcher.stop)
        self.chat = "ab" * 8
        self.row = {"id": self.chat, "ten": "Đội xe", "co_ten": True, "thanh_vien": 3, "bat": False, "co_dinh": False,
                    "roi_nhom": False, "bat_boi": None, "bat_luc": None}

    def transport(self, payload, timeout):
        self.sent.append((payload, timeout))
        return self.reply

    def answer(self, kind="zalo_nhom", **extra):
        self.reply = {"v": 1, "type": kind, "ok": True, "loi": None, "nhom": [self.row], "lay_luc": 5,
                      "lich_su": [{"luc": 4, "ai": "chu", "id": self.chat, "ten": "Đội xe", "bat": True}], **extra}

    def test_admin_only(self):
        self.assertTrue(v7_role.admin_api(v7_bot_zalo.GROUPS_PATH))
        self.assertFalse(v7_role.allowed(v7_bot_zalo.GROUPS_PATH, v7_role.USER, {}))

    def test_list_checks_shape(self):
        self.answer()
        body = v7_bot_zalo.groups("chu@example.com")
        self.assertEqual(self.sent[0], ({"v": 1, "type": "zalo_nhom", "login": "chu@example.com"}, v7_bot_zalo.GROUP_SECONDS))
        self.assertEqual((body["nhom"], body["lay_luc"], body["lich_su"][0]["ai"]), ([self.row], 5, "chu"))
        for broken in ({**self.row, "bat": "có"}, {**self.row, "id": "8888"}, {**self.row, "thanh_vien": -1}, {**self.row, "ten": ""}):
            self.reply["nhom"] = [broken]
            with self.assertRaises(ApiError) as caught:
                v7_bot_zalo.groups("chu@example.com")
            self.assertEqual(caught.exception.status, 503)

    def test_toggle_validates_body_and_maps_refusals(self):
        for raw in (b"x", json.dumps({"id": self.chat}).encode(), json.dumps({"id": self.chat, "bat": True}).encode(),
                    json.dumps({"id": self.chat, "bat": False, "ten": "x"}).encode(), json.dumps({"id": "1", "bat": False}).encode(),
                    json.dumps({"id": self.chat, "bat": True, "ten": " "}).encode(),
                    json.dumps({"id": self.chat, "bat": True, "ten": "x" * 201}).encode()):
            with self.assertRaises(ApiError) as caught:
                v7_bot_zalo.toggle(raw, "chu@example.com")
            self.assertEqual(caught.exception.status, 400)
        self.assertEqual(self.sent, [])
        expected = {"ten_sai": (409, "TEN_NHOM_SAI"), "co_dinh": (409, "NHOM_CO_DINH"), "khong_co": (404, "NHOM_KHONG_CO"),
                    "ghi": (500, "NHOM_GHI_LOI"), "la": (503, "BOT_ZALO_TAT")}
        for code, (status, name) in expected.items():
            self.reply = {"v": 1, "type": "zalo_nhom_doi", "ok": False, "loi": code}
            with self.assertRaises(ApiError) as caught:
                v7_bot_zalo.toggle(json.dumps({"id": self.chat, "bat": False}).encode(), "chu@example.com")
            self.assertEqual((caught.exception.status, caught.exception.code), (status, name))
        self.answer("zalo_nhom_doi")
        status, body = v7_bot_zalo.toggle(json.dumps({"id": self.chat, "bat": True, "ten": "Đội xe"}).encode(), "chu@example.com")
        self.assertEqual((status, body["nhom"]), (200, [self.row]))
        self.assertEqual(self.sent[-1][0], {"v": 1, "type": "zalo_nhom_doi", "id": self.chat, "bat": True, "ten": "Đội xe",
                                            "login": "chu@example.com"})


if __name__ == "__main__":
    unittest.main()
