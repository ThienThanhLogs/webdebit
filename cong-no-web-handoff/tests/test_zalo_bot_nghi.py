"""Phần nghĩ của bot trên trang Hỏi đáp (HOI-MAN-01 mục 6, specs/hoi-web.md mục Phần nghĩ): che số, cắt và gom đoạn
(`tools/zalo_bot/nghi.py`), bot cũ xin bản tóm tắt, Hermes đọc theo luồng (`hermes_luong.py`), kênh web gửi dòng `nghi`, API giữ
đoạn và trả sớm. Dữ liệu giả, không cần model hay mạng thật."""

import asyncio
import http.server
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
import v7_hoi  # noqa: E402
import v7_ledger_api as api  # noqa: E402
from test_zalo_bot_hermes import TOTALS, FakeHermes  # noqa: E402
from test_zalo_bot_model import ADMIN, NOW, USAGE, FakeClient, Opener, final, tool_use  # noqa: E402
from test_zalo_bot_web import LOGIN, REF, FakeAnswerer, FakeBrain, answered, ask  # noqa: E402
from zalo_bot import (  # noqa: E402
    brain,
    budget,
    config,
    core,
    hermes,
    hermes_luong,
    hermes_tools,
    model,
    nghi,
    tools,
    web,
    webapi,
)

M = nghi.MASK


class MaskTests(unittest.TestCase):
    def test_numbers_that_may_be_money_are_hidden(self):
        for raw, shown in (("nợ 15.000.000 đ", f"nợ {M} đ"), ("quá hạn 1,5 tỷ", f"quá hạn {M} tỷ"), ("còn 500 triệu", f"còn {M} triệu"),
                           ("5k", f"{M}k"), ("35%", f"{M}%"), ("7 phần trăm", f"{M} phần trăm"), ("nợ 12345", f"nợ {M}"),
                           ("1 500 000", M), ("cont ABCU1234567", f"cont ABCU{M}"), ("0đ", f"{M}đ"), ("4 tr", f"{M} tr"),
                           ("5 đồng", f"{M} đồng"), ("năm 2150", f"năm {M}"), ("12,5", M)):
            with self.subTest(raw=raw):
                self.assertEqual(nghi.clean(raw), shown)

    def test_dates_years_small_counts_and_placeholders_stay(self):
        kept = "Sổ 12 có 3 khách, tháng 11/2026, ngày 06/12/2026 hay 2026-12-06, năm 2026, t1, {t2.no_vnd}, 5 khách, 3 trường, 2 đơn."
        self.assertEqual(nghi.clean(kept), kept)

    def test_clean_drops_controls_bold_marks_blank_lines_and_clips(self):
        self.assertEqual(nghi.clean("**Tra nợ**\x07\r\n\n\n\nXem lại sổ."), "Tra nợ\n\nXem lại sổ.")
        long = nghi.clean("chữ " * 400)
        self.assertEqual((len(long) <= nghi.MAX_CHARS, long[-1]), (True, "…"))
        self.assertEqual((nghi.clean(None), nghi.clean("   ")), ("", ""))

    def test_thinking_blocks_text_only(self):
        content = [NS(type="thinking", thinking=" Tìm sổ trước. "), NS(type="text", text="trả lời"), NS(type="thinking", thinking=""),
                   NS(type="redacted_thinking", data="x"), NS(type="tool_use", name="tim_khach"), NS(type="thinking", thinking="Rồi xem nợ.")]
        self.assertEqual(nghi.of_blocks(content), "Tìm sổ trước.\n\nRồi xem nợ.")
        self.assertEqual(nghi.of_blocks(None), "")


class GomTests(unittest.TestCase):
    def test_paragraphs_go_out_at_line_or_sentence_ends_then_the_rest_on_flush(self):
        sent = []
        gom = nghi.Gom(sent.append, size=20)
        for piece in ("Cần tìm sổ khách", " trước đã. Sau đó", " xem nợ\n\nRồi trả", " lời ngắn"):
            gom.add(piece)
        self.assertEqual(sent, ["Cần tìm sổ khách trước đã.", "Sau đó xem nợ"])
        gom.flush()
        gom.flush()
        self.assertEqual(sent[2:], ["Rồi trả lời ngắn"])

    def test_a_number_is_never_split_between_two_paragraphs(self):
        sent = []
        gom = nghi.Gom(sent.append, size=5)
        for char in "Khách nợ 1.500.000 đ, quá hạn 1 200 000 đ. Hết.":
            gom.add(char)
        gom.flush()
        self.assertTrue(all(not any(digit.isdigit() for digit in nghi.clean(part)) for part in sent), sent)


def sse(*items) -> list[bytes]:
    """Các dòng của một luồng SSE như Hermes ghi: dict là chunk `data:`, (tên, dict) là sự kiện có tên, chuỗi là dòng thô."""
    out = []
    for item in items:
        if isinstance(item, str):
            out.append(f"{item}\n\n")
        elif isinstance(item, tuple):
            out.append(f"event: {item[0]}\ndata: {json.dumps(item[1], ensure_ascii=False)}\n\n")
        else:
            out.append(f"data: {json.dumps(item, ensure_ascii=False)}\n\n")
    return [line.encode("utf-8") + b"\n" for line in "".join(out).split("\n")[:-1]]


def delta(**fields):
    return {"choices": [{"index": 0, "delta": fields, "finish_reason": None}]}


def end(reason="stop", **extra):
    return {"choices": [{"index": 0, "delta": {}, "finish_reason": reason}], "usage": {"prompt_tokens": 9, "completion_tokens": 3}, **extra}


TOOL = ("hermes.tool.progress", {"tool": "mcp_so_tim_khach", "toolCallId": "c1", "status": "running"})
DONE = ("hermes.tool.progress", {"tool": "mcp_so_tim_khach", "toolCallId": "c1", "status": "completed"})


class StreamTests(unittest.TestCase):
    def test_draft_is_the_text_after_the_last_tool_call_and_thinking_goes_out_in_paragraphs(self):
        thoughts = []
        reply = hermes_luong.read(sse(delta(role="assistant"), delta(reasoning_content="Cần tìm "), delta(reasoning_content="sổ khách."),
                                      delta(content="Mình tra sổ nhé."), TOOL, ": keepalive", DONE,
                                      ("hermes.status", {"kind": "wait", "text": "chờ"}), delta(reasoning_content="Có kết quả."),
                                      delta(content="Khách nợ "), delta(content="{t1.no_vnd}."), end(), "data: [DONE]"),
                                  thoughts.append)
        self.assertEqual(hermes._draft(reply), "Khách nợ {t1.no_vnd}.")
        self.assertEqual(thoughts, ["Cần tìm sổ khách.", "Có kết quả."])
        self.assertEqual((reply["usage"], reply["choices"][0]["finish_reason"]), ({"prompt_tokens": 9, "completion_tokens": 3}, "stop"))

    def test_without_think_reasoning_is_skipped_and_error_finish_is_kept(self):
        reply = hermes_luong.read(sse(delta(reasoning_content="nghĩ"), end("error", error={"message": "x"}), "data: [DONE]"))
        self.assertEqual((hermes._draft(reply), reply["choices"][0]["finish_reason"], reply["error"]), ("", "error", {"message": "x"}))

    def test_cut_stream_deadline_size_and_bad_chunk(self):
        with self.assertRaises(hermes_luong.StreamCut):
            hermes_luong.read(sse(delta(content="dở")))
        with self.assertRaises(TimeoutError):
            hermes_luong.read(sse(delta(content="a"), end()), deadline=10, clock=lambda: 11)
        with patch.object(hermes_luong, "MAX_STREAM", 20), self.assertRaises(ValueError):
            hermes_luong.read(sse(delta(content="x" * 50), end()))
        with self.assertRaises(ValueError):
            hermes_luong.read([b"data: {hong\n", b"\n"])


class Handler(http.server.BaseHTTPRequestHandler):
    """Hermes giả: /v1/chat/completions trả luồng; /hong trả luồng hết mà không có chữ; /json trả JSON dù xin luồng."""

    def do_POST(self):
        self.rfile.read(int(self.headers["Content-Length"]))
        if self.path == "/json":
            body = json.dumps({"choices": [{"message": {"content": "Nợ {t1.no_vnd}.", "reasoning_content": "Nghĩ một lần."}}]}).encode()
            kind = "application/json"
        else:
            accepted = self.headers["Accept"] == "text/event-stream"
            items = ((delta(content="Mình tra."), TOOL, delta(reasoning_content="Đã có số."), delta(content=f"Xong {accepted}."), end())
                     if self.path == "/v1/chat/completions" else (delta(reasoning_content="Hỏng."), end("length")))
            body = b"".join(sse(*items, "data: [DONE]"))
            kind = "text/event-stream"
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("X-Hermes-Session-Id", "s7")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


class HttpStreamTests(unittest.TestCase):
    def test_stream_json_and_incomplete_run(self):
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_address[1]}"
        body = {"model": "hermes-agent", "stream": True, "messages": []}
        try:
            thoughts = []
            reply, got = hermes.http_json("POST", f"{url}/v1/chat/completions", "k" * 32, body, timeout=5, think=thoughts.append)
            self.assertEqual((hermes._draft(reply), got["x-hermes-session-id"], thoughts), ("Xong True.", "s7", ["Đã có số."]))
            thoughts.clear()
            reply, _ = hermes.http_json("POST", f"{url}/json", "k" * 32, body, timeout=5, think=thoughts.append)
            self.assertEqual((hermes._draft(reply), thoughts), ("Nợ {t1.no_vnd}.", ["Nghĩ một lần."]))
            with self.assertRaises(hermes.HermesDown):   # như Hermes trả 502 khi không theo luồng: bộ trả lời cũ trả lời thay
                hermes.http_json("POST", f"{url}/hong", "k" * 32, body, timeout=5)
        finally:
            server.shutdown()
            server.server_close()


class ThinkingHermes(FakeHermes):
    """Hermes giả nhận `think` như `http_json`: gửi một đoạn nghĩ trước khi chạy lượt định sẵn (lượt là lỗi thì không)."""

    def __call__(self, method, url, key, body=None, *, timeout, headers=None, think=None):
        if method == "POST" and think is not None and not isinstance(self.turns[0], Exception):
            think("Tìm sổ rồi xem nợ 350.000.000 đ.")
        return super().__call__(method, url, key, body, timeout=timeout, headers=headers)


class AnswererTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.budget = budget.Budget(self.dir / "budget.json", cap_usd=3)
        self.sessions = hermes_tools.Sessions(clock=lambda: NOW)

    def test_bot_asks_for_the_summary_only_with_think_and_sends_it_before_that_turns_tools(self):
        thinking = NS(stop_reason="tool_use", usage=USAGE, content=[NS(type="thinking", thinking="Cần xem nợ khách A."),
                                                                      NS(type="tool_use", id="u0", name="no_khach", input={"khach_id": 7})])
        client = FakeClient(thinking, final("Khách A còn nợ {t1.no_vnd}."))
        answerer = model.Answerer(client, model="claude-sonnet-5-5", effort="medium", budget=self.budget,
                                  api=webapi.WebApi(opener=Opener()), clock=lambda: NOW)
        events = []
        out = answerer.answer(ADMIN, "khách A còn nợ bao nhiêu", progress=lambda name: events.append(("buoc", name)),
                              think=lambda text: events.append(("nghi", text)))
        self.assertEqual(out.outcome, "answered")
        self.assertEqual(events, [("nghi", "Cần xem nợ khách A."), ("buoc", "no_khach")])
        self.assertEqual(client.requests[0]["thinking"], {"type": "adaptive", "display": "summarized"})
        self.assertIs(client.requests[1]["messages"][1]["content"], thinking.content)   # khối nghĩ gửi lại nguyên, chỉ thêm vào cuối
        quiet = FakeClient(tool_use(("no_khach", {"khach_id": 7})), final("Khách A còn nợ {t1.no_vnd}."))
        model.Answerer(quiet, model="claude-sonnet-5-5", effort="medium", budget=self.budget, api=webapi.WebApi(opener=Opener()),
                       clock=lambda: NOW).answer(ADMIN, "khách A còn nợ bao nhiêu", progress=lambda name: None)
        self.assertNotIn("thinking", quiet.requests[0])   # kênh Zalo, kênh web cũ: như trước

    def hermes_answerer(self, http, fallback=None):
        return hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=self.sessions, budget=self.budget,
                                     api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW,
                                     fallback=fallback, http=http)

    def test_hermes_streams_and_passes_thinking_on(self):
        fake = ThinkingHermes(self.sessions, [([("no_khach", {"khach_id": 7})], "Khách nợ {t1.no_vnd}.")], [TOTALS])
        thoughts = []
        out = self.hermes_answerer(fake).answer(ADMIN, "khách A còn nợ bao nhiêu", think=thoughts.append)
        self.assertEqual((out.outcome, out.engine), ("answered", "hermes"))
        self.assertIs(fake.requests[0]["body"]["stream"], True)
        self.assertEqual(thoughts, ["Tìm sổ rồi xem nợ 350.000.000 đ."])   # chưa che: kênh web che (StepWriter.think)
        self.assertGreater(out.cost_nano_usd, 0)   # tiền vẫn tính theo token của phiên Hermes

    def test_cut_stream_is_an_error_answer_not_a_hand_off(self):
        fallback = FakeAnswerer(answered())
        out = self.hermes_answerer(ThinkingHermes(self.sessions, [hermes_luong.StreamCut("hermes_stream_cut")]), fallback).answer(
            ADMIN, "khách A còn nợ bao nhiêu", think=lambda text: None, screens=True)
        self.assertEqual((out.outcome, out.problems, fallback.calls), ("error", ["StreamCut"], []))

    def test_hermes_down_hands_think_to_the_old_answerer(self):
        fallback = FakeAnswerer(answered(), thoughts=["Hermes tắt, bot cũ nghĩ."])
        thoughts = []
        out = self.hermes_answerer(ThinkingHermes(self.sessions, [hermes.HermesDown("x")]), fallback).answer(
            ADMIN, "khách A còn nợ bao nhiêu", think=thoughts.append, screens=True)
        self.assertEqual((out.engine, thoughts), ("bot", ["Hermes tắt, bot cũ nghĩ."]))


class Writer:
    def __init__(self):
        self.lines = []

    def write(self, data):
        self.lines.append(json.loads(data))


class WebThinkTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.cfg = config.Config(enabled=True, users_file=self.dir / "u.json", socket=self.dir / "s.sock", state_dir=self.dir / "state",
                                 release_link=self.dir / "current", model="claude-haiku-5-5")

    def run_ask(self, answerer, steps=True):
        service = brain.Service(self.cfg, {}, core.Memory(), clock=lambda: NOW, answerer=answerer,
                                web_users={LOGIN: config.User("", LOGIN, "admin")})
        writer = Writer()

        async def asked():
            body = await service.web.ask(web.Ask(REF, LOGIN, "khách A nợ bao nhiêu", steps), writer)
            return json.loads(body), list(writer.lines)   # chụp ngay lúc có câu trả lời: mọi dòng phải đã ghi trước đó

        return asyncio.run(asked())

    def test_masked_thinking_lines_go_out_in_order_among_steps_before_the_answer(self):
        class Thinker:
            def answer(self, user, question, history=(), *, progress=None, think=None, **kwargs):
                think("Tìm sổ khách nợ 350.000.000 đ.")
                progress("tim_khach")
                think("   ")
                think("Có sổ 7, xem tiếp.")
                progress("no_khach")
                progress(nghi.TOOL)   # tên dành riêng cho phần nghĩ: không thành bước
                return answered()

        out, lines = self.run_ask(Thinker())
        self.assertEqual(out["outcome"], "answered")
        self.assertEqual(lines, [{"v": 1, "type": "web_step", "ref": REF, "tool": "nghi", "chu": f"Tìm sổ khách nợ {M} đ."},
                                 {"v": 1, "type": "web_step", "ref": REF, "tool": "tim_khach"},
                                 {"v": 1, "type": "web_step", "ref": REF, "tool": "nghi", "chu": "Có sổ 7, xem tiếp."},
                                 {"v": 1, "type": "web_step", "ref": REF, "tool": "no_khach"}])
        self.assertEqual(self.run_ask(FakeAnswerer(answered(), thoughts=["nghĩ"]), steps=False)[1], [])   # API không xin bước

    def test_thinking_has_its_own_caps(self):
        class Wordy:
            def answer(self, user, question, history=(), *, progress=None, think=None, **kwargs):
                for index in range(web.MAX_THINKS + 5):
                    think(f"Đoạn {index}. " + "chữ " * 20)
                think("chữ " * 400)
                return answered()

        _, lines = self.run_ask(Wordy())
        self.assertEqual(len(lines), web.MAX_THINKS)
        self.assertTrue(sum(len(line["chu"]) for line in lines) <= web.MAX_THINK_CHARS)
        _, lines = self.run_ask(type("Long", (), {"answer": lambda self, *a, think=None, **k: [think("chữ " * 400) for _ in range(9)]
                                                  and answered()})())
        self.assertEqual(len(lines), web.MAX_THINK_CHARS // nghi.MAX_CHARS)   # mỗi đoạn cắt còn 1000 chữ, cả câu 6000


class ThinkingBrain(FakeBrain):
    """Bộ não giả báo đoạn nghĩ như unix_transport: on_step("nghi", chu); `emitted` bật khi đã báo hết."""

    def __init__(self, events, **kwargs):
        super().__init__(**kwargs)
        self.events = events
        self.emitted = threading.Event()

    def __call__(self, payload, timeout, on_step=None):
        if payload["type"] == "web_ask":
            for event in self.events:
                on_step(*event)
            self.emitted.set()
        return super().__call__(payload, timeout, on_step)


class ApiTests(unittest.TestCase):
    def test_thinking_is_kept_with_its_place_and_comes_back_early(self):
        brain_ = ThinkingBrain([("nghi", "Tìm sổ."), ("tim_khach",), ("nghi", "  Xem nợ.  "), ("nghi", "")])
        brain_.gate.clear()
        hoi = v7_hoi.Hoi(brain_)
        ma = ask(hoi)
        self.assertTrue(brain_.emitted.wait(5))   # luồng của bộ não đã báo hết, không thì câu hỏi đầu có thể về khi mới có đoạn đầu
        body = hoi.answer(f"ma={ma}&buoc=1&nghi=0", LOGIN)[1]   # có đoạn nghĩ mới hơn 0: trả ngay
        self.assertEqual(body, {"xong": False, "buoc": ["tim_khach"], "nghi": [{"sau": 0, "chu": "Tìm sổ."}, {"sau": 1, "chu": "Xem nợ."}]})
        with patch.object(v7_hoi, "WAIT_SECONDS", 0.05):
            self.assertEqual(hoi.answer(f"ma={ma}&buoc=1&nghi=2", LOGIN)[1]["nghi"][1], {"sau": 1, "chu": "Xem nợ."})
            self.assertEqual(hoi.answer(f"ma={ma}&buoc=1", LOGIN), (200, {"xong": False, "buoc": ["tim_khach"]}))   # trang cũ
            self.assertEqual(hoi.answer(f"ma={ma}", LOGIN), (200, {"xong": False}))
        brain_.gate.set()
        body = hoi.answer(f"ma={ma}&buoc=1&nghi=2", LOGIN)[1]
        self.assertEqual((body["xong"], body["buoc"], len(body["nghi"])), (True, ["tim_khach"], 2))
        for query in (f"ma={ma}&nghi=x", f"ma={ma}&nghi=100", f"ma={ma}&nghi=1&nghi=2", f"ma={ma}&buoc=1&nghi=1&x=1"):
            with self.subTest(query=query), self.assertRaises(api.ApiError) as caught:
                hoi.answer(query, LOGIN)
            self.assertEqual(caught.exception.status, 400)

    def test_old_page_is_not_woken_by_thinking_and_caps_hold(self):
        job = v7_hoi.Job("0" * 16, LOGIN, 0.0)
        job.step(v7_hoi.THINK, "Nghĩ.")
        job.wait(None, 0.05)   # trang không gửi `nghi`: đoạn nghĩ không đánh thức (không thì trang cũ hỏi lại liên tục)
        self.assertEqual(job.waiting(None), {"xong": False})
        for _ in range(v7_hoi.MAX_THINKS + 3):
            job.step(v7_hoi.THINK, "x" * 2000)
        self.assertTrue(all(len(held["chu"]) <= v7_hoi.MAX_THINK_CHARS for held in job.thinks))
        self.assertTrue(sum(len(held["chu"]) for held in job.thinks) <= v7_hoi.MAX_THINK_TOTAL)
        job.step(v7_hoi.THINK, None)
        job.step(v7_hoi.THINK)
        self.assertEqual(job.steps, [])


if __name__ == "__main__":
    unittest.main()
