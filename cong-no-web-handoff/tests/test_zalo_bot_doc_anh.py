"""Gửi kèm ảnh trên trang Hỏi đáp (HOI-MAN-01 mục 9, người dùng chọn 7/12/2026; `tools/zalo_bot/doc_anh.py`, `web.py`,
`web/v7_hoi.py`). Model giả, không mạng. Ảnh giả: vài byte đầu đúng loại, không phải ảnh thật. Dữ liệu giả."""

import asyncio
import base64
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_api_guard  # noqa: E402
import v7_hoi  # noqa: E402
import v7_hoi_ghim  # noqa: E402
import v7_ledger_api as api  # noqa: E402
from test_zalo_bot_hermes import TOTALS, FakeHermes  # noqa: E402
from test_zalo_bot_model import ADMIN, NOW, USAGE, FakeClient, Opener, final  # noqa: E402
from test_zalo_bot_quan_ly import finished  # noqa: E402
from test_zalo_bot_web import LOGIN, REF, FakeBrain, wire  # noqa: E402
from zalo_bot import (  # noqa: E402
    brain,
    budget,
    config,
    core,
    doc_anh,
    ghim,
    hermes,
    hermes_tools,
    model,
    tools,
    tra_truoc,
    web,
    webapi,
)

JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 60
B64 = base64.b64encode(JPEG).decode()
READ = {"loai": "chuyen_khoan", "so_tien": "5000000", "ngay": "2026-12-05", "ben_chuyen": "CONG TY MAU",
        "ben_nhan": "CONG TY VAN TAI MAU", "noi_dung": "THANH TOAN CUOC THANG 11", "ma_giao_dich": "FT000111",
        "chu": "Chuyển khoản thành công\n5.000.000 VND\nCONG TY MAU"}


def reply(text):
    return NS(content=[NS(type="text", text=text)], usage=USAGE)


class DecodeTests(unittest.TestCase):
    def test_jpeg_with_the_right_head_passes(self):
        self.assertEqual(doc_anh.decode({"loai": "image/jpeg", "du_lieu": B64}), doc_anh.Image("image/jpeg", B64))

    def test_wrong_shape_kind_head_size_or_base64_is_refused(self):
        png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\x00" * 10).decode()
        for raw in (None, "x", {"loai": "image/jpeg"}, {"loai": "image/jpeg", "du_lieu": B64, "ten": "a.jpg"},
                    {"loai": "image/png", "du_lieu": png}, {"loai": "image/jpeg", "du_lieu": png},
                    {"loai": "image/jpeg", "du_lieu": "không phải base64"}, {"loai": "image/jpeg", "du_lieu": ""},
                    {"loai": "image/jpeg", "du_lieu": base64.b64encode(b"\xff\xd8\xff" + b"\x00" * doc_anh.MAX_BYTES).decode()}):
            self.assertIsNone(doc_anh.decode(raw), raw if not isinstance(raw, dict) else raw.get("loai"))


class ReadTests(unittest.TestCase):
    def setUp(self):
        self.budget = budget.Budget(Path(self.enterContext(tempfile.TemporaryDirectory())) / "budget.json", cap_usd=3)
        self.image = doc_anh.Image("image/jpeg", B64)

    def test_one_structured_call_becomes_a_lookup_with_a_checked_amount(self):
        client = FakeClient(reply(json.dumps(READ)))
        lookup, spent = doc_anh.DocAnh(client, self.budget, clock=lambda: NOW)(self.image)
        self.assertEqual(lookup.name, "doc_anh")
        self.assertEqual(lookup.args, {})
        self.assertEqual(lookup.result["so_tien_vnd"], 5_000_000)
        self.assertEqual((lookup.result["ngay"], lookup.result["loai"]), ("2026-12-05", "chuyen_khoan"))
        self.assertIn("\n", lookup.result["chu"])
        self.assertEqual(spent, budget.cost(doc_anh.MODEL, {"input_tokens": 1000, "output_tokens": 200}))
        [request] = client.requests
        self.assertEqual(request["model"], doc_anh.MODEL)
        image, text = request["messages"][0]["content"]
        self.assertEqual(image, {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": B64}})
        self.assertEqual(text["type"], "text")
        self.assertEqual(request["output_config"]["format"]["type"], "json_schema")

    def test_bad_amounts_and_dates_are_dropped_not_guessed(self):
        result = doc_anh.result_of({**READ, "so_tien": "5.000.000", "ngay": "05/12/2026"})
        self.assertIsNone(result["so_tien_vnd"])
        self.assertIsNone(result["ngay"])
        self.assertIsNone(doc_anh.result_of({**READ, "so_tien": str(doc_anh.MAX_VND + 1)})["so_tien_vnd"])
        self.assertIsNone(doc_anh.result_of(dict.fromkeys(READ, "")))   # không đọc được gì
        self.assertIsNone(doc_anh.result_of(["không phải object"]))

    def test_error_bad_json_or_spent_cap_read_nothing(self):
        class Broken:
            class messages:
                @staticmethod
                def create(**_kwargs):
                    raise TimeoutError

        self.assertEqual(doc_anh.DocAnh(Broken(), self.budget, clock=lambda: NOW)(self.image), (None, 0))
        lookup, spent = doc_anh.DocAnh(FakeClient(reply("không phải JSON")), self.budget, clock=lambda: NOW)(self.image)
        self.assertIsNone(lookup)
        self.assertGreater(spent, 0)
        self.budget.add(doc_anh.MODEL, {"input_tokens": 10_000_000}, NOW)
        client = FakeClient(reply(json.dumps(READ)))
        self.assertEqual(doc_anh.DocAnh(client, self.budget, clock=lambda: NOW)(self.image), (None, 0))
        self.assertEqual(client.requests, [])


class NoteAndPinTests(unittest.TestCase):
    def test_note_names_the_image_read_apart_from_the_book_lookup(self):
        image = tra_truoc.Lookup({}, doc_anh.result_of(READ), doc_anh.NAME)
        book = tra_truoc.Lookup({"khach_id": 12}, {"khach_id": 12, "con_no_vnd": 1000})
        text = tra_truoc.note([image, book], 3)
        self.assertIn("ảnh", text.split("\n")[0])
        self.assertIn('"ma": "t3"', text)
        self.assertIn('"ma": "t4"', text)
        self.assertIn("no_khach", text)
        self.assertTrue(text.endswith("Kết quả tra tiếp có mã từ t5."))

    def test_a_screen_built_from_an_image_read_cannot_be_pinned(self):
        answer = model.Answer("", "answered", man={"loai": "bang", "tieu_de": "Ảnh"}, screen_args={"loai": "bang"},
                              results=[doc_anh.result_of(READ)], recipe=[(doc_anh.NAME, {})])
        pins = ghim.Store(Path(self.enterContext(tempfile.TemporaryDirectory())) / "ghim.json", clock=lambda: NOW)
        pins.remember("an", "0" * 16, ghim.recipe_of(answer))
        with self.assertRaises(ghim.PinError) as raised:
            pins.pin("an", "0" * 16, NOW)
        self.assertEqual(str(raised.exception), "anh")


class Writer:
    def __init__(self):
        self.lines = []

    def write(self, data):
        self.lines.append(json.loads(data))


class Broken:
    class messages:
        @staticmethod
        def create(**_kwargs):
            raise TimeoutError


class WebTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.cfg = config.Config(enabled=True, users_file=self.dir / "u.json", socket=self.dir / "s.sock", state_dir=self.dir / "state",
                                 release_link=self.dir / "current", model="claude-sonnet-5-5")
        self.budget = budget.Budget(self.dir / "budget.json", cap_usd=10)
        self.logged = []

    def service(self, client, reader):
        answerer = model.Answerer(client, model="claude-sonnet-5-5", effort="medium", budget=self.budget,
                                  api=webapi.WebApi("http://127.0.0.1:1", opener=Mock()), clock=lambda: NOW)
        doc = doc_anh.DocAnh(reader, self.budget, clock=lambda: NOW) if reader is not None else None
        service = brain.Service(self.cfg, {}, core.Memory(), clock=lambda: NOW, answerer=answerer,
                                web_users={LOGIN: config.User("", LOGIN, "admin")}, doc=doc)
        service.write_log = lambda entry, now: self.logged.append(entry)
        return service

    def ask(self, service, writer=None):
        event = web.Ask(REF, LOGIN, "ảnh này là gì", steps=writer is not None, image=doc_anh.Image("image/jpeg", B64))
        with patch.object(model.tools, "web_role", return_value="admin"):
            return json.loads(asyncio.run(service.web.ask(event, writer)))

    def test_ask_line_takes_a_checked_jpeg_only(self):
        line = wire(type="web_ask", ref=REF, login=LOGIN, text="hỏi", anh={"loai": "image/jpeg", "du_lieu": B64})
        self.assertEqual(web.parse(line).image, doc_anh.Image("image/jpeg", B64))
        self.assertIsNone(web.parse(wire(type="web_ask", ref=REF, login=LOGIN, text="hỏi")).image)
        for bad in ({"loai": "image/png", "du_lieu": B64}, {"loai": "image/jpeg", "du_lieu": "A" * (doc_anh.MAX_B64 + 4)}, "x", None):
            with self.subTest(bad=str(bad)[:40]), self.assertRaises(web.ProtocolError) as caught:
                web.parse(wire(type="web_ask", ref=REF, login=LOGIN, text="hỏi", anh=bad))
            self.assertEqual(str(caught.exception), "bad_image")

    def test_image_is_read_first_and_its_amount_passes_the_number_check(self):
        reader = FakeClient(reply(json.dumps(READ)))
        client = FakeClient(final("Ảnh là chuyển khoản {t1.so_tien_vnd} ngày {t1.ngay} của CONG TY MAU."))
        writer = Writer()
        out = self.ask(self.service(client, reader), writer)
        self.assertEqual(out["outcome"], "answered")
        self.assertIn("chuyển khoản 5.000.000 đ ngày 05/12/2026", out["text"])
        self.assertIn(doc_anh.NOTE, out["notes"])
        self.assertEqual([line["tool"] for line in writer.lines if line["type"] == "web_step"], ["doc_anh"])   # một lần, trước lúc đọc
        first = client.requests[0]["messages"][0]["content"]
        self.assertIn("gửi kèm một ảnh", first)
        self.assertIn('"ma": "t1"', first)
        self.assertNotIn(B64, json.dumps(client.requests, ensure_ascii=False, default=str))   # ảnh chỉ đi lượt đọc
        self.assertNotIn(B64, json.dumps(self.logged, ensure_ascii=False))                  # không ghi ảnh vào nhật ký
        log = self.logged[-1]
        self.assertTrue(log["anh"])
        self.assertEqual(log["tools"], ["doc_anh"])
        both = budget.cost(doc_anh.MODEL, {"input_tokens": 1000, "output_tokens": 200}) * 2   # đọc ảnh và trả lời, cùng giá Sonnet
        self.assertEqual(log["cost_nano_usd"], both)
        self.assertEqual(out["chi_phi"]["cau"], both)

    def test_unread_image_gets_a_fixed_reply_and_no_answer_call(self):
        for reader in (Broken(), FakeClient(reply(json.dumps(dict.fromkeys(READ, "")))), None):
            with self.subTest(reader=type(reader).__name__):
                client = FakeClient(final("không được gọi"))
                out = self.ask(self.service(client, reader))
                self.assertEqual((out["outcome"], out["text"]), ("error", web.IMAGE_UNREAD))
                self.assertEqual(client.requests, [])
                self.assertEqual(self.logged[-1]["problems"], ["anh_khong_doc"])

    def test_hermes_gets_the_read_in_its_session_and_does_not_report_it_again(self):
        tools.reset_cache()
        sessions = hermes_tools.Sessions(clock=lambda: NOW)
        fake = FakeHermes(sessions, [([], "Ảnh chuyển {t1.so_tien_vnd}.")], [TOTALS])
        answerer = hermes.HermesAnswerer("http://172.30.21.10:8642", "k" * 32, sessions=sessions, budget=self.budget,
                                         api=webapi.WebApi(opener=Opener()), model_name="claude-sonnet-5-5", clock=lambda: NOW,
                                         http=fake)
        seen = []
        lookup = tra_truoc.Lookup({}, doc_anh.result_of(READ), doc_anh.NAME)
        out = answerer.answer(ADMIN, "ảnh này là gì", progress=seen.append, extra=(lookup,))
        self.assertEqual(out.outcome, "answered")
        self.assertIn("5.000.000", out.text)
        self.assertEqual(seen, [])
        self.assertEqual(out.tools, ["doc_anh"])
        self.assertIn("gửi kèm một ảnh", fake.requests[0]["body"]["messages"][1]["content"])


class ApiTests(unittest.TestCase):
    def post(self, hoi, body):
        return hoi.post(json.dumps(body).encode(), LOGIN)

    def test_a_checked_jpeg_goes_to_the_brain_and_anything_else_is_refused(self):
        brain_ = FakeBrain()
        hoi = v7_hoi.Hoi(brain_)
        image = {"loai": "image/jpeg", "du_lieu": B64}
        finished(hoi, self.post(hoi, {"cau_hoi": "ảnh này", "anh": image})[1]["ma"])
        self.assertEqual(brain_.payloads[-1]["anh"], image)
        png = base64.b64encode(b"\x89PNG\r\n\x1a\n").decode()
        for bad in ({"loai": "image/png", "du_lieu": B64}, {"loai": "image/jpeg", "du_lieu": png}, {"loai": "image/jpeg"},
                    {"loai": "image/jpeg", "du_lieu": "không phải base64"}, {**image, "ten": "a.jpg"}, "x",
                    {"loai": "image/jpeg", "du_lieu": "A" * (v7_hoi.MAX_IMAGE_B64 + 4)}):
            with self.subTest(bad=str(bad)[:40]), self.assertRaises(api.ApiError) as caught:
                self.post(hoi, {"cau_hoi": "ảnh này", "anh": bad})
            self.assertEqual((caught.exception.status, caught.exception.code), (400, "ANH_SAI"))

    def test_limits_agree_with_the_brain_and_the_body_fits_one_image(self):
        self.assertEqual((v7_hoi.MAX_IMAGE_BYTES, v7_hoi.MAX_IMAGE_B64), (doc_anh.MAX_BYTES, doc_anh.MAX_B64))
        self.assertEqual(v7_api_guard.body_limit(v7_hoi.PATH), v7_hoi.MAX_BODY)
        self.assertGreater(v7_hoi.MAX_BODY, v7_hoi.MAX_IMAGE_B64)
        self.assertGreater(web.MAX_LINE, v7_hoi.MAX_BODY)
        self.assertEqual(v7_hoi_ghim.ERRORS["anh"][:2], (409, "GHIM_ANH"))


if __name__ == "__main__":
    unittest.main()
