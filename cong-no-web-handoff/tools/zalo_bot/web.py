"""Kênh web của bộ não (HOI-WEB-01, specs/hoi-web.md): API web hỏi thay người đang mở web, qua một socket riêng.

Mỗi yêu cầu một kết nối, mỗi chiều một dòng JSON:

    API → bộ não  {"v":1,"type":"web_ping","login":"…"}
    bộ não → API  {"v":1,"type":"web_pong","bat":true}
    API → bộ não  {"v":1,"type":"web_ask","ref":"<16 hex>","login":"…","text":"…"[,"buoc":true][,"cuoc":"…"][,"model":"nhanh"|"ky"]
                   [,"anh":{"loai":"image/jpeg","du_lieu":"<base64>"}]}   (ảnh kèm, HOI-MAN-01 mục 9: đọc trước, không lưu)
    bộ não → API  {"v":1,"type":"web_step","ref":"…","tool":"<tên công cụ>"}   (0..n dòng, chỉ khi có "buoc": true)
    bộ não → API  {"v":1,"type":"web_step","ref":"…","tool":"nghi","chu":"…"}   (phần nghĩ, xen giữa các bước)
    bộ não → API  {"v":1,"type":"web_answer","ref":"…","outcome":"…","text":"…","notes":["…"],"link":"/…"|null[,"man":{…}]
                   [,"viec":[phiếu nháp, …]][,"mo_them":[{"nhan":"…","link":"/…"}, …]]
                   [,"chi_phi":{"cau":n,"hom_nay":n,"tran":n,"model":"…"}]}   (tiền nano-USD; API chỉ đưa quản lý, HOI-MAN-01 mục 8)
    API → bộ não  {"v":1,"type":"web_flag","ref":"<16 hex>","login":"…"}
    bộ não → API  {"v":1,"type":"web_flagged","ref":"…","ok":true|false[,"loi":"khong_co"]}

`man` (HOI-MAN-01 mục 4) chỉ có khi câu `answered` kèm một màn của công cụ `dung_man` (khuôn ở `man.py`); kênh web luôn có công cụ
này, kênh Zalo không. `viec` (HOI-LAM-01 mục 1) cũng vậy: 1-4 phiếu thu nháp của công cụ `phieu_thu_nhap` (khuôn ở `phieu_nhap.py`);
`mo_them` (HOI-LAM-01 mục 4): 1-3 nút mở đúng chỗ của công cụ `mo_dung_cho` (khuôn ở `mo_cho.py`).

`web_step` (6/12/2026): mỗi lần vòng model gọi một công cụ, bộ não gửi ngay tên công cụ đó để trang hiện dần các bước tra như khung
chat của Claude Code; chỉ tên, không tham số hay kết quả. Tối đa `MAX_STEPS` dòng mỗi câu.

Phần nghĩ (HOI-MAN-01 mục 6): bản tóm tắt chữ nghĩ của model đi trên cùng dòng `web_step`, tên `nghi` cộng `chu` (đã che số ở
`nghi.clean`), đúng chỗ giữa các bước; tối đa `MAX_THINKS` đoạn và `MAX_THINK_CHARS` chữ mỗi câu. API cũ coi đó là một bước
tên lạ, nên đổi bản không hỏng câu nào.

Ghim màn (HOI-MAN-01 mục 5) đi cùng socket: `web_pins`, `web_pin`, `web_unpin`, `web_open` (cũng nhận `buoc`, báo từng lần tra
lại); khuôn và cách làm ở `ghim.py`.

Lịch sử cuộc hỏi (HOI-MAN-01 mục 7): `web_ask` và `web_open` nhận thêm `"cuoc":"<16 hex>"` (mã cuộc trang đặt). Có mã thì ngữ
cảnh và kết quả tra của câu trước theo từng cuộc (không theo login), và lượt vừa trả lời được ghi vào cuộc trước khi gửi về;
`web_chats`, `web_chat`, `web_chat_del` đọc, xóa cuộc. Khuôn và cách lưu ở `cuoc.py`. Không có mã (trang cũ) thì như trước.
`noi_*` của trang Nối WeChat (chỉ bộ não bot WeChat dùng): khuôn ở `noi_wechat.py`.
`zalo_tong_quan`, `zalo_cuoc`, `zalo_gui`, `zalo_anh` của trang Bot Zalo (chỉ quản lý): khuôn ở `trang_zalo.py`; `zalo_cau_hong`: `cau_hong.py`.

`web_flag` là nút "Báo sai" dưới một câu trả lời (chốt 4/12/2026): bộ não ghi một dòng nhật ký `outcome: "flagged"` cùng `ref` của
lượt trả lời để xem lại, đếm `web_flagged`. Bộ não tự kiểm mã đó là câu `answered` của chính login này trong nhật ký, trong
`FLAG_KEEP_SECONDS` (không thì `"loi":"khong_co"`): mã câu trong RAM của API mất khi Deploy hao khởi động lại API, nhật ký thì còn.
Mã đã báo rồi thì trả `ok` mà không ghi dòng thứ hai.

Ai nối được socket là khai được login, nên socket nằm trong thư mục chỉ nhóm của API vào được (runbook); kênh Zalo (mã bên
thứ ba) không ở nhóm đó. Dòng sai khuôn thì đóng kết nối, đếm `web_bad_line`, không trả lời.

Kênh web dùng chung với kênh Zalo: vòng model (`model.Answerer`), hạn mức ngày, ngữ cảnh 10 lượt, tối đa 3 câu chờ mỗi người,
nhật ký và bộ đếm của `brain.Service`. Khóa của một người là `web:<login>`, tách khỏi Zalo id.
"""

from __future__ import annotations

import asyncio
import contextlib
import copy
import json
import re
import threading
from dataclasses import dataclass

from . import (
    cau_hong,
    cham_hai_bo,
    cham_van_phong,
    config,
    core,
    cuoc,
    doc_anh,
    ghim,
    loi_dan,
    man_truoc,
    model,
    nghi,
    nhom_zalo,
    noi_wechat,
    protocol,
    thu_loi_dan,
    tools,
    trang_zalo,
)
from .protocol import ProtocolError

REF = re.compile(r"^[0-9a-f]{16}$")
MAX_TEXT_IN = 1000          # API web đã chặn câu dài hơn; bộ não kiểm lại
MAX_STEPS = 40              # dòng `web_step` mỗi câu
FLAG_KEEP_SECONDS = 86_400  # câu trả lời còn báo sai được một ngày, như v7_hoi.FLAG_KEEP_SECONDS
MAX_THINKS = 24             # đoạn nghĩ mỗi câu (dòng `web_step` tên `nghi`, ngoài `MAX_STEPS`)
MAX_THINK_CHARS = 6000      # tổng chữ nghĩ mỗi câu
TOOL_NAME = re.compile(r"^[a-z_]{1,40}$")
ASK_KEYS = {"v", "type", "ref", "login", "text"}
ASK_EXTRA = {"buoc", "cuoc", "model", "anh"}   # tùy chọn: xin bước tra, mã cuộc, mức model (API chỉ gửi cho quản lý), ảnh kèm
# Dòng `web_ask` có ảnh kèm (HOI-MAN-01 mục 9) dài tới chừng 2 MB (base64 của ảnh 1,5 MB); các dòng khác vẫn ngắn.
MAX_LINE = doc_anh.MAX_B64 + 64 * 1024
# Mức model quản lý chọn cho từng câu trên trang Hỏi đáp (HOI-MAN-01 mục 8): (model, mức nghĩ) của bộ trả lời cũ, gọi thẳng
# Anthropic. Hermes web chỉ chạy model trong config.yaml của nó, nên chọn mức nào khác "Thường" là đi bộ trả lời cũ.
TIERS = {"nhanh": ("claude-haiku-5-5", "medium"), "ky": ("claude-opus-5-5", "high")}
MAX_CONTEXTS = 5            # kết quả câu trước (sửa màn) giữ cho 5 cuộc dùng gần nhất mỗi login
READ_SECONDS = 5            # API gửi dòng ngay khi nối; chậm hơn là kết nối lạ
OFF = "Ô hỏi đáp chưa bật cho tài khoản này."
IMAGE_UNREAD = "Bot chưa đọc được ảnh gửi kèm. Gửi lại ảnh, hay gõ số tiền, ngày trong ảnh vào câu hỏi."


@dataclass(frozen=True)
class Ping:
    login: str


@dataclass(frozen=True)
class Ask:
    ref: str
    login: str
    text: str
    steps: bool = False     # API muốn nhận `web_step` trước câu trả lời
    chat: str | None = None  # mã cuộc trên trang Hỏi đáp (cuoc.py); None là trang cũ: ngữ cảnh theo login như trước
    tier: str | None = None  # mức model (`TIERS`); None là "Thường": bộ trả lời đang bật cho login
    image: doc_anh.Image | None = None   # ảnh gửi kèm (đã kiểm); chỉ ở RAM tới khi đọc xong, không ghi đâu cả


@dataclass(frozen=True)
class Flag:
    ref: str
    login: str


def parse(line: bytes) -> (Ping | Ask | Flag | ghim.ListPins | ghim.Pin | ghim.Unpin | ghim.Open | cuoc.ListChats | cuoc.GetChat
                          | cuoc.DeleteChat | trang_zalo.Overview | trang_zalo.ViewChat | trang_zalo.Send | trang_zalo.ViewPhoto
                          | nhom_zalo.ListGroups | nhom_zalo.Toggle | loi_dan.Read | loi_dan.Write | cham_hai_bo.Ask
                          | cham_van_phong.Judge | thu_loi_dan.Read | thu_loi_dan.Start | cau_hong.View
                          | noi_wechat.Mine | noi_wechat.Everyone | noi_wechat.Allow):
    """Một dòng từ API → `Ping`, `Ask` hoặc `Flag`. Sai khuôn: `ProtocolError` với mã ngắn, không chứa dữ liệu của dòng."""
    if len(line) > MAX_LINE:
        raise ProtocolError("line_too_long")
    try:
        data = json.loads(line)
    except (ValueError, UnicodeDecodeError):
        raise ProtocolError("bad_json") from None
    if not isinstance(data, dict) or data.get("v") != protocol.VERSION:
        raise ProtocolError("bad_version")
    login = data.get("login")
    if not isinstance(login, str) or not config.LOGIN.fullmatch(login):
        raise ProtocolError("bad_login")
    kind = data.get("type")
    if kind == "web_ping" and set(data) == {"v", "type", "login"}:
        return Ping(login)
    if kind == "web_ask" and ASK_KEYS <= set(data) <= ASK_KEYS | ASK_EXTRA:
        ref, text, steps = data["ref"], data["text"], data.get("buoc", False)
        if not isinstance(ref, str) or not REF.fullmatch(ref):
            raise ProtocolError("bad_ref")
        if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT_IN:
            raise ProtocolError("bad_text")
        if not isinstance(steps, bool):
            raise ProtocolError("bad_steps")
        tier = data.get("model")
        if "model" in data and tier not in TIERS:
            raise ProtocolError("bad_model")
        image = doc_anh.decode(data["anh"]) if "anh" in data else None
        if "anh" in data and image is None:
            raise ProtocolError("bad_image")
        return Ask(ref, login, text.strip(), steps, cuoc.chat_id_of(data), tier, image)
    if kind == "web_flag" and set(data) == {"v", "type", "ref", "login"}:
        if not isinstance(data["ref"], str) or not REF.fullmatch(data["ref"]):
            raise ProtocolError("bad_ref")
        return Flag(data["ref"], login)
    other = (ghim.parse(kind, data, login) or cuoc.parse(kind, data, login) or trang_zalo.parse(kind, data, login)
             or nhom_zalo.parse(kind, data, login) or loi_dan.parse(kind, data, login) or cham_hai_bo.parse(kind, data, login)
             or cham_van_phong.parse(kind, data, login) or thu_loi_dan.parse(kind, data, login) or cau_hong.parse(kind, data, login)
             or noi_wechat.parse(kind, data, login))
    if other is not None:
        return other
    raise ProtocolError("bad_type")


def _line(payload: dict) -> bytes:
    return (json.dumps({"v": protocol.VERSION, **payload}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def pong(on: bool) -> bytes:
    return _line({"type": "web_pong", "bat": on})


def flagged(ref: str, ok: bool, loi: str | None = None) -> bytes:
    return _line({"type": "web_flagged", "ref": ref, "ok": ok, **({"loi": loi} if loi else {})})


def step(ref: str, tool: str, chu: str | None = None) -> bytes:
    return _line({"type": "web_step", "ref": ref, "tool": tool, **({"chu": chu} if chu is not None else {})})


class StepWriter:
    """Báo bước cho vòng model: gọi `note(tool)` từ luồng của vòng model, dòng `web_step` ghi ra kết nối trên vòng sự kiện, tối đa
    `MAX_STEPS`, bỏ tên lạ. `flush()` (trên vòng sự kiện) ghi nốt các bước chưa ghi: gọi ngay trước dòng trả lời, để bước luôn đi
    trước câu trả lời dù lịch của vòng sự kiện chạy việc nào trước (API ngừng đọc ở dòng trả lời). Mỗi bước ghi đúng một lần, theo thứ
    tự. Kết nối đã đóng hay vòng sự kiện đã dừng thì im lặng: bước tra chỉ để xem, không được làm hỏng câu trả lời. `think(chu)`
    như `note` cho phần nghĩ: che số, cắt đoạn (`nghi.clean`), xếp cùng hàng với các bước nên giữ đúng thứ tự. Chữ nghĩ hiện đúng như
    model viết, không dịch (HOI-MAN-01 mục 6: lượt dịch bị Anthropic từ chối, người dùng chọn giữ phần nghĩ 8/12/2026)."""

    def __init__(self, ref: str, writer: asyncio.StreamWriter):
        self.ref, self.writer = ref, writer
        self.loop = asyncio.get_running_loop()
        self.lock = threading.Lock()
        self.lines: list[bytes] = []
        self.sent = 0
        self.steps = 0
        self.thinks = 0
        self.think_chars = 0
        self.names: list[str] = []       # tên công cụ đã báo, theo thứ tự: ghi vào cuộc (cuoc.py) như trang đã thấy
        self.thoughts: list[dict] = []   # đoạn nghĩ đã báo {"sau": số bước lúc đó, "chu"}, như API giữ (v7_hoi.Job)

    def note(self, tool: str) -> None:
        with self.lock:
            if (self.steps >= MAX_STEPS or not isinstance(tool, str) or not TOOL_NAME.fullmatch(tool)
                    or tool == nghi.TOOL):
                return
            self.steps += 1
            self.names.append(tool)
            self.lines.append(step(self.ref, tool))
        self._wake()

    def think(self, text: str) -> None:
        chu = nghi.clean(text)
        with self.lock:
            if not chu or self.thinks >= MAX_THINKS or self.think_chars + len(chu) > MAX_THINK_CHARS:
                return
            self.thinks += 1
            self.think_chars += len(chu)
            self.thoughts.append({"sau": self.steps, "chu": chu})
            self.lines.append(step(self.ref, nghi.TOOL, chu))
        self._wake()

    def _wake(self) -> None:
        with contextlib.suppress(RuntimeError):
            self.loop.call_soon_threadsafe(self.flush)

    def flush(self) -> None:
        with self.lock:
            fresh, self.sent = self.lines[self.sent:], len(self.lines)
        with contextlib.suppress(RuntimeError, OSError):
            for line in fresh:
                self.writer.write(line)


def reply(ref: str, outcome: str, text: str, notes: list[str] | tuple = (), link: str | None = None, screen: dict | None = None,
          cost: dict | None = None, drafts: list[dict] | tuple = (), opens: list[dict] | tuple = ()) -> bytes:
    payload = {"type": "web_answer", "ref": ref, "outcome": outcome, "text": text, "notes": list(notes), "link": link}
    return _line({**payload, **({"man": screen} if screen else {}), **({"viec": list(drafts)} if drafts else {}),
                  **({"mo_them": list(opens)} if opens else {}),
                  **({"chi_phi": cost} if cost else {})})


def tier_answerers(answerer) -> dict:
    """Bộ trả lời cho từng mức model (`TIERS`): bản sao của bộ trả lời cũ, cùng khóa, cùng hạn mức ngày, chỉ khác model và mức
    nghĩ. Bộ trả lời không phải `model.Answerer` (bản giả trong test, chưa bật model) thì không có mức nào: câu chọn mức đi như
    "Thường"."""
    if not isinstance(answerer, model.Answerer):
        return {}
    tiers = {}
    for tier, (name, effort) in TIERS.items():
        clone = copy.copy(answerer)   # Answerer không giữ gì riêng từng câu: bản sao nông dùng chung client, hạn mức, API
        clone.model, clone.effort = name, effort
        tiers[tier] = clone
    return tiers


def cost_of(service, spent: int, used: str | None) -> dict | None:
    """Dòng chi phí của câu (nano-USD): tiền câu này, đã tiêu hôm nay, trần ngày, model đã trả lời. Không có hạn mức thì None."""
    budget = getattr(service.answerer, "budget", None)
    if budget is None:
        return None
    today, cap = budget.today(service.clock())
    return {"cau": spent, "hom_nay": today, "tran": cap, "model": used or ""}


def split(answer: model.Answer) -> tuple[str, list[str], str | None]:
    """Chữ trả lời, các dòng chân (sổ, nguồn, lưu ý) và đường "Mở" trong web. Đường không bắt đầu bằng một "/" thì bỏ."""
    if answer.outcome != "answered":
        return answer.text, [], None
    notes: list[str] = []
    link: str | None = None
    for raw in answer.footer.splitlines():
        row = raw.strip()
        if row.startswith("Mở:"):
            path = row.removeprefix("Mở:").strip()
            if link is None and path.startswith("/") and not path.startswith("//"):
                link = path
        elif row:
            notes.append(row)
    return answer.body or answer.text, notes, link


class WebChannel:
    """Xử lý socket kênh web. `service` là `brain.Service`; `users` là người hỏi web theo login (`config.load_web_users`)."""

    def __init__(self, service, users: dict[str, config.User]):
        self.service = service
        self.users = users

    def user(self, login: str) -> config.User | None:
        """Người được hỏi: bộ não bật, có model và login trong danh sách hỏi web (dòng riêng hoặc dòng `"*"`)."""
        service = self.service
        if not service.cfg.enabled or service.answerer is None:
            return None
        return config.web_asker(self.users, login)

    async def handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        service = self.service
        try:
            try:
                line = await asyncio.wait_for(reader.readline(), READ_SECONDS)
                event = parse(line)
            except (ProtocolError, ValueError, asyncio.LimitOverrunError, TimeoutError):
                service.counters.add("web_bad_line", service.clock())
                return
            if isinstance(event, Ping):
                writer.write(pong(self.user(event.login) is not None))
            elif isinstance(event, Flag):
                writer.write(self.flag(event))
            elif isinstance(event, ghim.EVENTS):
                writer.write(await ghim.handle(self, event, writer))
            elif isinstance(event, cuoc.EVENTS):
                writer.write(await cuoc.handle(self, event))
            elif isinstance(event, trang_zalo.EVENTS):
                writer.write(await trang_zalo.handle(self, event))   # trang Bot Zalo (specs/bot-zalo-trang.md)
            elif isinstance(event, nhom_zalo.EVENTS):
                writer.write(await nhom_zalo.handle(self, event))    # trang Bot Zalo: nhóm của nick, bật/tắt bot từng nhóm
            elif isinstance(event, cau_hong.EVENTS):
                writer.write(await cau_hong.handle(self, event))     # trang Bot Zalo: câu bot trả lời hỏng ở mọi cổng
            elif isinstance(event, noi_wechat.EVENTS):
                writer.write(await noi_wechat.handle(self, event))   # trang Nối WeChat: quét QR, ai được dùng
            elif isinstance(event, loi_dan.EVENTS):
                writer.write(await loi_dan.handle(self, event))      # lời dặn thêm của quản lý (HOI-LOI-DAN-01)
            elif isinstance(event, cham_hai_bo.EVENTS):
                writer.write(await cham_hai_bo.handle(self, event))  # bộ câu mẫu chấm bộ cũ và Hermes ở chế độ Zalo
            elif isinstance(event, cham_van_phong.EVENTS):
                writer.write(await cham_van_phong.handle(self, event))   # chấm văn phong câu trả lời bằng Haiku (bộ chấm)
            elif isinstance(event, thu_loi_dan.EVENTS):
                writer.write(await thu_loi_dan.handle(self, event))      # thử lời dặn trước khi lưu (HOI-LOI-DAN-01)
            else:
                writer.write(await self.ask(event, writer))
            await writer.drain()
        except (ConnectionError, OSError):
            service.counters.add("web_reply_lost", service.clock())
        finally:
            writer.close()
            with contextlib.suppress(ConnectionError, OSError):
                await writer.wait_closed()

    def flag(self, event: Flag) -> bytes:
        """Nút "Báo sai": một dòng nhật ký trỏ về lượt trả lời bằng `ref`, để người xem lại. Login ngoài danh sách hỏi thì không ghi.
        Chỉ câu `answered` của chính login này trong một ngày, đọc ở nhật ký nên qua được lần khởi động lại. Không cần cờ trả lời
        hay model: báo sai một câu đã trả lời trước khi bot tắt vẫn có ích."""
        service = self.service
        now = service.clock()
        user = config.web_asker(self.users, event.login)
        if user is None:
            service.counters.add("web_off", now)
            return flagged(event.ref, False)
        try:
            seen = service.logbook.outcomes("web", user.login, event.ref, now - FLAG_KEEP_SECONDS, now)
        except OSError:
            return flagged(event.ref, False)   # đọc nhật ký không được: API báo "chưa báo được", bấm lại sau
        if "answered" not in seen:
            return flagged(event.ref, False, "khong_co")
        if "flagged" in seen:
            return flagged(event.ref, True)
        service.counters.add("web_flagged", now)
        logged = service.write_log({"kenh": "web", "login": user.login, "ref": event.ref, "outcome": "flagged"}, now)
        if logged:
            service.chats.flag(user.login, event.ref)   # mở lại cuộc vẫn thấy "Đã báo"; không thấy lượt đó thì thôi
        return flagged(event.ref, logged)

    async def ask(self, event: Ask, writer: asyncio.StreamWriter | None = None) -> bytes:
        service = self.service
        asked_at = service.clock()
        user = self.user(event.login)
        if user is None:
            service.counters.add("web_off", asked_at)
            return reply(event.ref, "off", OFF)
        key = f"web:{user.login}"
        if service._pending.get(key, 0) >= core.MAX_PENDING:
            service.counters.add("web_busy", asked_at)
            service.write_log({"kenh": "web", "login": user.login, "ref": event.ref, "outcome": "busy"}, asked_at)
            return reply(event.ref, "busy", core.BUSY_REPLY)
        service._pending[key] = service._pending.get(key, 0) + 1
        try:
            async with service._locks.setdefault(key, asyncio.Lock()):
                return await self._answer(user, key, event, asked_at, writer)
        finally:
            service._pending[key] = max(service._pending.get(key, 1) - 1, 0)

    async def _answer(self, user: config.User, key: str, event: Ask, asked_at: float,
                      writer: asyncio.StreamWriter | None = None) -> bytes:
        service = self.service
        started = service.clock()
        base = {"kenh": "web", "login": user.login, "ref": event.ref}
        ctx = context_key(user.login, event.chat)   # ngữ cảnh, kết quả câu trước: theo cuộc (có mã) hay theo login (trang cũ)

        async def done(outcome: str, text: str, notes=(), link=None, screen=None, steps=(), thinks=(), cost=None, drafts=(),
                       opens=()) -> bytes:
            # Ghi lượt vào cuộc trước khi gửi về: trang đọc lại danh sách ngay khi nhận câu trả lời (cuoc.py).
            await cuoc.record(service, user.login, event.chat, cuoc.turn(
                ref=event.ref, question=event.text, asked_ms=int(asked_at * 1000), outcome=outcome, text=text, notes=notes,
                link=link, screen=screen, steps=steps, thinks=thinks, took_ms=int((service.clock() - asked_at) * 1000),
                drafts=drafts, opens=opens))
            return reply(event.ref, outcome, text, notes, link, screen, cost, drafts, opens)

        if started - asked_at > core.STALE_SECONDS:
            # Câu chờ sau câu khác quá 10 phút: không trả lời số cũ, nhờ hỏi lại (như kênh Zalo, F9).
            service.counters.add("web_late_queued", started)
            service.write_log({**base, "outcome": "late_queued"}, started)
            return await done("late_queued", core.LATE)
        if tools.fold(event.text).strip(" .!?") in core.RESET_WORDS:
            if event.chat is None:
                service._history.pop(key, None)
            service._previous.pop(ctx, None)   # có mã cuộc: lượt "reset" ghi vào cuộc cắt ngữ cảnh (cuoc.Store.history)
            service.counters.add("web_reset", started)
            service.write_log({**base, "outcome": "reset"}, started)
            return await done("reset", core.RESET_REPLY)
        if event.chat is None:
            history = service.recent(key, started)
        else:
            history = await asyncio.to_thread(service.chats.history, user.login, event.chat)
        # Câu hỏi tiếp sửa màn: kết quả tra của câu trả lời trước (còn hạn) mở lại ở t1…tK (HOI-MAN-01 mục 4, man_truoc).
        previous = man_truoc.usable(service._previous.get(ctx), started) if history else None
        # Hermes web cho login trong `hermes_web` (HERMES-WEB-01); quản lý chọn mức khác "Thường" thì bộ trả lời cũ với model đó.
        answerer = service.tiers.get(event.tier) or service.web_answerer(user.login)
        # Chỉ truyền `progress`, `think` khi API xin bước: bộ trả lời không có các tham số đó (bản giả) vẫn chạy như trước.
        progress = StepWriter(event.ref, writer) if event.steps and writer is not None else None
        steps = {"progress": progress.note, "think": progress.think} if progress is not None else {}
        read_cost = 0
        if event.image is not None:
            # Ảnh kèm (HOI-MAN-01 mục 9): đọc trước thành kết quả `doc_anh`, đưa bộ trả lời như một lần tra sẵn. Bước hiện ngay,
            # trước lúc đọc (vài giây); bộ trả lời không báo lại bước này.
            if progress is not None:
                progress.note(doc_anh.NAME)
            seen, read_cost = await asyncio.to_thread(service.doc_anh, event.image) if service.doc_anh is not None else (None, 0)
            if seen is None:
                if progress is not None:
                    progress.flush()
                now = service.clock()
                service.counters.add("web_anh_loi", now)
                service.write_log({**base, "outcome": "error", "question": event.text, "problems": ["anh_khong_doc"], "anh": True,
                                   "cost_nano_usd": read_cost, "latency_ms": int((now - started) * 1000)}, now)
                return await done("error", IMAGE_UNREAD, steps=progress.names if progress is not None else (),
                                  cost=cost_of(service, read_cost, doc_anh.MODEL))
            steps["extra"] = (seen,)
        try:
            result = await asyncio.to_thread(answerer.answer, user, event.text, history, link_base="", screens=True,
                                             previous=previous, **steps)
        except Exception:  # noqa: BLE001 (lỗi bất ngờ trong vòng model: trả câu cố định, bộ não vẫn chạy)
            result = model.Answer(model.FAILED, "error", problems=["unexpected"])
        if progress is not None:
            progress.flush()   # bước nào chưa ghi thì ghi ngay, trước dòng trả lời mà handle() sắp ghi
        now = service.clock()
        service.counters.add(f"web_{result.outcome}", now)
        if answerer is not service.answerer:
            service.counters.add("web_hermes" if result.engine == "hermes" else "web_hermes_down", now)
        if result.outcome == "answered" and result.body:
            if event.chat is None:
                service._history.setdefault(key, []).append((now, event.text, result.body))
            kept = man_truoc.keep(result.results, result.screen_args, result.reused, previous, now, result.recipe)
            if kept is not None:
                keep_previous(service, user.login, ctx, kept)
            service.pins.remember(user.login, event.ref, ghim.recipe_of(result))   # nút Ghim của màn này
        elif event.chat is None and result.outcome in cuoc.UNANSWERED:
            service._history.setdefault(key, []).append((now, event.text, ""))
        spent = result.cost_nano_usd + read_cost
        used = getattr(answerer, "model", None)
        used = used if isinstance(used, str) and used else service.cfg.model   # bản giả trong test không có model
        service.write_log({**base, "outcome": result.outcome, "bo": result.engine, "question": event.text, "tools": result.tools,
                           "problems": result.problems, "model": used, "cost_nano_usd": spent, **({"muc": event.tier} if event.tier else {}),
                           "steps": result.steps, "latency_ms": int((now - started) * 1000), "context_turns": len(history),
                           "man": (result.man or {}).get("loai"), "phieu_nhap": len(result.viec), "mo_them": len(result.mo_them),
                           "ket_qua_truoc": result.reused,
                           "tra_truoc": result.prefetched, **({"cuoc": True} if event.chat else {}),
                           **({"anh": True} if event.image is not None else {})}, now)
        text, notes, link = split(result)
        if event.image is not None and result.outcome == "answered":
            notes = [*notes, doc_anh.NOTE]   # số tiền, ngày lấy từ ảnh là máy đọc: nhắc đối chiếu
        names = progress.names if progress is not None else result.tools[:MAX_STEPS]
        answered = result.outcome == "answered"
        return await done(result.outcome, text, notes, link, result.man if answered else None,
                          names, progress.thoughts if progress is not None else (), cost_of(service, spent, used),
                          result.viec if answered else (), result.mo_them if answered else ())


def context_key(login: str, chat: str | None) -> str:
    """Khóa ngữ cảnh và kết quả câu trước (sửa màn) của kênh web: theo cuộc khi trang gửi mã cuộc, theo login khi không. Hàng chờ
    3 câu và khóa tra từng câu vẫn theo login (`web:<login>`): một người hỏi một câu một lúc dù ở cuộc nào."""
    return f"web:{login}:{chat}" if chat else f"web:{login}"


def keep_previous(service, login: str, ctx: str, kept: man_truoc.Previous) -> None:
    """Giữ kết quả câu trước cho cuộc `ctx`; mỗi login chỉ giữ `MAX_CONTEXTS` cuộc dùng gần nhất (kết quả tới 400 KB mỗi cuộc)."""
    service._previous.pop(ctx, None)
    service._previous[ctx] = kept    # dict giữ thứ tự thêm: cuộc vừa dùng xuống cuối
    mine = [held for held in service._previous if held.startswith(f"web:{login}:")]
    for old in mine[:-MAX_CONTEXTS]:
        del service._previous[old]
