"""Pinned paginated screens refresh snapshots without shifting source result indexes."""

import copy
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import test_zalo_bot_tools as base  # noqa: E402
from test_zalo_bot_danh_sach_khach import DEBT, ROWS  # noqa: E402
from test_zalo_bot_price_rows import period, rate  # noqa: E402
from zalo_bot import ghim, phan_trang  # noqa: E402


class PinnedPageTests(unittest.TestCase):
    setUp, ctx = base.ToolTests.setUp, base.ToolTests.ctx

    def replay(self, calls, sources, name="khach", field="ten"):
        screen_args = {"loai": "bang", "tieu_de": "Pages", "nguon": [f"t{i}.{name}" for i in sources],
                       "cot": [{"truong": field, "nhan": "Label"}]}
        recipe = ghim.Recipe("Pages", "bang", tuple(calls), screen_args)
        before = copy.deepcopy(recipe.plain())
        result = ghim.replay(self.api, base.STAFF, None, recipe, base.NOW)
        self.assertEqual(recipe.plain(), before)
        return result

    def test_expired_token_replays_all_pages_and_preserves_failed_slots(self):
        rows = [{**ROWS[0], "customer_id": i + 1, "name": f"K{i:02d}"} for i in range(60)]
        calls = [("danh_sach_khach", {"toi_da": 20}), ("missing_tool", {}),
                 ("danh_sach_khach", {"toi_da": 20, "bo_qua": 20, "phien_du_lieu": "a" * 32}),
                 ("danh_sach_khach", {"toi_da": 20, "bo_qua": 40, "phien_du_lieu": "a" * 32})]
        with mock.patch.dict(base.DATA, {"/api/v7/dashboard/debt": {**DEBT, "customers": rows}, "/api/v7/customers": {"customers": []}}), \
                mock.patch.object(phan_trang, "get", wraps=phan_trang.get) as cache_get:
            screen, names, results = self.replay(calls, (1, 3, 4))
        self.assertEqual(names, [name for name, _args in calls])
        self.assertIsNone(results[1])
        self.assertEqual(screen["dong"], [[f"K{i:02d}"] for i in range(60)])
        self.assertEqual(screen["con"], 0)
        self.assertTrue(all(call.args[0] != "a" * 32 for call in cache_get.call_args_list))

    def test_standalone_page_is_seeded_without_inserting_a_result(self):
        rows = [{**ROWS[0], "customer_id": i + 1, "name": f"K{i:02d}"} for i in range(50)]
        calls = [("danh_sach_khach", {"toi_da": 20, "bo_qua": 20, "phien_du_lieu": "b" * 32})]
        with mock.patch.dict(base.DATA, {"/api/v7/dashboard/debt": {**DEBT, "customers": rows}, "/api/v7/customers": {"customers": []}}):
            screen, names, results = self.replay(calls, (1,))
        self.assertEqual((len(names), len(results)), (1, 1))
        self.assertEqual(screen["dong"], [[f"K{i:02d}"] for i in range(20, 40)])
        self.assertEqual(screen["con"], 10)

    def test_two_page_zero_sizes_do_not_steal_each_others_cursor(self):
        rows = [{**ROWS[0], "customer_id": i + 1, "name": f"K{i:02d}"} for i in range(60)]
        calls = [("danh_sach_khach", {"toi_da": 20}), ("danh_sach_khach", {"toi_da": 40}),
                 ("danh_sach_khach", {"toi_da": 20, "bo_qua": 20, "phien_du_lieu": "d" * 32})]
        with mock.patch.dict(base.DATA, {"/api/v7/dashboard/debt": {**DEBT, "customers": rows}, "/api/v7/customers": {"customers": []}}):
            screen, _names, results = self.replay(calls, (1, 3))
        self.assertEqual(results[2]["bo_qua"], 20)
        self.assertEqual(screen["dong"], [[f"K{i:02d}"] for i in range(40)])

    def test_price_pages_use_fresh_cursor_when_fit_delivers_fewer_rows(self):
        periods = [period("2026-10-01", None, *[rate(100, location=f"Place {i:03d}" + "x" * 130) for i in range(60)])]
        data = {"/api/v7/price-table?customer=7": {"price_table": {"periods": periods}},
                "/api/v7/price-table/status?customer=7": {"has_table": True, "trips": []}}
        calls = [("bang_gia", {"khach_id": 7, "toi_da": 40}),
                 ("bang_gia", {"khach_id": 7, "toi_da": 40, "bo_qua": 40, "phien_du_lieu": "c" * 32})]
        with mock.patch.dict(base.DATA, data):
            screen, _names, results = self.replay(calls, (1, 2), "bang_gia_chi_tiet", "location")
        first_count = len(results[0]["bang_gia_chi_tiet"])
        self.assertLess(first_count, 40)
        self.assertEqual(results[1]["bo_qua"], first_count)
        self.assertEqual(screen["dong"], [[f"Place {i:03d}" + "x" * 130] for i in range(len(screen["dong"]))])


if __name__ == "__main__":
    unittest.main()
