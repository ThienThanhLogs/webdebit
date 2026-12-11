"""Báo sai trên Zalo (ZALO-BOT-01 "Báo sai trên Zalo", 11/12/2026): trích tin của bot kèm "sai…" → một dòng nhật ký `flagged` gắn
đúng câu bị chê, đáp "Đã ghi, cảm ơn." không qua model và bộ lọc. Dữ liệu giả, không cần Zalo hay mạng."""

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import config, core, protocol  # noqa: E402

NOW = 1_800_000_000.0
USER = config.User("1111", "chu@example.com", "admin")
GROUP = config.User("g:7777", "chu@example.com", "admin")


def msg(msg_id, text, *, group=True, quote=None, mentions=(), frm="3333", ts=NOW, kind="text"):
    thread = "7777" if group else frm
    return protocol.Message(msg_id, thread, frm, int(ts * 1000), kind, text, False, group, mentions=tuple(mentions),
                            quote=protocol.Quote("999", quote) if quote else None)


def brain():
    made = core.Brain({"1111": USER}, enabled=True, memory=core.Memory(greeted={"g:7777", "1111"}), run_id="t", groups={"7777": GROUP},
                      answering=True)
    made.own_id = "999"
    return made


def answer(made, question, text="trả lời", now=NOW):
    """Bot trả lời `question` và kênh báo mã tin đã gửi (b-<mã câu hỏi>)."""
    commands, _ = made.reply(question, text, now)
    for command in commands:
        made.bot_sent("b-" + question.msg_id, now, json.loads(command)["ref"])
    return commands


class FlagWordsTests(unittest.TestCase):
    def test_start_of_text_decides(self):
        for text in ("sai", "Sai rồi", "SAI, khách này trả rồi", "chưa đúng", "Không đúng nhé", "  sai.", "- sai", "ko đúng", "k đúng!",
                     "không đúng, khách trả rồi", "chưa đúng: phải 3 sổ", "chua dung", "khong dung", "ko dung", "sai roi"):
            self.assertTrue(core.flag_words(msg("m", text)), text)
        for text in ("Sài Gòn còn nợ bao nhiêu?", "sái", "sải", "không dùng tháng 11 thì sao", "chưa dùng mã sổ", "Không dừng ở đó",
                     "không đúng hạn thì sao", "chưa đúng hạn nhé", "saigon", "khách này sai", "đúng rồi", "chưa chắc", "không", "sai1",
                     "khong dung thang 11", "chua dung ma so", "không đúng thì sao nhỉ"):
            self.assertFalse(core.flag_words(msg("m", text)), text)
        self.assertFalse(core.flag_words(msg("m", "chua dung, nhưng còn nợ không?")))   # tin có dấu: không nhận kiểu không dấu

    def test_mention_before_the_words_is_dropped(self):
        text = "@Bot sai rồi"
        self.assertTrue(core.flag_words(msg("m", text, mentions=[protocol.Mention("999", 0, 4)])))
        self.assertTrue(core.flag_words(msg("m", text)))   # không có thông tin nhắc tên: bỏ "@từ" đầu câu


class FlagFlowTests(unittest.TestCase):
    def test_group_flag_quotes_a_bot_message_and_links_the_question(self):
        made = brain()
        answer(made, msg("q1", "nợ khách A?"))
        out = made.on_message(msg("f1", "sai, khách này trả rồi", quote="b-q1"), NOW + 5)
        self.assertEqual(out.counter, "zalo_flagged")
        self.assertIsNone(out.ask)
        self.assertEqual([json.loads(c)["text"] for c in out.commands], [core.FLAG_ACK])
        self.assertEqual(out.log, {"login": "chu@example.com", "msg_id": "q1", "flag_msg_id": "f1", "bot_msg_id": "b-q1", "kind": "text",
                                   "outcome": "flagged", "ghi_chu": "sai, khách này trả rồi", "from_id": "3333", "replies": 1,
                                   "group_id": "7777"})

    def test_group_flag_without_bot_quote_is_ordinary_chat(self):
        made = brain()
        answer(made, msg("q1", "nợ khách A?"))
        self.assertNotEqual(made.on_message(msg("f1", "sai rồi"), NOW + 5).counter, "zalo_flagged")
        self.assertNotEqual(made.on_message(msg("f2", "sai rồi", quote="khong-phai-tin-bot"), NOW + 6).counter, "zalo_flagged")

    def test_other_words_after_a_quote_go_the_usual_way(self):
        made = brain()
        answer(made, msg("q1", "nợ khách A?"))
        self.assertEqual(made.on_message(msg("f1", "cảm ơn", quote="b-q1"), NOW + 5).counter, "ask")

    def test_flag_skips_the_sender_cap_and_does_not_charge_it(self):
        made = brain()
        answer(made, msg("q1", "nợ khách A?"))
        for _ in range(core.SENDER_MAX):
            made.answering_to(msg("x", "hỏi"), NOW)
        self.assertTrue(made.capped(msg("x", "hỏi"), NOW))
        out = made.on_message(msg("f1", "sai", quote="b-q1"), NOW + 1)
        self.assertEqual(out.counter, "zalo_flagged")
        self.assertEqual(len(made._answers["7777:3333"]), core.SENDER_MAX)

    def test_ack_follows_group_fixed_window_and_still_logs(self):
        made = brain()
        answer(made, msg("q1", "nợ khách A?"))
        first = made.on_message(msg("f1", "sai", quote="b-q1"), NOW + 1)
        second = made.on_message(msg("f2", "sai nữa", quote="b-q1"), NOW + 2)
        self.assertEqual(len(first.commands), 1)
        self.assertEqual((second.counter, second.commands, second.log["outcome"], second.log["replies"]), ("zalo_flagged", [], "flagged", 0))

    def test_ack_pace_is_per_sender_every_two_minutes_and_apart_from_fixed_replies(self):
        made = brain()
        answer(made, msg("q1", "nợ khách A?"))
        first = made.on_message(msg("f1", "sai", quote="b-q1", frm="3333"), NOW + 1)
        other = made.on_message(msg("f2", "sai", quote="b-q1", frm="4444"), NOW + 2)
        again = made.on_message(msg("f3", "sai", quote="b-q1", frm="3333"), NOW + 30)
        later = made.on_message(msg("f4", "sai", quote="b-q1", frm="3333"), NOW + core.FLAG_ACK_EVERY + 2)
        self.assertEqual([len(item.commands) for item in (first, other, again, later)], [1, 1, 0, 1])
        self.assertTrue(made.fixed_ok(msg("x", "hỏi"), NOW + 40))   # báo sai không làm im câu cố định của nhóm

    def test_stale_flag_is_logged_without_an_ack(self):
        made = brain()
        answer(made, msg("q1", "nợ khách A?"))
        old = NOW - core.STALE_SECONDS - 5
        out = made.on_message(msg("f1", "sai", quote="b-q1", ts=old), NOW)
        self.assertEqual((out.counter, out.commands, out.log["outcome"]), ("zalo_flagged", [], "flagged"))

    def test_group_flags_are_capped_per_sender_per_hour_with_one_log_line(self):
        made = brain()
        answer(made, msg("q1", "nợ khách A?"))
        for i in range(core.FLAG_CAP):
            self.assertEqual(made.on_message(msg(f"f{i}", "sai", quote="b-q1"), NOW + i).counter, "zalo_flagged")
        over = made.on_message(msg("fx", "sai", quote="b-q1"), NOW + 100)
        again = made.on_message(msg("fy", "sai", quote="b-q1"), NOW + 101)
        self.assertEqual((over.counter, over.log["outcome"], over.commands), ("flag_cap", "flag_cap", []))
        self.assertEqual((again.counter, again.log), ("flag_cap", None))
        self.assertEqual(made.on_message(msg("fz", "sai", quote="b-q1", frm="4444"), NOW + 102).counter, "zalo_flagged")
        later = made.on_message(msg("fw", "sai", quote="b-q1"), NOW + core.SENDER_WINDOW + 5)
        self.assertEqual(later.counter, "zalo_flagged")

    def test_ack_is_dropped_when_the_minute_is_full_but_flag_is_logged(self):
        made = brain()
        answer(made, msg("q1", "nợ khách A?"))
        for _ in range(core.RATE_MAX):
            made._allow("7777", NOW + 1)
        out = made.on_message(msg("f1", "sai", quote="b-q1"), NOW + 2)
        self.assertEqual((out.counter, out.commands, out.log["msg_id"]), ("zalo_flagged", [], "q1"))

    def test_ack_is_not_tracked_as_an_answer(self):
        made = brain()
        answer(made, msg("q1", "nợ khách A?"))
        out = made.on_message(msg("f1", "sai", quote="b-q1"), NOW + 1)
        made.bot_sent("b-ack", NOW + 1, json.loads(out.commands[0])["ref"])
        self.assertNotIn("b-ack", made.memory.bot_asks)

    def test_bot_message_from_before_the_upgrade_is_flagged_without_a_question(self):
        made = brain()
        made.memory.bot_msgs["old"] = int(NOW)
        out = made.on_message(msg("f1", "sai", quote="old"), NOW + 1)
        self.assertEqual((out.counter, out.log["msg_id"], out.log["bot_msg_id"]), ("zalo_flagged", None, "old"))

    def test_private_flag_without_quote_within_30_minutes(self):
        made = brain()
        answer(made, msg("p1", "nợ khách A?", group=False, frm="1111"))
        out = made.on_message(msg("f1", "Sai, khách này trả rồi", group=False, frm="1111", ts=NOW + 600), NOW + 600)
        self.assertEqual((out.counter, out.log["msg_id"], out.log["bot_msg_id"]), ("zalo_flagged", "p1", None))
        self.assertNotIn("group_id", out.log)
        self.assertEqual(len(out.commands), 1)
        out = made.on_message(msg("f2", "sai", group=False, frm="1111", ts=NOW + 700), NOW + 700)
        self.assertEqual((out.counter, len(out.commands)), ("zalo_flagged", 1))   # chat riêng: không bị nhịp câu cố định nhóm

    def test_private_flag_too_late_or_with_unrelated_quote_is_not_a_flag(self):
        made = brain()
        answer(made, msg("p1", "nợ khách A?", group=False, frm="1111"))
        late = made.on_message(msg("f1", "sai", group=False, frm="1111", ts=NOW + 1801), NOW + 1801)
        self.assertNotEqual(late.counter, "zalo_flagged")
        quoted = made.on_message(msg("f2", "sai", group=False, frm="1111", quote="khong-phai-bot", ts=NOW + 60), NOW + 60)
        self.assertNotEqual(quoted.counter, "zalo_flagged")

    def test_stranger_and_unlisted_group_cannot_flag(self):
        made = brain()
        answer(made, msg("q1", "nợ khách A?"))
        self.assertEqual(made.on_message(msg("f1", "sai", group=False, frm="5555", quote="b-q1"), NOW).counter, "stranger")
        other = protocol.Message("f2", "8888", "3333", int(NOW * 1000), "text", "sai", False, True, quote=protocol.Quote("999", "b-q1"))
        self.assertEqual(made.on_message(other, NOW).counter, "group_other")


class MemoryTests(unittest.TestCase):
    def test_bot_asks_survive_a_restart_and_are_pruned_with_bot_msgs(self):
        made = brain()
        answer(made, msg("q1", "nợ khách A?"))
        again = core.Memory.from_json(json.loads(json.dumps(made.memory.to_json())))
        self.assertEqual(again.bot_asks, {"b-q1": "q1"})
        again.bot_msgs.clear()
        again.prune(NOW)
        self.assertEqual(again.bot_asks, {})
        self.assertEqual(core.Memory.from_json({"schema": 1, "bot_asks": {"b": 5, "c d": "x"}}).bot_asks, {})


if __name__ == "__main__":
    unittest.main()
