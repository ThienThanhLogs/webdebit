"""Ngữ cảnh hỏi tiếp trên Zalo (ZALO-BOT-01 "Ngữ cảnh hỏi tiếp trên Zalo", 11/12/2026): ngữ cảnh chung cả nhóm; lượt lưu kèm sổ đã tra;
nhóm ghi người hỏi; trích câu trả lời cũ thì lượt đó đứng cuối. Bộ trả lời giả, dữ liệu giả."""

import asyncio
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import brain, config, core, model, protocol  # noqa: E402

NOW = 1_800_000_000.0
OWNER = config.User("1111", "chu@example.com", "admin")
GROUP = config.User("g:7777", "chu@example.com", "admin")
FOOTER = "Sổ: Khách A (mã 12) · tháng 11/2026\nNguồn: so-khach · dữ liệu lúc 09:00 11/12\nMở: https://x.example"


def message(msg_id, text, *, frm="3333", name=None, group=True, quote=None):
    thread = "7777" if group else frm
    return protocol.Message(msg_id, thread, frm, int(NOW * 1000), "text", text, False, group, name,
                            quote=protocol.Quote("999", quote) if quote else None)


def make_service(record):
    folder = Path(tempfile.mkdtemp())
    cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                        release_link=folder / "current", model="claude-sonnet-5-5")

    def answer(user, question, history, **kwargs):
        record.append((question, list(history), kwargs))
        return model.Answer(f"đáp {question}", "answered", body=f"đáp {question}", footer=FOOTER if "khách A" in question else "")

    service = brain.Service(cfg, {"1111": OWNER}, core.Memory(greeted={"g:7777"}), clock=lambda: NOW, answerer=NS(answer=answer),
                            groups={"7777": GROUP})
    return service


def ask(service, user, msg):
    asyncio.run(service.answer(user, msg))


class BooksSaidTests(unittest.TestCase):
    def test_footer_book_lines_become_sổ_đã_nói_without_money(self):
        self.assertEqual(model.books_said(FOOTER), "Sổ đã nói: Khách A (sổ 12) · tháng 11/2026")
        self.assertEqual(model.books_said("Sổ: Khách B (mã 7)\nSổ: Khách C (mã 8) · năm 2026"),
                         "Sổ đã nói: Khách B (sổ 7)\nSổ đã nói: Khách C (sổ 8) · năm 2026")
        self.assertEqual(model.books_said("Nguồn: x · dữ liệu lúc 09:00\nKỳ: tháng 11/2026 (so-khach)"), "")

    def test_with_history_adds_notes_only_when_needed(self):
        plain = model.with_history("hỏi", [("a", "b")], NOW)
        self.assertNotIn(model.BOOK_NOTE, plain)
        self.assertNotIn("[An]", plain)
        full = model.with_history("hỏi", [("[An] a", "b\nSổ đã nói: K (sổ 1)")], NOW, None, (), asker="An")
        self.assertIn(model.BOOK_NOTE, full)
        self.assertIn("Hỏi: [An] a", full)
        self.assertIn("do [An] hỏi", full)
        self.assertNotIn(model.FOLLOW_NOTE, full)   # chưa có lượt nào được hỏi tiếp: không nói "ưu tiên lượt cuối"


class ContextTests(unittest.TestCase):
    def test_history_carries_the_book_and_follow_up_gets_it_in_private_chat_too(self):
        record = []
        service = make_service(record)
        ask(service, OWNER, message("p1", "nợ khách A tháng này?", frm="1111", group=False))
        ask(service, OWNER, message("p2", "tháng trước nữa?", frm="1111", group=False))
        self.assertEqual(record[1][1], [("nợ khách A tháng này?", "đáp nợ khách A tháng này?\nSổ đã nói: Khách A (sổ 12) · tháng 11/2026")])
        self.assertEqual(record[1][2], {})   # chat riêng: không có người hỏi

    def test_group_turns_name_the_asker_never_the_zalo_id(self):
        record = []
        service = make_service(record)
        ask(service, GROUP, message("m1", "nợ khách A?", frm="3333", name="An"))
        ask(service, GROUP, message("m2", "khách B thì sao", frm="4444"))
        ask(service, GROUP, message("m3", "còn khách đó?", frm="3333", name="An"))
        self.assertEqual(record[0][2], {"who": "An"})
        self.assertEqual(record[1][2], {"who": "Người 2"})
        self.assertEqual(record[2][2], {"who": "An"})
        history = record[2][1]
        self.assertEqual([asked for asked, _said in history], ["[An] nợ khách A?", "[Người 2] khách B thì sao"])
        self.assertNotIn("3333", repr(record))
        self.assertNotIn("4444", repr(record))

    def test_names_keep_square_brackets_out_of_the_tag(self):
        service = make_service([])
        self.assertEqual(service.label(message("m", "x", name="A [x] B")), "A x B")

    def test_quoting_an_old_answer_moves_that_turn_last_even_after_others_asked(self):
        record = []
        service = make_service(record)
        ask(service, GROUP, message("m1", "nợ khách A?", frm="3333", name="An"))
        service.brain.memory.bot_asks["b1"] = "m1"
        service.brain.memory.bot_msgs["b1"] = int(NOW)
        ask(service, GROUP, message("m2", "khách B thì sao", frm="4444", name="Bình"))
        ask(service, GROUP, message("m3", "tháng trước?", frm="3333", name="An", quote="b1"))
        asked = [turn[0] for turn in record[2][1]]
        self.assertEqual(asked, ["[Bình] khách B thì sao", "[An] nợ khách A?" + model.FOLLOW_MARK])
        self.assertIn(model.FOLLOW_NOTE, model.with_history("q", record[2][1], NOW))
        ask(service, GROUP, message("m4", "tháng trước?", frm="3333", name="An"))
        self.assertEqual([turn[0] for turn in record[3][1]][-1], "[An] tháng trước?")   # không trích: giữ thứ tự thời gian

    def test_quote_of_unknown_answer_keeps_time_order(self):
        record = []
        service = make_service(record)
        ask(service, GROUP, message("m1", "nợ khách A?", frm="3333", name="An"))
        ask(service, GROUP, message("m2", "khách B thì sao", frm="4444", name="Bình"))
        ask(service, GROUP, message("m3", "hỏi", frm="3333", name="An", quote="khong-biet"))
        self.assertEqual([turn[0] for turn in record[2][1]], ["[An] nợ khách A?", "[Bình] khách B thì sao"])
        self.assertNotIn(model.FOLLOW_NOTE, model.with_history("q", record[2][1], NOW))

    def test_flagged_turn_stays_in_context_with_the_complaint(self):
        record = []
        service = make_service(record)
        ask(service, GROUP, message("m1", "nợ khách A?", frm="3333", name="An"))
        service.brain.memory.bot_asks["b1"] = "m1"
        service.brain.memory.bot_msgs["b1"] = int(NOW)
        flag = message("f1", "sai, khách này trả rồi", frm="3333", name="An", quote="b1")
        service.on_line(json.dumps({"v": 1, "type": "message", "msg_id": "f1", "thread_id": "7777", "from_id": "3333", "ts": int(NOW * 1000),
                                    "kind": "text", "text": flag.text, "thread_type": "group", "quote": {"owner_id": "999", "msg_id": "b1"}}).encode())
        ask(service, GROUP, message("m2", "còn tháng trước?", frm="3333", name="An"))
        said = record[1][1][0][1]
        self.assertIn("(Người hỏi báo câu trả lời này sai: sai, khách này trả rồi)", said)
        self.assertIn("Sổ đã nói: Khách A (sổ 12)", said)

    def test_sent_line_with_a_ref_links_the_answer_but_a_page_send_does_not(self):
        service = make_service([])
        commands, _ = service.brain.reply(message("m1", "hỏi"), "đáp", NOW)
        ref = json.loads(commands[0])["ref"]
        service.on_line(json.dumps({"v": 1, "type": "sent", "ref": ref, "ok": True, "msg_id": "b9"}).encode())
        self.assertEqual(service.brain.memory.bot_asks, {"b9": "m1"})
        waiter = NS(done=lambda: False, set_result=lambda event: None)
        commands, _ = service.brain.reply(message("m2", "hỏi"), "đáp", NOW)
        ref = json.loads(commands[0])["ref"]
        service.waiting[ref] = waiter
        service.on_line(json.dumps({"v": 1, "type": "sent", "ref": ref, "ok": True, "msg_id": "b10"}).encode())
        self.assertNotIn("b10", service.brain.memory.bot_asks)


if __name__ == "__main__":
    unittest.main()
