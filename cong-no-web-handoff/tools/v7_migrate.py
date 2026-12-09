#!/usr/bin/env python3
"""Áp migration V7 có ghi bảng `sokhach.schema_migration` (MIGRATION-GHI, 8/12/2026). Chỉ thư viện chuẩn.

Chạy trên `hao` bằng postgres (peer qua socket), từ bản `git archive` của commit cần áp, ví dụ:
    runuser -u postgres -- env PGHOST=/var/run/postgresql python3 -I -B <bản>/cong-no-web-handoff/tools/v7_migrate.py \
        status --db webdebit_v7
Lệnh:
- `status`: so từng file `YYYY-MM-DD-v7-*.sql` trong thư mục migrations với bảng. Mã 1 khi có file chưa áp, file đã sửa sau
  khi áp, hay dòng của file không còn trong thư mục.
- `apply FILE`: kiểm SHA-256 (và `--sha256` nếu đưa); từ chối file đã ghi (cùng SHA: đã áp; khác SHA: đã sửa sau khi áp), file
  cũ hơn file đã ghi hay áp vượt file chưa áp đứng trước (trừ `--sai-thu-tu`), DB chưa có bảng (trừ chính file tạo bảng);
  sao lưu bằng `v7_backup.backup()` vào `--backup-dir` rồi đọc lại; chạy file với ON_ERROR_STOP. File đúng một khối
  `BEGIN; … COMMIT;` thì dòng ghi bảng chèn ngay trước COMMIT cuối, cùng giao dịch: lỗi ở đâu cũng không còn gì. File khác
  thì chạy nguyên văn rồi ghi sau. Cuối cùng đối soát tổng còn nợ từng sổ với lúc sao lưu (chỉ in số đếm) và chạy
  `v7_post_deploy_check.sql` với bảng băm của cùng bản.
- `apply FILE --ban-thu` (MIGRATION-BAN-THU-01, 9/12/2026): áp lên DB bản thử (tên phải có chữ `staging`) trước máy thật.
  Cùng kiểm file, thứ tự, ghi bảng của DB bản thử và checker; không sao lưu, không đối soát tổng khách, vì DB bản thử là bản
  sao làm lại được mỗi đêm. Không nhận `--backup-dir`.
- `rollback FILE`: chạy `<tên>.rollback.sql` và xóa dòng trong cùng giao dịch; không chạy checker (lùi code trước, rồi
  chạy checker của release cũ).
- `ghi-bu --list`: ghi một lần các file đã áp trước khi có bảng (`before_table`), không chạy lại file nào.
`--dry-run` (apply, rollback, ghi-bu): chỉ đọc DB, in kế hoạch; không sao lưu, không ghi.
Mã thoát: 0 xong; 1 status có việc cần xem; 2 từ chối hoặc lỗi, DB không đổi; 3 DB đã đổi nhưng cần xem (checker đỏ, tổng
khách lệch, file không một khối lỗi giữa chừng, hay ghi bảng lỗi sau khi file đã chạy).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:  # `python -I` (trên hao) không tự thêm thư mục của script vào sys.path
    sys.path.insert(0, str(HERE))

import v7_backup  # noqa: E402
from v7_migrate_sql import single_block  # noqa: E402

MIGRATIONS = HERE / "migrations"
CHECKER = HERE / "v7_post_deploy_check.sql"
MANIFEST = HERE / "v7_catalog_manifest.json"
GHI_BU = HERE / "v7_migrate_ghi_bu.json"
BOOTSTRAP = "2026-12-08-v7-bang-ghi-migration.sql"
NAME = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}-v7-[a-z0-9][a-z0-9-]*\.sql\Z")
ROLE = re.compile(r"[a-z_][a-z0-9_]{0,62}\Z")
SHA = re.compile(r"[0-9a-f]{64}\Z")
LEGACY_DB = "webdebit_ledger"  # sổ cũ trước V7: không có bảng ghi, không áp bằng lệnh này
PREAMBLE = "SET lock_timeout = '10s';\n"  # chờ khóa của API quá 10 giây thì lỗi và lùi cả giao dịch, không treo sổ


class MigrateError(RuntimeError):
    """Từ chối hoặc lỗi; DB không đổi."""


class Changed(RuntimeError):
    """DB đã đổi nhưng cần người xem (mã 3)."""


class SqlFailed(RuntimeError):
    """psql trả lỗi (ON_ERROR_STOP) hoặc không chạy được; thông điệp kèm đuôi stderr."""


def free_text(value: str, what: str, limit: int) -> str:
    # Chữ tự do vào literal SQL '…': cấm ký tự điều khiển và dấu \ để không phụ thuộc standard_conforming_strings.
    if not value.strip() or len(value) > limit or "\\" in value or any(ord(c) < 32 or ord(c) == 127 for c in value):
        raise MigrateError(f"{what} phải có chữ, tối đa {limit} ký tự, không ký tự điều khiển hay dấu \\")
    return value


def literal(value: str | None) -> str:
    return "NULL" if value is None else "'" + value.replace("'", "''") + "'"


def date_of(name: str) -> str:
    return name[:10]


class Db:
    def __init__(self, name: str, *, prefix=(), env=None):
        if not isinstance(name, str) or not v7_backup.DB_NAME.fullmatch(name) or name == LEGACY_DB:
            raise MigrateError(f"tên DB không hợp lệ hoặc không phải DB V7: {name!r}")
        self.name = name
        env = dict(os.environ if env is None else env)
        env["PGAPPNAME"] = "v7_migrate"
        # ARCH-01: psql đi qua adapter của công cụ sao lưu (`psql -X -qAt -w -v ON_ERROR_STOP=1`, libpq: PGHOST, peer);
        # prefix chỉ dùng cho harness Docker.
        self.pg = v7_backup.Pg(name, prefix=prefix, env=env)

    def run(self, sql: str) -> str:
        # Adapter dừng psql sau 300 giây (mất kết nối thì giao dịch lùi); migration lâu hơn thế phải chia nhỏ.
        try:
            return self.pg.sql(sql)
        except v7_backup.BackupError as exc:
            raise SqlFailed(str(exc)) from exc

    def read(self, sql: str):
        try:
            return json.loads(self.run("BEGIN READ ONLY;\n" + sql + "\nROLLBACK;\n"))
        except SqlFailed as exc:
            raise MigrateError(f"đọc DB lỗi: {exc}") from exc

    def state(self) -> dict | None:
        """Các dòng của bảng ghi theo tên file; None khi DB chưa có bảng."""
        if not self.read("SELECT to_json(to_regclass('sokhach.customer') IS NOT NULL);"):
            raise MigrateError("DB không có schema sokhach của V7")
        if not self.read("SELECT to_json(to_regclass('sokhach.schema_migration') IS NOT NULL);"):
            return None
        return self.read(
            "SELECT coalesce(json_object_agg(file_name, json_build_object('sha256', sha256, 'applied_at', applied_at, "
            "'applied_by', applied_by, 'before_table', before_table)), '{}'::json) FROM sokhach.schema_migration;")


def load(root: Path, name: str) -> tuple[str, str]:
    """Nội dung (đọc một lần, đúng các byte được băm) và SHA-256 của một file migration."""
    if not NAME.fullmatch(name):
        raise MigrateError(f"tên file không phải migration V7 (YYYY-MM-DD-v7-<tên>.sql): {name!r}")
    try:
        data = (root / name).read_bytes()
    except OSError as exc:
        raise MigrateError(f"không đọc được {name}: {exc}") from exc
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise MigrateError(f"{name} không phải UTF-8") from exc
    return text, hashlib.sha256(data).hexdigest()


def migration_files(root: Path) -> dict[str, str]:
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(root.glob("*.sql")) if NAME.fullmatch(p.name)}


def classify(files: dict[str, str], rows: dict[str, dict]) -> list[tuple[str, str, bool]]:
    """(tên, trạng thái, cần xem) cho mọi file trong thư mục và mọi dòng trong bảng."""
    newest = max((date_of(name) for name in rows), default="")
    out = []
    for name in sorted(files.keys() | rows.keys()):
        row = rows.get(name)
        if name not in files:
            out.append((name, "KHÔNG CÒN FILE", True))
        elif row is None:
            out.append((name, "chưa ghi, cũ hơn file đã ghi" if date_of(name) < newest else "chưa áp", date_of(name) >= newest))
        elif row["sha256"] != files[name]:
            out.append((name, "ĐÃ SỬA sau khi áp", True))
        elif row["before_table"]:
            out.append((name, "có trước bảng", False))
        else:
            out.append((name, f"đã áp {row['applied_at']} ({row['applied_by']})", False))
    return out


def status(db: Db, root: Path) -> int:
    rows = db.state()
    if rows is None:
        print(f"DB {db.name} chưa có bảng sokhach.schema_migration: áp {BOOTSTRAP} trước.")
        return 1
    lines = classify(migration_files(root), rows)
    counts: dict[str, int] = {}
    for name, state, attention in lines:
        key = state.split(" 20")[0] if state.startswith("đã áp") else state
        counts[key] = counts.get(key, 0) + 1
        if attention or state.startswith("chưa ghi"):
            print(f"{state:32} {name}")
    print(f"{len(lines)} file: " + ", ".join(f"{n} {k}" for k, n in sorted(counts.items())))
    return 1 if any(attention for _, _, attention in lines) else 0


def check_order(name: str, rows: dict[str, dict], files: dict[str, str], allow: bool) -> None:
    if name == BOOTSTRAP or allow:
        return
    newest = max((date_of(n) for n in rows), default="")
    if date_of(name) < newest:
        raise MigrateError(f"{name} cũ hơn file đã ghi mới nhất (ngày {newest}): chạy lại file cũ kéo hàm về bản cũ. "
                           "Thật cần thì thêm --sai-thu-tu.")
    before = [n for n in files if n < name and n not in rows and date_of(n) >= newest]
    if before:
        raise MigrateError(f"còn file chưa áp đứng trước: {', '.join(before)}. Áp theo thứ tự, hoặc thêm --sai-thu-tu.")


def check_backup_dir(folder: str) -> Path:
    path = Path(folder).expanduser().resolve()
    if path.exists() and (not path.is_dir() or any(path.iterdir())):
        raise MigrateError(f"thư mục sao lưu phải mới hoặc trống: {path}")
    return path


def take_backup(db: Db, folder: Path | None) -> dict:
    if folder is None:
        raise MigrateError("thiếu --backup-dir: phải sao lưu trước khi ghi")
    try:
        v7_backup.backup(folder, db.pg)
        manifest = v7_backup.verify(folder)
    except v7_backup.BackupError as exc:
        raise MigrateError(f"sao lưu lỗi, chưa áp gì: {exc}") from exc
    print(f"SAO LƯU đọc lại được: dump SHA-256 {manifest['dump_sha256'][:16]}…")
    return manifest


def same_totals(db: Db, before: dict) -> bool:
    """Đối soát tổng còn nợ từng sổ với lúc sao lưu (DEPLOY-CLAUDE-01 (3)); chỉ in số đếm và tên bảng, không in tiền."""
    try:
        with v7_backup.Snapshot(db.pg) as snapshot:
            after = v7_backup.database_state(snapshot)
    except v7_backup.BackupError as exc:
        raise Changed(f"đã áp nhưng không đọc được tổng sau khi áp: {exc}") from exc
    differences = v7_backup.compare(before, after)
    totals = [d for d in differences if d.startswith("customer_totals.")]
    tables = [d.split(":")[0] for d in differences if not d.startswith("customer_totals.")]
    print(f"TỔNG KHÁCH trước/sau: {'trùng' if not totals else f'LỆCH {len(totals)} sổ'} ({len(after['customer_totals'])} sổ)"
          + (f"; số dòng đổi: {', '.join(tables)}" if tables else "; số dòng các bảng trùng"))
    return not totals


def record_sql(name: str, digest: str, by: str, note: str | None) -> str:
    return ("SET LOCAL ROLE sokhach_owner;\n"
            "INSERT INTO sokhach.schema_migration(file_name, sha256, applied_at, applied_by, note) VALUES "
            f"({literal(name)}, {literal(digest)}, clock_timestamp(), {literal(by)}, {literal(note)});\n")


def checker_script(db: Db, loader_role: str) -> str:
    """Checker kèm biến; đọc trước khi sao lưu để thiếu file thì từ chối sớm."""
    try:
        manifest = json.dumps(json.loads(MANIFEST.read_text(encoding="utf-8")), separators=(",", ":"), ensure_ascii=True)
        checker = CHECKER.read_text(encoding="utf-8")
    except (OSError, ValueError) as exc:
        raise MigrateError(f"không đọc được checker hoặc bảng băm: {exc}") from exc
    # Đối số của \set trong '…': '' là dấu nháy, \\ là dấu \. Bảng băm đi qua stdin nên không cần chép ra /tmp.
    return (f"\\set db_v7 {db.name}\n\\set loader_role {loader_role}\n"
            "\\set manifest_json '" + manifest.replace("\\", "\\\\").replace("'", "''") + "'\n" + checker)


def run_checker(db: Db, script: str) -> bool:
    # Checker đóng khi lỗi: mục nào sai (kể cả lệch bảng băm catalog) là RAISE, nên psql thoát 0 nghĩa là đạt hết.
    try:
        db.run(script)
    except SqlFailed as exc:
        print(f"CHECKER ĐỎ: {exc}")
        return False
    print(f"CHECKER đạt: {CHECKER.name}, gồm so catalog với {MANIFEST.name} của bản này")
    return True


def apply(db: Db, name: str, *, by: str, backup_dir: str | None, loader_role: str, note: str | None = None,
          expect_sha: str | None = None, out_of_order: bool = False, dry_run: bool = False, staging: bool = False,
          root: Path = MIGRATIONS) -> int:
    by = free_text(by, "--by", 100)
    note = None if note is None else free_text(note, "--note", 2000)
    if not ROLE.fullmatch(loader_role):
        raise MigrateError(f"--loader-role không hợp lệ: {loader_role!r}")
    if staging and "staging" not in db.name:
        raise MigrateError(f"--ban-thu chỉ áp lên DB bản thử (tên có chữ staging), không phải {db.name}")
    if staging and backup_dir is not None:
        raise MigrateError("--ban-thu không sao lưu, bỏ --backup-dir: DB bản thử làm lại được từ bản sao lưu của máy thật")
    text, digest = load(root, name)
    if expect_sha is not None and expect_sha != digest:
        raise MigrateError(f"SHA-256 của {name} là {digest}, khác --sha256 {expect_sha}")
    commit_at, why = single_block(text)
    rows = db.state()
    if rows is None and name != BOOTSTRAP:
        raise MigrateError(f"DB {db.name} chưa có bảng sokhach.schema_migration: áp {BOOTSTRAP} trước")
    rows = rows or {}
    row = rows.get(name)
    if row is not None:
        if row["sha256"] == digest:
            when = "có trước bảng" if row["before_table"] else f"lúc {row['applied_at']} bởi {row['applied_by']}"
            raise MigrateError(f"{name} đã áp ({when}): không chạy lại")
        raise MigrateError(f"{name} đã sửa sau khi áp: SHA lúc áp {row['sha256'][:16]}…, file bây giờ {digest[:16]}…")
    check_order(name, rows, migration_files(root), out_of_order)
    checker = checker_script(db, loader_role)
    if backup_dir is None and not dry_run and not staging:
        raise MigrateError("thiếu --backup-dir: phải sao lưu trước khi áp")
    folder = check_backup_dir(backup_dir) if backup_dir is not None else None
    print(f"DB {db.name} · file {name} · SHA-256 {digest}")
    print("cách chạy: " + ("một giao dịch, dòng ghi bảng chèn trước COMMIT cuối" if commit_at is not None
                           else f"chạy nguyên văn rồi ghi bảng sau ({why})"))
    skipped = "(bản thử: không sao lưu, không đối soát tổng khách)" if staging else "(dry-run: không)"
    print(f"sao lưu: {folder or skipped} · checker: {CHECKER.name}, loader {loader_role}")
    if dry_run:
        print("DRY-RUN: không sao lưu, không ghi.")
        return 0
    before = None if staging else take_backup(db, folder)
    record = record_sql(name, digest, by, note)
    started = time.monotonic()
    if commit_at is not None:
        try:
            db.run(PREAMBLE + text[:commit_at] + record + text[commit_at:])
        except SqlFailed as exc:
            raise MigrateError(f"migration lỗi, giao dịch đã lùi: {exc}") from exc
    else:
        try:
            db.run(PREAMBLE + text)
        except SqlFailed as exc:
            raise Changed(f"file không một khối chạy lỗi giữa chừng, DB có thể đã đổi một phần: {exc}") from exc
        try:
            db.run("BEGIN;\n" + record + "COMMIT;\n")
        except SqlFailed as exc:
            raise Changed(f"file đã chạy nhưng ghi bảng lỗi: {exc}") from exc
    print(f"ĐÃ ÁP {name} ({round((time.monotonic() - started) * 1000)} ms), đã ghi bảng")
    if before is None:  # bản thử: chỉ checker
        return 0 if run_checker(db, checker) else 3
    totals_ok = same_totals(db, before)
    return 0 if run_checker(db, checker) and totals_ok else 3


def rollback(db: Db, name: str, *, backup_dir: str | None, out_of_order: bool = False, dry_run: bool = False,
             root: Path = MIGRATIONS) -> int:
    _, digest = load(root, name)
    rb_name = name[:-4] + ".rollback.sql"
    try:
        rb_text = (root / rb_name).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise MigrateError(f"không đọc được {rb_name}: {exc}") from exc
    commit_at, why = single_block(rb_text)
    if commit_at is None:
        raise MigrateError(f"{rb_name} không phải một khối BEGIN … COMMIT ({why}): lùi tay theo runbook")
    rows = db.state() or {}
    row = rows.get(name)
    if row is None:
        raise MigrateError(f"{name} chưa ghi trong bảng: không lùi bằng lệnh này")
    if row["sha256"] != digest:
        raise MigrateError(f"{name} đã sửa sau khi áp: không lùi bằng file bây giờ")
    later = sorted(n for n, r in rows.items() if not r["before_table"] and n != name
                   and (row["before_table"] or r["applied_at"] > row["applied_at"]))
    if later and name != BOOTSTRAP and not out_of_order:
        raise MigrateError(f"còn file áp sau {name}: {', '.join(later)}. Lùi các file đó trước, hoặc thêm --sai-thu-tu.")
    if backup_dir is None and not dry_run:
        raise MigrateError("thiếu --backup-dir: phải sao lưu trước khi lùi")
    folder = check_backup_dir(backup_dir) if backup_dir is not None else None
    print(f"DB {db.name} · lùi {name} bằng {rb_name} · sao lưu: {folder or '(dry-run: không)'}")
    if dry_run:
        print("DRY-RUN: không sao lưu, không ghi.")
        return 0
    take_backup(db, folder)
    # Lùi file tạo bảng thì bảng mất cùng dòng; file khác xóa đúng dòng của nó, không có dòng thì lùi cả giao dịch.
    forget = "" if name == BOOTSTRAP else (
        "SET LOCAL ROLE sokhach_owner;\nDO $v7_migrate$ BEGIN DELETE FROM sokhach.schema_migration WHERE file_name = "
        f"{literal(name)} AND sha256 = {literal(digest)}; IF NOT FOUND THEN RAISE EXCEPTION 'MIGRATION_NOT_RECORDED'; "
        "END IF; END $v7_migrate$;\n")
    try:
        db.run(PREAMBLE + rb_text[:commit_at] + forget + rb_text[commit_at:])
    except SqlFailed as exc:
        raise MigrateError(f"rollback lỗi, giao dịch đã lùi: {exc}") from exc
    print(f"ĐÃ LÙI {name}, đã xóa dòng. Lùi code về release trước rồi chạy checker của release đó.")
    return 0


def ghi_bu(db: Db, list_path: Path, *, by: str, dry_run: bool = False, root: Path = MIGRATIONS) -> int:
    by = free_text(by, "--by", 100)
    try:
        spec = json.loads(list_path.read_text(encoding="utf-8"))
        entries = [(item["file"], item["bang_chung"]) for item in spec["da_ap"]]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise MigrateError(f"danh sách ghi bù hỏng: {exc}") from exc
    names = [name for name, _ in entries]
    if len(set(names)) != len(names) or BOOTSTRAP in names:
        raise MigrateError("danh sách ghi bù có file trùng hoặc có file tạo bảng")
    values = []
    for name, evidence in entries:
        _, digest = load(root, name)
        note = free_text("có trước bảng; " + str(evidence), f"bằng chứng của {name}", 2000)
        values.append(f"({literal(name)}, {literal(digest)}, NULL, {literal(by)}, true, {literal(note)})")
    rows = db.state()
    if rows is None:
        raise MigrateError(f"DB {db.name} chưa có bảng sokhach.schema_migration: áp {BOOTSTRAP} trước")
    already = sorted(set(names) & rows.keys())
    if already:
        raise MigrateError(f"đã có dòng cho {len(already)} file (ví dụ {already[0]}): không ghi bù lại")
    print(f"DB {db.name} · ghi bù {len(values)} file có trước bảng (không chạy lại file nào)")
    if dry_run:
        print("DRY-RUN: không ghi.")
        return 0
    try:
        db.run("BEGIN;\nSET LOCAL ROLE sokhach_owner;\nINSERT INTO sokhach.schema_migration"
               "(file_name, sha256, applied_at, applied_by, before_table, note) VALUES\n" + ",\n".join(values) + ";\nCOMMIT;\n")
    except SqlFailed as exc:
        raise MigrateError(f"ghi bù lỗi, giao dịch đã lùi: {exc}") from exc
    print(f"ĐÃ GHI BÙ {len(values)} file")
    return 0


def main(argv=None, *, prefix=(), env=None, root: Path = MIGRATIONS) -> int:
    reconfigure = getattr(sys.stdout, "reconfigure", None)
    if reconfigure:
        reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Áp migration V7 có ghi bảng sokhach.schema_migration (MIGRATION-GHI).")
    sub = parser.add_subparsers(dest="command", required=True)
    for command in ("status", "apply", "rollback", "ghi-bu"):
        p = sub.add_parser(command)
        p.add_argument("--db", required=True, help="tên DB V7, ví dụ webdebit_v7")
        if command == "status":
            continue
        if command != "rollback":
            p.add_argument("--by", required=True, help="người áp, ghi vào bảng")
        p.add_argument("--dry-run", action="store_true", help="chỉ đọc DB và in kế hoạch")
        if command in ("apply", "rollback"):
            p.add_argument("file", help="tên file trong cong-no-web-handoff/tools/migrations")
            p.add_argument("--backup-dir", help="thư mục mới hoặc trống cho bản sao lưu trước khi ghi")
            p.add_argument("--sai-thu-tu", action="store_true", help="cho áp/lùi khác thứ tự (chỉ khi đã hiểu vì sao)")
        if command == "apply":
            p.add_argument("--sha256", help="SHA-256 phải khớp (lấy từ git show <sha>:<file> | sha256sum)")
            p.add_argument("--note", help="ghi chú vào bảng")
            p.add_argument("--loader-role", default="v7_loader", help="role loader cho checker")
            p.add_argument("--ban-thu", action="store_true",
                           help="DB bản thử (tên có chữ staging): không sao lưu, không đối soát tổng khách")
        if command == "ghi-bu":
            p.add_argument("--list", default=str(GHI_BU), help="danh sách JSON các file có trước bảng")
    args = parser.parse_args(argv)
    try:
        db = Db(args.db, prefix=prefix, env=env)
        if args.command == "status":
            return status(db, root)
        if args.command == "apply":
            if args.sha256 is not None and not SHA.fullmatch(args.sha256):
                raise MigrateError("--sha256 phải là 64 chữ hex thường")
            return apply(db, args.file, by=args.by, backup_dir=args.backup_dir, loader_role=args.loader_role,
                         note=args.note, expect_sha=args.sha256, out_of_order=args.sai_thu_tu, dry_run=args.dry_run,
                         staging=args.ban_thu, root=root)
        if args.command == "rollback":
            return rollback(db, args.file, backup_dir=args.backup_dir, out_of_order=args.sai_thu_tu,
                            dry_run=args.dry_run, root=root)
        return ghi_bu(db, Path(args.list), by=args.by, dry_run=args.dry_run, root=root)
    except MigrateError as exc:
        print(f"TỪ CHỐI: {exc}")
        return 2
    except Changed as exc:
        print(f"CẦN XEM: {exc}")
        return 3


if __name__ == "__main__":
    sys.exit(main())
