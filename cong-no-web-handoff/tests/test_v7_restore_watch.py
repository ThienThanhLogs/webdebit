"""Máy canh, diễn tập phục hồi (PHUC-HOI-THU-01): chưa cài thì im; lượt gần nhất hỏng thì báo; không lượt đạt trong 8 ngày thì
báo; BỎ QUA không thay lượt đạt; file hỏng hay sai nhãn không che PC khác. Dữ liệu giả, không cần hao."""

import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import v7_restore_watch as watch  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOW = dt.datetime(2026, 12, 20, 9, 0, tzinfo=VN)


def iso(days_ago):
    return (NOW - dt.timedelta(days=days_ago)).isoformat(timespec="seconds")


class RestoreWatchTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def write(self, label, status="PASS", step="done", at=1, last_pass=None, **extra):
        body = {"format": 1, "label": label, "status": status, "step": step, "at": iso(at),
                "last_pass": iso(last_pass) if last_pass is not None else (iso(at) if status == "PASS" else None), **extra}
        (self.root / f"{label}.json").write_text(json.dumps(body), encoding="utf-8")

    def check(self, **kwargs):
        return watch.check(NOW.timestamp(), folder=self.root, **kwargs)

    def test_not_installed_is_quiet(self):
        self.assertEqual(watch.check(NOW.timestamp(), folder=self.root / "khong-co"), [])
        self.assertEqual(self.check(), [])

    def test_recent_pass_is_quiet(self):
        self.write("pc-van-phong", at=2)
        self.assertEqual(self.check(), [])

    def test_latest_failure_names_step_time_and_pc(self):
        self.write("pc-van-phong", status="FAIL", step="globals", at=0.5, last_pass=3)
        self.assertEqual(self.check(), ["Diễn tập phục hồi bản sao lưu hỏng ở bước dựng role (lúc 21:00 ngày 19/12 trên PC pc-van-phong): "
                                        "xem restore-drill.log cạnh bản đã kéo trên PC đó."])

    def test_skip_does_not_alarm_while_the_last_pass_is_fresh(self):
        self.write("pc-van-phong", status="SKIP", step="docker", at=1, last_pass=6)
        self.assertEqual(self.check(), [])

    def test_no_pass_within_eight_days(self):
        self.write("pc-van-phong", status="SKIP", step="docker", at=1, last_pass=9)
        self.assertEqual(self.check(), ["Diễn tập phục hồi bản sao lưu không có lượt đạt trong 8 ngày (lần đạt cuối 09:00 ngày 11/12; "
                                        "lần thử gần nhất 09:00 ngày 19/12 trên PC pc-van-phong: bỏ qua, bước Docker): "
                                        "xem task Webdebit V7 Restore Drill trên PC."])
        self.write("pc-van-phong", status="FAIL", step="checker", at=1)
        found = self.check()
        self.assertEqual(len(found), 2)
        self.assertIn("chưa có lượt đạt nào", found[1])

    def test_old_pass_from_one_pc_is_covered_by_a_recent_pass_from_another(self):
        self.write("pc-cu", at=20)
        self.write("pc-van-phong", at=3)
        self.assertEqual(self.check(), [])
        self.assertEqual(len(self.check(days=2)), 1)

    def test_latest_is_by_time_not_by_file(self):
        self.write("pc-cu", status="FAIL", step="decrypt", at=4, last_pass=10)
        self.write("pc-van-phong", at=1)
        self.assertEqual(self.check(), [])

    def test_bad_files_are_reported_without_hiding_good_ones(self):
        (self.root / "hong.json").write_text("{", encoding="utf-8")
        self.write("sai-nhan")
        body = json.loads((self.root / "sai-nhan.json").read_text(encoding="utf-8"))
        (self.root / "sai-nhan.json").write_text(json.dumps({**body, "label": "khac"}), encoding="utf-8")
        (self.root / "to.json").write_text(json.dumps({"format": 1, "pad": "x" * 5000}), encoding="utf-8")
        self.write("pc-van-phong", status="FAIL", step="restore", at=0.2, last_pass=2)
        self.write("buoc-la", step="xoa-db")
        self.write("gio-hong", at=1)
        body = json.loads((self.root / "gio-hong.json").read_text(encoding="utf-8"))
        (self.root / "gio-hong.json").write_text(json.dumps({**body, "at": "2026-12-19T09:00:00"}), encoding="utf-8")
        (self.root / "Khong Hop Le.json").write_text("{}", encoding="utf-8")   # tên ngoài khuôn nhãn: không phải file của lệnh nhận
        found = self.check()
        self.assertEqual([line for line in found if line.startswith("Không đọc")],
                         [f"Không đọc được kết quả diễn tập phục hồi của PC {name}." for name in
                          ("buoc-la", "gio-hong", "hong", "sai-nhan", "to")])
        self.assertTrue(found[-1].startswith("Diễn tập phục hồi bản sao lưu hỏng ở bước nạp bản và so MANIFEST"))

    def test_report_has_only_time_step_and_label(self):
        self.write("pc-van-phong", status="FAIL", step="restore", at=0.1, last_pass=12, customers=246, tables=40)
        for line in self.check():
            self.assertNotIn("246", line)


if __name__ == "__main__":
    unittest.main()
