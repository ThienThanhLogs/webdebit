"""Các khối màn mới của bot (HOI-MAN-01 mục 4, mục 2 của danh sách còn thiếu): thẻ số có dòng phụ và tô đỏ, thanh chia phần (tuổi
nợ), nợ tăng giảm có kiểm đầu + tăng − giảm = cuối, màn nhiều khối; bộ kiểm của API nhận đúng khuôn, chặn khuôn sai. Dữ liệu giả."""

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_hoi_man  # noqa: E402
from zalo_bot import man  # noqa: E402

BOARD = {"trang": "Tổng quan", "link": "/dashboard-v7.html", "du_lieu_luc": "2026-11-22T15:00:00+07:00",
         "tong_no_vnd": "2418600000", "qua_han_vnd": "862300000", "qua_han_lau_vnd": "391500000", "so_khach_qua_han": 9,
         "theo_han": [{"tier": "not_due", "receivable_vnd": "900000000"}, {"tier": "due_this_month", "receivable_vnd": "656300000"},
                      {"tier": "late_1_2", "receivable_vnd": "470800000"}, {"tier": "late_3_6", "receivable_vnd": "291500000"},
                      {"tier": "late_over_6", "receivable_vnd": "100000000"}],
         "khach_no_nhieu_nhat": [{"name": "KHACH AN", "outstanding_vnd": "482600000", "oldest_open_month": "2026-06"}]}
RATIO = {"ti_le_phan_tram": "35,7"}
MONTH = {"trang": "Sổ khách", "link": "/so-khach-v7-live.html?customer=7&month=2026-11", "thang": "2026-11",
         "thang_nay": {"month": "2026-11-01", "prior_months_vnd": "120000000", "charges_vnd": "152600000",
                       "received_vnd": "90000000", "end_of_month_vnd": "182600000"},
         "phieu_thu": [{"date": "2026-11-05", "method": "THU TIỀN", "amount_vnd": "50000000"},
                       {"date": "2026-11-20", "method": "CẤN TRỪ", "amount_vnd": "40000000"}]}
CARDS = {"loai": "the_so", "tieu_de": "Rủi ro", "o": [
    {"cho": "t1.qua_han_vnd", "nhan": "Quá hạn", "muc": "xau",
     "phu": [{"cho": "t2.ti_le_phan_tram", "nhan": "tổng nợ"}, {"cho": "t1.so_khach_qua_han", "nhan": "khách quá hạn"}]},
    {"cho": "t1.tong_no_vnd", "nhan": "Tổng nợ", "muc": "thuong"}]}
AGING = {"loai": "chong", "tieu_de": "Tuổi nợ cả sổ", "o": [
    {"cho": f"t1.theo_han.{i}.receivable_vnd", "nhan": name}
    for i, name in enumerate(["Chưa tới hạn", "Đến hạn tháng này", "Trễ 1–2 tháng", "Trễ 3–6 tháng", "Trễ trên 6 tháng"])]}
FLOW = {"loai": "thac", "tieu_de": "Nợ tháng 11", "o": [
    {"cho": "t1.thang_nay.prior_months_vnd", "nhan": "Nợ các tháng trước", "vai": "dau"},
    {"cho": "t1.thang_nay.charges_vnd", "nhan": "Phát sinh trong tháng", "vai": "tang"},
    {"cho": "t1.thang_nay.received_vnd", "nhan": "Thu trong tháng", "vai": "giam"},
    {"cho": "t1.thang_nay.end_of_month_vnd", "nhan": "Nợ cuối tháng", "vai": "cuoi"}]}


class BlockTests(unittest.TestCase):
    def test_cards_carry_a_sub_line_from_the_results_and_a_red_tone(self):
        screen, reply = man.build(CARDS, [BOARD, RATIO])
        self.assertEqual(screen["o"], [
            {"nhan": "Quá hạn", "kieu": "tien", "gia_tri": 862300000, "muc": "xau",
             "phu": [{"nhan": "tổng nợ", "kieu": "ti_le", "gia_tri": "35,7"}, {"nhan": "khách quá hạn", "kieu": "so", "gia_tri": 9}]},
            {"nhan": "Tổng nợ", "kieu": "tien", "gia_tri": 2418600000}])
        self.assertEqual(reply["so_o"], 2)
        self.assertEqual(v7_hoi_man.clean_man(screen), screen)

    def test_stack_takes_list_elements_and_refuses_mixed_or_negative_parts(self):
        screen, _ = man.build(AGING, [BOARD])
        self.assertEqual([(c["kieu"], c["gia_tri"]) for c in screen["o"]][:2], [("tien", 900000000), ("tien", 656300000)])
        self.assertEqual(v7_hoi_man.clean_man(screen), screen)
        mixed = {**AGING, "o": [*AGING["o"][:2], {"cho": "t1.so_khach_qua_han", "nhan": "Khách"}]}
        self.assertTrue(man.build(mixed, [BOARD])[1]["loi"].startswith("chong_sai_kieu"))
        negative = {**BOARD, "theo_han": [{"receivable_vnd": "-5"}, {"receivable_vnd": "9"}]}
        two = {**AGING, "o": AGING["o"][:2]}
        self.assertTrue(man.build(two, [negative])[1]["loi"].startswith("chong_so_am"))
        self.assertIsNone(v7_hoi_man.clean_man({**screen, "o": [{**screen["o"][0], "gia_tri": -1}, *screen["o"][1:]]}))

    def test_flow_must_add_up_from_opening_to_closing(self):
        screen, _ = man.build(FLOW, [MONTH])
        self.assertEqual([(c["vai"], c["gia_tri"]) for c in screen["o"]],
                         [("dau", 120000000), ("tang", 152600000), ("giam", 90000000), ("cuoi", 182600000)])
        self.assertEqual(screen["mo"], "/so-khach-v7-live.html?customer=7&month=2026-11")
        self.assertEqual(v7_hoi_man.clean_man(screen), screen)
        wrong_sign = {**FLOW, "o": [FLOW["o"][0], {**FLOW["o"][1], "vai": "giam"}, *FLOW["o"][2:]]}
        self.assertTrue(man.build(wrong_sign, [MONTH])[1]["loi"].startswith("thac_khong_khop"))
        missing = {**FLOW, "o": [FLOW["o"][0], FLOW["o"][1], FLOW["o"][3]]}
        self.assertTrue(man.build(missing, [MONTH])[1]["loi"].startswith("thac_khong_khop"))
        roles = {**FLOW, "o": [FLOW["o"][1], *FLOW["o"][1:]]}
        self.assertTrue(man.build(roles, [MONTH])[1]["loi"].startswith("vai_sai"))
        blank = {**MONTH, "thang_nay": {**MONTH["thang_nay"], "charges_vnd": None}}
        self.assertTrue(man.build(FLOW, [blank])[1]["loi"].startswith("thac_can_tien"))
        self.assertIsNone(v7_hoi_man.clean_man({**screen, "o": [*screen["o"][:-1], {**screen["o"][-1], "gia_tri": 1}]}))

    def test_receipt_method_is_text_on_a_table(self):
        screen, _ = man.build({"loai": "bang", "tieu_de": "Phiếu thu tháng 11", "nguon": "t1.phieu_thu", "cot": [
            {"truong": "date", "nhan": "Ngày"}, {"truong": "method", "nhan": "Hình thức"}, {"truong": "amount_vnd", "nhan": "Số tiền"}]},
            [MONTH])
        self.assertEqual(screen["dong"][1], ["20/11/2026", "CẤN TRỪ", 40000000])

    def test_many_blocks_in_one_call_take_the_footer_of_the_first(self):
        args = {"loai": "nhieu", "tieu_de": "Rủi ro công nợ", "khoi": [CARDS, AGING, {
            "loai": "bang", "tieu_de": "Khách nợ nhiều nhất", "nguon": "t1.khach_no_nhieu_nhat",
            "cot": [{"truong": "name", "nhan": "Khách"}, {"truong": "outstanding_vnd", "nhan": "Còn nợ"}]}]}
        screen, reply = man.build(args, [BOARD, RATIO])
        self.assertEqual(([b["loai"] for b in screen["khoi"]], reply["khoi"]), (["the_so", "chong", "bang"],) * 2)
        self.assertEqual((screen["mo"], screen["nguon"]), ("/dashboard-v7.html", "Tổng quan · dữ liệu lúc 15:00 22/11/2026"))
        self.assertEqual(v7_hoi_man.clean_man(screen), screen)
        broken = {**args, "khoi": [CARDS, {**AGING, "o": AGING["o"][:1]}]}
        self.assertTrue(man.build(broken, [BOARD, RATIO])[1]["loi"].startswith("khoi_2: so_o_sai"))
        for khoi in ([CARDS], [CARDS] * 5, [CARDS, args]):
            self.assertIsNotNone(man.build({**args, "khoi": khoi}, [BOARD, RATIO])[1].get("loi"))
        self.assertIsNone(v7_hoi_man.clean_man({**screen, "khoi": [screen, screen["khoi"][0]]}), "màn nhiều khối không lồng nhau")

    def test_side_by_side_puts_the_first_half_left_and_needs_matching_halves(self):
        other = {**MONTH, "link": "/so-khach-v7-live.html?customer=9&month=2026-11",
                 "thang_nay": {**MONTH["thang_nay"], "end_of_month_vnd": "40000000"}}
        side = {"loai": "the_so", "o": [{"cho": "t1.thang_nay.end_of_month_vnd", "nhan": "Nợ cuối tháng"}]}
        args = {"loai": "nhieu", "tieu_de": "So sánh hai khách", "canh": True,
                "khoi": [side | {"tieu_de": "Khách A"}, FLOW, side | {"tieu_de": "Khách B", "o": [{**side["o"][0], "cho": "t2.thang_nay.end_of_month_vnd"}]},
                         {**FLOW, "o": [{**c, "cho": c["cho"].replace("t1.", "t2.")} for c in FLOW["o"]]}]}
        other["thang_nay"] = {**other["thang_nay"], "prior_months_vnd": "0", "charges_vnd": "130000000"}
        screen, reply = man.build(args, [MONTH, other])
        self.assertIs(screen["canh"], True)
        self.assertEqual([(b["tieu_de"], b["loai"]) for b in screen["khoi"]],
                         [("Khách A", "the_so"), ("Nợ tháng 11", "thac"), ("Khách B", "the_so"), ("Nợ tháng 11", "thac")])
        self.assertEqual((screen["khoi"][0]["o"][0]["gia_tri"], screen["khoi"][2]["o"][0]["gia_tri"]), (182600000, 40000000))
        self.assertIsNone(screen["mo"], "hai sổ khác nhau thì không có một nút Mở trang chung")
        self.assertEqual((reply["khoi"], reply["canh"]), (["the_so", "thac", "the_so", "thac"], True))
        self.assertEqual(v7_hoi_man.clean_man(screen), screen)
        same, _ = man.build({**args, "khoi": [args["khoi"][0], args["khoi"][0]]}, [MONTH, other])
        self.assertEqual(same["mo"], MONTH["link"], "hai bên cùng một sổ thì giữ nút Mở trang")
        for khoi in ([args["khoi"][0], FLOW], args["khoi"][:3], [args["khoi"][0], FLOW, FLOW, args["khoi"][0]]):
            self.assertTrue(man.build({**args, "khoi": khoi}, [MONTH, other])[1]["loi"].startswith("canh_lech"), khoi)
        self.assertTrue(man.build({**args, "canh": "co"}, [MONTH, other])[1]["loi"].startswith("canh_sai"))
        self.assertNotIn("canh", man.build({**args, "canh": False}, [MONTH, other])[0])
        for bad in ({**screen, "canh": False}, {**screen, "canh": 1}, {**screen, "khoi": screen["khoi"][:3]},
                    {**screen, "khoi": [screen["khoi"][0], screen["khoi"][1], screen["khoi"][1], screen["khoi"][0]]}):
            self.assertIsNone(v7_hoi_man.clean_man(bad), bad.get("canh"))

    def test_screen_too_large_is_refused(self):
        long = {**BOARD, "khach_no_nhieu_nhat": [{"name": "K" * 190 + str(i), "outstanding_vnd": i} for i in range(50)]}
        block = {"loai": "bang", "tieu_de": "x", "nguon": "t1.khach_no_nhieu_nhat",
                 "cot": [{"truong": "name", "nhan": f"c{i}"} for i in range(6)]}
        screen, reply = man.build({"loai": "nhieu", "tieu_de": "x", "khoi": [block, block]}, [long])
        self.assertIsNone(screen)
        self.assertTrue(reply["loi"].startswith("man_qua_lon"))

    def test_api_refuses_unknown_keys_and_tones(self):
        screen, _ = man.build(CARDS, [BOARD, RATIO])
        card = screen["o"][0]
        for bad in ({**card, "muc": "do"}, {**card, "mau": "x"}, {**card, "phu": [card["phu"][0]] * 3},
                    {**card, "phu": [{**card["phu"][0], "gia_tri": "36.1%"}]}):
            self.assertIsNone(v7_hoi_man.clean_man({**screen, "o": [bad]}), bad)


if __name__ == "__main__":
    unittest.main()
