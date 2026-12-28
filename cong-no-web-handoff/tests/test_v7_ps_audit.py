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
                                     ([], "missing"), ([trip(), trip(12)], "missing")]:
                    _, report = audit.audit(urlsplit("/?month=2026-10"), Reader(trips), "test")
                    self.assertEqual(report["rows"][0]["state"], state)
                    self.assertIn("Lệch cờ Health", report["rows"][0]["issues"])
                ps.write(ps.snapshot([], {}), path)
                self.assertTrue(audit.audit(urlsplit("/"), None, "test")[1]["unavailable"])
