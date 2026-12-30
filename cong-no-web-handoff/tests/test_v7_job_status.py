"""Mọi job (JOB-01 phần 2): bộ đọc file báo của máy, khối Mọi job của tab Máy chạy, nhóm máy PC của máy canh.

Máy im 21 phút trong giờ thì báo, ngoài giờ không; lỗi hai lượt liền thì báo, một lượt thì không; `paused` không báo nhưng bật
ngoài ý muốn thì báo; chưa cài thì im; file sai khuôn, quá cỡ, trường lạ, tên máy lệch tên file thì bỏ. Dữ liệu giả, không cần hao.
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_job_status as status  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOON = datetime(2026, 12, 9, 12, 0, tzinfo=VN).timestamp()
NIGHT = datetime(2026, 12, 9, 22, 0, tzinfo=VN).timestamp()


def iso(at: float) -> str:
    return datetime.fromtimestamp(at, VN).isoformat(timespec="seconds")


def job(job_id, machine="msi", kind="win-task", **over):
    return {"id": job_id, "name": f"Việc {job_id}", "machine": machine, "kind": kind, "ref": over.pop("ref", f"Task {job_id}"), "every": "15 phút",
            "late_after": None, "alert": "may-pc", "status": "on", **over}


JOBS = [job("gom-tin"), job("gia", kind="hermes-cron", ref="f02d3b8efd87", late_after=10800), job("chay-suot", always_on=True),
        job("tam-dung", status="paused", reason="đang sửa"), job("canh-khac", alert="zalo"),
        job("hermes-web", machine="hao", kind="docker", ref="hermes-web"), job("api", machine="hao", kind="systemd-service", ref="v7-ledger-api", alert="tien")]


class JobStatusTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def write(self, label, moment, *, seen=None, **body):
        data = {"format": 1, "machine": label, "at": iso(moment), "jobs": {}, "code": {}, "gateway": True, **body}
        path = self.root / f"{label}.json"
        path.write_text(json.dumps(data), encoding="utf-8")
        os.utime(path, (seen or moment, seen or moment))
        return path

    def entry(self, **over):
        return {"found": True, "enabled": True, "running": False, "last": iso(NOON - 600), "next": iso(NOON + 300), "result": 0, "fail_streak": 0, **over}

    def healthy(self, **jobs):
        base = {"gom-tin": self.entry(), "gia": self.entry(status="completed"), "chay-suot": self.entry(running=True),
                "tam-dung": self.entry(enabled=False), "canh-khac": self.entry()}
        return {**base, **jobs}

    def check(self, now=NOON):
        return status.check(now, folder=self.root, jobs=JOBS)

    def test_not_installed_is_quiet(self):
        self.assertEqual(status.check(NOON, folder=self.root / "khong-co", jobs=JOBS), [])
        self.assertEqual(self.check(), [])

    def test_healthy_machine_is_quiet(self):
        self.write("msi", NOON - 60, jobs=self.healthy())
        self.assertEqual(self.check(), [])

    def test_silent_machine_reports_by_day_only(self):
        self.write("msi", NOON - 21 * 60, jobs=self.healthy())
        self.assertEqual(self.check(), ["MSI im từ 11:39 ngày 09/12: máy tắt, mất mạng hay task Webdebit Job Report dừng; các job trên máy không ai canh."])
        self.write("msi", NIGHT - 3 * 3600, jobs=self.healthy())
        self.assertEqual(self.check(NIGHT), [])

    def test_silence_uses_hao_clock_not_pc_clock(self):
        self.write("msi", NOON - 3600, seen=NOON - 60, jobs=self.healthy())   # đồng hồ PC lệch 1 giờ: không phải im
        self.assertEqual(self.check(), [])

    def test_two_failures_in_a_row_report_one_does_not(self):
        self.write("msi", NOON - 60, jobs=self.healthy(**{"gom-tin": self.entry(result=1, fail_streak=1)}))
        self.assertEqual(self.check(), [])
        self.write("msi", NOON - 60, jobs=self.healthy(**{"gom-tin": self.entry(result=1, fail_streak=2)}))
        self.assertEqual(self.check(), ["MSI: Việc gom-tin (task Task gom-tin): lỗi 2 lượt liền."])

    def test_disabled_stopped_late_missing_report(self):
        self.write("msi", NOON - 60, jobs=self.healthy(**{"gom-tin": self.entry(enabled=False), "chay-suot": self.entry(running=False),
                                                          "gia": self.entry(last=iso(NOON - 4 * 3600)), "canh-khac": {"found": False}}))
        self.assertEqual(self.check(), ["MSI: Việc gom-tin (task Task gom-tin): đang tắt.", "MSI: Việc gia: quá 3 giờ chưa chạy.",
                                        "MSI: Việc chay-suot (task Task chay-suot): không chạy."])

    def test_lateness_counts_from_when_the_machine_woke_up(self):
        last_night = iso(NOON - 15 * 3600)
        self.write("msi", NOON - 60, jobs=self.healthy(gia=self.entry(last=last_night)), awake_since=iso(NOON - 3600))
        self.assertEqual(self.check(), [], "máy mới thức 1 giờ, job mỗi giờ trễ 3 giờ mới báo")
        self.write("msi", NOON - 60, jobs=self.healthy(gia=self.entry(last=last_night)), awake_since=iso(NOON - 4 * 3600))
        self.assertEqual(self.check(), ["MSI: Việc gia: quá 3 giờ chưa chạy."])

    def test_job_watched_elsewhere_shows_on_tab_but_sends_no_email(self):
        self.write("msi", NOON - 60, jobs=self.healthy(**{"canh-khac": self.entry(enabled=False)}))
        self.assertEqual(self.check(), [])
        rows = {row["id"]: row for row in status.machines(NOON, folder=self.root, jobs=JOBS, units={})[1]["jobs"]}
        self.assertEqual((rows["canh-khac"]["tone"], rows["canh-khac"]["text"]), ("bad", "Đang tắt"))

    def test_paused_is_quiet_but_enabled_against_the_list_reports(self):
        self.write("msi", NOON - 60, jobs=self.healthy(**{"tam-dung": self.entry(enabled=True)}))
        self.assertEqual(self.check(), ["MSI: Việc tam-dung (task Task tam-dung): đang bật dù danh sách ghi paused."])

    def test_gateway_down_reports_for_hermes_jobs(self):
        self.write("msi", NOON - 60, jobs=self.healthy(), gateway=False)
        self.assertEqual(self.check(), ["MSI: Hermes gateway không chạy, các job Hermes cron (Việc gia) không chạy."])

    def test_docker_on_hao_all_day(self):
        self.write("hao", NIGHT - 60, docker=[{"name": "/hermes-web", "running": False, "started_at": "2026-12-09T01:00:00.123456789Z", "restarts": 3}])
        self.assertEqual(self.check(NIGHT), ["Máy chủ hao: Việc hermes-web (container hermes-web): container không chạy."])
        self.write("hao", NIGHT - 3600, docker=[{"name": "/hermes-web", "running": True}])
        self.assertEqual(self.check(NIGHT), ["Bước báo container trên hao (webdebit-job-report-local) dừng từ 21:00 ngày 09/12."])

    def docker_row(self, running, **over):
        """Dòng của một container trên tab; `running` là None khi máy không còn container đó."""
        docker = [] if running is None else [{"name": "/zalo-web", "running": running, "started_at": "2026-12-09T01:00:00Z", "restarts": 0}]
        self.write("hao", NOON - 60, docker=docker)
        jobs = [job("zalo-web", machine="hao", kind="docker", ref="zalo-web", alert="khong", **over)]
        row = status.machines(NOON, folder=self.root, jobs=jobs, units={})[0]["jobs"][0]
        return row["state"], row["tone"], row["text"]

    def test_container_off_on_purpose_is_grey_with_its_reason(self):
        for running in (False, None):
            for wanted in ("off", "paused"):
                with self.subTest(running=running, wanted=wanted):
                    self.assertEqual(self.docker_row(running, status=wanted, reason="kênh bot thay"), ("off", "off", "kênh bot thay"))

    def test_container_running_against_the_list_needs_a_look(self):
        self.assertEqual(self.docker_row(True, status="off", reason="kênh bot thay"), ("unexpected", "bad", "Đang chạy dù danh sách ghi off"))

    def test_container_that_should_run_still_reports_when_down(self):
        self.assertEqual(self.docker_row(False), ("stopped", "bad", "Container không chạy"))
        self.assertEqual(self.docker_row(None), ("missing", "bad", "Không thấy container"))
        self.assertEqual(self.docker_row(True)[:2], ("running", "ok"))

    def test_real_socket_job_asks_systemd_for_the_real_unit(self):
        jobs = [item for item in status.load_jobs() if item["id"] == "hermes-so"]
        unit = {"Id": "v7-hermes-so.socket", "ActiveState": "active", "Result": "success"}
        with mock.patch.object(status.subprocess, "run") as run:
            run.return_value = mock.Mock(returncode=0, stdout="\n".join(f"{key}={value}" for key, value in unit.items()) + "\n")
            row = status.machines(NOON, folder=self.root, jobs=jobs)[0]["jobs"][0]
        self.assertEqual(run.call_args.args[0][3:], ["v7-hermes-so.socket"])
        self.assertEqual((row["tone"], row["text"]), ("ok", "Đang chạy"))

    def test_bad_files_are_dropped(self):
        cases = {"sai khuôn": {"format": 2}, "tên lệch": {"machine": "anhhao"}, "giờ tương lai": {"at": iso(NOON + 3600)},
                 "jobs không là bảng": {"jobs": []}}
        for name, over in cases.items():
            with self.subTest(name):
                self.write("msi", NOON - 60, **over)
                self.assertEqual(self.check(), ["Không đọc được file báo job của MSI."])
        (self.root / "msi.json").write_text("{" + " " * status.REPORT_MAX, encoding="utf-8")
        self.assertEqual(self.check(), ["Không đọc được file báo job của MSI."])

    def test_unknown_fields_and_bad_values_are_ignored(self):
        self.write("msi", NOON - 60, jobs={**self.healthy(), "khong-co": self.entry(), "Sai Ten": self.entry(),
                                           "gom-tin": self.entry(fail_streak=True, result="x", la="<b>")},
                   code={"gom-tin": {"commit": "abc1234def", "dirty": 2, "duong": "C:/x"}, "gia": {"commit": "khong-phai-sha"}}, them="x")
        report = status.parse(self.root / "msi.json", NOON)
        self.assertEqual(set(report["jobs"]), {"gom-tin", "gia", "chay-suot", "tam-dung", "canh-khac", "khong-co"})
        self.assertEqual(report["jobs"]["gom-tin"], {**self.entry(), "result": None, "fail_streak": 0, "status": None,
                                                     "last": report["jobs"]["gom-tin"]["last"], "next": report["jobs"]["gom-tin"]["next"]})
        self.assertEqual(report["code"], {"gom-tin": {"commit": "abc1234def", "dirty": 2}})
        self.assertNotIn("them", report)

    def test_tab_groups_by_machine_with_rows(self):
        self.write("msi", NOON - 60, jobs=self.healthy(), code={"gom-tin": {"commit": "abc1234def5678", "dirty": 3}})
        groups = status.machines(NOON, folder=self.root, jobs=JOBS,
                                 units={"v7-ledger-api.service": {"Id": "v7-ledger-api.service", "ActiveState": "active", "Result": "success"}})
        self.assertEqual([(group["machine"], group["head"], group["head_tone"], group["tone"]) for group in groups],
                         [("hao", "Chưa báo về", "off", "ok"), ("msi", "Báo lúc 11:59", "ok", "ok")])
        hao = {row["id"]: (row["state"], row["text"]) for row in groups[0]["jobs"]}
        self.assertEqual(hao, {"hermes-web": ("nodata", "Chưa báo về"), "api": ("ok", "Đang chạy")})
        first = groups[1]["jobs"][0]
        self.assertEqual((first["id"], first["state"], first["commit"], first["dirty"], first["last"]),
                         ("gom-tin", "ok", "abc1234", 3, iso(NOON - 600)))
        tam = next(row for row in groups[1]["jobs"] if row["id"] == "tam-dung")
        self.assertEqual((tam["tone"], tam["text"]), ("off", "đang sửa"))

    def test_tab_silent_machine_greys_every_row(self):
        self.write("msi", NOON - 3600, jobs=self.healthy())
        group = status.machines(NOON, folder=self.root, jobs=JOBS, units={})[1]
        self.assertEqual((group["head"], group["tone"]), ("Im từ 11:00 ngày 09/12", "bad"))
        self.assertEqual({row["state"] for row in group["jobs"]}, {"nodata"})

    def test_reporter_on_older_list_shows_unknown_job(self):
        self.write("msi", NOON - 60, jobs={"gom-tin": self.entry()})
        rows = {row["id"]: row["state"] for row in status.machines(NOON, folder=self.root, jobs=JOBS, units={})[1]["jobs"]}
        self.assertEqual(rows["gia"], "unknown")
        self.assertEqual(self.check(), [])

    def test_real_job_list_loads_without_retired(self):
        jobs = status.load_jobs()
        self.assertTrue(jobs)
        self.assertNotIn("retired", {item["status"] for item in jobs})
        self.assertTrue(all(item["machine"] in status.NAMES for item in jobs))


if __name__ == "__main__":
    unittest.main()
