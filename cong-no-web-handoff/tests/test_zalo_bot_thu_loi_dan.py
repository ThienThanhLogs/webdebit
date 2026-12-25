"""Thử lời dặn trước khi lưu (`zalo_bot.thu_loi_dan`, `thu_chay`, `web/v7_hoi_loi_dan_thu.py`; HOI-LOI-DAN-01, ZALO-BOT-01 "Chấm theo chuẩn
ngành" mục 4): bộ não hỏi tập câu khó hai lần (lời dặn đang gõ, lời dặn đang lưu), chấm đúng/sai và văn phong, trần lượt, một lần một
lúc, và API chỉ quản lý chuyển dòng socket. Không cần model, mạng hay socket thật; dữ liệu giả."""

import asyncio
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import v7_hoi_loi_dan_thu  # noqa: E402
import v7_role  # noqa: E402
from test_zalo_bot_cham_hai_bo import BOSS, STAFF, service  # noqa: E402
from test_zalo_bot_cham_van_phong import Haiku, verdict  # noqa: E402
from test_zalo_bot_eval import NOW, Opener  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402
from zalo_bot import (  # noqa: E402
    cham_van_phong,
    loi_dan,
    model,
    protocol,
    thu_chay,
    thu_loi_dan,
    tools,
    webapi,
)
from zalo_bot import eval as bot_eval  # noqa: E402
from zalo_bot import web as web_channel  # noqa: E402
from zalo_bot.budget import Budget  # noqa: E402
from zalo_bot.protocol import ProtocolError  # noqa: E402

BAD_ANSWER = "Mình chưa rõ."
HAIKU_COST = 700 * 100 + 40 * 500   # `test_zalo_bot_cham_van_phong.USAGE` theo giá Haiku


def good_answers() -> dict[str, str]:
    """Câu hỏi → câu trả lời đúng (có đủ đáp án) của tập câu khó dựng từ dữ liệu giả."""
    tools.reset_cache()
    ctx = tools.Context(webapi.WebApi(opener=Opener()), BOSS, now=NOW)
    cases, _ = bot_eval.build(ctx, 100)
    return {case.question: " ".join(group[0] for group in case.expect) or "Mình cần hỏi lại." for case in cases
            if case.hard and not case.inject}


class Brain:
    """Bộ trả lời giả: đúng, trừ cặp (lời dặn, câu hỏi) do `bad` chọn; ghi lời dặn nó đọc lúc trả lời (như `notes` của bộ thật)."""

    def __init__(self, bad=lambda note, question: False, engine="bot", gate: threading.Event | None = None, api=None):
        self.api = webapi.WebApi(opener=Opener()) if api is None else api
        self.good, self.bad, self.engine, self.gate = good_answers(), bad, engine, gate
        self.notes, self.calls, self.budget = (lambda: ""), [], None

    def answer(self, user, question, history=(), **kwargs):
        note = self.notes()
        self.calls.append((user.login, question, note))
        if self.gate is not None:
            self.gate.wait(10)
        text = BAD_ANSWER if self.bad(note, question) else self.good[question]
        return model.Answer(text, "answered", body=text, cost_nano_usd=1000, engine=self.engine)


class StyleHaiku(Haiku):
    """Điểm 2 cho câu trả lời thiếu, 4 cho câu đúng."""

    def create(self, **kwargs):
        self.calls.append(kwargs)
        weak = BAD_ANSWER in kwargs["messages"][0]["content"]
        return NS(usage=NS(input_tokens=700, output_tokens=40, cache_read_input_tokens=0, cache_creation_input_tokens=0),
                  content=[NS(type="text", text=verdict(2, "thiếu") if weak else verdict(4, "gọn"))])


class Clock:
    def __init__(self):
        self.now = NOW

    def __call__(self):
        return self.now


def make_service(folder: Path, brain: Brain, hermes=None, saved="Cũ", styled=True):
    clock = Clock()
    svc = service(hermes, brain)
    svc.clock, svc.clock_obj = clock, clock
    svc.loi_dan = loi_dan.Store(folder / loi_dan.FILE_NAME)
    if saved:
        svc.loi_dan.save(saved, BOSS.login, 1)
    svc.cham_van = cham_van_phong.Grader(StyleHaiku(), Budget(folder / "cham-budget.json", 5), clock=clock) if styled else False
    return svc


def line(raw: dict, svc, users=(BOSS, STAFF)):
    event = web_channel.parse(json.dumps({"v": protocol.VERSION, **raw}).encode())
    channel = NS(service=svc, user=lambda login: next((user for user in users if user.login == login), None))
    return json.loads(asyncio.run(thu_loi_dan.handle(channel, event)))


def begin(svc, text="Mới", login=BOSS.login) -> dict:
    return line({"type": "thu_loi_dan", "login": login, "chu": text}, svc)


def finish(svc) -> dict:
    thu_loi_dan.trials_of(svc).job.thread.join(20)
    return line({"type": "thu_loi_dan_tien", "login": BOSS.login}, svc)


class TrialTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def test_both_notes_are_asked_and_scored_on_right_wrong_and_style(self):
        first = next(iter(good_answers()))
        brain = Brain(bad=lambda note, question: note == "Cũ" and question == first)
        svc = make_service(self.folder, brain)
        started = begin(svc)
        self.assertEqual((started["ok"], started["loi"], started["trang_thai"], started["chu"], started["luu"]), (True, None, "chay", "Mới", "Cũ"))
        body = finish(svc)
        self.assertEqual((body["trang_thai"], body["xong"], body["tong"], body["loi_thu"], body["nguoi"]), ("xong", 16, 16, None, BOSS.login))
        self.assertEqual(body["ket_qua"]["moi"], {"dung": 8, "so_cau": 8, "van_tong": 32, "van_so": 8, "khac_bo": 0})
        self.assertEqual(body["ket_qua"]["luu"], {"dung": 7, "so_cau": 8, "van_tong": 30, "van_so": 8, "khac_bo": 0})
        row = next(row for row in body["ket_qua"]["cau"] if row["cau"] == first)
        self.assertEqual((row["moi"]["diem"], row["luu"]["diem"], row["luu"]["tra_loi"], row["luu"]["van"], row["luu"]["ly_do"]),
                         ("dung", "thieu", BAD_ANSWER, 2, "thiếu"))
        self.assertEqual((body["con_lai"], body["tran"]), (thu_loi_dan.MAX_PER_DAY - 1, thu_loi_dan.MAX_PER_DAY))
        self.assertEqual(body["chi_phi_nano"], 16 * 1000 + 16 * HAIKU_COST)
        # Mỗi câu hỏi đúng hai lần với đúng lời dặn của từng bên; người hỏi là người bấm; lời dặn đang lưu không đổi.
        self.assertEqual(sorted(call[2] for call in brain.calls), ["Cũ"] * 8 + ["Mới"] * 8)
        self.assertEqual({call[0] for call in brain.calls}, {BOSS.login})
        self.assertEqual(svc.loi_dan.text(), "Cũ")
        self.assertEqual([log["outcome"] for log in svc.logs], ["thu_loi_dan"])
        self.assertNotIn("Khách A", json.dumps(svc.logs, ensure_ascii=False))   # nhật ký không ghi chữ câu hỏi hay câu trả lời

    def test_an_empty_text_tries_dropping_the_note_and_no_grader_means_no_style_score(self):
        svc = make_service(self.folder, Brain(), styled=False)
        begin(svc, "")
        body = finish(svc)
        self.assertEqual((body["chu"], body["luu"], body["trang_thai"]), ("", "Cũ", "xong"))
        self.assertEqual(body["ket_qua"]["moi"]["van_so"], 0)
        self.assertIsNone(body["ket_qua"]["cau"][0]["moi"]["van"])
        self.assertEqual(body["chi_phi_nano"], 16 * 1000)

    def test_the_saved_side_is_reused_for_an_hour_while_the_saved_note_stays(self):
        brain = Brain()
        svc = make_service(self.folder, brain)
        begin(svc, "Mới")
        finish(svc)
        self.assertEqual(len(brain.calls), 16)
        begin(svc, "Mới hơn")
        body = finish(svc)
        self.assertEqual((len(brain.calls), body["xong"], body["tong"], body["ket_qua"]["luu"]["so_cau"]), (24, 8, 8, 8))
        self.assertEqual(sorted(call[2] for call in brain.calls[16:]), ["Mới hơn"] * 8)   # bên đang lưu không hỏi lại
        svc.clock_obj.now += thu_chay.BASE_SECONDS + 1
        begin(svc, "Mới nữa")
        self.assertEqual(finish(svc)["tong"], 16)
        svc.loi_dan.save("Lưu rồi", BOSS.login, 2)   # đổi lời dặn đang lưu: không dùng lại số cũ
        begin(svc, "Mới nữa nữa")
        self.assertEqual(finish(svc)["tong"], 16)

    def test_engine_is_hermes_when_there_is_one_and_a_replacement_by_the_old_bot_is_counted(self):
        brain, hermes = Brain(engine="bot"), Brain(engine="bot")   # Hermes bận: bộ cũ trả lời thay
        svc = make_service(self.folder, brain, hermes=hermes)
        begin(svc)
        body = finish(svc)
        self.assertEqual((len(hermes.calls), len(brain.calls)), (16, 0))
        self.assertEqual((body["ket_qua"]["moi"]["khac_bo"], body["ket_qua"]["luu"]["khac_bo"]), (8, 8))
        self.assertEqual(body["uoc_nano"], thu_chay.estimate("hermes"))

    def test_refusals_leave_no_trace(self):
        svc = make_service(self.folder, Brain())
        for text, loi in (("Cũ", "trung"), ("x" * 2001, "sai"), ("a\x1bb", "sai")):
            self.assertEqual(begin(svc, text), {"v": 1, "type": "thu_loi_dan_xem", "ok": False, "loi": loi})
        self.assertEqual(begin(svc, "Mới", STAFF.login)["loi"], "khong_quyen")
        self.assertEqual(begin(svc, "Mới", "la@example.com")["loi"], "khong_quyen")
        self.assertEqual(line({"type": "thu_loi_dan_tien", "login": STAFF.login}, svc)["loi"], "khong_quyen")
        body = line({"type": "thu_loi_dan_tien", "login": BOSS.login}, svc)
        self.assertEqual((body["trang_thai"], body["ket_qua"], body["con_lai"], svc.cham_van.client.calls), ("chua", None, 6, []))
        self.assertEqual(svc.logs, [])

    def test_only_one_trial_at_a_time(self):
        gate = threading.Event()
        svc = make_service(self.folder, Brain(gate=gate))
        self.assertTrue(begin(svc)["ok"])
        self.assertEqual(begin(svc, "Khác")["loi"], "dang_chay")
        self.assertEqual(line({"type": "thu_loi_dan_tien", "login": BOSS.login}, svc)["trang_thai"], "chay")
        gate.set()
        self.assertEqual(finish(svc)["trang_thai"], "xong")
        self.assertTrue(begin(svc, "Khác")["ok"])
        finish(svc)

    def test_the_daily_cap_counts_started_trials_and_resets_the_next_vietnam_day(self):
        svc = make_service(self.folder, Brain())
        for index in range(thu_loi_dan.MAX_PER_DAY):
            self.assertTrue(begin(svc, f"Mới {index}")["ok"])
            self.assertEqual(finish(svc)["con_lai"], thu_loi_dan.MAX_PER_DAY - 1 - index)
        self.assertEqual(begin(svc, "Thêm")["loi"], "het_luot")
        svc.clock_obj.now += 86_400
        self.assertTrue(begin(svc, "Thêm")["ok"])
        self.assertEqual(finish(svc)["con_lai"], thu_loi_dan.MAX_PER_DAY - 1)

    def test_a_spent_grading_budget_refuses_before_any_money_is_spent(self):
        brain = Brain()
        brain.budget = Budget(self.folder / "cham.json", 1)
        brain.budget.allows(NOW)
        brain.budget.spent = brain.budget.cap - thu_chay.estimate("cu") + 1
        svc = make_service(self.folder, brain)
        self.assertEqual(begin(svc)["loi"], "het_han_muc")
        self.assertEqual(brain.calls, [])
        brain.budget.spent = 0
        self.assertTrue(begin(svc)["ok"])
        finish(svc)

    def test_a_bot_without_the_ledger_api_or_with_a_broken_one_ends_in_a_clear_state(self):
        svc = make_service(self.folder, Brain(api=NS(get=None)))
        svc.answerer.api = None
        self.assertEqual(begin(svc)["loi"], "chua_san_sang")

        class Broken:
            def get(self, *args, **kwargs):
                raise OSError("API sổ không trả lời")

        svc = make_service(self.folder, Brain(api=Broken()))
        self.assertTrue(begin(svc)["ok"])
        body = finish(svc)
        self.assertEqual((body["trang_thai"], body["loi_thu"], body["ket_qua"]), ("loi", "loi", None))
        self.assertEqual(svc.logs[-1]["trang_thai"], "loi")
        self.assertTrue(begin(svc, "Thử lại")["ok"])   # lần thử hỏng không chặn lần sau (nhưng vẫn tính một lượt)
        self.assertEqual(finish(svc)["con_lai"], thu_loi_dan.MAX_PER_DAY - 2)

    def test_socket_lines_have_exact_keys(self):
        for raw in ({"type": "thu_loi_dan", "login": BOSS.login}, {"type": "thu_loi_dan_tien", "login": BOSS.login, "chu": "x"},
                    {"type": "thu_loi_dan", "login": BOSS.login, "chu": "x", "them": 1}):
            with self.assertRaises(ProtocolError):
                web_channel.parse(json.dumps({"v": 1, **raw}).encode())
        with self.assertRaises(ProtocolError):
            web_channel.parse(json.dumps({"v": 1, "type": "thu_loi_dan", "login": BOSS.login, "chu": 5}).encode())


class ApiTests(unittest.TestCase):
    """API thật nói chuyện với bộ não thật qua socket giả: `transport` chạy đúng `web.parse` và `thu_loi_dan.handle`."""

    def setUp(self):
        self.svc = make_service(Path(self.enterContext(tempfile.TemporaryDirectory())), Brain())
        self.sent = []
        patcher = patch.object(v7_hoi_loi_dan_thu.v7_hoi, "HOI", NS(transport=self.transport))
        patcher.start()
        self.addCleanup(patcher.stop)

    def transport(self, payload, timeout):
        self.sent.append(payload)
        event = web_channel.parse(json.dumps(payload).encode())
        channel = NS(service=self.svc, user={BOSS.login: BOSS, STAFF.login: STAFF}.get)
        return json.loads(asyncio.run(thu_loi_dan.handle(channel, event)))

    def test_only_admin_can_reach_the_path(self):
        self.assertTrue(v7_role.admin_api(v7_hoi_loi_dan_thu.PATH))
        self.assertFalse(v7_role.allowed(v7_hoi_loi_dan_thu.PATH, v7_role.USER, {}))

    def test_nothing_before_the_first_trial_then_start_and_view_with_short_names(self):
        namer = {BOSS.login: "Chủ"}.get
        before = v7_hoi_loi_dan_thu.view(BOSS.login, namer)
        self.assertEqual((before["trang_thai"], before["chu"], before["nguoi"], before["ket_qua"], before["con_lai"]), ("chua", None, None, None, 6))
        status, body = v7_hoi_loi_dan_thu.start(json.dumps({"chu": "Xưng em.\r\nNgắn thôi."}).encode(), BOSS.login, namer)
        self.assertEqual((status, body["trang_thai"], body["chu"], body["nguoi"]), (200, "chay", "Xưng em.\nNgắn thôi.", "Chủ"))
        self.assertEqual(self.sent[-1], {"v": 1, "type": "thu_loi_dan", "chu": "Xưng em.\nNgắn thôi.", "login": BOSS.login})
        thu_loi_dan.trials_of(self.svc).job.thread.join(20)
        done = v7_hoi_loi_dan_thu.view(BOSS.login, namer)
        self.assertEqual((done["trang_thai"], done["nguoi"], len(done["ket_qua"]["cau"])), ("xong", "Chủ", 8))
        self.assertEqual(set(done["ket_qua"]["cau"][0]), {"cau", "moi", "luu"})

    def test_bad_bodies_are_400_and_never_reach_the_bot(self):
        for raw in (b"{", b"[]", json.dumps({"chu": "x", "them": 1}).encode(), json.dumps({"chu": 5}).encode(),
                    json.dumps({"chu": "x" * 2001}).encode(), json.dumps({"chu": "a\x1bb"}).encode()):
            with self.assertRaises(ApiError) as caught:
                v7_hoi_loi_dan_thu.start(raw, BOSS.login)
            self.assertEqual((caught.exception.status, caught.exception.code), (400, "LOI_DAN_SAI"))
        self.assertEqual(self.sent, [])

    def test_the_bots_refusals_map_to_status_and_code(self):
        for loi, status, code in (("trung", 409, "LOI_DAN_THU_TRUNG"), ("dang_chay", 409, "LOI_DAN_THU_DANG_CHAY"),
                                  ("het_luot", 429, "LOI_DAN_THU_HET_LUOT"), ("het_han_muc", 429, "LOI_DAN_THU_HET_HAN_MUC"),
                                  ("sai", 400, "LOI_DAN_SAI"), ("chua_san_sang", 503, "LOI_DAN_LOI"), ("khong_quyen", 503, "LOI_DAN_LOI")):
            reply = {"v": 1, "type": "thu_loi_dan_xem", "ok": False, "loi": loi}
            bot = NS(transport=lambda payload, timeout, reply=reply: reply)
            with patch.object(v7_hoi_loi_dan_thu.v7_hoi, "HOI", bot), self.assertRaises(ApiError) as caught:
                v7_hoi_loi_dan_thu.start(json.dumps({"chu": "x"}).encode(), BOSS.login)
            self.assertEqual((caught.exception.status, caught.exception.code, loi), (status, code, loi))

    def test_a_dead_bot_or_an_odd_reply_is_503(self):
        self.svc.thu_loi_dan = thu_loi_dan.Trials()
        good = thu_loi_dan.trials_of(self.svc).snapshot(self.svc)
        side = {"dung": 1, "so_cau": 1, "van_tong": 4, "van_so": 1, "khac_bo": 0}
        one = {"diem": "dung", "van": 4, "ly_do": "gọn", "tra_loi": "Khách A nợ."}
        done = {**good, "trang_thai": "xong", "chu": "a", "luu": "b", "nguoi": BOSS.login, "luc": 1,
                "ket_qua": {"moi": side, "luu": side, "cau": [{"cau": "q", "moi": one, "luu": one}]}}
        odd = [OSError("không nối được"), {"v": 1, "type": "khac", "ok": True}, {"v": 1, "type": "thu_loi_dan_xem", "ok": "co"},
               {**good, "trang_thai": "la"}, {**good, "chu": "lẻ"}, {**done, "nguoi": "khong-login"}, {**done, "ket_qua": None},
               {**done, "trang_thai": "chay"}, {**done, "ket_qua": {**done["ket_qua"], "moi": {**side, "dung": 2}}},
               {**done, "ket_qua": {**done["ket_qua"], "cau": [{"cau": "q", "moi": {**one, "diem": "la"}, "luu": one}]}},
               {**done, "ket_qua": {**done["ket_qua"], "cau": [{"cau": "q", "moi": {**one, "van": 6}, "luu": one}]}},
               {**done, "ket_qua": {**done["ket_qua"], "cau": [{"cau": "q", "moi": {**one, "tra_loi": "x" * 1501}, "luu": one}]}},
               {**done, "xong": True}, {**done, "con_lai": 7}, {**done, "loi_thu": "la"}]
        for reply in odd:
            payload = reply if isinstance(reply, Exception) else {"v": 1, "type": "thu_loi_dan_xem", "ok": True, "loi": None, **reply} \
                if "type" not in reply else reply
            def transport(message, timeout, payload=payload):
                if isinstance(payload, Exception):
                    raise payload
                return payload
            with patch.object(v7_hoi_loi_dan_thu.v7_hoi, "HOI", NS(transport=transport)), self.assertRaises(ApiError) as caught:
                v7_hoi_loi_dan_thu.view(BOSS.login)
            self.assertEqual((caught.exception.status, caught.exception.code), (503, "LOI_DAN_LOI"), reply)
        reply = {"v": 1, "type": "thu_loi_dan_xem", "ok": True, "loi": None, **done}
        with patch.object(v7_hoi_loi_dan_thu.v7_hoi, "HOI", NS(transport=lambda message, timeout: reply)):
            self.assertEqual(v7_hoi_loi_dan_thu.view(BOSS.login)["ket_qua"]["moi"], side)   # khuôn đúng thì qua


if __name__ == "__main__":
    unittest.main()
