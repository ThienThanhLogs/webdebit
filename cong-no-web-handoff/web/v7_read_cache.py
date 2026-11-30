"""Bộ nhớ đọc của API theo dấu dữ liệu (HIEU-NANG-01, specs/hieu-nang-01.md).

Năm hàm đọc nặng (`CACHED`) chỉ chạy lại khi dữ liệu `sokhach` đổi hoặc sang ngày VN mới. Lượt đọc lấy dấu bằng
`get_read_stamp` (một lần psql, ~30 ms trong DB). Các GET tới trong cùng một nhịp dùng chung dấu vừa lấy; lệnh ghi của
API bỏ dấu đó, nên lượt GET đến sau một lệnh ghi luôn thấy bản mới. Chỉ dùng ở đường GET:
lệnh ghi, máy theo Sheet và hộp thư nền đọc thẳng runner.

Giữ chữ JSON, không giữ dict: mỗi lượt `json.loads` một bản mới, nơi gọi sửa dict thoải mái. Dấu hỏng hoặc DB chưa có hàm dấu
thì đọc thẳng như trước bộ nhớ.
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
                    "get_month_customers"})   # KHACH-THANG-01: Tổng quan tải lại mỗi 60 giây
MAX_BYTES = 96 * 1024 * 1024   # tính theo ký tự của chữ JSON (chữ có dấu trong RAM có thể gấp đôi)
# Tổng quan mở bốn GET sát nhau, mỗi GET một lần psql lấy dấu. Giữ dấu vừa lấy trong nhịp này để các GET đó dùng chung.
# Lệnh ghi của chính API bỏ dấu ngay (forget_stamp), nên lần đọc sau khi ghi trả về vẫn thấy bản mới. Máy khác ghi vào DB
# thì chậm thêm tối đa một nhịp này; trang tự đọc lại mỗi 60 giây.
STAMP_REUSE_S = 1.0
_STAMP = re.compile(r"[0-9a-f]{32}")
_DAY = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")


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
    def __init__(self, max_bytes: int = MAX_BYTES, stamp_reuse_s: float = STAMP_REUSE_S):
        self.max_bytes = max_bytes
        self.stamp_reuse_s = stamp_reuse_s
        self.lock = threading.Lock()
        self.stamp: str | None = None                   # dấu của các bản đang giữ
        self.entries: OrderedDict[tuple, str] = OrderedDict()
        self.size = 0
        self.flights: dict[tuple, Future] = {}
        self.hits = self.misses = 0
        self.broken: str | None = None   # lý do dấu hỏng gần nhất, để ghi journal một lần mỗi lần đổi trạng thái
        self._epoch = 0
        self._reuse_value: str | None = None
        self._reuse_until = 0.0
        self._stamp_flight: tuple[int, Future] | None = None

    def _note(self, problem: str | None) -> None:
        if problem != self.broken:
            print("V7 bộ nhớ đọc: " + (f"tắt, dấu dữ liệu hỏng ({problem})" if problem else "bật lại"), file=sys.stderr, flush=True)
            self.broken = problem

    def forget_stamp(self) -> None:
        """Lệnh ghi của API vừa bắt đầu hoặc vừa xong: lần đọc sau không dùng dấu lấy trước lúc ghi."""
        with self.lock:
            self._epoch += 1
            self._reuse_value = None
            self._reuse_until = 0.0

    def _load_stamp(self, runner, actor: str) -> str | None:
        """`as_of:stamp` mới đọc từ DB, hoặc None (DB cũ chưa có hàm, lỗi, sai dạng) để đọc thẳng."""
        try:
            body = runner.run("get_read_stamp", {}, actor)
        except Exception as exc:  # noqa: BLE001  dấu hỏng không được làm hỏng lượt đọc
            self._note(getattr(exc, "code", None) or type(exc).__name__)
            return None
        day, stamp = (body.get("as_of"), body.get("stamp")) if isinstance(body, dict) else (None, None)
        if not (isinstance(day, str) and _DAY.fullmatch(day) and isinstance(stamp, str) and _STAMP.fullmatch(stamp)):
            self._note("BAD_SHAPE")
            return None
        self._note(None)
        return f"{day}:{stamp}"

    def _remember(self, value: str | None, epoch: int) -> None:
        if value is None:
            return
        with self.lock:
            if epoch == self._epoch:
                self._reuse_value = value
                self._reuse_until = time.monotonic() + self.stamp_reuse_s

    def current_stamp(self, runner, actor: str, *, fresh: bool = False) -> str | None:
        """Dấu để khóa bộ nhớ. `fresh` đọc DB ngay (kiểm sau khi đọc xong); không thì dùng dấu vừa lấy trong nhịp.

        Các GET tới cùng lúc chỉ chạy một lần psql. Lệnh ghi tăng `_epoch` nên kết quả đang bay không được giữ làm dấu dùng lại."""
        if fresh or self.stamp_reuse_s <= 0:
            with self.lock:
                epoch = self._epoch
            value = self._load_stamp(runner, actor)
            self._remember(value, epoch)
            return value
        with self.lock:
            epoch = self._epoch
            if self._reuse_value is not None and time.monotonic() < self._reuse_until:
                return self._reuse_value
            flight = self._stamp_flight
            if flight is None or flight[0] != epoch:
                flight = (epoch, Future())
                self._stamp_flight = flight
                owner = True
            else:
                owner = False
        if not owner:
            return flight[1].result()
        try:
            value = self._load_stamp(runner, actor)
        except BaseException as exc:
            with self.lock:
                if self._stamp_flight == flight:
                    self._stamp_flight = None
            flight[1].set_exception(exc)
            raise
        with self.lock:
            if self._stamp_flight == flight:
                self._stamp_flight = None
        self._remember(value, epoch)
        flight[1].set_result(value)
        return value

    def run(self, runner, function: str, payload: dict, actor: str) -> Any:
        if function not in CACHED:
            return _consistent(runner.run, function, payload, actor)
        stamp = self.current_stamp(runner, actor)
        if stamp is None:
            return _consistent(runner.run, function, payload, actor)
        key = (stamp, function, json.dumps(payload, sort_keys=True, separators=(",", ":")))
        with self.lock:
            text = self.entries.get(key)
            if text is not None:
                self.entries.move_to_end(key)
                self.hits += 1
                return json.loads(text)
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
        keep = self.current_stamp(runner, actor, fresh=True) == stamp
        with self.lock:
            self.flights.pop(key, None)
            if keep:
                self._keep(key, text)
        flight.set_result(text)
        return value

    def _keep(self, key: tuple, text: str) -> None:
        if key[0] != self.stamp:   # dấu mới: bản của dấu cũ không bao giờ trúng nữa
            self.entries.clear()
            self.size, self.stamp = 0, key[0]
        if len(text) > self.max_bytes:
            return
        old = self.entries.pop(key, None)
        if old is not None:
            self.size -= len(old)
        self.entries[key] = text
        self.size += len(text)
        while self.size > self.max_bytes:
            _, dropped = self.entries.popitem(last=False)
            self.size -= len(dropped)


class CachedReads:
    """Runner chỉ đọc cho một lượt GET: hàm trong `CACHED` qua bộ nhớ, còn lại đi thẳng."""

    def __init__(self, runner, cache: ReadCache):
        self.runner, self.cache = runner, cache

    def run(self, function: str, payload: dict, actor: str) -> Any:
        return self.cache.run(self.runner, function, payload, actor)
