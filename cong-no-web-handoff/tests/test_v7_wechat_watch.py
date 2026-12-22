"""Máy canh, bot WeChat hỏi đáp (WECHAT-BOT-01, CANH-BAO-01 bổ sung 23/12/2026): unit dừng báo ngay, tắt hẳn thì im; bộ não im, kênh mất
nối, thiếu file hay thiếu quyền đều có câu riêng; bộ đếm trong ngày tách khỏi lỗi đứng máy; thời gian phát hiện theo ngưỡng. File trạng
thái ghi bằng chính bộ ghi của bot (`zalo_bot/state.py`) nên bot đổi khuôn là đỏ ở đây. Không cần hao hay systemd."""

import datetime as dt
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import v7_wechat_watch as watch  # noqa: E402
from zalo_bot import state  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOW = dt.datetime(2026, 12, 23, 10, 0, tzinfo=VN).timestamp()
MINUTE = 60
UP = {"LoadState": "loaded", "UnitFileState": "enabled", "ActiveState": "active"}
STOPPED = {**UP, "ActiveState": "inactive"}


class Bot(unittest.TestCase):
    def setUp(self):
        self.path = Path(self.enterContext(tempfile.TemporaryDirectory())) / "status.json"
        self.enterContext(patch.dict(os.environ, {"WEBDEBIT_WECHAT_BOT_STATUS": str(self.path)}))
        os.environ.pop(watch.MINUTES_ENV, None)
        self.units = {"v7-wechat-bot.service": dict(UP), "v7-wechat-kenh.service": dict(UP)}
        self.write()

    def show(self, unit, *_names):
        return self.units[unit]

    def write(self, at=NOW, channel="online", code=None, since=60, enabled=True, fault=None, tool_check=None, **counts):
        """`since`: số phút kênh đã giữ trạng thái này, tính tới NOW. `fault`: lỗi bộ não tự ghi; `counts`: bộ đếm trong ngày."""
        counters = state.Counters()
        for name, times in counts.items():
            for _ in range(times):
                counters.add(name, at)
        view = state.KenhView(since=NOW - since * MINUTE, state=channel, code=code)
        state.write_status(self.path, state.status(now=at, version="0", enabled=enabled, users=1, kenh=view, counters=counters, error=fault,
                                                   tool_check=tool_check))

    def check(self, now=NOW):
        return watch.check(now, self.show)

    def daily(self, now=NOW):
        return watch.check_daily(now, self.show)


class UnitTests(Bot):
    def test_running_bot_is_quiet_day_and_night(self):
        self.assertEqual((self.check(), self.daily()), ([], []))
        night = NOW + 13 * 3600
        self.write(at=night)
        self.assertEqual(self.check(night), [])

    def test_stopped_brain_is_reported_at_once_and_alone(self):
        """Nhịp tim còn mới nguyên: không chờ ngưỡng im lặng, không kể thêm kênh đứng theo."""
        self.write(channel="offline", since=30, not_sure=9)
        for active in ("inactive", "failed"):
            self.units["v7-wechat-bot.service"] = {**UP, "ActiveState": active}
            self.assertEqual(self.check(), ["Bot WeChat: bộ não đã dừng (v7-wechat-bot): không câu hỏi nào được trả lời."])
            self.assertEqual(self.daily(), [])

    def test_a_normal_restart_is_not_a_stop(self):
        """Bot tự thoát khi đổi bản phát hành: systemd ghi `activating` suốt lúc chờ chạy lại (đo trên systemd 259)."""
        for name in self.units:
            self.units[name] = {**UP, "ActiveState": "activating"}
        self.write(channel="offline", since=0)
        self.assertEqual(self.check(), [])

    def test_turned_off_on_purpose_or_never_installed_is_quiet(self):
        self.path.unlink()
        for unit in ({**STOPPED, "UnitFileState": "disabled"}, {"LoadState": "not-found", "UnitFileState": "", "ActiveState": "inactive"}):
            self.units["v7-wechat-bot.service"] = unit
            self.assertEqual((self.check(), self.daily()), ([], []))
        with patch.object(self, "show", side_effect=FileNotFoundError("systemctl")):   # máy dev, CI Windows
            self.assertEqual((self.check(), self.daily()), ([], []))

    def test_stopped_channel_is_one_line_even_when_the_brain_sees_it_offline(self):
        self.write(channel="offline", since=40)
        line = "Bot WeChat: kênh đã dừng hoặc bị tắt (v7-wechat-kenh): không nhận, không gửi được tin."
        for unit in (STOPPED, {**STOPPED, "UnitFileState": "disabled"}):
            self.units["v7-wechat-kenh.service"] = unit
            self.assertEqual(self.check(), [line])

    def test_systemd_not_answering_hides_nothing(self):
        self.write(at=NOW - 20 * MINUTE)
        with patch.object(self, "show", side_effect=subprocess.TimeoutExpired("systemctl", 20)):
            self.assertEqual(self.check(), ["Bot WeChat: im lặng từ 09:40 ngày 23/12, bộ não không ghi nhịp tim 20 phút."])


class StatusFileTests(Bot):
    def test_a_missing_or_broken_file_is_a_problem_not_a_bot_that_was_never_installed(self):
        def line(reason):
            return [f"Bot WeChat: không đọc được trạng thái của bộ não ({reason})."]
        self.path.unlink()
        self.assertEqual(self.check(), line("không có file"))
        self.path.write_text("", encoding="utf-8")
        self.assertEqual(self.check(), line("file trống"))
        self.path.write_text("{hỏng", encoding="utf-8")
        self.assertEqual(self.check(), line("file sai khuôn hoặc sai giờ"))
        self.write(at=NOW + 3600)
        self.assertEqual(self.check(), line("file sai khuôn hoặc sai giờ"))
        self.assertEqual(self.daily(), [])

    @unittest.skipUnless(os.name == "posix" and os.geteuid() != 0, "cần quyền file kiểu Linux, không chạy dưới root")
    def test_no_permission_says_so_instead_of_calling_the_bot_silent(self):
        """Bẫy của F1: thư mục bot 0750 thì máy canh không vào được, không được báo nhầm là bot im."""
        self.path.parent.chmod(0)
        self.addCleanup(self.path.parent.chmod, 0o700)
        self.assertEqual(self.check(), ["Bot WeChat: không đọc được trạng thái của bộ não (máy canh không có quyền đọc)."])

    def test_silent_brain_from_the_threshold_on(self):
        self.write(at=NOW - 15 * MINUTE + 1, channel="offline", since=60)
        self.assertNotIn("im lặng", " ".join(self.check()))
        self.write(at=NOW - 15 * MINUTE, channel="offline", since=60, fault="log_write_failed", not_sure=9)
        self.assertEqual(self.check(), ["Bot WeChat: im lặng từ 09:45 ngày 23/12, bộ não không ghi nhịp tim 15 phút."])

    def test_brain_errors_and_the_morning_tool_check(self):
        morning = dt.datetime(2026, 12, 23, 6, 30, tzinfo=VN).timestamp()
        self.write(fault="memory_write_failed", tool_check={"at": state.now_iso(morning), "failed": ["no_khach:api_not_found"]})
        self.assertEqual(self.check(), ["Bot WeChat: bộ não báo lỗi memory_write_failed.",
                                        "Bot WeChat: lượt tự kiểm lúc 06:30 có 1 công cụ đọc sổ lỗi (no_khach)."])
        self.write(tool_check={"at": state.now_iso(morning - 2 * 86400), "failed": ["no_khach:api_not_found"]})
        self.assertEqual(self.check(), [])                       # lượt kiểm quá 26 giờ: không báo theo lượt cũ

    def test_no_free_text_reaches_the_message(self):
        self.path.write_text(self.path.read_text(encoding="utf-8").replace('"online"', '"Khách A"').replace('"error": null', '"error": "Khách A"'),
                             encoding="utf-8")
        found = self.check()
        self.assertEqual(found, ["Bot WeChat: kênh báo trạng thái lạ (60 phút).", "Bot WeChat: bộ não báo lỗi error."])


class ChannelTests(Bot):
    def test_every_way_the_channel_stops_receiving(self):
        cases = {("login_required", "session_expired"): "WeChat hết phiên hoặc chưa ai nối, phải quét lại QR ở trang Nối WeChat (session_expired, 15 phút)",
                 ("offline", "http_error"): "kênh không nối được máy chủ WeChat (http_error, 15 phút)",
                 ("offline", None): "tiến trình kênh không nối với bộ não (15 phút)",
                 ("sandbox_missing", "api_reachable"): "kênh không chạy vì unit thiếu chặn mạng tới API (api_reachable, 15 phút)",
                 ("online", "session_expired"): "một nick WeChat đã nối không nhận được tin, nick khác vẫn chạy (session_expired, 15 phút)"}
        for (channel, code), text in cases.items():
            with self.subTest(channel=channel, code=code):
                self.write(channel=channel, code=code, since=14)
                self.assertEqual(self.check(), [])
                self.write(channel=channel, code=code, since=15)
                self.assertEqual(self.check(), [f"Bot WeChat: {text}."])

    def test_answers_switched_off_means_the_channel_is_not_watched(self):
        self.write(enabled=False, channel="offline", since=600)
        self.assertEqual(self.check(), [])

    def test_someone_scanning_a_code_is_not_an_outage_even_with_a_short_threshold(self):
        with patch.dict(os.environ, {watch.MINUTES_ENV: "3"}):
            self.write(channel="login_pending", since=8)
            self.assertEqual(self.check(), [])
            self.write(channel="login_pending", since=15)
            self.assertEqual(self.check(), ["Bot WeChat: chờ quét QR mãi chưa xong (15 phút)."])


class DailyTests(Bot):
    def test_counters_have_their_own_check_and_thresholds(self):
        self.write(answered=20, not_sure=4, error=2)
        self.assertEqual(self.daily(), [])
        self.write(over_budget=2, not_sure=5, error=3, sent_failed=1, reply_lost=1)
        self.assertEqual(self.daily(), ["Bot WeChat: hôm nay 2 câu bị từ chối vì hết hạn mức chi phí.",
                                        "Bot WeChat: hôm nay 5 câu trả lời \"chưa chắc\" (bộ kiểm số chặn).",
                                        "Bot WeChat: hôm nay 3 lần gọi model lỗi.", "Bot WeChat: hôm nay 1 lần WeChat không nhận tin bot gửi.",
                                        "Bot WeChat: hôm nay 1 câu trả lời mất vì kênh đang đứt."])
        self.assertEqual(self.check(), [])                       # không lẫn vào phép kiểm đứng máy

    def test_yesterdays_counters_do_not_wake_anyone_after_midnight(self):
        midnight = dt.datetime(2026, 12, 24, 0, 0, tzinfo=VN).timestamp()
        self.write(at=midnight - 30, over_budget=1)
        self.assertEqual(len(self.daily(midnight - 10)), 1)
        self.assertEqual(self.daily(midnight + 20), [])


class ThresholdTests(Bot):
    def test_the_owner_sets_the_threshold_and_a_wrong_value_is_loud(self):
        self.write(at=NOW - 3 * MINUTE)
        self.assertEqual(self.check(), [])
        with patch.dict(os.environ, {watch.MINUTES_ENV: "3"}):
            self.assertEqual(self.check(), ["Bot WeChat: im lặng từ 09:57 ngày 23/12, bộ não không ghi nhịp tim 3 phút."])
        for wrong in ("2", "16", "ba"):
            with patch.dict(os.environ, {watch.MINUTES_ENV: wrong}), self.assertRaises(ValueError):
                self.check()

    def slowest(self, threshold, unit=None, **status):
        """Phút chậm nhất từ lúc hỏng tới lượt máy canh thấy, thử mọi lệch pha giữa lúc hỏng và lượt 15 phút, mỗi 30 giây một mốc.
        `unit`: trạng thái systemd sau khi hỏng; None là tiến trình còn đó mà treo (chỉ nhịp tim đứng)."""
        worst = 0.0
        with patch.dict(os.environ, {watch.MINUTES_ENV: str(threshold)}):
            for offset in range(0, 15 * MINUTE, 30):
                broke = NOW - offset
                self.units["v7-wechat-bot.service"] = unit or UP
                self.write(at=broke, since=600, **status)
                tick = next(tick for tick in range(4) if self.check(NOW + tick * 15 * MINUTE))
                worst = max(worst, (NOW + tick * 15 * MINUTE - broke) / MINUTE)
        return worst

    def test_how_long_an_outage_can_last_before_a_run_sees_it(self):
        """Số cho quyết định 20 hay 35 phút của chủ sổ. Chưa gồm độ trễ của timer (tối đa 1 phút), thời gian một lượt máy canh và email."""
        self.assertLess(self.slowest(15, unit=STOPPED), 15)      # unit dừng: chỉ chờ lượt kế, ngưỡng nào cũng vậy
        self.assertLess(self.slowest(15), 30)
        self.assertLess(self.slowest(3), 18)


if __name__ == "__main__":
    unittest.main()
