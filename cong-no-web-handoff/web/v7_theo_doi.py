"""THEO-DOI-01: màn Theo dõi việc — thẻ việc cho sếp, tự chạy theo PR.

Thẻ lưu ở `WEBDEBIT_NHAT_KY_DIR/theo-doi.json` (thư mục Nhật ký đã có quyền ghi trên `hao`, mode 600), ngoài DB, không đụng
tiền. Claude gõ thẻ qua `tools/the_viec.py`; quản lý thêm, sửa, kéo trên màn. Luồng nền mỗi 5 phút đọc PR đang mở từ GitHub
(ETag, 304 không tốn lượt); PR đã merge lấy từ bộ nhớ Nhật ký. Thẻ có PR tự sang Đang làm khi PR mở và Đã lên web khi mọi PR
đã merge, chỉ khi trạng thái suy ra từ PR ĐỔI so với lần trước (`auto`), nên người kéo tay không bị máy kéo ngược.
PR chưa gắn việc nào thì máy tự thêm thẻ và xếp mảng, Claude viết lại tên bằng lời thường (`v7_theo_doi_tu_them`).
Mở thẻ xem như một PR gọn (mục 9): mô tả một dòng, ảnh Trước/Sau và bản bấm thử (`v7_theo_doi_tep`), chi tiết kỹ thuật lấy từ
nội dung PR khi chưa ai gõ (`v7_theo_doi_pr`).
"""

from __future__ import annotations

import functools
import json
import os
import sys
import tempfile
import threading
import time
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

import v7_ai_explain
import v7_nhat_ky as nk
from v7_api_validate import ApiError, bad
from v7_khu_viec import LEGACY, lane_id
from v7_theo_doi_pr import PrText
from v7_theo_doi_tep import CardFiles
from v7_theo_doi_tu_them import AutoCards

FILE = "theo-doi.json"
COLS = {"quyet": "Cần sếp quyết", "sap": "Sắp làm", "dang": "Đang làm", "dung": "Tạm dừng", "xong": "Đã lên web"}
MAX_TITLE, MAX_NOTE, MAX_PRS, MAX_CARDS, MAX_LOG = 160, 2000, 10, 500, 20
MAX_SUMMARY, MAX_TECH, MAX_PAGE = 300, 12000, 200


def _title(value) -> str:
    text = " ".join(value.split()) if isinstance(value, str) else ""
    if not text or len(text) > MAX_TITLE:
        bad("INVALID_REQUEST", f"Tên việc cần có, tối đa {MAX_TITLE} ký tự.")
    return text


def _note(value) -> str:
    if not isinstance(value, str) or len(value) > MAX_NOTE:
        bad("INVALID_REQUEST", f"Ghi chú tối đa {MAX_NOTE} ký tự.")
    return value.replace("\r\n", "\n").strip()


def _summary(value) -> str:
    text = " ".join(value.split()) if isinstance(value, str) else None
    if text is None or len(text) > MAX_SUMMARY:
        bad("INVALID_REQUEST", f"Mô tả một dòng tối đa {MAX_SUMMARY} ký tự.")
    return text


def _tech(value) -> str:
    if not isinstance(value, str) or len(value) > MAX_TECH:
        bad("INVALID_REQUEST", f"Chi tiết kỹ thuật tối đa {MAX_TECH} ký tự.")
    return value.replace("\r\n", "\n").strip()


def _page(value) -> str:
    """Đường trang trên web của việc (nút "Xem trên web"): rỗng, hoặc một đường cùng máy chủ như /so-khach-v7-live.html."""
    if not isinstance(value, str) or len(value) > MAX_PAGE or (value and (not value.startswith("/") or value.startswith("//")
                                                                            or any(ch.isspace() or ch == "\\" for ch in value))):
        bad("INVALID_REQUEST", "Trang trên web là một đường bắt đầu bằng /, ví dụ /so-khach-v7-live.html.")
    return value


def _col(value) -> str:
    if value not in COLS:
        bad()
    return value


def _lane(value) -> str:
    """Khu của thẻ (THEO-DOI-02 điểm 8); mã mảng cũ (công cụ gõ thẻ bản trước) vẫn nhận, đổi sang khu mới."""
    if value == "":
        return ""
    if value not in (*nk.LANES, *LEGACY):
        bad()
    return lane_id(value)


def _prs(value) -> list[int]:
    if not isinstance(value, list) or len(value) > MAX_PRS or \
            not all(isinstance(n, int) and not isinstance(n, bool) and 0 < n < 1_000_000 for n in value):
        bad("INVALID_REQUEST", f"Số PR là số nguyên dương, tối đa {MAX_PRS} số.")
    return sorted(set(value))


def _journal_merged() -> dict[int, str | None]:
    """PR đã merge theo bộ nhớ Nhật ký: số → giờ merge (PR không đếm của Nhật ký cũng đã merge, không có giờ)."""
    journal = nk.journal()
    with journal.lock:
        merged: dict[int, str | None] = {int(n): p.get("m") for n, p in journal.state["prs"].items()}
        merged.update({int(n): None for n in journal.state["skip"] if int(n) not in merged})
    return merged


def _journal_lanes() -> dict[int, tuple[str, int]]:
    """Khu theo file của PR Nhật ký đã đo: số → (khu, số dòng code), để thẻ có PR lấy khu của PR nhiều dòng nhất."""
    journal = nk.journal()
    with journal.lock:
        return {int(n): (p["g"], p["c"]) for n, p in journal.state["prs"].items()
                if p.get("g") in nk.LANES and isinstance(p.get("c"), int)}


def _journal_done() -> dict[int, dict]:
    """PR đã merge mà Nhật ký đếm là việc: số → tên PR, giờ merge (để máy thêm thẻ Đã lên web)."""
    journal = nk.journal()
    with journal.lock:
        return {int(n): {"t": p["t"], "m": p["m"]} for n, p in journal.state["prs"].items() if p.get("m")}


class Board(AutoCards, PrText, CardFiles):
    _get = nk.Journal._get      # cùng cách hỏi GitHub (header, 304, hết lượt) với Nhật ký; chỉ dùng opener và next_allowed
    max_title = MAX_TITLE

    def __init__(self, directory: str | None = None, *, opener=urlopen, clock=time.time, merged=_journal_merged, done=_journal_done,
                 key=v7_ai_explain._key, lanes=_journal_lanes):
        self.path = Path(directory or os.getenv("WEBDEBIT_NHAT_KY_DIR", nk.DEFAULT_DIR)) / FILE
        self.opener, self.clock, self.merged, self.done, self.key, self.lanes = opener, clock, merged, done, key, lanes
        self.lock = threading.Lock()
        self.wake = threading.Event()
        self.next_allowed = 0
        self.state = self._load()

    # ---------- lưu ----------
    def _load(self) -> dict:
        try:
            with open(self.path, encoding="utf-8") as handle:
                data = json.load(handle)
            if isinstance(data, dict) and isinstance(data.get("cards"), dict) and isinstance(data.get("open"), dict):
                return data
            self._keep_broken("khác dạng")
        except FileNotFoundError:
            pass
        except ValueError:      # cắt cụt, rỗng, toàn byte 0 (mất điện lúc đang ghi)
            self._keep_broken("không đọc được")
        except OSError:
            pass
        return {"seq": 0, "cards": {}, "open": {}, "etag": None, "checked_at": None}

    def _keep_broken(self, why: str) -> None:
        """File bảng hỏng: dời sang tên khác trước khi bảng trống ghi đè. Thẻ gõ tay chỉ có ở file này, nên phải còn bản để cứu."""
        kept = self.path.with_name(f"theo-doi.hong-{int(self.clock())}.json")
        try:
            os.replace(self.path, kept)
            print(f"Theo dõi việc: file bảng {why}, đã giữ lại thành {kept.name}; bảng mở trống", file=sys.stderr, flush=True)
        except OSError as exc:
            print(f"Theo dõi việc: file bảng {why}, không giữ lại được ({type(exc).__name__})", file=sys.stderr, flush=True)

    def _save(self) -> None:
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            fd, tmp = tempfile.mkstemp(dir=self.path.parent, prefix=".theo-doi-", suffix=".json")
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(self.state, handle, ensure_ascii=False)
                handle.flush()
                os.fsync(handle.fileno())   # xuống đĩa trước khi đổi tên: mất điện ngay sau đó file vẫn nguyên (hao chưa có UPS)
            os.chmod(tmp, 0o600)
            os.replace(tmp, self.path)
        except OSError as exc:
            raise ApiError(503, "BOARD_NOT_SAVED", "Máy chủ chưa lưu được bảng việc. Thử lại sau ít phút.") from exc

    # ---------- suy trạng thái từ PR ----------
    def _stamp(self) -> str:
        return datetime.fromtimestamp(self.clock(), nk.VN).strftime("%Y-%m-%d %H:%M")

    def _derive(self, prs: list[int], merged: dict) -> str | None:
        """PR nào đang mở (kể cả nháp) → Đang làm; mọi PR đã merge → Đã lên web; còn lại không suy ra được."""
        if not prs:
            return None
        if any(str(n) in self.state["open"] for n in prs):
            return "dang"
        return "xong" if all(n in merged for n in prs) else None

    def _log(self, card: dict, actor: str, text: str) -> None:
        card["log"] = (card.get("log") or [])[-(MAX_LOG - 1):] + [[int(self.clock()), actor, text]]

    def _move(self, card: dict, col: str, actor: str, done_at: str | None = None) -> None:
        if card["col"] == col:
            return
        card["col"] = col
        card["done_at"] = (done_at or self._stamp()) if col == "xong" else None
        if col == "dang" and not card.get("started"):
            card["started"] = int(self.clock())     # THEO-DOI-02: thời gian làm tính từ lần đầu vào Đang làm
        self._log(card, actor, f"Chuyển sang {COLS[col]}" + (" theo PR" if not actor else ""))

    @staticmethod
    def _merged_at(prs: list[int], merged: dict) -> str | None:
        """Giờ merge muộn nhất của các PR (làm ngày xong khi thẻ sang Đã lên web theo PR)."""
        return max((merged.get(n) or "" for n in prs), default="") or None

    def _follow(self, card: dict, derived: str | None, merged: dict) -> None:
        card["auto"] = derived
        if derived:
            self._move(card, derived, "", self._merged_at(card["prs"], merged) if derived == "xong" else None)

    def _follow_prs(self, merged: dict) -> None:
        for card in self.state["cards"].values():
            derived = self._derive(card["prs"], merged)
            if derived != card.get("auto"):
                self._follow(card, derived, merged)
                card["updated"] = int(self.clock())

    def sync(self) -> None:
        """Một nhịp: đọc PR đang mở (ETag), thêm thẻ cho PR chưa có việc, cho thẻ chạy theo PR, rồi viết lại tên thẻ máy thêm."""
        if self.clock() < self.next_allowed:
            return
        with self.lock:
            etag = self.state.get("etag")
        status, new_etag, listing = self._get(f"{nk.API}/pulls?state=open&per_page=100", etag)
        merged, done = self.merged(), self.done()
        with self.lock:
            if status != 304 and isinstance(listing, list):
                self.keep_open_bodies(listing)
                self.state["open"] = {str(p["number"]): {"t": " ".join(str(p.get("title", "")).split())[:200], "draft": bool(p.get("draft"))}
                                      for p in listing if isinstance(p, dict) and isinstance(p.get("number"), int)}
                self.state["etag"] = new_etag
            self.state["checked_at"] = datetime.fromtimestamp(self.clock(), nk.VN).strftime("%d/%m/%Y %H:%M")
            self.state.pop("error", None)
            self._auto_add(merged, done, MAX_CARDS, COLS)
            self._follow_prs(merged)
            self._save()
        self.fetch_bodies()
        self.rewrite_titles()

    # ---------- lệnh ghi từ màn và từ tools/the_viec.py ----------
    def apply(self, actor: str, body, namer: Callable[[str], str] = str) -> dict:
        if not isinstance(body, dict) or body.get("op") not in ("add", "edit", "move", "delete"):
            bad()
        op, merged, lanes = body["op"], self.merged(), self.lanes()
        with self.lock:
            cards, now = self.state["cards"], int(self.clock())
            if op == "add":
                if len(cards) >= MAX_CARDS:
                    raise ApiError(409, "BOARD_FULL", f"Bảng đã có {MAX_CARDS} việc. Xóa bớt việc cũ rồi thêm.")
                # Không nói cột thì thẻ có PR vào cột suy từ PR (PR mở → Đang làm), không PR thì Sắp làm.
                prs = _prs(body.get("prs", []))
                derived = self._derive(prs, merged)
                col = _col(body["col"]) if "col" in body else derived or "sap"
                done_at = (self._merged_at(prs, merged) if derived == "xong" else None) or self._stamp()
                title = _title(body.get("title"))
                # Không chọn mảng thì máy xếp theo cùng luật với Nhật ký.
                card = {"id": f"v{self.state['seq'] + 1}", "title": title, "note": _note(body.get("note", "")),
                        "summary": _summary(body.get("summary", "")), "tech": _tech(body.get("tech", "")),
                        "page": _page(body.get("page", "")),
                        "col": col, "lane": _lane(body.get("lane", "")) or nk.lane_of(title), "prs": prs, "auto": derived,
                        "created": now, "updated": now, "done_at": done_at if col == "xong" else None, "log": [],
                        "started": now if col == "dang" else None}
                self.state["seq"] += 1
                self._log(card, actor, f"Thêm vào {COLS[col]}")
                cards[card["id"]] = card
                self._absorb(card)
            else:
                card = cards.get(body.get("id")) if isinstance(body.get("id"), str) else None
                if card is None:
                    raise ApiError(404, "CARD_NOT_FOUND", "Không thấy việc này, có thể người khác vừa xóa. Tải lại trang.")
                if op == "delete":
                    self._dismiss(card)
                    del cards[card["id"]]
                    self.drop_files(card["id"])
                elif op == "move":
                    self._move(card, _col(body.get("col")), actor)
                else:
                    self._edit(card, body, actor, merged)
                card["updated"] = now
            self._save()
            view = self._view(merged, namer, lanes)
        if op == "add":
            view["id"] = card["id"]
        return view

    def _edit(self, card: dict, body: dict, actor: str, merged: dict) -> None:
        col = _col(body["col"]) if "col" in body else card["col"]
        changed = []
        for key, clean, label in (("title", _title, "tên"), ("summary", _summary, "mô tả"), ("note", _note, "ghi chú"),
                                  ("lane", _lane, "mảng"), ("prs", _prs, "PR"), ("tech", _tech, "chi tiết kỹ thuật"),
                                  ("page", _page, "trang trên web")):
            if key in body and (value := clean(body[key])) != card.get(key, ""):
                card[key] = value
                changed.append(label)
        if changed:
            self._log(card, actor, "Sửa " + ", ".join(changed))
            if "tên" in changed:
                card["plain"] = True      # người đã đặt tên: máy không viết lại nữa
            if "PR" in changed:
                self._absorb(card)
        if col != card["col"]:
            # Người chọn cột khác: theo người; PR đổi lần sau thẻ mới chạy tiếp.
            card["auto"] = self._derive(card["prs"], merged)
            self._move(card, col, actor)
        elif "PR" in changed:
            # Gắn PR mà không đổi cột: thẻ đi theo PR ngay (gắn PR đang mở vào việc Sắp làm thì sang Đang làm).
            self._follow(card, self._derive(card["prs"], merged), merged)

    # ---------- đọc cho màn ----------
    @staticmethod
    def _started(card: dict) -> int | None:
        """Lúc việc vào Đang làm lần đầu (THEO-DOI-02). Thẻ có trước khi lưu `started` thì lấy dòng lịch sử "… Đang làm" đầu tiên."""
        if card.get("started"):
            return card["started"]
        return next((at for at, _, text in card.get("log") or [] if text.startswith(("Thêm vào Đang làm", "Chuyển sang Đang làm"))), None)

    def _view(self, merged: dict, namer, lanes: dict) -> dict:
        opened = self.state["open"]

        def lane(card: dict) -> str:
            """Khu theo file của PR nhiều dòng code nhất đã đo; chưa đo thì khu đã chọn khi thêm thẻ."""
            measured = [lanes[n] for n in card["prs"] if n in lanes]
            return max(measured, key=lambda m: m[1])[0] if measured else (lane_id(card["lane"]) if card["lane"] else "")

        def pr_state(n: int) -> str:
            if str(n) in opened:
                return "draft" if opened[str(n)]["draft"] else "open"
            return "merged" if n in merged else "unknown"

        def shown(card: dict) -> dict:
            tech, auto = self.tech_of(card)
            return {**{k: card[k] for k in ("id", "title", "note", "col", "created", "updated", "done_at")}, "lane": lane(card),
                    **{k: card.get(k, "") for k in ("summary", "page")}, "tech": tech, "tech_auto": auto, "started": self._started(card),
                    "files": self.file_urls(card),
                    "prs": [{"n": n, "state": pr_state(n), "title": self.pr_title(n)} for n in card["prs"]],
                    "log": [[at, namer(who) if who else "Máy", text] for at, who, text in card.get("log") or []]}

        cards = sorted(self.state["cards"].values(), key=lambda c: c["created"])
        return {"cards": [shown(card) for card in cards], "checked_at": self.state.get("checked_at"), "error": self.state.get("error")}

    def view(self, namer: Callable[[str], str] = str) -> dict:
        merged, lanes = self.merged(), self.lanes()
        with self.lock:
            return self._view(merged, namer, lanes)

    # ---------- luồng nền ----------
    def _why(self, exc: Exception) -> str:
        """Câu cho sếp đọc ở đầu màn khi lượt hỏi GitHub hỏng (thẻ vẫn xem, sửa được; chỉ việc tự chạy theo PR bị chậm)."""
        if isinstance(exc, HTTPError) and exc.code in (403, 429) and self.next_allowed > self.clock():
            at = datetime.fromtimestamp(self.next_allowed, nk.VN).strftime("%H:%M")
            return f"Tạm chưa cập nhật được tiến độ, máy tự thử lại lúc {at}"
        if isinstance(exc, HTTPError):
            return f"Tạm chưa cập nhật được tiến độ (lỗi {exc.code}), máy tự thử lại sau 5 phút"
        return "Chưa kết nối được để cập nhật tiến độ, máy tự thử lại sau 5 phút"

    def run_forever(self) -> None:
        while True:
            try:
                self.sync()
            except Exception as exc:  # noqa: BLE001  luồng nền không được chết: lỗi lạ cũng báo rồi nhịp sau thử lại
                if not isinstance(exc, (HTTPError, URLError, TimeoutError, ValueError, OSError, ApiError)):
                    print(f"Theo dõi việc: lượt nền dừng vì lỗi {type(exc).__name__}", file=sys.stderr, flush=True)
                with self.lock:
                    self.state["error"] = self._why(exc)
            self.wake.wait(nk.POLL_SECONDS)
            self.wake.clear()

    def start(self) -> None:
        threading.Thread(target=self.run_forever, name="theo-doi", daemon=True).start()


@functools.cache
def board() -> Board:
    """Một bảng cho cả tiến trình, tạo khi cần lần đầu."""
    return Board()


def view(namer: Callable[[str], str] = str) -> dict:
    """GET /api/v7/admin/viec (route kiểm không có tham số; v7_role chỉ cho quản lý)."""
    return board().view(namer)


def post(raw: bytes, actor: str, namer: Callable[[str], str] = str) -> tuple[int, dict]:
    """POST /api/v7/admin/viec: add | edit | move | delete."""
    try:
        body = json.loads(raw)
    except ValueError:
        bad()
    return 200, board().apply(actor, body, namer)


def post_file(raw: bytes, actor: str, namer: Callable[[str], str] = str) -> tuple[int, dict]:
    """POST /api/v7/admin/viec/tep: đưa lên, thay hoặc xóa ảnh Trước/Sau, bản bấm thử của một việc."""
    try:
        body = json.loads(raw)
    except ValueError:
        bad()
    return 200, board().put_file(actor, body, namer)
