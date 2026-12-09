"""Máy canh, job giấy bảo hiểm Zalo trên hao (BAO-HIEM-ZALO-01 F3): chưa cài thì im; bước chép dừng thì chỉ báo câu đó; bộ tải
không mở được nhóm bảo hiểm (cả khi trang vẫn ghi status đều), bộ đọc booking đứng, lỗi hay sót tin; bước nhập và bước ghi phí cũ,
dừng giữa chừng hay có lỗi. Câu báo không mang chữ lỗi tự do, tên hay id nhóm. File giả, giờ giả; không cần hao."""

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
OPEN_GROUP = {"rows": 1, "selected": 1, "mine": 1, "titled": 1, "bound": True, "box": True, "typed": True}
LOST = {"rows": 16, "selected": 1, "mine": 0, "titled": 1, "bound": False, "box": True, "typed": False}
IMPORT_OK = {"downloads": 15, "known": 15, "added": 0, "relinked": 0, "other": 0, "failed": 0, "waiting": 0}
POST_OK = {"cert_rows": 54, "books": 255, "posted": 0, "replayed": 0, "held": 0, "failed": 0}


def js_time(moment):
    """Giờ như `new Date().toISOString()` của extension: UTC, mili giây, đuôi Z."""
    return dt.datetime.fromtimestamp(moment, dt.UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def visit(at, **extra):
    return {"at": js_time(at), "opened": True, "steps": 0, "messages": 4, "texts": 1, "sent": 1, "gap": False, "error": "", **extra}


class Folder(unittest.TestCase):
    def setUp(self):
        temp = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.root = temp / "watch"
        self.state = temp / "state"
        self.root.mkdir()
        self.state.mkdir()
        self.healthy()

    def put(self, name, text, at):
        path = self.root / name
        path.write_text(text, encoding="utf-8")
        os.utime(path, (at, at))

    def status(self, at=NOW - 2 * MINUTE, heading=True, booking="default", open_=None, downloads="allow"):
        body = {"heading": heading, "files": 15, "controls": 15, "autoDownloads": downloads,
                "booking": visit(NOW - 10 * MINUTE) if booking == "default" else booking,
                "open": OPEN_GROUP if open_ is None else open_}
        self.put("status.json", json.dumps(body), at)

    def log(self, name, counts, at, before=""):
        self.put(name, before + (json.dumps(counts) if isinstance(counts, dict) else counts) + "\n", at)

    def healthy(self):
        self.fresh(NOW)
        self.status()

    def fresh(self, now):
        """Bước chép, bước nhập, bước ghi đều chạy đúng nhịp tới `now`; status giữ nguyên."""
        self.put("copied", "", now - MINUTE)
        self.log("import-last.log", IMPORT_OK, now - 6 * MINUTE)
        self.log("post-last.log", POST_OK, now - 16 * MINUTE)

    def check(self, now=NOW, **kwargs):
        kwargs.setdefault("state_dir", self.state)
        if now != NOW:
            self.fresh(now)
        return watch.check(now, folder=self.root, **kwargs)

    def mark(self):
        path = self.state / watch.STATE_FILE
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


class InstalledTests(Folder):
    def test_not_installed_is_quiet_and_writes_nothing(self):
        self.assertEqual(watch.check(NOW, folder=self.root / "khong-co", state_dir=self.state), [])
        self.assertEqual(list(self.state.iterdir()), [])

    def test_job_running_right_is_quiet(self):
        self.assertEqual(self.check(), [])
        self.assertIsNone(self.mark())

    def test_default_folder_comes_from_the_environment(self):
        with patch.dict(os.environ, {"WEBDEBIT_INSURANCE_WATCH_DIR": str(self.root)}):
            self.assertEqual(watch.check(NOW), [])
            self.status(heading=False, at=NOW - 40 * MINUTE)
            self.assertEqual(len(watch.check(NOW)), 1)

    def test_copy_step_stopped_reports_only_that_line(self):
        self.put("copied", "", NOW - 21 * MINUTE)
        self.status(heading=False, at=NOW - 80 * MINUTE, booking=visit(NOW - 90 * MINUTE))
        self.log("import-last.log", "Traceback", NOW - 80 * MINUTE)
        self.assertEqual(self.check(), [
            "Giấy bảo hiểm Zalo: bước chép trạng thái cho máy canh (insurance_watch_copy.sh, crontab của aohanh, 5 phút) dừng từ "
            "09:39 ngày 09/12: máy canh không thấy job; bước nhập và bước ghi phí chạy cùng crontab nên có thể cũng đã dừng."])
        self.put("copied", "", NOW - 19 * MINUTE)
        self.assertEqual([line.split(" từ ")[0] for line in self.check()], [   # còn chạy: các file khác lại được xét
            "Giấy bảo hiểm Zalo: extension chưa mở được nhóm bảo hiểm", "Giấy bảo hiểm Zalo: bước nhập (cron 5 phút) không có kết quả mới"])
        (self.root / "copied").unlink()
        self.assertEqual(len(found := self.check()), 1)
        self.assertIn("chưa chạy lần nào", found[0])


class LoaderTests(Folder):
    def test_insurance_group_not_open_and_page_quiet_for_over_30_minutes(self):
        self.status(heading=False, at=NOW - 31 * MINUTE, booking=visit(NOW - 50 * MINUTE), open_=LOST)
        self.assertEqual(self.check(), [
            "Giấy bảo hiểm Zalo: extension chưa mở được nhóm bảo hiểm từ 09:29 ngày 09/12 (31 phút): không tải giấy mới, không ghé "
            "nhóm booking. Trang: 16 dòng hội thoại, 1 đang chọn, 0 của nhóm, 1 mang tên nhóm, không có dòng đúng id, có ô tìm, ô tìm "
            "không giữ tên nhóm."])   # bộ đọc booking cũng cũ (50 phút) nhưng không thành câu thứ hai

    def test_not_open_after_a_restart_is_fine_for_a_while(self):
        self.status(heading=False, at=NOW - 29 * MINUTE, booking=None, open_={"rows": 0})
        self.assertEqual(self.check(), [])
        self.status(heading=False, at=NOW - 31 * MINUTE, booking=None, open_={"rows": 0})
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: extension chưa mở được nhóm bảo hiểm từ 09:29 ngày 09/12 (31 phút): "
                                        "không tải giấy mới, không ghé nhóm booking. Trang: không rõ."])

    def test_page_retyping_every_few_seconds_is_caught_through_the_mark(self):
        """Trang gõ tìm lại mỗi 10 giây: status ghi đều nên giờ sửa file luôn mới; mốc của máy canh giữ lúc đầu tiên thấy false."""
        for minutes, expected in ((0, 0), (15, 0), (29, 0), (31, 1)):
            self.status(heading=False, at=NOW + minutes * MINUTE - 5, booking=None, open_=LOST)
            found = self.check(NOW + minutes * MINUTE)
            self.assertEqual(len(found), expected, minutes)
        self.assertIn("từ 09:59 ngày 09/12 (31 phút)", found[0])
        self.assertEqual(self.mark()["closed_since"], NOW - 5)

    def test_open_again_or_a_booking_visit_or_an_old_mark_starts_over(self):
        self.status(heading=False, at=NOW - 5, booking=None)
        self.check()
        self.status(heading=True, at=NOW + 15 * MINUTE)
        self.assertEqual(self.check(NOW + 15 * MINUTE), [])
        self.assertEqual(self.mark(), {})
        # Lượt sau lại thấy false: tính lại từ giờ sửa file, không từ mốc cũ.
        self.status(heading=False, at=NOW + 30 * MINUTE - 5, booking=visit(NOW + 20 * MINUTE))
        self.check(NOW + 30 * MINUTE)
        self.assertEqual(self.mark()["closed_since"], NOW + 30 * MINUTE - 5)
        # Có lần ghé booking sau mốc: nhóm đã mở ở giữa hai lượt, mốc tính lại.
        self.status(heading=False, at=NOW + 45 * MINUTE - 5, booking=visit(NOW + 35 * MINUTE))
        self.check(NOW + 45 * MINUTE)
        self.assertEqual(self.mark()["closed_since"], NOW + 45 * MINUTE - 5)
        # Máy canh không chạy hơn 40 phút (hao tắt rồi bật, trang nạp lại chưa ghé booking): không nối mốc cũ.
        self.status(heading=False, at=NOW + 100 * MINUTE - 5, booking=None)
        self.assertEqual(self.check(NOW + 100 * MINUTE), [])
        self.assertEqual(self.mark()["closed_since"], NOW + 100 * MINUTE - 5)

    def test_dry_run_and_no_state_folder_write_no_mark(self):
        self.status(heading=False, at=NOW - 5, booking=None)
        self.check(save_state=False)
        self.assertIsNone(self.mark())
        self.assertEqual(watch.check(NOW, folder=self.root, state_dir=None), [])

    def test_unreadable_status(self):
        self.put("status.json", "{", NOW - MINUTE)
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: không đọc được trạng thái extension (status.json)."])
        self.put("status.json", json.dumps({"files": 1}), NOW - MINUTE)
        self.assertEqual(len(self.check()), 1)
        (self.root / "status.json").unlink()
        self.assertEqual(len(self.check()), 1)

    def test_several_downloads_blocked(self):
        self.status(downloads="allow")
        self.assertEqual(self.check(), [])
        for value, label in (("", "trống"), ("block", "chặn"), ("ask", "hỏi người bấm"), ("error: Failed", "lỗi"),
                             ("khac", "giá trị lạ")):
            self.status(downloads=value)
            self.assertEqual(self.check(), [f"Giấy bảo hiểm Zalo: Chromium không cho extension tự tải nhiều file (đang là: {label}): "
                                            "mỗi lần nạp trang chỉ tải được một giấy."], value)


class BookingReaderTests(Folder):
    def test_reader_stopped_visiting_for_over_45_minutes(self):
        self.status(booking=visit(NOW - 44 * MINUTE))
        self.assertEqual(self.check(), [])
        self.status(booking=visit(NOW - 46 * MINUTE), at=NOW - 46 * MINUTE)
        self.assertEqual(self.check(), [
            "Giấy bảo hiểm Zalo: bộ đọc nhóm booking không ghé từ 09:14 ngày 09/12 (46 phút; bình thường 15 phút một lần): booking "
            "mới không về hao, trang Zalo Web hay container có thể đã đứng."])

    def test_native_host_not_found_freezes_the_status_with_heading_true(self):
        """Dựng lại container 9/12/2026: native host "not found" nên status.json không được ghi gì, `heading` giữ true cũ, còn bước
        nhập và bước ghi vẫn chạy. Chỉ ca `booking.at` cũ bắt được: im tới 45 phút, không ghi mốc, rồi đúng một câu."""
        frozen = NOW - 44 * MINUTE
        self.status(at=frozen, booking=visit(frozen))
        self.assertEqual(self.check(), [])
        self.assertIsNone(self.mark())
        self.assertEqual(self.check(now=NOW + 15 * MINUTE), [
            "Giấy bảo hiểm Zalo: bộ đọc nhóm booking không ghé từ 09:16 ngày 09/12 (59 phút; bình thường 15 phút một lần): booking "
            "mới không về hao, trang Zalo Web hay container có thể đã đứng."])

    def test_failed_visit_and_gap_are_reported_with_fixed_words_only(self):
        self.status(booking=visit(NOW - 5 * MINUTE, opened=False, error="booking group not opened"))
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: lần ghé nhóm booking lúc 09:55 ngày 09/12 lỗi: không mở được nhóm booking."])
        self.status(booking=visit(NOW - 5 * MINUTE, error="not stored"))
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: lần ghé nhóm booking lúc 09:55 ngày 09/12 lỗi: native host không lưu được tin."])
        self.status(booking=visit(NOW - 5 * MINUTE, steps=60, gap=True))
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: lần ghé nhóm booking lúc 09:55 ngày 09/12 cuộn hết mức (60 lần cuộn) mà "
                                        "chưa gặp tin đã đọc lần trước: có thể sót tin booking."])

    def test_unknown_error_text_never_reaches_the_email(self):
        """Chữ lỗi của trình duyệt có thể mang selector hay tên nhóm: chỉ ghi "lỗi khác"."""
        secret = "Failed to execute 'querySelector': '#group-item-g1234567890123456789' NHOM BOOKING MAU"
        self.status(booking=visit(NOW - 5 * MINUTE, error=secret), open_=LOST)
        found = self.check()
        self.assertEqual(found, ["Giấy bảo hiểm Zalo: lần ghé nhóm booking lúc 09:55 ngày 09/12 lỗi: lỗi khác, xem status.json trên hao."])
        for line in found:
            for word in ("querySelector", "1234567890", "NHOM", "BOOKING MAU"):
                self.assertNotIn(word, line)

    def test_broken_visit_time_is_reported(self):
        self.status(booking={**visit(NOW), "at": "hôm qua"})
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: không đọc được giờ lần ghé nhóm booking (status.json)."])
        self.status(booking={**visit(NOW), "at": "2026-12-09T09:00:00", "error": "not stored"})   # không múi giờ
        self.assertEqual(self.check(), ["Giấy bảo hiểm Zalo: không đọc được giờ lần ghé nhóm booking (status.json).",
                                        "Giấy bảo hiểm Zalo: lần ghé nhóm booking lỗi: native host không lưu được tin."])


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
        self.status(heading=False, at=NOW - 40 * MINUTE, booking=visit(NOW - 60 * MINUTE, error="x", gap=True), downloads="")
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
        self.inbox = self.home / "webdebit-zalo-browser/Downloads/webdebit-insurance"
        self.job = self.home / "webdebit-insurance"
        for folder in (self.inbox, self.job, self.out):
            folder.mkdir(parents=True)

    def source(self, path, text, at, mode=0o644):
        path.write_text(text, encoding="utf-8")
        path.chmod(mode)
        os.utime(path, (at, at))

    def run_script(self):
        env = {"PATH": os.environ.get("PATH", ""), "HOME": str(self.home), "WEBDEBIT_INSURANCE_WATCH_DIR": str(self.out)}
        subprocess.run(["sh", str(ROOT / "tools/insurance_watch_copy.sh")], env=env, check=True, timeout=30)

    def test_copies_keep_their_time_skip_empty_logs_and_mark_the_run(self):
        now = dt.datetime.now(dt.UTC).timestamp()
        status = {"heading": True, "files": 1, "controls": 1, "autoDownloads": "allow", "booking": visit(now - 300), "open": OPEN_GROUP}
        self.source(self.inbox / "status.json", json.dumps(status), now - 120)
        self.source(self.job / "import-last.log", json.dumps(IMPORT_OK) + "\n", now - 60, mode=0o600)
        self.source(self.job / "post-last.log", json.dumps(POST_OK) + "\n", now - 600, mode=0o664)
        self.run_script()
        self.assertEqual(sorted(path.name for path in self.out.iterdir()), ["copied", "import-last.log", "post-last.log", "status.json"])
        for name, source in (("status.json", self.inbox), ("import-last.log", self.job), ("post-last.log", self.job)):
            copy = self.out / name
            self.assertEqual(copy.read_bytes(), (source / name).read_bytes())
            self.assertEqual(int(copy.stat().st_mtime), int((source / name).stat().st_mtime))
            self.assertEqual(stat.S_IMODE(copy.stat().st_mode), 0o640, name)
        self.assertEqual(watch.check(now, folder=self.out, state_dir=None), [])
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
        status = {"heading": True, "autoDownloads": "allow", "booking": visit(now - 300), "open": OPEN_GROUP}
        self.source(self.inbox / "status.json", json.dumps(status), now - 120)
        self.source(self.job / "import-last.log", json.dumps(IMPORT_OK) + "\n", now - 300, mode=0o600)
        self.source(self.job / "post-last.log", json.dumps(POST_OK) + "\n", now - 600, mode=0o664)
        self.run_script()
        self.source(self.job / "import-last.log", "failed 0123456789ab ValueError\n", now - 5, mode=0o600)
        self.source(self.inbox / "status.json", json.dumps({**status, "autoDownloads": "block"}), now - 5)
        with (self.job / "job.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            self.run_script()
        self.assertEqual((self.out / "import-last.log").read_text(encoding="utf-8"), json.dumps(IMPORT_OK) + "\n")
        found = watch.check(now, folder=self.out, state_dir=None)   # status.json vẫn chép trong lúc khóa bị giữ
        self.assertEqual(len(found), 1)
        self.assertIn("Chromium không cho extension tự tải nhiều file", found[0])
        # Khóa đã nhả mà dòng cuối vẫn không phải số đếm: lượt đã chết giữa chừng thật, máy canh báo.
        self.run_script()
        self.assertEqual((self.out / "import-last.log").read_text(encoding="utf-8"), "failed 0123456789ab ValueError\n")
        self.assertIn("dừng giữa chừng", watch.check(now, folder=self.out, state_dir=None)[-1])

    def test_never_follows_a_symlink_from_the_container_and_stops_at_one_mebibyte(self):
        """Container ghi được Downloads: symlink ở file hay ở thư mục không làm aohanh chép file khác ra chỗ v7app đọc."""
        now = dt.datetime.now(dt.UTC).timestamp()
        secret = self.home / "secret.txt"
        self.source(secret, json.dumps({"heading": True, "autoDownloads": "allow"}), now - 60, mode=0o600)
        self.source(self.job / "import-last.log", json.dumps(IMPORT_OK) + "\n", now - 60, mode=0o600)
        self.source(self.job / "post-last.log", json.dumps(POST_OK) + "\n", now - 60, mode=0o664)
        (self.inbox / "status.json").symlink_to(secret)
        self.run_script()
        self.assertEqual(sorted(path.name for path in self.out.iterdir()), ["copied", "import-last.log", "post-last.log"])
        self.assertEqual(watch.check(now, folder=self.out, state_dir=None),
                         ["Giấy bảo hiểm Zalo: không đọc được trạng thái extension (status.json)."])
        # Thư mục của extension là symlink sang chỗ có status.json: cũng bỏ.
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
        big = {"heading": True, "autoDownloads": "allow", "booking": visit(now - 300), "pad": "x" * (2 << 20)}
        self.source(self.inbox / "status.json", json.dumps(big), now - 60)
        self.run_script()
        self.assertEqual((self.out / "status.json").stat().st_size, 1 << 20)
        self.assertIn("không đọc được trạng thái extension", watch.check(now, folder=self.out, state_dir=None)[0])


if __name__ == "__main__":
    unittest.main()
