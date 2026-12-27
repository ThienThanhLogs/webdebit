"""Tên khách khớp nhiều sổ: máy đưa danh sách đánh số và tự đọc câu chọn (chon_danh_sach.py, thẻ v410, 27/12/2026). Đi từ tin tới tới tin gửi; dữ liệu giả."""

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

    def say(self, text, *script, frm="1111", group=False):
        """Một tin tới: (chữ bot gửi, câu model đọc; None là model không được gọi)."""
        self.count += 1
        self.answerer.client = client = FakeClient(*script)
        msg = protocol.Message(f"m{self.count}", "nhom1" if group else frm, frm, int(self.clock[0] * 1000), "text", text, False, group)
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
        self.assertEqual([turn[1:3] for turn in turns], [(KIET, listed)])
        self.assertNotIn("sổ 9", json.dumps(turns, ensure_ascii=False))
        self.assertEqual(self.logged(), ["hoi"])

    def test_a_number_asks_the_first_question_again_for_that_book(self):
        listed, _read = self.ask_kiet()
        for_seven = self.number(listed, "KIET (Chuối)")
        reply, read = self.answered(for_seven, debt(7))
        self.assertIn(f"{KIET} (sổ 7)", read)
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

    def test_a_reply_that_is_not_a_pick_is_a_new_question_without_the_earlier_customer(self):
        for reply in ("chuối", "cả hai", "không, dừa", "tháng này thôi", "4", "0", "sổ 9 đó", "1 tháng 10"):
            with self.subTest(reply=reply):
                self.service._history[ADMIN.zalo_id] = [OLD]
                self.clock[0] += 60
                self.ask_kiet()
                _reply, read = self.say(reply, final("Bạn muốn hỏi khách nào?"), final("Bạn muốn hỏi khách nào?"))
                self.assertIsNotNone(read)
                self.assertNotIn("TUAN KIET (sổ 9)", read)
                self.assertNotIn(f"{KIET} (sổ", read)
                self.assertEqual(self.logged()[-1], "bo")
                _again, read = self.say("1", final("Bạn muốn hỏi khách nào?"), final("Bạn muốn hỏi khách nào?"))
                self.assertNotIn(f"{KIET} (sổ", read)   # danh sách chỉ dùng cho câu ngay sau nó

    def test_a_list_expires_and_reset_drops_it(self):
        self.ask_kiet()
        self.clock[0] += chon_danh_sach.KEEP_SECONDS + 1
        _reply, read = self.answered("1", said="Bạn muốn hỏi khách nào?")
        self.assertNotIn(f"{KIET} (sổ", read)
        self.ask_kiet()
        self.say("câu mới")
        _reply, read = self.answered("1", said="Bạn muốn hỏi khách nào?")
        self.assertNotIn(f"{KIET} (sổ", read)

    def test_no_list_when_an_amount_was_read_in_the_same_turn(self):
        said = "Đã tra {t2.ten}. Còn Kiệt thì sổ nào?"
        reply, _read = self.say("Lan và Kiệt còn nợ bao nhiêu", tool_use(find("Lan"), debt(6), find("Kiệt")), final(said), final(said))
        self.assertNotIn("Gõ số để chọn.", reply)
        self.assertEqual(self.logged(), [None])

    def test_the_picked_turn_never_gets_a_second_list(self):
        self.ask_kiet()
        reply, _read = self.say("1", tool_use(find("Kiệt")), final(ASKS), final(ASKS))
        self.assertEqual(reply, ASKS)

    def test_each_person_in_a_group_picks_from_their_own_list(self):
        listed, _read = self.ask_kiet(frm="2222", group=True)
        _reply, read = self.answered("1", said="Bạn muốn hỏi khách nào?", frm="3333", group=True)
        self.assertNotIn(f"{KIET} (sổ", read)
        _reply, read = self.answered(self.number(listed, "KIET (Chuối)"), debt(7), frm="2222", group=True)
        self.assertIn("(sổ 7)", read)

    def test_the_hermes_answerer_gets_the_same_list(self):
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        answerer = hermes.HermesAnswerer("http://127.0.0.1:1", "k" * 32, sessions=sessions, budget=self.money, api=webapi.WebApi(opener=base.Opener()),
                                         model_name="claude-sonnet-5-5", clock=lambda: NOW, http=FakeHermes(sessions, [([find("Kiệt")], ASKS), ((), ASKS)], [TOTALS, TOTALS]))
        self.service.hermes, self.service.hermes_logins = answerer, frozenset({config.EVERYONE})
        reply, _read = self.say(KIET)
        self.assertTrue(reply.startswith('Tên "Kiệt" khớp 3 sổ.'), reply)


class WordTest(ListCase):
    books = tuple(book for book in BOOKS if book["id"] != 9)

    def test_a_word_on_exactly_one_line_picks_it(self):
        for reply, ident in (("chuối", 7), ("dừa nhé", 8), ("cái chuối", 7), ("kiet dua", 8), ("sổ dừa em", 8)):
            with self.subTest(reply=reply):
                self.clock[0] += 60
                self.ask_kiet()
                _reply, read = self.answered(reply, debt(ident))
                self.assertIn(f"(sổ {ident})", read)


class PickedTest(unittest.TestCase):
    BOOKS = ((7, "KIET (Chuối) · cảng"), (8, "KIET (Dừa) · cảng"), (9, "TUAN KIET · Chuối, đường bộ"), (5, "907 Sầu riêng · cảng"))

    def test_numbers(self):
        for reply, ident in (("1", 7), ("2.", 8), ("số 3", 9), ("so 3", 9), ("cái 2 nhé", 8), ("thứ 4", 5), (" 1 ạ", 7), ("5", None), ("0", None), ("sổ 8", None), ("1 tháng 10", None), ("12/10", None)):
            with self.subTest(reply=reply):
                self.assertEqual(chon_danh_sach.picked(reply, self.BOOKS), ident)

    def test_words(self):
        for reply, ident in (("dừa", 8), ("đường bộ", 9), ("tuấn", 9), ("907", 5), ("sầu riêng", 5), ("kiet chuoi", None), ("kiet chuoi cang", 7), ("chuối", None), ("cảng", None), ("kiệt", None), ("đưa", None),
                             ("không phải dừa", None), ("đúng", None), ("", None), ("?", None)):
            with self.subTest(reply=reply):
                self.assertEqual(chon_danh_sach.picked(reply, self.BOOKS), ident)

    def test_yes_picks_only_when_there_is_one_line(self):
        self.assertEqual(chon_danh_sach.picked("đúng rồi", ((7, "KIET"),)), 7)
        self.assertEqual(chon_danh_sach.picked("ừ", ((7, "KIET"),)), 7)
        self.assertIsNone(chon_danh_sach.picked("không", ((7, "KIET"),)))

    def test_the_list_for_a_name_that_is_only_close(self):
        rows = [{"khach_id": 7, "ten": "MAU LINH", "kieu_khop": "gan", "van_chuyen": "BO"}]
        self.assertEqual(chon_danh_sach.listing("mau lin", rows, 0), 'Không thấy đúng tên "mau lin". Gần giống:\n1. MAU LINH · đường bộ\nGõ số để chọn.')
        self.assertIn("Còn 4 sổ nữa: gõ tên đầy đủ hơn.", chon_danh_sach.listing("kiet", [{"ten": "KIET", "kieu_khop": "full"}], 4))


if __name__ == "__main__":
    unittest.main()
