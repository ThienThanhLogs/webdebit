"""Sửa màn bằng câu hỏi tiếp (HOI-MAN-01 mục 4): `loc`, `xep` của bảng; kết quả tra của câu trước dùng lại ở t1…tK cho câu sau
(bot và Hermes web), model chỉ thấy khuôn, không thấy số; quá 10 phút thì chỉ còn tham số màn; Cuộc mới xóa. Dữ liệu giả."""

import asyncio
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_hoi  # noqa: E402
from test_zalo_bot_hermes import TOTALS, FakeHermes  # noqa: E402
from test_zalo_bot_man import BOARD, TABLE  # noqa: E402
from test_zalo_bot_model import ADMIN, NOW, FakeClient, Opener, final, tool_use  # noqa: E402
from test_zalo_bot_web import LOGIN, REF  # noqa: E402
from zalo_bot import (  # noqa: E402
    brain,
    budget,
    config,
    core,
    hermes,
    hermes_tools,
    man,
    man_truoc,
    model,
    tools,
    web,
    webapi,
)

ROWS = {**BOARD, "khach_no_nhieu_nhat": [
    {"ten": "Khách Sầu Riêng An", "outstanding_vnd": 300, "overdue_vnd": 0, "event_date": "2026-11-05"},
    {"ten": "KHACH BINH", "outstanding_vnd": 500, "overdue_vnd": 120, "event_date": "2026-10-20"},
    {"ten": "KHACH CAT", "outstanding_vnd": None, "overdue_vnd": -5, "event_date": None},
    {"ten": "KHACH DUNG", "outstanding_vnd": 100, "overdue_vnd": None, "event_date": "2026-11-30"},
    {"con_lai": 7},
]}
TWO = {"loai": "bang", "tieu_de": "Khách", "nguon": "t1.khach_no_nhieu_nhat",
       "cot": [{"truong": "ten", "nhan": "Khách"}, {"truong": "outstanding_vnd", "nhan": "Còn nợ"}]}


def names(screen):
    return [row[0] for row in screen["dong"]]


class FilterSortTests(unittest.TestCase):
    def test_marker_row_of_a_cut_list_is_not_a_row_but_counted(self):
        screen, _ = man.build(TWO, [ROWS])
        self.assertEqual(names(screen), ["Khách Sầu Riêng An", "KHACH BINH", "KHACH CAT", "KHACH DUNG"])
        self.assertEqual(screen["con"], 7)
        self.assertEqual(v7_hoi.clean_man(screen), screen)

    def test_filters_keep_rows_by_presence_sign_or_text_never_a_typed_number(self):
        def kept(rule):
            return names(man.build({**TWO, "loc": rule}, [ROWS])[0])

        self.assertEqual(kept({"truong": "overdue_vnd", "phep": "duong"}), ["KHACH BINH"])
        self.assertEqual(kept({"truong": "overdue_vnd", "phep": "am"}), ["KHACH CAT"])
        self.assertEqual(kept({"truong": "overdue_vnd", "phep": "co"}), ["KHACH BINH", "KHACH CAT"])
        self.assertEqual(kept({"truong": "overdue_vnd", "phep": "trong"}), ["Khách Sầu Riêng An", "KHACH DUNG"])
        self.assertEqual(kept({"truong": "ten", "phep": "la", "chu": "sau rieng"}), ["Khách Sầu Riêng An"])
        self.assertEqual(kept({"truong": "event_date", "phep": "la", "chu": "2026-11"}), ["Khách Sầu Riêng An", "KHACH DUNG"])
        self.assertEqual(kept({"truong": "event_date", "phep": "la", "chu": "20/10/2026"}), ["KHACH BINH"])
        for rule, code in (({"truong": "outstanding_vnd", "phep": "la", "chu": "300"}, "loc_la_sai"),
                           ({"truong": "ten", "phep": "duong"}, "loc_sai_kieu"),
                           ({"truong": "ten", "phep": "lon_hon"}, "phep_loc_sai"),
                           ({"truong": "ghi_chu", "phep": "co"}, "truong_khong_len_man"),
                           ({"truong": "ten", "phep": "la", "chu": "khong ai"}, "loc_khong_con_dong")):
            screen, reply = man.build({**TWO, "loc": rule}, [ROWS])
            self.assertIsNone(screen, rule)
            self.assertTrue(reply["loi"].startswith(code), (rule, reply))

    def test_sort_by_a_field_puts_blanks_last_both_ways(self):
        def order(rule):
            return names(man.build({**TWO, "xep": rule}, [ROWS])[0])

        self.assertEqual(order({"truong": "outstanding_vnd", "chieu": "giam"}),
                         ["KHACH BINH", "Khách Sầu Riêng An", "KHACH DUNG", "KHACH CAT"])
        self.assertEqual(order({"truong": "event_date", "chieu": "tang"}),
                         ["KHACH BINH", "Khách Sầu Riêng An", "KHACH DUNG", "KHACH CAT"])
        self.assertEqual(order({"truong": "ten", "chieu": "tang"})[:2], ["KHACH BINH", "KHACH CAT"])
        self.assertIsNone(man.build({**TWO, "xep": {"truong": "ten", "chieu": "len"}}, [ROWS])[0])
        shares = {**BOARD, "khach_no_nhieu_nhat": [{"ten": "A", "ti_le_phan_tram": "9,5"}, {"ten": "B", "ti_le_phan_tram": "36,1"},
                                                    {"ten": "C", "ti_le_phan_tram": "100"}]}
        biggest = man.build({**TWO, "cot": [TWO["cot"][0], {"truong": "ti_le_phan_tram", "nhan": "Tỉ lệ"}],
                             "xep": {"truong": "ti_le_phan_tram", "chieu": "giam"}}, [shares])[0]
        self.assertEqual(names(biggest), ["C", "B", "A"])   # theo số, không theo chữ ("9,5" sau "36,1")

    def test_filter_then_sort_then_cut_to_the_screen_limit(self):
        many = {**BOARD, "khach_no_nhieu_nhat": [{"ten": f"K{i}", "outstanding_vnd": i, "overdue_vnd": i % 2} for i in range(1020)]}
        screen, _ = man.build({**TWO, "loc": {"truong": "overdue_vnd", "phep": "duong"},
                               "xep": {"truong": "outstanding_vnd", "chieu": "giam"}}, [many])
        self.assertEqual((len(screen["dong"]), screen["con"], screen["dong"][0]), (man.MAX_ROWS["bang"], 10, ["K1019", 1019]))


class CarryTests(unittest.TestCase):
    def test_usable_keeps_results_ten_minutes_then_only_the_screen_args(self):
        previous = man_truoc.Previous((BOARD,), TABLE, NOW)
        self.assertIs(man_truoc.usable(previous, NOW + man_truoc.REUSE_SECONDS), previous)
        stale = man_truoc.usable(previous, NOW + man_truoc.REUSE_SECONDS + 1)
        self.assertEqual((stale.results, stale.screen_args), ((), TABLE))
        self.assertIsNone(man_truoc.usable(man_truoc.Previous((BOARD,), None, NOW), NOW + 3600))
        self.assertIsNone(man_truoc.usable(None, NOW))

    def test_keep_measures_age_from_the_first_lookup_not_from_the_follow_up(self):
        first = man_truoc.keep([BOARD], TABLE, 0, None, NOW)
        self.assertEqual((first.results, first.at), ((BOARD,), NOW))
        follow = man_truoc.keep([BOARD], TWO, 1, first, NOW + 300)
        self.assertEqual((follow.screen_args, follow.at), (TWO, NOW))
        fresh = man_truoc.keep([BOARD, BOARD], TWO, 0, first, NOW + 300)
        self.assertEqual(fresh.at, NOW + 300)
        self.assertIsNone(man_truoc.keep([], TABLE, 0, None, NOW))
        too_many = man_truoc.keep([BOARD] * (man_truoc.MAX_RESULTS + 1), TABLE, 0, None, NOW)
        self.assertEqual((too_many.results, too_many.screen_args), ((), TABLE))

    def test_note_shows_the_shape_and_screen_args_but_no_values(self):
        text = man_truoc.note(man_truoc.Previous((BOARD,), TABLE, NOW))
        self.assertIn("t1 (Tổng quan): khach_no_nhieu_nhat (danh sách 3 dòng: ten", text)
        self.assertIn("outstanding_vnd", text)
        self.assertIn("tong_no_vnd", text)
        self.assertIn('"nguon": "t1.khach_no_nhieu_nhat"', text)
        self.assertIn("mã từ t2", text)
        for value in ("482600000", "1023800000", "KHACH AN", "dashboard"):
            self.assertNotIn(value, text)
        stale = man_truoc.note(man_truoc.Previous((), TABLE, NOW))
        self.assertIn("phải tra lại", stale)
        self.assertNotIn("dùng lại được", stale)


class BotLoopTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.budget = budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "budget.json", cap_usd=3)

    def test_follow_up_rebuilds_the_screen_from_the_previous_results_without_a_lookup(self):
        fewer = {**TABLE, "cot": TABLE["cot"][:2], "xep": {"truong": "ten", "chieu": "tang"}}
        client = FakeClient(tool_use(("dung_man", fewer)), tool_use(("no_khach", {"khach_id": 7})), final("Đã bỏ cột thứ ba."))
        answerer = model.Answerer(client, model="claude-sonnet-5-5", effort="medium", budget=self.budget,
                                  api=webapi.WebApi(opener=Opener()), link_base="", clock=lambda: NOW)
        previous = man_truoc.Previous((BOARD,), TABLE, NOW - 60)
        out = answerer.answer(ADMIN, "bỏ cột quá hạn", [("ai nợ nhiều nhất", "Ba khách.")], link_base="", screens=True,
                              previous=previous)
        self.assertEqual(out.outcome, "answered")
        self.assertEqual(out.man["dong"], [["KHACH AN", 482600000], ["KHACH BINH", 351200000], ["KHACH CAT", 190000000]])
        self.assertEqual((out.screen_args, out.reused, len(out.results)), (fewer, 1, 2))
        first = client.requests[0]["messages"][0]["content"]
        self.assertIn("Kết quả tra của câu trước", first)
        self.assertLess(first.index("Hỏi: ai nợ nhiều nhất"), first.index("Kết quả tra"))
        self.assertLess(first.index("Kết quả tra"), first.index("Câu hỏi mới: bỏ cột quá hạn"))
        self.assertNotIn("482600000", first)
        lookup = json.loads(client.requests[2]["messages"][-1]["content"][0]["content"])
        self.assertEqual(lookup["ma"], "t2")

        zalo = FakeClient(final("Chưa tra được."))
        model.Answerer(zalo, model="claude-sonnet-5-5", effort="medium", budget=self.budget, api=webapi.WebApi(opener=Opener()),
                       clock=lambda: NOW).answer(ADMIN, "hỏi", previous=previous)
        self.assertNotIn("Kết quả tra", zalo.requests[0]["messages"][0]["content"])   # không có ngăn màn thì không mang

    def test_hermes_session_opens_with_the_previous_results(self):
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        fewer = {**TABLE, "cot": TABLE["cot"][:2]}
        fake = FakeHermes(sessions, [([("dung_man", fewer), ("no_khach", {"khach_id": 7})], "Đã bỏ cột thứ ba.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=sessions,
                                         budget=budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "b.json", cap_usd=3),
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW, http=fake)
        out = answerer.answer(ADMIN, "bỏ cột quá hạn", [("ai nợ nhiều nhất", "Ba khách.")], link_base="", screens=True,
                              previous=man_truoc.Previous((BOARD,), TABLE, NOW))
        self.assertEqual((out.outcome, out.reused, out.screen_args), ("answered", 1, fewer))
        self.assertEqual(out.man["cot"], [{"nhan": "Khách", "kieu": "chu"}, {"nhan": "Còn nợ", "kieu": "tien"}])
        self.assertEqual([result.get("trang") for result in out.results], ["Tổng quan", "Sổ khách"])
        self.assertIn("Kết quả tra của câu trước", fake.requests[0]["body"]["messages"][-1]["content"])


class WebChannelTests(unittest.TestCase):
    def test_web_channel_carries_results_to_the_next_question_until_stale_or_reset(self):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                            release_link=folder / "current", model="claude-haiku-5-5")
        now = [NOW]
        seen = []
        screen, _ = man.build(TABLE, [BOARD])
        replies = [model.Answer("a", "answered", body="a", man=screen, screen_args=TABLE, results=[BOARD]),
                   model.Answer("b", "answered", body="b", man=screen, screen_args=TWO, results=[BOARD], reused=1),
                   model.Answer("c", "answered", body="c", results=[]),
                   model.Answer("d", "answered", body="d"), model.Answer("e", "answered", body="e")]

        class Answerer:
            def answer(self, user, question, history=(), *, link_base=None, screens=False, previous=None):
                seen.append(previous)
                return replies[len(seen) - 1]

        service = brain.Service(cfg, {}, core.Memory(), clock=lambda: now[0], answerer=Answerer(),
                                web_users={LOGIN: config.User("", LOGIN, "admin")})

        def ask(text):
            return json.loads(asyncio.run(service.web.ask(web.Ask(REF, LOGIN, text))))

        ask("ai nợ nhiều nhất")
        self.assertIsNone(seen[0])
        now[0] += 120
        ask("bỏ cột quá hạn")
        self.assertEqual((seen[1].results, seen[1].screen_args, seen[1].at), ((BOARD,), TABLE, NOW))
        now[0] += 120
        ask("cảm ơn")   # câu không tra gì: giữ màn trước, hạn vẫn tính từ lần tra đầu
        self.assertEqual((seen[2].screen_args, seen[2].at), (TWO, NOW))
        now[0] += man_truoc.REUSE_SECONDS
        ask("xếp theo tên")
        self.assertEqual((seen[3].results, seen[3].screen_args), ((), TWO))
        ask("câu mới")
        ask("ai nợ nhiều nhất")
        self.assertIsNone(seen[4])
        log = (cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8").splitlines()
        self.assertEqual(json.loads(log[1])["ket_qua_truoc"], 1)


if __name__ == "__main__":
    unittest.main()
