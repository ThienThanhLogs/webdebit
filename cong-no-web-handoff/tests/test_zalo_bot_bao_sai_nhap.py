"""Báo sai → bản nháp câu chấm (`zalo_bot.bao_sai_nhap`, ZALO-BOT-01 "Chấm theo chuẩn ngành", 12/12/2026): đọc dòng `flagged` của web
và nhóm Zalo, thêm mục nháp vào file `--cau-them`, không trùng câu đã có; bộ chấm bỏ qua nháp. Dữ liệu giả."""

import datetime as dt
import io
import json
import os
import stat
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_zalo_bot_eval import ADMIN, NOW, Opener  # noqa: E402
from zalo_bot import bao_sai_nhap, config, cuoc, hop_thu, tools, webapi  # noqa: E402
from zalo_bot import eval as bot_eval  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
T0 = dt.datetime(2026, 12, 11, 9, 0, tzinfo=VN).timestamp()
GID = "7777"
LOGIN = "chu@example.com"
REF = "a1b2c3d4e5f60718"


def iso(sec):
    return dt.datetime.fromtimestamp(T0 + sec, VN).isoformat(timespec="seconds")


def ms(sec):
    return int((T0 + sec) * 1000)


class BaoSaiNhapTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (self.dir / "log").mkdir()
        self.cfg = config.Config(enabled=True, users_file=self.dir / "none.json", socket=self.dir / "s", state_dir=self.dir,
                                 release_link=self.dir / "r")
        (self.dir / "nhom-bat.json").write_text(json.dumps({"nhom": {GID: {"login": LOGIN, "luc": 1}}, "lich_su": []}))
        self.target = self.dir / "eval" / "cau.json"
        self.inbox = hop_thu.Store(self.dir / hop_thu.DIR_NAME)

    def log(self, lines):
        (self.dir / "log" / "2026-12.jsonl").write_text("".join(json.dumps(item) + "\n" for item in lines), encoding="utf-8")

    def web_turn(self, ref=REF, question="Khách A còn nợ bao nhiêu?", answer="Khách A còn nợ 5.000 đ."):
        chats = cuoc.Store(self.dir / cuoc.DIR_NAME)
        chats.append(LOGIN, "c" * 16, cuoc.turn(ref=ref, question=question, asked_ms=ms(0), outcome="answered", text=answer), ms(1))

    def web_lines(self, ref=REF, question="Khách A còn nợ bao nhiêu?"):
        return [{"at": iso(1), "kenh": "web", "login": LOGIN, "ref": ref, "outcome": "answered", "question": question},
                {"at": iso(30), "kenh": "web", "login": LOGIN, "ref": ref, "outcome": "flagged"}]

    def zalo(self):
        self.inbox.append(f"g-{GID}", hop_thu.row(ms(0), "vao", "nguoi", "An", "text", "nợ khách B?"), ms(0))
        self.inbox.append(f"g-{GID}", hop_thu.row(ms(10), "ra", "bot", None, "text", "Khách B nợ 1.000 đ"), ms(10))
        return [{"at": iso(11), "msg_id": "m1", "outcome": "answered", "question": "nợ khách B?", "group_id": GID, "login": "x"},
                {"at": iso(40), "msg_id": "m1", "outcome": "flagged", "group_id": GID, "login": "x", "ghi_chu": "sai, khách B trả rồi"}]

    def run_it(self, **kwargs):
        return bao_sai_nhap.run(self.cfg, self.target, ms(-3600), ms(7200), **kwargs)

    def written(self):
        return json.loads(self.target.read_text(encoding="utf-8"))

    def test_web_and_zalo_flags_become_drafts_with_question_answer_and_note(self):
        self.web_turn()
        self.log(self.web_lines() + self.zalo())
        got = self.run_it()
        self.assertEqual((got["web"], got["zalo"], got["them"], got["khong_gan_duoc"], got["tong_muc"], got["nhap_chua_dien"]), (1, 1, 2, 0, 2, 2))
        web, zalo = self.written()
        self.assertEqual(web, {"cau": "Khách A còn nợ bao nhiêu?", "nhom": "bao_sai", "kho": True, "nhap": True, "dap_an": [], "nguon": "web",
                               "luc": "2026-12-11", "ghi_chu": "", "tra_loi_bi_che": "Khách A còn nợ 5.000 đ."})
        self.assertEqual((zalo["cau"], zalo["nguon"], zalo["ghi_chu"], zalo["tra_loi_bi_che"]),
                         ("nợ khách B?", "zalo", "sai, khách B trả rồi", "Khách B nợ 1.000 đ"))
        if os.name == "posix":
            self.assertEqual(stat.S_IMODE(self.target.stat().st_mode), 0o600)

    def test_questions_already_in_the_file_are_not_added_and_existing_items_stay(self):
        self.web_turn()
        self.log(self.web_lines() + self.zalo())
        kept = [{"cau": "Nợ KHÁCH B ?", "dap_an": [{"phai_co": [["a"]]}]}, "khách a  còn nợ bao nhiêu"]
        self.target.parent.mkdir()
        self.target.write_text(json.dumps(kept), encoding="utf-8")
        got = self.run_it()
        self.assertEqual((got["them"], got["trung"]), (0, 2))   # khác hoa thường, dấu, dấu hỏi, khoảng trắng vẫn là cùng câu
        self.assertEqual(self.written(), kept)

    def test_second_run_adds_nothing_and_filled_drafts_count_as_existing(self):
        self.web_turn()
        self.log(self.web_lines())
        self.assertEqual(self.run_it()["them"], 1)
        items = self.written()
        items[0].update({"nhap": False, "dap_an": [{"phai_co": [["5.000 đ"]]}]})
        self.target.write_text(json.dumps(items), encoding="utf-8")
        again = self.run_it()
        self.assertEqual((again["them"], again["trung"], again["nhap_chua_dien"]), (0, 1, 0))

    def test_flag_without_a_question_line_is_counted_and_too_long_is_skipped(self):
        long = "x" * 1001
        self.web_turn(ref="f" * 16, question=long)
        self.log(self.web_lines(question=long) + [{"at": iso(50), "kenh": "web", "login": LOGIN, "ref": "e" * 16, "outcome": "flagged"},
                                                  {"at": iso(60), "msg_id": "gone", "outcome": "flagged", "group_id": GID, "ghi_chu": "sai"}])
        got = self.run_it()
        self.assertEqual((got["them"], got["qua_dai"], got["khong_gan_duoc"]), (0, 1, 2))
        self.assertFalse(self.target.exists())   # không có mục mới thì không ghi file

    def test_dry_run_counts_without_writing_and_a_broken_file_is_refused(self):
        self.web_turn()
        self.log(self.web_lines())
        self.assertEqual(self.run_it(dry=True)["them"], 1)
        self.assertFalse(self.target.exists())
        self.target.parent.mkdir()
        for bad in ("không phải json", '{"cau": "x"}'):
            self.target.write_text(bad, encoding="utf-8")
            with self.assertRaises(ValueError):
                self.run_it()
            self.assertEqual(self.target.read_text(encoding="utf-8"), bad)

    def test_flag_whose_answer_line_came_before_the_window_is_still_found(self):
        self.log([{"at": iso(-3 * 86400), "kenh": "web", "login": LOGIN, "ref": REF, "outcome": "answered", "question": "câu cũ"},
                  {"at": iso(30), "kenh": "web", "login": LOGIN, "ref": REF, "outcome": "flagged"}])
        got = self.run_it()
        self.assertEqual((got["them"], self.written()[0]["cau"], self.written()[0]["tra_loi_bi_che"]), (1, "câu cũ", ""))

    def test_main_prints_counts_only(self):
        self.web_turn()
        self.log(self.web_lines())
        out = io.StringIO()
        with patch.dict(os.environ, {config.STATE_ENV: str(self.dir), config.USERS_ENV: str(self.dir / "none.json")}), \
                patch.object(bao_sai_nhap.time, "time", lambda: T0 + 600), redirect_stdout(out), redirect_stderr(io.StringIO()):
            self.assertEqual(bao_sai_nhap.main(["--cau-them", str(self.target), "--tu", "2026-12-10"]), 0)
        self.assertIn("báo sai web 1, nhóm Zalo 0", out.getvalue())
        self.assertIn("đã thêm 1 nháp", out.getvalue())
        self.assertNotIn("Khách A", out.getvalue())

    def test_the_grader_skips_drafts_and_still_refuses_empty_answers_without_the_flag(self):
        ctx = tools.Context(webapi.WebApi(opener=Opener()), ADMIN, now=NOW)
        path = self.dir / "cau.json"
        draft = bao_sai_nhap.draft(bao_sai_nhap.Flagged("web", ms(0), "Khách A còn nợ bao nhiêu?", "5 đ", "sai"))
        path.write_text(json.dumps([draft, "câu thường", {"cau": "x", "dap_an": [{"phai_co": [["a"]]}], "kho": True}]), encoding="utf-8")
        cases, skipped = bot_eval.extra_cases(path, ctx)
        self.assertEqual(([case.id for case in cases], skipped), (["that_2", "that_3"], 1))
        self.assertTrue(cases[1].hard)
        for bad in ({"cau": "x", "dap_an": []}, {**draft, "nhap": "co"}, {**draft, "ghi_chu": 5}, {**draft, "la": 1}):
            path.write_text(json.dumps([bad]), encoding="utf-8")
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                bot_eval.extra_cases(path, ctx)

    def test_key_ignores_case_marks_and_spaces(self):
        self.assertEqual(bao_sai_nhap.key("  Nợ  KHÁCH  Đỗ ?"), "no khach do")
        self.assertEqual(bao_sai_nhap.key("còn nợ 5.000 đ, bao nhiêu?"), "con no 5 000 d bao nhieu")


if __name__ == "__main__":
    unittest.main()
