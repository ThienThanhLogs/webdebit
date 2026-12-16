"""Nối WeChat từ web (WECHAT-BOT-01 mục 8, specs/noi-wechat.md): người có login web tự quét QR, quản lý chọn ai được dùng.

Trước 16/12/2026 thêm một người phải làm tay trên máy chủ: tạo `login-request`, vẽ QR, lấy mã người quét, sửa `users.json`, khởi động
lại bộ não. Nay trang Nối WeChat làm hết: API web khai login của người đang mở trang, kênh trả mã người vừa quét, bộ não ghép hai cái
đó lại và nhận câu hỏi ngay, không khởi động lại.

- File `<state_dir>/noi.json` (0600) của bộ não: login được dùng và cặp mã người ↔ login nối từ web, gộp với mục `users` của file cấu
  hình. Người trong file cấu hình là "cố định": trang không tắt, không gỡ được. File hỏng thì coi như chưa cho ai, chưa nối ai.
- Một login giữ một WeChat nối từ web: nối nick khác thì nick cũ bị gỡ. Một nick đang nối với login khác thì lượt mới bị từ chối.
- Gỡ lúc kênh đang tắt: mã người vào danh sách `go`, gửi lại lệnh `logout` khi kênh nối lại. Bot thôi trả lời ngay, không chờ kênh.
- Mã QR chỉ ở bộ nhớ, chỉ trả cho login đã xin. Trang đóng thì lượt quét tự bỏ khi mã đổi (`AWAY_SECONDS`).

Socket web (API `web/v7_noi_wechat.py`; `noi_ds`, `noi_quyen` chỉ quản lý, do API chặn):

    {"v":1,"type":"noi_xem"|"noi_bat_dau"|"noi_thoi"|"noi_go","login":"…"}  → {"ok","loi","toi": {…}}   (khuôn ở `mine`)
    {"v":1,"type":"noi_ds","login":"…"}                                     → {"ok","loi","ds": {…}}    (khuôn ở `everyone`)
    {"v":1,"type":"noi_quyen","login":"…","ai":"<login>","bat":true|false}  → như `noi_ds` sau khi đổi
"""

from __future__ import annotations

import json
import os
import secrets
import sys
from dataclasses import dataclass
from pathlib import Path

from . import config, hop_thu, protocol
from .protocol import ProtocolError
from .trang_zalo import _line

FILE_NAME = "noi.json"
MAX_SESSIONS = 5          # lượt quét cùng lúc, bằng kênh (kenh_wechat/kenh.js MAX_LOGINS)
AWAY_SECONDS = 90         # trang không hỏi lâu hơn thế mà mã vừa đổi: coi như đã đóng, bỏ lượt quét (thẻ bị che chỉ hỏi mỗi phút một lần)
KEEP_FAILED = 600         # câu báo lượt quét hỏng giữ 10 phút
ACTIVE = ("cho_ma", "cho_quet", "da_quet")
# Mã lỗi của kênh → lý do trang hiện; mã khác là "loi".
FAILURES = {"qr_expired": "het_gio", "busy": "dong"}


@dataclass(frozen=True)
class Mine:
    """Việc của chính người đang mở trang: `xem`, `bat_dau`, `thoi`, `go`."""

    login: str
    act: str


@dataclass(frozen=True)
class Everyone:
    login: str


@dataclass(frozen=True)
class Allow:
    login: str
    who: str
    on: bool


EVENTS = (Mine, Everyone, Allow)
MINE = {"noi_xem": "xem", "noi_bat_dau": "bat_dau", "noi_thoi": "thoi", "noi_go": "go"}


def parse(kind: object, data: dict, login: str) -> Mine | Everyone | Allow | None:
    """Dòng đã qua kiểm `v`, `login` ở `web.parse` → sự kiện; loại khác thì None."""
    keys = set(data)
    if isinstance(kind, str) and kind in MINE and keys == {"v", "type", "login"}:
        return Mine(login, MINE[kind])
    if kind == "noi_ds" and keys == {"v", "type", "login"}:
        return Everyone(login)
    if kind == "noi_quyen" and keys == {"v", "type", "login", "ai", "bat"}:
        who, on = data["ai"], data["bat"]
        if not isinstance(who, str) or not config.LOGIN.fullmatch(who) or not isinstance(on, bool):
            raise ProtocolError("bad_allow")
        return Allow(login, who, on)
    return None


@dataclass
class Session:
    """Một lượt quét QR. `seen`: lần cuối trang hỏi; `at`: lúc trạng thái đổi lần cuối."""

    ref: str
    seen: float
    at: float
    state: str = "cho_ma"
    link: str | None = None
    error: str | None = None


def _stamp(value: object) -> bool:
    return isinstance(value, dict) and isinstance(value.get("luc"), int) and isinstance(value.get("login"), str) \
        and config.LOGIN.fullmatch(value["login"]) is not None


class Book:
    """File `noi.json`: `duoc` login → {"login": người cho, "luc"}; `noi` mã người → {"login", "luc"}; `go` mã người chờ kênh bỏ bot."""

    def __init__(self, path: Path):
        self.path = path
        self.allowed: dict[str, dict] = {}
        self.links: dict[str, dict] = {}
        self.leaving: list[str] = []
        self.broken = False
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            allowed, links, leaving = data["duoc"], data["noi"], data["go"]
            if not (all(config.LOGIN.fullmatch(login) and _stamp(row) for login, row in allowed.items())
                    and all(protocol.ID.fullmatch(owner) and _stamp(row) for owner, row in links.items())
                    and all(isinstance(owner, str) and protocol.ID.fullmatch(owner) for owner in leaving)):
                raise ValueError("shape")
        except FileNotFoundError:
            return
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            self.broken = True
            return
        self.allowed, self.links, self.leaving = allowed, links, leaving

    def save(self, *, allowed: dict | None = None, links: dict | None = None, leaving: list | None = None) -> None:
        """Ghi file tạm rồi thay (0600), xong mới đổi bản trong bộ nhớ. Ghi lỗi: giữ nguyên như trước, ném OSError."""
        allowed = self.allowed if allowed is None else allowed
        links = self.links if links is None else links
        leaving = self.leaving if leaving is None else leaving
        tmp = self.path.with_name(self.path.name + ".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump({"duoc": allowed, "noi": links, "go": leaving}, handle, ensure_ascii=False)
        os.replace(tmp, self.path)
        self.allowed, self.links, self.leaving, self.broken = allowed, links, leaving, False


class Noi:
    """Trạng thái nối WeChat của bộ não. `service` là `brain.Service`; mọi lệnh trả về là dòng gửi kênh."""

    def __init__(self, service):
        self.service = service
        self.book = Book(service.cfg.state_dir / FILE_NAME)
        if self.book.broken:
            print("zalo-bot: noi.json hỏng, coi như chưa ai nối WeChat từ web", file=sys.stderr)
        self.fixed = {user.zalo_id: user.login for user in service.users.values()}   # người ở file cấu hình
        self.supported = False                      # kênh đang nối khai `noi`
        self.accounts: dict[str, protocol.Account] = {}
        self.sessions: dict[str, Session] = {}      # login → lượt quét gần nhất
        # Người đã thêm vào file cấu hình thì file đó quyết, cặp nối từ web của họ bỏ qua.
        self.book.links = {owner: row for owner, row in self.book.links.items() if owner not in self.fixed}
        self.book.leaving = [owner for owner in self.book.leaving if owner not in self.fixed]
        for owner, row in self.book.links.items():
            service.users[owner] = config.User(owner, row["login"], "admin")   # "admin" là trần, vai trò do web quyết mỗi câu

    # ---- dòng của kênh ----
    def on_hello(self, event: protocol.Hello) -> list[bytes]:
        self.supported = event.noi
        self.accounts = {}
        for session in self.sessions.values():
            if session.state in ACTIVE:
                self._fail(session, "loi")   # kênh vừa chạy lại: lượt quét cũ không còn
        return [protocol.logout(owner) for owner in self.book.leaving] if event.noi else []

    def on_event(self, event: protocol.Qr | protocol.QrScanned | protocol.LoginDone | protocol.Accounts, now: float) -> list[bytes]:
        if isinstance(event, protocol.Accounts):
            self.accounts = {row.owner: row for row in event.rows}
            left = [owner for owner in self.book.leaving if owner in self.accounts]
            if left != self.book.leaving:
                self._save(leaving=left)
            return []
        login, session = next(((login, held) for login, held in self.sessions.items() if held.ref == event.ref), (None, None))
        if isinstance(event, protocol.LoginDone):
            return self._done(event, login, session, now)
        if login is None or session is None or session.state not in ACTIVE:
            return [protocol.login_cancel(event.ref)]
        if isinstance(event, protocol.QrScanned):
            session.state, session.at = "da_quet", now
            return []
        if now - session.seen > AWAY_SECONDS:
            del self.sessions[login]
            return [protocol.login_cancel(event.ref)]
        session.state, session.link, session.at = "cho_quet", event.link, now
        return []

    def _done(self, event: protocol.LoginDone, login: str | None, session: Session | None, now: float) -> list[bytes]:
        users = self.service.users
        if not event.ok or event.owner is None:
            if session is not None and session.state in ACTIVE:
                self._fail(session, FAILURES.get(event.code or "", "loi"), now)
            return []
        owner = event.owner
        if login is None or session is None or session.state not in ACTIVE or not self.may(login):
            # Không còn biết lượt này của ai, hay quyền vừa bị tắt: người chưa nối thì bỏ bot vừa tạo.
            if session is not None and session.state in ACTIVE:
                self._fail(session, "chua_duoc", now)
            return [] if owner in users else [protocol.logout(owner)]
        held = users.get(owner)
        if held is not None and held.login != login:
            self._fail(session, "nick_khac", now)   # nick này vẫn là của người cũ, quyền không đổi
            return []
        old = [other for other, row in self.book.links.items() if row["login"] == login and other != owner]
        commands = []
        if owner not in self.fixed:
            links = {other: row for other, row in self.book.links.items() if other not in old}
            links[owner] = {"login": login, "luc": int(now * 1000)}
            leaving = [other for other in self.book.leaving if other != owner] + old
            if not self._save(links=links, leaving=leaving):
                self._fail(session, "ghi", now)
                return [] if held is not None else [protocol.logout(owner)]
            users[owner] = config.User(owner, login, "admin")
            commands = self._forget(old)
        del self.sessions[login]
        self._log(login, "noi_xong", now)
        return commands

    # ---- việc từ web ----
    def may(self, login: str) -> bool:
        return login in self.book.allowed or login in self.fixed.values()

    def ready(self) -> bool:
        return self.supported and self.service.writer is not None and self.service.kenh.state != "sandbox_missing"

    def start(self, login: str, now: float) -> tuple[str | None, list[bytes]]:
        if not self.may(login):
            return "chua_duoc", []
        if not self.ready():
            return "kenh", []
        held = self.sessions.get(login)
        if held is not None and held.state in ACTIVE:
            return None, []   # bấm hai lần, hai tab: cùng một mã
        if sum(session.state in ACTIVE for session in self.sessions.values()) >= MAX_SESSIONS:
            return "dong", []
        session = self.sessions[login] = Session(secrets.token_hex(8), now, now)
        return None, [protocol.login(session.ref)]

    def cancel(self, login: str) -> list[bytes]:
        session = self.sessions.pop(login, None)
        return [protocol.login_cancel(session.ref)] if session is not None and session.state in ACTIVE else []

    def remove(self, login: str, by: str, now: float, *, allowed: dict | None = None) -> tuple[str | None, list[bytes]]:
        """Gỡ WeChat nối từ web của một login (và bỏ quyền khi có `allowed` mới). Bot thôi trả lời ngay."""
        mine = [owner for owner, row in self.book.links.items() if row["login"] == login]
        if not mine and allowed is None:
            return ("co_dinh" if login in self.fixed.values() else None), []
        links = {owner: row for owner, row in self.book.links.items() if owner not in mine}
        if not self._save(allowed=allowed, links=links, leaving=[*self.book.leaving, *mine]):
            return "ghi", []
        if mine:
            self._log(login, "noi_go", now, by)
        return None, self._forget(mine)

    def allow(self, who: str, on: bool, by: str, now: float) -> tuple[str | None, list[bytes]]:
        if who in self.fixed.values():
            return "co_dinh", []
        if on == (who in self.book.allowed):
            return None, []
        if on:
            saved = self._save(allowed={**self.book.allowed, who: {"login": by, "luc": int(now * 1000)}})
            error, commands = (None if saved else "ghi"), []
        else:
            allowed = {login: row for login, row in self.book.allowed.items() if login != who}
            error, commands = self.remove(who, by, now, allowed=allowed)
            if error is None:
                commands = [*self.cancel(who), *commands]
        if error is None:
            self._log(who, "noi_bat" if on else "noi_tat", now, by)
        return error, commands

    # ---- phần trả trang ----
    def _link(self, owner: str, since: int | None) -> dict:
        now_ms = int(self.service.clock() * 1000)
        account = self.accounts.get(owner)
        return {"luc": since, "co_dinh": owner in self.fixed, "tt": account.state if account else "offline",
                "het_phien": bool(account and account.code == "session_expired"),
                "tin_cuoi": self.service.inbox.last_ms(hop_thu.file_key(False, owner), now_ms)}

    def _link_of(self, login: str) -> dict | None:
        """WeChat của một login: cái nối từ web trước, không có thì cái ở file cấu hình."""
        row = next(((owner, row["luc"]) for owner, row in self.book.links.items() if row["login"] == login), None)
        row = row or next(((owner, None) for owner, held in self.fixed.items() if held == login), None)
        return self._link(*row) if row else None

    def mine(self, login: str, now: float) -> dict:
        session = self.sessions.get(login)
        if session is not None and session.state not in ACTIVE and now - session.at > KEEP_FAILED:
            del self.sessions[login]
            session = None
        if session is not None:
            session.seen = now
        return {"duoc": self.may(login), "kenh": self.ready(), "noi": self._link_of(login),
                "phien": None if session is None else {"tt": session.state, "ma": session.link if session.state == "cho_quet" else None,
                                                       "loi": session.error}}

    def everyone(self) -> dict:
        budget = getattr(self.service.answerer, "budget", None)
        spent, cap = budget.today(self.service.clock()) if budget is not None else (0, 0)
        fixed = set(self.fixed.values())
        rows = [{"login": login, "co_dinh": login in fixed, "boi": self.book.allowed.get(login, {}).get("login"),
                 "luc": self.book.allowed.get(login, {}).get("luc"), "noi": self._link_of(login)}
                for login in sorted(fixed | set(self.book.allowed))]
        return {"nguoi": rows, "kenh": self.ready(), "tien_nano_usd": spent, "tran_nano_usd": cap}

    # ---- nội bộ ----
    def _fail(self, session: Session, reason: str, now: float | None = None) -> None:
        session.state, session.link, session.error = "loi", None, reason
        session.at = self.service.clock() if now is None else now

    def _forget(self, owners: list[str]) -> list[bytes]:
        """Thôi trả lời các mã người đã gỡ khỏi file; kênh chưa nối thì lệnh mất, `go` gửi lại khi kênh nối."""
        for owner in owners:
            self.service.users.pop(owner, None)
        return [protocol.logout(owner) for owner in owners]

    def _save(self, **change) -> bool:
        try:
            self.book.save(**change)
        except OSError:
            self.service.counters.add("noi_ghi_loi", self.service.clock())
            return False
        return True

    def _log(self, login: str, outcome: str, now: float, by: str | None = None) -> None:
        self.service.write_log({"login": by or login, "outcome": outcome, **({"ai": login} if by else {})}, now)


async def handle(channel, event: Mine | Everyone | Allow) -> bytes:
    service = channel.service
    noi, now = service.noi, service.clock()
    error, commands = None, []
    if isinstance(event, Everyone):
        return _line({"type": "noi_ds", "ok": True, "loi": None, "ds": noi.everyone()})
    if isinstance(event, Allow):
        error, commands = noi.allow(event.who, event.on, event.login, now)
        await service.send(commands, record=False)
        return _line({"type": "noi_quyen", "ok": error is None, "loi": error, **({} if error else {"ds": noi.everyone()})})
    if event.act == "bat_dau":
        error, commands = noi.start(event.login, now)
    elif event.act == "thoi":
        commands = noi.cancel(event.login)
    elif event.act == "go":
        error, commands = noi.remove(event.login, event.login, now)
    await service.send(commands, record=False)
    kind = next(name for name, act in MINE.items() if act == event.act)
    return _line({"type": kind, "ok": error is None, "loi": error, **({} if error else {"toi": noi.mine(event.login, now)})})
