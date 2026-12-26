"""Câu trả lời có số tiền khi còn tên khách chưa ra: số đó của ai (ten_chua_ra.py; máy đọc riêng PR 1186, 25/12/2026). Dữ liệu giả."""

import unicodedata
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
                     "Không thấy SAO. Còn nợ 5.000.000 đ.", "KHACH B và khách kia còn nợ 5.000.000 đ. Không thấy SAO.", "Tên này gần giống KHACH B, còn nợ 5.000.000 đ.", f"{KNOWN}. Tên kia chưa thấy sổ nào, còn nợ 5.000.000 đ.", "Chưa thấy sổ nào tên này. Khách này còn nợ 5.000.000 đ.", "SAO:\n- Tổng nợ 5.000.000 đ. Cho biết tên đầy đủ.",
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

    def test_a_claim_without_an_amount_is_refused_wherever_the_question_stands(self):
        """Hỏi tên ở câu khác không làm câu "SAO đã trả hết" đúng lên."""
        for text in ("SAO đã trả hết.", "SAO. Không thấy phiếu nào, còn nợ nhiều.", "SAO, KHACH B không thấy phiếu nào, còn nợ nhiều.", "SAO 未付款。", "SAO 没欠款。", "SAO không thấy nợ gì.",
                     "Xác nhận: SAO đã trả hết.", "Xác nhận SAO không còn nợ.", "SAO đã trả hết. Cần xem khách nào nữa không?", "SAO không còn nợ. Bạn hỏi sổ nào nữa?", "SAO sạch nợ rồi, xác nhận với kế toán.",
                     "SAO đã tất toán.", "SAO đã chuyển khoản đủ.", "SAO không có trong danh sách còn nợ, tức đã trả hết.", "SAO không có trong danh sách nợ.", "SAO không có khoản nợ nào trong sổ.",
                     "Công nợ SAO: không có.", "Không có nợ của SAO.", "SAO chưa phải trả đồng nào.", f"{KNOWN}. SAO đã trả hết. Cho mã HTH.", f"{KNOWN}. SAO cũng vậy. Cho mã HTH."):
            with self.subTest(text=text):
                self.assertTrue(check(text, "SAO"))

    def test_saying_that_nothing_is_known_about_the_name_is_enough(self):
        for text in ("Không có SAO.", "SAO không có.", "SAO: không có.", "Hệ thống không có SAO.", "Chưa rõ SAO nợ bao nhiêu.", "SAO chưa rõ nợ bao nhiêu.", "Chưa tra được nợ của SAO.", "Không tìm ra nợ của SAO.",
                     "SAO: chưa tra được nợ.", "Chưa có số nợ của SAO.", "Chưa trả lời được nợ của SAO.", "Tra nợ SAO: không có kết quả.", "Không thấy SAO trong sổ khách nên chưa có số nợ.", "SAO đã trả chưa thì chưa tra được.",
                     "没有 SAO 这个客户。", "SAO 没有记录。", "SAO không khớp sổ nào.", "Không phải SAO.", "Chưa rõ SAO."):
            with self.subTest(text=text):
                self.assertEqual(check(f"{KNOWN}. {text}", "SAO"), [])
        for text in ("SAO: chưa rõ, chưa xem được nợ.", "SAO thì cho tên đầy đủ để xem nợ.", "SAO thì cho mã HTH để xem nợ.", "SAO 不在名单里，所以查不了欠款。", "SAO là khách mới à? Đúng thì xem nợ.",
                     "Bạn hỏi nợ của khách SAO nào?", "Nợ của ai: SAO A hay SAO B?", "Bạn muốn xem nợ của LAO A hay LAO B?", "SAO còn nợ bao nhiêu thì cho mã HTH để tra.", "SAO đã trả chưa thì phải biết sổ nào.", "Tổng nợ công ty chưa nói được khi chưa rõ SAO là ai.", "Cần rõ SAO trước khi nói tổng nợ.", "没有 SAO 这个客户，欠款查不了。"):
            with self.subTest(text=text):
                self.assertEqual(check(text, "SAO"), [])

    def test_every_phrase_that_says_the_name_is_unknown(self):
        """Mỗi cụm chữ một câu: bỏ cụm nào khỏi `ten_chua_ra` thì câu đó đỏ."""
        without = ("Không thấy khách còn lại.", "Chưa ra sổ của người thứ hai.", "Không rõ tên còn lại.", "Cho biết sổ nào.", "Cho biết khách nào.", "Cho biết tên nào.", "Cho biết bên nào.", "Gửi tên đầy đủ.", "Gửi mã HTH.",
                   "Cần rõ hơn.", "Cần biết thêm.", "Có tên gần giống.", "Đúng người đó, phải không.", "Có phải vậy.", "Xác nhận giúp.", "请说明哪个客户。")
        unknown = ("Không ra nợ của SAO.", "Không tìm ra nợ của SAO.", "Chưa tra ra nợ của SAO.", "Chưa rõ nợ của SAO.", "Nợ của SAO không khớp.", "Nợ của SAO không tồn tại.", "Chưa xác định nợ của SAO.", "Chưa biết nợ của SAO.",
                   "Chưa tìm được nợ của SAO.", "Chưa tra được nợ của SAO.", "Chưa xem được nợ của SAO.", "Chưa nói được nợ của SAO.", "Chưa trả lời được nợ của SAO.", "Tra nợ SAO không có kết quả.", "Tra nợ SAO không thấy kết quả.",
                   "Không có sổ nợ của SAO.", "SAO có 2 sổ nợ.", "SAO có hai sổ nợ.", "SAO có ba sổ nợ.", "SAO có nhiều sổ nợ.", "SAO có mấy sổ nợ.", "SAO khớp 2 sổ nợ.", "SAO ra 2 sổ nợ.", "What SAO owes was not found.", "No book for what SAO owes.",
                   "No customer SAO.", "Cannot find what SAO owes.", "Can't find what SAO owes.", "I don't see what SAO owes.", "找不到 SAO 欠款。", "查不出 SAO 欠款。", "没找到 SAO 欠款。", "没有查到 SAO 欠款。", "未找到 SAO 欠款。", "SAO 欠款不存在。")
        absent = ("Không tìm thấy SAO.", "Không thấy SAO.", "Chưa có SAO.", "Không phải SAO.", "没有 SAO。", "SAO 不在名单里。")
        for text in (*without, *unknown, *absent):
            with self.subTest(text=text):
                self.assertEqual(check(f"{KNOWN}. {text}", "SAO"), [])

    def test_every_phrase_that_claims_a_debt(self):
        for text in ("không nợ", "chưa có khoản quá hạn", "còn nợ", "vẫn nợ", "đang nợ", "sạch nợ", "hết nợ", "xong nợ", "đã trả", "chưa trả", "chưa trả được đồng nào", "đã thanh toán", "đã chuyển tiền", "trả hết", "trả đủ", "trả xong", "trả rồi",
                     "thanh toán hết", "chuyển khoản đủ", "tất toán", "không phải trả đồng nào", "chưa phải trả đồng nào", "cũng vậy", "cũng thế", "cũng nợ", "owes a lot", "paid in full", "付清了", "结清了", "已付款", "未付款", "没欠", "不欠", "还欠", "没有欠"):
            for said in (f"{KNOWN}. SAO {text}. Gửi mã HTH.", f"SAO {text}. Gửi mã HTH.", f"Không thấy SAO. KHACH B thì có. SAO {text}.", f"SAO:\n- {text}\nGửi mã HTH.",
                         unicodedata.normalize("NFD", f"SAO {text}. Gửi mã HTH.")):
                with self.subTest(said=said):
                    self.assertTrue(check(said, "SAO"))
        for text in ("SAO nợ", "SAO quá hạn", "SAO còn thiếu", "SAO chưa thu", "SAO phải trả", "SAO phải thu", "SAO 欠"):   # chưa nói tên chưa ra
            with self.subTest(text=text):
                self.assertTrue(check(f"{text} nhiều.", "SAO"))
        for text in ("Bạn hỏi SAO còn nợ hay đã trả?", "SAO: chưa rõ còn nợ không. Gửi mã HTH.", "SAO: xem còn nợ không, gửi mã HTH.", "SAO: xem còn nợ không (gửi mã HTH).", "SAO: muốn biết còn nợ không thì gửi mã HTH.", f"{KNOWN}. Đã tra nợ của SAO. Không thấy SAO."):
            with self.subTest(text=text):
                self.assertEqual(check(text, "SAO"), [])

    def test_a_question_about_something_else_does_not_say_the_name_is_unknown(self):
        for text in (f"{KNOWN}. Cần xem gì nữa không?", f"{KNOWN}, đúng chưa?", f"{KNOWN}. Không tìm thấy khách thứ hai. Còn nợ 7.000.000 đ.", f"{KNOWN}, bên kia cũng vậy. Gửi mã HTH.", f"{KNOWN}, tên kia cũng vậy. Gửi mã HTH."):
            with self.subTest(text=text):
                self.assertTrue(check(text, "SAO"))

    def test_the_amount_read_from_a_picture_may_stand_next_to_the_payer(self):
        ask = "Chưa thấy sổ nào tên này, tiền này của khách nào?"
        self.assertEqual(check(f"Ảnh ghi TRAN VAN ZET chuyển 5.000.000 đ ngày 02/11/2026. {ask}", "TRAN VAN ZET", apart=[PICTURE]), [])
        self.assertEqual(check("Ảnh chuyển 5.000.000 đ cho Zorbax nhưng chưa thấy sổ này.", "Zorbax", apart=[PICTURE]), [])
        self.assertEqual(check("Ảnh ghi TRAN VAN ZET đã trả 5.000.000 đ.", "TRAN VAN ZET", apart=[PICTURE]), [])
        for text in ("Không thấy Zorbax. Ảnh ghi 5.000.000 đ.", "Zorbax có 2 sổ: Zorbax (cảng), Zorbax (bộ). Ảnh ghi 5.000.000 đ.", "Ảnh ghi 5.000.000 đ. Zorbax là sổ nào?",
                     "Cần biết Zorbax là sổ nào, ảnh ghi 5.000.000 đ."):
            with self.subTest(text=text):
                self.assertEqual(check(text, "Zorbax", apart=[PICTURE]), [])
        for text in ("Công nợ Zorbax: 5.000.000 đ. Cho biết mã HTH.", "Zorbax:\n- Đã trả 5.000.000 đ\nCho biết mã HTH.", "Zorbax đã trả: 5.000.000 đ. Cho biết mã HTH.", "Zorbax chuyển 5.000.000 đ, cho biết mã HTH.", "Zorbax trả 5.000.000 đ ngày 02/11/2026, bạn hỏi sổ nào?",
                     "Ảnh ghi 5.000.000 đ, người chuyển là Zorbax. Cho biết mã HTH."):
            with self.subTest(text=text):
                self.assertTrue(check(text, "Zorbax", apart=[PICTURE]))
        for text, name, images in ((f"TRAN VAN ZET còn nợ 5.000.000 đ. {ask}", "TRAN VAN ZET", [PICTURE]), (f"Công nợ TRAN VAN ZET: 5.000.000 đ. {ask}", "TRAN VAN ZET", [PICTURE]),
                                   (f"TRAN VAN ZET còn 5.000.000 đ. {ask}", "TRAN VAN ZET", [PICTURE]), (f"TRAN VAN ZET chuyển 6.000.000 đ. {ask}", "TRAN VAN ZET", [PICTURE]),
                                   *((f"TRAN VAN ZET {owes} 5.000.000 đ. {ask}", "TRAN VAN ZET", [PICTURE]) for owes in ("nợ", "quá hạn", "thiếu", "chưa trả", "chưa thu", "phải trả", "phải thu", "owes", "欠")),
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
