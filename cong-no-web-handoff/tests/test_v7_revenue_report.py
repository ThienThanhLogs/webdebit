"""Doanh thu cả năm (DOANH-THU-01): cách chia Phát sinh theo loại hàng, đường; cách đếm cont. Mọi dữ liệu là giả."""

import datetime as dt
import json
import os
import sys
import tempfile
import unittest
from collections import defaultdict
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_booking_check as check  # noqa: E402
import v7_revenue_report as report  # noqa: E402
from v7_book_match import targets  # noqa: E402

VN = dt.timezone(dt.timedelta(hours=7))
NOW = dt.datetime(2026, 11, 20, 9, 5, tzinfo=VN)


def trip(id, cont, day, amount, month=None, **more):
    return {"id": id, "status": "confirmed", "container": cont, "event_date": day, "month": f"{month or day[:7]}-01",
            "unit_price_vnd": amount, "amount_vnd": amount, **more}


def legacy(id, cont, day, counted, month=None, vat=None, unit="x"):
    return {"id": id, "kind": "trip", "vat_vnd": vat, "current": {"container": cont, "event_date": day, "month": f"{month or day[:7]}-01",
            "unit_price_vnd": counted if unit == "x" else unit, "counted_vnd": counted}}


def book(id, name, charges, trips=(), legacy_rows=(), mode="CANG", commodity=None):
    ledger = {"trips": list(trips), "legacy_rows": list(legacy_rows), "months": [{"month": f"{m}-01", "charges_vnd": str(v)} for m, v in charges.items()]}
    return {"id": id, "name": name, "transport_mode": mode, "commodity": commodity, "trips": targets(ledger), "money": report.ledger_money(ledger)}


def sea(cont, day, owner="KHACH A", goods="CHUỐI", kind=None, line=2):
    return {"container": cont, "event_date": day, "customer_name": owner, "booking": "BK", "source_row": line, "status": "READY",
            "commodity": goods, "durian_type": kind}


def road(cont, day, owner="KHACH A", goods="SẦU RIÊNG", kind="fresh", line=2):
    return {"container": cont, "event_date": day, "owner": owner, "plate": "51C-1", "source_row": line, "status": "READY",
            "commodity": goods, "durian_type": kind}


class RevenueTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = Path(folder.name)
        self.out = self.dir / "booking-web.json"

    def run_check(self, books, sea_rows=(), road_rows=()):
        paths = []
        # Hai bản chụp booking không được trống (SEA_EMPTY, ROAD_EMPTY): mỗi bản thêm một chuyến của khách không có sổ.
        for name, rows in (("snapshot.json", [*sea_rows, sea("ZZZU9999999", "2026-10-30", owner="KHACH Z")]),
                           ("road.json", [*road_rows, road("ZZZU8888888", "2026-10-30", owner="KHACH Z")])):
            path = self.dir / name
            path.write_text(json.dumps({"rows": rows, "sha256": "x", "runner": {"created_at": NOW.isoformat()}}), encoding="utf-8")
            paths.append(path)
        return check.run_web_safely(books, self.out, *paths, NOW)

    def report(self, books, sea_rows=(), road_rows=()):
        line = self.run_check(books, sea_rows, road_rows)
        self.assertNotIn("error", line)
        data = json.loads((self.dir / report.FILE).read_text(encoding="utf-8"))
        self.assertEqual(line["revenue"], {"rows": len(data["rows"])})
        # Bất biến chính: cộng mọi dòng của một sổ, một tháng bằng đúng Phát sinh của sổ.
        total = defaultdict(int)
        for row in data["rows"]:
            total[row["customer_id"], row["month"]] += int(row["amount_vnd"])
        for item in books:
            for month, charges in item["money"]["charges"].items():
                self.assertEqual(total[item["id"], month], charges, (item["id"], month))
        return data

    def cells(self, data):
        return {(r["customer_id"], r["month"], r["goods"], r["route"]): (r["conts"], r["unpriced"], int(r["amount_vnd"])) for r in data["rows"]}

    def test_goods_and_route_come_from_the_paired_booking(self):
        books = [book(1, "KHACH A", {"2026-10": 100, "2026-11": 7}, [
            trip(1, "AAAU1000001", "2026-10-01", "10"), trip(2, "AAAU1000002", "2026-10-02", "20"), trip(3, "AAAU1000003", "2026-10-03", "30"),
            trip(4, "AAAU1000004", "2026-10-04", "40"), trip(5, "AAAU1000005", "2026-11-04", "7")])]
        data = self.report(books, [sea("AAAU1000001", "2026-10-01"), sea("AAAU1000002", "2026-10-02", goods="SẦU RIÊNG", kind="frozen", line=3),
                                   sea("AAAU1000003", "2026-10-03", goods="SẦU RIÊNG", line=4), sea("AAAU1000005", "2026-11-04", goods="KHÁC", line=5)],
                           [road("AAAU1000004", "2026-10-04")])
        self.assertEqual(self.cells(data), {(1, "2026-10", "chuoi", "bien"): (1, 0, 10), (1, "2026-10", "sau_dong", "bien"): (1, 0, 20),
                                            (1, "2026-10", "sau", "bien"): (1, 0, 30), (1, "2026-10", "sau_tuoi", "bo"): (1, 0, 40),
                                            (1, "2026-11", "khac", "bien"): (1, 0, 7)})
        self.assertEqual((data["books"], data["checked_at"]), ({"1": "KHACH A"}, NOW.isoformat(timespec="seconds")))

    def test_without_booking_the_book_decides_and_durian_kind_is_not_guessed(self):
        books = [book(1, "KHACH A", {"2026-10": 5}, [trip(1, "AAAU1000001", "2026-10-01", "5")], commodity="Sầu riêng", mode="BO"),
                 book(2, "KHACH B", {"2026-10": 6}, [trip(2, "BBBU1000001", "2026-10-01", "6")], commodity="Xoài"),
                 book(3, "KHACH C", {"2026-10": 8}, [trip(3, "CCCU1000001", "2026-10-01", "8")], commodity="Xoài"),
                 book(4, "KHACH D", {"2026-10": 9}, [trip(4, "DDDU1000001", "2026-10-01", "9")], mode=None)]
        data = self.report(books, [sea("CCCU1000001", "2026-10-01", owner="KHACH C", goods="(CHƯA GHI)")])
        self.assertEqual([(r["customer_id"], r["goods"]) for r in data["rows"]], [(1, "sau"), (2, "xoai"), (3, "xoai"), (4, "chua_ghi")],
                         "booking để trống tên hàng thì theo mặt hàng của sổ")
        self.assertEqual(data["rows"][0]["route"], "bo")

    def test_money_without_a_container_stays_apart_and_the_month_still_adds_up(self):
        books = [book(1, "KHACH A", {"2026-10": 1000 + 80 + 25 - 5, "2026-09": 12}, [trip(1, "AAAU1000001", "2026-10-01", "1000"),
                 trip(2, "VAT", "2026-10-31", "80"), trip(3, "", "2026-10-31", "25")])]   # còn -5 là điều chỉnh cả tháng; 12 của tháng 9 không có chuyến
        cells = self.cells(self.report(books, [sea("AAAU1000001", "2026-10-01")]))
        self.assertEqual(cells, {(1, "2026-10", "chuoi", "bien"): (1, 0, 1000), (1, "2026-10", None, None): (0, 0, 100), (1, "2026-09", None, None): (0, 0, 12)})

    def test_a_trip_written_twice_counts_one_container_but_keeps_the_money(self):
        books = [book(1, "KHACH A", {"2026-10": 90}, [trip(1, "AAAU1000001", "2026-10-01", "50"), trip(2, "AAAU1000001", "2026-10-03", "30"),
                                                      trip(3, "AAAU1000001", "2026-10-20", "10")]),   # 17 ngày sau: chuyến khác
                 book(2, "KHACH B", {"2026-10": 50}, [trip(4, "AAAU1000001", "2026-10-01", "50")])]   # sổ khác ghi cùng chuyến
        cells = self.cells(self.report(books, [sea("AAAU1000001", "2026-10-01")]))
        self.assertEqual(sum(conts for conts, _, _ in cells.values()), 2)
        self.assertEqual(sum(amount for _, _, amount in cells.values()), 140, "tiền ghi hai lần vẫn nằm trong Phát sinh nên không bỏ")

    def test_two_booking_trips_of_one_container_both_count(self):
        books = [book(1, "KHACH A", {"2026-10": 30}, [trip(1, "AAAU1000001", "2026-10-01", "10"), trip(2, "AAAU1000001", "2026-10-15", "20")])]
        cells = self.cells(self.report(books, [sea("AAAU1000001", "2026-10-01"), sea("AAAU1000001", "2026-10-15", line=3)]))
        self.assertEqual(cells, {(1, "2026-10", "chuoi", "bien"): (2, 0, 30)})

    def test_unpriced_trips_are_counted_and_flagged_zero_price_is_a_price(self):
        books = [book(1, "KHACH A", {"2026-10": 540}, [trip(1, "AAAU1000001", "2026-10-01", None), trip(2, "AAAU1000002", "2026-10-02", "0")],
                      [legacy(7, "AAAU1000003", "2026-10-03", "500", vat="40"), legacy(8, "AAAU1000004", "2026-10-04", "0", unit=None),
                       legacy(9, "AAAU1000005", "2026-10-05", "0")])]
        cells = self.cells(self.report(books, [sea(f"AAAU100000{n}", f"2026-10-0{n}", line=n + 1) for n in range(1, 6)]))
        self.assertEqual(cells, {(1, "2026-10", "chuoi", "bien"): (5, 2, 540)}, "VAT của dòng sổ gốc đi cùng cont")

    def test_month_is_the_debt_month_not_the_trip_date(self):
        books = [book(1, "KHACH A", {"2026-11": 10}, [trip(1, "AAAU1000001", "2026-10-31", "10", month="2026-11")])]
        self.assertEqual(self.cells(self.report(books, [sea("AAAU1000001", "2026-10-31")])), {(1, "2026-11", "chuoi", "bien"): (1, 0, 10)})

    def test_failure_keeps_the_booking_result_and_the_last_file(self):
        books = [book(1, "KHACH A", {"2026-10": 10}, [trip(1, "AAAU1000001", "2026-10-01", "10")])]
        self.report(books, [sea("AAAU1000001", "2026-10-01")])
        path = self.dir / report.FILE
        good = path.read_text(encoding="utf-8")
        with mock.patch("sys.stderr"), mock.patch.object(report, "build", side_effect=KeyError("KHACH A")):
            line = self.run_check(books, [sea("AAAU1000001", "2026-10-01")])
        self.assertEqual((line["revenue"], line["web_rows"], path.read_text(encoding="utf-8")), ({"error": "KeyError"}, 1, good))
        self.assertNotIn("KHACH", json.dumps(line), "dòng in ra không có tên sổ")
        if os.name == "posix":
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)


if __name__ == "__main__":
    unittest.main()
