"""Ô chat hỏi đáp trên web (HOI-WEB-01, specs/hoi-web.md): API nhận câu hỏi của người đang mở web, chuyển cho bộ não bot
(ZALO-BOT-01) qua socket kênh web, rồi trình duyệt hỏi lại kết quả theo mã.

- `GET /api/v7/hoi` → `{"bat": bool}`: login này được hỏi không; giữ 60 giây mỗi login. Không nối được bộ não là false.
- `POST /api/v7/hoi` `{"cau_hoi": "…"[, "cuoc": "<16 hex>"][, "model": "nhanh"|"ky"]}` → `{"ma": "<16 hex>"}` ngay; một luồng
  nền chờ bộ não trả lời. `cuoc` là mã cuộc trang Hỏi đáp đặt (HOI-MAN-01 mục 7, v7_hoi_cuoc): bộ não giữ ngữ cảnh theo cuộc và
  ghi lượt vào cuộc đó. `model` là mức model quản lý chọn (HOI-MAN-01 mục 8): chỉ chuyển cho bộ não khi người hỏi là quản lý.
  `anh` `{"loai": "image/jpeg", "du_lieu": "<base64>"}` là ảnh gửi kèm (HOI-MAN-01 mục 9): kiểm rồi chuyển, không giữ, không ghi.
- `GET /api/v7/hoi/tra-loi?ma=…` → chờ tối đa 15 giây: `{"xong": false}` hoặc kết quả; trả xong thì mã bị bỏ. Kết quả có thêm `man`
  khi bộ não kèm một màn (HOI-MAN-01 mục 4): API kiểm lại khuôn (`clean_man`), sai khuôn thì bỏ màn, câu trả lời chữ vẫn về.
  Thêm `&buoc=N` (số bước trang đã thấy): có bước tra mới hơn thì trả ngay `{"xong": false, "buoc": [...]}`, tên mọi công cụ bot đã
  gọi theo thứ tự, để trang hiện dần từng bước như khung chat của Claude Code (6/12/2026). Kết quả xong có `buoc` khi bot có gọi.
  Thêm `&nghi=M` (số đoạn nghĩ trang đã thấy, HOI-MAN-01 mục 6): có đoạn mới hơn thì cũng trả ngay, kèm `"nghi": [{"sau", "chu"}]`
  (`sau` là số bước đã có lúc đoạn về, để trang đặt đúng chỗ). Bộ não đã che số trong `chu`; API chỉ cắt theo trần.
  Kết quả có thêm `viec` khi bot soạn phiếu thu nháp (HOI-LAM-01 mục 1): 1-4 phiếu, API kiểm lại khuôn (`clean_viec`), phiếu sai
  khuôn thì bỏ; phiếu chỉ để trang điền sẵn khung Ghi phiếu thu của Sổ khách, API không ghi gì. Và `mo_them` khi bot đặt nút
  mở đúng chỗ (HOI-LAM-01 mục 4): 1-3 nút `{"nhan", "link"}`, link qua cùng luật với `mo` (`clean_mo_them`).
  Kết quả của quản lý có thêm `chi_phi` `{"cau", "hom_nay", "tran"}` (nano-USD) và `model` khi bộ não gửi; người dùng không thấy.
- `POST /api/v7/hoi/bao-sai` `{"ma": "…"}` → `{"da_bao": true}`: nút "Báo sai" dưới một câu đã trả lời (chốt 4/12/2026). Chỉ login đã
  hỏi, trong một ngày sau khi nhận câu trả lời; bộ não ghi nhật ký để xem lại. Bấm lần nữa không gửi lại.

Login là người API đã giải (ACCESS-01), không lấy từ thân yêu cầu. Câu hỏi và câu trả lời chỉ nằm trong RAM tới khi trình duyệt
lấy, tối đa 10 phút; khởi động lại API là mất (trang báo hỏi lại). Nhật ký hỏi đáp là của bộ não. Không đụng DB hay sổ.
"""

from __future__ import annotations

import base64
import binascii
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
from v7_hoi_man import LINK, clean_man
from v7_hoi_viec import clean_mo_them, clean_viec

PATH = "/api/v7/hoi"
ANSWER_PATH = "/api/v7/hoi/tra-loi"
FLAG_PATH = "/api/v7/hoi/bao-sai"
SOCKET_ENV = "WEBDEBIT_HOI_SOCKET"
SOCKET_FILE = "/run/v7-zalo-web/web.sock"
MAX_QUESTION = 1000
# Ảnh gửi kèm (HOI-MAN-01 mục 9): trang đã thu nhỏ thành JPEG; trần như bộ não (tools/zalo_bot/doc_anh.py, tầng web không import).
IMAGE_KIND = "image/jpeg"
MAX_IMAGE_BYTES = 1_500_000
MAX_IMAGE_B64 = (MAX_IMAGE_BYTES + 2) // 3 * 4
MAX_BODY = MAX_IMAGE_B64 + 8192   # thân POST /api/v7/hoi: câu hỏi, mã cuộc, mức model và một ảnh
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
MAX_REPLY_BYTES = 327_680      # câu trả lời tối đa 8000 chữ, màn tối đa 50 dòng × 6 ô (HOI-MAN-01), phần nghĩ tối đa 6000 chữ
MAX_STEPS = 40               # bước tra hiện dần mỗi câu (bộ não chặn số lần gọi công cụ thấp hơn)
THINK = "nghi"               # dòng `web_step` tên này mang `chu`: một đoạn nghĩ, không phải bước tra (HOI-MAN-01 mục 6)
MAX_THINKS = 24              # đoạn nghĩ mỗi câu, như bộ não
MAX_THINK_CHARS = 1000       # mỗi đoạn
MAX_THINK_TOTAL = 6000       # cả câu
MA = re.compile(r"^[0-9a-f]{16}$")
CHAT = re.compile(r"^[0-9a-f]{16}$")   # mã cuộc trang Hỏi đáp đặt (HOI-MAN-01 mục 7)
TIERS = ("nhanh", "ky")               # mức model quản lý chọn được (HOI-MAN-01 mục 8); không gửi là "Thường"
MODEL_NAME = re.compile(r"^[a-z0-9-]{0,40}$")
MAX_NANO = 10**15                     # trần một số tiền nano-USD (một triệu USD): số lớn hơn là dòng hỏng
OUTCOME = re.compile(r"^[a-z_]{1,40}$")
TOOL = re.compile(r"^[a-z_]{1,40}$")
SEEN = re.compile(r"^\d{1,2}$")
LOST = "Bot hỏi đáp đang tắt hoặc vừa khởi động lại, chưa tra được. Bạn hỏi lại sau ít phút."

Transport = Callable[..., dict]   # transport(payload, timeout, on_step=None) → dòng trả lời của bộ não; on_step(tool[, chu])


def read_lines(sock: socket.socket, deadline: float, limit: int | None = None):
    """Các dòng bộ não gửi trên một kết nối, tới khi nó đóng. Quá `deadline` (giờ monotonic) thì `TimeoutError`; cả kết nối quá
    `limit` byte (mặc định `MAX_REPLY_BYTES`; ảnh trang Bot Zalo dùng trần riêng) thì `ValueError`."""
    limit = MAX_REPLY_BYTES if limit is None else limit
    buffer, total = b"", 0
    while True:
        cut = buffer.find(b"\n")
        if cut >= 0:
            yield buffer[:cut]
            buffer = buffer[cut + 1:]
            continue
        left = deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError("hoi")
        sock.settimeout(left)
        chunk = sock.recv(8192)
        if not chunk:
            if buffer:
                yield buffer
            return
        total += len(chunk)
        if total > limit:
            raise ValueError("reply too large")
        buffer += chunk


def unix_transport(path: str) -> Transport:
    """Một yêu cầu một kết nối: gửi một dòng JSON, đọc tới dòng trả lời. Trước dòng đó bộ não có thể gửi các dòng `web_step`
    (khi câu hỏi có `buoc`): tên công cụ hợp khuôn thì gọi `on_step(tool)`, đoạn nghĩ (`tool` là `THINK`, có `chu`) thì
    `on_step(THINK, chu)`, sai thì bỏ. Lỗi nối, quá hạn (cả lượt, không phải mỗi lần đọc), thân hỏng đều ném `OSError`/`ValueError`."""

    def send(payload: dict, timeout: float, on_step: Callable[..., None] | None = None, limit: int | None = None) -> dict:
        family = getattr(socket, "AF_UNIX", None)
        if family is None:
            raise OSError("no unix socket")   # máy dev Windows: không có bộ não, nút không hiện
        deadline = time.monotonic() + timeout
        with socket.socket(family, socket.SOCK_STREAM) as sock:
            sock.settimeout(CONNECT_SECONDS)
            sock.connect(path)
            sock.settimeout(timeout)
            sock.sendall((json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8", "replace"))   # nửa emoji thành "?"
            for raw in read_lines(sock, deadline, limit):
                reply = json.loads(raw)
                if not isinstance(reply, dict):
                    raise ValueError("reply shape")
                if reply.get("type") != "web_step":
                    return reply
                tool, chu = reply.get("tool"), reply.get("chu")
                if on_step is None or reply.get("ref") != payload.get("ref") or not isinstance(tool, str) or not TOOL.fullmatch(tool):
                    continue
                if tool != THINK:
                    on_step(tool)
                elif isinstance(chu, str):
                    on_step(tool, chu)
        raise ValueError("no reply")

    return send


def chat_field(body: dict) -> dict:
    """Trường `cuoc` (mã cuộc, tùy chọn) của thân yêu cầu → `{"cuoc": …}` cho dòng gửi bộ não; sai khuôn thì lỗi 400."""
    if "cuoc" not in body:
        return {}
    value = body["cuoc"]
    if not isinstance(value, str) or not CHAT.fullmatch(value):
        raise ApiError(400, "CUOC_SAI", "Mã cuộc hỏi không hợp lệ.")
    return {"cuoc": value}


def model_field(body: dict, admin: bool) -> dict:
    """Trường `model` (mức model, tùy chọn) → `{"model": …}` cho dòng gửi bộ não. Sai khuôn thì lỗi 400; người hỏi không phải quản
    lý thì bỏ (trang của họ không có ô chọn)."""
    if "model" not in body:
        return {}
    if body["model"] not in TIERS:
        raise ApiError(400, "MODEL_SAI", "Mức model không hợp lệ.")
    return {"model": body["model"]} if admin else {}


def image_field(body: dict) -> dict:
    """Trường `anh` (ảnh gửi kèm, tùy chọn) → `{"anh": …}` cho dòng gửi bộ não. Không phải JPEG base64 dưới trần thì lỗi 400.
    API không giữ ảnh: dòng gửi đi là xong, không ghi nhật ký."""
    if "anh" not in body:
        return {}
    raw = body["anh"]
    data = raw.get("du_lieu") if isinstance(raw, dict) and set(raw) == {"loai", "du_lieu"} and raw.get("loai") == IMAGE_KIND else None
    ok = isinstance(data, str) and 0 < len(data) <= MAX_IMAGE_B64
    try:
        ok = ok and base64.b64decode(data, validate=True).startswith(b"\xff\xd8\xff")
    except (binascii.Error, ValueError):
        ok = False
    if not ok:
        raise ApiError(400, "ANH_SAI", "Ảnh gửi kèm không đọc được. Chọn lại ảnh (PNG, JPG) rồi gửi.")
    return {"anh": {"loai": IMAGE_KIND, "du_lieu": data}}


def clean_cost(raw: object) -> dict | None:
    """`chi_phi` của bộ não → `{"cau", "hom_nay", "tran", "model"}` đúng khuôn, hay None (bỏ, câu trả lời vẫn về)."""
    if not isinstance(raw, dict) or set(raw) != {"cau", "hom_nay", "tran", "model"}:
        return None
    if not all(type(raw[key]) is int and 0 <= raw[key] <= MAX_NANO for key in ("cau", "hom_nay", "tran")):
        return None
    if not isinstance(raw["model"], str) or not MODEL_NAME.fullmatch(raw["model"]):
        return None
    return {key: raw[key] for key in ("cau", "hom_nay", "tran", "model")}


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
    answered = reply["outcome"] == "answered"
    screen = clean_man(reply.get("man")) if answered else None
    drafts = clean_viec(reply.get("viec")) if answered else None   # phiếu thu nháp (HOI-LAM-01 mục 1)
    opens = clean_mo_them(reply.get("mo_them")) if answered else None   # nút mở đúng chỗ (HOI-LAM-01 mục 4)
    cost = clean_cost(reply.get("chi_phi"))
    return {**out, **({"man": screen} if screen else {}), **({"viec": drafts} if drafts else {}),
            **({"mo_them": opens} if opens else {}), **({"chi_phi": cost} if cost else {})}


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
    steps: list[str] = field(default_factory=list)          # tên công cụ bot đã gọi, theo thứ tự (bước tra hiện dần)
    thinks: list[dict] = field(default_factory=list)        # đoạn nghĩ {"sau": số bước lúc đó, "chu": chữ đã che số}
    changed: threading.Condition = field(default_factory=threading.Condition)

    def step(self, tool: str, chu: str | None = None) -> None:
        """Một dòng `web_step` của bộ não: tên công cụ, hay đoạn nghĩ (`tool` là `THINK`, có `chu`)."""
        with self.changed:
            if tool == THINK:
                self._think(chu)
            elif len(self.steps) < MAX_STEPS:
                self.steps.append(tool)
            self.changed.notify_all()

    def _think(self, chu: object) -> None:
        text = chu.strip()[:MAX_THINK_CHARS] if isinstance(chu, str) else ""
        used = sum(len(held["chu"]) for held in self.thinks)
        if text and len(self.thinks) < MAX_THINKS and used + len(text) <= MAX_THINK_TOTAL:
            self.thinks.append({"sau": len(self.steps), "chu": text})

    def finish(self, result: dict) -> None:
        with self.changed:
            self.result = result
            self.done.set()
            self.changed.notify_all()

    def wait(self, seen: int | None, seconds: float, thought: int | None = None) -> None:
        """Chờ xong, hoặc (khi trang báo đã thấy `seen` bước, `thought` đoạn nghĩ) tới khi có bước hay đoạn mới hơn. Trang không
        báo `thought` (bản cũ) thì đoạn nghĩ không đánh thức: trang đó không biết đã thấy, sẽ hỏi lại liên tục."""
        with self.changed:
            self.changed.wait_for(lambda: self.done.is_set() or (seen is not None and len(self.steps) > seen)
                                  or (thought is not None and len(self.thinks) > thought), seconds)

    def waiting(self, seen: int | None, thought: int | None = None) -> dict:
        with self.changed:
            return {"xong": False, **({"buoc": list(self.steps)} if seen is not None else {}),
                    **({"nghi": [dict(held) for held in self.thinks]} if thought is not None else {})}

    def shown(self) -> dict:
        """Phần bước và nghĩ đi kèm kết quả xong (chỉ khi có)."""
        with self.changed:
            return {**({"buoc": list(self.steps)} if self.steps else {}),
                    **({"nghi": [dict(held) for held in self.thinks]} if self.thinks else {})}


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

    def post(self, raw: bytes, login: str, admin: bool = False) -> tuple[int, dict]:
        try:
            body = json.loads(raw)
        except (ValueError, UnicodeDecodeError):
            body = None
        shaped = isinstance(body, dict) and "cau_hoi" in body and set(body) <= {"cau_hoi", "cuoc", "model", "anh"}
        question = body.get("cau_hoi") if shaped else None
        question = question.strip() if isinstance(question, str) else ""
        if not question or len(question) > MAX_QUESTION:
            raise ApiError(400, "HOI_SAI", f"Câu hỏi trống hoặc dài quá {MAX_QUESTION} chữ.")
        return self.start(login, {"type": "web_ask", "text": question, **chat_field(body), **model_field(body, admin),
                                  **image_field(body)})

    def start(self, login: str, message: dict) -> tuple[int, dict]:
        """Một lượt chờ bộ não trả `web_answer`: câu hỏi (`web_ask`) hay mở màn đã ghim (`web_open`, v7_hoi_ghim). Trả mã ngay."""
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
        threading.Thread(target=self._run, args=(job, message), name="hoi-web", daemon=True).start()
        return 200, {"ma": job.ma}

    def _run(self, job: Job, message: dict) -> None:
        result = None
        try:
            reply = self.transport({"v": 1, **message, "ref": job.ma, "login": job.login, "buoc": True}, ANSWER_SECONDS,
                                   on_step=job.step)
            result = clean_answer(reply, job.ma)
        except Exception as exc:  # noqa: BLE001  lỗi lạ cũng phải để lại kết quả: answer() đọc job.result ngay khi done bật
            if not isinstance(exc, (OSError, ValueError)):
                print(f"Hỏi đáp: lượt hỏi dừng vì lỗi {type(exc).__name__}", file=sys.stderr, flush=True)
            with self.lock:
                self.status_cache.pop(job.login, None)   # lần mở trang sau hỏi lại bộ não có còn chạy không
        finally:
            job.finish(result if result is not None else {"ket_qua": "loi", "tra_loi": LOST, "ghi_chu": [], "mo": None})

    def answer(self, query: str, login: str, admin: bool = False) -> tuple[int, dict]:
        try:
            params = parse_qs(query, keep_blank_values=True, max_num_fields=4)
        except ValueError:   # quá 4 trường: parse_qs ném, không để thành lỗi 500
            params = {}
        values, seen_raw, thought_raw = params.get("ma", []), params.get("buoc"), params.get("nghi")
        if (set(params) - {"buoc", "nghi"} != {"ma"} or len(values) != 1 or not MA.fullmatch(values[0])
                or any(raw is not None and (len(raw) != 1 or not SEEN.fullmatch(raw[0])) for raw in (seen_raw, thought_raw))):
            raise ApiError(400, "HOI_SAI", "Mã câu hỏi không hợp lệ.")
        seen = int(seen_raw[0]) if seen_raw else None
        thought = int(thought_raw[0]) if thought_raw else None
        with self.lock:
            self._prune(self.clock())
            job = self.jobs.get(values[0])
        if job is None or job.login != login:
            raise ApiError(404, "HOI_KHONG_CO", "Không còn câu hỏi này. Hỏi lại.")
        if not job.done.is_set():
            if not self.waiters.acquire(blocking=False):
                return 200, job.waiting(seen, thought)   # nhiều người cùng chờ: trả ngay, trang hỏi lại
            try:
                job.wait(seen, WAIT_SECONDS, thought)
            finally:
                self.waiters.release()
        if not job.done.is_set():
            return 200, job.waiting(seen, thought)
        with self.lock:
            self.jobs.pop(job.ma, None)
            if job.result.get("ket_qua") == "answered":
                self.answered[job.ma] = Answered(job.login, self.clock())
                self._prune(self.clock())
        shown = {key: value for key, value in job.result.items() if admin or key != "chi_phi"}   # chi phí chỉ đưa quản lý
        return 200, {"xong": True, **shown, **job.shown()}

    def flag(self, raw: bytes, login: str) -> tuple[int, dict]:
        """Nút "Báo sai": chỉ mã của câu đã trả lời cho chính login này. Gửi bộ não một lần; bộ não không nhận thì cho bấm lại."""
        try:
            body = json.loads(raw)
        except (ValueError, UnicodeDecodeError):
            body = None
        ma = body.get("ma") if isinstance(body, dict) and set(body) == {"ma"} else None
        if not isinstance(ma, str) or not MA.fullmatch(ma):
            raise ApiError(400, "HOI_SAI", "Mã câu trả lời không hợp lệ.")
        gone = ApiError(404, "HOI_KHONG_CO", "Câu trả lời này đã cũ (quá một ngày), không báo được nữa.")
        with self.lock:
            self._prune(self.clock())
            done, job = self.answered.get(ma), self.jobs.get(ma)
            if job is not None or (done is not None and done.login != login):   # đang tra dở, hay mã của login khác
                raise gone
            if done is not None and done.flagged:
                return 200, {"da_bao": True}
            if done is not None:
                done.flagged = True   # giữ chỗ: hai lần bấm cùng lúc chỉ gửi bộ não một lần
        # Không thấy mã trong RAM (API vừa khởi động lại sau Deploy hao): bộ não tự kiểm mã là câu của login này trong nhật ký.
        try:
            reply = self.transport({"v": 1, "type": "web_flag", "ref": ma, "login": login}, PING_SECONDS)
            fits = reply.get("type") == "web_flagged" and reply.get("ref") == ma
            ok, missing = fits and reply.get("ok") is True, fits and reply.get("ok") is False and reply.get("loi") == "khong_co"
        except (OSError, ValueError, AttributeError):
            ok = missing = False
        if not ok:
            if done is not None:
                done.flagged = False
            if missing:
                raise gone
            raise ApiError(503, "HOI_BAO_SAI_LOI", "Chưa báo được. Bạn bấm Báo sai lại sau ít phút.")
        return 200, {"da_bao": True}


HOI = Hoi()
