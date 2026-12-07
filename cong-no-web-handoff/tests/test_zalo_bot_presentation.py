"""Presentation-only followups must retain the previous source, filters and values. Synthetic data."""

import copy
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
from zalo_bot import man, man_truoc, model  # noqa: E402


class PresentationTests(unittest.TestCase):
    def setUp(self):
        self.args = {"loai": "cot", "tieu_de": "Khách thử trong kỳ", "nguon": "t1.khach",
                     "cot": [{"truong": "ten", "nhan": "Khách"}, {"truong": "no_vnd", "nhan": "Nợ"}],
                     "xep": {"truong": "ten", "chieu": "tang"}}
        self.results = [{"trang": "Dữ liệu thử", "khach": [{"ten": f"KHACH THU {i}", "no_vnd": i - 2} for i in range(24)]}]
        self.previous = man_truoc.Previous(tuple(self.results), self.args, 1000)

    def test_only_presentation_changes(self):
        original, _ = man.build(self.args, self.results)
        saved = copy.deepcopy(self.args)
        for question, style in [("Đổi sang biểu đồ đường", "duong"), ("Đổi dạng biểu đồ sang cột đứng", "doc"),
                                ("chuyển sang cột ngang nhé", "ngang")]:
            with self.subTest(question=question):
                answer = model.presentation_answer(question, self.previous, 1100)
                self.assertEqual(answer.outcome, "answered")
                self.assertEqual(answer.man["dong"], original["dong"])
                self.assertEqual(answer.man["tieu_de"], original["tieu_de"])
                self.assertEqual(answer.man["kieu_ve"], style)
                self.assertEqual(answer.results, self.results)
                self.assertEqual(answer.reused, 1)
        self.assertEqual(self.args, saved)

    def test_table_round_trip_and_expired(self):
        answer = model.presentation_answer("Đổi sang bảng", self.previous, 1100)
        self.assertEqual(answer.man["loai"], "bang")
        again = man_truoc.Previous(tuple(answer.results), answer.screen_args, 1000)
        self.assertEqual(model.presentation_answer("đổi sang biểu đồ cột", again, 1100).man["dong"], answer.man["dong"])
        self.assertEqual(model.presentation_answer("Đổi sang bảng", self.previous, 1700).outcome, "not_sure")

    def test_data_request_is_not_swallowed(self):
        for question in ["Đổi sang biểu đồ cột của khách B", "Đổi sang bảng tháng trước", "khách nào còn nợ"]:
            self.assertIsNone(model.presentation_answer(question, self.previous, 1100))

    def test_continuation_note_uses_only_latest_cursor_for_snapshot(self):
        pages = ({"khach": [], "phien_du_lieu": "a" * 32, "tiep_tu": 20, "loc": "qua_han", "xep": "no"},
                 {"khach": [], "phien_du_lieu": "a" * 32, "tiep_tu": 40, "loc": "qua_han", "xep": "no"})
        note = man_truoc.note(man_truoc.Previous(pages, self.args, 1000))
        self.assertIn('"bo_qua": 40', note)
        self.assertNotIn('"bo_qua": 20', note)
        done = {**pages[-1], "tiep_tu": None}
        note = man_truoc.note(man_truoc.Previous((*pages, done), self.args, 1000))
        self.assertNotIn('"bo_qua":', note)


if __name__ == "__main__":
    unittest.main()
