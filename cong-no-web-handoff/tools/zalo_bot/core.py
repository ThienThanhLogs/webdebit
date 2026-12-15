"""Quyết định cho mỗi tin từ kênh. PR-1 chỉ trả câu cố định; PR-2 nối model và công cụ đọc API.

Hàm thuần: nhận tin đã kiểm và giờ, trả lệnh gửi kênh, dòng nhật ký và tên bộ đếm. Không mở socket, không đọc file,
nên test chạy được trên mọi máy.
"""

from __future__ import annotations

import collections
import re
import time
import unicodedata
from dataclasses import dataclass, field

from . import protocol, zalo_chu
from .config import User

GREETING = ("Chào bạn. Đây là máy trả lời tự động của web công nợ: chỉ đọc số, không ghi gì. "
            "Câu trả lời có số luôn kèm nguồn và giờ dữ liệu.")
NOT_READY = "Bot đang được dựng, chưa trả lời số. Bạn xem số trên web giúp mình nhé."
LATE = "Tin đến muộn, bạn hỏi lại giúp mình."
NO_IMAGE = "Mình chưa đọc ảnh. Ảnh chuyển khoản vẫn do máy Zalo đọc và đưa lên trang Thu chi."
TEXT_ONLY = "Mình chỉ đọc câu hỏi bằng chữ."
# Nhóm: bot tự nhận ra tin liên quan, đọc ảnh trên Zalo (ZALO-BOT-01, 11/12/2026).
GROUP_HINT = "Trong nhóm, bạn trả lời tin của mình để hỏi tiếp."
IMAGE_QUESTION = "Xem ảnh này giúp mình."        # ảnh không chú thích: như trang Hỏi đáp (hoi-dap-trang.js IMAGE_QUESTION)
IMAGES_QUESTION = "Xem các ảnh này giúp mình."
IMAGE_UNREAD = "Mình chưa đọc được ảnh. Bạn gửi lại ảnh rõ hơn, hay gõ số tiền, ngày trong ảnh vào câu hỏi."
FIXED_EVERY = 600          # câu cố định (chưa đọc ảnh mọi cuộc; trong nhóm mọi câu cố định) tối đa một lần mỗi 10 phút mỗi cuộc
SENDER_MAX = 20            # cầu dao nhóm: tối đa 20 câu trả lời mỗi giờ cho một người gửi; quá thì im tới khi lượt cũ hết giờ
SENDER_WINDOW = 3600
BOT_KEEP = 86_400          # người gửi bộ lọc nhận là bot khác: bỏ mọi tin của họ trong nhóm đó 24 giờ
RELATED_SECONDS = 120      # ảnh không chú thích được đọc khi cùng người vừa có tin chữ được trả lời trong 2 phút
FOLLOW_SECONDS = 600       # bộ lọc nhóm được báo "người này vừa được bot trả lời" khi tin chữ trước của họ được trả lời trong 10 phút
BOT_MSG_KEEP = 7 * 86_400  # mã tin bot đã gửi: trích lại trong 7 ngày là gọi thẳng bot
BOT_MSG_MAX = 2000
FLAG_ACK = "Đã ghi, cảm ơn."
FLAG_NOTE_MAX = 500
FLAG_PRIVATE_SECONDS = 1800   # chat riêng: "sai" không trích tin vẫn gắn vào câu trả lời gần nhất nếu cách chưa quá 30 phút
FLAG_ACK_EVERY = 120           # nhóm: câu "Đã ghi" tối đa một lần mỗi 2 phút cho mỗi người gửi (nhịp riêng, không chung câu cố định 10 phút)
FLAG_CAP = 30                  # nhóm: tối đa 30 dòng `flagged` mỗi giờ mỗi người gửi; quá thì bỏ (một dòng `flag_cap` mỗi giờ)
FLAG_NOTE_IN_TURN = 200        # ghi chú báo sai đính vào lượt ngữ cảnh của câu bị chê
_END = r"(?=$|[\s.,!?:;\-…])"
FLAG_SAI = re.compile(rf"^sai{_END}")   # từ trọn "sai" (chữ thường, còn dấu: "sài", "sái" không khớp)
_TAIL = r"(?:\s+(?:rồi|nhé|nha))?\s*(?:$|[.,:;!?\-…])"   # sau "không đúng" phải hết câu hay dấu câu: "không đúng hạn…" là câu hỏi
FLAG_WRONG = re.compile(rf"^(?:chưa|không|ko|k) đúng{_TAIL}")
FLAG_WRONG_PLAIN = re.compile(rf"^(?:chua|khong|ko|k) dung{_TAIL}")   # chỉ khi cả tin gõ không dấu
LEADING_AT = re.compile(r"^(?:@\S+\s*)+")
ASKED_MAX = 500
ALL = "-1"                 # uid của @All trong nhắc tên zca-js: không phải nhắc một người

STALE_SECONDS = 600        # kênh nối lại mà tin cũ hơn 10 phút: không trả lời số, chỉ nhờ hỏi lại
RATE_WINDOW = 60
RATE_MAX = 6               # chặn vòng lặp do lỗi: tối đa 6 tin gửi mỗi phút cho một người
SEEN_KEEP = 86_400         # nhớ mã tin 24 giờ để chống trùng qua khởi động lại
SEEN_MAX = 2000
# Dùng chung cho kênh Zalo (brain.py) và kênh web (web.py, HOI-WEB-01).
RESET_WORDS = frozenset({"moi", "moi nhe", "cau moi", "hoi moi", "xoa ngu canh"})
RESET_REPLY = "Đã xóa ngữ cảnh. Bạn hỏi câu mới nhé."
MAX_PENDING = 3           # mỗi người tối đa 3 câu chờ tra (kể cả câu đang tra); hơn nữa thì nhờ đợi, không xếp hàng (F9)
BUSY_REPLY = "Mình đang tra câu trước của bạn, đợi chút rồi hỏi tiếp nhé."


def send_to(msg: protocol.Message, ref: str, text: str, quote_msg_id: str | None) -> bytes:
    """Lệnh gửi vào đúng cuộc trò chuyện của tin được hỏi: chat riêng hay nhóm."""
    return protocol.send(ref, msg.thread_id, text, quote_msg_id, group=msg.group)


def unaccented(text: str) -> bool:
    """Cả tin không có chữ có dấu tiếng Việt (người gõ không dấu)."""
    return not any(ord(ch) > 127 for ch in text)


def flag_words(msg: protocol.Message) -> bool:
    """Chữ tin (bỏ @tên đã nhắc, chữ thường, còn dấu) bắt đầu bằng từ trọn "sai", hay "chưa/không/ko/k đúng" đứng một mình hoặc theo
    sau là dấu câu ("không đúng, khách trả rồi"). Tin không dấu nào cũng nhận "chua/khong/ko/k dung". "Sài Gòn…", "không đúng hạn…",
    "không dùng…" không phải báo sai."""
    text = msg.text or ""
    for item in sorted(msg.mentions, key=lambda mention: mention.pos, reverse=True):
        text = text[:item.pos] + text[item.pos + item.length:]
    text = unicodedata.normalize("NFC", LEADING_AT.sub("", text.strip())).lower().lstrip(" .,!?:;-")
    return bool(FLAG_SAI.match(text) or FLAG_WRONG.match(text) or (unaccented(text) and FLAG_WRONG_PLAIN.match(text)))


def sender(msg: protocol.Message) -> str:
    """Khóa (nhóm, người gửi) cho các mục nhớ theo người trong nhóm."""
    return f"{msg.thread_id}:{msg.from_id}"


@dataclass
class Outcome:
    counter: str
    commands: list[bytes] = field(default_factory=list)
    log: dict | None = None
    ask: User | None = None      # có model: câu hỏi chờ bộ não tra (brain.Service.answer), chưa có câu trả lời
    question: str | None = None  # câu hỏi đưa model: chữ tin, hay chú thích ảnh
    check: bool = False          # tin nhóm không gọi thẳng bot: bộ lọc (loc_nhom) quyết có liên quan không trước khi trả lời


def _stamps(raw: object, keep: float, now: float | None = None) -> dict[str, int]:
    """`{khóa: giây Unix}` đã kiểm khuôn (khóa theo protocol.ID); `now` có thì bỏ mục quá `keep` giây."""
    if not isinstance(raw, dict):
        return {}
    return {key: at for key, at in raw.items() if isinstance(key, str) and protocol.ID.fullmatch(key) and isinstance(at, int)
            and not isinstance(at, bool) and (now is None or now - at < keep)}


class Memory:
    """Mã tin đã thấy, người đã được chào, mã tin bot đã gửi và người gửi là bot khác; lưu ở `brain-state.json` để còn qua
    khởi động lại."""

    def __init__(self, seen: dict[str, int] | None = None, greeted: set[str] | None = None, bot_msgs: dict[str, int] | None = None,
                 bots: dict[str, int] | None = None, bot_asks: dict[str, str] | None = None):
        self.seen = dict(seen or {})        # mã tin → giây Unix (số nguyên) lúc thấy
        self.greeted = set(greeted or ())
        self.bot_msgs = dict(bot_msgs or {})   # mã tin bot gửi (kênh báo trong dòng `sent`) → lúc gửi
        self.bot_asks = dict(bot_asks or {})   # mã tin bot gửi → mã tin câu hỏi nó trả lời (báo sai gắn đúng câu bị chê)
        self.bots = dict(bots or {})           # "nhóm:người gửi" bộ lọc nhận là bot khác → lúc nhận

    def seen_before(self, msg_id: str, now: float) -> bool:
        if msg_id in self.seen:
            return True
        self.seen[msg_id] = int(now)
        if len(self.seen) > SEEN_MAX:
            self.prune(now)
        return False

    def prune(self, now: float) -> None:
        fresh = {key: at for key, at in self.seen.items() if now - at < SEEN_KEEP}
        if len(fresh) > SEEN_MAX:
            fresh = dict(sorted(fresh.items(), key=lambda item: item[1])[-SEEN_MAX:])
        self.seen = fresh
        self.bot_msgs = dict(sorted(_stamps(self.bot_msgs, BOT_MSG_KEEP, now).items(), key=lambda item: item[1])[-BOT_MSG_MAX:])
        self.bots = _stamps(self.bots, BOT_KEEP, now)
        self.bot_asks = {key: asked for key, asked in self.bot_asks.items() if key in self.bot_msgs}

    def to_json(self) -> dict:
        return {"schema": 1, "seen": dict(self.seen), "greeted": sorted(self.greeted), "bot_msgs": dict(self.bot_msgs),
                "bots": dict(self.bots), "bot_asks": dict(self.bot_asks)}

    @classmethod
    def from_json(cls, data: object) -> Memory:
        """File hỏng hay sai khuôn: bắt đầu lại rỗng (chỉ mất chống trùng 24 giờ và câu chào, không mất dữ liệu)."""
        if not isinstance(data, dict) or data.get("schema") != 1:
            return cls()
        greeted = data.get("greeted")
        clean_greeted = {key for key in greeted if isinstance(key, str) and protocol.ID.fullmatch(key)} if isinstance(greeted, list) else set()
        asks = data.get("bot_asks")
        clean_asks = {key: asked for key, asked in asks.items() if isinstance(key, str) and protocol.ID.fullmatch(key)
                      and isinstance(asked, str) and protocol.ID.fullmatch(asked)} if isinstance(asks, dict) else {}
        return cls(_stamps(data.get("seen"), SEEN_KEEP), clean_greeted, _stamps(data.get("bot_msgs"), BOT_MSG_KEEP),
                   _stamps(data.get("bots"), BOT_KEEP), clean_asks)


class Brain:
    def __init__(self, users: dict[str, User], *, enabled: bool, memory: Memory, run_id: str | None = None, answering: bool = False,
                 groups: dict[str, User] | None = None):
        self.users = users
        self.groups = groups or {}      # mã nhóm → người hỏi chung của nhóm (config.load_groups, Q8 sửa đổi 11/12/2026)
        self._other_groups: set[str] = set()   # nhóm không có trong danh sách đã ghi nhật ký một lần trong lượt chạy này
        self.enabled = enabled
        self.memory = memory
        self.answering = answering      # có model (PR-2b): câu hỏi chữ được tra, thay cho câu cố định
        self.own_id: str | None = None   # uid nick kênh (dòng `hello`): nhắc tên uid này là nhắc chủ nick (người thật), không phải bot
        self.read_images = False         # có bộ đọc ảnh và kênh tải được ảnh (từ 0.5.0): ảnh được đọc thay câu NO_IMAGE
        self._fixed: dict[str, float] = {}               # cuộc → lúc gửi câu cố định gần nhất (nhịp 10 phút)
        self._answers: dict[str, collections.deque[float]] = collections.defaultdict(collections.deque)   # cầu dao người gửi
        self._capped: dict[str, float] = {}              # người gửi → lúc ghi nhật ký cầu dao gần nhất
        self._related: dict[str, float] = {}             # người gửi → lúc tin chữ gần nhất được trả lời (ảnh theo sau)
        self.run_id = run_id or format(int(time.time()), "x")
        self._sent: dict[str, collections.deque[float]] = collections.defaultdict(collections.deque)
        self._refs = 0
        self._asked: dict[str, tuple[str, str]] = {}      # ref lệnh gửi → (cuộc, mã tin câu hỏi), chờ kênh báo mã tin đã gửi
        self._acked: dict[str, float] = {}                # người gửi (nhóm) → lúc gửi câu "Đã ghi" gần nhất
        self._flags: dict[str, collections.deque[float]] = collections.defaultdict(collections.deque)   # người gửi (nhóm) → lúc các báo sai
        self._flag_capped: dict[str, float] = {}          # người gửi → lúc ghi nhật ký `flag_cap` gần nhất
        self._last_reply: dict[str, tuple[float, str]] = {}   # cuộc → (lúc, mã tin câu hỏi) của câu trả lời bot gửi gần nhất

    def _ref(self) -> str:
        self._refs += 1
        return f"{self.run_id}-{self._refs}"

    def _send(self, msg: protocol.Message, text: str, quote_msg_id: str | None, *, track: bool = True) -> bytes:
        """Lệnh gửi một phần câu trả lời cho `msg`; nhớ ref → câu hỏi để khi kênh báo mã tin thì gắn được (báo sai)."""
        ref = self._ref()
        if track:
            if len(self._asked) >= ASKED_MAX:
                self._asked.pop(next(iter(self._asked)))
            self._asked[ref] = (msg.thread_id, msg.msg_id)
        return send_to(msg, ref, text, quote_msg_id)

    def picture(self, msg: protocol.Message, data: str, now: float) -> tuple[str, bytes] | None:
        """Lệnh gửi một ảnh (base64) vào cuộc của `msg`, kèm mã lệnh để chờ kênh báo; None: hết lượt gửi trong phút này."""
        if not self._allow(msg.thread_id, now):
            return None
        ref = self._ref()
        return ref, protocol.send_image(ref, msg.thread_id, data, group=msg.group)

    def room(self, thread_id: str, now: float) -> int:
        """Số tin còn gửi được vào cuộc này trong phút hiện tại (nhịp chặn 6 tin/phút)."""
        times = self._sent[thread_id]
        while times and now - times[0] >= RATE_WINDOW:
            times.popleft()
        return RATE_MAX - len(times)

    def _allow(self, thread_id: str, now: float) -> bool:
        if self.room(thread_id, now) <= 0:
            return False
        self._sent[thread_id].append(now)
        return True

    def called(self, msg: protocol.Message) -> bool:
        """Tin gọi thẳng bot: trích một tin do bot gửi (mã tin kênh báo trong dòng `sent`, nhớ 7 ngày). Nick là nick làm việc
        của người dùng, nên trích tin chủ nick tự gõ hay nhắc tên nick không phải gọi bot. Kênh cũ không báo mã: không có."""
        return msg.quote is not None and msg.quote.msg_id is not None and msg.quote.msg_id in self.memory.bot_msgs

    def bot_sent(self, msg_id: str, now: float, ref: str | None = None) -> None:
        self.memory.bot_msgs[msg_id] = int(now)
        asked = self._asked.pop(ref, None) if ref else None
        if asked is not None:
            self.memory.bot_asks[msg_id] = asked[1]
            self._last_reply[asked[0]] = (now, asked[1])
        if len(self.memory.bot_msgs) > BOT_MSG_MAX:
            self.memory.prune(now)

    def owner_named(self, msg: protocol.Message) -> bool:
        """Tin nhắc tên chủ nick (uid nick kênh): gọi người, bộ lọc được báo để quyết."""
        return bool(self.own_id) and any(item.uid == self.own_id for item in msg.mentions)

    def others_named(self, msg: protocol.Message) -> bool:
        """Tin nhắc một người khác chủ nick (@All không tính)."""
        return any(item.uid not in (self.own_id, ALL) for item in msg.mentions)

    def is_bot(self, msg: protocol.Message, now: float) -> bool:
        at = self.memory.bots.get(sender(msg))
        return at is not None and now - at < BOT_KEEP

    def mark_bot(self, msg: protocol.Message, now: float) -> None:
        self.memory.bots[sender(msg)] = int(now)

    def fixed_ok(self, msg: protocol.Message, now: float, *, private_too: bool = False) -> bool:
        """Còn được gửi câu cố định không: trong nhóm mọi câu cố định, ở chat riêng chỉ khi `private_too`, tối đa một lần mỗi
        10 phút mỗi cuộc; được thì ghi lúc gửi."""
        if not msg.group and not private_too:
            return True
        if now - self._fixed.get(msg.thread_id, -FIXED_EVERY - 1) <= FIXED_EVERY:
            return False
        self._fixed[msg.thread_id] = now
        return True

    def capped(self, msg: protocol.Message, now: float) -> bool:
        times = self._answers[sender(msg)]
        while times and now - times[0] >= SENDER_WINDOW:
            times.popleft()
        return len(times) >= SENDER_MAX

    def answering_to(self, msg: protocol.Message, now: float) -> None:
        """Một câu trả lời sắp tra cho người gửi trong nhóm: đếm cho cầu dao; tin chữ thì mở 2 phút cho ảnh theo sau."""
        self._answers[sender(msg)].append(now)
        if msg.kind == "text":
            self._related[sender(msg)] = now

    def related_recently(self, msg: protocol.Message, now: float, seconds: float = RELATED_SECONDS) -> bool:
        """Cùng người vừa có tin chữ được trả lời trong `seconds` giây (ảnh theo sau: 2 phút; bộ lọc hỏi tiếp: `FOLLOW_SECONDS`)."""
        return now - self._related.get(sender(msg), -seconds - 1) <= seconds

    def greeting(self, msg: protocol.Message) -> tuple[str, str]:
        """(khóa đã chào, câu chào). Nhóm có khóa riêng `g:<mã nhóm>` và câu chào thêm cách hỏi tiếp (nhóm đã chào trước
        11/12/2026 được chào lại một lần với câu này)."""
        if not msg.group:
            return msg.thread_id, GREETING
        return f"g:{msg.thread_id}", f"{GREETING} {GROUP_HINT}"

    def opening(self, msg: protocol.Message, now: float) -> list[bytes]:
        """Câu chào (một lần mỗi cuộc) trước câu trả lời sắp tra; chỉ khi còn ít nhất hai lượt gửi, để chừa một lượt cho câu trả lời."""
        key, text = self.greeting(msg)
        if key in self.memory.greeted or self.room(msg.thread_id, now) < 2:
            return []
        self.memory.greeted.add(key)
        self._allow(msg.thread_id, now)
        return [self._send(msg, text, msg.msg_id)]

    def flag_target(self, msg: protocol.Message, now: float) -> tuple[bool, str | None, str | None]:
        """Tin này là báo sai không? Trả (đúng/không, mã tin câu hỏi bị chê hay None, mã tin bot bị chê hay None).
        Chữ phải bắt đầu bằng "sai"/"chưa đúng"/"không đúng" và: trích một tin bot đã gửi (nhóm bắt buộc, tránh nhầm "sai" trong chuyện
        phiếm), hay (chat riêng, không trích gì) bot vừa trả lời trong 30 phút qua."""
        if msg.kind != "text" or not msg.text or not flag_words(msg):
            return False, None, None
        if msg.quote is not None and msg.quote.msg_id is not None and self.called(msg):
            bot_id = msg.quote.msg_id
            return True, self.memory.bot_asks.get(bot_id), bot_id
        if msg.group or msg.quote is not None:
            return False, None, None
        last = self._last_reply.get(msg.thread_id)
        if last is None or now - last[0] > FLAG_PRIVATE_SECONDS:
            return False, None, None
        return True, last[1], None

    def _flag(self, msg: protocol.Message, user: User, now: float) -> Outcome | None:
        """Báo sai (ZALO-BOT-01 "Báo sai trên Zalo"): ghi nhật ký `flagged` gắn câu bị chê, đáp "Đã ghi, cảm ơn." không qua model, không
        qua bộ lọc nhóm, không tính cầu dao. Nhịp 6 tin/phút và câu đáp có nhịp riêng (nhóm: một lần mỗi 2 phút mỗi người gửi); hết lượt, tin cũ thì vẫn ghi, không đáp."""
        flagged, asked, bot_id = self.flag_target(msg, now)
        if not flagged:
            return None
        key = sender(msg)
        if msg.group:
            times = self._flags[key]
            while times and now - times[0] >= SENDER_WINDOW:
                times.popleft()
            if len(times) >= FLAG_CAP:
                if now - self._flag_capped.get(key, -SENDER_WINDOW - 1) < SENDER_WINDOW:
                    return Outcome("flag_cap")
                self._flag_capped[key] = now
                return Outcome("flag_cap", log={"login": user.login, "msg_id": msg.msg_id, "outcome": "flag_cap", "group_id": msg.thread_id,
                                                "from_id": msg.from_id})
            times.append(now)
        commands: list[bytes] = []
        fresh = now - msg.ts_ms / 1000 <= STALE_SECONDS   # tin cũ (kênh nối lại): vẫn ghi nhật ký, không đáp
        if fresh and self.room(msg.thread_id, now) > 0 and (not msg.group or now - self._acked.get(key, -FLAG_ACK_EVERY - 1) >= FLAG_ACK_EVERY):
            commands, _complete = self.reply(msg, FLAG_ACK, now, track=False)
            self._acked[key] = now
        note = " ".join((msg.text or "").split())[:FLAG_NOTE_MAX]
        log = {"login": user.login, "msg_id": asked, "flag_msg_id": msg.msg_id, "bot_msg_id": bot_id, "kind": msg.kind,
               "outcome": "flagged", "ghi_chu": note, "from_id": msg.from_id, "replies": len(commands),
               **({"group_id": msg.thread_id} if msg.group else {})}
        return Outcome("zalo_flagged", commands, log)

    def _group(self, msg: protocol.Message, user: User, base: dict, now: float) -> Outcome | None:
        """Lọc tin nhóm trước mọi việc khác; None: đi tiếp. Bot khác (bộ lọc đã nhận) bị bỏ kể cả khi trích tin bot; nhắc tên
        người khác mà không gọi thẳng bot thì im; người gửi chạm cầu dao thì im, nhật ký một dòng mỗi giờ."""
        if self.is_bot(msg, now):
            return Outcome("group_bot")
        if self.others_named(msg) and not self.called(msg):
            return Outcome("group_quiet")
        if self.capped(msg, now):
            key = sender(msg)
            if now - self._capped.get(key, -SENDER_WINDOW - 1) < SENDER_WINDOW:
                return Outcome("group_cap")
            self._capped[key] = now
            return Outcome("group_cap", log={**base, "outcome": "group_cap", "replies": 0})
        return None

    def on_message(self, msg: protocol.Message, now: float) -> Outcome:
        if self.memory.seen_before(msg.msg_id, now):
            return Outcome("duplicate")
        if msg.group:
            # Tin nhóm: chỉ nhóm trong mục `groups` (hay bật trên trang) được trả lời (Q8 sửa đổi 11/12/2026). Nhóm khác (kể cả
            # nhóm có khách) bị bỏ; nhật ký ghi mã nhóm một lần mỗi lượt chạy (để thêm nhóm vào danh sách), không có người gửi hay chữ.
            user = self.groups.get(msg.thread_id)
            if user is None:
                if msg.thread_id in self._other_groups:
                    return Outcome("group_other")
                self._other_groups.add(msg.thread_id)
                return Outcome("group_other", log={"outcome": "group_other", "group_id": msg.thread_id})
            base = {"login": user.login, "msg_id": msg.msg_id, "kind": msg.kind, "group_id": msg.thread_id, "from_id": msg.from_id}
            flagged = self._flag(msg, user, now) if self.enabled and not self.is_bot(msg, now) else None
            if flagged is not None:
                return flagged
            quiet = self._group(msg, user, base, now)
            if quiet is not None:
                return quiet
        else:
            user = self.users.get(msg.from_id)
            if user is None:
                # Người lạ: không trả lời; nhật ký một dòng có id người gửi (để P0 thêm người dùng vào danh sách), không có nội dung.
                return Outcome("stranger", log={"outcome": "stranger", "from_id": msg.from_id})
            base = {"login": user.login, "msg_id": msg.msg_id, "kind": msg.kind}
            if msg.thread_id != msg.from_id:
                # Chat riêng của zca-js có thread = người gửi; khác là tin lạ không đánh dấu nhóm: không trả lời.
                return Outcome("not_private", log={**base, "outcome": "not_private"})
            flagged = self._flag(msg, user, now) if self.enabled else None
            if flagged is not None:
                return flagged
        if not self.enabled:
            return Outcome("disabled", log={**base, "outcome": "disabled"})
        fresh = now - msg.ts_ms / 1000 <= STALE_SECONDS
        question = msg.text or ""
        check = False
        if msg.group and not self.called(msg):
            # Nhóm, không gọi thẳng bot (11/12/2026): tin chữ qua bộ lọc liên quan (`check`, loc_nhom.py). Ảnh được đọc khi cùng
            # người vừa có tin chữ được trả lời trong 2 phút, hay có chú thích (chú thích qua bộ lọc). Còn lại (ảnh khác, sticker,
            # tệp, tin cũ, chưa có model) im, không câu cố định.
            followed = msg.kind == "image" and self.related_recently(msg, now)
            filtered = self.answering and bool(question.strip()) and (msg.kind == "text" or (msg.kind == "image" and self.read_images))
            if not fresh or not (followed or filtered):
                return Outcome("group_quiet")
            check = not followed
        greet_key, greeting = self.greeting(msg)
        readable = msg.kind == "image" and self.read_images
        if self.answering and fresh and ((msg.kind == "text" and question) or readable):
            # Kiểm còn lượt gửi trước khi gọi model (cả bộ lọc): hết lượt thì không tra, vì câu trả lời không gửi được mà vẫn tốn tiền.
            if self.room(msg.thread_id, now) <= 0:
                return Outcome("rate_limited", [], {**base, "outcome": "rate_limited", "replies": 0})
            if check:
                return Outcome("loc", [], ask=user, question=question, check=True)   # chưa chào, chưa báo gõ: chờ bộ lọc
            return Outcome("ask", [*self.opening(msg, now), protocol.typing(msg.thread_id, group=msg.group)], ask=user, question=question)
        if not fresh:
            outcome, replies = "late", [LATE]
        elif msg.kind == "image":
            outcome, replies = "image", [NO_IMAGE]
        elif msg.kind != "text":
            outcome, replies = "not_text", [TEXT_ONLY]
        else:
            outcome, replies = "fixed", [NOT_READY]
        if not self.fixed_ok(msg, now, private_too=outcome == "image"):
            return Outcome("fixed_quiet")   # câu cố định vừa nói trong 10 phút qua: loạt ảnh, nhóm nhắn dồn không làm bot nói lặp
        if greet_key not in self.memory.greeted:
            replies = [greeting, *replies]
            self.memory.greeted.add(greet_key)
        commands: list[bytes] = []
        for text in replies:
            for part in protocol.split_text(text):
                if not self._allow(msg.thread_id, now):
                    return Outcome("rate_limited", commands, {**base, "outcome": "rate_limited", "replies": len(commands)})
                commands.append(self._send(msg, part, None if commands else msg.msg_id))
        question = msg.text if msg.kind == "text" else None
        return Outcome(outcome, commands, {**base, "outcome": outcome, "question": question, "truncated": msg.truncated,
                                           "replies": len(commands)})

    def reply(self, msg: protocol.Message, text: str, now: float, *, track: bool = True) -> tuple[list[bytes], bool]:
        """Câu trả lời đã kiểm → lệnh gửi (gọn cho Zalo, tách tin dài, trích câu hỏi ở tin đầu). `False` nếu bị giới hạn 6
        tin/phút cắt."""
        commands: list[bytes] = []
        for part in protocol.split_text(zalo_chu.gon(text, msg.text)):
            if not self._allow(msg.thread_id, now):
                return commands, False
            commands.append(self._send(msg, part, None if commands else msg.msg_id, track=track))
        return commands, True
