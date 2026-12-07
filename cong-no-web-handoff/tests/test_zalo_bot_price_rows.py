"""Bảng giá Hỏi đáp: fixture giả, không đọc sổ thật."""

import sys
import unittest
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import bang_gia, man, tools  # noqa: E402


def rate(value, location="Tỉnh A", destination="Cảng A", tier="khach", **extra):
    return {"location": location, "destination": destination, "tier": tier, "unit_price_vnd": value, **extra}


def period(start, end, *rates):
    return {"valid_from": start, "valid_to": end, "rates": list(rates)}


class PriceRowsTests(unittest.TestCase):
    def test_sorted_periods_preserve_dimensions_and_compute_exact_delta(self):
        periods = [period("2026-11-01", None, rate("9007199254740993"), rate("80", tier="tt"),
                          rate("77", destination="Cảng B"), rate("20", location="Tỉnh B")),
                   period("2026-10-01", "2026-10-31", rate("9007199254740991"), rate("100", tier="tt"),
                          rate("20", location="Tỉnh B"))]
        before = deepcopy(periods)
        rows = bang_gia.rows(periods)
        newer = [row for row in rows if row["tu_ngay"] == "2026-11-01"]
        self.assertEqual([row["thay_doi_vnd"] for row in newer], [2, -20, None, 0])
        self.assertEqual([row["loai"] for row in newer], ["Giá khách", "Giá TT", "Giá khách", "Giá khách"])
        self.assertEqual(periods, before)

    def test_null_is_not_zero_and_missing_value_breaks_comparison(self):
        rows = bang_gia.rows([period("2026-08-01", "2026-08-31", rate(0)),
                             period("2026-09-01", "2026-09-30", rate("10")),
                             period("2026-10-01", "2026-10-31", rate(None)),
                             period("2026-11-01", None, rate("20"))])
        self.assertEqual([row["thay_doi_vnd"] for row in rows], [None, 10, None, None])
        self.assertEqual([row["gia_truoc_vnd"] for row in rows], [None, 0, 10, None])

    def test_no_comparison_across_wildcard_destination_or_ambiguous_period(self):
        variants = [
            [period("2026-10-01", "2026-10-31", rate(10, any_destination=True)),
             period("2026-11-01", None, rate(20))],
            [period("2026-10-01", None, rate(10)), period("2026-11-01", None, rate(20))],
            [period("2026-10-01", "2026-11-01", rate(10)), period("2026-11-01", None, rate(20))],
            [period("2026-10-01", "2026-10-31", rate(10), rate(11)), period("2026-11-01", None, rate(20))],
            [period("not-a-date", "2026-10-31", rate(10)), period("2026-11-01", None, rate(20))],
        ]
        for periods in variants:
            with self.subTest(periods=periods):
                self.assertTrue(all(row["thay_doi_vnd"] is None for row in bang_gia.rows(periods)))

    def test_tool_result_flattens_untruncated_periods_and_can_build_screen(self):
        periods = [period("2026-10-01", "2026-10-31", rate("100")), period("2026-11-01", None, rate("80"))]

        class Context:
            from types import SimpleNamespace
            user = SimpleNamespace(login="test@example.com", role="user")
            now = 0

            def get(self, name, **_args):
                return {"price_table": {"periods": periods}} if name == "price_table" else {"has_table": True}

            def stamp(self, page, path):
                return {"trang": page, "link": path}

        from unittest.mock import patch
        with patch.object(tools, "_book", return_value={"ten": "Khách A"}):
            result = tools.bang_gia(Context(), {"khach_id": 7})
        screen, reply = man.build({"loai": "bang", "tieu_de": "Giá theo tỉnh, kỳ và loại", "nguon": "t1.bang_gia_chi_tiet",
                                   "cot": [{"truong": field, "nhan": label} for field, label in [
                                       ("location", "Tỉnh/nơi đi"), ("tu_ngay", "Từ ngày"), ("den_ngay", "Đến ngày"),
                                       ("loai", "Loại giá"), ("unit_price_vnd", "Giá"), ("thay_doi_vnd", "Tăng/giảm")]]}, [result])
        self.assertTrue(reply["da_dung"])
        self.assertEqual(screen["dong"][1], ["Tỉnh A", "01/11/2026", None, "Giá khách", 80, -20])


if __name__ == "__main__":
    unittest.main()
