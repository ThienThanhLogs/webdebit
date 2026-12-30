"""Lượt so sổ web với booking mỗi giờ chạy riêng, không nạp mã đọc Sheet sổ nợ (đợt 1 của specs/go-ma-theo-sheet-so-no.md)."""

import io
import json
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import v7_booking_web_hourly as job  # noqa: E402
import v7_load_real_copy as loader  # noqa: E402
from v7_normalize import normalized  # noqa: E402

# Mã đọc Sheet sổ nợ mà lượt mỗi giờ không được nạp: loader sổ gốc (kéo theo harness và API). Đối soát, audit, sửa sổ đã gỡ ở
# đợt 2 (10/12/2026), runner giá ở đợt 3 (11/12/2026).
SHEET_MODULES = ("v7_load_real_copy", "test_pg_v7_backend", "v7_ledger_api", "v7_reconcile_sheet", "sheet_sync_runner")


class Db:
    """Hai sổ giả chỉ để đọc: lệnh nào khác `list_customers`, `get_ledger` là ghi."""

    def __init__(self):
        self.writes = []

    def run(self, function, payload, actor):
        if function == "list_customers":
            return {"customers": [{"id": 1, "name": "FAKE BOOK A", "transport_mode": "CANG", "commodity": "Chuối"}, {"id": 2, "name": "FAKE BOOK B"}]}
        if function == "get_ledger":
            return {"customer_id": payload["customer_id"], "legacy_rows": [], "trips": [
                {"id": 3, "status": "confirmed", "container": f"FAKU000000{payload['customer_id']}", "event_date": "2026-11-03",
                 "month": "2026-11-01", "unit_price_vnd": None, "other_fee_vnd": None}],
                "months": [{"month": "2026-11-01", "charges_vnd": "7"}]}
        self.writes.append((function, payload, actor))
        raise AssertionError("lượt so booking không được ghi DB")


class HourlyEntryTests(unittest.TestCase):
    def test_loads_the_matching_rules_but_no_sheet_ledger_code(self):
        script = ("import sys, json; import v7_booking_web_hourly, v7_booking_check as b; "
                  "print(json.dumps({'loaded': sorted(m for m in sys.argv[1:] if m in sys.modules), "
                  "'rules': 'v7_trip_source_match' in sys.modules, 'code': b.failure_code(KeyError())}))")
        done = subprocess.run([sys.executable, "-c", script, *SHEET_MODULES], cwd=ROOT / "tools", capture_output=True, text=True,
                              encoding="utf-8", check=False)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(json.loads(done.stdout), {"loaded": [], "rules": True, "code": "KeyError"})

    def run_job(self, db, env, *extra, during=lambda turn, now: None):
        printed, seen = io.StringIO(), {}

        def compare(books, output, sea, road, now):
            seen.update(books=books, output=output, starts=[*seen.get("starts", []), now])
            during(len(seen["starts"]), now)
            return {"counts": {"khop": 1}, "booking": 1, "web_rows": 2, "paired": 1, "seconds": 0}
        with patch.object(job, "PsqlDirect", return_value=db), patch.object(job.booking_check, "run_web_safely", compare), \
                patch.dict("os.environ", env), redirect_stdout(printed):
            code = job.main(list(extra))
        return code, json.loads(printed.getvalue().splitlines()[-1]), seen

    def test_reads_every_book_writes_only_the_result_file_and_prints_counts(self):
        db = Db()
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "booking-web.json"
            code, printed, seen = self.run_job(db, {"WEBDEBIT_BOOKING_CHECK": "on"}, "--output", str(output))
        self.assertEqual((code, printed["mode"], printed["ok"], db.writes, seen["output"]), (0, "booking-only", True, [], output))
        self.assertEqual([(b["id"], b["transport_mode"], [t["container"] for t in b["trips"]]) for b in seen["books"]],
                         [(1, "CANG", ["FAKU0000001"]), (2, None, ["FAKU0000002"])])
        self.assertEqual(seen["books"][0]["money"], {"lines": {"trip:3": {"amount": 0, "unpriced": True}}, "charges": {"2026-11": 7}},
                         "tiền cho Doanh thu (DOANH-THU-01) lấy từ cùng lượt đọc sổ")
        self.assertEqual([b["commodity"] for b in seen["books"]], ["Chuối", None])
        self.assertNotIn("FAKE BOOK", json.dumps(printed))

    def test_a_book_without_charges_does_not_stop_the_booking_check(self):
        class Broken(Db):
            def run(self, function, payload, actor):
                data = super().run(function, payload, actor)
                if payload.get("customer_id") == 2:
                    del data["months"][0]["charges_vnd"]
                return data
        code, printed, seen = self.run_job(Broken(), {"WEBDEBIT_BOOKING_CHECK": "on"})
        self.assertEqual((code, printed["ok"], len(seen["books"])), (0, True, 2))
        self.assertEqual([book["money"].get("error") for book in seen["books"]], [None, "KeyError"])

    def test_asked_again_while_reading_runs_once_more(self):
        """Bấm tính lại ở trang Doanh thu giữa lượt: sổ có thể đã đọc trước khi nhập giá, nên phải đọc lại ngay sau lượt này."""
        with tempfile.TemporaryDirectory() as folder:
            signal = Path(folder) / job.v7_revenue_refresh.SIGNAL
            signal.parent.mkdir()

            def asks(turns, later=1):
                def during(turn, now):
                    if turn <= turns:
                        signal.write_text(json.dumps({"requested_at": (now + timedelta(seconds=later)).isoformat()}), encoding="utf-8")
                return during

            def rounds(during):
                now = datetime(2026, 11, 20, 10, 5, tzinfo=UTC)
                with patch.object(job.booking_check, "now_vn", side_effect=[now + timedelta(minutes=i) for i in range(9)]):
                    return len(self.run_job(Db(), {"WEBDEBIT_BOOKING_CHECK": "on"}, "--output", str(Path(folder) / "booking-web.json"), during=during)[2]["starts"])
            self.assertEqual(rounds(asks(0)), 1, "chưa ai bấm")
            self.assertEqual(rounds(asks(1, later=-5)), 1, "bấm trước khi đọc sổ thì lượt này đã đủ")
            self.assertEqual(rounds(asks(1)), 2)
            self.assertEqual(rounds(asks(9)), 3, "bấm mãi cũng dừng")

    def test_time_of_the_result_is_before_the_books_are_read(self):
        """Giờ lấy sau khi đọc sổ thì giá nhập lúc đang đọc bị coi là đã tính."""
        order, db = [], Db()
        read, now = db.run, job.booking_check.now_vn
        db.run = lambda *args: (order.append("đọc"), read(*args))[1]
        with patch.object(job.booking_check, "now_vn", side_effect=lambda: (order.append("giờ"), now())[1]), tempfile.TemporaryDirectory() as folder:
            self.run_job(db, {"WEBDEBIT_BOOKING_CHECK": "on"}, "--output", str(Path(folder) / "booking-web.json"))
        self.assertEqual((order[0], order.count("giờ")), ("giờ", 1))

    def test_switched_off_reads_nothing(self):
        code, printed, seen = self.run_job(Db(), {"WEBDEBIT_BOOKING_CHECK": "off"})
        self.assertEqual((code, printed["booking_web"], seen), (0, {"skipped": "OFF"}, {}))

    def test_default_result_file_is_the_one_the_api_reads(self):
        with patch.object(job, "run", side_effect=lambda args: args) as run:
            job.main([])
        self.assertEqual(run.call_args.args[0].output, Path("/var/lib/webdebit-sheet-sync/booking-web.json"))


class NormalizedTests(unittest.TestCase):
    def test_web_copy_matches_the_ledger_loader(self):
        """Luật ghép dùng bản ở lớp web; loader sổ gốc giữ bản của nó (đổi loader thì Deploy hao dừng ở cổng). Hai bản phải như nhau."""
        for text in ("Cont nguồn", "CONT_BỘ", "  Đường sắt ", "THÁNG 3/2026", "Sầu riêng – đường bộ", "HTH 343", "", "Ngày TT (STK)",
                     "ĐỖ Văn Ánh", "á", "SỐ CONT\n(2)"):
            self.assertEqual(normalized(text), loader.normalized(text), text)


if __name__ == "__main__":
    unittest.main()
