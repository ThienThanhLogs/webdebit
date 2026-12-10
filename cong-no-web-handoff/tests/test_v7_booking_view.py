"""GET /api/v7/machine/booking (DU-CHUYEN-01): trạng thái không bao giờ là "ổn" khi chưa kiểm, lượt lỗi hay kết quả cũ. Chỉ đọc
file của job, không đọc DB. Phía Sheet sổ nợ (KIEM-BOOKING-01) gỡ 10/12/2026."""

import json
import os
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))
import v7_booking_view as view
import v7_ledger_api as api
from v7_api_validate import ApiError


def at(text):
    return datetime.fromisoformat(f"2026-11-{text}+07:00")


class BookingViewTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = Path(folder.name)
        patcher = mock.patch.dict(os.environ, {"WEBDEBIT_MACHINE_DIR": str(self.dir)})
        patcher.start()
        self.addCleanup(patcher.stop)

    def write(self, body):
        (self.dir / "booking-web.json").write_text(body if isinstance(body, str) else json.dumps(body), encoding="utf-8")

    def result(self, checked="13T10:14:00", **extra):
        return {"version": 1, "checked_at": at(checked).isoformat(), "counts": {"dup": 1}, "rows": [{"group": "dup"}], **extra}

    def test_last_slot_follows_the_reconcile_timer(self):
        for now, slot in (("13T10:30:00", "13T10:05:00"), ("13T10:04:00", "13T09:05:00"), ("13T23:40:00", "13T22:05:00"),
                          ("13T06:00:00", "12T22:05:00"), ("13T07:04:59", "12T22:05:00"), ("13T07:05:00", "13T07:05:00")):
            self.assertEqual(view.last_slot(at(now)), at(slot), now)

    def test_states(self):
        self.assertEqual(view.view(at("13T10:30:00"))["state"], "none")
        self.write("{hỏng")
        self.assertEqual(view.view(at("13T10:30:00"))["state"], "none")
        self.write({"version": 1, "last_error": {"at": at("13T10:20:00").isoformat(), "reason": "SEA_MISSING"}})
        self.assertEqual(view.view(at("13T10:30:00"))["state"], "none", "chỉ có lỗi: chưa có kết quả")
        self.write(self.result())
        self.assertEqual(view.view(at("13T10:30:00"))["state"], "ok")
        self.assertEqual(view.view(at("13T11:20:00"))["state"], "ok", "lượt 11:05 có thể còn đang chạy")
        self.assertEqual(view.view(at("13T12:06:00"))["state"], "stale", "lượt 11:05 không ghi được: đã cũ")
        self.write(self.result("12T22:14:00"))
        self.assertEqual(view.view(at("13T07:30:00"))["state"], "ok", "đêm không có lượt")
        self.assertEqual(view.view(at("13T08:10:00"))["state"], "stale", "lượt 7:05 không ghi được")
        self.write(self.result(last_error={"at": at("13T11:13:00").isoformat(), "reason": "SEA_STALE"}))
        body = view.view(at("13T11:30:00"))
        self.assertEqual((body["state"], body["rows"]), ("error", [{"group": "dup"}]), "lỗi mới hơn: vẫn trả số cũ để trang ghi là cũ")
        self.write(self.result(last_error={"at": at("13T09:13:00").isoformat(), "reason": "SEA_STALE"}))
        self.assertEqual(view.view(at("13T10:30:00"))["state"], "ok", "lỗi cũ hơn lượt đạt thì thôi")

    def request(self, target):
        runner = mock.Mock()
        result = api.handle("GET", target, {"Host": "127.0.0.1:8780"}, b"", runner, port=8780, host="127.0.0.1", actor="nguoi@test")
        runner.run.assert_not_called()
        return result

    def test_route_reads_only_the_web_check_file(self):
        status, body = self.request("/api/v7/machine/booking")
        self.assertEqual((status, body), (200, {"web_check": {"state": "none", "now": body["web_check"]["now"]}}))
        (self.dir / "booking-check.json").write_text(json.dumps(self.result()), encoding="utf-8")   # file cũ của phía Sheet: không đọc
        self.assertEqual(self.request("/api/v7/machine/booking")[1]["web_check"]["state"], "none")
        self.write(self.result(compare="web", booking={"trips": 9, "on_web": 8}))
        status, body = self.request("/api/v7/machine/booking")
        self.assertEqual((status, list(body), body["web_check"]["counts"], body["web_check"]["booking"]), (200, ["web_check"], {"dup": 1}, {"trips": 9, "on_web": 8}))
        with self.assertRaises(ApiError):
            self.request("/api/v7/machine/booking?x=1")

    def test_page_script_is_served(self):
        self.assertIn("/may-chay-booking.js", api.ASSETS)


def missing(cont, day, book=7, code="THANG_CUOI"):
    return {"code": code, "container": cont, "source": {"kind": "BIEN", "date": day, "ref": "BK1", "owner": "CHU GIA"},
            "suggest": {"tab": "SO GIA", "customer_id": book}}


BOOK_LEDGER = {"customer_id": 7,
               "trips": [{"container": "HAVU1000001", "event_date": "2026-11-05", "month": "2026-11-01"},
                         {"container": "REJU1000003", "event_date": "2026-11-09", "month": "2026-11-01", "status": "rejected"},
                         {"container": "DELU1000004", "event_date": "2026-11-10", "month": "2026-11-01", "deleted": True}],
               "legacy_rows": [{"kind": "trip", "month": "2026-10-01", "current": {"container": "OLDU1000005", "event_date": None, "month": "2026-10-01"}}]}


class BookMissingTests(unittest.TestCase):
    """DONG-MO-BOOKING-01: chuyến booking sổ này chưa có thành dòng mờ; bỏ chuyến sổ nay đã có, không đoán khi file hỏng."""

    def result(self, *rows, checked="2026-11-25T15:05:00+07:00"):
        return view.book_missing(BOOK_LEDGER, {"checked_at": checked, "rows": list(rows)})

    def test_only_this_book_and_only_trips_still_missing(self):
        body = self.result(
            missing("NEWU1000002", "2026-11-18"),
            missing("hav u 1000001", "2026-11-07"),                      # sổ đã có, lệch 2 ngày, viết khác
            missing("REJU1000003", "2026-11-09"),                        # người đã loại: đã kết luận
            missing("DELU1000004", "2026-11-10"),                        # dòng đã xóa không tính là có
            missing("OLDU1000005", "2026-10-20", code="CHUA_TINH"),      # dòng sổ gốc không ngày cùng tháng
            missing("OTHU1000006", "2026-11-11", book=8),                # sổ khác
            {**missing("DUPU1000007", "2026-11-12"), "code": "TRUNG"},   # nhóm khác
        )
        self.assertEqual([item["container"] for item in body["items"]], ["DELU1000004", "NEWU1000002"])
        self.assertEqual(body["items"][1], {"container": "NEWU1000002", "date": "2026-11-18", "kind": "BIEN", "ref": "BK1"})
        self.assertEqual(body["checked_at"], "2026-11-25T15:05:00+07:00")

    def test_no_or_broken_file_draws_nothing(self):
        for data in (None, {}, {"checked_at": "x", "rows": []}, {"checked_at": "2026-11-25T15:05:00+07:00", "rows": None}):
            self.assertEqual(view.book_missing(BOOK_LEDGER, data), {"unavailable": True, "items": []})
        with tempfile.TemporaryDirectory() as folder:
            self.assertIsNone(view.load_web(Path(folder) / "booking-web.json"))
            (Path(folder) / "booking-web.json").write_text("[1]", encoding="utf-8")
            self.assertIsNone(view.load_web(Path(folder) / "booking-web.json"))


if __name__ == "__main__":
    unittest.main()
