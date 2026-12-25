"""Quản lý xem chi phí từng câu và chọn mức model trên trang Hỏi đáp (HOI-MAN-01 mục 8, người dùng chọn 7/12/2026): bộ não gửi
`chi_phi`, chọn bộ trả lời theo mức; API chỉ chuyển mức và chỉ trả chi phí cho quản lý. Model giả, không mạng. Dữ liệu giả."""

import asyncio
import contextvars
import http.client
import json
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_hoi  # noqa: E402
import v7_ledger_api as api  # noqa: E402
import v7_role  # noqa: E402
from test_zalo_bot_model import NOW, USAGE, FakeClient, final  # noqa: E402
from test_zalo_bot_web import (  # noqa: E402
    HEADERS,
    LOGIN,
    REF,
    FakeAnswerer,
    FakeBrain,
    answered,
    wire,
)
from zalo_bot import brain, budget, config, core, model, web, webapi  # noqa: E402

COST = {"cau": 12_000_000, "hom_nay": 1_240_000_000, "tran": 10_000_000_000, "model": "claude-opus-5-5"}


def brain_reply(payload):
    return {"v": 1, "type": "web_answer", "ref": payload["ref"], "outcome": "answered", "text": "Khách A còn nợ 350.000.000 đ.",
            "notes": [], "link": None, "chi_phi": dict(COST)}


def finished(hoi, ma, login=LOGIN, admin=False):
    for _ in range(200):
        body = hoi.answer(f"ma={ma}", login, admin=admin)[1]
        if body["xong"]:
            return body
        time.sleep(0.01)
    raise AssertionError("không xong")


class BrainTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.cfg = config.Config(enabled=True, users_file=self.dir / "u.json", socket=self.dir / "s.sock", state_dir=self.dir / "state",
                                 release_link=self.dir / "current", model="claude-sonnet-5-5")
        self.budget = budget.Budget(self.dir / "budget.json", cap_usd=10)

    def real_answerer(self, client):
        return model.Answerer(client, model="claude-sonnet-5-5", effort="medium", budget=self.budget,
                              api=webapi.WebApi("http://127.0.0.1:1", opener=Mock()), clock=lambda: NOW)

    def test_ask_line_takes_a_known_tier_only(self):
        line = wire(type="web_ask", ref=REF, login=LOGIN, text="hỏi", model="ky")
        self.assertEqual(web.parse(line).tier, "ky")
        self.assertIsNone(web.parse(wire(type="web_ask", ref=REF, login=LOGIN, text="hỏi")).tier)
        for bad in ("opus", "", 1, None):
            with self.subTest(bad=bad), self.assertRaises(web.ProtocolError):
                web.parse(wire(type="web_ask", ref=REF, login=LOGIN, text="hỏi", model=bad))

    def test_tiers_are_copies_of_the_old_answerer_sharing_key_and_daily_cap(self):
        client = FakeClient()
        answerer = self.real_answerer(client)
        tiers = web.tier_answerers(answerer)
        self.assertEqual({tier: (held.model, held.effort) for tier, held in tiers.items()},
                         {"nhanh": ("claude-haiku-5-5", "medium"), "ky": ("claude-opus-5-5", "high")})
        self.assertTrue(all(held.client is client and held.budget is self.budget for held in tiers.values()))
        self.assertEqual((answerer.model, answerer.effort), ("claude-sonnet-5-5", "medium"))   # bản gốc không đổi
        self.assertEqual(web.tier_answerers(FakeAnswerer()), {})

    def test_budget_today_rolls_over_at_midnight(self):
        self.budget.add("claude-haiku-5-5", {"input_tokens": 1000, "output_tokens": 200}, NOW)
        spent = budget.cost("claude-haiku-5-5", {"input_tokens": 1000, "output_tokens": 200})
        self.assertEqual(self.budget.today(NOW), (spent, 10 * budget.NANO))
        self.assertEqual(self.budget.today(NOW + 86_400), (0, 10 * budget.NANO))

    def test_answer_carries_cost_of_the_question_and_the_day_and_logs_the_tier(self):
        client = FakeClient(final("Bạn nêu tên khách giúp mình."))
        service = brain.Service(self.cfg, {}, core.Memory(), clock=lambda: NOW, answerer=self.real_answerer(client),
                                web_users={LOGIN: config.User("", LOGIN, "admin")})
        logged = []
        service.write_log = lambda entry, now: logged.append(entry)
        with patch.object(model.tools, "web_role", return_value="admin"):
            out = json.loads(asyncio.run(service.web.ask(web.Ask(REF, LOGIN, "khách A nợ bao nhiêu", tier="ky"))))
        [request] = client.requests
        self.assertEqual((request["model"], request["output_config"]), ("claude-opus-5-5", {"effort": "high"}))
        spent = budget.cost("claude-opus-5-5", {key: getattr(USAGE, key, 0) or 0 for key in
                                                ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")})
        self.assertEqual(out["chi_phi"], {"cau": spent, "hom_nay": spent, "tran": 10 * budget.NANO, "model": "claude-opus-5-5"})
        self.assertEqual((logged[-1]["model"], logged[-1]["muc"], logged[-1]["cost_nano_usd"]), ("claude-opus-5-5", "ky", spent))

    def test_without_a_tier_the_login_engine_answers_and_fakes_send_no_cost(self):
        fake = FakeAnswerer(answered())
        service = brain.Service(self.cfg, {}, core.Memory(), clock=lambda: NOW, answerer=fake,
                                web_users={LOGIN: config.User("", LOGIN, "admin")})
        service.write_log = lambda entry, now: None
        out = json.loads(asyncio.run(service.web.ask(web.Ask(REF, LOGIN, "khách A nợ bao nhiêu", tier="ky"))))
        self.assertEqual(len(fake.calls), 1)   # bản giả không có mức: câu đi như "Thường"
        self.assertNotIn("chi_phi", out)


class ApiTests(unittest.TestCase):
    def post(self, hoi, body, admin):
        return hoi.post(json.dumps(body).encode(), LOGIN, admin=admin)

    def test_tier_goes_to_the_brain_only_for_an_admin(self):
        brain_ = FakeBrain(brain_reply)
        hoi = v7_hoi.Hoi(brain_)
        finished(hoi, self.post(hoi, {"cau_hoi": "hỏi", "model": "ky"}, admin=True)[1]["ma"], admin=True)
        self.assertEqual(brain_.payloads[-1]["model"], "ky")
        finished(hoi, self.post(hoi, {"cau_hoi": "hỏi", "model": "nhanh"}, admin=False)[1]["ma"])
        self.assertNotIn("model", brain_.payloads[-1])
        for bad in ("opus", "thuong", 1, None):
            with self.subTest(bad=bad), self.assertRaises(api.ApiError) as caught:
                self.post(hoi, {"cau_hoi": "hỏi", "model": bad}, admin=True)
            self.assertEqual((caught.exception.status, caught.exception.code), (400, "MODEL_SAI"))
        with self.assertRaises(api.ApiError):
            self.post(hoi, {"cau_hoi": "hỏi", "khac": 1}, admin=True)

    def test_cost_reaches_an_admin_only(self):
        hoi = v7_hoi.Hoi(FakeBrain(brain_reply))
        self.assertEqual(finished(hoi, self.post(hoi, {"cau_hoi": "hỏi"}, True)[1]["ma"], admin=True)["chi_phi"], COST)
        self.assertNotIn("chi_phi", finished(hoi, self.post(hoi, {"cau_hoi": "hỏi"}, False)[1]["ma"]))

    def test_cost_with_a_wrong_shape_is_dropped_and_the_answer_still_comes(self):
        for bad in ({**COST, "cau": -1}, {**COST, "cau": 1.5}, {**COST, "cau": True}, {**COST, "tran": 10**16},
                    {**COST, "model": "<b>"}, {"cau": 1}, "x", {**COST, "them": 1}):
            with self.subTest(bad=bad):
                body = v7_hoi.clean_answer({**brain_reply({"ref": REF}), "chi_phi": bad}, REF)
                self.assertNotIn("chi_phi", body)
                self.assertEqual(body["ket_qua"], "answered")

    def test_routes_read_the_role_of_the_request(self):
        brain_ = FakeBrain(brain_reply)

        def scenario(role):
            v7_role.CURRENT.set(role)
            call = lambda method, path, raw=b"": api.handle(method, path, HEADERS, raw, None, port=8780, host="127.0.0.1", actor=LOGIN)  # noqa: E731
            ma = call("POST", "/api/v7/hoi", json.dumps({"cau_hoi": "hỏi", "model": "ky"}).encode())[1]["ma"]
            for _ in range(200):
                body = call("GET", f"/api/v7/hoi/tra-loi?ma={ma}")[1]
                if body["xong"]:
                    return brain_.payloads[-1], body
                time.sleep(0.01)
            raise AssertionError("không xong")

        with patch.object(v7_hoi, "HOI", v7_hoi.Hoi(brain_)):
            payload, body = contextvars.copy_context().run(scenario, v7_role.USER)
            self.assertNotIn("model", payload)
            self.assertNotIn("chi_phi", body)
            payload, body = contextvars.copy_context().run(scenario, v7_role.ADMIN)
            self.assertEqual((payload["model"], body["chi_phi"]), ("ky", COST))


class HttpRoleTests(unittest.TestCase):
    """Handler đặt vai trò mỗi yêu cầu (`v7_role.CURRENT`): người dùng và quản lý gọi cùng đường trên cùng máy chủ."""

    def setUp(self):
        peer = patch.object(api.v7_identity, "loopback_peer_uid", return_value=0)
        peer.start()
        self.addCleanup(peer.stop)
        localapi = Mock()
        local = patch.object(api.v7_identity, "TailscaleLocalAPI", return_value=localapi)
        local.start()
        self.addCleanup(local.stop)
        self.localapi = localapi

    def test_staff_never_sees_cost_nor_picks_a_tier(self):
        authority = "demo.tail-example.ts.net:8443"

        class RoleHandler(api.Handler):
            behind_tailscale_serve = True
            serve_hosts = (authority,)
            allowed_logins = frozenset({"boss@example.test", "staff@example.test"})
            admin_logins = frozenset({"boss@example.test"})
            default_actor = None
            dev_actor_mode = False

        RoleHandler.runner = None
        RoleHandler.localapi = self.localapi
        brain_ = FakeBrain(brain_reply)
        with api.ThreadingHTTPServer(("127.0.0.1", 0), RoleHandler) as server, patch.object(v7_hoi, "HOI", v7_hoi.Hoi(brain_)):
            RoleHandler.port = server.server_port
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()

            def request(login, method, path, body=None):
                conn = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)
                headers = {"Host": authority, "Tailscale-User-Login": login}
                if body is not None:
                    headers.update({"Origin": f"https://{authority}", "Content-Type": "application/json"})
                conn.request(method, path, body=json.dumps(body).encode() if body is not None else None, headers=headers)
                response = conn.getresponse()
                data = json.loads(response.read())
                conn.close()
                return data

            def ask(login):
                ma = request(login, "POST", "/api/v7/hoi", {"cau_hoi": "hỏi", "model": "ky"})["ma"]
                for _ in range(200):
                    body = request(login, "GET", f"/api/v7/hoi/tra-loi?ma={ma}")
                    if body["xong"]:
                        return brain_.payloads[-1], body
                    time.sleep(0.01)
                raise AssertionError("không xong")

            try:
                payload, body = ask("staff@example.test")
                self.assertNotIn("model", payload)
                self.assertNotIn("chi_phi", body)
                payload, body = ask("boss@example.test")
                self.assertEqual((payload["model"], body["chi_phi"]), ("ky", COST))
                payload, body = ask("staff@example.test")   # yêu cầu sau của người dùng không mang vai trò quản lý còn sót
                self.assertNotIn("chi_phi", body)
            finally:
                server.shutdown()
                worker.join(timeout=3)


if __name__ == "__main__":
    unittest.main()
