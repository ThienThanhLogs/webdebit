"""Tra trước khi gọi model (`tools/zalo_bot/tra_truoc.py`, specs/hoi-web.md): câu hỏi nêu "(sổ N)" (chọn khách bằng "@") thì bot
tra `no_khach` của sổ đó trước, model nhận kết quả ở mã tN ngay lượt đầu và trả lời không cần lượt tra. Vòng bot và phiên Hermes,
trần 8 lần tra, kết quả dùng lại của câu trước, ghim màn, hạn mức ngày, nhật ký kênh web. Dữ liệu giả."""

import asyncio
import json
import sys
import tempfile
import unittest
import urllib.error
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import v7_office_mcp  # noqa: E402
from test_zalo_bot_hermes import TOTALS, FakeHermes, context  # noqa: E402
from test_zalo_bot_man import BOARD, TABLE  # noqa: E402
from test_zalo_bot_model import ADMIN, DATA, NOW, FakeClient, Opener, final, tool_use  # noqa: E402
from test_zalo_bot_web import LOGIN, REF, FakeAnswerer  # noqa: E402
from zalo_bot import (  # noqa: E402
    brain,
    budget,
    config,
    core,
    ghim,
    hermes,
    hermes_tools,
    man_truoc,
    model,
    tools,
    tra_truoc,
    web,
    webapi,
)

QUESTION = "Khách A (sổ 7) còn nợ bao nhiêu"
CARD = {"loai": "the_so", "tieu_de": "Khách A", "o": [{"cho": "t1.no_vnd", "nhan": "Còn nợ"}]}


class MissingOpener(Opener):
    """API giả: đường không có dữ liệu trả 404 như web thật (sổ không có)."""

    def open(self, request, timeout=None):
        parts = urllib.parse.urlsplit(request.full_url)
        known = parts.path + (f"?{parts.query}" if parts.query else "")
        if parts.path != "/api/v7/admin/zalo-bot-role" and known not in DATA:
            self.paths.append(parts.path)
            raise urllib.error.HTTPError(request.full_url, 404, "", {}, None)
        return super().open(request, timeout)


class LookupTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()

    def test_books_are_the_picked_ids_in_order_without_repeats(self):
        self.assertEqual(tra_truoc.books("so KHÁCH A (sổ 7) với KHACH B (SỔ 9), rồi (sổ 7)"), [7, 9])
        self.assertEqual(tra_truoc.books("A (sổ 1), B (sổ 2), C (sổ 3)"), [1, 2])            # tối đa MAX_BOOKS
        for text in ("khách A sổ 7 nợ bao nhiêu", "sổ (7)", "(sổ bảy)", "(sổ 7a)", "(sổ 1234567890)", "khách A nợ bao nhiêu"):
            self.assertEqual(tra_truoc.books(text), [], text)

    def test_run_skips_books_that_fail_and_books_the_previous_answer_already_looked_up(self):
        ctx = tools.Context(webapi.WebApi(opener=MissingOpener()), ADMIN, now=NOW)
        ready = tra_truoc.run(ctx, "Khách A (sổ 7) và (sổ 5)")
        self.assertEqual([lookup.args for lookup in ready], [{"khach_id": 7}])                # sổ 5 không có: model tự tra
        self.assertEqual((ready[0].result["ten"], ready[0].result["no_vnd"]), ("Khách A", "350000000"))
        self.assertEqual(tra_truoc.run(ctx, QUESTION, [("no_khach", {"khach_id": 7})]), [])
        self.assertEqual(len(tra_truoc.run(ctx, QUESTION, [("no_theo_thang", {"khach_id": 7}), ("no_khach", {"khach_id": 9})])), 1)


class BotLoopTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.budget = budget.Budget(Path(tempfile.mkdtemp()) / "budget.json", cap_usd=3)
        self.opener = MissingOpener()

    def answerer(self, client):
        return model.Answerer(client, model="claude-sonnet-5-5", effort="medium", budget=self.budget,
                              api=webapi.WebApi(opener=self.opener), link_base="", clock=lambda: NOW)

    def test_picked_book_is_looked_up_before_the_model_so_one_call_answers(self):
        client = FakeClient(final("Khách {t1.ten} còn nợ {t1.no_vnd}, quá hạn {t1.qua_han_vnd}."))
        seen = []
        out = self.answerer(client).answer(ADMIN, QUESTION, link_base="", screens=True, progress=seen.append)
        self.assertEqual((out.outcome, out.steps, out.prefetched, len(client.requests)), ("answered", 1, 1, 1))
        self.assertTrue(out.text.startswith("Khách Khách A còn nợ 350.000.000 đ, quá hạn 120.500.000 đ.\n\nSổ: Khách A (mã 7)"),
                        out.text)
        self.assertEqual((out.tools, seen, out.recipe), (["no_khach"], ["no_khach"], [("no_khach", {"khach_id": 7})]))
        first = client.requests[0]["messages"][0]["content"]
        self.assertTrue(first.startswith(model.today_line(NOW) + "\n\nBot đã tra sẵn sổ người hỏi chọn"), first)
        self.assertIn('{"ma": "t1", ', first)
        self.assertIn('"no_vnd": "350000000"', first)
        self.assertIn("Kết quả tra tiếp có mã từ t2.", first)
        self.assertTrue(first.endswith(f"\n\nCâu hỏi mới: {QUESTION}"))

        plain = FakeClient(final("Chưa tra được."))
        self.answerer(plain).answer(ADMIN, "khách A còn nợ bao nhiêu", link_base="", screens=True)
        self.assertEqual(plain.requests[0]["messages"][0]["content"], f"{model.today_line(NOW)}\n\nkhách A còn nợ bao nhiêu")

    def test_lookups_made_ahead_count_toward_the_cap_and_new_results_follow_them(self):
        client = FakeClient(tool_use(*[("no_khach", {"khach_id": 7})] * 7), final("Chưa tra được."))
        out = self.answerer(client).answer(ADMIN, "so Khách A (sổ 7) với KHACH B (sổ 9)", link_base="", screens=True)
        replies = [json.loads(block["content"]) for block in client.requests[1]["messages"][-1]["content"]]
        self.assertEqual([reply.get("ma") for reply in replies[:6]], ["t3", "t4", "t5", "t6", "t7", "t8"])
        self.assertEqual(replies[6]["loi"], "qua_so_lan_tra")          # 2 lần tra sẵn + 6 lần của model = trần 8
        self.assertEqual((out.prefetched, len(out.tools), out.recipe[:2]),
                         (2, 9, [("no_khach", {"khach_id": 7}), ("no_khach", {"khach_id": 9})]))

    def test_no_lookup_ahead_when_the_day_budget_is_spent(self):
        self.budget.day, self.budget.spent = "2026-11-22", self.budget.cap
        idle = FakeClient()
        out = self.answerer(idle).answer(ADMIN, QUESTION, link_base="", screens=True)
        self.assertEqual((out.outcome, out.prefetched, out.tools, idle.requests), ("over_budget", 0, [], []))
        self.assertNotIn("/api/v7/dashboard/debt", self.opener.paths)

    def test_follow_up_puts_the_lookup_after_the_reused_results_and_skips_a_book_already_looked_up(self):
        previous = man_truoc.Previous((BOARD,), TABLE, NOW - 60, (("tong_quan", {}),))
        client = FakeClient(final("Khách {t2.ten} còn nợ {t2.no_vnd}."))
        out = self.answerer(client).answer(ADMIN, "còn Khách A (sổ 7)?", [("ai nợ nhiều nhất", "Ba khách.")], link_base="",
                                           screens=True, previous=previous)
        self.assertEqual((out.outcome, out.reused, out.prefetched, len(out.results), len(out.recipe)), ("answered", 1, 1, 2, 2))
        first = client.requests[0]["messages"][0]["content"]
        self.assertIn("kết quả mới có mã từ t3.", first)
        self.assertIn('{"ma": "t2", ', first)
        self.assertLess(first.index("Kết quả tra của câu trước"), first.index("Bot đã tra sẵn"))
        self.assertLess(first.index("Bot đã tra sẵn"), first.index("Câu hỏi mới: còn Khách A (sổ 7)?"))

        again = man_truoc.Previous(tuple(out.results), TABLE, NOW - 30, tuple(out.recipe))
        client = FakeClient(final("Khách {t2.ten} quá hạn {t2.qua_han_vnd}."))
        out = self.answerer(client).answer(ADMIN, "Khách A (sổ 7) quá hạn bao nhiêu", [("còn Khách A (sổ 7)?", "Còn nợ.")],
                                           link_base="", screens=True, previous=again)
        self.assertEqual((out.outcome, out.prefetched, out.tools), ("answered", 0, []))
        self.assertNotIn("Bot đã tra sẵn", client.requests[0]["messages"][0]["content"])

    def test_screen_built_from_the_lookup_can_be_pinned_and_replayed(self):
        client = FakeClient(tool_use(("dung_man", CARD)), final("Khách {t1.ten} còn nợ {t1.no_vnd}."))
        out = self.answerer(client).answer(ADMIN, QUESTION, link_base="", screens=True)
        self.assertEqual((out.outcome, out.man["o"][0]["gia_tri"]), ("answered", 350000000))
        recipe = ghim.recipe_of(out)
        self.assertEqual(recipe.calls, (("no_khach", {"khach_id": 7}),))
        screen, names, _results = ghim.replay(webapi.WebApi(opener=Opener()), ADMIN, None, recipe, NOW)
        self.assertEqual((names, screen["o"]), (["no_khach"], out.man["o"]))


class HermesTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.sessions = hermes_tools.Sessions(clock=lambda: NOW)

    def test_hermes_session_opens_with_the_lookup_and_answers_without_a_tool_call(self):
        fake = FakeHermes(self.sessions, [([], "Khách {t1.ten} còn nợ {t1.no_vnd}.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=self.sessions,
                                         budget=budget.Budget(Path(tempfile.mkdtemp()) / "b.json", cap_usd=3),
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW, http=fake)
        seen = []
        out = answerer.answer(ADMIN, QUESTION, link_base="", screens=True, progress=seen.append)
        self.assertEqual((out.outcome, out.engine, out.prefetched), ("answered", "hermes", 1))
        self.assertTrue(out.text.startswith("Khách Khách A còn nợ 350.000.000 đ.\n\nSổ: Khách A (mã 7)"), out.text)
        self.assertEqual((out.tools, seen, out.recipe), (["no_khach"], ["no_khach"], [("no_khach", {"khach_id": 7})]))
        first = fake.requests[0]["body"]["messages"][-1]["content"]
        self.assertIn("Bot đã tra sẵn sổ người hỏi chọn", first)
        self.assertIn('{"ma": "t1", ', first)
        self.assertEqual(self.sessions._open, {})

    def test_lookups_made_ahead_count_toward_the_session_cap(self):
        ctx = context()
        ready = tra_truoc.run(ctx, QUESTION)
        ticket = self.sessions.open(ctx, QUESTION, [ready[0].result], [("no_khach", ready[0].args)], ["no_khach"])
        run = self.sessions.table()["no_khach"][2]
        replies = [run({"khach_id": 7, "phien": ticket}) for _ in range(model.MAX_TOOL_CALLS - 1)]
        self.assertEqual(replies[0]["ma"], "t2")
        with self.assertRaises(v7_office_mcp.ToolError) as caught:
            run({"khach_id": 7, "phien": ticket})
        self.assertEqual(json.loads(str(caught.exception))["loi"], "qua_so_lan_tra")
        self.assertEqual(self.sessions.get(ticket).tools, ["no_khach"] * (model.MAX_TOOL_CALLS + 1))


class WebLogTests(unittest.TestCase):
    def test_web_log_counts_the_lookups_made_ahead(self):
        folder = Path(tempfile.mkdtemp())
        cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                            release_link=folder / "current", model="claude-haiku-5-5")
        reply = model.Answer("a", "answered", body="a", tools=["no_khach"], results=[{"ten": "Khách A"}],
                             recipe=[("no_khach", {"khach_id": 7})], prefetched=1)
        service = brain.Service(cfg, {}, core.Memory(), clock=lambda: NOW, answerer=FakeAnswerer(reply),
                                web_users={LOGIN: config.User("", LOGIN, "admin")})
        asyncio.run(service.web.ask(web.Ask(REF, LOGIN, QUESTION)))
        line = json.loads((cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8").splitlines()[0])
        self.assertEqual((line["tra_truoc"], line["tools"], line["ket_qua_truoc"]), (1, ["no_khach"], 0))


if __name__ == "__main__":
    unittest.main()
