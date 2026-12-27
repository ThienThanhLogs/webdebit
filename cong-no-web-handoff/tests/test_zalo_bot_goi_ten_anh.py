"""Nhóm: bot tự nhận ra tin liên quan, đọc ảnh trên Zalo (ZALO-BOT-01, 11/12/2026): giao thức kênh 0.5.0 (nhắc tên, tin được
trích, mã tin bot gửi, xin ảnh); trong nhóm chỉ tin trích lại một tin bot gửi là gọi thẳng bot, tin nhắc người khác thì im, tin chữ
khác (kể cả @chủ nick) qua bộ lọc (`loc_nhom`, model giả); bot khác bị nhớ và bỏ; cầu dao theo người gửi; câu cố định nhóm 10 phút
một lần; kiểm còn lượt gửi trước khi gọi model; gom loạt ảnh rồi đọc bằng `doc_anh` một lần trả lời. Không cần Zalo, mạng hay model
thật."""

import asyncio
import base64
import dataclasses
import datetime as dt
import json
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import anh_zalo, brain, config, core, doc_anh, loc_nhom, model, protocol  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOW = dt.datetime(2026, 12, 11, 15, 0, tzinfo=VN).timestamp()
BOT = "999"
BOT_MSG = "b1"   # mã một tin bot đã gửi (kênh báo trong dòng `sent`)
OWNER = config.User("1111", "chu@example.com", "admin")
GROUP = config.User("g:7777", "chu@example.com", "admin")
JPEG = base64.b64encode(b"\xff\xd8\xff\xe0" + b"\0" * 20).decode()


def line(**payload) -> bytes:
    return json.dumps({"v": 1, **payload}, ensure_ascii=False).encode()


def msg(msg_id="m1", *, thread="7777", frm="3333", kind="text", text="khách A còn nợ bao nhiêu", group=True, mentions=(), quote=None):
    return protocol.Message(msg_id, thread, frm, int(NOW * 1000), kind, text, False, group, mentions=tuple(mentions),
                            quote=protocol.Quote(*quote) if quote else None)


def at_bot(text="@Bot khách A còn nợ bao nhiêu", **kw):
    return msg(text=text, mentions=[protocol.Mention(BOT, text.index("@Bot"), 4)], **kw)


def texts(commands):
    return [json.loads(item)["text"] for item in commands if json.loads(item)["type"] == "send"]


class ProtocolTests(unittest.TestCase):
    def test_hello_name_mentions_quote_and_image_lines(self):
        self.assertEqual(protocol.parse(line(type="hello", kenh_version="0.5.0", own_id=BOT)), protocol.Hello("0.5.0", BOT))
        got = protocol.parse(line(type="message", msg_id="7", thread_id="7777", from_id="3333", ts=1_700_000_000_000, kind="image",
                                  text="@Bot xem", thread_type="group", mentions=[{"uid": BOT, "pos": 0, "len": 4}],
                                  quote={"owner_id": BOT, "msg_id": "6"}))
        self.assertEqual((got.mentions, got.quote, got.text), ((protocol.Mention(BOT, 0, 4),), protocol.Quote(BOT, "6"), "@Bot xem"))
        bare = protocol.parse(line(type="message", msg_id="8", thread_id="1", from_id="1", ts=1, kind="text", text="x",
                                   quote={"owner_id": "4444"}))
        self.assertEqual(bare.quote, protocol.Quote("4444", None))
        big = "A" * (protocol.MAX_LINE * 2)   # dòng ảnh được dài hơn MAX_LINE
        self.assertEqual(protocol.parse(line(type="image", msg_id="7", ok=True, du_lieu=big)), protocol.ImageData("7", True, big, None))
        self.assertEqual(protocol.parse(line(type="image", msg_id="7", ok=False, code="too_big")),
                         protocol.ImageData("7", False, None, "too_big"))
        self.assertEqual(json.loads(protocol.fetch_image("7")), {"v": 1, "type": "fetch_image", "msg_id": "7"})

    def test_off_shape_mentions_and_images_are_rejected(self):
        base = {"type": "message", "msg_id": "7", "thread_id": "1", "from_id": "1", "ts": 1, "kind": "text", "text": "x"}
        cases = {
            line(**base, mentions={"uid": BOT}): "bad_mentions",
            line(**base, mentions=[{"uid": BOT, "pos": -1, "len": 1}]): "bad_mentions",
            line(**base, mentions=[{"uid": BOT, "pos": True, "len": 1}]): "bad_mentions",
            line(**base, mentions=[{"uid": "có dấu", "pos": 0, "len": 1}]): "bad_uid",
            line(**base, mentions=[{"uid": "1", "pos": 0, "len": 1}] * 21): "bad_mentions",
            line(**base, quote="999"): "bad_quote",
            line(**base, quote={"owner_id": "../x"}): "bad_owner_id",
            line(**base, quote={"owner_id": "1", "msg_id": 7}): "bad_msg_id",
            line(type="image", msg_id="7", ok=True, du_lieu="không phải base64"): "bad_image",
            line(type="image", msg_id="7", ok=True): "bad_image",
            line(type="image", msg_id="7", ok=True, du_lieu="A" * (protocol.MAX_IMAGE_B64 + 4)): "bad_image",
            line(type="image", msg_id="7", ok="có"): "bad_ok",
        }
        for raw, code in cases.items():
            with self.subTest(code=code), self.assertRaises(protocol.ProtocolError) as caught:
                protocol.parse(raw)
            self.assertEqual(str(caught.exception), code)

    def test_image_cap_matches_the_reader_and_kinds_are_sniffed(self):
        self.assertEqual(protocol.MAX_IMAGE_B64, doc_anh.MAX_B64)
        png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\0" * 8).decode()
        webp = base64.b64encode(b"RIFF\0\0\0\0WEBPVP8 ").decode()
        self.assertEqual(doc_anh.from_zalo(JPEG), doc_anh.Image("image/jpeg", JPEG))
        self.assertEqual(doc_anh.from_zalo(png).kind, "image/png")
        self.assertEqual(doc_anh.from_zalo(webp).kind, "image/webp")
        self.assertIsNone(doc_anh.from_zalo(base64.b64encode(b"<html>").decode()))
        self.assertIsNone(doc_anh.from_zalo("rác!"))
        self.assertIsNone(doc_anh.from_zalo(""))

    def test_kenh_version_gate(self):
        self.assertEqual([anh_zalo.kenh_reads(v) for v in ("0.5.0", "0.5.1", "1.0.0", "0.4.0", "0.10.0", "x", None)],
                         [True, True, True, False, True, False, False])


class GroupTests(unittest.TestCase):
    def setUp(self):
        self.brain = core.Brain({"1111": OWNER}, enabled=True, memory=core.Memory(bot_msgs={BOT_MSG: int(NOW)}),
                                run_id="t", answering=True, groups={"7777": GROUP})
        self.brain.own_id = BOT

    def test_rule_1_only_quoting_a_message_the_bot_sent_is_a_direct_call(self):
        out = self.brain.on_message(msg(text="còn tháng trước?\nkhách A", quote=(BOT, BOT_MSG)), NOW)
        self.assertEqual((out.counter, out.ask, out.question, out.check), ("ask", GROUP, "còn tháng trước?\nkhách A", False))
        typed_by_owner = self.brain.on_message(msg("m2", text="khách A còn nợ?", quote=(BOT, "x9")), NOW)   # chủ nick tự gõ
        self.assertEqual((typed_by_owner.counter, typed_by_owner.check), ("loc", True))
        no_id = self.brain.on_message(msg("m3", quote=(BOT, None)), NOW)   # kênh cũ: không có mã tin được trích
        self.assertEqual(no_id.counter, "loc")

    def test_rule_2_naming_the_owner_goes_to_the_filter_naming_others_stays_silent(self):
        named = at_bot()
        self.assertTrue(self.brain.owner_named(named))
        self.assertEqual(self.brain.on_message(named, NOW).counter, "loc")
        other = msg("m9", text="@Lan khách A còn nợ bao nhiêu", mentions=[protocol.Mention("4444", 0, 4)])
        self.assertEqual(self.brain.on_message(other, NOW), core.Outcome("group_quiet"))
        everyone = msg("m10", text="@All khách A còn nợ bao nhiêu", mentions=[protocol.Mention(core.ALL, 0, 4)])
        self.assertEqual(self.brain.on_message(everyone, NOW).counter, "loc")

    def test_the_name_of_the_channel_is_not_part_of_the_question(self):
        """ "@Trợ Lý Tuấn còn nợ": tên nick dính vào tên khách thì bot tìm khách "Trợ Lý Tuấn"."""
        for text, at, asked in (("@Trợ Lý Tuấn còn nợ bao nhiêu", 0, "Tuấn còn nợ bao nhiêu"), ("Tuấn @Trợ Lý còn nợ\nbao nhiêu", 5, "Tuấn còn nợ\nbao nhiêu"), ("@Trợ Lý", 0, "@Trợ Lý"), ("Tuấn\n@Trợ Lý\nHiếu nợ bao nhiêu", 5, "Tuấn\n\nHiếu nợ bao nhiêu")):
            with self.subTest(text=text):
                self.assertEqual(core.without_own_name(msg(text=text, mentions=[protocol.Mention(BOT, at, 7)]), BOT), asked)
        everyone = msg("k9", text="@All Tuấn còn nợ", mentions=[protocol.Mention(core.ALL, 0, 4)])
        self.assertEqual(core.without_own_name(everyone, BOT), "@All Tuấn còn nợ")
        self.assertEqual(core.without_own_name(msg(text="@Trợ Lý Tuấn còn nợ", mentions=[protocol.Mention(BOT, 0, 7)]), None), "@Trợ Lý Tuấn còn nợ")   # chưa biết uid nick

    def test_rule_3_other_text_waits_for_the_filter_without_greeting_or_typing(self):
        for i, text in enumerate(("ăn cơm chưa", "🔁 Container đổi tàu", "khách A còn nợ bao nhiêu")):
            out = self.brain.on_message(msg(f"m{i}", text=text), NOW)
            self.assertEqual((out.counter, out.commands, out.ask, out.question, out.check), ("loc", [], GROUP, text, True))

    def test_without_a_model_or_for_old_and_non_text_messages_the_group_stays_silent(self):
        old = dataclasses.replace(msg("o1"), ts_ms=int((NOW - core.STALE_SECONDS - 1) * 1000))
        self.assertEqual(self.brain.on_message(old, NOW).counter, "group_quiet")
        self.assertEqual(self.brain.on_message(msg("s1", kind="sticker", text=None), NOW).counter, "group_quiet")
        fixed = core.Brain({}, enabled=True, memory=core.Memory(), run_id="t", answering=False, groups={"7777": GROUP})
        fixed.own_id = BOT
        self.assertEqual(fixed.on_message(msg("f1"), NOW).counter, "group_quiet")

    def test_a_known_other_bot_is_dropped_even_when_it_quotes_the_bot(self):
        self.brain.mark_bot(msg(), NOW)
        out = self.brain.on_message(msg("m2", quote=(BOT, BOT_MSG)), NOW + 60)
        self.assertEqual((out.counter, out.log, out.ask), ("group_bot", None, None))
        self.assertEqual(self.brain.on_message(msg("m3", frm="4444", quote=(BOT, BOT_MSG)), NOW + 60).counter, "ask")
        again = core.Memory.from_json(json.loads(json.dumps(self.brain.memory.to_json())))   # nhớ qua khởi động lại
        self.assertEqual((again.bots, again.bot_msgs), ({"7777:3333": int(NOW)}, {BOT_MSG: int(NOW)}))
        later = NOW + core.BOT_KEEP + 1
        self.assertEqual(self.brain.on_message(dataclasses.replace(msg("m4", quote=(BOT, BOT_MSG)), ts_ms=int(later * 1000)), later)
                         .counter, "ask")

    def test_sender_breaker_stops_one_sender_after_twenty_answers_an_hour(self):
        for i in range(core.SENDER_MAX):
            self.brain.answering_to(msg(f"a{i}"), NOW + i)
        first = self.brain.on_message(msg("m1", quote=(BOT, BOT_MSG)), NOW + 100)
        self.assertEqual((first.counter, first.log["outcome"], first.log["replies"]), ("group_cap", "group_cap", 0))
        self.assertEqual(self.brain.on_message(msg("m2", quote=(BOT, BOT_MSG)), NOW + 200), core.Outcome("group_cap"))   # một dòng
        self.assertEqual(self.brain.on_message(msg("m3", frm="4444", quote=(BOT, BOT_MSG)), NOW + 200).counter, "ask")
        later = NOW + core.SENDER_WINDOW + core.SENDER_MAX
        self.assertEqual(self.brain.on_message(dataclasses.replace(msg("m4", quote=(BOT, BOT_MSG)), ts_ms=int(later * 1000)), later)
                         .counter, "ask")

    def test_group_fixed_replies_at_most_once_every_ten_minutes(self):
        stale = NOW - core.STALE_SECONDS - 1
        late = [self.brain.on_message(dataclasses.replace(msg(f"l{i}", quote=(BOT, BOT_MSG)), ts_ms=int(stale * 1000)), NOW + i)
                for i in range(2)]
        self.assertEqual([(out.counter, texts(out.commands)) for out in late], [("late", [core.LATE]), ("fixed_quiet", [])])

    def test_images_are_read_when_quoting_the_bot_when_the_caption_passes_or_right_after_a_question(self):
        self.brain.read_images = True
        quoting = self.brain.on_message(msg("p0", kind="image", text=None, quote=(BOT, BOT_MSG)), NOW)   # (a)
        self.assertEqual((quoting.counter, quoting.check), ("ask", False))
        captioned = self.brain.on_message(msg("p1", kind="image", text="ảnh chuyển khoản hôm qua"), NOW)   # (b)
        self.assertEqual((captioned.counter, captioned.check, captioned.question), ("loc", True, "ảnh chuyển khoản hôm qua"))
        self.assertEqual(self.brain.on_message(msg("p2", kind="image", text=None), NOW).counter, "group_quiet")   # ảnh cont, seal
        self.brain.answering_to(msg("q1", text="đọc giúp ảnh này"), NOW)   # (c) cùng người vừa hỏi
        self.assertEqual(self.brain.on_message(msg("p3", kind="image", text=None), NOW + 60).counter, "ask")
        self.assertEqual(self.brain.on_message(msg("p4", kind="image", text=None, frm="4444"), NOW + 60).counter, "group_quiet")
        later = NOW + core.RELATED_SECONDS + 1
        self.assertEqual(self.brain.on_message(dataclasses.replace(msg("p5", kind="image", text=None), ts_ms=int(later * 1000)), later)
                         .counter, "group_quiet")
        other = msg("p6", kind="image", text="@Lan xem", mentions=[protocol.Mention("4444", 0, 4)])
        self.assertEqual(self.brain.on_message(other, NOW).counter, "group_quiet")

    def test_rule_7_the_first_question_of_a_group_gets_no_greeting(self):
        fresh = core.Brain({}, enabled=True, memory=core.Memory(bot_msgs={BOT_MSG: int(NOW)}), run_id="t",
                           answering=True, groups={"7777": GROUP})
        out = fresh.on_message(msg(quote=(BOT, BOT_MSG)), NOW)
        self.assertEqual((out.counter, texts(out.commands)), ("ask", []))

    def test_rule_6_no_room_to_send_means_no_model_call_not_even_the_filter(self):
        self.brain._sent["7777"].extend([NOW] * core.RATE_MAX)
        for out in (self.brain.on_message(msg(quote=(BOT, BOT_MSG)), NOW), self.brain.on_message(msg("m2", text="ăn cơm chưa"), NOW)):
            self.assertEqual((out.counter, out.ask, out.commands, out.log["replies"]), ("rate_limited", None, [], 0))

    def test_private_images_without_reader_say_no_image_once_per_ten_minutes(self):
        private = core.Brain({"1111": OWNER}, enabled=True, memory=core.Memory(), run_id="t", answering=True)
        said = [texts(private.on_message(msg(f"p{i}", thread="1111", frm="1111", kind="image", text=None, group=False), NOW + i).commands)
                for i in range(6)]
        self.assertEqual(said, [[core.NO_IMAGE]] + [[]] * 5)
        at = NOW + core.FIXED_EVERY + 6
        later = private.on_message(dataclasses.replace(msg("p9", thread="1111", frm="1111", kind="image", text=None, group=False),
                                                       ts_ms=int(at * 1000)), at)
        self.assertEqual(texts(later.commands), [core.NO_IMAGE])
        text = private.on_message(msg("t1", thread="1111", frm="1111", text="a\n  b", group=False), NOW)
        self.assertEqual(text.question, "a\n  b")   # chat riêng: câu hỏi giữ nguyên như trước


class FakeClient:
    """Client Anthropic giả cho bộ lọc: ghi tham số gọi, trả chữ JSON cho trước hay ném lỗi."""

    def __init__(self, reply=None, error=None):
        self.calls, self.reply, self.error = [], reply, error
        self.messages = self

    def create(self, **kwargs):
        self.calls.append(kwargs)
        if self.error is not None:
            raise self.error
        usage = NS(input_tokens=800, output_tokens=20, cache_read_input_tokens=0, cache_creation_input_tokens=0)
        return NS(content=[NS(type="text", text=self.reply)], usage=usage)


class FakeBudget:
    def __init__(self, open_=True):
        self.open, self.added = open_, []

    def allows(self, now):
        return self.open

    def add(self, model_name, usage, now):
        self.added.append(model_name)
        return 1000


class LocNhomTests(unittest.TestCase):
    def test_one_cheap_call_without_tools_or_thinking_and_a_cached_prompt(self):
        client = FakeClient(json.dumps({"nhan": "lien_quan", "ly_do": "hoi_bot"}))
        budget = FakeBudget()
        verdict = loc_nhom.LocNhom(client, budget, clock=lambda: NOW)("khách A còn nợ bao nhiêu", [("Người khác", "chào")])
        self.assertEqual(verdict, loc_nhom.Verdict(True, "hoi_bot", 1000))
        call = client.calls[0]
        self.assertEqual((call["model"], call["thinking"], call["output_config"]["effort"]), ("claude-haiku-5-5", {"type": "disabled"}, "low"))
        self.assertNotIn("tools", call)
        self.assertLessEqual(call["max_tokens"], 256)
        self.assertEqual(call["system"][0]["cache_control"], {"type": "ephemeral"})
        self.assertIn("Người khác: chào", call["messages"][0]["content"])
        self.assertEqual(budget.added, ["claude-haiku-5-5"])

    def test_errors_timeouts_bad_labels_and_spent_budget_mean_silence(self):
        class APITimeoutError(Exception):
            pass

        cases = [
            (FakeClient(error=APITimeoutError()), loc_nhom.Verdict(False, "qua_gio")),
            (FakeClient(error=RuntimeError("mạng")), loc_nhom.Verdict(False, "loi")),
            (FakeClient("không phải JSON"), loc_nhom.Verdict(False, "loi", 1000)),
            (FakeClient(json.dumps({"nhan": "co"})), loc_nhom.Verdict(False, "loi", 1000)),
            (FakeClient(json.dumps({"nhan": "khong", "ly_do": "bot_khac"})), loc_nhom.Verdict(False, "bot_khac", 1000)),
            (FakeClient(json.dumps({"nhan": "khong", "ly_do": "x"})), loc_nhom.Verdict(False, "khac", 1000)),
            # 16/12/2026: Haiku trả lien_quan kèm lý do của nhãn khong ("ok" → lien_quan, khac): tự mâu thuẫn thì im.
            (FakeClient(json.dumps({"nhan": "lien_quan", "ly_do": "khac"})), loc_nhom.Verdict(False, "khac", 1000)),
            (FakeClient(json.dumps({"nhan": "lien_quan", "ly_do": "hoi_ve_bot"})), loc_nhom.Verdict(True, "hoi_ve_bot", 1000)),
        ]
        for client, expected in cases:
            with self.subTest(expected=expected):
                self.assertEqual(loc_nhom.LocNhom(client, FakeBudget(), clock=lambda: NOW)("x", []), expected)
        shut = FakeClient("{}")
        self.assertEqual(loc_nhom.LocNhom(shut, FakeBudget(False), clock=lambda: NOW)("x", []), loc_nhom.Verdict(False, "het_han_muc"))
        self.assertEqual(shut.calls, [])

    def test_bot_answers_are_cut_longer_and_a_recent_answer_is_noted(self):
        # 11/12/2026: chữ hỏi lại nằm ở cuối câu trả lời dài ("mã 108 là gì"); cắt 300 chữ thì bộ lọc không thấy, cho là chuyện phiếm.
        answer, chatter = "A" * 700 + " sổ 108", "B" * 400
        text = loc_nhom.prompt("108 là gì vậy", [("Bot", answer), ("Người khác", chatter)], followed=True)
        self.assertIn("sổ 108", text)
        self.assertIn("B" * loc_nhom.CONTEXT_CHARS + "\n", text)
        self.assertNotIn("B" * (loc_nhom.CONTEXT_CHARS + 1), text)
        self.assertTrue(text.endswith(loc_nhom.FOLLOW_NOTE))
        self.assertNotIn(loc_nhom.FOLLOW_NOTE, loc_nhom.prompt("x", []))
        client = FakeClient(json.dumps({"nhan": "lien_quan", "ly_do": "hoi_bot"}))
        loc_nhom.LocNhom(client, FakeBudget(), clock=lambda: NOW)("x", [], False, True)
        self.assertIn(loc_nhom.FOLLOW_NOTE, client.calls[0]["messages"][0]["content"])


class FakeKenh:
    """Writer giả: ghi lệnh; lệnh `fetch_image` thì trả dòng `image` theo `images` (mã tin → base64, hay mã lỗi)."""

    def __init__(self, service, images):
        self.service, self.images, self.lines = service, images, []

    def write(self, data):
        item = json.loads(data)
        self.lines.append(item)
        if item["type"] == "fetch_image":
            got = self.images.get(item["msg_id"], "no_image")
            reply = (line(type="image", msg_id=item["msg_id"], ok=True, du_lieu=got) if got.startswith("/9j") or got == JPEG
                     else line(type="image", msg_id=item["msg_id"], ok=False, code=got))
            asyncio.get_running_loop().call_soon(self.service.on_line, reply)

    async def drain(self):
        return None


def make_service(answer, doc=None, loc=None):
    folder = Path(unittest.enterModuleContext(tempfile.TemporaryDirectory()))
    cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                        release_link=folder / "current", model="claude-sonnet-5-5")
    service = brain.Service(cfg, {"1111": OWNER}, core.Memory(bot_msgs={BOT_MSG: int(NOW)}),
                            clock=lambda: NOW, answerer=NS(answer=answer),
                            doc=doc, groups={"7777": GROUP}, loc=loc)
    service.album_wait = 0
    return service, cfg


def run(service, kenh, lines):
    async def go():
        service.writer = kenh
        for raw in lines:
            for item in service.on_line(raw):
                kenh.write(item)
        while service._tasks:
            await asyncio.gather(*list(service._tasks))
    asyncio.run(go())


def logs(cfg):
    return [json.loads(row) for row in (cfg.log_dir / "2026-12.jsonl").read_text(encoding="utf-8").splitlines()]


def image_line(msg_id, *, thread="1111", frm="1111", text=None, **extra):
    return line(type="message", msg_id=msg_id, thread_id=thread, from_id=frm, ts=int(NOW * 1000), kind="image", text=text, **extra)


class ServiceTests(unittest.TestCase):
    def test_hello_sets_the_bot_uid_and_image_reading_only_for_new_channels(self):
        service, _cfg = make_service(lambda *a, **k: None, doc=lambda image: (None, 0))
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        self.assertEqual((service.brain.own_id, service.brain.read_images), (BOT, True))
        service.on_line(line(type="hello", kenh_version="0.4.0", own_id=None))   # kênh cũ, dòng lúc mới nối chưa có uid
        self.assertEqual((service.brain.own_id, service.brain.read_images), (BOT, False))
        bare, _ = make_service(lambda *a, **k: None)
        bare.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        self.assertFalse(bare.brain.read_images)   # không có bộ đọc ảnh (chưa bật model)

    def test_ids_of_sent_answers_make_quotes_direct_calls_but_web_sends_do_not(self):
        asked = []

        def answer(user, question, history, who=None):
            asked.append(question)
            return model.Answer("Còn nợ.", "answered", body="Còn nợ.")

        service, cfg = make_service(answer)
        service.on_line(line(type="sent", ref="t-1", ok=True, code=None, msg_id="b7"))
        service.waiting["web-1"] = NS(done=lambda: True)   # tin quản lý gõ trên trang Bot Zalo
        service.on_line(line(type="sent", ref="web-1", ok=True, code=None, msg_id="w8"))
        self.assertEqual(set(service.brain.memory.bot_msgs), {BOT_MSG, "b7"})
        self.assertIn("b7", json.loads(cfg.memory_file.read_text(encoding="utf-8"))["bot_msgs"])
        kenh = FakeKenh(service, {})
        run(service, kenh, [group_line("m1", "còn tháng trước?", quote={"owner_id": BOT, "msg_id": "b7"}),
                            group_line("m2", "còn tháng trước nữa?", quote={"owner_id": BOT, "msg_id": "w8"})])
        self.assertEqual(asked, ["còn tháng trước?"])   # tin thứ hai qua bộ lọc (chưa có bộ lọc: im)

    def test_queued_question_without_room_does_not_call_the_model(self):
        asked = []
        service, cfg = make_service(lambda user, question, history: asked.append(question))
        user = OWNER
        service.brain._sent["1111"].extend([NOW] * core.RATE_MAX)
        asyncio.run(service._answer(user, msg(thread="1111", frm="1111", group=False)))
        self.assertEqual(asked, [])
        self.assertEqual([(row["outcome"], row["replies"]) for row in logs(cfg)], [("rate_limited", 0)])

    def test_group_failures_are_said_once_every_ten_minutes(self):
        service, cfg = make_service(lambda user, question, history: model.Answer(model.FAILED, "error"))
        kenh = FakeKenh(service, {})
        run(service, kenh, [group_line(f"m{i}", "còn nợ?", quote={"owner_id": BOT, "msg_id": BOT_MSG}) for i in range(2)])
        self.assertEqual([item["text"] for item in kenh.lines if item["type"] == "send"], [model.FAILED])
        self.assertEqual([(row["outcome"], row["replies"]) for row in logs(cfg)], [("error", 1), ("error", 0)])

    def test_a_burst_of_images_is_read_once_and_answered_once(self):
        asked, read = [], []

        def answer(user, question, history, extra=(), who=None):
            asked.append((question, extra))
            return model.Answer("Khoản chuyển [t1.so_tien_vnd].", "answered", body="x", cost_nano_usd=100)

        def doc(image):
            read.append(image)
            return NS(name="doc_anh"), 7

        service, cfg = make_service(answer, doc=doc)
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        kenh = FakeKenh(service, {f"a{i}": JPEG for i in range(5)})
        run(service, kenh, [image_line(f"a{i}") for i in range(5)])
        # Mỗi ảnh tải một lần lúc tin tới để lưu cho trang Bot Zalo (anh_luu); lượt đọc lấy ảnh đã lưu, không xin kênh lần hai.
        self.assertEqual([item["msg_id"] for item in kenh.lines if item["type"] == "fetch_image"], [f"a{i}" for i in range(5)])
        self.assertEqual(len(read), anh_zalo.MAX_IMAGES)
        self.assertEqual(len(asked), 1)
        self.assertEqual((asked[0][0], len(asked[0][1])), (core.IMAGES_QUESTION, 3))
        sent = [item["text"] for item in kenh.lines if item["type"] == "send"]
        self.assertEqual(len(sent), 1)
        self.assertIn(doc_anh.NOTE, sent[0])
        self.assertIn("2 ảnh sau chưa đọc", sent[0])
        row = logs(cfg)[-1]
        self.assertEqual((row["outcome"], row["anh"], row["cost_nano_usd"]), ("answered", 5, 121))
        self.assertNotIn(JPEG, (cfg.log_dir / "2026-12.jsonl").read_text(encoding="utf-8"))

    def test_a_second_burst_while_the_first_is_read_is_kept_and_answered(self):
        asked = []

        def answer(user, question, history, extra=(), who=None):
            asked.append(question)
            return model.Answer("Đã xem.", "answered", body="Đã xem.")

        def doc(image):
            time.sleep(0.2)   # đọc chậm: ảnh thứ hai tới khi loạt đầu đã đóng mà chưa đọc xong
            return NS(name="doc_anh"), 0

        service, _cfg = make_service(answer, doc=doc)
        service.album_wait = 0.02
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        kenh = FakeKenh(service, {"a0": JPEG, "a1": JPEG})

        async def go():
            service.writer = kenh
            service.on_line(image_line("a0"))
            while service._albums:   # chờ đúng lúc loạt đầu đóng: ngủ cứng thì máy CI chậm gom cả hai ảnh vào một loạt
                await asyncio.sleep(0.005)
            service.on_line(image_line("a1"))
            while service._tasks:
                await asyncio.gather(*list(service._tasks))   # task nào ném lỗi (KeyError) thì test đỏ

        asyncio.run(go())
        self.assertEqual([item["msg_id"] for item in kenh.lines if item["type"] == "fetch_image"], ["a0", "a1"])
        self.assertEqual(asked, [core.IMAGE_QUESTION, core.IMAGE_QUESTION])
        self.assertEqual(service._albums, {})

    def test_reading_stops_when_no_send_is_left_and_the_spent_money_is_logged(self):
        service, cfg = make_service(lambda *a, **k: self.fail("không gọi model khi hết lượt gửi"))

        def doc(image):
            service.brain._sent["1111"].extend([NOW] * core.RATE_MAX)   # lượt gửi hết trong lúc đọc ảnh đầu
            return NS(name="doc_anh"), 7

        service.doc_anh = doc
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        kenh = FakeKenh(service, {f"a{i}": JPEG for i in range(3)})
        run(service, kenh, [image_line(f"a{i}") for i in range(3)])
        self.assertEqual([item["msg_id"] for item in kenh.lines if item["type"] == "fetch_image"], ["a0", "a1", "a2"])   # lưu cả ba
        self.assertEqual([(row["outcome"], row["anh"], row["cost_nano_usd"]) for row in logs(cfg)], [("rate_limited", 3, 7)])

    def test_reset_caption_logs_the_reading_cost(self):
        service, cfg = make_service(lambda *a, **k: None, doc=lambda image: (NS(name="doc_anh"), 9))
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        run(service, FakeKenh(service, {"c1": JPEG}), [image_line("c1", text="mới")])
        self.assertEqual([(row["outcome"], row["anh"], row["cost_nano_usd"]) for row in logs(cfg)], [("reset", 1, 9)])

    def test_caption_is_the_question_and_unreadable_images_get_one_short_reply(self):
        asked = []

        def answer(user, question, history, extra=(), who=None):
            asked.append(question)
            return model.Answer("Đã xem.", "answered", body="Đã xem.")

        service, _cfg = make_service(answer, doc=lambda image: (NS(name="doc_anh"), 0))
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        run(service, FakeKenh(service, {"c1": JPEG}), [image_line("c1", thread="7777", frm="3333", text="tiền của ai",
                                                                  thread_type="group", quote={"owner_id": BOT, "msg_id": BOT_MSG})])
        self.assertEqual(asked, ["tiền của ai"])

        never = []
        broken, cfg = make_service(lambda *a, **k: never.append(1), doc=lambda image: (None, 3))
        broken.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        kenh = FakeKenh(broken, {"b0": "too_big", "b1": JPEG, "b2": JPEG})
        run(broken, kenh, [image_line("b0"), image_line("b1")])
        broken.album_wait = 0
        run(broken, kenh, [image_line("b2")])   # loạt sau trong 10 phút: không nói lại
        self.assertEqual(never, [])
        self.assertEqual([item["text"] for item in kenh.lines if item["type"] == "send"], [core.IMAGE_UNREAD])
        self.assertEqual([(row["outcome"], row["anh"], row["cost_nano_usd"], row["replies"]) for row in logs(cfg)],
                         [("error", 2, 3, 1), ("error", 1, 3, 0)])
        self.assertEqual(broken.counters.snapshot(NOW).get("anh_too_big"), 1)

    def test_over_budget_images_say_so_without_reading(self):
        reader = NS(budget=NS(allows=lambda now: False))
        service, cfg = make_service(lambda *a, **k: None, doc=reader)
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        kenh = FakeKenh(service, {"c1": JPEG})
        run(service, kenh, [image_line("c1")])
        self.assertEqual([item["type"] for item in kenh.lines if item["type"] != "typing"], ["fetch_image", "send"])   # tải để lưu
        self.assertEqual([item["text"] for item in kenh.lines if item["type"] == "send"], [model.OVER_BUDGET])
        self.assertEqual(logs(cfg)[0]["problems"], ["het_han_muc"])

    def test_group_images_that_cannot_be_read_stay_silent_unless_they_quote_the_bot(self):
        service, cfg = make_service(lambda *a, **k: None, doc=lambda image: (None, 0))
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        service.brain.answering_to(msg("q1", text="đọc giúp ảnh này"), NOW)
        kenh = FakeKenh(service, {"g1": JPEG})
        run(service, kenh, [image_line("g1", thread="7777", frm="3333", thread_type="group")])
        self.assertEqual([item for item in kenh.lines if item["type"] == "send"], [])
        self.assertEqual([(row["outcome"], row["replies"]) for row in logs(cfg)], [("error", 0)])


def group_line(msg_id, text, from_id="3333", **extra):
    return line(type="message", msg_id=msg_id, thread_id="7777", from_id=from_id, ts=int(NOW * 1000), kind="text", text=text,
                thread_type="group", **extra)


class FilterServiceTests(unittest.TestCase):
    def test_rule_3_related_text_is_answered_and_chatter_is_only_logged(self):
        asked, judged = [], []

        def answer(user, question, history, who=None):
            asked.append(question)
            return model.Answer("Còn nợ.", "answered", body="Còn nợ.")

        def loc(question, context, owner_named, followed=False):
            judged.append((question, context, owner_named))
            return loc_nhom.Verdict("nợ" in question, "hoi_bot" if "nợ" in question else "chuyen_phiem", 90)

        service, cfg = make_service(answer, loc=loc)
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        kenh = FakeKenh(service, {})
        run(service, kenh, [group_line("m1", "ăn cơm chưa")])
        run(service, kenh, [group_line("m2", "@Chủ khách A còn nợ bao nhiêu", mentions=[{"uid": BOT, "pos": 0, "len": 4}])])
        self.assertEqual(asked, ["khách A còn nợ bao nhiêu"])   # bộ lọc đọc nguyên tin, bộ trả lời thì không có tên nick
        self.assertEqual(judged[0][2], False)
        self.assertEqual(judged[1], ("@Chủ khách A còn nợ bao nhiêu", [("Người khác", "ăn cơm chưa")], True))
        self.assertEqual([item["text"] for item in kenh.lines if item["type"] == "send"], ["Còn nợ."])
        rows = logs(cfg)
        self.assertEqual([(row["outcome"], row.get("ly_do"), row["cost_nano_usd"]) for row in rows],
                         [("bo_qua", "chuyen_phiem", 90), ("lien_quan", "hoi_bot", 90), ("answered", None, 0)])
        self.assertNotIn("ăn cơm", json.dumps(rows[0], ensure_ascii=False))   # tin bỏ qua: nhật ký không có chữ tin
        self.assertEqual(rows[0]["model"], "claude-haiku-5-5")

    def test_a_photo_caption_loses_the_name_of_the_channel_too(self):
        """Chú thích ở ảnh đầu hay ảnh sau của loạt đều bỏ tên nick."""
        for at in (0, 1):
            asked = []

            def answer(user, question, history, extra=(), who=None, asked=asked):
                asked.append(question)
                return model.Answer("Đã xem.", "answered", body="Đã xem.")

            service, _cfg = make_service(answer, doc=lambda image: (NS(name="doc_anh"), 0))
            service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
            photos = [image_line(f"a{i}", thread="7777", frm="3333", thread_type="group", text="@Chủ Tuấn chuyển khoản" if i == at else None, quote={"msg_id": BOT_MSG, "owner_id": BOT},
                                 **({"mentions": [{"uid": BOT, "pos": 0, "len": 4}]} if i == at else {})) for i in range(2)]
            run(service, FakeKenh(service, {"a0": JPEG, "a1": JPEG}), photos)
            with self.subTest(at=at):
                self.assertEqual(asked, ["Tuấn chuyển khoản"])

    def test_the_log_names_the_model_its_certainty_and_why_haiku_stepped_in(self):
        verdicts = iter([loc_nhom.Verdict(False, "chuyen_phiem", 90, "gemini-decision-2", 0.12),
                         loc_nhom.Verdict(False, "chuyen_phiem", 100, gemini_error="http_429")])
        service, cfg = make_service(lambda *a, **k: self.fail("không liên quan thì im"), loc=lambda *a: next(verdicts))
        kenh = FakeKenh(service, {})
        run(service, kenh, [group_line("m1", "ăn cơm chưa")])
        run(service, kenh, [group_line("m2", "trưa nay ăn gì")])
        self.assertEqual([(row["model"], row.get("xac_suat"), row.get("loi_gemini")) for row in logs(cfg)],
                         [("gemini-decision-2", 0.12, None), ("claude-haiku-5-5", None, "http_429")])
        self.assertEqual(service.counters.snapshot(NOW).get("loc_gemini_loi"), 1)

    def test_a_sender_judged_as_another_bot_is_remembered_and_dropped_even_when_quoting_the_bot(self):
        calls = []
        service, cfg = make_service(lambda *a, **k: self.fail("không trả lời bot khác"),
                                    loc=lambda *a: calls.append(1) or loc_nhom.Verdict(False, "bot_khac", 50))
        kenh = FakeKenh(service, {})
        run(service, kenh, [group_line("m1", "🔁 Container đổi tàu. Thay đổi so với lần báo trước")])
        run(service, kenh, [group_line("m2", "Em chỉ hỗ trợ tra booking", quote={"owner_id": BOT, "msg_id": BOT_MSG}),
                            group_line("m3", "🔁 Container đổi tàu")])
        self.assertEqual(calls, [1])
        self.assertEqual([(row["outcome"], row["ly_do"]) for row in logs(cfg)], [("bo_qua", "bot_khac")])   # ghi một lần
        self.assertEqual(service.counters.snapshot(NOW).get("group_bot"), 2)
        self.assertIn("7777:3333", json.loads(cfg.memory_file.read_text(encoding="utf-8"))["bots"])

    def test_the_filter_is_told_when_the_same_sender_was_just_answered(self):
        followed = []

        def loc(question, context, owner_named, recent=False):
            followed.append((question, recent))
            return loc_nhom.Verdict(True, "hoi_bot", 10)

        service, _cfg = make_service(lambda *a, **k: model.Answer("Còn nợ.", "answered", body="Còn nợ."), loc=loc)
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        kenh = FakeKenh(service, {})
        run(service, kenh, [group_line("m1", "khách A còn nợ bao nhiêu")])
        run(service, kenh, [group_line("m2", "mã 108 là gì vậy")])
        run(service, kenh, [group_line("m3", "còn khách B", from_id="4444")])
        self.assertEqual(followed, [("khách A còn nợ bao nhiêu", False), ("mã 108 là gì vậy", True), ("còn khách B", False)])
        brain_ = service.brain
        sample = msg()
        self.assertTrue(brain_.related_recently(sample, NOW + core.FOLLOW_SECONDS, core.FOLLOW_SECONDS))
        self.assertFalse(brain_.related_recently(sample, NOW + core.FOLLOW_SECONDS + 1, core.FOLLOW_SECONDS))
        self.assertFalse(brain_.related_recently(sample, NOW + core.RELATED_SECONDS + 1))   # ảnh theo sau vẫn 2 phút

    def test_rule_4_filter_errors_or_no_filter_mean_silence(self):
        for loc, reason in ((lambda *a: loc_nhom.Verdict(False, "qua_gio"), "qua_gio"), (None, "chua_co_bo_loc")):
            with self.subTest(reason=reason):
                asked = []
                service, cfg = make_service(lambda *a, asked=asked, **k: asked.append(1), loc=loc)
                service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
                kenh = FakeKenh(service, {})
                run(service, kenh, [group_line("m1", "khách A còn nợ bao nhiêu")])
                self.assertEqual((asked, [item for item in kenh.lines if item["type"] == "send"]), ([], []))
                self.assertEqual([(row["outcome"], row["ly_do"]) for row in logs(cfg)], [("loc_loi", reason)])

    def test_an_unexpected_filter_error_is_logged_and_the_next_message_still_goes_through(self):
        answers = iter([RuntimeError("đĩa đầy"), loc_nhom.Verdict(True, "hoi_bot")])

        def loc(*_):
            got = next(answers)
            if isinstance(got, Exception):
                raise got
            return got

        service, cfg = make_service(lambda *a, **k: model.Answer("Xong.", "answered", body="Xong."), loc=loc)
        kenh = FakeKenh(service, {})
        for i in (1, 2):
            run(service, kenh, [group_line(f"m{i}", "khách A còn nợ bao nhiêu")])
        self.assertEqual([(row["outcome"], row.get("ly_do")) for row in logs(cfg)][:2], [("loc_loi", "loi"), ("lien_quan", "hoi_bot")])

    def test_a_burst_waits_its_turn_and_loses_no_question(self):
        # 16/12/2026: tin thứ tư tới cùng lúc từng bị bỏ im, kể cả câu hỏi thật. Giờ chờ, vẫn không quá 3 lượt model cùng lúc.
        running, most, lock = [0], [0], threading.Lock()

        def loc(*_):
            with lock:
                running[0] += 1
                most[0] = max(most[0], running[0])
            time.sleep(0.02)
            with lock:
                running[0] -= 1
            return loc_nhom.Verdict(False, "khac")

        service, cfg = make_service(lambda *a, **k: None, loc=loc)
        run(service, FakeKenh(service, {}), [group_line(f"m{i}", f"câu {i}", from_id=str(3000 + i)) for i in range(12)])
        self.assertEqual([row["outcome"] for row in logs(cfg)], ["bo_qua"] * 12)
        self.assertEqual(most[0], loc_nhom.MAX_CHECKING)

    def test_the_stand_in_filter_never_mutes_a_person_for_a_day(self):
        calls = []
        service, cfg = make_service(lambda *a, **k: None, loc=lambda *a: calls.append(1) or loc_nhom.Verdict(False, "bot_khac", 50, gemini_error="qua_gio"))
        kenh = FakeKenh(service, {})
        for i in (1, 2):
            run(service, kenh, [group_line(f"m{i}", "nhắc tự động: mai nghỉ")])
        self.assertEqual((len(calls), len(logs(cfg))), (2, 2))   # tin sau vẫn được lọc, không bị bỏ

    def test_half_an_emoji_in_text_or_name_reaches_the_filter_whole(self):
        # Kênh cắt tên người gửi theo đơn vị UTF-16 nên có thể chẻ đôi emoji; chữ đó từng làm vỡ lúc ghi file và gọi model.
        half, seen = chr(0xD83D), []
        raw = json.dumps({"v": 1, "type": "message", "msg_id": "m1", "thread_id": "7777", "from_id": "3333", "ts": int(NOW * 1000), "kind": "text",
                          "text": "nợ khách A " + half, "thread_type": "group", "from_name": "Lan " + half}).encode()
        service, cfg = make_service(lambda *a, **k: None, loc=lambda text, *_: seen.append(text) or loc_nhom.Verdict(False, "khac"))
        run(service, FakeKenh(service, {}), [raw])
        self.assertEqual(seen, ["nợ khách A " + chr(0xFFFD)])
        self.assertEqual(protocol.parse(raw).from_name, "Lan " + chr(0xFFFD))
        self.assertEqual(protocol.parse(line(type="message", msg_id="m2", thread_id="7777", from_id="3333", ts=int(NOW * 1000), kind="text",
                                             text="nợ 😂")).text, "nợ 😂")
        self.assertEqual([row["outcome"] for row in logs(cfg)], ["bo_qua"])

    def test_the_filter_runs_at_most_twenty_times_a_minute_per_group(self):
        calls = []
        service, cfg = make_service(lambda *a, **k: None, loc=lambda *a: calls.append(1) or loc_nhom.Verdict(False, "chuyen_phiem"))
        kenh = FakeKenh(service, {})
        for i in range(loc_nhom.MAX_PER_MINUTE + 1):
            run(service, kenh, [group_line(f"m{i}", f"tin {i}")])
        self.assertEqual(len(calls), loc_nhom.MAX_PER_MINUTE)
        self.assertEqual((logs(cfg)[-1]["outcome"], logs(cfg)[-1]["ly_do"]), ("loc_loi", "dang_ban"))

    def test_rule_5_captioned_images_follow_the_filter_before_any_reading(self):
        asked = []

        def answer(user, question, history, extra=(), who=None):
            asked.append(question)
            return model.Answer("Đã xem.", "answered", body="Đã xem.")

        for related in (False, True):
            with self.subTest(related=related):
                asked.clear()
                read = []
                service, _cfg = make_service(answer, doc=lambda image, read=read: read.append(1) or (NS(name="doc_anh"), 0),
                                             loc=lambda *a, related=related: loc_nhom.Verdict(related, "hoi_bot" if related else "khac"))
                service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
                kenh = FakeKenh(service, {"c1": JPEG})
                run(service, kenh, [image_line("c1", thread="7777", frm="3333", text="ck hôm qua", thread_type="group")])
                fetched = [item["msg_id"] for item in kenh.lines if item["type"] == "fetch_image"]
                # Ảnh nhóm trong danh sách luôn được tải một lần để lưu (trang Bot Zalo), nhưng chỉ đọc khi chú thích liên quan.
                self.assertEqual((fetched, len(read), asked), (["c1"], 1, ["ck hôm qua"]) if related else (["c1"], 0, []))


if __name__ == "__main__":
    unittest.main()
