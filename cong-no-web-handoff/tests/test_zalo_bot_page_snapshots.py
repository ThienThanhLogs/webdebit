"""Fake API: pagination stays on one bounded snapshot across questions and API changes."""

import dataclasses
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import test_zalo_bot_tools as base  # noqa: E402
from test_zalo_bot_danh_sach_khach import DEBT, ROWS  # noqa: E402
from test_zalo_bot_price_rows import period, rate  # noqa: E402
from test_zalo_bot_tools import DATA  # noqa: E402
from zalo_bot import man, man_truoc, phan_trang, tools  # noqa: E402


class SnapshotTests(unittest.TestCase):
    setUp, ctx = base.ToolTests.setUp, base.ToolTests.ctx

    def test_customer_next_page_is_frozen_across_contexts(self):
        rows = [{**ROWS[0], "customer_id": i + 1, "name": f"K{i}"} for i in range(70)]
        with mock.patch.dict(DATA, {"/api/v7/dashboard/debt": {**DEBT, "customers": rows}}):
            first, error = tools.run(self.ctx(), "danh_sach_khach", {"toi_da": 40})
        self.assertFalse(error)
        context = self.ctx()
        with mock.patch.object(context, "get", side_effect=AssertionError("must not fetch new data")):
            second, error = tools.run(context, "danh_sach_khach", {"bo_qua": first["tiep_tu"],
                                       "toi_da": 40, "phien_du_lieu": first["phien_du_lieu"]})
        self.assertFalse(error)
        self.assertEqual([row["khach_id"] for row in first["khach"] + second["khach"]], list(range(1, 71)))
        self.assertIsNone(second["tiep_tu"])
        self.assertEqual(first["du_lieu_luc"], second["du_lieu_luc"])

    def test_expired_other_user_role_query_and_missing_token_do_not_fetch(self):
        first, error = tools.run(self.ctx(), "danh_sach_khach", {})
        self.assertFalse(error)
        args = {"bo_qua": 1, "phien_du_lieu": first["phien_du_lieu"]}
        context = self.ctx()
        altered = [dataclasses.replace(context, now=context.now + phan_trang.TTL + 1),
                   dataclasses.replace(context, user=dataclasses.replace(context.user, login="other@example.com")),
                   dataclasses.replace(context, user=dataclasses.replace(context.user, role="user"))]
        for changed_args in ({"bo_qua": 1}, {**args, "loc": "qua_han"}):
            with mock.patch.object(context, "get", side_effect=AssertionError("must not fetch")):
                self.assertTrue(tools.run(context, "danh_sach_khach", changed_args)[1])
        for changed in reversed(altered):
            with mock.patch.object(changed, "get", side_effect=AssertionError("must not fetch")):
                self.assertTrue(tools.run(changed, "danh_sach_khach", args)[1])

    def test_overdue_filter_is_part_of_snapshot_identity(self):
        rows = [{**ROWS[0], "customer_id": i + 1,
                 "months": [{"month": "2020-01-01", "outstanding_vnd": "100"}]}
                for i in range(25)]
        args = {"tre_thang": 3, "so_sanh": "gt", "toi_da": 10}
        with mock.patch.dict(DATA, {"/api/v7/dashboard/debt": {**DEBT, "customers": rows}}):
            first, error = tools.run(self.ctx(), "danh_sach_khach", args)
        self.assertFalse(error)
        next_args = {**args, "bo_qua": first["tiep_tu"], "phien_du_lieu": first["phien_du_lieu"]}
        note = man_truoc.note(man_truoc.Previous((first,), None, self.ctx().now))
        self.assertIn('"tre_thang": 3', note)
        self.assertIn('"so_sanh": "gt"', note)
        context = self.ctx()
        with mock.patch.object(context, "get", side_effect=AssertionError("must not fetch")):
            second, error = tools.run(context, "danh_sach_khach", next_args)
            self.assertFalse(error)
            self.assertEqual(second["den_thang_no"], first["den_thang_no"])
            self.assertEqual([r["khach_id"] for r in second["khach"]], list(range(11, 21)))
            for changed in ({"tre_thang": 4}, {"so_sanh": "gte"}):
                self.assertTrue(tools.run(context, "danh_sach_khach", {**next_args, **changed})[1])

    def test_price_pages_survive_fit_and_screen_counts(self):
        periods = [period("2026-10-01", "2026-10-31", *[rate(100, location=f"Place {i:03d}" + "x" * 130) for i in range(50)]),
                   period("2026-11-01", None, *[rate(120, location=f"Place {i:03d}" + "x" * 130) for i in range(50)])]
        data = {"/api/v7/price-table?customer=7": {"price_table": {"periods": periods}},
                "/api/v7/price-table/status?customer=7": {"has_table": True, "trips": []}}
        with mock.patch.dict(DATA, data):
            first, error = tools.run(self.ctx(), "bang_gia", {"khach_id": 7})
        self.assertFalse(error, first)
        self.assertTrue(first["da_cat"])
        self.assertLess(len(first["bang_gia_chi_tiet"]), 40)
        results, rows, current = [], [], first
        while True:
            results.append(current)
            rows.extend(current["bang_gia_chi_tiet"])
            screen, error = man.build({"loai": "bang", "tieu_de": "Prices", "nguon": f"t{len(results)}.bang_gia_chi_tiet",
                                       "cot": [{"truong": "location", "nhan": "Place"},
                                               {"truong": "thay_doi_vnd", "nhan": "Change"}]}, results)
            self.assertEqual(screen["con"], 100 - len(rows), error)
            if current["tiep_tu"] is None:
                break
            context = self.ctx()
            with mock.patch.object(context, "get", side_effect=AssertionError("must not refetch price table")):
                current, error = tools.run(context, "bang_gia", {"khach_id": 7, "bo_qua": current["tiep_tu"],
                                                                  "phien_du_lieu": first["phien_du_lieu"]})
            self.assertFalse(error, current)
        self.assertEqual(len(rows), 100)
        self.assertEqual(len({(row["location"], row["tu_ngay"], row["loai"]) for row in rows}), 100)
        self.assertEqual([row["thay_doi_vnd"] for row in rows if row["tu_ngay"] == "2026-11-01"], [20] * 50)

    def test_cache_is_bounded_and_oversize_is_rejected(self):
        with mock.patch.object(phan_trang, "MAX_SNAPSHOTS", 2):
            old = phan_trang.put(("u", "user"), ("test",), 1, {"rows": []})
            phan_trang.put(("u", "user"), ("test",), 2, {"rows": []})
            latest = phan_trang.put(("u", "user"), ("test",), 3, {"rows": []})
            with self.assertRaises(phan_trang.PageError):
                phan_trang.get(old, ("u", "user"), ("test",), 3)
            self.assertEqual(phan_trang.get(latest, ("u", "user"), ("test",), 3), {"rows": []})
        with self.assertRaises(phan_trang.PageError):
            phan_trang.put(("u", "user"), ("test",), 3, {"text": "a" * phan_trang.MAX_BYTES})


if __name__ == "__main__":
    unittest.main()
