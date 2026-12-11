"""Chữ gửi Zalo (ZALO-BOT-01, "Giọng văn và bộ lọc trên Zalo", 11/12/2026 và 12/12/2026): bỏ dấu in đậm/tiêu đề kiểu web, gộp
"đ đ", bỏ cả chân câu trả lời, số tiền từ 1 triệu viết gọn tỷ/triệu trừ khi người hỏi xin số chính xác; `core.Brain.reply` gửi bản
đã gọn. Dữ liệu giả, không cần Zalo hay model."""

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
        text = "## Nợ\nKhách A còn nợ **150.000 đ** đ, quá hạn __20.000 đ__.\nĐơn giá 5 đơn vị; 3*4 = 12."
        self.assertEqual(zalo_chu.gon(text), "Nợ\nKhách A còn nợ 150.000 đ, quá hạn 20.000 đ.\nĐơn giá 5 đơn vị; 3*4 = 12.")
        self.assertEqual(zalo_chu.gon("Trả 510.375 đ đ. Còn 1 đ đồng ý"), "Trả 510.375 đ. Còn 1 đ đồng ý")

    def test_the_whole_footer_is_dropped_but_lines_the_model_wrote_stay(self):
        results = [{"trang": "Sổ khách", "khach_id": 12, "ten": "Khách A", "du_lieu_luc": "2026-12-11T20:00+07:00",
                    "link": "https://web.example/so-khach-v7-live.html?customer=12"},
                   {"trang": "Bảng thu", "thang": "2026-12", "du_lieu_luc": "2026-12-11T20:00+07:00"}]
        footer = model.footer(results, "{t1.no_vnd} {t2.tong_vnd}")
        self.assertEqual([line.split(":")[0] for line in footer.split("\n")], ["Sổ", "Kỳ", "Nguồn", "Mở"])
        self.assertIn("(mã 12)", footer)                          # bản gốc giữ mã cho ngữ cảnh hỏi tiếp (`books_said`)
        self.assertTrue(model.books_said(footer))
        self.assertEqual(zalo_chu.gon("Còn 5 đ.\n\n" + footer + "\n\nLưu ý: số đọc từ ảnh."), "Còn 5 đ.\n\nLưu ý: số đọc từ ảnh.")
        kept = "Nguồn tiền: khách chuyển khoản.\nMở: sổ trên web\nKỳ: tháng 12/2026\nSổ: Khách A còn nợ."
        self.assertEqual(zalo_chu.gon(kept), kept)   # câu model viết lệch khuôn chân thì giữ

    def test_amounts_from_a_million_are_written_in_ty_or_trieu(self):
        text = ("Top 1: Khách A – 21.506.228.759 đ\nTop 2: Khách B – 4.292.350.000 đ\n"
                "Khách C 85.000.000 đồng, khách D 950.000 đ, trả dư -1.250.000 đ, gần 999.960.000 VND.")
        self.assertEqual(zalo_chu.gon(text), "Top 1: Khách A – 21,5 tỷ\nTop 2: Khách B – 4,3 tỷ\n"
                                             "Khách C 85 triệu, khách D 950.000 đ, trả dư -1,3 triệu, gần 1 tỷ.")
        # Số không có đơn vị tiền (mã, ngày, số đếm) không đụng.
        self.assertEqual(zalo_chu.gon("Mã 1.234.567, 12.500.000 chỗ"), "Mã 1.234.567, 12.500.000 chỗ")

    def test_asking_for_the_exact_figure_keeps_every_dong(self):
        text = "Tổng nợ: 57.530.982.096 đ."
        self.assertEqual(zalo_chu.gon(text, "tổng nợ bao nhiêu"), "Tổng nợ: 57,5 tỷ.")
        for question in ("số chính xác là bao nhiêu", "nói CỤ THỂ từng đồng", "chi tiet giup minh", None):
            expect = text if question else "Tổng nợ: 57,5 tỷ."
            self.assertEqual(zalo_chu.gon(text, question), expect, question)


class ReplyTests(unittest.TestCase):
    def test_reply_sends_the_shortened_text(self):
        brain = core.Brain({"1111": config.User("1111", "chu@example.com", "admin")}, enabled=True, memory=core.Memory())
        message = protocol.Message("m1", "1111", "1111", int(NOW * 1000), "text", "khách A", False, False)
        commands, complete = brain.reply(message, "Còn **12.000.000 đ** đ.\nSổ: Khách A (mã 12) · số hiện tại", NOW)
        self.assertTrue(complete)
        self.assertEqual([json.loads(item)["text"] for item in commands], ["Còn 12 triệu."])
        exact = protocol.Message("m2", "1111", "1111", int(NOW * 1000), "text", "số chính xác?", False, False)
        commands, _complete = brain.reply(exact, "Còn 12.000.000 đ.", NOW)
        self.assertEqual([json.loads(item)["text"] for item in commands], ["Còn 12.000.000 đ."])


if __name__ == "__main__":
    unittest.main()
