"""Canh lượt gắn ảnh của Zalo audit viewer (CANH-BAO-01, bổ sung 25/12/2026), đi hết đường thật: `media-worker.json` của viewer → nhịp tim
của agent → bộ đọc trên hao → câu máy canh gửi. Dữ liệu bịa trong thư mục tạm; không ssh, không kho thật."""

import datetime as dt
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import v7_watchdog as dog  # noqa: E402
from zalo_agent import status as status_file  # noqa: E402
from zalo_agent import viewer_photos  # noqa: E402
from zalo_agent.__main__ import Agent  # noqa: E402
from zalo_agent.source import LiveSync, read_json  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
START = dt.datetime(2026, 12, 21, 9, 0, tzinfo=VN)
MINUTE, HOUR = 60, 3600
REJECTED = "RuntimeError: new media file rejected"


class PhotoWatchTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.live, self.state = Path(folder.name) / "live-sync", Path(folder.name) / "state"
        self.live.mkdir()
        self.worker = self.live / viewer_photos.FILE
        env = patch.dict(os.environ, {"WEBDEBIT_ZALO_AGENT_STATUS": str(self.state / status_file.FILE)})
        env.start()
        self.addCleanup(env.stop)
        self.now = START.timestamp()
        self.attached = True

    def write(self, document):
        self.worker.write_text(json.dumps(document), encoding="utf-8")

    def done(self, seconds=460.8):
        self.write({"status": "ok", "finished_epoch_ms": round(self.now * 1000), "seconds": seconds, "mapped": 16782, "deferred": 62,
                    "refused": {"media path outside root": 4}})

    def failed(self, failures, error=REJECTED):
        self.write({"status": "error", "error": error, "failures": failures, "retry_in_seconds": 600, "finished_epoch_ms": round(self.now * 1000)})

    def beat(self):
        """Một nhịp tim của agent, như `Agent.cycle`: đọc nhịp trước từ `status.json`, ghi nhịp mới."""
        previous = status_file.load(self.state)
        identity = "attached" if self.attached else "waiting_for_zalo"
        photos = viewer_photos.track(read_json(self.worker), previous, self.now, self.attached)
        status = status_file.compose(previous, self.now, "abc1234", 1, LiveSync(self.live), {}, None, None, (identity, "x"), photos=photos)
        status_file.write(self.state, status)
        return photos

    def run_for(self, seconds):
        """PC chạy thêm chừng này. Agent thật báo mỗi phút; ở đây 10 phút một nhịp cho nhanh, vẫn dưới `SEEN_GAP`."""
        end = self.now + seconds
        while self.now < end:
            self.now = min(self.now + 10 * MINUTE, end)
            photos = self.beat()
        return photos

    def alert(self):
        return dog.check_zalo_photos(dt.datetime.fromtimestamp(self.now, VN))

    def test_failing_passes_alert_and_the_next_good_pass_clears_it(self):
        self.done()
        self.beat()
        self.assertEqual(self.alert(), [])
        for failures in (1, 2, 3):
            self.run_for(5 * MINUTE)
            self.failed(failures)
            self.beat()
        self.assertEqual(self.alert(), [])              # đủ 3 lượt mà mới lỗi 10 phút: còn có thể tự khỏi
        self.run_for(6 * MINUTE)
        line = ["Zalo audit viewer: ảnh mới không gắn được vào tin, lỗi 3 lượt liền (new_media_file_rejected), lượt xong gần nhất 09:00 ngày 21/12."]
        self.assertEqual(self.alert(), line)
        self.run_for(11 * HOUR)                          # sang 20 giờ, máy canh Zalo đã nghỉ: vẫn đang lỗi, không gửi email "đã ổn"
        self.assertEqual(self.alert(), line)
        self.done()
        self.beat()
        self.assertEqual(self.alert(), [])

    def test_viewer_restart_or_lost_file_does_not_look_like_a_recovery(self):
        self.failed(70)
        self.beat()
        self.run_for(HOUR)
        self.assertEqual(len(self.alert()), 1)
        self.failed(1, "PermissionError: [WinError 5] Access is denied: 'C:/Users/ten-that/anh.jpg'")   # viewer chạy lại đếm từ 1
        self.assertEqual(self.beat()["failures"], 70)
        self.assertEqual(len(self.alert()), 1)
        self.worker.unlink()
        self.beat()
        self.assertEqual(len(self.alert()), 1)
        self.worker.write_bytes(b"\0" * 489)             # mất điện: đúng cỡ mà toàn byte 0 (15/12 và 24/12/2026)
        self.beat()
        self.assertEqual(len(self.alert()), 1)

    def test_two_failures_or_a_slow_pass_is_not_a_failure(self):
        self.done()
        self.beat()
        self.failed(2)
        self.run_for(3 * HOUR)                           # hai lượt lỗi rồi lượt thứ ba chạy rất lâu
        self.assertEqual(self.alert(), [])
        self.done()
        self.beat()
        for _ in range(40):                              # PC bận: mỗi lượt 45 phút, 30 giờ liền
            self.run_for(45 * MINUTE)
            self.assertEqual(self.alert(), [])
            self.done(2692.8)
            self.beat()

    def test_no_finished_pass_for_a_day_alerts_even_without_an_error(self):
        self.done()
        self.beat()
        self.run_for(24 * HOUR - MINUTE)
        self.assertEqual(self.alert(), [])
        self.run_for(MINUTE)
        self.assertEqual(self.alert(), ["Zalo audit viewer: máy chạy 24 giờ mà không lượt gắn ảnh nào xong, lượt xong gần nhất 09:00 ngày 21/12."])
        self.done()
        self.beat()
        self.assertEqual(self.alert(), [])

    def test_missing_file_waits_a_day_like_a_first_pass_that_never_ends(self):
        self.beat()
        self.run_for(HOUR)
        self.assertEqual(self.alert(), [])
        self.run_for(23 * HOUR)
        self.assertEqual(self.alert(), ["Zalo audit viewer: máy chạy 24 giờ mà không lượt gắn ảnh nào xong, chưa thấy lượt nào xong."])

    def test_time_with_the_pc_off_or_zalo_closed_does_not_count(self):
        self.done()
        self.beat()
        self.run_for(HOUR)
        self.now += 60 * HOUR                            # PC tắt cả cuối tuần
        self.assertEqual(self.alert(), [])
        self.assertEqual(self.beat()["waited_seconds"], HOUR)
        self.attached = False
        self.assertEqual(self.run_for(30 * HOUR)["waited_seconds"], HOUR)
        self.assertEqual(self.alert(), [])

    def test_pc_off_keeps_the_last_verdict(self):
        self.failed(5)
        self.beat()
        self.now += 10 * HOUR                            # tắt khi mới lỗi: lúc báo chưa quá 15 phút nên không tự thành cảnh báo
        self.assertEqual(self.alert(), [])
        self.beat()
        self.run_for(16 * MINUTE)
        self.now += 60 * HOUR
        self.assertEqual(len(self.alert()), 1)           # tắt khi đang lỗi: không gửi email "đã ổn"

    def test_only_codes_counts_and_times_leave_the_pc(self):
        cases = {REJECTED: "new_media_file_rejected", "ValueError: media path outside root": "media_path_outside_root",
                 "PermissionError: [WinError 5] Access is denied: 'C:/Users/ten-that/HDON-0001.pdf'": "permissionerror",
                 "RuntimeError: Expected exactly one Media.db; found 0": "runtimeerror", "Nhóm khách A: chữ lạ": "unexpected",
                 "": "unexpected", None: "unexpected", 7: "unexpected"}
        for text, code in cases.items():
            self.failed(3, text)
            photos = self.beat()
            self.assertEqual(photos["error"], code)
            self.assertEqual(set(photos), {"failures", "error", "error_since", "last_ok_at", "waited_seconds"})
        sent = (self.state / status_file.FILE).read_text(encoding="utf-8")
        for secret in ("ten-that", "HDON", "khách", "WinError"):
            self.assertNotIn(secret, sent)
        for text in viewer_photos.FIXED_TEXTS:
            self.assertEqual(status_file.code(viewer_photos.error_code(f"RuntimeError: {text}")), viewer_photos.error_code(f"X: {text}"))

    def test_odd_values_never_break_the_heartbeat(self):
        for document in ([1], "x", {"status": "ok", "finished_epoch_ms": 10 ** 30}, {"status": "ok", "finished_epoch_ms": "hôm qua"},
                         {"status": "error", "failures": "nhiều", "error": {"a": 1}}, {"status": "unchanged"}, {}):
            self.write(document)
            self.beat()
        self.assertEqual(self.alert(), [])

    def test_old_agent_and_machine_without_zalo_stay_quiet(self):
        self.assertEqual(self.alert(), [])               # chưa có status.json
        status = status_file.compose(None, self.now, "abc1234", 1, LiveSync(self.live), {}, None, None, ("attached", "x"))
        self.assertNotIn("photos", status)
        status_file.write(self.state, status)
        self.assertEqual(self.alert(), [])

    def test_the_running_agent_reports_it_and_never_writes_into_live_sync(self):
        self.failed(4)
        (self.live / "poller-identity.json").write_text(json.dumps({"status": "attached"}), encoding="utf-8")
        before = {path.name: path.read_bytes() for path in self.live.iterdir()}
        agent = Agent(LiveSync(self.live), self.state.parent, "hao:/srv/v7/zalo-bundle", "hao:/srv/v7/zalo-agent", run=lambda *args, **kwargs: "",
                      clock=lambda: self.now)
        agent.processors = []                            # chỉ xét nhịp tim
        self.addCleanup(agent.release)
        agent.cycle(force_status=True)
        self.now += 10 * MINUTE
        status = agent.cycle(force_status=True)
        self.assertEqual((status["photos"]["failures"], status["photos"]["waited_seconds"]), (4, 10 * MINUTE))
        self.now += 6 * MINUTE
        agent.cycle(force_status=True)
        self.assertEqual(len(self.alert()), 1)
        self.assertEqual({path.name: path.read_bytes() for path in self.live.iterdir()}, before)


if __name__ == "__main__":
    unittest.main()
