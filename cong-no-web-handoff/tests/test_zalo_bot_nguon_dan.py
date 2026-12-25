"""Chân câu trả lời và nút mở trang dựng từ các kết quả được trích (audit bot 18/12/2026, BOT-16 đến BOT-18): một sổ một dòng dù
trích nhiều kỳ; nhiều ngày của một trang thì link mở cả tháng chứ không chỉ ngày đầu; trích nhiều sổ hay nhiều trang thì trang Hỏi
đáp có nút mở cho từng chỗ dù model không gọi `mo_dung_cho`. Dữ liệu giả."""

import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_hoi_viec  # noqa: E402
from test_zalo_bot_hermes import TOTALS, FakeHermes  # noqa: E402
from test_zalo_bot_model import ADMIN, NOW, FakeClient, Opener, final, tool_use  # noqa: E402
from zalo_bot import budget, hermes, hermes_tools, model, nguon_dan, tools, webapi  # noqa: E402

LIVE = "/so-khach-v7-live.html?"
AT = {"du_lieu_luc": "2026-12-18T09:30+07:00"}
A_NOW = {**AT, "trang": "Sổ khách", "link": f"{LIVE}customer=7", "khach_id": 7, "ten": "Khách A", "no_vnd": "5"}
A_OCT = {**AT, "trang": "Công nợ theo tháng", "link": f"{LIVE}customer=7&month=2026-10", "khach_id": 7, "ten": "Khách A",
         "thang": "2026-10", "outstanding_vnd": "6"}
A_NOV = {**A_OCT, "trang": "Sổ khách", "link": f"{LIVE}customer=7&month=2026-11", "thang": "2026-11"}
B_NOV = {**AT, "trang": "Sổ khách", "link": f"{LIVE}customer=9&month=2026-11", "khach_id": 9, "ten": "KHACH B", "thang": "2026-11",
         "outstanding_vnd": "7"}


def day(date, base=""):
    return {**AT, "trang": "Bảng thu", "link": f"{base}/bang-thu.html?month={date[:7]}&ngay={date}", "thang": date[:7],
            "ngay": {"date": date, "total_vnd": "1000", "count": 1}}


def cite(*paths):
    return " ".join("{" + path + "}" for path in paths)


class FooterTests(unittest.TestCase):
    def test_one_line_per_book_however_many_periods_were_cited(self):
        """BOT-18: một sổ trích bốn kết quả hiện bốn dòng "Sổ:" lặp tên và mã; giờ một dòng, các kỳ nối nhau."""
        results = [A_NOW, A_OCT, A_NOV, B_NOV, A_NOV]
        tail = nguon_dan.footer(results, cite("t1.no_vnd", "t2.outstanding_vnd", "t3.outstanding_vnd", "t4.outstanding_vnd", "t5.ten"))
        self.assertEqual(tail.splitlines(), [
            "Sổ: Khách A (mã 7) · số hiện tại; tháng 10/2026; tháng 11/2026",
            "Sổ: KHACH B (mã 9) · tháng 11/2026",
            "Nguồn: Sổ khách, Công nợ theo tháng · dữ liệu lúc 09:30 18/12",
            f"Mở: {LIVE}customer=7"])
        self.assertEqual(model.books_said(tail).count("(sổ 7)"), 1, "câu hỏi tiếp vẫn đọc được mã sổ, mỗi sổ một dòng")
        self.assertIs(model.footer, nguon_dan.footer)

    def test_periods_of_one_page_share_a_line(self):
        months = [{**AT, "trang": "Bảng thu", "link": f"/bang-thu.html?month=2026-{month}", "thang": f"2026-{month}",
                   "tong_thang": {"total_vnd": "9"}} for month in ("10", "11")]
        tail = nguon_dan.footer(months, cite("t1.tong_thang.total_vnd", "t2.tong_thang.total_vnd"))
        self.assertIn("Kỳ: tháng 10/2026; tháng 11/2026 (Bảng thu)", tail.splitlines())
        self.assertEqual(sum(line.startswith("Kỳ:") for line in tail.splitlines()), 1)

    def test_several_days_of_one_page_open_the_month_not_the_first_day(self):
        """BOT-16: câu trả lời 7 ngày đúng số nhưng link nguồn chỉ mở ngày đầu tiên."""
        week = [day(f"2026-12-{n:02d}", "https://web.example") for n in range(11, 18)]
        tail = nguon_dan.footer(week, cite(*(f"t{n}.ngay.total_vnd" for n in range(1, 8))))
        self.assertEqual(tail.splitlines()[-1], "Mở: https://web.example/bang-thu.html?month=2026-12")
        one = nguon_dan.footer(week, cite("t3.ngay.total_vnd"))
        self.assertEqual(one.splitlines()[-1], "Mở: https://web.example/bang-thu.html?month=2026-12&ngay=2026-12-13", "một ngày thì vẫn mở đúng ngày")
        logs = [{**AT, "trang": "Lịch sử ghi sổ", "link": f"/lich-su-ghi-so.html?ngay=2026-12-{n}", "ngay": f"2026-12-{n}", "tong": 2} for n in (16, 17)]
        self.assertEqual(nguon_dan.footer(logs, cite("t1.tong", "t2.tong")).splitlines()[-1], "Mở: /lich-su-ghi-so.html")
        for link, bare in (("/a.html?ngay=2026-12-01&x=1", "/a.html?x=1"), ("/a.html?x=1&ngay=2026-12-01&y=2", "/a.html?x=1&y=2"),
                           ("/a.html?x=1", "/a.html?x=1"), ("/a.html?ngayx=2026-12-01", "/a.html?ngayx=2026-12-01")):
            self.assertEqual(nguon_dan.without_day(link), bare)

    def test_nothing_cited_means_no_footer_and_no_buttons(self):
        self.assertEqual((nguon_dan.footer([A_NOW], "Chưa tra được."), nguon_dan.opens([A_NOW, B_NOV], "Chưa tra được.")), ("", []))


class OpensTests(unittest.TestCase):
    def test_each_cited_book_gets_its_own_button(self):
        """BOT-17: cộng hai sổ mà chỉ có một nút Mở trang của sổ đầu."""
        buttons = nguon_dan.opens([A_NOV, B_NOV], cite("t1.outstanding_vnd", "t2.outstanding_vnd"))
        self.assertEqual(buttons, [{"nhan": "Sổ Khách A · tháng 11/2026", "link": f"{LIVE}customer=7&month=2026-11"},
                                   {"nhan": "Sổ KHACH B · tháng 11/2026", "link": f"{LIVE}customer=9&month=2026-11"}])
        self.assertEqual(v7_hoi_viec.clean_mo_them(buttons), buttons, "khuôn phải qua bộ kiểm của API")

    def test_one_place_needs_no_extra_button_and_every_book_comes_before_a_second_month(self):
        self.assertEqual(nguon_dan.opens([A_NOV], cite("t1.outstanding_vnd")), [])
        buttons = nguon_dan.opens([A_NOW, A_OCT, A_NOV, B_NOV], cite("t1.no_vnd", "t2.outstanding_vnd", "t3.outstanding_vnd", "t4.outstanding_vnd"))
        self.assertEqual([button["nhan"] for button in buttons], ["Sổ Khách A", "Sổ KHACH B · tháng 11/2026", "Sổ Khách A · tháng 10/2026"],
                         "tối đa 3 nút như API: mỗi sổ một nút trước, rồi mới tới tháng thứ hai của cùng sổ")

    def test_pages_without_a_book_are_named_by_page_and_period(self):
        week = [day(f"2026-12-{n:02d}") for n in (11, 12)]
        buttons = nguon_dan.opens([*week, day("2026-11-30"), B_NOV], cite("t1.ngay.count", "t2.ngay.count", "t3.ngay.count", "t4.outstanding_vnd"))
        self.assertEqual(buttons, [{"nhan": "Bảng thu · tháng 12/2026", "link": "/bang-thu.html?month=2026-12"},
                                   {"nhan": "Sổ KHACH B · tháng 11/2026", "link": f"{LIVE}customer=9&month=2026-11"},
                                   {"nhan": "Bảng thu · ngày 30/11/2026", "link": "/bang-thu.html?month=2026-11&ngay=2026-11-30"}],
                         "hai ngày tháng 12 thành một nút mở cả tháng; trang thứ hai của Bảng thu xếp sau sổ")

    def test_links_outside_the_web_make_no_button(self):
        """Kênh Zalo mang link đủ địa chỉ: nút chỉ dành cho trang Hỏi đáp (link trong web)."""
        far = [day("2026-12-11", "https://web.example"), {**B_NOV, "link": "https://web.example" + B_NOV["link"]}]
        self.assertEqual(nguon_dan.opens(far, cite("t1.ngay.count", "t2.outstanding_vnd")), [])


class LoopTests(unittest.TestCase):
    QUESTION = "sổ mã 7 và sổ mã 9 nợ bao nhiêu"
    DRAFT = "{t1.ten} nợ {t1.no_vnd}. {t2.ten} nợ {t2.no_vnd}."
    WANT = ("Sổ Khách A", "Sổ KHACH B")

    def setUp(self):
        tools.reset_cache()
        self.budget = budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "budget.json", cap_usd=3)

    def test_bot_loop_adds_the_buttons_when_the_model_placed_none(self):
        calls = [tool_use(("no_khach", {"khach_id": 7})), tool_use(("no_khach", {"khach_id": 9}))]
        answerer = model.Answerer(FakeClient(*calls, final(self.DRAFT)), model="claude-sonnet-5-5", effort="medium", budget=self.budget,
                                  api=webapi.WebApi(opener=Opener()), link_base="", clock=lambda: NOW)
        out = answerer.answer(ADMIN, self.QUESTION, link_base="", screens=True)
        self.assertEqual(out.outcome, "answered", out.problems)
        self.assertEqual([button["nhan"] for button in out.mo_them], list(self.WANT))
        self.assertEqual(out.footer.count("Sổ: "), 2)

        tools.reset_cache()   # model tự đặt nút thì giữ nút của model (đúng chuyến, đúng tháng hơn)
        chosen = model.Answerer(FakeClient(*calls, tool_use(("mo_dung_cho", {"cho": ["t2"]})), final(self.DRAFT)), model="claude-sonnet-5-5",
                                effort="medium", budget=self.budget, api=webapi.WebApi(opener=Opener()), link_base="", clock=lambda: NOW)
        self.assertEqual([button["nhan"] for button in chosen.answer(ADMIN, self.QUESTION, link_base="", screens=True).mo_them], ["Sổ KHACH B"])

        tools.reset_cache()   # kênh Zalo không có nút
        zalo = model.Answerer(FakeClient(*calls, final(self.DRAFT)), model="claude-sonnet-5-5", effort="medium", budget=self.budget,
                              api=webapi.WebApi(opener=Opener()), link_base="https://web.example", clock=lambda: NOW)
        self.assertEqual(zalo.answer(ADMIN, self.QUESTION).mo_them, [])

    def test_hermes_adds_the_buttons_too(self):
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        fake = FakeHermes(sessions, [([("no_khach", {"khach_id": 7}), ("no_khach", {"khach_id": 9})], self.DRAFT)], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=sessions, budget=self.budget,
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW, http=fake)
        out = answerer.answer(ADMIN, self.QUESTION, link_base="", screens=True)
        self.assertEqual(out.outcome, "answered", out.problems)
        self.assertEqual([button["nhan"] for button in out.mo_them], list(self.WANT))


if __name__ == "__main__":
    unittest.main()
