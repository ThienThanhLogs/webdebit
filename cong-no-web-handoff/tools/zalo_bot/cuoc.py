"""Lịch sử cuộc hỏi của trang Hỏi đáp (HOI-MAN-01 mục 7, specs/hoi-web.md): như thanh lịch sử của Claude, ChatGPT.

- Trang đặt mã cho mỗi cuộc mới (16 hex) và gửi kèm từng câu (`cuoc` ở `web_ask`, `web_open`). Bộ não trả lời xong thì ghi lượt
  đó vào cuộc, trước khi gửi câu trả lời về: câu hỏi, chữ trả lời, dòng nguồn, link, màn, bước tra, đoạn nghĩ (đã che số). Trang
  đọc danh sách ngay sau khi nhận câu trả lời nên luôn thấy lượt vừa xong.
- Ngữ cảnh câu sau (`HISTORY_TURNS` lượt đã trả lời hay hỏng, sau lần "câu mới" gần nhất) lấy từ chính cuộc đó, kể cả cuộc của hôm trước:
  hỏi tiếp cuộc cũ thì bot nhớ cuộc đó và không lẫn với cuộc khác. Số trong ngữ cảnh vẫn không lọt vào câu trả lời mới nếu không có
  trong kết quả tra mới (bộ kiểm số).
- Mỗi login một file `cuoc/<băm login>.json` (0600, ghi nguyên tử) trong thư mục của bộ não, ngoài DB và schema `tien`; trong file
  ghi lại login và đọc ra phải khớp. Mỗi người chỉ thấy cuộc của mình. Tối đa `MAX_CHATS` cuộc, mỗi cuộc `MAX_TURNS` lượt và
  `MAX_CHAT_BYTES`, cả file `MAX_FILE_BYTES`; cuộc không đụng tới quá `KEEP_DAYS` ngày thì bỏ (như nhật ký bộ não). Xóa được từng
  cuộc. File hỏng thì báo `hong`, không ghi đè: câu trả lời vẫn về, chỉ không lưu.

Dòng socket kênh web (cùng socket, cùng khuôn với `web.py`):

    API → bộ não  {"v":1,"type":"web_chats","login":"…"}
    API → bộ não  {"v":1,"type":"web_chat","login":"…","id":"<16 hex>"}
    API → bộ não  {"v":1,"type":"web_chat_del","login":"…","id":"<16 hex>"}
    bộ não → API  {"v":1,"type":"web_chat_list","ok":true|false,"loi":null|"<mã>","cuoc":[{"id","tieu_de","sua","so_cau"}]}
    bộ não → API  {"v":1,"type":"web_chat_one","ok":true|false,"loi":null|"<mã>","cuoc":{"id","tieu_de","sua","luot":[…]}|null}

`sua`, `luc` là mili giây epoch (trình duyệt dùng thẳng như `Date.now()`); `tra` là mili giây từ lúc hỏi tới lúc trả lời.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import re
import threading
from dataclasses import dataclass
from pathlib import Path

from . import config, protocol, state
from .protocol import ProtocolError

DIR_NAME = "cuoc"
MAX_CHATS = 50
MAX_TURNS = 15                # trang giữ 30 dòng (câu hỏi và câu trả lời) mỗi cuộc
MAX_CHAT_BYTES = 200_000      # một cuộc vừa một dòng socket (API đọc tối đa 320 KB); một lượt tối đa ~150 KB
MAX_FILE_BYTES = 4_000_000
KEEP_DAYS = 90
# Câu hỏi của lượt hỏng vẫn là ngữ cảnh, câu đáp để rỗng, để người hỏi gõ thêm mã hay tên là tiếp được (25/12/2026). Câu bị từ chối và câu hết
# hạn mức thì không giữ.
UNANSWERED = frozenset({"not_sure", "too_slow", "error"})
HISTORY_TURNS = 10            # như ngữ cảnh của kênh Zalo (brain.HISTORY_TURNS), không giới hạn giờ: cuộc là do người dùng chọn
TITLE_CHARS = 80
CHAT_ID = re.compile(r"^[0-9a-f]{16}$")
REF = re.compile(r"^[0-9a-f]{16}$")
PIN_ID = re.compile(r"^[0-9a-f]{8}$")
TURN_KEYS = frozenset({"ref", "hoi", "luc", "ket_qua", "tra_loi", "ghi_chu", "mo", "man", "buoc", "nghi", "tra", "ghim", "bao_sai"})
OPTIONAL_KEYS = frozenset({"viec", "mo_them"})
NOT_KEPT = frozenset({"off", "busy"})   # không phải câu trả lời của cuộc: login chưa bật, đang tra đủ 3 câu
RESET = "reset"


def title_of(question: str) -> str:
    """Tên cuộc: câu hỏi đầu, gộp khoảng trắng, dài quá thì cắt kèm dấu …"""
    words = " ".join(question.split())
    return words if len(words) <= TITLE_CHARS else words[:TITLE_CHARS - 1].rstrip() + "…"


def _int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value >= 0


def valid_turn(turn: object) -> bool:
    """Một lượt đúng khuôn (đủ khóa, đúng kiểu). Trần độ dài là của API (`v7_hoi_cuoc`), ở đây chỉ chặn file hỏng."""
    # `viec` (phiếu thu nháp, HOI-LAM-01 mục 1) và `mo_them` (nút mở đúng chỗ, mục 4) chỉ có ở lượt có chúng; file cũ không có.
    if not isinstance(turn, dict) or set(turn) - OPTIONAL_KEYS != TURN_KEYS:
        return False
    if any(key in turn and not (isinstance(turn[key], list) and all(isinstance(row, dict) for row in turn[key])) for key in OPTIONAL_KEYS):
        return False
    return ((turn["ref"] is None or (isinstance(turn["ref"], str) and bool(REF.fullmatch(turn["ref"]))))
            and isinstance(turn["hoi"], str) and _int(turn["luc"]) and isinstance(turn["ket_qua"], str)
            and isinstance(turn["tra_loi"], str) and isinstance(turn["ghi_chu"], list)
            and all(isinstance(note, str) for note in turn["ghi_chu"])
            and (turn["mo"] is None or isinstance(turn["mo"], str)) and (turn["man"] is None or isinstance(turn["man"], dict))
            and isinstance(turn["buoc"], list) and all(isinstance(name, str) for name in turn["buoc"])
            and isinstance(turn["nghi"], list) and all(isinstance(row, dict) for row in turn["nghi"])
            and _int(turn["tra"]) and (turn["ghim"] is None or (isinstance(turn["ghim"], str) and bool(PIN_ID.fullmatch(turn["ghim"]))))
            and isinstance(turn["bao_sai"], bool))


def _valid_chat(chat: object) -> bool:
    return (isinstance(chat, dict) and set(chat) == {"id", "tieu_de", "tao", "sua", "luot"}
            and isinstance(chat["id"], str) and bool(CHAT_ID.fullmatch(chat["id"])) and isinstance(chat["tieu_de"], str)
            and _int(chat["tao"]) and _int(chat["sua"]) and isinstance(chat["luot"], list) and all(valid_turn(t) for t in chat["luot"]))


def turn(*, ref: str | None, question: str, asked_ms: int, outcome: str, text: str, notes: list[str] | tuple = (),
         link: str | None = None, screen: dict | None = None, steps: list[str] | tuple = (), thinks: list[dict] | tuple = (),
         took_ms: int = 0, pin: str | None = None, drafts: list[dict] | tuple = (), opens: list[dict] | tuple = ()) -> dict:
    """Một lượt để ghi: câu hỏi như trang hiện và câu trả lời như bộ não gửi về."""
    answered = outcome == "answered"
    return {"ref": ref, "hoi": question, "luc": max(int(asked_ms), 0), "ket_qua": outcome, "tra_loi": text, "ghi_chu": list(notes),
            "mo": link, "man": screen if answered else None, "buoc": list(steps), "nghi": [dict(row) for row in thinks],
            "tra": max(int(took_ms), 0), "ghim": pin, "bao_sai": False,
            **({"viec": [dict(row) for row in drafts]} if answered and drafts else {}),
            **({"mo_them": [dict(row) for row in opens]} if answered and opens else {})}


def _size(value: object) -> int:
    return len(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


class ChatError(Exception):
    """Mã lỗi ngắn trả về API: `hong` (file hỏng), `khong_co` (không có cuộc này)."""


@dataclass(frozen=True)
class ListChats:
    login: str


@dataclass(frozen=True)
class GetChat:
    login: str
    chat_id: str


@dataclass(frozen=True)
class DeleteChat:
    login: str
    chat_id: str


EVENTS = (ListChats, GetChat, DeleteChat)


def parse(kind: object, data: dict, login: str) -> ListChats | GetChat | DeleteChat | None:
    """Dòng lịch sử đã qua kiểm `v`, `login` ở `web.parse` → sự kiện; loại khác thì None. Mã sai khuôn: `ProtocolError`."""
    keys = set(data)
    if kind == "web_chats" and keys == {"v", "type", "login"}:
        return ListChats(login)
    if kind in ("web_chat", "web_chat_del") and keys == {"v", "type", "login", "id"}:
        chat_id = data["id"]
        if not isinstance(chat_id, str) or not CHAT_ID.fullmatch(chat_id):
            raise ProtocolError("bad_id")
        return GetChat(login, chat_id) if kind == "web_chat" else DeleteChat(login, chat_id)
    return None


def chat_id_of(data: dict) -> str | None:
    """Trường `cuoc` (tùy chọn) của `web_ask`, `web_open`: mã cuộc hay None; sai khuôn thì `ProtocolError`."""
    if "cuoc" not in data:
        return None
    value = data["cuoc"]
    if not isinstance(value, str) or not CHAT_ID.fullmatch(value):
        raise ProtocolError("bad_chat")
    return value


class Store:
    """Các cuộc hỏi trong `cuoc/`, mỗi login một file. Mọi hàm giữ khóa: kênh web gọi từ nhiều luồng."""

    def __init__(self, folder: Path):
        self.folder = folder
        self.lock = threading.Lock()

    def path(self, login: str) -> Path:
        return self.folder / f"{hashlib.sha256(login.encode('utf-8')).hexdigest()[:32]}.json"

    def _read(self, login: str) -> list[dict]:
        path = self.path(login)
        if not path.exists():
            return []
        try:
            data = json.loads(path.read_bytes())
        except (OSError, ValueError):
            raise ChatError("hong") from None
        chats = data.get("cuoc") if isinstance(data, dict) and data.get("v") == 1 and data.get("login") == login else None
        if not isinstance(chats, list) or not all(_valid_chat(chat) for chat in chats):
            raise ChatError("hong")
        return chats

    def _write(self, login: str, chats: list[dict]) -> None:
        path = self.path(login)
        if not chats:
            path.unlink(missing_ok=True)
            return
        data = json.dumps({"v": 1, "login": login, "cuoc": chats}, ensure_ascii=False, separators=(",", ":"))
        state.write_atomic(path, data.encode("utf-8"), 0o600)

    @staticmethod
    def _fresh(chats: list[dict], now_ms: int) -> list[dict]:
        """Cuộc còn giữ, mới sửa trước: bỏ cuộc quá `KEEP_DAYS` ngày, quá `MAX_CHATS` cuộc, rồi cuộc cũ nhất tới khi file vừa trần."""
        kept = sorted((chat for chat in chats if now_ms - chat["sua"] <= KEEP_DAYS * 86_400_000), key=lambda c: c["sua"], reverse=True)
        kept = kept[:MAX_CHATS]
        while len(kept) > 1 and _size(kept) > MAX_FILE_BYTES:
            kept.pop()
        return kept

    def listing(self, login: str, now_ms: int) -> list[dict]:
        with self.lock:
            chats = self._fresh(self._read(login), now_ms)
        return [{"id": c["id"], "tieu_de": c["tieu_de"], "sua": c["sua"], "so_cau": len(c["luot"])} for c in chats]

    def get(self, login: str, chat_id: str, now_ms: int) -> dict:
        with self.lock:
            chats = self._fresh(self._read(login), now_ms)
        for chat in chats:
            if chat["id"] == chat_id:
                return {"id": chat["id"], "tieu_de": chat["tieu_de"], "sua": chat["sua"], "luot": chat["luot"]}
        raise ChatError("khong_co")

    def delete(self, login: str, chat_id: str, now_ms: int) -> list[dict]:
        with self.lock:
            chats = self._read(login)
            kept = [chat for chat in chats if chat["id"] != chat_id]
            if len(kept) != len(chats):
                self._write(login, self._fresh(kept, now_ms))
        return self.listing(login, now_ms)

    def append(self, login: str, chat_id: str, item: dict, now_ms: int) -> None:
        """Ghi một lượt vào cuộc (chưa có thì tạo, tên là câu hỏi đầu). Cuộc quá `MAX_TURNS` lượt hay `MAX_CHAT_BYTES` thì bỏ lượt
        cũ nhất (giữ ít nhất lượt mới); lượt sai khuôn thì bỏ qua."""
        if not valid_turn(item):
            return
        with self.lock:
            chats = self._read(login)
            chat = next((c for c in chats if c["id"] == chat_id), None)
            if chat is None:
                chat = {"id": chat_id, "tieu_de": title_of(item["hoi"]) or "Cuộc hỏi", "tao": now_ms, "sua": now_ms, "luot": []}
                chats.append(chat)
            turns = (chat["luot"] + [item])[-MAX_TURNS:]
            while len(turns) > 1 and _size(turns) > MAX_CHAT_BYTES:
                turns.pop(0)
            chat["luot"], chat["sua"] = turns, max(now_ms, chat["sua"])
            self._write(login, self._fresh(chats, now_ms))

    def history(self, login: str, chat_id: str) -> list[tuple[str, str]]:
        """Ngữ cảnh cho câu tiếp: (câu hỏi, chữ trả lời) của các lượt `answered`, và (câu hỏi, "") của các lượt hỏng
        (`UNANSWERED`), sau lần "câu mới" gần nhất, tối đa `HISTORY_TURNS`. Cuộc chưa có hay file hỏng thì rỗng (câu hỏi vẫn được trả lời, như cuộc mới)."""
        try:
            with self.lock:
                chats = self._read(login)
        except ChatError:
            return []
        turns = next((c["luot"] for c in chats if c["id"] == chat_id), [])
        cut = max((i for i, t in enumerate(turns) if t["ket_qua"] == RESET), default=-1)
        return [(t["hoi"], "" if t["ket_qua"] in UNANSWERED else t["tra_loi"]) for t in turns[cut + 1:]
                if t["ket_qua"] in UNANSWERED or (t["ket_qua"] == "answered" and t["tra_loi"])][-HISTORY_TURNS:]

    def flag(self, login: str, ref: str) -> bool:
        """Nút Báo sai: đánh dấu lượt có mã `ref` để mở lại cuộc vẫn thấy "Đã báo". Không thấy hay không ghi được thì False."""
        with self.lock:
            try:
                chats = self._read(login)
            except ChatError:
                return False
            for chat in chats:
                for item in chat["luot"]:
                    if item["ref"] == ref and not item["bao_sai"]:
                        item["bao_sai"] = True
                        try:
                            self._write(login, chats)
                        except OSError:
                            return False
                        return True
        return False


def _line(payload: dict) -> bytes:
    return (json.dumps({"v": protocol.VERSION, **payload}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def listed(ok: bool, rows: list[dict], loi: str | None = None) -> bytes:
    return _line({"type": "web_chat_list", "ok": ok, "loi": loi, "cuoc": rows})


def one(ok: bool, chat: dict | None, loi: str | None = None) -> bytes:
    return _line({"type": "web_chat_one", "ok": ok, "loi": loi, "cuoc": chat})


async def handle(channel, event: ListChats | GetChat | DeleteChat) -> bytes:
    """Một dòng lịch sử trên socket kênh web. `channel` là `web.WebChannel`. Đọc, ghi file trong luồng riêng: không chặn vòng sự
    kiện khi file lớn."""
    service = channel.service
    now = service.clock()
    now_ms = int(now * 1000)

    def fail(code: str) -> bytes:
        return one(False, None, code) if isinstance(event, GetChat) else listed(False, [], code)

    if config.web_asker(channel.users, event.login) is None:   # ngoài danh sách hỏi web: không thấy, không xóa
        service.counters.add("web_off", now)
        return fail("tat")
    store: Store = service.chats
    try:
        if isinstance(event, GetChat):
            return one(True, await asyncio.to_thread(store.get, event.login, event.chat_id, now_ms))
        if isinstance(event, DeleteChat):
            rows = await asyncio.to_thread(store.delete, event.login, event.chat_id, now_ms)
            service.counters.add("web_cuoc_xoa", now)
            return listed(True, rows)
        return listed(True, await asyncio.to_thread(store.listing, event.login, now_ms))
    except ChatError as error:
        service.counters.add(f"web_cuoc_{error}", now)
        return fail(str(error))
    except OSError:
        service.counters.add("web_cuoc_khong_ghi", now)
        return fail("khong_ghi")


async def record(service, login: str, chat_id: str | None, item: dict) -> None:
    """Ghi lượt vừa trả lời vào cuộc, trước khi câu trả lời đi về. Không có mã cuộc (trang cũ) hay outcome không thuộc cuộc thì
    thôi; lỗi ghi thì đếm, không làm hỏng câu trả lời."""
    if chat_id is None or item["ket_qua"] in NOT_KEPT:
        return
    now = service.clock()
    try:
        await asyncio.to_thread(service.chats.append, login, chat_id, item, int(now * 1000))
    except ChatError as error:
        service.counters.add(f"web_cuoc_{error}", now)
    except (OSError, TypeError, ValueError):
        service.counters.add("web_cuoc_khong_ghi", now)
