"""Nối WeChat từ web (WECHAT-BOT-01 mục 8, specs/noi-wechat.md): dòng của kênh, lượt quét QR, ai được dùng, gỡ. Không cần mạng hay
socket thật."""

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
from zalo_bot import brain, config, core, hop_thu, noi_wechat, protocol, web  # noqa: E402

NOW = 1_796_000_000.0
BOSS, AN, BINH = "chu@example.com", "an@example.com", "binh@example.com"
FIXED, WX_AN, WX_AN2, WX_BINH = "o1:im.wechat", "o2:im.wechat", "o3:im.wechat", "o4:im.wechat"


def line(**payload) -> bytes:
    return json.dumps({"v": 1, **payload}).encode()


class Writer:
    def __init__(self):
        self.lines = []

    def write(self, data):
        self.lines.append(json.loads(data))

    async def drain(self):
        return None

    def take(self):
        lines, self.lines = self.lines, []
        return [item for item in lines if item["type"] != "list_groups"]   # bộ não hỏi danh sách nhóm khi kênh online, không thuộc phần này


class ProtocolTests(unittest.TestCase):
    def test_lines_from_the_channel(self):
        self.assertTrue(protocol.parse(line(type="hello", kenh_version="0.4.0", own_id=None, gui_anh=True, noi=True)).noi)
        self.assertFalse(protocol.parse(line(type="hello", kenh_version="0.3.0", own_id=None, gui_anh=True)).noi)
        self.assertEqual(protocol.parse(line(type="qr", ref="n1", link="https://x.example/q?a=1&b=2")),
                         protocol.Qr("n1", "https://x.example/q?a=1&b=2"))
        self.assertEqual(protocol.parse(line(type="qr_scanned", ref="n1")), protocol.QrScanned("n1"))
        self.assertEqual(protocol.parse(line(type="login_done", ref="n1", ok=True, code=None, owner=WX_AN)),
                         protocol.LoginDone("n1", True, None, WX_AN))
        self.assertEqual(protocol.parse(line(type="login_done", ref="n1", ok=False, code="qr_expired")),
                         protocol.LoginDone("n1", False, "qr_expired", None))
        self.assertEqual(protocol.parse(line(type="accounts", accounts=[{"owner": WX_AN, "state": "online", "code": None}])),
                         protocol.Accounts((protocol.Account(WX_AN, "online", None),)))

    def test_odd_lines_are_refused(self):
        row = {"owner": WX_AN, "state": "online", "code": None}
        for raw in (line(type="qr", ref="n1", link="có dấu"), line(type="qr", ref="n1", link="a b"), line(type="qr", ref="n1", link="x" * 401),
                    line(type="qr", ref="../x", link="x"), line(type="login_done", ref="n1", ok=True, code=None),
                    line(type="login_done", ref="n1", ok="có", owner=WX_AN), line(type="accounts", accounts={}),
                    line(type="accounts", accounts=[{**row, "state": "lạ"}]), line(type="accounts", accounts=[{**row, "owner": "a@b"}]),
                    line(type="accounts", accounts=[row] * (protocol.MAX_ACCOUNTS + 1))):
            with self.assertRaises(protocol.ProtocolError):
                protocol.parse(raw)

    def test_commands(self):
        self.assertEqual([json.loads(raw) for raw in (protocol.login("n1"), protocol.login_cancel("n1"), protocol.logout(WX_AN))],
                         [{"v": 1, "type": "login", "ref": "n1"}, {"v": 1, "type": "login_cancel", "ref": "n1"},
                          {"v": 1, "type": "logout", "owner": WX_AN}])
        with self.assertRaises(ValueError):
            protocol.logout("a@b")

    def test_web_lines_need_exact_keys(self):
        self.assertEqual(web.parse(line(type="noi_bat_dau", login=AN)), noi_wechat.Mine(AN, "bat_dau"))
        self.assertEqual(web.parse(line(type="noi_ds", login=BOSS)), noi_wechat.Everyone(BOSS))
        self.assertEqual(web.parse(line(type="noi_quyen", login=BOSS, ai=AN, bat=True)), noi_wechat.Allow(BOSS, AN, True))
        for bad in (line(type="noi_xem", login=AN, ai=BINH), line(type="noi_quyen", login=BOSS, ai="không phải login", bat=True),
                    line(type="noi_quyen", login=BOSS, ai=AN, bat="có"), line(type="noi_quyen", login=BOSS, ai=AN)):
            with self.assertRaises(protocol.ProtocolError):
                web.parse(bad)


class NoiTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.clock = [NOW]
        self.service = self.make()
        self.connect()

    def make(self, users=None):
        (self.folder / "state").mkdir(exist_ok=True)
        cfg = config.Config(enabled=True, users_file=self.folder / "u.json", socket=self.folder / "s.sock", state_dir=self.folder / "state",
                            release_link=self.folder / "current")
        return brain.Service(cfg, users or {FIXED: config.User(FIXED, BOSS, "admin")}, core.Memory(), clock=lambda: self.clock[0])

    def connect(self, noi=True, accounts=()):
        self.writer = self.service.writer = Writer()
        self.channel_says(type="hello", kenh_version="0.4.0" if noi else "0.3.0", own_id=None, gui_anh=True, **({"noi": True} if noi else {}))
        self.channel_says(type="state", state="online", code=None)
        self.channel_says(type="accounts", accounts=[{"owner": owner, "state": "online", "code": None} for owner in accounts])

    def channel_says(self, **payload):
        asyncio.run(self.service.send(self.service.on_line(line(**payload)), record=False))

    def web(self, event):
        return json.loads(asyncio.run(noi_wechat.handle(NS(service=self.service), event)))

    def me(self, login, act="xem"):
        return self.web(noi_wechat.Mine(login, act))

    def allow(self, who, on=True, by=BOSS):
        return self.web(noi_wechat.Allow(by, who, on))

    def scan(self, login, owner, ok=True, code=None):
        """Bấm Nối rồi quét xong bằng WeChat `owner`; trả lời trang thấy ngay sau đó."""
        self.me(login, "bat_dau")
        ref = next(item["ref"] for item in self.writer.take() if item["type"] == "login")
        self.channel_says(type="qr", ref=ref, link="https://x.example/1")
        self.channel_says(type="login_done", ref=ref, ok=ok, code=code, **({"owner": owner} if ok else {}))
        return self.me(login)["toi"]

    def asks(self, owner, msg_id="m1"):
        """Người cầm WeChat này nhắn bot: có được nhận là người trong danh sách không."""
        with patch.object(self.service.brain, "enabled", False):
            return self.service.brain.on_message(protocol.Message(msg_id, owner, owner, int(NOW * 1000), "text", "hỏi", False, False), NOW).counter

    def test_whole_way_from_permission_to_first_question(self):
        self.assertEqual(self.me(AN)["toi"], {"duoc": False, "kenh": True, "noi": None, "phien": None})
        self.assertEqual(self.me(AN, "bat_dau")["loi"], "chua_duoc")
        self.assertEqual(self.writer.take(), [])
        self.allow(AN)
        self.assertEqual(self.me(AN, "bat_dau")["toi"]["phien"], {"tt": "cho_ma", "ma": None, "loi": None})
        ref = self.writer.take()[0]["ref"]
        self.me(AN, "bat_dau")                                  # bấm hai lần, hai tab: vẫn một lượt
        self.assertEqual(self.writer.take(), [])
        self.channel_says(type="qr", ref=ref, link="https://x.example/1")
        self.assertEqual(self.me(AN)["toi"]["phien"], {"tt": "cho_quet", "ma": "https://x.example/1", "loi": None})
        self.assertIsNone(self.me(BINH)["toi"]["phien"])        # mã chỉ trả cho người đã xin
        self.channel_says(type="qr_scanned", ref=ref)
        self.assertEqual(self.me(AN)["toi"]["phien"], {"tt": "da_quet", "ma": None, "loi": None})
        self.assertEqual(self.asks(WX_AN), "stranger")
        with patch.object(self.service, "write_log") as log:
            self.channel_says(type="login_done", ref=ref, ok=True, code=None, owner=WX_AN)
        self.assertEqual(log.call_args.args[0], {"login": AN, "outcome": "noi_xong"})       # nhật ký không có mã WeChat
        self.channel_says(type="accounts", accounts=[{"owner": WX_AN, "state": "online", "code": None}])
        self.assertEqual(self.asks(WX_AN, "m2"), "disabled")    # nhận ngay, không khởi động lại
        self.assertEqual(self.service.users[WX_AN], config.User(WX_AN, AN, "admin"))
        got = self.me(AN)["toi"]
        self.assertIsNone(got["phien"])
        self.assertEqual(got["noi"], {"luc": int(NOW * 1000), "co_dinh": False, "tt": "online", "het_phien": False, "tin_cuoi": None})
        self.assertNotIn(WX_AN, json.dumps(self.me(AN)) + json.dumps(self.web(noi_wechat.Everyone(BOSS))))
        again = self.make()                                     # lần chạy sau vẫn nhận
        self.assertEqual(again.brain.users[WX_AN].login, AN)
        self.assertEqual(set(again.users), {FIXED, WX_AN})
        if sys.platform != "win32":
            self.assertEqual((self.folder / "state" / noi_wechat.FILE_NAME).stat().st_mode & 0o777, 0o600)

    def test_new_wechat_replaces_the_old_one_of_the_same_login(self):
        self.allow(AN)
        self.scan(AN, WX_AN)
        self.scan(AN, WX_AN2)
        self.assertEqual(self.writer.take(), [{"v": 1, "type": "logout", "owner": WX_AN}])
        self.assertEqual(set(self.service.users), {FIXED, WX_AN2})
        self.assertEqual(self.service.noi.book.leaving, [WX_AN])
        self.scan(AN, WX_AN)                                    # quay lại nick cũ khi kênh chưa báo đã bỏ: không bị bỏ nhầm về sau
        self.assertEqual((set(self.service.users), self.service.noi.book.leaving), ({FIXED, WX_AN}, [WX_AN2]))

    def test_wechat_of_someone_else_is_refused_and_stays_theirs(self):
        self.allow(AN)
        self.allow(BINH)
        self.scan(AN, WX_AN)
        for owner in (WX_AN, FIXED):
            got = self.scan(BINH, owner)
            self.assertEqual((got["noi"], got["phien"]), (None, {"tt": "loi", "ma": None, "loi": "nick_khac"}))
        self.assertEqual((self.service.users[WX_AN].login, self.service.users[FIXED].login), (AN, BOSS))
        self.assertEqual(self.writer.take(), [])                # không đụng bot của người kia

    def test_turning_off_while_scanning_drops_the_new_bot(self):
        self.allow(AN)
        self.me(AN, "bat_dau")
        ref = self.writer.take()[0]["ref"]
        self.allow(AN, False)
        self.assertEqual(self.writer.take(), [{"v": 1, "type": "login_cancel", "ref": ref}])
        self.channel_says(type="login_done", ref=ref, ok=True, code=None, owner=WX_AN)   # điện thoại đã kịp xác nhận
        self.assertEqual(self.writer.take(), [{"v": 1, "type": "logout", "owner": WX_AN}])
        self.assertNotIn(WX_AN, self.service.users)

    def test_turning_off_disconnects_and_retries_until_the_channel_forgets(self):
        self.allow(AN)
        self.scan(AN, WX_AN)
        self.service.writer = None                              # kênh đang tắt
        with patch.object(self.service, "write_log") as log:
            reply = self.allow(AN, False)
        self.assertEqual([item["login"] for item in reply["ds"]["nguoi"]], [BOSS])
        self.assertEqual([call.args[0] for call in log.call_args_list],
                         [{"login": BOSS, "outcome": "noi_go", "ai": AN}, {"login": BOSS, "outcome": "noi_tat", "ai": AN}])
        self.assertEqual(self.asks(WX_AN), "stranger")          # thôi trả lời ngay, không chờ kênh
        self.service = self.make()                              # bộ não chạy lại cũng không quên
        self.connect(accounts=[WX_AN])
        self.assertEqual(self.writer.take(), [{"v": 1, "type": "logout", "owner": WX_AN}])
        self.channel_says(type="accounts", accounts=[])
        self.assertEqual(noi_wechat.Book(self.folder / "state" / noi_wechat.FILE_NAME).leaving, [])
        self.connect()
        self.assertEqual(self.writer.take(), [])

    def test_removing_my_own_keeps_my_permission(self):
        self.allow(AN)
        self.scan(AN, WX_AN)
        got = self.me(AN, "go")["toi"]
        self.assertEqual((got["duoc"], got["noi"]), (True, None))
        self.assertEqual(self.writer.take(), [{"v": 1, "type": "logout", "owner": WX_AN}])
        self.assertTrue(self.me(AN, "go")["ok"])                # bấm lần nữa: không có gì để gỡ

    def test_people_of_the_config_file_are_fixed(self):
        got = self.me(BOSS)["toi"]
        self.assertEqual((got["duoc"], got["noi"]["co_dinh"], got["noi"]["tt"]), (True, True, "offline"))
        self.assertEqual((self.me(BOSS, "go")["loi"], self.allow(BOSS, False)["loi"]), ("co_dinh", "co_dinh"))
        self.assertIsNone(self.scan(BOSS, FIXED)["phien"])       # quét lại chính nick đó khi hết phiên
        self.assertEqual((self.service.noi.book.links, set(self.service.users)), ({}, {FIXED}))
        self.allow(AN)
        self.scan(AN, WX_AN)
        later = self.make({WX_AN: config.User(WX_AN, BINH, "user")})   # sau này đưa vào file cấu hình: file đó quyết
        self.assertEqual((later.users[WX_AN].login, later.noi.book.links), (BINH, {}))

    def test_failed_scans_say_why_and_fade(self):
        self.allow(AN)
        for code, reason in (("qr_expired", "het_gio"), ("busy", "dong"), ("bad_host", "loi"), ("cancelled", "loi")):
            self.assertEqual(self.scan(AN, None, ok=False, code=code)["phien"], {"tt": "loi", "ma": None, "loi": reason})
        self.clock[0] += noi_wechat.KEEP_FAILED + 1
        self.assertIsNone(self.me(AN)["toi"]["phien"])

    def test_closed_page_gives_up_the_scan_when_the_code_changes(self):
        self.allow(AN)
        self.me(AN, "bat_dau")
        ref = self.writer.take()[0]["ref"]
        self.channel_says(type="qr", ref=ref, link="https://x.example/1")
        self.clock[0] += noi_wechat.AWAY_SECONDS + 1
        self.channel_says(type="qr", ref=ref, link="https://x.example/2")
        self.assertEqual(self.writer.take(), [{"v": 1, "type": "login_cancel", "ref": ref}])
        self.assertIsNone(self.me(AN)["toi"]["phien"])

    def test_cancel_button(self):
        self.allow(AN)
        self.me(AN, "bat_dau")
        ref = self.writer.take()[0]["ref"]
        self.assertIsNone(self.me(AN, "thoi")["toi"]["phien"])
        self.assertEqual(self.writer.take(), [{"v": 1, "type": "login_cancel", "ref": ref}])
        self.me(AN, "thoi")
        self.assertEqual(self.writer.take(), [])
        self.channel_says(type="qr", ref=ref, link="https://x.example/2")     # mã tới muộn: nhắc kênh bỏ, trang không hiện
        self.assertEqual(self.writer.take(), [{"v": 1, "type": "login_cancel", "ref": ref}])

    def test_only_so_many_scans_at_once(self):
        people = [f"p{n}@example.com" for n in range(noi_wechat.MAX_SESSIONS + 1)]
        for login in people:
            self.allow(login)
        self.assertEqual([self.me(login, "bat_dau")["loi"] for login in people], [None] * noi_wechat.MAX_SESSIONS + ["dong"])
        self.me(people[0], "thoi")
        self.assertIsNone(self.me(people[-1], "bat_dau")["loi"])

    def test_channel_down_or_too_old(self):
        self.allow(AN)
        self.me(AN, "bat_dau")
        self.connect(noi=False)                                 # kênh cũ: không biết ghép người mới
        got = self.me(AN)["toi"]
        self.assertEqual((got["kenh"], got["phien"]["loi"]), (False, "loi"))
        self.assertEqual(self.me(AN, "bat_dau")["loi"], "kenh")
        self.connect()
        self.service.writer = None
        self.assertEqual(self.me(AN, "bat_dau")["loi"], "kenh")

    def test_admin_list(self):
        self.allow(AN)
        self.scan(AN, WX_AN)
        self.channel_says(type="accounts", accounts=[{"owner": FIXED, "state": "online", "code": None},
                                                     {"owner": WX_AN, "state": "login_required", "code": "session_expired"}])
        self.service.note_inbox(hop_thu.file_key(False, WX_AN), hop_thu.row(int(NOW * 1000), "vao", "nguoi", None, "text", "hỏi"))
        rows = {row["login"]: row for row in self.web(noi_wechat.Everyone(BOSS))["ds"]["nguoi"]}
        self.assertEqual((rows[AN]["co_dinh"], rows[AN]["boi"], rows[AN]["luc"]), (False, BOSS, int(NOW * 1000)))
        self.assertEqual((rows[AN]["noi"]["het_phien"], rows[AN]["noi"]["tin_cuoi"]), (True, int(NOW * 1000)))
        self.assertEqual((rows[BOSS]["co_dinh"], rows[BOSS]["boi"], rows[BOSS]["noi"]["tt"]), (True, None, "online"))

    def test_disk_error_changes_nothing(self):
        self.allow(AN)
        self.scan(AN, WX_AN)
        with patch.object(noi_wechat.os, "replace", side_effect=OSError("đầy")):
            self.assertEqual(self.allow(BINH)["loi"], "ghi")
            self.assertEqual(self.allow(AN, False)["loi"], "ghi")
            self.assertEqual(self.me(AN, "go")["loi"], "ghi")
            self.assertEqual(self.scan(AN, WX_AN2)["phien"]["loi"], "ghi")
        self.assertEqual(self.writer.take(), [{"v": 1, "type": "logout", "owner": WX_AN2}])   # bot vừa tạo không ai nhận
        self.assertEqual((list(self.service.noi.book.allowed), set(self.service.users)), ([AN], {FIXED, WX_AN}))

    def test_broken_file_means_nobody(self):
        path = self.folder / "state" / noi_wechat.FILE_NAME
        stamp = {"login": BOSS, "luc": 1}
        good = {"duoc": {AN: stamp}, "noi": {WX_AN: {"login": AN, "luc": 1}}, "go": []}
        path.write_text(json.dumps(good), encoding="utf-8")
        self.assertEqual(set(self.make().users), {FIXED, WX_AN})
        for text in ("{hỏng", "[]", json.dumps({**good, "duoc": {"không phải login": stamp}}), json.dumps({**good, "noi": {"a@b": stamp}}),
                     json.dumps({**good, "noi": {WX_AN: {"login": "x", "luc": 1}}}), json.dumps({**good, "go": [5]})):
            path.write_text(text, encoding="utf-8")
            service = self.make()
            self.assertEqual((set(service.users), service.noi.book.allowed, service.noi.book.broken), ({FIXED}, {}, True))


if __name__ == "__main__":
    unittest.main()
