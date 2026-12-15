"""Ảnh bảng kèm câu trả lời là danh sách khách (WECHAT-BOT-01 mục 7): dấu `[[bang tM]]`, dòng của bảng, vẽ PNG, gửi và lúc gửi lỗi.
Dữ liệu giả, model giả, kênh giả."""

import asyncio
import base64
import contextlib
import datetime as dt
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import (  # noqa: E402
    anh_bang,
    brain,
    config,
    core,
    model,
    protocol,
    tools,
    ve_bang,
    zalo_chu,
)

NOW = dt.datetime(2026, 12, 7, 9, 0, tzinfo=tools.VN).timestamp()
USER = config.User("1111", "chu@example.com", "admin")
TABLE = {"tieu_de": "Khách trễ từ 3 tháng", "xep": "xếp theo tổng nợ", "luc": "09:00 07/12/2026", "tu": 1, "khop": 2,
         "cot": [{"nhan": "Khách", "kieu": "chu"}, {"nhan": "Tổng nợ", "kieu": "tien"}, {"nhan": "Đã trễ", "kieu": "tien"}],
         "dong": [["Khách A", 3_978_431_850, 726_906_099], [None, 10, None]], "tong": [3_978_431_860, 726_906_099]}
PNG = b"\x89PNG\r\n\x1a\n" + bytes(40)


def customer(ident, name, *months, **extra):
    """Khách giả: `months` là các cặp (tháng, tiền còn nợ của tháng đó)."""
    total = sum(money for _month, money in months)
    return {"customer_id": ident, "name": name, "outstanding_vnd": str(total), "overdue_vnd": str(total), "long_overdue_vnd": "0",
            "months": [{"month": f"{month}-01", "outstanding_vnd": str(money)} for month, money in months], **extra}


class Api:
    def __init__(self, customers):
        self.customers, self.calls = customers, 0

    def get(self, route, params=None, **_kwargs):
        self.calls += 1
        return {"customers": self.customers} if route.path == "/api/v7/dashboard/debt" else {}


class TableTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        # A nợ nhiều nhất nhưng phần đã trễ ít nhất; B trễ nhiều nhất; C ở giữa; D chưa trễ.
        self.api = Api([customer(1, "Khách A", ("2026-06", 10), ("2026-11", 9000)), customer(2, "Khách B", ("2026-05", 700)),
                        customer(3, "Khách C", ("2026-07", 300), ("2026-11", 5)), customer(4, "Khách D", ("2026-11", 80))])
        self.ctx = tools.Context(self.api, USER, now=NOW)

    def look(self, **args):
        result, error = tools.run(self.ctx, "danh_sach_khach", args)
        self.assertFalse(error, result)
        return result, args

    def split(self, draft, *looks):
        return anh_bang.split(self.ctx, draft, [result for result, _args in looks], [("danh_sach_khach", args) for _result, args in looks])

    def test_rows_come_from_the_whole_lookup_not_only_what_the_model_saw(self):
        seen = self.look(tre_thang=3, so_sanh="gte", toi_da=1)
        self.assertEqual(len(seen[0]["khach"]), 1)
        calls = self.api.calls
        text, table, problems = self.split("Có 3 khách trễ.\n[[bang t1]]", seen)
        self.assertEqual((text, problems), ("Có 3 khách trễ.", []))
        self.assertEqual(self.api.calls, calls, "lấy từ bản tra đã giữ, không đọc API lần nữa")
        self.assertEqual(table["tieu_de"], "Khách trễ từ 3 tháng")
        self.assertEqual([head["nhan"] for head in table["cot"]], ["Khách", "Tổng nợ", "Đã trễ"])
        self.assertEqual(table["dong"], [["Khách B", 700, 700], ["Khách C", 305, 300], ["Khách A", 9010, 10]])
        self.assertEqual((table["khop"], table["tong"], table["tu"]), (3, [10015, 1010], 1))

    def test_count_asked_for_and_page_after(self):
        seen = self.look(toi_da=2)
        _text, table, _problems = self.split("Hai khách nợ nhiều nhất.\n[[bang t1 2]]", seen)
        self.assertEqual([row[0] for row in table["dong"]], ["Khách A", "Khách B"])
        self.assertEqual(ve_bang.subtitle({**table, "luc": ""}), "2 trong 4 khách · xếp theo tổng nợ")
        self.assertIn("Còn 2 khách nữa.", anh_bang.as_text(table))
        later = self.look(toi_da=2, bo_qua=2, phien_du_lieu=seen[0]["phien_du_lieu"])
        _text, table, _problems = self.split("Hai khách tiếp theo.\n[[bang t1]]", later)
        self.assertEqual((table["tu"], [row[0] for row in table["dong"]]), (3, ["Khách C", "Khách D"]))
        self.assertNotIn("khách nữa", anh_bang.as_text(table))

    def test_late_filter_sorted_by_overdue_uses_the_late_part(self):
        # 15/12/2026: "ai nợ trễ trên 3 tháng" xếp theo tổng quá hạn, khách trễ ít đứng trên khách trễ nhiều.
        for chosen in ({}, {"xep": "qua_han"}):   # model hay quên chọn cách xếp: lọc trễ thì mặc định theo phần đã trễ
            result, args = self.look(tre_thang=3, so_sanh="gte", **chosen)
            self.assertEqual([row["ten"] for row in result["khach"]], ["Khách B", "Khách C", "Khách A"])
            self.assertEqual(anh_bang.table(self.ctx, result, args)["xep"], "xếp theo phần đã trễ")
        by_debt, args = self.look(tre_thang=3, so_sanh="gte", xep="no")
        self.assertEqual([row["ten"] for row in by_debt["khach"]], ["Khách A", "Khách B", "Khách C"])
        self.assertEqual(anh_bang.table(self.ctx, by_debt, args)["xep"], "xếp theo tổng nợ")
        plain, args = self.look(xep="qua_han")
        self.assertEqual([row["ten"] for row in plain["khach"]], ["Khách A", "Khách B", "Khách C", "Khách D"])
        self.assertEqual(anh_bang.table(self.ctx, plain, args)["xep"], "xếp theo quá hạn")

    def test_third_column_follows_the_question(self):
        for args, name in (({}, "Quá hạn"), ({"loc": "tre_lau"}, "Trễ từ 3 tháng"), ({"xep": "lau_chua_tra"}, "Trả lần cuối"),
                           ({"xep": "no_cu"}, "Nợ từ tháng")):
            self.assertEqual(anh_bang._third(args)[1], name)

    def test_mark_pointing_nowhere_goes_back_to_the_model(self):
        seen = self.look(toi_da=2)
        for mark in ("[[bang t2]]", "[[bang t0]]"):
            text, table, problems = self.split(f"Danh sách.\n{mark}", seen)
            self.assertEqual((text, table), ("Danh sách.", None))
            self.assertIn(mark, problems[0])
        none = anh_bang.split(self.ctx, "x\n[[bang t1]]", [{"khach": []}], [("tong_quan", {})])
        self.assertTrue(none[2])
        empty = self.look(mat_hang="không có mặt hàng này")
        self.assertTrue(self.split("x\n[[bang t1]]", empty)[2])
        self.assertEqual(self.split("Khách A nợ [[bang t1]] đồng", seen)[1:], (None, []), "chỉ nhận dấu đứng riêng một dòng")

    def test_text_instead_of_a_picture_keeps_both_numbers(self):
        self.api.customers = [customer(1, "Khách A", ("2026-06", 726_906_099), ("2026-11", 3_251_525_751))]
        tools.reset_cache()
        result, args = self.look(tre_thang=3, so_sanh="gte")
        table = anh_bang.table(self.ctx, result, args)
        self.assertEqual(anh_bang.as_text(table), "Khách A: nợ 3.978.431.850 đ, đã trễ 726.906.099 đ")
        self.assertEqual(zalo_chu.gon(anh_bang.as_text(table)), "Khách A: nợ 4 tỷ, đã trễ 726,9 triệu")
        self.assertEqual(anh_bang.said(table), "(Đã gửi ảnh bảng, theo thứ tự: 1. Khách A)")
        self.assertNotIn("978", anh_bang.said(table))


@unittest.skipIf(ve_bang.Image is None, "cần Pillow")
class PictureTests(unittest.TestCase):
    @staticmethod
    def font(_bold, size):
        return ve_bang.ImageFont.load_default(size=size)

    def opened(self, table):
        return ve_bang.Image.open(io.BytesIO(ve_bang.png(table, self.font)))

    def test_png_fits_one_line_of_the_channel(self):
        rows = [[f"Khach {n} " + "ten dai " * 12, 10**13 + n, 10**12] for n in range(anh_bang.MAX_ROWS)]
        body = ve_bang.png({**TABLE, "dong": rows, "khop": 99}, self.font)
        self.assertTrue(body.startswith(PNG[:8]))
        self.assertLess(len(base64.b64encode(body)), protocol.MAX_IMAGE_B64)

    def test_width_is_fixed_and_height_follows_the_rows(self):
        small, tall = self.opened(TABLE), self.opened({**TABLE, "dong": TABLE["dong"] * 4})
        self.assertEqual((small.format, small.width, tall.width), ("PNG", ve_bang.WIDTH, ve_bang.WIDTH))
        self.assertEqual(tall.height - small.height, 6 * (ve_bang.LINE + 2 * ve_bang.CELL))

    def test_every_number_is_drawn_whole_inside_the_picture(self):
        drawn = []
        real = ve_bang.ImageDraw.ImageDraw.text

        def spy(draw, at, text, font=None, anchor=None, **kwargs):
            width = font.getlength(text)
            left = at[0] - width if anchor == "rm" else at[0]
            drawn.append((text, at[1], left, left + width))
            return real(draw, at, text, font=font, anchor=anchor, **kwargs)

        with mock.patch.object(ve_bang.ImageDraw.ImageDraw, "text", spy):
            self.opened({**TABLE, "dong": [["Tên rất dài " * 9, 10**12 - 1, 10**12 - 1]], "tong": [10**13 - 1, 10**13 - 1]})
        texts = [item[0] for item in drawn]
        for number in ("999.999.999.999", "9.999.999.999.999"):
            self.assertEqual(texts.count(number), 2)
        for _text, _y, left, right in drawn:
            self.assertTrue(left >= 0 and right <= ve_bang.WIDTH, _text)
        for text, y, left, right in drawn:
            for other, other_y, other_left, other_right in drawn:
                if (text, left) != (other, other_left) and y == other_y:
                    self.assertTrue(right <= other_left or other_right <= left, f"{text} đè {other}")

    def test_wrap_cuts_only_what_does_not_fit(self):
        font = NS(getlength=len)
        self.assertEqual(ve_bang.wrap("AA BB CC", font, 5), ["AA BB", "CC"])
        self.assertEqual(ve_bang.wrap("AA BB CC DD EE", font, 5, 2), ["AA BB", "CC D…"])
        self.assertEqual(ve_bang.wrap("ABCDEFGH", font, 5), ["ABCD…"])
        self.assertEqual(ve_bang.wrap("", font, 5), ["–"])

    def test_empty_cell_is_a_dash_not_zero(self):
        self.assertEqual((ve_bang.shown("tien", None), ve_bang.shown("tien", 0), ve_bang.shown("ngay", "01/11/2026")), ("–", "0", "01/11/2026"))


class ProtocolTests(unittest.TestCase):
    def test_hello_and_send_image(self):
        hello = {"v": 1, "type": "hello", "kenh_version": "0.3.0", "own_id": None}
        self.assertFalse(protocol.parse(json.dumps(hello).encode()).gui_anh)
        self.assertFalse(protocol.parse(json.dumps({**hello, "gui_anh": "true"}).encode()).gui_anh)
        self.assertTrue(protocol.parse(json.dumps({**hello, "gui_anh": True}).encode()).gui_anh)
        line = json.loads(protocol.send_image("r1", "t1", "QUJD"))
        self.assertEqual(line, {"v": 1, "type": "send_image", "ref": "r1", "thread_id": "t1", "du_lieu": "QUJD"})
        for bad in ("", "không", "A" * (protocol.MAX_IMAGE_B64 + 1)):
            with self.assertRaises(ValueError):
                protocol.send_image("r1", "t1", bad)


    def test_channel_accepts_a_picture_as_big_as_the_brain_sends(self):
        source = (ROOT / "tools" / "zalo_bot" / "kenh" / "core.js").read_text(encoding="utf-8")
        self.assertIn(f"const MAX_PICTURE_B64 = {protocol.MAX_IMAGE_B64};", source)


class Writer:
    """Kênh giả: giữ các lệnh nhận được, báo `sent` cho ảnh theo `ok` (None: không báo)."""

    def __init__(self, service, ok):
        self.service, self.ok, self.lines = service, ok, []

    def write(self, raw):
        line = json.loads(raw)
        self.lines.append(line)
        if line["type"] == "send_image" and self.ok is not None:
            reply = {"v": 1, "type": "sent", "ref": line["ref"], "ok": self.ok, "code": None if self.ok else "upload_failed", "msg_id": "m-anh"}
            asyncio.get_running_loop().call_soon(self.service.on_line, json.dumps(reply).encode())

    async def drain(self):
        pass

    def of(self, kind):
        return [line for line in self.lines if line["type"] == kind]


class SendTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        base = Path(folder.name)
        self.cfg = config.from_env({"WEBDEBIT_ZALO_BOT": "1", "WEBDEBIT_ZALO_BOT_STATE": str(base), "WEBDEBIT_ZALO_BOT_USERS": str(base / "u.json"),
                                    "WEBDEBIT_ZALO_BOT_SOCKET": str(base / "k.sock")})
        self.asked = []
        patches = mock.patch.object(ve_bang, "available", lambda: True), mock.patch.object(ve_bang, "png", lambda _table: PNG)
        for patch in patches:
            patch.start()
            self.addCleanup(patch.stop)

    def ask(self, *, gui_anh=True, ok=True, bang=True, outcome="answered"):
        def answer(_user, _question, history, **options):
            self.asked.append((options, list(history)))
            return model.Answer("Có 2 khách trễ.", outcome, body="Có 2 khách trễ.", bang=TABLE if bang and options.get("pictures") else None)

        service = brain.Service(self.cfg, {"1111": USER}, core.Memory(greeted={"1111"}), clock=lambda: NOW, answerer=NS(answer=answer))
        writer = Writer(service, ok)
        hello = {"v": 1, "type": "hello", "kenh_version": "0.3.0", "own_id": None, **({"gui_anh": True} if gui_anh else {})}

        async def run():
            service.writer = writer
            service.on_line(json.dumps(hello).encode())
            for n in (1, 2):
                message = {"v": 1, "type": "message", "msg_id": f"m{n}", "thread_id": "1111", "from_id": "1111", "ts": int(NOW * 1000),
                           "kind": "text", "text": "khách nào trễ từ 3 tháng"}
                service.on_line(json.dumps(message).encode())
                while service._tasks:
                    await asyncio.gather(*service._tasks)

        with contextlib.redirect_stderr(io.StringIO()):
            asyncio.run(run())
        logs = [json.loads(row) for file in sorted(self.cfg.log_dir.glob("*.jsonl")) for row in file.read_text(encoding="utf-8").splitlines()]
        self.assertEqual(service.waiting, {})
        return service, writer, logs

    def test_summary_then_picture_and_names_for_the_next_question(self):
        _service, writer, logs = self.ask()
        self.assertEqual([line["type"] for line in writer.lines if line["type"] != "typing"], ["send", "send_image"] * 2)
        self.assertEqual(writer.of("send")[0]["text"], "Có 2 khách trễ.")
        self.assertEqual(base64.b64decode(writer.of("send_image")[0]["du_lieu"]), PNG)
        self.assertEqual([row["anh_bang"] for row in logs], ["ok", "ok"])
        self.assertEqual(self.asked[0][0], {"pictures": True})
        self.assertIn("1. Khách A", self.asked[1][1][0][1])
        self.assertNotIn("du_lieu", json.dumps(logs))

    def test_picture_not_sent_then_the_list_goes_as_text(self):
        _service, writer, logs = self.ask(ok=False)
        self.assertEqual(len(writer.of("send_image")), 2)
        self.assertIn("Khách A: nợ", writer.of("send")[1]["text"])
        self.assertEqual(logs[0]["anh_bang"], "upload_failed")

    def test_channel_never_reports_then_the_list_goes_as_text(self):
        with mock.patch.object(anh_bang, "WAIT", 0.01):
            _service, writer, logs = self.ask(ok=None)
        self.assertIn("Khách A: nợ", writer.of("send")[1]["text"])
        self.assertEqual(logs[0]["anh_bang"], "timeout")

    def test_drawing_fails_then_the_list_goes_as_text(self):
        with mock.patch.object(ve_bang, "png", side_effect=OSError("phông hỏng")):
            _service, writer, logs = self.ask()
        self.assertEqual(writer.of("send_image"), [])
        self.assertIn("Khách A: nợ", writer.of("send")[1]["text"])
        self.assertEqual(logs[0]["anh_bang"], "ve_loi")

    def test_old_channel_or_no_drawing_library_stays_text_only(self):
        _service, writer, logs = self.ask(gui_anh=False)
        self.assertEqual((self.asked[0][0], writer.of("send_image")), ({}, []))
        self.assertNotIn("anh_bang", logs[0])
        with mock.patch.object(ve_bang, "available", lambda: False):
            self.ask()
        self.assertEqual(self.asked[-1][0], {})

    def test_answer_that_failed_the_number_check_sends_no_picture(self):
        _service, writer, logs = self.ask(outcome="not_sure")
        self.assertEqual(writer.of("send_image"), [])
        self.assertNotIn("anh_bang", logs[0])

    def test_picture_counts_toward_the_six_messages_a_minute(self):
        service = brain.Service(self.cfg, {"1111": USER}, core.Memory(), clock=lambda: NOW)
        msg = protocol.Message("m", "1111", "1111", int(NOW * 1000), "text", "x", False)
        self.assertEqual([service.brain.picture(msg, "QUJD", NOW) is not None for _ in range(core.RATE_MAX + 1)], [True] * core.RATE_MAX + [False])


class ModelTests(unittest.TestCase):
    """Cả vòng model: lời dặn chỉ có khi kênh gửi được ảnh, dấu trỏ sai thì model viết lại."""

    def run_model(self, drafts, *, pictures=True):
        tools.reset_cache()
        api = Api([customer(n, f"Khách {n}", ("2026-06", n * 1_000_000)) for n in range(1, 5)])
        turns = [NS(stop_reason="tool_use", usage=None, content=[NS(type="tool_use", id="u1", name="danh_sach_khach", input={"toi_da": 10})])]
        turns += [NS(stop_reason="end_turn", usage=None, content=[NS(type="text", text=draft)]) for draft in drafts]
        sent = []

        def create(**request):
            sent.append(json.dumps(request["messages"], ensure_ascii=False, default=str))
            return turns.pop(0)

        budget = NS(allows=lambda _now: True, add=lambda *_args: 0)
        answerer = model.Answerer(NS(messages=NS(create=create)), model="m", effort="medium", budget=budget, api=api, clock=lambda: NOW)
        return answerer.answer(USER, "danh sách khách đang nợ", pictures=pictures), sent

    def test_mark_becomes_a_table_and_leaves_the_text(self):
        out, sent = self.run_model(["Có {t1.so_khach_khop} khách, tổng nợ {t1.tong_no_khop_vnd}.\n[[bang t1]]"])
        self.assertEqual((out.outcome, out.body), ("answered", "Có 4 khách, tổng nợ 10.000.000 đ."))
        self.assertNotIn("[[", out.text)
        self.assertEqual([row[0] for row in out.bang["dong"]], ["Khách 4", "Khách 3", "Khách 2", "Khách 1"])
        self.assertIn("gửi được ảnh bảng", sent[0])

    def test_wrong_mark_is_sent_back_once(self):
        out, sent = self.run_model(["Có {t1.so_khach_khop} khách.\n[[bang t7]]", "Có {t1.so_khach_khop} khách.\n[[bang t1]]"])
        self.assertEqual((out.outcome, len(sent)), ("answered", 3))
        self.assertIsNotNone(out.bang)

    def test_channel_without_pictures_is_unchanged(self):
        out, sent = self.run_model(["Có {t1.so_khach_khop} khách."], pictures=False)
        self.assertIsNone(out.bang)
        self.assertNotIn("ảnh bảng", sent[0])


if __name__ == "__main__":
    unittest.main()
