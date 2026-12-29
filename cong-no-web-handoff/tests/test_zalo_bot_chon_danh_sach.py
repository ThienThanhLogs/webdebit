"""Tên khách khớp nhiều sổ: máy đưa danh sách đánh số và tự đọc câu chọn (chon_danh_sach.py, thẻ v410, 27/12/2026). Đi từ tin tới tới tin gửi; chỉ chat riêng; dữ liệu giả."""

import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import test_zalo_bot_giau_so_khach as base
from test_zalo_bot_hermes import TOTALS, FakeHermes
from test_zalo_bot_model import FakeClient, final, tool_use
from test_zalo_bot_tools import ADMIN, DATA, NOW
from zalo_bot import (
    brain,
    budget,
    chon_danh_sach,
    config,
    core,
    hermes,
    hermes_tools,
    model,
    protocol,
    webapi,
)

BOOKS = [{"id": 9, "name": "TUAN KIET", "status": "active", "commodity": "Chuối", "transport_mode": "CANG"}, {"id": 7, "name": "KIET", "status": "active", "commodity": "Chuối", "transport_mode": "CANG"},
         {"id": 8, "name": "KIET", "status": "active", "commodity": "Dừa", "transport_mode": "CANG"}, {"id": 6, "name": "LAN", "status": "active", "commodity": "Dừa"}]
OLD = (NOW - 60, "Tuấn Kiệt còn nợ bao nhiêu", "TUAN KIET còn nợ.\nSổ đã nói: TUAN KIET (sổ 9) · tháng 11/2026", "cu")
ASKS = "Có mấy sổ KIET, bạn hỏi sổ nào?"
KIET = "Kiệt còn nợ bao nhiêu"


def find(name):
    return "tim_khach", {"ten": name}


def debt(ident):
    return "no_khach", {"khach_id": ident}


class ListCase(base.Case):
    books = BOOKS

    def setUp(self):
        super().setUp()
        patch = mock.patch.dict(DATA, {"/api/v7/customers": {"customers": self.books}, "/api/v7/ledger?customer=6": DATA["/api/v7/ledger?customer=9"]})
        patch.start()
        self.addCleanup(patch.stop)
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.cfg = config.Config(enabled=True, users_file=self.dir / "u.json", socket=self.dir / "s.sock", state_dir=self.dir / "state", release_link=self.dir / "current")
        self.clock = [NOW]
        self.money = budget.Budget(self.dir / "budget.json", cap_usd=30)
        self.answerer = model.Answerer(FakeClient(), model="claude-opus-5-5", effort="medium", budget=self.money, api=webapi.WebApi(opener=base.Opener()), clock=lambda: self.clock[0])
        self.service = brain.Service(self.cfg, {ADMIN.zalo_id: ADMIN}, core.Memory(), clock=lambda: self.clock[0], answerer=self.answerer)
        self.service._history[ADMIN.zalo_id] = [OLD]
        self.sent = []

        async def send(commands, *, record=True):
            self.sent += [json.loads(command) for command in commands]

        self.service.send = send
        self.count = 0

    def say(self, text, *script, frm="1111", group=False, quote=None):
        """Một tin tới: (chữ bot gửi, câu model đọc; None là model không được gọi)."""
        self.count += 1
        self.answerer.client = client = FakeClient(*script)
        msg = protocol.Message(f"m{self.count}", "nhom1" if group else frm, frm, int(self.clock[0] * 1000), "text", text, False, group, quote=quote)
        before = len(self.sent)
        user = config.User("g:nhom1", ADMIN.login, "admin") if group else ADMIN
        asyncio.run(self.service._answer(user, msg))
        replies = "\n".join(command["text"] for command in self.sent[before:] if command["type"] == "send")
        return replies, client.requests[0]["messages"][0]["content"] if client.requests else None

    def ask_kiet(self, **who):
        return self.say(KIET, tool_use(find("Kiệt")), final(ASKS), final(ASKS), **who)

    @staticmethod
    def number(listed, start):
        return next(line.split(".")[0] for line in listed.split("\n") if line.partition(". ")[2].startswith(start))

    def answered(self, reply, *calls, said="Đã tra {t1.ten}.", **who):
        return self.say(reply, *([tool_use(*calls)] if calls else []), final(said), final(said), **who)

    def logged(self):
        return [json.loads(row).get("ds") for row in (self.cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8").splitlines()]


class ListTest(ListCase):
    def test_the_machine_writes_the_list_and_forgets_the_earlier_customer(self):
        listed, _read = self.ask_kiet()
        self.assertTrue(listed.startswith('Tên "Kiệt" khớp 3 sổ. Sổ nào?\n1. '), listed)
        self.assertTrue(listed.endswith("Gõ số để chọn."))
        for line in ("KIET (Chuối) · cảng", "KIET (Dừa) · cảng", "TUAN KIET · Chuối, cảng"):
            self.assertIn(line, listed)
        self.assertNotIn(ASKS, listed)
        turns = self.service._history[ADMIN.zalo_id]
        self.assertEqual([turn[1] for turn in turns], [OLD[1], KIET])
        self.assertEqual(turns[1][2], listed)
        self.assertNotIn("sổ 9", json.dumps(turns, ensure_ascii=False))
        self.assertEqual([turn[3] for turn in turns], ["cu", "m1"])   # mã tin giữ nguyên, để trích lại vẫn hỏi tiếp được   # tên, tháng của câu cũ còn; mã sổ thì không
        self.assertIn("TUAN KIET", turns[0][2])
        self.assertEqual(self.logged(), ["hoi"])

    def test_a_number_asks_the_first_question_again_for_that_book(self):
        listed, _read = self.ask_kiet()
        for_seven = self.number(listed, "KIET (Chuối)")
        reply, read = self.answered(for_seven, debt(7))
        self.assertIn("Kiệt (sổ 7) còn nợ bao nhiêu", read)
        self.assertNotIn("sổ 9", read)
        self.assertIn("KIET", reply)
        self.assertEqual(self.logged(), ["hoi", "chon"])
        self.assertIn("(sổ 7)", self.service._history[ADMIN.zalo_id][-1][1])

    def test_the_picked_book_is_read_before_the_model_runs(self):
        """"(sổ 7)" đúng dạng thì bot tra sẵn nợ sổ đó: model trả lời được mà không gọi công cụ nào."""
        listed, _read = self.ask_kiet()
        reply, read = self.answered(self.number(listed, "KIET (Chuối)"), said="{t1.ten} còn nợ {t1.no_vnd}.")
        self.assertTrue(reply.startswith("KIET (Chuối) còn nợ 350 triệu."), reply)
        self.assertIn('"khach_id": 7', read)

    def test_the_gate_opens_the_picked_book_even_after_the_model_searches_the_name_again(self):
        listed, _read = self.ask_kiet()
        self.answered(self.number(listed, "KIET (Chuối)"), find("Kiệt"), debt(8), debt(7))
        called = self.answerer.client.requests[-1]["messages"][-1]["content"]
        self.assertEqual([json.loads(block["content"]).get("loi") for block in called], [None, "chua_chon_so", None])

    def test_words_never_open_a_book_and_drop_the_earlier_turns(self):
        for reply in ("chuối", "bỏ đi", "Tuấn", "đúng", "cả hai", "không, dừa", "4", "0", "sổ 9 đó", "sổ 12", "1 tháng 10"):
            with self.subTest(reply=reply):
                self.service._history[ADMIN.zalo_id] = [OLD]
                self.clock[0] += 60
                self.ask_kiet()
                _reply, read = self.say(reply, final("Bạn muốn hỏi khách nào?"), final("Bạn muốn hỏi khách nào?"))
                self.assertIsNotNone(read)
                self.assertNotIn("Tuấn Kiệt còn nợ", read)
                self.assertNotIn("Câu hỏi mới: Kiệt (sổ", read)
                self.assertEqual(self.logged()[-1], "bo")
                _again, read = self.say("1", final("Bạn muốn hỏi khách nào?"), final("Bạn muốn hỏi khách nào?"))
                self.assertNotIn("Câu hỏi mới: Kiệt (sổ", read)   # danh sách chỉ dùng cho câu ngay sau nó

    def test_a_list_expires_and_reset_drops_it(self):
        self.ask_kiet()
        self.clock[0] += chon_danh_sach.KEEP_SECONDS + 1
        _reply, read = self.answered("1", said="Bạn muốn hỏi khách nào?")
        self.assertNotIn("Câu hỏi mới: Kiệt (sổ", read)
        self.ask_kiet()
        self.say("câu mới")
        _reply, read = self.answered("1", said="Bạn muốn hỏi khách nào?")
        self.assertNotIn("Câu hỏi mới: Kiệt (sổ", read)

    def test_no_list_when_an_amount_was_read_in_the_same_turn(self):
        said = "Đã tra {t2.ten}. Còn Kiệt thì sổ nào?"
        reply, _read = self.say("Lan và Kiệt còn nợ bao nhiêu", tool_use(find("Lan"), debt(6), find("Kiệt")), final(said), final(said))
        self.assertNotIn("Gõ số để chọn.", reply)
        self.assertEqual(self.logged(), [None])

    def test_asking_for_the_exact_figure_survives_the_pick(self):
        listed, _read = self.say("Kiệt nợ chính xác bao nhiêu", tool_use(find("Kiệt")), final(ASKS), final(ASKS))
        reply, _read = self.answered(self.number(listed, "KIET (Chuối)"), said="{t1.ten} còn nợ {t1.no_vnd}.")
        self.assertTrue(reply.startswith("KIET (Chuối) còn nợ 350.000.000"), reply)

    def test_the_picked_turn_never_gets_a_second_list(self):
        self.ask_kiet()
        reply, _read = self.say("1", tool_use(find("Kiệt")), final(ASKS), final(ASKS))
        self.assertEqual(reply, ASKS)

    def test_groups_behave_as_before_the_list(self):
        """Nhóm không có danh sách: câu model viết đi nguyên, ngữ cảnh không bị đụng, và "1" sau đó không chọn gì."""
        group = config.User("g:nhom1", ADMIN.login, "admin")
        self.service._history[group.zalo_id] = [OLD]
        reply, _read = self.ask_kiet(frm="2222", group=True)
        self.assertEqual(reply, ASKS)
        self.assertEqual(self.service._history[group.zalo_id][0], OLD)
        self.assertFalse(self.service._lists)
        _reply, read = self.answered("1", said="Bạn muốn hỏi khách nào?", frm="2222", group=True)
        self.assertNotIn("Câu hỏi mới: Kiệt (sổ", read)
        self.assertIn("Tuấn Kiệt còn nợ", read)
        self.assertEqual(self.logged(), [None, None])

    def test_a_private_list_is_not_picked_by_a_group_message_of_the_same_person(self):
        self.ask_kiet()
        msg = protocol.Message("n1", "nhom1", ADMIN.zalo_id, int(NOW * 1000), "text", "1", False, True)
        self.assertEqual(chon_danh_sach.take(self.service, ADMIN, msg, "1", [], NOW, skip=False), ("1", [], ""))
        self.assertIn(ADMIN.zalo_id, self.service._lists)

    def test_the_hermes_answerer_gets_the_same_list(self):
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        answerer = hermes.HermesAnswerer("http://127.0.0.1:1", "k" * 32, sessions=sessions, budget=self.money, api=webapi.WebApi(opener=base.Opener()),
                                         model_name="claude-sonnet-5-5", clock=lambda: NOW, http=FakeHermes(sessions, [([find("Kiệt")], ASKS), ((), ASKS)], [TOTALS, TOTALS]))
        self.service.hermes, self.service.hermes_logins = answerer, frozenset({config.EVERYONE})
        reply, _read = self.say(KIET)
        self.assertTrue(reply.startswith('Tên "Kiệt" khớp 3 sổ.'), reply)


class ContextTest(ListCase):
    def turns(self):
        return [turn[1:3] for turn in self.service._history[ADMIN.zalo_id]]

    def test_so_n_after_a_list_is_line_n(self):
        listed, _read = self.ask_kiet()
        second = self.number(listed, "KIET (Dừa)")
        _reply, read = self.answered(f"sổ {second}", debt(8))
        self.assertIn("Kiệt (sổ 8) còn nợ bao nhiêu", read)

    def test_the_question_before_a_pick_keeps_its_meaning(self):
        self.service._history[ADMIN.zalo_id] = [(NOW - 60, "Lan tháng 10 chạy mấy chuyến", "LAN chạy 3 chuyến.\nSổ đã nói: LAN (sổ 6)", "cu")]
        listed, _read = self.say("còn Kiệt thì sao", tool_use(find("Kiệt")), final(ASKS), final(ASKS))
        _reply, read = self.answered(self.number(listed, "KIET (Chuối)"), debt(7))
        self.assertIn("Lan tháng 10 chạy mấy chuyến", read)
        self.assertNotIn("sổ 6", read)

    def test_an_unclear_name_drops_old_book_ids_even_without_a_list(self):
        self.say(KIET, tool_use(find("Kiệt"), ("danh_sach_khach", {})), final(ASKS), final(ASKS))
        self.assertIn("TUAN KIET còn nợ", self.turns()[0][1])
        self.assertNotIn("sổ 9", self.turns()[0][1])

    def test_quoting_another_message_keeps_the_usual_context(self):
        self.ask_kiet()
        quoted = protocol.Quote("bot", "b0")
        self.service.brain.memory.bot_asks["b0"] = "cu"
        _reply, read = self.answered("1", said="Bạn muốn hỏi khách nào?", quote=quoted)
        self.assertNotIn("Câu hỏi mới: Kiệt (sổ", read)
        self.assertIn("Tuấn Kiệt còn nợ", read)

    def test_quoting_the_list_picks_from_it(self):
        listed, _read = self.ask_kiet()
        self.service.brain.memory.bot_asks["b1"] = "m1"
        _reply, read = self.answered(self.number(listed, "KIET (Chuối)"), debt(7), quote=protocol.Quote("bot", "b1"))
        self.assertIn("Kiệt (sổ 7) còn nợ bao nhiêu", read)

    def test_a_number_typed_before_the_list_arrived_does_not_pick_from_it(self):
        listed, _read = self.ask_kiet()
        early = protocol.Message("e1", ADMIN.zalo_id, ADMIN.zalo_id, int((NOW - 5) * 1000), "text", "1", False)
        self.assertEqual(chon_danh_sach.take(self.service, ADMIN, early, "1", [], NOW + 1, skip=False), ("1", [], ""))
        _reply, read = self.answered(self.number(listed, "KIET (Chuối)"), debt(7))
        self.assertIn("Kiệt (sổ 7) còn nợ bao nhiêu", read)

    def test_every_word_of_the_question_survives_a_pick(self):
        for question, again in (("Kiệt trước tháng 9 nợ bao nhiêu", "Kiệt (sổ 7) trước tháng 9 nợ bao nhiêu"), ("Kiệt sau tháng 9 còn nợ", "Kiệt (sổ 7) sau tháng 9 còn nợ"),
                                ("tháng 9 trừ Kiệt còn nợ", "tháng 9 trừ Kiệt (sổ 7) còn nợ"), ("so nợ Kiệt với Lan", "so nợ Kiệt (sổ 7) với Lan")):
            with self.subTest(question=question):
                self.service._history.clear()
                self.clock[0] += 60
                listed, _read = self.say(question, tool_use(find("Kiệt")), final(ASKS), final(ASKS))
                self.assertIn('"Kiệt"', listed.split("\n")[0])   # dòng đầu nêu tên model tìm, không nêu "Kiệt trước"
                _reply, read = self.answered(self.number(listed, "KIET (Chuối)"), debt(7))
                self.assertIn(f"Câu hỏi mới: {again}", read)

    def test_a_name_typed_without_accents_still_gets_the_book_right_after_it(self):
        def again(question, typed):
            return chon_danh_sach.asked_again(chon_danh_sach.Pending(NOW, "m0", question, typed, (7,), ("q", "a"), (7,), ("KIET",)), 7)

        self.assertEqual(again("so no kiet voi lan", "Kiệt"), "so no kiet (sổ 7) voi lan")
        self.assertEqual(again("lần trước Lan nợ", "Lan"), "lần trước Lan (sổ 7) nợ")   # đúng dấu thắng: "lần" không phải tên
        self.assertEqual(again("no dinh va lan", "Đinh"), "no dinh (sổ 7) va lan")   # "đ" không tách dấu được như chữ khác

    def test_a_name_that_is_not_in_one_place_gets_the_book_at_the_end(self):
        pending = chon_danh_sach.Pending(NOW, "m0", "Kiệt hay Kiệt dừa", "Kiệt", (7,), ("q", "a"), (7,), ("KIET",))
        self.assertEqual(chon_danh_sach.asked_again(pending, 7), "Kiệt hay Kiệt dừa (sổ 7)")

    def test_a_photo_turn_never_gets_a_list(self):
        result = model.Answer(ASKS, "answered", body=ASKS)
        msg = protocol.Message("a1", ADMIN.zalo_id, ADMIN.zalo_id, int(NOW * 1000), "image", None, False)
        result.cong = mock.Mock(shut=True)
        self.assertEqual(chon_danh_sach.offer(self.service, ADMIN, msg, "", result, NOW, tag="", skip=True), (result, ""))
        result.cong.choices.assert_not_called()

    def test_a_photo_turn_drops_the_list(self):
        self.ask_kiet()
        msg = protocol.Message("a1", ADMIN.zalo_id, ADMIN.zalo_id, int(NOW * 1000), "image", None, False)
        self.assertEqual(chon_danh_sach.take(self.service, ADMIN, msg, "", [], NOW, skip=True), ("", [], ""))
        self.assertNotIn(ADMIN.zalo_id, self.service._lists)

    def test_a_question_that_already_names_the_book_gets_its_answer(self):
        reply, _read = self.say("Kiệt còn nợ bao nhiêu (sổ 7)", tool_use(find("Kiệt")), final("{t1.ten} còn nợ {t1.no_vnd}."), final("x"))
        self.assertTrue(reply.startswith("KIET (Chuối) còn nợ 350 triệu."), reply)

    def test_an_amount_read_before_the_model_keeps_the_models_answer(self):
        reply, _read = self.say("Lan (sổ 6) và Kiệt còn nợ bao nhiêu", tool_use(find("Kiệt")), final(ASKS), final(ASKS))
        self.assertNotIn("Gõ số", reply)

    def test_no_list_for_a_name_nobody_typed(self):
        self.service._history.clear()
        reply, _read = self.say("còn nợ bao nhiêu", tool_use(find("Kiệt")), final("Bạn hỏi khách nào?"), final("Bạn hỏi khách nào?"))
        self.assertEqual(reply, "Bạn hỏi khách nào?")


class MisspeltTest(ListCase):
    books = ({"id": 7, "name": "MAU LINH", "status": "active", "commodity": "Dừa"},)

    def test_the_misspelt_name_becomes_the_picked_books_name(self):
        listed, _read = self.say("mau lin còn nợ bao nhiêu", tool_use(find("mau lin")), final("Sổ MAU LINH?"), final("Sổ MAU LINH?"))
        self.assertTrue(listed.startswith('Không có sổ nào đúng hẳn tên bạn gõ. Gần với "mau lin":\n1. MAU LINH'), listed)
        self.assertTrue(listed.endswith("Đúng thì gõ 1."), listed)
        reply, read = self.say("1", tool_use(find("MAU LINH")), final("{t1.ten} còn nợ {t1.no_vnd}."), final("x"))
        self.assertIn("Câu hỏi mới: MAU LINH (sổ 7) còn nợ bao nhiêu", read)
        self.assertTrue(reply.startswith("MAU LINH còn nợ 350 triệu."), reply)

    def test_no_list_when_every_book_on_it_is_already_open(self):
        reply, _read = self.say("sổ 7 mau lin còn nợ không", tool_use(find("mau lin")), final("Bạn muốn xem gì?"), final("Bạn muốn xem gì?"))
        self.assertEqual(reply, "Bạn muốn xem gì?")


class ShortenedNameTest(ListCase):
    books = ({"id": 7, "name": "TUAN", "status": "active", "commodity": "Dừa"},)

    def test_the_list_never_says_a_shortened_name_was_found(self):
        """Model tìm "Tuấn" cho "Tuấn Khoa": không có khách đó, danh sách không được nói "Tuấn khớp 1 sổ"."""
        listed, _read = self.say("Tuấn Khoa nợ bao nhiêu", tool_use(find("Tuấn")), final("Không thấy Tuấn Khoa."), final("Không thấy Tuấn Khoa."))
        self.assertTrue(listed.startswith('Không có sổ nào đúng hẳn tên bạn gõ. Gần với "Tuấn":\n1. TUAN'), listed)


class TwoMisspeltTest(ListCase):
    books = ({"id": 7, "name": "MAU LINH", "status": "active", "commodity": "Dừa"}, {"id": 8, "name": "MAU LIEN", "status": "active", "commodity": "Chuối"})

    def test_the_second_line_brings_its_own_name(self):
        listed, _read = self.say("mau li còn nợ bao nhiêu", tool_use(find("mau li")), final("Sổ nào?"), final("Sổ nào?"))
        second = listed.split("\n")[2].partition(". ")[2].split(" · ")[0]
        _reply, read = self.say("2", final("Đã tra {t1.ten}."), final("x"))
        self.assertIn(f"Câu hỏi mới: {second} (sổ ", read)


class PickedTest(unittest.TestCase):
    def test_only_a_number_in_range_picks(self):
        books = (7, 8, 9)
        for reply, ident in (("1", 7), ("2.", 8), ("số 3", 9), ("so 3", 9), ("sổ 2", 8), ("cái 2 nhé", 8), (" 1 ạ", 7), ("2 em", 8), ("2 nhé em", 8), ("dòng 2", 8), ("2)", 8), ("ok 1", 7), ("thứ 2", None), ("2 xe", None), ("4", None), ("0", None),
                             ("sổ 12", None), ("1 tháng 10", None), ("12/10", None), ("một", None), ("dừa", None), ("đúng", None), ("", None)):
            with self.subTest(reply=reply):
                self.assertEqual(chon_danh_sach.picked(reply, books), ident)

    def test_the_list_counts_hidden_books_and_tells_twins_apart(self):
        twins = [{"khach_id": ident, "ten": "KIET", "kieu_khop": "full", "van_chuyen": "BO"} for ident in (7, 8)]
        listed = chon_danh_sach.listing("kiet", twins, 4)
        self.assertIn("khớp 6 sổ", listed)
        self.assertIn("1. KIET · đường bộ (mã 7)\n2. KIET · đường bộ (mã 8)\nCòn 4 sổ nữa: gõ tên đầy đủ hơn.", listed)


if __name__ == "__main__":
    unittest.main()
