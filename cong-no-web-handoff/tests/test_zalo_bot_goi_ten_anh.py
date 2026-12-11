"""Nhóm: bot tự nhận ra tin liên quan, đọc ảnh trên Zalo (ZALO-BOT-01, 11/12/2026): giao thức kênh 0.5.0 (nhắc tên, tin được
trích, xin ảnh); trong nhóm tin nhắc tên hay trả lời tin của bot được trả lời ngay, tin nhắc người khác thì im, tin chữ khác qua bộ
lọc (`loc_nhom`, model giả); kiểm còn lượt gửi trước khi gọi model; gom loạt ảnh rồi đọc bằng `doc_anh` một lần trả lời. Không cần
Zalo, mạng hay model thật."""

import asyncio
import base64
import dataclasses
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
from zalo_bot import anh_zalo, brain, config, core, doc_anh, loc_nhom, model, protocol  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOW = dt.datetime(2026, 12, 11, 15, 0, tzinfo=VN).timestamp()
BOT = "999"
OWNER = config.User("1111", "chu@example.com", "admin")
GROUP = config.User("g:7777", "chu@example.com", "admin")
JPEG = base64.b64encode(b"\xff\xd8\xff\xe0" + b"\0" * 20).decode()


def line(**payload) -> bytes:
    return json.dumps({"v": 1, **payload}, ensure_ascii=False).encode()


def msg(msg_id="m1", *, thread="7777", frm="3333", kind="text", text="khách A còn nợ bao nhiêu", group=True, mentions=(), quote=None):
    return protocol.Message(msg_id, thread, frm, int(NOW * 1000), kind, text, False, group, mentions=tuple(mentions),
                            quote=protocol.Quote(quote, None) if quote else None)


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
        self.brain = core.Brain({"1111": OWNER}, enabled=True, memory=core.Memory(greeted={"g:7777"}), run_id="t", answering=True,
                                groups={"7777": GROUP})
        self.brain.own_id = BOT

    def test_rule_1_mention_or_reply_to_the_bot_asks_at_once_without_the_name(self):
        out = self.brain.on_message(at_bot("Cho hỏi @Bot  khách A còn nợ bao nhiêu"), NOW)
        self.assertEqual((out.counter, out.ask, out.question, out.check), ("ask", GROUP, "Cho hỏi khách A còn nợ bao nhiêu", False))
        reply = self.brain.on_message(msg("m2", text="còn tháng trước?", quote=BOT), NOW)
        self.assertEqual((reply.counter, reply.question, reply.check), ("ask", "còn tháng trước?", False))

    def test_rule_2_mentioning_someone_else_stays_silent(self):
        other = msg("m9", text="@Lan khách A còn nợ bao nhiêu", mentions=[protocol.Mention("4444", 0, 4)])
        self.assertEqual(self.brain.on_message(other, NOW), core.Outcome("group_quiet"))
        self.brain.own_id = None   # kênh chưa báo uid nick: nhắc tên ai cũng không biết là bot, im
        self.assertEqual(self.brain.on_message(at_bot(msg_id="m10"), NOW).counter, "group_quiet")

    def test_rule_3_other_text_waits_for_the_filter_without_greeting_or_typing(self):
        for i, text in enumerate(("ăn cơm chưa", "🔁 Container đổi tàu", "khách A còn nợ bao nhiêu")):
            out = self.brain.on_message(msg(f"m{i}", text=text), NOW)
            self.assertEqual((out.counter, out.commands, out.ask, out.question, out.check), ("loc", [], GROUP, text, True))
        reply_other = self.brain.on_message(msg("m7", text="ok", quote="4444"), NOW)   # trả lời người khác: vẫn để bộ lọc xét
        self.assertEqual(reply_other.counter, "loc")

    def test_without_a_model_or_for_old_and_non_text_messages_the_group_stays_silent(self):
        old = dataclasses.replace(msg("o1"), ts_ms=int((NOW - core.STALE_SECONDS - 1) * 1000))
        self.assertEqual(self.brain.on_message(old, NOW).counter, "group_quiet")
        self.assertEqual(self.brain.on_message(msg("s1", kind="sticker", text=None), NOW).counter, "group_quiet")
        fixed = core.Brain({}, enabled=True, memory=core.Memory(), run_id="t", answering=False, groups={"7777": GROUP})
        fixed.own_id = BOT
        self.assertEqual(fixed.on_message(msg("f1"), NOW).counter, "group_quiet")

    def test_only_the_name_gets_a_fixed_prompt_without_the_model(self):
        out = self.brain.on_message(at_bot("@Bot"), NOW)
        self.assertEqual((out.counter, out.ask, texts(out.commands)), ("ask_what", None, [core.ASK_WHAT]))

    def test_rule_5_images_are_related_and_captions_go_through_rules_1_to_3(self):
        self.brain.read_images = True
        plain = self.brain.on_message(msg("p0", kind="image", text=None), NOW)
        self.assertEqual((plain.counter, plain.check, plain.question), ("ask", False, ""))
        captioned = self.brain.on_message(msg("p1", kind="image", text="ảnh chuyển khoản hôm qua"), NOW)
        self.assertEqual((captioned.counter, captioned.check), ("loc", True))
        called = self.brain.on_message(at_bot("@Bot ảnh chuyển khoản", msg_id="p2", kind="image"), NOW)
        self.assertEqual((called.counter, called.question, called.check), ("ask", "ảnh chuyển khoản", False))
        other = msg("p3", kind="image", text="@Lan xem", mentions=[protocol.Mention("4444", 0, 4)])
        self.assertEqual(self.brain.on_message(other, NOW).counter, "group_quiet")

    def test_rule_7_group_greeting_is_short_once_and_says_how_to_ask_again(self):
        fresh = core.Brain({}, enabled=True, memory=core.Memory(greeted={"7777"}), run_id="t", answering=True, groups={"7777": GROUP})
        fresh.own_id = BOT
        first = texts(fresh.on_message(at_bot(), NOW).commands)
        self.assertEqual(first, [f"{core.GREETING} {core.GROUP_HINT}"])
        self.assertNotIn("@", first[0])
        self.assertEqual(texts(fresh.on_message(at_bot(msg_id="m2"), NOW).commands), [])

    def test_rule_6_no_room_to_send_means_no_model_call_not_even_the_filter(self):
        self.brain._sent["7777"].extend([NOW] * core.RATE_MAX)
        for out in (self.brain.on_message(at_bot(), NOW), self.brain.on_message(msg("m2", text="ăn cơm chưa"), NOW)):
            self.assertEqual((out.counter, out.ask, out.commands, out.log["replies"]), ("rate_limited", None, [], 0))
        greet = core.Brain({}, enabled=True, memory=core.Memory(), run_id="t", answering=True, groups={"7777": GROUP})
        greet.own_id = BOT
        greet._sent["7777"].extend([NOW] * (core.RATE_MAX - 1))   # còn một lượt: để cho câu trả lời, chưa chào
        out = greet.on_message(at_bot(), NOW)
        self.assertEqual((out.counter, texts(out.commands)), ("ask", []))
        self.assertNotIn("g:7777", greet.memory.greeted)

    def test_private_images_without_reader_say_no_image_once_per_ten_minutes(self):
        private = core.Brain({"1111": OWNER}, enabled=True, memory=core.Memory(greeted={"1111"}), run_id="t", answering=True)
        said = [texts(private.on_message(msg(f"p{i}", thread="1111", frm="1111", kind="image", text=None, group=False), NOW + i).commands)
                for i in range(6)]
        self.assertEqual(said, [[core.NO_IMAGE]] + [[]] * 5)
        at = NOW + core.NO_IMAGE_EVERY + 6
        later = private.on_message(dataclasses.replace(msg("p9", thread="1111", frm="1111", kind="image", text=None, group=False),
                                                       ts_ms=int(at * 1000)), at)
        self.assertEqual(texts(later.commands), [core.NO_IMAGE])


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
        ]
        for client, expected in cases:
            with self.subTest(expected=expected):
                self.assertEqual(loc_nhom.LocNhom(client, FakeBudget(), clock=lambda: NOW)("x", []), expected)
        shut = FakeClient("{}")
        self.assertEqual(loc_nhom.LocNhom(shut, FakeBudget(False), clock=lambda: NOW)("x", []), loc_nhom.Verdict(False, "het_han_muc"))
        self.assertEqual(shut.calls, [])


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
    folder = Path(tempfile.mkdtemp())
    cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                        release_link=folder / "current", model="claude-sonnet-5-5")
    service = brain.Service(cfg, {"1111": OWNER}, core.Memory(greeted={"1111", "g:7777"}), clock=lambda: NOW, answerer=NS(answer=answer),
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

    def test_group_question_reaches_the_model_without_the_bot_name(self):
        asked = []

        def answer(user, question, history):
            asked.append(question)
            return model.Answer("Còn nợ.", "answered", body="Còn nợ.")

        service, _cfg = make_service(answer)
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        kenh = FakeKenh(service, {})
        run(service, kenh, [
            line(type="message", msg_id="m1", thread_id="7777", from_id="3333", ts=int(NOW * 1000), kind="text", text="ăn cơm chưa @Lan",
                 thread_type="group", mentions=[{"uid": "4444", "pos": 12, "len": 4}]),
            line(type="message", msg_id="m2", thread_id="7777", from_id="3333", ts=int(NOW * 1000), kind="text",
                 text="@Bot khách A còn nợ bao nhiêu", thread_type="group", mentions=[{"uid": BOT, "pos": 0, "len": 4}]),
        ])
        self.assertEqual(asked, ["khách A còn nợ bao nhiêu"])
        self.assertEqual([item["text"] for item in kenh.lines if item["type"] == "send"], ["Còn nợ."])
        self.assertEqual(service.counters.snapshot(NOW).get("group_quiet"), 1)

    def test_queued_question_without_room_does_not_call_the_model(self):
        asked = []
        service, cfg = make_service(lambda user, question, history: asked.append(question))
        user = OWNER
        service.brain._sent["1111"].extend([NOW] * core.RATE_MAX)
        asyncio.run(service._answer(user, msg(thread="1111", frm="1111", group=False)))
        self.assertEqual(asked, [])
        self.assertEqual([(row["outcome"], row["replies"]) for row in logs(cfg)], [("rate_limited", 0)])

    def test_a_burst_of_images_is_read_once_and_answered_once(self):
        asked, read = [], []

        def answer(user, question, history, extra=()):
            asked.append((question, extra))
            return model.Answer("Khoản chuyển [t1.so_tien_vnd].", "answered", body="x", cost_nano_usd=100)

        def doc(image):
            read.append(image)
            return NS(name="doc_anh"), 7

        service, cfg = make_service(answer, doc=doc)
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        kenh = FakeKenh(service, {f"a{i}": JPEG for i in range(5)})
        run(service, kenh, [image_line(f"a{i}") for i in range(5)])
        self.assertEqual([item["msg_id"] for item in kenh.lines if item["type"] == "fetch_image"], ["a0", "a1", "a2"])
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

    def test_caption_is_the_question_and_unreadable_images_get_one_short_reply(self):
        asked = []

        def answer(user, question, history, extra=()):
            asked.append(question)
            return model.Answer("Đã xem.", "answered", body="Đã xem.")

        service, _cfg = make_service(answer, doc=lambda image: (NS(name="doc_anh"), 0))
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        run(service, FakeKenh(service, {"c1": JPEG}), [image_line("c1", thread="7777", frm="3333", text="@Bot tiền của ai",
                                                                  thread_type="group", mentions=[{"uid": BOT, "pos": 0, "len": 4}])])
        self.assertEqual(asked, ["tiền của ai"])

        never = []
        broken, cfg = make_service(lambda *a, **k: never.append(1), doc=lambda image: (None, 3))
        broken.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        kenh = FakeKenh(broken, {"b0": "too_big", "b1": JPEG})
        run(broken, kenh, [image_line("b0"), image_line("b1")])
        self.assertEqual(never, [])
        self.assertEqual([item["text"] for item in kenh.lines if item["type"] == "send"], [core.IMAGE_UNREAD])
        self.assertEqual([(row["outcome"], row["anh"], row["cost_nano_usd"]) for row in logs(cfg)], [("error", 2, 3)])
        self.assertEqual(broken.counters.snapshot(NOW).get("anh_too_big"), 1)


def group_line(msg_id, text, **extra):
    return line(type="message", msg_id=msg_id, thread_id="7777", from_id="3333", ts=int(NOW * 1000), kind="text", text=text,
                thread_type="group", **extra)


class FilterServiceTests(unittest.TestCase):
    def test_rule_3_related_text_is_answered_and_chatter_is_only_logged(self):
        asked, judged = [], []

        def answer(user, question, history):
            asked.append(question)
            return model.Answer("Còn nợ.", "answered", body="Còn nợ.")

        def loc(question, context):
            judged.append((question, context))
            return loc_nhom.Verdict("nợ" in question, "hoi_bot" if "nợ" in question else "chuyen_phiem", 90)

        service, cfg = make_service(answer, loc=loc)
        service.brain.memory.greeted.discard("g:7777")
        service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
        kenh = FakeKenh(service, {})
        run(service, kenh, [group_line("m1", "ăn cơm chưa")])
        run(service, kenh, [group_line("m2", "khách A còn nợ bao nhiêu")])
        self.assertEqual(asked, ["khách A còn nợ bao nhiêu"])
        self.assertEqual(judged[1], ("khách A còn nợ bao nhiêu", [("Người khác", "ăn cơm chưa")]))
        self.assertEqual([item["text"] for item in kenh.lines if item["type"] == "send"], [f"{core.GREETING} {core.GROUP_HINT}", "Còn nợ."])
        rows = logs(cfg)
        self.assertEqual([(row["outcome"], row.get("ly_do"), row["cost_nano_usd"]) for row in rows],
                         [("bo_qua", "chuyen_phiem", 90), ("lien_quan", "hoi_bot", 90), ("answered", None, 0)])
        self.assertNotIn("ăn cơm", json.dumps(rows[0], ensure_ascii=False))   # tin bỏ qua: nhật ký không có chữ tin
        self.assertEqual(rows[0]["model"], "claude-haiku-5-5")

    def test_rule_4_filter_errors_or_no_filter_mean_silence(self):
        for loc, reason in ((lambda q, c: loc_nhom.Verdict(False, "qua_gio"), "qua_gio"), (None, "chua_co_bo_loc")):
            with self.subTest(reason=reason):
                asked = []
                service, cfg = make_service(lambda *a, asked=asked, **k: asked.append(1), loc=loc)
                service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
                kenh = FakeKenh(service, {})
                run(service, kenh, [group_line("m1", "khách A còn nợ bao nhiêu")])
                self.assertEqual((asked, [item for item in kenh.lines if item["type"] == "send"]), ([], []))
                self.assertEqual([(row["outcome"], row["ly_do"]) for row in logs(cfg)], [("loc_loi", reason)])

    def test_rule_5_captioned_images_follow_the_filter_before_any_download(self):
        asked = []

        def answer(user, question, history, extra=()):
            asked.append(question)
            return model.Answer("Đã xem.", "answered", body="Đã xem.")

        for related in (False, True):
            with self.subTest(related=related):
                asked.clear()
                service, _cfg = make_service(answer, doc=lambda image: (NS(name="doc_anh"), 0),
                                            loc=lambda q, c, related=related: loc_nhom.Verdict(related, "hoi_bot" if related else "khac"))
                service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
                kenh = FakeKenh(service, {"c1": JPEG})
                run(service, kenh, [image_line("c1", thread="7777", frm="3333", text="ck hôm qua", thread_type="group")])
                fetched = [item["msg_id"] for item in kenh.lines if item["type"] == "fetch_image"]
                self.assertEqual((fetched, asked), (["c1"], ["ck hôm qua"]) if related else ([], []))


if __name__ == "__main__":
    unittest.main()
