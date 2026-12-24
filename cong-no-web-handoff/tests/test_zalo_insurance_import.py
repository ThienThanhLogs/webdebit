"""PDFs of the Zalo bot channel -> insurance snapshot on hao (tools/insurance_import_downloads.py), with fake PDFs only.

The OCR runtime and the certificate parser live on hao, so `pymupdf` and `insurance_link` are stand-ins and
`extract` is replaced per test. Named after test_pg_* on purpose (tools/ goes first on sys.path). Containers and
bookings are made up (MAUU is the repository's sample owner code).
"""
import contextlib
import hashlib
import importlib
import io
import json
import re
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
        self.inbox = self.home / "zalo-giay"
        self.inbox.mkdir()
        self.channel, self.seed = self.inbox / "bookings.json", self.home / imp.SEED
        self.enterContext(mock.patch.object(imp, "INBOX", self.inbox))
        self.read, self.received, self.snapshot, self.chats = [], [], [], []
        self.enterContext(mock.patch.object(Path, "home", lambda: self.home))
        self.enterContext(mock.patch.object(imp, "extract", self.extract))
        self.enterContext(mock.patch.object(imp, "receive", lambda _root, stream: self.received.append(stream)))
        self.enterContext(mock.patch.object(imp, "load_insurance_snapshot",
                                            lambda _path: {"rows": list(self.snapshot)}))
        for name in ("0-broken.pdf", "1-other.pdf", "2-certificate.pdf"):
            (self.inbox / name).write_bytes(b"%PDF-" + name.encode())

    def extract(self, pdf, digest, chat):
        self.read.append(pdf.name)
        self.chats.append(chat)
        if pdf.read_bytes() == b"%PDF-0-broken.pdf":
            raise TimeoutError("tesseract timed out")
        if pdf.name.startswith("1-"):
            return []
        return [{"sha256": digest, "cert_no": "FAKE-1", "container": "MAUU1000101",
                 "bookings": sorted(chat.get("MAUU1000101", {}).get("bookings", ()))}]

    def write_pairs(self, path, pairs):
        path.write_text(json.dumps({"pairs": pairs, "updated": "2026-12-16T11:00:00.000Z"}), encoding="utf-8")

    def run_job(self, now):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = imp.run(now=lambda: now)
        return code, json.loads(out.getvalue()), err.getvalue()

    def test_unreadable_pdf_does_not_hold_back_the_others(self):
        code, counts, err = self.run_job(1000)
        self.assertEqual(code, 1)
        self.assertEqual(counts, {"downloads": 3, "known": 0, "added": 1, "relinked": 0, "other": 1, "failed": 1,
                                  "waiting": 0})
        self.assertEqual(len(self.received), 1)
        self.assertIn("TimeoutError", err)
        self.assertNotIn("broken", err)                         # no file names in the log

    def test_verdicts_are_remembered_and_failures_wait(self):
        self.run_job(1000)
        self.snapshot.append({"sha256": hashlib.sha256(b"%PDF-2-certificate.pdf").hexdigest()})   # now in the snapshot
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

    def test_chat_index_joins_the_reader_and_the_seed(self):
        self.write_pairs(self.channel, {"MAUU1000101": ["BK100001"], "mauu1000102": ["BK100002"]})
        self.write_pairs(self.seed, {"MAUU1000101": ["BK100003", "bk1", 7], "MAUU1000103": ["BK100004"]})
        self.assertEqual(imp.load_chat([self.channel, self.seed]),
                         {"MAUU1000101": {"bookings": {"BK100001", "BK100003"}},
                          "MAUU1000103": {"bookings": {"BK100004"}}})
        self.assertEqual(imp.load_chat([self.home / "none.json"]), {})          # the reader has not run yet

    def test_new_certificate_is_linked_with_the_chat_bookings(self):
        self.write_pairs(self.seed, {"MAUU1000101": ["BK100001"]})
        self.run_job(1000)
        self.assertEqual(self.chats[-1], {"MAUU1000101": {"bookings": {"BK100001"}}})

    def test_known_certificate_is_read_again_once_for_each_new_set_of_bookings(self):
        for name in ("0-broken.pdf", "1-other.pdf"):
            (self.inbox / name).unlink()
        # In the snapshot already, pushed by the Windows job (or read before the booking came) without a booking.
        self.snapshot.append({"sha256": hashlib.sha256(b"%PDF-2-certificate.pdf").hexdigest(),
                              "container": "MAUU1000101", "bookings": []})
        _, counts, _ = self.run_job(1000)
        self.assertEqual((self.read, counts["known"]), ([], 1))                 # no booking anywhere: nothing to do
        self.write_pairs(self.channel, {"MAUU1000101": ["BK100001"]})
        code, counts, _ = self.run_job(1000)
        self.assertEqual((code, self.read, counts["relinked"], counts["added"], len(self.received)),
                         (0, ["2-certificate.pdf"], 1, 0, 1))
        # The Windows job sends the certificate again without the booking: the same set is not read a second time.
        _, counts, _ = self.run_job(1000)
        self.assertEqual((self.read, counts["known"]), (["2-certificate.pdf"], 1))
        self.write_pairs(self.seed, {"MAUU1000101": ["BK100002"]})      # another booking: read once more
        _, counts, _ = self.run_job(1000)
        self.assertEqual((len(self.read), counts["relinked"]), (2, 1))
        self.snapshot[0]["bookings"] = ["BK100001", "BK100002"]                # rows carry them all: nothing to do
        _, counts, _ = self.run_job(1000)
        self.assertEqual((len(self.read), counts["known"]), (2, 1))

    def test_saved_certificate_that_needs_a_person_is_read_again_once_for_each_reading_code(self):
        for name in ("0-broken.pdf", "1-other.pdf"):
            (self.inbox / name).unlink()
        self.snapshot.append({"sha256": hashlib.sha256(b"%PDF-2-certificate.pdf").hexdigest(),
                              "container": "MAUU1000101", "bookings": [], "status": "review"})
        code, counts, _ = self.run_job(1000)
        self.assertEqual((code, self.read, counts["relinked"], len(self.received)), (0, ["2-certificate.pdf"], 1, 1))
        _, counts, _ = self.run_job(1000)                       # still for a person: not read every five minutes
        self.assertEqual((len(self.read), counts["known"]), (1, 1))
        with mock.patch.object(imp, "reader_version", lambda: "other reader"):
            self.run_job(1000)
            self.run_job(1000)
        self.assertEqual(len(self.read), 2)
        self.snapshot[0]["status"] = "ok"
        with mock.patch.object(imp, "reader_version", lambda: "third reader"):
            self.run_job(1000)
        self.assertEqual(len(self.read), 2)                     # a reading that passed is left alone

    def test_wait_doubles_up_to_a_day(self):
        waits = [next(t for t in range(0, 200000, 60) if imp.due({"at": 0, "count": n}, t)) for n in (1, 2, 3, 9)]
        self.assertEqual(waits, [HOUR, 2 * HOUR, 4 * HOUR, 24 * HOUR])


class ExtractTests(unittest.TestCase):
    def test_rows_take_the_chat_bookings_and_the_printed_label(self):
        page = types.SimpleNamespace(get_text=lambda: "Giấy chứng nhận bảo hiểm hàng hóa (giả) " * 3 + "\nBooking No: bk200002\n")
        document = mock.MagicMock()
        document.__enter__.return_value = [page]
        linked = []

        def link(documents, chat):
            linked.append(chat)
            return [{"sha256": documents[0]["sha256"], "cert_no": "FAKE-1", "container": "MAUU1000101",
                     "chat_bookings": sorted(chat.get("MAUU1000101", {}).get("bookings", ()))}]

        parser = types.SimpleNamespace(classify=lambda _text: "certificate", parse_certificate=lambda _text, _cont: {"status": "ok"},
                                       CONT_TOKEN=re.compile(r"[A-Z]{4}\d{7}"), link=link)
        chat = {"MAUU1000101": {"bookings": {"BK100001"}}}
        with mock.patch.object(imp, "pymupdf", types.SimpleNamespace(open=lambda _path: document)), \
                mock.patch.object(imp, "parser", parser):
            rows = imp.extract(Path("MAUU1000101.pdf"), "a" * 64, chat)
        self.assertIs(linked[0], chat)
        self.assertEqual([(row["container"], row["bookings"]) for row in rows], [("MAUU1000101", ["BK100001", "BK200002"])])

    def test_bill_of_lading_names_the_booking_behind_the_carrier_code(self):
        # The web still asks for the same container and the same booking on one trip: this only adds a booking to ask for.
        for bill, bookings in (("FAKE2000000001", ["2000000001"]), ("FAKESGNA20000001", ["SGNA20000001"]),
                               ("MAUU1000101", []),                              # a container number, not a bill
                               ("2000000001", []), ("12342000000001", []), ("039G2000000001", []),   # no carrier code
                               ("FAKE2000000001/02", []), (None, [])):
            with self.subTest(bill=bill):
                self.scan({200: {**self.cert(11000), "bl_no": bill}})
                self.assertEqual(self.bookings, [bookings])

    def test_bill_of_lading_comes_from_the_reading_that_is_used(self):
        self.scan({200: {**self.cert(None, "review"), "bl_no": "FAKE2000000007"},
                   300: {**self.cert(11000), "bl_no": "FAKE2000000001"}})
        self.assertEqual(self.bookings, [["2000000001"]])

    def scan(self, readings):
        """Run `extract` on a one-page scan whose OCR gives `readings[dpi]`; returns (resolutions read, rows)."""
        read = []

        def get_pixmap(dpi):
            read.append(dpi)
            return types.SimpleNamespace(tobytes=lambda _kind: str(dpi).encode())

        def tesseract(_command, input, timeout, **_options):
            if readings[int(input)] == "timeout":
                raise imp.subprocess.TimeoutExpired("tesseract", timeout)
            return types.SimpleNamespace(stdout=input)

        def link(documents, _chat):
            cert = documents[0]["cert"]
            return [{"sha256": documents[0]["sha256"], "cert_no": cert["cert_no"], "container": container,
                     "amount_vnd": cert["total_vnd"], "status": cert["status"], "chat_bookings": []}
                    for container in cert["containers"] or [None]]

        document = mock.MagicMock()
        document.__enter__.return_value = [types.SimpleNamespace(get_text=lambda: "", get_pixmap=get_pixmap)]
        parser = types.SimpleNamespace(classify=lambda text: "certificate" if readings[int(text)] else "other",
                                       parse_certificate=lambda text, _names: readings[int(text)],
                                       CONT_TOKEN=re.compile(r"[A-Z]{4}\d{7}"), link=link)
        with mock.patch.object(imp, "pymupdf", types.SimpleNamespace(open=lambda _path: document)), \
                mock.patch.object(imp, "parser", parser), mock.patch.object(imp.subprocess, "run", tesseract):
            rows = imp.extract(Path("scan.pdf"), "a" * 64, {})
        self.bookings = [row["bookings"] for row in rows]
        return read, [(row["cert_no"], row["container"], row["amount_vnd"], row["status"]) for row in rows]

    @staticmethod
    def cert(total, status="ok", cert_no="FAKE-1", containers=("MAUU1000101",), **checks):
        return {"cert_no": cert_no, "containers": list(containers), "total_vnd": total, "status": status, "checks": checks}

    def test_scan_that_passes_its_checks_is_read_once(self):
        # A second resolution misreads other scans: a reading that passed must never be replaced.
        self.assertEqual(self.scan({200: self.cert(11000)}), ([200], [("FAKE-1", "MAUU1000101", 11000, "ok")]))

    def test_scan_that_fails_its_checks_is_read_again_sharper(self):
        for first in (self.cert(None, "review"), self.cert(11000, "review", containers=()),
                      self.cert(11000, "review", cif=False), self.cert(None, "review", rate=True)):
            with self.subTest(first=first):
                self.assertEqual(self.scan({200: first, 300: self.cert(11000, cif=True)}),
                                 ([200, 300], [("FAKE-1", "MAUU1000101", 11000, "ok")]))

    def test_second_reading_that_fails_too_leaves_the_first_for_a_person(self):
        self.assertEqual(self.scan({200: self.cert(None, "review"), 300: self.cert(99, "review")}),
                         ([200, 300], [("FAKE-1", "MAUU1000101", None, "review")]))

    def test_second_reading_that_contradicts_the_first_is_not_used(self):
        unread, wrong_rate = self.cert(None, "review"), self.cert(11000, "review", rate=False)
        for first, second in ((unread, self.cert(11000, cert_no="FAKE")),
                              (unread, self.cert(11000, containers=("MAUU1000102",))),
                              (unread, self.cert(11000, containers=("MAUU1000101", "MAUU1000102"))),
                              (self.cert(None, "review", cert_no=None), self.cert(11000)),
                              (wrong_rate, self.cert(77000, rate=True)),        # another total
                              (wrong_rate, self.cert(11000))):                  # the failed check could not be made
            with self.subTest(first=first, second=second):
                self.assertEqual(self.scan({200: first, 300: second}),
                                 ([200, 300], [(first["cert_no"], "MAUU1000101", first["total_vnd"], "review")]))

    def test_second_reading_that_times_out_leaves_the_first_for_a_person(self):
        self.assertEqual(self.scan({200: self.cert(None, "review"), 300: "timeout"}),
                         ([200, 300], [("FAKE-1", "MAUU1000101", None, "review")]))
        with self.assertRaises(imp.subprocess.TimeoutExpired):          # nothing was read: the job tries again later
            self.scan({200: "timeout"})

    def test_pdf_that_is_not_a_certificate_is_read_once(self):
        self.assertEqual(self.scan({200: None}), ([200], []))


if __name__ == "__main__":
    unittest.main()
