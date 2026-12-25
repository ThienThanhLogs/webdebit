"""Post verified single-container certificates through the ledger fee command on hao.

Reads and writes run in one serializable psql session. Each certificate is written under its own savepoint: one that
PostgreSQL or the readback rejects is rolled back alone and tried again next run, while the others still commit.
"""
import argparse
import contextlib
import hashlib
import json
import secrets
import sqlite3
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))
from v7_book_match import container_key
from v7_insurance_queue import book_entries, evaluate, load_insurance_snapshot
from v7_ps_queue import fee_type_ids
from v7_psql import sql_literal

# ARCH-01: this job is listed in PSQL_ALLOWED (scripts/business-rules.js); the web adapter has no long session.
PSQL =["sudo", "-n", "-u", "v7app", "psql", "-XAtq", "-U", "v7_app", "-d", "webdebit_v7"]


def eligible(rows, lookup):
    numbers = Counter(str(r.get("cert_no") or "").strip().upper() for r in rows)
    files = Counter(r["sha256"] for r in rows)
    results = evaluate(rows, lookup, True)
    # A trip does not take two certificates, but a bill of lading names the booking for its own certificate only, so
    # `evaluate` cannot pair it with another good certificate of the container that found no trip. When the container
    # made one trip, both may be for it: a person chooses.
    unplaced = {result["container"] for result in results if result["status"] in ("NO_BOOKING", "NOT_FOUND")}
    for result in results:
        row = result["row"]
        number = str(row.get("cert_no") or "").strip().upper()
        amount = row.get("amount_vnd")
        if (result["status"] != "SHEET_MISSING" or result["match"] != "booking"
                or result["same_amount"] or not number or numbers[number] != 1
                or (result["container"] in unplaced and len(lookup(result["container"])) == 1)
                or files[row["sha256"]] != 1 or row.get("containers_on_cert") != 1
                or type(amount) is not int or amount <= 0 or amount != row.get("cert_total_vnd")
                or type(row.get("cert_premium_vnd")) is not int or type(row.get("cert_vat_vnd")) is not int
                or row["cert_premium_vnd"] + row["cert_vat_vnd"] != amount):
            continue
        target, = result["targets"]
        if not target["locked"] and not target["pending"] and not target["plain"]:
            yield row, target


class LedgerError(Exception):
    """PostgreSQL rejected one statement (the message is its SQLSTATE); the session itself goes on."""


class CertificateError(Exception):
    """This certificate cannot be posted this run; the others go on."""


class Ledger:
    """One psql session. Each statement is sent alone and followed by a marker line with psql's ERROR and SQLSTATE,
    so a rejected statement is reported here instead of ending the session (no ON_ERROR_STOP)."""

    def __init__(self, command=PSQL):
        self.mark = "--end-" + secrets.token_hex(8)
        self.proc = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
                                     encoding="utf-8")

    def execute(self, sql):
        self.proc.stdin.write(f"{sql};\n\\echo {self.mark} :ERROR :SQLSTATE\n")
        self.proc.stdin.flush()
        lines = []
        while not (line := self.proc.stdout.readline()).startswith(self.mark):
            if not line:
                raise RuntimeError("ledger session ended")
            lines.append(line.rstrip("\n"))
        outcome = line.split()
        if len(outcome) != 3 or outcome[1] not in ("true", "false"):
            raise RuntimeError("psql did not report the statement outcome")
        if outcome[1] == "true":
            raise LedgerError(outcome[2])
        return lines

    def value(self, sql):
        lines = self.execute(sql)
        if len(lines) != 1:
            raise RuntimeError("unexpected ledger output")
        return json.loads(lines[0])

    def close(self):
        with contextlib.suppress(OSError):  # psql may already be gone; the transaction is then rolled back anyway
            self.proc.stdin.close()
        try:
            self.proc.wait(timeout=30)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait()
        self.proc.stdout.close()


def post(ledger, fees, fee_type, customer, version, key, trip, amount, sha):
    """Add one certificate's fee and read it back. Returns ("posted" or "replayed", the book's version after)."""
    targets = json.dumps([{"trip_id": trip}])
    # Same values as before quoting moved to the adapter's sql_literal, so idempotency hashes of earlier runs still match.
    result = ledger.value(f"SELECT sokhach.add_trip_fees({int(customer)},{int(version)},{sql_literal(key)},"
                          f"{sql_literal(targets)}::jsonb,{int(fee_type)},{int(amount)},{sql_literal('Zalo PDF ' + sha)})")
    written = int(result["version"])
    if written <= version:
        # PostgreSQL already holds this key: an earlier run committed it and stopped before recording `posted`.
        # It answered with that run's result and wrote nothing now. A person may have changed the fee since,
        # so it is not compared again; the certificate is only remembered as posted.
        return "replayed", version
    if written != version + 1:
        raise CertificateError("unexpected ledger version")
    updated = ledger.value(f"SELECT sokhach.get_ledger({customer}) - 'events'")
    entry = next((e for e in book_entries(updated, fees) if e["kind"] == "trip" and e["id"] == trip), None)
    if entry is None or entry["insured"] != amount:
        raise CertificateError("fee readback mismatch")
    return "posted", int(updated["version"])


def run(path, apply):
    snapshot = load_insurance_snapshot(path)
    rows = snapshot["rows"]
    wanted = {container_key(r.get("container")) for r in rows}
    receipt_path = Path.home() / "webdebit-insurance" / "certificates.sqlite3"
    receipts = sqlite3.connect(receipt_path if apply or receipt_path.exists() else ":memory:")
    receipts.execute("CREATE TABLE IF NOT EXISTS certificate "
                     "(number_hash TEXT PRIMARY KEY, pdf TEXT UNIQUE, customer INTEGER, trip INTEGER, amount INTEGER)")
    receipts.execute("CREATE TABLE IF NOT EXISTS posted (number_hash TEXT PRIMARY KEY)")
    counts = Counter()
    ledger = Ledger()
    try:
        for statement in ("BEGIN ISOLATION LEVEL SERIALIZABLE", "SET LOCAL sokhach.actor='zalo-insurance'",
                          "SET LOCAL statement_timeout='90s'"):
            ledger.execute(statement)
        fees = ledger.value("SELECT sokhach.get_fee_types()")["fee_types"]
        insured = fee_type_ids(fees)["bao_hiem"]
        if not insured:
            raise ValueError("missing insurance fee type")
        customers = ledger.value("SELECT sokhach.list_customers()")["customers"]
        index, versions = defaultdict(list), {}
        for customer in customers:
            if customer["status"] != "active" or customer["archived"]:
                continue
            ident = int(customer["id"])
            book = ledger.value(f"SELECT sokhach.get_ledger({ident}) - 'events'")
            versions[ident] = int(book["version"])
            pending = {t["id"] for t in book["trips"] if t.get("status") == "pending_review"}
            for entry in book_entries(book, fees):
                if entry["container"] in wanted:
                    entry["pending"] = entry["id"] in pending
                    index[entry["container"]].append(entry)
        done = []
        for row, target in eligible(rows, lambda key: index.get(key, [])):
            customer, trip = int(target["customer_id"]), int(target["id"])
            number = row["cert_no"].strip().upper()
            key = "insurance-" + hashlib.sha256(number.encode()).hexdigest()
            if receipts.execute("SELECT 1 FROM posted WHERE number_hash=?", (key,)).fetchone():
                continue
            amount = int(row["amount_vnd"])
            identity = (key, row["sha256"], customer, trip, amount)
            previous = receipts.execute("SELECT * FROM certificate WHERE number_hash=? OR pdf=?", identity[:2]).fetchall()
            if previous and previous != [identity]:
                counts["held"] += 1
                continue
            # The checksum also proves the hash written into the SQL note below is plain hex.
            pdf = path.parent / "pdf" / (row["sha256"] + ".pdf")
            if not pdf.is_file() or hashlib.sha256(pdf.read_bytes()).hexdigest() != row["sha256"]:
                counts["failed"] += 1
                print(f"failed {key[10:22]} certificate PDF missing or changed", file=sys.stderr)
                continue
            if apply and not previous:
                # Reserve before the DB commit. A retry can only target the same trip
                # even if a certificate moves to another book after a process crash.
                with receipts:
                    receipts.execute("INSERT INTO certificate VALUES (?,?,?,?,?)", identity)
            ledger.execute("SAVEPOINT certificate")
            try:
                outcome, version = post(ledger, fees, insured, customer, versions[customer], key, trip, amount,
                                        row["sha256"])
            except (LedgerError, CertificateError) as error:
                ledger.execute("ROLLBACK TO SAVEPOINT certificate")
                counts["failed"] += 1
                print(f"failed {key[10:22]} {type(error).__name__} {error}", file=sys.stderr)
                continue
            ledger.execute("RELEASE SAVEPOINT certificate")
            versions[customer] = version
            counts[outcome] += 1
            done.append((key,))
        if apply:
            # PostgreSQL answers COMMIT of an aborted transaction with a silent ROLLBACK: check it is still alive.
            ledger.value("SELECT 1")
            ledger.execute("COMMIT")
            with receipts:
                receipts.executemany("INSERT OR IGNORE INTO posted VALUES (?)", done)
        else:
            ledger.execute("ROLLBACK")
        print(json.dumps({"cert_rows": len(rows), "books": len(versions),
                          "posted" if apply else "would_post": counts["posted"], "replayed": counts["replayed"],
                          "held": counts["held"], "failed": counts["failed"]}))
        return 1 if counts["failed"] else 0
    finally:
        receipts.close()
        ledger.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--snapshot", type=Path, default=Path("/srv/v7/insurance/insurance-web.json"))
    args = parser.parse_args()
    sys.exit(run(args.snapshot, args.apply))
