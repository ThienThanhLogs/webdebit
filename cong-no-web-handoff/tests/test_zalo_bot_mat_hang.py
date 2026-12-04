"""Công nợ theo mặt hàng của bot (luật ARCH-03): bản Python của khối Tổng quan phải ra đúng như model JS của trang, tới từng đồng,
trên cùng dữ liệu giả `tests/golden/tong-quan-mat-hang.json` (test-dashboard-v7-model.js chạy cùng file đó)."""

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import mat_hang  # noqa: E402

GOLDEN = json.loads((Path(__file__).parent / "golden" / "tong-quan-mat-hang.json").read_text(encoding="utf-8"))


class ByCommodityTests(unittest.TestCase):
    def test_same_groups_as_the_dashboard_model(self):
        self.assertGreaterEqual(len(GOLDEN["cases"]), 5)
        for case in GOLDEN["cases"]:
            with self.subTest(case["ten"]):
                self.assertEqual(mat_hang.by_commodity({**GOLDEN["debt"], **case["sua"]}), case["expect"])

    def test_keys_match_the_page(self):
        self.assertEqual(mat_hang.commodity_key("Sầu riêng", "CANG"), "Sầu riêng cảng")
        self.assertEqual(mat_hang.commodity_key("SẦU RIÊNG", "BỘ"), "SẦU RIÊNG bộ")
        self.assertEqual(mat_hang.commodity_key("sau rieng", None), mat_hang.UNSORTED)
        self.assertEqual(mat_hang.commodity_key("Dừa", "BO"), "Dừa")
        self.assertEqual(mat_hang.commodity_key("", "BO"), mat_hang.UNSORTED)
        self.assertEqual(mat_hang.commodity_text("Mít", "CANG"), "Mít · cảng")
        self.assertEqual(mat_hang.fold("  Sầu-Riêng  Đà  "), "sau rieng da")

    def test_broken_input_gives_no_groups(self):
        debt = GOLDEN["debt"]
        broken_row = {**debt["customers"][0]}
        del broken_row["long_overdue_vnd"]
        for bad in (None, [], {}, {**debt, "customers": []}, {**debt, "customers": [broken_row, *debt["customers"][1:]]},
                    {**debt, "due_tiers": None}, {**debt, "summary": None},
                    {**debt, "summary": {**debt["summary"], "high_customers": True}}):
            with self.subTest(bad=str(bad)[:60]):
                self.assertIsNone(mat_hang.by_commodity(bad))


if __name__ == "__main__":
    unittest.main()
