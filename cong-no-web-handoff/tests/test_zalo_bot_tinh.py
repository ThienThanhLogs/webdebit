"""Công cụ `tinh` của bot (ZALO-BOT-01 Phần 3) sau audit bot 18/12/2026: phép tính không ăn vào trần lần tra (phép cộng từng rơi vào
lần gọi thứ 9 và bot báo "máy cộng không chạy được"), cộng trừ được số đếm, tỉ lệ làm tròn 0–2 chữ số. Dữ liệu là dữ liệu giả."""

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from test_zalo_bot_model import ADMIN, NOW, Opener  # noqa: E402
from zalo_bot import calc, hermes_tools, model, tools, verify, webapi  # noqa: E402

# Hai ngày của Bảng thu (khuôn kết quả `bang_thu` có `ngay`) và một số nợ.
RESULTS = [{"ngay": {"date": "2026-11-02", "total_vnd": "5000000", "count": 2}, "so_phieu_huy": 1},
           {"ngay": {"date": "2026-11-03", "total_vnd": "2000000", "count": 3}, "so_phieu_huy": 0},
           {"no_vnd": "7000000"}]


def context():
    return tools.Context(webapi.WebApi(opener=Opener()), ADMIN, now=NOW)


class CalcTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()

    def tinh(self, op, *values, results=None, calls=1, **more):
        return model.run_tool(context(), "tinh", {"phep": op, "so": list(values), **more}, RESULTS if results is None else results, calls)

    def test_a_calculation_still_runs_after_the_last_lookup(self):
        """Câu tra 7 ngày rồi cộng: 8 lần tra đã hết, phép cộng là lần gọi thứ 9 và 10."""
        for calls in (model.MAX_TOOL_CALLS, model.MAX_TOOL_CALLS + 1, 40):
            self.assertEqual(self.tinh("cong", "{t1.ngay.total_vnd}", "{t2.ngay.total_vnd}", calls=calls), ({"ket_qua_vnd": "7000000"}, False))
        # Công cụ tra thì vẫn bị chặn ở lần thứ 9.
        reply, error = model.run_tool(context(), "no_khach", {"khach_id": 7}, [], model.MAX_TOOL_CALLS + 1)
        self.assertEqual((reply["loi"], error), ("qua_so_lan_tra", True))

    def test_hermes_session_does_not_spend_lookups_on_calculations(self):
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        ticket = sessions.open(context(), "thu 7 ngày qua")

        def call(name, **args):
            return sessions.table()[name][2]({**args, "phien": ticket})

        for index in range(model.MAX_TOOL_CALLS):
            self.assertNotIn("loi", call("no_khach", khach_id=7), index)
            self.assertEqual(call("tinh", phep="cong", so=["{t1.no_vnd}", "{t1.no_vnd}"])["ket_qua_vnd"], "700000000", index)
        self.assertEqual(call("no_khach", khach_id=7)["loi"], "qua_so_lan_tra")
        self.assertEqual(sessions.get(ticket).calls, model.MAX_TOOL_CALLS + 1, "chỉ lần tra được đếm")
        # Phép tính có trần riêng, để một vòng lặp tính không chạy mãi.
        self.assertEqual(call("tinh", phep="cong", so=["{t1.no_vnd}", "{t1.no_vnd}"])["loi"], "qua_so_lan_tinh")

    def test_counts_add_and_subtract_like_money_but_never_mix(self):
        self.assertEqual(self.tinh("cong", "{t1.ngay.count}", "{t2.ngay.count}"), ({"ket_qua_so": 5}, False))
        self.assertEqual(self.tinh("tru", "{t1.ngay.count}", "t1.so_phieu_huy"), ({"ket_qua_so": 1}, False))
        for wrong in (("{t1.ngay.count}", "{t1.ngay.total_vnd}"),   # số đếm lẫn với tiền
                      ("{t1.ngay.count}", "3"),                     # số đếm gõ tay
                      ("{t1.ngay.date}", "{t2.ngay.count}")):       # ngày không phải số đếm
            reply, error = self.tinh("cong", *wrong)
            self.assertTrue(error, wrong)
            self.assertEqual(reply["goi_y"], model.CALC_HINT)
        # Kết quả đếm trích được vào câu trả lời và qua bộ kiểm số như một số đếm của công cụ.
        results = [*RESULTS, {"ket_qua_so": 5}]
        text, spans = verify.fill("Hai ngày có {t4.ket_qua_so} phiếu.", results)
        self.assertEqual((text, verify.check_text(text, spans, results)), ("Hai ngày có 5 phiếu.", []))

    def test_ratio_rounds_to_the_digits_asked(self):
        self.assertEqual(self.tinh("ti_le", "{t1.ngay.total_vnd}", "{t3.no_vnd}"), ({"ti_le_phan_tram": "71,4"}, False))
        self.assertEqual(self.tinh("ti_le", "{t1.ngay.total_vnd}", "{t3.no_vnd}", so_le=2), ({"ti_le_phan_tram": "71,43"}, False))
        self.assertEqual(self.tinh("ti_le", "{t1.ngay.total_vnd}", "{t3.no_vnd}", so_le=0), ({"ti_le_phan_tram": "71"}, False))
        self.assertEqual(self.tinh("ti_le", "{t1.ngay.count}", "{t2.ngay.count}", so_le=2), ({"ti_le_phan_tram": "66,67"}, False))
        for wrong in (3, -1, "2", True, 1.5):
            self.assertEqual(self.tinh("ti_le", "{t1.ngay.total_vnd}", "{t3.no_vnd}", so_le=wrong)[0]["loi"], "bad_digits", wrong)
        results = [*RESULTS, {"ti_le_phan_tram": "71,43"}]
        text, spans = verify.fill("Chiếm {t4.ti_le_phan_tram}%.", results)
        self.assertEqual((text, verify.check_text(text, spans, results)), ("Chiếm 71,43%.", []))
        self.assertEqual(verify.check_text("Chiếm 71,43%.", [], results), [], "gõ lại đúng tỉ lệ của công cụ cũng được")
        self.assertTrue(verify.check_text("Chiếm 71,44%.", [], results))

    def test_the_tool_schema_tells_counts_and_digits(self):
        schema = model.CALC_TOOL["input_schema"]
        self.assertEqual(schema["properties"]["so_le"], {"type": "integer", "minimum": 0, "maximum": 2,
                                                         "description": "số chữ số thập phân của ti_le, mặc định 1"})
        self.assertEqual(schema["required"], ["phep", "so"])
        self.assertIs(model.CALC_TOOL, calc.TOOL)
        for words in ("số đếm", "không tính vào số lần tra"):
            self.assertIn(words, model.CALC_TOOL["description"])


if __name__ == "__main__":
    unittest.main()
