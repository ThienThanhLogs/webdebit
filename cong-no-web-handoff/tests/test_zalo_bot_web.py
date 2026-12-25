"""Ô chat hỏi đáp trên web (HOI-WEB-01): khuôn dòng kênh web, danh sách hỏi web, bộ não trả lời qua kênh web với model giả,
API nhận câu hỏi, chờ có hạn và chỉ trả cho đúng login. Không cần model, mạng hay systemd thật; socket Unix chỉ chạy trên Linux."""

import asyncio
import datetime as dt
import io
import json
import os
import socket
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_hoi  # noqa: E402
import v7_ledger_api as api  # noqa: E402
from test_zalo_bot_model import NOW, VN, FakeClient, Opener, final, tool_use  # noqa: E402
from zalo_bot import brain, budget, config, core, model, tools, web, webapi  # noqa: E402

LOGIN = "chu@example.com"
REF = "0123456789abcdef"
HEADERS = {"Host": "127.0.0.1:8780", "Origin": "http://127.0.0.1:8780", "Content-Type": "application/json"}


def wire(**payload) -> bytes:
    return json.dumps({"v": 1, **payload}).encode()


class FakeAnswerer:
    """Thay `model.Answerer`: trả `Answer` định sẵn, ghi lại câu hỏi, ngữ cảnh, link_base và cờ màn nhận được; có `progress` thì báo
    tên các công cụ của câu trả lời như vòng model thật; có `think` thì trước đó gửi các đoạn nghĩ `thoughts`."""

    def __init__(self, *answers, thoughts=()):
        self.answers = list(answers)
        self.thoughts = list(thoughts)
        self.calls = []
        self.previous = []

    def answer(self, user, question, history=(), *, link_base=None, screens=False, previous=None, progress=None, think=None):
        self.calls.append((user.login, question, list(history), link_base, screens))
        self.previous.append(previous)
        result = self.answers.pop(0)
        for text in self.thoughts if think is not None else ():
            think(text)
        for name in result.tools if progress is not None else ():
            progress(name)
        return result


def answered(body="Khách A còn nợ 350.000.000 đ.", footer="Sổ: Khách A (mã 7) · số hiện tại\nNguồn: Sổ khách · dữ liệu lúc 15:00\n"
             "Mở: /so-khach-v7-live.html?customer=7"):
    return model.Answer(f"{body}\n\n{footer}", "answered", body=body, footer=footer, tools=["no_khach"])


class WebLineTests(unittest.TestCase):
    def test_parses_ping_and_ask(self):
        self.assertEqual(web.parse(wire(type="web_ping", login=LOGIN)), web.Ping(LOGIN))
        self.assertEqual(web.parse(wire(type="web_ask", ref=REF, login=LOGIN, text="  khách A nợ bao nhiêu ")),
                         web.Ask(REF, LOGIN, "khách A nợ bao nhiêu"))
        self.assertEqual(web.parse(wire(type="web_flag", ref=REF, login=LOGIN)), web.Flag(REF, LOGIN))
        self.assertEqual(web.parse(wire(type="web_ask", ref=REF, login=LOGIN, text="hỏi", buoc=True)), web.Ask(REF, LOGIN, "hỏi", True))

    def test_rejects_off_shape_lines_with_a_short_code(self):
        ask = {"type": "web_ask", "ref": REF, "login": LOGIN, "text": "hỏi"}
        cases = {
            b"rac": "bad_json",
            json.dumps({**ask, "v": 2}).encode(): "bad_version",
            wire(**{**ask, "login": "khong-co-a-cong"}): "bad_login",
            wire(**{**ask, "ref": "ABC"}): "bad_ref",
            wire(**{**ask, "text": " "}): "bad_text",
            wire(**{**ask, "text": "x" * 1001}): "bad_text",
            wire(**{**ask, "role": "admin"}): "bad_type",   # khóa lạ: không cho tự nâng quyền qua dòng
            wire(**{**ask, "buoc": 1}): "bad_steps",
            wire(**{**ask, "buoc": True, "role": "admin"}): "bad_type",
            wire(type="web_ping", login=LOGIN, extra=1): "bad_type",
            wire(type="send", login=LOGIN): "bad_type",
            wire(type="web_flag", ref="ABC", login=LOGIN): "bad_ref",
            wire(type="web_flag", ref=REF, login=LOGIN, text="sai"): "bad_type",
            wire(type="web_flag", ref=REF, login="x"): "bad_login",
            b"x" * (web.MAX_LINE + 1): "line_too_long",   # dòng có ảnh kèm dài tới chừng 2 MB (HOI-MAN-01 mục 9)
        }
        for raw, code in cases.items():
            with self.subTest(code=code), self.assertRaises(web.ProtocolError) as caught:
                web.parse(raw)
            self.assertEqual(str(caught.exception), code)

    def test_split_takes_the_open_line_out_and_keeps_only_web_paths(self):
        self.assertEqual(web.split(answered()), ("Khách A còn nợ 350.000.000 đ.",
                                                 ["Sổ: Khách A (mã 7) · số hiện tại", "Nguồn: Sổ khách · dữ liệu lúc 15:00"],
                                                 "/so-khach-v7-live.html?customer=7"))
        for link in ("https://web.example/so-khach-v7-live.html", "//evil.example/x.html"):
            with self.subTest(link=link):
                self.assertIsNone(web.split(answered(footer=f"Nguồn: Sổ khách\nMở: {link}"))[2])
        self.assertEqual(web.split(model.Answer(model.OVER_BUDGET, "over_budget")), (model.OVER_BUDGET, [], None))


class WebUsersTests(unittest.TestCase):
    def setUp(self):
        self.file = Path(self.enterContext(tempfile.TemporaryDirectory())) / "zalo-bot.json"

    def write(self, data):
        self.file.write_text(json.dumps(data), encoding="utf-8")
        if os.name == "posix":
            os.chmod(self.file, 0o640)

    def test_zalo_askers_and_web_rows_may_ask_and_role_only_goes_down(self):
        self.write({"users": [{"zalo_id": "1111", "login": LOGIN}, {"zalo_id": "2222", "login": LOGIN, "role": "user"}],
                    "web": [{"login": "sep@example.com"}, {"login": "nv@example.com", "role": "user"}]})
        people = config.load_web_users(self.file)
        self.assertEqual({login: user.role for login, user in people.items()},
                         {LOGIN: "user", "sep@example.com": "admin", "nv@example.com": "user"})
        self.assertEqual(config.load_users(self.file).keys(), {"1111", "2222"})   # kênh Zalo không đổi

    def test_missing_file_and_bad_web_rows(self):
        self.assertEqual(config.load_web_users(self.file), {})
        for rows, code in (({"login": LOGIN}, "web_users_shape"), ([{"login": LOGIN, "zalo_id": "1"}], "web_user_shape"),
                           ([{"login": "x"}], "user_login"), ([{"login": LOGIN, "role": "root"}], "user_role"),
                           ([{"login": LOGIN}, {"login": LOGIN}], "user_duplicate"), ([{"login": "**"}], "user_login"),
                           ([{"login": "*"}, {"login": "*", "role": "user"}], "user_duplicate")):
            with self.subTest(code=code):
                self.write({"users": [], "web": rows})
                with self.assertRaises(config.ConfigError) as caught:
                    config.load_web_users(self.file)
                self.assertEqual(str(caught.exception), code)

    def test_everyone_row_lets_any_web_login_ask_and_own_rows_win(self):
        # Người dùng chốt 4/12/2026 "mở cho mọi người trên web": dòng "*" = mọi login web cho vào; dòng riêng thắng dòng "*".
        self.write({"users": [], "web": [{"login": "*", "role": "user"}, {"login": LOGIN}]})
        people = config.load_web_users(self.file)
        self.assertEqual(config.web_asker(people, LOGIN), config.User("", LOGIN, "admin"))
        self.assertEqual(config.web_asker(people, "nv@example.com"), config.User("", "nv@example.com", "user"))
        self.assertIsNone(config.web_asker(people, "*"))
        self.write({"users": [], "web": [{"login": LOGIN}]})
        self.assertIsNone(config.web_asker(config.load_web_users(self.file), "nv@example.com"))   # chưa mở: người lạ không hỏi được

    def test_web_socket_path_comes_from_env(self):
        self.assertEqual(config.from_env({}).web_socket, Path("/run/v7-zalo-web/web.sock"))
        self.assertEqual(config.from_env({config.WEB_SOCKET_ENV: "/tmp/w.sock"}).web_socket, Path("/tmp/w.sock"))


class WebChannelTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.cfg = config.Config(enabled=True, users_file=self.dir / "u.json", socket=self.dir / "s.sock", state_dir=self.dir / "state",
                                 release_link=self.dir / "current", model="claude-haiku-5-5")
        self.clock = [NOW]

    def service(self, *answers, enabled=True, users=None):
        cfg = config.Config(**{**self.cfg.__dict__, "enabled": enabled})
        self.answerer = FakeAnswerer(*answers) if answers is not None else None
        return brain.Service(cfg, {}, core.Memory(), clock=lambda: self.clock[0], answerer=self.answerer,
                             web_users={LOGIN: config.User("", LOGIN, "admin")} if users is None else users)

    def ask(self, service, text="khách A còn nợ bao nhiêu", login=LOGIN):
        return json.loads(asyncio.run(service.web.ask(web.Ask(REF, login, text))))

    def test_answer_carries_text_notes_and_web_link_and_is_logged_as_web(self):
        service = self.service(answered())
        out = self.ask(service)
        self.assertEqual((out["type"], out["ref"], out["outcome"]), ("web_answer", REF, "answered"))
        self.assertEqual(out["text"], "Khách A còn nợ 350.000.000 đ.")
        self.assertEqual(out["link"], "/so-khach-v7-live.html?customer=7")
        self.assertEqual(len(out["notes"]), 2)
        self.assertEqual(self.answerer.calls[0][3], "")   # kênh web tra với link trong web, không phải link Tailscale Serve
        self.assertEqual(service.counters.snapshot(NOW), {"web_answered": 1})
        log = json.loads((self.cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8"))
        self.assertEqual((log["kenh"], log["login"], log["outcome"]), ("web", LOGIN, "answered"))

    def logged(self, service, outcome="answered", login=LOGIN, ref=REF, at=None):
        service.write_log({"kenh": "web", "login": login, "ref": ref, "outcome": outcome}, NOW if at is None else at)

    def flag(self, service, login=LOGIN):
        return json.loads(service.web.flag(web.Flag(REF, login)))

    def test_flag_logs_a_line_pointing_at_the_answer_and_counts_it(self):
        # Nút "Báo sai" (chốt 4/12/2026): một dòng nhật ký cùng ref của lượt trả lời, đếm web_flagged; bot tắt vẫn ghi được.
        service = self.service(enabled=False)
        self.logged(service)
        self.assertEqual(self.flag(service), {"v": 1, "type": "web_flagged", "ref": REF, "ok": True})
        self.assertEqual(service.counters.snapshot(NOW), {"web_flagged": 1})
        log = json.loads((self.cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8").splitlines()[-1])
        self.assertEqual({key: log[key] for key in ("kenh", "login", "ref", "outcome")},
                         {"kenh": "web", "login": LOGIN, "ref": REF, "outcome": "flagged"})

    def test_flag_needs_an_answer_of_this_login_in_the_log_within_a_day(self):
        # Bộ não tự kiểm bằng nhật ký (qua được lần khởi động lại): mã câu RAM của API mất khi Deploy hao khởi động lại API.
        service = self.service()
        missing = {"v": 1, "type": "web_flagged", "ref": REF, "ok": False, "loi": "khong_co"}
        self.assertEqual(self.flag(service), missing)
        self.assertFalse(self.cfg.log_dir.exists())   # không có gì để báo thì không ghi
        self.logged(service, login="nv@example.com")
        self.logged(service, outcome="busy")
        self.assertEqual(self.flag(service), missing)   # câu của login khác, hay lượt không trả lời
        self.logged(service, at=NOW - web.FLAG_KEEP_SECONDS - 1)
        self.assertEqual(self.flag(service), missing)   # quá một ngày
        self.logged(service)
        with (self.cfg.log_dir / "2026-11.jsonl").open("a", encoding="utf-8") as log:
            log.write("rac\n")   # dòng hỏng không chặn
        self.assertTrue(self.flag(service)["ok"])
        self.assertEqual(self.flag(service), {"v": 1, "type": "web_flagged", "ref": REF, "ok": True})   # bấm lại: không ghi lần hai
        lines = (self.cfg.log_dir / "2026-11.jsonl").read_text(encoding="utf-8").count('"flagged"')
        self.assertEqual((lines, service.counters.snapshot(NOW)), (1, {"web_flagged": 1}))

    def test_flag_reads_last_month_file_for_an_answer_just_before_midnight(self):
        service = self.service()
        midnight = dt.datetime(2026, 12, 1, tzinfo=VN).timestamp()
        self.logged(service, at=midnight - 3600)
        self.clock[0] = midnight + 3600
        self.assertTrue(self.flag(service)["ok"])
        self.assertTrue((self.cfg.log_dir / "2026-12.jsonl").exists())

    def test_flag_is_not_ok_when_the_log_cannot_be_read(self):
        service = self.service()
        with patch.object(service.logbook, "outcomes", side_effect=OSError("disk")):
            self.assertEqual(self.flag(service), {"v": 1, "type": "web_flagged", "ref": REF, "ok": False})

    def test_flag_from_a_login_outside_the_list_is_not_logged(self):
        service = self.service()
        out = json.loads(service.web.flag(web.Flag(REF, "la@example.com")))
        self.assertFalse(out["ok"])
        self.assertFalse(self.cfg.log_dir.exists())
        self.assertEqual(service.counters.snapshot(NOW), {"web_off": 1})

    def test_flag_says_not_ok_when_the_log_cannot_be_written(self):
        service = self.service()
        self.logged(service)
        with patch.object(service.logbook, "write", side_effect=OSError("disk")):
            self.assertFalse(json.loads(service.web.flag(web.Flag(REF, LOGIN)))["ok"])
        self.assertEqual(service.error, "log_write_failed")

    def test_follow_up_gets_context_and_reset_clears_it(self):
        service = self.service(answered(), answered(), answered())
        self.ask(service)
        self.ask(service, "tháng trước thì sao")
        self.assertEqual(self.answerer.calls[1][2], [("khách A còn nợ bao nhiêu", "Khách A còn nợ 350.000.000 đ.")])
        self.assertEqual(self.ask(service, "Câu mới")["outcome"], "reset")
        self.ask(service, "khách B")
        self.assertEqual(self.answerer.calls[2][2], [])
        self.assertNotIn(LOGIN, service._history)   # ngữ cảnh web khóa theo "web:<login>", không lẫn Zalo id

    def test_a_failed_question_stays_in_context_and_a_refused_one_does_not(self):
        service = self.service(model.Answer(model.NOT_SURE, "not_sure"), model.Answer(model.REFUSED, "refused"), answered())
        self.ask(service, "951 chuoi còn nợ bao nhiêu")
        self.ask(service, "chuyện khác")
        self.ask(service, "951")
        self.assertEqual(self.answerer.calls[2][2], [("951 chuoi còn nợ bao nhiêu", "")])

    def test_everyone_row_answers_any_login_with_its_own_identity(self):
        service = self.service(answered(), users={config.EVERYONE: config.User("", config.EVERYONE, "admin")})
        self.assertEqual(self.ask(service, login="nv@example.com")["outcome"], "answered")
        self.assertEqual(self.answerer.calls[0][0], "nv@example.com")   # bộ não tra API bằng login người hỏi, không phải "*"
        self.assertEqual(service.web.user("sep@example.com"), config.User("", "sep@example.com", "admin"))

    def test_strangers_off_switch_and_no_model_get_off(self):
        self.assertEqual(self.ask(self.service(), login="la@example.com")["outcome"], "off")
        self.assertEqual(self.ask(self.service(enabled=False))["outcome"], "off")
        no_model = brain.Service(self.cfg, {}, core.Memory(), clock=lambda: NOW, web_users={LOGIN: config.User("", LOGIN, "admin")})
        self.assertIsNone(no_model.web.user(LOGIN))

    def test_fourth_waiting_question_is_told_to_wait(self):
        service = self.service()
        service._pending[f"web:{LOGIN}"] = core.MAX_PENDING
        out = self.ask(service)
        self.assertEqual((out["outcome"], out["text"]), ("busy", core.BUSY_REPLY))

    def test_steps_go_out_before_the_answer_only_when_asked(self):
        class Writer:
            def __init__(self):
                self.lines = []

            def write(self, data):
                self.lines.append(json.loads(data))

        class Chatty:
            def answer(self, user, question, history=(), *, progress=None, **kwargs):
                for name in ["tim_khach", "Tên Lạ", "no_khach", *["tinh"] * 45]:
                    progress(name)
                return answered()

        service = brain.Service(self.cfg, {}, core.Memory(), clock=lambda: NOW, answerer=Chatty(),
                                web_users={LOGIN: config.User("", LOGIN, "admin")})
        writer = Writer()

        async def asked():
            body = await service.web.ask(web.Ask(REF, LOGIN, "khách A nợ bao nhiêu", True), writer)
            return body, len(writer.lines)   # đếm ngay lúc có câu trả lời: mọi bước phải đã ghi trước dòng đó

        body, written = asyncio.run(asked())
        out = json.loads(body)
        self.assertEqual(out["outcome"], "answered")
        self.assertEqual(written, web.MAX_STEPS)
        self.assertEqual(len(writer.lines), web.MAX_STEPS)
        self.assertEqual(writer.lines[:3], [{"v": 1, "type": "web_step", "ref": REF, "tool": name} for name in ("tim_khach", "no_khach", "tinh")])
        service.answerer = FakeAnswerer(answered())
        quiet = Writer()
        asyncio.run(service.web.ask(web.Ask(REF, LOGIN, "khách A nợ bao nhiêu"), quiet))
        self.assertEqual(quiet.lines, [])

    def test_step_writer_writes_each_step_once_in_order_when_flushed_before_the_loop_turns(self):
        class Writer:
            def __init__(self):
                self.lines = []

            def write(self, data):
                self.lines.append(json.loads(data)["tool"])

        async def scenario():
            writer = Writer()
            steps = web.StepWriter(REF, writer)
            steps.note("tim_khach")
            steps.note("no_khach")
            steps.flush()                 # như _answer: ghi trước khi các lần ghi đã hẹn của vòng sự kiện kịp chạy
            before = list(writer.lines)
            await asyncio.sleep(0)        # các lần ghi đã hẹn chạy: không còn gì mới, không ghi lặp
            steps.note("tinh")
            await asyncio.sleep(0)
            return before, writer.lines

        before, after = asyncio.run(scenario())
        self.assertEqual(before, ["tim_khach", "no_khach"])
        self.assertEqual(after, ["tim_khach", "no_khach", "tinh"])

    def test_unexpected_error_in_model_loop_gives_fixed_sentence(self):
        class Broken:
            def answer(self, *args, **kwargs):
                raise RuntimeError("x")

        service = brain.Service(self.cfg, {}, core.Memory(), clock=lambda: NOW, answerer=Broken(),
                                web_users={LOGIN: config.User("", LOGIN, "admin")})
        out = self.ask(service)
        self.assertEqual((out["outcome"], out["text"]), ("error", model.FAILED))

    def test_real_answerer_builds_web_links_when_link_base_is_empty(self):
        tools.reset_cache()
        client = FakeClient(tool_use(("no_khach", {"khach_id": 7})), final("Khách A còn nợ {t1.no_vnd}."))
        answerer = model.Answerer(client, model="claude-haiku-5-5", effort="low", budget=budget.Budget(self.dir / "b.json", cap_usd=3),
                                  api=webapi.WebApi(opener=Opener()), link_base="https://web.example", clock=lambda: NOW)
        seen = []
        out = answerer.answer(config.User("", LOGIN, "admin"), "khách A còn nợ bao nhiêu", link_base="", progress=seen.append)
        self.assertEqual(seen, ["no_khach"])
        text, notes, link = web.split(out)
        self.assertEqual(link, "/so-khach-v7-live.html?customer=7")
        self.assertNotIn("Mở:", text + "".join(notes))
        self.assertIn("350.000.000", text)


@unittest.skipUnless(os.name == "posix", "socket Unix chỉ có trên Linux; hao chạy Linux")
class WebSocketTests(unittest.TestCase):
    def test_ping_and_ask_round_trip_through_the_brain_and_the_api(self):
        base = Path(self.enterContext(tempfile.TemporaryDirectory(dir="/tmp")))
        (base / "web").mkdir()
        cfg = config.Config(enabled=True, users_file=base / "u.json", socket=base / "k.sock", state_dir=base / "state",
                            release_link=base / "cur", model="claude-haiku-5-5", web_socket=base / "web" / "w.sock")
        fake = FakeAnswerer(answered(), thoughts=["Tìm sổ khách A, nợ 350.000.000 đ."])
        hoi = v7_hoi.Hoi(v7_hoi.unix_transport(str(cfg.web_socket)))
        results = {}

        async def scenario():
            started: list[brain.Service] = []
            task = asyncio.create_task(brain.serve(cfg, {}, ready=started.append, answerer=fake,
                                                   web_users={LOGIN: config.User("", LOGIN, "admin")}))
            for _ in range(200):
                if started:
                    break
                await asyncio.sleep(0.01)
            self.assertEqual(cfg.web_socket.stat().st_mode & 0o777, 0o660)
            results["status"] = await asyncio.to_thread(hoi.status, LOGIN)
            results["stranger"] = await asyncio.to_thread(hoi.status, "la@example.com")
            _, posted = await asyncio.to_thread(hoi.post, json.dumps({"cau_hoi": "khách A nợ bao nhiêu"}).encode(), LOGIN)
            for _ in range(50):
                _status, body = await asyncio.to_thread(hoi.answer, f"ma={posted['ma']}", LOGIN)
                if body["xong"]:
                    results["answer"] = body
                    break
            results["flag"] = await asyncio.to_thread(hoi.flag, json.dumps({"ma": posted["ma"]}).encode(), LOGIN)
            started[0].stop.set()
            self.assertEqual(await asyncio.wait_for(task, 5), 0)

        asyncio.run(scenario())
        self.assertEqual(results["status"], {"bat": True})
        self.assertEqual(results["stranger"], {"bat": False})
        self.assertEqual(results["answer"]["ket_qua"], "answered")
        self.assertEqual(results["answer"]["mo"], "/so-khach-v7-live.html?customer=7")
        self.assertEqual(results["answer"]["buoc"], ["no_khach"])   # dòng web_step đi trước câu trả lời trên cùng kết nối
        self.assertEqual(results["answer"]["nghi"], [{"sau": 0, "chu": "Tìm sổ khách A, nợ ••• đ."}])   # che số ở bộ não
        self.assertEqual(results["flag"], (200, {"da_bao": True}))
        log = next(cfg.log_dir.glob("*.jsonl")).read_text(encoding="utf-8")
        self.assertNotIn("Tìm sổ", log)   # phần nghĩ không ghi nhật ký
        lines = [json.loads(line) for line in log.splitlines()]
        self.assertEqual([line["outcome"] for line in lines], ["answered", "flagged"])
        self.assertEqual(lines[0]["ref"], lines[1]["ref"])
        self.assertFalse(cfg.web_socket.exists())

    def test_brain_runs_without_web_channel_when_folder_is_missing(self):
        base = Path(self.enterContext(tempfile.TemporaryDirectory(dir="/tmp")))
        cfg = config.Config(enabled=True, users_file=base / "u.json", socket=base / "k.sock", state_dir=base / "state",
                            release_link=base / "cur", web_socket=base / "khong-co" / "w.sock")

        async def scenario():
            started: list[brain.Service] = []
            task = asyncio.create_task(brain.serve(cfg, {}, ready=started.append))
            for _ in range(200):
                if started:
                    break
                await asyncio.sleep(0.01)
            started[0].stop.set()
            return await asyncio.wait_for(task, 5)

        with patch("sys.stderr"):
            self.assertEqual(asyncio.run(scenario()), 0)


class FakeBrain:
    """Bộ não giả cho API: trả lời theo hàm `answer(payload)`; `gate` giữ câu trả lời tới khi test cho đi."""

    def __init__(self, answer=None, on=True, flag=None, steps=()):
        self.answer = answer or (lambda payload: {"v": 1, "type": "web_answer", "ref": payload["ref"], "outcome": "answered",
                                                  "text": "Khách A còn nợ 350.000.000 đ.", "notes": ["Nguồn: Sổ khách"],
                                                  "link": "/so-khach-v7-live.html?customer=7"})
        self.on = on
        self.flag = flag or (lambda payload: {"v": 1, "type": "web_flagged", "ref": payload["ref"], "ok": True})
        self.steps = list(steps)     # tên công cụ báo qua `on_step` trước khi chờ `gate`
        self.gate = threading.Event()
        self.gate.set()
        self.payloads = []

    def __call__(self, payload, timeout, on_step=None):
        self.payloads.append(payload)
        if payload["type"] == "web_ping":
            if self.on is None:
                raise OSError("no socket")
            return {"v": 1, "type": "web_pong", "bat": self.on}
        if payload["type"] == "web_flag":
            return self.flag(payload)
        for name in self.steps:
            on_step(name)
        self.gate.wait(5)
        return self.answer(payload)


def ask(hoi, text="khách A nợ bao nhiêu", login=LOGIN):
    return hoi.post(json.dumps({"cau_hoi": text}).encode(), login)[1]["ma"]


def flag(hoi, ma, login=LOGIN):
    return hoi.flag(json.dumps({"ma": ma}).encode(), login)


class HoiApiTests(unittest.TestCase):
    def test_status_is_cached_per_login_and_false_without_brain(self):
        clock = [1000.0]
        brain_ = FakeBrain()
        hoi = v7_hoi.Hoi(brain_, clock=lambda: clock[0])
        self.assertEqual(hoi.status(LOGIN), {"bat": True})
        self.assertEqual(hoi.status(LOGIN), {"bat": True})
        self.assertEqual(len(brain_.payloads), 1)
        clock[0] += v7_hoi.STATUS_TTL
        brain_.on = None
        self.assertEqual(hoi.status(LOGIN), {"bat": False})
        self.assertEqual(v7_hoi.Hoi(v7_hoi.unix_transport("/khong/co/w.sock")).status(LOGIN), {"bat": False})

    def test_half_an_emoji_in_the_question_still_reaches_the_brain(self):
        # 16/12/2026: chữ có nửa emoji (surrogate lẻ) làm vỡ lúc gửi sang bộ não, người hỏi chỉ nhận câu báo lỗi.
        sent = []

        class Sock:
            def __enter__(self): return self
            def __exit__(self, *_): return None
            def settimeout(self, _): return None
            def connect(self, _): return None
            def sendall(self, data): sent.append(data)
            def recv(self, _): return b'{"v":1,"type":"web_pong","bat":true}\n'

        with patch.object(v7_hoi.socket, "AF_UNIX", 1, create=True), patch.object(v7_hoi.socket, "socket", lambda *_: Sock()):
            v7_hoi.unix_transport("/w.sock")({"type": "web_ask", "text": "nợ khách A " + chr(0xD83D) + " 😂"}, 5)
        self.assertEqual(json.loads(sent[0])["text"], "nợ khách A ? 😂")

    def test_answer_goes_only_to_the_asker_and_only_once(self):
        hoi = v7_hoi.Hoi(FakeBrain())
        ma = ask(hoi)
        with self.assertRaises(api.ApiError) as caught:
            hoi.answer(f"ma={ma}", "khac@example.com")
        self.assertEqual(caught.exception.status, 404)
        status, body = hoi.answer(f"ma={ma}", LOGIN)
        self.assertEqual((status, body["xong"], body["ket_qua"], body["mo"]), (200, True, "answered", "/so-khach-v7-live.html?customer=7"))
        with self.assertRaises(api.ApiError):
            hoi.answer(f"ma={ma}", LOGIN)

    def test_waits_a_bounded_time_then_says_not_done(self):
        brain_ = FakeBrain()
        brain_.gate.clear()
        hoi = v7_hoi.Hoi(brain_)
        ma = ask(hoi)
        with patch.object(v7_hoi, "WAIT_SECONDS", 0.05):
            self.assertEqual(hoi.answer(f"ma={ma}", LOGIN), (200, {"xong": False}))
        brain_.gate.set()
        self.assertTrue(hoi.answer(f"ma={ma}", LOGIN)[1]["xong"])

    def test_steps_come_back_early_while_the_brain_is_still_working(self):
        brain_ = FakeBrain(steps=["tim_khach", "no_khach"])
        brain_.gate.clear()
        hoi = v7_hoi.Hoi(brain_)
        ma = ask(hoi)
        body = hoi.answer(f"ma={ma}&buoc=0", LOGIN)[1]   # có bước mới hơn 0: trả ngay, không chờ 15 giây
        self.assertEqual(body["xong"], False)
        self.assertEqual(body["buoc"][:1], ["tim_khach"])
        self.assertIs(brain_.payloads[-1]["buoc"], True)
        with patch.object(v7_hoi, "WAIT_SECONDS", 0.05):
            self.assertEqual(hoi.answer(f"ma={ma}&buoc=2", LOGIN), (200, {"xong": False, "buoc": ["tim_khach", "no_khach"]}))
            self.assertEqual(hoi.answer(f"ma={ma}", LOGIN), (200, {"xong": False}))   # trang cũ không hỏi bước: như trước
        brain_.gate.set()
        body = hoi.answer(f"ma={ma}&buoc=2", LOGIN)[1]
        self.assertEqual((body["xong"], body["ket_qua"], body["buoc"]), (True, "answered", ["tim_khach", "no_khach"]))
        for query in (f"ma={ma}&buoc=x", f"ma={ma}&buoc=100", f"ma={ma}&buoc=1&buoc=2", "buoc=1", f"ma={ma}&buoc=1&x=1"):
            with self.subTest(query=query), self.assertRaises(api.ApiError) as caught:
                hoi.answer(query, LOGIN)
            self.assertEqual(caught.exception.status, 400)

    def test_read_lines_splits_chunks_and_bounds_time_and_size(self):
        left, right = socket.socketpair()
        with left, right:
            right.sendall(b'{"type":"web_step"}\n{"type":"web_an')
            right.sendall(b'swer"}\n{"cuoi":1}')
            right.shutdown(socket.SHUT_WR)
            lines = list(v7_hoi.read_lines(left, time.monotonic() + 2))
        self.assertEqual(lines, [b'{"type":"web_step"}', b'{"type":"web_answer"}', b'{"cuoi":1}'])
        left, right = socket.socketpair()
        with left, right, self.assertRaises(TimeoutError):
            list(v7_hoi.read_lines(left, time.monotonic() + 0.05))
        left, right = socket.socketpair()
        with left, right, patch.object(v7_hoi, "MAX_REPLY_BYTES", 10), self.assertRaises(ValueError):
            right.sendall(b"x" * 20)
            list(v7_hoi.read_lines(left, time.monotonic() + 2))

    def test_rejects_bad_questions_and_codes(self):
        hoi = v7_hoi.Hoi(FakeBrain())
        for raw in (b"rac", b"{}", json.dumps({"cau_hoi": "  "}).encode(), json.dumps({"cau_hoi": "x" * 1001}).encode(),
                    json.dumps({"cau_hoi": "hỏi", "login": "sep@example.com"}).encode()):
            with self.subTest(raw=raw[:30]), self.assertRaises(api.ApiError) as caught:
                hoi.post(raw, LOGIN)
            self.assertEqual((caught.exception.status, caught.exception.code), (400, "HOI_SAI"))
        for query in ("", "ma=XYZ", "ma=0123456789abcdef&ma=0123456789abcdef", "ma=0123456789abcdef&x=1", "a=1&b=2&c=3"):
            with self.subTest(query=query), self.assertRaises(api.ApiError) as caught:
                hoi.answer(query, LOGIN)
            self.assertEqual(caught.exception.status, 400)

    def test_three_waiting_questions_per_login_and_twenty_per_machine(self):
        brain_ = FakeBrain()
        brain_.gate.clear()
        hoi = v7_hoi.Hoi(brain_)
        for _ in range(3):
            ask(hoi)
        with self.assertRaises(api.ApiError) as caught:
            ask(hoi)
        self.assertEqual(caught.exception.code, "HOI_DANG_TRA")
        for index in range(17):
            ask(hoi, login=f"n{index}@example.com")
        with self.assertRaises(api.ApiError) as caught:
            ask(hoi, login="n99@example.com")
        self.assertEqual(caught.exception.code, "HOI_QUA_TAI")
        brain_.gate.set()

    def test_broken_or_odd_brain_replies_become_ask_again(self):
        odd = [
            lambda payload: (_ for _ in ()).throw(OSError("gone")),
            lambda payload: {"v": 1, "type": "web_answer", "ref": "ffffffffffffffff", "outcome": "answered", "text": "x", "notes": [], "link": None},
            lambda payload: {"v": 1, "type": "web_answer", "ref": payload["ref"], "outcome": "<b>", "text": "x", "notes": [], "link": None},
            lambda payload: {"v": 1, "type": "web_answer", "ref": payload["ref"], "outcome": "answered", "text": "x", "notes": "n", "link": None},
        ]
        for answer in odd:
            hoi = v7_hoi.Hoi(FakeBrain(answer))
            body = hoi.answer(f"ma={ask(hoi)}", LOGIN)[1]
            self.assertEqual((body["ket_qua"], body["tra_loi"]), ("loi", v7_hoi.LOST))

    def test_unexpected_error_in_the_asking_thread_still_leaves_an_answer(self):
        # Trả lời không phải object, hoặc lỗi kiểu lạ ở đường truyền: trước đây luồng hỏi chết, job.result còn None và
        # answer() thành lỗi 500. Giờ trang nhận câu "hỏi lại", journal có một dòng chỉ ghi tên kiểu lỗi.
        hoi = v7_hoi.Hoi(FakeBrain(lambda payload: []))
        body = hoi.answer(f"ma={ask(hoi)}", LOGIN)[1]
        self.assertEqual((body["xong"], body["ket_qua"], body["tra_loi"]), (True, "loi", v7_hoi.LOST))
        hoi = v7_hoi.Hoi(FakeBrain(lambda payload: {}["thieu"]))
        with patch("sys.stderr", io.StringIO()) as journal:
            body = hoi.answer(f"ma={ask(hoi)}", LOGIN)[1]
        self.assertEqual((body["xong"], body["ket_qua"], body["tra_loi"]), (True, "loi", v7_hoi.LOST))
        self.assertEqual(journal.getvalue(), "Hỏi đáp: lượt hỏi dừng vì lỗi KeyError\n")

    def test_flag_only_by_the_asker_after_the_answer_and_only_once(self):
        brain_ = FakeBrain()
        hoi = v7_hoi.Hoi(brain_)
        ma = ask(hoi)
        with self.assertRaises(api.ApiError) as caught:
            flag(hoi, ma)   # chưa nhận câu trả lời: chưa có gì để báo
        self.assertEqual(caught.exception.code, "HOI_KHONG_CO")
        hoi.answer(f"ma={ma}", LOGIN)
        with self.assertRaises(api.ApiError) as caught:
            flag(hoi, ma, "khac@example.com")
        self.assertEqual((caught.exception.status, caught.exception.code), (404, "HOI_KHONG_CO"))
        self.assertEqual(flag(hoi, ma), (200, {"da_bao": True}))
        self.assertEqual(flag(hoi, ma), (200, {"da_bao": True}))
        sent = [payload for payload in brain_.payloads if payload["type"] == "web_flag"]
        self.assertEqual(sent, [{"v": 1, "type": "web_flag", "ref": ma, "login": LOGIN}])   # bấm lại không gửi lần hai

    def test_flag_is_only_for_real_answers_and_expires_after_a_day(self):
        # Mã không còn trong RAM (lượt không trả lời, quá một ngày): API hỏi bộ não, bộ não tra nhật ký và trả `khong_co`.
        clock = [1000.0]
        missing = lambda payload: {"v": 1, "type": "web_flagged", "ref": payload["ref"], "ok": False, "loi": "khong_co"}  # noqa: E731
        busy = FakeBrain(lambda payload: {"v": 1, "type": "web_answer", "ref": payload["ref"], "outcome": "busy", "text": "Đợi",
                                          "notes": [], "link": None}, flag=missing)
        hoi = v7_hoi.Hoi(busy, clock=lambda: clock[0])
        ma = ask(hoi)
        hoi.answer(f"ma={ma}", LOGIN)
        with self.assertRaises(api.ApiError) as caught:
            flag(hoi, ma)
        self.assertEqual((caught.exception.status, caught.exception.code), (404, "HOI_KHONG_CO"))
        hoi = v7_hoi.Hoi(FakeBrain(flag=missing), clock=lambda: clock[0])
        ma = ask(hoi)
        hoi.answer(f"ma={ma}", LOGIN)
        clock[0] += v7_hoi.FLAG_KEEP_SECONDS + 1
        with self.assertRaises(api.ApiError) as caught:
            flag(hoi, ma)
        self.assertEqual(caught.exception.code, "HOI_KHONG_CO")

    def test_flag_after_the_api_restarts_asks_the_brain(self):
        brain_ = FakeBrain()
        ma = ask(v7_hoi.Hoi(brain_))
        restarted = v7_hoi.Hoi(brain_)   # Deploy hao khởi động lại API: RAM mất mã câu đã trả lời
        self.assertEqual(flag(restarted, ma), (200, {"da_bao": True}))
        self.assertEqual(brain_.payloads[-1], {"v": 1, "type": "web_flag", "ref": ma, "login": LOGIN})
        for reply, code in (({"v": 1, "type": "web_flagged", "ref": ma, "ok": False}, "HOI_BAO_SAI_LOI"),
                            ({"v": 1, "type": "web_flagged", "ref": "f" * 16, "ok": False, "loi": "khong_co"}, "HOI_BAO_SAI_LOI"),
                            ("rac", "HOI_BAO_SAI_LOI")):
            hoi = v7_hoi.Hoi(FakeBrain(flag=lambda payload, reply=reply: reply))
            with self.subTest(code=code, reply=reply), self.assertRaises(api.ApiError) as caught:
                flag(hoi, ma)
            self.assertEqual(caught.exception.code, code)

    def test_answered_codes_are_capped(self):
        hoi = v7_hoi.Hoi(FakeBrain())
        with patch.object(v7_hoi, "MAX_ANSWERED", 2):
            codes = []
            for _ in range(3):
                codes.append(ask(hoi))
                hoi.answer(f"ma={codes[-1]}", LOGIN)
            self.assertEqual(list(hoi.answered), codes[1:])

    def test_flag_brain_failure_can_be_retried_and_bad_bodies_are_refused(self):
        for broken in (lambda payload: (_ for _ in ()).throw(OSError("gone")),
                       lambda payload: {"v": 1, "type": "web_flagged", "ref": payload["ref"], "ok": False},
                       lambda payload: {"v": 1, "type": "web_flagged", "ref": "ffffffffffffffff", "ok": True}):
            brain_ = FakeBrain(flag=broken)
            hoi = v7_hoi.Hoi(brain_)
            ma = ask(hoi)
            hoi.answer(f"ma={ma}", LOGIN)
            with self.assertRaises(api.ApiError) as caught:
                flag(hoi, ma)
            self.assertEqual((caught.exception.status, caught.exception.code), (503, "HOI_BAO_SAI_LOI"))
            brain_.flag = FakeBrain().flag
            self.assertEqual(flag(hoi, ma), (200, {"da_bao": True}))
        hoi = v7_hoi.Hoi(FakeBrain())
        for raw in (b"rac", b"{}", b'{"ma": "XYZ"}', json.dumps({"ma": REF, "login": "sep@example.com"}).encode()):
            with self.subTest(raw=raw), self.assertRaises(api.ApiError) as caught:
                hoi.flag(raw, LOGIN)
            self.assertEqual((caught.exception.status, caught.exception.code), (400, "HOI_SAI"))

    def test_open_link_is_dropped_unless_it_is_a_page_of_this_web(self):
        for link, kept in (("/so-khach-v7-live.html?customer=7&month=2026-10", True), ("/zalo-chat.html?q=kh%C3%A1ch", True),
                           ("https://evil.example/x.html", False), ("//evil.example/x.html", False),
                           ("/x.html?a=<script>", False), ("javascript:alert(1)", False), ("/api/v7/export", False)):
            with self.subTest(link=link):
                body = v7_hoi.clean_answer({"v": 1, "type": "web_answer", "ref": REF, "outcome": "answered", "text": "x",
                                            "notes": [], "link": link}, REF)
                self.assertEqual(body["mo"], link if kept else None)

    def test_routes_use_the_login_the_api_resolved(self):
        brain_ = FakeBrain()
        with patch.object(v7_hoi, "HOI", v7_hoi.Hoi(brain_)):
            call = lambda method, path, raw=b"": api.handle(method, path, HEADERS, raw, None, port=8780, host="127.0.0.1", actor=LOGIN)  # noqa: E731
            self.assertEqual(call("GET", "/api/v7/hoi"), (200, {"bat": True}))
            status, body = call("POST", "/api/v7/hoi", json.dumps({"cau_hoi": "hỏi"}).encode())
            self.assertEqual(status, 200)
            for _ in range(50):
                if call("GET", f"/api/v7/hoi/tra-loi?ma={body['ma']}")[1]["xong"]:
                    break
                time.sleep(0.01)
            self.assertEqual(brain_.payloads[-1]["login"], LOGIN)
            self.assertEqual(call("POST", "/api/v7/hoi/bao-sai", json.dumps({"ma": body["ma"]}).encode()), (200, {"da_bao": True}))
            self.assertEqual(brain_.payloads[-1], {"v": 1, "type": "web_flag", "ref": body["ma"], "login": LOGIN})
            with self.assertRaises(api.ApiError) as caught:
                call("GET", "/api/v7/hoi?x=1")
            self.assertEqual(caught.exception.status, 422)
            with self.assertRaises(api.ApiError) as caught:
                api.handle("POST", "/api/v7/hoi", {**HEADERS, "Origin": "http://evil.test"}, b'{"cau_hoi":"x"}', None,
                           port=8780, host="127.0.0.1", actor=LOGIN)
            self.assertEqual(caught.exception.status, 403)


if __name__ == "__main__":
    unittest.main()
