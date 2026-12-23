"""Read-only lookup regressions with synthetic API data; no production/model calls."""

import datetime as dt
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
from v7_api_validate import ApiError, validate_get  # noqa: E402
from zalo_bot import lookup, model, tools, verify  # noqa: E402
from zalo_bot.config import User  # noqa: E402


class Api:
    def __init__(self, data):
        self.data, self.calls = data, []

    def get(self, route, params, **kwargs):
        self.calls.append((route.path, params))
        return self.data[route.path]


class LookupTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.data = {
            "/api/v7/customers": {"customers": [
                {"id": 7, "name": "Khách Mẫu Alpha", "aliases": ["Mẫu-A"]},
                {"id": 8, "name": "Khách Mẫu Beta"}]},
            "/api/v7/inbox": {"books": [], "failed": []},
            "/api/v7/dashboard": {"todo": {"missing_price": [{"customer_id": 7, "count": 2}]}},
            "/api/v7/dashboard/debt": {"customers": []},
            "/api/v7/ledger": {"trips": [
                {"id": 1, "month": "2025-01-01", "event_date": "2025-01-03", "container": "FAKE-A", "status": "confirmed",
                 "unit_price_vnd": None, "is_missing_price": True, "note": "PRIVATE", "amount_vnd": None},
                {"id": 2, "month": "2026-11-01", "event_date": "2026-11-03", "container": "FAKE-B", "status": "pending_review",
                 "review_reason": "BASELINE_DATE_WINDOW", "unit_price_vnd": None},
                {"id": 3, "status": "confirmed", "unit_price_vnd": None, "other_fee_vnd": "100", "container": None},
                {"id": 4, "status": "rejected", "unit_price_vnd": None, "container": "FAKE-X"}],
                "sheet_sync": {"items": [
                    {"container": "FAKE-C", "sync_state": "CONFLICT", "sync_reason": "OTHER_CUSTOMER", "message": "PRIVATE"},
                    {"container": "FAKE-D", "sync_state": "NEW", "closed": True}]}},
        }
        self.api = Api(self.data)
        self.ctx = tools.Context(self.api, User("1", "fake@example.test", "admin"),
                                 now=dt.datetime(2026, 12, 7, tzinfo=tools.VN).timestamp())

    def run_tool(self, name, args):
        result, error = tools.run(self.ctx, name, args)
        self.assertFalse(error, result)
        return result

    def test_names_alias_separator_initials_and_fuzzy_gate(self):
        result = self.run_tool("tim_khach", {"ten": "mau a"})
        self.assertEqual(result["khach"][0]["khach_id"], 7)
        self.assertEqual(result["khach"][0]["kieu_khop"], "exact")
        for query in ("KMA", "Khach Mau Alpa"):
            result = self.run_tool("tim_khach", {"ten": query})
            self.assertTrue(result["can_chon"])
            gate = model.BookGate(f"{query} còn nợ mấy tháng, trên 7 tháng?")
            gate.seen("tim_khach", result)
            self.assertTrue(gate.blocks("no_khach", {"khach_id": 7}))
            self.assertTrue(gate.blocks("chi_tiet_viec", {"khach_id": 7}))
        self.assertEqual(self.run_tool("tim_khach", {"ten": "zzzzzzzz"})["khach"], [])
        self.assertEqual(self.run_tool("tim_khach", {"ten": "---"})["khach"], [])

    def test_detail_all_months_and_reasons_without_free_text(self):
        result = self.run_tool("chi_tiet_viec", {"khach_id": 7})
        rows = result["chi_tiet"]
        self.assertEqual([r["container"] for r in rows], ["FAKE-A", "FAKE-B", "FAKE-C"])
        self.assertEqual(rows[0]["thang"], "2025-01-01")
        self.assertEqual(rows[1]["ma_ly_do"], "BASELINE_DATE_WINDOW")
        self.assertEqual(rows[2]["ma_ly_do"], "OTHER_CUSTOMER")
        self.assertNotIn("PRIVATE", str(result))
        self.assertEqual(sum(path == "/api/v7/ledger" for path, _ in self.api.calls), 1)
        text = verify.fill("{t1.chi_tiet.1.ly_do_xu_ly}", [result])
        self.assertIn("mốc", str(text))

    def test_details_role_filter_and_pagination(self):
        self.ctx.user = User("2", "staff@example.test", "user")
        _result, error = tools.run(self.ctx, "chi_tiet_viec", {"khach_id": 7})
        self.assertTrue(error)
        self.assertEqual(self.api.calls, [])
        self.ctx.user = User("1", "fake@example.test", "admin")
        rows = self.run_tool("chi_tiet_viec", {"khach_id": 7, "loai": "chuyen_cho_kiem"})["chi_tiet"]
        self.assertEqual([row["ma_chuyen"] for row in rows], [2])
        self.data["/api/v7/ledger"]["trips"] = [dict(self.data["/api/v7/ledger"]["trips"][0], id=i) for i in range(25)]
        self.ctx.memo.clear()
        first = self.run_tool("chi_tiet_viec", {"khach_id": 7})
        second = self.run_tool("chi_tiet_viec", {"khach_id": 7, "bo_qua": first["bo_qua_tiep"]})
        self.assertEqual(len(first["chi_tiet"]) + len(second["chi_tiet"]), 26)

    def test_calendar_year_leap_and_vn_boundary(self):
        result = lookup.calendar_range(dt.date(2027, 1, 5), "hai tháng vừa rồi")
        self.assertEqual((result["tu_ngay"], result["den_ngay"]), ("2026-11-01", "2026-12-31"))
        self.assertEqual(lookup.shift_month(dt.date(2024, 3, 31), -1), dt.date(2024, 2, 29))
        self.assertEqual(lookup.calendar_range(dt.date(2026, 12, 7), "trên 3 tháng")["so_sanh"], "lt")
        self.assertEqual(lookup.calendar_range(dt.date(2026, 12, 7), "từ 3 tháng")["so_sanh"], "lte")
        self.ctx.now = dt.datetime(2026, 12, 31, 18, tzinfo=dt.UTC).timestamp()
        result = self.run_tool("khoang_thoi_gian", {"cau": "hai tháng vừa rồi"})
        self.assertEqual(result["den_ngay"], "2026-12-31")
        self.assertTrue(tools.run(self.ctx, "khoang_thoi_gian", {"cau": "0 tháng vừa rồi"})[1])

    def test_long_page_does_not_skip_rows_and_unavailable_is_visible(self):
        trip = self.data["/api/v7/ledger"]["trips"][0]
        self.data["/api/v7/ledger"]["trips"] = [dict(trip, id=i, origin="X" * 500) for i in range(25)]
        self.data["/api/v7/ledger"]["sheet_road"] = {"unavailable": True}
        found, offset = [], 0
        while True:
            result = self.run_tool("chi_tiet_viec", {"khach_id": 7, "bo_qua": offset, "loai": "chuyen_chua_gia"})
            self.assertEqual(result["nguon_chua_doc_duoc"], ["sheet_road"])
            found.extend(row["ma_chuyen"] for row in result["chi_tiet"])
            offset = result["bo_qua_tiep"]
            if offset is None:
                break
        self.assertEqual(found, list(range(25)))

    def test_a_trip_crossed_out_on_the_booking_says_a_person_decides(self):
        ledger = self.data["/api/v7/ledger"]
        ledger["sheet_sync"].update(removed_items=[{"trip_id": 8, "container": "FAKE-R"}], cancelled_items=[{"trip_id": 9, "container": "FAKE-G"}])
        rows = {r["ma_chuyen"]: r for r in lookup.task_rows(ledger, {}) if r["loai"] == "chuyen_booking_da_bo"}
        self.assertEqual({key: row["ma_ly_do"] for key, row in rows.items()}, {8: "SOURCE_REMOVED", 9: "SOURCE_CANCELLED"})
        self.assertIn("gạch ngang", rows[9]["ly_do_xu_ly"])

    def test_task_kind_filters_preserve_source_identity(self):
        ledger = self.data["/api/v7/ledger"]
        ledger["sheet_sync"]["items"].append({"sync_state": "NEW", "container": "FAKE-NEW", "sync_reason": "NEEDS_BOOK"})
        ledger["ps_fees"] = {"review": [{"target_kind": "legacy", "target_id": 12, "status": "AMBIGUOUS"}]}
        rows = lookup.task_rows(ledger, {"commodity": 1})
        self.assertIn("chuyen_moi_tu_sheet", [r["loai"] for r in rows])
        self.assertIn("chua_ghi_mat_hang", [r["loai"] for r in rows])
        fee = next(r for r in rows if r["loai"] == "phu_phi_ps")
        self.assertIsNone(fee["ma_chuyen"])
        self.assertEqual(fee["ma_dong_goc"], 12)
        self.assertIn("12", str(verify.fill("Dòng gốc {t1.ma_dong_goc}", [fee])))

    def test_strict_overdue_boundary_and_missing_evidence(self):
        self.data["/api/v7/dashboard/debt"]["customers"] = [
            {"customer_id": 7, "months": [{"month": "2026-08-01", "outstanding_vnd": "100"}]},
            {"customer_id": 8, "months": [{"month": "2026-07-01", "outstanding_vnd": "100"}]}]
        strict = self.run_tool("danh_sach_khach", {"tre_thang": 3, "so_sanh": "gt"})
        inclusive = self.run_tool("danh_sach_khach", {"tre_thang": 3, "so_sanh": "gte"})
        self.assertEqual([r["khach_id"] for r in strict["khach"]], [8])
        self.assertEqual(inclusive["so_khach_khop"], 2)
        self.assertEqual(strict["den_thang_no"], "2026-07")
        del self.data["/api/v7/dashboard/debt"]["customers"][0]["months"]
        self.assertTrue(tools.run(self.ctx, "danh_sach_khach", {"tre_thang": 3})[1])

    def test_late_part_matches_dashboard_long_overdue(self):
        # Hôm nay 7/12/2026: tháng 6 trễ 5, tháng 7 trễ 4, tháng 8 trễ 3, tháng 10 trễ 1, tháng 11 chưa trễ (như tầng tuổi nợ).
        self.data["/api/v7/dashboard/debt"]["customers"] = [
            {"customer_id": 7, "outstanding_vnd": "180", "overdue_vnd": "150", "long_overdue_vnd": "150", "months": [
                {"month": "2026-06-01", "outstanding_vnd": "50"}, {"month": "2026-08-01", "outstanding_vnd": "100"},
                {"month": "2026-11-01", "outstanding_vnd": "30"}]},
            {"customer_id": 8, "outstanding_vnd": "240", "overdue_vnd": "240", "long_overdue_vnd": "200", "months": [
                {"month": "2026-07-01", "outstanding_vnd": "200"}, {"month": "2026-10-01", "outstanding_vnd": "40"}]},
            {"customer_id": 9, "outstanding_vnd": "70", "overdue_vnd": "0", "long_overdue_vnd": "0", "months": [
                {"month": "2026-11-01", "outstanding_vnd": "70"}]}]
        inclusive = self.run_tool("danh_sach_khach", {"tre_thang": 3, "so_sanh": "gte"})
        strict = self.run_tool("danh_sach_khach", {"tre_thang": 3, "so_sanh": "gt"})
        matched = self.data["/api/v7/dashboard/debt"]["customers"][:2]
        self.assertEqual({r["khach_id"]: r["tre_vnd"] for r in inclusive["khach"]}, {7: "150", 8: "200"})
        self.assertEqual(int(inclusive["tong_tre_khop_vnd"]), sum(int(row["long_overdue_vnd"]) for row in matched))
        self.assertEqual(inclusive["tong_no_khop_vnd"], "420", "tổng nợ cả khách vẫn là số riêng")
        self.assertEqual({r["khach_id"]: r["tre_vnd"] for r in strict["khach"]}, {7: "50", 8: "200"})
        self.assertLessEqual(int(strict["tong_tre_khop_vnd"]), int(inclusive["tong_tre_khop_vnd"]))
        self.assertIn("tong_tre_khop_vnd", inclusive["cach_hieu"])
        self.assertIn("350", verify.fill("Đã trễ {t1.tong_tre_khop_vnd}, {t1.khach.1.tre_vnd}", [inclusive])[0])
        plain = self.run_tool("danh_sach_khach", {})
        self.assertNotIn("tong_tre_khop_vnd", plain)
        self.assertNotIn("tre_vnd", plain["khach"][0])
        self.assertNotIn("cach_hieu", plain)
        # 15/12/2026: "mỗi khách nợ bao nhiêu" lúc ra tổng nợ, lúc ra phần đã trễ. Lời dặn ở `ghi_chu_bot`: `cach_hieu` chép được ra câu trả lời.
        both = "ghi cả tổng nợ no_vnd lẫn phần đã trễ tre_vnd"
        self.assertIn(both, inclusive["ghi_chu_bot"])
        self.assertNotIn(both, plain["ghi_chu_bot"])
        with self.assertRaises(verify.FillError):
            verify.fill("{t1.ghi_chu_bot}", [inclusive])

    def test_duplicate_route_validation_and_tool(self):
        self.assertEqual(validate_get("/api/v7/containers/duplicates", "offset=20"), ("find_duplicate_containers", {"offset": 20}))
        for query in ("offset=-1", "offset=1&offset=2", "q=x", "offset=1000000"):
            with self.assertRaises(ApiError):
                validate_get("/api/v7/containers/duplicates", query)
        self.data["/api/v7/containers/duplicates"] = {"total": 21, "next_offset": 20,
            "items": [{"container": "FAKE-A", "customers": 2, "trips": 3, "note": "PRIVATE"}]}
        result = self.run_tool("container_trung", {})
        self.assertEqual(result["so_container"], 21)
        self.assertEqual(result["bo_qua_tiep"], 20)
        self.assertNotIn("PRIVATE", str(result))

    def test_month_end_totals_tool_maps_rows_and_checks_the_range(self):
        """TONG-NO-THANG-01: mặc định tới tháng này; khoảng sai báo mã rõ trước khi gọi API."""
        self.assertEqual(validate_get("/api/v7/month-end-totals", "from=2026-01-01&to=2026-06-01"),
                         ("get_month_end_totals", {"from": "2026-01-01", "to": "2026-06-01"}))
        row = {"month": "2026-11-01", "prior_months_vnd": "900", "charges_vnd": "300", "received_vnd": "200",
               "end_of_month_vnd": "1000", "receivable_vnd": "1100", "receivable_customers": 3, "credit_vnd": "-100",
               "credit_customers": 1}
        self.data["/api/v7/month-end-totals"] = {"from": "2026-11-01", "to": "2026-12-01", "current_month": "2026-12-01",
                                                 "months": [row, {**row, "month": "2026-12-01"}]}
        result = self.run_tool("no_cuoi_thang", {"tu": "2026-11"})
        self.assertEqual(self.api.calls[-1], ("/api/v7/month-end-totals", {"from": "2026-11-01", "to": "2026-12-01"}))
        self.assertEqual((result["tu"], result["den"], result["thang_hien_tai"]), ("2026-11", "2026-12", "2026-12"))
        self.assertEqual(result["theo_thang"][0], {
            "thang": "2026-11", "no_cuoi_thang_vnd": "1100", "so_khach_con_no": 3, "tra_du_vnd": "100", "so_khach_tra_du": 1,
            "so_du_rong_vnd": "1000", "so_du_dau_thang_vnd": "900", "phat_sinh_vnd": "300", "da_thu_vnd": "200"})
        self.run_tool("no_cuoi_thang", {})
        self.assertEqual(self.api.calls[-1], ("/api/v7/month-end-totals", {"to": "2026-12-01"}))
        calls = len(self.api.calls)
        for args, code in (({"den": "2027-01"}, "thang_chua_toi"), ({"tu": "2026-12", "den": "2026-11"}, "khoang_thang_sai_toi_da_36"),
                           ({"tu": "2023-11", "den": "2026-11"}, "khoang_thang_sai_toi_da_36")):
            result, error = tools.run(self.ctx, "no_cuoi_thang", args)
            self.assertEqual((error, result.get("loi")), (True, code), args)
        self.assertEqual(len(self.api.calls), calls, "bad ranges never reach the API")
        self.assertFalse(tools.run(self.ctx, "no_cuoi_thang", {"tu": "2023-12", "den": "2026-11"})[1], "36 months allowed")


if __name__ == "__main__":
    unittest.main()
