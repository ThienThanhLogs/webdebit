"""Dịch phần nghĩ sang tiếng Việt trên trang Hỏi đáp (HOI-MAN-01 mục 6, người dùng chọn 7/12/2026; `tools/zalo_bot/nghi_dich.py`,
`web.StepWriter`). Model giả, không mạng. Dữ liệu giả."""

import asyncio
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from test_zalo_bot_model import NOW, USAGE, FakeClient  # noqa: E402
from test_zalo_bot_web import LOGIN, REF, answered  # noqa: E402
from zalo_bot import brain, budget, config, core, nghi, nghi_dich, web  # noqa: E402

M = nghi.MASK
ENGLISH = "The user wants customer A's balance. Look up the book first, then the debt."


def reply(text):
    return NS(content=[NS(type="text", text=text)], usage=USAGE)


class Writer:
    def __init__(self):
        self.lines = []

    def write(self, data):
        self.lines.append(json.loads(data))


class DichTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.budget = budget.Budget(self.dir / "budget.json", cap_usd=3)

    def test_vietnamese_or_letterless_text_is_not_sent(self):
        self.assertFalse(nghi_dich.is_vietnamese(ENGLISH))
        self.assertTrue(nghi_dich.is_vietnamese("Người hỏi muốn biết khách A còn nợ bao nhiêu: tìm sổ trước."))
        self.assertTrue(nghi_dich.is_vietnamese(f"{M} 12/2026"))
        client = FakeClient()
        dich = nghi_dich.Dich(client, self.budget, clock=lambda: NOW)
        self.assertEqual(dich("Tìm sổ khách trước, rồi xem nợ."), ("Tìm sổ khách trước, rồi xem nợ.", 0))
        self.assertEqual(client.requests, [])

    def test_english_goes_to_haiku_once_and_the_cost_counts_against_the_daily_cap(self):
        client = FakeClient(reply("Người hỏi muốn biết số dư của khách A. Tìm sổ trước, rồi xem nợ."))
        dich = nghi_dich.Dich(client, self.budget, clock=lambda: NOW)
        text, spent = dich(ENGLISH)
        self.assertEqual(text, "Người hỏi muốn biết số dư của khách A. Tìm sổ trước, rồi xem nợ.")
        self.assertEqual(spent, budget.cost(nghi_dich.MODEL, {"input_tokens": 1000, "output_tokens": 200}))
        self.assertEqual(self.budget.spent, spent)
        [request] = client.requests
        self.assertEqual((request["model"], request["messages"]), (nghi_dich.MODEL, [{"role": "user", "content": ENGLISH}]))
        self.assertIn("•••", request["system"])

    def test_error_empty_reply_or_spent_cap_keep_the_original(self):
        class Broken:
            def __init__(self):
                self.messages = self

            def create(self, **kwargs):
                raise TimeoutError("chậm")

        self.assertEqual(nghi_dich.Dich(Broken(), self.budget, clock=lambda: NOW)(ENGLISH), (ENGLISH, 0))
        self.assertEqual(nghi_dich.Dich(FakeClient(reply("  ")), self.budget, clock=lambda: NOW)(ENGLISH)[0], ENGLISH)
        self.budget.spent = self.budget.cap
        self.budget.day = "2026-11-22"
        client = FakeClient()
        self.assertEqual(nghi_dich.Dich(client, self.budget, clock=lambda: NOW)(ENGLISH), (ENGLISH, 0))
        self.assertEqual(client.requests, [])


class StepWriterTests(unittest.TestCase):
    def test_a_step_reported_while_a_thought_is_translating_waits_behind_it(self):
        writer = Writer()
        holder = {}

        def slow(text):
            # Hermes báo bước từ luồng khác trong lúc đoạn nghĩ đang dịch: bước phải đứng sau đoạn nghĩ.
            holder["steps"].note("tim_khach")
            holder["steps"].flush()
            holder["during"] = list(writer.lines)
            return "Tìm sổ khách trước.", 7

        async def scenario():
            steps = web.StepWriter(REF, writer, slow)
            holder["steps"] = steps
            steps.think(ENGLISH)
            steps.flush(final=True)
            return steps

        steps = asyncio.run(scenario())
        self.assertEqual(holder["during"], [])   # chỗ đoạn nghĩ còn trống: chưa ghi gì, kể cả bước đến sau
        self.assertEqual(writer.lines, [{"v": 1, "type": "web_step", "ref": REF, "tool": "nghi", "chu": "Tìm sổ khách trước."},
                                        {"v": 1, "type": "web_step", "ref": REF, "tool": "tim_khach"}])
        self.assertEqual(steps.thoughts, [{"sau": 0, "chu": "Tìm sổ khách trước."}])
        self.assertEqual(steps.cost_nano_usd, 7)

    def test_translation_is_masked_again_and_a_broken_translator_shows_the_original(self):
        def broken(text):
            raise RuntimeError("x")

        async def scenario():
            writer = Writer()
            steps = web.StepWriter(REF, writer, lambda text: ("Khách còn nợ 350.000.000 đ, xem sổ 7.", 1))
            steps.think(ENGLISH)
            other = web.StepWriter(REF, writer, broken)
            other.think(ENGLISH)
            return steps, other

        steps, other = asyncio.run(scenario())
        self.assertEqual([held["chu"] for held in steps.thoughts], [f"Khách còn nợ {M} đ, xem sổ 7."])
        self.assertEqual([held["chu"] for held in other.thoughts], [ENGLISH])

    def test_final_flush_skips_a_slot_still_empty(self):
        writer = Writer()

        async def scenario():
            steps = web.StepWriter(REF, writer)
            steps.lines.append(None)        # như một đoạn nghĩ chưa dịch xong lúc câu trả lời đã có
            steps.note("no_khach")
            steps.flush()
            before = list(writer.lines)
            steps.flush(final=True)
            return before

        self.assertEqual(asyncio.run(scenario()), [])
        self.assertEqual([line["tool"] for line in writer.lines], ["no_khach"])


class ServiceTests(unittest.TestCase):
    def test_service_translates_thinking_and_logs_the_cost_with_the_question(self):
        root = Path(tempfile.mkdtemp())
        cfg = config.Config(enabled=True, users_file=root / "u.json", socket=root / "s.sock", state_dir=root / "state",
                            release_link=root / "current", model="claude-haiku-5-5")

        class Thinker:
            def answer(self, user, question, history=(), *, progress=None, think=None, **kwargs):
                think(ENGLISH)
                progress("tim_khach")
                return answered()

        service = brain.Service(cfg, {}, core.Memory(), clock=lambda: NOW, answerer=Thinker(),
                                web_users={LOGIN: config.User("", LOGIN, "admin")}, dich=lambda text: ("Tìm sổ khách trước.", 5))
        logged = []
        service.write_log = lambda entry, now: logged.append(entry)
        writer = Writer()
        body = asyncio.run(service.web.ask(web.Ask(REF, LOGIN, "khách A nợ bao nhiêu", True), writer))
        self.assertEqual(json.loads(body)["outcome"], "answered")
        self.assertEqual([line.get("chu") for line in writer.lines], ["Tìm sổ khách trước.", None])
        self.assertEqual(logged[-1]["cost_nano_usd"], answered().cost_nano_usd + 5)


if __name__ == "__main__":
    unittest.main()
