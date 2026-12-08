"""Browser downloads -> insurance snapshot on hao (tools/insurance_import_downloads.py), with fake PDFs only.

The OCR runtime and the certificate parser live on hao, so `pymupdf` and `insurance_link` are stand-ins and
`extract` is replaced per test. Named after test_pg_* on purpose (tools/ goes first on sys.path).
"""
import contextlib
import hashlib
import importlib
import io
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import insurance_receive  # noqa: F401 - imported for real before the stand-ins below
import zalo_agent.processors.insurance  # noqa: F401


def load_module():
    stand_ins = {"pymupdf": types.ModuleType("pymupdf"), "insurance_link": types.ModuleType("insurance_link")}
    with mock.patch.dict(sys.modules, stand_ins):
        sys.modules.pop("insurance_import_downloads", None)
        return importlib.import_module("insurance_import_downloads")


imp = load_module()
HOUR = 3600


class ImportDownloadsTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        (self.home / "webdebit-insurance").mkdir()
        self.inbox = self.home / "webdebit-zalo-browser/Downloads/webdebit-insurance/pdf"
        self.inbox.mkdir(parents=True)
        self.read, self.received, self.known = [], [], []
        self.enterContext(mock.patch.object(Path, "home", lambda: self.home))
        self.enterContext(mock.patch.object(imp, "extract", self.extract))
        self.enterContext(mock.patch.object(imp, "receive", lambda _root, stream: self.received.append(stream)))
        self.enterContext(mock.patch.object(imp, "load_insurance_snapshot",
                                            lambda _path: {"rows": [{"sha256": s} for s in self.known]}))
        for name in ("0-broken.pdf", "1-other.pdf", "2-certificate.pdf"):
            (self.inbox / name).write_bytes(b"%PDF-" + name.encode())

    def extract(self, pdf, digest):
        self.read.append(pdf.name)
        if pdf.read_bytes() == b"%PDF-0-broken.pdf":
            raise TimeoutError("tesseract timed out")
        if pdf.name.startswith("1-"):
            return []
        return [{"sha256": digest, "cert_no": "FAKE-1", "container": "FAKU0000001", "bookings": []}]

    def run_job(self, now):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = imp.run(now=lambda: now)
        return code, json.loads(out.getvalue()), err.getvalue()

    def test_unreadable_pdf_does_not_hold_back_the_others(self):
        code, counts, err = self.run_job(1000)
        self.assertEqual(code, 1)
        self.assertEqual(counts, {"downloads": 3, "known": 0, "added": 1, "other": 1, "failed": 1, "waiting": 0})
        self.assertEqual(len(self.received), 1)
        self.assertIn("TimeoutError", err)
        self.assertNotIn("broken", err)                         # no file names in the log

    def test_verdicts_are_remembered_and_failures_wait(self):
        self.run_job(1000)
        self.known.append(hashlib.sha256(b"%PDF-2-certificate.pdf").hexdigest())   # now in the snapshot
        self.read.clear()
        code, counts, _ = self.run_job(1000 + HOUR - 1)       # within the first wait: nothing is read again
        self.assertEqual(self.read, [])
        self.assertEqual((code, counts["known"], counts["other"], counts["waiting"]), (1, 1, 1, 1))
        self.run_job(1000 + HOUR)                               # first retry after an hour, fails again
        self.assertEqual(self.read, ["0-broken.pdf"])
        self.read.clear()
        self.run_job(1000 + HOUR + 2 * HOUR - 1)               # second wait is two hours
        self.assertEqual(self.read, [])
        (self.inbox / "0-broken.pdf").write_bytes(b"%PDF-fixed")
        code, counts, _ = self.run_job(1000 + HOUR + 2 * HOUR - 1)
        self.assertEqual((code, counts["added"], counts["failed"], counts["waiting"]), (0, 1, 0, 0))

    def test_new_reading_code_reads_earlier_verdicts_again(self):
        self.run_job(1000)
        self.read.clear()
        with mock.patch.object(imp, "reader_version", lambda: "other reader"):
            self.run_job(1000)
        self.assertEqual(sorted(self.read), ["0-broken.pdf", "1-other.pdf", "2-certificate.pdf"])

    def test_wait_doubles_up_to_a_day(self):
        waits = [next(t for t in range(0, 200000, 60) if imp.due({"at": 0, "count": n}, t)) for n in (1, 2, 3, 9)]
        self.assertEqual(waits, [HOUR, 2 * HOUR, 4 * HOUR, 24 * HOUR])


if __name__ == "__main__":
    unittest.main()
