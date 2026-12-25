"""Lời dặn thêm cho bot Hỏi đáp (HOI-LOI-DAN-01, specs/hoi-loi-dan.md): file của bộ não, dòng socket, API chỉ quản lý, và chỗ
lời dặn vào lời gửi model (lượt người hỏi, không vào lời dặn hệ thống). Không cần model, mạng hay socket thật."""

import asyncio
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import v7_hoi_loi_dan  # noqa: E402
import v7_role  # noqa: E402
from test_zalo_bot_hermes import TOTALS, FakeHermes  # noqa: E402
from test_zalo_bot_model import ADMIN, NOW, FakeClient, Opener, final  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402
from zalo_bot import (  # noqa: E402
    brain,
    budget,
    config,
    core,
    hermes,
    hermes_tools,
    loi_dan,
    model,
    protocol,
    state,
    tools,
    webapi,
)
from zalo_bot import web as web_channel  # noqa: E402
from zalo_bot.protocol import ProtocolError  # noqa: E402

BOSS = "chu@example.com"
OTHER = "pho@example.com"


def make_service(folder: Path, now_ms: int = 1_796_000_000_000):
    logs = []
    return NS(loi_dan=loi_dan.Store(folder / loi_dan.FILE_NAME), counters=state.Counters(), clock=lambda: now_ms / 1000,
              write_log=lambda record, now: logs.append(record) or True, logs=logs)


def run(service, raw: dict) -> dict:
    """Một dòng socket qua đúng `web.parse` và `loi_dan.handle` như kênh web thật → thân bộ não trả về."""
    event = web_channel.parse(json.dumps({"v": 1, **raw}).encode())
    return json.loads(asyncio.run(loi_dan.handle(NS(service=service), event)))


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.store = loi_dan.Store(self.folder / loi_dan.FILE_NAME)

    def test_empty_until_saved_then_newest_first_and_same_text_adds_nothing(self):
        self.assertEqual((self.store.text(), self.store.versions()), ("", []))
        self.assertEqual(self.store.save("", BOSS, 1), [])                     # bỏ lời dặn khi chưa có: không thêm bản
        self.store.save("Xưng em.", BOSS, 10)
        rows = self.store.save("Xưng em, trả lời ngắn.", OTHER, 20)
        self.assertEqual(self.store.text(), "Xưng em, trả lời ngắn.")
        self.assertEqual([row["nguoi"] for row in rows], [OTHER, BOSS])
        self.assertEqual(self.store.save("Xưng em, trả lời ngắn.", BOSS, 30), rows)
        self.store.save("", BOSS, 40)                                         # bỏ lời dặn: thành một bản
        self.assertEqual(self.store.text(), "")
        self.assertEqual(len(self.store.versions()), 3)
        if os.name == "posix":
            self.assertEqual(self.store.path.stat().st_mode & 0o777, 0o600)

    def test_keeps_current_and_twenty_previous(self):
        for index in range(30):
            self.store.save(f"Bản {index}", BOSS, index)
        rows = self.store.versions()
        self.assertEqual(len(rows), loi_dan.KEEP)
        self.assertEqual((rows[0]["chu"], rows[-1]["chu"]), ("Bản 29", "Bản 9"))

    def test_broken_file_means_no_note_and_saving_starts_over(self):
        for broken in (b"{not json", json.dumps({"v": 1, "ban": [{"chu": "x"}]}).encode(), json.dumps({"v": 2, "ban": []}).encode(),
                       json.dumps({"v": 1, "ban": [{"chu": "x\x00", "sua": 1, "nguoi": BOSS}]}).encode()):
            self.store.path.write_bytes(broken)
            self.assertEqual((self.store.text(), self.store.versions()), ("", []))
        self.store.save("Mới.", BOSS, 5)
        self.assertEqual(self.store.text(), "Mới.")

    def test_clean_trims_and_rejects_long_or_control_text(self):
        self.assertEqual(loi_dan.clean("  Dòng 1\r\nDòng 2\t \n"), "Dòng 1\nDòng 2")
        self.assertEqual(loi_dan.clean("x" * loi_dan.MAX_CHARS), "x" * loi_dan.MAX_CHARS)
        for bad in ("x" * (loi_dan.MAX_CHARS + 1), "a\x07b", 5, None):
            self.assertIsNone(loi_dan.clean(bad))
        self.assertEqual(loi_dan.block(""), "")
        self.assertEqual(loi_dan.block("Xưng em."), f"{loi_dan.HEADER}\nXưng em.")


class SocketTests(unittest.TestCase):
    def setUp(self):
        self.service = make_service(Path(self.enterContext(tempfile.TemporaryDirectory())))

    def test_read_then_write_returns_current_and_history(self):
        empty = run(self.service, {"type": "loi_dan", "login": BOSS})
        self.assertEqual(empty, {"v": 1, "type": "loi_dan_xem", "ok": True, "loi": None, "chu": "", "sua": None, "nguoi": None, "lich_su": []})
        run(self.service, {"type": "loi_dan_ghi", "login": BOSS, "chu": "Xưng em."})
        body = run(self.service, {"type": "loi_dan_ghi", "login": OTHER, "chu": "  Xưng em, ngắn.  "})
        self.assertEqual((body["ok"], body["chu"], body["nguoi"], body["sua"]), (True, "Xưng em, ngắn.", OTHER, 1_796_000_000_000))
        self.assertEqual([row["chu"] for row in body["lich_su"]], ["Xưng em."])
        self.assertEqual(self.service.counters.snapshot(self.service.clock()), {"web_loi_dan_ghi": 2})
        self.assertEqual(self.service.logs[-1], {"kenh": "web", "login": OTHER, "outcome": "loi_dan", "do_dai": 14})

    def test_bad_text_is_refused_without_saving(self):
        body = run(self.service, {"type": "loi_dan_ghi", "login": BOSS, "chu": "x" * 2001})
        self.assertEqual((body["ok"], body["loi"], body["chu"]), (False, "sai", ""))
        self.assertFalse(self.service.loi_dan.path.exists())

    def test_write_failure_reports_ghi(self):
        with patch.object(state, "write_atomic", side_effect=OSError("đầy đĩa")):
            body = run(self.service, {"type": "loi_dan_ghi", "login": BOSS, "chu": "Xưng em."})
        self.assertEqual((body["ok"], body["loi"]), (False, "ghi"))
        self.assertEqual(self.service.counters.snapshot(self.service.clock()), {"web_loi_dan_khong_ghi": 1})

    def test_wrong_lines_are_protocol_errors(self):
        for raw in ({"type": "loi_dan_ghi", "login": BOSS, "chu": 5}, {"type": "loi_dan", "login": BOSS, "chu": "x"},
                    {"type": "loi_dan_ghi", "login": BOSS}, {"type": "loi_dan", "login": "khong-phai-login"}):
            with self.assertRaises(ProtocolError):
                web_channel.parse(json.dumps({"v": protocol.VERSION, **raw}).encode())


class ApiTests(unittest.TestCase):
    """API thật nói chuyện với bộ não thật qua socket giả: `transport` chạy đúng `web.parse` và `loi_dan.handle`."""

    def setUp(self):
        self.service = make_service(Path(self.enterContext(tempfile.TemporaryDirectory())))
        self.sent = []
        patcher = patch.object(v7_hoi_loi_dan.v7_hoi, "HOI", NS(transport=self.transport))
        patcher.start()
        self.addCleanup(patcher.stop)

    def transport(self, payload, timeout):
        self.sent.append((payload, timeout))
        event = web_channel.parse(json.dumps(payload).encode())
        return json.loads(asyncio.run(loi_dan.handle(NS(service=self.service), event)))

    def test_only_admin_can_reach_the_path(self):
        self.assertTrue(v7_role.admin_api(v7_hoi_loi_dan.PATH))
        self.assertFalse(v7_role.allowed(v7_hoi_loi_dan.PATH, v7_role.USER, {}))

    def test_save_and_view_with_short_names(self):
        namer = {BOSS: "Chủ", OTHER: "Phó"}.get
        status, body = v7_hoi_loi_dan.save(json.dumps({"chu": "Xưng em.\r\nNgắn thôi."}).encode(), BOSS, namer)
        self.assertEqual((status, body["chu"], body["nguoi"], body["lich_su"], body["tran"]), (200, "Xưng em.\nNgắn thôi.", "Chủ", [], 2000))
        self.assertEqual(self.sent[0][0], {"v": 1, "type": "loi_dan_ghi", "chu": "Xưng em.\nNgắn thôi.", "login": BOSS})
        v7_hoi_loi_dan.save(json.dumps({"chu": ""}).encode(), OTHER, namer)
        body = v7_hoi_loi_dan.view(BOSS, namer)
        self.assertEqual((body["chu"], body["nguoi"]), ("", "Phó"))
        self.assertEqual([(row["chu"], row["nguoi"]) for row in body["lich_su"]], [("Xưng em.\nNgắn thôi.", "Chủ")])

    def test_empty_view_before_any_save(self):
        self.assertEqual(v7_hoi_loi_dan.view(BOSS), {"chu": "", "sua": None, "nguoi": None, "lich_su": [], "tran": 2000})

    def test_bad_bodies_are_400_and_never_reach_the_bot(self):
        for raw in (b"{", b"[]", json.dumps({"chu": "x", "them": 1}).encode(), json.dumps({"chu": 5}).encode(),
                    json.dumps({"chu": "x" * 2001}).encode(), json.dumps({"chu": "a\x1bb"}).encode()):
            with self.assertRaises(ApiError) as caught:
                v7_hoi_loi_dan.save(raw, BOSS)
            self.assertEqual((caught.exception.status, caught.exception.code), (400, "LOI_DAN_SAI"))
        self.assertEqual(self.sent, [])

    def test_bot_down_or_odd_reply_is_503(self):
        replies = [OSError("không nối được"), {"v": 1, "type": "khac", "ok": True},
                   {"v": 1, "type": "loi_dan_xem", "ok": True, "loi": None, "chu": "x", "sua": 1, "nguoi": "khong-login", "lich_su": []},
                   {"v": 1, "type": "loi_dan_xem", "ok": True, "loi": None, "chu": "x", "sua": None, "nguoi": None, "lich_su": [{"chu": "y", "sua": None, "nguoi": None}]}]
        for reply in replies:
            def odd(payload, timeout, reply=reply):
                if isinstance(reply, Exception):
                    raise reply
                return reply
            with patch.object(v7_hoi_loi_dan.v7_hoi, "HOI", NS(transport=odd)), self.assertRaises(ApiError) as caught:
                v7_hoi_loi_dan.view(BOSS)
            self.assertEqual(caught.exception.code, "LOI_DAN_LOI")

    def test_bot_write_failure_is_500(self):
        with patch.object(state, "write_atomic", side_effect=OSError("đầy đĩa")), self.assertRaises(ApiError) as caught:
            v7_hoi_loi_dan.save(json.dumps({"chu": "Xưng em."}).encode(), BOSS)
        self.assertEqual((caught.exception.status, caught.exception.code), (500, "LOI_DAN_GHI_LOI"))


class PromptTests(unittest.TestCase):
    """Lời dặn vào lượt người hỏi, sau dòng Hôm nay; lời dặn hệ thống (nhớ đệm) không đổi."""

    def answer(self, notes):
        tools.reset_cache()
        client = FakeClient(final("Chào anh."))
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        answerer = model.Answerer(client, model="claude-opus-5-5", effort="medium", budget=budget.Budget(folder / "b.json", cap_usd=3),
                                  api=webapi.WebApi(opener=Opener()), clock=lambda: NOW, notes=notes)
        answerer.answer(ADMIN, "chào bot")
        return client.requests[0]

    def test_note_goes_in_user_turn_and_system_stays(self):
        plain = self.answer(None)
        noted = self.answer(lambda: "Xưng em.")
        self.assertEqual(noted["system"], plain["system"])
        self.assertEqual(plain["system"][0]["text"], model.SYSTEM)
        line, sent = noted["messages"][0]["content"][:len(model.ZALO_LINE)], noted["messages"][0]["content"][len(model.ZALO_LINE):]
        self.assertEqual(line, model.ZALO_LINE)   # không màn (Zalo): dòng kênh Zalo đứng đầu lượt người hỏi
        today, rest = sent.split("\n\n", 1)
        self.assertTrue(today.startswith("Hôm nay: "))
        self.assertEqual(rest, f"{loi_dan.HEADER}\nXưng em.\n\nchào bot")
        self.assertEqual(self.answer(lambda: "")["messages"], plain["messages"])   # lời dặn rỗng: như chưa có tính năng

    def test_note_and_group_asker_both_reach_the_old_answerer_by_name(self):
        tools.reset_cache()
        client = FakeClient(final("Chào."))
        answerer = model.Answerer(client, model="claude-opus-5-5", effort="medium", budget=budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "b.json", cap_usd=3),
                                  api=webapi.WebApi(opener=Opener()), clock=lambda: NOW, notes=lambda: "Xưng em.")
        answerer.answer(ADMIN, "còn tháng trước?", [("[An] khách A?", "đáp\nSổ đã nói: Khách A (sổ 7)")], who="Bình")
        sent = client.requests[0]["messages"][0]["content"]
        self.assertIn(f"{loi_dan.HEADER}\nXưng em.\n\n{model.HISTORY_NOTE}", sent)   # lời dặn quản lý trước, rồi ghi chú ngữ cảnh
        self.assertIn("Câu hỏi mới do [Bình] hỏi", sent)
        self.assertIn(model.BOOK_NOTE, sent)
        self.assertEqual(client.requests[0]["system"][0]["text"], model.SYSTEM)

    def test_note_and_group_asker_both_reach_hermes_by_name(self):
        tools.reset_cache()
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        fake = FakeHermes(sessions, [([], "Dạ.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=sessions,
                                         budget=budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "b.json", cap_usd=3),
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW,
                                         http=fake, notes=lambda: "Xưng em.")
        answerer.answer(ADMIN, "còn tháng trước?", [("[An] khách A?", "đáp\nSổ đã nói: Khách A (sổ 7)")], who="Bình")
        first = fake.requests[0]["body"]["messages"][1]["content"]
        self.assertIn(f"{loi_dan.HEADER}\nXưng em.\n\n{model.HISTORY_NOTE}", first)
        self.assertIn("Câu hỏi mới do [Bình] hỏi", first)

    def test_hermes_note_goes_in_user_turn_and_system_stays(self):
        tools.reset_cache()
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        fake = FakeHermes(sessions, [([], "Dạ, em chào anh.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=sessions,
                                         budget=budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "b.json", cap_usd=3),
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW,
                                         http=fake, notes=lambda: "Xưng em.")
        self.assertEqual(answerer.answer(ADMIN, "chào bot", screens=True).outcome, "answered")
        system, first = fake.requests[0]["body"]["messages"]
        self.assertEqual(system, {"role": "system", "content": hermes.SYSTEM})
        self.assertNotIn("Xưng em.", hermes.SYSTEM)
        self.assertIn(f"\n\n{loi_dan.HEADER}\nXưng em.\n\nchào bot", first["content"])
        self.assertTrue(first["content"].startswith(f"Mã phiên: {fake.ticket}\nVai trò người hỏi: quản lý\n\nHôm nay: "))

    def test_brain_wires_one_file_for_page_and_answerers(self):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                            release_link=folder / "current", hermes_url="http://172.30.21.10:8642", hermes_key="k" * 32)
        cfg.state_dir.mkdir()
        old = model.Answerer(FakeClient(), model="claude-sonnet-5-5", effort="medium", budget=budget.Budget(folder / "b.json", cap_usd=3),
                             api=webapi.WebApi(opener=Opener()), notes=loi_dan.Store(cfg.state_dir / loi_dan.FILE_NAME).text)
        service = brain.Service(cfg, {}, core.Memory(), clock=lambda: NOW, answerer=old)
        event = web_channel.parse(json.dumps({"v": 1, "type": "loi_dan_ghi", "login": BOSS, "chu": "Xưng em."}).encode())
        self.assertTrue(json.loads(asyncio.run(loi_dan.handle(service.web, event)))["ok"])
        self.assertEqual(service.loi_dan.path, cfg.state_dir / loi_dan.FILE_NAME)
        self.assertEqual(old.notes(), "Xưng em.")                           # lưu xong, câu sau đọc được ngay
        self.assertEqual(brain.make_hermes(cfg, old).notes(), "Xưng em.")     # Hermes dùng chung lời dặn với bộ trả lời cũ
        self.assertEqual({tier.notes() for tier in service.tiers.values()}, {"Xưng em."})

    def test_with_history_places_note_before_previous_turns(self):
        text = model.with_history("còn tháng trước?", [("khách A nợ bao nhiêu", "Khách A nợ X.")], None, note="NOTE")
        self.assertTrue(text.startswith("NOTE\n\n" + model.HISTORY_NOTE))
        self.assertTrue(text.endswith("Câu hỏi mới: còn tháng trước?"))


if __name__ == "__main__":
    unittest.main()
