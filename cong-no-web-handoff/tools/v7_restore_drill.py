#!/usr/bin/env python3
"""Diễn tập phục hồi bản sao lưu V7 trên PC kéo bản sao (PHUC-HOI-THU-01, specs/v7-phuc-hoi-thu.md). Stdlib only.

Đi đúng đường dựng lại khi `hao` chết (docs/rebuild-hao.md mục A và D): lấy bản dữ liệu mới nhất PC đã kéo (bản ngày hay bản
giờ) cùng gói cấu hình mới nhất, kiểm SHA-256, giải mã bằng khóa age của PC, rồi nạp vào một PostgreSQL 18 dùng một lần trong
Docker (`--network none`, dữ liệu trên tmpfs, nhãn `codex.test`): role từ `globals.sql`, DB theo `databases.txt`,
`v7_backup.py restore` (số dòng mọi bảng và tổng nợ từng khách bằng MANIFEST.json), rồi `v7_post_deploy_check.sql` của commit
có bảng băm catalog khớp bản vừa phục hồi (dò lịch sử `main` theo cha thứ nhất). Container và thư mục giải mã luôn bị xóa.

Kết quả chỉ có trạng thái, bước, tên bản, số đếm (không tên khách, không số tiền): một dòng trong `restore-drill.log` cạnh bản
đã kéo, và một dòng JSON gửi lên `hao` qua khóa SSH chỉ chạy được lệnh nhận báo cáo. Máy canh (`v7_restore_watch.py`) báo nhóm
sao lưu khi không có lượt ĐẠT trong 8 ngày hoặc lượt gần nhất hỏng. Task Scheduler gọi mỗi ngày; chỉ chạy thật khi lượt ĐẠT gần
nhất đã quá `--every-days` hay lượt gần nhất hỏng. Docker không chạy thì là BỎ QUA (SKIP), không giải mã gì.
"""
from __future__ import annotations

import argparse
import contextlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # `python -I` không tự thêm thư mục của script
import v7_backup as backup

NO_WINDOW = backup.NO_WINDOW
VN = backup.VN
# Cùng ảnh PostgreSQL 18.6 ghim của harness (pg_v7_harness.IMAGE), nơi sinh bảng băm catalog; test giữ hai chỗ bằng nhau.
IMAGE = "postgres:18.6@sha256:74935e72241653ca55e0414067e6d8763aceb8a810eb51b452253ec3dcfc4336"
DATA = re.compile(r"v7-(?:hourly-)?([0-9]{8}-[0-9]{6})\.tar\.age\Z")
CONFIG = re.compile(r"v7-config-([0-9]{8}-[0-9]{6})\.tar\.age\Z")
CHECKSUM = re.compile(r"([0-9a-f]{64})  (\S+)\n\Z")
LABEL = re.compile(r"[a-z0-9][a-z0-9-]{0,31}\Z")
LOCALE = re.compile(r"[A-Za-z0-9_.@-]{1,64}\Z")
ACL_ITEM = re.compile(r"([A-Za-z_][A-Za-z0-9_]{0,62}|)=([CTc*]*)/[A-Za-z_][A-Za-z0-9_]{0,62}\Z")
PRIVILEGES = {"C": "CREATE", "T": "TEMPORARY", "c": "CONNECT"}
LOG = "restore-drill.log"
LOG_LINE = re.compile(r"(\S+) (PASS|FAIL|SKIP) ")
MANIFEST_PATH = "cong-no-web-handoff/tools/v7_catalog_manifest.json"
CHECKER_PATH = "cong-no-web-handoff/tools/v7_post_deploy_check.sql"
CATALOG_PARTS = ("functions", "views", "triggers", "indexes", "constraints")
READY = "PostgreSQL init process complete; ready for start up."
GLOBALS_OK = 'role "postgres" already exists'   # pg_dumpall luôn tạo lại postgres; rebuild-hao.md bước 14 cũng bỏ qua dòng này


class StepError(RuntimeError):
    def __init__(self, step: str, detail: str):
        super().__init__(detail)
        self.step = step


def run(argv: list, *, input: bytes | None = None, timeout: float = 300) -> subprocess.CompletedProcess:
    """Một lệnh ngắn, không bật cửa sổ console dưới pythonw. Không khởi chạy được là 127, hết giờ là 124."""
    try:
        return subprocess.run([str(arg) for arg in argv], input=input, capture_output=True, timeout=timeout,
                              check=False, creationflags=NO_WINDOW)
    except subprocess.TimeoutExpired:
        return subprocess.CompletedProcess(argv, 124, b"", b"timed out")
    except OSError as exc:
        return subprocess.CompletedProcess(argv, 127, b"", str(exc).encode("utf-8", "replace"))


def text(data: bytes | None, tail: int = 400) -> str:
    return " ".join((data or b"").decode("utf-8", "replace").split())[-tail:]


def newest(folders: list[Path], pattern: re.Pattern) -> Path | None:
    """Bản mới nhất theo dấu giờ trong tên (giờ VN ở cả bản ngày lẫn bản giờ), chỉ bản đã có `.sha256` đi kèm."""
    best: tuple[str, Path] | None = None
    for folder in folders:
        if not folder.is_dir():
            continue
        for entry in folder.iterdir():
            match = pattern.fullmatch(entry.name)
            if match and entry.is_file() and (folder / f"{entry.name}.sha256").is_file() and (best is None or match[1] > best[0]):
                best = (match[1], entry)
    return best[1] if best else None


def check_sum(path: Path) -> None:
    raw = (path.parent / f"{path.name}.sha256").read_bytes().decode("ascii", "replace")
    match = CHECKSUM.fullmatch(raw)
    if not match or match[2] != path.name:
        raise StepError("checksum", f"bad checksum file {path.name}.sha256")
    if backup.sha256(path) != match[1]:
        raise StepError("checksum", f"SHA-256 MISMATCH {path.name}")


def decrypt(args, source: Path, target: Path, runner: Callable) -> None:
    result = runner([args.age, "--decrypt", "-i", args.identity, "-o", target, source], timeout=600)
    if result.returncode:
        raise StepError("decrypt", f"age {source.name}: {text(result.stderr)}")


def extract_backup(tar_path: Path, work: Path) -> Path:
    """Thư mục `work/v7-<giờ>` đã giải nén. Chỉ nhận `v7-<giờ>/MANIFEST.json` và `v7-<giờ>/sokhach.dump`, tự ghi từng file: không đường dẫn lạ, không liên kết."""
    found: dict[str, str] = {}
    with tarfile.open(tar_path, mode="r:") as archive:
        for member in archive:
            top, _, name = member.name.partition("/")
            if not backup.STAMP.fullmatch(top) or "/" in name or (found and top not in found.values()):
                raise StepError("verify", "unexpected member in backup archive")
            if not name and member.isdir():
                continue
            if name not in (backup.MANIFEST, backup.DUMP) or not member.isreg() or name in found:
                raise StepError("verify", "unexpected member in backup archive")
            (work / top).mkdir(exist_ok=True)
            source = archive.extractfile(member)
            if source is None:
                raise StepError("verify", "unreadable member in backup archive")
            with source, (work / top / name).open("xb") as target:
                shutil.copyfileobj(source, target)
            found[name] = top
    if set(found) != {backup.MANIFEST, backup.DUMP}:
        raise StepError("verify", "backup archive lacks MANIFEST.json or sokhach.dump")
    return work / found[backup.DUMP]


def read_config(tar_path: Path) -> dict[str, str]:
    wanted, found = ("globals.sql", "databases.txt"), {}
    with tarfile.open(tar_path, mode="r:") as archive:
        for member in archive:
            name = member.name.partition("/")[2]
            source = archive.extractfile(member) if member.isreg() and name in wanted else None
            if source is not None:
                found[name] = source.read().decode("utf-8")
    if set(found) != set(wanted):
        raise StepError("verify", "config archive lacks globals.sql or databases.txt")
    return found


def database_sql(databases: str, name: str) -> str:
    """CREATE DATABASE và quyền cấp DB theo dòng của `databases.txt` (chủ, mã hóa, locale, datacl), như rebuild-hao.md bước 15."""
    rows = [line.split("|") for line in databases.splitlines() if line.split("|")[0] == name]
    if len(rows) != 1 or len(rows[0]) != 7:
        raise StepError("database", f"databases.txt has no single 7-field row for {name}")
    _, owner, encoding, collate, ctype, provider, acl = rows[0]
    if not backup.DB_NAME.fullmatch(owner) or not re.fullmatch(r"[A-Z0-9_]{1,20}", encoding) \
            or not LOCALE.fullmatch(collate) or not LOCALE.fullmatch(ctype):
        raise StepError("database", "databases.txt row has unexpected owner/encoding/locale")
    if provider != "c":
        raise StepError("database", f"locale provider {provider!r} not supported (libc only)")
    lines = [f'CREATE DATABASE "{name}" OWNER "{owner}" TEMPLATE template0 ENCODING \'{encoding}\' LOCALE_PROVIDER libc '
             f"LC_COLLATE '{collate}' LC_CTYPE '{ctype}';"]
    if acl:   # rỗng là quyền mặc định (PUBLIC CONNECT, TEMPORARY): không đổi gì
        if not (acl.startswith("{") and acl.endswith("}")):
            raise StepError("database", "databases.txt acl is not an aclitem[]")
        lines.append(f'REVOKE ALL ON DATABASE "{name}" FROM PUBLIC;')
        for item in filter(None, acl[1:-1].split(",")):
            match = ACL_ITEM.fullmatch(item)
            if not match:
                raise StepError("database", "databases.txt acl item not understood")
            privileges = [PRIVILEGES[flag] for flag in match[2] if flag in PRIVILEGES]
            if match[1] != owner and privileges:
                grantee = f'"{match[1]}"' if match[1] else "PUBLIC"
                lines.append(f'GRANT {", ".join(privileges)} ON DATABASE "{name}" TO {grantee};')
    return "\n".join(lines) + "\n"


def docker_exec(args, container: str, *command) -> list:
    return [args.docker, "exec", "-i", "--env", "PGUSER=postgres", "--env", "PGCLIENTENCODING=UTF8", container, *command]


def psql(args, container: str, database: str, sql: str, runner: Callable, *extra, stop: bool = True) -> subprocess.CompletedProcess:
    stop_flag = ["-v", "ON_ERROR_STOP=1"] if stop else []
    return runner(docker_exec(args, container, "psql", "-X", "-q", "-At", *stop_flag, *extra, "-d", database, "-f", "-"),
                  input=sql.encode("utf-8"), timeout=300)


def start_container(args, name: str, runner: Callable, sleep: Callable = time.sleep) -> None:
    started = runner([args.docker, "run", "--detach", "--name", name, "--label", "codex.test=webdebit-restore-drill",
                      "--network", "none", "--tmpfs", "/var/lib/postgresql:rw,size=2g",
                      "--env", "POSTGRES_HOST_AUTH_METHOD=trust", args.image], timeout=600)
    if started.returncode:
        raise StepError("docker", f"docker run: {text(started.stderr)}")
    deadline, marker = time.monotonic() + 180, False
    while time.monotonic() < deadline:   # dòng init xong đi trước lần khởi động lại cuối: chờ thêm pg_isready
        if not marker:
            logs = runner([args.docker, "logs", name], timeout=30)
            marker = READY in (logs.stdout + logs.stderr).decode("utf-8", "replace")
        if marker and runner([args.docker, "exec", name, "pg_isready", "-U", "postgres"], timeout=30).returncode == 0:
            return
        sleep(0.5)
    raise StepError("docker", "PostgreSQL in container not ready within 180 s")


def apply_globals(args, container: str, sql: str, runner: Callable) -> None:
    result = psql(args, container, "postgres", sql, runner, stop=False)
    bad = [line for line in result.stderr.decode("utf-8", "replace").splitlines() if "ERROR:" in line and GLOBALS_OK not in line]
    if result.returncode or bad:
        raise StepError("globals", " ".join((bad[0] if bad else text(result.stderr)).split())[:300])


def restore(args, container: str, folder: Path) -> tuple[int, int]:
    """`v7_backup.restore` như khi dựng lại; báo cáo của nó có id khách và tổng nợ nên chỉ giữ dòng tổng."""
    pg = backup.Pg(prefix=docker_exec(args, container), env={k: v for k, v in os.environ.items() if not k.startswith("PG")})
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        code = backup.restore(folder, args.db_name, pg)
    lines = output.getvalue().splitlines()
    summary = re.fullmatch(r"([0-9]+) tables; ([0-9]+) customers", lines[1]) if len(lines) > 1 else None
    if code or lines[0:1] != ["MATCH"] or not summary:
        raise StepError("restore", f"MISMATCH: {max(len(lines) - 1, 0)} differences against MANIFEST.json")
    return int(summary[1]), int(summary[2])


def git(args, runner: Callable, *command) -> str:
    result = runner([args.git, "-C", args.repo, *command], timeout=120)
    if result.returncode:
        raise StepError("catalog", f"git {command[0]}: {text(result.stderr)}")
    return result.stdout.decode("utf-8")


def same_catalog(manifest: dict, catalog: dict) -> bool:
    return manifest.get("level") == catalog.get("level") and all(
        manifest.get(part, {}) == catalog.get(part, {}) for part in CATALOG_PARTS)


def match_commit(args, catalog: dict, runner: Callable) -> tuple[str, str]:
    """(commit, bảng băm) mới nhất trên `--ref` mà bảng băm bằng catalog của bản đã phục hồi.

    `git log --first-parent -- <bảng băm>` liệt kê các commit đổi bảng băm, mới trước. Bảng băm của commit thứ k giữ nguyên tới
    trước commit đổi kế tiếp, nên checker mới nhất hợp với bản là cha thứ nhất của commit đổi kế tiếp (hoặc chính `--ref`).
    Migration áp tay sau giờ của bản (rebuild-hao.md D13b) vì vậy không làm lượt này đỏ."""
    if args.fetch:   # chỉ cập nhật ref theo dõi; không được thì dùng ref đang có
        runner([args.git, "-C", args.repo, "fetch", "--quiet", "origin", "+refs/heads/main:refs/remotes/origin/main"], timeout=180)
    changes = git(args, runner, "log", "--first-parent", "--format=%H", "-n", "400", args.ref, "--", MANIFEST_PATH).split()
    later = None
    for sha in changes:
        if same_catalog(json.loads(git(args, runner, "show", f"{sha}:{MANIFEST_PATH}")), catalog):
            commit = git(args, runner, "rev-parse", "--verify", f"{later}~1^{{commit}}" if later else f"{args.ref}^{{commit}}").strip()
            return commit, git(args, runner, "show", f"{commit}:{MANIFEST_PATH}")
        later = sha
    newest_manifest = json.loads(git(args, runner, "show", f"{changes[0]}:{MANIFEST_PATH}")) if changes else {}
    differ = {part: sorted(key for key in newest_manifest.get(part, {}).keys() | catalog.get(part, {}).keys()
                           if newest_manifest.get(part, {}).get(key) != catalog.get(part, {}).get(key)) for part in CATALOG_PARTS}
    # Tên hàm/view/chỉ mục là lược đồ công khai trong repo, không phải dữ liệu; chi tiết này chỉ ghi ở log của PC.
    raise StepError("catalog", f"catalog matches none of {len(changes)} manifests on {args.ref}; newest differs: "
                    + "; ".join(f"{part} {len(keys)} ({', '.join(keys[:3])}{', ...' if len(keys) > 3 else ''})"
                                for part, keys in differ.items() if keys))


def run_checker(args, container: str, commit: str, manifest: str, customers: int, runner: Callable) -> None:
    checker = git(args, runner, "show", f"{commit}:{CHECKER_PATH}")
    copied = runner([args.docker, "exec", "-i", container, "sh", "-c", "cat > /tmp/v7_catalog_manifest.json"],
                    input=manifest.encode("utf-8"), timeout=60)
    if copied.returncode:
        raise StepError("checker", f"copy manifest: {text(copied.stderr)}")
    result = psql(args, container, args.db_name, checker, runner, "-v", f"db_v7={args.db_name}", "-v", f"loader_role={args.loader_role}",
                  "-v", "manifest=/tmp/v7_catalog_manifest.json", "-v", f"expect_customers={customers}")
    if result.returncode:
        errors = [line for line in result.stderr.decode("utf-8", "replace").splitlines() if "ERROR" in line]
        raise StepError("checker", " ".join((errors[-1] if errors else text(result.stderr)).split())[:300])


def execute(args, runner: Callable = run, sleep: Callable = time.sleep) -> tuple[dict, str]:
    """(kết quả gửi đi được, chi tiết lỗi chỉ ghi ở PC). Không ném lỗi; dọn container và thư mục giải mã trong mọi trường hợp."""
    started = time.monotonic()
    result: dict = {"status": "FAIL", "step": "pick", "archive": None, "backup_at": None, "config": None,
                    "tables": None, "customers": None, "checker": None}
    detail, work, container = "", None, None
    try:
        data = newest([args.pulled, args.hourly], DATA)
        config = newest([args.pulled], CONFIG)
        if data is None or config is None:
            raise StepError("pick", "no pulled data archive or config archive with .sha256")
        result.update(archive=data.name, config=config.name, step="docker")
        if runner([args.docker, "info", "--format", "{{.ServerVersion}}"], timeout=60).returncode:
            result["status"], detail = "SKIP", "Docker daemon not reachable"
            return result, detail
        result["step"] = "checksum"
        check_sum(data)
        check_sum(config)
        work = Path(tempfile.mkdtemp(prefix="webdebit-restore-drill-"))   # %TEMP% của user, xóa ở finally
        result["step"] = "decrypt"
        decrypt(args, data, work / "data.tar", runner)
        decrypt(args, config, work / "config.tar", runner)
        result["step"] = "verify"
        folder = extract_backup(work / "data.tar", work)
        result["backup_at"] = backup.verify(folder)["created_at_vn"]
        backup.verify_config(work / "config.tar")
        settings = read_config(work / "config.tar")
        result["step"], container = "docker", f"webdebit-restore-drill-{uuid.uuid4().hex[:12]}"
        start_container(args, container, runner, sleep)
        result["step"] = "globals"
        apply_globals(args, container, settings["globals.sql"], runner)
        result["step"] = "database"
        created = psql(args, container, "postgres", database_sql(settings["databases.txt"], args.db_name), runner)
        if created.returncode:
            raise StepError("database", text(created.stderr, 300))
        result["step"] = "restore"
        result["tables"], result["customers"] = restore(args, container, folder)
        result["step"] = "catalog"
        found = psql(args, container, args.db_name, "SELECT sokhach._catalog_manifest();", runner)
        if found.returncode:
            raise StepError("catalog", text(found.stderr, 300))
        commit, manifest = match_commit(args, json.loads(found.stdout), runner)
        result["checker"], result["step"] = commit[:12], "checker"
        run_checker(args, container, commit, manifest, result["customers"], runner)
        result.update(status="PASS", step="done")
    except StepError as exc:
        result["step"], detail = exc.step, str(exc)
    except (backup.BackupError, OSError, ValueError, tarfile.TarError) as exc:
        detail = f"{type(exc).__name__}: {exc}"
    finally:
        problems = []
        if container:
            removed = runner([args.docker, "rm", "--force", "--volumes", container], timeout=120)
            if removed.returncode and b"No such container" not in removed.stderr:
                problems.append(f"docker rm {container}: {text(removed.stderr, 200)}")
        if work is not None:
            shutil.rmtree(work, ignore_errors=True)
            if work.exists():
                problems.append(f"cannot remove {work}")
        if problems:   # bản rõ còn sót trên máy là lỗi, kể cả khi phục hồi đạt
            detail = "; ".join(filter(None, [detail, *problems]))
            if result["status"] == "PASS":
                result.update(status="FAIL", step="cleanup")
        result["seconds"] = round(time.monotonic() - started)
    return result, " ".join(detail.split())[:500]


def history(log: Path) -> tuple[str | None, datetime | None]:
    """(trạng thái lượt gần nhất, giờ lượt ĐẠT gần nhất) theo `restore-drill.log`; dòng hỏng bỏ qua."""
    latest, last_pass = None, None
    with contextlib.suppress(OSError):
        for line in log.read_text(encoding="utf-8").splitlines():
            match = LOG_LINE.match(line)
            if match is None:
                continue
            with contextlib.suppress(ValueError):
                at = datetime.fromisoformat(match[1])
                if at.tzinfo is not None:
                    latest = match[2]
                    last_pass = at if match[2] == "PASS" else last_pass
    return latest, last_pass


def due(latest: str | None, last_pass: datetime | None, now: datetime, every_days: float) -> bool:
    """Lượt gần nhất hỏng thì thử lại ngay hôm sau; BỎ QUA (Docker tắt) không ép thử khi lượt ĐẠT còn mới. Chừa 12 giờ cho giờ chạy xê dịch."""
    return latest == "FAIL" or last_pass is None or now - last_pass >= timedelta(days=every_days) - timedelta(hours=12)


def send_report(args, payload: dict, runner: Callable) -> str:
    """Một dòng JSON vào stdin của lệnh bắt buộc trên `hao` (authorized_keys `command=`, xem runbook). Trả chữ cho log."""
    result = runner([args.ssh, "-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-o", "StrictHostKeyChecking=yes",
                     "-o", "IdentitiesOnly=yes", "-i", args.report_key, f"{args.report_user}@{args.report_host}"],
                    input=(json.dumps(payload, ensure_ascii=True, separators=(",", ":")) + "\n").encode("ascii"), timeout=90)
    return "reported" if result.returncode == 0 else f"report failed ({result.returncode}): {text(result.stderr, 200)}"


def parse_args(argv):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--pulled", required=True, type=Path, help="đích của task kéo bản ngày (bản ngày, gói cấu hình, log)")
    parser.add_argument("--hourly", type=Path, help="đích của task kéo bản giờ (mặc định <pulled>/gio)")
    parser.add_argument("--identity", required=True, type=Path, help="khóa age của PC này")
    parser.add_argument("--repo", required=True, type=Path, help="bản clone repo (bare được) để lấy checker và bảng băm")
    parser.add_argument("--ref", default="refs/remotes/origin/main")
    parser.add_argument("--no-fetch", dest="fetch", action="store_false", help="không git fetch trước khi dò bảng băm")
    parser.add_argument("--label", required=True, help="tên PC trong báo cáo, khớp nhãn của lệnh nhận trên hao")
    parser.add_argument("--db-name", default="webdebit_v7")
    parser.add_argument("--loader-role", default="v7_loader")
    parser.add_argument("--image", default=IMAGE)
    parser.add_argument("--every-days", type=float, default=7)
    parser.add_argument("--force", action="store_true", help="chạy dù chưa tới hạn")
    for tool in ("age", "docker", "git", "ssh"):
        parser.add_argument(f"--{tool}", default=tool)
    parser.add_argument("--report-host")
    parser.add_argument("--report-user")
    parser.add_argument("--report-key", type=Path)
    args = parser.parse_args(argv)
    if not LABEL.fullmatch(args.label):
        parser.error("--label: 1-32 chữ thường, số, gạch ngang")
    if not backup.DB_NAME.fullmatch(args.db_name) or not backup.DB_NAME.fullmatch(args.loader_role):
        parser.error("--db-name/--loader-role must be plain names")
    if len({args.report_host is None, args.report_user is None, args.report_key is None}) != 1:
        parser.error("--report-host, --report-user, --report-key go together")
    args.pulled = args.pulled.expanduser().resolve()
    args.hourly = (args.hourly or args.pulled / "gio").expanduser().resolve()
    return args


def main(argv=None, runner: Callable = run, now: Callable[[], datetime] = lambda: datetime.now(VN),
         sleep: Callable = time.sleep) -> int:
    args = parse_args(argv)
    log = args.pulled / LOG
    latest, last_pass = history(log)
    if not args.force and not due(latest, last_pass, now(), args.every_days):
        print(f"NOT DUE last PASS {last_pass.isoformat(timespec='minutes') if last_pass else '-'}")
        return 0
    result, detail = execute(args, runner, sleep)
    at = now().isoformat(timespec="seconds")
    payload = {"format": 1, "label": args.label, "at": at, **result,
               "last_pass": at if result["status"] == "PASS" else (last_pass.isoformat(timespec="seconds") if last_pass else None)}
    note = send_report(args, payload, runner) if args.report_host else "not reported"
    fields = " ".join(f"{key}={'-' if result[key] is None else result[key]}" for key in
                      ("step", "archive", "backup_at", "config", "tables", "customers", "checker", "seconds"))
    line = f"{at} {result['status']} {fields}" + (f" detail={detail}" if detail else "") + f" | {note}"
    try:
        with log.open("a", encoding="utf-8") as stream:
            stream.write(line + "\n")
    except OSError as exc:
        print(f"ERROR: cannot write {log}: {exc}", file=sys.stderr)
        return 2
    print(line)
    if result["status"] == "FAIL":
        return 2
    return 3 if note.startswith("report failed") else 0


if __name__ == "__main__":
    sys.exit(main())
