"""Danh sách do máy in (ZALO-BOT-01 "Máy in danh sách"): dòng `[[ke tN.<danh sách>]]`, lọc, đếm, cộng, phần còn lại. Dữ liệu giả, model giả."""

import datetime as dt
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import budget, config, ke_ds, model, tools, verify  # noqa: E402

NOW = dt.datetime(2026, 12, 16, 9, 0, tzinfo=tools.VN).timestamp()
USER = config.User("1111", "chu@example.com", "admin")
TRIPS = [{"event_date": "2026-11-03", "container": "ABCU0000001", "destination": "Hải Phòng", "unit_price_vnd": "5000000", "amount_vnd": "5000000"},
         {"event_date": "2026-11-12", "container": "ABCU0000002", "destination": "Lạng Sơn", "unit_price_vnd": None, "amount_vnd": None},
         {"event_date": "2026-11-20", "container": "ABCU0000003", "destination": "HẢI PHÒNG", "unit_price_vnd": "7000000", "amount_vnd": "7000000"}]
BOOK = {"trang": "Sổ khách", "link": "/so", "du_lieu_luc": "2026-12-16T09:00+07:00", "khach_id": 7, "ten": "Khách A", "thang": "2026-11", "chuyen": TRIPS}


def debtors(count):
    """Khách giả nợ giảm dần: khách n nợ (count - n + 1) đồng x 1.000."""
    return [{"customer_id": n, "name": f"Khách {n:03d}", "outstanding_vnd": str((count - n + 1) * 1000), "overdue_vnd": "0", "long_overdue_vnd": "0",
             "pay_days": None, "months": []} for n in range(1, count + 1)]


def report(*loads):
    """Báo cáo tháng giả: mỗi khách một số cont trong ngày 15/12."""
    return {"customers": [{"book_id": n, "name": f"Khách {n:03d}", "rows": [{"cont": f"ABCU{n:03d}{k:04d}", "web": {"date": "2026-12-15", "status": "confirmed"}}
                                                                             for k in range(load)]} for n, load in enumerate(loads, 1)]}


class Api:
    def __init__(self, debt=(), month=None):
        self.debt, self.month, self.calls = list(debt), month or report(), 0

    def get(self, route, params=None, **_kwargs):
        self.calls += 1
        return {"/api/v7/dashboard/debt": {"customers": self.debt, "as_of": "2026-12-16"}, "/api/v7/report/month": self.month}.get(route.path, {})


class PrintedListTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()

    def said(self, draft, *looks, api=None, question=""):
        """Bản nháp → (chữ cuối, lỗi). `looks`: (công cụ, tham số) chạy thật trên API giả, hay một kết quả có sẵn."""
        self.ctx = tools.Context(api or Api(), USER, now=NOW)
        results, recipe = [], []
        for look in looks:
            name, args = look if isinstance(look, tuple) else ("so_khach_thang", {"khach_id": look["khach_id"]})
            result, error = tools.run(self.ctx, name, args) if isinstance(look, tuple) else (look, False)
            self.assertFalse(error, result)
            results.append(result)
            recipe.append((name, args))
        self.calls = self.ctx.api.calls
        draft, listed, missed = ke_ds.expand(self.ctx, draft, results, recipe, question=question, text_only=True)
        text, problems = model.check_draft(draft, listed)
        self.draft, self.listed = draft, listed
        return text, missed + problems

    def test_every_row_is_printed_even_those_the_model_never_saw(self):
        api = Api(month=report(*range(12, 0, -1)))
        text, problems = self.said("Tháng 12/2026: {t1.so_khach} khách, {t1.tong_so_cont} cont:\n[[ke t1.khach]] {ten} – {so_cont} cont",
                                   ("so_cont_khach", {"thang": "2026-12", "toi_da": 3}), api=api)
        self.assertEqual(problems, [])
        self.assertEqual(text.splitlines(), ["Tháng 12/2026: 12 khách, 78 cont:", *(f"Khách {n:03d} – {13 - n} cont" for n in range(1, 13))])
        self.assertEqual(api.calls, self.calls, "lấy từ dữ liệu đã đọc cho câu này, không đọc API lần nữa")

    def test_long_list_shows_ten_unless_all_or_a_count_is_asked(self):
        look = ("danh_sach_khach", {"toi_da": 5})
        for mark, rows, last in (("[[ke t1.khach]]", 10, "Còn 55 khách nữa."), ("[[ke t1.khach | hết]]", 65, None), ("[[ke t1.khach | 5]]", 5, None)):
            text, problems = self.said(f"{{t1.so_khach_khop}} khách nợ:\n{mark} {{stt}}. {{ten}}: {{no_vnd}}", look, api=Api(debtors(65)))
            self.assertEqual(problems, [], mark)
            lines = text.splitlines()
            self.assertEqual(lines[:2], ["65 khách nợ:", "1. Khách 001: 65.000 đ"])
            self.assertEqual(len([line for line in lines if ": " in line]), rows, mark)
            self.assertEqual(lines[-1] if last else None, last)

    def test_cut_list_of_trips_is_read_again_in_full(self):
        rows = tools.compact([{"event_date": f"2026-11-{n % 28 + 1:02d}", "container": f"ABCU{n:07d}"} for n in range(45)], "so_khach_thang")
        self.assertEqual((len(rows), rows[-1]), (31, {"con_lai": 15}))
        text, problems = self.said("Các chuyến:\n[[ke t1.chuyen | het]] {container}", {**BOOK, "chuyen": rows})   # đọc lại không được: không nói là đủ
        self.assertEqual(problems, [])
        self.assertEqual((len(text.splitlines()), text.splitlines()[-1]), (32, "Còn 15 chuyến nữa."))

    def test_filter_counts_and_sums_are_done_by_the_machine(self):
        api = Api(month=report(5, 4, 3, 2, 1))
        text, problems = self.said("{so_dong} khách đi từ 3 cont, {tong.so_cont} cont:\n[[ke t1.khach | so_cont>=3]] {ten}: {so_cont} cont",
                                   ("so_cont_khach", {"ngay": "2026-12-15"}), api=api)
        self.assertEqual((text, problems), ("3 khách đi từ 3 cont, 12 cont:\nKhách 001: 5 cont\nKhách 002: 4 cont\nKhách 003: 3 cont", []))

    def test_counting_only_prints_no_rows(self):
        draft = "{t1.ten} đi Hải Phòng {so_dong} chuyến, {tong.amount_vnd}.\n[[ke t1.chuyen | destination~hải phòng | 0]]"
        self.assertEqual(self.said(draft, BOOK), ("Khách A đi Hải Phòng 2 chuyến, 12.000.000 đ.", []))

    def test_the_limit_in_the_filter_may_be_said_but_not_another_amount(self):
        look, api = ("danh_sach_khach", {"toi_da": 2}), Api(debtors(600))
        draft = "{so_dong} khách nợ từ 590.000 đ:\n[[ke t1.khach | no_vnd>=590000 | 1]] {ten}: {no_vnd}"
        self.assertEqual(self.said(draft, look, api=api), ("11 khách nợ từ 590.000 đ:\nKhách 001: 600.000 đ", []))
        _text, problems = self.said(draft.replace("từ 590.000", "từ 700.000"), look, api=Api(debtors(600)))
        self.assertTrue(problems and problems[0].startswith("unknown_amount"), problems)

    def test_filter_on_words_dates_and_blanks(self):
        for rule, conts in (("destination=hải phòng", "13"), ("destination~lang", "2"), ("event_date>=2026-11-12", "23"), ("unit_price_vnd=trống", "2"),
                            ("unit_price_vnd>5.000.000", "3"), ("destination!=Hải Phòng", "2"), ("event_date>=2026-11-04 | destination=Hải Phòng", "3"),
                            ("destination=Cát Lái", "")):
            text, problems = self.said(f"[[ke t1.chuyen | {rule}]] {{container}}", BOOK)
            self.assertEqual((text, problems), ("\n".join(f"ABCU000000{n}" for n in conts) or "Không có.", []), rule)

    def test_blank_cells_and_sums_say_what_is_missing(self):
        text, problems = self.said("Tiền chuyến: {tong.amount_vnd}\n[[ke t1.chuyen]] {event_date} {container} – {amount_vnd}", BOOK)
        self.assertEqual(problems, [])
        self.assertEqual(text.splitlines(), ["Tiền chuyến: 12.000.000 đ (chưa kể 1 dòng chưa có số)", "03/11/2026 ABCU0000001 – 5.000.000 đ",
                                             "12/11/2026 ABCU0000002 – chưa có", "20/11/2026 ABCU0000003 – 7.000.000 đ"])

    def test_the_book_name_can_go_in_every_row(self):
        other = {**BOOK, "khach_id": 9, "ten": "Khách B", "chuyen": TRIPS[:1]}
        draft = "[[ke t1.chuyen | 1]] {ten}: {amount_vnd}\n[[ke t2.chuyen]] {ten}: {amount_vnd}"
        self.assertEqual(self.said(draft, BOOK, other), ("Khách A: 5.000.000 đ\nKhách B: 5.000.000 đ", []))
        _text, problems = self.said(draft.replace("{ten}: ", ""), BOOK, other)
        self.assertTrue(problems and all(problem.startswith("nhieu_so_thieu_ten") for problem in problems), problems)

    def test_ways_the_model_slips_are_read_the_same(self):
        want = "ABCU0000001\nABCU0000002\nABCU0000003"
        for draft in ("[[ke t1.chuyen]] {t1.chuyen.0.container}", "[[ke t1.chuyen]] {t1.chuyen.container}", "- [[kể t1.chuyen | {container}]]",
                      "[[ke t1.chuyen]]\n{container}", "[[ke t1.chuyen]] {container}\nCòn {t1.so_khach_con_lai} khách nữa.",
                      "[[ke t1.chuyen]] {container}\nCòn lại 9 chuyến."):
            text, problems = self.said(draft, BOOK)
            self.assertEqual((text.replace("- ", ""), problems), (want, []), draft)
        self.assertEqual(self.said("[[ke t1.chuyen | 2]] 1. {container}", BOOK)[0], "1. ABCU0000001\n2. ABCU0000002")

    def test_a_mark_in_the_middle_of_a_line_still_works(self):
        # 16/12/2026: hai bản nháp viết dấu giữa câu bị bỏ, câu thành "Chưa chắc số này".
        for draft, want in (("Các cont: [[ke t1.chuyen | 2]]\n{stt}. {container}", "Các cont:\n1. ABCU0000001\n2. ABCU0000002"),
                            ("Có [[ke t1.chuyen | unit_price_vnd=trống | 0]] {so_dong} cont chưa có giá.", "Có 1 cont chưa có giá."),
                            ("Số cont chưa có giá:\n[[ke t1.chuyen | unit_price_vnd=trống | 0]] {so_dong} cont", "Số cont chưa có giá:\n1 cont")):
            self.assertEqual(self.said(draft, BOOK), (want, []), draft)

    def test_asking_for_all_prints_all_even_if_the_model_forgets(self):
        look = ("danh_sach_khach", {"toi_da": 5})
        for question, mark, rows in (("kể hết khách nợ", "[[ke t1.khach]]", 65), ("cụ thể 65 khách", "[[ke t1.khach]]", 65), ("khách nào nợ", "[[ke t1.khach]]", 11),
                                     ("5 khách nợ nhiều nhất, ghi đầy đủ", "[[ke t1.khach | 5]]", 5), ("tháng này đã trả hết chưa", "[[ke t1.khach]]", 11)):
            text, problems = self.said(f"{mark} {{ten}}: {{no_vnd}}", look, api=Api(debtors(65)), question=question)
            self.assertEqual((len(text.splitlines()), problems), (rows, []), question)

    def test_counts_typed_by_hand_must_be_in_the_book(self):
        # 16/12/2026: model thấy 15 dòng đầu, viết "Có 15 chuyến" trên danh sách 42 dòng máy in.
        book = {**BOOK, "so_chuyen": 21}
        for said, question, good in (("Có 15 chuyến", "", False), ("Có {so_dong} chuyến", "", True), ("Có 21 chuyến", "", True), ("Có 15 chuyến", "kể 15 chuyến", True),
                                     ("Ngoài ra 2 chuyến", "", True), ("Xem trang 15 của web", "", True), ("{t1.so_chuyen} chuyến, 15 khách", "", False)):
            _text, problems = self.said(f"{said}.\n[[ke t1.chuyen]] {{container}}", book, question=question)
            self.assertEqual(not problems, good, (said, problems))
        self.assertTrue(self.said("{t1.ten} có 15 chuyến.", BOOK)[1][0].startswith("dem_tay «15 chuyến»"), "cả khi không có danh sách")
        self.assertEqual(ke_ds.expand(None, "Có 15 chuyến.", [BOOK], [])[2], [], "kênh có màn giữ như cũ")

    def test_two_marks_need_numbered_counts(self):
        rules = ("destination~hải phòng", "destination~lạng")
        first, second = (f"[[ke t1.chuyen | {rule} | 0]]" for rule in rules)
        self.assertTrue(self.said(f"{first} {{so_dong}} chuyến, {second} {{so_dong}} chuyến.", BOOK)[1])
        self.assertEqual(self.said(f"Hải Phòng {{so_dong_1}}, Lạng Sơn {{so_dong_2}}, tiền {{tong_1.amount_vnd}}.\n{first}\n{second}", BOOK),
                         ("Hải Phòng 2, Lạng Sơn 1, tiền 12.000.000 đ.", []))

    def test_pages_of_one_list_are_not_added_up(self):
        looks = [("danh_sach_khach", {"toi_da": 5}), ("danh_sach_khach", {"toi_da": 9})]
        _text, problems = self.said("{so_dong_1} rồi {so_dong_2}.\n[[ke t1.khach | no_vnd>3000 | 0]]\n[[ke t2.khach | no_vnd>3000 | 0]]", *looks, api=Api(debtors(20)))
        self.assertTrue(problems and "cùng một danh sách" in problems[0], problems)

    def test_wrong_marks_go_back_to_the_model_with_the_fields_it_can_use(self):
        for draft, words in (("[[ke t1.phieu]] {container}", "chuyen"), ("[[ke t3.chuyen]] {container}", "t1"), ("[[ke t1.chuyen]] {so_cont}", "container"),
                             ("[[ke t1.chuyen]]", "mẫu"), ("[[ke t1.chuyen | gia>3]] {container}", "event_date"), ("[[ke t1.chuyen]] {container} 5 cont", "gõ tay"),
                             ("[[ke t1.chuyen]] {container}\n{tong.destination}", "tong"), ("Có {so_dong} chuyến", "ke")):
            text, problems = self.said(draft, BOOK)
            self.assertTrue(problems and words in " ".join(problems), (draft, problems))
            self.assertNotIn("[[", text)

    def test_lists_the_tools_cut_without_a_tail_are_not_called_complete(self):
        top = {**BOOK, "so_khach_no": 65, "khach_no_nhieu_nhat": [{"name": f"Khách {n}", "outstanding_vnd": "5"} for n in range(10)]}
        text, problems = self.said("[[ke t1.khach_no_nhieu_nhat | hết]] {name}", top)
        self.assertEqual((problems, text.splitlines()[-1]), ([], "Còn 55 khách nữa."))

        class Pages(Api):
            def get(self, route, params=None, **_kwargs):
                start = int((params or {}).get("offset", 0))
                rows = [{"container": f"ABCU{n:07d}", "customers": 2, "trips": 2} for n in range(start, min(start + 20, 45))]
                return {"as_of": "2026-12-16", "total": 45, "items": rows, "next_offset": start + 20 if start + 20 < 45 else None}

        text, problems = self.said("{t1.so_container} cont:\n[[ke t1.container_trung | hết]] {container}", ("container_trung", {}), api=Pages())
        self.assertEqual((problems, len(text.splitlines()), text.splitlines()[-1]), ([], 46, "ABCU0000044"))

    def test_source_lines_stay_and_a_plain_draft_is_untouched(self):
        self.said("[[ke t1.chuyen]] {container}", BOOK)
        self.assertEqual(model.footer(self.listed, self.draft), "Sổ: Khách A (mã 7) · tháng 11/2026\nNguồn: Sổ khách · dữ liệu lúc 09:00 16/12\nMở: /so")
        results = [BOOK]
        self.assertEqual(ke_ds.expand(None, "{t1.ten} có 3 chuyến.", results, []), ("{t1.ten} có 3 chuyến.", results, []))


class AnswerTests(unittest.TestCase):
    def test_answer_prints_the_list_and_keeps_its_amounts_for_the_grader(self):
        tools.reset_cache()
        usage = NS(input_tokens=1, output_tokens=1, cache_read_input_tokens=0, cache_creation_input_tokens=0, cache_creation=None)
        script = [NS(stop_reason="tool_use", usage=usage, content=[NS(type="tool_use", id="u", name="danh_sach_khach", input={"toi_da": 2})]),
                  NS(stop_reason="end_turn", usage=usage, content=[NS(type="text", text="Các khách nợ:\n[[ke t1.khach]] {ten}: {no_vnd}")])]
        client = NS(messages=NS(create=lambda **_kwargs: script.pop(0)))
        answerer = model.Answerer(client, model="claude-sonnet-5-5", effort="medium", budget=budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "b.json", cap_usd=3),
                                  api=Api(debtors(4)), clock=lambda: NOW)
        out = answerer.answer(USER, "khách nào nợ")
        self.assertEqual((out.outcome, out.problems), ("answered", []))
        self.assertEqual(out.body.splitlines()[1:], ["Khách 001: 4.000 đ", "Khách 002: 3.000 đ", "Khách 003: 2.000 đ", "Khách 004: 1.000 đ"])
        self.assertEqual(len(out.results), 1, "kết quả giữ cho câu sau vẫn là của công cụ")
        self.assertLessEqual(verify.typed_amounts(out.body), set(out.money))


if __name__ == "__main__":
    unittest.main()
