"""CRD-001 (specs/luu-giu-nha-moi-dem.md): lưu ETA và chữ cột giữ, nhả mỗi đêm; máy canh báo khi lỡ đêm. Dữ liệu giả."""

import datetime as dt
import gzip
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

sys.path.append(str(Path(__file__).parents[1] / "tools"))
import test_booking_file_source as gia
import v7_hold_history as history
import v7_watchdog as dog

LATE = dt.datetime(2026, 12, 27, 16, 30, tzinfo=dt.UTC)   # 23:30 giờ VN
TAB = "THÁNG 12/2026"


def line(header=gia.NEW_HEADER, hold="", **cells):
    row = gia.trip(header, owner="Khách A", date=gia.serial("2026-12-10"), **cells)
    if "HOLD - NHẢ" in header:
        row[header.index("HOLD - NHẢ")] = hold
    return row


def read(tabs, now=LATE):
    return history.read_day("booking-id", "token", now, opener=gia.Sheets(tabs))


class HoldHistoryTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory())) / "giu-nha"

    def saved(self, name="2026-12-27"):
        return json.loads(gzip.decompress((self.root / f"{name}.json.gz").read_bytes()))

    def test_keeps_the_typed_hold_text_and_the_eta_of_each_container(self):
        day = read({TAB: [gia.NEW_HEADER,
                          line(container="FAKU1000001", hold="HOLD PHY + CO", ship="TAU THU 01N", etd=gia.serial("2026-12-14"),
                               eta=gia.serial("2026-12-28")),
                          gia.strike(line(container="FAKU1000002", hold=" HOLD - NHẢ\n", ship="TAU THU 02N")),
                          line(container="FAKU1000003", ship="TAU THU 03N"),
                          line(count=3, booking="", container="")]})   # bảng đếm cuối tab
        self.assertEqual([(row["container"], row["hold"], row["eta"], row["struck"], row["line"]) for row in day["rows"]],
                         [("FAKU1000001", "HOLD PHY + CO", "2026-12-28", False, 2), ("FAKU1000002", " HOLD - NHẢ\n", "", True, 3),
                          ("FAKU1000003", "", "", False, 4)])
        self.assertEqual((day["day"], day["missing"], day["rows"][0]["date"]), ("2026-12-27", {}, "2026-12-10"))
        self.assertNotIn("Khách A", json.dumps(day, ensure_ascii=False))

    def test_a_missing_column_is_unknown_not_blank(self):
        header = [name for name in gia.NEW_HEADER if name not in ("HOLD - NHẢ", "ETA")]
        day = read({"THÁNG 11/2026": [gia.NEW_HEADER, line(container="FAKU1000001")], TAB: [header, line(header, container="FAKU1000002")]})
        self.assertEqual([(row["hold"], row["eta"], row["eta_raw"], row["etd_raw"]) for row in day["rows"]], [("", "", "", ""), (None, None, None, "")])
        self.assertEqual(day["missing"], {TAB: ["HOLD - NHẢ", "ETA"]})

    def test_typed_eta_is_kept_when_the_machine_cannot_use_it(self):
        ship = {"ship": "TAU THU 01N", "eta": gia.Shown(gia.serial("2027-02-20"), "20.2")}
        day = read({TAB: [gia.NEW_HEADER,
                          line(container="FAKU1000001", etd=gia.Shown(gia.serial("2027-02-01"), "1.2"), **ship),   # tàu dời quá 21 ngày sau ngày đóng
                          line(container="FAKU1000002"),
                          line(container="FAKU1000003", ship="TAU THU 02N", eta="chờ hãng báo"),
                          line(container="FAKU1000004", ship="TAU THU 03N", eta=28.12)]})   # gõ "28.12" mà Sheet hiểu là số
        self.assertEqual([(row["eta"], row["eta_raw"], row["etd_raw"]) for row in day["rows"]],
                         [("2027-02-20", "20.2", "1.2"), ("", "", ""), ("", "chờ hãng báo", ""), ("1900-01-27", "28.12", "")])

    def test_the_day_is_the_vietnam_day_and_an_empty_file_stops(self):
        tabs = {TAB: [gia.NEW_HEADER, line(container="FAKU1000001")]}
        self.assertEqual(read(tabs, dt.datetime(2026, 12, 27, 17, 1, tzinfo=dt.UTC))["day"], "2026-12-28")
        for empty in ({TAB: [gia.NEW_HEADER]}, {TAB: []}, {"CONT BỘ": [gia.ROAD_HEADER]}):
            with self.assertRaises(ValueError):
                read(empty)

    def test_a_second_run_replaces_only_its_own_day(self):
        for name, container in (("2026-12-26", "FAKU1000001"), ("2026-12-27", "FAKU1000002"), ("2026-12-27", "FAKU1000003")):
            history.write_day({"day": name, "missing": {}, "rows": [{"container": container}]}, self.root)
        self.assertEqual(sorted(path.name for path in self.root.iterdir()), ["2026-12-26.json.gz", "2026-12-27.json.gz"])
        self.assertEqual([self.saved(name)["rows"][0]["container"] for name in ("2026-12-26", "2026-12-27")], ["FAKU1000001", "FAKU1000003"])
        if os.name == "posix":
            self.assertEqual((self.root / "2026-12-27.json.gz").stat().st_mode & 0o777, 0o600)

    def run_main(self, result):
        out, err = io.StringIO(), io.StringIO()
        with (patch.object(history.runner, "load_credentials", return_value={}), patch.object(history.runner, "exchange_token", return_value="t"),
              patch.object(history, "read_day", side_effect=[result]), redirect_stdout(out), redirect_stderr(err)):
            code = history.main(["--credentials", "x", "--booking-id", "id", "--output-dir", str(self.root)])
        return code, out.getvalue(), err.getvalue()

    def test_exit_code_and_output_have_counts_only(self):
        row = {"tab": TAB, "container": "FAKU1000001", "hold": "HOLD PHY + CO", "eta": "2026-12-28"}
        day = {"day": "2026-12-27", "missing": {}, "rows": [row, {**row, "hold": None, "eta": None}]}
        code, out, _ = self.run_main(day)
        self.assertEqual((code, json.loads(out)["rows"], json.loads(out)["hold"], json.loads(out)["eta"]), (0, 2, 1, 1))
        self.assertNotIn("FAKU", out)
        code, _, _ = self.run_main({**day, "day": "2026-12-28", "missing": {TAB: ["ETA"]}})
        self.assertEqual((code, self.saved("2026-12-28")["missing"]), (1, {TAB: ["ETA"]}))   # vẫn lưu, nhưng unit báo lỗi

    def test_a_later_run_that_knows_less_never_replaces_the_fuller_file(self):
        rows = [{"tab": tab, "container": "FAKU1000001", "hold": "", "eta": ""} for tab in ("THÁNG 11/2026", TAB)]
        full = {"day": "2026-12-27", "missing": {}, "rows": rows}
        partial = {**full, "missing": {TAB: ["ETA"]}}
        self.assertEqual(self.run_main(partial)[0], 1)
        self.assertEqual(self.run_main(full)[0], 0)                       # đủ hơn thì thay
        for less in (partial, {**full, "rows": rows[1:]}):                # mất cột, mất cả tab
            code, _, err = self.run_main(less)
            self.assertEqual((code, self.saved()), (1, full))
            self.assertIn("giữ file lượt trước", err)
        more = {**full, "rows": [*rows, {**rows[0], "tab": "THÁNG 01/2027"}]}
        self.assertEqual((self.run_main(more)[0], self.saved()), (0, more))
        (self.root / "2026-12-27.json.gz").write_bytes(b"hong")           # file hỏng thì thay
        self.assertEqual((self.run_main(full)[0], self.saved()), (0, full))

    def test_a_failed_read_keeps_the_file_already_saved(self):
        history.write_day({"day": "2026-12-27", "missing": {}, "rows": []}, self.root)
        code, out, err = self.run_main(ValueError("booking month tabs missing"))
        self.assertEqual((code, out), (1, ""))
        self.assertIn("booking month tabs missing", err)
        self.assertEqual(self.saved()["rows"], [])


class HoldHistoryWatchTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory())) / "giu-nha"

    def save(self, name, hours, missing=None):
        target = history.write_day({"day": name, "missing": missing or {}, "rows": []}, self.root)
        os.utime(target, (LATE.timestamp() - hours * 3600,) * 2)
        return target

    def check(self):
        return dog.check_hold_history(self.root, LATE.timestamp())

    def test_quiet_until_installed_then_a_missed_night_is_named(self):
        self.assertEqual(self.check(), [])
        self.root.mkdir()
        self.assertIn("chưa có file nào", self.check()[0])
        self.save("2026-12-25", 48)
        self.assertIn("48 giờ", self.check()[0])
        self.save("2026-12-26", 24)
        self.assertEqual(self.check(), [])

    def test_a_missing_column_or_broken_file_is_named(self):
        target = self.save("2026-12-26", 1, {TAB: ["ETA"]})
        self.assertEqual(self.check(), [f"Lưu ETA và giữ, nhả mỗi đêm: tab {TAB} của file booking thiếu cột ETA."])
        for broken in (b"", target.read_bytes()[:-9], b"khong phai gzip"):
            target.write_bytes(broken)
            os.utime(target, (LATE.timestamp() - 3600,) * 2)
            self.assertIn("không đọc được", self.check()[0])

    def test_the_watchdog_runs_it_in_its_own_group_that_falls_back_to_the_backup_check(self):
        self.save("2026-12-25", 48)
        names = ("check_api", "check_booking_web", "check_snapshots", "check_sources", "check_inbox", "check_units", "check_disks")
        quiet = {name: lambda now: [] for name in ("safety", "offsite", "zalo", "zalo_bot", "disk", "restore", "wal", "insurance", "staging",
                                                   "all_jobs", "wechat", "wechat_daily", "photos")}
        self.enterContext(patch.multiple(dog, **{name: lambda *args, **more: [] for name in names}))
        groups = dog.collect_groups(LATE, healthz="", reconcile=self.root / "reconcile.json", snapshots=self.root.parent, **quiet)
        self.assertEqual([(group, len(lines)) for group, lines in groups if any("giữ, nhả" in text for text in lines)], [("giunha", 1)])
        env = {"WEBDEBIT_ALERT_PING_URL": "https://hc/main", "WEBDEBIT_ALERT_PING_URL_SAOLUU": "https://hc/saoluu"}
        self.assertEqual(dog.ping_routes(env)[1]["giunha"], "https://hc/saoluu")
        self.assertEqual(dog.ping_routes({**env, "WEBDEBIT_ALERT_PING_URL_GIUNHA": "https://hc/giunha"})[1]["giunha"], "https://hc/giunha")


if __name__ == "__main__":
    unittest.main()
