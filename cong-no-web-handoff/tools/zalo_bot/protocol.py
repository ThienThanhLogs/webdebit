"""Giao thức kênh ↔ bộ não: mỗi dòng một JSON (NDJSON) qua socket Unix, trường `v` là phiên bản.

Kênh chạy mã bên thứ ba (zca-js), nên bộ não kiểm chặt mọi dòng nhận được: sai khuôn thì bỏ và đếm, không làm theo.
Khuôn mỗi loại dòng ghi ở `specs/zalo-bot.md` (Phần 1) và được kênh kiểm lại ở `kenh/core.js`.

Kênh → bộ não:
    {"v":1,"type":"hello","kenh_version":"0.1.0","own_id":"<uid nick phụ>"|null}
    {"v":1,"type":"state","state":"online","code":null}
    {"v":1,"type":"message","msg_id":"…","thread_id":"…","from_id":"…","ts":<ms>,"kind":"text","text":"…"[,"thread_type":"group"]}
    {"v":1,"type":"sent","ref":"…","ok":true,"code":null[,"msg_id":"<mã tin vừa gửi>"]}
Bộ não → kênh:
    {"v":1,"type":"send","ref":"…","thread_id":"…","text":"…","quote_msg_id":"…"|null[,"thread_type":"group"]}
    {"v":1,"type":"typing","thread_id":"…"[,"thread_type":"group"]}

`thread_type` (11/12/2026, ZALO-BOT-01 Q8 sửa đổi): có giá trị "group" thì `thread_id` là mã nhóm và `from_id` là người nhắn
trong nhóm; thiếu hay "user" là chat riêng như trước, nên kênh và bộ não khác bản vẫn hiểu nhau.

Trang Bot Zalo (11/12/2026, specs/bot-zalo-trang.md), kênh 0.3.0: dòng `message` có thể kèm `from_name` (tên Zalo người gửi, tối
đa 100 ký tự); bộ não hỏi tên nhóm bằng `{"v":1,"type":"group_name","thread_id":"…"}`, kênh trả
`{"v":1,"type":"group_name","thread_id":"…","name":"…"|null}`.

Chọn nhóm trên trang Bot Zalo (11/12/2026), kênh 0.4.0: bộ não hỏi mọi nhóm nick đang ở bằng `{"v":1,"type":"list_groups"}`, kênh trả
một hay nhiều dòng `{"v":1,"type":"groups","ok":true,"groups":[{"thread_id","name","members"}],"last":false}` (tối đa 20 nhóm mỗi
dòng, dòng cuối `last` là true; lấy lỗi thì một dòng `ok` false, `groups` rỗng).

Bot tự nhận ra tin nhóm liên quan, đọc ảnh (11/12/2026, ZALO-BOT-01), kênh 0.5.0:
- kênh gửi lại `hello` khi đã biết `own_id` (sau khi đăng nhập); `sent` kèm `msg_id` của tin vừa gửi. Tin trích lại một tin bot
  gửi (`quote.msg_id`) là gọi thẳng bot; nhắc tên `own_id` là nhắc chủ nick (nick làm việc), không phải gọi bot.
- `message` có thể kèm `mentions` (`[{"uid","pos","len"}]`, tối đa 20, vị trí tính theo ký tự Unicode của `text`) và `quote`
  (`{"owner_id":"<uid người viết tin được trích>"[,"msg_id":"<mã tin được trích>"]}`). Tin ảnh có thể kèm `text` là chú thích ảnh.
- Bộ não xin ảnh của một tin bằng `{"v":1,"type":"fetch_image","msg_id":"…"}`; kênh tải ảnh từ CDN Zalo rồi trả
  `{"v":1,"type":"image","msg_id":"…","ok":true,"du_lieu":"<base64>"}` hay `{…,"ok":false,"code":"…"}`. Chỉ dòng `image` được dài
  tới `MAX_IMAGE_LINE`; ảnh không ghi đĩa ở cả hai phía.
Ảnh bảng kèm câu trả lời (15/12/2026, WECHAT-BOT-01 mục 7): kênh gửi được ảnh thì `hello` có `"gui_anh": true`; bộ não gửi PNG bằng
`{"v":1,"type":"send_image","ref":"…","thread_id":"…","du_lieu":"<base64>"[,"thread_type":"group"]}`, kênh trả dòng `sent` như tin chữ.
Nối WeChat từ web (16/12/2026, WECHAT-BOT-01 mục 8, `noi_wechat.py`): kênh tự ghép được người mới thì `hello` có `"noi": true`.
- Bộ não gửi `{"v":1,"type":"login","ref":"…"}`; kênh trả `{"type":"qr","ref","link"}` mỗi khi có mã mới (`link` là chữ phải vẽ thành QR),
  `{"type":"qr_scanned","ref"}` khi điện thoại đã quét mà chưa xác nhận, rồi một dòng `{"type":"login_done","ref","ok","code","owner"}`.
  `{"type":"login_cancel","ref"}` bỏ lượt đang chờ.
- `{"v":1,"type":"logout","owner":"…"}`: bỏ bot của một người. Kênh gửi `{"type":"accounts","accounts":[{"owner","state","code"}]}` lúc mới
  nối và mỗi khi một bot đổi trạng thái.
Kênh cũ thiếu các khóa của 0.5.0: bộ não không biết tin nào gọi thẳng bot (mọi tin chữ nhóm qua bộ lọc) và không xin ảnh
(`anh_zalo.kenh_reads`).
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass

VERSION = 1
MAX_LINE = 16_384          # byte mỗi dòng nhận; dài hơn thì bỏ cả dòng
MAX_IMAGE_B64 = 2_000_000  # base64 của ảnh tối đa 1,5 MB (= doc_anh.MAX_B64)
MAX_IMAGE_LINE = MAX_IMAGE_B64 + 1024   # riêng dòng `image` được dài tới đây
MAX_MENTIONS = 20
B64 = re.compile(r"^[A-Za-z0-9+/]+={0,2}$")
LONE_SURROGATE = re.compile(f"[{chr(0xD800)}-{chr(0xDFFF)}]")
MAX_TEXT_IN = 4000         # ký tự câu hỏi nhận vào; dài hơn thì cắt và đánh dấu `truncated`
MAX_TEXT_OUT = 2000        # ký tự mỗi tin gửi; bộ não tự tách trước khi gửi
ID = re.compile(r"^[0-9A-Za-z_.:-]{1,64}$")
CODE = re.compile(r"^[a-z_]{1,40}$")
KENH_VERSION = re.compile(r"^[0-9A-Za-z.+-]{1,20}$")
KINDS = ("text", "image", "sticker", "file", "other")
THREAD_TYPES = ("user", "group")
MAX_NAME = 100              # tên người gửi, tên nhóm: dài hơn thì cắt
MAX_ACCOUNTS = 100          # bot tối đa mỗi dòng `accounts`
QR_LINK = re.compile(r"^[!-~]{1,400}$")   # chữ của mã QR: ASCII không khoảng trắng (trang web vẽ, không mở như link)
GROUP_PAGE = 20             # nhóm tối đa mỗi dòng `groups` (kenh/core.js GROUP_PAGE)
MAX_MEMBERS = 1_000_000     # số thành viên lớn hơn là rác
# Trạng thái kênh: đang nối, đã nhận tin, cần quét QR, đang chờ quét, bị phiên khác đá, mất kết nối, lỗi, thiếu hộp cát mạng.
STATES = ("connecting", "online", "login_required", "login_pending", "kicked", "offline", "error", "sandbox_missing")
TS_MAX = 10**14            # mili giây; lớn hơn là rác


class ProtocolError(ValueError):
    """Dòng sai khuôn. `str(error)` là một mã ngắn để đếm, không chứa dữ liệu của dòng."""


@dataclass(frozen=True)
class Hello:
    kenh_version: str
    own_id: str | None
    gui_anh: bool = False   # kênh nhận lệnh `send_image`
    noi: bool = False       # kênh nhận `login`, `login_cancel`, `logout` (kênh WeChat từ 0.4.0)


@dataclass(frozen=True)
class State:
    state: str
    code: str | None


@dataclass(frozen=True)
class Message:
    msg_id: str
    thread_id: str
    from_id: str
    ts_ms: int
    kind: str
    text: str | None
    truncated: bool
    group: bool = False     # tin trong nhóm: thread_id là mã nhóm
    from_name: str | None = None   # tên Zalo người gửi (kênh từ 0.3.0), chỉ để hiện trên trang Bot Zalo
    mentions: tuple[Mention, ...] = ()   # người được nhắc tên trong `text` (kênh từ 0.5.0)
    quote: Quote | None = None           # tin được trích (kênh từ 0.5.0)


@dataclass(frozen=True)
class Mention:
    uid: str
    pos: int      # vị trí trong `text`, tính theo ký tự
    length: int


@dataclass(frozen=True)
class Quote:
    """Tin mà tin này trả lời (trích): người viết và, nếu kênh có, mã tin đó (để biết người ta trả lời câu nào của bot)."""

    owner_id: str
    msg_id: str | None


@dataclass(frozen=True)
class ImageData:
    """Ảnh kênh tải cho một lần `fetch_image`. `data` là base64 (chưa kiểm loại ảnh: `doc_anh.from_zalo` kiểm)."""

    msg_id: str
    ok: bool
    data: str | None
    code: str | None


@dataclass(frozen=True)
class GroupName:
    thread_id: str
    name: str | None


@dataclass(frozen=True)
class GroupEntry:
    thread_id: str
    name: str | None
    members: int | None


@dataclass(frozen=True)
class GroupPage:
    """Một dòng danh sách nhóm; `last` là dòng cuối của lượt. `ok` false: kênh lấy danh sách lỗi."""

    ok: bool
    groups: tuple[GroupEntry, ...]
    last: bool


@dataclass(frozen=True)
class Qr:
    ref: str
    link: str


@dataclass(frozen=True)
class QrScanned:
    ref: str


@dataclass(frozen=True)
class LoginDone:
    """Lượt quét QR xong. `owner` là mã cuộc của người vừa quét, chỉ có khi `ok`."""

    ref: str
    ok: bool
    code: str | None
    owner: str | None


@dataclass(frozen=True)
class Account:
    owner: str
    state: str
    code: str | None


@dataclass(frozen=True)
class Accounts:
    rows: tuple[Account, ...]


@dataclass(frozen=True)
class Sent:
    ref: str
    ok: bool
    code: str | None
    msg_id: str | None = None   # kênh 0.5.0: mã tin vừa gửi (zca-js sendMessage), để biết tin nào trích lại tin của bot


def _id(data: dict, key: str) -> str:
    value = data.get(key)
    if not isinstance(value, str) or not ID.fullmatch(value):
        raise ProtocolError(f"bad_{key}")
    return value


def _optional_id(data: dict, key: str) -> str | None:
    return None if data.get(key) is None else _id(data, key)


def _code(data: dict) -> str | None:
    value = data.get("code")
    if value is None:
        return None
    if not isinstance(value, str) or not CODE.fullmatch(value):
        raise ProtocolError("bad_code")
    return value


def _whole(text: str) -> str:
    """Nửa emoji (surrogate lẻ: kênh cắt tên theo đơn vị UTF-16, hay người gửi dán chữ hỏng) thành ký tự thay thế, để ghi file và gọi
    model không vỡ ở bước mã hóa UTF-8 (16/12/2026)."""
    return LONE_SURROGATE.sub(chr(0xFFFD), text)


def _name(value: object) -> str | None:
    """Tên do Zalo đặt: chuỗi bỏ khoảng trắng đầu cuối, cắt `MAX_NAME`; không phải chuỗi hay rỗng thì None (không làm hỏng dòng)."""
    if not isinstance(value, str) or not value.strip():
        return None
    return _whole(value.strip()[:MAX_NAME])


def _mentions(data: dict) -> tuple[Mention, ...]:
    rows = data.get("mentions")
    if rows is None:
        return ()
    if not isinstance(rows, list) or len(rows) > MAX_MENTIONS:
        raise ProtocolError("bad_mentions")
    out = []
    for row in rows:
        if not isinstance(row, dict):
            raise ProtocolError("bad_mentions")
        pos, length = row.get("pos"), row.get("len")
        if not isinstance(pos, int) or not isinstance(length, int) or isinstance(pos, bool) or isinstance(length, bool) \
                or not (0 <= pos <= MAX_TEXT_IN and 0 <= length <= MAX_TEXT_IN):
            raise ProtocolError("bad_mentions")
        out.append(Mention(_id(row, "uid"), pos, length))
    return tuple(out)


def _quote(data: dict) -> Quote | None:
    raw = data.get("quote")
    if raw is None:
        return None
    if not isinstance(raw, dict):
        raise ProtocolError("bad_quote")
    return Quote(_id(raw, "owner_id"), _optional_id(raw, "msg_id"))


def _image(data: dict) -> ImageData:
    ok, body = data.get("ok"), data.get("du_lieu")
    if not isinstance(ok, bool):
        raise ProtocolError("bad_ok")
    if ok and not (isinstance(body, str) and 0 < len(body) <= MAX_IMAGE_B64 and B64.fullmatch(body)):
        raise ProtocolError("bad_image")
    return ImageData(_id(data, "msg_id"), ok, body if ok else None, _code(data))


def _noi(kind: object, data: dict) -> Qr | QrScanned | LoginDone | Accounts | None:
    """Các dòng ghép người mới của kênh WeChat; loại khác thì None."""
    if kind == "qr":
        link = data.get("link")
        if not isinstance(link, str) or not QR_LINK.fullmatch(link):
            raise ProtocolError("bad_link")
        return Qr(_id(data, "ref"), link)
    if kind == "qr_scanned":
        return QrScanned(_id(data, "ref"))
    if kind == "login_done":
        if not isinstance(data.get("ok"), bool):
            raise ProtocolError("bad_ok")
        return LoginDone(_id(data, "ref"), data["ok"], _code(data), _id(data, "owner") if data["ok"] else None)
    if kind == "accounts":
        rows = data.get("accounts")
        if not isinstance(rows, list) or len(rows) > MAX_ACCOUNTS or not all(isinstance(row, dict) and row.get("state") in STATES for row in rows):
            raise ProtocolError("bad_accounts")
        return Accounts(tuple(Account(_id(row, "owner"), row["state"], _code(row)) for row in rows))
    return None


def parse(line: bytes) -> (Hello | State | Message | Sent | GroupName | GroupPage | ImageData | Qr | QrScanned | LoginDone
                           | Accounts):
    """Một dòng kênh gửi → đối tượng đã kiểm. Sai khuôn: `ProtocolError` với mã ngắn."""
    if len(line) > MAX_IMAGE_LINE:
        raise ProtocolError("too_long")
    try:
        data = json.loads(line)
    except (ValueError, UnicodeDecodeError):
        raise ProtocolError("bad_json") from None
    if not isinstance(data, dict) or data.get("v") != VERSION:
        raise ProtocolError("bad_version")
    kind = data.get("type")
    if kind == "image":
        return _image(data)
    if len(line) > MAX_LINE:
        raise ProtocolError("too_long")
    if kind == "hello":
        version = data.get("kenh_version")
        if not isinstance(version, str) or not KENH_VERSION.fullmatch(version):
            raise ProtocolError("bad_kenh_version")
        return Hello(version, _optional_id(data, "own_id"), data.get("gui_anh") is True, data.get("noi") is True)
    if kind == "state":
        if data.get("state") not in STATES:
            raise ProtocolError("bad_state")
        return State(data["state"], _code(data))
    if kind == "message":
        ts = data.get("ts")
        if not isinstance(ts, int) or isinstance(ts, bool) or not 0 < ts < TS_MAX:
            raise ProtocolError("bad_ts")
        if data.get("kind") not in KINDS:
            raise ProtocolError("bad_kind")
        text = data.get("text")
        if text is not None and not isinstance(text, str):
            raise ProtocolError("bad_text")
        if data["kind"] == "text" and not (text and text.strip()):
            raise ProtocolError("empty_text")
        text = None if text is None else _whole(text)
        thread_type = data.get("thread_type", "user")
        if thread_type not in THREAD_TYPES:
            raise ProtocolError("bad_thread_type")
        truncated = text is not None and len(text) > MAX_TEXT_IN
        return Message(_id(data, "msg_id"), _id(data, "thread_id"), _id(data, "from_id"), ts, data["kind"],
                       text[:MAX_TEXT_IN] if text is not None and truncated else text, truncated, thread_type == "group", _name(data.get("from_name")),
                       _mentions(data), _quote(data))
    if kind == "sent":
        if not isinstance(data.get("ok"), bool):
            raise ProtocolError("bad_ok")
        return Sent(_id(data, "ref"), data["ok"], _code(data), _optional_id(data, "msg_id"))
    if kind == "group_name":
        return GroupName(_id(data, "thread_id"), _name(data.get("name")))
    if kind == "groups":
        return _group_page(data)
    paired = _noi(kind, data)
    if paired is not None:
        return paired
    raise ProtocolError("bad_type")


def _group_page(data: dict) -> GroupPage:
    rows, ok, last = data.get("groups"), data.get("ok"), data.get("last")
    if not isinstance(ok, bool) or not isinstance(last, bool) or not isinstance(rows, list) or len(rows) > GROUP_PAGE:
        raise ProtocolError("bad_groups")
    entries = []
    for row in rows:
        if not isinstance(row, dict):
            raise ProtocolError("bad_groups")
        members = row.get("members")
        if members is not None and (not isinstance(members, int) or isinstance(members, bool) or not 0 <= members < MAX_MEMBERS):
            raise ProtocolError("bad_members")
        entries.append(GroupEntry(_id(row, "thread_id"), _name(row.get("name")), members))
    return GroupPage(ok, tuple(entries), last)


def _line(payload: dict) -> bytes:
    return (json.dumps({"v": VERSION, **payload}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def _group(group: bool) -> dict:
    return {"thread_type": "group"} if group else {}


def send(ref: str, thread_id: str, text: str, quote_msg_id: str | None = None, *, group: bool = False) -> bytes:
    """Lệnh gửi một tin (vào nhóm khi `group`). Tin dài hơn `MAX_TEXT_OUT` phải được tách trước (`split_text`)."""
    if not ID.fullmatch(ref) or not ID.fullmatch(thread_id) or (quote_msg_id is not None and not ID.fullmatch(quote_msg_id)):
        raise ValueError("bad id")
    if not text or len(text) > MAX_TEXT_OUT:
        raise ValueError("text length")
    return _line({"type": "send", "ref": ref, "thread_id": thread_id, "text": text, "quote_msg_id": quote_msg_id, **_group(group)})


def send_image(ref: str, thread_id: str, data: str, *, group: bool = False) -> bytes:
    """Lệnh gửi một ảnh; `data` là base64. Chỉ gửi cho kênh đã khai `gui_anh`."""
    if not ID.fullmatch(ref) or not ID.fullmatch(thread_id):
        raise ValueError("bad id")
    if len(data) > MAX_IMAGE_B64 or not B64.fullmatch(data):
        raise ValueError("bad image")
    return _line({"type": "send_image", "ref": ref, "thread_id": thread_id, "du_lieu": data, **_group(group)})


def _by_id(kind: str, key: str, value: str) -> bytes:
    if not ID.fullmatch(value):
        raise ValueError("bad id")
    return _line({"type": kind, key: value})


def login(ref: str) -> bytes:
    """Xin kênh mở một lượt quét QR cho người mới (chỉ kênh đã khai `noi`)."""
    return _by_id("login", "ref", ref)


def login_cancel(ref: str) -> bytes:
    return _by_id("login_cancel", "ref", ref)


def logout(owner: str) -> bytes:
    """Bỏ bot của một người: kênh xóa tài khoản và thôi lấy tin."""
    return _by_id("logout", "owner", owner)


def list_groups() -> bytes:
    """Hỏi kênh mọi nhóm nick đang ở (trang Bot Zalo chọn nhóm); kênh trả các dòng `groups`."""
    return _line({"type": "list_groups"})


def fetch_image(msg_id: str) -> bytes:
    """Xin kênh tải ảnh của một tin (kênh từ 0.5.0); kênh trả dòng `image`."""
    if not ID.fullmatch(msg_id):
        raise ValueError("bad id")
    return _line({"type": "fetch_image", "msg_id": msg_id})


def group_name(thread_id: str) -> bytes:
    """Hỏi kênh tên một nhóm (trang Bot Zalo); kênh trả dòng `group_name`."""
    if not ID.fullmatch(thread_id):
        raise ValueError("bad id")
    return _line({"type": "group_name", "thread_id": thread_id})


def typing(thread_id: str, *, group: bool = False) -> bytes:
    if not ID.fullmatch(thread_id):
        raise ValueError("bad id")
    return _line({"type": "typing", "thread_id": thread_id, **_group(group)})


def split_text(text: str, limit: int = MAX_TEXT_OUT) -> list[str]:
    """Tách câu trả lời dài thành nhiều tin, ưu tiên cắt ở xuống dòng, rồi khoảng trắng; không bỏ ký tự nào ngoài khoảng trắng ở chỗ cắt."""
    parts: list[str] = []
    rest = text.strip()
    while len(rest) > limit:
        cut = rest.rfind("\n", 0, limit + 1)
        if cut < limit // 2:
            cut = rest.rfind(" ", 0, limit + 1)
        if cut < limit // 2:
            cut = limit
        parts.append(rest[:cut].rstrip())
        rest = rest[cut:].lstrip()
    if rest:
        parts.append(rest)
    return parts
