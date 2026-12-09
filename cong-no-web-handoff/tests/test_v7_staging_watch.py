"""Máy canh, làm mới bản thử (MIGRATION-BAN-THU-01): timer tắt, lượt gần nhất lỗi (nêu bước theo mã, mã 6 và 7 nói rõ), lượt thành
công cũ quá 26 giờ thì báo; chưa cài, máy không có systemd, đang chạy, vừa khởi động lại thì im. systemd giả, không cần hao."""

import datetime as dt
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import v7_staging_watch as watch  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOW = dt.datetime(2026, 12, 10, 9, 0, tzinfo=VN)
RAN = dt.datetime(2026, 12, 10, 4, 31, tzinfo=VN)   # lượt đêm nay xong 04:31


def at(moment: dt.datetime | None) -> str:
    return "" if moment is None else f"@{int(moment.timestamp())}"


class StagingWatchTest(unittest.TestCase):
    def systemd(self, *, timer="active", loaded="loaded", result="success", status="0", exited=RAN, inactive=RAN, trigger=RAN):
        """`systemctl show` giả của hai unit; ghi lại unit được hỏi."""
        self.asked = []

        def show(unit, *properties):
            self.asked.append(unit)
            if unit.endswith(".timer"):
                return {"LoadState": loaded, "ActiveState": timer, "LastTriggerUSec": at(trigger)}
            return {"Result": result, "ExecMainStatus": status, "ExecMainExitTimestamp": at(exited),
                    "InactiveEnterTimestamp": at(inactive)}
        return show

    def check(self, **state):
        return watch.check(NOW.timestamp(), self.systemd(**state))

    def test_a_fresh_successful_refresh_is_quiet(self):
        self.assertEqual(self.check(), [])
        self.assertEqual(self.asked, ["v7-staging-refresh.timer", "v7-staging-refresh.service"])

    def test_not_installed_or_no_systemd_is_quiet(self):
        self.assertEqual(self.check(loaded="not-found", timer="inactive", result="exit-code", status="6"), [])
        self.assertEqual(self.asked, ["v7-staging-refresh.timer"])

        def no_systemctl(unit, *properties):
            raise FileNotFoundError("systemctl")
        self.assertEqual(watch.check(NOW.timestamp(), no_systemctl), [])

    def test_systemctl_failing_on_an_installed_machine_is_not_swallowed(self):
        def broken(unit, *properties):
            raise OSError("bus")
        with self.assertRaises(OSError):   # máy canh biến thành "Không kiểm được phần làm mới bản thử"
            watch.check(NOW.timestamp(), broken)

    def test_timer_not_active(self):
        self.assertEqual(self.check(timer="inactive"),
                         ["Timer v7-staging-refresh không chạy: bản thử không còn được làm mới từ bản sao lưu."])

    def test_exit_6_says_staging_has_a_migration_the_real_machine_lacks(self):
        found = self.check(result="exit-code", status="6", inactive=RAN - dt.timedelta(days=1))
        self.assertEqual(len(found), 1)
        self.assertTrue(found[0].startswith("Làm mới bản thử lỗi lúc 04:31 ngày 10/12: bản thử có migration máy thật chưa có"), found)
        self.assertTrue(found[0].endswith("DB bản thử cũ giữ nguyên."), found)

    def test_exit_7_says_the_real_db_grants_could_not_be_read(self):
        self.assertEqual(self.check(result="exit-code", status="7"),
                         ["Làm mới bản thử lỗi lúc 04:31 ngày 10/12: không đọc được quyền DB thật. DB bản thử cũ giữ nguyên."])

    def test_other_known_steps_are_named(self):
        for code, words in (("2", "cấu hình bản thử sai"), ("3", "lượt làm mới khác"), ("4", "không thấy bản sao lưu"),
                            ("5", "không khớp MANIFEST")):
            with self.subTest(code=code):
                found = self.check(result="exit-code", status=code)
                self.assertIn(words, found[0])
                self.assertIn("DB bản thử cũ giữ nguyên", found[0])

    def test_unknown_code_or_kill_does_not_claim_the_old_db_is_intact(self):
        # set -e dừng giữa bước thay DB (mã 1), hay bị giết khi quá 20 phút: không chắc DB cũ còn nguyên.
        self.assertEqual(self.check(result="exit-code", status="1"), ["Làm mới bản thử lỗi lúc 04:31 ngày 10/12: mã 1."])
        self.assertEqual(self.check(result="timeout", status="15"), ["Làm mới bản thử lỗi lúc 04:31 ngày 10/12: timeout."])
        self.assertEqual(self.check(result="exit-code", status="6", exited=None), [
            "Làm mới bản thử lỗi: " + watch.STEPS[6] + ". DB bản thử cũ giữ nguyên."])

    def test_a_failure_and_a_stopped_timer_are_both_reported(self):
        found = self.check(timer="inactive", result="exit-code", status="5")
        self.assertEqual([line.split(":")[0] for line in found], ["Timer v7-staging-refresh không chạy", "Làm mới bản thử lỗi lúc 04"])

    def test_last_success_older_than_26_hours(self):
        old = NOW - dt.timedelta(hours=27)
        self.assertEqual(self.check(exited=old, inactive=old, trigger=old),
                         ["Bản thử chưa làm mới được từ 06:00 ngày 09/12 (quá 26 giờ)."])
        recent = NOW - dt.timedelta(hours=25)
        self.assertEqual(self.check(exited=recent, inactive=recent, trigger=recent), [])

    def test_running_now_or_after_a_reboot_uses_the_timer(self):
        old = NOW - dt.timedelta(hours=30)
        # Đang chạy: systemd xóa giờ xong của lượt này, InactiveEnter còn là lượt trước; timer vừa chạy.
        self.assertEqual(self.check(exited=None, inactive=old, trigger=NOW - dt.timedelta(minutes=2)), [])
        # Vừa khởi động lại: service chưa có giờ nào, timer giữ lần chạy nhờ Persistent=true.
        self.assertEqual(self.check(exited=None, inactive=None, trigger=RAN), [])
        self.assertEqual(self.check(exited=None, inactive=None, trigger=old),
                         ["Bản thử chưa làm mới được từ 03:00 ngày 09/12 (quá 26 giờ)."])
        # Chưa có lượt nào (mới cài, chưa tới 04:30): im như sao lưu.
        self.assertEqual(self.check(exited=None, inactive=None, trigger=None), [])

    def test_threshold_follows_the_environment_value(self):
        with patch.object(watch, "HOURS", 0):
            self.assertEqual(self.check(), ["Bản thử chưa làm mới được từ 04:31 ngày 10/12 (quá 0 giờ)."])

    def test_stamp_reads_only_unix_timestamps(self):
        self.assertEqual([watch.stamp(value) for value in ("@1796798575", "", "n/a", None, "@x", "Wed 2026-12-09")],
                         [1796798575, None, None, None, None, None])


if __name__ == "__main__":
    unittest.main()
