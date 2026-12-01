"""Tính sẵn Tổng quan ở nền (HIEU-NANG-03, specs/hieu-nang-03.md).

`get_dashboard` và `get_dashboard_debt` đọc mọi sổ, nên mọi lệnh ghi đều làm chúng trượt bộ nhớ đọc; người mở Tổng quan, Việc
cần làm hay menu đầu tiên sau lệnh ghi phải chờ tính lại (đo trên `hao` 1/12/2026: 0,7–1,25 giây). Luồng này tính lại hai hàm đó
qua chính bộ nhớ đọc:

- `settle_s` giây sau lệnh ghi cuối của API (`poke`), để một lượt dán nhiều chuyến chỉ tính một lần; ghi liên tục thì tối đa
  `max_wait_s` giây là tính;
- mỗi `every_s` giây nếu dấu chung đã đổi (máy khác ghi thẳng DB, hay API vừa khởi động).

Chỉ đọc. Lượt nền và lượt của người dùng cùng khóa thì chỉ chạy một lần (bộ nhớ đọc gộp lượt bay). Lỗi ghi journal một dòng
mỗi lần đổi trạng thái, không dừng luồng.
"""

from __future__ import annotations

import sys
import threading
import time

ACTOR = "tinh-san"   # đọc nền, không phải người; hàm đọc chỉ cần sokhach.actor khác rỗng
FUNCTIONS = ("get_dashboard_debt", "get_dashboard")


class Warmer:
    def __init__(self, cache, functions: tuple[str, ...] = FUNCTIONS, *, settle_s: float = 2.0, max_wait_s: float = 15.0,
                 every_s: float = 60.0):
        self.cache, self.functions = cache, functions
        self.settle_s, self.max_wait_s, self.every_s = settle_s, max_wait_s, every_s
        self.poked = threading.Event()
        self.stopped = threading.Event()
        self.last: str | None = None   # dấu chung của lượt tính sẵn gần nhất
        self.runs = 0
        self.problem: str | None = None

    def poke(self) -> None:
        """Lệnh ghi của API vừa xong."""
        self.poked.set()

    def warm_once(self, runner) -> bool:
        """Tính lại khi dấu chung khác lượt trước. True khi đã tính."""
        stamp = self.cache.current_stamp(runner, ACTOR, fresh=True)
        if stamp is None or stamp == self.last:
            return False
        for function in self.functions:
            self.cache.run(runner, function, {}, ACTOR)
        self.last = stamp
        self.runs += 1
        return True

    def _settle(self) -> None:
        """Chờ tới khi không còn lệnh ghi mới trong `settle_s` giây, tối đa `max_wait_s` giây kể từ lệnh đầu."""
        deadline = time.monotonic() + self.max_wait_s
        while not self.stopped.is_set():
            self.poked.clear()
            left = deadline - time.monotonic()
            if left <= 0 or not self.poked.wait(min(self.settle_s, left)):
                return

    def _note(self, problem: str | None) -> None:
        if problem != self.problem:
            print("V7 tính sẵn Tổng quan: " + (f"lỗi ({problem})" if problem else "chạy lại bình thường"),
                  file=sys.stderr, flush=True)
            self.problem = problem

    def step(self, runner) -> None:
        """Một nhịp của luồng: chờ lệnh ghi hoặc hết `every_s`, rồi tính lại nếu dữ liệu đã đổi."""
        if self.poked.wait(self.every_s):
            self._settle()
        if self.stopped.is_set():
            return
        try:
            self.warm_once(runner)
        except Exception as exc:  # noqa: BLE001  nhịp sau thử lại
            self._note(getattr(exc, "code", None) or type(exc).__name__)
        else:
            self._note(None)

    def start(self, runner) -> None:
        def loop():
            self.poked.set()   # vừa khởi động: bộ nhớ trống, tính ngay
            while not self.stopped.is_set():
                self.step(runner)
        threading.Thread(target=loop, daemon=True, name="tinh-san-tong-quan").start()
