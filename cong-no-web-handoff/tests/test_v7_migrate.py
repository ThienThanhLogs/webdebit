"""Lệnh áp migration có ghi bảng (MIGRATION-GHI, 8/12/2026), phần không cần DB.

Tách câu SQL như psql để chèn dòng ghi bảng trước COMMIT cuối, phân loại trạng thái, thứ tự áp, từ chối trước khi ghi, và
danh sách ghi bù phủ đúng các file có trước bảng. Chạy thật với PostgreSQL ở `tools/test_pg_v7_backend_migrate.py` (harness
`--migration-test`).
"""

import contextlib
import hashlib
import io
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))

import v7_migrate as migrate
from v7_migrate_sql import parse, single_block

BEFORE_TABLE_CUT = "2026-12-08"  # file đến ngày này (trừ file tạo bảng) đã có trên hao trước khi có bảng


class SingleBlockTest(unittest.TestCase):
    def test_every_v7_migration_and_rollback_is_one_block(self):
        files = sorted(migrate.MIGRATIONS.glob("*-v7-*.sql"))
        self.assertGreater(len(files), 100)
        for path in files:
            text = path.read_text(encoding="utf-8")
            position, why = single_block(text)
            self.assertIsNotNone(position, f"{path.name}: {why}")
            self.assertTrue(text[position:].upper().startswith("COMMIT"), path.name)
            self.assertEqual(text[position:].rstrip().rstrip(";").strip().upper(), "COMMIT", path.name)

    def test_quotes_comments_and_bodies_hide_semicolons(self):
        text = ("BEGIN;\n-- COMMIT;\n/* COMMIT; /* lồng */ vẫn chú thích; */\n"
                "SELECT 'a;COMMIT;''b', E'c\\';d', \"t;e\" FROM x;\n"
                "DO $f$ BEGIN COMMIT; END $f$;\nCREATE FUNCTION f() RETURNS int LANGUAGE sql AS $$ SELECT 1; $$;\n"
                "SELECT (1;\n2);\nSAVEPOINT s; ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s;\nCOMMIT;\n")
        position, why = single_block(text)
        self.assertEqual(why, "")
        self.assertEqual(text[position:], "COMMIT;\n")
        self.assertEqual([s.words[:1] for s in parse(text).statements][:3], [("BEGIN",), ("SELECT",), ("DO",)])

    def test_refuses_what_it_cannot_split_safely(self):
        cases = {
            "BEGIN;\nSELECT 1;\nCOMMIT;\nBEGIN;\nSELECT 2;\nCOMMIT;\n": "có lệnh giao dịch giữa file",
            "BEGIN;\nROLLBACK;\nCOMMIT;\n": "có lệnh giao dịch giữa file",
            "SELECT 1;\n": "câu đầu không phải BEGIN",
            "BEGIN;\nSELECT 1;\n": "câu cuối không phải COMMIT",
            "BEGIN;\n\\set x 1\nCOMMIT;\n": "có lệnh psql",
            "BEGIN;\nSELECT 'x;\nCOMMIT;\n": "chuỗi ' không đóng",
            "BEGIN;\nSELECT $$x;\nCOMMIT;\n": "thân $…$ không đóng",
            "BEGIN;\nSELECT 1;\nCOMMIT": "câu cuối không có dấu ;",
            "BEGIN;\nCREATE FUNCTION f() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT 1; END;\nCOMMIT;\n": "BEGIN ATOMIC",
            "": "file không có câu SQL",
        }
        for text, reason in cases.items():
            position, why = single_block(text)
            self.assertIsNone(position, text)
            self.assertIn(reason, why, text)


class StatusAndOrderTest(unittest.TestCase):
    def test_classify(self):
        files = {"2026-11-01-v7-a.sql": "1" * 64, "2026-11-02-v7-b.sql": "2" * 64, "2026-11-03-v7-c.sql": "3" * 64,
                 "2026-11-04-v7-d.sql": "4" * 64, "2026-11-05-v7-e.sql": "5" * 64}
        rows = {"2026-11-02-v7-b.sql": {"sha256": "2" * 64, "before_table": True, "applied_at": None, "applied_by": "x"},
                "2026-11-03-v7-c.sql": {"sha256": "9" * 64, "before_table": False, "applied_at": "t", "applied_by": "x"},
                "2026-11-04-v7-d.sql": {"sha256": "4" * 64, "before_table": False, "applied_at": "t", "applied_by": "x"},
                "2026-10-01-v7-z.sql": {"sha256": "0" * 64, "before_table": True, "applied_at": None, "applied_by": "x"}}
        got = {name: (state.split(" ")[0] + " " + state.split(" ")[1], attention)
               for name, state, attention in migrate.classify(files, rows)}
        self.assertEqual(got, {
            "2026-10-01-v7-z.sql": ("KHÔNG CÒN", True), "2026-11-01-v7-a.sql": ("chưa ghi,", False),
            "2026-11-02-v7-b.sql": ("có trước", False), "2026-11-03-v7-c.sql": ("ĐÃ SỬA", True),
            "2026-11-04-v7-d.sql": ("đã áp", False), "2026-11-05-v7-e.sql": ("chưa áp", True)})

    def test_order(self):
        files = dict.fromkeys(("2026-12-08-v7-x.sql", "2026-12-09-v7-a.sql", "2026-12-09-v7-b.sql", "2026-12-10-v7-c.sql"), "")
        rows = {"2026-12-08-v7-x.sql": {}}
        migrate.check_order("2026-12-09-v7-a.sql", rows, files, False)
        with self.assertRaisesRegex(migrate.MigrateError, "chưa áp đứng trước: 2026-12-09-v7-a.sql, 2026-12-09-v7-b.sql"):
            migrate.check_order("2026-12-10-v7-c.sql", rows, files, False)
        migrate.check_order("2026-12-10-v7-c.sql", rows, files, True)
        with self.assertRaisesRegex(migrate.MigrateError, "cũ hơn file đã ghi"):
            migrate.check_order("2026-12-01-v7-old.sql", rows, files, False)
        migrate.check_order(migrate.BOOTSTRAP, {"2026-12-31-v7-y.sql": {}}, files, False)

    def test_free_text_and_literal(self):
        self.assertEqual(migrate.literal("O'Neil"), "'O''Neil'")
        self.assertEqual(migrate.literal(None), "NULL")
        for bad in ("", "  ", "a\nb", "a\\b", "x" * 101):
            with self.assertRaises(migrate.MigrateError):
                migrate.free_text(bad, "--by", 100)

    def test_db_name_refuses_legacy_and_connstrings(self):
        for bad in ("webdebit_ledger", "host=x dbname=y", "", "postgresql://x/y"):
            with self.assertRaises(migrate.MigrateError):
                migrate.Db(bad)


class FakeDb(migrate.Db):
    def __init__(self, rows):
        super().__init__("webdebit_v7", env={})
        self.rows, self.scripts = rows, []

    def state(self):
        return self.rows

    def run(self, sql):
        self.scripts.append(sql)
        raise AssertionError("không được chạy SQL")


class ApplyRefusalTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="v7_migrate_test_"))
        self.addCleanup(shutil.rmtree, self.root, True)
        self.name = "2026-12-20-v7-thu.sql"
        (self.root / self.name).write_bytes(b"BEGIN;\nSELECT 1;\nCOMMIT;\n")
        self.sha = hashlib.sha256(b"BEGIN;\nSELECT 1;\nCOMMIT;\n").hexdigest()

    def apply(self, rows, **kwargs):
        db = FakeDb(rows)
        options = {"by": "thu", "backup_dir": None, "loader_role": "v7_loader", "dry_run": True, "root": self.root}
        with contextlib.redirect_stdout(io.StringIO()):
            result = migrate.apply(db, self.name, **{**options, **kwargs})
        self.assertEqual(db.scripts, [])
        return result

    def test_refusals_happen_before_any_write(self):
        row = {"sha256": self.sha, "before_table": False, "applied_at": "2026-12-20T10:00:00+07:00", "applied_by": "a"}
        with self.assertRaisesRegex(migrate.MigrateError, "đã áp"):
            self.apply({self.name: row})
        with self.assertRaisesRegex(migrate.MigrateError, "đã áp \\(có trước bảng\\)"):
            self.apply({self.name: {**row, "before_table": True}})
        with self.assertRaisesRegex(migrate.MigrateError, "đã sửa sau khi áp"):
            self.apply({self.name: {**row, "sha256": "0" * 64}})
        with self.assertRaisesRegex(migrate.MigrateError, "chưa có bảng"):
            self.apply(None)
        with self.assertRaisesRegex(migrate.MigrateError, "khác --sha256"):
            self.apply({}, expect_sha="0" * 64)
        with self.assertRaisesRegex(migrate.MigrateError, "thiếu --backup-dir"):
            self.apply({}, dry_run=False)
        (self.root / "nonempty").mkdir()
        (self.root / "nonempty" / "x").write_text("x")
        with self.assertRaisesRegex(migrate.MigrateError, "mới hoặc trống"):
            self.apply({}, backup_dir=str(self.root / "nonempty"))
        (self.root / "nonempty" / "x").unlink()
        (self.root / "nonempty").rmdir()
        with self.assertRaisesRegex(migrate.MigrateError, "không phải migration V7"):
            migrate.apply(FakeDb({}), "2026-12-20-v7-thu.rollback.sql", by="thu", backup_dir=None,
                          loader_role="v7_loader", dry_run=True, root=self.root)

    def test_dry_run_plans_without_writing(self):
        self.assertEqual(self.apply({}, expect_sha=self.sha), 0)

    def test_record_goes_right_before_final_commit(self):
        text = (self.root / self.name).read_text(encoding="utf-8")
        position, _ = single_block(text)
        payload = text[:position] + migrate.record_sql(self.name, self.sha, "thu", "ghi 'chú'") + text[position:]
        self.assertTrue(payload.endswith("VALUES ('2026-12-20-v7-thu.sql', '" + self.sha
                                         + "', clock_timestamp(), 'thu', 'ghi ''chú''');\nCOMMIT;\n"))
        self.assertEqual(single_block(payload)[1], "")

    def test_checker_script_quotes_manifest_for_psql_set(self):
        script = migrate.checker_script(FakeDb({}), "v7_loader")
        head, manifest_line = script.split("\n")[:2], script.split("\n")[2]
        self.assertEqual(head, ["\\set db_v7 webdebit_v7", "\\set loader_role v7_loader"])
        value = manifest_line[len("\\set manifest_json '"):-1]
        self.assertNotIn("\n", value)
        unquoted = value.replace("''", "'").replace("\\\\", "\\")
        self.assertEqual(json.loads(unquoted), json.loads(migrate.MANIFEST.read_text(encoding="utf-8")))

    def test_totals_compare_prints_counts_not_money(self):
        before = {"table_row_counts": {"customer": 2, "event": 5}, "customer_totals": {"1": "1234567", "2": "-89"}}
        after = {"table_row_counts": {"customer": 2, "event": 6, "schema_migration": 1},
                 "customer_totals": {"1": "1234568", "2": "-89"}}

        class Snapshot:
            def __init__(self, pg):
                pass

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                return False

        with mock.patch.object(migrate.v7_backup, "Snapshot", Snapshot), \
                mock.patch.object(migrate.v7_backup, "database_state", lambda snapshot: after), \
                contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertFalse(migrate.same_totals(FakeDb({}), before))
            self.assertTrue(migrate.same_totals(FakeDb({}), {**before, "customer_totals": after["customer_totals"]}))
        text = out.getvalue()
        self.assertIn("LỆCH 1 sổ (2 sổ)", text)
        self.assertIn("table_row_counts.event, table_row_counts.schema_migration", text)
        self.assertNotIn("123456", text)


class GhiBuListTest(unittest.TestCase):
    def test_list_covers_every_file_before_the_table_once(self):
        spec = json.loads(migrate.GHI_BU.read_text(encoding="utf-8"))
        done = [item["file"] for item in spec["da_ap"]]
        unsure = [item["file"] for item in spec["khong_ro"]]
        expected = {p.name for p in migrate.MIGRATIONS.glob("*-v7-*.sql")
                    if migrate.NAME.fullmatch(p.name) and p.name[:10] <= BEFORE_TABLE_CUT and p.name != migrate.BOOTSTRAP}
        self.assertEqual(len(done) + len(unsure), len(set(done) | set(unsure)), "file lặp trong danh sách")
        self.assertEqual(set(done) | set(unsure), expected, "file mới ngày sau bảng áp bằng v7_migrate.py, không ghi bù")
        for item in spec["da_ap"]:
            note = migrate.free_text("có trước bảng; " + item["bang_chung"], item["file"], 2000)
            self.assertTrue(note)
        for item in spec["khong_ro"]:
            self.assertTrue(item["ly_do"].strip(), item["file"])


if __name__ == "__main__":
    unittest.main()
