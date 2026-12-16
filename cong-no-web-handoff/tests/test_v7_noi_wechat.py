"""API trang Nối WeChat (WECHAT-BOT-01 mục 8): chuyển đúng login cho bộ não, kiểm khuôn trả lời, ghép với danh sách người dùng."""

import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_api_routes  # noqa: E402
import v7_noi_wechat as noi  # noqa: E402
import v7_role  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402

BOSS, AN, BINH, OLD = "chu@example.com", "an@example.com", "binh@example.com", "cu@example.com"
LINK = {"luc": 5, "co_dinh": False, "tt": "online", "het_phien": False, "tin_cuoi": None}
MINE = {"duoc": True, "kenh": True, "noi": None, "phien": {"tt": "cho_quet", "ma": "https://x.example/q?a=1", "loi": None}}


def user(login, role="user"):
    return {"login": login, "name": None, "role": role, "fixed": False, "added_by": None, "added_at": None, "me": login == BOSS}


class NoiWechatApiTests(unittest.TestCase):
    def setUp(self):
        self.sent, self.reply = [], {}
        store = NS(view=lambda actor: {"users": [user(BOSS, "admin"), user(AN), user(BINH)]})
        for patcher in (patch.object(noi, "TRANSPORT", self.transport), patch.object(noi.v7_access, "STORE", store)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def transport(self, payload, timeout):
        self.sent.append(payload)
        if isinstance(self.reply, Exception):
            raise self.reply
        return {"v": 1, "type": payload["type"], "ok": True, "loi": None, **self.reply}

    def refused(self, call, *args):
        with self.assertRaises(ApiError) as caught:
            call(*args)
        return caught.exception.status, caught.exception.code

    def test_who_may_open_what(self):
        self.assertTrue(v7_role.allowed("/noi-wechat.html", v7_role.USER, {"/noi-wechat.html": "noi-wechat.html"}))
        self.assertTrue(v7_role.allowed(noi.PATH, v7_role.USER, {}))
        self.assertFalse(v7_role.allowed(noi.ADMIN_PATH, v7_role.USER, {}))
        for path in (noi.PATH, noi.ADMIN_PATH):
            self.assertIn(path, v7_api_routes.GET_HANDLERS)
            self.assertIn(path, v7_api_routes.QUIET_POSTS)

    def test_my_own_connection(self):
        self.reply = {"toi": {**MINE, "lạ": 1}}
        self.assertEqual(noi.mine(AN), MINE)
        self.assertEqual(self.sent, [{"v": 1, "type": "noi_xem", "login": AN}])
        for work, kind in noi.WORK.items():
            self.assertEqual(noi.work(json.dumps({"viec": work}).encode(), AN), (200, MINE))
            self.assertEqual(self.sent[-1], {"v": 1, "type": kind, "login": AN})
        sent = len(self.sent)
        for raw in (b"x", b"[]", b"{}", b'{"viec": "xoa"}', b'{"viec": ["go"]}', b'{"viec": "go", "login": "binh@example.com"}'):
            self.assertEqual(self.refused(noi.work, raw, AN), (400, "INVALID_REQUEST"))
        self.assertEqual(len(self.sent), sent)

    def test_refusals_and_a_brain_that_is_down(self):
        for code, (status, name, _) in noi.ERRORS.items():
            self.reply = {"ok": False, "loi": code}
            self.assertEqual(self.refused(noi.mine, AN), (status, name))
        for broken in (OSError("tắt"), {"ok": False, "loi": "lạ"}, {"type": "khác"}, {"toi": None}, {"toi": {}}, {"toi": {**MINE, "duoc": 1}},
                       {"toi": {**MINE, "phien": {"tt": "cho_quet", "ma": "có dấu", "loi": None}}},
                       {"toi": {**MINE, "phien": {"tt": "da_quet", "ma": "x", "loi": None}}},
                       {"toi": {**MINE, "phien": {"tt": "loi", "ma": None, "loi": "lạ"}}},
                       {"toi": {**MINE, "noi": {**LINK, "tt": "lạ"}}}, {"toi": {**MINE, "noi": {**LINK, "tin_cuoi": -1}}}):
            self.reply = broken
            self.assertEqual(self.refused(noi.mine, AN), (503, "BOT_WECHAT_TAT"))

    def listing(self, *rows, **extra):
        self.reply = {"ds": {"nguoi": list(rows), "kenh": True, "tien_nano_usd": 120, "tran_nano_usd": 1000, **extra}}

    def test_everyone_joins_people_of_the_web(self):
        self.listing({"login": AN, "co_dinh": False, "boi": BOSS, "luc": 5, "noi": LINK}, {"login": OLD, "co_dinh": False, "boi": BOSS, "luc": 4, "noi": None})
        body = noi.everyone(BOSS)
        self.assertEqual((body["kenh"], body["tien_nano_usd"], body["tran_nano_usd"]), (True, 120, 1000))
        self.assertEqual([(row["login"], row["me"], row["vao_web"], row["duoc"], row["vai_tro"], row["noi"]) for row in body["nguoi"]],
                         [(BOSS, True, True, False, "admin", None), (AN, False, True, True, "user", LINK), (BINH, False, True, False, "user", None),
                          (OLD, False, False, True, None, None)])
        for broken in ({"login": AN}, {"login": AN, "co_dinh": False, "boi": 5, "luc": 5, "noi": None}):
            self.listing(broken)
            self.assertEqual(self.refused(noi.everyone, BOSS), (503, "BOT_WECHAT_TAT"))

    def test_allow(self):
        self.listing({"login": BINH, "co_dinh": False, "boi": BOSS, "luc": 5, "noi": None})
        status, body = noi.allow(json.dumps({"ai": "binh@Example.COM", "bat": True}).encode(), BOSS)
        self.assertEqual((status, [row["login"] for row in body["nguoi"] if row["duoc"]]), (200, [BINH]))
        self.assertEqual(self.sent, [{"v": 1, "type": "noi_quyen", "ai": BINH, "bat": True, "login": BOSS}])
        self.assertEqual(self.refused(noi.allow, json.dumps({"ai": OLD, "bat": True}).encode(), BOSS), (404, "NOI_KHONG_CO"))
        noi.allow(json.dumps({"ai": OLD, "bat": False}).encode(), BOSS)   # người đã bị bỏ khỏi web: vẫn tắt được
        self.assertEqual(len(self.sent), 2)
        for raw in (b"x", b'{"ai": "an@example.com"}', b'{"ai": "an@example.com", "bat": 1}', b'{"ai": 5, "bat": true}'):
            self.assertEqual(self.refused(noi.allow, raw, BOSS), (400, "INVALID_REQUEST"))


if __name__ == "__main__":
    unittest.main()
