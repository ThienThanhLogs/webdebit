"""Kiểm sau deploy (BAN-MOI-01 mục 2, 3; specs/v7-ban-moi.md): v7_kiem_sau_deploy.run với đọc giả.

Thứ tự bước, chọn sổ mẫu, từng bất biến và mã của nó, lỗi một bước không chặn bước sau, trả lời không mang dữ liệu sổ.
"""

import copy
import io
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_kiem_sau_deploy as kiem  # noqa: E402
import v7_ledger_api as api  # noqa: E402

# Sổ 7 đang dùng nhưng hết nợ, sổ 9 còn nợ, sổ 11 chưa có số dư đầu. Số tiền giả.
ANSWERS = {
    "/api/v7/customers": {"customers": [{"id": 7, "status": "active"}, {"id": 9, "status": "active"},
                                        {"id": 11, "status": "NO_BASELINE"}]},
    "/api/v7/dashboard": {"receivable": {"total_vnd": "150", "customers": 1}, "todo": {"credit": []}},
    "/api/v7/dashboard/debt": {"receivable_vnd": "150", "customers": [{"customer_id": 9, "outstanding_vnd": "150"}]},
    "/api/v7/ledger": {"customer_id": 9, "status": "active", "total_outstanding_vnd": "150",
                       "months": [{"outstanding_vnd": "150", "end_of_month_vnd": "150"}], "receipts": []},
    "/api/v7/todo-badge": {},
}
STEPS = ["mã bản giao diện", "file giao diện", "danh sách khách", "Tổng quan", "bảng hạn trả", "số sổ đang dùng", "tổng nợ",
         "sổ khách", "sổ khớp Tổng quan", "số Việc cần làm"]


class RunTest(unittest.TestCase):
    def run_check(self, change=None, previous=None, assets=("a.js", "b.css"), missing=(), ban="abc123abc123"):
        answers = copy.deepcopy(ANSWERS)
        if change:
            change(answers)
        self.targets = []

        def get(target):
            self.targets.append(target)
            answer = answers[target.split("?")[0]]
            if isinstance(answer, Exception):
                raise answer
            return answer if isinstance(answer, tuple) else (200, answer)

        def read_asset(name):
            if name in missing:
                raise FileNotFoundError(name)
            return b"x"

        with patch.object(sys, "stderr", io.StringIO()) as log:
            status, body = kiem.run(assets, read_asset, get, ban, previous)
        self.log = log.getvalue()
        return status, body

    def codes(self, change=None, **options):
        status, body = self.run_check(change, **options)
        self.assertEqual(status, 503 if body["hong"] else 200)
        return body["hong"]

    def test_all_ok_is_200_and_sample_is_first_debtor(self):
        status, body = self.run_check()
        self.assertEqual((status, body["ok"], body["hong"]), (200, True, []))
        self.assertEqual((body["ban"], body["so_dang_dung"]), ("abc123abc123", 2))
        self.assertEqual([check["what"] for check in body["checks"]], STEPS)
        self.assertEqual(self.targets, ["/api/v7/customers", "/api/v7/dashboard", "/api/v7/dashboard/debt",
                                        "/api/v7/ledger?customer=9", "/api/v7/todo-badge"])
        self.assertEqual(set(body), {"ok", "ban", "so_dang_dung", "hong", "checks"})
        self.assertTrue(all(set(check) == {"what", "ok", "ms"} and isinstance(check["ms"], int) for check in body["checks"]))

    def test_sample_skips_archived_and_falls_back_to_first_book_in_use(self):
        rows = [{"id": 3, "status": "active", "archived": True}, {"id": 4, "status": "active"}, {"id": 4, "status": "active"},
                {"id": 5, "status": "active"}]
        self.assertEqual([row["id"] for row in kiem.books_in_use({"customers": rows})], [3, 4, 5])
        self.assertEqual(kiem.sample_book(rows, {"customers": [{"customer_id": 3}]}), 4)
        self.assertEqual(kiem.sample_book(rows, {"customers": [{"customer_id": 5}]}), 5)
        self.assertEqual(kiem.sample_book(rows, None), 4)
        self.assertIsNone(kiem.sample_book([], None))

    def test_no_book_in_use_fails_and_skips_ledger(self):
        def empty(answers):
            answers["/api/v7/customers"] = {"customers": [{"id": 11, "status": "NO_BASELINE"}]}
        self.assertEqual(self.codes(empty), ["KHACH_RONG"])
        self.assertNotIn("/api/v7/ledger", " ".join(self.targets))

    def test_book_count_may_shrink_by_a_tenth_but_not_more(self):
        for previous, count in ((242, 218), (242, 300), (3, 1), (None, 1), (40, 35)):
            with self.subTest(previous=previous, count=count):
                kiem.check_count(count, previous)
        for previous, count, code in ((242, 217, "KHACH_TUT"), (40, 34, "KHACH_TUT"), (242, 0, "KHACH_RONG"), (None, 0, "KHACH_RONG")):
            with self.subTest(previous=previous, count=count), self.assertRaises(kiem.Broken) as raised:
                kiem.check_count(count, previous)
            self.assertEqual(raised.exception.codes, [code])
        self.assertEqual(self.codes(previous=242), ["KHACH_TUT"])
        self.assertIn("số sổ đang dùng 2, lượt đạt trước 242", self.log)

    def test_previous_count_comes_from_query_and_bad_values_are_ignored(self):
        self.assertEqual(kiem.previous_books("so_truoc=242"), 242)
        for query in ("", "so_truoc=", "so_truoc=-1", "so_truoc=1e9", "so_truoc=99999999", "khac=5"):
            with self.subTest(query=query):
                self.assertIsNone(kiem.previous_books(query))

    def test_overview_totals_must_agree(self):
        def card(answers):
            answers["/api/v7/dashboard"]["receivable"]["total_vnd"] = "151"

        def table(answers):
            answers["/api/v7/dashboard/debt"]["receivable_vnd"] = "151"

        def count(answers):
            answers["/api/v7/dashboard"]["receivable"]["customers"] = 2

        def garbage(answers):
            answers["/api/v7/dashboard"] = {}

        for change in (card, table, count):
            with self.subTest(change=change.__name__):
                self.assertEqual(self.codes(change), ["TONG_NO_LECH"])
        self.assertIn("TONG_NO_LECH", self.codes(garbage))

    def test_sample_ledger_must_be_the_asked_book_and_match_overview(self):
        def other_book(answers):
            answers["/api/v7/ledger"]["customer_id"] = 7

        def total(answers):
            answers["/api/v7/ledger"].update(total_outstanding_vnd="140", months=[{"outstanding_vnd": "140",
                                                                                  "end_of_month_vnd": "140"}])

        def months(answers):
            answers["/api/v7/ledger"]["months"] = [{"outstanding_vnd": "100", "end_of_month_vnd": "150"}]

        def receipt(answers):
            answers["/api/v7/ledger"]["receipts"] = [{"amount_vnd": "10", "voided_on": None, "allocations": []}]

        for change, code in ((other_book, "SO_SAI"), (total, "SO_LECH_TONG_QUAN"), (months, "SO_LECH_THANG"),
                             (receipt, "PHIEU_CHIA_LECH")):
            with self.subTest(change=change.__name__):
                self.assertEqual(self.codes(change), [code])
        self.assertIn("sổ 9: PHIEU_CHIA_LECH", self.log)

    def test_failed_read_names_its_code_and_later_steps_still_run(self):
        def broken(answers):
            answers["/api/v7/dashboard"] = api.ApiError(500, "SQL_ERROR", "Lỗi máy chủ.")
            answers["/api/v7/ledger"] = (404, {})

        status, body = self.run_check(broken)
        self.assertEqual(status, 503)
        self.assertEqual(body["hong"], ["DOC_TONG_QUAN", "DOC_SO"])
        failed = {check["what"]: check["error"] for check in body["checks"] if not check["ok"]}
        self.assertEqual(failed, {"Tổng quan": "ApiError", "sổ khách": "RuntimeError"})
        self.assertEqual(self.targets[-1], "/api/v7/todo-badge")
        self.assertIn("BAN-MOI-01: kiểm sau deploy, Tổng quan lỗi ApiError", self.log)

    def test_missing_asset_or_code_fails(self):
        self.assertEqual(self.codes(missing=("b.css",), ban=""), ["BAN_GIAO_DIEN", "FILE_GIAO_DIEN"])
        self.assertIn("b.css", self.log)


if __name__ == "__main__":
    unittest.main()
