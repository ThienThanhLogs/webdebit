"""Lịch sử cuộc hỏi (HOI-MAN-01 mục 7): bộ não ghi từng lượt vào cuộc theo mã trang đặt, ngữ cảnh và kết quả câu trước theo cuộc;
danh sách, mở, xóa theo login; trần số cuộc, số lượt, cỡ cuộc, 90 ngày; file hỏng không ghi đè; API kiểm khuôn và chỉ chuyển
theo login đã giải. Dữ liệu giả, model giả, API giả."""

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
import v7_hoi_cuoc  # noqa: E402
import v7_ledger_api as api  # noqa: E402
from test_zalo_bot_ghim import CARDS  # noqa: E402
from test_zalo_bot_model import NOW, Opener  # noqa: E402
from test_zalo_bot_web import (  # noqa: E402
    HEADERS,
    LOGIN,
    REF,
    FakeAnswerer,
    FakeBrain,
    answered,
    wire,
)
from zalo_bot import (  # noqa: E402
    brain,
    config,
    core,
    cuoc,
    ghim,
    man,
    man_truoc,
    model,
    tools,
    web,
    webapi,
)
from zalo_bot.protocol import ProtocolError  # noqa: E402

CHAT = "00112233aabbccdd"
OTHER_CHAT = "ffeeddcc99887766"
DAY_MS = 86_400_000


def item(question="khách A nợ bao nhiêu", outcome="answered", text="Khách A còn nợ 350.000.000 đ.", **extra):
    return cuoc.turn(ref=extra.pop("ref", REF), question=question, asked_ms=extra.pop("asked_ms", NOW * 1000), outcome=outcome,
                     text=text, **extra)


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory())) / cuoc.DIR_NAME
        self.store = cuoc.Store(self.folder)
        self.now = int(NOW * 1000)

    def test_append_creates_a_chat_named_after_the_first_question_and_lists_newest_first(self):
        self.store.append(LOGIN, CHAT, item("  khách A   nợ bao nhiêu? "), self.now)
        self.store.append(LOGIN, OTHER_CHAT, item("tháng này thu bao nhiêu"), self.now + 1000)
        self.store.append(LOGIN, CHAT, item("tháng trước thì sao"), self.now + 2000)
        self.assertEqual(self.store.listing(LOGIN, self.now + 3000), [
            {"id": CHAT, "tieu_de": "khách A nợ bao nhiêu?", "sua": self.now + 2000, "so_cau": 2},
            {"id": OTHER_CHAT, "tieu_de": "tháng này thu bao nhiêu", "sua": self.now + 1000, "so_cau": 1}])
        chat = self.store.get(LOGIN, CHAT, self.now)
        self.assertEqual([t["hoi"] for t in chat["luot"]], ["  khách A   nợ bao nhiêu? ", "tháng trước thì sao"])
        self.assertEqual(self.store.listing("nv@example.com", self.now), [])   # mỗi người chỉ thấy cuộc của mình
        with self.assertRaises(cuoc.ChatError):
            self.store.get("nv@example.com", CHAT, self.now)
        if os.name == "posix":
            self.assertEqual(os.stat(self.store.path(LOGIN)).st_mode & 0o777, 0o600)
        self.assertNotIn(LOGIN.split("@")[0], self.store.path(LOGIN).name)   # tên file là băm, không lộ login

    def test_long_title_is_cut_and_caps_drop_the_oldest(self):
        self.store.append(LOGIN, CHAT, item("x" * 200), self.now)
        self.assertEqual(len(self.store.listing(LOGIN, self.now)[0]["tieu_de"]), cuoc.TITLE_CHARS)
        for index in range(cuoc.MAX_TURNS + 3):
            self.store.append(LOGIN, CHAT, item(f"câu {index}"), self.now + index)
        turns = self.store.get(LOGIN, CHAT, self.now)["luot"]
        self.assertEqual((len(turns), turns[0]["hoi"]), (cuoc.MAX_TURNS, "câu 3"))
        self.assertTrue(self.store.listing(LOGIN, self.now)[0]["tieu_de"].startswith("xxx"))   # tên giữ theo câu đầu
        for index in range(cuoc.MAX_CHATS + 2):
            self.store.append(LOGIN, f"{index:016x}", item(f"cuộc {index}"), self.now + 100 + index)
        rows = self.store.listing(LOGIN, self.now)
        self.assertEqual((len(rows), rows[0]["tieu_de"]), (cuoc.MAX_CHATS, f"cuộc {cuoc.MAX_CHATS + 1}"))
        self.assertNotIn(CHAT, [row["id"] for row in rows])

    def test_big_chat_keeps_only_the_newest_turns_that_fit(self):
        big = {"loai": "bang", "tieu_de": "B", "cot": [{"nhan": "Tên", "kieu": "chu"}], "dong": [["y" * 1000]] * 60, "con": 0,
               "nguon": "n", "mo": None}
        for index in range(5):
            self.store.append(LOGIN, CHAT, item(f"câu {index}", screen=big), self.now + index)
        turns = self.store.get(LOGIN, CHAT, self.now)["luot"]
        self.assertLess(len(turns), 5)
        self.assertEqual(turns[-1]["hoi"], "câu 4")
        self.assertLessEqual(len(json.dumps(turns, ensure_ascii=False).encode()), cuoc.MAX_CHAT_BYTES)

    def test_chats_untouched_for_90_days_are_dropped(self):
        self.store.append(LOGIN, CHAT, item(), self.now)
        self.store.append(LOGIN, OTHER_CHAT, item(), self.now + 10 * DAY_MS)
        later = self.now + (cuoc.KEEP_DAYS + 1) * DAY_MS
        self.assertEqual([row["id"] for row in self.store.listing(LOGIN, later)], [OTHER_CHAT])
        with self.assertRaises(cuoc.ChatError):
            self.store.get(LOGIN, CHAT, later)

    def test_delete_removes_one_chat_and_the_file_when_empty(self):
        self.store.append(LOGIN, CHAT, item(), self.now)
        self.store.append(LOGIN, OTHER_CHAT, item(), self.now)
        self.assertEqual([row["id"] for row in self.store.delete(LOGIN, CHAT, self.now)], [OTHER_CHAT])
        self.assertEqual(self.store.delete(LOGIN, "0" * 16, self.now)[0]["id"], OTHER_CHAT)   # không có: không đổi gì
        self.assertEqual(self.store.delete(LOGIN, OTHER_CHAT, self.now), [])
        self.assertFalse(self.store.path(LOGIN).exists())

    def test_history_keeps_the_question_of_a_failed_answer_but_not_its_fixed_text(self):
        """25/12/2026: hỏi "951 chuối nợ bao nhiêu", bot không trả lời được, gõ tiếp "951" thì bot không biết đang hỏi gì."""
        for outcome in ("not_sure", "too_slow", "error", "refused", "over_budget", "busy"):
            self.store.append(LOGIN, CHAT, item(f"câu {outcome}", outcome=outcome, text="Câu cố định."), self.now)
        self.assertEqual(self.store.history(LOGIN, CHAT), [("câu not_sure", ""), ("câu too_slow", ""), ("câu error", "")])

    def test_history_is_turns_after_the_last_reset(self):
        self.store.append(LOGIN, CHAT, item("câu 1", text="trả lời 1"), self.now)
        self.store.append(LOGIN, CHAT, item("câu lỗi", outcome="error", text="Chưa tra được."), self.now)
        self.store.append(LOGIN, CHAT, item("câu 2", text="trả lời 2"), self.now)
        self.assertEqual(self.store.history(LOGIN, CHAT), [("câu 1", "trả lời 1"), ("câu lỗi", ""), ("câu 2", "trả lời 2")])
        self.store.append(LOGIN, CHAT, item("câu mới", outcome="reset", text=core.RESET_REPLY), self.now)
        self.store.append(LOGIN, CHAT, item("câu 3", text="trả lời 3"), self.now)
        self.assertEqual(self.store.history(LOGIN, CHAT), [("câu 3", "trả lời 3")])
        self.assertEqual(self.store.history(LOGIN, OTHER_CHAT), [])
        for index in range(12):
            self.store.append(LOGIN, OTHER_CHAT, item(f"q{index}", text=f"a{index}"), self.now)
        self.assertEqual(len(self.store.history(LOGIN, OTHER_CHAT)), cuoc.HISTORY_TURNS)

    def test_broken_file_or_file_of_another_login_is_reported_and_never_overwritten(self):
        path = self.store.path(LOGIN)
        path.parent.mkdir(parents=True)
        for raw in ('{"v": 1, "login": "chu@example.com", "cuoc": [{"id": "x"}]}', "rac",
                    '{"v": 1, "login": "khac@example.com", "cuoc": []}'):
            path.write_text(raw, encoding="utf-8")
            with self.subTest(raw=raw):
                with self.assertRaises(cuoc.ChatError):
                    self.store.listing(LOGIN, self.now)
                with self.assertRaises(cuoc.ChatError):
                    self.store.append(LOGIN, CHAT, item(), self.now)
                self.assertEqual(self.store.history(LOGIN, CHAT), [])
                self.assertFalse(self.store.flag(LOGIN, REF))
                self.assertEqual(path.read_text(encoding="utf-8"), raw)

    def test_flag_marks_the_turn_once(self):
        self.store.append(LOGIN, CHAT, item(), self.now)
        self.assertTrue(self.store.flag(LOGIN, REF))
        self.assertFalse(self.store.flag(LOGIN, REF))
        self.assertFalse(self.store.flag(LOGIN, "f" * 16))
        self.assertTrue(self.store.get(LOGIN, CHAT, self.now)["luot"][0]["bao_sai"])

    def test_bad_turn_is_skipped(self):
        bad = {**item(), "ghim": "../x"}
        self.store.append(LOGIN, CHAT, bad, self.now)
        self.assertEqual(self.store.listing(LOGIN, self.now), [])


class LineTests(unittest.TestCase):
    def test_chat_lines_and_chat_field_parse(self):
        self.assertEqual(web.parse(wire(type="web_chats", login=LOGIN)), cuoc.ListChats(LOGIN))
        self.assertEqual(web.parse(wire(type="web_chat", login=LOGIN, id=CHAT)), cuoc.GetChat(LOGIN, CHAT))
        self.assertEqual(web.parse(wire(type="web_chat_del", login=LOGIN, id=CHAT)), cuoc.DeleteChat(LOGIN, CHAT))
        self.assertEqual(web.parse(wire(type="web_ask", ref=REF, login=LOGIN, text="hỏi", buoc=True, cuoc=CHAT)),
                         web.Ask(REF, LOGIN, "hỏi", True, CHAT))
        self.assertEqual(web.parse(wire(type="web_ask", ref=REF, login=LOGIN, text="hỏi", cuoc=CHAT)).chat, CHAT)
        self.assertIsNone(web.parse(wire(type="web_ask", ref=REF, login=LOGIN, text="hỏi")).chat)   # trang cũ
        self.assertEqual(web.parse(wire(type="web_open", ref=REF, login=LOGIN, id="0a1b2c3d", cuoc=CHAT)).chat, CHAT)
        for line in (wire(type="web_chat", login=LOGIN, id="../../etc"), wire(type="web_chat_del", login=LOGIN),
                     wire(type="web_ask", ref=REF, login=LOGIN, text="hỏi", cuoc="ZZ"),
                     wire(type="web_ask", ref=REF, login=LOGIN, text="hỏi", cuoc=CHAT, la=1),
                     wire(type="web_open", ref=REF, login=LOGIN, id="0a1b2c3d", cuoc=7)):
            with self.subTest(line=line), self.assertRaises(ProtocolError):
                web.parse(line)


class WebChatTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                                 release_link=folder / "current", model="claude-haiku-5-5")
        self.clock = [NOW]

    def service(self, *answers, thoughts=()):
        self.answerer = FakeAnswerer(*answers, thoughts=thoughts)
        return brain.Service(self.cfg, {}, core.Memory(), clock=lambda: self.clock[0], answerer=self.answerer,
                             web_users={LOGIN: config.User("", LOGIN, "admin")})

    def ask(self, service, text="khách A còn nợ bao nhiêu", chat=CHAT, ref=REF):
        return json.loads(asyncio.run(service.web.ask(web.Ask(ref, LOGIN, text, False, chat))))

    def send(self, service, **payload):
        return json.loads(asyncio.run(cuoc.handle(service.web, web.parse(wire(**payload)))))

    def test_answer_is_recorded_before_it_goes_back_and_listed(self):
        service = self.service(answered())
        out = self.ask(service)
        self.assertEqual(out["outcome"], "answered")
        rows = self.send(service, type="web_chats", login=LOGIN)
        self.assertEqual(rows, {"v": 1, "type": "web_chat_list", "ok": True, "loi": None,
                                "cuoc": [{"id": CHAT, "tieu_de": "khách A còn nợ bao nhiêu", "sua": int(NOW * 1000), "so_cau": 1}]})
        one = self.send(service, type="web_chat", login=LOGIN, id=CHAT)["cuoc"]
        turn = one["luot"][0]
        self.assertEqual({k: turn[k] for k in ("ref", "hoi", "ket_qua", "tra_loi", "mo", "buoc", "ghim", "bao_sai")},
                         {"ref": REF, "hoi": "khách A còn nợ bao nhiêu", "ket_qua": "answered", "tra_loi": out["text"],
                          "mo": "/so-khach-v7-live.html?customer=7", "buoc": ["no_khach"], "ghim": None, "bao_sai": False})
        self.assertEqual(turn["ghi_chu"], out["notes"])
        log = json.loads((self.cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8"))
        self.assertTrue(log["cuoc"])

    def test_context_follows_the_chat_not_the_login_and_survives_a_restart(self):
        service = self.service(answered(), answered(), answered(), answered())
        self.ask(service, "khách A nợ bao nhiêu")
        self.ask(service, "khách B nợ bao nhiêu", chat=OTHER_CHAT)
        self.clock[0] += 3 * 86_400   # ba ngày sau, bộ não đã khởi động lại: mở lại cuộc đầu rồi hỏi tiếp
        again = self.service(answered())
        self.ask(again, "tháng trước thì sao")
        self.assertEqual(self.answerer.calls[0][2], [("khách A nợ bao nhiêu", "Khách A còn nợ 350.000.000 đ.")])
        self.assertEqual(again._history, {})   # có mã cuộc: ngữ cảnh đọc từ cuộc, không ghi RAM theo login

    def test_reset_inside_a_chat_cuts_the_context_and_is_kept(self):
        service = self.service(answered(), answered())
        self.ask(service)
        self.assertEqual(self.ask(service, "Câu mới")["outcome"], "reset")
        self.ask(service, "khách B")
        self.assertEqual(self.answerer.calls[1][2], [])
        turns = self.send(service, type="web_chat", login=LOGIN, id=CHAT)["cuoc"]["luot"]
        self.assertEqual([t["ket_qua"] for t in turns], ["answered", "reset", "answered"])

    def test_previous_results_are_per_chat(self):
        screen, _ = man.build(CARDS, [{"trang": "Sổ khách", "no_vnd": "1", "qua_han_vnd": "1"}])
        with_screen = model.Answer("Khách A.", "answered", body="Khách A.", man=screen, screen_args=CARDS,
                                   results=[{"trang": "Sổ khách"}], recipe=[("no_khach", {"khach_id": 7})])
        service = self.service(with_screen, answered(), answered())
        self.ask(service)
        self.ask(service, "khách B", chat=OTHER_CHAT)
        self.ask(service, "bỏ cột")
        self.assertEqual(self.answerer.previous[1], None)   # cuộc khác: không sửa màn của cuộc đầu
        self.assertIsInstance(self.answerer.previous[2], man_truoc.Previous)
        self.assertIn(f"web:{LOGIN}:{CHAT}", service._previous)
        self.assertNotIn(f"web:{LOGIN}", service._previous)

    def test_previous_results_are_kept_for_a_few_chats_per_login(self):
        service = self.service()
        kept = man_truoc.Previous((), CARDS, NOW)
        for index in range(web.MAX_CONTEXTS + 2):
            web.keep_previous(service, LOGIN, web.context_key(LOGIN, f"{index:016x}"), kept)
        web.keep_previous(service, LOGIN, web.context_key(LOGIN, None), kept)
        mine = [key for key in service._previous if key.startswith(f"web:{LOGIN}:")]
        self.assertEqual(len(mine), web.MAX_CONTEXTS)
        self.assertEqual(mine[-1], f"web:{LOGIN}:{web.MAX_CONTEXTS + 1:016x}")
        self.assertIn(f"web:{LOGIN}", service._previous)

    def test_page_without_a_chat_id_keeps_the_old_per_login_context(self):
        service = self.service(answered(), answered())
        self.ask(service, chat=None)
        self.ask(service, "tháng trước thì sao", chat=None)
        self.assertEqual(len(self.answerer.calls[1][2]), 1)
        self.assertEqual(self.send(service, type="web_chats", login=LOGIN)["cuoc"], [])

    def test_steps_and_thoughts_are_recorded_like_the_page_saw_them(self):
        service = self.service(answered(), thoughts=["Tìm khách A trước."])
        writer = _Writer()
        asyncio.run(service.web.ask(web.Ask(REF, LOGIN, "khách A", True, CHAT), writer))
        turn = self.send(service, type="web_chat", login=LOGIN, id=CHAT)["cuoc"]["luot"][0]
        self.assertEqual(turn["buoc"], ["no_khach"])
        self.assertEqual(turn["nghi"], [{"sau": 0, "chu": "Tìm khách A trước."}])

    def test_busy_and_off_are_not_turns_and_flag_marks_the_turn(self):
        service = self.service(answered())
        self.ask(service)
        self.assertTrue(json.loads(service.web.flag(web.Flag(REF, LOGIN)))["ok"])
        self.assertTrue(self.send(service, type="web_chat", login=LOGIN, id=CHAT)["cuoc"]["luot"][0]["bao_sai"])
        asyncio.run(cuoc.record(service, LOGIN, OTHER_CHAT, item(outcome="busy")))
        asyncio.run(cuoc.record(service, LOGIN, None, item()))
        self.assertEqual(len(self.send(service, type="web_chats", login=LOGIN)["cuoc"]), 1)

    def test_delete_and_errors(self):
        service = self.service(answered())
        self.ask(service)
        self.assertEqual(self.send(service, type="web_chat_del", login=LOGIN, id=CHAT)["cuoc"], [])
        self.assertEqual(self.send(service, type="web_chat", login=LOGIN, id=CHAT),
                         {"v": 1, "type": "web_chat_one", "ok": False, "loi": "khong_co", "cuoc": None})
        self.assertEqual(self.send(service, type="web_chats", login="la@example.com")["loi"], "tat")
        self.assertEqual(service.counters.snapshot(NOW)["web_cuoc_xoa"], 1)

    def test_broken_file_still_answers_and_counts(self):
        service = self.service(answered())
        path = service.chats.path(LOGIN)
        path.parent.mkdir(parents=True)
        path.write_text("rac", encoding="utf-8")
        self.assertEqual(self.ask(service)["outcome"], "answered")
        self.assertEqual(path.read_text(encoding="utf-8"), "rac")
        self.assertEqual(service.counters.snapshot(NOW)["web_cuoc_hong"], 1)
        self.assertEqual(self.send(service, type="web_chats", login=LOGIN)["loi"], "hong")

    def test_opening_a_pinned_screen_becomes_a_turn_of_the_chat(self):
        screen, _ = man.build(CARDS, [{"trang": "Sổ khách", "no_vnd": "1", "qua_han_vnd": "1"}])
        with_screen = model.Answer("Khách A.", "answered", body="Khách A.", man=screen, screen_args=CARDS,
                                   results=[{"trang": "Sổ khách"}], recipe=[("no_khach", {"khach_id": 7})])
        service = self.service(with_screen)
        service.api = webapi.WebApi(opener=Opener())
        self.ask(service)
        pin_id = json.loads(asyncio.run(ghim.handle(service.web, ghim.Pin(LOGIN, REF))))["id"]
        out = json.loads(asyncio.run(ghim.handle(service.web, ghim.Open(LOGIN, "fedcba9876543210", pin_id, False, OTHER_CHAT))))
        self.assertEqual(out["outcome"], "answered")
        turn = self.send(service, type="web_chat", login=LOGIN, id=OTHER_CHAT)["cuoc"]["luot"][0]
        self.assertEqual((turn["hoi"], turn["ghim"], turn["man"]["loai"]), ("Mở màn đã ghim: Khách A", pin_id, "the_so"))
        self.assertIn(f"web:{LOGIN}:{OTHER_CHAT}", service._previous)   # câu sau của cuộc này sửa được màn vừa mở


class _Writer:
    def write(self, data):
        pass


def brain_reply(payload, chats, turns):
    kind = payload["type"]
    if kind == "web_chats":
        return {"v": 1, "type": "web_chat_list", "ok": True, "loi": None, "cuoc": chats}
    if kind == "web_chat":
        return {"v": 1, "type": "web_chat_one", "ok": True, "loi": None,
                "cuoc": {"id": payload["id"], "tieu_de": "Khách A", "sua": 1, "luot": turns}}
    if kind == "web_chat_del":
        return {"v": 1, "type": "web_chat_list", "ok": True, "loi": None, "cuoc": []}
    return None


class ChatApiTests(unittest.TestCase):
    """API chỉ chuyển cho bộ não theo login đã giải, kiểm khuôn danh sách và từng lượt; mã cuộc đi kèm câu hỏi và mở màn ghim."""

    def setUp(self):
        self.chats = [{"id": CHAT, "tieu_de": "Khách A nợ bao nhiêu", "sua": 1764748800000, "so_cau": 2}]
        good = item(screen=None)
        self.turns = [good, {**item("câu màn"), "man": {"loai": "la"}}, {**good, "tra_loi": ""}, {**good, "luc": "x"}]
        self.brain = FakeBrain()
        inner = self.brain.__call__

        def call(payload, timeout, on_step=None):
            reply = brain_reply(payload, self.chats, self.turns)
            if reply is not None:
                self.brain.payloads.append(payload)
                return reply
            return inner(payload, timeout, on_step)

        self.hoi = v7_hoi.Hoi(call)

    def call(self, method, path, raw=b"", login=LOGIN):
        with patch.object(v7_hoi, "HOI", self.hoi):
            return api.handle(method, path, HEADERS, raw, None, port=8780, host="127.0.0.1", actor=login)

    def test_list_view_and_delete_through_the_routes(self):
        self.assertEqual(self.call("GET", "/api/v7/hoi/cuoc"), (200, {"cuoc": self.chats}))
        self.assertEqual(self.brain.payloads[-1], {"v": 1, "type": "web_chats", "login": LOGIN})
        status, body = self.call("GET", f"/api/v7/hoi/cuoc/xem?id={CHAT}", login="nv@example.com")
        self.assertEqual(status, 200)
        self.assertEqual(self.brain.payloads[-1], {"v": 1, "type": "web_chat", "id": CHAT, "login": "nv@example.com"})
        turns = body["cuoc"]["luot"]
        self.assertEqual(len(turns), 2)   # màn sai khuôn: bỏ màn, giữ chữ; chữ trống, giờ sai: bỏ lượt
        self.assertEqual({k: turns[0][k] for k in ("hoi", "ket_qua", "tra_loi", "ma", "da_bao", "buoc", "nghi", "ghim")},
                         {"hoi": "khách A nợ bao nhiêu", "ket_qua": "answered", "tra_loi": "Khách A còn nợ 350.000.000 đ.", "ma": REF,
                          "da_bao": False, "buoc": [], "nghi": [], "ghim": None})
        self.assertNotIn("man", turns[1])
        self.assertEqual(self.call("POST", "/api/v7/hoi/cuoc/xoa", json.dumps({"id": CHAT}).encode()), (200, {"cuoc": []}))
        self.assertEqual(self.brain.payloads[-1], {"v": 1, "type": "web_chat_del", "id": CHAT, "login": LOGIN})
        for method, path, raw in (("GET", "/api/v7/hoi/cuoc/xem?id=../x", b""), ("GET", "/api/v7/hoi/cuoc/xem", b""),
                                  ("GET", f"/api/v7/hoi/cuoc/xem?id={CHAT}&id={CHAT}", b""),
                                  ("POST", "/api/v7/hoi/cuoc/xoa", b'{"id": "x"}'),
                                  ("POST", "/api/v7/hoi/cuoc/xoa", json.dumps({"id": CHAT, "login": "x"}).encode())):
            with self.subTest(path=path), self.assertRaises(api.ApiError) as caught:
                self.call(method, path, raw)
            self.assertEqual((caught.exception.status, caught.exception.code), (400, "CUOC_SAI"))

    def test_question_and_pinned_screen_carry_the_chat_id(self):
        ma = self.call("POST", "/api/v7/hoi", json.dumps({"cau_hoi": "khách A", "cuoc": CHAT}).encode())[1]["ma"]
        for _ in range(200):
            if self.brain.payloads and self.brain.payloads[-1].get("ref") == ma:
                break
            time.sleep(0.01)
        self.assertEqual(self.brain.payloads[-1], {"v": 1, "type": "web_ask", "text": "khách A", "cuoc": CHAT, "ref": ma, "login": LOGIN,
                                                   "buoc": True})
        opened = self.call("POST", "/api/v7/hoi/ghim/mo", json.dumps({"id": "0a1b2c3d", "cuoc": CHAT}).encode())[1]["ma"]
        for _ in range(200):
            if self.brain.payloads[-1].get("ref") == opened:
                break
            time.sleep(0.01)
        self.assertEqual(self.brain.payloads[-1]["cuoc"], CHAT)
        for path, raw in (("/api/v7/hoi", {"cau_hoi": "a", "cuoc": "ZZ"}), ("/api/v7/hoi/ghim/mo", {"id": "0a1b2c3d", "cuoc": 1})):
            with self.subTest(path=path), self.assertRaises(api.ApiError) as caught:
                self.call("POST", path, json.dumps(raw).encode())
            self.assertEqual(caught.exception.code, "CUOC_SAI")

    def test_brain_errors_become_short_messages(self):
        for reply, code in (({"v": 1, "type": "web_chat_list", "ok": False, "loi": "tat", "cuoc": []}, "CUOC_TAT"),
                            ({"v": 1, "type": "web_chat_list", "ok": False, "loi": "hong", "cuoc": []}, "CUOC_LOI"),
                            ({"v": 1, "type": "web_chat_list", "ok": True, "loi": None, "cuoc": [{"id": "x"}]}, "CUOC_LOI"),
                            ({"v": 1, "type": "web_pinned", "ok": True}, "CUOC_LOI")):
            hoi = v7_hoi.Hoi(lambda payload, timeout, reply=reply: reply)
            with self.subTest(code=code), patch.object(v7_hoi, "HOI", hoi), self.assertRaises(api.ApiError) as caught:
                api.handle("GET", "/api/v7/hoi/cuoc", HEADERS, b"", None, port=8780, host="127.0.0.1", actor=LOGIN)
            self.assertEqual(caught.exception.code, code)
        hoi = v7_hoi.Hoi(lambda payload, timeout: {"v": 1, "type": "web_chat_one", "ok": False, "loi": "khong_co", "cuoc": None})
        with patch.object(v7_hoi, "HOI", hoi), self.assertRaises(api.ApiError) as caught:
            api.handle("GET", f"/api/v7/hoi/cuoc/xem?id={CHAT}", HEADERS, b"", None, port=8780, host="127.0.0.1", actor=LOGIN)
        self.assertEqual((caught.exception.status, caught.exception.code), (404, "CUOC_KHONG_CO"))

    def test_clean_turn_limits_thoughts_and_steps(self):
        turn = {**item(), "buoc": ["no_khach", "LA", 3], "nghi": [{"sau": 0, "chu": " a "}, {"sau": 99, "chu": "b"}, {"chu": "c"}]}
        out = v7_hoi_cuoc.clean_turn(turn)
        self.assertEqual((out["buoc"], out["nghi"]), (["no_khach"], [{"sau": 0, "chu": "a"}]))
        with self.assertRaises(ValueError):
            v7_hoi_cuoc.clean_turn({**item(), "ref": "x"})


if __name__ == "__main__":
    unittest.main()
