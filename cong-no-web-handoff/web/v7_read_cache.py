"""Bộ nhớ đọc của API theo dấu dữ liệu (HIEU-NANG-01, specs/hieu-nang-01.md; theo từng sổ từ HIEU-NANG-03).

Năm hàm đọc nặng (`CACHED`) chỉ chạy lại khi dữ liệu chúng đọc đổi hoặc sang ngày VN mới. `get_ledger` khóa theo dấu của chính
sổ (`get_ledger_stamp`, 8–23 ms trên `hao`); bốn hàm Tổng quan đọc mọi sổ nên khóa theo dấu chung (`get_read_stamp`). Các GET tới
trong cùng một nhịp dùng chung dấu vừa lấy; lệnh ghi của API bỏ mọi dấu đó, nên lượt GET đến sau một lệnh ghi luôn thấy bản mới.
Chỉ dùng ở đường GET: lệnh ghi, máy theo Sheet và hộp thư nền đọc thẳng runner.

Giữ chữ JSON, không giữ dict: mỗi lượt `json.loads` một bản mới, nơi gọi sửa dict thoải mái. Dấu hỏng hoặc DB chưa có hàm dấu
thì đọc thẳng như trước bộ nhớ; dấu theo sổ hỏng thì sổ dùng dấu chung.
"""

from __future__ import annotations

import inspect
import json
import re
import sys
import threading
import time
from collections import OrderedDict
from concurrent.futures import Future
from typing import Any

from v7_api_validate import ApiError

CACHED = frozenset({"get_ledger", "get_dashboard", "get_dashboard_debt", "get_receivables_matrix",
                    "get_month_customers",    # KHACH-THANG-01: Tổng quan tải lại mỗi 60 giây
                    "get_month_end_totals",   # TONG-NO-THANG-01: bot hỏi lại cùng khoảng tháng
                    "get_cell_notes"})        # GHI-CHU-CHUYEN-01: đọc cùng mỗi lượt mở sổ
MAX_BYTES = 96 * 1024 * 1024   # tính theo ký tự của chữ JSON (chữ có dấu trong RAM có thể gấp đôi)
# Tổng quan mở bốn GET sát nhau, mỗi GET một lần psql lấy dấu. Giữ dấu vừa lấy trong nhịp này để các GET đó dùng chung.
# Lệnh ghi của chính API bỏ dấu ngay (forget_stamp), nên lần đọc sau khi ghi trả về vẫn thấy bản mới. Máy khác ghi vào DB
# thì chậm thêm tối đa một nhịp này; trang tự đọc lại mỗi 60 giây.
STAMP_REUSE_S = 1.0
_STAMP = re.compile(r"[0-9a-f]{32}")
_DAY = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
# HIEU-NANG-03: hàm khóa theo dấu của sổ trong `customer_id`. Phạm vi dấu: None là dấu chung, số là mã sổ.
# get_cell_notes: mỗi lần ghi chú thêm một event và tăng version của sổ, hai thứ get_ledger_stamp đã tính.
BOOK_SCOPED = frozenset({"get_ledger", "get_cell_notes"})
BOOK_RETRY_S = 60.0   # DB chưa có get_ledger_stamp (release chạy trước migration): thử lại sau chừng này giây
GLOBAL_KIND, BOOK_KIND = "chung", "sổ"
Scope = int | None


def _takes_consistent(method) -> bool:
    try:
        return "consistent" in inspect.signature(method).parameters
    except (TypeError, ValueError):
        return False


def _consistent(method, function: str, payload: dict, actor: str):
    """Audit 19/11/2026 (A01): hàm đọc nặng chạy trong một ảnh dữ liệu (REPEATABLE READ READ ONLY) khi runner hỗ trợ.

    Dưới READ COMMITTED mỗi câu trong get_ledger thấy dữ liệu đã commit lúc câu đó chạy, nên một phiếu thu commit giữa chừng
    làm tổng nợ (trước phiếu) và danh sách phiếu (sau phiếu) lệch nhau trong cùng một trả lời. Dấu trước/sau chỉ ngăn giữ bản
    đó vào bộ nhớ, không sửa được trả lời đã ghép. Chỉ dùng ở GET: lệnh ghi gọi get_ledger phải thấy chính phần nó ghi.

    Audit SQL 23/11/2026 (F3): áp cho MỌI hàm đọc của GET, không chỉ bốn hàm có bộ nhớ: get_receivables_detail (gọi get_ledger
    rồi đọc thêm hai view), get_price_status và get_price_table (đọc version trước dữ liệu) cũng ghép nhiều câu."""
    if _takes_consistent(method):
        return method(function, payload, actor, consistent=True)
    return method(function, payload, actor)


def _text(runner, function: str, payload: dict, actor: str) -> str:
    run_text = getattr(runner, "run_text", None)
    if run_text is not None:
        return _consistent(run_text, function, payload, actor)
    return json.dumps(_consistent(runner.run, function, payload, actor), ensure_ascii=False, separators=(",", ":"))


class ReadCache:
    """Bản giữ theo (hàm, tham số), mỗi bản kèm dấu lúc đọc. Lượt đọc so dấu hiện tại với dấu của bản.

    HIEU-NANG-03: `get_ledger` dùng dấu của chính sổ (`get_ledger_stamp`), nên lệnh ghi ở sổ khác không làm sổ này trượt; các
    hàm còn lại đọc mọi sổ nên dùng dấu chung (`get_read_stamp`). Dấu đổi không xóa hàng loạt: bản cũ bị thay ở lượt đọc kế,
    hoặc rơi ra khi vượt giới hạn byte (cũ nhất trước).
    """

    def __init__(self, max_bytes: int = MAX_BYTES, stamp_reuse_s: float = STAMP_REUSE_S):
        self.max_bytes = max_bytes
        self.stamp_reuse_s = stamp_reuse_s
        self.lock = threading.Lock()
        self.entries: OrderedDict[tuple, tuple[str, str]] = OrderedDict()   # (hàm, tham số) → (dấu, chữ JSON)
        self.size = 0
        self.flights: dict[tuple, Future] = {}
        self.hits = self.misses = 0
        # Lý do dấu hỏng gần nhất theo loại dấu, để ghi journal một lần mỗi lần đổi trạng thái.
        self.broken: dict[str, str | None] = {GLOBAL_KIND: None, BOOK_KIND: None}
        self._epoch = 0
        self._reuse: dict[Scope, tuple[str, float]] = {}         # dấu vừa lấy theo phạm vi, tới hết nhịp dùng chung
        self._stamp_flights: dict[Scope, tuple[int, Future]] = {}
        self._book_off_until = 0.0   # dấu theo sổ hỏng (DB chưa có hàm): dùng dấu chung tới lúc này rồi thử lại

    def _note(self, kind: str, problem: str | None) -> None:
        if problem == self.broken[kind]:
            return
        if kind == GLOBAL_KIND:
            text = f"tắt, dấu dữ liệu hỏng ({problem})" if problem else "bật lại"
        else:
            text = f"dấu theo sổ không dùng được ({problem}), sổ dùng dấu chung" if problem else "dấu theo sổ bật lại"
        print("V7 bộ nhớ đọc: " + text, file=sys.stderr, flush=True)
        self.broken[kind] = problem

    def forget_stamp(self) -> None:
        """Lệnh ghi của API vừa bắt đầu hoặc vừa xong: lần đọc sau không dùng dấu (chung hay theo sổ) lấy trước lúc ghi."""
        with self.lock:
            self._epoch += 1
            self._reuse.clear()

    def _load_stamp(self, runner, actor: str, scope: Scope) -> str | None:
        """`as_of:stamp` mới đọc từ DB, hoặc None (DB cũ chưa có hàm, lỗi, sai dạng)."""
        kind = GLOBAL_KIND if scope is None else BOOK_KIND
        function, payload = ("get_read_stamp", {}) if scope is None else ("get_ledger_stamp", {"customer_id": scope})
        try:
            body = runner.run(function, payload, actor)
        except Exception as exc:  # noqa: BLE001  dấu hỏng không được làm hỏng lượt đọc
            self._note(kind, getattr(exc, "code", None) or type(exc).__name__)
            return None
        day, stamp = (body.get("as_of"), body.get("stamp")) if isinstance(body, dict) else (None, None)
        if not (isinstance(day, str) and _DAY.fullmatch(day) and isinstance(stamp, str) and _STAMP.fullmatch(stamp)):
            self._note(kind, "BAD_SHAPE")
            return None
        self._note(kind, None)
        return f"{day}:{stamp}" if scope is None else f"{day}:{scope}:{stamp}"

    def _remember(self, scope: Scope, value: str | None, epoch: int) -> None:
        if value is None:
            return
        with self.lock:
            if epoch == self._epoch:
                self._reuse[scope] = (value, time.monotonic() + self.stamp_reuse_s)

    def stamp_of(self, runner, actor: str, scope: Scope, *, fresh: bool = False) -> str | None:
        """Dấu của phạm vi (`None` là dấu chung, số là mã sổ). `fresh` đọc DB ngay (kiểm sau khi đọc xong); không thì dùng dấu
        vừa lấy trong nhịp. Các lượt tới cùng lúc cho một phạm vi chỉ chạy một lần psql. Lệnh ghi tăng `_epoch` nên kết quả đang
        bay không được giữ làm dấu dùng lại."""
        if fresh or self.stamp_reuse_s <= 0:
            with self.lock:
                epoch = self._epoch
            value = self._load_stamp(runner, actor, scope)
            self._remember(scope, value, epoch)
            return value
        with self.lock:
            epoch = self._epoch
            held = self._reuse.get(scope)
            if held is not None and time.monotonic() < held[1]:
                return held[0]
            flight = self._stamp_flights.get(scope)
            if flight is None or flight[0] != epoch:
                flight = (epoch, Future())
                self._stamp_flights[scope] = flight
                owner = True
            else:
                owner = False
        if not owner:
            return flight[1].result()
        try:
            value = self._load_stamp(runner, actor, scope)
        except BaseException as exc:
            with self.lock:
                if self._stamp_flights.get(scope) == flight:
                    del self._stamp_flights[scope]
            flight[1].set_exception(exc)
            raise
        with self.lock:
            if self._stamp_flights.get(scope) == flight:
                del self._stamp_flights[scope]
        self._remember(scope, value, epoch)
        flight[1].set_result(value)
        return value

    def current_stamp(self, runner, actor: str, *, fresh: bool = False) -> str | None:
        """Dấu chung (mọi bảng `sokhach`): Tổng quan, bộ nhớ phần chiếu."""
        return self.stamp_of(runner, actor, None, fresh=fresh)

    def _key_stamp(self, runner, function: str, payload: dict, actor: str, *, fresh: bool = False) -> str | None:
        """Dấu khóa bản giữ của một lượt: dấu của sổ cho `BOOK_SCOPED`, dấu chung cho phần còn lại hoặc khi dấu sổ hỏng."""
        customer = payload.get("customer_id")
        if function in BOOK_SCOPED and type(customer) is int and time.monotonic() >= self._book_off_until:
            value = self.stamp_of(runner, actor, customer, fresh=fresh)
            if value is not None:
                return value
            with self.lock:
                self._book_off_until = time.monotonic() + BOOK_RETRY_S
        return self.current_stamp(runner, actor, fresh=fresh)

    def run(self, runner, function: str, payload: dict, actor: str) -> Any:
        if function not in CACHED:
            return _consistent(runner.run, function, payload, actor)
        stamp = self._key_stamp(runner, function, payload, actor)
        if stamp is None:
            return _consistent(runner.run, function, payload, actor)
        slot = (function, json.dumps(payload, sort_keys=True, separators=(",", ":")))
        key = (stamp, *slot)
        with self.lock:
            held = self.entries.get(slot)
            if held is not None and held[0] == stamp:
                self.entries.move_to_end(slot)
                self.hits += 1
                return json.loads(held[1])
            flight = self.flights.get(key)
            owner = flight is None
            if owner:
                flight = self.flights[key] = Future()
                self.misses += 1
        if not owner:
            return json.loads(flight.result())   # lỗi của lượt đang chạy ném lại ở đây
        try:
            text = _text(runner, function, payload, actor)
            try:
                value = json.loads(text)
            except ValueError as exc:   # như runner.run: chữ hỏng là DB không trả lời được; không giữ
                raise ApiError(503, "DB_UNAVAILABLE", "Sổ tạm thời không truy cập được.") from exc
        except BaseException as exc:
            with self.lock:
                self.flights.pop(key, None)
            flight.set_exception(exc)
            raise
        # Chỉ giữ khi dấu chưa đổi trong lúc đọc: nếu có lệnh ghi xen giữa, bản vừa đọc có thể mới hơn dấu `stamp`, và nếu
        # dữ liệu sau đó quay về đúng dấu cũ (thêm rồi xóa tay) thì bản giữ dưới dấu cũ sẽ sai. Lượt đang chờ vẫn nhận bản này:
        # nó không cũ hơn dấu chúng đã lấy.
        keep = self._key_stamp(runner, function, payload, actor, fresh=True) == stamp
        with self.lock:
            self.flights.pop(key, None)
            if keep:
                self._keep(slot, stamp, text)
        flight.set_result(text)
        return value

    def _keep(self, slot: tuple, stamp: str, text: str) -> None:
        old = self.entries.pop(slot, None)
        if old is not None:
            self.size -= len(old[1])
        if len(text) > self.max_bytes:
            return
        self.entries[slot] = (stamp, text)
        self.size += len(text)
        while self.size > self.max_bytes:
            _, (_, dropped) = self.entries.popitem(last=False)
            self.size -= len(dropped)


class CachedReads:
    """Runner chỉ đọc cho một lượt GET: hàm trong `CACHED` qua bộ nhớ, còn lại đi thẳng."""

    def __init__(self, runner, cache: ReadCache):
        self.runner, self.cache = runner, cache

    def run(self, function: str, payload: dict, actor: str) -> Any:
        return self.cache.run(self.runner, function, payload, actor)
