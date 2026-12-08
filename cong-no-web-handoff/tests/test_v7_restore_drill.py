"""Diễn tập phục hồi trên PC (PHUC-HOI-THU-01), age/Docker/git/ssh giả, MANIFEST và gói cấu hình thật của v7_backup.

Kiểm: chọn bản mới nhất giữa bản ngày và bản giờ; Docker tắt là BỎ QUA và không giải mã; SHA-256 sai dừng trước khi giải mã;
chỉ nhận đúng hai file trong bản; role, DB theo gói cấu hình; checker lấy từ commit có bảng băm khớp; luôn dọn container và bản
rõ; báo cáo và log không có id khách hay số tiền; lịch hằng ngày chỉ chạy thật khi tới hạn. Không cần Docker hay khóa thật."""

import contextlib
import hashlib
import io
import json
import re
import sys
import tarfile
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from subprocess import CompletedProcess
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import v7_backup as backup  # noqa: E402
import v7_restore_drill as drill  # noqa: E402

VN = backup.VN
NOW = datetime(2026, 12, 8, 22, 30, tzinfo=VN)
TOTALS = {"1": "9007199254740993", "2": None, "3": "-25"}
CATALOG = {"level": 7, "functions": {"get_ledger(bigint)": "f1"}, "views": {}, "triggers": {}, "indexes": {"i": "x"},
           "constraints": {}}
OLD = {**CATALOG, "functions": {"get_ledger(bigint)": "f0"}}
NEWER = {**CATALOG, "level": 8}
DATABASES = ("postgres|postgres|UTF8|en_US.UTF-8|en_US.UTF-8|c|\n"
             "webdebit_v7|postgres|UTF8|en_US.UTF-8|en_US.UTF-8|c|{=T/postgres,postgres=CTc/postgres,v7_app=c/postgres,"
             "v7_loader=c/postgres}\n")
GLOBALS = "CREATE ROLE postgres;\nCREATE ROLE v7_app;\n"


def tar_bytes(members):
    """(tên, bytes hoặc None cho thư mục) → tar không nén."""
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w", format=tarfile.PAX_FORMAT) as archive:
        for name, data in members:
            info = tarfile.TarInfo(name)
            if data is None:
                info.type = tarfile.DIRTYPE
                archive.addfile(info)
            else:
                info.size = len(data)
                archive.addfile(info, io.BytesIO(data))
    return buffer.getvalue()


def data_tar(stamp="v7-20261208-210001", extra=()):
    dump = b"PGDMP fake\x00"
    manifest = {"format_version": 1, "schema": "sokhach", "dump_file": backup.DUMP, "dump_sha256": hashlib.sha256(dump).hexdigest(),
                "pg_dump_version": "pg_dump (PostgreSQL) 18.6", "server_version": "18.6", "created_at_vn": "2026-12-08T21:00:01+07:00",
                "table_row_counts": {"customer": 3, "trip": 2}, "customer_totals": TOTALS}
    return tar_bytes([(stamp, None), (f"{stamp}/{backup.MANIFEST}", json.dumps(manifest).encode()),
                      (f"{stamp}/{backup.DUMP}", dump), *extra])


def config_tar(top="v7-config-20261208-025010", globals_sql=GLOBALS, databases=DATABASES):
    files = {"globals.sql": globals_sql.encode(), "databases.txt": databases.encode()}
    listing = {"format_version": 1, "kind": "config", "host": "hao", "created_at_vn": "2026-12-08T02:50:10+07:00", "links": {},
               "missing": [], "files": {name: {"sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)} for name, data in files.items()}}
    return tar_bytes([(top, None), (f"{top}/CONFIG.json", json.dumps(listing).encode()),
                      *((f"{top}/{name}", data) for name, data in files.items())])


class Fake:
    """Runner giả: age chép bản rõ đã chuẩn bị, docker/git/ssh trả theo kịch bản; ghi lại mọi lệnh."""

    def __init__(self, plain, history=(("c3", NEWER), ("c2", CATALOG), ("c1", OLD))):
        self.plain, self.history, self.calls, self.inputs = plain, list(history), [], {}
        self.docker_up, self.age_rc, self.rm_rc, self.ssh_rc = True, 0, 0, 0
        self.globals_err, self.checker_err, self.catalog = 'psql:<stdin>:1: ERROR:  role "postgres" already exists\n', "", CATALOG
        self.containers = []

    def __call__(self, argv, *, input=None, timeout=300):
        argv = [str(arg) for arg in argv]
        self.calls.append(argv)
        tool, rest = Path(argv[0]).name, argv[1:]
        ok = lambda out=b"", err=b"", rc=0: CompletedProcess(argv, rc, out, err)  # noqa: E731
        if tool == "age":
            Path(rest[rest.index("-o") + 1]).write_bytes(self.plain[Path(rest[-1]).name])
            return ok(rc=self.age_rc, err=b"age: error: no identity matched any of the recipients" if self.age_rc else b"")
        if tool == "ssh":
            self.inputs["ssh"] = input
            return ok(rc=self.ssh_rc, err=b"Connection refused" if self.ssh_rc else b"")
        if tool == "git":
            return self.git(rest[2:], ok)
        command = rest[0]
        if command == "info":
            return ok(b"29.6.2\n") if self.docker_up else ok(err=b"Cannot connect to the Docker daemon", rc=1)
        if command == "run":
            self.containers.append(rest[rest.index("--name") + 1])
            return ok(b"id\n")
        if command == "logs":
            return ok(err=drill.READY.encode())
        if command == "rm":
            return ok(rc=self.rm_rc, err=b"boom" if self.rm_rc else b"")
        if "pg_isready" in rest:
            return ok()
        if "sh" in rest:
            self.inputs["manifest"] = input
            return ok()
        sql = input.decode()
        database = rest[rest.index("-d") + 1]
        if sql == GLOBALS:
            return ok(err=self.globals_err.encode())
        if sql.startswith("CREATE DATABASE"):
            self.inputs["database"] = sql
            return ok()
        if "_catalog_manifest" in sql and database == "webdebit_v7":
            return ok(json.dumps(self.catalog).encode())
        if sql.startswith("-- checker "):
            self.inputs["checker"] = rest
            return ok(err=self.checker_err.encode(), rc=3 if self.checker_err else 0)
        raise AssertionError(f"unexpected docker exec {rest}")

    def git(self, rest, ok):
        if rest[0] == "fetch":
            return ok()
        if rest[0] == "log":
            return ok("".join(f"{sha}\n" for sha, _ in self.history).encode())
        if rest[0] == "rev-parse":
            return ok({"c3~1^{commit}": b"c2p0000000000000000\n", "refs/remotes/origin/main^{commit}": b"head000000000000000\n",
                       "c2~1^{commit}": b"c1p0000000000000000\n"}[rest[2]])
        if rest[0] == "show":
            commit, path = rest[1].split(":")
            if path == drill.CHECKER_PATH:
                return ok(f"-- checker {commit[:3]}\n".encode())
            manifests = dict(self.history)
            base = {"c2p0000000000000000": "c2", "head000000000000000": self.history[0][0], "c1p0000000000000000": "c1"}
            return ok(json.dumps(manifests[base.get(commit, commit)]).encode())
        raise AssertionError(f"unexpected git {rest}")


def fake_restore(lines, code=0):
    def restore(folder, target_db, pg):
        assert (Path(folder) / backup.DUMP).is_file() and target_db == "webdebit_v7"
        print("\n".join(lines))
        return code
    return restore


class DrillTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.pulled, self.work = self.root / "keo", self.root / "work"
        (self.pulled / "gio").mkdir(parents=True)
        self.plain = {}
        self.put("gio/v7-hourly-20261208-210001.tar.age", data_tar())
        self.put("v7-20261208-024005.tar.age", data_tar("v7-20261208-024005"))
        self.put("v7-config-20261208-025010.tar.age", config_tar())
        self.put("v7-config-20261207-025028.tar.age", config_tar("v7-config-20261207-025028"))
        self.fake = Fake(self.plain)
        self.enterContext(patch.object(drill.backup, "restore", fake_restore(["MATCH", "2 tables; 3 customers", "customer_totals.1='9007199254740993'"])))
        self.enterContext(patch.object(drill.tempfile, "mkdtemp", lambda prefix: str(self.work.mkdir() or self.work)))

    def put(self, name, plain):
        sealed = b"age-encrypted:" + name.encode()
        (self.pulled / name).write_bytes(sealed)
        (self.pulled / f"{name}.sha256").write_bytes(f"{hashlib.sha256(sealed).hexdigest()}  {Path(name).name}\n".encode())
        self.plain[Path(name).name] = plain

    def main(self, *extra, report=True, now=NOW):
        argv = ["--pulled", str(self.pulled), "--identity", "k.txt", "--repo", "repo", "--label", "pc-van-phong", "--force", *extra]
        if report:
            argv += ["--report-host", "hao", "--report-user", "admin", "--report-key", "r.key"]
        output = io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(io.StringIO()):
            code = drill.main(argv, runner=self.fake, now=lambda: now, sleep=lambda seconds: None)
        return code, output.getvalue()

    def log(self):
        return (self.pulled / drill.LOG).read_text(encoding="utf-8")

    def payload(self):
        return json.loads(self.fake.inputs["ssh"].decode("ascii"))

    def test_pass_end_to_end(self):
        code, output = self.main()
        self.assertEqual(code, 0)
        payload = self.payload()
        self.assertEqual({k: payload[k] for k in ("status", "step", "archive", "config", "tables", "customers", "checker", "label")},
                         {"status": "PASS", "step": "done", "archive": "v7-hourly-20261208-210001.tar.age", "label": "pc-van-phong",
                          "config": "v7-config-20261208-025010.tar.age", "tables": 2, "customers": 3, "checker": "c2p000000000"})
        self.assertEqual((payload["at"], payload["last_pass"], payload["backup_at"]),
                         ("2026-12-08T22:30:00+07:00", "2026-12-08T22:30:00+07:00", "2026-12-08T21:00:01+07:00"))
        self.assertTrue(self.log().startswith("2026-12-08T22:30:00+07:00 PASS step=done archive=v7-hourly-20261208-210001.tar.age"))
        self.assertTrue(self.log().endswith(" | reported\n"))
        for text in (self.log(), output, self.fake.inputs["ssh"].decode()):
            self.assertNotIn("9007199254740993", text)
            self.assertNotIn("customer_totals", text)
        # Thứ tự: Docker sống → giải mã → container → role → DB → nạp → catalog → checker → dọn.
        order = [" ".join(call[1:3]) for call in self.fake.calls]
        self.assertLess(order.index("info --format"), order.index("--decrypt -i"))
        self.assertEqual(self.fake.calls[-2][1:4], ["rm", "--force", "--volumes"])
        self.assertEqual(self.fake.calls[-2][4], self.fake.containers[0])
        run = next(call for call in self.fake.calls if call[1] == "run")
        for flag in (["--network", "none"], ["--label", "codex.test=webdebit-restore-drill"], ["--tmpfs", "/var/lib/postgresql:rw,size=2g"]):
            self.assertIn(" ".join(flag), " ".join(run))
        self.assertEqual(run[-1], drill.IMAGE)
        self.assertIn('REVOKE ALL ON DATABASE "webdebit_v7" FROM PUBLIC;', self.fake.inputs["database"])
        self.assertIn("expect_customers=3", self.fake.inputs["checker"])
        self.assertIn("loader_role=v7_loader", self.fake.inputs["checker"])
        self.assertEqual(json.loads(self.fake.inputs["manifest"]), CATALOG)
        self.assertFalse(self.work.exists(), "bản rõ phải bị xóa")

    def test_newest_archive_is_daily_when_it_is_newer(self):
        self.put("v7-20261208-230000.tar.age", data_tar("v7-20261208-230000"))
        (self.pulled / "gio" / "v7-hourly-20261209-060000.tar.age").write_bytes(b"no checksum, not complete")
        self.main()
        self.assertEqual(self.payload()["archive"], "v7-20261208-230000.tar.age")

    def test_docker_down_is_skip_without_decrypting(self):
        self.fake.docker_up = False
        code, _ = self.main()
        self.assertEqual((code, self.payload()["status"], self.payload()["step"]), (0, "SKIP", "docker"))
        self.assertFalse(any(Path(call[0]).name == "age" for call in self.fake.calls))
        self.assertIn("SKIP step=docker", self.log())

    def test_checksum_mismatch_stops_before_decrypting(self):
        (self.pulled / "gio" / "v7-hourly-20261208-210001.tar.age").write_bytes(b"changed")
        code, _ = self.main()
        self.assertEqual((code, self.payload()["step"]), (2, "checksum"))
        self.assertFalse(any(Path(call[0]).name == "age" for call in self.fake.calls))

    def test_wrong_key_fails_at_decrypt_and_removes_plaintext(self):
        self.fake.age_rc = 1
        code, _ = self.main()
        self.assertEqual((code, self.payload()["step"]), (2, "decrypt"))
        self.assertIn("no identity matched", self.log())
        self.assertFalse(self.work.exists())
        self.assertEqual(self.fake.containers, [])

    def test_backup_archive_with_extra_member_is_rejected(self):
        self.plain["v7-hourly-20261208-210001.tar.age"] = data_tar(extra=[("v7-20261208-210001/../../evil.py", b"x")])
        code, _ = self.main()
        self.assertEqual((code, self.payload()["step"]), (2, "verify"))
        self.assertFalse((self.root / "evil.py").exists())

    def test_role_error_other_than_postgres_exists_fails(self):
        self.fake.globals_err = 'psql:<stdin>:2: ERROR:  role "postgres" already exists\npsql:<stdin>:9: ERROR:  syntax error\n'
        code, _ = self.main()
        self.assertEqual((code, self.payload()["step"]), (2, "globals"))
        self.assertIn("syntax error", self.log())
        self.assertEqual(self.fake.calls[-2][1], "rm")

    def test_restore_mismatch_keeps_only_the_count(self):
        lines = ["MISMATCH", "customer_totals.1: expected='9007199254740993' actual='5'", "table_row_counts.trip: expected=2 actual=1"]
        with patch.object(drill.backup, "restore", fake_restore(lines, 1)):
            code, output = self.main()
        self.assertEqual((code, self.payload()["step"]), (2, "restore"))
        self.assertIn("MISMATCH: 2 differences against MANIFEST.json", self.log())
        self.assertNotIn("9007199254740993", self.log() + output)

    def test_checker_comes_from_the_newest_commit_with_the_same_catalog(self):
        self.fake.history = [("c2", CATALOG), ("c1", OLD)]
        self.main()
        self.assertEqual(self.payload()["checker"], "head00000000")
        self.fake.catalog = OLD
        self.fake.history = [("c2", CATALOG), ("c1", OLD)]
        self.main()
        self.assertEqual(self.payload()["checker"], "c1p000000000")

    def test_catalog_that_matches_no_commit_fails_with_counts_and_names(self):
        self.fake.catalog = {**CATALOG, "functions": {"get_ledger(bigint)": "zz", "new(bigint)": "n"}}
        code, _ = self.main()
        self.assertEqual((code, self.payload()["step"]), (2, "catalog"))
        self.assertIn("catalog matches none of 3 manifests on refs/remotes/origin/main; newest differs: "
                      "functions 2 (get_ledger(bigint), new(bigint))", self.log())
        self.assertNotIn("get_ledger", self.fake.inputs["ssh"].decode())

    def test_checker_error_is_logged_on_the_pc_only(self):
        self.fake.checker_err = "psql:<stdin>:40: ERROR:  function allowlist mismatch\n"
        code, _ = self.main()
        self.assertEqual((code, self.payload()["step"]), (2, "checker"))
        self.assertIn("detail=psql:<stdin>:40: ERROR: function allowlist mismatch", self.log())
        self.assertNotIn("allowlist", self.fake.inputs["ssh"].decode())

    def test_leftover_container_turns_a_pass_into_a_failure(self):
        self.fake.rm_rc = 1
        code, _ = self.main()
        self.assertEqual((code, self.payload()["status"], self.payload()["step"]), (2, "FAIL", "cleanup"))

    def test_report_failure_is_exit_3_and_logged(self):
        self.fake.ssh_rc = 255
        code, _ = self.main()
        self.assertEqual(code, 3)
        self.assertIn("| report failed (255): Connection refused", self.log())
        self.assertEqual(self.main(report=False)[0], 0)
        self.assertTrue(self.log().endswith("| not reported\n"))

    def test_daily_schedule_runs_only_when_due(self):
        self.main()   # PASS lúc NOW
        self.fake.calls.clear()
        argv = ["--pulled", str(self.pulled), "--identity", "k", "--repo", "r", "--label", "pc-van-phong"]
        with contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(drill.main(argv, runner=self.fake, now=lambda: datetime(2026, 12, 14, 12, 0, tzinfo=VN)), 0)
        self.assertEqual((self.fake.calls, output.getvalue()), ([], "NOT DUE last PASS 2026-12-08T22:30+07:00\n"))
        self.assertTrue(drill.due("PASS", NOW, datetime(2026, 12, 15, 10, 30, tzinfo=VN), 7))
        self.assertFalse(drill.due("SKIP", NOW, datetime(2026, 12, 10, tzinfo=VN), 7))
        self.assertTrue(drill.due("FAIL", NOW, datetime(2026, 12, 9, tzinfo=VN), 7))
        self.assertTrue(drill.due(None, None, NOW, 7))
        (self.pulled / drill.LOG).write_text("rác\n2026-12-09T12:00:00+07:00 FAIL step=docker\nkhông giờ PASS x\n", encoding="utf-8")
        self.assertEqual(drill.history(self.pulled / drill.LOG), ("FAIL", None))

    def test_arguments(self):
        with contextlib.redirect_stderr(io.StringIO()):
            for bad in (["--label", "Anh Hao"], ["--label", "ok", "--report-host", "hao"], ["--label", "ok", "--db-name", "x;drop"]):
                with self.assertRaises(SystemExit):
                    drill.parse_args(["--pulled", "p", "--identity", "k", "--repo", "r", *bad])
        args = drill.parse_args(["--pulled", str(self.pulled), "--identity", "k", "--repo", "r", "--label", "ok"])
        self.assertEqual(args.hourly, (self.pulled / "gio").resolve())


class DatabaseSqlTest(unittest.TestCase):
    def test_owner_acl_and_public(self):
        sql = drill.database_sql(DATABASES, "webdebit_v7")
        self.assertEqual(sql.splitlines(), [
            "CREATE DATABASE \"webdebit_v7\" OWNER \"postgres\" TEMPLATE template0 ENCODING 'UTF8' LOCALE_PROVIDER libc "
            "LC_COLLATE 'en_US.UTF-8' LC_CTYPE 'en_US.UTF-8';",
            'REVOKE ALL ON DATABASE "webdebit_v7" FROM PUBLIC;', 'GRANT TEMPORARY ON DATABASE "webdebit_v7" TO PUBLIC;',
            'GRANT CONNECT ON DATABASE "webdebit_v7" TO "v7_app";', 'GRANT CONNECT ON DATABASE "webdebit_v7" TO "v7_loader";'])
        self.assertNotIn("REVOKE", drill.database_sql(DATABASES, "postgres"))

    def test_rejects_what_it_does_not_understand(self):
        for rows, pattern in (
                ("", "no single 7-field row"), ("x|postgres|UTF8|en_US.UTF-8|en_US.UTF-8|i|", "provider 'i'"),
                ("x|post gres|UTF8|C|C|c|", "unexpected owner"), ("x|postgres|UTF8|C';DROP|C|c|", "unexpected owner"),
                ("x|postgres|UTF8|C|C|c|{a\"b=c/postgres}", "acl item"), ("x|postgres|UTF8|C|C|c|=c/postgres", "aclitem")):
            with self.subTest(rows=rows), self.assertRaisesRegex(drill.StepError, re.escape(pattern)):
                drill.database_sql(rows, "x")


class ImageTest(unittest.TestCase):
    def test_same_pinned_image_as_the_harness_that_builds_the_manifest(self):
        harness = (ROOT / "tools" / "pg_v7_harness.py").read_text(encoding="utf-8")
        self.assertIn(f'IMAGE = "{drill.IMAGE}"', harness)


if __name__ == "__main__":
    unittest.main()
