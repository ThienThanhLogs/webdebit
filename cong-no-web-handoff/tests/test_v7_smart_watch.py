"""Máy canh, ổ cứng (CANH-BAO-01, bổ sung 3/12/2026): báo ổ hỏng, sector đọc không được, số đếm tăng (một ngày rồi tự hết),
kết quả cũ; im khi chưa cài; --dry-run không ghi mốc. Dữ liệu SMART giả theo khuôn `smartctl --json` thật; không cần ổ hay root."""

import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import v7_smart_watch as watch  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOW = dt.datetime(2026, 12, 3, 18, 0, tzinfo=VN).timestamp()
HOUR = 3600


def smart(*, passed=True, exit_status=0, reallocated=0, pending=0, uncorrectable=0, errors=0, read_at=NOW, attributes=True):
    """Một kết quả `smartctl --json=c -H -A -l error` thu gọn, đúng khuôn bản thật trên hao."""
    data = {"smartctl": {"exit_status": exit_status}, "local_time": {"time_t": int(read_at)},
            "device": {"name": "/dev/sda", "type": "sat", "protocol": "ATA"}, "smart_status": {"passed": passed},
            "ata_smart_error_log": {"summary": {"revision": 1, "count": errors}}, "temperature": {"current": 36}}
    if attributes:
        data["ata_smart_attributes"] = {"table": [
            {"id": 1, "name": "Raw_Read_Error_Rate", "value": 100, "raw": {"value": 1, "string": "1"}},
            {"id": 5, "name": "Reallocated_Sector_Ct", "value": 252, "raw": {"value": reallocated, "string": str(reallocated)}},
            {"id": 197, "name": "Current_Pending_Sector", "value": 252, "raw": {"value": pending, "string": str(pending)}},
            {"id": 198, "name": "Offline_Uncorrectable", "value": 252, "raw": {"value": uncorrectable, "string": str(uncorrectable)}}]}
    return data


class Base(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name) / "smart"
        self.state = Path(temp.name) / "state"
        self.folder.mkdir()
        self.state.mkdir()

    def write(self, data, name="sda"):
        text = data if isinstance(data, str) else json.dumps(data)
        (self.folder / f"{name}.json").write_text(text, encoding="utf-8")

    def check(self, now=NOW, **kwargs):
        return watch.check(now, folder=self.folder, state_dir=self.state, **kwargs)

    def mark(self):
        return json.loads((self.state / watch.STATE_FILE).read_text(encoding="utf-8"))


class QuietTests(Base):
    def test_not_installed_is_quiet(self):
        self.assertEqual(watch.check(NOW, folder=self.folder / "khong-co", state_dir=self.state), [])
        self.assertEqual(self.check(), [])
        self.assertFalse((self.state / watch.STATE_FILE).exists())

    def test_healthy_disk_is_quiet_and_takes_a_mark(self):
        self.write(smart())
        self.assertEqual(self.check(), [])
        self.assertEqual(self.mark(), {"sda": {"counts": {"reallocated": 0, "errors": 0}}})

    def test_disk_without_ata_attributes_only_checks_health(self):
        self.write(smart(attributes=False))
        self.assertEqual(self.check(), [])
        self.write(smart(attributes=False, passed=False))
        self.assertTrue(self.check()[0].startswith("Ổ cứng sda tự báo sắp hỏng"))


class ProblemTests(Base):
    def test_failed_health_is_reported_from_status_or_exit_bit(self):
        self.write(smart(passed=False))
        self.assertEqual(self.check(), ["Ổ cứng sda tự báo sắp hỏng (SMART FAILED): kiểm bản sao mới nhất đã về PC và thay ổ ngay."])
        self.write(smart(exit_status=0b1000))
        self.assertEqual(len(self.check()), 1)

    def test_unreadable_sectors_are_reported_until_they_clear(self):
        self.write(smart(pending=8, uncorrectable=2))
        self.assertEqual(self.check(), ["Ổ cứng sda có 8 sector đang đọc không được, 2 sector hỏng không sửa được: ổ đang hỏng, "
                                        "kiểm bản sao mới nhất đã về PC và chuẩn bị ổ hoặc máy thay."])
        self.write(smart(pending=8, uncorrectable=2, read_at=NOW + 3 * 24 * HOUR - 60))
        self.assertEqual(len(self.check(NOW + 3 * 24 * HOUR - 60)), 1)   # vẫn còn thì vẫn báo, không tự hết sau một ngày
        self.write(smart(read_at=NOW + 3 * 24 * HOUR))
        self.assertEqual(self.check(NOW + 3 * 24 * HOUR), [])

    def test_open_failure_says_so_and_keeps_the_old_mark(self):
        self.write(smart(reallocated=4))
        self.check()   # mốc 4, đang báo tăng
        self.write(smart(exit_status=2, reallocated=0))
        self.assertEqual(self.check(NOW + 25 * HOUR), ["Chưa đọc lại được tình trạng ổ cứng sda từ 18:00 ngày 03/12: xem timer webdebit-smart.",
                                                       "smartctl không mở được ổ cứng sda (mã 2)."])
        self.assertEqual(self.mark()["sda"]["counts"], {"reallocated": 4, "errors": 0})

    def test_stale_result_is_reported(self):
        self.write(smart(read_at=NOW - 3 * HOUR + 60))
        self.assertEqual(self.check(), [])
        self.write(smart(read_at=NOW - 3 * HOUR - 60))
        self.assertEqual(self.check(), ["Chưa đọc lại được tình trạng ổ cứng sda từ 14:59 ngày 03/12: xem timer webdebit-smart."])

    def test_broken_file_is_reported_without_hiding_other_disks(self):
        self.write("{cắt dở", name="sda")
        self.write(smart(passed=False), name="sdb")
        found = self.check()
        self.assertEqual(found[0], "Không đọc được kết quả SMART của ổ cứng sda.")
        self.assertTrue(found[1].startswith("Ổ cứng sdb tự báo sắp hỏng"))


class GrowthTests(Base):
    def test_growth_is_reported_for_a_day_then_clears(self):
        self.write(smart())
        self.check()
        self.write(smart(reallocated=3, errors=1))
        expected = ["Ổ cứng sda vừa tăng sector ổ đã phải thay 0 → 3, lỗi trong nhật ký lỗi của ổ 0 → 1 (lúc 18:00 ngày 03/12): "
                    "ổ bắt đầu hỏng, kiểm bản sao mới nhất đã về PC và chuẩn bị ổ hoặc máy thay."]
        self.assertEqual(self.check(), expected)
        later = NOW + 23 * HOUR
        self.write(smart(reallocated=3, errors=1, read_at=later))
        self.assertEqual(self.check(later), expected)   # cùng câu, cùng giờ thấy tăng
        self.write(smart(reallocated=3, errors=1, read_at=NOW + 25 * HOUR))
        self.assertEqual(self.check(NOW + 25 * HOUR), [])   # ổ chạy ổn với 3 sector đã thay: không đỏ mãi
        self.assertNotIn("raised", self.mark()["sda"])

    def test_further_growth_reports_again_from_the_last_mark(self):
        self.write(smart(reallocated=3))
        self.check()
        later = NOW + 30 * HOUR
        self.write(smart(reallocated=5, read_at=later))
        self.assertEqual(self.check(later), ["Ổ cứng sda vừa tăng sector ổ đã phải thay 3 → 5 (lúc 00:00 ngày 05/12): "
                                             "ổ bắt đầu hỏng, kiểm bản sao mới nhất đã về PC và chuẩn bị ổ hoặc máy thay."])

    def test_no_mark_counts_from_zero(self):
        self.write(smart(reallocated=2))
        self.assertEqual(len(self.check()), 1)

    def test_new_disk_with_lower_counts_resets_the_mark(self):
        self.write(smart(reallocated=7))
        self.check()
        self.write(smart(read_at=NOW + 25 * HOUR))
        self.assertEqual(self.check(NOW + 25 * HOUR), [])
        self.assertEqual(self.mark()["sda"]["counts"]["reallocated"], 0)

    def test_dry_run_reports_but_writes_no_mark(self):
        self.write(smart(reallocated=3))
        self.assertEqual(len(self.check(save_state=False)), 1)
        self.assertFalse((self.state / watch.STATE_FILE).exists())

    def test_without_state_dir_compares_to_zero_and_writes_nothing(self):
        self.write(smart(reallocated=3))
        self.assertEqual(len(watch.check(NOW, folder=self.folder, state_dir=None)), 1)
        self.assertEqual(list(self.state.iterdir()), [])

    def test_broken_mark_is_treated_as_no_mark(self):
        self.write(smart())
        (self.state / watch.STATE_FILE).write_text("[rác", encoding="utf-8")
        self.assertEqual(self.check(), [])
        self.assertEqual(self.mark()["sda"]["counts"], {"reallocated": 0, "errors": 0})


class StateDirTests(unittest.TestCase):
    def test_reads_the_first_state_directory_from_systemd(self):
        with patch.dict("os.environ", {"STATE_DIRECTORY": "/var/lib/v7-watchdog"}):
            self.assertEqual(watch.state_dir_from_env(), Path("/var/lib/v7-watchdog"))
        with patch.dict("os.environ", {}, clear=True):
            self.assertIsNone(watch.state_dir_from_env())


if __name__ == "__main__":
    unittest.main()
