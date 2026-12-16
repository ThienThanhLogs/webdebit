"""Cấu hình bộ não: cờ bật, danh sách người hỏi, đường dẫn. Không in hay ghi giá trị bí mật.

Danh sách người hỏi `/etc/webdebit-zalo-bot/zalo-bot.json` (thư mục 0750 và file 0640, chủ root, nhóm của bộ não;
không để trong `/etc/webdebit` vì thư mục đó 0700 của `v7app`, bộ não không vào được):

    {"users": [{"zalo_id": "<uid Zalo>", "login": "<login Tailscale>", "role": "user"}],
     "web": [{"login": "<login Tailscale>", "role": "user"}]}

Mục `web` (HOI-WEB-01, không bắt buộc): login chỉ hỏi qua ô chat trên web. Người ở mục `users` cũng hỏi được trên web.
Dòng `{"login": "*"}` (người dùng chốt 4/12/2026 "mở cho mọi người trên web") cho mọi login mà web đã cho vào (ACCESS-01,
QUYEN-02) hỏi trên web: API chỉ khai login đã qua danh sách của web. Login có dòng riêng thì theo dòng riêng.

Mục `groups` (ZALO-BOT-01 Q8 sửa đổi 11/12/2026, không bắt buộc): nhóm Zalo nội bộ mà bot trả lời mọi người nhắn trong
nhóm, bằng login và vai trò của dòng nhóm: `{"groups": [{"group_id": "<mã nhóm Zalo>", "login": "<login>", "role": "admin"}]}`.
Nhóm không có trong mục này (kể cả nhóm có khách) bị bỏ như trước. Không để khách vào nhóm có trong mục này.

Vai trò lấy từ web mỗi câu hỏi (trang Người dùng, QUYEN-02; `tools.web_role`), nên hạ quyền trên web là bot theo ngay.
`role` trong file không bắt buộc và chỉ hạ được quyền: ghi "user" thì bot luôn coi là user dù web là admin. Bộ não chỉ trả lời
người có trong file; thiếu file là không ai được hỏi.
"""

from __future__ import annotations

import json
import os
import re
import stat
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

from .protocol import ID

ENABLED_ENV = "WEBDEBIT_ZALO_BOT"                 # "1" mới trả lời; khác "1" thì chỉ đếm (cờ tắt hẳn của spec)
USERS_ENV = "WEBDEBIT_ZALO_BOT_USERS"
SOCKET_ENV = "WEBDEBIT_ZALO_BOT_SOCKET"
WEB_SOCKET_ENV = "WEBDEBIT_ZALO_BOT_WEB_SOCKET"   # HOI-WEB-01: socket kênh web, chỉ API web nối được
STATE_ENV = "WEBDEBIT_ZALO_BOT_STATE"
RELEASE_ENV = "WEBDEBIT_ZALO_BOT_RELEASE"
MODEL_ENV = "WEBDEBIT_ZALO_BOT_MODEL"            # trống: chưa gọi model, trả câu cố định (PR-1)
EFFORT_ENV = "WEBDEBIT_ZALO_BOT_EFFORT"
CAP_ENV = "WEBDEBIT_ZALO_BOT_CAP_USD"            # trần chi phí ngày (Q4), USD
CAP_MAX = 10                                     # Q4: 3 USD/ngày (24/11/2026), nâng 10 USD/ngày (người dùng chốt 7/12/2026); nâng nữa cần quyết định mới
LINK_ENV = "WEBDEBIT_ZALO_BOT_LINK_BASE"         # gốc link trang web (địa chỉ Tailscale Serve), không ghi vào repo
API_ENV = "WEBDEBIT_ZALO_BOT_API"
HERMES_URL_ENV = "WEBDEBIT_ZALO_BOT_HERMES_URL"      # HERMES-WEB-01: API của container hermes-web (http://<IP>:<cổng>)
HERMES_KEY_ENV = "WEBDEBIT_ZALO_BOT_HERMES_KEY"      # API_SERVER_KEY của container đó, file môi trường trên hao
HERMES_SOCKET_ENV = "WEBDEBIT_ZALO_BOT_HERMES_SOCKET"
GEMINI_KEY_ENV = "GEMINI_API_KEY"                # bộ lọc tin nhóm (loc_gemini); trống: Haiku lọc như trước
DOCS_ENV = "WEBDEBIT_ZALO_BOT_DOCS"              # gốc có docs/ và specs/ cho công cụ tra tài liệu (mặc định: bản phát hành)
USERS_FILE = "/etc/webdebit-zalo-bot/zalo-bot.json"
SOCKET_FILE = "/run/v7-zalo-sock/kenh.sock"
WEB_SOCKET_FILE = "/run/v7-zalo-web/web.sock"
HERMES_SOCKET_FILE = "/run/v7-hermes-web/so.sock"   # công cụ sổ cho container hermes-web
STATE_DIR = "/srv/v7/zalo-bot"
RELEASE_LINK = "/srv/v7/auto-releases/current"
ROLES = ("admin", "user")
EVERYONE = "*"                                   # mục `web`: mọi login web cho vào (HOI-WEB-01, chốt 4/12/2026)
LOGIN = re.compile(r"^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,255}$")
MODELS = ("claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5")   # phải có trong bảng giá ở budget.py
EFFORTS = ("low", "medium", "high")   # xhigh/max chưa đo: suy nghĩ dài hơn dễ chạm MAX_TOKENS (F10)
LINK = re.compile(r"^https://[A-Za-z0-9.-]{1,253}(:\d{1,5})?$")
HERMES_URL = re.compile(r"^http://\d{1,3}(\.\d{1,3}){3}:\d{1,5}$")   # chỉ IP: không phân giải tên, không đi qua proxy
HERMES_KEY = re.compile(r"^[A-Za-z0-9._~+/=-]{16,256}$")
GEMINI_KEY = re.compile(r"^[A-Za-z0-9._-]{20,256}$")


class ConfigError(ValueError):
    """Cấu hình sai: bộ não dừng thay vì chạy với danh sách mơ hồ."""


@dataclass(frozen=True)
class User:
    zalo_id: str
    login: str
    role: str


@dataclass(frozen=True)
class Config:
    enabled: bool
    users_file: Path
    socket: Path
    state_dir: Path
    release_link: Path
    model: str | None = None
    effort: str = "medium"
    cap_usd: int = 10
    link_base: str = ""
    api_base: str = "http://127.0.0.1:8780"
    docs_root: Path | None = None
    web_socket: Path | None = None
    hermes_url: str = ""
    hermes_key: str = field(default="", repr=False)
    hermes_socket: Path | None = None
    gemini_key: str = field(default="", repr=False)

    @property
    def status_file(self) -> Path:
        return self.state_dir / "status.json"

    @property
    def memory_file(self) -> Path:
        return self.state_dir / "brain-state.json"

    @property
    def log_dir(self) -> Path:
        return self.state_dir / "log"


def from_env(env: Mapping[str, str] | None = None) -> Config:
    """Đọc cấu hình từ biến môi trường của unit. Giá trị sai: `ConfigError` (không chạy với cấu hình đoán)."""
    env = os.environ if env is None else env
    model = env.get(MODEL_ENV) or None
    if model is not None and model not in MODELS:
        raise ConfigError("model_unknown")
    effort = env.get(EFFORT_ENV) or "medium"
    if effort not in EFFORTS:
        raise ConfigError("effort_unknown")
    cap = env.get(CAP_ENV) or str(CAP_MAX)
    if not cap.isdigit() or not 1 <= int(cap) <= CAP_MAX:
        raise ConfigError("cap_usd")
    link = env.get(LINK_ENV) or ""
    if link and not LINK.fullmatch(link):
        raise ConfigError("link_base")
    hermes_url, hermes_key = env.get(HERMES_URL_ENV) or "", env.get(HERMES_KEY_ENV) or ""
    if bool(hermes_url) != bool(hermes_key) or (hermes_url and not (HERMES_URL.fullmatch(hermes_url) and HERMES_KEY.fullmatch(hermes_key))):
        raise ConfigError("hermes_config")
    gemini_key = env.get(GEMINI_KEY_ENV) or ""
    if gemini_key and not GEMINI_KEY.fullmatch(gemini_key):
        raise ConfigError("gemini_key")
    return Config(enabled=env.get(ENABLED_ENV) == "1", users_file=Path(env.get(USERS_ENV) or USERS_FILE),
                  socket=Path(env.get(SOCKET_ENV) or SOCKET_FILE), state_dir=Path(env.get(STATE_ENV) or STATE_DIR),
                  release_link=Path(env.get(RELEASE_ENV) or RELEASE_LINK), model=model, effort=effort, cap_usd=int(cap),
                  link_base=link, api_base=env.get(API_ENV) or "http://127.0.0.1:8780",
                  docs_root=Path(env.get(DOCS_ENV) or env.get(RELEASE_ENV) or RELEASE_LINK),
                  web_socket=Path(env.get(WEB_SOCKET_ENV) or WEB_SOCKET_FILE), hermes_url=hermes_url, hermes_key=hermes_key,
                  hermes_socket=Path(env.get(HERMES_SOCKET_ENV) or HERMES_SOCKET_FILE), gemini_key=gemini_key)


def _read(path: Path) -> object:
    """Nội dung file danh sách. Không có file: None. File người khác ghi được hoặc không đọc được: `ConfigError`."""
    try:
        mode = stat.S_IMODE(path.stat().st_mode)
    except FileNotFoundError:
        return None
    if os.name == "posix" and mode & 0o022:
        raise ConfigError("users_file_writable")    # nhóm hay người khác ghi được thì ai cũng tự thêm mình vào
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise ConfigError("users_file_unreadable") from None


def load_users(path: Path) -> dict[str, User]:
    """Đọc danh sách người hỏi theo Zalo id. Không có file: rỗng. File người khác ghi được hoặc sai khuôn: `ConfigError`."""
    data = _read(path)
    if data is None:
        return {}
    rows = data.get("users") if isinstance(data, dict) else None
    if not isinstance(rows, list):
        raise ConfigError("users_missing")
    users: dict[str, User] = {}
    for row in rows:
        if not isinstance(row, dict) or not {"zalo_id", "login"} <= set(row) <= {"zalo_id", "login", "role"}:
            raise ConfigError("user_shape")
        zalo_id, login, role = row["zalo_id"], row["login"], row.get("role", "admin")   # "admin": trần, web quyết
        if not isinstance(zalo_id, str) or not ID.fullmatch(zalo_id):
            raise ConfigError("user_zalo_id")
        if not isinstance(login, str) or not LOGIN.fullmatch(login):
            raise ConfigError("user_login")
        if role not in ROLES:
            raise ConfigError("user_role")
        if zalo_id in users:
            raise ConfigError("user_duplicate")
        users[zalo_id] = User(zalo_id, login, role)
    return users


def load_groups(path: Path) -> dict[str, User]:
    """Nhóm Zalo được trả lời (mục `groups`), theo mã nhóm → người hỏi chung của nhóm. `zalo_id` của người đó là `g:<mã nhóm>`
    để hàng chờ, khóa và ngữ cảnh của nhóm tách khỏi chat riêng. Không có mục hay không có file: rỗng. Sai khuôn: `ConfigError`."""
    data = _read(path)
    rows = data.get("groups", []) if isinstance(data, dict) else []
    if not isinstance(rows, list):
        raise ConfigError("groups_shape")
    groups: dict[str, User] = {}
    for row in rows:
        if not isinstance(row, dict) or not {"group_id", "login"} <= set(row) <= {"group_id", "login", "role"}:
            raise ConfigError("group_shape")
        group_id, login, role = row["group_id"], row["login"], row.get("role", "admin")   # "admin": trần, web quyết
        if not isinstance(group_id, str) or not ID.fullmatch(group_id) or len(group_id) > 62:
            raise ConfigError("group_id")
        if not isinstance(login, str) or not LOGIN.fullmatch(login):
            raise ConfigError("user_login")
        if role not in ROLES:
            raise ConfigError("user_role")
        if group_id in groups:
            raise ConfigError("group_duplicate")
        groups[group_id] = User(f"g:{group_id}", login, role)
    return groups


def load_web_users(path: Path) -> dict[str, User]:
    """Người hỏi qua ô chat trên web (HOI-WEB-01), theo login: mọi login ở mục `users` cộng mục `web`. Không có file: rỗng.

    Một login có nhiều dòng mà vai trò khác nhau thì lấy vai trò thấp hơn (`role` chỉ hạ được quyền). Dòng `"*"` nằm ở khóa
    `EVERYONE`; tra người hỏi theo login bằng `web_asker`."""
    people: dict[str, User] = {}

    def add(login: str, role: str) -> None:
        held = people.get(login)
        people[login] = User("", login, "user" if "user" in (role, held.role if held else role) else "admin")

    for user in load_users(path).values():
        add(user.login, user.role)
    data = _read(path)
    rows = data.get("web", []) if isinstance(data, dict) else []
    if not isinstance(rows, list):
        raise ConfigError("web_users_shape")
    seen: set[str] = set()
    for row in rows:
        if not isinstance(row, dict) or not {"login"} <= set(row) <= {"login", "role"}:
            raise ConfigError("web_user_shape")
        login, role = row["login"], row.get("role", "admin")   # "admin": trần, web quyết
        if not isinstance(login, str) or not (login == EVERYONE or LOGIN.fullmatch(login)):
            raise ConfigError("user_login")
        if role not in ROLES:
            raise ConfigError("user_role")
        if login in seen:
            raise ConfigError("user_duplicate")
        seen.add(login)
        add(login, role)
    return people


def web_asker(people: dict[str, User], login: str) -> User | None:
    """Người hỏi web của một login: dòng riêng của login trước; không có thì dòng `"*"` (vai trò của dòng đó) mang đúng login
    này, vì bộ não tra API bằng danh tính người hỏi. Không có cả hai: None (không được hỏi)."""
    if login == EVERYONE:
        return None
    if login in people:
        return people[login]
    everyone = people.get(EVERYONE)
    return User("", login, everyone.role) if everyone else None


def load_hermes_logins(path: Path) -> frozenset[str]:
    """Login được Hermes web trả lời trên ô chat (HERMES-WEB-01, mục `hermes_web` của file danh sách): login riêng hoặc `"*"` (mọi
    người hỏi web). Không có mục hay không có file: rỗng, mọi câu giữ bộ trả lời cũ. Sai khuôn: `ConfigError`."""
    data = _read(path)
    rows = data.get("hermes_web", []) if isinstance(data, dict) else []
    if not isinstance(rows, list) or not all(isinstance(row, str) and (row == EVERYONE or LOGIN.fullmatch(row)) for row in rows):
        raise ConfigError("hermes_web")
    return frozenset(rows)
