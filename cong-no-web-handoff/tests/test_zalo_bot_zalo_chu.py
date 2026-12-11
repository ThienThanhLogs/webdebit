"""Chữ gửi Zalo (ZALO-BOT-01, "Giọng văn và bộ lọc trên Zalo", 11/12/2026): bỏ dấu in đậm/tiêu đề kiểu web, gộp "đ đ", gộp các dòng
"Sổ: tên (mã N)" cùng sổ và bỏ mã sổ; `core.Brain.reply` gửi bản đã gọn. Dữ liệu giả, không cần Zalo hay model."""

import datetime as dt
import json
import sys
import unittest
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import config, core, model, protocol, zalo_chu  # noqa: E402

NOW = dt.datetime(2026, 12, 11, 20, 0, tzinfo=ZoneInfo("Asia/Ho_Chi_Minh")).timestamp()


class GonTests(unittest.TestCase):
    def test_bold_headings_and_double_dong_are_removed_without_touching_other_text(self):
        text = "## Nợ\nKhách A còn nợ **1.500.000 đ** đ, quá hạn __200.000 đ__.\nĐơn giá 5 đơn vị; 3*4 = 12."
        self.assertEqual(zalo_chu.gon(text), "Nợ\nKhách A còn nợ 1.500.000 đ, quá hạn 200.000 đ.\nĐơn giá 5 đơn vị; 3*4 = 12.")
        self.assertEqual(zalo_chu.gon("Trả 510.558.375 đ đ. Còn 1 đ đồng ý"), "Trả 510.558.375 đ. Còn 1 đ đồng ý")

    def test_book_lines_of_one_book_merge_and_drop_the_book_id(self):
        footer = "\n".join(["Sổ: Khách A (mã 12) · số hiện tại", "Sổ: Khách A (mã 12) · năm 2026", "Sổ: chưa rõ tên (mã 12) · tháng 11/2026",
                            "Sổ: chưa rõ tên (mã 40) · tháng 10/2026", "Sổ: Khách B (mã 7) · số hiện tại",
                            "Nguồn: Sổ khách · dữ liệu lúc 20:00 11/12", "Mở: https://web.example/so-khach-v7-live.html?customer=12"])
        self.assertEqual(zalo_chu.gon("Còn nợ.\n\n" + footer).split("\n"), [
            "Còn nợ.", "", "Sổ: Khách A · số hiện tại, năm 2026, tháng 11/2026", "Sổ: sổ số 40 trên web · tháng 10/2026",
            "Sổ: Khách B · số hiện tại"])

    def test_source_and_link_lines_are_dropped_but_other_lines_stay(self):
        results = [{"trang": "Tổng quan", "du_lieu_luc": "2026-12-11T20:00+07:00", "link": "https://web.example/dashboard-v7.html"}]
        footer = model.footer(results, "{t1.tong_no_vnd}")
        self.assertEqual(footer.split("\n"), ["Nguồn: Tổng quan · dữ liệu lúc 20:00 11/12", "Mở: https://web.example/dashboard-v7.html"])
        self.assertEqual(zalo_chu.gon("Tổng nợ 5 đ.\n\n" + footer), "Tổng nợ 5 đ.")   # chỉ còn thân, không dòng trống thừa
        kept = "Nguồn tiền: khách chuyển khoản.\nMở: sổ trên web\nKỳ: tháng 12/2026 (Bảng thu)\nLưu ý: có phiếu chờ kiểm."
        self.assertEqual(zalo_chu.gon(kept), kept)   # câu model viết lệch khuôn chân, dòng Kỳ và lưu ý thì giữ

    def test_the_real_footer_shape_is_what_gets_merged(self):
        results = [{"trang": "Sổ khách", "khach_id": 12, "ten": "Khách A", "du_lieu_luc": "2026-12-11T20:00+07:00"},
                   {"trang": "Công nợ theo tháng", "khach_id": 12, "thang": "2026-11", "du_lieu_luc": "2026-12-11T20:00+07:00"}]
        footer = model.footer(results, "{t1.no_vnd} {t2.no_vnd}")
        self.assertIn("(mã 12)", footer)                          # bản gốc giữ mã cho ngữ cảnh hỏi tiếp (`books_said`)
        self.assertTrue(model.books_said(footer))
        self.assertEqual(zalo_chu.gon(footer).split("\n")[0], "Sổ: Khách A · số hiện tại, tháng 11/2026")


class ReplyTests(unittest.TestCase):
    def test_reply_sends_the_shortened_text(self):
        brain = core.Brain({"1111": config.User("1111", "chu@example.com", "admin")}, enabled=True, memory=core.Memory())
        message = protocol.Message("m1", "1111", "1111", int(NOW * 1000), "text", "khách A", False, False)
        commands, complete = brain.reply(message, "Còn **5 đ** đ.\nSổ: Khách A (mã 12) · số hiện tại", NOW)
        self.assertTrue(complete)
        self.assertEqual([json.loads(item)["text"] for item in commands], ["Còn 5 đ.\nSổ: Khách A · số hiện tại"])


if __name__ == "__main__":
    unittest.main()
