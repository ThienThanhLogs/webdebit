"""Ngữ cảnh hỏi tiếp trên Zalo (ZALO-BOT-01 "Ngữ cảnh hỏi tiếp trên Zalo", 11/12/2026): ngữ cảnh chung cả nhóm; lượt lưu kèm sổ đã tra;
nhóm ghi người hỏi; trích câu trả lời cũ thì lượt đó đứng cuối. Bộ trả lời giả, dữ liệu giả."""

import asyncio
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import brain, config, core, model, protocol, tools  # noqa: E402

NOW = 1_800_000_000.0
OWNER = config.User("1111", "chu@example.com", "admin")
GROUP = config.User("g:7777", "chu@example.com", "admin")
FOOTER = "Sổ: Khách A (mã 12) · tháng 11/2026\nNguồn: so-khach · dữ liệu lúc 09:00 11/12\nMở: https://x.example"


def message(msg_id, text, *, frm="3333", name=None, group=True, quote=None):
    thread = "7777" if group else frm
    return protocol.Message(msg_id, thread, frm, int(NOW * 1000), "text", text, False, group, name,
                            quote=protocol.Quote("999", quote) if quote else None)


def make_service(record):
    folder = Path(unittest.enterModuleContext(tempfile.TemporaryDirectory()))
    cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                        release_link=folder / "current", model="claude-sonnet-5-5")

    def answer(user, question, history, **kwargs):
        record.append((question, list(history), kwargs))
        return model.Answer(f"đáp {question}", "answered", body=f"đáp {question}", footer=FOOTER if "khách A" in question else "")

    service = brain.Service(cfg, {"1111": OWNER}, core.Memory(), clock=lambda: NOW, answerer=NS(answer=answer),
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


class UnansweredTests(unittest.TestCase):
    """Câu bot không trả lời được vẫn ở ngữ cảnh, để người hỏi gõ thêm mã hay tên là tiếp được (WeChat 25/12/2026)."""

    def serve(self, *outcomes):
        record, left = [], list(outcomes)
        service = make_service(record)
        good = service.answerer.answer

        def answer(user, question, history, **kwargs):
            out = good(user, question, history, **kwargs)
            outcome = left.pop(0) if left else "answered"
            if outcome == "raise":
                raise RuntimeError("hỏng")
            return out if outcome == "answered" else model.Answer("Câu cố định.", outcome)

        service.answerer = NS(answer=answer)
        return service, record

    def test_the_question_is_kept_without_the_fixed_reply(self):
        for outcome in ("not_sure", "too_slow", "error", "raise"):
            with self.subTest(outcome=outcome):
                service, record = self.serve(outcome)
                ask(service, OWNER, message("p1", "chuối mẫu còn nợ bao nhiêu", frm="1111", group=False))
                ask(service, OWNER, message("p2", "951", frm="1111", group=False))
                self.assertEqual(record[1][1], [("chuối mẫu còn nợ bao nhiêu", "")])

    def test_flagging_a_failed_reply_leaves_the_turn_open(self):
        service, _record = self.serve("not_sure")
        ask(service, OWNER, message("p1", "chuối mẫu còn nợ bao nhiêu", frm="1111", group=False))
        service.mark_flagged("p1", "phải là sổ khác")
        self.assertEqual(service.recent("1111", NOW), [("chuối mẫu còn nợ bao nhiêu", "")])

    def test_refused_and_over_budget_questions_are_not_kept(self):
        for outcome in ("refused", "over_budget"):
            with self.subTest(outcome=outcome):
                service, record = self.serve(outcome)
                ask(service, OWNER, message("p1", "câu một", frm="1111", group=False))
                ask(service, OWNER, message("p2", "câu hai", frm="1111", group=False))
                self.assertEqual(record[1][1], [])

    def test_what_a_turn_leaves_behind(self):
        table = NS(rows=[1])
        with mock.patch.object(model.anh_bang, "said", return_value="(bảng)"):
            self.assertEqual(model.said_in_turn(model.Answer("x", "answered", body="b", footer=FOOTER, bang=table)),
                             "b\n(bảng)\nSổ đã nói: Khách A (sổ 12) · tháng 11/2026")
            self.assertEqual(model.said_in_turn(model.Answer(model.NOT_SURE, "not_sure", bang=table)), "")   # ảnh dựng dở không thành câu đáp
        self.assertIsNone(model.said_in_turn(model.Answer(model.REFUSED, "refused")))
        self.assertIsNone(model.said_in_turn(model.Answer("x", "answered")))

    def test_group_turn_names_the_asker(self):
        service, record = self.serve("not_sure")
        ask(service, GROUP, message("m1", "nợ khách A?", name="An"))
        ask(service, GROUP, message("m2", "951", name="An"))
        self.assertEqual(record[1][1], [("[An] nợ khách A?", "")])

    def test_the_model_is_told_the_question_is_still_open(self):
        text = model.with_history("951", [("chuối mẫu còn nợ bao nhiêu", "")], NOW)
        self.assertIn(f"Hỏi: chuối mẫu còn nợ bao nhiêu\nĐáp: {model.UNANSWERED}", text)
        self.assertIn(model.UNANSWERED_NOTE, text)
        self.assertNotIn(model.UNANSWERED_NOTE, model.with_history("951", [("a", "b")], NOW))

    def test_only_the_askers_latest_failed_questions_still_wait(self):
        """Khách A hỏng, khách B đã đáp, rồi "tháng trước thì sao" là hỏi khách B; trong nhóm, câu hỏng của người khác không chờ mình."""
        a, b, more = ("khách A nợ?", ""), ("khách B nợ?", "đáp"), ("951", "")
        an, binh, binh_done = ("[An] khách A nợ?", ""), ("[Bình] khách B nợ?", ""), ("[Bình] khách B nợ?", "đáp")
        followed = (binh[0] + model.FOLLOW_MARK, "")
        followed_done = (binh_done[0] + model.FOLLOW_MARK, "đáp")
        for turns, asker, want in (([a, b], None, [b]), ([b, a], None, [b, a]), ([a, more], None, [more]), ([a, b, more], None, [b, more]),
                                   ([an, binh_done], "An", [an, binh_done]), ([an, binh_done], "Bình", [binh_done]),
                                   ([binh, an], "An", [an]), ([an, followed], "An", [followed]),   # trích câu hỏng của người khác về khách khác
                                   ([an, followed_done], "An", [followed_done]), ([], None, [])):
            with self.subTest(turns=turns, asker=asker):
                self.assertEqual(model.open_turns(turns, asker), want)

    def test_asking_which_ledger_does_not_close_the_question(self):
        """ "951 tháng 11 còn nợ bao nhiêu" hỏng → "951" → bot hỏi sổ nào → "chuối": vẫn là câu hỏi tháng 11."""
        failed, an = ("951 tháng 11 còn nợ bao nhiêu", ""), ("[An] 951 tháng 11?", "")
        for reply in ("Có 2 sổ khớp «951»: MẪU 951 (Chuối) hay THỬ 951 (Dừa)?", "Có 2 sổ khớp. Sổ nào？", "Không thấy khách tên \"951\". Cho tên đầy đủ, mã HTH hoặc mã sổ.",
                      "Có 2 sổ khớp \"951\", chọn sổ nào:\n1. MẪU 951 (Chuối) – sổ 176\n2. THỬ 951 (Dừa) – sổ 256",   # danh sách ở cuối, không kết bằng dấu hỏi (đo trên câu đáp thật 26/12/2026)
                      "Có hai sổ khớp, chưa rõ là sổ nào.", "Có 2 sổ gần giống tên đã gõ:\n1. MẪU 951\n2. THỬ 951\n\nNếu là số cont thì gõ đủ số.",
                      "Muốn xem sổ nào?\n\n1. MẪU 951\n2. THỬ 951", "Khách nào: MẪU 951 hay THỬ 951.", "MẪU 951 hay THỬ 951?", "MẪU 951 hay THỬ 951？"):
            with self.subTest(reply=reply):
                self.assertEqual(model.open_turns([failed, ("951", reply)]), [failed, ("951", reply)])
                self.assertEqual(model.open_turns([an, ("[An] 951", reply)], "An"), [an, ("[An] 951", reply)])
                self.assertEqual(model.open_turns([an, ("[An] 951", reply)], "Bình"), [("[An] 951", reply)])
                self.assertEqual(model.open_turns([failed, ("951", reply), ("chuối", "Còn nợ 5 triệu.")]), [("951", reply), ("chuối", "Còn nợ 5 triệu.")])
        for reply in ("MẪU 951 còn nợ 5.000.000 đ. Xem tháng nào?", "MẪU 951 đã hết nợ. Xem tháng nào?\nSổ đã nói: MẪU 951 (sổ 15)", "Tháng này chưa khách nào trả.", "Mã HTH của khách đó là HTH951.",
                      "Không có sổ nào trong 5 sổ này có chuyến.", "Tháng 11 không có khách nào khác ghi số."):
            with self.subTest(reply=reply):
                self.assertEqual(model.open_turns([failed, ("951", reply)]), [("951", reply)])

    def test_a_failed_question_stops_waiting_once_the_asker_types_another_customer(self):
        """907 tháng 10 hỏng → "907" → bot hỏi sổ nào → "954" → bot hỏi sổ nào → "chuối": hỏi 954, không được đọc nợ tháng 10 của 907 (phiên review PR 1197)."""
        failed, names = ("907 tháng 10 nợ bao nhiêu", ""), ("Tuấn dừa tháng 9 nợ nhiêu", "")
        for reply in ("Có 2 sổ khớp, chọn sổ nào:\n1. MẪU (Chuối)\n2. THỬ (Dừa)", "MẪU (Chuối) hay THỬ (Dừa)?"):
            for turn, later, waits in ((failed, ["907", "954"], False), (failed, ["954"], False), (failed, ["Tuấn"], False), (failed, ["954", "907"], False),
                                       (failed, ["907", "907 hợp"], True), (failed, ["tháng 11"], True), (failed, ["chuối"], True), (failed, ["HTH907"], True),
                                       (("907 hợp tháng 10 nợ?", ""), ["907 bình"], False), (names, ["Tuấn"], True), (names, ["Tiến"], False), (names, ["907"], False), (("tháng 10 còn nợ bao nhiêu", ""), ["907"], True)):
                after = [(asked, reply) for asked in later]
                with self.subTest(turn=turn, later=later, reply=reply):
                    self.assertEqual(model.open_turns([turn, *after]), [turn, *after] if waits else after)
                    mine = [(f"[An] {asked}", said) for asked, said in (turn, *after)]
                    self.assertEqual(model.open_turns(mine, "An"), mine if waits else mine[1:])
                    others = [mine[0], *((f"[Bình] {asked}", said) for asked, said in after)]   # người khác gõ mã khác thì câu của An vẫn chờ
                    self.assertEqual(model.open_turns(others, "An"), others)
        second = ("954 tháng 9 nợ bao nhiêu", "")   # hai câu hỏng liền nhau: chỉ câu sau còn chờ
        self.assertEqual(model.open_turns([failed, second]), [second])
        followed = ("[Bình] 954 nợ?" + model.FOLLOW_MARK, "")
        self.assertEqual(model.open_turns([("[An] 907 nợ?", ""), followed], "An"), [followed])
        same = [("[An] 907 hợp tháng 10 nợ?", ""), ("[Bình] 907 nợ?" + model.FOLLOW_MARK, "")]   # trích câu của người khác về cùng khách
        self.assertEqual(model.open_turns(same, "An"), same)

    def test_yes_still_answers_the_last_thing_the_bot_asked(self):
        """Bot hỏi lại "Sổ …?", người hỏi đáp "đúng", lượt đó hỏng: đáp "đúng" lần nữa vẫn chọn đúng sổ vừa được hỏi."""
        rows = [{"id": 7, "name": "SAO 泛星", "commodity": "Sầu riêng", "transport_mode": "CANG"},
                {"id": 8, "name": "DUONG BO SAO 泛星 956", "commodity": "Sầu riêng", "transport_mode": "BO"}]
        asked = ("sao hn nợ nhiêu", "Không thấy đúng tên đó. Sổ SAO 泛星?")
        for turns in ([asked], [asked, ("đúng", "")], [asked, ("đúng", ""), ("ừ", "")]):
            with self.subTest(turns=len(turns)):
                self.assertEqual(model.BookGate("đúng", turns).asked_name({"ten": "SAO"}, rows), {"ten": "SAO", tools.AGREED: 7})
        self.assertNotIn(tools.AGREED, model.BookGate("đúng", [("đúng", "")]).asked_name({"ten": "SAO"}, rows))

    def test_a_name_typed_in_a_failed_question_was_typed_by_the_asker(self):
        rows = [{"id": 7, "name": "SAO 泛星", "commodity": "Sầu riêng", "transport_mode": "CANG"}]
        self.assertNotIn(tools.GUESSED, model.BookGate("tháng này", [("sao nợ nhiêu", "")]).asked_name({"ten": "SAO"}, rows))
        self.assertIn(tools.GUESSED, model.BookGate("tháng này", []).asked_name({"ten": "SAO"}, rows))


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
