#!/usr/bin/env python3
"""Đường đọc qua pool psycopg trên PostgreSQL 18.6 dùng một lần (DOC-POOL-01, specs/doc-pool-01.md).

Sổ giả qua lệnh ghi thật. Mỗi hàm trong `v7_db_pool.POOL_READS`, với cả ba kiểu đầu giao dịch (thường, `consistent`,
`read_only`), chạy qua adapter thật hai lần: một lần qua pool, một lần qua psql. Hai chữ trả về phải trùng từng byte, và lỗi phải
đổi ra cùng ApiError. Kèm các ca: kết nối pool chỉ đọc (hàm ghi bị từ chối 25006), hạn giờ của máy chủ và của API, kết nối bị ngắt
thì lùi về psql rồi tự nối lại, và pool không mở quá số kết nối đã đặt.

Container vẫn không có mạng. Socket của PostgreSQL ra máy chạy test qua một thư mục gắn vào container, nên chỉ chạy được trên
Linux. Máy khác, hoặc máy không có psycopg, thì báo SKIP và thoát 0. CI đặt `WEBDEBIT_REQUIRE_DOC_POOL=1` để thiếu là đỏ:

    uv run --python 3.14 --with-requirements requirements-dev.txt python cong-no-web-handoff/tools/test_pg_v7_backend_doc_pool.py
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import shutil
import sys
import tempfile
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))  # tools dùng được tầng web, không có chiều ngược lại
import v7_db_pool
import v7_psql
from pg_v7_harness import (
    DATABASE,
    IMAGE,
    HarnessError,
    Pg,
    call,
    disposable_database,
    new_book,
    require,
    version,
)
from v7_api_tables import SQL
from v7_api_validate import ApiError

ROLE = "doc_pool_app"
ACTOR = "harness-pool"
FLAGS = ({}, {"consistent": True}, {"read_only": True})


def _outcome(runner: v7_psql.Psql, function: str, payload: dict, flags: dict) -> tuple:
    try:
        return ("ok", runner.run_text(function, payload, ACTOR, **flags))
    except ApiError as exc:
        return ("error", exc.status, exc.code)


def _no_psql(*_args, **_kwargs):
    raise AssertionError("pool fell back to psql")


def _seed(pg: Pg) -> list[int]:
    first = new_book(pg, ("2026-01-01", 1000), ("2026-02-01", 500))
    call(pg, "record_receipt", first, version(pg, first), "pool-receipt", "2026-02-03", "THU TIỀN", 300, None)
    second = new_book(pg, ("2026-03-01", 250))
    return [first, second]


def _same_answers(psql: v7_psql.Psql, pooled: v7_psql.Psql, books: list[int], cases: list[str]) -> None:
    calls = [(name, {"customer_id": book}) for book in books for name in ("get_ledger", "get_ledger_stamp", "get_cell_notes")]
    calls += [("get_ledger", {"customer_id": 987654321})]   # sổ không có: lỗi phải đổi ra cùng ApiError
    calls += [(name, {}) for name in ("get_read_stamp", "list_customers", "get_fee_types", "list_sheet_trip_refs")]
    calls += [("list_legacy_trip_refs", {"containers": ["FAKE-C", "AB%CD", "x'y", "$$z", "%s"]})]   # dấu % và nháy đi nguyên
    require({name for name, _ in calls} == v7_db_pool.POOL_READS, "harness must cover every pooled function")
    for function, payload in calls:
        for flags in FLAGS:
            via_pool = _outcome(pooled, function, payload, flags)
            via_psql = _outcome(psql, function, payload, flags)
            require(via_pool == via_psql, f"{function} {flags}: pool {via_pool[:3]!r} != psql {via_psql[:3]!r}")
    cases.append(f"{len(calls) * len(FLAGS)} lượt gọi: pool trả đúng chữ và đúng lỗi như psql")


def _read_only_and_settings(pg: Pg, pool: v7_db_pool.ReadPool, books: list[int], cases: list[str]) -> None:
    settings = pool.query("BEGIN;\n", ACTOR, "SELECT concat_ws(',', current_user, current_setting('transaction_read_only'), "
                          "current_setting('statement_timeout'), current_setting('lock_timeout'), "
                          "current_setting('idle_session_timeout'), current_setting('sokhach.actor'));", 25)
    require(settings == f"{ROLE},on,15s,12s,10min,{ACTOR}", f"pool session settings: {settings}")
    write = v7_psql.with_payload(SQL["record_reminder"], {"customer_id": books[0], "source": "manual"})
    try:
        pool.query(v7_psql.begin_sql(), ACTOR, write, 25)
    except v7_db_pool.DbError as exc:
        require(exc.sqlstate == "25006", f"write through pool: SQLSTATE {exc.sqlstate}")
    else:
        raise HarnessError("write through pool was accepted")
    require(pool.idle_count() == 0, "a connection that hit a non-business error must be replaced")
    require(pg.value("SELECT count(*) FROM sokhach.reminder_log") == "0", "write through pool left a row")
    cases.append("kết nối pool chỉ đọc: hàm ghi bị từ chối 25006; hạn giờ, người làm như đường psql")


def _timeouts(pg: Pg, pool: v7_db_pool.ReadPool, cases: list[str]) -> None:
    for header, timeout, label in (("BEGIN;\nSET LOCAL statement_timeout = '200ms';\n", 25.0, "máy chủ"),
                                   ("BEGIN;\n", 0.5, "API")):
        started = time.monotonic()
        try:
            pool.query(header, ACTOR, "SELECT pg_sleep(4)::text;", timeout)
        except v7_db_pool.DbError as exc:
            require(exc.sqlstate == "57014", f"{label} timeout: SQLSTATE {exc.sqlstate}")
        else:
            raise HarnessError(f"{label} timeout did not fire")
        require(time.monotonic() - started < 3, f"{label} timeout took too long")
    time.sleep(0.3)
    sleeping = pg.value("SELECT count(*) FROM pg_stat_activity WHERE query LIKE 'SELECT pg_sleep(4)%' AND state = 'active'")
    require(sleeping == "0", f"cancelled query still running: {sleeping}")
    require(pool.idle_count() == 0, "a timed-out connection must not go back to the pool")
    cases.append("hết giờ (máy chủ 57014 và hạn của API hủy câu): báo lỗi, câu thôi chạy, kết nối bị bỏ")


def _broken_connection(pg: Pg, pool: v7_db_pool.ReadPool, fallback: v7_psql.Psql, books: list[int],
                       cases: list[str]) -> None:
    pid = pool.query("BEGIN;\n", ACTOR, "SELECT pg_backend_pid()::text;", 25)
    try:
        pool.query("BEGIN;\n", ACTOR, "DO $$ BEGIN RAISE EXCEPTION 'POOL_TEST'; END $$;", 25)
    except v7_db_pool.DbError as exc:
        require((exc.sqlstate, exc.primary) == ("P0001", "POOL_TEST"), f"business error: {exc.sqlstate} {exc.primary}")
    else:
        raise HarnessError("RAISE EXCEPTION did not reach the pool caller")
    require(pool.query("BEGIN;\n", ACTOR, "SELECT pg_backend_pid()::text;", 25) == pid, "P0001 must keep the connection")
    pg.sql(f"SELECT pg_terminate_backend({int(pid)})")
    payload = {"customer_id": books[0]}
    expected = fallback.run_text("get_ledger", payload, ACTOR, consistent=True)
    fallback._pool = pool
    require(fallback.run_text("get_ledger", payload, ACTOR, consistent=True) == expected, "fallback after kill")
    again = pool.query("BEGIN;\n", ACTOR, "SELECT pg_backend_pid()::text;", 25)
    require(again != pid, "pool must reconnect after the backend was killed")
    cases.append("lỗi nghiệp vụ giữ kết nối; kết nối bị ngắt: lượt đó chạy psql, lượt sau tự nối lại")


def _bounded(pg: Pg, pooled_with_fallback: v7_psql.Psql, books: list[int], cases: list[str]) -> None:
    expected = pooled_with_fallback.run_text("get_ledger", {"customer_id": books[0]}, ACTOR)
    seen: list[str] = []
    peak = [0]

    def watch(stop: threading.Event) -> None:
        while not stop.is_set():
            count = int(pg.value(f"SELECT count(*) FROM pg_stat_activity WHERE application_name = '{v7_db_pool.APP_NAME}'"))
            peak[0] = max(peak[0], count)

    def reader() -> None:
        for _ in range(8):
            seen.append(pooled_with_fallback.run_text("get_ledger", {"customer_id": books[0]}, ACTOR))
    stop = threading.Event()
    watcher = threading.Thread(target=watch, args=(stop,))
    watcher.start()
    threads = [threading.Thread(target=reader) for _ in range(6)]
    [thread.start() for thread in threads]
    [thread.join(60) for thread in threads]
    stop.set()
    watcher.join(10)
    require(len(seen) == 48 and set(seen) == {expected}, f"concurrent reads: {len(seen)} answers")
    require(peak[0] <= 2, f"pool opened {peak[0]} connections, size is 2")
    cases.append(f"6 luồng × 8 lượt cùng lúc: kết quả đúng, pool giữ tối đa {peak[0]}/2 kết nối, phần dư chạy psql")


def scenario(pg: Pg, host: str, cases: list[str]) -> None:
    pg.sql(f"CREATE ROLE {ROLE} LOGIN IN ROLE sokhach_app")
    books = _seed(pg)
    psql = v7_psql.Psql(pg.name, DATABASE, ROLE)
    pool = v7_db_pool.ReadPool(host, DATABASE, ROLE, 2)
    pooled = v7_psql.Psql(pg.name, DATABASE, ROLE)
    pooled._pool = pool
    pooled._run_psql = _no_psql   # pool phải tự trả lời mọi lượt, không lén lùi về psql
    _same_answers(psql, pooled, books, cases)
    _read_only_and_settings(pg, pool, books, cases)
    _timeouts(pg, pool, cases)
    _broken_connection(pg, pool, v7_psql.Psql(pg.name, DATABASE, ROLE), books, cases)
    with_fallback = v7_psql.Psql(pg.name, DATABASE, ROLE)
    with_fallback._pool = pool
    _bounded(pg, with_fallback, books, cases)


def _skip_reason() -> str | None:
    if not sys.platform.startswith("linux"):
        return "socket của container chỉ ra được máy chạy test trên Linux"
    if importlib.util.find_spec("psycopg") is None:
        return "chưa cài psycopg (requirements-dev.txt)"
    return None


def main() -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--report", type=Path, help="ghi báo cáo JSON")
    args = ap.parse_args()
    cases: list[str] = []
    report = {"spec": "specs/doc-pool-01.md", "image": IMAGE, "cases": cases, "result": "fail", "cleanup": "not_started"}
    skip = _skip_reason()
    if skip:
        print(f"SKIP doc pool harness: {skip}")
        return 1 if os.environ.get("WEBDEBIT_REQUIRE_DOC_POOL") == "1" else 0
    started = time.monotonic()
    try:
        # Thư mục socket nằm trong một thư mục tạm của máy test. Entrypoint của image đổi chủ thư mục socket sang uid của
        # postgres, nên máy test không xóa hay chmod được nó (TemporaryDirectory vẫn ném EPERM dù ignore_cleanup_errors, CI
        # 9/12/2026); dọn bằng rmtree bỏ qua lỗi, phần còn lại là file rỗng trên máy CI dùng một lần.
        parent = tempfile.mkdtemp(prefix="v7-doc-pool-")
        try:
            socket_dir = Path(parent) / "socket"
            socket_dir.mkdir()
            os.chmod(socket_dir, 0o777)   # postgres trong container (uid khác) tạo socket ở đây
            with disposable_database(report, socket_dir=socket_dir) as pg:
                scenario(pg, str(socket_dir), cases)
        finally:
            shutil.rmtree(parent, ignore_errors=True)
        report["result"] = "pass"
    except (HarnessError, OSError, ValueError, KeyError, AssertionError, ApiError) as exc:
        report["error"] = f"{type(exc).__name__}: {str(exc)[-3000:]}"
    report["seconds"] = round(time.monotonic() - started, 1)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return int(report["result"] != "pass" or report["cleanup"] != "verified_and_removed")


if __name__ == "__main__":
    sys.exit(main())
