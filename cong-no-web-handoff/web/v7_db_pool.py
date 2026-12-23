"""Đường đọc nhẹ của API qua psycopg 3 và một pool nhỏ giữ sẵn kết nối (DOC-POOL-01, `specs/doc-pool-01.md`).

Đo trên `hao` 8/12/2026: mỗi lần gọi `psql` mở một tiến trình và một kết nối mới (khoảng 12 ms), và backend mới phải nạp catalog,
biên dịch plpgsql lại. Giữ kết nối thì mở sổ nguội bớt 40–51%, đọc lại sổ sau khi ghi bớt 36–62%.

Module này chỉ lo kết nối và lỗi của driver. Câu SQL, đầu giao dịch (`begin_sql`) và cách đổi lỗi thành `ApiError` vẫn nằm ở
`v7_psql.py`, nên đường pool chạy đúng chữ SQL như đường `psql`. Luật:

- Chỉ các hàm trong `POOL_READS` đi pool. Lệnh ghi, xuất sổ (`run_snapshot`), hàm Tổng quan nặng, timer và công cụ vẫn dùng `psql`.
- Pool tắt mặc định. Chỉ tiến trình đặt `WEBDEBIT_DB_POOL_SIZE` lớn hơn 0 mới bật, và phải import được psycopg. Unit API trên
  `hao` đặt 4. Timer và công cụ chạy cùng Python hệ thống, cùng lớp `PsqlDirect`, nhưng không đặt biến này nên không bật pool.
- Mọi kết nối của pool mở với `default_transaction_read_only=on`. Hàm lọt vào danh sách mà có ghi thì PostgreSQL từ chối
  (SQLSTATE 25006), không ghi được gì.
- Không có kết nối dùng ngay được thì báo `Unavailable`, và người gọi chạy `psql` như cũ. Các trường hợp: pool đầy, đang nghỉ
  60 giây sau lỗi nối, kết nối chết giữa chừng. Lượt nào cũng là đọc nên chạy lại bằng `psql` là an toàn.
"""

from __future__ import annotations

import contextlib
import importlib
import sys
import threading
import time
from collections.abc import Callable, Mapping
from typing import Any

# Hàm đọc nhẹ trên đường mở sổ và đọc lại sổ sau khi ghi (đo 8/12/2026). Thêm hàm thì thêm vào harness
# `tools/test_pg_v7_backend_doc_pool.py`: harness chạy từng hàm qua pool và so với `psql`.
POOL_READS = frozenset({
    "get_ledger",             # số sổ: mở sổ, đọc lại sau khi ghi, phiên bản trước lệnh ghi
    "get_ledger_stamp",       # dấu theo sổ của bộ nhớ đọc (HIEU-NANG-03)
    "get_cell_notes",         # ghi chú từng ô, đọc cùng mỗi lượt mở sổ (GHI-CHU-CHUYEN-01)
    "get_read_stamp",         # dấu chung của bộ nhớ đọc (HIEU-NANG-01)
    "list_customers",         # danh sách sổ: phần chiếu, trang Khách
    "get_fee_types",          # loại phụ phí: phần chiếu PS
    "list_sheet_trip_refs",   # phần chiếu Sheet
    "list_legacy_trip_refs",  # phần chiếu Sheet: chuyến của sổ cũ
})

SIZE_ENV = "WEBDEBIT_DB_POOL_SIZE"   # 0–4. Mặc định 0: tắt
CONNECTIONS_ENV = "WEBDEBIT_DB_CONNECTIONS"   # trần kết nối của MỘT tiến trình (psql + pool). Mặc định 12
DEFAULT_CONNECTIONS = 12
MAX_SIZE = 4
IDLE_SECONDS = 300.0       # kết nối rảnh quá 5 phút thì đóng lúc lấy ra, mở cái mới
LIFETIME_SECONDS = 1800.0  # kết nối sống quá 30 phút thì thay, để RAM của backend (bộ nhớ catalog, kế hoạch) không phình mãi
DOWN_SECONDS = 60.0        # nối hỏng thì nghỉ chừng này giây, đọc qua psql, rồi thử lại
CONNECT_TIMEOUT = 5
# Giống PGOPTIONS của đường psql, thêm hai điều: chỉ đọc, và máy chủ tự đóng phiên rảnh quá 10 phút (giải phóng RAM khi API
# không có ai dùng; phía API đã bỏ kết nối rảnh sau 5 phút nên không bao giờ dùng phải kết nối bị máy chủ đóng).
OPTIONS = ("-c statement_timeout=15000 -c lock_timeout=12000 -c default_transaction_read_only=on"
           " -c idle_session_timeout=600000")
APP_NAME = "v7-ledger-api-pool"
_ACTOR_SQL = "SELECT set_config('sokhach.actor', %s, true)"   # như `SET LOCAL sokhach.actor = :'actor'` của đường psql


def _log(text: str) -> None:
    print("V7 API: " + text, file=sys.stderr, flush=True)


def _driver() -> Any | None:
    """Module psycopg, hoặc None khi máy không có (Windows không libpq, máy chưa cài gói)."""
    try:
        return importlib.import_module("psycopg")
    except ImportError as exc:
        _log(f"pool đọc tắt, không import được psycopg ({exc.__class__.__name__}): mọi lượt đọc qua psql")
        return None


def _int_env(environ: Mapping[str, str], name: str, default: int) -> int | None:
    text = environ.get(name, "").strip()
    if not text:
        return default
    return int(text) if text.isdigit() else None


def budget(environ: Mapping[str, str]) -> tuple[int, int]:
    """(số tiến trình psql chạy cùng lúc, cỡ pool) của tiến trình này. Tổng không quá `WEBDEBIT_DB_CONNECTIONS`.

    Cỡ pool sai dạng hay lớn hơn 4 thì tắt pool, không đoán. Trần kết nối sai dạng thì giữ 12 như trước khi có biến này.
    Luôn chừa ít nhất một chỗ cho psql: lệnh ghi và xuất sổ chỉ đi psql.
    """
    total = _int_env(environ, CONNECTIONS_ENV, DEFAULT_CONNECTIONS)
    if total is None or total < 1:
        _log(f"{CONNECTIONS_ENV} sai dạng, dùng {DEFAULT_CONNECTIONS}")
        total = DEFAULT_CONNECTIONS
    size = _int_env(environ, SIZE_ENV, 0)
    if size is None or size > MAX_SIZE:
        _log(f"{SIZE_ENV} phải là số từ 0 tới {MAX_SIZE}: pool đọc tắt")
        size = 0
    size = min(size, total - 1)
    if size and _driver() is None:
        size = 0
    return total - size, size


class Unavailable(Exception):
    """Pool không phục vụ được lượt này. Người gọi chạy psql."""


class DbError(Exception):
    """PostgreSQL trả lỗi cho câu lệnh: SQLSTATE, thông điệp chính và DETAIL (để `v7_psql` đổi thành ApiError như đường psql)."""

    def __init__(self, sqlstate: str, primary: str | None = None, detail: str | None = None):
        super().__init__(sqlstate)
        self.sqlstate, self.primary, self.detail = sqlstate, primary, detail


class _Held:
    """Một kết nối của pool và giờ mở, giờ dùng gần nhất (đồng hồ đơn điệu)."""

    def __init__(self, conn: Any, now: float):
        self.conn, self.created, self.used = conn, now, now
        self.reusable = False


def _broken(conn: Any) -> bool:
    try:
        return bool(conn.closed or getattr(conn, "broken", False))
    except Exception:  # noqa: BLE001  không đọc được trạng thái thì coi như hỏng
        return True


def _close(conn: Any) -> None:
    with contextlib.suppress(Exception):   # đóng kết nối đã hỏng: không còn gì để làm
        conn.close()


def _psycopg_connect(socket_dir: str, database: str, role: str) -> Any:
    psycopg = importlib.import_module("psycopg")
    conn = psycopg.connect(host=socket_dir, dbname=database, user=role, autocommit=True, options=OPTIONS,
                           application_name=APP_NAME, client_encoding="UTF8", connect_timeout=CONNECT_TIMEOUT,
                           prepare_threshold=None)   # không giữ câu đã chuẩn bị: sau migration không vấp kế hoạch cũ
    # psql in chữ JSON đúng như máy chủ xuất; psycopg mặc định đổi json/jsonb thành dict. Giữ chữ để hai đường trả cùng một chuỗi.
    text_loader = importlib.import_module("psycopg.types.string").TextLoader
    for name in ("json", "jsonb"):
        conn.adapters.register_loader(name, text_loader)
    return conn


class ReadPool:
    """Pool nhỏ, lười: không mở kết nối nào cho tới lượt đọc đầu tiên. Không có luồng nền.

    `query` chạy một lần gọi hàm trên một kết nối: đầu giao dịch của `begin_sql`, đặt người làm, câu SQL, COMMIT. Kết nối quay
    lại pool khi lượt xong sạch, hoặc chỉ vướng lỗi nghiệp vụ (P0001). Lỗi khác, hết giờ, kết nối hỏng thì đóng kết nối đó.
    """

    def __init__(self, socket_dir: str, database: str, role: str, size: int, *,
                 connect: Callable[[str, str, str], Any] | None = None,
                 error: type[BaseException] | None = None, clock: Callable[[], float] = time.monotonic):
        if not 1 <= size <= MAX_SIZE:
            raise ValueError("pool size out of range")
        self.target = (socket_dir, database, role)
        self.size = size
        self._connect = connect or _psycopg_connect
        self._error: type[BaseException] = error or importlib.import_module("psycopg").Error
        self._clock = clock
        self._slots = threading.BoundedSemaphore(size)
        self._lock = threading.Lock()
        self._idle: list[_Held] = []
        self._down_until = 0.0
        self._down = False

    def idle_count(self) -> int:
        with self._lock:
            return len(self._idle)

    def _checkout(self) -> _Held:
        now = self._clock()
        stale: list[_Held] = []
        held = None
        with self._lock:
            while self._idle:
                candidate = self._idle.pop()   # kết nối dùng gần nhất trước: ấm nhất
                if now - candidate.used > IDLE_SECONDS or now - candidate.created > LIFETIME_SECONDS:
                    stale.append(candidate)
                    continue
                held = candidate
                break
        for old in stale:
            _close(old.conn)
        if held is not None:
            return held
        try:
            conn = self._connect(*self.target)
        except Exception as exc:   # mọi lỗi nối (socket, quyền, libpq) đều lùi về psql
            with self._lock:
                self._down_until = self._clock() + DOWN_SECONDS
                first = not self._down
                self._down = True
            if first:
                reason = str(exc).strip().splitlines()[0][:200] if str(exc).strip() else ""
                _log(f"pool đọc không nối được ({exc.__class__.__name__}: {reason}), đọc qua psql {DOWN_SECONDS:.0f} giây")
            raise Unavailable("connect") from exc
        with self._lock:
            if self._down:
                self._down = False
                _log("pool đọc nối lại được")
        return _Held(conn, self._clock())

    def _checkin(self, held: _Held) -> None:
        if held.reusable and not _broken(held.conn):
            held.used = self._clock()
            with self._lock:
                self._idle.append(held)
            return
        _close(held.conn)

    def _drop_idle(self) -> None:
        """Một kết nối chết (máy chủ khởi động lại, bị ngắt): các kết nối rảnh nhiều khả năng cũng chết, đóng hết."""
        with self._lock:
            dropped, self._idle = self._idle, []
        for held in dropped:
            _close(held.conn)

    def query(self, header: str, actor: str, statement: str, timeout: float) -> str:
        """Chữ trả về của câu `statement` (một dòng, một cột; NULL là chuỗi rỗng như psql), đã bỏ khoảng trắng hai đầu.

        `header`: chữ của `begin_sql`, mỗi dòng một câu. `timeout`: giây, như hạn giết tiến trình của đường psql; quá hạn thì hủy
        câu đang chạy (SQLSTATE 57014) và đóng kết nối. Báo `Unavailable` (gọi psql) hoặc `DbError` (đổi thành ApiError).
        """
        if self._clock() < self._down_until:
            raise Unavailable("down")
        if not self._slots.acquire(blocking=False):
            raise Unavailable("busy")
        try:
            held = self._checkout()
            try:
                return self._run(held, header, actor, statement, timeout)
            finally:
                self._checkin(held)
        finally:
            self._slots.release()

    def _run(self, held: _Held, header: str, actor: str, statement: str, timeout: float) -> str:
        conn = held.conn
        held.reusable = False
        fired = threading.Event()

        def cancel() -> None:
            fired.set()
            with contextlib.suppress(Exception):   # hủy không được thì statement_timeout của máy chủ vẫn chặn
                (getattr(conn, "cancel_safe", None) or conn.cancel)()

        timer = threading.Timer(timeout, cancel)
        timer.daemon = True
        rows: list[Any] = []
        error: BaseException | None = None
        timer.start()
        try:
            with conn.cursor() as cur:
                for line in header.splitlines():
                    if line.strip():
                        cur.execute(line)
                cur.execute(_ACTOR_SQL, (actor,))
                cur.execute(statement)   # không truyền tham số: psycopg không đụng tới dấu % trong chữ SQL
                rows = cur.fetchall()
                cur.execute("COMMIT")
        except self._error as exc:
            error = exc
        finally:
            timer.cancel()   # trước ROLLBACK: hạn giờ chỉ dành cho lượt gọi, không hủy nhầm câu dọn dẹp
        if error is not None:
            raise self._failed(held, error, fired.is_set()) from error
        held.reusable = not fired.is_set()
        if len(rows) != 1 or len(rows[0]) != 1 or not (rows[0][0] is None or isinstance(rows[0][0], str)):
            raise DbError("SHAPE", "unexpected result shape")
        return (rows[0][0] or "").strip()

    def _failed(self, held: _Held, exc: BaseException, timed_out: bool) -> Unavailable | DbError:
        """Đổi lỗi driver thành DbError (câu lệnh lỗi, kết nối còn sống) hoặc Unavailable (kết nối hỏng: chạy lại bằng psql)."""
        conn = held.conn
        sqlstate = getattr(exc, "sqlstate", None)
        if _broken(conn) or not sqlstate:
            self._drop_idle()
            return Unavailable("broken")
        diag = getattr(exc, "diag", None)
        error = DbError(sqlstate, getattr(diag, "message_primary", None), getattr(diag, "message_detail", None))
        try:
            with conn.cursor() as cur:
                cur.execute("ROLLBACK")
        except self._error:
            return error   # held.reusable vẫn False: đóng ở _checkin
        # Chỉ giữ lại kết nối sau lỗi nghiệp vụ (P0001 do hàm sổ raise). Lỗi khác (hết giờ, kế hoạch cũ sau migration, quyền)
        # thì thay kết nối mới cho chắc; các lỗi đó hiếm.
        held.reusable = sqlstate == "P0001" and not timed_out
        return error
