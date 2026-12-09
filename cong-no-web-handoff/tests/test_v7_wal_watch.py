"""Máy canh, lưu WAL ra ngoài máy (WAL-PITR-01): chưa cài thì im; tắt, lỗi kéo dài, chậm, kho không ổn, bản nền cũ thì báo; lỗi lẻ
tự lành và đêm không có WAL mới thì không báo. Dữ liệu giả theo khuôn `pg_stat_archiver` và `pgbackrest info --output=json`."""

import datetime as dt
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import v7_wal_watch as watch  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOW = dt.datetime(2026, 12, 20, 9, 0, tzinfo=VN)


def iso(minutes_ago):
    return (NOW - dt.timedelta(minutes=minutes_ago)).isoformat()


def epoch(hours_ago):
    return int((NOW - dt.timedelta(hours=hours_ago)).timestamp())


class WalWatchTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def archiver(self, **change):
        body = {"at": iso(5), "archive_mode": "on", "archived_count": 40, "last_archived_wal": "000000010000000000000030",
                "last_archived_time": iso(20), "failed_count": 0, "last_failed_wal": None, "last_failed_time": None,
                "current_wal": "000000010000000000000031", **change}
        (self.root / "archiver.json").write_text(json.dumps(body), encoding="utf-8")

    def info(self, stanzas=None, repos=None, backups=None, **change):
        """Khuôn `pgbackrest --output=json info` đo trong diễn tập 8/12/2026: kho 1 S3 mã hóa, kho 2 thư mục."""
        repos = repos if repos is not None else [{"key": 1, "cipher": "aes-256-cbc", "status": {"code": 0, "message": "ok"}},
                                                 {"key": 2, "cipher": "none", "status": {"code": 0, "message": "ok"}}]
        backups = backups if backups is not None else [
            self.backup("full", 100, 1), self.backup("diff", 5, 1), self.backup("full", 100, 2), self.backup("diff", 5, 2)]
        stanza = {"name": "main", "status": {"code": 0, "message": "ok"}, "repo": repos, "backup": backups, **change}
        path = self.root / "info.json"
        path.write_text(json.dumps(stanzas if stanzas is not None else [stanza]), encoding="utf-8")
        os.utime(path, (NOW.timestamp() - 300, NOW.timestamp() - 300))   # timer vừa ghi 5 phút trước giờ giả

    @staticmethod
    def backup(kind, hours_ago, repo, error=False):
        return {"type": kind, "error": error, "database": {"id": 1, "repo-key": repo},
                "timestamp": {"start": epoch(hours_ago + 1), "stop": epoch(hours_ago)}}

    def check(self):
        return watch.check(NOW.timestamp(), folder=self.root)

    def test_not_installed_is_quiet(self):
        self.assertEqual(watch.check(NOW.timestamp(), folder=self.root / "khong-co"), [])
        self.assertEqual(self.check(), [])

    def test_healthy_is_quiet_even_when_the_night_has_no_new_wal(self):
        self.archiver(last_archived_time=iso(600))   # 10 giờ không có đoạn mới: DB nghỉ, không phải lỗi
        self.info()
        self.assertEqual(self.check(), [])

    def test_archive_mode_off(self):
        self.archiver(archive_mode="off")
        self.info()
        self.assertEqual(self.check(), ["Lưu WAL đang tắt (archive_mode khác on): bản nền và WAL không còn ra ngoài máy."])

    def test_short_failure_heals_without_alert(self):
        self.archiver(failed_count=3, last_failed_wal="000000010000000000000031", last_failed_time=iso(2), last_archived_time=iso(10))
        self.info()
        self.assertEqual(self.check(), [])

    def test_failure_lasting_more_than_thirty_minutes(self):
        self.archiver(failed_count=30, last_failed_wal="000000010000000000000031", last_failed_time=iso(1), last_archived_time=iso(45))
        self.info()
        self.assertEqual(self.check(), ["Lưu WAL ra ngoài máy đang lỗi (lần đẩy được cuối 08:15 ngày 20/12; lỗi gần nhất 08:59 ngày "
                                        "20/12, đoạn 000000010000000000000031): xem journal của PostgreSQL và log pgBackRest."])

    def test_failure_older_than_the_last_success_is_history(self):
        self.archiver(failed_count=30, last_failed_wal="00000001000000000000002A", last_failed_time=iso(300), last_archived_time=iso(50))
        self.info()
        self.assertEqual(self.check(), [])

    def test_never_archived(self):
        self.archiver(archived_count=0, last_archived_wal=None, last_archived_time=None, failed_count=4,
                      last_failed_wal="000000010000000000000001", last_failed_time=iso(1))
        self.info()
        self.assertIn("chưa đẩy được đoạn nào", self.check()[0])

    def test_backlog_counts_segments_across_log_boundaries(self):
        self.archiver(last_archived_wal="0000000100000002000000FC", current_wal="000000010000000300000004")
        self.info()
        self.assertEqual(self.check(), ["Lưu WAL chậm: 8 đoạn (khoảng 128 MB) chưa ra ngoài máy, pg_wal đang phình trên ổ của hao."])
        self.archiver(last_archived_wal="0000000100000002000000FD", current_wal="000000010000000300000004")
        self.assertEqual(self.check(), [])
        self.archiver(last_archived_wal="000000010000000000000030", current_wal="000000020000000000000040")   # timeline mới sau phục hồi
        self.assertEqual(self.check(), [])

    def test_stale_or_bad_status_files(self):
        self.archiver(at=iso(90))
        self.info()
        self.assertEqual(self.check(), ["Trạng thái lưu WAL không được đọc lại từ 07:30 ngày 20/12: xem timer webdebit-wal-status."])
        (self.root / "archiver.json").write_text("{", encoding="utf-8")
        self.assertEqual(self.check(), ["Không đọc được trạng thái lưu WAL (archiver.json)."])
        self.archiver(at="2026-12-20T08:55:00")   # thiếu múi giờ
        self.assertEqual(self.check(), ["Không đọc được trạng thái lưu WAL (archiver.json)."])
        (self.root / "info.json").unlink()
        self.archiver()
        self.assertEqual(self.check(), ["Không đọc được trạng thái lưu WAL (info.json)."])

    def test_wrong_passphrase_message_is_cut_to_one_printable_line(self):
        """Đo 8/12/2026: mật khẩu mã hóa sai, `info` vẫn thoát 0 và thông báo của kho mang byte rác qua nhiều dòng."""
        self.archiver()
        garbage = ("[FormatError] unable to load info file '/webdebit/backup/main/backup.info' or '/webdebit/backup/main/backup.info.copy':"
                   "\nFormatError: key/value found outside of section at line 1: \x8f\x1b\ufffdoquv\nHINT: has a stanza-create been performed?")
        self.info(repos=[{"key": 1, "status": {"code": 99, "message": garbage}}, {"key": 2, "status": {"code": 0, "message": "ok"}}])
        self.assertEqual(self.check(), ["Kho bản nền main, kho 1 báo: [FormatError] unable to load info file '/webdebit/backup/main/backup.info' "
                                        "or '/webdebit/backup/main/backup.info.copy':. Chạy `pgbackrest --stanza=main --repo=1 check` trên hao."])
        self.info(repos=[{"key": 1, "status": {"code": 99, "message": "x" * 200}}, {"key": 2, "status": {"code": 0, "message": "ok"}}])
        self.assertEqual(self.check(), [f"Kho bản nền main, kho 1 báo: {'x' * 117}.... Chạy `pgbackrest --stanza=main --repo=1 check` trên hao."])
        self.info(repos=[{"key": 1, "status": {"code": 99, "message": "key/value: \x8f\x1b ok"}}, {"key": 2, "status": {"code": 0, "message": "ok"}}])
        self.assertEqual(self.check(), ["Kho bản nền main, kho 1 báo: key/value: ?? ok. Chạy `pgbackrest --stanza=main --repo=1 check` trên hao."])

    def test_repository_problems(self):
        self.archiver()
        self.info(repos=[{"key": 1, "status": {"code": 99, "message": "other"}}, {"key": 2, "status": {"code": 0, "message": "ok"}}])
        self.assertEqual(self.check(), ["Kho bản nền main, kho 1 báo: other. Chạy `pgbackrest --stanza=main --repo=1 check` trên hao."])
        self.info(backups=[self.backup("full", 3, 1)])
        self.assertEqual(self.check(), ["Kho bản nền main, kho 2 chưa có bản nền nào."])
        self.info(backups=[self.backup("full", 30, 1), self.backup("diff", 2, 2)])
        self.assertEqual(self.check(), ["Bản nền mới nhất của kho 1 (main) từ 03:00 ngày 19/12, quá 26 giờ: "
                                        "xem timer webdebit-pgbackrest-full và webdebit-pgbackrest-diff."])
        self.info(backups=[self.backup("full", 30, 1), self.backup("diff", 2, 1, error=True), self.backup("diff", 2, 2)])
        self.assertEqual(self.check(), ["Bản nền mới nhất của kho 1 (main) có trang dữ liệu lỗi checksum: chạy "
                                        "`pgbackrest --stanza=main --repo=1 verify` và xem log pgBackRest."])
        self.info(repos=[], status={"code": 1, "message": "missing stanza path"})
        self.assertEqual(self.check(), ["Kho bản nền main báo: missing stanza path. Chạy `pgbackrest --stanza=main check` trên hao."])
        self.info(stanzas={"name": "main"})
        self.assertEqual(self.check(), ["Không đọc được trạng thái kho bản nền (info.json)."])

    def test_info_not_refreshed_when_the_repository_is_unreachable(self):
        self.archiver()
        self.info()
        old = NOW.timestamp() - 2 * 3600
        os.utime(self.root / "info.json", (old, old))
        self.assertEqual(self.check(), ["Trạng thái kho bản nền không được đọc lại từ 07:00 ngày 20/12: xem timer webdebit-wal-status "
                                        "(kho ngoài máy có thể không tới được)."])

    def test_status_files_from_the_rehearsal_are_quiet(self):
        """Hai file do `webdebit-wal-status.sh` ghi trong diễn tập Docker 8/12/2026 (giờ dời về NOW): máy canh im."""
        self.archiver(at="2026-12-20T01:55:00.207204+00:00", last_archived_time="2026-12-20T01:40:33.585856+00:00",
                      last_archived_wal="00000001000000000000000E", current_wal="00000001000000000000000F", archived_count=16)
        self.info()
        self.assertEqual(self.check(), [])

if __name__ == "__main__":
    unittest.main()
