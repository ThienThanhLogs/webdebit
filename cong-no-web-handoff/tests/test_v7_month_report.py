"""GET /api/v7/report/month (BAO-CAO-THANG-01): ghép chuyến web với dòng Sheet, đếm theo khách và biển/bộ. Dữ liệu giả."""

import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))
import v7_ledger_api as api
import v7_month_missing as missing
import v7_month_report as report
from v7_api_validate import ApiError

NOW = datetime.fromisoformat("2026-11-16T10:30:00+07:00")


def row(tab, cont, status, family="BIEN", date=None, booking=None, amount=None, block="2026-10", line=1):
    return {"tab": tab, "row": line, "block": block, "cont": cont, "family": family, "amount_vnd": amount, "date": date,
            "status": status, **({"booking": {"date": booking, "owner": "CHU HANG", "ref": "BK"}} if booking else {})}


OCTOBER = [
    row("KHACH A", "AAAU1000001", "khop", date="2026-10-03", booking="2026-10-03", amount="90000000"),
    row("KHACH A", "AAAU1000002", "khop", date="2026-10-04", booking="2026-10-04", amount="80000000"),
    row("KHACH A COPY", "AAAU1000001", "chep", date="2026-10-03"),
    row("KHACH A", "BBBU1000003", "khong_ngay", amount="7000000"),
    row("KHACH B", "CCCU1000004", "khop", family="BO", date="2026-10-12", booking="2026-10-12", amount="50000000"),
    row("KHACH B", "DDDU1000005", "thieu", family="BO", booking="2026-10-20"),
    row(None, "EEEU1000006", "thieu", booking="2026-10-21"),
]
FILE = {"version": 1, "checked_at": "2026-11-16T10:09:00+07:00", "start": "2025-12", "end": "2026-11",
        "before_book": {"2026-10": 2}, "months": {"2026-10": OCTOBER}}
WEB = {"month": "2026-10-01",
       "books": [{"id": 1, "name": "KHACH A", "commodity": "Dừa", "transport_mode": "CANG"},
                 {"id": 2, "name": "KHACH  B", "commodity": None, "transport_mode": "BO"},
                 {"id": 3, "name": "KHACH C", "commodity": "Sầu riêng", "transport_mode": "CANG"}],
       "trips": [{"customer_id": 1, "date": "2026-10-05", "container": "aaau 1000001", "source": "web"},   # lệch 2 ngày: vẫn ghép
                 {"customer_id": 1, "date": "2026-09-29", "container": "ZZZU1000009", "source": "web"},   # ngoài tháng: không đếm
                 {"customer_id": 2, "date": "2026-10-12", "container": "CCCU1000004", "source": "legacy"},
                 {"customer_id": 3, "date": "2026-10-15", "container": "FFFU1000007", "source": "web"}]}


class MonthReportTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = Path(folder.name)
        patcher = mock.patch.dict(os.environ, {"WEBDEBIT_MACHINE_DIR": str(self.dir)})
        patcher.start()
        self.addCleanup(patcher.stop)

    def write(self, data=FILE):
        (self.dir / "booking-report.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")

    def test_counts_by_customer_and_family(self):
        body = report.build("2026-10", json.loads(json.dumps(FILE)), WEB, NOW)
        self.assertEqual((body["state"], body["before_book"], body["current"]), ("ok", 2, False))
        total = body["totals"]["ALL"]
        self.assertEqual((total["booking"], total["sheet"], total["web"], total["thieu"]), (5, 3, 3, 2))
        self.assertEqual((body["totals"]["BIEN"]["booking"], body["totals"]["BO"]["booking"]), (3, 2))
        people = {item["name"] or item["owner"]: item for item in body["customers"]}
        a = people["KHACH A"]
        self.assertEqual((a["book_id"], a["commodity"], a["families"]), (1, "Dừa", ["BIEN"]))
        self.assertEqual((a["booking"], a["sheet"], a["web"], a["web_thieu"], a["khong_ngay"]), (2, 2, 1, 1, 1))
        self.assertEqual(a["amount_vnd"], "177000000", "chuyến và dòng không ngày, không có bản chép")
        b = people["KHACH B"]   # tên sổ web có hai khoảng trắng vẫn ghép
        self.assertEqual((b["book_id"], b["booking"], b["sheet"], b["web"], b["thieu"]), (2, 2, 1, 1, 1))
        c = people["KHACH C"]
        self.assertEqual((c["booking"], c["sheet"], c["web"], c["chi_web"], c["rows"][0]["status"]), (0, 0, 1, 1, "chi_web"))
        self.assertEqual(people["KHACH A COPY"]["chep"], 1)
        self.assertEqual(people["CHU HANG"]["name"], None, "chuyến booking chưa rõ sổ: gom theo chủ hàng")
        self.assertEqual(body["customers"][0]["issues"] > 0, True, "khách có lệch lên đầu")

    def test_undated_sheet_row_does_not_take_the_web_trip_of_a_dated_row(self):
        rows = [row("KHACH T", "SEGU1000008", "khong_ngay", amount="57000000"),
                row("KHACH T", "SEGU1000008", "khop", date="2026-10-07", booking="2026-10-07", amount="49500000", block="2026-11")]
        web = {"books": [{"id": 5, "name": "KHACH T", "commodity": None, "transport_mode": "CANG"}],
               "trips": [{"customer_id": 5, "date": "2026-10-07", "container": "SEGU1000008", "source": "web"}]}
        body = report.build("2026-10", {**FILE, "months": {"2026-10": rows}}, web, NOW)
        tank = body["customers"][0]
        self.assertEqual((tank["web"], tank["web_thieu"], tank["khong_ngay"]), (1, 0, 1))
        self.assertEqual([r["status"] for r in tank["rows"] if r.get("web")], ["khop"])

    def test_booking_trip_not_on_sheet_takes_the_web_trip_of_any_book(self):
        """BAO-CAO-THANG-02: Sheet chưa ghi thì tab chỉ là sổ đoán; máy đặt chuyến theo mặt hàng/chủ hàng ở sổ khác."""
        rows = [row("KHACH A", "MOVU1000001", "thieu", booking="2026-10-10", block=None, line=None),   # web ở sổ C, lệch 1 ngày
                row("KHACH A", "MOVU1000002", "thieu", booking="2026-10-11", block=None, line=None),   # không sổ nào có
                row("KHACH A", "STAY1000003", "khop", date="2026-10-12", booking="2026-10-12", amount="1")]   # Sheet đã ghi: giữ sổ
        web = {"books": WEB["books"],
               "trips": [{"customer_id": 3, "date": "2026-10-11", "container": "MOVU1000001", "source": "web"},
                         {"customer_id": 3, "date": "2026-10-12", "container": "STAY1000003", "source": "web"}]}
        body = report.build("2026-10", {**FILE, "months": {"2026-10": rows}}, web, NOW)
        people = {item["name"]: item for item in body["customers"]}
        moved = next(r for r in people["KHACH C"]["rows"] if r["cont"] == "MOVU1000001")
        self.assertEqual((moved["status"], moved["web"]["date"], moved["guess_tab"], moved["book_id"]), ("thieu", "2026-10-11", "KHACH A", 3))
        self.assertEqual((people["KHACH C"]["booking"], people["KHACH C"]["web"], people["KHACH C"]["chi_web"]), (1, 2, 1),
                         "dòng Sheet đã ghi không đổi sổ: chuyến web ở sổ khác vẫn là chỉ có trên web")
        a = people["KHACH A"]
        self.assertEqual((a["booking"], a["web"], a["web_thieu"], a["thieu_web"], a["web_chua"]), (2, 0, 1, 1, 2))
        total = body["totals"]["ALL"]
        self.assertEqual((total["booking"], total["web"], total["web_chua"], total["chi_web"]), (3, 2, 2, 1))

    def test_month_outside_the_report_and_missing_file_show_web_only(self):
        body = report.build("2025-10", FILE, WEB, NOW)
        self.assertEqual((body["state"], body["totals"]["ALL"]["booking"], body["totals"]["ALL"]["sheet"]), ("outside", None, None))
        body = report.build("2026-10", None, WEB, NOW)
        self.assertEqual((body["state"], body["totals"]["ALL"]["web"]), ("none", 3))

    def test_old_report_is_stale(self):
        old = {**FILE, "checked_at": "2026-11-16T07:09:00+07:00"}
        self.assertEqual(report.build("2026-10", old, WEB, NOW)["state"], "stale")

    def request(self, target, web=WEB):
        runner = mock.Mock()
        runner.run.return_value = web
        status, body = api.handle("GET", target, {"Host": "127.0.0.1:8780"}, b"", runner, port=8780, host="127.0.0.1", actor="nguoi@test")
        return status, body, runner

    def test_route_reads_the_file_and_the_month_from_the_database(self):
        self.write()
        status, body, runner = self.request("/api/v7/report/month?month=2026-10")
        self.assertEqual((status, body["month"], body["totals"]["ALL"]["booking"]), (200, "2026-10", 5))
        runner.run.assert_called_once_with("get_trip_month", {"month": "2026-10-01"}, "nguoi@test")
        with mock.patch.object(report, "datetime") as clock:
            clock.now.return_value, clock.fromisoformat = NOW, datetime.fromisoformat
            _, body, runner = self.request("/api/v7/report/month")
        self.assertEqual(body["month"], "2026-11", "không chọn tháng thì là tháng hiện tại giờ VN")
        for bad in ("month=2026-13", "month=2026-1", "month=2099-01", "month=2026-10&x=1", "x=1"):
            with self.subTest(bad=bad), self.assertRaises(ApiError) as caught:
                self.request(f"/api/v7/report/month?{bad}")
            self.assertEqual(caught.exception.code, "INVALID_MONTH")

    def test_page_and_scripts_are_served(self):
        for name in ("/bao-cao-thang.html", "/bao-cao-thang-model.js", "/bao-cao-thang-ui.js", "/bao-cao-thang.css"):
            with self.subTest(name=name):
                self.assertIn(name, api.ASSETS)


# R2 của specs/go-ma-theo-sheet-so-no.md: báo cáo sổ web ↔ booking (đã thôi Sheet sổ nợ). Dòng chuyến web mang mã sổ.
def web_row(cont, status, date=None, booking=None, book=1, tab="KHACH A"):
    return {**row(tab, cont, status, date=date, booking=booking, line=f"trip:{cont[-1]}"), "customer_id": book}


WEB_OCTOBER = [
    web_row("AAAU1000001", "khop", date="2026-10-03", booking="2026-10-03"),
    web_row("AAAU1000002", "lech_ngay", date="2026-10-20", booking="2026-10-05"),     # web ghi lệch 15 ngày
    web_row("AAAU1000003", "khong_booking", date="2026-10-10"),
    web_row("AAAU1000004", "khop", date="2026-10-12", booking="2026-10-12"),          # chuyến web xóa sau lượt so
    web_row("DDDU1000008", "khong_ngay"),
    row(None, "BBBU1000005", "thieu", booking="2026-10-21", line=None),               # không sổ nào có
    row("KHACH A", "CCCU1000006", "thieu", booking="2026-10-22", line=None),          # web ghi sau lượt so
]
WEB_FILE = {**FILE, "compare": "web", "months": {"2026-10": WEB_OCTOBER}}
WEB_NOW = {"books": WEB["books"],
           "trips": [{"customer_id": 1, "date": "2026-10-03", "container": "AAAU1000001", "source": "web"},
                     {"customer_id": 1, "date": "2026-10-20", "container": "AAAU1000002", "source": "web"},
                     {"customer_id": 1, "date": "2026-10-10", "container": "AAAU1000003", "source": "legacy"},
                     {"customer_id": 1, "date": "2026-10-22", "container": "CCCU1000006", "source": "web"},
                     {"customer_id": 3, "date": "2026-10-15", "container": "FFFU1000007", "source": "web"}]}


class WebModeTests(unittest.TestCase):
    """Đã thôi Sheet sổ nợ (WEB-CHINH-01): chỉ so booking với sổ web."""

    setUp, write, request = MonthReportTests.setUp, MonthReportTests.write, MonthReportTests.request

    def test_file_follows_the_debt_sheet_switch(self):
        marker = self.dir / "debt-sheet-off"
        with mock.patch("v7_book_match.DEBT_SHEET_OFF_PATH", str(marker)):
            self.assertEqual(report.path(), self.dir / "booking-report.json", "chưa thôi Sheet: như cũ")
            marker.write_text("2026-12-01\n", encoding="utf-8")
            self.assertEqual(report.path(), self.dir / "booking-report-web.json")

    def test_counts_booking_against_the_web_only(self):
        body = report.build("2026-10", json.loads(json.dumps(WEB_FILE)), WEB_NOW, NOW)
        self.assertEqual((body["state"], body["compare"]), ("ok", "web"))
        people = {item["name"] or item["owner"]: item for item in body["customers"]}
        a = people["KHACH A"]
        status = {r["cont"]: (r["status"], (r.get("web") or {}).get("date")) for r in a["rows"]}
        self.assertEqual(status["AAAU1000002"], ("lech_ngay", "2026-10-20"), "chuyến web lệch ngày lấy lại theo chính ngày web")
        self.assertEqual(status["AAAU1000004"], ("khop", None), "chuyến web xóa sau lượt so: web chưa có")
        self.assertEqual(status["CCCU1000006"], ("thieu", "2026-10-22"), "chuyến booking web vừa ghi sau lượt so")
        self.assertEqual((a["book_id"], a["booking"], a["sheet"], a["web"], a["web_chua"]), (1, 4, None, 4, 1))
        self.assertEqual(a["issues"], 4, "web chưa có, booking không có, lệch ngày, không ngày")
        c = people["KHACH C"]
        self.assertEqual((c["chi_web"], c["issues"]), (1, 0), "chuyến web ghi sau lượt so chỉ chờ lượt sau, không là cần xem")
        self.assertEqual((people["CHU HANG"]["web_chua"], people["CHU HANG"]["issues"]), (1, 1))
        total = body["totals"]["ALL"]
        self.assertEqual((total["booking"], total["sheet"], total["web"], total["web_chua"]), (5, None, 5, 2))
        self.assertNotIn("compare", report.build("2026-10", json.loads(json.dumps(FILE)), WEB, NOW), "báo cáo Sheet không đổi")

    def test_booking_ahead_of_today_waits_for_its_day(self):
        """BC-01 (audit 17/12/2026, P2): chuyến booking chưa tới ngày máy tự ghi khi tới ngày, vẫn đếm ở "web chưa có" nhưng không là cần xem."""
        rows = [web_row("AAAU1000001", "thieu", booking="2026-10-15"), web_row("AAAU1000002", "thieu", booking="2026-10-16"),
                web_row("AAAU1000003", "thieu", booking="2026-10-17"), web_row("AAAU1000004", "khong_booking", date="2026-10-17")]
        now = datetime(2026, 10, 16, 23, 30, tzinfo=report.v7_machine.VN)
        web = {"books": WEB["books"], "trips": [{"customer_id": 1, "date": "2026-10-17", "container": "AAAU1000004", "source": "web"}]}
        a = report.build("2026-10", {**WEB_FILE, "months": {"2026-10": rows}}, web, now)["customers"][0]
        self.assertEqual((a["web_chua"], a["cho_ngay"], a["issues"]), (3, 1, 3), "hôm nay và trước đó vẫn là cần xem; số chênh gốc giữ nguyên")
        self.assertEqual([r["cont"] for r in a["rows"] if r.get("cho_ngay")], ["AAAU1000003"])
        later = report.build("2026-10", {**WEB_FILE, "months": {"2026-10": json.loads(json.dumps(rows))}}, web, now + timedelta(hours=1))
        self.assertEqual((later["totals"]["ALL"]["cho_ngay"], later["customers"][0]["issues"]), (0, 4), "tới ngày mà web chưa có thì lên cần xem")

    def test_new_web_trip_counts_in_the_family_of_its_book(self):
        """BC-01: chuyến ghi sau lượt so vào sổ chưa khai cảng/bộ vẫn vào ô Biển hay Bộ như lượt so kế tiếp sẽ xếp, để hai ô cộng bằng Tổng."""
        books = [{"id": 1, "name": "KHACH A", "commodity": "Dừa", "transport_mode": None}, {"id": 2, "name": "KHACH B BỘ", "commodity": None},
                 {"id": 3, "name": "Hàng bộ đường Đường bộ", "commodity": None}, {"id": 4, "name": "BÁN CƯỚC 2026", "commodity": None},
                 {"id": 5, "name": "KHACH C BỘ", "commodity": None, "transport_mode": "CANG"}]
        trips = [{"customer_id": book["id"], "date": "2026-10-15", "container": f"FAMU100000{book['id']}", "source": "web"} for book in books]
        body = report.build("2026-10", {**WEB_FILE, "months": {"2026-10": []}}, {"books": books, "trips": trips}, NOW)
        total = body["totals"]
        self.assertEqual([total[key]["web"] for key in ("BIEN", "BO", "ALL")], [2, 2, 5], "sổ bán cước không là biển hay bộ; trang ghi chú phần này")
        self.assertEqual({item["name"]: item["families"] for item in body["customers"]},
                         {"KHACH A": ["BIEN"], "KHACH B BỘ": ["BO"], "Hàng bộ đường Đường bộ": ["BO"], "BÁN CƯỚC 2026": [], "KHACH C BỘ": ["BIEN"]})

    def test_late_web_date_is_a_date_gap_not_a_missing_trip(self):
        rows = [web_row("LATU1000009", "lech_ngay", date="2026-11-10", booking="2026-10-30")]   # web ghi sang tháng sau 11 ngày
        body = report.build("2026-10", {**WEB_FILE, "months": {"2026-10": rows}}, {"books": WEB["books"], "trips": []}, NOW)
        a = body["customers"][0]
        self.assertEqual((a["lech_ngay"], a["web_chua"], a["issues"]), (1, 0, 1), "chỉ đếm một lần, là lệch ngày")
        self.assertEqual(missing.missing_rows(body), [], "danh sách web chưa có cùng luật với bảng tổng")

    def test_undated_web_trip_that_booking_matched_is_on_the_web(self):
        """Dòng sổ gốc không ghi ngày: lượt so ghép được với booking (khớp), nhưng get_trip_month không trả chuyến không ngày nên lúc
        mở trang không lấy lại được. Đo 23/12/2026: 169 chuyến tháng 7 và 26 chuyến tháng 5 bị báo "web chưa có" vì vậy."""
        rows = [web_row("NODA1000001", "khop", booking="2026-10-05"), web_row("GONE1000002", "khop", date="2026-10-06", booking="2026-10-06"),
                web_row("MISS1000003", "thieu", booking="2026-10-07"), web_row("NODA1000004", "khop", booking="2026-10-31")]
        body = report.build("2026-10", {**WEB_FILE, "months": {"2026-10": rows}}, {"books": WEB["books"], "trips": []}, NOW)
        a = body["customers"][0]
        self.assertEqual((a["booking"], a["web"], a["web_chua"], a["cho_ngay"]), (4, 2, 2, 0))
        self.assertEqual({r["cont"] for r in missing.missing_rows(body)}, {"GONE1000002", "MISS1000003"}, "danh sách cùng luật với bảng tổng")
        self.assertEqual(body["totals"]["ALL"]["web_chua"], 2)
        self.assertTrue(all(r.get("web") is None for r in a["rows"]), "không bịa ngày hay tiền cho chuyến không ngày")
        sheet = report.build("2026-10", {**FILE, "months": {"2026-10": [row("KHACH A", "NODA1000001", "khop", booking="2026-10-05")]}},
                             {"books": WEB["books"], "trips": []}, NOW)
        self.assertEqual(sheet["customers"][0]["web_chua"], 1, "báo cáo Sheet: dòng khớp là dòng Sheet, web vẫn có thể chưa có")

    def test_route_reads_the_web_report_once_the_sheet_is_off(self):
        self.write()
        (self.dir / "booking-report-web.json").write_text(json.dumps(WEB_FILE, ensure_ascii=False), encoding="utf-8")
        marker = self.dir / "debt-sheet-off"
        with mock.patch("v7_book_match.DEBT_SHEET_OFF_PATH", str(marker)):
            _, body, _ = self.request("/api/v7/report/month?month=2026-10", WEB_NOW)
            self.assertEqual((body.get("compare"), body["totals"]["ALL"]["sheet"]), (None, 3), "chưa thôi Sheet: đọc báo cáo Sheet")
            marker.write_text("2026-12-01\n", encoding="utf-8")
            _, body, _ = self.request("/api/v7/report/month?month=2026-10", WEB_NOW)
            self.assertEqual((body["compare"], body["totals"]["ALL"]["web_chua"]), ("web", 2))

    def test_web_report_carries_trip_prices_and_the_month_charges_of_each_book(self):
        """BAO-CAO-THANG-03: chuyến web kèm giá như dòng chuyến Sổ khách, khách kèm Phát sinh tháng của sổ (get_month_customers)."""
        self.write()
        (self.dir / "booking-report-web.json").write_text(json.dumps(WEB_FILE, ensure_ascii=False), encoding="utf-8")
        priced = {"status": "confirmed", "debt_month": "2026-10-01", "unit_price_vnd": "1000000", "other_fee_vnd": None, "amount_vnd": "1000000"}
        web = {**WEB_NOW, "trips": [{**WEB_NOW["trips"][0], **priced}, *WEB_NOW["trips"][1:]]}
        month = {"month": "2026-10-01", "customers": [{"customer_id": 1, "charges_vnd": "1250000"}]}
        runner = mock.Mock()
        ledger = {"trips": [ledger_trip("GIAU0000051", "2026-09-27", "250000")], "legacy_rows": []}
        runner.run.side_effect = lambda name, payload, actor: {"get_month_customers": month, "get_ledger": ledger}.get(name, web)
        marker = self.dir / "debt-sheet-off"
        marker.write_text("2026-12-01\n", encoding="utf-8")
        with mock.patch("v7_book_match.DEBT_SHEET_OFF_PATH", str(marker)):
            _, body = api.handle("GET", "/api/v7/report/month?month=2026-10", {"Host": "127.0.0.1:8780"}, b"", runner, port=8780,
                                 host="127.0.0.1", actor="nguoi@test")
        runner.run.assert_any_call("get_month_customers", {"month": "2026-10-01"}, "nguoi@test")
        people = {item["name"] or item["owner"]: item for item in body["customers"]}
        self.assertEqual((people["KHACH A"]["charges_vnd"], people["KHACH C"]["charges_vnd"], people["CHU HANG"]["charges_vnd"]),
                         ("1250000", "0", None), "sổ không có trong danh sách tháng là 0; chủ hàng chưa có sổ là không có số")
        self.assertEqual([(t["cont"], t["date"], t["amount_vnd"]) for t in people["KHACH A"]["khac_ngay"]], [("GIAU0000051", "2026-09-27", "250000")],
                         "Phát sinh hơn tiền các dòng: chuyến ngày tháng khác được gửi kèm giá")
        trips = {r["cont"]: r.get("web") for r in people["KHACH A"]["rows"]}
        self.assertEqual(trips["AAAU1000001"], {"date": "2026-10-03", "source": "web", **priced})
        self.assertEqual(trips["AAAU1000002"], {"date": "2026-10-20", "source": "web"}, "DB chưa có giá: chỉ ngày và nguồn")
        sheet = report.build("2026-10", json.loads(json.dumps(FILE)), WEB, NOW)
        self.assertNotIn("charges_vnd", sheet["customers"][0], "báo cáo Sheet không có tiền sổ web")


# BAO-CAO-THANG-04: sổ giả cho các chuyến nằm trong Phát sinh mà danh sách theo ngày không trả.
def ledger_trip(cont, day, amount, **extra):
    return {"month": "2026-10-01", "event_date": day, "container": cont, "status": "confirmed", "unit_price_vnd": amount, "other_fee_vnd": None,
            "amount_vnd": amount, **extra}


def legacy_trip(cont, day, unit, counted, month="2026-10-01"):
    return {"kind": "trip", "month": month, "current": {"event_date": day, "container": cont, "unit_price_vnd": unit, "other_fee_vnd": None, "counted_vnd": counted}}


class OtherDayTripTests(unittest.TestCase):
    """BAO-CAO-THANG-04: chuyến không ghi ngày và chuyến ngày tháng khác nằm trong Phát sinh thì phải thấy được cả chuyến."""

    def pick(self, trips=(), legacy=()):
        rows = report.other_day_trips({"trips": list(trips), "legacy_rows": list(legacy)}, "2026-10")
        return [(row["cont"], row["date"], row["amount_vnd"]) for row in rows]

    def test_undated_and_other_month_trips_come_with_their_price(self):
        self.assertEqual(self.pick(
            [ledger_trip("GIAU 000001-1", "2026-09-28", "200"), ledger_trip("GIAU0000012", "2026-10-05", "300")],
            [legacy_trip("GIAU0000013", None, "100", "100"), legacy_trip("GIAU0000014", "2026-10-09", "400", "400"),
             {"kind": "receipt", "month": "2026-10-01", "current": None}]),
            [("GIAU0000011", "2026-09-28", "200"), ("GIAU0000013", None, "100")], "chuyến có ngày trong tháng đã ở danh sách theo ngày")

    def test_other_debt_months_rejected_trips_and_fee_rows_stay_out(self):
        self.assertEqual(self.pick(
            [ledger_trip("GIAU0000021", None, "5", month="2026-09-01"), ledger_trip("GIAU0000022", None, "5", status="rejected"),
             ledger_trip("", "2026-10-03", None, amount_vnd="50", other_fee_vnd="50")],
            [legacy_trip("GIAU0000023", None, "5", "5", month="2026-11-01"), legacy_trip(None, None, None, "60")]), [])

    def test_missing_price_is_not_zero_and_a_trip_without_container_counts(self):
        self.assertEqual(self.pick(
            [ledger_trip("GIAU0000031", None, None), ledger_trip("GIAU0000032", "2026-09-30", None), ledger_trip(None, "2026-10-04", "70")],
            [legacy_trip("GIAU0000033", None, None, "0")]),
            [("", "2026-10-04", "70"), ("GIAU0000031", None, None), ("GIAU0000033", None, None)],
            "chưa giá là None; chuyến ngày tháng khác chưa giá đã hiện ở tháng của nó")

    def test_undated_trip_owed_in_another_month_prices_its_booking_row(self):
        ledger = {"trips": [], "legacy_rows": [legacy_trip("GIAU0000061", None, "7", "7", month=f"2026-{m}-01") for m in ("07", "11", "12")]
                  + [legacy_trip("GIAU0000062", None, "8", "8"), legacy_trip("GIAU0000062", None, "9", "9", month="2026-11-01")]}
        rows = report.other_day_trips(ledger, "2026-10", ["GIAU0000061", "GIAU0000062", "GIAU0000063"])
        self.assertEqual([(row["cont"], row["debt_month"], row["amount_vnd"]) for row in rows],
                         [("GIAU0000061", "2026-11-01", "7"), ("GIAU0000062", "2026-10-01", "8")], "tháng nợ gần nhất; đã có chuyến tháng này thì thôi")

    def test_only_books_that_do_not_add_up_are_read(self):
        def item(book, charges, rows):
            return {"book_id": book, "charges_vnd": charges, "rows": rows}

        def priced(day, amount, debt="2026-10-01"):
            return {"web": {"date": day, "debt_month": debt, "amount_vnd": amount}}
        body = {"month": "2026-10", "customers": [
            item(1, "100", [priced("2026-10-02", "100"), priced("2026-10-03", None), priced("2026-10-04", "9", "2026-09-01")]),
            item(2, "108", [priced("2026-10-02", "100")]), item(3, "0", [{"cont": "GIAU0000041", "web": None, "web_khong_ngay": True}]), item(None, None, [{"web": None}])]}
        read = []
        report.add_other_days(body, {1, 2, 3}, lambda book: read.append(book) or {"trips": [ledger_trip("GIAU0000041", None, "8")], "legacy_rows": []})
        self.assertEqual(read, [2, 3])
        self.assertEqual([len(row.get("khac_ngay", ())) for row in body["customers"]], [0, 1, 1, 0])


# BAO-CAO-THANG-02: dữ liệu giả cho MissingReasonTests.
MISS_ROWS = [row("KHACH A", "REUS1000001", "thieu", booking="2026-11-04"), row("KHACH A", "NOBK1000002", "thieu", booking="2026-11-05"),
             row("KHACH A", "MISM1000003", "thieu", booking="2026-11-06"), row("KHACH A", "NEWT1000004", "thieu", booking="2026-11-07"),
             row("KHACH A", "LOCK1000005", "khop", date="2026-09-08", booking="2026-09-08"),
             row("KHACH B", "ROAD1000006", "thieu", family="BO", booking="2026-11-09"),
             row("KHACH B", "ROAD1000007", "thieu", family="BO", booking="2026-11-10"),
             row("KHACH A", "GONE1000008", "thieu", booking="2026-11-11"), row("KHACH A", "SOON1000009", "thieu", booking="2026-11-20")]
MISS_SEA = {("REUS1000001", "2026-11-04"): {"status": "READY", "customer_id": 1, "book_match": "COMMODITY_OK"},
            ("NOBK1000002", "2026-11-06"): {"status": "READY", "customer_id": None, "book_match": None},   # lệch 1 ngày vẫn là dòng này
            ("MISM1000003", "2026-11-06"): {"status": "READY", "customer_id": 1, "book_match": "COMMODITY_MISMATCH"},
            ("NEWT1000004", "2026-11-07"): {"status": "READY", "customer_id": 1, "book_match": "COMMODITY_OK"},
            ("LOCK1000005", "2026-09-08"): {"status": "READY", "customer_id": 1, "book_match": "COMMODITY_OK"}}
MISS_ROAD = ({("ROAD1000006", "2026-11-09"): {"customer_id": 2}}, {("ROAD1000007", "2026-11-10"): "NO_TAB"})
MISS_LEDGER = {1: {"customer_id": 1, "today_month": "2026-11-01", "month_locks": [{"month": "2026-09-01", "locked": True}]},
               2: {"customer_id": 2, "today_month": "2026-11-01"}}
MISS_PROJECTION = {1: {"items": [{"container": "NEWT1000004", "event_date": "2026-11-07", "sync_state": "NEW"},
                                 {"container": "LOCK1000005", "event_date": "2026-09-08", "sync_state": "NEW"}],
                       "waiting_items": [{"container": "REUS1000001", "event_date": "2026-11-04", "sync_state": "WAITING",
                                          "sync_reason": "CONTAINER_REUSED_OR_CHANGED"}]},
                   2: {"items": [{"container": "ROAD1000006", "event_date": "2026-11-09", "sync_state": "CONFLICT", "sync_reason": "MONTH_DIFFERS"}]}}


class MissingReasonTests(unittest.TestCase):
    """BAO-CAO-THANG-02: GET /api/v7/report/month/missing, lý do máy chưa đưa chuyến booking vào web. Dữ liệu giả."""

    def body(self):
        return report.build("2026-11", {**FILE, "months": {"2026-11": MISS_ROWS}}, {"books": WEB["books"][:2], "trips": []}, NOW)

    def test_each_trip_gets_the_reason_the_machine_sees(self):
        rows = missing.missing_rows(self.body())
        self.assertEqual(len(rows), 9, "mọi chuyến booking không có chuyến web, kể cả dòng Sheet đã ghi")
        with mock.patch.object(missing, "_sea_queue", return_value=MISS_SEA), \
                mock.patch.object(missing, "_road_queue", return_value=MISS_ROAD), \
                mock.patch.object(missing, "_project", side_effect=lambda r, a, book, road: (MISS_LEDGER[book], MISS_PROJECTION[book])) as project:
            out = {item["cont"]: (item["reason"], item["machine_book"]) for item in missing.explain(rows, None, "nguoi@test", "2026-11-16")}
        self.assertEqual(out, {
            "REUS1000001": ("CONTAINER_REUSED_OR_CHANGED", 1), "NOBK1000002": ("NO_BOOK", None),
            "MISM1000003": ("COMMODITY_MISMATCH", 1), "NEWT1000004": ("NEXT_RUN", 1), "LOCK1000005": ("MONTH_LOCKED", 1),
            "ROAD1000006": ("NEEDS_REVIEW", 2), "ROAD1000007": ("ROAD_NO_TAB", None),
            "GONE1000008": ("NOT_IN_SOURCE", None), "SOON1000009": ("FUTURE", None)})
        self.assertEqual(sorted((call.args[2], call.args[3]) for call in project.call_args_list), [(1, False), (2, True)],
                         "mỗi sổ chiếu một lần")

    def test_empty_queue_does_not_imply_another_date(self):
        trip = {"container": "TEST1000001", "event_date": "2026-12-21"}
        for trips in ([], [trip]):
            with self.subTest(trips=trips):
                reason = missing._from_projection({"trips": trips}, {"items": []}, trip["container"], trip["event_date"])
                self.assertEqual(reason, "NOT_IN_QUEUE")

    def test_a_trip_someone_dismissed_is_not_asked_again(self):
        ledger = MISS_LEDGER[1]
        for state in ({"sync_state": "NEW"}, {"sync_state": "CONFLICT", "sync_reason": "AMBIGUOUS_MATCH"}):
            item = {"container": "LOCK1000005", "event_date": "2026-09-08", **state}
            self.assertEqual(missing._from_projection(ledger, {"items": [{**item, "closed": True}]}, "LOCK1000005", "2026-09-08"), "DISMISSED")
            self.assertNotEqual(missing._from_projection(ledger, {"items": [item]}, "LOCK1000005", "2026-09-08"), "DISMISSED")

    def test_a_crossed_out_row_does_not_hide_the_live_row_of_the_same_day(self):
        # BOOKING-GACH-01: hai dòng cùng container cùng ngày, dòng sau bị gạch; bảng tra theo (container, ngày) phải giữ dòng còn sống.
        rows = [{"container": "BOTH1000001", "event_date": "2026-12-04", "status": status, "customer_id": book} for status, book in (("READY", 1), ("CANCELLED", 2))]
        runner = mock.Mock(run=mock.Mock(return_value={"customers": []}))
        with mock.patch.object(missing.sheet, "cached_load", return_value={}), \
                mock.patch.object(missing.sheet, "build_queue", return_value={"items": rows}):
            self.assertEqual({key: row["customer_id"] for key, row in missing._sea_queue(runner, "t").items()}, {("BOTH1000001", "2026-12-04"): 1})

    def test_a_broken_source_or_book_leaves_unknown_not_a_guess(self):
        rows = missing.missing_rows(self.body())
        with mock.patch.object(missing, "_sea_queue", side_effect=ValueError("Sheet snapshot unavailable")), \
                mock.patch.object(missing, "_road_queue", return_value=MISS_ROAD), \
                mock.patch.object(missing, "_project", side_effect=ApiError(503, "X", "x")):
            out = {item["cont"]: item["reason"] for item in missing.explain(rows, None, "nguoi@test", "2026-11-16")}
        self.assertEqual((out["REUS1000001"], out["ROAD1000006"], out["ROAD1000007"]), ("UNKNOWN", "UNKNOWN", "ROAD_NO_TAB"))

    def test_route(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        Path(folder.name, "booking-report.json").write_text(json.dumps({**FILE, "months": {"2026-11": MISS_ROWS[:1]}}), encoding="utf-8")
        runner = mock.Mock()
        runner.run.return_value = {"books": WEB["books"][:1], "trips": []}
        with mock.patch.dict(os.environ, {"WEBDEBIT_MACHINE_DIR": folder.name}), \
                mock.patch.object(missing, "explain", side_effect=lambda rows, *_: [{**r, "reason": "X"} for r in rows]):
            status, body = api.handle("GET", "/api/v7/report/month/missing?month=2026-11", {"Host": "127.0.0.1:8780"}, b"", runner,
                                      port=8780, host="127.0.0.1", actor="nguoi@test")
        self.assertEqual((status, body["month"], [(r["cont"], r["reason"], r["owner"]) for r in body["rows"]]),
                         (200, "2026-11", [("REUS1000001", "X", "CHU HANG")]))
        with self.assertRaises(ApiError) as caught:
            api.handle("GET", "/api/v7/report/month/missing?month=2099-01", {"Host": "127.0.0.1:8780"}, b"", runner,
                       port=8780, host="127.0.0.1", actor="nguoi@test")
        self.assertEqual(caught.exception.code, "INVALID_MONTH")


if __name__ == "__main__":
    unittest.main()
