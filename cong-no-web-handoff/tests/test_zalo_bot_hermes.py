"""Hermes web (HERMES-WEB-01, specs/hermes-web.md): công cụ theo mã phiên, bộ trả lời Hermes với Hermes giả (kiểm số, gửi lại
một lần, tiền vào hạn mức chung, dự phòng khi Hermes tắt), kênh web chọn Hermes theo login, cấu hình. Không cần Hermes, mạng hay
model thật; khứ hồi MCP qua socket Unix thật chỉ chạy trên Linux."""

import asyncio
import copy
import http.server
import json
import os
import re
import socket
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import v7_office_mcp  # noqa: E402
from test_zalo_bot_model import ADMIN, NOW, Opener  # noqa: E402
from test_zalo_bot_web import FakeAnswerer, answered  # noqa: E402
from zalo_bot import (  # noqa: E402
    brain,
    budget,
    config,
    core,
    hermes,
    hermes_tools,
    model,
    protocol,
    tools,
    verify,
    web,
    webapi,
)

USER = config.User("", "nv@example.com", "user")
TOTALS = {"input_tokens": 1000, "output_tokens": 200, "cache_read_tokens": 0, "cache_write_tokens": 0}


class LoginOpener(Opener):
    """API giả ghi login của mỗi lời gọi (trừ đường dò vai trò)."""

    def __init__(self):
        super().__init__()
        self.logins = []

    def open(self, request, timeout=None):
        if not request.full_url.endswith("/zalo-bot-role"):
            self.logins.append(request.get_header("Tailscale-user-login"))
        return super().open(request, timeout)


def context(user=ADMIN, opener=None):
    api = webapi.WebApi(opener=opener or Opener())
    return tools.Context(api, user, now=NOW)


class SessionTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.clock = [NOW]
        self.sessions = hermes_tools.Sessions(clock=lambda: self.clock[0])

    def call(self, ticket, name, **args):
        return self.sessions.table()[name][2]({**args, "phien": ticket})

    def test_every_tool_needs_the_ticket(self):
        table = self.sessions.table()
        self.assertEqual(set(table), {tool.name for tool in tools.TOOLS} | {"tinh", "dung_man", "man_co_san", "phieu_thu_nhap", "mo_dung_cho"})
        for _text, schema, _run in table.values():
            self.assertIn("phien", schema["required"])
            self.assertEqual(schema["properties"]["phien"]["type"], "string")

    def test_wrong_old_or_closed_ticket_is_refused(self):
        ticket = self.sessions.open(context(), "khách A nợ bao nhiêu")
        for bad in ("0" * 16, "khong-phai-ma", None):
            reply = self.sessions.table()["tong_quan"][2]({"phien": bad} if bad else {})
            self.assertEqual(reply["loi"], "phien_sai")
        self.clock[0] += hermes_tools.TTL + 1
        self.assertEqual(self.call(ticket, "no_khach", khach_id=7)["loi"], "phien_sai")
        fresh = self.sessions.open(context(), "hỏi")
        self.sessions.close(fresh)
        self.assertEqual(self.call(fresh, "no_khach", khach_id=7)["loi"], "phien_sai")

    def test_tools_run_as_the_asker_and_number_results(self):
        opener = LoginOpener()
        ticket = self.sessions.open(context(USER, opener), "khách A nợ bao nhiêu")
        first = self.call(ticket, "no_khach", khach_id=7)
        second = self.call(ticket, "tinh", phep="cong", so=["350000000", "120500000"])
        self.assertEqual((first["ma"], second["ma"]), ("t1", "t2"))
        self.assertEqual(set(opener.logins), {USER.login})
        refused = self.call(ticket, "may_chay")          # công cụ quản lý: người vai trò user không gọi được
        self.assertEqual(refused["loi"], "khong_co_cong_cu_nay")
        self.assertNotIn("ma", refused)                  # lỗi không thành kết quả tN cho chỗ trống
        held = self.sessions.get(ticket)
        self.assertEqual(held.tools, ["no_khach", "tinh", "may_chay"])
        self.assertEqual(len(held.results), 2)

    def test_tool_errors_are_plain_results_so_hermes_breaker_does_not_pause_the_book_for_everyone(self):
        # Hermes đếm lỗi MCP (isError) theo cả máy chủ `so`: 3 lỗi liền nhau thì ngắt công cụ 60 giây cho mọi người hỏi.
        # Lỗi của công cụ (quá số lần tra, mã phiên sai, công cụ không có) phải đi như kết quả thường: không có cờ isError.
        ticket = self.sessions.open(context(), "khách nào hứa trả")
        for _ in range(model.MAX_TOOL_CALLS):
            self.call(ticket, "no_khach", khach_id=7)
        table = self.sessions.table()
        replies = [v7_office_mcp.handle({"jsonrpc": "2.0", "id": n, "method": "tools/call",
                                         "params": {"name": "no_khach", "arguments": {"khach_id": 7, "phien": phien}}},
                                        table, hermes_tools.SERVER)
                   for n, phien in enumerate((ticket, ticket, "0" * 16), 1)]
        for reply in replies:
            self.assertIs(reply["result"]["isError"], False)
        self.assertEqual([json.loads(reply["result"]["content"][0]["text"])["loi"] for reply in replies],
                         ["qua_so_lan_tra", "qua_so_lan_tra", "phien_sai"])

    def test_call_cap_and_open_cap(self):
        ticket = self.sessions.open(context(), "khách A nợ bao nhiêu")
        for _ in range(model.MAX_TOOL_CALLS):
            self.call(ticket, "no_khach", khach_id=7)
        self.assertEqual(self.call(ticket, "no_khach", khach_id=7)["loi"], "qua_so_lan_tra")
        for _ in range(hermes_tools.MAX_OPEN + 5):
            self.sessions.open(context(), "hỏi")
        self.assertEqual(len(self.sessions._open), hermes_tools.MAX_OPEN)


class FakeHermes:
    """Thay `hermes.http_json`: mỗi POST chạy các lần gọi công cụ định sẵn qua `Sessions` (như Hermes gọi MCP) rồi trả bản nháp;
    GET phiên trả token cộng dồn định sẵn. Phần tử là Exception thì ném ra."""

    def __init__(self, sessions, turns, totals=()):
        self.sessions = sessions
        self.turns = list(turns)
        self.totals = list(totals)
        self.requests = []
        self.ticket = None

    def __call__(self, method, url, key, body=None, *, timeout, headers=None):
        self.requests.append({"method": method, "url": url, "key": key, "body": body, "headers": headers, "timeout": timeout})
        if method == "GET":
            item = self.totals.pop(0)
            if isinstance(item, Exception):
                raise item
            return {"object": "hermes.session", "session": item}, {}
        item = self.turns.pop(0)
        if isinstance(item, Exception):
            raise item
        found = re.search(r"Mã phiên: ([0-9a-f]{16})", body["messages"][-1]["content"])
        self.ticket = found.group(1) if found else self.ticket
        calls, draft = item
        table = self.sessions.table()
        for name, args in calls:
            table[name][2]({**args, "phien": self.ticket})
        return ({"choices": [{"message": {"role": "assistant", "content": draft}}], "usage": {"prompt_tokens": 1000, "completion_tokens": 200}},
                {"x-hermes-session-id": "s1"})


class AnswererTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.budget = budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "budget.json", cap_usd=3)
        self.sessions = hermes_tools.Sessions(clock=lambda: NOW)

    def answer(self, turns, totals=(), fallback=None, user=ADMIN, screens=True, question="khách A còn nợ bao nhiêu", history=(), who=None):
        self.hermes = FakeHermes(self.sessions, turns, totals)
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=self.sessions, budget=self.budget,
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5",
                                         link_base="https://web.example", clock=lambda: NOW, fallback=fallback, http=self.hermes)
        return answerer.answer(user, question, history, screens=screens, who=who)

    def test_a_name_that_matches_no_ledger_is_said_back_but_never_with_an_amount(self):
        ask, look = "951 chuoi còn nợ bao nhiêu", [("tim_khach", {"ten": "951 chuoi"}), ("danh_sach_khach", {"toi_da": 1})]
        out = self.answer([(look, 'Không có sổ nào khớp "951 chuối".')], [TOTALS], question=ask)
        self.assertEqual((out.outcome, out.body, out.problems), ("answered", 'Không có sổ nào khớp "951 chuối".', []))
        added = [([("tim_khach", {"ten": "sổ 951"})], 'Không có sổ nào khớp "951".')]   # model thêm chữ "sổ"
        self.assertEqual(self.answer(added, [TOTALS], question="951 dua 50tr chua").outcome, "answered")
        other = '"951 chuối" còn nợ {t2.khach.0.no_vnd}.'
        self.assertEqual(self.answer([(look, other), ([], other)], [TOTALS, TOTALS], question=ask).outcome, "not_sure")

    def test_a_failed_question_already_left_behind_is_not_shown_as_waiting(self):
        for history, waits in (([("khách A nợ?", ""), ("khách B nợ?", "đáp")], False), ([("khách B nợ?", "đáp"), ("khách A nợ?", "")], True)):
            self.answer([([], "Bạn hỏi khách nào?")], [TOTALS], history=history)
            self.assertEqual(model.UNANSWERED in self.hermes.requests[0]["body"]["messages"][1]["content"], waits)
        for who, waits in (("An", True), ("Bình", False)):   # trong nhóm, câu hỏng của người khác không chờ mình
            self.answer([([], "Bạn hỏi khách nào?")], [TOTALS], history=[("[An] khách A nợ?", "")], who=who)
            self.assertEqual(model.UNANSWERED in self.hermes.requests[0]["body"]["messages"][1]["content"], waits)

    def test_a_customer_left_behind_is_asked_again_not_answered(self):
        which = "Có 2 sổ khớp. Sổ nào?"
        for before, who, outcome in ((("khách B", which), None, "not_sure"), (("khách A", which), None, "answered"),
                                     (("[An] khách B", which), "An", "not_sure"), (("[Bình] khách B", which), "An", "answered")):   # người khác hỏi xen vào thì không tính
            asked = f"[{who}] khách A tháng 10 nợ?" if who else "khách A tháng 10 nợ?"
            draft, look = "Khách {t2.ten} còn nợ {t2.no_vnd}.", [("tim_khach", {"ten": "khách A"}), ("no_khach", {"khach_id": 7})]
            out = self.answer([(look, draft), ([], draft)], [TOTALS, TOTALS], question="chuối", who=who, history=[(asked, ""), before])
            with self.subTest(before=before):
                self.assertEqual((out.outcome, "350.000.000" in out.text), (outcome, outcome == "answered"))
                self.assertEqual(model.UNANSWERED in self.hermes.requests[0]["body"]["messages"][1]["content"], (who, before[0]) == ("An", "[Bình] khách B"))

    def test_tools_then_filled_answer_with_bot_lines(self):
        out = self.answer([([("tim_khach", {"ten": "khach a"}), ("no_khach", {"khach_id": 7})], "Khách {t2.ten} còn nợ {t2.no_vnd}.")],
                          [TOTALS])
        self.assertEqual((out.outcome, out.engine), ("answered", "hermes"))
        self.assertEqual(out.text, "Khách Khách A còn nợ 350.000.000 đ.\n\nSổ: Khách A (mã 7) · số hiện tại\n"
                                   "Nguồn: Sổ khách · dữ liệu lúc 15:00 22/11\nMở: https://web.example/so-khach-v7-live.html?customer=7")
        self.assertEqual(out.tools, ["tim_khach", "no_khach"])
        post = self.hermes.requests[0]
        self.assertEqual((post["url"], post["headers"]), ("http://172.30.21.10:8642/v1/chat/completions", None))
        self.assertEqual(post["body"]["messages"][0], {"role": "system", "content": hermes.SYSTEM})
        self.assertTrue(post["body"]["messages"][1]["content"].startswith(
            f"Mã phiên: {self.hermes.ticket}\nVai trò người hỏi: quản lý\n\nHôm nay: 2026-11-22"))
        self.assertTrue(model.MIN_CALL_SECONDS <= post["timeout"] <= model.DEADLINE)
        self.assertEqual(self.hermes.requests[1]["url"], "http://172.30.21.10:8642/api/sessions/s1")
        self.assertNotIn("model_options", post["body"])   # mức nghĩ theo config.yaml của container
        self.assertEqual(out.cost_nano_usd, 1000 * 2000 + 200 * 10000)
        self.assertEqual(self.budget.spent, out.cost_nano_usd)
        self.assertEqual(self.sessions._open, {})

    def test_lists_are_printed_by_the_bot(self):
        out = self.answer([([("danh_sach_khach", {"toi_da": 1})], "Đang nợ:\n[[ke t1.khach]] {ten}: {no_vnd}")], [TOTALS], screens=False)
        self.assertEqual((out.outcome, out.problems, out.body), ("answered", [], "Đang nợ:\nKhách A: 350.000.000 đ"))
        self.assertIn(350_000_000, out.money)

    def test_group_asker_reaches_hermes_first_message_by_name(self):
        self.hermes = FakeHermes(self.sessions, [([("no_khach", {"khach_id": 7})], "Khách nợ {t1.no_vnd}.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=self.sessions, budget=self.budget,
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW,
                                         http=self.hermes)
        out = answerer.answer(ADMIN, "còn tháng trước?", [("[An] khách A?", "đáp\nSổ đã nói: Khách A (sổ 7)")], who="Bình")
        self.assertEqual(out.outcome, "answered")
        first = self.hermes.requests[0]["body"]["messages"][1]["content"]
        self.assertIn("Câu hỏi mới do [Bình] hỏi", first)
        self.assertIn(model.BOOK_NOTE, first)

    def test_tools_hermes_calls_are_reported_once_each_for_the_web_steps(self):
        self.hermes = FakeHermes(self.sessions, [([("tim_khach", {"ten": "khach a"}), ("no_khach", {"khach_id": 7})],
                                                  "Khách {t2.ten} còn nợ {t2.no_vnd}.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=self.sessions, budget=self.budget,
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW,
                                         http=self.hermes)
        seen = []
        out = answerer.answer(ADMIN, "khách A còn nợ bao nhiêu", progress=seen.append)
        self.assertEqual(out.outcome, "answered")
        self.assertEqual(seen, ["tim_khach", "no_khach"])
        self.assertEqual(self.sessions._open, {})

    def test_typed_number_is_sent_back_once_in_the_same_hermes_session(self):
        out = self.answer([([("no_khach", {"khach_id": 7})], "Khách nợ 351.000.000 đ."), ([], "Khách nợ {t1.no_vnd}.")],
                          [TOTALS, {**TOTALS, "input_tokens": 1500, "output_tokens": 300}])
        self.assertEqual(out.outcome, "answered")
        self.assertTrue(out.text.startswith("Khách nợ 350.000.000 đ."))
        again = self.hermes.requests[2]
        self.assertEqual(again["headers"], {"X-Hermes-Session-Id": "s1"})
        self.assertIn("Bộ kiểm số chặn bản nháp", again["body"]["messages"][-1]["content"])
        self.assertEqual(out.cost_nano_usd, (1000 * 2000 + 200 * 10000) + (500 * 2000 + 100 * 10000))   # chỉ phần tăng

    def test_wrong_twice_says_not_sure(self):
        out = self.answer([([("no_khach", {"khach_id": 7})], "Nợ 1 tỷ."), ([], "Nợ {t1.khong_co_vnd}.")], [TOTALS, TOTALS])
        self.assertEqual((out.outcome, out.text), ("not_sure", model.NOT_SURE))

    def test_cache_writes_charged_at_hour_price_and_missing_totals_at_input_price(self):
        out = self.answer([([], "Chưa tra được, bạn xem trên web nhé.")],
                          [{"input_tokens": 100, "output_tokens": 10, "cache_read_tokens": 1000, "cache_write_tokens": 500}])
        self.assertEqual(out.cost_nano_usd, 100 * 2000 + 10 * 10000 + 1000 * 100 + 500 * 4000)
        out = self.answer([([], "Chưa tra được, bạn xem trên web nhé.")], [OSError("down")])
        self.assertEqual(out.cost_nano_usd, 1000 * 2000 + 200 * 10000)

    def test_over_budget_does_not_call_hermes(self):
        self.budget.day, self.budget.spent = "2026-11-22", self.budget.cap
        out = self.answer([])
        self.assertEqual((out.outcome, self.hermes.requests, self.sessions._open), ("over_budget", [], {}))

    def test_hermes_down_falls_back_to_the_bot(self):
        fallback = FakeAnswerer(answered())
        out = self.answer([hermes.HermesDown("ConnectionRefusedError")], fallback=fallback)
        self.assertEqual((out.outcome, out.engine), ("answered", "bot"))
        self.assertEqual(fallback.calls[0][:2], (ADMIN.login, "khách A còn nợ bao nhiêu"))
        self.assertEqual(self.sessions._open, {})
        out = self.answer([hermes.HermesDown("x")])
        self.assertEqual((out.outcome, out.problems), ("error", ["hermes_down"]))

    def test_a_set_effort_goes_with_each_request(self):
        self.hermes = FakeHermes(self.sessions, [([], "Còn nợ.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=self.sessions, budget=self.budget,
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW,
                                         http=self.hermes, effort="medium")
        answerer.answer(ADMIN, "khách A còn nợ bao nhiêu")
        self.assertEqual(self.hermes.requests[0]["body"]["model_options"], {"reasoning_effort": "medium"})

    def test_easy_zalo_questions_go_to_the_bot_first(self):
        """12/12/2026 ("Nhanh hơn"): câu dễ trên Zalo (`cau_de`) bộ cũ trả lời, Hermes không được hỏi; web (có màn) và câu kèm ảnh vẫn
        hỏi Hermes; bộ cũ chưa chắc thì Hermes trả lời, tiền cộng cả hai."""
        unsure = model.Answer(model.NOT_SURE, "not_sure", cost_nano_usd=7)
        fallback = FakeAnswerer(answered(), unsure)
        self.hermes = FakeHermes(self.sessions, [([], "Còn nợ."), ([], "Còn nợ."), ([], "Còn nợ.")], [TOTALS] * 3)
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=self.sessions, budget=self.budget,
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW,
                                         fallback=fallback, http=self.hermes)
        out = answerer.answer(ADMIN, "khách A còn nợ bao nhiêu")
        self.assertEqual((out.engine, out.problems, self.hermes.requests), ("bot", ["cau_de"], []))
        self.assertEqual(answerer.answer(ADMIN, "khách nào nợ nhiều nhất").engine, "hermes")   # câu khó
        self.assertEqual(answerer.answer(ADMIN, "khách A còn nợ bao nhiêu", screens=True).engine, "hermes")   # web
        self.assertEqual(len(fallback.calls), 1)
        out = answerer.answer(ADMIN, "khách A còn nợ bao nhiêu")
        self.assertEqual((out.engine, out.problems), ("hermes", ["cau_de_chua_chac"]))
        self.assertEqual(out.cost_nano_usd, 1000 * 2000 + 200 * 10000 + 7)
        self.assertEqual(len(fallback.calls), 2)

    def test_when_hermes_is_full_the_bot_answers_at_once(self):
        """11/12/2026: từ 4 câu cùng lúc Hermes chậm hẳn, 8 câu quá giờ cả 8; câu quá `BUSY_MAX` do bộ cũ trả lời ngay."""
        fallback = FakeAnswerer(answered())
        self.hermes = FakeHermes(self.sessions, [([], "Còn nợ.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=self.sessions, budget=self.budget,
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW,
                                         fallback=fallback, http=self.hermes)
        for _ in range(hermes.BUSY_MAX):
            answerer.slots.acquire()   # đang có đủ số câu Hermes chạy
        out = answerer.answer(ADMIN, "khách nào nợ nhiều nhất")
        self.assertEqual((out.engine, out.problems, self.hermes.requests), ("bot", ["hermes_ban"], []))
        self.assertEqual(fallback.calls[0][:2], (ADMIN.login, "khách nào nợ nhiều nhất"))
        answerer.slots.release()
        out = answerer.answer(ADMIN, "khách nào nợ nhiều nhất")
        self.assertEqual((out.engine, len(fallback.calls)), ("hermes", 1))
        self.assertTrue(answerer.slots.acquire(blocking=False))   # câu Hermes xong thì trả chỗ

    def test_after_a_slow_or_failed_hermes_answer_the_bot_answers_for_a_while(self):
        """12/12/2026: Hermes đứng gần 5 phút, 9 câu liền "tra lâu quá"; sau câu đầu quá giờ, bộ cũ trả lời `REST_SECONDS`."""
        now = [NOW]
        fallback = FakeAnswerer(answered(), answered(), answered())
        self.hermes = FakeHermes(self.sessions, [TimeoutError(), ([], "Còn nợ."), urllib.error.HTTPError("http://x", 500, "", {}, None),
                                                 ([], "Còn nợ.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=self.sessions, budget=self.budget,
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: now[0],
                                         fallback=fallback, http=self.hermes)
        self.assertEqual(answerer.answer(ADMIN, "khách nào nợ nhiều nhất").outcome, "too_slow")
        now[0] += hermes.REST_SECONDS - 1
        out = answerer.answer(ADMIN, "khách nào nợ nhiều nhất")
        self.assertEqual((out.engine, out.problems, len(self.hermes.requests)), ("bot", ["hermes_nghi"], 1))
        now[0] += 1
        self.assertEqual(answerer.answer(ADMIN, "khách nào nợ nhiều nhất").engine, "hermes")   # hết giờ nghỉ: hỏi Hermes lại
        self.assertEqual(answerer.answer(ADMIN, "khách nào nợ nhiều nhất").outcome, "error")    # lỗi cũng cho Hermes nghỉ
        self.assertEqual(answerer.answer(ADMIN, "khách nào nợ nhiều nhất").problems, ["hermes_nghi"])
        clone = copy.copy(answerer)   # bản sao nông của câu chấm dùng chung giờ nghỉ với người hỏi thật
        self.assertEqual(clone.answer(ADMIN, "khách nào nợ nhiều nhất").problems, ["hermes_nghi"])

    def test_slow_or_broken_hermes(self):
        self.assertEqual(self.answer([TimeoutError()]).outcome, "too_slow")
        out = self.answer([urllib.error.HTTPError("http://x", 401, "", {}, None)])
        self.assertEqual((out.outcome, out.problems), ("error", ["HTTPError"]))
        self.assertEqual(self.sessions._open, {})

    def test_role_line_follows_the_web_role(self):
        self.answer([([], "Chưa tra được, bạn xem trên web nhé.")], [TOTALS], user=USER)
        first = self.hermes.requests[0]["body"]["messages"][1]["content"]
        self.assertIn("\nVai trò người hỏi: người dùng\n\n", first)
        self.assertEqual(hermes.ROLE_WORDS, {"admin": "quản lý", "user": "người dùng"})


    # Kênh Zalo chỉ hiện chữ (ZALO-BOT-01 "Zalo dùng Hermes"): `screens=False`.
    def test_web_only_tools_are_refused_and_not_counted(self):
        draft = "Khách {t1.ten} còn nợ {t1.no_vnd}."
        out = self.answer([([("tim_khach", {"ten": "khach a"}), ("dung_man", {"khoi": []}), ("phieu_thu_nhap", {}),
                             ("mo_dung_cho", {}), ("no_khach", {"khach_id": 7})], draft.replace("t1", "t2"))], [TOTALS], screens=False)
        self.assertEqual(out.outcome, "answered")
        self.assertEqual((out.man, out.viec, out.mo_them), (None, [], []))
        self.assertEqual(len(out.results), 2)   # chỉ tim_khach và no_khach thành kết quả

    def test_refusal_is_a_plain_result_and_session_flag_comes_from_screens(self):
        text_only = self.sessions.open(context(), "hỏi", text_only=True)
        for name in ("dung_man", "phieu_thu_nhap", "mo_dung_cho"):
            reply = self.call_tool(text_only, name)
            self.assertEqual(reply["loi"], "khong_co_cong_cu_nay")
        self.assertEqual(self.sessions.get(text_only).calls, 0)
        self.assertEqual(self.sessions.get(text_only).tools, [])
        web = self.sessions.open(context(), "hỏi")
        self.assertNotEqual(self.call_tool(web, "mo_dung_cho").get("loi"), "khong_co_cong_cu_nay")

    def call_tool(self, ticket, name, **args):
        return self.sessions.table()[name][2]({**args, "phien": ticket})

    def test_user_turn_says_zalo_and_web_turn_does_not(self):
        self.answer([([], "Chưa tra được, bạn xem trên web nhé.")], [TOTALS], screens=False)
        first = self.hermes.requests[0]["body"]["messages"][1]["content"]
        self.assertIn(hermes.TEXT_ONLY_LINE, first)
        self.answer([([], "Chưa tra được, bạn xem trên web nhé.")], [TOTALS])
        self.assertNotIn("Zalo", self.hermes.requests[0]["body"]["messages"][1]["content"])

    def test_system_prompt_unchanged_for_cache(self):
        self.answer([([], "Chưa tra được, bạn xem trên web nhé.")], [TOTALS], screens=False)
        self.assertEqual(self.hermes.requests[0]["body"]["messages"][0], {"role": "system", "content": hermes.SYSTEM})


class SkillPlaceholderTests(unittest.TestCase):
    """Câu mẫu trong kỹ năng Hermes web (scripts/hermes-web/skills) chỉ dùng chỗ trống mà bộ kiểm số điền được."""

    def test_skill_examples_only_cite_fields_the_checker_accepts(self):
        skills = sorted((ROOT.parent / "scripts" / "hermes-web" / "skills").glob("*/SKILL.md"))
        self.assertTrue(skills)
        seen = 0
        for path in skills:
            for line in path.read_text(encoding="utf-8").splitlines():
                for match in verify.PLACEHOLDER.finditer(line):
                    seen += 1
                    kind = verify.placeholder_kind(match.group(2).lstrip(".").split("."))   # cùng luật với verify.fill
                    if "bị chặn" in line:   # câu dạy tránh chỗ trống sai: phải thật sự bị chặn
                        self.assertIsNone(kind, (path.parent.name, match.group(0)))
                    else:
                        self.assertIsNotNone(kind, (path.parent.name, match.group(0)))
        self.assertGreater(seen, 10)


class WebChoiceTests(unittest.TestCase):
    def setUp(self):
        base = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.cfg = config.Config(enabled=True, users_file=base / "u.json", socket=base / "s.sock", state_dir=base / "state",
                                 release_link=base / "current", model="claude-sonnet-5-5")

    def test_only_logins_in_hermes_web_go_to_hermes(self):
        old, new = FakeAnswerer(answered()), FakeAnswerer(model.Answer("Hermes trả lời.", "answered", body="Hermes trả lời.",
                                                                       engine="hermes"))
        people = {ADMIN.login: config.User("", ADMIN.login, "admin"), USER.login: USER}
        service = brain.Service(self.cfg, {}, core.Memory(), clock=lambda: NOW, answerer=old, web_users=people,
                                hermes_answerer=new, hermes_logins=frozenset({ADMIN.login}))
        for login in (ADMIN.login, USER.login):
            asyncio.run(service.web.ask(web.Ask("0123456789abcdef", login, "khách A nợ bao nhiêu")))
        self.assertEqual(([call[0] for call in new.calls], [call[0] for call in old.calls]), ([ADMIN.login], [USER.login]))
        lines = [json.loads(line) for line in (self.cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8").splitlines()]
        self.assertEqual([line["bo"] for line in lines], ["hermes", "bot"])
        self.assertEqual(service.counters.snapshot(NOW), {"web_answered": 2, "web_hermes": 1})
        everyone = brain.Service(self.cfg, {}, core.Memory(), answerer=old, hermes_answerer=new, hermes_logins=frozenset({"*"}))
        self.assertIs(everyone.web_answerer(USER.login), new)
        self.assertIs(brain.Service(self.cfg, {}, core.Memory(), answerer=old).web_answerer(ADMIN.login), old)

    def test_zalo_question_follows_the_same_choice_logs_bo_and_keeps_context(self):
        old, new = FakeAnswerer(answered(), answered()), FakeAnswerer(*[model.Answer("Hermes trả lời.", "answered", body="Hermes trả lời.",
                                                                                   engine="hermes")] * 2)
        sent = []
        people = {"1111": config.User("1111", ADMIN.login, "admin"), "2222": config.User("2222", USER.login, "user")}
        service = brain.Service(self.cfg, people, core.Memory(), clock=lambda: NOW, answerer=old, hermes_answerer=new,
                                hermes_logins=frozenset({ADMIN.login}))

        async def send(commands, *, record=True):
            sent.extend(commands)
        service.send = send

        async def run():
            for who in ("1111", "2222"):
                await service.answer(people[who], protocol.Message("m" + who, who, who, int(NOW * 1000), "text", "hỏi", False))
            await service.answer(people["1111"], protocol.Message("m3", "1111", "1111", int(NOW * 1000), "text", "còn nữa", False))
        asyncio.run(run())
        self.assertEqual(([call[0] for call in new.calls], [call[0] for call in old.calls]), ([ADMIN.login] * 2, [USER.login]))
        self.assertEqual(new.calls[1][2], [("hỏi", "Hermes trả lời.")])   # hỏi nối tiếp mang ngữ cảnh sang Hermes
        self.assertFalse(any(call[4] for call in new.calls))              # screens=False: Zalo chỉ hiện chữ
        lines = [json.loads(line) for line in (self.cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8").splitlines()]
        self.assertEqual([line["bo"] for line in lines], ["hermes", "bot", "hermes"])
        self.assertEqual(service.counters.snapshot(NOW)["hermes"], 2)

    def test_zalo_hermes_down_falls_back_to_bot_counts_and_logs_bo_bot(self):
        old = FakeAnswerer(answered())
        down = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=hermes_tools.Sessions(),
                                     budget=budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "b.json", cap_usd=3),
                                     api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW,
                                     fallback=old, http=FakeHermes(hermes_tools.Sessions(), [hermes.HermesDown("x")]))
        people = {"1111": config.User("1111", ADMIN.login, "admin")}
        service = brain.Service(self.cfg, people, core.Memory(), clock=lambda: NOW, answerer=old, hermes_answerer=down,
                                hermes_logins=frozenset({ADMIN.login}))

        async def send(commands, *, record=True):
            pass
        service.send = send
        asyncio.run(service.answer(people["1111"], protocol.Message("m1", "1111", "1111", int(NOW * 1000), "text", "hỏi", False)))
        self.assertEqual(len(old.calls), 1)
        line = json.loads((self.cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8").splitlines()[0])
        self.assertEqual((line["bo"], line["outcome"]), ("bot", "answered"))
        self.assertEqual(service.counters.snapshot(NOW)["hermes_down"], 1)

    def test_zalo_image_results_go_to_hermes_as_extra_text_only(self):
        seen = []

        class Recorder:
            model = "claude-sonnet-5-5"

            def answer(self, user, question, history=(), *, extra=(), screens=False, **rest):
                seen.append((user.login, extra, screens))
                return model.Answer("Hermes trả lời.", "answered", body="Hermes trả lời.", engine="hermes", cost_nano_usd=100)

        people = {"1111": config.User("1111", ADMIN.login, "admin")}
        service = brain.Service(self.cfg, people, core.Memory(), clock=lambda: NOW, answerer=FakeAnswerer(), hermes_answerer=Recorder(),
                                hermes_logins=frozenset({ADMIN.login}))

        async def send(commands, *, record=True):
            pass
        service.send = send
        asyncio.run(service._answer(people["1111"], protocol.Message("m1", "1111", "1111", int(NOW * 1000), "text", "ảnh gì", False),
                                    extra=("ket-qua-doc-anh",), read_cost=7, images=1))
        self.assertEqual(seen, [(ADMIN.login, ("ket-qua-doc-anh",), False)])
        line = json.loads((self.cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8").splitlines()[0])
        self.assertEqual((line["bo"], line["anh"], line["cost_nano_usd"]), ("hermes", 1, 107))


class ConfigTests(unittest.TestCase):
    def users_file(self, data):
        path = Path(self.enterContext(tempfile.TemporaryDirectory())) / "u.json"
        path.write_text(json.dumps(data), encoding="utf-8")
        if os.name == "posix":
            path.chmod(0o600)
        return path

    def test_hermes_web_list(self):
        self.assertEqual(config.load_hermes_logins(self.users_file({"users": []})), frozenset())
        self.assertEqual(config.load_hermes_logins(self.users_file({"hermes_web": ["*", ADMIN.login]})), frozenset({"*", ADMIN.login}))
        for bad in ("*", [""], ["khong-phai-login"], [5]):
            with self.assertRaises(config.ConfigError):
                config.load_hermes_logins(self.users_file({"hermes_web": bad}))

    def test_hermes_url_and_key_go_together(self):
        good = {"WEBDEBIT_ZALO_BOT_HERMES_URL": "http://172.30.21.10:8642", "WEBDEBIT_ZALO_BOT_HERMES_KEY": "k" * 32}
        cfg = config.from_env(good)
        self.assertEqual((cfg.hermes_url, cfg.hermes_socket), ("http://172.30.21.10:8642", Path(config.HERMES_SOCKET_FILE)))
        self.assertNotIn("k" * 32, repr(cfg))
        self.assertEqual(config.from_env({}).hermes_url, "")
        for bad in ({"WEBDEBIT_ZALO_BOT_HERMES_URL": good["WEBDEBIT_ZALO_BOT_HERMES_URL"]},
                    {**good, "WEBDEBIT_ZALO_BOT_HERMES_URL": "http://hermes:8642"},
                    {**good, "WEBDEBIT_ZALO_BOT_HERMES_KEY": "ngan"}):
            with self.assertRaises(config.ConfigError):
                config.from_env(bad)

    def test_no_hermes_without_url_or_bot_answerer(self):
        self.assertIsNone(brain.make_hermes(config.from_env({}), object()))


class Handler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        # Đọc hết thân trước khi trả: trên Windows, đóng socket còn byte chưa đọc thì gửi RST, client nhận
        # WinError 10053 thay vì câu trả lời (test đỏ chập chờn trên windows-latest 8/12 và 9/12/2026).
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        code = 503 if self.path == "/ban" else 200
        self.send_response(code)
        self.send_header("X-Hermes-Session-Id", "s9")
        self.end_headers()
        self.wfile.write(json.dumps({"ok": self.headers["Authorization"] == "Bearer " + "k" * 32}).encode())

    def log_message(self, *args):
        pass


class HttpTests(unittest.TestCase):
    def test_reply_down_and_refused(self):
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_address[1]}"
        try:
            reply, got = hermes.http_json("POST", f"{url}/v1/chat/completions", "k" * 32, {"a": 1}, timeout=5)
            self.assertEqual((reply, got["x-hermes-session-id"]), ({"ok": True}, "s9"))
            with self.assertRaises(hermes.HermesDown):
                hermes.http_json("POST", f"{url}/ban", "k" * 32, {}, timeout=5)
        finally:
            server.shutdown()
            server.server_close()
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            closed = probe.getsockname()[1]
        with self.assertRaises(hermes.HermesDown):
            hermes.http_json("POST", f"http://127.0.0.1:{closed}/v1/chat/completions", "k" * 32, {}, timeout=5)

    def test_a_stream_that_goes_quiet_stops_at_the_deadline(self):
        """12/12/2026: Hermes đứng giữa luồng sau một dòng giữ kết nối, câu chờ 140 giây dù hạn 90: mỗi lần đọc chỉ chờ phần còn lại."""
        quiet = threading.Event()

        class Quiet(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                self.rfile.read(int(self.headers.get("Content-Length") or 0))
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.end_headers()
                for _ in range(2):   # dòng thứ hai tới sát hạn: thời hạn của `urlopen` lại tính từ đó
                    self.wfile.write(b": keepalive\n\n")
                    self.wfile.flush()
                    quiet.wait(1.5)
                quiet.wait(10)

            def log_message(self, *args):
                pass

        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Quiet)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_address[1]}/v1/chat/completions"
        try:
            started = time.monotonic()
            with self.assertRaises(TimeoutError):
                hermes.http_json("POST", url, "k" * 32, {"model": "hermes-agent", "stream": True, "messages": []}, timeout=2)
            self.assertLess(time.monotonic() - started, 3)   # trước 12/12/2026: chừng 1,5 + 2 giây
        finally:
            quiet.set()
            server.shutdown()
            server.server_close()


@unittest.skipUnless(os.name == "posix", "socket Unix chỉ có trên Linux; hao chạy Linux")
class SocketTests(unittest.TestCase):
    def test_mcp_round_trip_through_the_brain_socket(self):
        tools.reset_cache()
        base = Path(self.enterContext(tempfile.TemporaryDirectory(dir="/tmp")))
        path = str(base / "so.sock")
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        ticket = sessions.open(context(), "khách A nợ bao nhiêu")

        async def scenario():
            server = await hermes_tools.ToolSocket(sessions).start(path)
            self.assertEqual(os.stat(path).st_mode & 0o777, 0o660)
            reader, writer = await asyncio.open_unix_connection(path)
            replies = []
            for message in ({"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
                            {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "no_khach",
                                                                                            "arguments": {"khach_id": 7, "phien": ticket}}}):
                writer.write((json.dumps(message) + "\n").encode())
                await writer.drain()
                replies.append(json.loads(await reader.readline()))
            # Hermes giữ kết nối mở: đóng socket không được chờ Hermes (bộ não tắt kịp khi đổi bản phát hành).
            await asyncio.wait_for(server.close(), 5)
            self.assertEqual(await reader.read(), b"")
            return replies

        listed, called = asyncio.run(scenario())
        self.assertIn("no_khach", [tool["name"] for tool in listed["result"]["tools"]])
        self.assertEqual(json.loads(called["result"]["content"][0]["text"])["ma"], "t1")

    def test_brain_stops_while_hermes_holds_the_tool_socket(self):
        base = Path(self.enterContext(tempfile.TemporaryDirectory(dir="/tmp")))
        (base / "hw").mkdir()
        cfg = config.Config(enabled=True, users_file=base / "u.json", socket=base / "k.sock", state_dir=base / "state",
                            release_link=base / "cur", hermes_socket=base / "hw" / "so.sock")
        stand_in = type("StandIn", (), {"sessions": hermes_tools.Sessions()})()

        async def scenario():
            started: list[brain.Service] = []
            task = asyncio.create_task(brain.serve(cfg, {}, ready=started.append, hermes_answerer=stand_in))
            for _ in range(200):
                if started:
                    break
                await asyncio.sleep(0.01)
            _reader, _writer = await asyncio.open_unix_connection(str(cfg.hermes_socket))
            started[0].stop.set()
            return await asyncio.wait_for(task, 5)

        self.assertEqual(asyncio.run(scenario()), 0)
        self.assertFalse(cfg.hermes_socket.exists())


if __name__ == "__main__":
    unittest.main()
