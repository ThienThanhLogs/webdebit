"""HIEU-NANG-03: dấu theo sổ phải phủ mọi bảng mà get_ledger đọc.

Bộ nhớ đọc của API giữ get_ledger(sổ) theo `get_ledger_stamp(sổ)`. Nếu get_ledger (hay hàm, view nó gọi) đọc thêm một bảng mà dấu
không tính, lệnh ghi vào bảng đó không đổi dấu và trang hiện số cũ. Test đọc định nghĩa hiện hành trong
`schema/v7_schema_current.pgsql` (sinh tự động), đi hết các hàm/view `sokhach.*` mà get_ledger gọi, và đòi mọi bảng gặp phải có mặt
trong thân get_ledger_stamp. Đường đọc trong một bảng (theo sổ hay theo cha) vẫn phải xét bằng tay khi sửa get_ledger.
"""

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = ROOT / "cong-no-web-handoff/schema/v7_schema_current.pgsql"
NAME = re.compile(r"\bsokhach\.([a-z_][a-z0-9_]*)")


def objects(schema: str) -> tuple[dict[str, str], set[str]]:
    """(thân theo tên cho hàm và view, tên các bảng) của schema sokhach."""
    bodies: dict[str, str] = {}
    for match in re.finditer(r"(?ms)^CREATE OR REPLACE FUNCTION sokhach\.([a-z_][a-z0-9_]*)\(.*?AS \$function\$.*?\$function\$;$", schema):
        bodies[match.group(1)] = bodies.get(match.group(1), "") + match.group()
    for match in re.finditer(r"(?ms)^CREATE VIEW sokhach\.([a-z_][a-z0-9_]*) AS.*?;$", schema):
        bodies[match.group(1)] = match.group()
    tables = set(re.findall(r"(?m)^CREATE TABLE sokhach\.([a-z_][a-z0-9_]*) \(", schema))
    return bodies, tables


def tables_read_by(name: str, bodies: dict[str, str], tables: set[str]) -> set[str]:
    seen, found, todo = set(), set(), [name]
    while todo:
        current = todo.pop()
        if current in seen:
            continue
        seen.add(current)
        for ref in NAME.findall(bodies[current]):
            if ref in tables:
                found.add(ref)
            elif ref in bodies and ref != current:
                todo.append(ref)
    return found


class LedgerStampCoverageTests(unittest.TestCase):
    def test_every_table_read_by_get_ledger_is_in_the_book_stamp(self):
        bodies, tables = objects(SCHEMA.read_text(encoding="utf-8"))
        self.assertIn("get_ledger", bodies)
        self.assertIn("get_ledger_stamp", bodies)
        read = tables_read_by("get_ledger", bodies, tables)
        # Mốc: get_ledger 1/12/2026 đọc 20 bảng (specs/hieu-nang-03.md). Thiếu bảng nào ở đây là test dò sai, không phải ít bảng hơn.
        self.assertGreaterEqual(read, {"customer", "trip", "trip_price_rev", "legacy_row", "legacy_trip_rev", "receipt",
                                       "receipt_line", "event", "offset_pair", "fee_type"})
        stamped = set(NAME.findall(bodies["get_ledger_stamp"])) & tables
        self.assertEqual(read - stamped, set(), "get_ledger đọc bảng mà get_ledger_stamp không tính: sửa get_ledger_stamp")


if __name__ == "__main__":
    unittest.main()
