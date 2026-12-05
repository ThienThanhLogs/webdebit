"""Ô chat hỏi đáp trên web (HOI-WEB-01, specs/hoi-web.md): API nhận câu hỏi của người đang mở web, chuyển cho bộ não bot
(ZALO-BOT-01) qua socket kênh web, rồi trình duyệt hỏi lại kết quả theo mã.

- `GET /api/v7/hoi` → `{"bat": bool}`: login này được hỏi không; giữ 60 giây mỗi login. Không nối được bộ não là false.
- `POST /api/v7/hoi` `{"cau_hoi": "…"}` → `{"ma": "<16 hex>"}` ngay; một luồng nền chờ bộ não trả lời.
- `GET /api/v7/hoi/tra-loi?ma=…` → chờ tối đa 15 giây: `{"xong": false}` hoặc kết quả; trả xong thì mã bị bỏ. Kết quả có thêm `man`
  khi bộ não kèm một màn (HOI-MAN-01 mục 4): API kiểm lại khuôn (`clean_man`), sai khuôn thì bỏ màn, câu trả lời chữ vẫn về.
- `POST /api/v7/hoi/bao-sai` `{"ma": "…"}` → `{"da_bao": true}`: nút "Báo sai" dưới một câu đã trả lời (chốt 4/12/2026). Chỉ login đã
  hỏi, trong một ngày sau khi nhận câu trả lời; bộ não ghi nhật ký để xem lại. Bấm lần nữa không gửi lại.

Login là người API đã giải (ACCESS-01), không lấy từ thân yêu cầu. Câu hỏi và câu trả lời chỉ nằm trong RAM tới khi trình duyệt
lấy, tối đa 10 phút; khởi động lại API là mất (trang báo hỏi lại). Nhật ký hỏi đáp là của bộ não. Không đụng DB hay sổ.
"""

from __future__ import annotations

import json
import os
import re
import secrets
import socket
import sys
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from urllib.parse import parse_qs

from v7_api_validate import ApiError

PATH = "/api/v7/hoi"
ANSWER_PATH = "/api/v7/hoi/tra-loi"
FLAG_PATH = "/api/v7/hoi/bao-sai"
SOCKET_ENV = "WEBDEBIT_HOI_SOCKET"
SOCKET_FILE = "/run/v7-zalo-web/web.sock"
MAX_QUESTION = 1000
MAX_PER_LOGIN = 3            # như bộ não: mỗi người tối đa 3 câu chờ
MAX_JOBS = 20                # cả máy; RAM và luồng nền có trần
MAX_WAITERS = 10             # yêu cầu đang chờ kết quả cùng lúc (mỗi cái giữ một luồng HTTP tối đa WAIT_SECONDS)
KEEP_SECONDS = 600
WAIT_SECONDS = 15
STATUS_TTL = 60
CONNECT_SECONDS = 2
PING_SECONDS = 3
ANSWER_SECONDS = 300         # bộ não: 90 giây mỗi câu, câu sau chờ câu trước của cùng người
FLAG_KEEP_SECONDS = 86_400   # mã câu đã trả lời còn báo sai được một ngày (khung chat giữ lịch sử tới khi đóng tab)
MAX_ANSWERED = 500           # trần RAM của các mã đó; quá thì bỏ mã cũ nhất
MAX_REPLY_BYTES = 262_144      # câu trả lời tối đa 8000 chữ cộng màn tối đa 50 dòng × 6 ô (HOI-MAN-01)
MA = re.compile(r"^[0-9a-f]{16}$")
OUTCOME = re.compile(r"^[a-z_]{1,40}$")
# Nút "Mở trang": chỉ trang .html của chính web, không có giao thức, không "//", không khoảng trắng hay ký tự HTML.
LINK = re.compile(r"^/[a-z0-9-]+\.html(\?[A-Za-z0-9_.~%&=+-]*)?$")
LOST = "Bot hỏi đáp đang tắt hoặc vừa khởi động lại, chưa tra được. Bạn hỏi lại sau ít phút."
# Màn của bot (HOI-MAN-01 mục 4, khuôn ở tools/zalo_bot/man.py): kiểu cột và trần, khớp bộ não.
MAN_KIEU = frozenset({"chu", "tien", "so", "ngay"})
MAN_ROWS = {"bang": 50, "cot": 12}
MAN_COLUMNS = 6
MAN_CARDS = 4

Transport = Callable[[dict, float], dict]


def unix_transport(path: str) -> Transport:
    """Một yêu cầu một kết nối: gửi một dòng JSON, đọc một dòng JSON. Lỗi nối, quá hạn, thân hỏng đều ném `OSError`/`ValueError`."""

    def send(payload: dict, timeout: float) -> dict:
        family = getattr(socket, "AF_UNIX", None)
        if family is None:
            raise OSError("no unix socket")   # máy dev Windows: không có bộ não, nút không hiện
        with socket.socket(family, socket.SOCK_STREAM) as sock:
            sock.settimeout(CONNECT_SECONDS)
            sock.connect(path)
            sock.settimeout(timeout)
            sock.sendall((json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8"))
            data = b""
            while not data.endswith(b"\n"):
                chunk = sock.recv(8192)
                if not chunk:
                    break
                data += chunk
                if len(data) > MAX_REPLY_BYTES:
                    raise ValueError("reply too large")
        reply = json.loads(data)
        if not isinstance(reply, dict):
            raise ValueError("reply shape")
        return reply

    return send


def _man_text(value: object, limit: int) -> bool:
    return isinstance(value, str) and bool(value.strip()) and len(value) <= limit


def _man_cell(kieu: str, value: object) -> bool:
    """Ô của màn: null (trống), số nguyên cho cột tiền và số đếm, chữ ngắn cho cột chữ và ngày."""
    if value is None:
        return True
    if kieu in ("tien", "so"):
        return isinstance(value, int) and not isinstance(value, bool) and abs(value) < 10**15
    return _man_text(value, 200)


def _man_head(item: object) -> bool:
    return (isinstance(item, dict) and set(item) == {"nhan", "kieu"} and _man_text(item["nhan"], 40)
            and item["kieu"] in MAN_KIEU)


def clean_man(man: object) -> dict | None:
    """Màn bộ não gửi kèm câu trả lời → bản giữ đúng khuôn, hay None (không có hoặc sai khuôn: chỉ bỏ màn). Trang vẽ ô bằng
    textContent; ở đây chặn để một bộ não hỏng không đẩy được dữ liệu lạ hay quá lớn ra trình duyệt."""
    if not isinstance(man, dict) or not _man_text(man.get("tieu_de"), 80):
        return None
    source, link = man.get("nguon"), man.get("mo")
    if not (source is None or _man_text(source, 200)) or not (link is None or isinstance(link, str)):
        return None
    base = {"loai": man.get("loai"), "tieu_de": man["tieu_de"], "nguon": source,
            "mo": link if isinstance(link, str) and len(link) <= 500 and LINK.fullmatch(link) else None}
    if man.get("loai") in MAN_ROWS and set(man) == {"loai", "tieu_de", "cot", "dong", "con", "nguon", "mo"}:
        heads, rows, rest = man["cot"], man["dong"], man["con"]
        width = 2 if man["loai"] == "cot" else None
        if (not isinstance(heads, list) or not 1 <= len(heads) <= MAN_COLUMNS or (width and len(heads) != width)
                or not all(_man_head(head) for head in heads)):
            return None
        if not isinstance(rows, list) or len(rows) > MAN_ROWS[man["loai"]] or not all(
                isinstance(row, list) and len(row) == len(heads) and all(_man_cell(head["kieu"], cell) for head, cell in zip(heads, row, strict=True))
                for row in rows):
            return None
        if isinstance(rest, bool) or not isinstance(rest, int) or not 0 <= rest < 10**6:
            return None
        return {**base, "cot": [dict(head) for head in heads], "dong": [list(row) for row in rows], "con": rest}
    if man.get("loai") == "the_so" and set(man) == {"loai", "tieu_de", "o", "nguon", "mo"}:
        cards = man["o"]
        if not isinstance(cards, list) or not 1 <= len(cards) <= MAN_CARDS or not all(
                isinstance(card, dict) and set(card) == {"nhan", "kieu", "gia_tri"} and _man_head({"nhan": card["nhan"], "kieu": card["kieu"]})
                and _man_cell(card["kieu"], card["gia_tri"]) for card in cards):
            return None
        return {**base, "o": [dict(card) for card in cards]}
    return None


def clean_answer(reply: dict, ma: str) -> dict:
    """Dòng trả lời của bộ não → thân cho trình duyệt. Sai khuôn thì `ValueError`: trang nhận câu "hỏi lại"."""
    if not isinstance(reply, dict):
        raise ValueError("answer shape")
    notes = reply.get("notes")
    link = reply.get("link")
    if (reply.get("v") != 1 or reply.get("type") != "web_answer" or reply.get("ref") != ma
            or not isinstance(reply.get("outcome"), str) or not OUTCOME.fullmatch(reply["outcome"])
            or not isinstance(reply.get("text"), str) or not reply["text"].strip() or len(reply["text"]) > 8000
            or not isinstance(notes, list) or len(notes) > 12 or not all(isinstance(note, str) and len(note) <= 500 for note in notes)
            or not (link is None or isinstance(link, str))):
        raise ValueError("answer shape")
    safe_link = link if isinstance(link, str) and len(link) <= 500 and LINK.fullmatch(link) else None
    out = {"ket_qua": reply["outcome"], "tra_loi": reply["text"], "ghi_chu": notes, "mo": safe_link}
    screen = clean_man(reply.get("man")) if reply["outcome"] == "answered" else None
    return {**out, "man": screen} if screen else out


@dataclass
class Answered:
    """Câu đã trả lời xong, giữ để nút "Báo sai" kiểm đúng người hỏi."""
    login: str
    at: float
    flagged: bool = False


@dataclass
class Job:
    ma: str
    login: str
    created: float
    done: threading.Event = field(default_factory=threading.Event)
    result: dict | None = None


class Hoi:
    def __init__(self, transport: Transport | None = None, clock: Callable[[], float] = time.time):
        self.transport = transport or unix_transport(os.environ.get(SOCKET_ENV) or SOCKET_FILE)
        self.clock = clock
        self.lock = threading.Lock()
        self.jobs: dict[str, Job] = {}
        self.status_cache: dict[str, tuple[float, bool]] = {}
        self.answered: dict[str, Answered] = {}
        self.waiters = threading.BoundedSemaphore(MAX_WAITERS)

    def status(self, login: str) -> dict:
        now = self.clock()
        with self.lock:
            held = self.status_cache.get(login)
        if held is not None and now - held[0] < STATUS_TTL:
            return {"bat": held[1]}
        try:
            reply = self.transport({"v": 1, "type": "web_ping", "login": login}, PING_SECONDS)
            on = reply.get("type") == "web_pong" and reply.get("bat") is True
        except (OSError, ValueError):
            on = False
        with self.lock:
            self.status_cache[login] = (now, on)
        return {"bat": on}

    def _prune(self, now: float) -> None:
        for ma in [ma for ma, job in self.jobs.items() if now - job.created > KEEP_SECONDS]:
            del self.jobs[ma]
        for ma in [ma for ma, done in self.answered.items() if now - done.at > FLAG_KEEP_SECONDS]:
            del self.answered[ma]
        for ma in list(self.answered)[:max(len(self.answered) - MAX_ANSWERED, 0)]:   # dict giữ thứ tự thêm: cũ nhất trước
            del self.answered[ma]

    def post(self, raw: bytes, login: str) -> tuple[int, dict]:
        try:
            body = json.loads(raw)
        except (ValueError, UnicodeDecodeError):
            body = None
        question = body.get("cau_hoi") if isinstance(body, dict) and set(body) == {"cau_hoi"} else None
        question = question.strip() if isinstance(question, str) else ""
        if not question or len(question) > MAX_QUESTION:
            raise ApiError(400, "HOI_SAI", f"Câu hỏi trống hoặc dài quá {MAX_QUESTION} chữ.")
        now = self.clock()
        with self.lock:
            self._prune(now)
            waiting = [job for job in self.jobs.values() if not job.done.is_set()]
            if sum(job.login == login for job in waiting) >= MAX_PER_LOGIN:
                raise ApiError(429, "HOI_DANG_TRA", "Đang tra 3 câu của bạn. Đợi xong rồi hỏi tiếp.")
            if len(waiting) >= MAX_JOBS:
                raise ApiError(503, "HOI_QUA_TAI", "Nhiều người đang hỏi. Đợi chút rồi hỏi lại.")
            job = Job(secrets.token_hex(8), login, now)
            self.jobs[job.ma] = job
        threading.Thread(target=self._run, args=(job, question), name="hoi-web", daemon=True).start()
        return 200, {"ma": job.ma}

    def _run(self, job: Job, question: str) -> None:
        try:
            reply = self.transport({"v": 1, "type": "web_ask", "ref": job.ma, "login": job.login, "text": question}, ANSWER_SECONDS)
            job.result = clean_answer(reply, job.ma)
        except Exception as exc:  # noqa: BLE001  lỗi lạ cũng phải để lại kết quả: answer() đọc job.result ngay khi done bật
            if not isinstance(exc, (OSError, ValueError)):
                print(f"Hỏi đáp: lượt hỏi dừng vì lỗi {type(exc).__name__}", file=sys.stderr, flush=True)
            with self.lock:
                self.status_cache.pop(job.login, None)   # lần mở trang sau hỏi lại bộ não có còn chạy không
            job.result = {"ket_qua": "loi", "tra_loi": LOST, "ghi_chu": [], "mo": None}
        finally:
            job.done.set()

    def answer(self, query: str, login: str) -> tuple[int, dict]:
        try:
            params = parse_qs(query, keep_blank_values=True, max_num_fields=2)
        except ValueError:   # quá 2 trường: parse_qs ném, không để thành lỗi 500
            params = {}
        values = params.get("ma", [])
        if set(params) != {"ma"} or len(values) != 1 or not MA.fullmatch(values[0]):
            raise ApiError(400, "HOI_SAI", "Mã câu hỏi không hợp lệ.")
        with self.lock:
            self._prune(self.clock())
            job = self.jobs.get(values[0])
        if job is None or job.login != login:
            raise ApiError(404, "HOI_KHONG_CO", "Không còn câu hỏi này. Bạn hỏi lại nhé.")
        if not job.done.is_set():
            if not self.waiters.acquire(blocking=False):
                return 200, {"xong": False}   # nhiều người cùng chờ: trả ngay, trang hỏi lại
            try:
                job.done.wait(WAIT_SECONDS)
            finally:
                self.waiters.release()
        if not job.done.is_set():
            return 200, {"xong": False}
        with self.lock:
            self.jobs.pop(job.ma, None)
            if job.result.get("ket_qua") == "answered":
                self.answered[job.ma] = Answered(job.login, self.clock())
                self._prune(self.clock())
        return 200, {"xong": True, **job.result}

    def flag(self, raw: bytes, login: str) -> tuple[int, dict]:
        """Nút "Báo sai": chỉ mã của câu đã trả lời cho chính login này. Gửi bộ não một lần; bộ não không nhận thì cho bấm lại."""
        try:
            body = json.loads(raw)
        except (ValueError, UnicodeDecodeError):
            body = None
        ma = body.get("ma") if isinstance(body, dict) and set(body) == {"ma"} else None
        if not isinstance(ma, str) or not MA.fullmatch(ma):
            raise ApiError(400, "HOI_SAI", "Mã câu trả lời không hợp lệ.")
        with self.lock:
            self._prune(self.clock())
            done = self.answered.get(ma)
            if done is None or done.login != login:
                raise ApiError(404, "HOI_KHONG_CO", "Câu trả lời này đã cũ hoặc máy chủ vừa khởi động lại, không báo được nữa.")
            if done.flagged:
                return 200, {"da_bao": True}
            done.flagged = True   # giữ chỗ: hai lần bấm cùng lúc chỉ gửi bộ não một lần
        try:
            reply = self.transport({"v": 1, "type": "web_flag", "ref": ma, "login": login}, PING_SECONDS)
            ok = reply.get("type") == "web_flagged" and reply.get("ref") == ma and reply.get("ok") is True
        except (OSError, ValueError):
            ok = False
        if not ok:
            done.flagged = False
            raise ApiError(503, "HOI_BAO_SAI_LOI", "Chưa báo được. Bạn bấm Báo sai lại sau ít phút.")
        return 200, {"da_bao": True}


HOI = Hoi()
