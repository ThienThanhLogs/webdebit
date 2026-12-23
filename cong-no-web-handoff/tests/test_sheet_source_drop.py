"""Nguồn chuyến biển mất nhiều dòng cùng lúc (sự cố 2/12/2026): bản chụp ghi `source_drop`, giữ tới khi dòng về hoặc hết hạn."""

import datetime as dt
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "tools"))
import sheet_source_drop as drop

NOW = dt.datetime(2026, 12, 2, 7, 15, tzinfo=dt.UTC)


def snap(count, start=0, source="cont_nguon", **extra):
    rows = [{"container": f"FAKU{index:07d}", "event_date": "2026-11-25", "status": "READY"} for index in range(start, start + count)]
    return {"rows": rows, "runner": {"source": source}, **extra}


class SourceDropTests(unittest.TestCase):
    def test_small_drop_is_an_ordinary_edit(self):
        self.assertIsNone(drop.source_drop(snap(30), snap(30 - drop.DROP_MIN_ROWS + 1), NOW))

    def test_mass_drop_records_the_missing_pairs_for_three_days(self):
        result = drop.source_drop(snap(30), snap(18), NOW)
        self.assertEqual(result["count"], 12)
        self.assertEqual(result["missing"][0], ["FAKU0000018", "2026-11-25"])
        self.assertEqual(result["since"], NOW.isoformat())
        self.assertEqual(result["until"], (NOW + dt.timedelta(hours=drop.HOLD_HOURS)).isoformat())

    def test_held_pairs_carry_until_they_come_back_or_expire(self):
        first = drop.source_drop(snap(30), snap(18), NOW)
        later = NOW + dt.timedelta(minutes=15)
        # Cùng nguồn đã mất, thêm một dòng mới: vẫn giữ đủ 12 cặp, giữ mốc cũ.
        grown = snap(18)
        grown["rows"] += snap(1, start=100)["rows"]
        carried = drop.source_drop(snap(18, source_drop=first), grown, later)
        self.assertEqual((carried["count"], carried["since"], carried["until"]), (12, first["since"], first["until"]))
        # Năm dòng về: còn 7.
        self.assertEqual(drop.source_drop(snap(18, source_drop=first), snap(23), later)["count"], 7)
        # Về đủ, hoặc quá hạn: bỏ hẳn.
        self.assertIsNone(drop.source_drop(snap(18, source_drop=first), snap(30), later))
        expired = NOW + dt.timedelta(hours=drop.HOLD_HOURS)
        self.assertIsNone(drop.source_drop(snap(18, source_drop=first), snap(18), expired))

    def test_a_second_mass_drop_joins_the_first_and_extends_the_hold(self):
        first = drop.source_drop(snap(60), snap(48), NOW)
        later = NOW + dt.timedelta(hours=1)
        second = drop.source_drop(snap(48, source_drop=first), snap(30), later)
        self.assertEqual((second["count"], second["since"]), (30, first["since"]))
        self.assertEqual(second["until"], (later + dt.timedelta(hours=drop.HOLD_HOURS)).isoformat())

    def test_only_ready_rows_count_and_other_sources_or_no_previous_do_not_compare(self):
        previous = snap(30)
        for row in previous["rows"][:21]:   # còn 9 dòng READY, dưới ngưỡng
            row["status"] = "INVALID"
        self.assertIsNone(drop.source_drop(previous, snap(0), NOW))
        self.assertIsNone(drop.source_drop(snap(30, source="export"), snap(0), NOW))
        self.assertIsNone(drop.source_drop(None, snap(0), NOW))

    def test_rows_crossed_out_together_are_not_a_lost_source(self):
        # BOOKING-GACH-01: gạch ngang 12 dòng thì dòng vẫn còn trên nguồn; xóa hẳn 12 dòng đã gạch cũng không phải mất chuyến.
        crossed = snap(30)
        for row in crossed["rows"][:12]:
            row["status"] = "CANCELLED"
        self.assertIsNone(drop.source_drop(snap(30), crossed, NOW))
        self.assertIsNone(drop.source_drop(crossed, snap(18, start=12), NOW))

    def test_broken_hold_is_ignored(self):
        for held in ({"missing": [["FAKU0000001", "2026-11-25"]]}, {"until": "sai", "missing": []}, "sai"):
            self.assertIsNone(drop.source_drop(snap(5, source_drop=held), snap(5), NOW), held)


if __name__ == "__main__":
    unittest.main()
