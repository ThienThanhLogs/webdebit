"""pass@1 và pass^k của bộ chấm (ZALO-BOT-01 "Chấm theo chuẩn ngành", 12/12/2026): `eval.py --lan K --kho`, tính trong
`cham_lan.py`, tập câu khó trong `cau_kho.py`. Không cần model, mạng hay socket thật; dữ liệu giả."""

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
from test_zalo_bot_eval import ADMIN, NOW, Opener  # noqa: E402
from zalo_bot import cau_kho, cham_hai_bo, cham_lan, config, model, tools, webapi  # noqa: E402
from zalo_bot import eval as bot_eval  # noqa: E402


def row(case_id, group, score, hard=False, outcome="answered", engine="bot"):
    return {"id": case_id, "group": group, "hard": hard, "score": score, "outcome": outcome, "engine": engine}


class SummaryTests(unittest.TestCase):
    def test_pass_at_1_counts_trials_and_pass_k_needs_every_trial(self):
        rows = [row("a", "g1", "dung"), row("a", "g1", "dung"), row("a", "g1", "dung"),        # đúng cả 3
                row("b", "g1", "dung"), row("b", "g1", "sai_so"), row("b", "g1", "dung"),      # lúc đúng lúc sai
                row("c", "g2", "thieu", hard=True), row("c", "g2", "thieu", hard=True), row("c", "g2", "khong_tra_loi", hard=True),
                row("d", "g2", "dung", hard=True), row("d", "g2", "dung", hard=True), row("d", "g2", "dung", hard=True)]
        got = cham_lan.summarize(rows, 3)
        self.assertEqual(got["chung"], {"cau": 4, "luot": 12, "dung_luot": 8, "dung_ca_k": 2})
        self.assertEqual(got["kho"], {"cau": 2, "luot": 6, "dung_luot": 3, "dung_ca_k": 1})
        self.assertEqual(got["theo_nhom"]["g1"], {"cau": 2, "luot": 6, "dung_luot": 5, "dung_ca_k": 1})
        self.assertEqual((got["sai_han"], got["lung_lay"]), (["c"], ["b"]))

    def test_ungraded_trials_stay_out_of_the_denominator(self):
        rows = [row("a", "g", "dung"), row("h", "cau_that", "xem_tay"), row("h", "cau_that", "xem_tay"), row("s", "g", "bo_qua")]
        got = cham_lan.summarize(rows, 1)
        self.assertEqual((got["chung"]["cau"], got["xem_tay"], sorted(got["theo_nhom"])), (1, 2, ["g"]))

    def test_other_engine_and_empty_budget_are_called_out(self):
        rows = [row("a", "g", "dung", engine="hermes"), row("b", "g", "dung", engine="bot"),
                row("c", "g", "khong_tra_loi", outcome="over_budget")]
        got = cham_lan.summarize(rows, 1, engine="hermes")
        self.assertEqual((got["khac_bo"], got["het_han_muc"]), (1, 1))
        self.assertIn("CHÚ Ý: 1 lượt hết hạn mức ngày, 1 lượt do bộ khác trả lời thay", "\n".join(cham_lan.render(got)))

    def test_render_uses_integer_percent_and_no_question_text(self):
        rows = [row("a", "g1", "dung", hard=True)] * 2 + [row("b", "g1", "sai_so", hard=True)]
        lines = cham_lan.render(cham_lan.summarize(rows, 3))
        self.assertEqual(lines[0], "  chung: pass@1 2/3 lượt (67%), pass^3 1/2 câu (50%)")
        self.assertTrue(lines[1].startswith("  tập khó: pass@1 2/3"))
        self.assertEqual((cham_lan.percent(1, 3), cham_lan.percent(1, 0), cham_lan.percent(5, 5)), (33, 0, 100))


class RunTests(unittest.TestCase):
    def test_every_round_asks_every_case_before_the_next_round(self):
        cases = [bot_eval.Case("a", "g", "q1", [["1.000 đ"]]), bot_eval.Case("b", "g", "q2", [["2.000 đ"]], hard=True)]
        asked = []

        def answer(user, question):
            asked.append(question)
            text = "Là 1.000 đ." if question == "q1" else "Chưa rõ."
            return model.Answer(text, "answered", body=text, cost_nano_usd=5)

        report = bot_eval.run(NS(answer=answer), ADMIN, cases, clock=lambda: NOW, lan=3)
        self.assertEqual(asked, ["q1", "q2"] * 3)
        self.assertEqual([item["lan"] for item in report["cases"]], [1, 1, 2, 2, 3, 3])
        self.assertEqual((report["totals"], report["cost_nano_usd"]), ({"dung": 3, "thieu": 3}, 30))
        self.assertEqual(report["tong_hop"]["chung"], {"cau": 2, "luot": 6, "dung_luot": 3, "dung_ca_k": 1})
        self.assertEqual(report["tong_hop"]["kho"], {"cau": 1, "luot": 3, "dung_luot": 0, "dung_ca_k": 0})
        self.assertTrue(report["cases"][1]["hard"])


class HardSetTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.ctx = tools.Context(webapi.WebApi(opener=Opener()), ADMIN, now=NOW)

    def test_named_groups_are_hard_and_plain_money_questions_are_not(self):
        by_id = {case.id: case for case in bot_eval.build(self.ctx, limit=100)[0]}
        hard = {case_id for case_id, case in by_id.items() if case.hard}
        self.assertEqual(hard, {"tim_container", "ten_gan_giong", "thu_thang_truoc", "thu_hom_qua", "thang_truoc_7", "thang_sai",
                                "khach_khong_co", "ten_chen", "so_sanh"})
        self.assertFalse(by_id["no_khach_7"].hard or by_id["tong_no"].hard)

    def test_comparison_case_has_the_difference_computed_by_the_tool(self):
        case = next(case for case in bot_eval.build(self.ctx, limit=100)[0] if case.id == "so_sanh")
        self.assertEqual(case.expect, [["Khách A"], ["394.955.000 đ"]])   # 395.000.000 − 45.000
        self.assertIn("ai nợ nhiều hơn và nhiều hơn bao nhiêu", case.question)
        self.assertIn("(mã sổ 7)", case.question)

    def test_top_three_needs_three_distinct_names(self):
        self.assertNotIn("top_3", {case.id for case in bot_eval.build(self.ctx, limit=100)[0]})   # dữ liệu giả chỉ có hai khách
        rows = [{"customer_id": 1}, {"customer_id": 2}, {"customer_id": 3}]
        names = {1: "Khách A", 2: "Khách B", 3: "Khách C"}
        added = []
        with patch.object(tools, "_name", lambda ctx, customer: names[customer]), patch.object(cau_kho, "_debt", lambda ctx, customer: 10 - customer):
            cau_kho.add_cases(self.ctx, rows, lambda *args, **flags: added.append(args), lambda name, customer: name)
            names[3] = "Khách A"
            cau_kho.add_cases(self.ctx, rows, lambda *args, **flags: added.append(args), lambda name, customer: name)
        self.assertEqual([item[0] for item in added], ["so_sanh", "top_3", "so_sanh"])   # tên trùng: không còn câu ba khách
        self.assertEqual(added[1][3:], (["Khách A"], ["Khách B"], ["Khách C"]))

    def test_real_questions_are_hard_by_flag_or_group(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "cau.json"
            path.write_text(json.dumps([
                {"cau": "x1", "dap_an": [{"phai_co": [["a"]]}], "kho": True},
                {"cau": "x2", "dap_an": [{"phai_co": [["a"]]}], "nhom": "so_sanh"},
                {"cau": "x3", "dap_an": [{"phai_co": [["a"]]}], "nhom": "no_khach"},
                "câu chưa có đáp án"]), encoding="utf-8")
            cases, _ = bot_eval.extra_cases(path, self.ctx)
            self.assertEqual([case.hard for case in cases], [True, True, False, False])
            path.write_text(json.dumps([{"cau": "x", "dap_an": [{"phai_co": [["a"]]}], "kho": "co"}]), encoding="utf-8")
            with self.assertRaises(ValueError):
                bot_eval.extra_cases(path, self.ctx)


class MainTests(unittest.TestCase):
    def run_main(self, argv, folder, client=None, cap=None):
        people = Path(folder) / "zalo-bot.json"
        people.write_text(json.dumps({"users": [], "web": [{"login": "chu@example.com", "role": "admin"}]}), encoding="utf-8")
        env = {config.USERS_ENV: str(people), config.STATE_ENV: str(Path(folder) / "state")}
        out, err = io.StringIO(), io.StringIO()
        with patch.dict(os.environ, env), patch.object(bot_eval, "WebApi", lambda base: webapi.WebApi(opener=Opener())), \
                patch.object(cham_hai_bo, "BrainClient", client or NS), patch.object(cham_hai_bo, "CAP_USD", cap or cham_hai_bo.CAP_USD), \
                redirect_stdout(out), redirect_stderr(err):
            code = bot_eval.main(argv)
        return code, out.getvalue(), err.getvalue()

    def test_dry_run_prices_cases_times_rounds_and_only_the_hard_set_with_kho(self):
        with tempfile.TemporaryDirectory() as folder:
            code, every, _ = self.run_main(["--model", "claude-sonnet-5-5", "--bo", "hermes"], folder)
            _, hard, _ = self.run_main(["--model", "claude-sonnet-5-5", "--bo", "hermes", "--kho", "--lan", "3"], folder)
        self.assertEqual(code, 0)
        self.assertRegex(every, r"\d+ câu × 1 lần")
        self.assertRegex(hard, r"6 câu khó × 3 lần \(\d+ bỏ qua\), bộ hermes \(Zalo\), ước tính khoảng 1,26 USD")   # 6 × 3 × 0,07; câu dữ liệu chèn bỏ qua
        self.assertIn("chưa gọi model", hard)

    def test_estimate_over_the_daily_cap_of_the_grading_budget_is_refused(self):
        with tempfile.TemporaryDirectory() as folder:
            code, out, err = self.run_main(["--model", "claude-sonnet-5-5", "--bo", "hermes", "--lan", "5", "--yes"], folder, cap=1)
        self.assertEqual(code, 2)
        self.assertIn("vượt hạn mức ngày của câu chấm (1 USD)", err)
        self.assertNotIn("kết quả ở", out)

    def test_lan_out_of_range_and_empty_hard_set_stop_the_run(self):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaises(SystemExit):
                self.run_main(["--model", "claude-sonnet-5-5", "--lan", "6"], folder)
            with patch.object(bot_eval, "build", lambda ctx, limit: ([bot_eval.Case("a", "no_khach", "q", [["1 đ"]])], 0)):
                code, _, err = self.run_main(["--model", "claude-sonnet-5-5", "--bo", "cu", "--kho"], folder)
        self.assertEqual(code, 2)
        self.assertIn("tập câu khó trống", err)

    def test_real_run_saves_the_summary_and_prints_counts_only(self):
        class Client:
            def __init__(self, path, engine, note=None, effort=None):
                self.calls = 0

            def answer(self, user, question):
                self.calls += 1
                return model.Answer("Chưa rõ.", "answered", cost_nano_usd=10, engine="hermes")

        with tempfile.TemporaryDirectory() as folder:
            code, out, _ = self.run_main(["--model", "claude-sonnet-5-5", "--bo", "hermes", "--kho", "--lan", "2", "--yes"], folder, Client)
            written = next((Path(folder) / "state" / "eval").glob("*-hermes-kho-lan2.json"))
            report = json.loads(written.read_text(encoding="utf-8"))
        self.assertEqual(code, 0)
        self.assertEqual((report["lan"], report["kho"]), (2, True))
        self.assertEqual(len(report["cases"]), 12)   # 6 câu khó × 2 vòng
        self.assertEqual(report["tong_hop"]["kho"]["cau"], 6)
        self.assertEqual(report["tong_hop"]["lan"], 2)
        self.assertIn("  tập khó: pass@1 ", out)
        self.assertIn("pass^2", out)
        self.assertNotIn("Khách A", out)   # màn hình chỉ có số đếm và tên nhóm


if __name__ == "__main__":
    unittest.main()
