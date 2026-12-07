"""Synthetic rows: retain data across representations and continue customer pages."""

import copy
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import test_zalo_bot_tools as base  # noqa: E402
import v7_hoi_man  # noqa: E402
from test_zalo_bot_danh_sach_khach import DEBT, ROWS  # noqa: E402
from test_zalo_bot_tools import DATA  # noqa: E402
from zalo_bot import man, tools  # noqa: E402

ARGS = {"loai": "cot", "tieu_de": "Customers", "nguon": "t1.khach",
        "cot": [{"truong": "ten", "nhan": "Customer"}, {"truong": "no_vnd", "nhan": "Debt"}]}


class ScreenTests(unittest.TestCase):
    def test_all_sixty_rows_survive_each_representation(self):
        result = {"khach": [{"ten": f"K{i}", "no_vnd": None if i == 13 else i} for i in range(60)]}
        original = copy.deepcopy(result)
        expected = [[f"K{i}", None if i == 13 else i] for i in range(60)]
        for style in ("ngang", "doc", "duong"):
            screen, _ = man.build({**ARGS, "kieu_ve": style}, [result])
            self.assertEqual(screen["dong"], expected)
            self.assertEqual(screen["con"], 0)
            self.assertEqual(v7_hoi_man.clean_man(screen), screen)
        table, _ = man.build({**ARGS, "loai": "bang"}, [result])
        self.assertEqual(table["dong"], expected)
        self.assertEqual(result, original)

    def test_eight_columns_and_row_bound_are_enforced(self):
        source = {"khach": [{"ten": "K", "no_vnd": 1}]}
        args = {**ARGS, "loai": "bang", "cot": ARGS["cot"] * 4}
        screen, _ = man.build(args, [source])
        self.assertEqual(v7_hoi_man.clean_man(screen), screen)
        self.assertIsNone(man.build({**args, "cot": args["cot"] + args["cot"][:1]}, [source])[0])
        self.assertIsNone(v7_hoi_man.clean_man({**screen, "dong": screen["dong"] * 501}))
        for style in ("pie", None, 3, []):
            self.assertIsNone(man.build({**ARGS, "kieu_ve": style}, [source])[0])
            chart, _ = man.build(ARGS, [source])
            self.assertIsNone(v7_hoi_man.clean_man({**chart, "kieu_ve": style}))
        self.assertIsNone(v7_hoi_man.clean_man({**screen, "kieu_ve": "ngang"}))


class CustomerPageTests(unittest.TestCase):
    setUp, ctx = base.ToolTests.setUp, base.ToolTests.ctx

    def test_pages_keep_filter_order_and_never_repeat_equal_amounts(self):
        rows = [{**ROWS[0], "customer_id": i + 1, "name": f"K{i}"} for i in range(95)]
        with mock.patch.dict(DATA, {"/api/v7/dashboard/debt": {**DEBT, "customers": rows}}):
            ctx = self.ctx()
            results, ids, offset, token = [], [], 0, None
            while offset is not None:
                page, error = tools.run(ctx, "danh_sach_khach", {"loc": "qua_han", "mat_hang": "sau rieng",
                                                               "xep": "qua_han", "toi_da": 40, "bo_qua": offset,
                                                               **({"phien_du_lieu": token} if token else {})})
                self.assertFalse(error)
                ids.extend(row["khach_id"] for row in page["khach"])
                results.append(page)
                screen, _ = man.build({**ARGS, "nguon": f"t{len(results)}.khach"}, results)
                self.assertEqual(screen["con"], 95 - len(ids))
                offset = page["tiep_tu"]
                token = page["phien_du_lieu"]
            self.assertEqual(ids, list(range(1, 96)))
            combined, _ = man.build({**ARGS, "nguon": [f"t{i}.khach" for i in range(1, len(results) + 1)]}, results)
            self.assertEqual((len(combined["dong"]), combined["con"]), (95, 0))

    def test_fit_updates_next_offset_to_delivered_rows(self):
        rows = [{**ROWS[0], "customer_id": i + 1, "name": "K" * 200 + str(i)} for i in range(80)]
        with mock.patch.dict(DATA, {"/api/v7/dashboard/debt": {**DEBT, "customers": rows}}):
            first, _ = tools.run(self.ctx(), "danh_sach_khach", {"toi_da": 5})
            page, error = tools.run(self.ctx(), "danh_sach_khach", {"toi_da": 40, "bo_qua": 5,
                                                                   "phien_du_lieu": first["phien_du_lieu"]})
        self.assertFalse(error)
        self.assertTrue(page["da_cat"])
        delivered = len(page["khach"])
        self.assertLess(delivered, 40)
        self.assertEqual((page["so_khach_tra_ve"], page["tiep_tu"], page["so_khach_con_lai"]),
                         (delivered, 5 + delivered, 75 - delivered))

    def test_bad_offsets_and_empty_final_page(self):
        for offset in (-1, True, "1", 10**6):
            self.assertTrue(tools.run(self.ctx(), "danh_sach_khach", {"bo_qua": offset})[1])
        with mock.patch.dict(DATA, {"/api/v7/dashboard/debt": DEBT}):
            first, _ = tools.run(self.ctx(), "danh_sach_khach", {})
            page, error = tools.run(self.ctx(), "danh_sach_khach", {"bo_qua": 999, "phien_du_lieu": first["phien_du_lieu"]})
        self.assertFalse(error)
        self.assertEqual((page["khach"], page["tiep_tu"], page["so_khach_con_lai"]), ([], None, 0))


if __name__ == "__main__":
    unittest.main()
