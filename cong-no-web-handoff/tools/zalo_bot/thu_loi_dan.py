"""Thử lời dặn trước khi lưu (HOI-LOI-DAN-01, specs/hoi-loi-dan.md "Thử lời dặn trước khi lưu", ZALO-BOT-01 "Chấm theo chuẩn ngành" mục 4).

Quản lý gõ lời dặn mới trên web, bấm "Thử": bộ não hỏi tập câu khó hai lần (lời dặn đang gõ, lời dặn đang lưu) và trả đúng/sai, điểm
văn phong, chữ trả lời hai bên (`thu_chay.py`). Lần thử chạy ở luồng nền (1-2 phút); trang hỏi trạng thái mỗi 2 giây. Một lần thử một
lúc cho cả máy; mỗi ngày giờ VN tối đa `MAX_PER_DAY` lần (đếm trong RAM bộ não: khởi động lại thì đếm lại, tấm chắn tiền thật là hạn
mức ngày của câu chấm trong file). Kết quả lần thử gần nhất giữ trong RAM, mất khi khởi động lại. Chỉ quản lý (API nằm dưới
`/api/v7/admin`, `v7_role`; bộ não kiểm vai trò lần nữa vì lần thử tốn tiền).

Socket kênh web (cùng khuôn với `web.py`):

    API → bộ não  {"v":1,"type":"thu_loi_dan","login":"…","chu":"…"}       bắt đầu một lần thử
    API → bộ não  {"v":1,"type":"thu_loi_dan_tien","login":"…"}            đọc trạng thái lần thử gần nhất
    bộ não → API  {"v":1,"type":"thu_loi_dan_xem","ok":true,"loi":null,"trang_thai":"chua"|"chay"|"xong"|"loi","chu":…,"luu":…,
                   "xong":n,"tong":n,"chi_phi_nano":n,"con_lai":n,"tran":n,"uoc_nano":n,"nguoi":…,"luc":ms,"loi_thu":null|"<mã>",
                   "ket_qua":null|{…}}
                  hay {"v":1,"type":"thu_loi_dan_xem","ok":false,"loi":"sai"|"trung"|"dang_chay"|"het_luot"|"het_han_muc"|
                   "chua_san_sang"|"khong_quyen"}
"""

from __future__ import annotations

import asyncio
import datetime as dt
import json
import threading
from dataclasses import dataclass
from zoneinfo import ZoneInfo

from . import cham_hai_bo, loi_dan, protocol, thu_chay
from .budget import Budget
from .protocol import ProtocolError

VN = ZoneInfo("Asia/Ho_Chi_Minh")
MAX_PER_DAY = 6


@dataclass(frozen=True)
class Read:
    login: str


@dataclass(frozen=True)
class Start:
    login: str
    text: str     # chưa qua `loi_dan.clean`: chữ sai thì trả `"loi":"sai"`, không đóng kết nối


EVENTS = (Read, Start)


def parse(kind: object, data: dict, login: str) -> Read | Start | None:
    """Dòng đã qua kiểm `v`, `login` ở `web.parse` → sự kiện; loại khác thì None."""
    keys = set(data)
    if kind == "thu_loi_dan_tien" and keys == {"v", "type", "login"}:
        return Read(login)
    if kind == "thu_loi_dan" and keys == {"v", "type", "login", "chu"}:
        if not isinstance(data["chu"], str):
            raise ProtocolError("bad_text")
        return Start(login, data["chu"])
    return None


def _day(now: float) -> str:
    return dt.datetime.fromtimestamp(now, VN).date().isoformat()


class Trials:
    """Lần thử gần nhất, số lần thử trong ngày và kết quả bên "đang lưu" để dùng lại. Mọi trường giữ dưới `lock`."""

    def __init__(self):
        self.lock = threading.Lock()
        self.job: thu_chay.Job | None = None
        self.day, self.used = "", 0
        self.base: tuple[str, str, float, dict[str, dict]] | None = None   # (lời dặn đang lưu, bộ, lúc, câu → kết quả)

    def _used(self, now: float) -> int:
        if self.day != _day(now):
            self.day, self.used = _day(now), 0
        return self.used

    def reuse(self, saved: str, engine: str, now: float, wanted: set[str]) -> dict[str, dict]:
        with self.lock:
            base = self.base
        if base is None or base[:2] != (saved, engine) or now - base[2] >= thu_chay.BASE_SECONDS:
            return {}
        return {key: row for key, row in base[3].items() if key in wanted}

    def remember(self, saved: str, engine: str, now: float, rows: dict[str, dict]) -> None:
        kept = {key: row for key, row in rows.items() if row["diem"] != "khong_tra_loi"}   # câu lỗi hỏi lại lần sau
        with self.lock:
            self.base = (saved, engine, now, kept)

    def start(self, service, user, raw: str) -> str | None:
        """Mã lỗi, hay None khi đã bắt đầu. Chạy trong luồng riêng (đọc file lời dặn)."""
        text = loi_dan.clean(raw)
        if text is None:
            return "sai"
        saved = service.loi_dan.text()
        if text == saved:
            return "trung"
        found = cham_hai_bo.engines(service)
        if found.get("cu") is None or getattr(service.answerer, "api", None) is None:
            return "chua_san_sang"
        engine, now = thu_chay.pick_engine(service), service.clock()
        budget = getattr(found["cu"], "budget", None)
        if isinstance(budget, Budget) and budget.cap - budget.today(now)[0] < thu_chay.estimate(engine):
            return "het_han_muc"
        with self.lock:
            if self.job is not None and self.job.state == "chay":
                return "dang_chay"
            if self._used(now) >= MAX_PER_DAY:
                return "het_luot"
            self.used += 1
            job = self.job = thu_chay.Job(user.login, text, saved, engine, now)
        service.counters.add("thu_loi_dan", now)
        job.thread = threading.Thread(target=thu_chay.run, args=(service, self, job, user), daemon=True, name="thu-loi-dan")
        job.thread.start()
        return None

    def snapshot(self, service) -> dict:
        now = service.clock()
        with self.lock:
            job, left = self.job, MAX_PER_DAY - self._used(now)
            base = {"con_lai": max(left, 0), "tran": MAX_PER_DAY, "uoc_nano": thu_chay.estimate(thu_chay.pick_engine(service))}
            if job is None:
                return {"trang_thai": "chua", "chu": None, "luu": None, "xong": 0, "tong": 0, "chi_phi_nano": 0, "nguoi": None,
                        "luc": None, "loi_thu": None, "ket_qua": None, **base}
            return {"trang_thai": job.state, "chu": job.text, "luu": job.saved, "xong": job.done, "tong": job.total, "chi_phi_nano": job.cost,
                    "nguoi": job.login, "luc": int(job.started * 1000), "loi_thu": job.error, "ket_qua": job.result, **base}


def trials_of(service) -> Trials:
    found = getattr(service, "thu_loi_dan", None)
    if found is None:
        found = service.thu_loi_dan = Trials()
    return found


def reply(ok: bool, loi: str | None = None, state: dict | None = None) -> bytes:
    payload = {"type": "thu_loi_dan_xem", "ok": ok, "loi": loi, **(state or {})}
    return (json.dumps({"v": protocol.VERSION, **payload}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


async def handle(channel, event: Read | Start) -> bytes:
    """Một dòng thử lời dặn trên socket kênh web. `channel` là `web.WebChannel`."""
    service = channel.service
    user = channel.user(event.login)
    if user is None or user.role != "admin":
        return reply(False, "khong_quyen")
    trials = trials_of(service)
    if isinstance(event, Start):
        loi = await asyncio.to_thread(trials.start, service, user, event.text)
        if loi is not None:
            return reply(False, loi)
    return reply(True, None, trials.snapshot(service))
