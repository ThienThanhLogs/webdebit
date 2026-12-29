"""Tin "Có gì mới" trên WeChat (WECHAT-BOT-01 mục 11): mỗi người một lần, sau câu trả lời. Model giả, kênh giả."""

import asyncio
import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import brain, co_gi_moi, config, core, model, protocol, state  # noqa: E402

NOW = dt.datetime(2026, 12, 7, 9, 0, tzinfo=state.VN).timestamp()
NOTE = "Có gì mới\n07/12/2026\n\nTính năng thử\nMột dòng."
AN, BINH = "o1:im.wechat", "o2:im.wechat"


class Channel:
    """Kênh giả: giữ lệnh nhận được, báo `sent` theo `code` (None: gửi được; "im": không báo) cho bản tin; câu trả lời luôn gửi được."""

    def __init__(self, service, code):
        self.service, self.code, self.lines = service, code, []

    def write(self, raw):
        line = json.loads(raw)
        self.lines.append(line)
        code = self.code if line.get("text") == NOTE else None
        if line["type"] == "send" and code != "im":
            reply = {"v": 1, "type": "sent", "ref": line["ref"], "ok": code is None, "code": code, "msg_id": f"b-{line['ref']}"}
            asyncio.get_running_loop().call_soon(self.service.on_line, json.dumps(reply).encode())

    async def drain(self):
        pass

    @property
    def texts(self):
        return [(line["thread_id"], line["text"]) for line in self.lines if line["type"] == "send"]

    @property
    def notes(self):
        return [who for who, text in self.texts if text == NOTE]


class NoteTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.file = self.dir / "note.txt"
        self.file.write_text(NOTE, encoding="utf-8")
        self.now, self.asked = NOW, 0

    def start(self, *, noi=True, code=None, outcome="answered", groups=None):
        """Bộ não chạy lại từ đầu trên cùng thư mục trạng thái."""
        cfg = config.Config(enabled=True, users_file=self.dir / "u.json", socket=self.dir / "s.sock", state_dir=self.dir / "state",
                            release_link=self.dir / "current")
        users = {who: config.User(who, f"{who[:2]}@example.com", "admin") for who in (AN, BINH)}
        with mock.patch.object(co_gi_moi.CoGiMoi.__init__, "__defaults__", (self.file,)):
            self.service = brain.Service(cfg, users, core.Memory(), clock=lambda: self.now, groups=groups,
                                         answerer=NS(answer=lambda *_args, **_options: model.Answer("Còn nợ.", outcome, body="Còn nợ.")))
        self.channel = self.service.writer = Channel(self.service, code)
        self.service.on_line(json.dumps({"v": 1, "type": "hello", "kenh_version": "0.4.0", "own_id": None, **({"noi": True} if noi else {})}).encode())
        return self.channel

    def ask(self, *people, text="An còn nợ bao nhiêu", at_once=False, **extra):
        async def run():
            for who in people:
                self.asked += 1
                line = {"v": 1, "type": "message", "msg_id": f"m{self.asked}", "thread_id": who, "from_id": who, "ts": int(self.now * 1000),
                        "kind": "text", "text": text, **extra}
                self.service.on_line(json.dumps(line).encode())
                while self.service._tasks and not at_once:
                    await asyncio.gather(*self.service._tasks)
                    await asyncio.sleep(0)
            while self.service._tasks:
                await asyncio.gather(*self.service._tasks)
            await asyncio.sleep(0)
        asyncio.run(run())

    def test_each_person_gets_it_once_right_after_the_answer(self):
        channel = self.start()
        self.ask(AN, AN, BINH)
        self.assertEqual(channel.texts, [(AN, "Còn nợ."), (AN, NOTE), (AN, "Còn nợ."), (BINH, "Còn nợ."), (BINH, NOTE)])
        self.assertEqual(self.start().notes, [])
        self.ask(AN, BINH)                                        # chạy lại (mỗi lần lên bản mới) thì vẫn nhớ
        self.assertEqual(self.channel.notes, [])

    def test_a_newer_note_is_sent_again_and_an_older_one_is_not(self):
        self.start()
        self.ask(AN)
        for day, sent in (("08/12/2026", 1), ("06/12/2026", 0)):
            self.now = NOW + 2 * 86_400
            text = NOTE.replace("07/12/2026", day)
            self.file.write_text(text, encoding="utf-8")
            self.start()
            self.ask(AN)
            with self.subTest(day=day):
                self.assertEqual([said for _who, said in self.channel.texts].count(text), sent)

    def test_only_while_the_note_is_fresh(self):
        for days, sent in ((-1, 0), (co_gi_moi.KEEP_DAYS + 1, 0), (co_gi_moi.KEEP_DAYS, 1)):
            self.now = NOW + days * 86_400
            self.start()
            self.ask(AN)
            with self.subTest(days=days):
                self.assertEqual(len(self.channel.notes), sent)

    def test_waits_while_the_bot_asks_which_book(self):
        channel, real = self.start(), brain.chon_danh_sach.offer
        with mock.patch.object(brain.chon_danh_sach, "offer", lambda *args, **options: (real(*args, **options)[0], "hoi")):
            self.ask(AN)                                          # danh sách sổ đánh số: bản tin không được chen trước câu chọn
        self.assertEqual(channel.texts, [(AN, "Còn nợ.")])
        self.ask(AN)
        self.assertEqual(channel.notes, [AN])

    def test_not_after_a_failed_answer_nor_a_fixed_reply(self):
        for outcome in ("not_sure", "error", "over_budget"):
            self.start(outcome=outcome)
            self.ask(AN)
            with self.subTest(outcome=outcome):
                self.assertEqual(self.channel.notes, [])
        self.start()
        self.ask(AN, text="câu mới")                              # xóa ngữ cảnh: không phải câu trả lời
        self.assertEqual(self.channel.notes, [])

    def test_zalo_and_groups_never_get_it(self):
        self.start(noi=False)
        self.ask(AN)
        self.assertEqual(self.channel.notes, [])
        self.start(groups={"g1": config.User("g:g1", "o1@example.com", "admin")})
        msg = protocol.Message("m1", "g1", AN, int(NOW * 1000), "text", "hỏi", False, True)
        asyncio.run(self.service.co_gi_moi.after_answer(msg))
        self.assertEqual(self.channel.lines, [])

    def test_refused_is_tried_after_the_next_answer_but_maybe_delivered_is_not(self):
        for code, sent in (("refused", 2), ("timeout", 1), ("fetch_failed", 1)):
            (self.dir / "state" / co_gi_moi.FILE_NAME).unlink(missing_ok=True)
            self.start(code=code)
            self.ask(AN, AN)
            with self.subTest(code=code):
                self.assertEqual(len(self.channel.notes), sent)
                counts = self.service.counters.snapshot(self.now)
                self.assertEqual((counts.get("sent_failed"), counts["sent_ok"], counts["co_gi_moi_loi"]), (None, 2, sent))   # máy canh báo email theo `sent_failed`

    def test_no_second_copy_while_the_channel_has_not_reported(self):
        self.start(code="im")
        self.ask(AN, AN)
        self.assertEqual(len(self.channel.notes), 1)
        self.service.co_gi_moi.on_attach()                        # kênh nối lại: không còn ai báo, gửi lại
        self.ask(AN)
        self.assertEqual(len(self.channel.notes), 2)

    def test_no_room_this_minute_waits_for_the_next_answer(self):
        self.start()
        self.service.brain._sent[AN].extend([self.now] * (core.RATE_MAX - 1))
        self.ask(AN)
        self.assertEqual(self.channel.texts, [(AN, "Còn nợ.")])
        self.now += core.RATE_WINDOW
        self.ask(AN)
        self.assertEqual(self.channel.notes, [AN])

    def test_saying_sai_after_the_note_flags_the_answer_not_the_note(self):
        self.start()
        self.ask(AN)
        self.ask(AN, text="sai rồi")
        logs = [json.loads(row) for path in (self.dir / "state" / "log").glob("*.jsonl") for row in path.read_text(encoding="utf-8").splitlines()]
        self.assertEqual([row["msg_id"] for row in logs if row["outcome"] == "flagged"], ["m1"])

    def test_broken_files_never_stop_the_answer(self):
        folder = self.dir / "state"
        folder.mkdir()
        for saved in ("{hỏng", "[]", json.dumps({AN: 5})):
            (folder / co_gi_moi.FILE_NAME).write_text(saved, encoding="utf-8")
            self.start()
            self.ask(AN)
            with self.subTest(saved=saved):
                self.assertEqual(self.channel.notes, [AN])
        for text in ("", "Có gì mới", "Có gì mới\nhôm nay", NOTE + "x" * protocol.MAX_TEXT_OUT):
            self.file.write_text(text, encoding="utf-8")
            (folder / co_gi_moi.FILE_NAME).unlink(missing_ok=True)
            self.start()
            self.ask(AN)
            with self.subTest(text=text[:20]):
                self.assertEqual(self.channel.texts, [(AN, "Còn nợ.")])

    def test_unwritable_state_is_reported_and_not_repeated_in_this_run(self):
        self.start()
        real = state.write_atomic

        def full(path, *rest):
            if path.name == co_gi_moi.FILE_NAME:
                raise OSError("đĩa đầy")
            real(path, *rest)

        with mock.patch.object(state, "write_atomic", full):
            self.ask(AN, AN)
        self.assertEqual((len(self.channel.notes), self.service.error), (1, "co_gi_moi_write_failed"))


class ShippedNoteTests(unittest.TestCase):
    """Bản tin trong repo: gửi được, và đúng văn phong người dùng chốt 27/12/2026."""

    def test_the_shipped_note_is_valid(self):
        loaded = co_gi_moi.load(co_gi_moi.NOTE_FILE)
        self.assertIsNotNone(loaded, "co-gi-moi.txt: dòng hai phải là ngày dd/mm/yyyy, cả tin dưới 2000 ký tự")
        text = loaded[1]
        self.assertTrue(text.startswith("Có gì mới\n"))
        self.assertNotRegex(text.lower(), r"\bbạn\b|giờ đây|chúng tôi|\bnhé\b|\bạ\b|\*\*|<\w+>")
        self.assertNotRegex(text, r"\d{1,3}(\.\d{3})+|[A-Z]{4}\d{7}", "không ghi số tiền hay số container")


if __name__ == "__main__":
    unittest.main()
