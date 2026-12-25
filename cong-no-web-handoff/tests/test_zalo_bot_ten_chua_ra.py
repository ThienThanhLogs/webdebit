"""Câu trả lời có số tiền khi còn tên khách chưa ra: số đó của ai (ten_chua_ra.py; máy đọc riêng PR 1186, 25/12/2026). Dữ liệu giả."""

import unittest
from unittest import mock

import test_zalo_bot_giau_so_khach as base
from test_zalo_bot_model import final, tool_use
from test_zalo_bot_tools import DATA
from zalo_bot import (
    cong_chon_so,
    doc_anh,
    man_truoc,
    model,
    ten_chua_ra,
    ten_khach,
    tra_truoc,
)

STARS = [{"id": 9, "name": "KHACH B", "status": "active", "commodity": "Dừa"}, {"id": 5, "name": "SAO", "status": "active", "commodity": "Dừa"},
         {"id": 6, "name": "DUONG BO SAO", "status": "active", "commodity": "Dừa"}]
PICTURE = doc_anh.result_of({"loai": "chuyen_khoan", "so_tien": "5000000", "ngay": "2026-11-02", "ben_chuyen": "TRAN VAN ZET", "ben_nhan": "", "noi_dung": "",
                             "ma_giao_dich": "FT1", "chu": ""})
IMAGE = tra_truoc.Lookup({}, PICTURE, doc_anh.NAME)
KNOWN = "KHACH B còn nợ 5.000.000 đ"


def check(text, *names, apart=()):
    return ten_chua_ra.check(text, {name: ten_khach.own_words(name) for name in names}, [ten_khach.own_words("KHACH B")], apart)


class WhoseAmountTest(unittest.TestCase):
    def test_the_clear_customer_keeps_its_amount_next_to_a_question_about_the_other(self):
        for text in (f"{KNOWN}. SAO có 2 sổ: SAO (cảng), DUONG BO SAO. Bạn hỏi sổ nào?", f"{KNOWN}.\nSAO khớp 2 sổ:\n- SAO (cảng)\n- DUONG BO SAO\nCho biết sổ nào.",
                     f"SAO có 2 sổ:\n- SAO (cảng)\n- DUONG BO SAO\n{KNOWN}.", f"{KNOWN}. Còn SAO: sổ SAO (Dừa) hay DUONG BO SAO (Dừa)?",
                     f"SAO là SAO (cảng) hay DUONG BO SAO? {KNOWN}.", f"{KNOWN}, SAO thì có nhiều sổ: SAO (cảng), DUONG BO SAO.",
                     "KHACH B:\n- Còn nợ 5.000.000 đ\nSAO có 2 sổ, bạn hỏi sổ nào?",
                     f"{KNOWN}. Không thấy SAO.", f"{KNOWN}. Tên kia thì chưa thấy sổ nào, cho mã HTH.",
                     f'Không thấy "Sáo". {KNOWN}.', "没找到 SAO。KHACH B còn nợ 5.000.000 đ。",
                     f"Chưa rõ SAO là sổ nào, còn {KNOWN}.", f"Chưa rõ ngày trả và không thấy SAO. {KNOWN}.", f"没查到 SAO。{KNOWN}。", f"查不到 SAO。{KNOWN}。", f"没有这个客户 SAO。{KNOWN}。",
                     f"Chưa tìm được SAO. {KNOWN}.", f"Không tìm được sổ của SAO. {KNOWN}.", f"SAO không có trong sổ. {KNOWN}.", f"Không có SAO trong sổ. {KNOWN}.",
                     f"SAO chưa có trong danh sách. {KNOWN}.", f"SAO not found. {KNOWN}.", f"Chưa thấy SAO còn {KNOWN}.",
                     "Thu 5.000.000 đ, của KHACH B, không phải SAO. Bạn hỏi sổ nào?", f"Cannot find SAO. {KNOWN}.",
                     f"{KNOWN} nhưng chưa thấy SAO.", f"{KNOWN} và không thấy SAO.", f"{KNOWN}, quá hạn 2.000.000 đ, chưa rõ ngày trả. SAO thì chưa thấy sổ.",
                     "KHACH B:\n- Nợ: 5.000.000 đ\n- Quá hạn: 2.000.000 đ\n- Chưa có hẹn trả\n- Trả gần nhất 1.000.000 đ\n\nChưa tra ra SAO.", f"{KNOWN}. SAO không tra được.",
                     f"{KNOWN}. SAO chưa tồn tại trong hệ thống.", f"{KNOWN}. No book matches SAO.", f"{KNOWN}. I don't see SAO."):
            with self.subTest(text=text):
                self.assertEqual(check(text, "SAO"), [])

    def test_an_amount_that_reads_as_the_unknown_customers_is_refused(self):
        for text in ("SAO còn nợ 5.000.000 đ. Không thấy sổ nào khác.", "SAO:\n- Còn nợ 5.000.000 đ. Cho biết tên đầy đủ.", "SAO có 2 sổ, còn nợ 5.000.000 đ.",
                     "SAO có 2 sổ: SAO (cảng), DUONG BO SAO.\nCòn nợ 5.000.000 đ. Bạn hỏi sổ nào?", "Còn nợ 5.000.000 đ, của SAO, tính đến nay. Cho biết tên đầy đủ.",
                     "Còn nợ 5.000.000 đ. Đó là số của SAO.", "SAO này, còn nợ 5.000.000 đ phải không?", "Còn nợ 5.000.000 đ. SAO cần xem gì nữa không?",
                     f"{KNOWN}.", f"{KNOWN}. SAO thì còn nợ 7.000.000 đ. Bạn hỏi sổ nào?", "SAO giống KHACH B: còn nợ 5.000.000 đ. Bạn hỏi sổ nào?",
                     "Còn nợ '5.000.000' đ, khách SAO. Bạn hỏi sổ nào?",
                     # nói chưa rõ một chuyện khác không phải là nói chưa ra tên
                     "Còn nợ 5.000.000 đ, chưa rõ ngày trả.", "Chưa rõ lý do trễ. Còn nợ 5.000.000 đ.", "Không rõ hạn trả, còn nợ 5.000.000 đ.",
                     "Không thấy hẹn trả. Khách này còn nợ 5.000.000 đ.", "Cần xem sổ nào nữa không? Còn nợ 5.000.000 đ.", "SAO 未付 5.000.000 đ.",
                     # đã nói chưa ra, rồi nêu nợ mà không nói của ai
                     "Không thấy SAO. Còn nợ 5.000.000 đ.", f"{KNOWN}. Tên kia chưa thấy sổ nào, còn nợ 5.000.000 đ.", "Chưa thấy sổ nào tên này. Khách này còn nợ 5.000.000 đ.", "SAO:\n- Tổng nợ 5.000.000 đ. Cho biết tên đầy đủ.",
                     "Không thấy SAO. Còn 5.000.000 đ.", "Không thấy SAO. Hiện 5.000.000 đ chưa trả.", "Không thấy SAO. Khách còn phải trả 5.000.000 đ.", "找不到 SAO。欠 5.000.000 đ。",
                     "SAO không có phiếu thu trong sổ, tổng nợ 5.000.000 đ.", "SAO chưa thấy phiếu nào của khách, tổng nợ 5.000.000 đ.", "Chưa rõ khách này trả khi nào, tổng nợ 5.000.000 đ.",
                     "SAO không có nợ quá hạn, tổng nợ 5.000.000 đ.", "SAO nợ lâu chưa? Tổng nợ 5.000.000 đ.", "SAO, tổng nợ 5.000.000 đ, phải không?",
                     "5.000.000 đ, của SAO. Bạn hỏi sổ nào?", "Còn nợ 5.000.000 đ, chưa rõ SAO là sổ nào.",
                     # hai tên một số tiền, và câu đảo thứ tự
                     "SAO và KHACH B còn nợ 5.000.000 đ.", "KHACH B và SAO còn nợ 5.000.000 đ.", "KHACH B, SAO còn nợ 5.000.000 đ.", f"{KNOWN}. SAO cũng vậy, 5.000.000 đ.",
                     # phiên review vòng ba: nợ không nói của ai, hay của "công ty", đọc ra là của tên chưa ra. Số của cả công ty lúc này đã đóng
                     "SAO: toàn bộ nợ 5.000.000 đ. Cho biết mã HTH.", "SAO: công ty còn nợ 5.000.000 đ. Cho biết mã HTH.", "SAO: tất cả còn nợ 5.000.000 đ. Cho biết mã HTH.",
                     "Khách này tổng nợ 5.000.000 đ. Cho mã HTH để xem chi tiết.", "Không thấy SAO. Khách này tổng nợ 5.000.000 đ.", "Không thấy SAO. Công ty này còn nợ 5.000.000 đ.",
                     "Không thấy SAO. Công nợ: 5.000.000 đ.", "Không thấy SAO.\n- Còn nợ: 5.000.000 đ", "Tổng nợ 5.000.000 đ. Bạn cần xem chi tiết sổ nào?",
                     "Tổng nợ 5.000.000 đ. Không có khách nào quá hạn.", "SAO (KHACH B) còn nợ 5.000.000 đ. Cho biết mã HTH.", "SAO và KHACH B nợ 5.000.000 đ. Cho biết mã HTH.", "SAO: KHACH B còn nợ 5.000.000 đ. Cho biết mã HTH.", "Không thấy SAO.\nTổng nợ công ty 5.000.000 đ.", "Tháng 11 thu 5.000.000 đ. SAO có 2 sổ, bạn hỏi sổ nào?",
                     f"{KNOWN}. Chưa thấy sổ nào tên này. Khách này còn nợ 5.000.000 đ.", f"{KNOWN}. Không thấy SAO. Quá hạn 5.000.000 đ."):
            with self.subTest(text=text):
                self.assertTrue(check(text, "SAO"))

    def test_a_claim_without_an_amount_still_has_to_say_the_name_was_not_found(self):
        for text in ("SAO đã trả hết.", "SAO. Không thấy phiếu nào, còn nợ nhiều.", "SAO, KHACH B không thấy phiếu nào, còn nợ nhiều.", "SAO 未付款。", "SAO 没欠款。", "SAO không thấy nợ gì."):
            with self.subTest(text=text):
                self.assertTrue(check(text, "SAO"))
        for text in ("SAO: chưa rõ, chưa xem được nợ.", "SAO thì cho tên đầy đủ để xem nợ.", "SAO thì cho mã HTH để xem nợ.", "SAO 不在名单里，所以查不了欠款。", "SAO là khách mới à? Đúng thì xem nợ."):
            with self.subTest(text=text):
                self.assertEqual(check(text, "SAO"), [])

    def test_the_amount_read_from_a_picture_may_stand_next_to_the_payer(self):
        ask = "Chưa thấy sổ nào tên này, tiền này của khách nào?"
        self.assertEqual(check(f"Ảnh ghi TRAN VAN ZET chuyển 5.000.000 đ ngày 02/11/2026. {ask}", "TRAN VAN ZET", apart=[PICTURE]), [])
        self.assertEqual(check("Ảnh chuyển 5.000.000 đ cho Zorbax nhưng chưa thấy sổ này.", "Zorbax", apart=[PICTURE]), [])
        self.assertEqual(check("Ảnh ghi TRAN VAN ZET đã trả 5.000.000 đ.", "TRAN VAN ZET", apart=[PICTURE]), [])
        for text in ("Không thấy Zorbax. Ảnh ghi 5.000.000 đ.", "Zorbax có 2 sổ: Zorbax (cảng), Zorbax (bộ). Ảnh ghi 5.000.000 đ.", "Ảnh ghi 5.000.000 đ. Zorbax là sổ nào?",
                     "Cần biết Zorbax là sổ nào, ảnh ghi 5.000.000 đ."):
            with self.subTest(text=text):
                self.assertEqual(check(text, "Zorbax", apart=[PICTURE]), [])
        for text in ("Công nợ Zorbax: 5.000.000 đ. Cho biết mã HTH.", "Zorbax:\n- Đã trả 5.000.000 đ\nCho biết mã HTH.", "Zorbax đã trả: 5.000.000 đ. Cho biết mã HTH.", "Zorbax chuyển 5.000.000 đ, cho biết mã HTH.",
                     "Ảnh ghi 5.000.000 đ, người chuyển là Zorbax. Cho biết mã HTH."):
            with self.subTest(text=text):
                self.assertTrue(check(text, "Zorbax", apart=[PICTURE]))
        for text, name, images in ((f"TRAN VAN ZET còn nợ 5.000.000 đ. {ask}", "TRAN VAN ZET", [PICTURE]), (f"Công nợ TRAN VAN ZET: 5.000.000 đ. {ask}", "TRAN VAN ZET", [PICTURE]),
                                   (f"TRAN VAN ZET còn 5.000.000 đ. {ask}", "TRAN VAN ZET", [PICTURE]), (f"TRAN VAN ZET chuyển 6.000.000 đ. {ask}", "TRAN VAN ZET", [PICTURE]),
                                   (f"Zorbax đã trả 5.000.000 đ. {ask}", "Zorbax", [PICTURE]), (f"TRAN VAN ZET chuyển 5.000.000 đ. {ask}", "TRAN VAN ZET", [])):
            with self.subTest(text=text):
                self.assertTrue(check(text, name, apart=images))

    def test_the_full_name_that_was_found_is_not_the_missing_short_one(self):
        """Hỏi "mau linh và linh": LINH chưa ra, MAU LINH thì rõ. Mọi chữ của LINH đều nằm trong tên đã ra, nên phải phân biệt được hai tên."""
        for text, problems in (("MAU LINH còn nợ 5.000.000 đ. Linh thì chưa thấy sổ.", 0), ("Linh còn nợ 5.000.000 đ. MAU LINH thì chưa thấy sổ nào khác.", 1)):
            self.assertEqual(len(ten_chua_ra.check(text, {"linh": set()}, [{"mau", "linh"}])), problems, text)

    def test_one_code_with_two_goods_needs_the_missing_goods_named(self):
        """Mã đã ra ở sổ sầu riêng, "907 chuối" thì chưa: phải nói đúng cái chưa ra."""
        for text, problems in (("907 sầu riêng còn nợ 5.000.000 đ, chưa thấy 907 chuối.", 0), ("907 sầu riêng còn nợ 5.000.000 đ, không ra gì thêm.", 1), ("907 sầu riêng còn nợ 5.000.000 đ.", 1)):
            self.assertEqual(len(ten_chua_ra.check(text, {"907 chuoi": set()}, [{"907"}])), problems, text)


class AnswerTest(base.Case):
    """Cùng các câu đó qua bộ trả lời."""

    def test_two_customers_one_with_two_books(self):
        found, debt, star = ("tim_khach", {"ten": "khach b"}), ("no_khach", {"khach_id": 9}), ("tim_khach", {"ten": "SAO"})
        said = "{t2.ten} còn nợ {t2.no_vnd}. SAO có 2 sổ: SAO, DUONG BO SAO. Bạn hỏi sổ nào?"
        with mock.patch.dict(DATA, {"/api/v7/customers": {"customers": STARS}}):
            for name, out in self.both("khach b và SAO nợ bao nhiêu", found, debt, star, said=said):
                with self.subTest(name):
                    self.assertEqual((out.outcome, out.body), ("answered", "KHACH B còn nợ 0 đ. SAO có 2 sổ: SAO, DUONG BO SAO. Bạn hỏi sổ nào?"))

            # sổ nêu bằng mã: tên chỉ có ở kết quả tra
            for name, out in self.both("sổ 9 và SAO nợ bao nhiêu", debt, star, said="SAO có 2 sổ: SAO, DUONG BO SAO.\n{t1.ten} còn nợ {t1.no_vnd}."):
                with self.subTest(name, by="mã sổ"):
                    self.assertEqual((out.outcome, "KHACH B còn nợ 0 đ" in out.body), ("answered", True))

    def test_a_suggested_book_is_not_a_clear_customer(self):
        """Sổ đưa ra để hỏi chưa ai chọn: "LOLA: LOLO còn nợ 5 triệu" vẫn là gán số cho LOLA."""
        gate = model.BookGate("LOLA nợ bao nhiêu")
        gate.asked_name({"ten": "LOLA"}, [])
        found = {"khach": [{"khach_id": 7, "ten": "LOLO"}], "can_chon": True}
        gate.seen("tim_khach", found)
        self.assertTrue(gate.unfound("LOLA:\n- LOLO còn nợ 5.000.000 đ.\nBạn hỏi sổ nào?", [found], [("tim_khach", {"ten": "LOLA"})]))

    def test_a_name_read_from_a_picture_is_not_a_name_from_a_list(self):
        """ "Khách nào chuyển tiền này": tên ở ảnh có hai sổ. Chưa danh sách nào có tên đó, nên các sổ gợi ý không mở danh sách nợ."""
        with mock.patch.dict(DATA, {"/api/v7/customers": {"customers": STARS}}):
            (_found, seen), held = self.hermes("khách nào chuyển tiền này", ("tim_khach", {"ten": "SAO"}), base.LIST)
        self.assertNotIn("350000000", str([seen, held.results]))

    def test_only_a_picture_vouches_for_the_name_next_to_an_amount(self):
        gate = model.BookGate("Zorbax trả chưa")
        gate.asked_name({"ten": "Zorbax"}, [])
        gate.seen("tim_khach", {"khach": []})
        read, text = [{"so_tien_vnd": "5000000", "ben_chuyen": "Zorbax"}], "Zorbax chuyển 5.000.000 đ. Chưa thấy sổ nào tên này."
        self.assertEqual(gate.unfound(text, read, [(doc_anh.NAME, {})]), [])
        self.assertTrue(gate.unfound(text, read, [("nhat_ky_web", {})]))

    def test_the_drivers_amount_is_answered_but_not_as_the_unclear_names(self):
        search, fleet, amount = ("tim_khach", {"ten": "tư"}), ("doi_xe", {}), "{t2.tai_xe.0.so_du_vnd}"
        for name, out in self.both("tài xế tư ứng bao nhiêu", search, fleet, said=f"Tài xế Tư còn {amount}."):
            with self.subTest(name):
                self.assertEqual(out.body, "Tài xế Tư còn 5.000 đ.")
        for said in (f"Công nợ Zorbax: {amount}.", f"Zorbax:\n- Ứng {amount}\nCho biết mã HTH.", f"Zorbax ứng {amount}. Cho biết mã HTH."):
            for name, out in self.both("zorbax còn bao nhiêu", ("tim_khach", {"ten": "zorbax"}), fleet, said=said):
                with self.subTest(name, said=said):
                    self.assertEqual(out.body, base.AGAIN)
        (_missed, seen), _held = self.hermes("zorbax còn bao nhiêu", ("tim_khach", {"ten": "zorbax"}), fleet)
        self.assertNotIn("cong_no_bang_ke_vnd", seen)   # số của cả công ty

    def test_a_picture_whose_payer_has_no_book(self):
        said = "Ảnh ghi TRAN VAN ZET chuyển {t1.so_tien_vnd}. Chưa thấy sổ nào tên này, tiền này của khách nào?"
        out, _last = self.answer(tool_use(("tim_khach", {"ten": "TRAN VAN ZET"})), final(said), question="ghi phiếu thu giúp ảnh này", extra=[IMAGE])
        self.assertEqual((out.outcome, "5.000.000 đ" in out.body), ("answered", True))

    def test_the_picture_is_kept_for_the_next_question_when_other_results_are_closed(self):
        """Ảnh không lưu: bỏ kết quả đọc ảnh thì người hỏi phải gửi lại ảnh. Kết quả khác tra lại được."""
        out, _last = self.answer(tool_use(base.LIST), tool_use(("tim_khach", {"ten": "Zorbax"})), final("Không thấy Zorbax. Cho biết tên đầy đủ."),
                                 question="ghi phiếu thu ảnh này cho Zorbax", extra=[IMAGE])
        self.assertTrue(any(cong_chon_so.CLOSED in item for item in out.results))
        kept = man_truoc.keep(out.results, None, 0, None, 1.0, out.recipe)
        self.assertEqual((kept.results, kept.recipe), ((PICTURE,), ((doc_anh.NAME, {}),)))
        self.assertEqual(man_truoc.keep(out.results, {"loai": "bang"}, 0, None, 1.0, out.recipe), kept)   # mã tN của màn cũ đã đổi
        self.assertIsNone(man_truoc.keep(out.results[1:], None, 0, None, 1.0, out.recipe[1:]))


if __name__ == "__main__":
    unittest.main()
