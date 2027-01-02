"""pass@1 và pass^k của bộ chấm (ZALO-BOT-01 "Chấm theo chuẩn ngành", 12/12/2026): `eval.py --lan K --kho`, tính trong
`cham_lan.py`, tập câu khó trong `cau_kho.py`. Không cần model, mạng hay socket thật; dữ liệu giả."""

import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime
from functools import partial
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_zalo_bot_eval import ADMIN, NOW, Opener  # noqa: E402
from zalo_bot import (  # noqa: E402
    cau_de,
    cau_kho,
    cham_hai_bo,
    cham_lan,
    config,
    model,
    tools,
    webapi,
)
from zalo_bot import eval as bot_eval  # noqa: E402

# Các kỳ vọng CLI có câu "tháng trước" đọc dữ liệu tháng 11/2026 của Opener.
MAIN_NOW = datetime(2026, 12, 12, 15, 0, tzinfo=ZoneInfo("Asia/Ho_Chi_Minh")).timestamp()


def row(case_id, group, score, hard=False, outcome="answered", engine="bot", latency_ms=None, cost=None):
    extra = {"latency_ms": latency_ms} if latency_ms is not None else {}
    return {"id": case_id, "group": group, "hard": hard, "score": score, "outcome": outcome, "engine": engine,
            **extra, **({"cost_nano_usd": cost} if cost is not None else {})}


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


    def test_median_seconds_and_cost_per_trial_for_the_cheaper_model_comparison(self):
        """12/12/2026: đo Haiku 5.5 cho câu dễ cần tốc độ và tiền một lượt cạnh pass@1, pass^k."""
        rows = [row("a", "g", "dung", latency_ms=3000, cost=1_000_000), row("b", "g", "dung", latency_ms=1000, cost=2_000_000),
                row("c", "g", "dung", latency_ms=2000, cost=3_000_000),
                row("d", "g", "khong_tra_loi", outcome="over_budget", latency_ms=90_000, cost=0)]   # lượt hết hạn mức không tính vào tốc độ
        got = cham_lan.summarize(rows, 1)
        self.assertEqual((got["trung_vi_ms"], got["nano_moi_luot"]), (2000, 1_500_000))
        self.assertIn("  trung vị 2,0 giây một câu trả lời được; tiền trung bình 0,0015 USD một lượt", cham_lan.render(got))

    def test_pass_is_split_by_the_engine_that_really_answered_each_trial(self):
        """12/12/2026: chấm `--bo hermes`, câu dễ do bộ cũ trả lời; số của Hermes thật phải tách ra, pass^k chỉ tính câu đủ K lượt của bộ đó."""
        hermes = {"engine": "hermes", "latency_ms": 9000, "cost": 70_000_000}
        old = {"engine": "bot", "latency_ms": 2000, "cost": 20_000_000}
        rows = [row("a", "g", "dung", **hermes), row("a", "g", "dung", **hermes),           # cả 2 lượt Hermes, đúng
                row("b", "g", "dung", **hermes), row("b", "g", "dung", **old),              # lẫn hai bộ: không vào pass^2 của bộ nào
                row("c", "g", "dung", **old), row("c", "g", "sai_so", **old)]               # cả 2 lượt bộ cũ, một lượt sai
        got = cham_lan.summarize(rows, 2, engine="hermes")["theo_bo"]
        self.assertEqual((got["hermes"]["luot"], got["hermes"]["dung_luot"], got["hermes"]["cau_du_k"], got["hermes"]["dung_ca_k"]), (3, 3, 1, 1))
        self.assertEqual((got["bot"]["luot"], got["bot"]["dung_luot"], got["bot"]["cau_du_k"], got["bot"]["dung_ca_k"]), (3, 2, 1, 0))
        self.assertEqual((got["hermes"]["trung_vi_ms"], got["hermes"]["nano_moi_luot"], got["bot"]["nano_moi_luot"]), (9000, 70_000_000, 20_000_000))
        lines = cham_lan.render(cham_lan.summarize(rows, 2, engine="hermes"))
        self.assertIn("  bộ hermes trả lời: pass@1 3/3 lượt (100%), pass^2 1/1 câu đủ 2 lượt (100%), trung vị 9,0 giây, 0,0700 USD một lượt", lines)
        self.assertIn("  bộ cũ trả lời: pass@1 2/3 lượt (67%), pass^2 0/1 câu đủ 2 lượt (0%), trung vị 2,0 giây, 0,0200 USD một lượt", lines)

    def test_one_answering_engine_needs_no_split_lines(self):
        lines = cham_lan.render(cham_lan.summarize([row("a", "g", "dung"), row("b", "g", "sai_so")], 1))
        self.assertFalse(any("trả lời:" in line for line in lines))

    def test_speed_and_cost_need_no_timing_in_old_rows_and_empty_runs(self):
        got = cham_lan.summarize([row("a", "g", "dung")], 1)   # file kết quả cũ không có latency_ms, cost_nano_usd
        self.assertEqual((got["trung_vi_ms"], got["nano_moi_luot"]), (0, 0))
        self.assertFalse(any("trung vị" in line for line in cham_lan.render(got)))
        self.assertEqual((cham_lan.median([]), cham_lan.median([4, 1, 3, 2]), cham_lan.median([5])), (0, 2, 5))
        self.assertEqual((cham_lan.tenth(3250, 1000), cham_lan.tenth(950, 1000), cham_lan.usd4(12_345_678), cham_lan.usd4(0)),
                         ("3,3", "1,0", "0,0123", "0,0000"))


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
        added = [item for item in added if item[0] in ("so_sanh", "top_3")]   # câu nợ trễ và phân tích có test riêng
        self.assertEqual([item[0] for item in added], ["so_sanh", "top_3", "so_sanh"])   # tên trùng: không còn câu ba khách
        self.assertEqual(added[1][3:], (["Khách A"], ["Khách B"], ["Khách C"]))

    def test_late_debt_cases_ask_both_comparisons_and_take_the_total_from_the_tool(self):
        """12/12/2026: "nợ trễ trên/từ N tháng" — bộ cũ từng lấy nhầm tổng nợ cả khách; đáp án là `tong_tre_khop_vnd` của công cụ."""
        asked = []

        def run(ctx, name, args):
            asked.append((name, args))
            if name == "tong_quan":
                return {"qua_han_vnd": "7000000"}, None
            return {"tong_tre_khop_vnd": "1500000" if args["so_sanh"] == "gt" else "2500000", "tong_no_khop_vnd": "9999999",
                    "so_khach_khop": 4}, None

        added = []
        with patch.object(cau_kho.tools, "run", run):
            cau_kho.add_cases(self.ctx, [], lambda *args, **flags: added.append(args), lambda name, customer: name)
        self.assertEqual(asked, [("danh_sach_khach", {"tre_thang": 3, "so_sanh": "gt", "toi_da": 1}),
                                 ("danh_sach_khach", {"tre_thang": 3, "so_sanh": "gte", "toi_da": 1}), ("tong_quan", {}),
                                 ("danh_sach_khach", {"tre_thang": 3, "so_sanh": "gte", "toi_da": 1})])
        self.assertEqual([(item[0], item[1], item[3]) for item in added],
                         [("no_tre_gt", "no_tre", ["1.500.000 đ"]), ("no_tre_gte", "no_tre", ["2.500.000 đ"]),
                          ("tong_qua_han", "phan_tich", ["7.000.000 đ"]), ("so_khach_tre", "phan_tich", ["4 khách"])])
        self.assertIn("trên 3 tháng", added[0][2])
        self.assertIn("từ 3 tháng trở lên", added[1][2])
        self.assertTrue({"no_tre", "phan_tich"} <= cau_kho.HARD_GROUPS)
        self.assertFalse(any(cau_de.de(item[2]) for item in added))   # câu phân tích: Hermes thật trả lời, không phải bộ cũ

    def test_late_debt_cases_are_skipped_when_the_tool_cannot_give_a_total_or_it_is_zero(self):
        for result in (({}, "thieu_chi_tiet_thang_no"), ({"tong_tre_khop_vnd": "0"}, None), ({"tong_tre_khop_vnd": "x"}, None)):
            added: list = []
            with self.subTest(result=result), patch.object(cau_kho.tools, "run", lambda ctx, name, args, result=result: result):
                cau_kho.add_cases(self.ctx, [], lambda *args, bucket=added, **flags: bucket.append(args), lambda name, customer: name)
                self.assertEqual([item[3:] for item in added], [(None,)] * 4)   # `add` bỏ qua câu có đáp án None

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
                patch.object(bot_eval.tools, "Context", partial(tools.Context, now=MAIN_NOW)), \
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
        self.assertIn("tập câu khó hay dễ trống", err)

    def test_dry_run_of_the_easy_set_on_a_cheaper_model_prices_by_the_input_price(self):
        """`--de` chỉ chạy câu dễ; `--model-bo` hỏi bộ cũ bằng model khác: ước tính đổi theo giá nhập, in bốn chữ số thập phân."""
        easy = [bot_eval.Case(f"e{n}", "no_khach", f"Khách A (mã sổ {n}) còn nợ bao nhiêu?", [["1 đ"]]) for n in range(3)]
        hard = [bot_eval.Case("h", "no_tre", "Nợ trễ trên 3 tháng của mọi khách tổng cộng là bao nhiêu?", [["1 đ"]], hard=True)]
        with tempfile.TemporaryDirectory() as folder, patch.object(bot_eval, "build", lambda ctx, limit: (easy + hard, 0)):
            code, cheap, _ = self.run_main(["--model", "claude-sonnet-5-5", "--bo", "cu", "--de", "--model-bo", "claude-haiku-5-5", "--lan", "3"], folder)
            _, plain, _ = self.run_main(["--model", "claude-sonnet-5-5", "--bo", "cu", "--de"], folder)
        self.assertEqual(code, 0)
        self.assertIn("3 câu dễ × 3 lần (0 bỏ qua), bộ cu (Zalo, model claude-haiku-5-5), ước tính khoảng 0,0090 USD", cheap)   # 3 × 3 × 20M × 100/2000
        self.assertIn("3 câu dễ × 1 lần (0 bỏ qua), bộ cu (Zalo), ước tính khoảng 0,06 USD", plain)   # model đang chạy: số đo 0,02 mỗi câu
        self.assertEqual(cau_de.de(easy[0].question), True)

    def test_easy_set_options_are_checked_before_anything_is_called(self):
        with tempfile.TemporaryDirectory() as folder:
            for argv, said in ((["--bo", "hermes", "--model-bo", "claude-haiku-5-5"], "--model-bo cần --bo cu"),
                               (["--model-bo", "claude-haiku-5-5"], "--model-bo cần --bo cu"),
                               (["--bo", "cu", "--kho", "--de"], "--kho và --de không đi cùng nhau")):
                with self.subTest(argv=argv):
                    code, out, err = self.run_main(["--model", "claude-sonnet-5-5", *argv, "--yes"], folder)
                    self.assertEqual((code, out), (2, ""))
                    self.assertIn(said, err)

    def test_real_run_of_the_easy_set_sends_the_model_and_reports_speed_and_cost(self):
        asked, built = [], []

        class Client:
            def __init__(self, path, engine, note=None, effort=None, model_name=None):
                built.append((engine, model_name))

            def answer(self, user, question):
                asked.append(question)
                return model.Answer("Còn 1 đ.", "answered", cost_nano_usd=1_000_000, engine="bot")

        easy = [bot_eval.Case("e1", "no_khach", "Khách A (mã sổ 7) còn nợ bao nhiêu?", [["1 đ"]])]
        hard = [bot_eval.Case("h", "no_tre", "Nợ trễ trên 3 tháng của mọi khách tổng cộng là bao nhiêu?", [["1 đ"]], hard=True)]
        with tempfile.TemporaryDirectory() as folder, patch.object(bot_eval, "build", lambda ctx, limit: (easy + hard, 0)):
            code, out, _ = self.run_main(["--model", "claude-sonnet-5-5", "--bo", "cu", "--de", "--model-bo", "claude-haiku-5-5", "--yes"], folder, Client)
            report = json.loads(next((Path(folder) / "state" / "eval").glob("*-cu-claude-haiku-5-5-de.json")).read_text(encoding="utf-8"))
        self.assertEqual((code, built, asked), (0, [("cu", "claude-haiku-5-5")], ["Khách A (mã sổ 7) còn nợ bao nhiêu?"]))
        self.assertEqual((report["de"], report["model_bo"], report["tong_hop"]["nano_moi_luot"]), (True, "claude-haiku-5-5", 1_000_000))
        self.assertIn("chi phí 0,0010 USD", out)
        self.assertIn("tiền trung bình 0,0010 USD một lượt", out)

    def test_real_run_saves_the_summary_and_prints_counts_only(self):
        class Client:
            def __init__(self, path, engine, note=None, effort=None, model_name=None):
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
