"""Công cụ `danh_sach_khach` của bot hỏi đáp: mọi khách đang nợ (không chỉ 10 khách đầu của Tổng quan), lọc, xếp, tổng của mọi
khách khớp. Dữ liệu giả, API giả của test_zalo_bot_tools."""

import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tests"))
sys.path.insert(0, str(ROOT / "tools"))
import test_zalo_bot_tools as base  # noqa: E402
from zalo_bot import verify  # noqa: E402

ROWS = [
    {"customer_id": 7, "name": "KHACH AN", "commodity": "Sầu riêng", "outstanding_vnd": "350000000", "overdue_vnd": "120500000",
     "long_overdue_vnd": "0", "oldest_open_month": "2026-08-01", "last_receipt_date": "2026-11-02", "pay_days": 20, "risk": "watch",
     "note": "không được gửi"},
    {"customer_id": 8, "name": "KHACH BINH", "commodity": "Dừa", "outstanding_vnd": "90000000", "overdue_vnd": "90000000",
     "long_overdue_vnd": "60000000", "oldest_open_month": "2026-05-01", "last_receipt_date": None, "pay_days": None, "risk": "high"},
    {"customer_id": 9, "name": "KHACH CUC", "commodity": "Sầu riêng", "outstanding_vnd": "500000000", "overdue_vnd": "0",
     "long_overdue_vnd": "0", "oldest_open_month": "2026-11-01", "last_receipt_date": "2026-11-20", "pay_days": 2, "risk": "ok",
     "is_new": True},
]
DEBT = {"as_of": "2026-11-22", "summary": {}, "customers": ROWS}


class ListTests(unittest.TestCase):
    setUp, ctx, run_tool = base.ToolTests.setUp, base.ToolTests.ctx, base.ToolTests.run_tool   # không kế thừa các test kia

    def run_list(self, args, user=base.STAFF):
        with mock.patch.dict(base.DATA, {"/api/v7/dashboard/debt": DEBT}):
            return self.run_tool("danh_sach_khach", args, user=user)

    def test_all_debtors_sorted_by_debt_with_totals_of_every_match(self):
        result, error = self.run_list({})
        self.assertFalse(error)
        self.assertEqual([row["khach_id"] for row in result["khach"]], [9, 7, 8])
        self.assertEqual((result["so_khach_khop"], result["tong_no_khop_vnd"], result["tong_qua_han_khop_vnd"]),
                         (3, "940000000", "210500000"))
        self.assertEqual(result["link"], "https://web.example/dashboard-v7.html")
        self.assertNotIn("note", result["khach"][1])
        row = result["khach"][1]
        self.assertEqual((row["ten"], row["no_vnd"], row["thang_no_cu_nhat"], row["so_ngay_tu_lan_tra"]),
                         ("KHACH AN", "350000000", "2026-08-01", 20))
        for key in ("ten", "mat_hang", "no_vnd", "qua_han_vnd", "qua_han_lau_vnd", "thang_no_cu_nhat", "tra_lan_cuoi",
                    "so_ngay_tu_lan_tra", "khach_id"):
            self.assertIsNotNone(verify.field_kind(key), f"{key} phải lên được chỗ trống và màn")

    def test_filters_goods_order_and_limit(self):
        late, _ = self.run_list({"loc": "tre_lau"})
        self.assertEqual([row["khach_id"] for row in late["khach"]], [8])
        overdue, _ = self.run_list({"loc": "qua_han", "xep": "qua_han"})
        self.assertEqual([row["khach_id"] for row in overdue["khach"]], [7, 8])
        durian, _ = self.run_list({"mat_hang": "sau rieng", "xep": "no_cu"})
        self.assertEqual(([row["khach_id"] for row in durian["khach"]], durian["tong_no_khop_vnd"]), ([7, 9], "850000000"))
        unpaid, _ = self.run_list({"xep": "lau_chua_tra"})
        self.assertEqual([row["khach_id"] for row in unpaid["khach"]], [7, 9, 8], "chưa trả lần nào xếp cuối, không đoán")
        new, _ = self.run_list({"loc": "moi"})
        self.assertEqual([row["khach_id"] for row in new["khach"]], [9])
        attention, _ = self.run_list({"loc": "can_chu_y"})
        self.assertEqual([row["khach_id"] for row in attention["khach"]], [8])
        one, _ = self.run_list({"toi_da": 1})
        self.assertEqual((len(one["khach"]), one["so_khach_khop"], one["tong_no_khop_vnd"]), (1, 3, "940000000"))

    def test_bad_arguments_are_refused(self):
        for args in ({"loc": "het_no"}, {"xep": "ten"}, {"toi_da": 0}, {"toi_da": 41}, {"toi_da": True}, {"mat_hang": " "}):
            result, error = self.run_list(args)
            self.assertTrue(error, args)
            self.assertIn("loi", result)


if __name__ == "__main__":
    unittest.main()
