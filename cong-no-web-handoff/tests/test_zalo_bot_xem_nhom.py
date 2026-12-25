"""Lệnh gom nhật ký nhóm thử (`zalo_bot.xem_nhom`): ghép hộp thư và nhật ký thành từng lượt. Dữ liệu giả."""

import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import config, hop_thu, xem_nhom  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
T0 = dt.datetime(2026, 12, 11, 9, 0, tzinfo=VN).timestamp()
GID = "7777"


def iso(sec):
    return dt.datetime.fromtimestamp(T0 + sec, VN).isoformat(timespec="seconds")


def ms(sec):
    return int((T0 + sec) * 1000)


class XemNhomTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (self.dir / "log").mkdir()
        self.store = hop_thu.Store(self.dir / hop_thu.DIR_NAME)
        self.cfg = config.Config(enabled=True, users_file=self.dir / "none.json", socket=self.dir / "s", state_dir=self.dir,
                                 release_link=self.dir / "r")
        (self.dir / "nhom-bat.json").write_text(json.dumps({"nhom": {GID: {"login": "chu@example.com", "luc": 1}}, "lich_su": []}))

    def inbox(self, way, sec, text, name=None, kind="text", group=GID):
        self.store.append(f"g-{group}", hop_thu.row(ms(sec), way, "nguoi" if way == "vao" else "bot", name, kind, text), ms(sec))

    def log(self, lines):
        (self.dir / "log" / "2026-12.jsonl").write_text("".join(json.dumps(item) + "\n" for item in lines), encoding="utf-8")

    def collect(self, only=None, everything=False):
        return xem_nhom.collect(self.cfg, ms(-3600), ms(7200), only, everything)

    def test_turn_joins_question_answer_flag_and_followups(self):
        self.inbox("vao", 0, "nợ khách A?", "An")
        self.inbox("vao", 3, "tin phiếm không gọi bot", "Bình")
        self.inbox("ra", 10, "Khách A nợ 1.000 đồng")
        self.inbox("vao", 40, "sai, khách này trả rồi", "An")
        self.inbox("vao", 500, "tin quá 5 phút", "An")
        self.log([
            {"at": iso(1), "login": "x", "msg_id": "m1", "outcome": "lien_quan", "group_id": GID, "ly_do": "hoi_bot", "cost_nano_usd": 100,
             "latency_ms": 900},
            {"at": iso(11), "login": "x", "msg_id": "m1", "outcome": "answered", "question": "nợ khách A?", "tools": ["so_no"], "steps": 2,
             "latency_ms": 9000, "cost_nano_usd": 30_000_000, "group_id": GID},
            {"at": iso(41), "login": "x", "msg_id": "m1", "outcome": "flagged", "group_id": GID, "ghi_chu": "sai, khách này trả rồi"},
            {"at": iso(4), "login": "x", "msg_id": "m2", "outcome": "bo_qua", "ly_do": "chuyen_phiem", "group_id": GID, "cost_nano_usd": 100},
        ])
        data = self.collect()
        group, = data["nhom"]
        first, second = group["luot"]
        self.assertEqual((first["nguoi"], first["cau_hoi"], first["noi"], first["ket_qua"], first["nhom_ket_qua"]),
                         ("An", "nợ khách A?", "chu", "answered", "tra_loi_duoc"))
        self.assertEqual(first["bot_tra_loi"], ["Khách A nợ 1.000 đồng"])
        self.assertEqual((first["cong_cu"], first["buoc"], first["ms"], first["bo_loc"]["ly_do"]), (["so_no"], 2, 9000, "hoi_bot"))
        self.assertEqual([f["ghi_chu"] for f in first["bao_sai"]], ["sai, khách này trả rồi"])
        self.assertAlmostEqual(first["usd"], 0.0300001)
        self.assertEqual([item["chu"] for item in first["sau"]], ["sai, khách này trả rồi"])   # tin của lượt khác không là "sau"
        self.assertEqual((second["ket_qua"], second["noi"], second["cau_hoi"]), ("bo_qua", "gio", "tin phiếm không gọi bot"))
        total = data["tong_hop"]
        self.assertEqual((total["so_luot"], total["theo_ket_qua"], total["bo_qua_theo_ly_do"], total["bao_sai"], total["gio_cham_nhat_ms"]),
                         (2, {"bo_loc": 1, "tra_loi_duoc": 1}, {"chuyen_phiem": 1}, 1, 9000))
        text = xem_nhom.render(data)
        self.assertIn("An: nợ khách A?", text)
        self.assertIn("BÁO SAI", text)
        self.assertIn("--- Tổng hợp ---", text)

    def test_flag_without_question_is_listed_apart_and_other_groups_are_skipped(self):
        self.inbox("vao", 0, "x", "An")
        self.log([{"at": iso(5), "outcome": "flagged", "group_id": GID, "ghi_chu": "sai"},
                  {"at": iso(6), "msg_id": "z", "outcome": "answered", "group_id": "8888", "question": "khác"}])
        group, = self.collect()["nhom"]
        self.assertEqual((group["luot"], [f["ghi_chu"] for f in group["bao_sai_roi"]]), ([], ["sai"]))

    def test_flag_of_a_question_outside_the_range_is_kept_with_its_id_and_counted(self):
        self.log([{"at": iso(5), "msg_id": "old", "outcome": "flagged", "group_id": GID, "ghi_chu": "sai"}])
        data = self.collect()
        group, = data["nhom"]
        self.assertEqual((group["luot"], group["bao_sai_roi"][0]["msg_id"], data["tong_hop"]["bao_sai"]), ([], "old", 1))
        self.assertIn("(câu old)", xem_nhom.render(data))

    def test_broken_bytes_and_other_months_do_not_stop_the_command(self):
        (self.dir / "log" / "2026-12.jsonl").write_bytes(b"\xff\xfe loi\n" + json.dumps(
            {"at": iso(1), "msg_id": "m", "outcome": "answered", "group_id": GID, "question": "q"}).encode() + b"\n")
        (self.dir / "log" / "2026-01.jsonl").write_bytes(b"\xff\xff")   # tháng ngoài khoảng: không đọc
        self.assertEqual(len(xem_nhom.read_log(self.dir / "log", ms(0), ms(10))), 1)

    def test_nhom_filter_accepts_chat_id_and_everything_adds_unlisted_inboxes(self):
        self.inbox("vao", 0, "hỏi", "An", group="8888")
        self.log([{"at": iso(1), "msg_id": "z", "outcome": "answered", "group_id": "8888", "question": "hỏi"}])
        self.assertEqual(self.collect()["nhom"], [])
        self.assertEqual(len(self.collect(everything=True)["nhom"]), 1)
        self.assertEqual(len(self.collect(only=hop_thu.chat_id("g-8888"))["nhom"]), 1)
        self.assertEqual(self.collect(only=hop_thu.chat_id("g-7777"))["nhom"], [])

    def test_range_bad_lines_and_day_parsing(self):
        (self.dir / "log" / "2026-12.jsonl").write_text("không phải json\n" + json.dumps(
            {"at": iso(1), "msg_id": "m", "outcome": "answered", "group_id": GID, "question": "q"}) + "\n", encoding="utf-8")
        self.assertEqual(len(xem_nhom.read_log(self.dir / "log", ms(0), ms(10))), 1)
        self.assertEqual(xem_nhom.read_log(self.dir / "log", ms(2), ms(10)), [])
        self.assertEqual(xem_nhom.parse_day("2026-12-11", end=True) - xem_nhom.parse_day("2026-12-11"), 86_400_000)


if __name__ == "__main__":
    unittest.main()
