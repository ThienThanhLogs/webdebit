"""Quyết định cho mỗi tin từ kênh. PR-1 chỉ trả câu cố định; PR-2 nối model và công cụ đọc API.

Hàm thuần: nhận tin đã kiểm và giờ, trả lệnh gửi kênh, dòng nhật ký và tên bộ đếm. Không mở socket, không đọc file,
nên test chạy được trên mọi máy.
"""

from __future__ import annotations

import collections
import time
from dataclasses import dataclass, field

from . import protocol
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
BOT_MSG_KEEP = 7 * 86_400  # mã tin bot đã gửi: trích lại trong 7 ngày là gọi thẳng bot
BOT_MSG_MAX = 2000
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
                 bots: dict[str, int] | None = None):
        self.seen = dict(seen or {})        # mã tin → giây Unix (số nguyên) lúc thấy
        self.greeted = set(greeted or ())
        self.bot_msgs = dict(bot_msgs or {})   # mã tin bot gửi (kênh báo trong dòng `sent`) → lúc gửi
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

    def to_json(self) -> dict:
        return {"schema": 1, "seen": dict(self.seen), "greeted": sorted(self.greeted), "bot_msgs": dict(self.bot_msgs),
                "bots": dict(self.bots)}

    @classmethod
    def from_json(cls, data: object) -> Memory:
        """File hỏng hay sai khuôn: bắt đầu lại rỗng (chỉ mất chống trùng 24 giờ và câu chào, không mất dữ liệu)."""
        if not isinstance(data, dict) or data.get("schema") != 1:
            return cls()
        greeted = data.get("greeted")
        clean_greeted = {key for key in greeted if isinstance(key, str) and protocol.ID.fullmatch(key)} if isinstance(greeted, list) else set()
        return cls(_stamps(data.get("seen"), SEEN_KEEP), clean_greeted, _stamps(data.get("bot_msgs"), BOT_MSG_KEEP),
                   _stamps(data.get("bots"), BOT_KEEP))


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

    def _ref(self) -> str:
        self._refs += 1
        return f"{self.run_id}-{self._refs}"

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

    def bot_sent(self, msg_id: str, now: float) -> None:
        self.memory.bot_msgs[msg_id] = int(now)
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

    def related_recently(self, msg: protocol.Message, now: float) -> bool:
        return now - self._related.get(sender(msg), -RELATED_SECONDS - 1) <= RELATED_SECONDS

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
        return [send_to(msg, self._ref(), text, msg.msg_id)]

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
                commands.append(send_to(msg, self._ref(), part, None if commands else msg.msg_id))
        question = msg.text if msg.kind == "text" else None
        return Outcome(outcome, commands, {**base, "outcome": outcome, "question": question, "truncated": msg.truncated,
                                           "replies": len(commands)})

    def reply(self, msg: protocol.Message, text: str, now: float) -> tuple[list[bytes], bool]:
        """Câu trả lời đã kiểm → lệnh gửi (tách tin dài, trích câu hỏi ở tin đầu). `False` nếu bị giới hạn 6 tin/phút cắt."""
        commands: list[bytes] = []
        for part in protocol.split_text(text):
            if not self._allow(msg.thread_id, now):
                return commands, False
            commands.append(send_to(msg, self._ref(), part, None if commands else msg.msg_id))
        return commands, True
