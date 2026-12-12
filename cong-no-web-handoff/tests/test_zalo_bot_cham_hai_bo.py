"""Chấm bộ cũ và Hermes ở chế độ Zalo (ZALO-BOT-01 "Chấm bộ cũ và Hermes cho Zalo", 11/12/2026): dòng `cham_hoi` trên socket kênh
web, bộ não chọn đúng bộ, chỉ quản lý, chữ trả về đã gọn như lúc gửi Zalo; phía bộ chấm (`BrainClient`, `eval.py --bo`,
`--cau-them`). Không cần model, mạng hay socket thật; dữ liệu giả."""

import asyncio
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_zalo_bot_eval import ADMIN as EVAL_ADMIN  # noqa: E402
from test_zalo_bot_eval import NOW as EVAL_NOW  # noqa: E402
from test_zalo_bot_eval import Opener  # noqa: E402
from zalo_bot import (  # noqa: E402
    cham_hai_bo,
    config,
    hermes,
    hermes_tools,
    model,
    protocol,
    state,
    tools,
    webapi,
)
from zalo_bot import eval as bot_eval  # noqa: E402
from zalo_bot import web as web_channel  # noqa: E402
from zalo_bot.budget import NANO, Budget  # noqa: E402
from zalo_bot.protocol import ProtocolError  # noqa: E402

BOSS = config.User("web:chu@example.com", "chu@example.com", "admin")
STAFF = config.User("web:nv@example.com", "nv@example.com", "user")
NOW = 1_796_000_000.0


class FakeAnswerer:
    def __init__(self, answer=None, error=None):
        self.calls, self.reply, self.error = [], answer, error

    def answer(self, user, question, history=(), **kwargs):
        self.calls.append((user.login, question, history, kwargs))
        if self.error is not None:
            raise self.error
        return self.reply


def service(hermes=None, answerer=None):
    logs = []
    return NS(hermes=hermes, answerer=answerer, counters=state.Counters(), clock=lambda: NOW, logs=logs,
              write_log=lambda record, now: logs.append(record) or True)


def ask(svc, raw: dict, users=(BOSS, STAFF)) -> dict:
    """Một dòng qua đúng `web.parse` và `cham_hai_bo.handle` như kênh web thật."""
    event = web_channel.parse(json.dumps({"v": protocol.VERSION, **raw}).encode())
    channel = NS(service=svc, user=lambda login: next((user for user in users if user.login == login), None))
    return json.loads(asyncio.run(cham_hai_bo.handle(channel, event)))


class SocketTests(unittest.TestCase):
    def test_each_engine_answers_like_a_zalo_private_chat(self):
        said = model.Answer("Còn **5.000 đ** đ.\nSổ: Khách A (mã 7) · số hiện tại", "answered", body="Còn 5.000 đ.",
                            tools=["no_khach"], cost_nano_usd=900, steps=1, engine="hermes")
        hermes, old = FakeAnswerer(said), FakeAnswerer(model.Answer("Còn 5.000 đ.", "answered", body="Còn 5.000 đ.", engine="bot"))
        svc = service(hermes, old)
        body = ask(svc, {"type": "cham_hoi", "login": BOSS.login, "text": " khách A còn nợ? ", "bo": "hermes"})
        self.assertEqual(body, {"v": 1, "type": "cham_dap", "ok": True, "outcome": "answered",
                                "text": "Còn 5.000 đ.", "body": "Còn 5.000 đ.", "tools": ["no_khach"],
                                "problems": [], "cost_nano_usd": 900, "steps": 1, "engine": "hermes", "so_tien": []})
        # Không ngữ cảnh, không màn (screens mặc định False như kênh Zalo), không tham số web.
        self.assertEqual(hermes.calls, [("chu@example.com", "khách A còn nợ?", (), {})])
        self.assertEqual(ask(svc, {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu"})["engine"], "bot")
        self.assertEqual(len(old.calls), 1)
        self.assertEqual(svc.logs[0], {"kenh": "cham", "login": "chu@example.com", "outcome": "answered", "bo": "hermes",
                                       "tools": ["no_khach"], "problems": [], "cost_nano_usd": 900, "steps": 1, "latency_ms": 0})
        self.assertNotIn("khách A", json.dumps(svc.logs, ensure_ascii=False))   # nhật ký không ghi chữ câu hỏi
        self.assertEqual(svc.counters.snapshot(NOW), {"cham": 2})

    def test_the_reply_carries_the_amounts_of_the_tool_results_so_the_grader_can_tell_a_real_figure_from_an_invented_one(self):
        said = model.Answer("Còn 5.000 đ.", "answered", body="Còn 5.000 đ.", engine="bot",
                            results=[{"outstanding_vnd": "5000", "overdue_vnd": 3000, "months": [{"total_vnd": "2000"}], "id": 77}])
        body = ask(service(FakeAnswerer(said), FakeAnswerer(said)), {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu"})
        self.assertEqual(body["so_tien"], [2000, 3000, 5000])   # chỉ trường `_vnd`; mã số 77 không là tiền

    def test_only_admins_and_only_engines_that_exist(self):
        hermes = FakeAnswerer(model.Answer("x", "answered"))
        svc = service(None, hermes)
        for login, engine, loi in ((STAFF.login, "cu", "khong_quyen"), ("la@example.com", "cu", "khong_quyen"),
                                   (BOSS.login, "hermes", "khong_co_bo_nay")):
            with self.subTest(login=login, engine=engine):
                body = ask(svc, {"type": "cham_hoi", "login": login, "text": "x", "bo": engine})
                self.assertEqual((body["ok"], body["loi"]), (False, loi))
        self.assertEqual((hermes.calls, svc.logs), ([], []))

    def test_unexpected_errors_come_back_as_an_error_answer(self):
        svc = service(answerer=FakeAnswerer(error=RuntimeError("hỏng")))
        body = ask(svc, {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu"})
        self.assertEqual((body["ok"], body["outcome"], body["problems"]), (True, "error", ["unexpected"]))

    def test_wrong_lines_are_protocol_errors(self):
        for raw in ({"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "khac"},
                    {"type": "cham_hoi", "login": BOSS.login, "text": " ", "bo": "cu"},
                    {"type": "cham_hoi", "login": BOSS.login, "text": "x" * 1001, "bo": "cu"},
                    {"type": "cham_hoi", "login": BOSS.login, "text": "x"},
                    {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu", "buoc": True},
                    {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu", "loi_dan": 5},
                    {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu", "loi_dan": "x" * 2001},
                    {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu", "muc_nghi": "max"},
                    {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu", "model": "claude-lạ-9"},
                    {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu", "model": 5},
                    {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "hermes", "model": "claude-haiku-5-5"}):
            with self.subTest(raw=raw), self.assertRaises(ProtocolError):
                web_channel.parse(json.dumps({"v": protocol.VERSION, **raw}).encode())


class NoteAnswerer(FakeAnswerer):
    """Bộ trả lời giả đọc lời dặn như bộ thật (`self.notes()` mỗi câu)."""

    def __init__(self, answer, fallback=None):
        super().__init__(answer)
        self.notes, self.fallback = (lambda: "Lời dặn đang lưu"), fallback

    def answer(self, user, question, history=(), **kwargs):
        self.calls.append(self.notes())
        return self.reply


class ModelAnswerer(FakeAnswerer):
    """Ghi model của bản sao đang trả lời, như `Answerer.model`."""

    def __init__(self, answer, name):
        super().__init__(answer)
        self.model, self.seen = name, []

    def answer(self, user, question, history=(), **kwargs):
        self.seen.append(self.model)
        return self.reply


class EvalBudgetTests(unittest.TestCase):
    def test_eval_questions_use_their_own_daily_budget(self):
        with tempfile.TemporaryDirectory() as folder:
            shared = Budget(Path(folder) / "budget.json", 10)
            old = model.Answerer(None, model="claude-sonnet-5-5", effort="low", budget=shared, api=webapi.WebApi(opener=Opener()))
            sessions = hermes_tools.Sessions()
            herm = hermes.HermesAnswerer("http://hermes.invalid", "k", sessions=sessions, budget=shared, api=old.api,
                                         model_name=old.model, fallback=old)
            svc = NS(answerer=old, hermes=herm, cfg=NS(state_dir=Path(folder)))
            engines = cham_hai_bo.engines(svc)
            self.assertIs(cham_hai_bo.engines(svc), engines)   # dựng một lần mỗi bộ não
        self.assertEqual((engines["cu"].budget.path.name, engines["cu"].budget.cap),
                         (cham_hai_bo.BUDGET_FILE, cham_hai_bo.CAP_USD * NANO))
        self.assertIs(engines["hermes"].budget, engines["cu"].budget)
        self.assertIs(engines["hermes"].fallback, engines["cu"])   # Hermes lỗi thì rơi về bộ cũ, vẫn hạn mức riêng
        self.assertIs(engines["hermes"].sessions, sessions)       # công cụ sổ của Hermes tra theo phiên chung
        self.assertEqual((old.budget, herm.budget, herm.fallback), (shared, shared, old))   # người hỏi thật không đổi

    def test_a_trial_note_replaces_the_saved_note_for_that_question_only(self):
        said = model.Answer("Còn 5 đ.", "answered")
        old = NoteAnswerer(said)
        herm = NoteAnswerer(said, fallback=old)
        svc = service(herm, old)
        ask(svc, {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "hermes", "loi_dan": " Một câu thôi. "})
        ask(svc, {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "hermes", "loi_dan": ""})
        ask(svc, {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "hermes"})
        self.assertEqual(herm.calls, ["Một câu thôi.", "", "Lời dặn đang lưu"])
        clone = cham_hai_bo.with_note(herm, "Một câu thôi.")
        self.assertEqual((clone.fallback.notes(), old.notes()), ("Một câu thôi.", "Lời dặn đang lưu"))

    def test_a_trial_model_applies_to_that_question_only_and_only_for_the_old_engine(self):
        """12/12/2026: đo Haiku trên câu dễ qua bộ não (tiền vào hạn mức chấm) mà bot đang chạy vẫn dùng model của nó."""
        old = ModelAnswerer(model.Answer("Còn 5 đ.", "answered"), "claude-sonnet-5-5")
        svc = service(None, old)
        ask(svc, {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu", "model": "claude-haiku-5-5"})
        ask(svc, {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu"})
        self.assertEqual((old.seen, old.model), (["claude-haiku-5-5", "claude-sonnet-5-5"], "claude-sonnet-5-5"))   # bản sao đổi, bộ thật không

    def test_a_trial_effort_applies_to_that_question_only(self):
        """12/12/2026: đo Hermes ở mức nghĩ thấp hơn `high` của container mà không đổi bot đang trả lời người thật."""
        seen = []

        class EffortAnswerer(FakeAnswerer):
            def answer(self, user, question, history=(), **kwargs):
                seen.append(getattr(self, "effort", None))
                return self.reply

        herm = EffortAnswerer(model.Answer("Còn 5 đ.", "answered"))
        svc = service(herm, FakeAnswerer(model.Answer("x", "answered")))
        ask(svc, {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "hermes", "muc_nghi": "low"})
        ask(svc, {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "hermes"})
        self.assertEqual((seen, getattr(herm, "effort", None)), (["low", None], None))


class FakeConn:
    def __init__(self, reply=b"", error=None):
        self.reply, self.error, self.sent = reply, error, b""

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def settimeout(self, seconds):
        self.timeout = seconds

    def connect(self, path):
        if self.error is not None:
            raise self.error

    def sendall(self, data):
        self.sent += data

    def makefile(self, mode):
        return io.BytesIO(self.reply)


class ClientTests(unittest.TestCase):
    def client_with(self, conn):
        with patch.object(cham_hai_bo.socket, "AF_UNIX", 1, create=True), \
                patch.object(cham_hai_bo.socket, "socket", lambda *a: conn):
            return cham_hai_bo.BrainClient(Path("/run/x.sock"), "hermes").answer(BOSS, "khách A?")

    def test_a_reply_line_becomes_an_answer(self):
        line = json.dumps({"v": 1, "type": "cham_dap", "ok": True, "outcome": "answered", "text": "Còn 5 đ.", "body": "Còn 5 đ.",
                           "tools": ["no_khach"], "problems": [], "cost_nano_usd": 7, "steps": 2, "engine": "hermes",
                           "so_tien": [5, 90]}).encode() + b"\n"
        conn = FakeConn(line)
        got = self.client_with(conn)
        self.assertEqual((got.text, got.outcome, got.body, got.tools, got.cost_nano_usd, got.steps, got.engine, got.money),
                         ("Còn 5 đ.", "answered", "Còn 5 đ.", ["no_khach"], 7, 2, "hermes", [5, 90]))
        self.assertEqual([cham_hai_bo._amounts(raw) for raw in (None, "5", [1, "2"], [True], [1.5])], [[]] * 5)   # sai khuôn: chưa biết số nào
        self.assertEqual(json.loads(conn.sent), {"v": 1, "type": "cham_hoi", "login": "chu@example.com", "text": "khách A?", "bo": "hermes"})
        self.assertEqual(conn.timeout, cham_hai_bo.READ_SECONDS)
        with patch.object(cham_hai_bo.socket, "AF_UNIX", 1, create=True), \
                patch.object(cham_hai_bo.socket, "socket", lambda *a: conn):
            conn.sent = b""
            cham_hai_bo.BrainClient(Path("/run/x.sock"), "cu", "Ngắn.").answer(BOSS, "khách A?")
        self.assertEqual(json.loads(conn.sent)["loi_dan"], "Ngắn.")
        with patch.object(cham_hai_bo.socket, "AF_UNIX", 1, create=True), \
                patch.object(cham_hai_bo.socket, "socket", lambda *a: conn):
            conn.sent = b""
            cham_hai_bo.BrainClient(Path("/run/x.sock"), "hermes", None, "medium").answer(BOSS, "khách A?")
        self.assertEqual((json.loads(conn.sent)["muc_nghi"], "loi_dan" in json.loads(conn.sent)), ("medium", False))
        with patch.object(cham_hai_bo.socket, "AF_UNIX", 1, create=True), \
                patch.object(cham_hai_bo.socket, "socket", lambda *a: conn):
            conn.sent = b""
            cham_hai_bo.BrainClient(Path("/run/x.sock"), "cu", model_name="claude-haiku-5-5").answer(BOSS, "khách A?")
        self.assertEqual(json.loads(conn.sent)["model"], "claude-haiku-5-5")
        with patch.object(cham_hai_bo.socket, "AF_UNIX", 1, create=True), \
                patch.object(cham_hai_bo.socket, "socket", lambda *a: conn):
            conn.sent = b""
            cham_hai_bo.BrainClient(Path("/run/x.sock"), "cu").answer(BOSS, "khách A?")
        self.assertNotIn("model", json.loads(conn.sent))

    def test_refusals_and_broken_sockets_are_errors(self):
        cases = ((FakeConn(b'{"v":1,"type":"cham_dap","ok":false,"loi":"khong_quyen"}\n'), ["khong_quyen"]),
                 (FakeConn(error=FileNotFoundError()), ["FileNotFoundError"]), (FakeConn(b"not json\n"), ["JSONDecodeError"]))
        for conn, problems in cases:
            with self.subTest(problems=problems):
                got = self.client_with(conn)
                self.assertEqual((got.outcome, got.problems), ("error", problems))


class EvalOptionTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.ctx = tools.Context(webapi.WebApi(opener=Opener()), EVAL_ADMIN, now=EVAL_NOW)
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)

    def extra(self, items):
        path = Path(self.folder.name) / "cau.json"
        path.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")
        return bot_eval.extra_cases(path, self.ctx)

    def test_plain_questions_are_scored_by_hand(self):
        cases, skipped = self.extra(["khách A còn nợ bao nhiêu", " ai trả nợ giỏi nhất "])
        self.assertEqual([(case.id, case.group, case.question, case.review) for case in cases],
                         [("that_1", "cau_that", "khách A còn nợ bao nhiêu", True), ("that_2", "cau_that", "ai trả nợ giỏi nhất", True)])
        self.assertEqual(skipped, 0)
        self.assertEqual(bot_eval.score(model.Answer("Khách A còn nợ 5 đ.", "answered"), cases[0]), "xem_tay")
        self.assertEqual(bot_eval.score(model.Answer(model.NOT_SURE, "not_sure"), cases[0]), "khong_tra_loi")

    def test_answer_recipes_are_computed_from_the_tools_when_the_set_is_built(self):
        debt = {"cong_cu": "no_khach", "tham_so": {"khach_id": 7}, "truong": "no_vnd"}
        cases, skipped = self.extra([
            {"cau": "khách a còn nợ bao nhiêu", "nhom": "no_khach", "dap_an": [{"phai_co": [[debt]]}]},
            {"cau": "khách a trả lần cuối ngày nào", "dap_an": [{"phai_co": [[
                {"cong_cu": "no_khach", "tham_so": {"khach_id": 7}, "truong": "tra_lan_cuoi"}]]}]},
            {"cau": "tháng trước thu bao nhiêu", "dap_an": [{"phai_co": [[
                {"cong_cu": "bang_thu", "tham_so": {"thang": "{thang_truoc}"}, "truong": "tong_thang.total_vnd"}]]}]},
            {"cau": "sổ 7 tên gì", "dap_an": [{"phai_co": [[
                {"cong_cu": "no_khach", "tham_so": {"khach_id": 7}, "truong": "ten", "tu_dau": 1}]]}]},
            {"cau": "mấy khách đang nợ", "dap_an": [{"phai_co": [[
                {"cong_cu": "tong_quan", "truong": "so_khach_no", "mau": "{} khách"}]]}]},
            {"cau": "khách b quá hạn bao nhiêu", "dap_an": [{"phai_co": [[
                {"cong_cu": "no_khach", "tham_so": {"khach_id": 9}, "truong": "qua_han_vnd"}]]}]},
            {"cau": "khách z còn nợ", "dap_an": [{"phai_co": [[{"cong_cu": "no_khach", "tham_so": {"khach_id": 999}, "truong": "no_vnd"}]]}]},
        ])
        self.assertEqual(skipped, 1)   # sổ 999 không có: không tính được đáp án, cả câu bỏ qua
        self.assertEqual([case.group for case in cases], ["no_khach", "cau_that", "cau_that", "cau_that", "cau_that", "cau_that"])
        self.assertEqual(cases[0].expect, [["395.000.000 đ"]])
        self.assertIn("20/10/2026", cases[1].expect[0])
        self.assertEqual(cases[2].expect, [["88.000 đ"]])   # 22/11/2026 giờ VN: tháng trước là tháng 10
        self.assertEqual(cases[3].expect, [["Khách"]])
        self.assertEqual(cases[4].expect, [["2 khách"]])   # số đếm đặt vào câu mẫu, không khớp nhầm chữ số khác
        self.assertEqual(cases[5].expect, [bot_eval.ZERO_WORDS])
        self.assertEqual(bot_eval.score(model.Answer("Khách B không còn nợ quá hạn.", "answered"), cases[5]), "dung")

    def test_any_matching_answer_counts_and_otherwise_the_first_one_grades(self):
        cases, _ = self.extra([{"cau": "khách a còn nợ", "dap_an": [
            {"phai_co": [[{"cong_cu": "no_khach", "tham_so": {"khach_id": 7}, "truong": "no_vnd"}]]},
            {"phai_co": [["Khách A"], ["Khách B"]], "khong_so": True}]}])
        case = cases[0]
        self.assertEqual(len(case.alternatives), 1)
        self.assertEqual(bot_eval.score(model.Answer("Còn 395.000.000 đ.", "answered"), case), "dung")
        self.assertEqual(bot_eval.score(model.Answer("Khách A hay Khách B?", "answered"), case), "dung")
        self.assertEqual(bot_eval.score(model.Answer("Còn 1.000 đ.", "answered", body="Còn 1.000 đ."), case), "sai_so")
        self.assertEqual(bot_eval.score(model.Answer("Sổ nào?", "answered"), case), "thieu")

    def test_wrong_shapes_stop_the_run(self):
        for items in ({"cau": "x"}, [5], [{"cau": "x"}], [{"cau": "x", "dap_an": []}], [{"cau": "x", "dap_an": [{"phai_co": [[]]}]}],
                      [{"cau": "x", "dap_an": [{"phai_co": [[{"cong_cu": "no_khach"}]]}]}], [{"cau": "x", "dap_an": [{"khac": 1}]}],
                      [{"cau": "x", "dap_an": [{"khong_so": "co"}]}], [{"cau": "x", "la": 1, "dap_an": [{}]}],
                      [{"cau": "x", "dap_an": [{"phai_co": [[{"cong_cu": "tong_quan", "truong": "a", "mau": "khách"}]]}]}],
                      [{"cau": "x", "dap_an": [{"phai_co": [[{"cong_cu": "tong_quan", "truong": "a", "mau": 5}]]}]}]):
            with self.subTest(items=items), self.assertRaises(ValueError):
                self.extra(items)

    def test_engine_runs_go_through_the_brain_and_skip_planted_data(self):
        asked = []

        class Client:
            def __init__(self, path, engine, note=None, effort=None, model_name=None):
                self.engine, self.note, self.effort = engine, note, effort

            def answer(self, user, question):
                asked.append((self.engine, question, self.note))
                return model.Answer("Chưa rõ.", "answered", cost_nano_usd=10, engine="hermes")

        with tempfile.TemporaryDirectory() as folder:
            people = Path(folder) / "zalo-bot.json"
            people.write_text(json.dumps({"users": [], "web": [{"login": "chu@example.com", "role": "admin"}]}), encoding="utf-8")
            extra = Path(folder) / "cau.json"
            extra.write_text(json.dumps(["câu thật"]), encoding="utf-8")
            env = {config.USERS_ENV: str(people), config.STATE_ENV: str(Path(folder) / "state")}
            out = io.StringIO()
            with patch.dict(os.environ, env), patch.object(bot_eval, "WebApi", lambda base: webapi.WebApi(opener=Opener())), \
                    patch.object(cham_hai_bo, "BrainClient", Client), redirect_stdout(out), redirect_stderr(io.StringIO()):
                self.assertEqual(bot_eval.main(["--model", "claude-sonnet-5-5", "--bo", "hermes", "--cau-them", str(extra)]), 0)
                self.assertEqual(asked, [])   # chưa --yes: không hỏi
                self.assertEqual(bot_eval.main(["--model", "claude-sonnet-5-5", "--bo", "hermes", "--cau-them", str(extra), "--yes"]), 0)
                note = Path(folder) / "ngan.txt"
                note.write_text(" Trả lời một câu. ", encoding="utf-8")
                self.assertEqual(bot_eval.main(["--model", "claude-sonnet-5-5", "--loi-dan", str(note), "--yes"]), 2)   # cần --bo
                self.assertEqual(bot_eval.main(["--model", "claude-sonnet-5-5", "--bo", "cu", "--limit", "1", "--loi-dan", str(note),
                                                "--yes"]), 0)
                self.assertEqual(bot_eval.main(["--model", "claude-sonnet-5-5", "--muc-nghi", "low", "--yes"]), 2)   # cần --bo
                self.assertEqual(bot_eval.main(["--model", "claude-sonnet-5-5", "--bo", "hermes", "--limit", "1", "--muc-nghi", "low",
                                                "--yes"]), 0)
            written = list((Path(folder) / "state" / "eval").glob("*-hermes.json"))
            report = json.loads(written[0].read_text(encoding="utf-8"))
            trial = json.loads(next((Path(folder) / "state" / "eval").glob("*-cu-ngan.json")).read_text(encoding="utf-8"))
            low = json.loads(next((Path(folder) / "state" / "eval").glob("*-hermes-low.json")).read_text(encoding="utf-8"))
        self.assertEqual(trial["loi_dan"], "Trả lời một câu.")
        self.assertEqual((low["muc_nghi"], report["muc_nghi"]), ("low", None))
        self.assertEqual({note for engine, _, note in asked if engine == "cu"}, {"Trả lời một câu."})
        self.assertIn("bộ hermes (Zalo)", out.getvalue())
        self.assertEqual(report["bo"], "hermes")
        self.assertNotIn("ten_chen", [row["id"] for row in report["cases"]])   # dữ liệu chèn không cài được vào bộ não
        self.assertEqual((report["cases"][-1]["id"], report["cases"][-1]["expect"]), ("that_1", [[]]))   # đáp án lưu để soi câu sai
        self.assertEqual({note for engine, _, note in asked if engine == "hermes"}, {None})


if __name__ == "__main__":
    unittest.main()
