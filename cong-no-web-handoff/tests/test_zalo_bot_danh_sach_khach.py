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
from zalo_bot import tools, verify  # noqa: E402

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
                         ("Khách A", "350000000", "2026-08-01", 20), "tên web đang hiện, không phải tên lúc lập sổ")
        for key in ("ten", "mat_hang", "no_vnd", "qua_han_vnd", "qua_han_lau_vnd", "thang_no_cu_nhat", "tra_lan_cuoi",
                    "so_ngay_tu_lan_tra", "khach_id"):
            self.assertIsNotNone(verify.field_kind(key), f"{key} phải lên được chỗ trống và màn")

    def test_a_receipt_known_only_by_month_has_no_day(self):
        """16/12/2026: sổ chỉ biết tháng trả (API đưa ngày cuối tháng) mà bot viết "khoảng tháng 31/08/2026"."""
        rows = [{**ROWS[0], "last_receipt_date": "2026-08-31", "last_receipt_exact": False, "last_trip_date": "2026-07-31",
                 "last_trip_exact": False}, {**ROWS[2], "last_receipt_exact": True, "last_trip_date": "2026-11-19", "last_trip_exact": True}]
        with mock.patch.dict(base.DATA, {"/api/v7/dashboard/debt": {**DEBT, "customers": rows}}):
            listed, _ = self.run_tool("danh_sach_khach", {"xep": "no"})
            vague, _ = self.run_tool("no_khach", {"khach_id": 7})
            sure, _ = self.run_tool("no_khach", {"khach_id": 9})
        self.assertEqual([row["tra_lan_cuoi"] for row in listed["khach"]], ["2026-11-20", "2026-08"])
        self.assertEqual([row.get("tra_lan_cuoi_chinh_xac") for row in (*listed["khach"], vague, sure)], [None, False, False, None])
        self.assertEqual((vague["tra_lan_cuoi"], vague["chuyen_gan_nhat"]), ("2026-08", "2026-07"))
        self.assertEqual((sure["tra_lan_cuoi"], sure["chuyen_gan_nhat"]), ("2026-11-20", "2026-11-19"))
        self.assertEqual(verify.fill("khoảng tháng {t1.tra_lan_cuoi}", [vague])[0], "khoảng tháng 08/2026")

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

    def test_goods_with_port_or_road_like_the_overview_block(self):
        """15/12/2026: Tổng quan tách "Sầu riêng cảng"/"Sầu riêng bộ"; hỏi đúng tên đó thì bộ lọc ra 0 khách, bot trả số của cả sầu riêng."""
        rows = [{**ROWS[0], "transport_mode": "CANG"}, {**ROWS[1], "commodity": "Bơ", "transport_mode": "CANG"},
                {**ROWS[2], "transport_mode": "BO"}, {**ROWS[2], "customer_id": 10, "transport_mode": None}]

        def matched(goods):
            tools.reset_cache()
            with mock.patch.dict(base.DATA, {"/api/v7/dashboard/debt": {**DEBT, "customers": rows}}):
                result, error = self.run_tool("danh_sach_khach", {"mat_hang": goods}, user=base.STAFF)
            self.assertFalse(error)
            return sorted(row["khach_id"] for row in result["khach"]), result["tong_no_khop_vnd"]

        self.assertEqual(matched("Sầu riêng cảng"), ([7], "350000000"))
        self.assertEqual(matched("sau rieng bo"), ([9], "500000000"))
        self.assertEqual(matched("sầu riêng đường bộ"), ([9], "500000000"))
        self.assertEqual(matched("Sầu riêng")[0], [7, 9, 10])       # không nói cảng hay bộ: cả sầu riêng, kể cả sổ chưa ghi
        self.assertEqual(matched("bơ")[0], [8])                      # "bơ" bỏ dấu là "bo": không lẫn với đường bộ
        self.assertEqual(matched("chuối cảng")[0], [])

    def test_bad_arguments_are_refused(self):
        for args in ({"loc": "het_no"}, {"xep": "ten"}, {"toi_da": 0}, {"toi_da": 41}, {"toi_da": True}, {"mat_hang": " "}):
            result, error = self.run_list(args)
            self.assertTrue(error, args)
            self.assertIn("loi", result)


if __name__ == "__main__":
    unittest.main()
