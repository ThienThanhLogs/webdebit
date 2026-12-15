"""Ghim màn (HOI-MAN-01 mục 5, specs/hoi-web.md): giữ một màn bot dựng trên trang Hỏi đáp để mở lại sau, mỗi lần mở số tra mới.

Cái được ghim là cách dựng màn, không phải số: các lần gọi công cụ (tên, tham số) đã cho kết quả t1…tK theo đúng thứ tự, cùng tham
số `dung_man`. Mở màn đã ghim thì bộ não chạy lại các lần gọi đó bằng login và vai trò của người mở (công cụ vẫn chặn theo vai trò,
`tinh` vẫn chỉ nhận số có trong kết quả mới), rồi dựng màn từ kết quả mới. Không gọi model nên không tốn tiền model. Tra lại lỗi hay
màn không dựng được (sổ đã đổi, `tinh` không còn số cũ) thì nói rõ và nhờ hỏi lại; không bao giờ hiện số cũ.

- Ghim được màn của `MAX_RECENT` câu trả lời gần nhất mỗi login, trong `RECENT_KEEP_SECONDS`. Cách dựng các màn đó giữ ở RAM và
  `ghim-gan.json` (0600) cùng thư mục, nên Deploy hao khởi động lại bộ não giữa lúc trả lời và lúc bấm Ghim vẫn ghim được; file
  này chỉ là bộ đệm, thiếu hay hỏng thì bắt đầu rỗng. Mã câu tra theo login (API giải, không lấy từ thân yêu cầu), nên không ghim
  được câu của login khác. Màn đã ghim mở ra cũng ghim được (bấm lần nữa thì là màn đó, không thêm bản thứ hai).
- Mỗi login tối đa `MAX_PINS` màn, giữ tới khi tự bỏ ghim; ghim riêng từng login (`owner`).
- Lưu `ghim.json` (0600) trong thư mục của bộ não, ngoài DB và schema `tien`. File hỏng thì báo lỗi, không ghi đè.

Dòng socket kênh web (cùng socket, cùng khuôn với `web.py`):

    API → bộ não  {"v":1,"type":"web_pins","login":"…"}
    API → bộ não  {"v":1,"type":"web_pin","login":"…","ref":"<16 hex>"}
    API → bộ não  {"v":1,"type":"web_unpin","login":"…","id":"<8 hex>"}
    bộ não → API  {"v":1,"type":"web_pinned","ok":true|false,"loi":null|"<mã>","id":null|"<8 hex>","ghim":[{"id","tieu_de","loai","luc"}]}
    API → bộ não  {"v":1,"type":"web_open","login":"…","ref":"<16 hex>","id":"<8 hex>"}  → bộ não trả `web_answer` như một câu hỏi
"""

from __future__ import annotations

import asyncio
import dataclasses
import datetime as dt
import json
import re
import secrets
import sys
import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from zoneinfo import ZoneInfo

from . import (
    config,
    cuoc,
    man,
    man_truoc,
    model,
    phieu_nhap,
    protocol,
    state,
    tools,
    tra_truoc,
)
from .protocol import ProtocolError

VN = ZoneInfo("Asia/Ho_Chi_Minh")
FILE_NAME = "ghim.json"
MAX_PINS = 12
MAX_RECENT = 10              # màn của 10 câu trả lời gần nhất mỗi login còn ghim được
RECENT_FILE_NAME = "ghim-gan.json"
RECENT_KEEP_SECONDS = 86_400  # như mã câu ở API (v7_hoi.FLAG_KEEP_SECONDS): khung chat giữ câu trả lời tới khi đóng tab
MAX_RECIPE_BYTES = 20_000    # tối đa 8 lần tra, mỗi lần vài tham số: dư nhiều
REF = re.compile(r"^[0-9a-f]{16}$")
PIN_ID = re.compile(r"^[0-9a-f]{8}$")
OPENED = "Mở lại màn đã ghim, số vừa tra lại lúc {gio}."
FAILED = ("Chưa tra lại được màn đã ghim này (sổ đã đổi hoặc tra lỗi), nên không hiện số cũ. Bạn hỏi lại câu đó để dựng màn mới, "
          "rồi ghim lại nếu cần.")
GONE = "Không còn màn đã ghim này. Bạn mở danh sách màn đã ghim lại nhé."


def owner(login: str) -> str:
    """Chủ danh sách ghim: mỗi login một danh sách. Đổi sang ghim chung chỉ cần đổi chỗ này."""
    return login


@dataclass(frozen=True)
class Recipe:
    """Cách dựng lại một màn: tên màn, loại màn, các lần gọi công cụ theo thứ tự kết quả, tham số `dung_man`."""

    tieu_de: str
    loai: str
    calls: tuple[tuple[str, dict], ...]
    screen_args: dict

    def plain(self) -> dict:
        return {"tieu_de": self.tieu_de, "loai": self.loai, "goi": [[name, args] for name, args in self.calls], "man": self.screen_args}


def recipe_of(answer: model.Answer) -> Recipe | None:
    """Câu `answered` có màn, mọi kết quả đều biết công cụ đã cho nó → cách dựng lại; không thì None (không ghim được)."""
    screen, args = answer.man, answer.screen_args
    if answer.outcome != "answered" or not isinstance(screen, dict) or not isinstance(args, dict):
        return None
    if not answer.results or len(answer.recipe) != len(answer.results):
        return None
    if any(name == phieu_nhap.NAME for name, _args in answer.recipe):
        return None   # phiếu nháp (HOI-LAM-01 mục 1) dựng từ câu hỏi, tra lại không có câu: màn của câu đó không ghim được
    recipe = Recipe(str(screen.get("tieu_de", "")), str(screen.get("loai", "")), tuple(answer.recipe), args)
    return recipe if _size(recipe.plain()) <= MAX_RECIPE_BYTES else None


def _size(value: object) -> int:
    return len(json.dumps(value, ensure_ascii=False, default=str).encode("utf-8"))


@dataclass(frozen=True)
class ListPins:
    login: str


@dataclass(frozen=True)
class Pin:
    login: str
    ref: str


@dataclass(frozen=True)
class Unpin:
    login: str
    pin_id: str


@dataclass(frozen=True)
class Open:
    login: str
    ref: str
    pin_id: str
    steps: bool = False     # API muốn nhận `web_step` (tên từng lần tra lại) trước câu trả lời, như `web.Ask`
    chat: str | None = None  # mã cuộc trên trang Hỏi đáp (cuoc.py), như `web.Ask`


EVENTS = (ListPins, Pin, Unpin, Open)


def parse(kind: object, data: dict, login: str) -> ListPins | Pin | Unpin | Open | None:
    """Dòng ghim đã qua kiểm `v`, `login` ở `web.parse` → sự kiện; loại khác thì None. Mã sai khuôn: `ProtocolError`."""
    keys = set(data)
    if kind == "web_pins" and keys == {"v", "type", "login"}:
        return ListPins(login)
    if kind == "web_pin" and keys == {"v", "type", "login", "ref"}:
        return Pin(login, _match(REF, data["ref"], "bad_ref"))
    if kind == "web_unpin" and keys == {"v", "type", "login", "id"}:
        return Unpin(login, _match(PIN_ID, data["id"], "bad_id"))
    if kind == "web_open" and {"v", "type", "login", "ref", "id"} <= keys <= {"v", "type", "login", "ref", "id", "buoc", "cuoc"}:
        steps = data.get("buoc", False)
        if not isinstance(steps, bool):
            raise ProtocolError("bad_steps")
        return Open(login, _match(REF, data["ref"], "bad_ref"), _match(PIN_ID, data["id"], "bad_id"), steps, cuoc.chat_id_of(data))
    return None


def _match(pattern: re.Pattern, value: object, code: str) -> str:
    if not isinstance(value, str) or not pattern.fullmatch(value):
        raise ProtocolError(code)
    return value


class PinError(Exception):
    """Mã lỗi ngắn trả về API: `khong_con`, `day`, `ghim_hong`, `anh` (màn dựng từ ảnh kèm)."""


def _valid_recipe(item: dict) -> bool:
    calls = item["goi"]
    return (isinstance(item["tieu_de"], str) and isinstance(item["loai"], str) and isinstance(item["man"], dict)
            and isinstance(calls, list) and len(calls) >= 1
            and all(isinstance(c, list) and len(c) == 2 and isinstance(c[0], str) and isinstance(c[1], dict) for c in calls))


def _valid_item(item: object) -> bool:
    """Một màn đã ghim trong `ghim.json`."""
    if not isinstance(item, dict) or set(item) != {"id", "tieu_de", "loai", "goi", "man", "luc"}:
        return False
    return isinstance(item["id"], str) and bool(PIN_ID.fullmatch(item["id"])) and isinstance(item["luc"], str) and _valid_recipe(item)


def _valid_recent(item: object) -> bool:
    """Một màn gần nhất trong `ghim-gan.json`: mã câu, lúc trả lời (giây epoch), cách dựng."""
    if not isinstance(item, dict) or set(item) != {"ref", "luc", "tieu_de", "loai", "goi", "man"}:
        return False
    at = item["luc"]
    return (isinstance(item["ref"], str) and bool(REF.fullmatch(item["ref"])) and isinstance(at, (int, float))
            and not isinstance(at, bool) and _valid_recipe(item))


def _recipe(row: dict) -> Recipe:
    return Recipe(row["tieu_de"], row["loai"], tuple((name, args) for name, args in row["goi"]), row["man"])


class Store:
    """Danh sách ghim trong `ghim.json` và màn gần nhất còn ghim được (RAM và `ghim-gan.json`). Mọi hàm giữ khóa: kênh web gọi
    từ nhiều luồng."""

    def __init__(self, path: Path, clock: Callable[[], float] = time.time):
        self.path = path
        self.recent_path = path.with_name(RECENT_FILE_NAME)
        self.clock = clock
        self.lock = threading.Lock()
        self.recent: dict[str, OrderedDict[str, tuple[float, Recipe]]] = self._load_recent()
        self._trim(clock())

    def _load_recent(self) -> dict[str, OrderedDict[str, tuple[float, Recipe]]]:
        """Màn gần nhất lần chạy trước để lại. Thiếu hay hỏng thì rỗng: chỉ là bộ đệm, khác `ghim.json` (hỏng thì báo lỗi)."""
        try:
            data = json.loads(self.recent_path.read_bytes())
        except (OSError, ValueError):
            return {}
        logins = data.get("gan") if isinstance(data, dict) and data.get("v") == 1 else None
        if not isinstance(logins, dict):
            return {}
        recent: dict[str, OrderedDict[str, tuple[float, Recipe]]] = {}
        for login, rows in logins.items():
            if isinstance(login, str) and isinstance(rows, list):
                recent[login] = OrderedDict((row["ref"], (row["luc"], _recipe(row))) for row in rows if _valid_recent(row))
        return recent

    def _trim(self, now: float) -> None:
        for login in list(self.recent):
            held = self.recent[login]
            for ref in [ref for ref, (at, _recipe_) in held.items() if now - at > RECENT_KEEP_SECONDS]:
                del held[ref]
            while len(held) > MAX_RECENT:
                held.popitem(last=False)
            if not held:
                del self.recent[login]

    def _save_recent(self) -> None:
        data = {"v": 1, "gan": {login: [{"ref": ref, "luc": at, **recipe.plain()} for ref, (at, recipe) in held.items()]
                                for login, held in self.recent.items()}}
        try:
            state.write_atomic(self.recent_path, json.dumps(data, ensure_ascii=False).encode("utf-8"), 0o600)
        except (OSError, TypeError, ValueError) as exc:   # không ghi được thì màn vẫn ghim được tới lần khởi động lại sau
            print(f"Ghim: chưa ghi được {RECENT_FILE_NAME} ({type(exc).__name__})", file=sys.stderr, flush=True)

    def remember(self, login: str, ref: str, recipe: Recipe | None) -> None:
        if recipe is None:
            return
        with self.lock:
            now = self.clock()
            held = self.recent.setdefault(login, OrderedDict())
            held.pop(ref, None)
            held[ref] = (now, recipe)
            self._trim(now)
            self._save_recent()

    def _read(self) -> dict[str, list[dict]]:
        if not self.path.exists():
            return {}
        try:
            data = json.loads(self.path.read_bytes())
        except (OSError, ValueError):
            raise PinError("ghim_hong") from None
        pins = data.get("ghim") if isinstance(data, dict) and data.get("v") == 1 else None
        if not isinstance(pins, dict) or not all(isinstance(rows, list) and all(_valid_item(row) for row in rows) for rows in pins.values()):
            raise PinError("ghim_hong")
        return pins

    def _write(self, pins: dict[str, list[dict]]) -> None:
        data = json.dumps({"v": 1, "ghim": {key: rows for key, rows in pins.items() if rows}}, ensure_ascii=False, indent=1)
        state.write_atomic(self.path, data.encode("utf-8"), 0o600)

    def listing(self, login: str) -> list[dict]:
        with self.lock:
            rows = self._read().get(owner(login), [])
        return [{"id": row["id"], "tieu_de": row["tieu_de"], "loai": row["loai"], "luc": row["luc"]} for row in rows]

    def pin(self, login: str, ref: str, now: float) -> str:
        """Ghim màn của câu `ref` → mã ghim. Màn đã có trong danh sách (cùng cách dựng) thì trả mã cũ."""
        with self.lock:
            held = self.recent.get(login, {}).get(ref)
            if held is None or self.clock() - held[0] > RECENT_KEEP_SECONDS:
                raise PinError("khong_con")
            recipe = held[1]
            if any(name == tra_truoc.IMAGE for name, _args in recipe.calls):
                raise PinError("anh")   # màn dựng từ ảnh kèm: ảnh không lưu nên không tra lại được (HOI-MAN-01 mục 9)
            pins = self._read()
            rows = pins.setdefault(owner(login), [])
            plain = recipe.plain()
            for row in rows:
                if [row["goi"], row["man"]] == [plain["goi"], plain["man"]]:
                    return row["id"]
            if len(rows) >= MAX_PINS:
                raise PinError("day")
            pin_id = secrets.token_hex(4)
            rows.append({"id": pin_id, **plain, "luc": dt.datetime.fromtimestamp(now, VN).isoformat(timespec="seconds")})
            self._write(pins)
            return pin_id

    def unpin(self, login: str, pin_id: str) -> None:
        with self.lock:
            pins = self._read()
            rows = pins.get(owner(login), [])
            kept = [row for row in rows if row["id"] != pin_id]
            if len(kept) != len(rows):
                pins[owner(login)] = kept
                self._write(pins)

    def get(self, login: str, pin_id: str) -> Recipe | None:
        with self.lock:
            rows = self._read().get(owner(login), [])
        for row in rows:
            if row["id"] == pin_id:
                return _recipe(row)
        return None


def replay(api, user: config.User, docs_root: Path | None, recipe: Recipe, now: float,
           progress: Callable[[str], None] | None = None) -> tuple[dict | None, list[str], list[dict | None]]:
    """Chạy lại các lần gọi công cụ bằng login và vai trò (theo web) của người mở, rồi dựng màn → (màn hay None, tên công cụ,
    kết quả, lần gọi lỗi là None).

    Lần gọi lỗi giữ chỗ bằng None để t1…tK không lệch: màn trỏ tới chỗ đó thì `man.build` báo lỗi (`_locate` chỉ nhận kết quả
    là dict), màn không trỏ tới thì vẫn dựng. Nhờ vậy một lần `tinh` của câu cũ (cộng số lúc đó, số nay đã đổi nên `tinh` từ chối)
    không làm hỏng màn chỉ dựng từ kết quả tra. Không có trần 8 lần như vòng model: số lần đã chặn lúc ghim (`MAX_RECIPE_BYTES`,
    `man_truoc.MAX_RESULTS`), và chuỗi câu sửa màn có thể quá 8. `progress(tên công cụ)` trước mỗi lần tra (bước tra hiện dần)."""
    asker = dataclasses.replace(user, role=tools.web_role(api, user, now))
    ctx = tools.Context(api, asker, now=now, link_base="", docs_root=docs_root)
    results: list[dict | None] = []
    names: list[str] = []
    fresh_pages: dict[str, list[dict]] = {}
    page_tokens: dict[tuple[str, str | None], dict] = {}
    for name, args in recipe.calls:
        names.append(name)
        if progress is not None:
            progress(name)
        found = [item if item is not None else {} for item in results]   # lần lỗi giữ chỗ rỗng: `tinh` trỏ theo mã tN
        result, error = _replay_tool(ctx, name, args, found, fresh_pages, page_tokens)
        results.append(None if error else result)
    screen, _reply = man.build(recipe.screen_args, results)
    return screen, names, results


def _replay_tool(ctx: tools.Context, name: str, args: dict, found: list[dict],
                 fresh: dict[str, list[dict]], tokens: dict[tuple[str, str | None], dict]) -> tuple[dict, bool]:
    """Refresh paged recipes without reusing old tokens or inserting hidden seeds into tN results."""
    if name not in ("danh_sach_khach", "bang_gia"):
        return model.run_tool(ctx, name, args, found, 1)
    offset, old_token = args.get("bo_qua", 0), args.get("phien_du_lieu")
    if (isinstance(offset, bool) or not isinstance(offset, int) or not 0 <= offset < 10**6
            or (old_token is not None and (not isinstance(old_token, str) or len(old_token) != 32))):
        return model.run_tool(ctx, name, args, found, 1)
    query = ({"loc": args.get("loc") or "tat_ca", "xep": args.get("xep") or "no", "mat_hang": args.get("mat_hang"),
              "tre_thang": args.get("tre_thang"), "so_sanh": args.get("so_sanh", "gt")}
             if name == "danh_sach_khach" else {"khach_id": args.get("khach_id")})
    key = name + json.dumps(query, ensure_ascii=False, sort_keys=True)
    state = tokens.get((key, old_token))
    seeds = fresh.get(key, [])
    if state is None and offset and seeds:
        matching = [seed for seed in seeds if seed["requested_next"] == offset]
        if matching:
            state = matching[-1]
        elif len(seeds) == 1:
            state = seeds[0]
        else:
            # The old token does not identify which page-zero call created it. Keep its explicit offset.
            state = {"token": seeds[-1]["token"], "next": offset}
    call = {field: value for field, value in args.items() if field != "phien_du_lieu"}
    if offset:
        if state is None:
            seed, error = model.run_tool(ctx, name, {**call, "bo_qua": 0}, found, 1)
            if error:
                return seed, error
            state = {"token": seed["phien_du_lieu"], "next": offset}
        call.update(phien_du_lieu=state["token"], bo_qua=state["next"])
    result, error = model.run_tool(ctx, name, call, found, 1)
    if not error:
        total = result["so_khach_khop" if name == "danh_sach_khach" else "so_dong_gia"]
        state = {"token": result["phien_du_lieu"], "next": result["tiep_tu"] if result["tiep_tu"] is not None else total}
        if offset:
            tokens[(key, old_token)] = state
        else:
            fresh.setdefault(key, []).append({**state, "requested_next": args.get("toi_da", 40 if name == "bang_gia" else 20)})
    return result, error


def _line(payload: dict) -> bytes:
    return (json.dumps({"v": protocol.VERSION, **payload}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def pinned(ok: bool, rows: list[dict], loi: str | None = None, pin_id: str | None = None) -> bytes:
    return _line({"type": "web_pinned", "ok": ok, "loi": loi, "id": pin_id, "ghim": rows})


async def handle(channel, event: ListPins | Pin | Unpin | Open, writer=None) -> bytes:
    """Một dòng ghim trên socket kênh web. `channel` là `web.WebChannel` (người hỏi, bộ não); `writer` là kết nối, để mở màn đã
    ghim báo từng bước tra lại khi API xin (`buoc`)."""
    service = channel.service
    now = service.clock()
    if isinstance(event, Open):
        return await _open(channel, event, now, writer)
    if config.web_asker(channel.users, event.login) is None:   # ngoài danh sách hỏi web: không thấy, không sửa ghim
        service.counters.add("web_off", now)
        return pinned(False, [], "tat")
    store: Store = service.pins
    try:
        pin_id = None
        if isinstance(event, Pin):
            pin_id = store.pin(event.login, event.ref, now)
            service.counters.add("web_ghim", now)
        elif isinstance(event, Unpin):
            store.unpin(event.login, event.pin_id)
            service.counters.add("web_bo_ghim", now)
        return pinned(True, store.listing(event.login), pin_id=pin_id)
    except PinError as error:
        service.counters.add(f"web_ghim_{error}", now)
        return pinned(False, [], str(error))
    except OSError:
        service.counters.add("web_ghim_khong_ghi", now)
        return pinned(False, [], "khong_ghi")


async def _open(channel, event: Open, asked_at: float, writer=None) -> bytes:
    # web nạp ghim để đọc dòng; nạp ngược lúc chạy để không vòng lúc nạp.
    from . import web

    service = channel.service
    user = channel.user(event.login)
    base = {"kenh": "web", "login": event.login, "ref": event.ref, "bo": "ghim"}
    if user is None:
        service.counters.add("web_off", asked_at)
        return web.reply(event.ref, "off", web.OFF)
    try:
        recipe = service.pins.get(event.login, event.pin_id)
    except PinError:
        recipe = None
    if recipe is None:
        service.counters.add("web_ghim_khong_con", asked_at)
        return web.reply(event.ref, "ghim_loi", GONE)
    key = f"web:{user.login}"
    ctx = web.context_key(user.login, event.chat)   # ngữ cảnh theo cuộc khi trang gửi mã cuộc (cuoc.py)
    question = f"Mở màn đã ghim: {recipe.tieu_de}"   # đúng dòng trang hiện trong cuộc hỏi (hoi-dap-ghim.js)

    async def done(outcome: str, text: str, link=None, screen=None, steps=()) -> bytes:
        await cuoc.record(service, user.login, event.chat, cuoc.turn(
            ref=event.ref, question=question, asked_ms=int(asked_at * 1000), outcome=outcome, text=text, link=link, screen=screen,
            steps=steps, took_ms=int((service.clock() - asked_at) * 1000), pin=event.pin_id if outcome == "answered" else None))
        return web.reply(event.ref, outcome, text, [], link, screen)

    async with service._locks.setdefault(key, asyncio.Lock()):
        progress = web.StepWriter(event.ref, writer) if event.steps and writer is not None else None
        try:
            screen, names, results = await asyncio.to_thread(replay, service.api, user, service.cfg.docs_root, recipe, asked_at,
                                                             progress.note if progress is not None else None)
        except Exception:  # noqa: BLE001 (lỗi bất ngờ khi tra lại: báo không mở được, bộ não vẫn chạy)
            screen, names, results = None, [], []
        if progress is not None:
            progress.flush()   # bước nào chưa ghi thì ghi ngay, trước dòng trả lời
        now = service.clock()
        record = {**base, "tools": names, "latency_ms": int((now - asked_at) * 1000)}
        failed = sum(item is None for item in results)
        if failed:
            record["goi_loi"] = failed   # lần tra lỗi mà màn không trỏ tới (thường là `tinh` của số cũ)
        if screen is None:
            service.counters.add("web_ghim_mo_loi", now)
            service.write_log({**record, "outcome": "ghim_loi"}, now)
            return await done("ghim_loi", FAILED)
        text = OPENED.format(gio=dt.datetime.fromtimestamp(now, VN).strftime("%H:%M"))
        # Như một câu đã trả lời: câu sau sửa được màn này (man_truoc), bấm Ghim lại thì nhận ra màn đã ghim.
        if event.chat is None:   # có mã cuộc thì lượt ghi vào cuộc là ngữ cảnh (cuoc.Store.history)
            service._history.setdefault(key, []).append((now, f"Mở màn đã ghim «{recipe.tieu_de}»", text))
        if all(item is not None for item in results):
            kept = man_truoc.keep(results, recipe.screen_args, 0, None, now, recipe.calls)
        else:   # có lần tra lỗi: mã t1…tK không đủ để câu sau dựng lại, chỉ giữ tham số màn (câu sau tra lại, như quá 10 phút)
            kept = man_truoc.Previous((), recipe.screen_args, now)
        if kept is not None:
            web.keep_previous(service, user.login, ctx, kept)
        service.pins.remember(event.login, event.ref, recipe)
        service.counters.add("web_ghim_mo", now)
        service.write_log({**record, "outcome": "answered", "man": screen.get("loai")}, now)
        link = screen.get("mo") if isinstance(screen.get("mo"), str) else None
        return await done("answered", text, link, screen, names)
