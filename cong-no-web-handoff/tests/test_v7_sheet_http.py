"""Request-level retry and failure isolation on synthetic Sheets responses."""
import gzip
import io
import json
import sys
import tempfile
import unittest
import urllib.error
from contextlib import redirect_stderr
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.append(str(Path(__file__).parents[1] / "tools"))
import v7_ps_origin as origin
import v7_ps_snapshot as ps
import v7_sheet_http as http
from test_booking_file_source import NEW_HEADER, Sheets, booking


class SheetReads(unittest.TestCase):
    def test_mapping_retry_does_not_restart_booking(self):
        sheets = Sheets({"THÁNG 11/2026": [NEW_HEADER]})
        attempts = []

        def opener(request, timeout):
            if "/values/" in request.full_url:
                attempts.append(timeout)
                if len(attempts) == 1:
                    raise urllib.error.URLError(TimeoutError())
            return sheets(request, timeout)

        logs = io.StringIO()
        with patch.object(http.time, "sleep") as wait, redirect_stderr(logs):
            result = ps.runner.with_timeout_retry(
                lambda: booking.read_booking("booking-id", "token", "mapping-id", opener), sleep=self.fail)
        self.assertEqual(attempts, [60, 90])
        self.assertEqual(sum("fields=sheets.properties.title" in u for u in sheets.urls), 1)
        self.assertTrue(result["customer_aliases"])
        wait.assert_called_once_with(5)
        self.assertNotIn("mapping-id", logs.getvalue())
        self.assertNotIn("token", logs.getvalue())

    def test_exhaustion_preserves_snapshot_and_does_not_multiply_retries(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(http.time, "sleep"), \
                patch.object(ps.runner, "load_credentials", return_value={}), \
                patch.object(ps.runner, "exchange_token", return_value="secret"):
            path = Path(folder) / "ps.json"
            path.write_bytes(b"previous")
            real = ps.fetch
            opener = Mock(side_effect=TimeoutError())
            with patch.object(ps, "fetch", side_effect=lambda book, token: real(book, token, opener)) as fetch:
                self.assertEqual(ps.main(["--credentials", "fake", "--spreadsheet-id", "x"*25, "--output", str(path)]), 2)
            self.assertEqual(fetch.call_count, 1)
            self.assertEqual(opener.call_count, 2)
            self.assertEqual(path.read_bytes(), b"previous")
            self.assertEqual(json.loads(path.with_suffix(".audit-status.json").read_bytes())["error"], "CONT_MASTER")

    def test_audit_retries_gzip_and_refuses_permanent_errors(self):
        response = io.BytesIO(gzip.compress(b'{"valueRanges":[{"values":[[42]]}]}'))
        response.headers = {"Content-Encoding": "gzip"}
        with patch.object(http.time, "sleep"), patch.object(origin.urllib.request, "urlopen") as get:
            get.side_effect = [urllib.error.HTTPError("url", 503, "", {}, None), response]
            self.assertEqual(origin.ranges("x"*25, ["'test'!A1:W"], "secret"), [[[42]]])
            self.assertEqual(get.call_args.args[0].get_header("Accept-encoding"), "gzip")
            get.side_effect = urllib.error.HTTPError("url", 403, "", {}, None)
            with self.assertRaises(urllib.error.HTTPError):
                origin.ranges("x"*25, ["CAU_HINH!A1:J100"], "secret")
            self.assertEqual(get.call_count, 3)

    def test_null_response_cannot_replace_snapshot(self):
        with self.assertRaises(http.SheetReadError):
            ps.fetch("x"*25, "token", Mock(return_value=io.BytesIO(b"null")))

    def test_audit_uses_remaining_budget(self):
        with http.budget(0), patch.object(origin.urllib.request, "urlopen") as get:
            with self.assertRaises(http.SheetReadError):
                origin.ranges("x"*25, ["'test'!A1:W"], "secret")
            get.assert_not_called()

    @unittest.skipUnless(sys.platform.startswith("linux"), "Linux service lock")
    def test_shared_book_has_one_reader_and_releases_on_error(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(http, "SHARED_DIR", folder):
            with http.serialize("customer_mapping", http.time.monotonic()+1), \
                    self.assertRaises(http.SheetReadError), http.serialize("master_mapping", 0):
                self.fail()
            with http.serialize("master_mapping", http.time.monotonic()+1):
                pass
