"""Dữ liệu giả cho đối soát từ nguồn PS."""
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "tools"), str(ROOT / "web")]
import v7_ps_audit as audit  # noqa: E402
import v7_ps_origin as origin  # noqa: E402
import v7_ps_snapshot as ps  # noqa: E402
from test_v7_ps_queue import ALIASES, CUSTOMERS, TYPES, ledger, line, ps_row, trip  # noqa: E402


def cells(**kw):
    return [kw.get(chr(65+i), "") for i in range(23)]


HEAD = cells(E="SỐ CONT", G="CHỦ HÀNG", O="HEALTH", P="KIỂM ĐỊNH", Q="NEO", R="GHÉP", S="ĐIỆN",
             T="NHIỆT", U="TEM", V="RỆP", W="KÉO")
TAB = "CHI PHI PS THANG 10"


class Reader:
    def __init__(self, trips):
        self.trips = trips

    def run(self, key, payload, actor):
        if key == "find_container":
            return {"items": [{"customer_id": 7, "container": payload["q"]}], "more": False}
        return {"list_customers": {"customers": CUSTOMERS}, "get_fee_types": {"fee_types": TYPES},
                "get_ledger": ledger(self.trips)}[key]


class AuditTests(unittest.TestCase):
    def test_unlinked_and_labels(self):
        rows = origin.parse(TAB, "T8_PLUS", [[], HEAD, cells(Q=123000), cells(V=150000, W=300000)], {})
        self.assertEqual(rows[0]["container"], "")
        self.assertEqual([p["name"] for p in rows[1]["parts"]], ["RỆP", "KÉO"])
        self.assertEqual(rows[1]["totals"]["khac"], 450000)
        audit.resolve([(rows[0] | {"has_booking": True}, None)], ps.snapshot([], {}), Reader([]), "test")
        self.assertIn("Thiếu cont", rows[0]["issues"])

    def test_invalid_amount_and_header(self):
        rows = origin.parse(TAB, "T8_PLUS", [[], HEAD, cells(Q="abc")], {})
        self.assertIsNone(rows[0]["parts"][0]["amount"])
        with self.assertRaises(ValueError):
            origin.parse(TAB, "T8_PLUS", [[], cells()], {})

    def test_inline_hints(self):
        t = trip(booking="BK")
        row = cells(E=t["container"], I="03/10/2026", C="BK", G="CHU HANG A 101", Q="123000")
        rows = origin.parse(TAB, "T8_PLUS", [[], HEAD, [], row], {})
        data = {"tabs": {"10": {"tab": TAB, "rows": rows, "layout": "T8_PLUS"}}}
        hints = audit.ledger_hints(data, ps.snapshot([], ALIASES), Reader([t]), ledger([t]), "test", {})
        self.assertEqual(len(hints), 1)
        self.assertFalse(hints[0]["verify"])
        self.assertEqual(hints[0]["pending_fees"][0]["amount"], "123000")

        for cont, count in [(t["container"], 0), ("OTHER000000", 1)]:
            snap = ps.snapshot([ps_row(container=cont, booking="BK", neo="123000")], ALIASES)
            self.assertEqual(len(audit.ledger_hints(data, snap, Reader([t]), ledger([t]), "test", {})), count)

    def test_july(self):
        head = cells(E="CONT", G="CHỦ HÀNG", N="SWAP", O="SỬA", P="DEM", Q="ĐIỆN", R="NHIỆT",
                     S="HEALTH", T="KIỂM ĐỊNH", U="NEO", V="GHÉP", W="ĐIỆN")
        rows = origin.parse(TAB, "T7", [[], head, cells(N=450000, Q=100000, W=200000)], {})
        self.assertEqual((rows[0]["totals"]["khac"], rows[0]["totals"]["dien"]), (450000, 100000))

        self.assertEqual([p["amount"] for p in rows[0]["parts"]], [450000, 100000, 200000])
        zero = origin.parse(TAB, "T7", [[], head, cells(Q=0, W=200000)], {})
        self.assertEqual(zero[0]["parts"][0]["amount"], 200000)
        self.assertEqual(zero[0]["totals"]["dien"], 0)
        self.assertTrue(zero[0]["issues"])

    def test_july_outside_and_unlabelled_august(self):
        head = cells(E="CONT", G="CHỦ HÀNG", N="SWAP", O="SỬA", P="DEM", R="NHIỆT", Q="ĐIỆN",
                     S="HEALTH", T="KIỂM ĐỊNH", U="NEO", V="GHÉP", W="ĐIỆN")
        head += ["CLOSINGTIME", "DÁN LẠI TEM", "RỆP", "KÉO HÀNG RA KHỎI CẢNG"]
        rows = origin.parse(TAB, "T7", [[], head, cells() + [123000, "", 234000, 345000]], {})
        self.assertEqual([p["col"] for p in rows[0]["parts"]], ["X", "Z", "AA"])
        self.assertTrue(all(not p["unverified"] for p in rows[0]["parts"]))
        self.assertEqual(rows[0]["totals"]["khac"], 0)
        mixed = origin.parse(TAB, "T7", [[], head, cells(N=111000) + [222000]], {})
        self.assertEqual(mixed[0]["totals"]["khac"], 111000)
        rows = origin.parse(TAB, "T8_PLUS", [[], HEAD, cells() + [123000], cells() + ["note"]], {})
        self.assertEqual(len(rows), 1)
        self.assertTrue(rows[0]["parts"][0]["unverified"])

    def test_recovery_requires_unique_consistent_trip_and_keeps_ledger(self):
        for changes, state in [({}, "recovered"), ({"booking": "OTHER"}, "candidate"),
                               ({"date": "2026-10-07"}, "candidate"), ({"status": "pending_review"}, "candidate")]:
            target = trip(**({"booking": "BK", "lines": [line(94, 2, -120000)]} | changes))
            row = cells(E=target["container"], I="03/10/2026", C="BK", G="CHU HANG A 101")
            record = origin.parse(TAB, "T8_PLUS", [[], HEAD, row + [432000]], {})[0]
            record["has_booking"] = True
            audit.resolve([(record, None)], ps.snapshot([], ALIASES), Reader([target]), "test")
            self.assertEqual(record["state"], state)
            self.assertTrue(record["outside"])
            self.assertEqual("customer" in record, state == "recovered")
            self.assertEqual(target["fee_lines"], [line(94, 2, -120000)])
            self.assertNotIn("keepable", record)

    def test_extra_never_borrows_paid_or_waived_status(self):
        for state in ("done", "waived", "wait", "split"):
            row = {"state": state, "customer": 7, "issues": [], "parts": [
                {"field": "neo", "amount": "123000"},
                {"field": "outside", "amount": "222000", "unverified": False}]}
            audit.recover([(row, None)], None, "test", [], [], None, None)
            self.assertEqual(row["state"], "check")
            self.assertEqual(row["primary_state"], state)

    def test_no_master_wrong_owner_never_assigned(self):
        row = cells(E="FAKEU0000001", I="03/10/2026", C="BK", G="CHU HANG B", Q=123000)
        record = origin.parse(TAB, "T8_PLUS", [[], HEAD, row], {})[0]
        record["has_booking"] = True
        audit.resolve([(record, None)], ps.snapshot([], ALIASES), Reader([trip(booking="BK")]), "test")
        self.assertEqual(record["state"], "candidate")
        self.assertNotIn("customer", record)
        self.assertIn("Chưa xác nhận chủ hàng", record["candidates"][0]["reasons"])

    def test_bad_header_preserves_last_good(self):
        conf = [[] for _ in range(12)]
        conf[4] = ["", "test"]
        conf[11] = cells(F=46204, G="T7", I="T7")
        with TemporaryDirectory() as temp:
            path = Path(temp) / "ps.json"
            old = path.with_suffix(".audit.json")
            old.write_text("previous", encoding="utf8")
            with patch.object(ps.runner, "load_credentials"), patch.object(ps.runner, "exchange_token"), \
                    patch.object(origin, "ranges", side_effect=[(conf, []), [[[], cells()]]]):
                origin.record(path, {"sha256": "x"}, "book", "credentials")
            self.assertEqual(old.read_text("utf8"), "previous")
            self.assertIn("T7", path.with_suffix(".audit-status.json").read_text("utf8"))

    def test_audit(self):
        row = cells(E="FAKEU0000001", G="CHU HANG A 101", C="BK", I="03/10/2026", Q=123000, O="Có")
        imported = {(TAB, "4"): [cells(B=row[4], C=123000, G=True)]}
        source = origin.parse(TAB, "T8_PLUS", [[], HEAD, [], row], imported)
        snap = ps.snapshot([ps_row(booking="BK", neo="123000")], ALIASES)
        with TemporaryDirectory() as temp:
            path = Path(temp) / "ps.json"
            ps.write(snap, path)
            tabs = {"2026-10": {"tab": TAB, "rows": source, "layout": "T8_PLUS"}}
            ps.write({"tabs": tabs, "digest": snap["sha256"], "created": snap["runner"]["created_at"]}, path.with_suffix(".audit.json"))
            ps.write({"error": ""}, path.with_suffix(".audit-status.json"))
            with patch.object(audit, "PS_SNAPSHOT_PATH", path):
                for trips, state in [([trip()], "wait"), ([trip(lines=[line(8, 4, 123000)])], "done"),
                                     ([], "missing"), ([trip(), trip(12)], "candidate")]:
                    _, report = audit.audit(urlsplit("/?month=2026-10"), Reader(trips), "test")
                    self.assertEqual(report["rows"][0]["state"], state)
                    self.assertIn("Lệch cờ Health", report["rows"][0]["issues"])
                ps.write(ps.snapshot([], {}), path)
                self.assertTrue(audit.audit(urlsplit("/"), None, "test")[1]["unavailable"])
