"""Zalo insurance certificates -> trip insurance fee on hao (tools/insurance_post.py), with fake rows only.

Named after test_pg_* on purpose: it puts tools/ first on sys.path, which must not happen before the PostgreSQL
harness tests are discovered (tools/ holds test_pg_* files of the same names).
"""
import contextlib
import copy
import hashlib
import io
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path
from typing import ClassVar
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import insurance_post
import v7_insurance_queue
from insurance_post import eligible
from v7_insurance_queue import rows_hash


class InsurancePostingTests(unittest.TestCase):
    def setUp(self):
        self.row = {"sha256": "a" * 64, "cert_no": "A1", "amount_vnd": 110, "cert_total_vnd": 110,
                    "cert_vat_vnd": 10, "cert_premium_vnd": 100, "containers_on_cert": 1,
                    "bookings": ["B1"], "container": "FAKE1", "status": "ok", "warnings": []}
        self.trip = {"id": 1, "customer_id": 3, "kind": "trip", "booking": "B1", "container": "FAKE1",
                     "insured": None, "plain": [], "locked": False, "pending": False}

    def candidates(self, rows=None, trips=None):
        return list(eligible(rows or [self.row], lambda _: trips or [self.trip]))

    def test_single_match_and_replay(self):
        self.assertEqual(len(self.candidates()), 1)
        self.trip["insured"] = 110
        self.assertEqual(self.candidates(), [])

    def test_existing_or_uncertain(self):
        for case in [{"locked": True}, {"insured": 120}, {"plain": [110]}, {"pending": True}]:
            with self.subTest(case=case):
                self.assertEqual(self.candidates(trips=[self.trip | case]), [])
        for case in [{"warnings": ["CHECK"]}, {"containers_on_cert": 2}, {"cert_vat_vnd": 11},
                     {"bookings": []}, {"cert_no": None}]:
            with self.subTest(case=case):
                self.assertEqual(self.candidates(rows=[self.row | case]), [])

    def test_book_that_does_not_charge_insurance_is_skipped(self):
        with mock.patch.object(v7_insurance_queue, "NO_CHARGE_BOOKS", frozenset({3})):
            self.assertEqual(self.candidates(), [])
            self.assertEqual(len(self.candidates(trips=[self.trip | {"customer_id": 4}])), 1)

    def test_ambiguous_or_reissued(self):
        self.assertEqual(self.candidates(trips=[self.trip, self.trip | {"id": 2}]), [])
        self.assertEqual(self.candidates(rows=[self.row, self.row | {"sha256": "b" * 64}]), [])

    def test_another_good_certificate_of_the_container_without_a_trip_holds_the_fee(self):
        # A bill of lading names the booking for its own certificate only, so the web cannot see the two as one trip's.
        other = self.row | {"sha256": "b" * 64, "cert_no": "A2", "amount_vnd": 220, "cert_total_vnd": 220,
                            "cert_vat_vnd": 20, "cert_premium_vnd": 200}
        for bookings in ([], ["B9"]):                       # no bill read, or a bill the carrier numbered on its own
            with self.subTest(bookings=bookings):
                self.assertEqual(self.candidates(rows=[self.row, other | {"bookings": bookings}]), [])
        for case in ({"container": "FAKE2", "bookings": []},                    # another container
                     {"bookings": [], "status": "review"},                      # not a usable certificate
                     {"bookings": [], "amount_vnd": None}):
            with self.subTest(case=case):
                self.assertEqual(len(self.candidates(rows=[self.row, other | case])), 1)
        # The container made two trips: the other certificate has a trip of its own to belong to.
        earlier = self.trip | {"id": 2, "booking": "B2"}
        self.assertEqual(len(self.candidates(rows=[self.row, other | {"bookings": []}], trips=[self.trip, earlier])), 1)


class FakeDB:
    """Committed ledger state: trips by id, one version per book, idempotency rows like sokhach."""

    def __init__(self, trips):
        self.trips = trips
        self.version = {t["customer_id"]: 1 for t in trips.values()}
        self.idem = {}


class FakeLedger(insurance_post.Ledger):
    """The psql session with sokhach's rules: idempotency is looked up before the version check, a rejected
    statement aborts the transaction until ROLLBACK TO SAVEPOINT, and only COMMIT reaches FakeLedger.db."""

    db = None
    fail: ClassVar[dict] = {}    # trip id -> SQLSTATE that add_trip_fees raises for it
    skew: ClassVar[dict] = {}    # trip id -> amount PostgreSQL stores instead (readback mismatch)
    crash_after_commit = False
    abort_before_commit = False

    def __init__(self, command=None):
        self.work = self.saved = None
        self.aborted = False

    def close(self):
        pass

    def reject(self, state):
        self.aborted = True
        raise insurance_post.LedgerError(state)

    def execute(self, sql):
        if self.aborted and not sql.startswith(("ROLLBACK", "COMMIT")):
            raise insurance_post.LedgerError("25P02")
        if sql.startswith("BEGIN"):
            self.work = copy.deepcopy(vars(self.db))
        elif sql == "SAVEPOINT certificate":
            self.saved = copy.deepcopy(self.work)
        elif sql == "ROLLBACK TO SAVEPOINT certificate":
            self.work, self.aborted = copy.deepcopy(self.saved), False
        elif sql == "COMMIT":
            if not self.aborted:
                vars(self.db).update(copy.deepcopy(self.work))
            if FakeLedger.crash_after_commit:
                raise KeyboardInterrupt("stopped between PostgreSQL COMMIT and SQLite posted")
        elif not sql.startswith(("SET LOCAL", "RELEASE SAVEPOINT", "ROLLBACK")):
            return [json.dumps(self.answer(sql))]
        return []

    def answer(self, sql):
        # Dollar-quoted literals of the adapter's sql_literal, back to plain quotes for the patterns below.
        sql = re.sub(r"\$(v7_[0-9a-f]{16})\$(.*?)\$\1\$", lambda m: "'" + m[2] + "'", sql)
        if sql == "SELECT 1":
            if FakeLedger.abort_before_commit:
                self.reject("25P02")
            return 1
        if sql == "SELECT sokhach.get_fee_types()":
            return {"fee_types": []}
        if sql == "SELECT sokhach.list_customers()":
            return {"customers": [{"id": c, "status": "active", "archived": False} for c in self.work["version"]]}
        if found := re.fullmatch(r"SELECT sokhach\.get_ledger\((\d+)\) - 'events'", sql):
            customer = int(found[1])
            return {"version": self.work["version"][customer], "trips": [], "entries": [
                {"customer_id": customer, "kind": "trip", "id": i, "container": t["container"], "month": "2026-12",
                 "locked": False, "booking": t["booking"], "insured": t["insured"], "plain": [], "counted_vnd": None}
                for i, t in self.work["trips"].items() if t["customer_id"] == customer]}
        found = re.fullmatch(r"SELECT sokhach\.add_trip_fees\((\d+),(\d+),'([^']+)','(.+)'::jsonb,99,(\d+),'(.*)'\)", sql)
        customer, version, key, targets, amount, note = found.groups()
        customer, version, amount = int(customer), int(version), int(amount)
        if saved := self.work["idem"].get((customer, key)):
            if saved[0] != [targets, amount, note]:
                self.reject("P0001")                     # IDEMPOTENCY_CONFLICT
            return saved[1]                              # replay: nothing written
        if version != self.work["version"][customer]:
            self.reject("P0001")                         # VERSION_CONFLICT
        trip = json.loads(targets)[0]["trip_id"]
        if trip in FakeLedger.fail:
            self.reject(FakeLedger.fail[trip])
        self.work["trips"][trip]["insured"] = FakeLedger.skew.get(trip, amount)
        self.work["version"][customer] += 1
        result = {"event_id": 1, "version": self.work["version"][customer]}
        self.work["idem"][(customer, key)] = ([targets, amount, note], result)
        return result


def certificate(char, number, container, booking, amount=110):
    data = ("%PDF-" + char * 10).encode()
    return data, {"sha256": hashlib.sha256(data).hexdigest(), "cert_no": number, "amount_vnd": amount,
                  "cert_total_vnd": amount, "cert_vat_vnd": 10, "cert_premium_vnd": amount - 10,
                  "containers_on_cert": 1, "bookings": [booking], "container": container, "status": "ok",
                  "warnings": [], "depart_date": None, "issue_date": None}


def trip(customer, container, booking):
    return {"customer_id": customer, "container": container, "booking": booking, "insured": None}


class InsuranceRunTests(unittest.TestCase):
    """run(): one rejected certificate is rolled back alone; a replayed key is remembered, not compared again."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        (self.home / "webdebit-insurance").mkdir()
        self.enterContext(mock.patch.object(insurance_post, "Ledger", FakeLedger))
        self.enterContext(mock.patch.object(insurance_post, "book_entries", lambda book, _fees: book["entries"]))
        self.enterContext(mock.patch.object(insurance_post, "fee_type_ids", lambda _fees: {"bao_hiem": 99}))
        self.enterContext(mock.patch.object(Path, "home", lambda: self.home))
        FakeLedger.fail, FakeLedger.skew = {}, {}
        FakeLedger.crash_after_commit = FakeLedger.abort_before_commit = False
        self.a = certificate("a", "CERT-A", "FAKU0000001", "BKGFAKEA")
        self.b = certificate("b", "CERT-B", "FAKU0000002", "BKGFAKEB")
        FakeLedger.db = FakeDB({1: trip(3, "FAKU0000001", "BKGFAKEA"), 2: trip(4, "FAKU0000002", "BKGFAKEB")})

    def snapshot(self, *certificates):
        folder = self.home / "srv"
        (folder / "pdf").mkdir(parents=True, exist_ok=True)
        rows = sorted((row for _, row in certificates), key=lambda r: (r["sha256"], r["cert_no"], r["container"]))
        for data, row in certificates:
            (folder / "pdf" / (row["sha256"] + ".pdf")).write_bytes(data)
        path = folder / "insurance-web.json"
        path.write_text(json.dumps({"schema_version": 1, "rows": rows, "row_count": len(rows),
                                    "sha256": rows_hash(rows)}), encoding="utf-8")
        return path

    def run_job(self, path, apply=True):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = insurance_post.run(path, apply)
        return code, json.loads(out.getvalue()), err.getvalue()

    def insured(self):
        return {i: t["insured"] for i, t in FakeLedger.db.trips.items()}

    def test_rejected_certificate_is_rolled_back_alone(self):
        FakeLedger.fail = {1: "40001"}
        path = self.snapshot(self.a, self.b)
        code, counts, err = self.run_job(path)
        self.assertEqual((code, counts["posted"], counts["failed"]), (1, 1, 1))
        self.assertEqual(self.insured(), {1: None, 2: 110})
        self.assertIn("LedgerError 40001", err)
        self.assertNotIn("CERT-A", err)
        FakeLedger.fail = {}
        code, counts, _ = self.run_job(path)                      # next run: A is tried again, B stays posted
        self.assertEqual((code, counts["posted"], counts["failed"]), (0, 1, 0))
        self.assertEqual(self.insured(), {1: 110, 2: 110})

    def test_readback_mismatch_is_rolled_back_alone(self):
        FakeLedger.skew = {1: 111}
        code, counts, err = self.run_job(self.snapshot(self.a, self.b))
        self.assertEqual((code, counts["posted"], counts["failed"]), (1, 1, 1))
        self.assertEqual(self.insured(), {1: None, 2: 110})
        self.assertIn("fee readback mismatch", err)

    def test_stop_after_commit_then_manual_void_no_longer_stalls(self):
        FakeLedger.crash_after_commit = True
        with self.assertRaises(KeyboardInterrupt):
            self.run_job(self.snapshot(self.a))
        FakeLedger.crash_after_commit = False
        self.assertEqual(self.insured()[1], 110)                    # PostgreSQL committed, SQLite has no `posted`
        FakeLedger.db.trips[1]["insured"] = None                    # a person voids the fee on the web
        FakeLedger.db.version[3] += 1
        path = self.snapshot(self.a, self.b)                        # an unrelated certificate arrives
        code, counts, _ = self.run_job(path)
        self.assertEqual((code, counts["replayed"], counts["posted"], counts["failed"]), (0, 1, 1, 0))
        self.assertEqual(self.insured(), {1: None, 2: 110})        # the voided fee is not put back
        code, counts, _ = self.run_job(path)                        # remembered as posted: not even replayed
        self.assertEqual((code, counts["replayed"], counts["posted"]), (0, 0, 0))

    def test_clean_run_then_void_is_not_reposted(self):
        path = self.snapshot(self.a)
        self.assertEqual(self.run_job(path)[1]["posted"], 1)
        FakeLedger.db.trips[1]["insured"] = None
        FakeLedger.db.version[3] += 1
        code, counts, _ = self.run_job(path)
        self.assertEqual((code, counts["posted"], counts["replayed"]), (0, 0, 0))
        self.assertIsNone(self.insured()[1])

    def test_dry_run_writes_nothing(self):
        code, counts, _ = self.run_job(self.snapshot(self.a, self.b), apply=False)
        self.assertEqual((code, counts["would_post"]), (0, 2))
        self.assertEqual(self.insured(), {1: None, 2: None})
        self.assertFalse((self.home / "webdebit-insurance" / "certificates.sqlite3").exists())

    def test_aborted_transaction_records_nothing(self):
        FakeLedger.abort_before_commit = True
        with self.assertRaises(insurance_post.LedgerError):
            self.run_job(self.snapshot(self.a))
        self.assertEqual(self.insured(), {1: None, 2: None})
        FakeLedger.abort_before_commit = False
        self.assertEqual(self.run_job(self.snapshot(self.a))[1]["posted"], 1)   # reservation lets it retry

    def test_changed_pdf_is_skipped_without_sql(self):
        path = self.snapshot(self.a, self.b)
        (path.parent / "pdf" / (self.a[1]["sha256"] + ".pdf")).write_bytes(b"%PDF-changed")
        code, counts, err = self.run_job(path)
        self.assertEqual((code, counts["posted"], counts["failed"]), (1, 1, 1))
        self.assertIn("missing or changed", err)


class LedgerProtocolTests(unittest.TestCase):
    """The marker line after each statement, driven through a stand-in for psql (no database)."""

    FAKE_PSQL = r"""
import sys
error = state = None
for line in sys.stdin:
    line = line.rstrip("\n")
    if line.startswith("\\echo "):
        print(line[6:].replace(":ERROR", error).replace(":SQLSTATE", state), flush=True)
    elif line == "QUIT;":
        break
    elif line.startswith("FAIL"):
        error, state = "true", line[5:10]
    else:
        error, state = "false", "00000"
        for value in line.rstrip(";").split("|")[1:]:
            print(value, flush=True)
"""

    def setUp(self):
        self.ledger = insurance_post.Ledger([sys.executable, "-c", self.FAKE_PSQL])
        self.addCleanup(self.ledger.close)

    def test_outputs_errors_and_end(self):
        self.assertEqual(self.ledger.execute("SET"), [])
        self.assertEqual(self.ledger.value('SELECT|{"a": 1}'), {"a": 1})
        with self.assertRaisesRegex(insurance_post.LedgerError, "^P0001$"):
            self.ledger.execute("FAIL P0001")
        with self.assertRaisesRegex(RuntimeError, "unexpected ledger output"):
            self.ledger.value("SELECT|1|2")
        with self.assertRaisesRegex(RuntimeError, "session ended"):
            self.ledger.execute("QUIT")


if __name__ == "__main__":
    unittest.main()
