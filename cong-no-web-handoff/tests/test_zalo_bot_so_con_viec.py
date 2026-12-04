"""Sổ còn việc của bot (công cụ `viec_can_lam`): bản Python của `InboxTable.books` và `DoiChieuModel.openIds` phải ra đúng như JS
của trang trên cùng dữ liệu giả `tests/golden/viec-can-lam-so.json` (test-viec-can-lam-table.js chạy cùng file đó)."""

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import so_con_viec  # noqa: E402

GOLDEN = json.loads((Path(__file__).parent / "golden" / "viec-can-lam-so.json").read_text(encoding="utf-8"))


class SoConViecTests(unittest.TestCase):
    def test_same_books_as_the_page(self):
        unsorted = so_con_viec.unsorted(GOLDEN["debt"])
        self.assertEqual([row["customer_id"] for row in unsorted], [15, 16])
        for case in GOLDEN["cases"]:
            with self.subTest(case["ten"]):
                got = [{"customer_id": book["customer_id"],
                        "viec": {key: so_con_viec.count(book, key) for key in so_con_viec.KEYS if so_con_viec.count(book, key)}}
                       for book in so_con_viec.books(GOLDEN["inbox"], GOLDEN["dashboard"], unsorted, case["show_matched"])]
                self.assertEqual(got, case["expect"])
        self.assertEqual(sorted(so_con_viec.open_ids(GOLDEN["inbox"]["reconcile"])), GOLDEN["open_ids"])

    def test_count_and_missing_sources(self):
        self.assertEqual(so_con_viec.count({"a": {"count": 0, "ready": 5}}, "a"), 0)       # như `??`: count 0 không lấy ready + review
        self.assertEqual(so_con_viec.count({"a": {"ready": 2}}, "a"), 2)
        self.assertEqual(so_con_viec.count({"a": [1, 2]}, "a"), 0)
        self.assertEqual(so_con_viec.count({}, "a"), 0)
        self.assertEqual(so_con_viec.books(None, None, []), [])
        self.assertEqual(so_con_viec.open_ids(None), set())
        self.assertEqual(so_con_viec.unsorted(None), [])

    def test_rank_like_the_table(self):
        removed = {"removed": {"count": 1}}
        money = {"receipts": {"ready": 1, "review": 0, "ready_amount_vnd": "250000"}, "missing": 2}
        self.assertEqual(so_con_viec.rank(removed), 1_000_001)
        self.assertEqual(so_con_viec.rank(money), 2 + 2 + 1)
        self.assertEqual(so_con_viec.rank({"text_diff": 3}), 0)


if __name__ == "__main__":
    unittest.main()
