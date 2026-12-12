import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).parents[1] / "tools"))
import sheet_sync_runner as runner


class SheetSyncRunnerTests(unittest.TestCase):
    def test_run_once_writes_atomic_read_only_snapshot(self):
        with tempfile.TemporaryDirectory() as directory:
            credential_path = Path(directory) / "credential.json"
            output_path = Path(directory) / "out" / "snapshot.json"
            credential_path.write_text(json.dumps({
                "type": "service_account", "client_email": "reader@example.com", "private_key": "unused",
            }), encoding="utf-8")
            original = runner.read_source
            runner.read_source = lambda sheet, token, **kwargs: {
                "row_count": 2, "sha256": "a" * 64, "rows": [], "source": {"spreadsheet_id": sheet},
            }
            try:
                snapshot = runner.run_once(str(credential_path), "sheet-id", str(output_path), lambda _: "token",
                                          source="cont_nguon")
            finally:
                runner.read_source = original
            self.assertEqual(snapshot["runner"]["mode"], "read-only")
            self.assertEqual(json.loads(output_path.read_text(encoding="utf-8"))["row_count"], 2)
            self.assertFalse((output_path.with_name("snapshot.json.tmp")).exists())

    def test_run_once_records_a_mass_row_loss_against_the_previous_snapshot(self):
        # Sự cố 2/12/2026: một lượt CONT_NGUON mất 63 dòng; bản chụp ghi `source_drop` để web không báo "Sheet đã xóa".
        def rows(count):
            return [{"container": f"FAKU{index:07d}", "event_date": "2026-11-25", "status": "READY"} for index in range(count)]
        with tempfile.TemporaryDirectory() as directory:
            credential_path = Path(directory) / "credential.json"
            credential_path.write_text(json.dumps({
                "type": "service_account", "client_email": "reader@example.com", "private_key": "unused",
            }), encoding="utf-8")
            output_path = Path(directory) / "snapshot.json"
            reads = iter([rows(30), rows(15), rows(30)])
            with patch.object(runner, "read_source", lambda sheet, token, **kwargs: (
                    lambda found: {"row_count": len(found), "sha256": "a" * 64, "rows": found})(next(reads))):
                first = runner.run_once(str(credential_path), "sheet-id", str(output_path), lambda _: "token", source="cont_nguon")
                lost = runner.run_once(str(credential_path), "sheet-id", str(output_path), lambda _: "token", source="cont_nguon")
                saved = json.loads(output_path.read_text(encoding="utf-8"))
                back = runner.run_once(str(credential_path), "sheet-id", str(output_path), lambda _: "token", source="cont_nguon")
            self.assertNotIn("source_drop", first)
            self.assertEqual((lost["source_drop"]["count"], saved["source_drop"]["count"]), (15, 15))
            self.assertNotIn("source_drop", back)

    def test_road_snapshot_also_records_a_mass_row_loss(self):
        # 12/12/2026: máy cũng xóa chuyến bộ khi booking bộ không còn dòng (MAY-XOA-CHUYEN-01), nên road.json có chốt mất hàng loạt.
        def rows(count):
            return [{"container": f"FAKU{index:07d}", "event_date": "2026-12-05", "status": "READY"} for index in range(count)]
        with tempfile.TemporaryDirectory() as directory:
            credential_path = Path(directory) / "credential.json"
            credential_path.write_text(json.dumps({
                "type": "service_account", "client_email": "reader@example.com", "private_key": "unused",
            }), encoding="utf-8")
            road_path = Path(directory) / "road.json"
            reads = iter([rows(30), rows(29), rows(15)])
            with patch.object(runner, "read_road", lambda sheet, token: (
                    lambda found: {"row_count": len(found), "sha256": "c" * 64, "rows": found})(next(reads))):
                first = runner.run_road_once(str(credential_path), "sheet-id", str(road_path), lambda _: "token")
                one = runner.run_road_once(str(credential_path), "sheet-id", str(road_path), lambda _: "token")
                lost = runner.run_road_once(str(credential_path), "sheet-id", str(road_path), lambda _: "token")
            self.assertNotIn("source_drop", first)
            self.assertNotIn("source_drop", one)   # bớt một dòng là sửa thường: chuyến đó được báo, máy xóa sau một giờ
            self.assertEqual(json.loads(road_path.read_text(encoding="utf-8"))["source_drop"]["count"], lost["source_drop"]["count"])
            self.assertEqual(lost["source_drop"]["count"], 14)

    def test_road_output_is_atomic_mode_600_and_a_failed_read_keeps_the_previous_file(self):
        # GĐ2 NGUON-CHUYEN-01: road.json cạnh snapshot.json, cùng lượt timer.
        with tempfile.TemporaryDirectory() as directory:
            credential_path = Path(directory) / "credential.json"
            credential_path.write_text(json.dumps({
                "type": "service_account", "client_email": "reader@example.com", "private_key": "unused",
            }), encoding="utf-8")
            road_path = Path(directory) / "out" / "road.json"
            with patch.object(runner, "read_road", lambda sheet, token: {
                    "row_count": 1, "sha256": "c" * 64, "rows": [{"container": "FAKU1000001"}], "source": {}}):
                road = runner.run_road_once(str(credential_path), "sheet-id", str(road_path), lambda _: "token")
            saved = json.loads(road_path.read_text(encoding="utf-8"))
            self.assertEqual((road["runner"]["source"], saved["row_count"], saved["runner"]["mode"]), ("cont_bo", 1, "read-only"))
            self.assertTrue(saved["runner"]["created_at"])
            if sys.platform != "win32":
                self.assertEqual(road_path.stat().st_mode & 0o777, 0o600)

            def broken(sheet, token):
                raise ValueError("CONT_BO header mismatch")
            with patch.object(runner, "read_road", broken), self.assertRaisesRegex(ValueError, "header mismatch"):
                runner.run_road_once(str(credential_path), "sheet-id", str(road_path), lambda _: "token")
            self.assertEqual(json.loads(road_path.read_text(encoding="utf-8"))["sha256"], "c" * 64)

    def test_main_reads_road_only_when_asked_and_exits_1_when_it_fails(self):
        calls = []
        sea = {"row_count": 0, "sha256": "a" * 64}
        argv = ["runner", "--credentials", "c.json", "--spreadsheet-id", "sheet-id", "--output", "s.json", "--source", "cont_nguon"]
        with patch.object(runner, "run_once", lambda *a, **k: calls.append("sea") or sea), \
                patch.object(runner, "run_road_once", lambda *a, **k: calls.append("road") or {"row_count": 2, "sha256": "b" * 64}), \
                patch("sys.stdout", io.StringIO()):
            with patch.dict("os.environ", {}, clear=True), patch.object(sys, "argv", argv):
                self.assertEqual(runner.main(), 0)
            with patch.object(sys, "argv", argv + ["--road-output", "road.json"]):
                self.assertEqual(runner.main(), 0)
        self.assertEqual(calls, ["sea", "sea", "road"])

        def broken(*args, **kwargs):
            raise ValueError("CONT_BO header mismatch")
        with patch.object(runner, "run_once", lambda *a, **k: sea), patch.object(runner, "run_road_once", broken), \
                patch.object(sys, "argv", argv + ["--road-output", "road.json"]), \
                patch("sys.stdout", io.StringIO()), patch("sys.stderr", io.StringIO()) as err:
            self.assertEqual(runner.main(), 1)
        self.assertIn("CONT_BO", err.getvalue())

    def test_source_option_picks_the_central_tab_and_rejects_unknown(self):
        with tempfile.TemporaryDirectory() as directory:
            credential_path = Path(directory) / "credential.json"
            credential_path.write_text(json.dumps({
                "type": "service_account", "client_email": "reader@example.com", "private_key": "unused",
            }), encoding="utf-8")
            calls = []
            originals = (runner.read_export, runner.read_source)
            runner.read_export = lambda sheet, token, **kwargs: calls.append("export") or {
                "row_count": 0, "sha256": "a" * 64, "rows": [], "source": {}}
            runner.read_source = lambda sheet, token, **kwargs: calls.append("cont_nguon") or {
                "row_count": 0, "sha256": "b" * 64, "rows": [], "source": {}}
            try:
                default = runner.run_once(str(credential_path), "sheet-id", str(Path(directory) / "a.json"), lambda _: "t",
                                          source="cont_nguon")
                central = runner.run_once(str(credential_path), "sheet-id", str(Path(directory) / "b.json"), lambda _: "t",
                                          source="export")
                with self.assertRaisesRegex(ValueError, "unknown sheet source"):
                    runner.run_once(str(credential_path), "sheet-id", str(Path(directory) / "c.json"), lambda _: "t",
                                    source="bogus")
            finally:
                runner.read_export, runner.read_source = originals
            self.assertEqual(calls, ["cont_nguon", "export"])
            self.assertEqual((default["runner"]["source"], central["runner"]["source"]), ("cont_nguon", "export"))
        # GĐ 2b: file booking là nguồn mặc định từ 2/12/2026; cont_nguon là đường quay lại.
        self.assertEqual(runner.DEFAULT_SOURCE, "booking")

    def test_booking_source_reads_the_partner_file_with_mapping_from_the_sheet_and_road_from_cont_bo_tab(self):
        # GĐ 2b: file booking đọc thẳng; tab ghép khách vẫn ở CHAU_HAO (--spreadsheet-id); chuyến bộ từ "CONT BỘ" cùng file.
        with tempfile.TemporaryDirectory() as directory:
            credential_path = Path(directory) / "credential.json"
            credential_path.write_text(json.dumps({
                "type": "service_account", "client_email": "reader@example.com", "private_key": "unused",
            }), encoding="utf-8")
            calls = []
            with patch.object(runner, "read_booking", lambda booking, token, mapping: calls.append(("sea", booking, mapping)) or {
                    "row_count": 0, "sha256": "a" * 64, "rows": [], "source": {}}), \
                    patch.object(runner, "read_booking_road", lambda booking, token: calls.append(("road", booking)) or {
                        "row_count": 0, "sha256": "b" * 64, "rows": [], "source": {}}):
                sea = runner.run_once(str(credential_path), "sheet-id", str(Path(directory) / "s.json"), lambda _: "t",
                                      source="booking", booking_id="booking-id")
                road = runner.run_road_once(str(credential_path), "sheet-id", str(Path(directory) / "r.json"), lambda _: "t",
                                            booking_id="booking-id")
                with self.assertRaisesRegex(ValueError, "needs --booking-id"):
                    runner.run_once(str(credential_path), "sheet-id", str(Path(directory) / "x.json"), lambda _: "t",
                                    source="booking")
            self.assertEqual(calls, [("sea", "booking-id", "sheet-id"), ("road", "booking-id")])
            self.assertEqual((sea["runner"]["source"], road["runner"]["source"]), ("booking", "booking"))

    def test_main_passes_the_booking_id_only_for_the_booking_source(self):
        seen = []
        argv = ["runner", "--credentials", "c.json", "--spreadsheet-id", "sheet-id", "--output", "s.json", "--road-output", "r.json"]
        with patch.object(runner, "run_once", lambda *a, **k: seen.append(("sea", k["source"], k["booking_id"])) or
                          {"row_count": 0, "sha256": "a" * 64}), \
                patch.object(runner, "run_road_once", lambda *a, **k: seen.append(("road", k["booking_id"])) or
                             {"row_count": 0, "sha256": "b" * 64, "runner": {"source": "x"}}), \
                patch.dict("os.environ", {"WEBDEBIT_BOOKING_SHEET_ID": "booking-id"}, clear=True), \
                patch("sys.stdout", io.StringIO()):
            with patch.object(sys, "argv", argv + ["--source", "cont_nguon"]):
                self.assertEqual(runner.main(), 0)
            with patch.object(sys, "argv", argv):   # mặc định: nguồn booking
                self.assertEqual(runner.main(), 0)
        self.assertEqual(seen, [("sea", "cont_nguon", None), ("road", None), ("sea", "booking", "booking-id"), ("road", "booking-id")])
        with patch.dict("os.environ", {}, clear=True), patch.object(sys, "argv", argv), \
                patch("sys.stderr", io.StringIO()) as err, self.assertRaises(SystemExit):
            runner.main()
        self.assertIn("needs --booking-id", err.getvalue())

    def test_timeout_retries_twice_with_backoff_then_writes(self):
        # Audit DevOps 31/10 (#14): TimeoutError khi đọc Google API được thử lại 2 lần, chờ 5 rồi 15 giây.
        with tempfile.TemporaryDirectory() as directory:
            credential_path = Path(directory) / "credential.json"
            output_path = Path(directory) / "snapshot.json"
            credential_path.write_text(json.dumps({
                "type": "service_account", "client_email": "reader@example.com", "private_key": "unused",
            }), encoding="utf-8")
            failures = [TimeoutError("The read operation timed out"),
                        runner.urllib.error.URLError(TimeoutError("timed out"))]
            tokens, waits = [], []

            def read_source(sheet, token, **kwargs):
                if failures:
                    raise failures.pop(0)
                return {"row_count": 1, "sha256": "c" * 64, "rows": [], "source": {}}
            original = runner.read_source
            runner.read_source = read_source
            try:
                with patch.object(sys, "stderr", io.StringIO()) as errors:
                    snapshot = runner.run_once(str(credential_path), "sheet-id", str(output_path),
                                               lambda _: tokens.append(1) or "t", sleep=waits.append, source="cont_nguon")
            finally:
                runner.read_source = original
            self.assertEqual(snapshot["row_count"], 1)
            self.assertEqual(waits, [5.0, 15.0])
            self.assertEqual(len(tokens), 3)  # mỗi lượt lấy token mới
            self.assertEqual(len(errors.getvalue().splitlines()), 2)
            self.assertTrue(output_path.exists())

    def test_timeout_gives_up_after_three_attempts_and_other_errors_are_not_retried(self):
        waits, calls = [], []

        def always_timeout():
            calls.append(1)
            raise TimeoutError("timed out")
        with patch.object(sys, "stderr", io.StringIO()), self.assertRaises(TimeoutError):
            runner.with_timeout_retry(always_timeout, sleep=waits.append)
        self.assertEqual((len(calls), waits), (3, [5.0, 15.0]))

        for error in (ValueError("bad sheet"), runner.urllib.error.URLError("name resolution failed")):
            with self.subTest(error=error):
                waits.clear()
                with self.assertRaises(type(error)):
                    runner.with_timeout_retry(Mock(side_effect=error), sleep=waits.append)
                self.assertEqual(waits, [])

    def test_assertion_has_expected_claims(self):
        credentials = {"client_email": "reader@example.com", "private_key": "unused"}
        assertion = runner.make_assertion(credentials, now=100, signer=lambda data, key: b"sig")
        header, claims, signature = assertion.split(".")
        self.assertEqual(json.loads(runner.base64.urlsafe_b64decode(header + "=="))["alg"], "RS256")
        self.assertEqual(json.loads(runner.base64.urlsafe_b64decode(claims + "=="))["iat"], 100)
        self.assertEqual(signature, "c2ln")
        def claims_of(token):
            return json.loads(runner.base64.urlsafe_b64decode(token.split(".")[1] + "=="))
        self.assertEqual(claims_of(assertion)["scope"], runner.SCOPE)
        other = runner.make_assertion(credentials, now=100, signer=lambda data, key: b"sig", scope="drive.readonly")
        self.assertEqual(claims_of(other)["scope"], "drive.readonly")


if __name__ == "__main__":
    unittest.main()
