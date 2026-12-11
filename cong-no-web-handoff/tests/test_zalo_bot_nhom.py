"""Bot Zalo trả lời trong nhóm nội bộ (ZALO-BOT-01 Q8 sửa đổi 11/12/2026): giao thức có `thread_type`, mục `groups` của danh
sách người hỏi, bộ não chỉ trả lời nhóm có trong danh sách (ai nhắn cũng vậy) và gửi trả vào đúng nhóm. Không cần Zalo hay mạng."""

import asyncio
import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import brain, config, core, model, protocol  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOW = dt.datetime(2026, 12, 11, 10, 0, tzinfo=VN).timestamp()
OWNER = config.User("1111", "chu@example.com", "admin")
GROUP = config.User("g:7777", "chu@example.com", "admin")


def line(**payload) -> bytes:
    return json.dumps({"v": 1, **payload}).encode()


BOT = "999"   # uid nick kênh (dòng hello)
BOT_MSG = "b1"   # mã một tin bot đã gửi: tin trong test trích lại tin đó nên gọi thẳng bot, không qua bộ lọc tin nhóm (11/12/2026)
SENT = {BOT_MSG: int(NOW)}


def group_message(msg_id="m1", *, group="7777", frm="3333", ts=None, kind="text", text="khách A còn nợ bao nhiêu", quote=BOT):
    return protocol.Message(msg_id, group, frm, int((NOW if ts is None else ts) * 1000), kind, text, False, True,
                            quote=protocol.Quote(quote, BOT_MSG) if quote else None)


def commands(lines):
    return [json.loads(item) for item in lines]


class ProtocolGroupTests(unittest.TestCase):
    def test_group_message_line_is_marked_and_old_lines_stay_private(self):
        base = {"type": "message", "msg_id": "7", "thread_id": "7777", "from_id": "3333", "ts": 1_700_000_000_000, "kind": "text", "text": "hỏi"}
        self.assertTrue(protocol.parse(line(**base, thread_type="group")).group)
        self.assertFalse(protocol.parse(line(**base, thread_type="user")).group)
        self.assertFalse(protocol.parse(line(**base)).group)
        with self.assertRaisesRegex(protocol.ProtocolError, "bad_thread_type"):
            protocol.parse(line(**base, thread_type="channel"))

    def test_commands_name_the_group_only_when_sent_to_a_group(self):
        self.assertEqual(json.loads(protocol.send("r-1", "7777", "chào", "m1", group=True))["thread_type"], "group")
        self.assertEqual(json.loads(protocol.typing("7777", group=True))["thread_type"], "group")
        self.assertNotIn("thread_type", json.loads(protocol.send("r-1", "1111", "chào")))
        self.assertNotIn("thread_type", json.loads(protocol.typing("1111")))


class ConfigGroupTests(unittest.TestCase):
    def setUp(self):
        self.file = Path(tempfile.mkdtemp()) / "zalo-bot.json"

    def write(self, data):
        self.file.write_text(json.dumps(data), encoding="utf-8")
        self.file.chmod(0o640)

    def test_reads_groups_with_a_separate_key_per_group(self):
        self.write({"users": [], "groups": [{"group_id": "7777", "login": "chu@example.com", "role": "admin"},
                                            {"group_id": "8888", "login": "chu@example.com"}]})
        self.assertEqual(config.load_groups(self.file), {"7777": GROUP, "8888": config.User("g:8888", "chu@example.com", "admin")})

    def test_no_file_or_no_section_means_no_group(self):
        self.assertEqual(config.load_groups(self.file), {})
        self.write({"users": []})
        self.assertEqual(config.load_groups(self.file), {})

    def test_wrong_groups_stop_the_bot(self):
        cases = {
            "groups_shape": {"groups": {"group_id": "7777"}},
            "group_shape": {"groups": [{"group_id": "7777", "login": "chu@example.com", "ten": "Test"}]},
            "group_id": {"groups": [{"group_id": "có dấu", "login": "chu@example.com"}]},
            "user_login": {"groups": [{"group_id": "7777", "login": "khong-phai-email"}]},
            "user_role": {"groups": [{"group_id": "7777", "login": "chu@example.com", "role": "root"}]},
            "group_duplicate": {"groups": [{"group_id": "7777", "login": "chu@example.com"}] * 2},
        }
        for code, data in cases.items():
            with self.subTest(code=code):
                self.write(data)
                with self.assertRaisesRegex(config.ConfigError, f"^{code}$"):
                    config.load_groups(self.file)


class BrainGroupTests(unittest.TestCase):
    def setUp(self):
        self.brain = core.Brain({"1111": OWNER}, enabled=True, memory=core.Memory(bot_msgs=SENT), run_id="t", groups={"7777": GROUP})
        self.brain.own_id = BOT

    def test_anyone_in_a_listed_group_is_answered_in_the_group(self):
        out = self.brain.on_message(group_message(frm="3333"), NOW)
        self.assertEqual(out.counter, "fixed")
        sent = commands(out.commands)
        self.assertEqual([item["text"] for item in sent], [self.brain.greeting(group_message())[1], core.NOT_READY])
        self.assertEqual({(item["thread_id"], item["thread_type"]) for item in sent}, {("7777", "group")})
        self.assertEqual(sent[0]["quote_msg_id"], "m1")
        self.assertEqual((out.log["login"], out.log["group_id"], out.log["from_id"]), ("chu@example.com", "7777", "3333"))
        again = self.brain.on_message(group_message("m2", frm="4444"), NOW + 1)
        self.assertEqual((again.counter, again.commands), ("fixed_quiet", []))   # nhóm: câu cố định tối đa một lần mỗi 10 phút
        later = NOW + core.FIXED_EVERY + 1
        again = self.brain.on_message(group_message("m3", frm="4444", ts=later), later)
        self.assertEqual([item["text"] for item in commands(again.commands)], [core.NOT_READY])   # chào một lần cho cả nhóm

    def test_with_a_model_the_question_waits_for_the_group_asker_and_typing_goes_to_the_group(self):
        brain_ = core.Brain({"1111": OWNER}, enabled=True, memory=core.Memory(greeted={"g:7777"}, bot_msgs=SENT), groups={"7777": GROUP},
                            answering=True)
        brain_.own_id = BOT
        out = brain_.on_message(group_message(), NOW)
        self.assertEqual((out.counter, out.ask), ("ask", GROUP))
        self.assertEqual(commands(out.commands), [{"v": 1, "type": "typing", "thread_id": "7777", "thread_type": "group"}])

    def test_unlisted_group_is_ignored_and_logged_once_without_sender_or_text(self):
        first = self.brain.on_message(group_message(group="9999", frm="1111"), NOW)
        self.assertEqual((first.counter, first.commands, first.log), ("group_other", [], {"outcome": "group_other", "group_id": "9999"}))
        second = self.brain.on_message(group_message("m2", group="9999"), NOW + 1)
        self.assertEqual((second.counter, second.commands, second.log), ("group_other", [], None))

    def test_private_chat_is_unchanged(self):
        out = self.brain.on_message(protocol.Message("p1", "1111", "1111", int(NOW * 1000), "text", "hỏi", False), NOW)
        self.assertEqual(out.counter, "fixed")
        self.assertNotIn("thread_type", commands(out.commands)[0])
        self.assertEqual(self.brain.on_message(protocol.Message("p2", "1111", "5555", int(NOW * 1000), "text", "hỏi", False), NOW).counter,
                         "stranger")


class FakeWriter:
    def __init__(self):
        self.lines = []

    def write(self, data):
        self.lines.append(json.loads(data))

    async def drain(self):
        return None


class ServiceGroupTests(unittest.TestCase):
    def test_group_question_is_answered_into_the_group_and_logged_with_group_and_sender(self):
        folder = Path(tempfile.mkdtemp())
        cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                            release_link=folder / "current", model="claude-sonnet-5-5")
        asked = []

        def answer(user, question, history, who=None):
            asked.append((user, question, history))
            return model.Answer("Có 2 sổ còn nợ.", "answered", body="Có 2 sổ còn nợ.", tools=["tong_quan"])

        service = brain.Service(cfg, {"1111": OWNER}, core.Memory(greeted={"g:7777"}, bot_msgs=SENT), clock=lambda: NOW, answerer=NS(answer=answer),
                                groups={"7777": GROUP})
        service.brain.own_id = BOT
        writer = FakeWriter()
        service.writer = writer

        async def run():
            out = service.on_line(line(type="message", msg_id="m1", thread_id="7777", from_id="3333", ts=int(NOW * 1000), kind="text",
                                       text="còn bao nhiêu sổ nợ", thread_type="group", quote={"owner_id": BOT, "msg_id": BOT_MSG}))
            for item in out:
                writer.write(item)
            await asyncio.gather(*service._tasks)

        asyncio.run(run())
        self.assertEqual(asked, [(GROUP, "còn bao nhiêu sổ nợ", [])])
        sent = [item for item in writer.lines if item["type"] == "send"]
        self.assertEqual([(item["thread_id"], item.get("thread_type"), item["text"]) for item in sent], [("7777", "group", "Có 2 sổ còn nợ.")])
        log = [json.loads(row) for row in (cfg.log_dir / "2026-12.jsonl").read_text(encoding="utf-8").splitlines()]
        self.assertEqual([(row["outcome"], row["group_id"], row["from_id"]) for row in log], [("answered", "7777", "3333")])


if __name__ == "__main__":
    unittest.main()
