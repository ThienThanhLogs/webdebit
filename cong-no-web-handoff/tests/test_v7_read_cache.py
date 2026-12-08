"""HIEU-NANG-01: bộ nhớ đọc theo dấu dữ liệu (web/v7_read_cache.py) và chỗ nối ở GET của API."""
import json
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web"))
import v7_api_handle
import v7_api_sheet
import v7_api_state
import v7_ledger_api as api
import v7_read_cache
from v7_api_validate import ApiError

STAMP_A, STAMP_B = "a" * 32, "b" * 32


class Runner:
    """Runner giả: đếm lần gọi; dấu đổi được giữa các lượt."""

    def __init__(self, stamp=STAMP_A, day="2026-11-13"):
        self.stamp, self.day, self.calls, self.version = stamp, day, [], 1
        self.books = {}   # HIEU-NANG-03: dấu riêng của sổ; sổ không có ở đây theo dấu chung (lệnh ghi đổi dấu chung = đổi mọi sổ)

    def run(self, function, payload, actor):
        self.calls.append(function)
        if function in ("get_read_stamp", "get_ledger_stamp"):
            stamp = self.stamp if function == "get_read_stamp" else self.books.get(payload["customer_id"], self.stamp)
            if isinstance(stamp, Exception):
                raise stamp
            return {"as_of": self.day, "stamp": stamp} if isinstance(stamp, str) else stamp
        if function == "get_ledger":
            if payload["customer_id"] == 404:
                raise ApiError(404, "CUSTOMER_NOT_FOUND", "x")
            return {"customer_id": payload["customer_id"], "version": self.version, "events": [{"id": 1}]}
        return {"function": function}

    def reads(self, function):
        return self.calls.count(function)


class ReadCacheTests(unittest.TestCase):
    def setUp(self):
        # Nhịp dùng chung dấu được thử ở ApiWiringTests. Ở đây mỗi lần đọc lấy dấu mới, như trước nhịp đó.
        self.cache = v7_read_cache.ReadCache(stamp_reuse_s=0)

    def read(self, runner, customer=7):
        return self.cache.run(runner, "get_ledger", {"customer_id": customer}, "fake")

    def test_same_stamp_reads_the_database_once(self):
        runner = Runner()
        first, second = self.read(runner), self.read(runner)
        self.assertEqual(first, second)
        # Lượt trượt lấy dấu sổ hai lần (trước và sau khi đọc), lượt trúng một lần; không cần dấu chung.
        self.assertEqual((runner.reads("get_ledger"), runner.reads("get_ledger_stamp"), runner.reads("get_read_stamp")),
                         (1, 3, 0))
        self.assertEqual((self.cache.hits, self.cache.misses), (1, 1))

    def test_new_stamp_reads_again_and_replaces_only_that_entry(self):
        runner = Runner()
        self.read(runner, 7)
        self.read(runner, 8)
        runner.stamp, runner.version = STAMP_B, 2
        self.assertEqual(self.read(runner, 7)["version"], 2)
        self.assertEqual(runner.reads("get_ledger"), 3)
        # HIEU-NANG-03: không xóa hàng loạt; bản của sổ 8 còn đó với dấu cũ, lượt đọc kế so dấu rồi thay.
        self.assertEqual({json.loads(slot[1])["customer_id"]: stamp for slot, (stamp, _) in self.cache.entries.items()},
                         {8: f"2026-11-13:8:{STAMP_A}", 7: f"2026-11-13:7:{STAMP_B}"})

    def test_write_to_another_book_keeps_this_book(self):
        runner = Runner()
        runner.books = {7: STAMP_A, 8: STAMP_A}
        self.read(runner, 7)
        self.read(runner, 8)
        runner.stamp, runner.books[8] = STAMP_B, STAMP_B   # ghi vào sổ 8: dấu chung và dấu sổ 8 đổi, sổ 7 giữ
        self.read(runner, 7)
        self.read(runner, 8)
        self.assertEqual(runner.reads("get_ledger"), 3)
        self.assertEqual((self.cache.hits, self.cache.misses), (1, 3))

    def test_dashboard_still_follows_the_shared_stamp(self):
        runner = Runner()
        runner.books = {7: STAMP_A}
        for _ in range(2):
            self.read(runner, 7)
            self.cache.run(runner, "get_dashboard_debt", {}, "fake")
        runner.stamp = STAMP_B   # ghi ở sổ khác
        self.read(runner, 7)
        self.cache.run(runner, "get_dashboard_debt", {}, "fake")
        self.assertEqual((runner.reads("get_ledger"), runner.reads("get_dashboard_debt")), (1, 2))

    def test_missing_book_stamp_uses_the_shared_stamp_and_retries_later(self):
        runner = Runner()
        runner.books = {7: KeyError("get_ledger_stamp")}   # DB chưa chạy migration: release mới vẫn giữ được sổ
        with patch("sys.stderr") as err:
            self.read(runner)
            self.read(runner)
            self.assertEqual((runner.reads("get_ledger"), runner.reads("get_ledger_stamp")), (1, 1))
            self.cache._book_off_until = 0.0   # hết thời gian chờ: thử lại dấu sổ
            runner.books = {}
            self.read(runner)
        self.assertEqual(runner.reads("get_ledger_stamp"), 3)   # thử lại, trước và sau khi đọc
        self.assertEqual(runner.reads("get_ledger"), 2)         # dấu sổ khác dạng với dấu chung: đọc lại một lần
        lines = "".join(call.args[0] for call in err.write.call_args_list).splitlines()
        self.assertEqual(len(lines), 2)
        self.assertIn("KeyError", lines[0])

    def test_write_during_the_read_is_not_kept_under_the_old_stamp(self):
        class Racing(Runner):
            def run(self, function, payload, actor):
                result = super().run(function, payload, actor)
                if function == "get_ledger":
                    self.stamp = STAMP_B   # lệnh ghi commit trong lúc đọc
                return result
        runner = Racing()
        self.assertEqual(self.read(runner)["version"], 1)
        self.assertEqual(len(self.cache.entries), 0)
        runner.run = Runner.run.__get__(runner)   # hết ghi: lượt sau giữ dưới dấu mới
        self.read(runner)
        self.read(runner)
        self.assertEqual(runner.reads("get_ledger"), 2)

    def test_broken_stamp_is_logged_once_per_change(self):
        runner = Runner(ApiError(503, "DB_UNAVAILABLE", "x"))
        with patch("sys.stderr") as err:
            for _ in range(3):
                self.cache.run(runner, "get_dashboard", {}, "fake")
            runner.stamp = STAMP_A
            self.cache.run(runner, "get_dashboard", {}, "fake")
        lines = "".join(call.args[0] for call in err.write.call_args_list).splitlines()
        self.assertEqual(len(lines), 2)
        self.assertIn("DB_UNAVAILABLE", lines[0])

    def test_new_vn_day_reads_again(self):
        runner = Runner()
        self.read(runner)
        runner.day = "2026-11-14"
        self.read(runner)
        self.assertEqual(runner.reads("get_ledger"), 2)

    def test_other_functions_go_straight_without_stamp(self):
        runner = Runner()
        for _ in range(2):
            self.cache.run(runner, "list_customers", {}, "fake")
        self.assertEqual(runner.calls, ["list_customers", "list_customers"])

    def test_broken_or_missing_stamp_reads_straight(self):
        for stamp in (ApiError(503, "DB_UNAVAILABLE", "x"), KeyError("get_read_stamp"), {"as_of": "2026-11-13"},
                      {"as_of": "13/11/2026", "stamp": STAMP_A}, {"as_of": "2026-11-13", "stamp": "x' OR 1"}, ["a"]):
            with self.subTest(stamp=stamp):
                cache, runner = v7_read_cache.ReadCache(), Runner(stamp)
                cache.run(runner, "get_dashboard", {}, "fake")
                cache.run(runner, "get_dashboard", {}, "fake")
                self.assertEqual(runner.reads("get_dashboard"), 2)
                self.assertEqual(len(cache.entries), 0)

    def test_errors_are_not_kept(self):
        runner = Runner()
        for _ in range(2):
            with self.assertRaises(ApiError):
                self.read(runner, 404)
        self.assertEqual(runner.reads("get_ledger"), 2)
        self.assertEqual(len(self.cache.entries), 0)

    def test_broken_json_text_is_db_unavailable_and_not_kept(self):
        class TextRunner(Runner):
            def run_text(self, function, payload, actor):
                self.calls.append(function)
                return "{broken"
        runner = TextRunner()
        with self.assertRaises(ApiError) as caught:
            self.read(runner)
        self.assertEqual(caught.exception.code, "DB_UNAVAILABLE")
        self.assertEqual(len(self.cache.entries), 0)

    def test_run_text_is_kept_as_is(self):
        class TextRunner(Runner):
            def run_text(self, function, payload, actor):
                self.calls.append(function)
                return '{"customer_id": 7, "total": "12345678901234567890"}'
        runner = TextRunner()
        self.assertEqual(self.read(runner)["total"], "12345678901234567890")
        self.assertEqual(self.read(runner)["total"], "12345678901234567890")
        self.assertEqual(runner.reads("get_ledger"), 1)

    def test_returned_dict_can_be_changed_without_touching_the_kept_copy(self):
        runner = Runner()
        first = self.read(runner)
        first.pop("events")
        first["customer_id"] = 0
        self.assertEqual(self.read(runner), {"customer_id": 7, "version": 1, "events": [{"id": 1}]})

    def test_same_key_at_once_runs_the_read_once(self):
        results, errors, runner = self.three_at_once(fail=False)
        self.assertEqual((runner.reads("get_ledger"), results, errors), (1, [{"customer_id": 7}] * 3, []))

    def test_same_key_at_once_shares_the_error(self):
        results, errors, runner = self.three_at_once(fail=True)
        self.assertEqual((runner.reads("get_ledger"), results, errors), (1, [], ["DB_UNAVAILABLE"] * 3))

    def three_at_once(self, fail):
        cache, started, release, results, errors = v7_read_cache.ReadCache(stamp_reuse_s=0), threading.Event(), threading.Event(), [], []

        class Slow(Runner):
            def run(self, function, payload, actor):
                if function != "get_ledger":
                    return super().run(function, payload, actor)
                self.calls.append(function)
                started.set()
                release.wait(5)
                if fail:
                    raise ApiError(503, "DB_UNAVAILABLE", "x")
                return {"customer_id": 7}
        runner = Slow()

        def read():
            try:
                results.append(cache.run(runner, "get_ledger", {"customer_id": 7}, "fake"))
            except ApiError as exc:
                errors.append(exc.code)
        threads = [threading.Thread(target=read) for _ in range(3)]
        threads[0].start()
        self.assertTrue(started.wait(5))
        for thread in threads[1:]:
            thread.start()
        while runner.reads("get_ledger_stamp") < 3:
            threading.Event().wait(0.01)
        threading.Event().wait(0.1)   # hai lượt sau đã lấy dấu, tới chỗ chờ lượt đầu
        release.set()
        for thread in threads:
            thread.join(5)
        self.assertEqual(cache.flights, {})
        return results, errors, runner

    def test_byte_limit_drops_oldest(self):
        cache, runner = v7_read_cache.ReadCache(max_bytes=120), Runner()
        size = len(json.dumps(runner.run("get_ledger", {"customer_id": 1}, "x"), separators=(",", ":")))
        for customer in (1, 2, 3):
            cache.run(runner, "get_ledger", {"customer_id": customer}, "fake")
        self.assertLessEqual(cache.size, 120)
        self.assertEqual(len(cache.entries), 120 // size)
        self.assertNotIn(1, [json.loads(slot[1])["customer_id"] for slot in cache.entries])


class ConsistentRunner(Runner):
    """Runner giả nhận cờ `consistent` như adapter psql thật; ghi lại cờ của từng lượt gọi hàm đọc."""

    def __init__(self, *args, text=True, **kwargs):
        super().__init__(*args, **kwargs)
        self.flags = []
        if not text:
            self.run_text = None

    def run(self, function, payload, actor, *, consistent=False):
        if function not in ("get_read_stamp", "get_ledger_stamp"):
            self.flags.append((function, consistent))
        return super().run(function, payload, actor)

    def run_text(self, function, payload, actor, *, consistent=False):
        self.flags.append((function, consistent))
        return json.dumps(super().run(function, payload, actor))


class ConsistentReadTests(unittest.TestCase):
    """Audit 19/11/2026 (A01): hàm đọc nặng ở GET chạy trong một ảnh dữ liệu, kể cả khi dấu hỏng và đọc thẳng."""

    def test_cached_reads_ask_for_one_snapshot(self):
        cache = v7_read_cache.ReadCache()
        for text in (True, False):
            with self.subTest(run_text=text):
                runner = ConsistentRunner(text=text)
                cache.run(runner, "get_ledger", {"customer_id": 7 if text else 8}, "fake")
                cache.run(runner, "list_customers", {}, "fake")
                self.assertEqual(runner.flags, [("get_ledger", True), ("list_customers", True)])

    def test_every_uncached_get_reader_asks_for_one_snapshot(self):
        # Audit SQL 23/11/2026 (F3): đọc nhiều câu ngoài bộ nhớ cũng không được trộn hai trạng thái.
        for function, payload in (("get_receivables_detail", {"customer_id": 7, "month": "2026-11-01"}),
                                  ("get_price_status", {"customer_id": 7}), ("get_price_table", {"customer_id": 7})):
            with self.subTest(function=function):
                runner = ConsistentRunner()
                v7_read_cache.CachedReads(runner, v7_read_cache.ReadCache()).run(function, payload, "fake")
                self.assertEqual(runner.flags, [(function, True)])

    def test_broken_stamp_reads_directly_still_consistent(self):
        runner = ConsistentRunner(stamp=RuntimeError("no stamp"))
        v7_read_cache.ReadCache().run(runner, "get_dashboard", {}, "fake")
        self.assertEqual(runner.flags, [("get_dashboard", True)])

    def test_runner_without_flag_still_works(self):
        self.assertEqual(v7_read_cache.ReadCache().run(Runner(), "get_ledger", {"customer_id": 7}, "fake")["version"], 1)


class ApiWiringTests(unittest.TestCase):
    """GET Tổng quan và sổ qua bộ nhớ; POST đi thẳng; kết quả GET giống khi không có bộ nhớ."""

    def setUp(self):
        self.reads = patch.object(v7_api_state, "READS", v7_read_cache.ReadCache())
        self.reads.start()
        self.addCleanup(self.reads.stop)
        v7_api_sheet.PROJECTIONS.clear()
        self.addCleanup(v7_api_sheet.PROJECTIONS.clear)

    def get(self, runner, target):
        return api.handle("GET", target, {"Host": "127.0.0.1:8780"}, b"", runner, port=8780, host="127.0.0.1", actor="fake")

    def test_dashboard_get_goes_through_the_cache(self):
        runner = Runner()
        for path in ("/api/v7/dashboard", "/api/v7/dashboard/debt"):
            for _ in range(3):
                self.get(runner, path)
        self.assertEqual((runner.reads("get_dashboard"), runner.reads("get_dashboard_debt")), (1, 1))

    def test_ledger_get_matches_uncached_and_projections_still_run(self):
        runner = Runner()
        with patch.object(v7_api_sheet, "ledger_projections", side_effect=lambda r, ledger, actor: {**ledger, "sheet_sync": {}}) as project:
            cached = [self.get(runner, "/api/v7/ledger?customer=7") for _ in range(2)]
            with patch.object(v7_api_state, "READS", v7_read_cache.ReadCache(max_bytes=0)):
                plain = self.get(Runner(), "/api/v7/ledger?customer=7")
        self.assertEqual(cached, [plain, plain])
        self.assertNotIn("events", cached[0][1])
        self.assertEqual(project.call_count, 3)
        self.assertEqual(runner.reads("get_ledger"), 1)
        # Phép chiếu nhận đủ events dù bản trước đã bị cắt events cho trình duyệt.
        self.assertEqual(project.call_args_list[1].args[1]["events"], [{"id": 1}])

    def test_same_sheet_files_reuse_the_projection(self):
        runner = Runner()
        parts = {name: {"n": 1} for name, _, _ in v7_api_sheet.PROJECTION_PARTS}

        def project(_runner, ledger, _actor):
            return {**ledger, **parts}

        with patch.object(v7_api_sheet, "ledger_projections", side_effect=project) as seen, \
                patch.object(v7_api_sheet, "projection_sources", return_value=(("snap", 1),)):
            first = self.get(runner, "/api/v7/ledger?customer=7")
            second = self.get(runner, "/api/v7/ledger?customer=7")
            self.assertEqual(seen.call_count, 1)
            self.assertEqual(first, second)
            self.assertEqual(first[1]["sheet_sync"], {"n": 1})
            self.assertNotIn("events", first[1])
            self.assertEqual(seen.call_args.args[1]["events"], [{"id": 1}])
        with patch.object(v7_api_sheet, "ledger_projections", side_effect=project) as again, \
                patch.object(v7_api_sheet, "projection_sources", return_value=(("snap", 2),)):
            self.get(runner, "/api/v7/ledger?customer=7")
            self.assertEqual(again.call_count, 1)

    def test_a_write_between_the_ledger_read_and_the_projection_is_not_kept(self):
        class Writing(Runner):
            """Máy khác ghi xong ngay sau khi lượt GET này đọc xong sổ, trước khi chiếu."""

            def run(self, function, payload, actor):
                body = super().run(function, payload, actor)
                if function == "get_ledger" and self.version == 1:
                    self.stamp, self.version = STAMP_B, 2
                return body

        def project(_runner, ledger, _actor):
            return {**ledger, **{name: {"from": ledger["version"]} for name, _, _ in v7_api_sheet.PROJECTION_PARTS}}

        runner = Writing()
        # Nhịp dùng chung dấu để 0: lượt sau thấy ngay dấu mới, như khi hai lượt cách nhau quá một nhịp.
        with patch.object(v7_api_state, "READS", v7_read_cache.ReadCache(stamp_reuse_s=0)), \
                patch.object(v7_api_sheet, "ledger_projections", side_effect=project), \
                patch.object(v7_api_sheet, "projection_sources", return_value=(("snap", 1),)):
            bodies = [self.get(runner, "/api/v7/ledger?customer=7")[1] for _ in range(3)]
        self.assertEqual([(body["version"], body["sheet_prices"]["from"]) for body in bodies], [(1, 1), (2, 2), (2, 2)])

    def test_a_newer_ledger_never_gets_the_projection_of_an_older_one(self):
        runner = Runner()

        def project(_runner, ledger, _actor):
            return {**ledger, **{name: {"from": ledger["version"]} for name, _, _ in v7_api_sheet.PROJECTION_PARTS}}

        stamp = f"{runner.day}:{runner.stamp}"
        with patch.object(v7_api_sheet, "ledger_projections", side_effect=project), \
                patch.object(v7_api_sheet, "projection_sources", return_value=(("snap", 1),)):
            reads = v7_read_cache.ReadCache()
            first = v7_api_sheet.attach_projections(runner, {"customer_id": 7, "version": 1}, "fake", reads, stamp)
            # Dấu lấy trước lệnh ghi, sổ đọc sau lệnh ghi: phiên bản sổ mới hơn thì phải chiếu lại.
            second = v7_api_sheet.attach_projections(runner, {"customer_id": 7, "version": 2}, "fake", reads, stamp)
        self.assertEqual((first["sheet_prices"]["from"], second["sheet_prices"]["from"]), (1, 2))

    def test_projection_reads_other_books_through_the_cache(self):
        # HIEU-NANG-03: phép chiếu kiểm container ở sổ khác; sổ đó đọc qua bộ nhớ theo sổ, không chạy lại get_ledger mỗi lần.
        runner = Runner()

        def project(shared, ledger, actor):
            other = shared.run("get_ledger", {"customer_id": 8}, actor)
            return {**ledger, **{name: {"other": other["customer_id"]} for name, _, _ in v7_api_sheet.PROJECTION_PARTS}}

        for source in (1, 2):   # nguồn đổi: chiếu lại, sổ 8 vẫn trúng bộ nhớ
            with patch.object(v7_api_sheet, "ledger_projections", side_effect=project), \
                    patch.object(v7_api_sheet, "projection_sources", return_value=(("snap", source),)):
                body = self.get(runner, "/api/v7/ledger?customer=7")[1]
        self.assertEqual(body["sheet_sync"], {"other": 8})
        self.assertEqual(runner.reads("get_ledger"), 2)   # sổ 7 một lần, sổ 8 một lần

    def test_projection_is_redone_when_the_insurance_index_becomes_complete(self):
        runner = Runner()
        parts = {name: {"n": 1} for name, _, _ in v7_api_sheet.PROJECTION_PARTS}
        with patch.object(v7_api_sheet, "ledger_projections", side_effect=lambda r, ledger, actor: {**ledger, **parts}) as project, \
                patch.object(v7_api_sheet, "INSURANCE_INDEX", v7_api_sheet.ContainerIndex()):
            self.get(runner, "/api/v7/ledger?customer=7")
            self.get(runner, "/api/v7/ledger?customer=7")
            self.assertEqual(project.call_count, 1)
            v7_api_sheet.INSURANCE_INDEX.complete = True   # hộp việc vừa đọc đủ mọi sổ: khớp theo container tính được
            self.get(runner, "/api/v7/ledger?customer=7")
            self.assertEqual(project.call_count, 2)

    def test_a_write_drops_the_reused_stamp(self):
        runner = Runner()
        self.get(runner, "/api/v7/dashboard")
        self.get(runner, "/api/v7/dashboard")
        before = runner.reads("get_read_stamp")
        self.get(runner, "/api/v7/dashboard")
        self.assertEqual(runner.reads("get_read_stamp"), before)
        v7_api_state.READS.forget_stamp()
        self.get(runner, "/api/v7/dashboard")
        self.assertEqual(runner.reads("get_read_stamp"), before + 1)

    def test_post_does_not_use_the_cache(self):
        runner = Runner()
        with patch.object(v7_api_state.READS, "run") as cached, patch.object(v7_api_handle, "validate", return_value=("adjust_month", {})), \
                patch.object(v7_api_handle, "touch_inbox"):
            api.handle("POST", "/api/v7/months/adjust", {"Host": "127.0.0.1:8780", "Origin": "http://127.0.0.1:8780",
                                                         "Content-Type": "application/json"}, b"{}", runner,
                       port=8780, host="127.0.0.1", actor="fake")
        cached.assert_not_called()
        self.assertEqual(runner.calls, ["adjust_month"])


if __name__ == "__main__":
    unittest.main()
