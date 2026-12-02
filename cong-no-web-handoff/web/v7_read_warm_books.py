"""Tính sẵn các sổ vừa có người mở, ở nền (HIEU-NANG-04, specs/hieu-nang-04.md).

GET sổ đầy đủ gồm số sổ (`get_ledger`, bộ nhớ theo dấu của từng sổ) và tám phần chiếu Sheet/PS/đường bộ/bảo hiểm/booking
(`v7_api_sheet.attach_projections`). Phần chiếu khóa theo dấu chung của DB và dấu các file chụp Sheet, nên lệnh ghi ở bất kỳ
sổ nào, lượt chụp Sheet 15 phút hay API khởi động lại làm phần chiếu của mọi sổ trượt: người mở sổ lớn đầu tiên sau đó chờ
0,5–1,8 giây thay vì 0,1–0,3 giây (đo trên `hao` 2/12/2026). Luồng này chạy lại đúng đường GET đó (`warm`) cho các sổ có người
mở gần đây (`seen`: GET sổ đầy đủ, presence của trang sổ), mới nhất trước, khi:

- dấu các file chụp đổi (xét mỗi `check_s` giây, chỉ `os.stat`);
- `settle_s` giây sau lệnh ghi cuối của API (`poke`), tối đa `max_wait_s` giây khi ghi liên tục;
- dấu chung đổi (đọc lại mỗi `every_s` giây: máy khác ghi thẳng DB);
- có sổ mới vào danh sách (vừa khởi động: tab đang mở gửi presence trong vài giây, sổ đó được tính trước khi ai mở lại).

Chỉ đọc. Lượt nền và lượt của người dùng cùng khóa chỉ chạy một lần (bộ nhớ đọc và bộ nhớ chiếu gộp lượt bay). Lệnh ghi mới
trong lúc đang tính thì dừng lượt, chờ yên rồi tính lại từ sổ mới nhất. Lỗi ghi journal một dòng mỗi lần đổi trạng thái.
"""

from __future__ import annotations

import sys
import threading
import time
from collections import OrderedDict
from collections.abc import Callable, Hashable


class BookWarmer:
    def __init__(self, stamp: Callable[[object], str | None], sources: Callable[[], Hashable],
                 warm: Callable[[object, int], object], *, keep_s: float = 1800.0, max_books: int = 12,
                 settle_s: float = 2.0, max_wait_s: float = 15.0, check_s: float = 5.0, every_s: float = 60.0,
                 clock: Callable[[], float] = time.monotonic):
        self.stamp, self.sources, self.warm = stamp, sources, warm
        self.keep_s, self.max_books = keep_s, max_books
        self.settle_s, self.max_wait_s, self.check_s, self.every_s = settle_s, max_wait_s, check_s, every_s
        self.clock = clock
        self.lock = threading.Lock()
        self.recent: OrderedDict[int, float] = OrderedDict()   # mã sổ → lúc có người mở gần nhất; cũ trước, mới sau
        self.poked = threading.Event()
        self.stopped = threading.Event()
        self.db_stamp: str | None = None
        self.stamp_at: float | None = None   # lúc đọc dấu chung lần cuối; None: phải đọc ngay
        self.key: tuple | None = None   # (dấu chung, dấu file) mà các sổ trong `done` đã tính theo
        self.done: set[int] = set()
        self.warmed = 0
        self.problem: str | None = None

    def seen(self, customer_id: object) -> None:
        """Có người mở sổ này (GET sổ đầy đủ hoặc presence của trang sổ)."""
        if type(customer_id) is not int or customer_id < 1:
            return
        with self.lock:
            self.recent[customer_id] = self.clock()
            self.recent.move_to_end(customer_id)
            while len(self.recent) > self.max_books * 4:
                self.recent.popitem(last=False)

    def books(self) -> list[int]:
        """Sổ mở trong `keep_s` giây qua, mới nhất trước, tối đa `max_books`."""
        cutoff = self.clock() - self.keep_s
        with self.lock:
            for customer_id in [cid for cid, at in self.recent.items() if at < cutoff]:
                del self.recent[customer_id]
            return list(reversed(self.recent))[: self.max_books]

    def poke(self) -> None:
        """Lệnh ghi của API vừa xong."""
        self.poked.set()

    def _settle(self) -> None:
        """Chờ tới khi không còn lệnh ghi mới trong `settle_s` giây, tối đa `max_wait_s` giây kể từ lệnh đầu."""
        deadline = time.monotonic() + self.max_wait_s
        while not self.stopped.is_set():
            self.poked.clear()
            left = deadline - time.monotonic()
            if left <= 0 or not self.poked.wait(min(self.settle_s, left)):
                return

    def warm_pending(self, runner) -> int:
        """Tính các sổ chưa tính theo khóa hiện tại; trả số sổ đã tính. Có lệnh ghi mới (poke) thì dừng giữa chừng."""
        if self.stamp_at is None or self.clock() - self.stamp_at >= self.every_s:
            self.db_stamp = self.stamp(runner)
            self.stamp_at = self.clock()
        if self.db_stamp is None:
            return 0   # DB chưa có hàm dấu hay đang lỗi: bộ nhớ không giữ gì, tính sẵn vô ích
        key = (self.db_stamp, self.sources())
        if key != self.key:
            self.key, self.done = key, set()
        count, problem = 0, None
        for customer_id in self.books():
            if customer_id in self.done:
                continue
            if self.stopped.is_set() or self.poked.is_set():
                break
            try:
                self.warm(runner, customer_id)
            except Exception as exc:  # noqa: BLE001  sổ lỗi (đã xóa, DB chập chờn) không chặn các sổ khác
                problem = getattr(exc, "code", None) or type(exc).__name__
            self.done.add(customer_id)   # lỗi cũng không thử lại tới khi khóa đổi: lượt của người dùng tự đọc như thường
            count += 1
            self.warmed += 1
        self._note(problem)
        return count

    def _note(self, problem: str | None) -> None:
        if problem != self.problem:
            print("V7 tính sẵn sổ: " + (f"lỗi ({problem})" if problem else "chạy lại bình thường"), file=sys.stderr, flush=True)
            self.problem = problem

    def step(self, runner) -> None:
        """Một nhịp: chờ lệnh ghi hoặc hết `check_s`, rồi tính các sổ còn thiếu theo khóa hiện tại."""
        if self.poked.wait(self.check_s):
            self._settle()
            self.stamp_at = None   # sau lệnh ghi: đọc lại dấu chung ngay
        if self.stopped.is_set():
            return
        try:
            self.warm_pending(runner)
        except Exception as exc:  # noqa: BLE001  lỗi đọc dấu: nhịp sau thử lại
            self._note(getattr(exc, "code", None) or type(exc).__name__)

    def start(self, runner) -> None:
        def loop():
            while not self.stopped.is_set():
                self.step(runner)
        threading.Thread(target=loop, daemon=True, name="tinh-san-so").start()
