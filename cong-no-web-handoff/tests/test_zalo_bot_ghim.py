"""Ghim màn (HOI-MAN-01 mục 5): bộ não ghi (công cụ, tham số) cạnh từng kết quả ở cả vòng bot lẫn Hermes web; kênh web ghim màn
của câu vừa trả lời, liệt kê, bỏ ghim, mở lại thì tra số mới bằng vai trò người mở và không tốn model; tra lại lỗi thì không hiện số
cũ; tối đa 12 màn; file hỏng thì không ghi đè; màn vừa trả lời vẫn ghim được sau khi API hay bộ não khởi động lại (Deploy hao).
Dữ liệu giả, API giả."""

import asyncio
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_hoi  # noqa: E402
import v7_ledger_api as api  # noqa: E402
from test_zalo_bot_hermes import TOTALS, FakeHermes  # noqa: E402
from test_zalo_bot_man import BOARD, TABLE  # noqa: E402
from test_zalo_bot_model import ADMIN, NOW, FakeClient, Opener, final, tool_use  # noqa: E402
from test_zalo_bot_web import HEADERS, LOGIN, REF, FakeBrain, wire  # noqa: E402
from zalo_bot import (  # noqa: E402
    brain,
    budget,
    config,
    core,
    ghim,
    hermes,
    hermes_tools,
    man,
    man_truoc,
    model,
    tools,
    web,
    webapi,
)
from zalo_bot.protocol import ProtocolError  # noqa: E402

CARDS = {"loai": "the_so", "tieu_de": "Khách A", "o": [{"cho": "t1.no_vnd", "nhan": "Còn nợ"}, {"cho": "t1.qua_han_vnd", "nhan": "Quá hạn"}]}
OTHER = "fedcba9876543210"


class RecipeTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.budget = budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "budget.json", cap_usd=3)

    def test_bot_loop_records_each_lookup_after_the_previous_ones(self):
        fewer = {**TABLE, "cot": TABLE["cot"][:2]}
        client = FakeClient(tool_use(("dung_man", fewer)), tool_use(("no_khach", {"khach_id": 7})), final("Đã bỏ cột thứ ba."))
        answerer = model.Answerer(client, model="claude-sonnet-5-5", effort="medium", budget=self.budget,
                                  api=webapi.WebApi(opener=Opener()), link_base="", clock=lambda: NOW)
        previous = man_truoc.Previous((BOARD,), TABLE, NOW - 60, (("tong_quan", {}),))
        out = answerer.answer(ADMIN, "bỏ cột quá hạn", [("ai nợ nhiều nhất", "Ba khách.")], link_base="", screens=True,
                              previous=previous)
        self.assertEqual(out.recipe, [("tong_quan", {}), ("no_khach", {"khach_id": 7})])   # dung_man không là kết quả
        recipe = ghim.recipe_of(out)
        self.assertEqual((recipe.tieu_de, recipe.loai, recipe.screen_args), ("Khách nợ nhiều nhất", "bang", fewer))

    def test_hermes_session_records_the_recipe_without_the_session_ticket(self):
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        fake = FakeHermes(sessions, [([("no_khach", {"khach_id": 7}), ("dung_man", CARDS)], "{t1.ten} còn nợ {t1.no_vnd}.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=sessions,
                                         budget=budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "b.json", cap_usd=3),
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW, http=fake)
        out = answerer.answer(ADMIN, "khách A nợ bao nhiêu", link_base="", screens=True)
        self.assertEqual(out.recipe, [("no_khach", {"khach_id": 7})])
        self.assertEqual(ghim.recipe_of(out).screen_args, CARDS)

    def test_answer_without_a_screen_or_with_an_unknown_lookup_cannot_be_pinned(self):
        screen, _ = man.build(TABLE, [BOARD])
        self.assertIsNone(ghim.recipe_of(model.Answer("a", "answered", man=None, screen_args=None, results=[BOARD], recipe=[("x", {})])))
        self.assertIsNone(ghim.recipe_of(model.Answer("a", "answered", man=screen, screen_args=TABLE, results=[BOARD], recipe=[])))
        self.assertIsNone(ghim.recipe_of(model.Answer("a", "not_sure", man=screen, screen_args=TABLE, results=[BOARD],
                                                      recipe=[("tong_quan", {})])))

    def test_pin_lines_parse_and_bad_ids_are_refused(self):
        self.assertEqual(web.parse(wire(type="web_pins", login=LOGIN)), ghim.ListPins(LOGIN))
        self.assertEqual(web.parse(wire(type="web_pin", login=LOGIN, ref=REF)), ghim.Pin(LOGIN, REF))
        self.assertEqual(web.parse(wire(type="web_unpin", login=LOGIN, id="0a1b2c3d")), ghim.Unpin(LOGIN, "0a1b2c3d"))
        self.assertEqual(web.parse(wire(type="web_open", login=LOGIN, ref=REF, id="0a1b2c3d")), ghim.Open(LOGIN, REF, "0a1b2c3d"))
        self.assertEqual(web.parse(wire(type="web_open", login=LOGIN, ref=REF, id="0a1b2c3d", buoc=True)),
                         ghim.Open(LOGIN, REF, "0a1b2c3d", True))
        for bad, code in [(wire(type="web_unpin", login=LOGIN, id="../x"), "bad_id"), (wire(type="web_pin", login=LOGIN, ref="x"), "bad_ref"),
                          (wire(type="web_pins", login=LOGIN, ref=REF), "bad_type"),
                          (wire(type="web_open", login=LOGIN, ref=REF, id="0a1b2c3d", buoc=1), "bad_steps")]:
            with self.assertRaises(ProtocolError) as caught:
                web.parse(bad)
            self.assertEqual(str(caught.exception), code)


class WebPinTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                                 release_link=folder / "current", model="claude-haiku-5-5")
        self.now = [NOW]
        self.asked = 0
        screen, _ = man.build(CARDS, [{"trang": "Sổ khách", "no_vnd": "1", "qua_han_vnd": "1"}])

        outer = self

        class Answerer:
            def answer(self, user, question, history=(), *, link_base=None, screens=False, previous=None):
                outer.asked += 1
                return model.Answer("Khách A còn nợ.", "answered", body="Khách A còn nợ.", man=screen, screen_args=CARDS,
                                    results=[{"trang": "Sổ khách"}], recipe=[("no_khach", {"khach_id": 7})])

        self.service = brain.Service(self.cfg, {}, core.Memory(), clock=lambda: self.now[0], answerer=Answerer(),
                                     web_users={LOGIN: config.User("", LOGIN, "admin")})
        self.service.api = webapi.WebApi(opener=Opener())

    def send(self, **payload):
        return json.loads(asyncio.run(ghim.handle(self.service.web, web.parse(wire(**payload)))))

    def pin(self, ref=REF, login=LOGIN):
        return json.loads(asyncio.run(ghim.handle(self.service.web, ghim.Pin(login, ref))))

    def open(self, pin_id, ref=OTHER):
        return json.loads(asyncio.run(ghim.handle(self.service.web, ghim.Open(LOGIN, ref, pin_id))))

    def test_pin_the_last_screen_list_it_open_it_with_fresh_numbers_then_unpin(self):
        self.assertEqual(self.pin(), {"v": 1, "type": "web_pinned", "ok": False, "loi": "khong_con", "id": None, "ghim": []})
        asyncio.run(self.service.web.ask(web.Ask(REF, LOGIN, "khách A nợ bao nhiêu")))
        first = self.pin()
        self.assertTrue(first["ok"])
        self.assertEqual(first["ghim"], [{"id": first["id"], "tieu_de": "Khách A", "loai": "the_so", "luc": "2026-11-22T15:00:00+07:00"}])
        self.assertEqual(self.pin()["id"], first["id"])   # bấm lần nữa: vẫn một màn
        if os.name == "posix":
            self.assertEqual(os.stat(self.cfg.state_dir / ghim.FILE_NAME).st_mode & 0o777, 0o600)

        self.now[0] += 3600
        out = self.open(first["id"])
        self.assertEqual((out["type"], out["ref"], out["outcome"]), ("web_answer", OTHER, "answered"))
        self.assertEqual(out["man"]["o"][0]["gia_tri"], 350000000)   # số tra lại từ API, không phải số lúc ghim
        self.assertEqual(out["link"], "/so-khach-v7-live.html?customer=7")
        self.assertIn("số vừa tra lại lúc 16:00", out["text"])
        self.assertEqual(self.asked, 1)   # mở màn đã ghim không gọi model
        self.assertEqual(self.service._previous[f"web:{LOGIN}"].recipe, (("no_khach", {"khach_id": 7}),))   # câu sau sửa được màn này
        self.assertEqual(self.pin(OTHER)["id"], first["id"])   # màn mở từ ghim nhận ra là màn đã ghim
        log = json.loads((self.cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8").splitlines()[-1])
        self.assertEqual({key: log[key] for key in ("bo", "outcome", "tools", "man")},
                         {"bo": "ghim", "outcome": "answered", "tools": ["no_khach"], "man": "the_so"})

        listing = self.send(type="web_unpin", login=LOGIN, id=first["id"])
        self.assertEqual((listing["ok"], listing["ghim"]), (True, []))
        self.assertEqual(self.open(first["id"])["text"], ghim.GONE)

    def test_failed_replay_shows_no_old_numbers(self):
        asyncio.run(self.service.web.ask(web.Ask(REF, LOGIN, "khách A nợ bao nhiêu")))
        pin_id = self.pin()["id"]
        with patch.object(model, "run_tool", return_value=({"loi": "khong_tim_thay"}, True)):
            out = self.open(pin_id)
        self.assertEqual((out["outcome"], out["text"]), ("ghim_loi", ghim.FAILED))
        self.assertNotIn("man", out)
        log = json.loads((self.cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8").splitlines()[-1])
        self.assertEqual((log["outcome"], log["bo"]), ("ghim_loi", "ghim"))

    def test_old_sum_that_no_longer_matches_does_not_break_a_screen_that_does_not_use_it(self):
        old_sum = ("tinh", {"phep": "cong", "so": ["111", "222"]})   # số lúc ghim, nay không còn trong kết quả mới
        store = self.service.pins
        store.remember(LOGIN, REF, ghim.Recipe("Khách A", "the_so", (("no_khach", {"khach_id": 7}), old_sum), CARDS))
        out = self.open(self.pin()["id"])
        self.assertEqual((out["outcome"], out["man"]["o"][0]["gia_tri"]), ("answered", 350000000))
        held = self.service._previous[f"web:{LOGIN}"]
        self.assertEqual((held.results, held.screen_args), ((), CARDS))   # có lần tra lỗi: câu sau tra lại, chỉ giữ tham số màn
        log = json.loads((self.cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8").splitlines()[-1])
        self.assertEqual((log["outcome"], log["goi_loi"]), ("answered", 1))

        uses_sum = {"loai": "the_so", "tieu_de": "Tổng", "o": [{"cho": "t2.ket_qua_vnd", "nhan": "Tổng"}]}
        store.remember(LOGIN, OTHER, ghim.Recipe("Tổng", "the_so", (("no_khach", {"khach_id": 7}), old_sum), uses_sum))
        out = self.open(self.pin(OTHER)["id"], ref="0123456789abcdee")
        self.assertEqual((out["outcome"], out["text"]), ("ghim_loi", ghim.FAILED))   # màn trỏ tới lần tra lỗi: không dựng

    def test_sum_by_placeholder_follows_the_new_numbers_even_after_a_failed_lookup(self):
        """`tinh` với chỗ trống trỏ theo mã tN: lần tra lỗi đứng trước vẫn giữ chỗ, không làm lệch sang kết quả khác."""
        calls = (("no_khach", {"khach_id": "sai"}), ("no_khach", {"khach_id": 7}), ("tinh", {"phep": "cong", "so": ["{t2.no_vnd}", "{t2.no_vnd}"]}))
        cards = {"loai": "the_so", "tieu_de": "Tổng", "o": [{"cho": "t3.ket_qua_vnd", "nhan": "Tổng"}]}
        screen, _names, results = ghim.replay(self.service.api, config.User("", LOGIN, "admin"), None,
                                              ghim.Recipe("Tổng", "the_so", calls, cards), NOW)
        self.assertEqual([item is None for item in results], [True, False, False])
        self.assertEqual(screen["o"][0]["gia_tri"], 700000000)

    def test_a_chain_of_follow_up_questions_past_eight_lookups_still_replays(self):
        calls = tuple(("no_khach", {"khach_id": 7}) for _ in range(10))
        cards = {**CARDS, "o": [{"cho": "t10.no_vnd", "nhan": "Còn nợ"}]}
        screen, names, results = ghim.replay(self.service.api, config.User("", LOGIN, "admin"), None,
                                             ghim.Recipe("Khách A", "the_so", calls, cards), NOW)
        self.assertEqual((len(names), sum(item is None for item in results)), (10, 0))
        self.assertEqual(screen["o"][0]["gia_tri"], 350000000)

    def test_opening_a_pin_reports_each_lookup_before_the_answer_when_asked(self):
        class Writer:
            def __init__(self):
                self.lines = []

            def write(self, data):
                self.lines.append(json.loads(data))

        asyncio.run(self.service.web.ask(web.Ask(REF, LOGIN, "khách A nợ bao nhiêu")))
        pin_id = self.pin()["id"]
        writer = Writer()

        async def opened():
            body = await ghim.handle(self.service.web, ghim.Open(LOGIN, OTHER, pin_id, True), writer)
            return json.loads(body), list(writer.lines)   # bước phải đã ghi trước dòng trả lời

        out, before = asyncio.run(opened())
        self.assertEqual(out["outcome"], "answered")
        self.assertEqual(before, [{"v": 1, "type": "web_step", "ref": OTHER, "tool": "no_khach"}])
        quiet = Writer()
        asyncio.run(ghim.handle(self.service.web, ghim.Open(LOGIN, OTHER, pin_id), quiet))
        self.assertEqual(quiet.lines, [])

    def test_twelve_pins_at_most_and_other_logins_see_their_own(self):
        store = self.service.pins
        for index in range(ghim.MAX_PINS + 1):   # chỉ 10 màn gần nhất còn ghim được: ghim ngay sau mỗi câu
            store.remember(LOGIN, f"{index:016x}", ghim.Recipe(f"Màn {index}", "the_so", (("no_khach", {"khach_id": index}),), CARDS))
            if index < ghim.MAX_PINS:
                store.pin(LOGIN, f"{index:016x}", NOW)
        self.assertEqual(self.pin(f"{ghim.MAX_PINS:016x}")["loi"], "day")
        self.assertEqual(len(self.send(type="web_pins", login=LOGIN)["ghim"]), ghim.MAX_PINS)
        self.service.web.users["nv@example.com"] = config.User("", "nv@example.com", "user")
        self.assertEqual(self.send(type="web_pins", login="nv@example.com")["ghim"], [])
        self.assertEqual(self.send(type="web_pins", login="la@example.com")["loi"], "tat")   # ngoài danh sách hỏi web

    def restart(self):
        """Bộ não khởi động lại: RAM mất, chỉ còn file trong thư mục của nó."""
        self.service.pins = ghim.Store(self.cfg.state_dir / ghim.FILE_NAME, lambda: self.now[0])

    def test_the_last_screens_can_still_be_pinned_after_the_brain_restarts(self):
        asyncio.run(self.service.web.ask(web.Ask(REF, LOGIN, "khách A nợ bao nhiêu")))
        recent = self.cfg.state_dir / ghim.RECENT_FILE_NAME
        if os.name == "posix":
            self.assertEqual(recent.stat().st_mode & 0o777, 0o600)
        self.assertNotIn("Sổ khách", recent.read_text(encoding="utf-8"))   # cách dựng màn, không giữ kết quả tra
        self.restart()
        self.service.web.users["nv@example.com"] = config.User("", "nv@example.com", "user")
        self.assertEqual(self.pin(login="nv@example.com")["loi"], "khong_con")   # mã câu tra theo login
        first = self.pin()
        self.assertTrue(first["ok"])
        self.assertEqual(self.open(first["id"])["outcome"], "answered")
        self.restart()
        self.now[0] += ghim.RECENT_KEEP_SECONDS + 1
        self.assertEqual(self.pin()["loi"], "khong_con")   # quá một ngày như mã câu ở API

    def test_a_broken_recent_file_starts_empty_and_is_rewritten(self):
        recent = self.cfg.state_dir / ghim.RECENT_FILE_NAME
        recent.parent.mkdir(parents=True)
        for broken in ("rac", '{"v": 1, "gan": {"x": [{"ref": "../x"}]}}', '{"v": 2}'):
            recent.write_text(broken, encoding="utf-8")
            self.restart()
            self.assertEqual(self.service.pins.recent, {})
        asyncio.run(self.service.web.ask(web.Ask(REF, LOGIN, "khách A nợ bao nhiêu")))
        self.assertEqual([row["ref"] for row in json.loads(recent.read_text(encoding="utf-8"))["gan"][LOGIN]], [REF])
        self.assertTrue(self.pin()["ok"])

    def test_broken_file_is_reported_and_never_overwritten(self):
        path = self.cfg.state_dir / ghim.FILE_NAME
        path.parent.mkdir(parents=True)
        path.write_text('{"v": 1, "ghim": {"x": [{"id": "zz"}]}}', encoding="utf-8")
        asyncio.run(self.service.web.ask(web.Ask(REF, LOGIN, "khách A nợ bao nhiêu")))
        self.assertEqual(self.pin()["loi"], "ghim_hong")
        self.assertEqual(path.read_text(encoding="utf-8"), '{"v": 1, "ghim": {"x": [{"id": "zz"}]}}')



class PinApiTests(unittest.TestCase):
    """API chỉ chuyển cho bộ não: kiểm mã câu là của login này, khuôn trả về, lỗi ngắn; mở màn đã ghim là một lượt chờ như câu hỏi."""

    def setUp(self):
        self.v7_hoi, self.api, self.headers = v7_hoi, api, HEADERS
        self.pins = []
        self.brain = FakeBrain(answer=lambda payload: {"v": 1, "type": "web_answer", "ref": payload["ref"], "outcome": "answered",
                                                       "text": "Mở lại màn đã ghim.", "notes": [], "link": None})
        inner = self.brain.__call__

        def brain_call(payload, timeout, on_step=None):
            if payload["type"] in ("web_pins", "web_pin", "web_unpin"):
                self.brain.payloads.append(payload)
                if payload["type"] == "web_pin":
                    self.pins = [{"id": "0a1b2c3d", "tieu_de": "Khách A", "loai": "the_so", "luc": "2026-12-06T06:00:00+07:00"}]
                if payload["type"] == "web_unpin":
                    self.pins = []
                return {"v": 1, "type": "web_pinned", "ok": True, "loi": None,
                        "id": "0a1b2c3d" if payload["type"] == "web_pin" else None, "ghim": self.pins}
            return inner(payload, timeout, on_step)

        self.hoi = v7_hoi.Hoi(brain_call)

    def call(self, method, path, raw=b"", login=LOGIN):
        with patch.object(self.v7_hoi, "HOI", self.hoi):
            return self.api.handle(method, path, self.headers, raw, None, port=8780, host="127.0.0.1", actor=login)

    def answer(self, ma):
        for _ in range(100):
            body = self.call("GET", f"/api/v7/hoi/tra-loi?ma={ma}")[1]
            if body["xong"]:
                return body
            time.sleep(0.01)
        raise AssertionError("không có câu trả lời")

    def test_pin_list_open_and_unpin_through_the_routes(self):
        ma = self.call("POST", "/api/v7/hoi", json.dumps({"cau_hoi": "khách A nợ bao nhiêu"}).encode())[1]["ma"]
        with self.assertRaises(self.api.ApiError) as caught:   # chưa nhận câu trả lời: chưa ghim được
            self.call("POST", "/api/v7/hoi/ghim", json.dumps({"ma": ma}).encode())
        self.assertEqual(caught.exception.code, "HOI_KHONG_CO")
        self.answer(ma)
        with self.assertRaises(self.api.ApiError) as caught:   # mã của login khác
            self.call("POST", "/api/v7/hoi/ghim", json.dumps({"ma": ma}).encode(), login="nv@example.com")
        self.assertEqual(caught.exception.code, "HOI_KHONG_CO")
        status, body = self.call("POST", "/api/v7/hoi/ghim", json.dumps({"ma": ma}).encode())
        self.assertEqual((status, body["id"], len(body["ghim"])), (200, "0a1b2c3d", 1))
        self.assertEqual(self.brain.payloads[-1], {"v": 1, "type": "web_pin", "ref": ma, "login": LOGIN})
        self.assertEqual(self.call("GET", "/api/v7/hoi/ghim")[1]["ghim"][0]["tieu_de"], "Khách A")

        self.hoi = v7_hoi.Hoi(self.hoi.transport)   # API khởi động lại (Deploy hao): mất mã câu trong RAM, bộ não vẫn tự kiểm
        self.assertEqual(self.call("POST", "/api/v7/hoi/ghim", json.dumps({"ma": ma}).encode())[0], 200)
        self.assertEqual(self.brain.payloads[-1], {"v": 1, "type": "web_pin", "ref": ma, "login": LOGIN})

        opened = self.call("POST", "/api/v7/hoi/ghim/mo", json.dumps({"id": "0a1b2c3d"}).encode())[1]["ma"]
        self.assertEqual(self.answer(opened)["tra_loi"], "Mở lại màn đã ghim.")
        self.assertEqual(self.brain.payloads[-1], {"v": 1, "type": "web_open", "id": "0a1b2c3d", "ref": opened, "login": LOGIN,
                                                   "buoc": True})   # màn mở lại cũng hiện từng bước tra như câu hỏi

        self.assertEqual(self.call("POST", "/api/v7/hoi/ghim/bo", json.dumps({"id": "0a1b2c3d"}).encode()), (200, {"ghim": []}))
        for path, raw in (("/api/v7/hoi/ghim/bo", b'{"id": "../../x"}'), ("/api/v7/hoi/ghim/mo", b'{"id": "0a1b2c3d", "login": "x"}'),
                          ("/api/v7/hoi/ghim", b"rac")):
            with self.subTest(path=path), self.assertRaises(self.api.ApiError) as caught:
                self.call("POST", path, raw)
            self.assertEqual((caught.exception.status, caught.exception.code), (400, "GHIM_SAI"))

    def test_brain_errors_become_short_messages(self):
        for reply, code in (({"v": 1, "type": "web_pinned", "ok": False, "loi": "day", "id": None, "ghim": []}, "GHIM_DAY"),
                            ({"v": 1, "type": "web_pinned", "ok": False, "loi": "la", "id": None, "ghim": []}, "GHIM_LOI"),
                            ({"v": 1, "type": "web_pinned", "ok": True, "loi": None, "id": None, "ghim": [{"id": "x"}]}, "GHIM_LOI")):
            hoi = self.v7_hoi.Hoi(lambda payload, timeout, reply=reply: reply)
            with self.subTest(code=code), patch.object(self.v7_hoi, "HOI", hoi), self.assertRaises(self.api.ApiError) as caught:
                self.api.handle("GET", "/api/v7/hoi/ghim", self.headers, b"", None, port=8780, host="127.0.0.1", actor=LOGIN)
            self.assertEqual(caught.exception.code, code)
        hoi = self.v7_hoi.Hoi(lambda payload, timeout: (_ for _ in ()).throw(OSError("gone")))
        with patch.object(self.v7_hoi, "HOI", hoi), self.assertRaises(self.api.ApiError) as caught:
            self.api.handle("GET", "/api/v7/hoi/ghim", self.headers, b"", None, port=8780, host="127.0.0.1", actor=LOGIN)
        self.assertEqual((caught.exception.status, caught.exception.code), (503, "GHIM_LOI"))


if __name__ == "__main__":
    unittest.main()
