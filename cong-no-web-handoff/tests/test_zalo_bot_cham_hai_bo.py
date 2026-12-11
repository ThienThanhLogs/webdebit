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
from contextlib import redirect_stdout
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_zalo_bot_eval import Opener  # noqa: E402
from zalo_bot import cham_hai_bo, config, model, protocol, state, webapi  # noqa: E402
from zalo_bot import eval as bot_eval  # noqa: E402
from zalo_bot import web as web_channel  # noqa: E402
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
                                "text": "Còn 5.000 đ.\nSổ: Khách A · số hiện tại", "body": "Còn 5.000 đ.", "tools": ["no_khach"],
                                "problems": [], "cost_nano_usd": 900, "steps": 1, "engine": "hermes"})
        # Không ngữ cảnh, không màn (screens mặc định False như kênh Zalo), không tham số web.
        self.assertEqual(hermes.calls, [("chu@example.com", "khách A còn nợ?", (), {})])
        self.assertEqual(ask(svc, {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu"})["engine"], "bot")
        self.assertEqual(len(old.calls), 1)
        self.assertEqual(svc.logs[0], {"kenh": "cham", "login": "chu@example.com", "outcome": "answered", "bo": "hermes",
                                       "tools": ["no_khach"], "problems": [], "cost_nano_usd": 900, "steps": 1, "latency_ms": 0})
        self.assertNotIn("khách A", json.dumps(svc.logs, ensure_ascii=False))   # nhật ký không ghi chữ câu hỏi
        self.assertEqual(svc.counters.snapshot(NOW), {"cham": 2})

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
                    {"type": "cham_hoi", "login": BOSS.login, "text": "x", "bo": "cu", "buoc": True}):
            with self.subTest(raw=raw), self.assertRaises(ProtocolError):
                web_channel.parse(json.dumps({"v": protocol.VERSION, **raw}).encode())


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
                           "tools": ["no_khach"], "problems": [], "cost_nano_usd": 7, "steps": 2, "engine": "hermes"}).encode() + b"\n"
        conn = FakeConn(line)
        got = self.client_with(conn)
        self.assertEqual((got.text, got.outcome, got.body, got.tools, got.cost_nano_usd, got.steps, got.engine),
                         ("Còn 5 đ.", "answered", "Còn 5 đ.", ["no_khach"], 7, 2, "hermes"))
        self.assertEqual(json.loads(conn.sent), {"v": 1, "type": "cham_hoi", "login": "chu@example.com", "text": "khách A?", "bo": "hermes"})
        self.assertEqual(conn.timeout, cham_hai_bo.READ_SECONDS)

    def test_refusals_and_broken_sockets_are_errors(self):
        cases = ((FakeConn(b'{"v":1,"type":"cham_dap","ok":false,"loi":"khong_quyen"}\n'), ["khong_quyen"]),
                 (FakeConn(error=FileNotFoundError()), ["FileNotFoundError"]), (FakeConn(b"not json\n"), ["JSONDecodeError"]))
        for conn, problems in cases:
            with self.subTest(problems=problems):
                got = self.client_with(conn)
                self.assertEqual((got.outcome, got.problems), ("error", problems))


class EvalOptionTests(unittest.TestCase):
    def test_extra_questions_are_scored_by_hand(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "cau.json"
            path.write_text(json.dumps(["khách A còn nợ bao nhiêu", " ai trả nợ giỏi nhất "]), encoding="utf-8")
            cases = bot_eval.extra_cases(path)
            path.write_text(json.dumps(["x", 5]), encoding="utf-8")
            with self.assertRaises(ValueError):
                bot_eval.extra_cases(path)
        self.assertEqual([(case.id, case.group, case.question) for case in cases],
                         [("that_1", "cau_that", "khách A còn nợ bao nhiêu"), ("that_2", "cau_that", "ai trả nợ giỏi nhất")])
        self.assertEqual(bot_eval.score(model.Answer("Khách A còn nợ 5 đ.", "answered"), cases[0]), "xem_tay")
        self.assertEqual(bot_eval.score(model.Answer(model.NOT_SURE, "not_sure"), cases[0]), "khong_tra_loi")

    def test_engine_runs_go_through_the_brain_and_skip_planted_data(self):
        asked = []

        class Client:
            def __init__(self, path, engine):
                self.engine = engine

            def answer(self, user, question):
                asked.append((self.engine, question))
                return model.Answer("Chưa rõ.", "answered", cost_nano_usd=10, engine="hermes")

        with tempfile.TemporaryDirectory() as folder:
            people = Path(folder) / "zalo-bot.json"
            people.write_text(json.dumps({"users": [], "web": [{"login": "chu@example.com", "role": "admin"}]}), encoding="utf-8")
            extra = Path(folder) / "cau.json"
            extra.write_text(json.dumps(["câu thật"]), encoding="utf-8")
            env = {config.USERS_ENV: str(people), config.STATE_ENV: str(Path(folder) / "state")}
            out = io.StringIO()
            with patch.dict(os.environ, env), patch.object(bot_eval, "WebApi", lambda base: webapi.WebApi(opener=Opener())), \
                    patch.object(cham_hai_bo, "BrainClient", Client), redirect_stdout(out):
                self.assertEqual(bot_eval.main(["--model", "claude-sonnet-5-5", "--bo", "hermes", "--cau-them", str(extra)]), 0)
                self.assertEqual(asked, [])   # chưa --yes: không hỏi
                self.assertEqual(bot_eval.main(["--model", "claude-sonnet-5-5", "--bo", "hermes", "--cau-them", str(extra), "--yes"]), 0)
            written = list((Path(folder) / "state" / "eval").glob("*-hermes.json"))
            report = json.loads(written[0].read_text(encoding="utf-8"))
        self.assertIn("bộ hermes (Zalo)", out.getvalue())
        self.assertEqual(report["bo"], "hermes")
        self.assertNotIn("ten_chen", [row["id"] for row in report["cases"]])   # dữ liệu chèn không cài được vào bộ não
        self.assertEqual(report["cases"][-1]["id"], "that_1")
        self.assertEqual({engine for engine, _ in asked}, {"hermes"})


if __name__ == "__main__":
    unittest.main()
