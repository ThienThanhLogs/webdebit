"""Máy canh, job giấy bảo hiểm Zalo trên hao (BAO-HIEM-ZALO-01 F3, F4): chưa cài thì im; bước chép dừng thì chỉ báo câu đó; kênh bot
không đọc lại hai nhóm, đọc lỗi, sót tin hay còn giấy chưa tải được; bước nhập và bước ghi phí cũ, dừng giữa chừng hay có lỗi. Câu
báo không mang chữ lỗi tự do, tên hay mã nhóm. File giả, giờ giả; không cần hao."""

import datetime as dt
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import v7_insurance_watch as watch  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOW = dt.datetime(2026, 12, 9, 10, 0, tzinfo=VN).timestamp()
MINUTE = 60
IMPORT_OK = {"downloads": 15, "known": 15, "added": 0, "relinked": 0, "other": 0, "failed": 0, "waiting": 0}
POST_OK = {"cert_rows": 54, "books": 255, "posted": 0, "replayed": 0, "held": 0, "failed": 0}


def js_time(moment):
    """Giờ như `new Date().toISOString()` của kênh bot: UTC, mili giây, đuôi Z."""
    return dt.datetime.fromtimestamp(moment, dt.UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def status_text(at, waiting=0, **extra):
    """status.json của giay.js: lần đọc lại hai nhóm gần nhất và số giấy chưa tải được."""
    return json.dumps({"visit": {"at": js_time(at), "messages": 4, "gap": False, "error": "", **extra}, "waiting": waiting})


class Folder(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.healthy()

    def put(self, name, text, at):
        path = self.root / name
        path.write_text(text, encoding="utf-8")
        os.utime(path, (at, at))

    def status(self, at=NOW - 10 * MINUTE, **kwargs):
        self.put("status.json", status_text(at, **kwargs), at)

    def log(self, name, counts, at, before=""):
        self.put(name, before + (json.dumps(counts) if isinstance(counts, dict) else counts) + "\n", at)

    def healthy(self):
        self.put("copied", "", NOW - MINUTE)
        self.log("import-last.log", IMPORT_OK, NOW - 6 * MINUTE)
        self.log("post-last.log", POST_OK, NOW - 16 * MINUTE)
        self.status()

    def check(self):
        return watch.check(NOW, folder=self.root)


class InstalledTests(Folder):
    def test_not_installed_is_quiet(self):
        self.assertEqual(watch.check(NOW, folder=self.root / "khong-co"), [])

    def test_job_running_right_is_quiet(self):
        self.assertEqual(self.check(), [])

    def test_default_folder_comes_from_the_environment(self):
        with patch.dict(os.environ, {"WEBDEBIT_INSURANCE_WATCH_DIR": str(self.root)}):
            self.assertEqual(watch.check(NOW), [])
            self.status(waiting=1)
            self.assertEqual(len(watch.check(NOW)), 1)

    def test_copy_step_stopped_reports_only_that_line(self):
        self.put("copied", "", NOW - 21 * MINUTE)
        self.status(at=NOW - 80 * MINUTE)
        self.log("import-last.log", "Traceback", NOW - 80 * MINUTE)
        self.assertEqual(self.check(), [
            "Giấy bảo hiểm Zalo: bước chép trạng thái cho máy canh (insurance_watch_copy.sh, crontab của aohanh, 5 phút) dừng từ "
            "09:39 ngày 09/12: máy canh không thấy job; bước nhập và bước ghi phí chạy cùng crontab nên có thể cũng đã dừng."])
        self.put("copied", "", NOW - 19 * MINUTE)
        self.assertEqual([line.split(" từ ")[0] for line in self.check()], [   # còn chạy: các file khác lại được xét
            "Giấy bảo hiểm Zalo: kênh bot Zalo chưa đọc lại hai nhóm", "Giấy bảo hiểm Zalo: bước nhập (cron 5 phút) không có kết quả mới"])
        (self.root / "copied").unlink()
        self.assertEqual(len(found := self.check()), 1)
        self.assertIn("chưa chạy lần nào", found[0])


class ChannelTests(Folder):
    def test_channel_stopped_reading_the_groups_for_over_45_minutes(self):
        self.status(at=NOW - 44 * MINUTE)
        self.assertEqual(self.check(), [])
        self.status(at=NOW - 46 * MINUTE)
        self.assertEqual(self.check(), [
            "Giấy bảo hiểm Zalo: kênh bot Zalo chưa đọc lại hai nhóm từ 09:14 ngày 09/12 (46 phút; bình thường 15 phút một lần): giấy "
            "mới và booking mới chưa về, xem trang Bot Zalo."])

    def test_failed_reading_gap_and_waiting_pdfs(self):
        self.status(at=NOW - 5 * MINUTE, error="zalo_error")
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: lần đọc lại hai nhóm lúc 09:55 ngày 09/12 lỗi: Zalo không trả tin cũ của nhóm."])
        self.status(at=NOW - 5 * MINUTE, error="not_saved")
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: lần đọc lại hai nhóm lúc 09:55 ngày 09/12 lỗi: không ghi được file."])
        self.status(at=NOW - 5 * MINUTE, gap=True)
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: lần đọc lại hai nhóm lúc 09:55 ngày 09/12 chưa tới tin đã đọc lần trước: có "
                                        "thể sót giấy hay booking."])
        self.status(waiting=2)
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: còn 2 giấy PDF kênh bot chưa tải được: giấy đó chưa vào web, kênh thử lại 15 "
                                        "phút một lần."])

    def test_unknown_error_text_never_reaches_the_email(self):
        self.status(at=NOW - 5 * MINUTE, error="https://file-stal-1.dlfl.vn/x NHOM BOOKING MAU 1234567890123456789")
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: lần đọc lại hai nhóm lúc 09:55 ngày 09/12 lỗi: lỗi khác."])

    def test_unreadable_status(self):
        line = ["Giấy bảo hiểm Zalo: không đọc được trạng thái kênh bot Zalo (status.json)."]
        # File hỏng, khuôn của extension cũ, chưa đọc lần nào, giờ sai khuôn hay không múi giờ.
        for text in ("{", "[]", '{"heading": true}', '{"visit": null, "waiting": 0}', '{"visit": {"at": "hôm qua"}}',
                     '{"visit": {"at": "2026-12-09T09:00:00"}}'):
            self.put("status.json", text, NOW - MINUTE)
            self.assertEqual(self.check(), line, text)
        (self.root / "status.json").unlink()
        self.assertEqual(self.check(), line)


class ImportAndPostTests(Folder):
    def test_import_without_a_fresh_result(self):
        self.log("import-last.log", IMPORT_OK, NOW - 29 * MINUTE)
        self.assertEqual(self.check(), [])
        self.log("import-last.log", IMPORT_OK, NOW - 31 * MINUTE)
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: bước nhập (cron 5 phút) không có kết quả mới từ 09:29 ngày 09/12 (31 phút)."])
        (self.root / "import-last.log").unlink()
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: bước nhập (cron 5 phút) chưa có kết quả nào."])

    def test_import_stopped_midway_or_with_unreadable_pdfs(self):
        self.log("import-last.log", 'Traceback (most recent call last):\n  File "x"\nOSError: [Errno 28]', NOW - MINUTE)
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: bước nhập lượt 09:59 ngày 09/12 dừng giữa chừng, không ra số đếm: xem "
                                        "import-last.log trên hao."])
        self.log("import-last.log", {**IMPORT_OK, "known": 14, "failed": 1}, NOW - MINUTE, before="failed 0123456789ab ValueError\n")
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: bước nhập lượt 09:59 ngày 09/12 còn 1 giấy PDF đọc lỗi (1 lỗi ở lượt này, "
                                        "0 chờ đọc lại): giấy đó chưa vào web."])
        self.log("import-last.log", {**IMPORT_OK, "known": 13, "waiting": 2}, NOW - MINUTE)   # lượt chờ đọc lại vẫn báo
        self.assertEqual(len(self.check()), 1)
        self.log("import-last.log", {**IMPORT_OK, "failed": True}, NOW - MINUTE)   # không phải số đếm
        self.assertIn("dừng giữa chừng", self.check()[0])

    def test_post_without_a_fresh_result_stopped_midway_or_failing(self):
        self.log("post-last.log", POST_OK, NOW - 44 * MINUTE)   # một lượt mất khóa: chưa báo
        self.assertEqual(self.check(), [])
        self.log("post-last.log", POST_OK, NOW - 46 * MINUTE)
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: bước ghi phí (cron 15 phút) không có kết quả mới từ 09:14 ngày 09/12 "
                                        "(46 phút)."])
        self.log("post-last.log", "psql: error: connection refused", NOW - MINUTE)
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: bước ghi phí lượt 09:59 ngày 09/12 dừng giữa chừng, không ra số đếm: xem "
                                        "post-last.log trên hao."])
        self.log("post-last.log", {**POST_OK, "posted": 1, "failed": 2}, NOW - MINUTE, before="failed 0123456789ab LedgerError MONTH_LOCKED\n")
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: bước ghi phí lượt 09:59 ngày 09/12 có 2 giấy ghi lỗi (đã quay lại, lượt sau "
                                        "ghi lại): xem post-last.log trên hao."])
        (self.root / "post-last.log").unlink()
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: bước ghi phí (cron 15 phút) chưa có kết quả nào."])

    def test_long_runs_are_written_as_hours(self):
        self.log("post-last.log", POST_OK, NOW - 125 * MINUTE)
        self.assertIn("(2 giờ 5 phút)", self.check()[0])

    def test_every_line_starts_with_the_job_name(self):
        self.put("copied", "", NOW - MINUTE)
        self.status(at=NOW - 60 * MINUTE, error="x", gap=True, waiting=1)
        self.log("import-last.log", {**IMPORT_OK, "failed": 1}, NOW - MINUTE)
        self.log("post-last.log", {**POST_OK, "failed": 1}, NOW - MINUTE)
        found = self.check()
        self.assertEqual(len(found), 6)
        self.assertTrue(all(line.startswith("Giấy bảo hiểm Zalo: ") for line in found))


@unittest.skipIf(os.name == "nt" or not shutil.which("sh"), "script chép chạy dưới sh của Linux trên hao")
class CopyScriptTests(unittest.TestCase):
    """Chạy chính insurance_watch_copy.sh với HOME giả, rồi máy canh đọc bản chép."""

    def setUp(self):
        temp = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()   # script so đường thật của file
        self.home, self.out = temp / "home", temp / "watch"
        self.inbox = temp / "zalo-giay"
        self.job = self.home / "webdebit-insurance"
        for folder in (self.inbox, self.job, self.out):
            folder.mkdir(parents=True)

    def source(self, path, text, at, mode=0o644):
        path.write_text(text, encoding="utf-8")
        path.chmod(mode)
        os.utime(path, (at, at))

    def run_script(self):
        env = {"PATH": os.environ.get("PATH", ""), "HOME": str(self.home), "WEBDEBIT_INSURANCE_WATCH_DIR": str(self.out),
               "WEBDEBIT_ZALO_GIAY_DIR": str(self.inbox)}
        subprocess.run(["sh", str(ROOT / "tools/insurance_watch_copy.sh")], env=env, check=True, timeout=30)

    def test_copies_keep_their_time_skip_empty_logs_and_mark_the_run(self):
        now = dt.datetime.now(dt.UTC).timestamp()
        self.source(self.inbox / "status.json", status_text(now - 120), now - 120)
        self.source(self.job / "import-last.log", json.dumps(IMPORT_OK) + "\n", now - 60, mode=0o600)
        self.source(self.job / "post-last.log", json.dumps(POST_OK) + "\n", now - 600, mode=0o664)
        self.run_script()
        self.assertEqual(sorted(path.name for path in self.out.iterdir()), ["copied", "import-last.log", "post-last.log", "status.json"])
        for name, source in (("status.json", self.inbox), ("import-last.log", self.job), ("post-last.log", self.job)):
            copy = self.out / name
            self.assertEqual(copy.read_bytes(), (source / name).read_bytes())
            self.assertEqual(int(copy.stat().st_mtime), int((source / name).stat().st_mtime))
            self.assertEqual(stat.S_IMODE(copy.stat().st_mode), 0o640, name)
        self.assertEqual(watch.check(now, folder=self.out), [])
        # Lượt mất khóa để log rỗng: giữ bản chép của lượt có số đếm, chỉ chạm `copied`.
        self.source(self.job / "post-last.log", "", now, mode=0o664)
        os.utime(self.out / "copied", (now - 900, now - 900))
        self.run_script()
        self.assertEqual((self.out / "post-last.log").read_text(encoding="utf-8"), json.dumps(POST_OK) + "\n")
        self.assertGreater((self.out / "copied").stat().st_mtime, now - 60)
        self.assertFalse((self.out / ".chep").exists())

    def test_logs_wait_while_a_run_holds_the_job_lock(self):
        """Lượt đang chạy đã in dòng `failed` mà chưa in số đếm: không chép, để máy canh không báo nhầm "dừng giữa chừng"."""
        import fcntl
        now = dt.datetime.now(dt.UTC).timestamp()
        self.source(self.inbox / "status.json", status_text(now - 120), now - 120)
        self.source(self.job / "import-last.log", json.dumps(IMPORT_OK) + "\n", now - 300, mode=0o600)
        self.source(self.job / "post-last.log", json.dumps(POST_OK) + "\n", now - 600, mode=0o664)
        self.run_script()
        self.source(self.job / "import-last.log", "failed 0123456789ab ValueError\n", now - 5, mode=0o600)
        self.source(self.inbox / "status.json", status_text(now - 5, waiting=1), now - 5)
        with (self.job / "job.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            self.run_script()
        self.assertEqual((self.out / "import-last.log").read_text(encoding="utf-8"), json.dumps(IMPORT_OK) + "\n")
        found = watch.check(now, folder=self.out)   # status.json vẫn chép trong lúc khóa bị giữ
        self.assertEqual(len(found), 1)
        self.assertIn("còn 1 giấy PDF kênh bot chưa tải được", found[0])
        # Khóa đã nhả mà dòng cuối vẫn không phải số đếm: lượt đã chết giữa chừng thật, máy canh báo.
        self.run_script()
        self.assertEqual((self.out / "import-last.log").read_text(encoding="utf-8"), "failed 0123456789ab ValueError\n")
        self.assertIn("dừng giữa chừng", watch.check(now, folder=self.out)[-1])

    def test_never_follows_a_symlink_from_the_channel_and_stops_at_one_mebibyte(self):
        """Kênh bot ghi được thư mục giấy: symlink ở file hay ở thư mục không làm aohanh chép file khác ra chỗ v7app đọc."""
        now = dt.datetime.now(dt.UTC).timestamp()
        secret = self.home / "secret.txt"
        self.source(secret, status_text(now - 60), now - 60, mode=0o600)
        self.source(self.job / "import-last.log", json.dumps(IMPORT_OK) + "\n", now - 60, mode=0o600)
        self.source(self.job / "post-last.log", json.dumps(POST_OK) + "\n", now - 60, mode=0o664)
        (self.inbox / "status.json").symlink_to(secret)
        self.run_script()
        self.assertEqual(sorted(path.name for path in self.out.iterdir()), ["copied", "import-last.log", "post-last.log"])
        self.assertEqual(watch.check(now, folder=self.out),
                         ["Giấy bảo hiểm Zalo: không đọc được trạng thái kênh bot Zalo (status.json)."])
        # Thư mục giấy là symlink sang chỗ có status.json: cũng bỏ.
        other = self.home / "other"
        other.mkdir()
        self.source(other / "status.json", secret.read_text(encoding="utf-8"), now - 60)
        shutil.rmtree(self.inbox)
        self.inbox.symlink_to(other, target_is_directory=True)
        self.run_script()
        self.assertFalse((self.out / "status.json").exists())
        # File thật mà lớn: chỉ lấy 1 MiB, bản chép hỏng thì máy canh báo không đọc được.
        self.inbox.unlink()
        self.inbox.mkdir()
        big = {**json.loads(status_text(now - 60)), "pad": "x" * (2 << 20)}
        self.source(self.inbox / "status.json", json.dumps(big), now - 60)
        self.run_script()
        self.assertEqual((self.out / "status.json").stat().st_size, 1 << 20)
        self.assertIn("không đọc được trạng thái kênh bot Zalo", watch.check(now, folder=self.out)[0])


if __name__ == "__main__":
    unittest.main()
