"""Danh sách job chung (JOB-01): khuôn file, bảng trong docs/van-hanh.md đúng bản sinh, tab Máy chạy đọc từ file."""

from __future__ import annotations

import copy
import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_machine as machine  # noqa: E402

# Nạp theo đường file, không chèn tools/ vào sys.path (chèn làm hỏng discovery của test_pg_*).
_spec = importlib.util.spec_from_file_location("v7_jobs", ROOT / "tools" / "v7_jobs.py")
assert _spec and _spec.loader
jobs_tool = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(jobs_tool)

GOOD = {"id": "mau", "name": "Job mẫu", "does": "làm mẫu", "machine": "msi", "kind": "win-task", "ref": "Mau", "every": "15 phút",
        "late_after": None, "writes_money": False, "alert": "khong", "stop": "`Disable-ScheduledTask Mau`", "status": "on"}


def problems_of(**change):
    job = {**copy.deepcopy(GOOD), **change}
    return jobs_tool.problems([{k: v for k, v in job.items() if v is not ...}])


class RepoJobsTest(unittest.TestCase):
    def test_the_list_in_the_repo_is_valid_and_the_ops_table_matches_it(self):
        self.assertEqual(jobs_tool.verify(), [])

    def test_the_machine_tab_reads_the_tab_entries_in_file_order(self):
        tab = [job for job in jobs_tool.load() if job.get("tab")]
        self.assertEqual([job["id"] for job in machine.JOBS], [job["id"] for job in tab])
        self.assertEqual({job["unit"] for job in machine.JOBS}, {job["ref"] for job in tab})
        self.assertIn("reconcile", {job["id"] for job in machine.JOBS})   # jobs() đổi tên dòng này khi thôi Sheet sổ nợ


class ShapeTest(unittest.TestCase):
    def test_a_good_entry_passes(self):
        self.assertEqual(problems_of(), [])

    def test_each_bad_field_is_named(self):
        cases = {
            "id phải": {"id": "Mau Lon"},
            "machine phải": {"machine": "may-la"},
            "kind phải": {"kind": "launchd"},
            "alert phải": {"alert": "sms"},
            "phải kèm reason": {"status": "retired"},
            "writes_money": {"writes_money": "không"},
            "late_after": {"late_after": 0},
            "hours": {"hours": "7h-20h"},
            "khóa lạ": {"owner": "ai đó"},
            "thiếu stop": {"stop": ...},
            "code là": {"code": {"repo": "x", "path": "D:/x", "pin": "moi-nhat"}},
            "vỡ bảng": {"note": "a | b"},
        }
        for needle, change in cases.items():
            with self.subTest(needle):
                found = problems_of(**change)
                self.assertTrue(any(needle in line for line in found), found)

    def test_ip_url_and_ping_links_are_refused_because_the_repo_is_public(self):
        for text in ("kéo từ 10.0.0.5", "xem https://example.test/x", "hc-ping mã"):
            with self.subTest(text):
                self.assertTrue(any("IP, URL" in line for line in problems_of(note=text)))

    def test_systemd_ref_leaves_the_suffix_to_kind(self):
        for kind in ("timer", "service", "socket"):
            with self.subTest(kind):
                found = problems_of(machine="hao", kind=f"systemd-{kind}", ref=f"mau.{kind}")
                self.assertTrue(any("ref không kèm đuôi" in line for line in found), found)
                self.assertEqual(problems_of(machine="hao", kind=f"systemd-{kind}", ref="mau"), [])

    def test_duplicate_ids_are_refused(self):
        found = jobs_tool.problems([dict(GOOD), dict(GOOD)])
        self.assertIn("mau: id trùng", found)

    def test_tab_only_takes_hao_systemd_timers_with_a_late_limit(self):
        self.assertTrue(any("tab Máy chạy" in line for line in problems_of(tab=True)))
        ok = problems_of(tab=True, machine="hao", kind="systemd-timer", late_after=3600)
        self.assertEqual(ok, [])


class RenderTest(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.jobs_path, self.doc_path = self.folder / "jobs.json", self.folder / "doc.md"
        self.jobs_path.write_text(json.dumps({"jobs": [GOOD]}, ensure_ascii=False), encoding="utf-8")
        doc = f"# Vận hành\n\n{jobs_tool.BEGIN}\n{jobs_tool.END}\n\nĐoạn sau.\n"
        self.doc_path.write_text(jobs_tool.render_doc(doc, [GOOD]), encoding="utf-8")

    def test_render_fills_only_the_marked_block(self):
        doc = self.doc_path.read_text(encoding="utf-8")
        self.assertTrue(doc.startswith("# Vận hành\n\n"))
        self.assertTrue(doc.endswith("Đoạn sau.\n"))
        self.assertIn("| Job mẫu (`Mau`): làm mẫu | PC `msi`, 15 phút | không | không ai | `Disable-ScheduledTask Mau` | chạy |", doc)
        self.assertEqual(jobs_tool.verify(self.jobs_path, self.doc_path), [])

    def test_a_hand_edit_of_the_table_fails_verify(self):
        doc = self.doc_path.read_text(encoding="utf-8")
        self.doc_path.write_text(doc.replace("15 phút", "30 phút"), encoding="utf-8")
        self.assertTrue(any("lệch" in line for line in jobs_tool.verify(self.jobs_path, self.doc_path)))

    def test_a_status_other_than_on_shows_its_reason(self):
        job = {**GOOD, "status": "retired", "reason": "người dùng cho nghỉ"}
        self.assertIn("| nghỉ: người dùng cho nghỉ |", jobs_tool.render_table([job]))

    def test_missing_markers_and_broken_files_are_reported(self):
        self.doc_path.write_text("# không có dấu\n", encoding="utf-8")
        self.assertTrue(any("đánh dấu" in line for line in jobs_tool.verify(self.jobs_path, self.doc_path)))
        self.jobs_path.write_text("{", encoding="utf-8")
        self.assertTrue(any("không đọc được" in line for line in jobs_tool.verify(self.jobs_path, self.doc_path)))

    def test_the_machine_tab_has_no_jobs_rather_than_crashing_on_a_broken_file(self):
        self.jobs_path.write_text("{", encoding="utf-8")
        self.assertEqual(machine._load_tab_jobs(self.jobs_path), ())


if __name__ == "__main__":
    unittest.main()
