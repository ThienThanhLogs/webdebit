"""Bản thử (staging) trên hao: chạy thật `hao-release.sh` và `webdebit-staging-refresh.sh` với lệnh OS giả.

- Bản thử hỏng thì tự quay lại và máy thật không đổi: máy thật từ chối SHA bản thử chưa chạy, không nhận gói, không restart.
- Làm mới DB bản thử chỉ thay DB khi bản phục hồi khớp MANIFEST, không bao giờ đụng DB thật, journal không có số tiền.
Chỉ chạy trên Linux (CI ubuntu, Docker `webdebit-harness-img`), như `DeployAliveTest`: cần symlink và flock thật.
"""

import io
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RELEASE = ROOT / "scripts" / "deploy" / "hao-release.sh"
REFRESH = ROOT / "scripts" / "deploy" / "staging" / "webdebit-staging-refresh.sh"
LINUX = os.name != "nt" and bool(shutil.which("bash")) and bool(shutil.which("flock"))
OLD, NEW = "a" * 40, "b" * 40


def package() -> bytes:
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode="w") as tar:
        info = tarfile.TarInfo("README")
        info.size = 2
        tar.addfile(info, io.BytesIO(b"ok"))
    return data.getvalue()


def stub(folder: Path, name: str, body: str) -> None:
    (folder / name).write_text(body, encoding="utf-8")
    (folder / name).chmod(0o755)


@unittest.skipUnless(LINUX, "script deploy chạy trên Linux (hao, CI ubuntu)")
class StagingDeployTest(unittest.TestCase):
    """Hai máy trên cùng script: bản thử (cổng 8781) và máy thật (cổng 8780), mỗi máy conf, thư mục release, unit riêng."""

    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)
        bin_dir = self.dir / "bin"
        bin_dir.mkdir()
        self.log = self.dir / "restart.log"
        self.machines = {}
        for name, port in (("staging", 8781), ("may-that", 8780)):
            releases = self.dir / name
            (releases / OLD).mkdir(parents=True)
            (releases / OLD / ".release-sha").write_text(OLD + "\n")
            (releases / "current").symlink_to(releases / OLD)
            conf = self.dir / f"{name}.conf"
            conf.write_text(f"RELEASES_DIR={releases}\nCURRENT_LINK={releases}/current\nUNIT={name}.service\n"
                            f"HEALTH_URL=http://127.0.0.1:{port}/api/v7/customers\n")
            self.machines[name] = (releases, conf)
        self.reply = self.dir / "reply.json"
        self.reply.write_text('{"ok":true,"so_dang_dung":242,"hong":[]}')
        self.staging_check = self.dir / "staging-check-code"
        self.staging_check.write_text("200")
        self.live_check = self.dir / "live-check-code"
        self.live_check.write_text("200")
        # curl: kiểm sống luôn 200; kiểm sau deploy của từng máy trả mã trong file riêng (đổi được giữa hai lượt).
        stub(bin_dir, "curl", f'#!/bin/sh\nfor a; do url=$a; done\n'
                              f'case $url in */healthz) printf 200;; '
                              f'*:8781/healthz/sau-deploy*) cat "{self.reply}"; printf "\\n%s" "$(cat "{self.staging_check}")";; '
                              f'*/healthz/sau-deploy*) cat "{self.reply}"; printf "\\n%s" "$(cat "{self.live_check}")";; *) printf 403;; esac\n')
        stub(bin_dir, "systemctl", "#!/bin/sh\nexit 0\n")
        stub(bin_dir, "sleep", "#!/bin/sh\nexit 0\n")
        # sudo -n systemctl restart <unit>: ghi "<unit>:<bản đang trỏ của máy đó>".
        stub(bin_dir, "sudo", f'#!/bin/sh\nfor a; do unit=$a; done\nname=${{unit%.service}}\n'
                              f'echo "$name:$(basename "$(readlink -f "{self.dir}/$name/current")")" >> "{self.log}"\n')
        self.path = f"{bin_dir}:{os.environ['PATH']}"

    def gate(self, staging_conf: Path | None) -> None:
        """Conf máy thật có (hoặc bỏ) dòng STAGING_CONF."""
        conf = self.machines["may-that"][1]
        lines = [line for line in conf.read_text().splitlines() if not line.startswith("STAGING_CONF=")]
        if staging_conf is not None:
            lines.append(f"STAGING_CONF={staging_conf}")
        conf.write_text("\n".join(lines) + "\n")

    def ssh(self, command: str, stdin: bytes = b"") -> subprocess.CompletedProcess:
        """Như khóa SSH forced command: lệnh gửi lên nằm trong SSH_ORIGINAL_COMMAND."""
        return subprocess.run(["bash", str(RELEASE)], input=stdin, capture_output=True, timeout=60, check=False,
                              env={**os.environ, "PATH": self.path, "SSH_ORIGINAL_COMMAND": command,
                                   "WEBDEBIT_DEPLOY_CONF": str(self.machines["may-that"][1]),
                                   "WEBDEBIT_STAGING_CONF": str(self.machines["staging"][1])})

    def running(self, name: str) -> str:
        return (self.machines[name][0] / "current").resolve().name

    def restarts(self) -> list[str]:
        return self.log.read_text().split() if self.log.exists() else []

    def test_staging_failure_rolls_back_staging_and_production_is_untouched(self):
        self.gate(self.machines["staging"][1])
        self.staging_check.write_text("503")
        staged = self.ssh(f"staging deploy {NEW}", package())
        self.assertEqual(staged.returncode, 5, staged.stderr.decode())
        self.assertEqual(self.running("staging"), OLD)
        self.assertIn("kiểm sau deploy thất bại", staged.stderr.decode())

        live = self.ssh(f"deploy {NEW}", package())
        self.assertEqual(live.returncode, 6, live.stderr.decode())
        self.assertIn(f"bản thử chưa chạy {NEW}", live.stderr.decode())
        self.assertEqual(self.running("may-that"), OLD)
        self.assertFalse((self.machines["may-that"][0] / NEW).exists())   # gói không được mở ra trên máy thật
        self.assertFalse((self.machines["may-that"][0] / ".so-dang-dung").exists())
        self.assertEqual(self.restarts(), [f"staging:{NEW}", f"staging:{OLD}"])   # máy thật không restart lần nào

    def test_staging_pass_then_production_takes_the_same_sha(self):
        self.gate(self.machines["staging"][1])
        staged = self.ssh(f"staging deploy {NEW}", package())
        self.assertEqual((staged.returncode, self.running("staging")), (0, NEW), staged.stderr.decode())
        self.assertEqual((self.machines["staging"][0] / ".so-dang-dung").read_text(), "242\n")
        self.assertFalse((self.machines["may-that"][0] / ".so-dang-dung").exists())   # mốc số sổ riêng từng máy

        live = self.ssh(f"deploy {NEW}", package())
        self.assertEqual((live.returncode, self.running("may-that")), (0, NEW), live.stderr.decode())
        self.assertEqual(self.restarts(), [f"staging:{NEW}", f"may-that:{NEW}"])

    def test_current_answers_for_each_machine(self):
        (self.machines["staging"][0] / "current").unlink()
        (self.machines["staging"][0] / NEW).mkdir()
        (self.machines["staging"][0] / NEW / ".release-sha").write_text(NEW + "\n")
        (self.machines["staging"][0] / "current").symlink_to(self.machines["staging"][0] / NEW)
        self.assertEqual(self.ssh("staging current").stdout.decode().strip(), NEW)
        self.assertEqual(self.ssh("current").stdout.decode().strip(), OLD)

    def test_urgent_fix_skips_broken_staging_but_still_checks_production(self):
        """Sửa gấp lúc bản thử hỏng: Deploy hao chạy tay với ô bo_qua_ban_thu gửi `deploy <sha> bo-qua-ban-thu`."""
        self.gate(self.machines["staging"][1])
        self.staging_check.write_text("503")
        self.assertEqual(self.ssh(f"staging deploy {NEW}", package()).returncode, 5)
        live = self.ssh(f"deploy {NEW} bo-qua-ban-thu", package())
        self.assertEqual((live.returncode, self.running("may-that")), (0, NEW), live.stderr.decode())
        self.assertIn(f"BỎ QUA bản thử (sửa gấp): bản thử đang chạy {OLD}", live.stderr.decode())
        self.assertEqual(self.running("staging"), OLD)
        # Máy thật vẫn qua kiểm sau deploy: hỏng thì quay lại như mọi lượt.
        self.live_check.write_text("503")
        newer = "c" * 40
        failed = self.ssh(f"deploy {newer} bo-qua-ban-thu", package())
        self.assertEqual((failed.returncode, self.running("may-that")), (5, NEW), failed.stderr.decode())

    def test_extra_word_is_refused_except_the_urgent_flag_on_production(self):
        for command in (f"deploy {NEW} bat-ky", f"staging deploy {NEW} bo-qua-ban-thu", f"current {NEW} bo-qua-ban-thu"):
            with self.subTest(command=command):
                result = self.ssh(command, package())
                self.assertEqual(result.returncode, 2, result.stderr.decode())
                self.assertIn("tham số không nhận", result.stderr.decode())
        self.assertEqual((self.running("may-that"), self.running("staging")), (OLD, OLD))

    def test_without_the_gate_line_production_deploys_directly(self):
        """Máy thật chưa bật cổng (trước khi cài bản thử, hoặc tạm bỏ dòng STAGING_CONF)."""
        self.gate(None)
        live = self.ssh(f"deploy {NEW}", package())
        self.assertEqual((live.returncode, self.running("may-that")), (0, NEW), live.stderr.decode())
        self.assertEqual(self.running("staging"), OLD)

    def test_missing_staging_install_blocks_production_when_gated(self):
        self.gate(self.dir / "khong-co.conf")
        live = self.ssh(f"deploy {NEW}", package())
        self.assertEqual((live.returncode, self.running("may-that")), (6, OLD), live.stderr.decode())
        self.assertIn("đang chạy: none", live.stderr.decode())


@unittest.skipUnless(LINUX, "script làm mới bản thử chạy trên Linux (hao, CI ubuntu)")
class StagingRefreshTest(unittest.TestCase):
    """runuser, psql, systemctl giả; công cụ phục hồi giả in như `v7_backup.py restore` (MATCH/MISMATCH, rồi từng dòng)."""

    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)
        bin_dir = self.dir / "bin"
        bin_dir.mkdir()
        self.sql_log, self.ctl_log, self.tool_log = self.dir / "sql.log", self.dir / "ctl.log", self.dir / "tool.log"
        stub(bin_dir, "runuser", '#!/bin/sh\n[ "$1 $2 $3" = "-u postgres --" ] || exit 9\nshift 3\nexec "$@"\n')
        # psql giả ghi lại câu SQL; bảng ghi migration của DB X đọc từ file mig/X (không có file: DB/bảng không có),
        # mig/X.loi thì đọc lỗi. Câu đọc quyền DB (nhiều dòng) ghi gọn thành "READ-ACL <điều kiện tên DB nguồn>" và trả các
        # câu GRANT trong file acl (không có file: DB nguồn không có); ANALYZE ghi kèm DB.
        self.mig = self.dir / "mig"
        self.mig.mkdir()
        self.acl = self.dir / "acl"
        self.acl.write_text("GRANT CONNECT ON DATABASE webdebit_v7_staging_moi TO v7_app\n"
                            "GRANT TEMPORARY ON DATABASE webdebit_v7_staging_moi TO PUBLIC\n")
        stub(bin_dir, "psql", (
            '#!/bin/sh\ndb=; sql=\n'
            'while [ $# -gt 0 ]; do case "$1" in -d) db=$2; shift;; -c) sql=$2; shift;; esac; shift; done\n'
            'case "$sql" in\n'
            '  *aclexplode*) echo "READ-ACL $(echo "$sql" | grep -o "datname = .[a-z0-9_]*.")" >> "LOG"\n'
            '    [ -f "GRANTS" ] && cat "GRANTS"; exit 0;;\n'
            '  ANALYZE) echo "ANALYZE -d $db" >> "LOG"; exit 0;;\n'
            'esac\n'
            'printf "%s\\n" "$sql" >> "LOG"\n'
            'case "$sql" in\n'
            '  *pg_database*) [ -f "MIG/webdebit_v7_staging" ] && echo 1 || echo 0;;\n'
            '  *to_regclass*) [ -f "MIG/$db.loi" ] && exit 2; [ -f "MIG/$db" ] && echo t || echo f;;\n'
            '  "SELECT file_name"*) cat "MIG/$db";;\n'
            'esac\nexit 0\n').replace("LOG", str(self.sql_log)).replace("MIG", str(self.mig))
            .replace("GRANTS", str(self.acl)))
        stub(bin_dir, "systemctl", f'#!/bin/sh\necho "$*" >> "{self.ctl_log}"\n')
        self.tool = self.dir / "fake_backup.py"
        self.tool.write_text(
            "import os, sys\n"
            f"open({str(self.tool_log)!r}, 'a').write(' '.join(sys.argv[1:]) + '\\n')\n"
            "mode = os.environ['FAKE_RESTORE']\n"
            "if mode == 'error':\n    print('ERROR: pg_restore failed (1): boom', file=sys.stderr); sys.exit(2)\n"
            "print('MATCH' if mode == 'match' else 'MISMATCH')\n"
            "print('37 tables; 255 customers' if mode == 'match' else 'customer_totals.7: expected=1 actual=2')\n"
            "print('customer_totals.7=123456789')\n"
            "sys.exit(0 if mode == 'match' else 1)\n", encoding="utf-8")
        hourly, daily = self.dir / "hourly", self.dir / "daily"
        for folder, complete in ((hourly / "v7-20261208-220002", True), (hourly / "v7-20261209-230000", False),
                                 (daily / "v7-20261209-024000", True), (daily / "v7-cu", True)):
            folder.mkdir(parents=True)
            if complete:
                (folder / "MANIFEST.json").write_text("{}")
        self.roots = f"{hourly} {daily}"
        self.newest = daily / "v7-20261209-024000"
        self.access_src = self.dir / "access.json"
        # Trang Người dùng của máy thật: một quản lý, một người nhập, có lịch sử.
        self.access_src.write_text(json.dumps({"version": 7, "users": [
            {"login": "quanly@vidu.test", "role": "admin", "name": "Quản lý"},
            {"login": "nguoinhap@vidu.test", "role": "user", "name": "Người nhập"}],
            "history": [{"login": "nguoinhap@vidu.test", "action": "add"}]}))
        self.access_dst = self.dir / "staging" / "access" / "access.json"
        self.env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}", "STAGING_BACKUP_ROOTS": self.roots,
                    "STAGING_BACKUP_TOOL": str(self.tool), "STAGING_ACCESS_SRC": str(self.access_src),
                    "STAGING_ACCESS_DST": str(self.access_dst), "STAGING_LOCK": str(self.dir / "lock"),
                    "STAGING_APP_USER": subprocess.run(["id", "-un"], capture_output=True, text=True, check=True).stdout.strip(),
                    "STAGING_APP_GROUP": subprocess.run(["id", "-gn"], capture_output=True, text=True, check=True).stdout.strip()}

    def refresh(self, restore: str = "match", **extra: str) -> subprocess.CompletedProcess:
        return subprocess.run(["bash", str(REFRESH)], capture_output=True, timeout=60, check=False, text=True,
                              env={**self.env, "FAKE_RESTORE": restore, **extra})

    def sql(self) -> list[str]:
        return self.sql_log.read_text().splitlines() if self.sql_log.exists() else []

    def test_newest_complete_backup_replaces_staging_db_and_copies_logins(self):
        done = self.refresh()
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(self.tool_log.read_text().split(),
                         ["restore", "--from", str(self.newest), "--target-db", "webdebit_v7_staging_moi"])
        self.assertEqual(self.sql(), [
            "READ-ACL datname = 'webdebit_v7'",   # quyền cấp DB đọc từ DB thật, không ghi cứng
            "DROP DATABASE IF EXISTS webdebit_v7_staging_moi WITH (FORCE)",
            "CREATE DATABASE webdebit_v7_staging_moi TEMPLATE template0",
            "REVOKE ALL ON DATABASE webdebit_v7_staging_moi FROM PUBLIC",
            "GRANT CONNECT ON DATABASE webdebit_v7_staging_moi TO v7_app",
            "GRANT TEMPORARY ON DATABASE webdebit_v7_staging_moi TO PUBLIC",   # bảng tạm như DB thật
            "SELECT count(*) FROM pg_database WHERE datname = 'webdebit_v7_staging'",
            "ANALYZE -d webdebit_v7_staging_moi",   # thống kê có trước khi đổi tên
            "ALTER DATABASE webdebit_v7_staging_moi CONNECTION LIMIT 2",
            "DROP DATABASE IF EXISTS webdebit_v7_staging WITH (FORCE)",
            "ALTER DATABASE webdebit_v7_staging_moi RENAME TO webdebit_v7_staging",
        ])
        # Chỉ quản lý được vào bản thử: người nhập và lịch sử bị bỏ khi chép.
        self.assertEqual(json.loads(self.access_dst.read_text()), {
            "version": 7, "users": [{"login": "quanly@vidu.test", "role": "admin", "name": "Quản lý"}], "history": []})
        self.assertEqual(self.access_dst.stat().st_mode & 0o777, 0o600)
        self.assertIn("1 quản lý", done.stdout)
        self.assertNotIn("@vidu.test", done.stdout + done.stderr)   # journal không có login
        self.assertEqual(self.ctl_log.read_text().split(), ["try-restart", "v7-ledger-api-staging.service"])
        self.assertIn("37 tables; 255 customers", done.stdout)
        self.assertIn("quyền DB chép theo webdebit_v7: 2 mục", done.stdout)
        self.assertNotIn("123456789", done.stdout + done.stderr)   # journal: số bảng, số sổ; không tổng từng sổ

    def test_acl_follows_the_source_db_named_in_the_conf(self):
        self.refresh(STAGING_SOURCE_DB="webdebit_v7_khac")
        self.assertEqual(self.sql()[0], "READ-ACL datname = 'webdebit_v7_khac'")

    def test_unreadable_source_acl_stops_before_touching_anything(self):
        # DB thật không có (hay đọc ra rỗng): không tạo DB mới, không phục hồi, DB bản thử cũ giữ nguyên.
        self.acl.unlink()
        done = self.refresh()
        self.assertEqual(done.returncode, 7, done.stderr)
        self.assertIn("DB bản thử cũ giữ nguyên", done.stderr)
        self.assertEqual(self.sql(), ["READ-ACL datname = 'webdebit_v7'"])
        self.assertFalse(self.tool_log.exists())
        self.assertFalse(self.ctl_log.exists())

    def test_refuses_a_source_db_that_is_the_staging_db_itself(self):
        for name in ("webdebit_v7_staging", "x; DROP DATABASE webdebit_v7"):
            with self.subTest(name=name):
                done = self.refresh(STAGING_SOURCE_DB=name)
                self.assertEqual(done.returncode, 2, done.stderr)
                self.assertEqual(self.sql(), [])

    def test_mismatch_or_error_keeps_the_old_staging_db(self):
        for restore in ("mismatch", "error"):
            with self.subTest(restore=restore):
                self.sql_log.unlink(missing_ok=True)
                self.ctl_log.unlink(missing_ok=True)
                done = self.refresh(restore)
                self.assertEqual(done.returncode, 5, done.stderr)
                self.assertIn("DB bản thử cũ giữ nguyên", done.stderr)
                self.assertFalse(any("webdebit_v7_staging WITH" in line or "RENAME" in line for line in self.sql()),
                                 self.sql())
                self.assertFalse(self.ctl_log.exists())
                self.assertFalse(self.access_dst.exists())
                self.assertNotIn("123456789", done.stdout + done.stderr)

    def assert_old_staging_kept(self, done: subprocess.CompletedProcess) -> None:
        self.assertEqual(done.returncode, 6, done.stderr)
        self.assertIn("DB bản thử cũ giữ nguyên", done.stderr)
        self.assertFalse(any("webdebit_v7_staging WITH" in line or "RENAME" in line for line in self.sql()), self.sql())
        self.assertFalse(self.ctl_log.exists())
        self.assertFalse(self.access_dst.exists())

    def test_migration_only_on_staging_keeps_the_old_staging_db(self):
        # MIGRATION-BAN-THU-01: bản thử đã áp 2026-12-20 nhưng máy thật (bản phục hồi) chưa có, hay có với SHA khác.
        (self.mig / "webdebit_v7_staging").write_text("2026-12-08-v7-bang.sql aaa\n2026-12-20-v7-moi.sql bbb\n")
        for restored in ("2026-12-08-v7-bang.sql aaa\n", "2026-12-08-v7-bang.sql aaa\n2026-12-20-v7-moi.sql ccc\n"):
            with self.subTest(restored=restored):
                self.sql_log.unlink(missing_ok=True)
                (self.mig / "webdebit_v7_staging_moi").write_text(restored)
                done = self.refresh()
                self.assert_old_staging_kept(done)
                self.assertIn("2026-12-20-v7-moi.sql", done.stderr)
                self.assertNotIn("2026-12-08-v7-bang.sql", done.stderr)

    def test_unreadable_migration_table_keeps_the_old_staging_db(self):
        (self.mig / "webdebit_v7_staging").write_text("2026-12-08-v7-bang.sql aaa\n")
        (self.mig / "webdebit_v7_staging_moi.loi").write_text("")
        done = self.refresh()
        self.assert_old_staging_kept(done)
        self.assertIn("không đọc được bảng ghi migration", done.stderr)

    def test_migrations_already_on_production_let_the_refresh_through(self):
        # Máy thật đã áp mọi file bản thử có, thêm một file bản thử chưa có: thay DB như thường.
        (self.mig / "webdebit_v7_staging").write_text("2026-12-08-v7-bang.sql aaa\n2026-12-20-v7-moi.sql bbb\n")
        (self.mig / "webdebit_v7_staging_moi").write_text(
            "2026-12-08-v7-bang.sql aaa\n2026-12-20-v7-moi.sql bbb\n2026-12-21-v7-sau.sql ddd\n")
        done = self.refresh()
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(self.sql()[-1], "ALTER DATABASE webdebit_v7_staging_moi RENAME TO webdebit_v7_staging")

    def test_broken_access_file_keeps_the_previous_staging_list(self):
        self.assertEqual(self.refresh().returncode, 0)
        before = self.access_dst.read_text()
        self.access_src.write_text('{"users": [')
        done = self.refresh()
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("giữ danh sách login cũ", done.stderr)
        self.assertEqual(self.access_dst.read_text(), before)
        self.assertEqual(sorted(p.name for p in self.access_dst.parent.iterdir()), ["access.json"])   # không để file tạm

    def test_refuses_any_db_name_that_is_not_a_staging_db(self):
        for name in ("webdebit_v7", "webdebit_v7; DROP DATABASE webdebit_v7", "postgres"):
            with self.subTest(name=name):
                done = self.refresh(STAGING_DB=name)
                self.assertEqual(done.returncode, 2, done.stderr)
                self.assertEqual(self.sql(), [])
                self.assertFalse(self.tool_log.exists())

    def test_no_complete_backup_changes_nothing(self):
        empty = self.dir / "trong"
        empty.mkdir()
        done = self.refresh(STAGING_BACKUP_ROOTS=str(empty))
        self.assertEqual(done.returncode, 4, done.stderr)
        self.assertEqual(self.sql(), [])


if __name__ == "__main__":
    unittest.main()
