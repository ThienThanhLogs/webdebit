"""Câu bot trả lời hỏng (`zalo_bot.cau_hong`, ZALO-BOT-01 "Câu cần xem"): dấu hiệu, gom từ nhật ký và hộp thư của hai bộ não, dấu
đã xử lý, dòng trả cho trang, API. Câu hỏi, tên, số đều bịa."""

import asyncio
import contextlib
import datetime as dt
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from typing import ClassVar
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_bot_zalo  # noqa: E402
import v7_role  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402
from zalo_bot import cau_hong, config, cuoc, hop_thu, web  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
T0 = dt.datetime(2026, 12, 11, 9, 0, tzinfo=VN).timestamp()
ME, OTHER = "chu@example.com", "khac@example.com"


def ms(sec):
    return int((T0 + sec) * 1000)


def iso(sec):
    return dt.datetime.fromtimestamp(T0 + sec, VN).isoformat(timespec="seconds")


class ReasonTests(unittest.TestCase):
    def why(self, answer="Có 3 khách.", question="bao nhiêu khách?", outcome="answered", after=(), flagged=False):
        return cau_hong.reasons(outcome, question, answer, list(after), flagged)

    def test_good_answers_have_no_reason(self):
        self.assertEqual(self.why(), [])
        self.assertEqual(self.why(after=[("cảm ơn", "")]), [])
        self.assertEqual(self.why(after=[("khách B thì sao", "Khách B nợ 2 đồng")]), [])
        self.assertEqual(self.why("Bot chỉ xem được sổ, không ghi.", "ghi giúp phiếu thu"), [])           # cố ý: bot không ghi sổ
        self.assertEqual(self.why("Top 5 khách:\nA – 9\nCòn 27 khách, 40 chuyến chưa kể.", "top 5 khách nhiều chuyến nhất"), [])

    def test_outcomes_the_bot_already_knows(self):
        self.assertEqual(self.why("Chưa chắc số này. Xem trên web.", outcome="not_sure"), ["chua_chac"])
        for outcome in ("error", "too_slow", "over_budget", "late_queued"):
            self.assertEqual(self.why("", outcome=outcome), ["loi"], outcome)
        self.assertEqual(self.why(flagged=True), ["bao_sai"])

    def test_answer_that_says_it_cannot_or_lists_part(self):
        for answer in ("Chưa tra được chuyến theo từng ngày.", "Em chưa thấy công cụ nào cho biết tên khách.", "Mình không thấy sổ nào tên đó.",
                       "Mình chỉ tra được từng số cont một.", "Mình tra được một phần.", "Mới thấy 30 thao tác đầu.", "Mình chưa dựng được màn bảng.",
                       "Công cụ chỉ cho tra một số lần.", "Có 47 khách.\nCòn 7 khách, 7 chuyến chưa kể.", "42 việc chưa hiện."):
            self.assertEqual(self.why(answer, "chi tiết 47 khách"), ["chiu"], answer)

    def test_the_next_message_complains_or_asks_again(self):
        for text in ("kỳ vậy", "sai rồi", "sao ko gửi toàn bộ", "ko đúng", "bot search thiếu", "kiểm tra lại coi", "vẫn không hiểu", "nhầm khách rồi"):
            self.assertEqual(self.why(after=[(text, "")]), ["che"], text)
        for text in ("khách đi Sài Gòn", "khách nào trả lại tiền", "khách nào vẫn thiếu"):
            self.assertEqual(self.why(after=[(text, "")]), [], text)
        self.assertEqual(self.why("Có 32 khách.", "cụ thể", after=[("cụ thể 32 khách", "…")]), ["hoi_lai"])
        self.assertEqual(self.why("Hoa nợ 1 đồng.", "khách Hoa nợ bao nhiêu", after=[("khách Lan nợ bao nhiêu", "…")]), [])   # đổi khách là câu khác
        self.assertEqual(self.why("Có 1 phiếu.", "phiếu hôm nay", after=[("mình thấy có 2 phiếu", "Bạn nói đúng, có 2 phiếu.")]), ["nhan_sai"])
        self.assertEqual(self.why("Có 1 phiếu.", "phiếu hôm nay", after=[("đọc ảnh này", "Ảnh nội dung thanh toán cước.")]), [])
        self.assertEqual(self.why("Sổ Hoa hay sổ Hòa?", "nợ khách Hoa", after=[("Hoa", "Hoa nợ 1 đồng.")]), [])         # trả lời câu bot hỏi lại


class CollectTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.cfg = config.Config(enabled=True, users_file=self.root / "u.json", socket=self.root / "s", state_dir=self.root / "zalo-bot",
                                 release_link=self.root / "r")
        self.lines = {"zalo-bot": [], "wechat-bot": []}

    def said(self, brain, box, sec, way, text, name=None):
        hop_thu.Store(self.root / brain / hop_thu.DIR_NAME).append(box, hop_thu.row(ms(sec), way, "nguoi" if way == "vao" else "bot", name, "text", text), ms(sec))

    def log(self, brain, sec, outcome, **fields):
        self.lines[brain].append({"at": iso(sec), "login": ME, "outcome": outcome, **fields})
        folder = self.root / brain / "log"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "2026-12.jsonl").write_text("".join(json.dumps(item) + "\n" for item in self.lines[brain]), encoding="utf-8")

    def web_turn(self, sec, ref, question, answer, login=ME, outcome="answered", chat="c" * 16):
        self.log("zalo-bot", sec, outcome, kenh="web", ref=ref, question=question, login=login)
        item = cuoc.turn(ref=ref, question=question, asked_ms=ms(sec), outcome=outcome, text=answer)
        cuoc.Store(self.root / "zalo-bot" / cuoc.DIR_NAME).append(login, chat, item, ms(sec))

    def collect(self, login=None):
        return cau_hong.collect(self.cfg, ms(-3600), ms(7200), login)

    def wechat_day(self):
        """Chat riêng WeChat: câu kể thiếu, câu chê, câu ổn."""
        self.said("wechat-bot", "u-w1", 0, "vao", "cụ thể", "An")
        self.said("wechat-bot", "u-w1", 9, "ra", "Có 32 khách. Còn 22 khách, 66 cont chưa kể.")
        self.log("wechat-bot", 10, "answered", msg_id="m1", question="cụ thể")
        self.said("wechat-bot", "u-w1", 60, "vao", "cụ thể 32 khách", "An")
        self.said("wechat-bot", "u-w1", 69, "ra", "Đủ 32 khách: A, B.")
        self.log("wechat-bot", 70, "answered", msg_id="m2", question="cụ thể 32 khách")

    def test_private_wechat_turn_joins_by_question_text(self):
        self.wechat_day()
        (item,) = self.collect()
        self.assertEqual({k: item[k] for k in ("luc", "cong", "loai", "ai", "hoi", "ly_do", "sau", "xong")},
                         {"luc": ms(0), "cong": "wechat", "loai": "rieng", "ai": "An", "hoi": "cụ thể", "ly_do": ["chiu", "hoi_lai"],
                          "sau": "cụ thể 32 khách", "xong": None})
        self.assertIn("Còn 22 khách", item["dap"])
        self.assertRegex(item["id"], r"^[0-9a-f]{16}$")

    def test_group_complaint_belongs_to_the_last_answer_only(self):
        for n, (sec, text, answer) in enumerate(((0, "nợ khách A", "Khách A nợ 1 đồng."), (60, "khách A trả lúc nào", "Trả hôm qua."))):
            self.said("zalo-bot", "g-7", sec, "vao", text, "Bình")
            self.said("zalo-bot", "g-7", sec + 5, "ra", answer)
            self.log("zalo-bot", sec + 6, "answered", msg_id=f"g{n}", question=text, group_id="7")
        self.said("zalo-bot", "g-7", 100, "vao", "sai rồi", "Cường")          # người khác trong nhóm, bot không trả lời
        self.said("zalo-bot", "g-7", 1500, "vao", "sai nữa", "Cường")         # quá 10 phút
        (item,) = self.collect()
        self.assertEqual((item["hoi"], item["loai"], item["ly_do"], item["sau"]), ("khách A trả lúc nào", "nhom", ["che"], "sai rồi"))

    def test_report_wrong_in_a_private_chat(self):
        self.said("zalo-bot", "u-1", 0, "vao", "nợ khách A", "An")
        self.said("zalo-bot", "u-1", 5, "ra", "Khách A nợ 1 đồng.")
        self.log("zalo-bot", 6, "answered", msg_id="p1", question="nợ khách A")
        self.log("zalo-bot", 3000, "flagged", msg_id="p1", ghi_chu="sai")
        (item,) = self.collect()
        self.assertEqual(item["ly_do"], ["bao_sai"])

    def test_web_questions_go_only_to_the_person_who_asked(self):
        self.web_turn(0, "1" * 16, "có cont trùng không", "Mình chưa quét được cả sổ.")
        self.web_turn(30, "2" * 16, "của người khác", "Chưa tra được.", login=OTHER, chat="d" * 16)
        self.log("zalo-bot", 40, "not_sure", kenh="web", ref="3" * 16, question="cuộc đã xóa")
        mine = self.collect(ME)
        self.assertEqual([(i["hoi"], i["cong"], i["ai"], i["ly_do"], i["dap"]) for i in mine],
                         [("cuộc đã xóa", "web", "chu", ["chua_chac"], ""), ("có cont trùng không", "web", "chu", ["chiu"], "Mình chưa quét được cả sổ.")])
        self.assertEqual(len(self.collect()), 3)       # lệnh trên máy chủ thấy đủ
        (self.root / "zalo-bot" / cuoc.DIR_NAME / cuoc.Store(self.root).path(ME).name).write_text("hỏng", encoding="utf-8")
        self.assertEqual([i["hoi"] for i in self.collect(ME)], ["cuộc đã xóa"])      # mất chữ trả lời thì chỉ còn dấu ở kết quả

    def test_nothing_yet(self):
        self.assertEqual(self.collect(), [])

    def test_mark_done_keeps_no_text_and_page_puts_waiting_first(self):
        self.wechat_day()
        self.log("wechat-bot", 80, "too_slow", msg_id="m3", question="nợ khách A")
        self.said("wechat-bot", "u-w1", 75, "vao", "nợ khách A", "An")
        newest, old = self.collect()
        self.assertEqual(cau_hong.mark(self.cfg, [newest["id"]], "#1040", ms(100)), 1)
        self.assertEqual(cau_hong.mark(self.cfg, [newest["id"]], "#1041", ms(200)), 0)
        raw = (self.cfg.state_dir / cau_hong.FILE_NAME).read_text(encoding="utf-8")
        self.assertEqual(json.loads(raw), {"xong": {newest["id"]: {"luc": ms(200), "ghi_chu": "#1041"}}})
        reply = json.loads(cau_hong.page(self.cfg, ME, ms(300)))
        self.assertEqual(([i["id"] for i in reply["cau"]], reply["so_chua"], reply["ok"]), ([old["id"], newest["id"]], 1, True))
        self.assertEqual(reply["cau"][1]["xong"], {"luc": ms(200), "ghi_chu": "#1041"})

    def test_page_stays_under_the_reply_limit(self):
        for n in range(130):
            self.said("zalo-bot", "u-1", n * 5, "vao", f"câu {n} " + "ả" * 900, "An")
            self.said("zalo-bot", "u-1", n * 5 + 1, "ra", "Chưa tra được. " + "ố" * 1900)
            self.log("zalo-bot", n * 5 + 2, "answered", msg_id=f"p{n}", question=f"câu {n} " + "ả" * 900)
        line = cau_hong.page(self.cfg, ME, ms(3000))
        reply = json.loads(line)
        self.assertLessEqual(len(line), cau_hong.PAGE_BYTES)
        self.assertEqual(reply["so_chua"], 130)
        self.assertTrue(reply["cau"][0]["hoi"].startswith("câu 129 "))
        self.assertLessEqual(len(reply["cau"][0]["dap"]), 1500)

    def test_command_lists_waiting_and_marks(self):
        self.wechat_day()
        with patch.object(config, "from_env", return_value=self.cfg), contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(cau_hong.main(["--tu", "2026-12-11", "--den", "2026-12-11"]), 0)
            code = self.collect()[0]["id"]
            self.assertEqual(cau_hong.main(["--xong", code, "--ghi-chu", "#1"]), 0)
            self.assertEqual(cau_hong.main(["--tu", "2026-12-11", "--den", "2026-12-11"]), 0)
        self.assertIn("Phải hỏi lại câu đó", out.getvalue())
        self.assertTrue(out.getvalue().strip().endswith("0 câu cần xem"))
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(cau_hong.main(["--xong", "sai"]), 2)

    def test_socket_line(self):
        event = web.parse(json.dumps({"v": 1, "type": "zalo_cau_hong", "login": ME}).encode())
        self.assertEqual(event, cau_hong.View(ME))
        self.wechat_day()
        channel = NS(service=NS(cfg=self.cfg, clock=lambda: T0 + 300))
        self.assertEqual(json.loads(asyncio.run(cau_hong.handle(channel, event)))["so_chua"], 1)
        with patch.object(cau_hong, "collect", side_effect=PermissionError("x")):
            self.assertEqual(json.loads(asyncio.run(cau_hong.handle(channel, event))), {"v": 1, "type": "zalo_cau_hong", "ok": False, "loi": "doc"})


class ApiTests(unittest.TestCase):
    ROW: ClassVar = {"id": "a" * 16, "luc": ms(0), "cong": "wechat", "loai": "rieng", "ai": "An", "hoi": "cụ thể", "dap": "Còn 2 khách chưa kể.",
                     "ly_do": ["chiu"], "sau": None, "xong": {"luc": ms(9), "ghi_chu": "#1"}}

    def ask(self, **reply):
        line = {"v": 1, "type": "zalo_cau_hong", "ok": True, "loi": None, "cau": [self.ROW], "so_chua": 0, "tu": ms(-1), **reply}
        with patch.object(v7_bot_zalo.v7_hoi.HOI, "transport", return_value=line) as sent:
            out = v7_bot_zalo.bad_answers(ME)
        self.assertEqual(sent.call_args.args[0], {"v": 1, "type": "zalo_cau_hong", "login": ME})
        return out

    def test_passes_a_valid_reply_and_refuses_the_rest(self):
        self.assertEqual(self.ask(), {"cau": [self.ROW], "so_chua": 0, "tu": ms(-1)})
        for bad in ({**self.ROW, "id": "x"}, {**self.ROW, "cong": "sms"}, {**self.ROW, "ly_do": ["la"]}, {**self.ROW, "ly_do": []},
                    {**self.ROW, "hoi": None}, {**self.ROW, "xong": {}}):
            with self.assertRaises(ApiError) as caught:
                self.ask(cau=[bad])
            self.assertEqual(caught.exception.status, 503)
        with self.assertRaises(ApiError) as caught:
            self.ask(ok=False, loi="doc")
        self.assertEqual(caught.exception.code, "CAU_HONG_DOC_LOI")

    def test_reasons_match_the_brain_and_only_managers_may_ask(self):
        self.assertEqual(v7_bot_zalo.BAD_REASONS, tuple(cau_hong.REASONS))
        self.assertTrue(v7_bot_zalo.BAD_PATH.startswith(v7_role.ADMIN_API_PREFIXES))


if __name__ == "__main__":
    unittest.main()
