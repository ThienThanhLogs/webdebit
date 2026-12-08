"""DOC-POOL-01: chọn đường (pool hay psql), lùi về psql, pool hỏng, hết giờ, cỡ pool. Không cần DB hay psycopg: kết nối giả.

Harness với PostgreSQL thật ở `tools/test_pg_v7_backend_doc_pool.py` (Linux, CI).
"""
import contextlib
import io
import os
import subprocess
import sys
import threading
import types
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_db_pool  # noqa: E402
import v7_psql  # noqa: E402
from v7_api_tables import ERRORS, ROUTES, SQL  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402

LEDGER = '{"customer_id":1,"version":3}'


class FakeError(Exception):
    def __init__(self, sqlstate=None, primary=None, detail=None):
        super().__init__(primary or sqlstate or "lỗi")
        self.sqlstate = sqlstate
        self.diag = types.SimpleNamespace(message_primary=primary, message_detail=detail)


class FakeCursor:
    def __init__(self, conn):
        self.conn, self.rows = conn, []

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def execute(self, sql, params=None):
        self.conn.log.append((sql, params))
        if self.conn.dead:
            self.conn.broken = True
            raise FakeError()
        if sql.startswith(("BEGIN", "SET LOCAL", "SELECT set_config", "COMMIT", "ROLLBACK")):
            return
        self.rows = self.conn.answer(self.conn, sql)

    def fetchall(self):
        return self.rows


class FakeConn:
    def __init__(self, answer):
        self.answer, self.log = answer, []
        self.closed = self.broken = self.dead = False
        self.cancelled = threading.Event()

    def cursor(self):
        return FakeCursor(self)

    def cancel_safe(self):
        self.cancelled.set()

    def close(self):
        self.closed = True


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def ledger_rows(_conn, _sql):
    return [(" " + LEDGER + "\n",)]


class PoolCase(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.conns = []
        self.answer = ledger_rows
        self.refuse = None
        self.stderr = io.StringIO()
        errors = patch.object(sys, "stderr", self.stderr)
        errors.start()
        self.addCleanup(errors.stop)

    def connect(self, *target):
        self.assertEqual(target, ("/var/run/postgresql", "fake_v7", "v7_app"))
        if self.refuse is not None:
            raise self.refuse
        conn = FakeConn(self.answer)
        self.conns.append(conn)
        return conn

    def pool(self, size=2):
        return v7_db_pool.ReadPool("/var/run/postgresql", "fake_v7", "v7_app", size, connect=self.connect,
                                   error=FakeError, clock=self.clock)

    def query(self, pool, header="BEGIN;\n", timeout=25):
        return pool.query(header, "nguoi-xem", "SELECT sokhach.get_ledger(1);", timeout)


class ReadPoolTests(PoolCase):
    def test_runs_header_actor_statement_commit_and_reuses_the_connection(self):
        pool = self.pool()
        header = v7_psql.begin_sql(read_only=True)
        self.assertEqual(self.query(pool, header), LEDGER)   # bỏ khoảng trắng hai đầu như psql
        self.assertEqual(self.query(pool), LEDGER)
        self.assertEqual(len(self.conns), 1, "lượt thứ hai dùng lại kết nối")
        self.assertEqual([sql for sql, _ in self.conns[0].log[:5]], [
            "BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY;", "SET LOCAL statement_timeout = '60s';",
            v7_db_pool._ACTOR_SQL, "SELECT sokhach.get_ledger(1);", "COMMIT"])
        self.assertEqual(self.conns[0].log[2][1], ("nguoi-xem",))
        self.assertEqual(self.conns[0].log[3][1], None, "câu SQL không có tham số: dấu % giữ nguyên")
        self.assertEqual(pool.idle_count(), 1)

    def test_null_is_empty_text_and_bad_shape_is_an_error(self):
        pool = self.pool()
        self.answer = lambda _c, _s: [(None,)]
        self.assertEqual(self.query(pool), "")
        for rows in ([], [("a",), ("b",)], [("a", "b")], [(1,)]):
            self.answer = lambda _c, _s, rows=rows: rows
            with self.subTest(rows=rows), self.assertRaises(v7_db_pool.DbError) as caught:
                self.query(self.pool())
            self.assertEqual(caught.exception.sqlstate, "SHAPE")

    def test_full_pool_declines_without_connecting(self):
        pool = self.pool(size=1)
        self.assertTrue(pool._slots.acquire(blocking=False))
        with self.assertRaises(v7_db_pool.Unavailable):
            self.query(pool)
        self.assertEqual(self.conns, [])
        pool._slots.release()
        self.assertEqual(self.query(pool), LEDGER)

    def test_connect_failure_rests_then_retries_and_logs_once(self):
        pool = self.pool()
        self.refuse = OSError("socket gone")
        with self.assertRaises(v7_db_pool.Unavailable):
            self.query(pool)
        with self.assertRaises(v7_db_pool.Unavailable):
            self.query(pool)   # đang nghỉ: không thử nối lại
        self.assertEqual(self.stderr.getvalue().count("không nối được"), 1)
        self.clock.now += v7_db_pool.DOWN_SECONDS + 1
        self.refuse = None
        self.assertEqual(self.query(pool), LEDGER)
        self.assertIn("nối lại được", self.stderr.getvalue())
        self.assertTrue(pool._slots.acquire(blocking=False) and pool._slots.acquire(blocking=False), "chỗ được trả lại")

    def test_broken_connection_is_dropped_with_idle_ones_and_next_call_reconnects(self):
        pool = self.pool()
        first = threading.Barrier(2)

        def hold(_conn, _sql):   # hai lượt chạy cùng lúc để pool có hai kết nối
            first.wait(5)
            return ledger_rows(_conn, _sql)
        self.answer = hold
        threads = [threading.Thread(target=self.query, args=(pool,)) for _ in range(2)]
        [thread.start() for thread in threads]
        [thread.join(5) for thread in threads]
        self.assertEqual(pool.idle_count(), 2)
        self.answer = ledger_rows
        for conn in self.conns:
            conn.dead = True   # máy chủ khởi động lại
        with self.assertRaises(v7_db_pool.Unavailable):
            self.query(pool)
        self.assertTrue(all(conn.closed for conn in self.conns))
        self.assertEqual(pool.idle_count(), 0)
        self.assertEqual(self.query(pool), LEDGER)
        self.assertEqual(len(self.conns), 3)

    def test_business_error_keeps_connection_other_errors_replace_it(self):
        pool = self.pool()

        def fail(_conn, _sql):
            raise self.next_error
        self.answer = fail
        self.next_error = FakeError("P0001", "STALE_VERSION")
        with self.assertRaises(v7_db_pool.DbError) as caught:
            self.query(pool)
        self.assertEqual((caught.exception.sqlstate, caught.exception.primary), ("P0001", "STALE_VERSION"))
        self.assertIn(("ROLLBACK", None), self.conns[0].log)
        self.assertEqual(pool.idle_count(), 1)
        self.next_error = FakeError("0A000", "cached plan must not change result type")
        with self.assertRaises(v7_db_pool.DbError):
            self.query(pool)
        self.assertTrue(self.conns[0].closed)
        self.assertEqual(pool.idle_count(), 0)

    def test_timeout_cancels_the_query_and_discards_the_connection(self):
        pool = self.pool()

        def slow(conn, _sql):
            self.assertTrue(conn.cancelled.wait(5), "hạn giờ phải hủy câu đang chạy")
            raise FakeError("57014", "canceling statement due to user request")
        self.answer = slow
        with self.assertRaises(v7_db_pool.DbError) as caught:
            self.query(pool, timeout=0.05)
        self.assertEqual(caught.exception.sqlstate, "57014")
        self.assertTrue(self.conns[0].closed)
        self.assertEqual(pool.idle_count(), 0)

    def test_idle_and_old_connections_are_replaced(self):
        pool = self.pool()
        self.query(pool)
        self.clock.now += v7_db_pool.IDLE_SECONDS + 1
        self.query(pool)
        self.assertTrue(self.conns[0].closed)
        for _ in range(int(v7_db_pool.LIFETIME_SECONDS // 200) + 1):
            self.clock.now += 200
            self.query(pool)
        self.assertTrue(self.conns[1].closed, "kết nối sống quá 30 phút bị thay dù vẫn được dùng")
        self.assertEqual(pool.idle_count(), 1)

    def test_size_is_bounded(self):
        for size in (0, 5):
            with self.subTest(size=size), self.assertRaises(ValueError):
                self.pool(size=size)


class BudgetTests(unittest.TestCase):
    def setUp(self):
        errors = patch.object(sys, "stderr", io.StringIO())
        self.stderr = errors.start()
        self.addCleanup(errors.stop)
        self.patcher = patch.object(v7_db_pool, "_driver", return_value=object())
        self.driver = self.patcher.start()
        self.addCleanup(self.patcher.stop)

    def test_off_by_default_so_timers_and_tools_stay_on_psql(self):
        self.assertEqual(v7_db_pool.budget({}), (12, 0))
        self.driver.assert_not_called()

    def test_pool_takes_its_connections_out_of_the_same_ceiling(self):
        self.assertEqual(v7_db_pool.budget({"WEBDEBIT_DB_POOL_SIZE": "4"}), (8, 4))
        self.assertEqual(v7_db_pool.budget({"WEBDEBIT_DB_POOL_SIZE": "4", "WEBDEBIT_DB_CONNECTIONS": "3"}), (1, 2))
        self.assertEqual(v7_db_pool.budget({"WEBDEBIT_DB_POOL_SIZE": "1", "WEBDEBIT_DB_CONNECTIONS": "1"}), (1, 0))
        self.assertEqual(v7_db_pool.budget({"WEBDEBIT_DB_CONNECTIONS": "4"}), (4, 0))

    def test_bad_values_turn_the_pool_off_or_keep_twelve(self):
        for env in ({"WEBDEBIT_DB_POOL_SIZE": "5"}, {"WEBDEBIT_DB_POOL_SIZE": "-1"}, {"WEBDEBIT_DB_POOL_SIZE": "bốn"}):
            with self.subTest(env=env):
                self.assertEqual(v7_db_pool.budget(env), (12, 0))
        self.assertEqual(v7_db_pool.budget({"WEBDEBIT_DB_CONNECTIONS": "0", "WEBDEBIT_DB_POOL_SIZE": "2"}), (10, 2))

    def test_missing_psycopg_gives_every_connection_back_to_psql(self):
        self.patcher.stop()
        with patch.object(v7_db_pool.importlib, "import_module", side_effect=ImportError("no pq wrapper available")):
            self.assertEqual(v7_db_pool.budget({"WEBDEBIT_DB_POOL_SIZE": "4"}), (12, 0))
        self.assertIn("không import được psycopg", self.stderr.getvalue())
        self.patcher.start()

    def test_connect_is_read_only_without_prepared_statements_and_keeps_json_text(self):
        made, registered = {}, []
        conn = types.SimpleNamespace(adapters=types.SimpleNamespace(register_loader=lambda *a: registered.append(a)))
        loader = object()
        modules = {"psycopg": types.SimpleNamespace(connect=lambda **kw: made.update(kw) or conn),
                   "psycopg.types.string": types.SimpleNamespace(TextLoader=loader)}
        with patch.object(v7_db_pool.importlib, "import_module", side_effect=modules.__getitem__):
            self.assertIs(v7_db_pool._psycopg_connect("/run/pg", "db", "role"), conn)
        self.assertEqual((made["host"], made["dbname"], made["user"]), ("/run/pg", "db", "role"))
        self.assertIs(made["autocommit"], True)
        self.assertIsNone(made["prepare_threshold"])
        self.assertIn("-c default_transaction_read_only=on", made["options"])
        self.assertIn("-c statement_timeout=15000 -c lock_timeout=12000", made["options"])
        self.assertEqual(registered, [("json", loader), ("jsonb", loader)])


class RouteTests(unittest.TestCase):
    """Hàm nào đi đường nào: chỉ POOL_READS đi pool; lệnh ghi không bao giờ đi pool."""

    class Runner(v7_psql._PsqlRunner):
        def _argv(self):
            return ["fake-db-client"]

    class Pool:
        def __init__(self, outcome=LEDGER):
            self.calls, self.outcome = [], outcome

        def query(self, header, actor, statement, timeout):
            self.calls.append((header, actor, statement, timeout))
            if isinstance(self.outcome, Exception):
                raise self.outcome
            return self.outcome

    def setUp(self):
        errors = patch.object(sys, "stderr", io.StringIO())
        self.stderr = errors.start()
        self.addCleanup(errors.stop)
        command = patch.object(v7_psql.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, '{"psql":true}', ""))
        self.command = command.start()
        self.addCleanup(command.stop)

    def runner(self, pool):
        runner = self.Runner()
        runner._pool = pool
        return runner

    def test_pool_list_is_light_reads_only(self):
        self.assertLessEqual(v7_db_pool.POOL_READS, set(SQL), "mọi hàm trong danh sách có câu SQL")
        writes = {function for function, _ in ROUTES.values()}
        self.assertEqual(v7_db_pool.POOL_READS & writes, set(), "hàm của route POST (lệnh ghi) không được đi pool")
        self.assertEqual(v7_db_pool.POOL_READS & (v7_psql.SNAPSHOT_READS - {"list_customers", "get_fee_types"}), set(),
                         "Tổng quan nặng và xuất sổ ở lại psql")
        self.assertTrue(all(name.startswith(("get_", "list_")) for name in v7_db_pool.POOL_READS))
        self.assertNotIn("get_receivables_matrix", v7_db_pool.POOL_READS)
        self.assertNotIn("get_month_customers", v7_db_pool.POOL_READS)

    def test_every_function_goes_where_the_list_says(self):
        for function in sorted(SQL):
            pool = self.Pool()
            self.command.reset_mock()
            with self.subTest(function=function):
                with contextlib.suppress(ApiError):
                    self.runner(pool).run_text(function, {"data_base64": "AAAA"}, "a", consistent=True)
                if function in v7_db_pool.POOL_READS:
                    self.assertEqual(len(pool.calls), 1)
                    self.command.assert_not_called()
                else:
                    self.assertEqual(pool.calls, [], "hàm ngoài danh sách (mọi lệnh ghi) không chạm pool")
                    self.command.assert_called_once()

    def test_pool_gets_the_same_sql_and_header_as_psql(self):
        payload = {"customer_id": 7, "q": "50% 'x' $$"}
        for flags in ({}, {"consistent": True}, {"read_only": True}):
            pool = self.Pool()
            with self.subTest(**flags), patch.object(v7_psql.secrets, "token_hex", return_value="a" * 16):
                self.assertEqual(self.runner(pool).run_text("get_ledger", payload, "nguoi-xem", **flags), LEDGER)
                header, actor, statement, timeout = pool.calls[0]
                self.assertEqual(header, v7_psql.begin_sql(**flags))
                self.assertEqual(statement, v7_psql.with_payload(SQL["get_ledger"], payload))
                self.assertEqual(actor, "nguoi-xem")
                self.assertEqual(timeout, 90 if flags.get("read_only") else 25)
        self.command.assert_not_called()

    def test_unavailable_pool_falls_back_to_psql(self):
        for reason in ("busy", "down", "connect", "broken"):
            pool = self.Pool(v7_db_pool.Unavailable(reason))
            self.command.reset_mock()
            with self.subTest(reason=reason):
                self.assertEqual(self.runner(pool).run("list_customers", {}, "a"), {"psql": True})
                self.assertEqual(len(pool.calls), 1)
                self.command.assert_called_once()

    def test_business_errors_map_like_psql_and_the_rest_is_unavailable(self):
        code = next(iter(ERRORS))
        pool = self.Pool(v7_db_pool.DbError("P0001", code))
        with self.assertRaises(ApiError) as from_pool:
            self.runner(pool).run("get_ledger", {"customer_id": 1}, "a")
        self.command.return_value = subprocess.CompletedProcess([], 3, "", f"psql:<stdin>:3: ERROR:  P0001: {code}\n")
        with self.assertRaises(ApiError) as from_psql:
            self.runner(None).run("get_ledger", {"customer_id": 1}, "a")
        self.assertEqual((from_pool.exception.status, from_pool.exception.code),
                         (from_psql.exception.status, from_psql.exception.code))
        for error, logged in ((v7_db_pool.DbError("57014", "canceling statement due to statement timeout"), "57014"),
                              (v7_db_pool.DbError("P0001", "SOMETHING_NEW"), "P0001 SOMETHING_NEW"),
                              (v7_db_pool.DbError("SHAPE", "unexpected result shape"), "SHAPE")):
            self.stderr.truncate(0)
            self.stderr.seek(0)
            with self.subTest(logged=logged), self.assertRaises(ApiError) as caught:
                self.runner(self.Pool(error)).run("get_ledger", {"customer_id": 1}, "a")
            self.assertEqual((caught.exception.status, caught.exception.code), (503, "DB_UNAVAILABLE"))
            self.assertEqual(self.stderr.getvalue(), f"V7 API: pool lỗi get_ledger: SQLSTATE {logged}\n")

    def test_snapshot_never_uses_the_pool(self):
        pool = self.Pool()
        runner = self.runner(pool)
        with patch.object(v7_psql.subprocess, "Popen", side_effect=OSError("no psql")), self.assertRaises(ApiError):
            list(runner.run_snapshot([("list_customers", {})], "a"))
        self.assertEqual(pool.calls, [])


class DirectPoolTests(unittest.TestCase):
    def setUp(self):
        command = patch.object(v7_psql.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, "t|t", ""))
        command.start()
        self.addCleanup(command.stop)
        # Máy Windows của GitHub đặt sẵn PGPASSWORD/PGUSER cho PostgreSQL cài kèm; PsqlDirect từ chối PGPASSWORD (như test_v7_direct).
        env = patch.dict(os.environ, {}, clear=True)
        env.start()
        self.addCleanup(env.stop)

    def test_direct_gets_a_lazy_pool_only_when_the_process_asks(self):
        with patch.object(v7_psql, "POOL_SIZE", 0):
            self.assertIsNone(v7_psql.PsqlDirect("/var/run/postgresql", "fake_v7", "v7_app", psql_command=["psql"])._pool)
        with patch.object(v7_psql, "POOL_SIZE", 3), patch.object(v7_db_pool.importlib, "import_module",
                                                                  return_value=types.SimpleNamespace(Error=FakeError)):
            direct = v7_psql.PsqlDirect("/var/run/postgresql", "fake_v7", "v7_app", psql_command=["psql"])
        pool = direct._pool
        self.assertIsNotNone(pool)
        assert pool is not None
        self.assertEqual((pool.target, pool.size, pool.idle_count()), (("/var/run/postgresql", "fake_v7", "v7_app"), 3, 0))


if __name__ == "__main__":
    unittest.main()
