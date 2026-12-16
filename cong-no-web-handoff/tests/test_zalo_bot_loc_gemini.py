"""Bộ lọc tin nhóm bằng Gemini Decision 2 (ZALO-BOT-01, 16/12/2026): gọi đúng địa chỉ, khóa chỉ ở header; nhãn và lý do khớp nhau; Gemini
lỗi kiểu nào cũng về Haiku; hết hạn mức thì không gọi; bộ so hai model đếm đúng. Không gọi Google, không cần khóa thật."""

import contextlib
import http.server
import io
import json
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import brain, budget, config, loc_gemini, loc_nhom, so_loc  # noqa: E402

NOW = 1_797_400_000.0
KEY = "khoa-gia-cho-test-0123456789"
TEXT = "khách A còn nợ bao nhiêu"


def reply(related=0.97, tokens=900, **reasons):
    shares = dict.fromkeys(loc_nhom.REASONS, 0.0) | (reasons or {"hoi_bot": 1.0})
    return {"answers": {"lien_quan": {"type": "noul", "noul": related, "confidence": max(related, 1 - related)},
                        "ly_do": {"type": "choice", "choice": max(shares, key=shares.get), "probabilities": shares, "confidence": 0.9}},
            "usage": {"total_input_tokens": tokens, "total_output_tokens": 0}}


class Handler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        self.server.seen.append((self.path, dict(self.headers), body))
        status, headers, data, wait = self.server.answer
        time.sleep(0 if self.server.drip else wait)
        with contextlib.suppress(OSError):   # bên gọi đã bỏ đi vì quá giờ
            self.send_response(status)
            for name, value in headers.items():
                self.send_header(name, value)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            for at in range(0, len(data), 1 if self.server.drip else len(data)):
                self.wfile.write(data[at:at + 1] if self.server.drip else data)
                time.sleep(wait if self.server.drip else 0)

    do_GET = do_POST

    def log_message(self, *args):
        pass


class PostTests(unittest.TestCase):
    def setUp(self):
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.seen, self.server.drip = [], False
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.base = f"http://127.0.0.1:{self.server.server_port}"
        patcher = patch.object(loc_gemini, "URL", self.base + "/v1beta/decisions")
        patcher.start()
        self.addCleanup(patcher.stop)

    def send(self, status=200, headers=None, data=b"{}", wait=0.0):
        self.server.answer = (status, headers or {}, data, wait)
        return loc_gemini.post(KEY, {"input": TEXT})

    def test_the_key_travels_in_a_header_and_vietnamese_text_arrives_whole(self):
        self.assertEqual(self.send(data=json.dumps(reply()).encode()), reply())
        path, headers, body = self.server.seen[0]
        self.assertEqual(path, "/v1beta/decisions")
        self.assertEqual({name.lower(): value for name, value in headers.items()}["x-goog-api-key"], KEY)
        self.assertEqual(json.loads(body), {"input": TEXT})

    def test_every_failure_is_a_short_code_without_key_or_text(self):
        for kwargs, code in (({"status": 400}, "http_400"), ({"status": 403}, "http_403"), ({"status": 429}, "http_429"),
                             ({"status": 302, "headers": {"Location": self.base + "/noi-khac"}}, "http_302"),
                             ({"data": b"<html>"}, "sai_khuon")):
            with self.subTest(code=code), self.assertRaises(loc_gemini.AskError) as caught:
                self.send(**kwargs)
            self.assertEqual(str(caught.exception), code)
        self.assertEqual({path for path, _, _ in self.server.seen}, {"/v1beta/decisions"})   # không đi theo chuyển hướng
        with patch.object(loc_gemini, "TIMEOUT_SECONDS", 0.2), self.assertRaises(loc_gemini.AskError) as caught:
            self.send(wait=0.8)
        self.assertEqual(str(caught.exception), "qua_gio")

    def test_a_dripping_reply_is_late_and_half_an_emoji_is_a_code_not_a_crash(self):
        # 16/12/2026: `timeout` của socket tính từng lần đọc, trả lời nhỏ giọt giữ người hỏi hàng chục giây; nửa emoji làm vỡ lúc mã hóa.
        self.server.drip = True
        started = time.monotonic()
        with patch.object(loc_gemini, "TIMEOUT_SECONDS", 0.3), self.assertRaises(loc_gemini.AskError) as caught:
            self.send(data=b" " * 200 + json.dumps(reply()).encode(), wait=0.05)
        self.assertEqual(str(caught.exception), "qua_gio")
        self.assertLess(time.monotonic() - started, 3)
        with self.assertRaises(loc_gemini.AskError) as caught:
            loc_gemini.post(KEY, {"input": "nợ " + chr(0xD83D)})
        self.assertEqual(str(caught.exception), "sai_khuon")

    def test_an_unreachable_server_is_a_network_code(self):
        with patch.object(loc_gemini, "URL", "http://127.0.0.1:9/"), patch.object(loc_gemini, "TIMEOUT_SECONDS", 5), \
                self.assertRaises(loc_gemini.AskError) as caught:
            loc_gemini.post(KEY, {})
        self.assertIn(str(caught.exception), ("mang", "qua_gio"))


class FilterTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.budget = budget.Budget(Path(folder.name) / "budget.json", 1)
        self.sent = []

    def judge(self, answer, fallback=None, context=(), **kw):
        def send(key, body):
            self.sent.append((key, body))
            if isinstance(answer, Exception):
                raise answer
            return answer
        return loc_gemini.LocGemini(KEY, self.budget, fallback, clock=lambda: NOW, send=send)(TEXT, list(context), **kw)

    def test_google_gets_the_same_input_as_haiku_and_the_cost_counts(self):
        context = [("Bot", "B" * 400), ("Người khác", "chào")]
        verdict = self.judge(reply(0.9712), context=context, owner_named=True, followed=True)
        self.assertEqual(verdict, loc_nhom.Verdict(True, "hoi_bot", 90_000, "gemini-decision-2", 0.971))   # 900 token × 100 nano-USD
        self.assertEqual(self.budget.today(NOW)[0], 90_000)
        key, body = self.sent[0]
        self.assertEqual((key, body["model"]), (KEY, "gemini-decision-2"))
        self.assertEqual(body["input"], loc_nhom.prompt(TEXT, context, True, True))
        self.assertNotIn(KEY, json.dumps(body))

    def test_label_and_reason_always_agree_and_a_bot_needs_strong_evidence(self):
        cases = [
            (reply(0.5, chuyen_phiem=0.6, hoi_ve_bot=0.3, hoi_bot=0.1), True, "hoi_ve_bot"),
            (reply(0.49, hoi_bot=0.9, tra_loi_nguoi_khac=0.1), False, "tra_loi_nguoi_khac"),
            (reply(0.02, bot_khac=0.8, chuyen_phiem=0.2), False, "bot_khac"),
            (reply(0.02, bot_khac=0.79, chuyen_phiem=0.21), False, "khac"),   # chưa đủ chắc: không bỏ tin của người ta 24 giờ
            (reply(0.9, bot_khac=0.95, hoi_bot=0.05), True, "hoi_bot"),
        ]
        for answer, related, reason in cases:
            with self.subTest(reason=reason, related=related):
                verdict = self.judge(answer)
                self.assertEqual((verdict.related, verdict.reason), (related, reason))

    def test_any_failure_asks_haiku_with_the_same_message(self):
        no_usage, no_reason, text_share, too_big, true_share = reply(), reply(), reply(), reply(1.2), reply()
        del no_usage["usage"]
        del no_reason["answers"]["ly_do"]["probabilities"]["khac"]
        text_share["answers"]["lien_quan"]["noul"] = "0.9"
        true_share["answers"]["lien_quan"]["noul"] = True
        broken = [(loc_gemini.AskError("http_429"), "http_429"), (loc_gemini.AskError("qua_gio"), "qua_gio")]
        broken += [(item, "sai_khuon") for item in (no_usage, no_reason, text_share, too_big, true_share, [], None, {"answers": None}, reply(tokens=0))]
        for answer, code in broken:
            with self.subTest(code=code, answer=str(answer)[:40]):
                asked = []

                def haiku(*args, asked=asked):
                    asked.append(args)
                    return loc_nhom.Verdict(True, "hoi_bot", 1000)

                verdict = self.judge(answer, haiku, context=[("Bot", "x")], followed=True)
                self.assertEqual(asked, [(TEXT, [("Bot", "x")], False, True)])
                self.assertEqual(verdict, loc_nhom.Verdict(True, "hoi_bot", 1000, "claude-haiku-5-5", None, code))
        self.assertEqual(self.budget.today(NOW)[0], 0)

    def test_without_haiku_a_failure_is_silence_and_a_spent_budget_calls_nobody(self):
        self.assertEqual(self.judge(loc_gemini.AskError("qua_gio")).reason, "qua_gio")
        failed = self.judge(loc_gemini.AskError("http_403"))
        self.assertEqual((failed.related, failed.reason, failed.gemini_error), (False, "loi", "http_403"))
        self.assertNotIn(failed.reason, loc_nhom.REASONS)   # nhật ký ghi loc_loi, không ghi bo_qua
        self.sent.clear()
        self.budget.add("claude-opus-5-5", {"output_tokens": 50_000}, NOW)   # đúng 1 USD
        closed = self.judge(reply(), lambda *a: self.fail("hết hạn mức thì Haiku cũng không được gọi"))
        self.assertEqual((closed.related, closed.reason, self.sent), (False, "het_han_muc", []))

    def test_both_models_get_the_same_rules(self):
        criteria = loc_gemini.QUESTIONS["lien_quan"]["criteria"]
        for rule in (loc_nhom.SCENE, loc_nhom.RELATED_RULE, loc_nhom.OTHER_RULE):
            self.assertIn(rule, loc_nhom.SYSTEM)
        self.assertEqual((criteria["true_description"], criteria["false_description"]), (loc_nhom.RELATED_RULE, loc_nhom.OTHER_RULE))
        self.assertTrue(loc_gemini.QUESTIONS["lien_quan"]["instructions"].startswith(loc_nhom.SCENE))

    def test_questions_follow_the_api_rules(self):
        self.assertEqual(set(loc_gemini.QUESTIONS["ly_do"]["criteria"]), set(loc_nhom.REASONS))
        self.assertEqual(set(loc_gemini.RELATED_REASONS) | set(loc_gemini.OTHER_REASONS), set(loc_nhom.REASONS))
        self.assertEqual(set(loc_gemini.QUESTIONS["lien_quan"]["criteria"]), {"true_description", "false_description"})
        for key in (*loc_gemini.QUESTIONS, *loc_gemini.QUESTIONS["ly_do"]["criteria"]):
            self.assertRegex(key, r"^[A-Za-z0-9_-]{1,64}$")


class WiringTests(unittest.TestCase):
    def test_the_key_switches_the_filter_and_never_shows(self):
        client, money = object(), object()
        plain, keyed = config.from_env({}), config.from_env({"GEMINI_API_KEY": KEY})
        self.assertIsInstance(loc_gemini.make(plain.gemini_key, client, money), loc_nhom.LocNhom)
        chosen = loc_gemini.make(keyed.gemini_key, client, money)
        self.assertIsInstance(chosen, loc_gemini.LocGemini)
        self.assertIsInstance(chosen.fallback, loc_nhom.LocNhom)
        self.assertIs(chosen.budget, chosen.fallback.budget)
        self.assertNotIn(KEY, repr(keyed) + repr(chosen) + repr(vars(keyed).keys()))
        for bad in ("ngan", KEY + " ", KEY + "\r", "khóa-có-dấu-0123456789"):
            with self.subTest(bad=bad), self.assertRaises(config.ConfigError) as caught:
                config.from_env({"GEMINI_API_KEY": bad})
            self.assertEqual(str(caught.exception), "gemini_key")

    def test_check_says_which_filter_runs_without_the_key(self):
        with tempfile.TemporaryDirectory() as folder:
            env = {"WEBDEBIT_ZALO_BOT_USERS": str(Path(folder) / "khong-co.json"), "WEBDEBIT_ZALO_BOT_MODEL": "claude-sonnet-5-5"}
            for extra, said in (({}, "lọc tin nhóm: Haiku"), ({"GEMINI_API_KEY": KEY}, "lọc tin nhóm: gemini-decision-2, dự phòng Haiku")):
                out = io.StringIO()
                with patch.dict("os.environ", {**env, **extra}, clear=True), contextlib.redirect_stdout(out):
                    self.assertEqual(brain.main(["--check"]), 0)
                self.assertTrue(out.getvalue().strip().endswith(said), out.getvalue())
                self.assertNotIn(KEY, out.getvalue())


class CompareTests(unittest.TestCase):
    def test_summary_counts_each_kind_of_mistake(self):
        cases = (so_loc.Case("hỏi nợ", True), so_loc.Case("ăn cơm chưa", False), so_loc.Case("🔁 tự báo", False, robot=True), so_loc.Case("lỗi", True))
        answers = iter([loc_nhom.Verdict(False, "bot_khac", 10, "gemini-decision-2", 0.35), loc_nhom.Verdict(True, "hoi_bot", 10, "gemini-decision-2", 0.65),
                        loc_nhom.Verdict(False, "bot_khac", 10, "gemini-decision-2", 0.01), loc_nhom.Verdict(False, "loi", gemini_error="http_403")])
        ticks = iter(range(8))
        rows = so_loc.run(lambda *a: next(answers), cases, clock=lambda: next(ticks) / 10)
        lines = so_loc.summary("thu", rows)
        self.assertTrue(lines[0].startswith("thu: đúng 1/4 lượt, 2/4 tin đúng mọi lần; bỏ sót 1; chen nhầm 1; nhận nhầm người là bot 1; lỗi 1; trung vị 100 ms"), lines[0])
        self.assertEqual(lines[1:], ["  bỏ sót 1 lần: hỏi nợ → bot_khac (xác suất 0.35)", "  chen nhầm 1 lần: ăn cơm chưa → hoi_bot (xác suất 0.65)",
                                     "  nhầm là bot 1 lần: hỏi nợ → bot_khac (xác suất 0.35)", "  mã lỗi: http_403"])
        self.assertIn("0.3: 0+1; 0.4: 1+1; 0.5: 1+1; 0.6: 1+1; 0.7: 1+0", so_loc.thresholds(rows))

    def test_a_message_wrong_every_time_is_one_message_not_three(self):
        cases = (so_loc.Case("nợ delta", True, kind="hỏi gọn"), so_loc.Case("ok", False, kind="đáp lại"))
        rows = so_loc.run(lambda text, *_: loc_nhom.Verdict(False, "khac", share=0.4), cases * 3, at_once=4)
        self.assertEqual([row.case for row in rows], list(cases * 3))   # chạy song song vẫn đúng thứ tự
        lines = so_loc.summary("thu", rows)
        self.assertTrue(lines[0].startswith("thu: đúng 3/6 lượt, 1/2 tin đúng mọi lần; bỏ sót 3;"), lines[0])
        self.assertEqual(lines[1:], ["  bỏ sót 3 lần: nợ delta → khac (xác suất 0.40)"])
        self.assertEqual(so_loc.by_kind(rows), "  sai theo loại: hỏi gọn 1/1")
        self.assertEqual(so_loc.leaning("thu", rows)[1], "  hỏi gọn: nợ delta → trả lời 0/3 (xác suất 0.40)")

    def test_the_sample_is_balanced_and_nothing_is_called_without_yes(self):
        for name, cases in so_loc.GROUPS.values():
            if name == "tin mập mờ":
                continue   # không có đúng sai
            with self.subTest(name):
                asks = sum(case.related for case in cases)
                self.assertGreaterEqual(min(asks, len(cases) - asks), 25)
                self.assertFalse(any(case.related for case in cases if case.robot))
        texts = [(case.text, case.context) for _, cases in so_loc.GROUPS.values() for case in cases]
        self.assertEqual(len(set(texts)), len(texts))   # bộ kiểm không chép tin của bộ đã dùng để sửa
        with patch.dict("os.environ", {}, clear=True), patch.object(loc_gemini, "post", side_effect=AssertionError), \
                contextlib.redirect_stdout(io.StringIO()) as out, contextlib.redirect_stderr(io.StringIO()) as err:
            self.assertEqual(so_loc.main([]), 0)
            self.assertEqual(so_loc.main(["--yes"]), 2)   # thiếu khóa: dừng, không gọi
        self.assertIn("chưa gọi model", out.getvalue())
        self.assertIn("cần cả GEMINI_API_KEY", err.getvalue())


if __name__ == "__main__":
    unittest.main()
