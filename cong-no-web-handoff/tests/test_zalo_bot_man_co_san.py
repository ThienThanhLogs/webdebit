"""Màn có sẵn (`man_co_san`, HERMES-WEB-01 mục 7): một lần gọi của Hermes web tự tra bằng công cụ của bot và dựng màn theo công
thức cố định; kết quả nối vào phiên như lần tra của model, dùng lại kết quả đã có, gợi ý chữ có chỗ trống điền được, màn qua bộ
kiểm của API và ghim lại được. API giả, dữ liệu giả."""

import io
import json
import sys
import tempfile
import unittest
import urllib.parse
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_hoi  # noqa: E402
from test_zalo_bot_hermes import TOTALS, FakeHermes  # noqa: E402
from test_zalo_bot_model import ADMIN, NOW, Opener  # noqa: E402
from zalo_bot import (  # noqa: E402
    budget,
    ghim,
    hermes,
    hermes_tools,
    man_co_san,
    tools,
    verify,
    webapi,
)


def _debtor(ident, name, tiers, risk, commodity):
    total = sum(tiers)
    return {"customer_id": ident, "name": name, "outstanding_vnd": str(total), "tiers_vnd": [str(v) for v in tiers],
            "overdue_vnd": str(sum(tiers[2:])), "long_overdue_vnd": str(sum(tiers[3:])), "risk": risk, "commodity": commodity,
            "transport_mode": None, "oldest_open_month": "2026-05", "last_receipt_date": "2026-11-05", "last_receipt_exact": True,
            "pay_days": 17, "months": []}


def _ledger(total, november):
    return {"total_outstanding_vnd": total, "trips": [], "receipts": [], "adjustments": [], "month_locks": [], "today_month": "2026-11-01",
            "months": [{"month": "2026-10-01", "prior_months_vnd": "300000000", "charges_vnd": "80000000", "received_vnd": "30000000",
                        "end_of_month_vnd": "350000000"}, {"month": "2026-11-01", **november}]}


def _book(rows):
    return {"summary": {"total_vnd": str(sum(int(r["amount_vnd"]) for r in rows)), "count": len(rows), "undated_count": 0},
            "days": [{"date": r["date"], "total_vnd": r["amount_vnd"], "rows": [r]} for r in rows]}


PAID = {"customer_id": 7, "date": "2026-11-05", "method": "THU TIỀN", "amount_vnd": "40000000"}
DATA = {
    "/api/v7/customers": {"customers": [{"id": 7, "name": "KHACH A", "display_name": "Khách A"}, {"id": 9, "name": "Khách B"},
                                        {"id": 11, "name": "Khách C"}, {"id": 13, "name": "Khách D"}]},
    "/api/v7/dashboard": {"receivable": {"total_vnd": "500000000", "customers": 3}, "today": {}, "todo": {},
                          "top_debtors": [{"customer_id": 7, "name": "Khách A", "outstanding_vnd": "350000000", "oldest_open_month": "2026-05"},
                                          {"customer_id": 9, "name": "Khách B", "outstanding_vnd": "100000000", "oldest_open_month": "2026-09"}]},
    "/api/v7/dashboard/debt": {
        "receivable_vnd": "500000000",
        "customers": [_debtor(7, "Khách A", [100000000, 50000000, 80000000, 70000000, 50000000], "high", "Dừa"),
                      _debtor(9, "Khách B", [60000000, 20000000, 20000000, 0, 0], "watch", "Dừa"),
                      _debtor(11, "Khách C", [50000000, 0, 0, 0, 0], "ok", "Gạo")],
        "due_tiers": [{"tier": tier, "receivable_vnd": str(value)} for tier, value in
                      zip(("not_due", "due_this_month", "late_1_2", "late_3_6", "late_over_6"),
                          (210000000, 70000000, 100000000, 70000000, 50000000), strict=True)],
        "summary": {"overdue_vnd": "220000000", "long_overdue_vnd": "120000000", "overdue_customers": 2, "high_customers": 1,
                    "high_overdue_vnd": "200000000"}},
    "/api/v7/ledger?customer=7": _ledger("350000000", {"prior_months_vnd": "350000000", "charges_vnd": "40000000",
                                                       "received_vnd": "40000000", "end_of_month_vnd": "350000000"}),
    "/api/v7/ledger?customer=9": _ledger("100000000", {"prior_months_vnd": "90000000", "charges_vnd": "20000000",
                                                       "received_vnd": "5000000", "end_of_month_vnd": "100000000"}),   # thác lệch
    "/api/v7/ledger?customer=13": {"total_outstanding_vnd": "-2000000"},
    "/api/v7/receipt-book?month=2026-11-01": _book([PAID, {**PAID, "customer_id": 9, "date": "2026-11-20", "amount_vnd": "30000000"}]),
    "/api/v7/receipt-book?month=2026-10-01": _book([{**PAID, "date": "2026-10-07", "amount_vnd": "25000000"}]),
    "/api/v7/receipt-book?month=2026-09-01": _book([]),
    "/api/v7/marks?customer=7": {"marks": [{"kind": "promise", "status": "missed", "on_date": "2026-11-15", "amount_vnd": "50000000",
                                            "paid_vnd": "0"}]},
    "/api/v7/marks?customer=9": {"marks": [{"kind": "promise", "status": "kept", "on_date": "2026-11-10", "amount_vnd": "5000000"}]},
    "/api/v7/receivables/matrix?year=2026": {"customers": [{"customer_id": 7, "months": {"9": "100000000", "11": "250000000"},
                                                            "total_year_vnd": "350000000", "oldest_open_month": "2026-09"}]},
    "/api/v7/month-end-totals?to=2026-11-01": {"from": "2025-12-01", "to": "2026-11-01", "current_month": "2026-11-01", "months": [
        {"month": f"2026-{m:02d}-01", "receivable_vnd": str(400000000 + m), "receivable_customers": 3, "credit_vnd": "0",
         "credit_customers": 0, "end_of_month_vnd": str(400000000 + m), "prior_months_vnd": "0", "charges_vnd": "0",
         "received_vnd": "0"} for m in (10, 11)]},
}


class BookOpener(Opener):
    """API giả của sổ đủ khuôn cho các mẫu; đếm lần gọi mỗi đường."""

    def __init__(self):
        super().__init__()
        self.calls = {}

    def open(self, request, timeout=None):
        parts = urllib.parse.urlsplit(request.full_url)
        key = parts.path + (f"?{parts.query}" if parts.query else "")
        if key in DATA:
            self.calls[key] = self.calls.get(key, 0) + 1
            return io.BytesIO(json.dumps(DATA[key]).encode("utf-8"))
        return super().open(request, timeout)


class TemplateTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.opener = BookOpener()
        self.sessions = hermes_tools.Sessions(clock=lambda: NOW)

    def open(self, seed=(), recipe=(), text_only=False):
        ctx = tools.Context(webapi.WebApi(opener=self.opener), ADMIN, now=NOW)
        return self.sessions.open(ctx, "hỏi", list(seed), list(recipe), [name for name, _args in recipe], text_only=text_only)

    def call(self, ticket, **args):
        return self.sessions.table()["man_co_san"][2]({**args, "phien": ticket})

    def built(self, ticket, **args):
        """Gọi một mẫu: màn phải dựng được, qua bộ kiểm của API, và gợi ý chữ điền được bằng kết quả của phiên."""
        reply = self.call(ticket, **args)
        held = self.sessions.get(ticket)
        self.assertTrue(reply["da_dung"], reply)
        self.assertEqual(v7_hoi.clean_man(held.man), held.man)
        self.assertEqual(len(held.recipe), len(held.results))
        verify.fill(reply["goi_y"], held.results)   # chỗ trống trong gợi ý trỏ đúng trường có thật
        return reply, held

    def test_each_template_builds_its_screen_in_one_call(self):
        cases = {
            "rui_ro": ({}, "nhieu", ["the_so", "chong", "bang"], ["tong_quan", "tinh", "tinh"]),
            "tinh_hinh_khach": ({"khach_id": 7}, "nhieu", ["the_so", "chong"], ["no_khach"]),
            "vi_sao_no_doi": ({"khach_id": 7, "thang": "2026-11"}, "nhieu", ["thac", "bang"], ["so_khach_thang", "bang_thu"]),
            "so_sanh_khach": ({"khach_id": 7, "khach_id_2": 9}, "nhieu", ["the_so", "chong", "the_so", "chong"], ["no_khach", "no_khach"]),
            "no_tung_thang": ({"khach_id": 7}, "cot", None, ["no_theo_thang"]),
            "no_cuoi_thang_khach": ({"khach_id": 7, "cac_thang": ["2026-11", "2026-10"]}, "cot", None, ["so_khach_thang"] * 2),
            "tuoi_no_so": ({}, "chong", None, ["tong_quan"]),
            "khach_no_nhieu_nhat": ({}, "bang", None, ["tong_quan"]),
            "no_theo_mat_hang": ({"chi_tiet": True}, "nhieu", ["cot", "bang"], ["tong_quan"]),
            "no_cty_theo_thang": ({}, "cot", None, ["no_cuoi_thang"]),
            "thu_nhieu_thang": ({"cac_thang": ["2026-10", "2026-11"]}, "cot", None, ["bang_thu"] * 2),
            "thu_tung_ngay": ({"thang": "2026-11"}, "cot", None, ["bang_thu"]),
            "hua_lo_hen": ({}, "bang", None, ["danh_sach_khach", "hua_tra", "hua_tra"]),
            "danh_sach_khach": ({"loc": "qua_han", "xep": "qua_han"}, "bang", None, ["danh_sach_khach"]),
        }
        self.assertEqual(set(cases), set(man_co_san.MAU), "mỗi mẫu có một ca")
        for mau, (args, loai, blocks, lookups) in cases.items():
            with self.subTest(mau=mau):
                ticket = self.open()
                reply, held = self.built(ticket, mau=mau, **args)
                self.assertEqual((held.man["loai"], reply.get("khoi")), (loai, blocks))
                self.assertEqual([name for name, _args in held.recipe], lookups)
                self.assertEqual(held.tools, ["man_co_san"])
                self.assertEqual(held.calls, 1, "một lần gọi, dù tra nhiều lần")
                self.assertEqual([item["ma"] for item in reply["ket_qua"]], [f"t{n}" for n in range(1, len(lookups) + 1)])
                self.assertEqual(self.sessions.get(ticket).man_args["loai"], loai)

    def test_late_list_shows_the_late_part(self):
        late_months = [{"month": "2026-05-01", "outstanding_vnd": "50000000"}, {"month": "2026-07-01", "outstanding_vnd": "70000000"},
                       {"month": "2026-11-01", "outstanding_vnd": "100000000"}]
        debt = DATA["/api/v7/dashboard/debt"]
        rows = [{**debt["customers"][0], "months": late_months}, *debt["customers"][1:]]
        with mock.patch.dict(DATA, {"/api/v7/dashboard/debt": {**debt, "customers": rows}}):
            reply, held = self.built(self.open(), mau="danh_sach_khach", tre_thang=3, so_sanh="gte")
        self.assertEqual([c["nhan"] for c in held.man["cot"]], ["Khách", "Còn nợ", "Đã trễ", "Quá hạn", "Nợ từ tháng"])
        self.assertEqual(held.man["dong"][0][:3], ["Khách A", 350000000, 120000000], "bằng long_overdue_vnd của khách")
        self.assertIn("nợ đã trễ {t1.tong_tre_khop_vnd}", reply["goi_y"])

    def test_screen_values_come_from_the_results(self):
        reply, held = self.built(self.open(), mau="rui_ro")
        cards, ages, table = held.man["khoi"]
        self.assertEqual([(c["nhan"], c["gia_tri"]) for c in cards["o"]],
                         [("Quá hạn", 220000000), ("Tổng nợ", 500000000), ("Trễ từ 3 tháng", 120000000)])
        self.assertEqual([p["gia_tri"] for p in cards["o"][0]["phu"]], ["44,0", 2])
        self.assertEqual([c["gia_tri"] for c in ages["o"]], [210000000, 70000000, 100000000, 70000000, 50000000])
        self.assertEqual(table["dong"][0], ["Khách A", 350000000, "05/2026"])
        self.assertIn("{t1.qua_han_vnd} ({t2.ti_le_phan_tram}% tổng nợ)", reply["goi_y"])
        _reply, held = self.built(self.open(), mau="hua_lo_hen")
        self.assertEqual(held.man["dong"], [["Khách A", "15/11/2026", 50000000, 0]])

    def test_results_already_in_the_question_are_reused(self):
        ctx = tools.Context(webapi.WebApi(opener=self.opener), ADMIN, now=NOW)
        seed, _error = tools.run(ctx, "no_khach", {"khach_id": 7})   # như lần tra sẵn "(sổ 7)"
        ticket = self.open([seed], [("no_khach", {"khach_id": 7})])
        reply, held = self.built(ticket, mau="tinh_hinh_khach", khach_id=7)
        self.assertEqual(reply["ket_qua"], [{"ma": "t1", "cong_cu": "no_khach", "da_co": True}])
        self.assertEqual(len(held.results), 1)
        self.assertIn("{t1.no_vnd}", reply["goi_y"])
        again = self.call(ticket, mau="so_sanh_khach", khach_id=7, khach_id_2=9)   # t1 dùng lại, chỉ tra khách 9
        self.assertEqual([(item["ma"], "da_co" in item) for item in again["ket_qua"]], [("t1", True), ("t2", False)])

    def test_fallback_screens_when_data_is_thin(self):
        reply, held = self.built(self.open(), mau="vi_sao_no_doi", khach_id=9, thang="2026-11")   # thác lệch: chỉ bảng phiếu
        self.assertEqual((held.man["loai"], held.man["tieu_de"]), ("bang", "Phiếu thu tháng 11/2026"))
        reply, held = self.built(self.open(), mau="vi_sao_no_doi", khach_id=9, thang="2026-10")   # không phiếu: chỉ thác
        self.assertEqual(held.man["loai"], "thac")
        reply, held = self.built(self.open(), mau="tinh_hinh_khach", khach_id=13)   # hết nợ: chỉ thẻ còn nợ
        self.assertEqual((held.man["loai"], [c["gia_tri"] for c in held.man["o"]]), ("the_so", [2000000]))
        self.assertIn("trả dư {t1.tra_du_vnd}", reply["goi_y"], "khách trả dư: không nói còn nợ số âm")
        self.assertNotIn("qua_han", reply["goi_y"])
        reply, held = self.built(self.open(), mau="so_sanh_khach", khach_id=7, khach_id_2=13)
        self.assertEqual(reply["khoi"], ["the_so", "the_so"])
        self.assertIn("còn nợ {t1.no_vnd}, {t2.ten} trả dư {t2.tra_du_vnd}", reply["goi_y"])

    def test_no_screen_when_nothing_fits_and_text_only_channel(self):
        ticket = self.open()
        reply = self.call(ticket, mau="thu_tung_ngay", thang="2026-09")
        self.assertEqual((reply["da_dung"], self.sessions.get(ticket).man), (False, None))
        self.assertTrue(reply["goi_y"].startswith(man_co_san.NO_SCREEN))
        zalo = self.open(text_only=True)
        reply = self.call(zalo, mau="rui_ro")
        held = self.sessions.get(zalo)
        self.assertEqual((reply["da_dung"], held.man, len(held.results)), (False, None, 3), "Zalo vẫn tra, không dựng màn")
        self.assertTrue(reply["goi_y"].startswith(man_co_san.TEXT_ONLY))

    def test_bad_arguments_and_tool_errors_are_plain_results(self):
        ticket = self.open()
        for args, code in (({"mau": "ve_tranh"}, "mau_sai"), ({"mau": "vi_sao_no_doi", "khach_id": 7}, "thieu_tham_so"),
                           ({"mau": "thu_nhieu_thang", "cac_thang": ["11/2026"]}, "cac_thang_sai"),
                           ({"mau": "thu_nhieu_thang", "cac_thang": [f"2026-0{m}" for m in range(1, 8)]}, "cac_thang_sai"),
                           ({"mau": "so_sanh_khach", "khach_id": 7, "khach_id_2": 7}, "hai_khach_trung"),
                           ({"mau": "tinh_hinh_khach", "khach_id": "7"}, "khach_id_sai")):
            with self.subTest(code=code):
                self.assertTrue(self.call(ticket, **args)["loi"].startswith(code))
        failed = self.call(ticket, mau="so_sanh_khach", khach_id=7, khach_id_2=0)
        self.assertEqual((failed["loi"], [item["ma"] for item in failed["ket_qua"]]), ("khach_id_sai", ["t1"]))
        self.assertIsNone(self.sessions.get(ticket).man)

    def test_list_columns_follow_the_filter(self):
        cols = man_co_san._list_columns
        self.assertEqual([c["truong"] for c in cols({})], ["ten", "no_vnd", "qua_han_vnd"])
        self.assertEqual([c["truong"] for c in cols({"xep": "lau_chua_tra", "mat_hang": "dừa"})],
                         ["ten", "no_vnd", "qua_han_vnd", "tra_lan_cuoi", "so_ngay_tu_lan_tra", "mat_hang"])
        self.assertEqual([c["truong"] for c in cols({"tre_thang": 3, "so_sanh": "gte"})],
                         ["ten", "no_vnd", "tre_vnd", "qua_han_vnd", "thang_no_cu_nhat"])
        self.assertEqual([c["truong"] for c in cols({"loc": "tre_lau"})], ["ten", "no_vnd", "qua_han_vnd", "qua_han_lau_vnd"])


class HermesAnswerTests(unittest.TestCase):
    def test_hermes_answer_with_a_template_screen_is_filled_and_can_be_pinned(self):
        tools.reset_cache()
        opener = BookOpener()
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        draft = "Quá hạn {t1.qua_han_vnd} ({t2.ti_le_phan_tram}% tổng nợ), trễ từ 3 tháng {t1.qua_han_lau_vnd}."
        fake = FakeHermes(sessions, [([("man_co_san", {"mau": "rui_ro"})], draft)], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=sessions,
                                         budget=budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "b.json", cap_usd=3),
                                         api=webapi.WebApi(opener=opener), model_name="claude-sonnet-5-5", clock=lambda: NOW, http=fake)
        out = answerer.answer(ADMIN, "rủi ro công nợ thế nào", link_base="", screens=True)
        self.assertEqual((out.outcome, out.tools, out.man["tieu_de"]), ("answered", ["man_co_san"], "Rủi ro công nợ"))
        self.assertIn("220.000.000", out.text)
        self.assertEqual([name for name, _args in out.recipe], ["tong_quan", "tinh", "tinh"])
        recipe = ghim.recipe_of(out)
        self.assertIsNotNone(recipe, "màn mẫu ghim được như màn model dựng")
        tools.reset_cache()
        screen, names, _results = ghim.replay(webapi.WebApi(opener=BookOpener()), ADMIN, None, recipe, NOW)
        self.assertEqual((names, screen), (["tong_quan", "tinh", "tinh"], out.man))


if __name__ == "__main__":
    unittest.main()
