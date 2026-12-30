"""GET /api/v7/revenue (DOANH-THU-01): đọc `doanh-thu.json`, lọc theo năm, chỉ quản lý."""

import json
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_ledger_api as api  # noqa: E402
import v7_revenue as revenue  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402

NOW = datetime.fromisoformat("2026-11-20T10:00:00+07:00")
ROWS = [{"customer_id": 1, "month": "2025-12", "goods": "chuoi", "route": "bien", "conts": 1, "unpriced": 0, "amount_vnd": "5"},
        {"customer_id": 2, "month": "2026-01", "goods": None, "route": None, "conts": 0, "unpriced": 0, "amount_vnd": "7"}]
FILE = {"version": 1, "checked_at": "2026-11-20T09:05:00+07:00", "books": {"1": "FAKE A", "2": "FAKE B"}, "rows": ROWS}


class RevenueApiTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "doanh-thu.json"
        env = mock.patch.dict("os.environ", {"WEBDEBIT_REVENUE_PATH": str(self.path)})
        env.start()
        self.addCleanup(env.stop)

    def write(self, data=FILE):
        self.path.write_text(json.dumps(data), encoding="utf-8")

    def test_only_the_asked_year_and_its_books(self):
        self.write()
        body = revenue.handle_get("", NOW)
        self.assertEqual((body["year"], body["state"], body["years"], body["rows"], body["books"]),
                         ("2026", "ok", ["2025", "2026"], ROWS[1:], {"2": "FAKE B"}))
        body = revenue.handle_get("year=2025", NOW)
        self.assertEqual((body["rows"], body["books"]), (ROWS[:1], {"1": "FAKE A"}))
        self.assertEqual(revenue.handle_get("year=2024", NOW)["rows"], [])

    def test_january_opens_the_year_just_finished(self):
        self.write()
        def opened(now, query=""):
            body = revenue.handle_get(query, datetime.fromisoformat(now))
            return body["year"], body["years"], len(body["rows"])
        self.assertEqual(opened("2027-01-01T08:00:00+07:00"), ("2026", ["2025", "2026", "2027"], 1))
        self.assertEqual(opened("2027-01-01T08:00:00+07:00", "year=2027"), ("2027", ["2025", "2026", "2027"], 0))
        self.assertEqual(opened("2027-02-01T08:00:00+07:00")[0], "2027")
        self.assertEqual(opened("2029-01-05T08:00:00+07:00")[0], "2029", "năm trước không có số thì mở năm nay")
        # 23:30 giờ UTC ngày 31/12 đã là 1/1 ở Việt Nam.
        self.assertEqual(opened("2026-12-31T23:30:00+00:00")[1][-1], "2027")

    def test_old_missing_or_broken_file_is_said(self):
        self.assertEqual({k: revenue.handle_get("", NOW)[k] for k in ("state", "rows", "books", "checked_at", "years")},
                         {"state": "none", "rows": [], "books": {}, "checked_at": None, "years": ["2026"]})
        self.path.write_text("{", encoding="utf-8")
        self.assertEqual(revenue.handle_get("", NOW)["state"], "none")
        self.write({**FILE, "checked_at": "2026-11-19T09:05:00+07:00"})
        self.assertEqual(revenue.handle_get("", NOW)["state"], "stale")

    def test_bad_year(self):
        for query in ("year=2027", "year=26", "year=2026&x=1", "x=1"):
            with self.subTest(query=query), self.assertRaises(ApiError) as caught:
                revenue.handle_get(query, NOW)
            self.assertEqual(caught.exception.code, "INVALID_YEAR")

    def test_route_and_page(self):
        self.write()
        runner = mock.Mock()
        status, body = api.handle("GET", "/api/v7/revenue?year=2025", {"Host": "127.0.0.1:8780"}, b"", runner, port=8780, host="127.0.0.1", actor="nguoi@test")
        self.assertEqual((status, body["rows"]), (200, ROWS[:1]))
        runner.run.assert_not_called()
        for name in ("/doanh-thu.html", "/doanh-thu-model.js", "/doanh-thu-ui.js", "/doanh-thu.css"):
            self.assertIn(name, api.ASSETS)


if __name__ == "__main__":
    unittest.main()
