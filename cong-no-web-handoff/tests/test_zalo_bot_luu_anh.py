"""Lưu ảnh tin đi qua bot cho trang Bot Zalo (ZALO-BOT-01, mục "Lưu ảnh trên hao, hiện trên trang Bot Zalo" 11/12/2026): tải một lần
lúc tin tới, chỉ cuộc trong danh sách, ghi file theo mã ảnh, lượt đọc không tải lại, quá hạn tự xóa, trang xem qua socket và API chỉ
quản lý. Không cần Zalo, mạng hay socket thật."""

import asyncio
import base64
import datetime as dt
import json
import os
import socket
import sys
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_bot_zalo  # noqa: E402
import v7_hoi  # noqa: E402
import v7_role  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402
from zalo_bot import (  # noqa: E402
    anh_luu,
    brain,
    config,
    core,
    doc_anh,
    hop_thu,
    model,
    protocol,
    trang_zalo,
)

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOW = dt.datetime(2026, 12, 11, 15, 0, tzinfo=VN).timestamp()
BOT = "999"
OWNER = config.User("1111", "chu@example.com", "admin")
GROUP = config.User("g:7777", "chu@example.com", "admin")
JPEG_BYTES = b"\xff\xd8\xff\xe0" + b"anh thu" * 10
JPEG = base64.b64encode(JPEG_BYTES).decode()
PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"x" * 20


def line(**payload) -> bytes:
    return json.dumps({"v": 1, **payload}).encode()


def image_line(msg_id, *, thread="1111", frm="1111", group=False, text=None, **extra):
    if group:
        extra["thread_type"] = "group"
    return line(type="message", msg_id=msg_id, thread_id=thread, from_id=frm, ts=int(NOW * 1000), kind="image", text=text, **extra)


class FakeKenh:
    """Writer giả: lệnh `fetch_image` thì trả dòng `image` theo `images` (mã tin → base64, hay mã lỗi), sau `delay` giây (0: lượt
    vòng lặp kế); không trả nếu `silent`."""

    def __init__(self, service, images, silent=False, delay=0.0):
        self.service, self.images, self.silent, self.delay, self.lines = service, images, silent, delay, []

    def write(self, data):
        item = json.loads(data)
        self.lines.append(item)
        if item["type"] == "fetch_image" and not self.silent:
            got = self.images.get(item["msg_id"], "no_image")
            reply = (line(type="image", msg_id=item["msg_id"], ok=True, du_lieu=got) if got != "no_image" and got != "too_big"
                     else line(type="image", msg_id=item["msg_id"], ok=False, code=got))
            asyncio.get_running_loop().call_later(self.delay, self.service.on_line, reply)

    async def drain(self):
        return None

    def fetched(self):
        return [item["msg_id"] for item in self.lines if item["type"] == "fetch_image"]


def make_service(clock=lambda: NOW, answer=None, doc=None, loc=None):
    folder = Path(unittest.enterModuleContext(tempfile.TemporaryDirectory()))
    cfg = config.Config(enabled=True, users_file=folder / "u.json", socket=folder / "s.sock", state_dir=folder / "state",
                        release_link=folder / "current", model="claude-sonnet-5-5")
    service = brain.Service(cfg, {"1111": OWNER}, core.Memory(), clock=clock,
                            answerer=NS(answer=answer or (lambda *a, **k: model.Answer("Đã xem.", "answered", body="x"))),
                            doc=doc, groups={"7777": GROUP}, loc=loc)
    service.album_wait = 0
    return service


def run(service, kenh, lines, hello="0.5.0"):
    async def go():
        service.writer = kenh
        if hello:
            service.on_line(line(type="hello", kenh_version=hello, own_id=BOT))
        for raw in lines:
            for item in service.on_line(raw):
                kenh.write(item)
        await asyncio.sleep(0)
        while service._tasks:
            await asyncio.gather(*list(service._tasks))
        await asyncio.sleep(0)
    asyncio.run(go())


def inbox(service, key):
    return service.inbox.read(key, int(NOW * 1000))


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.store = anh_luu.Store(Path(self.enterContext(tempfile.TemporaryDirectory())) / anh_luu.DIR_NAME)
        self.ref = anh_luu.ref_of("u-1111", "m1")

    def test_ref_hides_zalo_ids_and_is_stable(self):
        self.assertRegex(self.ref, r"^[0-9a-f]{64}$")
        self.assertEqual(self.ref, anh_luu.ref_of("u-1111", "m1"))
        self.assertNotEqual(self.ref, anh_luu.ref_of("g-1111", "m1"))
        self.assertNotIn("1111", self.ref)

    def test_save_load_state_and_failure_marker(self):
        self.assertEqual(self.store.state(self.ref), "het")
        self.store.save(self.ref, doc_anh.Image("image/jpeg", JPEG), NOW)
        self.assertEqual(sorted(os.listdir(self.store.folder)), [self.ref + ".jpg"])
        self.assertEqual(self.store.load(self.ref), doc_anh.Image("image/jpeg", JPEG))
        self.assertEqual(self.store.state(self.ref), "co")
        other = anh_luu.ref_of("u-1111", "m2")
        self.store.begin("m2", other, NOW)
        self.assertEqual(self.store.state(other), "dang_tai")
        self.assertEqual(self.store.expire(NOW + anh_luu.PENDING_SECONDS + 1), 1)   # kênh không trả: coi là tải lỗi
        self.assertEqual((self.store.state(other), self.store.failed(other), self.store.load(other)), ("loi", True, None))

    def test_file_with_wrong_bytes_is_not_served(self):
        (self.store.folder).mkdir(parents=True)
        (self.store.folder / (self.ref + ".png")).write_bytes(JPEG_BYTES)   # đuôi PNG mà byte JPEG
        self.assertIsNone(self.store.load(self.ref))

    def test_bad_refs_never_build_a_path(self):
        for bad in ("../" + "a" * 61, "A" * 64, "a" * 63, "a" * 64 + "/x", ""):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.store.state(bad)

    def test_prune_drops_old_files_then_oldest_over_the_cap(self):
        refs = [anh_luu.ref_of("u-1111", f"m{i}") for i in range(3)]
        for index, ref in enumerate(refs):
            self.store.save(ref, doc_anh.Image("image/jpeg", JPEG), NOW)
            os.utime(self.store.folder / (ref + ".jpg"), (NOW - 100 + index, NOW - 100 + index))
        old = self.store.folder / (refs[0] + ".jpg")
        os.utime(old, (NOW - anh_luu.KEEP_SECONDS - 10,) * 2)
        self.assertEqual(self.store.prune(NOW), 1)
        self.assertFalse(old.exists())
        with patch.object(anh_luu, "MAX_TOTAL", len(JPEG_BYTES) + 1):
            self.assertEqual(self.store.prune(NOW), 1)   # còn hai ảnh, trần chỉ đủ một: xóa ảnh cũ hơn
        self.assertEqual(os.listdir(self.store.folder), [refs[2] + ".jpg"])

    def test_prune_skips_odd_entries_and_files_it_cannot_delete(self):
        refs = [anh_luu.ref_of("u-1111", f"m{i}") for i in range(2)]
        for ref in refs:
            self.store.save(ref, doc_anh.Image("image/jpeg", JPEG), NOW)
        for ref in refs:
            os.utime(self.store.folder / (ref + ".jpg"), (NOW - anh_luu.KEEP_SECONDS - 10,) * 2)
        odd = self.store.folder / "thu-muc"
        odd.mkdir()
        os.utime(odd, (NOW - anh_luu.KEEP_SECONDS - 10,) * 2)
        stuck = str(self.store.folder / (refs[0] + ".jpg"))
        real_unlink = os.unlink

        def unlink(path):
            if str(path) == stuck:
                raise PermissionError(path)
            real_unlink(path)
        with patch.object(anh_luu.os, "unlink", unlink):
            self.assertEqual(self.store.prune(NOW), 1)   # file kẹt không chặn file sau; thư mục lạ không đụng
        self.assertEqual(sorted(os.listdir(self.store.folder)), sorted([refs[0] + ".jpg", "thu-muc"]))
        self.store.save(anh_luu.ref_of("u-1111", "m9"), doc_anh.Image("image/jpeg", JPEG), NOW)   # vẫn lưu được ảnh mới

    def test_missing_file_of_a_young_message_reads_as_failed_not_expired(self):
        self.assertEqual(self.store.state(self.ref, 3600), "loi")   # bộ não chạy lại giữa lúc tải: mất hàng chờ, chưa quá 90 ngày
        self.assertEqual(self.store.state(self.ref, anh_luu.KEEP_SECONDS + 1), "het")
        self.assertEqual(self.store.state(self.ref), "het")

    def test_queue_keeps_at_most_four_requests_in_flight(self):
        refs = {f"m{i}": anh_luu.ref_of("u-1111", f"m{i}") for i in range(anh_luu.MAX_PENDING + 1)}
        accepted = [self.store.begin(msg_id, ref, NOW) for msg_id, ref in refs.items()]
        self.assertEqual(accepted, [True] * anh_luu.MAX_PENDING + [False])
        self.assertEqual(self.store.due(NOW), ["m0", "m1", "m2", "m3"])
        self.assertEqual(self.store.due(NOW), [])
        self.assertEqual(self.store.done("m1"), refs["m1"])
        self.assertEqual(self.store.due(NOW), ["m4"])
        self.assertFalse(self.store.claim("m9", NOW))    # còn chờ lượt: lượt đọc tự xin, coi như đang bay
        self.assertTrue(self.store.claim("m9", NOW))
        self.assertEqual(self.store.due(NOW), [])


class ServiceTests(unittest.TestCase):
    def test_listed_chats_fetch_each_image_once_on_arrival_and_the_inbox_row_carries_the_ref(self):
        service = make_service()
        kenh = FakeKenh(service, {"p1": JPEG, "g1": JPEG})
        run(service, kenh, [image_line("p1"), image_line("g1", thread="7777", frm="3333", group=True, text="ảnh cont")])
        self.assertEqual(kenh.fetched(), ["p1", "g1"])
        private = inbox(service, "u-1111")[0]
        self.assertEqual(private["anh"], anh_luu.ref_of("u-1111", "p1"))
        self.assertEqual(service.photos.load(private["anh"]).data, JPEG)
        group = inbox(service, "g-7777")[0]
        self.assertEqual((group["chu"], service.photos.state(group["anh"])), ("ảnh cont", "co"))   # ảnh nhóm không liên quan vẫn lưu
        self.assertEqual((service.photos.pending, service.photos.flying), ({}, set()))

    def test_arrivals_queue_behind_four_requests_and_extra_images_are_dropped(self):
        service = make_service()
        kenh = FakeKenh(service, {}, silent=True)
        total = anh_luu.MAX_PENDING + 2
        run(service, kenh, [image_line(f"p{i}") for i in range(total)])
        self.assertEqual(kenh.fetched(), ["p0", "p1", "p2", "p3"])
        rows = [row for row in inbox(service, "u-1111") if row["loai"] == "image"]
        self.assertEqual([("anh" in row) for row in rows], [True] * anh_luu.MAX_PENDING + [False, False])
        self.assertEqual(service.counters.snapshot(NOW).get("anh_bo"), 2)
        service.on_line(line(type="image", msg_id="p0", ok=True, du_lieu=JPEG))   # một lệnh xong: lệnh kế trong hàng đi
        self.assertEqual(kenh.fetched(), ["p0", "p1", "p2", "p3", "p4"])
        self.assertEqual(service.photos.state(rows[0]["anh"]), "co")

    def test_reading_waits_for_the_arrival_fetch_instead_of_asking_again(self):
        read = []
        service = make_service(doc=lambda image: read.append(image.data) or (NS(name="doc_anh"), 0))
        kenh = FakeKenh(service, {"p1": JPEG}, delay=0.05)   # kênh trả chậm: lượt đọc tới lúc ảnh còn đang tải
        run(service, kenh, [image_line("p1")])
        self.assertEqual((kenh.fetched(), read), (["p1"], [JPEG]))
        self.assertEqual(service.photos.state(inbox(service, "u-1111")[0]["anh"]), "co")

    def test_a_reconnect_resends_images_in_flight_through_the_new_connection(self):
        read = []
        service = make_service(doc=lambda image: read.append(image.data) or (NS(name="doc_anh"), 0))
        old, new = FakeKenh(service, {}, silent=True), FakeKenh(service, {"p1": JPEG})

        async def go():
            service.writer = old
            service.on_line(line(type="hello", kenh_version="0.5.0", own_id=BOT))
            for item in service.on_line(image_line("p1")):
                old.write(item)
            for _ in range(100):   # lượt đọc đang chờ dòng `image` của kết nối cũ
                if "p1" in service._images:
                    break
                await asyncio.sleep(0)
            self.assertIn("p1", service._images)
            service.writer = new
            anh_luu.attach(service, NOW)
            while service._tasks:
                await asyncio.gather(*list(service._tasks))
        asyncio.run(go())
        self.assertEqual((old.fetched(), new.fetched(), read), (["p1"], ["p1"], [JPEG]))
        self.assertEqual(service.photos.state(inbox(service, "u-1111")[0]["anh"]), "co")

    def test_strangers_unlisted_groups_and_old_channels_fetch_nothing(self):
        service = make_service()
        kenh = FakeKenh(service, {"s1": JPEG, "x1": JPEG})
        run(service, kenh, [image_line("s1", thread="5555", frm="5555"), image_line("x1", thread="9999", frm="3333", group=True)])
        self.assertEqual(kenh.fetched(), [])
        self.assertFalse(service.photos.folder.exists())
        old = make_service()
        kenh = FakeKenh(old, {"p1": JPEG})
        run(old, kenh, [image_line("p1")], hello="0.4.0")   # kênh chưa có fetch_image: tin vẫn vào hộp thư, không mã ảnh
        self.assertEqual(kenh.fetched(), [])
        self.assertNotIn("anh", inbox(old, "u-1111")[0])

    def test_reading_uses_the_stored_image_and_failures_are_not_fetched_again(self):
        read = []
        service = make_service(doc=lambda image: read.append(image.data) or (NS(name="doc_anh"), 0))
        kenh = FakeKenh(service, {"p1": JPEG, "p2": "too_big"})
        run(service, kenh, [image_line("p1")])
        run(service, kenh, [image_line("p2")], hello=None)
        self.assertEqual((kenh.fetched(), read), (["p1", "p2"], [JPEG]))
        photos = [row["anh"] for row in inbox(service, "u-1111") if row["loai"] == "image"]
        self.assertEqual([service.photos.state(ref) for ref in photos], ["co", "loi"])
        self.assertEqual(service.counters.snapshot(NOW).get("anh_too_big"), 1)

    def test_a_channel_that_never_answers_marks_the_image_failed_on_the_minute_tick(self):
        clock = [NOW]
        service = make_service(clock=lambda: clock[0])
        run(service, FakeKenh(service, {}, silent=True), [image_line("p1")])
        ref = inbox(service, "u-1111")[0]["anh"]
        self.assertEqual(service.photos.state(ref), "dang_tai")
        clock[0] = NOW + anh_luu.PENDING_SECONDS + 1
        service.tick()
        self.assertEqual(service.photos.state(ref), "loi")

    def test_nothing_about_the_image_reaches_the_log(self):
        service = make_service()
        run(service, FakeKenh(service, {"p1": JPEG}), [image_line("p1", text="phiếu này của ai")])
        logs = "".join(path.read_text(encoding="utf-8") for path in service.cfg.log_dir.glob("*.jsonl")) if service.cfg.log_dir.exists() else ""
        self.assertNotIn(JPEG, logs)
        self.assertNotIn(inbox(service, "u-1111")[0]["anh"], logs)


class PageTests(unittest.TestCase):
    def setUp(self):
        self.service = make_service()
        run(self.service, FakeKenh(self.service, {"p1": JPEG}), [image_line("p1")])
        self.ref = inbox(self.service, "u-1111")[0]["anh"]
        self.chat = hop_thu.chat_id("u-1111")
        self.channel = NS(service=self.service)

    def call(self, event):
        return json.loads(asyncio.run(trang_zalo.handle(self.channel, event)))

    def test_view_carries_the_photo_state_and_old_rows_stay_plain(self):
        self.service.inbox.append("u-1111", hop_thu.row(int(NOW * 1000) + 1, "vao", "nguoi", None, "image", None), int(NOW * 1000))
        rows = self.call(trang_zalo.ViewChat("chu@example.com", self.chat))["cuoc"]["tin"]
        self.assertEqual(rows[0]["anh"], {"ma": self.ref, "tt": "co"})
        self.assertNotIn("anh", rows[-1])

    def test_photo_is_served_only_for_its_own_listed_chat(self):
        parse = trang_zalo.parse("zalo_anh", {"v": 1, "type": "zalo_anh", "login": "a", "id": self.chat, "ma": self.ref}, "a")
        self.assertEqual(parse, trang_zalo.ViewPhoto("a", self.chat, self.ref))
        with self.assertRaises(protocol.ProtocolError):
            trang_zalo.parse("zalo_anh", {"v": 1, "type": "zalo_anh", "login": "a", "id": self.chat, "ma": "../x"}, "a")
        got = self.call(trang_zalo.ViewPhoto("a", self.chat, self.ref))
        self.assertEqual((got["ok"], got["loai"], got["du_lieu"]), (True, "image/jpeg", JPEG))
        group = hop_thu.chat_id("g-7777")
        self.assertEqual(self.call(trang_zalo.ViewPhoto("a", group, self.ref))["loi"], "khong_co")      # mã của cuộc khác
        self.assertEqual(self.call(trang_zalo.ViewPhoto("a", "0" * 16, self.ref))["loi"], "khong_co")   # cuộc ngoài danh sách
        os.unlink(self.service.photos.folder / (self.ref + ".jpg"))
        self.assertEqual(self.call(trang_zalo.ViewPhoto("a", self.chat, self.ref))["loi"], "het")
        rows = self.call(trang_zalo.ViewChat("chu@example.com", self.chat))["cuoc"]["tin"]
        self.assertEqual(rows[0]["anh"]["tt"], "loi")   # tin mới mà mất file: trang báo không tải được, không gọi API


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.sent, self.reply = [], {}
        patcher = patch.object(v7_bot_zalo.v7_hoi, "HOI", NS(transport=self.transport))
        patcher.start()
        self.addCleanup(patcher.stop)
        self.chat, self.ref = "ab" * 8, "c" * 64

    def transport(self, payload, timeout, **limit):
        self.sent.append((payload, timeout, limit))
        return self.reply

    def test_admin_only(self):
        self.assertTrue(v7_role.admin_api(v7_bot_zalo.IMAGE_PATH))
        self.assertFalse(v7_role.allowed(v7_bot_zalo.IMAGE_PATH, v7_role.USER, {}))

    def test_image_checks_query_bytes_and_maps_refusals(self):
        query = f"id={self.chat}&ma={self.ref}"
        self.reply = {"v": 1, "type": "zalo_anh", "ok": True, "loi": None, "loai": "image/png",
                      "du_lieu": base64.b64encode(PNG_BYTES).decode()}
        self.assertEqual(v7_bot_zalo.image(query, "chu@example.com"), ("image/png", PNG_BYTES))
        self.assertEqual(self.sent[0], ({"v": 1, "type": "zalo_anh", "id": self.chat, "ma": self.ref, "login": "chu@example.com"},
                                        v7_bot_zalo.IMAGE_SECONDS, {"limit": v7_bot_zalo.IMAGE_REPLY_BYTES}))
        for bad in ("", f"id={self.chat}", f"id={self.chat}&ma=../x", f"id=1&ma={self.ref}", f"{query}&ma={self.ref}", f"{query}&x=1"):
            with self.subTest(bad=bad), self.assertRaises(ApiError) as caught:
                v7_bot_zalo.image(bad, "chu@example.com")
            self.assertEqual(caught.exception.status, 400)
        for reply in ({"loai": "image/png", "du_lieu": JPEG}, {"loai": "text/html", "du_lieu": JPEG}, {"loai": "image/jpeg", "du_lieu": "!!"}):
            self.reply = {"v": 1, "type": "zalo_anh", "ok": True, "loi": None, **reply}
            with self.subTest(reply=reply["loai"]), self.assertRaises(ApiError) as caught:
                v7_bot_zalo.image(query, "chu@example.com")
            self.assertEqual(caught.exception.status, 503)
        for code, api_code in (("khong_co", "ANH_KHONG_CO"), ("het", "ANH_HET")):
            self.reply = {"v": 1, "type": "zalo_anh", "ok": False, "loi": code}
            with self.assertRaises(ApiError) as caught:
                v7_bot_zalo.image(query, "chu@example.com")
            self.assertEqual((caught.exception.status, caught.exception.code), (404, api_code))

    def test_headers_never_let_the_browser_guess_or_share(self):
        headers = dict(v7_bot_zalo.image_headers("image/jpeg", 10))
        self.assertEqual((headers["Content-Type"], headers["X-Content-Type-Options"]), ("image/jpeg", "nosniff"))
        self.assertEqual(headers["Cache-Control"], "private, no-store")

    def test_view_keeps_well_formed_photo_refs_only(self):
        good = {"luc": 1, "chieu": "vao", "tu": "nguoi", "ten": "Lan", "loai": "image", "chu": None}
        rows = [{**good, "anh": {"ma": self.ref, "tt": "co"}}, {**good, "anh": {"ma": "x", "tt": "co"}}, {**good, "anh": {"ma": self.ref, "tt": "la"}}]
        self.reply = {"v": 1, "type": "zalo_cuoc", "ok": True, "loi": None, "cuoc": {"id": self.chat, "loai": "nhom", "ten": "Test", "tin": rows}}
        _status, body = v7_bot_zalo.view(f"id={self.chat}", "chu@example.com")
        self.assertEqual([row.get("anh") for row in body["cuoc"]["tin"]], [{"ma": self.ref, "tt": "co"}, None, None])

    def test_socket_reply_limit_is_per_call(self):
        left, right = socket.socketpair()
        with left, right:
            right.sendall(b"x" * 20 + b"\n")
            right.shutdown(socket.SHUT_WR)
            self.assertEqual(list(v7_hoi.read_lines(left, time.monotonic() + 2, 100)), [b"x" * 20])
        left, right = socket.socketpair()
        with left, right, self.assertRaises(ValueError):
            right.sendall(b"x" * 20)
            list(v7_hoi.read_lines(left, time.monotonic() + 2, 10))


if __name__ == "__main__":
    unittest.main()
