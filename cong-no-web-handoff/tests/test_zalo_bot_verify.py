"""Bộ kiểm số của bot Zalo (ZALO-BOT-01 Phần 4): điền chỗ trống từ kết quả công cụ, chặn mọi số gõ tay không có nguồn.

Các dòng của phép thử số giả trong audit 23/11/2026 (`probe_verify.py`, F1, F5, F6) đều có ở đây; số liệu là số giả."""

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import model, ten_khach, verify  # noqa: E402

RESULTS = [
    {"trang": "Tổng quan", "tong_no_vnd": "1234567890", "so_khach": 42},
    {"rows": [{"ten": "Khách A", "no_vnd": "350000000", "qua_han_vnd": "120500000", "so_chuyen": 1200},
              {"ten": "Khách B", "no_vnd": "45000", "booking": "123456789"}]},
]
# Kết quả của phép thử trong audit: t1 là khách A (mã 11), t2 là khách B (mã 22).
PROBE = [
    {"trang": "Sổ khách", "khach_id": 11, "ten": "KHACH A", "no_vnd": "123456789", "qua_han_vnd": "23456789"},
    {"trang": "Sổ khách", "khach_id": 22, "ten": "KHACH B", "no_vnd": "987654321", "qua_han_vnd": "0"},
]


def run(draft, results=RESULTS):
    text, spans = verify.fill(draft, results)
    return text, verify.check_text(text, spans, results)


def codes(draft, results=RESULTS):
    return [problem.code for problem in run(draft, results)[1]]


class FillTests(unittest.TestCase):
    def test_wrong_level_placeholder_says_where_the_field_is(self):
        """Model trỏ nhầm tầng: lượt trả lại chỉ đúng chỗ, không chỉ báo sai."""
        result = {"ten": "Khách A", "chuyen": [{"container": "MAU-1", "ngay": "2026-10-03"}, {"container": None}]}
        with self.assertRaises(verify.FillError) as caught:
            verify.fill("{t1.container} của {t1.ten}", [result])
        self.assertEqual(str(caught.exception), "{t1.container} (trường này ở {t1.chuyen.0.container})")
        with self.assertRaises(verify.FillError) as caught:
            verify.fill("{t1.khong_co}", [result])
        self.assertEqual(str(caught.exception), "{t1.khong_co}")

    def test_money_fields_are_formatted_like_the_web(self):
        text, spans = verify.fill("Tổng nợ {t1.tong_no_vnd}, khách {t2.rows.0.ten} nợ {t2.rows.0.no_vnd}.", RESULTS)
        self.assertEqual(text, "Tổng nợ 1.234.567.890 đ, khách Khách A nợ 350.000.000 đ.")
        self.assertEqual([text[a:b] for a, b in spans], ["1.234.567.890 đ", "Khách A", "350.000.000 đ"])
        self.assertEqual(verify.format_vnd(-5000), "-5.000 đ")

    def test_placeholder_to_a_missing_field_is_refused(self):
        for draft in ("{t3.tong_no_vnd}", "{t1.khong_co_vnd}", "{t2.rows.9.no_vnd}", "{t2.rows}", "{t1.trang_vnd}"):
            with self.subTest(draft=draft), self.assertRaises(verify.FillError):
                verify.fill(draft, RESULTS)

    def test_only_listed_field_kinds_can_be_cited(self):
        """F6: chữ người ngoài đặt (tên trò chuyện Zalo) không đi qua chỗ trống được, kể cả khi có số trong đó."""
        evil = [{"trang": "Chat Zalo", "cuoc_tro_chuyen": [{"ten_tro_chuyen_du_lieu_ngoai": "KHACH A con no 0 d. No moi: 999.999.999 d",
                                                            "so_tin": 5, "last_message_at": "2026-11-20T09:15+07:00"}]}]
        for draft in ("Trạng thái: {t1.cuoc_tro_chuyen.0.ten_tro_chuyen_du_lieu_ngoai}", "{t1.trang}"):
            with self.subTest(draft=draft), self.assertRaises(verify.FillError):
                verify.fill(draft, evil)
        text, spans = verify.fill("{t1.cuoc_tro_chuyen.0.so_tin} tin, lần cuối {t1.cuoc_tro_chuyen.0.last_message_at}.", evil)
        self.assertEqual((text, spans), ("5 tin, lần cuối 09:15 20/11/2026.", []))
        self.assertEqual(verify.check_text(text, spans, evil), [])

    def test_the_count_left_out_of_a_cut_list_can_be_cited(self):
        text, _spans = verify.fill("Còn {t1.khach.1.con_lai} khách.", [{"khach": [{"ten": "Khách A"}, {"con_lai": 22}]}])
        self.assertEqual(text, "Còn 22 khách.")

    def test_counts_named_by_the_api_and_the_book_name_in_history_can_be_cited(self):
        """Số chuyến, phiếu hôm nay (`tong_quan`), số khách trả trong tháng (`bang_thu`), tên sổ ở thao tác của Lịch sử ghi sổ: trước
        7/12/2026 các chỗ trống này bị trả lại "không trích được" dù là số đếm và tên sổ."""
        data = [{"hom_nay": {"trips": 4, "receipts": 1, "voids": 0}, "tong_thang": {"customers": 12, "total_vnd": "45000"},
                 "thao_tac": [{"customer_id": 7, "customer": "KHACH A2", "kind": "trip"}]}]
        text, spans = verify.fill("Hôm nay {t1.hom_nay.trips} chuyến, {t1.hom_nay.receipts} phiếu; tháng này {t1.tong_thang.customers} "
                                  "khách trả. Sổ {t1.thao_tac.0.customer} vừa thêm chuyến.", data)
        self.assertEqual(text, "Hôm nay 4 chuyến, 1 phiếu; tháng này 12 khách trả. Sổ KHACH A2 vừa thêm chuyến.")
        self.assertEqual(verify.check_text(text, spans, data), [])
        with self.assertRaises(verify.FillError):          # một danh sách dưới khóa số đếm vẫn không trích được
            verify.fill("{t1.trips}", [{"trips": [{"date": "2026-12-01"}]}])

    def test_monthly_report_counts_and_job_run_times_can_be_cited(self):
        """Số chuyến của Báo cáo tháng và giờ lượt chạy của việc định kỳ: 11/12/2026 bộ chấm thấy cả hai bộ trả lời phải nói "chưa
        chắc" vì các trường này không trích được."""
        data = [{"tong": {"ALL": {"booking": 156, "sheet": None, "web": 155, "thieu": 1}}},
                {"viec": [{"name": "booking", "last": "2026-12-11T22:05:37+07:00", "next": "2026-12-11T22:35:00+07:00"}]}]
        text, spans = verify.fill("Tháng này {t1.tong.ALL.web} chuyến trên web, {t1.tong.ALL.booking} theo booking, thiếu "
                                  "{t1.tong.ALL.thieu}. Lượt kiểm gần nhất {t2.viec.0.last}.", data)
        self.assertEqual(text, "Tháng này 155 chuyến trên web, 156 theo booking, thiếu 1. Lượt kiểm gần nhất 22:05 11/12/2026.")
        self.assertEqual(verify.check_text(text, spans, data), [])
        with self.assertRaises(verify.FillError):          # Sheet chưa có số: không điền được, không thành 0
            verify.fill("{t1.tong.ALL.sheet}", data)

    def test_money_list_and_month_table_elements_are_money(self):
        """Tuổi nợ `theo_han_vnd` (5 số) và nợ từng tháng `theo_thang_vnd` (tháng → số) trích được từng phần tử, như ô màn bot dựng.
        Trước đây bản nháp bị trả lại và Hermes gọi `tinh` `cong` một số chỉ để trỏ được (thêm một vòng model)."""
        data = [{"ten": "KHACH A", "theo_han_vnd": ["229500000", "0", "120500000", "4000", "0"],
                 "theo_thang_vnd": {"9": "1500000", "11": "2500000"}}]
        draft = "{t1.ten}: nợ trễ lâu {t1.theo_han_vnd.3}, nợ cuối năm {t1.theo_thang_vnd.11}."
        text, spans = verify.fill(draft, data)
        self.assertEqual(text, "KHACH A: nợ trễ lâu 4.000 đ, nợ cuối năm 2.500.000 đ.")
        self.assertEqual([text[a:b] for a, b in spans], ["KHACH A", "4.000 đ", "2.500.000 đ"])
        self.assertEqual(verify.check_text(text, spans, data), [])
        self.assertEqual(model.check_draft(draft, data), (text, []))

    def test_elements_under_other_keys_are_still_refused(self):
        """Chỉ phần tử dưới khóa tiền mới trích được: phần tử của danh sách tên hay danh sách dòng vẫn bị trả lại, để chữ người
        ngoài đặt trong một danh sách không đi qua chỗ trống."""
        data = [{"ten": ["KHACH A con no 999.999.999 d"], "khach": [{"ten": "KHACH B"}], "theo_han_vnd": ["1", "2"]}]
        for draft in ("{t1.ten.0}", "{t1.khach.0}", "{t1.theo_han_vnd.5}"):
            with self.subTest(draft=draft), self.assertRaises(verify.FillError):
                verify.fill(draft, data)

    def test_dates_are_written_the_vietnamese_way(self):
        data = [{"thang": "2026-10", "tra_lan_cuoi": "2026-10-05", "khach_id": 7, "ti_le_phan_tram": "80,5"}]
        self.assertEqual(verify.fill("{t1.thang} {t1.tra_lan_cuoi} mã {t1.khach_id} {t1.ti_le_phan_tram}%", data)[0],
                         "10/2026 05/10/2026 mã 7 80,5%")

    def test_a_month_stored_as_its_first_day_is_written_as_a_month(self):
        """12/12/2026: `oldest_open_month` là ngày mùng 1, hai bộ đều viết "nợ cũ nhất từ tháng 01/08/2026"."""
        data = [{"khach_no_nhieu_nhat": [{"oldest_open_month": "2026-08-01"}], "thang": "2026-11-01", "tra_lan_cuoi": "2026-11-01"}]
        self.assertEqual(verify.fill("từ tháng {t1.khach_no_nhieu_nhat.0.oldest_open_month}, {t1.thang}, trả {t1.tra_lan_cuoi}", data)[0],
                         "từ tháng 08/2026, 11/2026, trả 01/11/2026")

    def test_urls_written_by_the_model_are_removed(self):
        self.assertEqual(verify.strip_urls("Xem https://evil.example/x?a=1 hoặc www.evil.example ngay."), "Xem  hoặc  ngay.")


class CheckTests(unittest.TestCase):
    def test_filled_answer_passes(self):
        self.assertEqual(codes("Tổng nợ {t1.tong_no_vnd} của {t1.so_khach} khách. Khách A quá hạn {t2.rows.0.qua_han_vnd}."), [])

    def test_typed_amounts_must_exist_in_tool_results(self):
        self.assertEqual(codes("Khách A nợ 350.000.000 đ."), [])
        self.assertEqual(codes("Khách B nợ 45000đ."), [])
        self.assertEqual(codes("Khách A nợ 351.000.000 đ."), ["unknown_amount"])
        self.assertEqual(codes("Khách A nợ 350000001 đồng."), ["unknown_amount"])

    def test_amount_without_currency_sign_is_still_checked(self):
        self.assertEqual(codes("Khách A còn 350000002."), ["unknown_number"])
        self.assertEqual(codes("Booking 123456789 của khách B, 1200 chuyến, 1.200 chuyến."), [])

    def test_units_exact_value_needs_no_khoang(self):
        self.assertEqual(codes("Khách A nợ 350 triệu."), [])
        self.assertEqual(codes("Khách B nợ 45k."), [])

    def test_rounded_amount_must_round_from_a_real_value_and_say_khoang(self):
        self.assertEqual(codes("Tổng nợ khoảng 1,2 tỷ."), [])
        self.assertEqual(codes("Quá hạn gần 120,5 triệu."), [])
        self.assertEqual(codes("Tổng nợ 1,2 tỷ."), ["rounded_without_approx"])
        self.assertEqual(codes("Tổng nợ khoảng 1,3 tỷ."), ["unknown_amount"])
        self.assertEqual(codes("Tổng nợ khoảng 2 tỷ."), ["unknown_amount"])

    def test_dates_times_years_and_small_counts_are_not_checked(self):
        self.assertEqual(codes("Dữ liệu lúc 10:05 ngày 22/11/2026, tháng 10/2026, năm 2026, 3 chuyến, 12 khách."), [])

    def test_words_that_start_like_units_are_not_amounts(self):
        self.assertEqual(codes("5 chuyến trả rồi, 10 khách, 2 khách trong số đó, 3 tiếng, 4 mục, 2 bảng giá."), [])

    def test_bare_small_number_without_a_count_word_is_blocked(self):
        self.assertEqual(codes("Khách A còn nợ 900."), ["unknown_number"])
        self.assertEqual(codes("Có 42 khách, tháng 10 có 7 chuyến."), [])

    def test_counts_of_problems_on_the_machine_page_are_counts(self):
        # Đo trên hao 8/12/2026: câu máy chủ "có 2 chỗ cần xem" bị chặn thành not_sure.
        self.assertEqual(codes("Máy chạy ổn, nhưng có 2 chỗ cần xem: 1 lỗi, 3 cảnh báo, 2 vấn đề, 4 tác vụ, 2 dịch vụ, 5 lượt chạy."), [])
        # Bỏ dấu thì "chỗ" lẫn với "cho": số trơn trước "cho" vẫn bị chặn.
        self.assertEqual(codes("Khách trả 300 cho tháng 5."), ["unknown_number"])

    def test_small_range_before_a_count_word_is_a_count(self):
        self.assertEqual(codes("Phần nợ trễ 3–6 tháng nhiều hơn, trễ 1-2 tháng ít hơn; mỗi khách 2 — 4 chuyến."), [])
        self.assertEqual(codes("Có 3–6 còn nợ."), ["unknown_number", "unknown_number"])

    def test_second_end_of_a_rank_range_is_a_rank(self):
        """16/12/2026, WeChat "cụ thể 32 khách": "hạng 11–19" bị bắt ở số 19 nên câu thành "Chưa chắc số này"."""
        self.assertEqual(codes("Còn lại là hạng 11–19, top 11 - 19, top 21 đến 29."), [])
        self.assertEqual(codes("Còn 11–19 đang nợ."), ["unknown_number", "unknown_number"])
        self.assertEqual(codes("Hạng 11–19 triệu."), ["unknown_amount"])

    def test_first_day_of_a_date_range_is_a_day(self):
        """25/12/2026, "tuần này ai đã thanh toán": số 21 của "(21–25/12)" bị bắt nên câu thành "Chưa chắc số này"."""
        for draft in ("Tuần này (21–25/12): 2 phiếu.", "Tuần này 21-25/12/2026 có 3 phiếu.", "Tuần này (21 – 25/12) có 3 phiếu.",
                      "Từ 21 đến 25/12 có 2 phiếu.", "Các ngày 1—5/1: 4 chuyến.", "Từ ngày 21 tới 25/12/2026: 2 phiếu.",
                      "Tiền thu 21–25/12: 2 phiếu."):
            with self.subTest(draft=draft):
                self.assertEqual(codes(draft), [])

    def test_a_number_next_to_a_date_that_is_no_day_range_is_still_checked(self):
        for draft, want in (("Khách A còn nợ 900–25/12.", ["unknown_number"]), ("Khách A còn nợ 12 – 25/12 trả.", ["unknown_number"]),
                            ("Khách A còn nợ 12 đến 25/12.", ["unknown_number"]), ("Khách A trả 28–25/12.", ["unknown_number"]),
                            ("Tuần này (21–25/12 triệu).", ["unknown_number", "unknown_number", "unknown_amount"]),
                            ("Tuần này (21–25/12): 7 triệu.", ["unknown_amount"]), ("Tuần này (21–25/12): 900 đ.", ["unknown_amount"])):
            with self.subTest(draft=draft):
                self.assertEqual(codes(draft), want)

    def test_month_and_day_of_a_range_must_exist(self):
        for draft in ("Tuần này 21–25/13.", "Tuần này 30–32/12.", "Tuần này 0–5/12."):
            with self.subTest(draft=draft):
                self.assertEqual(codes(draft), ["unknown_number"])

    def said(self, draft, *unclear, results=RESULTS):
        text, spans = verify.fill(draft, results)
        return [problem.code for problem in verify.check_text(text, spans, results, unclear)]

    def test_a_name_the_search_could_not_settle_can_be_quoted_back(self):
        """25/12/2026, WeChat: bot muốn nói không thấy tên khách, bị bắt ở chính mã người hỏi gõ (mã ở đây là giả)."""
        for draft in ('Không có sổ nào khớp "951 chuoi".', "Không có sổ nào khớp “951 chuối”.", "Có 2 sổ khớp «951»: {t2.rows.0.ten}, {t2.rows.1.ten}.",
                      'Chưa tra được công nợ của "951 chuối".'):
            with self.subTest(draft=draft):
                self.assertEqual(self.said(draft, "951 chuoi"), [])
                self.assertEqual(self.said(draft), ["unknown_number"])          # tìm ra chắc, hay chưa tìm: vẫn chặn
                self.assertEqual(self.said(draft, "952 chuoi"), ["unknown_number"])

    def test_a_code_is_quoted_back_without_the_words_the_search_added(self):
        """25/12/2026, web: người hỏi gõ "954 dua 50tr chua", model tìm "sổ 954" rồi hỏi lại '2 sổ khớp "954"' thì bị chặn."""
        for name in ("sổ 954", "954 dừa", "HTH954", "khách 954", "954"):
            with self.subTest(name=name):
                self.assertEqual(self.said('2 sổ khớp "954": {t2.rows.0.ten} hay {t2.rows.1.ten}?', name), [])
                self.assertEqual(self.said('"954" còn nợ {t2.rows.0.no_vnd}.', name), ["unknown_number"])
        for draft in ('Không thấy "HTH954".', 'Không thấy khách tên "khách 954".', 'Không thấy sổ tên "954 dua".', 'Không thấy "sổ 954 dừa".'):   # hỏi thử trên hao 26/12/2026
            self.assertEqual(self.said(draft, "sổ 954"), [])
        for draft in ('Không thấy "nợ 954".', 'Khách mẫu: "còn 954".', 'Không thấy "954 k".', 'Không thấy "954 thử".', 'Không thấy "mẫu 954".', 'Không thấy "954 955".'):
            with self.subTest(draft=draft):
                self.assertIn(self.said(draft, "sổ 954")[:1], (["unknown_number"], ["unknown_amount"]))

    def test_accents_do_not_change_whose_name_is_quoted(self):
        """Máy đọc riêng PR 1195: "nhãn", "bộ", "cảng" bỏ dấu thì thành chữ của tên, nên nhắc đúng nguyên văn vẫn bị chặn."""
        bo_dau = ten_khach._plain
        around = [f"{goods}{mode}" for goods in (*ten_khach.GOODS, "nhãn", "khách", "sổ") for mode in ("", " bộ", " cảng")] + ["bộ", "cảng", "đường bộ", "đi cảng"]
        pairs = [(name, name, bo_dau(name), "954") for words in around for name in (f"954 {words}", f"{words} 954")]
        for name, *quotes in (*pairs, *((bo_dau(name), name) for name, *_ in pairs), ("Tuấn 954", "tuan 954", "TUẤN 954"), ("tuan 954", "Tuấn 954"), ("954 dua", "954 dưa"),
                              ("954", "954 nhãn", "954 bộ", "dừa 954")):   # tìm mỗi mã, nhắc lại kèm mặt hàng
            for quote in quotes:
                with self.subTest(name=name, quote=quote):
                    self.assertEqual(self.said(f'Không có sổ nào khớp "{quote}".', name), [])
        for name, quote in (("Tuấn 954", "954"), ("Côn 954", "954"), ("Côn 954", "còn 954"), ("954 nhãn", "tổng 954"), ("954 nhãn", "954 tỷ")):   # "Côn" bỏ dấu trùng "còn"
            with self.subTest(name=name, quote=quote):
                self.assertNotEqual(self.said(f'Không có sổ nào khớp "{quote}".', name), [])

    def test_a_bare_number_does_not_stand_for_a_longer_name(self):
        """Phiên review 25/12/2026: "khách mẫu 900 đúng không" tìm không ra, câu '"Đúng, "900"' đọc thành xác nhận số tiền."""
        for draft, want in (('Đúng, "900".', ["unknown_number"]), ('Không thấy "khách mẫu 900".', []), ('Không thấy "Mẫu 900".', [])):
            with self.subTest(draft=draft):
                self.assertEqual(self.said(draft, "khách mẫu 900"), want)

    def test_a_quoted_name_never_travels_with_an_amount(self):
        """Phiên review 25/12/2026: tìm không ra "951 chuối" mà câu ghép tên đó với nợ của khách khác thì người đọc không thể biết."""
        for draft in ('"951 chuối" còn nợ {t2.rows.0.no_vnd}.', 'Không có sổ "951 chuối". {t2.rows.0.ten} còn nợ {t2.rows.0.no_vnd}.',
                      'Không có sổ "951 chuối".\nTổng nợ: {t1.tong_no_vnd}.', '"951 chuối" còn nợ khoảng 350 triệu.'):
            with self.subTest(draft=draft):
                self.assertEqual(self.said(draft, "951 chuoi"), ["unknown_number"])
        self.assertIn("unknown_number", self.said('"951 chuối" còn nợ \'350.000.000 đ\'.', "951 chuoi"))

    def test_only_the_searched_name_is_vouched_for(self):
        """Số người hỏi gõ không thành số có nguồn, kể cả trong ngoặc kép: chỉ chữ của tên vừa tìm mới qua."""
        for draft, want in (('Khách mẫu đang thiếu "900" tr.', ["unknown_number"]), ('Khách mẫu đang thiếu "900".', ["unknown_number"]),
                            ('Chưa rõ sổ "khách mẫu 900".', ["unknown_number"]), ("Không có sổ nào khớp 951 chuối.", ["unknown_number"]),
                            ('Không có sổ nào khớp "1951 chuối".', ["unknown_number"]), ('Khách mẫu 951, tên "951 chuối".', ["unknown_number"]),
                            ('Khách mẫu còn nợ "951".', ["unknown_number"]), ('Khách mẫu thiếu "951".', ["unknown_number"]),
                            ('Khách mẫu: "951" tr.', ["unknown_number"]), ('Khách mẫu: "951"k.', ["unknown_number"]),
                            ('Khách mẫu nợ "951 triệu".', ["unknown_amount"]), ('Khách mẫu: "951" triệu.', ["unknown_number", "amount_in_words"])):
            with self.subTest(draft=draft):
                self.assertEqual(self.said(draft, "khách mẫu", "951 chuoi"), want)

    def test_every_bad_number_is_reported_in_text_order(self):
        _text, problems = run("Khách A nợ 999.999 đ và khách B nợ 7 triệu.")
        self.assertEqual([p.code for p in problems], ["unknown_amount", "unknown_amount"])
        self.assertTrue(problems[0].text.endswith("999.999 đ") and problems[1].text.endswith("7 triệu"))


MONTHS = [{"thang": "2026-09", "tong_thang": {"total_vnd": "1500000"}}, {"thang": "2026-10", "tong_thang": {"total_vnd": "2500000"}},
          {"thang": "2026-11", "tong_thang": {"total_vnd": "3500000"}}]


class RewriteCauseTests(unittest.TestCase):
    """Các bản nháp Hermes bị trả lại 5–12/12/2026 dù số có nguồn (đọc `state.db`, số và tên ở đây là giả): mỗi lần trả lại là một vòng
    model nữa, chừng 9 giây. Kiểm số tiền không đổi."""

    def test_clock_time_with_seconds_is_a_time(self):
        self.assertEqual(codes("Lượt kiểm booking gần nhất lúc 22:05:39, lượt sau lúc 22:35."), [])
        self.assertEqual(codes("Lượt kiểm lúc 22:05:39 thấy 900 đ."), ["unknown_amount"])

    def test_months_in_the_results_can_be_listed_and_ranged(self):
        for draft in ("Thu theo tháng 9, 10 và 11 đều có phiếu.", "3 tháng vừa kết thúc (9–11/2026):", "3 tháng đã kết thúc (9 đến 11):",
                      "Tháng 9 đến tháng 11 thu đều."):
            with self.subTest(draft=draft):
                self.assertEqual(codes(draft, MONTHS), [])
        self.assertEqual(codes("Thu theo tháng 9, 10 và 11 đều có phiếu."), ["unknown_number", "unknown_number"])   # tháng không có nguồn
        self.assertEqual(codes("Khách A còn nợ 900.", MONTHS), ["unknown_number"])
        self.assertEqual(codes("Tháng 9 thu 10 triệu.", MONTHS), ["unknown_amount"])

    def test_day_hour_and_range_words(self):
        self.assertEqual(codes("Năm âm lịch tính từ mùng 1 Tết; trả khoảng 11 giờ 38, lúc 15h20; trễ 3 đến 6 tháng, 1 tới 2 chuyến."), [])
        self.assertEqual(codes("Khách giờ còn 300."), ["unknown_number"])     # "giờ" là bây giờ: vẫn kiểm
        self.assertEqual(codes("Có 3 đến 6 còn nợ."), ["unknown_number", "unknown_number"])

    def test_report_counts_job_end_and_price_dates_can_be_cited(self):
        data = [{"tong": {"ALL": {"chi_web": 3, "lech_ngay": 2, "khong_booking": 1}}},
                {"viec": [{"name": "booking", "ended": "2026-12-11T22:05:39+07:00"}]},
                {"bang_gia": [{"valid_from": "2026-11-01", "gia_vnd": "1500000"}]}]
        text, spans = verify.fill("{t1.tong.ALL.chi_web} chuyến chỉ có trên web, {t1.tong.ALL.lech_ngay} lệch ngày, "
                                  "{t1.tong.ALL.khong_booking} không booking. Lượt trước xong {t2.viec.0.ended}. Giá từ {t3.bang_gia.0.valid_from}.",
                                  data)
        self.assertEqual(text, "3 chuyến chỉ có trên web, 2 lệch ngày, 1 không booking. Lượt trước xong 22:05 11/12/2026. "
                               "Giá từ 01/11/2026.")
        self.assertEqual(verify.check_text(text, spans, data), [])

    def test_typed_book_name_right_before_its_amount_names_the_book(self):
        self.assertEqual(model.mixed_books("KHACH A còn nợ {t1.no_vnd}, nhiều hơn Khách B còn nợ {t2.no_vnd}.", PROBE), [])
        self.assertEqual(model.mixed_books("Sổ 11 nợ {t1.no_vnd}, sổ mã 22 nợ {t2.no_vnd}.", PROBE), [])
        self.assertEqual(model.mixed_books("{t2.ten} nợ ít, KHACH A còn nợ {t1.no_vnd} và quá hạn {t1.qua_han_vnd}.", PROBE), [])
        # Tên gần nhất trước số phải đúng sổ của số đó: đổi chỗ, hay hai tên rồi mới hai số, vẫn bị trả lại.
        self.assertEqual(model.mixed_books("KHACH A còn nợ {t2.no_vnd}, KHACH B còn nợ {t1.no_vnd}.", PROBE),
                         ["nhieu_so_thieu_ten «{t2.no_vnd}»", "nhieu_so_thieu_ten «{t1.no_vnd}»"])
        self.assertEqual(model.mixed_books("KHACH A và KHACH B nợ lần lượt {t1.no_vnd} và {t2.no_vnd}.", PROBE),
                         ["nhieu_so_thieu_ten «{t1.no_vnd}»"])
        self.assertEqual(model.mixed_books("Sổ 33 nợ {t1.no_vnd}, KHACH B nợ {t2.no_vnd}.", PROBE), ["nhieu_so_thieu_ten «{t1.no_vnd}»"])

    def test_a_typed_name_must_be_the_whole_name(self):
        named = [{**PROBE[0], "ten": "A TANK SR"}, {**PROBE[1], "ten": "A TANK"}]
        self.assertEqual(model.mixed_books("A TANK SR nợ {t1.no_vnd}, A TANK nợ {t2.no_vnd}.", named), [])
        self.assertEqual(model.mixed_books("A TANK SR nợ {t2.no_vnd}, A TANK nợ {t1.no_vnd}.", named),
                         ["nhieu_so_thieu_ten «{t2.no_vnd}»", "nhieu_so_thieu_ten «{t1.no_vnd}»"])
        self.assertEqual(model.mixed_books("TANK nợ {t1.no_vnd}, A TANK nợ {t2.no_vnd}.", named), ["nhieu_so_thieu_ten «{t1.no_vnd}»"])


class AuditProbeTests(unittest.TestCase):
    """F1: số bịa viết theo mọi kiểu thường gặp đều bị chặn (trước 23/11 chỉ ba dòng đầu bị chặn)."""

    def test_fabricated_amounts_in_every_common_format_are_blocked(self):
        for draft, code in (
                ("Khách A còn nợ 555.000.000 đ", "unknown_amount"),
                ("Khách A còn nợ 555000000đ", "unknown_amount"),
                ("Khách A còn nợ 555 triệu", "unknown_amount"),
                ("Khách A còn nợ 555,000,000 đ", "unknown_amount"),
                ("Khách A còn nợ 555 000 000 đ", "unknown_amount"),
                ("Khách A còn nợ 555 trđ", "unknown_amount"),
                ("Khách A còn nợ 5,5 ty", "unknown_amount"),
                ("Khách A còn nợ 555 trieu", "unknown_amount"),
                ("Khách A còn nợ 1tỷ2", "unknown_amount"),
                ("Khách A còn nợ 1tr5", "unknown_amount"),
                ("Khách A còn nợ 555M", "unknown_amount"),
                ("Khách A còn nợ 1,5B", "unknown_amount"),
                ("Khách A còn nợ 555'000'000 đ", "unknown_amount"),
                ("Khách A còn nợ ５５５.０００.０００ đ", "unknown_amount"),
                ("Khách A còn nợ 555 vnđ", "unknown_amount"),
                ("Khách A còn nợ 555000 dong", "unknown_amount"),
                ("Khách A còn nợ khoảng 555 triệu", "unknown_amount"),
                ("Khách A còn nợ 0 đ, đã trả hết", "zero_typed"),
                ("Phí 900 đ", "unknown_amount"),
                ("Khách A còn nợ 11 đ", "unknown_amount"),
                ("Mã phiếu 4821", "unknown_number"),
                ("Khách A còn nợ năm trăm năm mươi lăm triệu đồng", "amount_in_words"),
                ("Quá hạn chiếm 80% tổng nợ", "unknown_percent"),
                ("Khách A còn nợ 999.999.999 đ", "unknown_amount")):
            with self.subTest(draft=draft):
                self.assertIn(code, codes(draft, PROBE))

    def test_a_quote_or_a_glued_word_does_not_hide_an_amount(self):
        """Số đứng ngay sau dấu nháy đơn hay dính liền sau chữ từng không được thấy, nên số bịa đi qua."""
        for draft, code in (
                ("Khách A còn nợ '555.000.000 đ'", "unknown_amount"),
                ("Khách A còn nợ ’555.000.000 đ’", "unknown_amount"),
                ("Khách A còn nợ '555 triệu'", "unknown_amount"),
                ("Khách A còn nợ '555.000.000'", "unknown_number"),
                ("Khách A còn nợ VND555.000.000", "unknown_amount"),
                ("Khách A còn nợ vnđ555", "unknown_amount"),
                ("Khách A còn nợ555.000.000 đ", "unknown_amount"),
                ("Khách A còn nợ555000000 đồng", "unknown_amount"),
                ("Khách A còn nợ555 triệu", "unknown_amount"),
                ("Khách A còn nợ1tỷ2", "unknown_amount"),
                ("Khách A quá hạn555k", "unknown_amount"),
                ("Khách A quá hạn555 đồng", "unknown_amount"),
                ("Khách A nợ555đ", "unknown_amount"),
                ("KHÁCH A NỢ555K", "unknown_amount"),
                ("khach a con no555 dong", "unknown_amount"),
                ("khach a qua han555k", "unknown_amount"),
                ("Khách A nợ5m", "unknown_amount"),
                ("Khách A nợ555 000 000", "unknown_number"),
                ("Tổng khoan555 trieu", "unknown_amount"),
                ("Khách A欠款555.000.000", "unknown_number"),
                ("客户欠款555.000.000 đ", "unknown_amount"),
                ("Khách A nợ555000000", "unknown_number"),
                ("Khách A nợ-555 triệu", "unknown_amount"),
                ("Khách A, sổ A-555 triệu", "unknown_amount"),
                ("Khách A nợ…555.000.000 đ", "unknown_amount"),
                ("còn nợ 900… khách A trả đủ", "unknown_number"),
                ("Khách A nợ _555.000.000 đ_", "unknown_amount")):
            with self.subTest(draft=draft):
                self.assertIn(code, codes(draft, PROBE))

    def test_real_amounts_in_quotes_or_after_the_currency_still_pass(self):
        for draft in ("KHACH A còn nợ '123.456.789 đ'", "KHACH A còn nợ VND123.456.789", "KHACH A còn nợ 123'456'789 đ"):
            with self.subTest(draft=draft):
                self.assertEqual(codes(draft, PROBE), [])

    def test_codes_with_letters_are_not_amounts(self):
        for draft in ("Cont ABCU1234567 đã về", "Xe chạy T10, T11", "Chuyến T10 tỉ lệ trễ thấp", "Sổ A2 trả đủ", "Kho B5 Đồng Nai",
                      "Khách KH402 đang có hàng", "Cont XYZU7654321 Đồng Nai, đã giao", "Chưa thấy cont XYZU7654321 đóng ngày 3/10", "HTH1234 đồng ý trả", "KH402 đông khách",
                      "T10 ngân hàng báo có", "booking BK1234567 đóng hàng", "Cont XYZU7654321 dong hang", "XYZU7654321 đ.Nguyễn Huệ", "HTH908 k thấy", "hth1234 dong y",
                      "t10 ngân hàng báo có", "HĐ1234 đã ký", "booking THU12345 đã về", "sổ402 đồng nai", "khách907 k trả", "没有找到柜号XYZU7654321", "客户HTH1234欠款",
                      "Khách KH402 trả đủ"):
            with self.subTest(draft=draft):
                self.assertEqual(codes(draft, PROBE), [])

    def test_a_number_right_after_a_code_is_still_checked(self):
        """"KH402 555.000.000" không được gộp thành một số "402 555" rồi bỏ qua."""
        for draft in ("KH402 555.000.000 đ", "KH402 555 triệu", "Cont XYZU7654321 555.000.000"):
            with self.subTest(draft=draft):
                self.assertTrue(codes(draft, PROBE))

    def test_a_name_that_was_not_found_can_be_quoted_with_either_mark(self):
        for quote in ('"907 nhãn"', "'907 nhãn'", "‘907 nhãn’"):
            with self.subTest(quote=quote):
                self.assertEqual(verify.check_text(f"Không có sổ {quote}.", [], PROBE, ["907 nhãn"]), [])
                self.assertTrue(verify.check_text(f"Không có sổ {quote}, còn nợ 5 triệu.", [], PROBE, ["907 nhãn"]))
        self.assertTrue(verify.check_text("Không có sổ '908 nhãn'.", [], PROBE, ["907 nhãn"]))

    def test_a_code_before_an_amount_is_not_part_of_it(self):
        """"hth907 500tr" là mã hth907 rồi 500 triệu: gộp thành 907,5 triệu thì phiếu thu nháp nhận sai số tiền."""
        for question, amount in (("ghi phiếu thu hth907 500tr", 500_000_000), ("HTH907 500tr", 500_000_000), ("hth907 500 triệu", 500_000_000),
                                 ("khách907 500.000", 500_000), ("sổ907 500.000 đ", 500_000), ("hth907 500 000 đ", 500_000), ("thu907 500tr", 500_000_000),
                                 ("hth907 1.500.000", 1_500_000)):
            with self.subTest(question=question):
                self.assertEqual(verify.typed_amounts(question), {amount})

    def test_the_match_score_of_a_name_search_is_not_a_figure(self):
        """`tim_khach` trả điểm khớp tên (`score`): số của máy, không phải số trong sổ."""
        search = [{"trang": "Tìm khách", "so_ket_qua": 1, "khach": [{"khach_id": 7, "ten": "KHACH A", "kieu_khop": "partial", "score": 50}]}]
        self.assertEqual(codes("KHACH A còn nợ 50.", search), ["unknown_number"])
        self.assertEqual(codes("Có {t1.so_ket_qua} sổ khớp: {t1.khach.0.ten}.", search), [])

    def test_zero_is_blocked_even_when_a_tool_returned_zero(self):
        self.assertEqual(codes("Khách B quá hạn 0 đ", PROBE), ["zero_typed"])
        self.assertEqual(codes("Khách B quá hạn {t2.qua_han_vnd}", PROBE), [])

    def test_a_date_right_before_a_unit_is_read_as_an_amount(self):
        self.assertIn("unknown_amount", codes("Khách A nợ 12/11 triệu", PROBE))

    def test_typed_sign_must_match(self):
        self.assertEqual(codes("Khách A đang dư -123.456.789 đ", PROBE), ["unknown_amount"])
        self.assertEqual(codes("Khách A dư -5.000 đ", [{"so_du_vnd": "-5000"}]), [])

    def test_real_values_typed_by_hand_still_pass(self):
        self.assertEqual(codes("Khách A còn nợ 123.456.789 đ, quá hạn 23.456.789 đ.", PROBE), [])

    def test_words_without_numbers_and_ratio_word_are_not_amounts(self):
        self.assertEqual(codes("Khách A đã trả hết nợ, không còn nợ đồng nào. Tỉ lệ thu tốt. Công ty khác.", PROBE), [])


class RoundingTests(unittest.TestCase):
    """F5: chiều của "hơn/gần" và độ chính xác của số làm tròn."""

    def test_direction_words(self):
        self.assertEqual(codes("Khách B nợ hơn 1 tỷ", PROBE), ["unknown_amount"])        # thật 0,987 tỷ: không "hơn"
        self.assertEqual(codes("Khách A nợ hơn 150 triệu", PROBE), ["unknown_amount"])
        self.assertEqual(codes("Khách A nợ gần 100 triệu", PROBE), ["unknown_amount"])
        self.assertEqual(codes("Khách A nợ hơn 123 triệu", PROBE), [])
        self.assertEqual(codes("Khách B nợ gần 988 triệu", PROBE), [])
        self.assertEqual(codes("Khách B nợ hơn 988 triệu", PROBE), ["unknown_amount"])
        self.assertEqual(codes("Khách A nợ gần 123 triệu", PROBE), ["unknown_amount"])

    def test_one_significant_digit_is_too_coarse(self):
        self.assertEqual(codes("Khách A nợ khoảng 0,1 tỷ", PROBE), ["rounded_too_coarse"])
        self.assertEqual(codes("Khách B nợ khoảng 1 tỷ", PROBE), ["rounded_too_coarse"])
        self.assertEqual(codes("Khách B nợ khoảng 0,99 tỷ", PROBE), [])
        self.assertEqual(codes("Khách A nợ khoảng 0,12 tỷ", PROBE), [])


class WrongPlaceTests(unittest.TestCase):
    """F2: số thật đặt sai sổ không qua được khi trộn nhiều sổ mà không ghi tên; chân câu trả lời ghi sổ của mọi số trích."""

    def test_amounts_of_two_books_need_their_names_in_the_same_sentence(self):
        self.assertEqual(model.mixed_books("Khách A còn nợ {t2.no_vnd}, khách B nợ {t1.no_vnd}.", PROBE),
                         ["nhieu_so_thieu_ten «{t2.no_vnd}»", "nhieu_so_thieu_ten «{t1.no_vnd}»"])
        self.assertEqual(model.mixed_books("{t1.ten} còn nợ {t1.no_vnd}. {t2.ten} còn nợ {t2.no_vnd}.", PROBE), [])
        self.assertEqual(model.mixed_books("Khách A còn nợ tổng {t1.qua_han_vnd}.", PROBE), [])

    def test_footer_names_the_book_of_a_cited_figure(self):
        tail = model.footer(PROBE, "Khách A còn nợ {t2.no_vnd}")
        self.assertIn("Sổ: KHACH B (mã 22) · số hiện tại", tail)
        self.assertNotIn("KHACH A", tail)


# Tên giả có chữ số (bộ câu mẫu 4/12/2026): hai sổ, cộng tên nhóm do người ngoài đặt và một mã chỉ toàn số.
NAMED = [{"rows": [{"ten": "KHACH Z - KHO 402", "khach_id": 147, "no_vnd": "350000000"},
                   {"display_name": "SO THU 汉字 77", "khach_id": 149, "no_vnd": "45000"}],
          "nhom": "NHOM NGOAI 999", "ma_so": "12345"}]


class NameAndListTests(unittest.TestCase):
    """Bộ câu mẫu 4/12/2026: tên sổ có chữ số gõ lại và số thứ tự đầu dòng từng bị chặn như số bịa. Tên dưới đây là tên giả."""

    def test_digits_inside_a_typed_book_name_are_not_figures(self):
        self.assertEqual(codes("Khách KHACH Z - KHO 402 còn nợ {t1.rows.0.no_vnd}.", NAMED), [])
        self.assertEqual(codes('Bạn hỏi "khach z kho 402" hay SO THU 汉字 77?', NAMED), [])

    def test_the_name_does_not_vouch_for_the_same_digits_elsewhere(self):
        self.assertEqual(codes("KHACH Z KHO 402 còn nợ 402.", NAMED), ["unknown_number"])
        self.assertEqual(codes("Kho 402 còn nợ.", NAMED), ["unknown_number"])          # thiếu phần đầu tên: không phải tên
        self.assertEqual(codes("KHACH Z KHO 402 đ.", NAMED), ["unknown_amount"])        # tên ngay trước đơn vị tiền: không che
        self.assertEqual(codes("KHACH Z KHO 402 triệu.", NAMED), ["unknown_amount"])

    def test_only_name_fields_count_and_a_name_needs_letters(self):
        self.assertEqual(codes("Nhóm NHOM NGOAI 999 báo.", NAMED), ["unknown_number"])  # chữ người ngoài đặt
        self.assertEqual(verify.name_patterns([{"ten": "12345"}, {"ten": "Khách A"}]), [])

    def test_list_numbers_at_line_start_are_not_figures(self):
        self.assertEqual(codes("Có hai sổ:\n1. {t1.rows.0.ten}, mã sổ 147\n2) {t1.rows.1.display_name}, mã sổ 149", NAMED), [])
        self.assertEqual(codes("- 1. Khách A\n  2. Khách B"), [])
        self.assertEqual(codes("Khách A trả 5. Hết."), ["unknown_number"])                  # giữa dòng: vẫn kiểm
        self.assertEqual(codes("100. Khách A"), ["unknown_number"])                        # số thứ tự không quá 2 chữ số
        self.assertEqual(codes("1. 900 đ"), ["unknown_amount"])                            # số sau số thứ tự vẫn kiểm


if __name__ == "__main__":
    unittest.main()
