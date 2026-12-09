"""MIGRATION-GHI (8/12/2026): `v7_migrate.py` chạy thật trên DB đã nâng qua chuỗi migration của harness (`--migration-test`).

Gọi từ `check_migration` sau khi checker xanh. Áp file tạo bảng bằng lệnh (có sao lưu, cùng giao dịch, checker), ghi bù theo
danh sách thật, từ chối chạy lại file cũ hay file đã sửa, áp/lùi file thử trong một bản sao thư mục migrations: lỗi giữa file
thì không còn gì, checker đỏ thì mã 3, file hai khối chạy nguyên văn. Để lại DB như trước, chỉ thêm dòng trong bảng ghi.
"""
from __future__ import annotations

import contextlib
import io
import json
import os
import shutil
import tempfile
import uuid
from pathlib import Path

import v7_migrate as migrate
from pg_v7_harness import Pg, require

TEST_FILES = {
    "2026-12-30-v7-thu-loi.sql": "BEGIN;\nSET LOCAL ROLE sokhach_owner;\nCREATE TABLE sokhach.thu_loi(id integer);\nSELECT 1/0;\nCOMMIT;\n",
    "2026-12-31-v7-thu-bang.sql": "BEGIN;\nSET LOCAL ROLE sokhach_owner;\nCREATE TABLE sokhach.thu_bang(id integer);\nCOMMIT;\n",
    "2026-12-31-v7-thu-bang.rollback.sql": "BEGIN;\nSET LOCAL ROLE sokhach_owner;\nDROP TABLE sokhach.thu_bang;\nCOMMIT;\n",
    "2027-01-01-v7-thu-checker.sql": ("BEGIN;\nSET LOCAL ROLE sokhach_owner;\n"
                                      "CREATE INDEX thu_checker_idx ON sokhach.schema_migration(recorded_at);\nCOMMIT;\n"),
    "2027-01-01-v7-thu-checker.rollback.sql": "BEGIN;\nSET LOCAL ROLE sokhach_owner;\nDROP INDEX sokhach.thu_checker_idx;\nCOMMIT;\n",
    "2027-01-02-v7-thu-hai-khoi.sql": ("BEGIN;\nSET LOCAL ROLE sokhach_owner;\nCREATE TABLE sokhach.thu_hai(id integer);\nCOMMIT;\n"
                                       "BEGIN;\nSET LOCAL ROLE sokhach_owner;\nDROP TABLE sokhach.thu_hai;\nCOMMIT;\n"),
}


def check_tool(pg: Pg, db: str) -> None:
    work = Path(tempfile.gettempdir()) / f"v7_migrate_e2e_{uuid.uuid4().hex}"
    root = work / "migrations"
    # Chỉ file tới ngày của bảng ghi (cùng các file thử bên dưới): test kiểm lệnh, không đổi theo migration thật thêm sau.
    last = migrate.date_of(migrate.BOOTSTRAP)
    shutil.copytree(migrate.MIGRATIONS, root,
                    ignore=lambda _, names: [n for n in names if n.endswith(".sql") and migrate.date_of(n) > last])
    prefix = ["docker", "exec", "-i", "--env", "PGUSER=postgres", "--env", "PGCLIENTENCODING=UTF8", pg.name]
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}  # libpq của máy không lọt vào phép thử
    backups = iter(range(100))

    def run(*args: str, expect: int, files: Path = root) -> str:
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = migrate.main([*args, "--db", db], prefix=prefix, env=env, root=files)
        require(code == expect, f"v7_migrate {' '.join(args)}: exit {code}, expected {expect}: {out.getvalue()[-1500:]}")
        return out.getvalue()

    def backup() -> str:
        return str(work / f"backup-{next(backups)}")

    def rows() -> dict:
        return json.loads(_value(pg, db, "SELECT coalesce(json_object_agg(file_name, json_build_object('sha256', sha256, "
                                         "'before_table', before_table, 'by', applied_by)), '{}') FROM sokhach.schema_migration"))

    try:
        boot = migrate.BOOTSTRAP
        _sql(pg, db, (root / boot.replace(".sql", ".rollback.sql")).read_text(encoding="utf-8"))
        run("status", expect=1)
        run("apply", boot, "--by", "thu", "--dry-run", expect=0)
        require(_value(pg, db, "SELECT to_regclass('sokhach.schema_migration') IS NULL") == "t", "dry-run created the table")
        folder = backup()
        out = run("apply", boot, "--by", "thu e2e", "--backup-dir", folder, expect=0)
        require("CHECKER đạt" in out and "BACKUP " in out and "TỔNG KHÁCH trước/sau: trùng (236 sổ)" in out,
                f"bootstrap apply output: {out[-800:]}")
        require((Path(folder) / "MANIFEST.json").is_file(), "no backup before bootstrap")
        require(rows() == {boot: {"sha256": migrate.load(root, boot)[1], "before_table": False, "by": "thu e2e"}},
                "bootstrap row not recorded in the same run")
        require("đã áp" in run("apply", boot, "--by", "thu", "--backup-dir", backup(), expect=2), "bootstrap re-applied")
        # File cũ chưa ghi bù: từ chối theo thứ tự, không chạy lại.
        require("cũ hơn file đã ghi" in run("apply", "2026-12-01-v7-so-doc-nhanh.sql", "--by", "thu", "--dry-run", expect=2),
                "old file allowed before ghi-bu")
        run("ghi-bu", "--by", "thu", "--dry-run", expect=0)
        require(len(rows()) == 1, "ghi-bu dry-run wrote")
        run("ghi-bu", "--by", "thu", expect=0)
        spec = json.loads(migrate.GHI_BU.read_text(encoding="utf-8"))
        recorded = rows()
        require(len(recorded) == 1 + len(spec["da_ap"]) and all(recorded[i["file"]]["before_table"] for i in spec["da_ap"]),
                "ghi-bu rows")
        require(_value(pg, db, "SELECT count(*) FROM sokhach.schema_migration WHERE before_table AND applied_at IS NULL "
                               "AND note LIKE 'có trước bảng; %'") == str(len(spec["da_ap"])), "ghi-bu note/applied_at")
        run("ghi-bu", "--by", "thu", expect=2)
        out = run("status", expect=0)
        require(all(i["file"] in out for i in spec["khong_ro"]), f"status hides unsure files: {out[-800:]}")
        require("đã áp (có trước bảng)" in run("apply", "2026-11-23-v7-so-gon.sql", "--by", "thu", "--dry-run", expect=2),
                "old applied file not refused")
        require("cũ hơn" in run("apply", spec["khong_ro"][0]["file"], "--by", "thu", "--dry-run", expect=2),
                "unsure old file not refused")
        # File đã sửa sau khi áp: status báo, apply từ chối.
        so_gon = root / "2026-11-23-v7-so-gon.sql"
        so_gon.write_text(so_gon.read_text(encoding="utf-8") + "-- sửa sau khi áp\n", encoding="utf-8")
        require("ĐÃ SỬA" in run("status", expect=1), "status missed modified file")
        require("đã sửa sau khi áp" in run("apply", so_gon.name, "--by", "thu", "--dry-run", expect=2), "modified file applied")
        shutil.copyfile(migrate.MIGRATIONS / so_gon.name, so_gon)
        for name, text in TEST_FILES.items():
            (root / name).write_text(text, encoding="utf-8")
        # Lỗi giữa file: giao dịch lùi cả migration lẫn dòng ghi bảng.
        out = run("apply", "2026-12-30-v7-thu-loi.sql", "--by", "thu", "--backup-dir", backup(), expect=2)
        require("division by zero" in out, f"failure output: {out[-600:]}")
        require(_value(pg, db, "SELECT to_regclass('sokhach.thu_loi') IS NULL") == "t"
                and "2026-12-30-v7-thu-loi.sql" not in rows(), "failed migration left table or row")
        require("chưa áp đứng trước" in run("apply", "2026-12-31-v7-thu-bang.sql", "--by", "thu", "--dry-run", expect=2),
                "skipped pending file")
        run("apply", "2026-12-31-v7-thu-bang.sql", "--by", "thu", "--dry-run", "--sai-thu-tu", expect=0)
        require(_value(pg, db, "SELECT to_regclass('sokhach.thu_bang') IS NULL") == "t", "dry-run applied")
        run("apply", "2026-12-31-v7-thu-bang.sql", "--by", "thu", "--note", "thử O'Neil", "--sai-thu-tu",
            "--sha256", migrate.load(root, "2026-12-31-v7-thu-bang.sql")[1], "--backup-dir", backup(), expect=0)
        require(_value(pg, db, "SELECT note FROM sokhach.schema_migration WHERE file_name='2026-12-31-v7-thu-bang.sql' "
                               "AND to_regclass('sokhach.thu_bang') IS NOT NULL") == "thử O'Neil", "applied row/table")
        # Checker đỏ (index ngoài bảng băm): đã áp và ghi, mã 3; lùi bằng lệnh thì xanh lại.
        out = run("apply", "2027-01-01-v7-thu-checker.sql", "--by", "thu", "--backup-dir", backup(), expect=3)
        require("CHECKER ĐỎ" in out and "thu_checker_idx" in out and "2027-01-01-v7-thu-checker.sql" in rows(),
                f"checker red output: {out[-800:]}")
        run("rollback", "2027-01-01-v7-thu-checker.sql", "--dry-run", expect=0)
        require(_value(pg, db, "SELECT to_regclass('sokhach.thu_checker_idx') IS NOT NULL") == "t", "rollback dry-run")
        require("còn file áp sau" in run("rollback", "2026-12-31-v7-thu-bang.sql", "--backup-dir", backup(), expect=2),
                "rolled back past a later file")
        run("rollback", "2027-01-01-v7-thu-checker.sql", "--backup-dir", backup(), expect=0)
        run("rollback", "2026-12-31-v7-thu-bang.sql", "--backup-dir", backup(), expect=0)
        require(_value(pg, db, "SELECT to_regclass('sokhach.thu_bang') IS NULL AND to_regclass('sokhach.thu_checker_idx') IS NULL")
                == "t" and not {"2026-12-31-v7-thu-bang.sql", "2027-01-01-v7-thu-checker.sql"} & rows().keys(),
                "rollback left table, index or rows")
        require("chưa ghi trong bảng" in run("rollback", "2026-12-31-v7-thu-bang.sql", "--dry-run", expect=2),
                "rollback of unrecorded file")
        # File hai khối: chạy nguyên văn rồi ghi bảng sau; checker xanh.
        out = run("apply", "2027-01-02-v7-thu-hai-khoi.sql", "--by", "thu", "--sai-thu-tu", "--backup-dir", backup(), expect=0)
        require("chạy nguyên văn" in out and "2027-01-02-v7-thu-hai-khoi.sql" in rows(), f"two-block apply: {out[-600:]}")
        _sql(pg, db, "DELETE FROM sokhach.schema_migration WHERE file_name LIKE '2027-%'")
        for name in TEST_FILES:
            (root / name).unlink()
        run("status", expect=0)
    finally:
        shutil.rmtree(work, ignore_errors=True)


def _sql(pg: Pg, db: str, sql: str) -> None:
    pg.sql(sql, database=db)


def _value(pg: Pg, db: str, sql: str) -> str:
    return pg.sql(sql, database=db).stdout.strip()
