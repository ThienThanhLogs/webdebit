"""v7_backup_cloud_locked: đưa bản đã mã hóa lên thư mục có luật khóa của R2. Kho giả trong bộ nhớ, khóa giả, không mạng."""

import base64
import hashlib
import io
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import uuid
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import v7_backup_cloud_locked as locked  # noqa: E402  (sys.path đặt ở trên)

FAKE_A, FAKE_B = "a1" * 16, "b2" * 32   # hai giá trị giả, chỉ để kiểm tool không in chúng ra
CONF = f"""[global]
repo1-type=posix
repo1-path=/srv/pgbackrest
repo2-type=s3
repo2-s3-bucket=kho-thu
repo2-s3-endpoint=tai-khoan.example.test
repo2-s3-region=auto
repo2-s3-key={FAKE_A}
repo2-s3-key-secret={FAKE_B}
repo2-cipher-pass=mat%khau+co/dau==
[main]
pg1-path=/var/lib/postgresql/18/main
"""
OLD_DAILY, HOURLY, CONFIG = ("v7-20261224-024002.tar.age", "v7-hourly-20261225-120001.tar.age", "v7-config-20261225-025002.tar.age")


class FakeR2:
    """curl giả: đọc cấu hình từ stdin như curl thật, giữ file trong dict, từ chối xóa khi luật khóa bật."""

    def __init__(self, *, rule=True, drop_uploads=False):
        self.files, self.rule, self.drop_uploads = {}, rule, drop_uploads
        self.argv, self.deletes = [], []

    def __call__(self, argv, *, input, **_):
        self.argv.append(argv)
        config = input.decode("ascii")
        assert f'user = "{FAKE_A}:{FAKE_B}"' in config and 'aws-sigv4 = "aws:amz:auto:s3"' in config
        key = re.search(r'^url = "https://tai-khoan\.example\.test/kho-thu/(.+)"$', config, re.M)[1]
        if re.search(r"^head$", config, re.M):
            data = self.files.get(key)
            return self.reply("" if data is None else str(len(data)), 404 if data is None else 200)
        if 'request = "DELETE"' in config:
            self.deletes.append(key)
            if self.rule:
                return self.reply("<Error><Code>SlowDown</Code></Error><Error><Code>ObjectLockedByBucketPolicy</Code></Error>", 409)
            del self.files[key]
            return self.reply("", 204)
        data = Path(re.search(r'^upload-file = "(.+)"$', config, re.M)[1]).read_bytes()
        assert 'header = "If-None-Match: *"' in config
        assert f'Content-MD5: {base64.b64encode(hashlib.md5(data).digest()).decode()}"' in config
        if self.drop_uploads:
            return self.reply("<Error><Code>InternalError</Code></Error>", 500)
        self.files[key] = data
        return self.reply("", 200)

    @staticmethod
    def reply(body, status):
        return subprocess.CompletedProcess([], 0, f"{body}\n{status}".encode(), b"")


class LockedCopyTests(unittest.TestCase):
    def setUp(self):
        self.base = Path(tempfile.gettempdir()) / ("v7-cloud-locked-" + uuid.uuid4().hex)
        self.outbox = self.base / "outbox"
        self.outbox.mkdir(parents=True)
        self.addCleanup(shutil.rmtree, self.base)
        self.conf = self.base / "pgbackrest.conf"
        self.conf.write_text(CONF, encoding="utf-8")
        for name in (OLD_DAILY, HOURLY, CONFIG):
            self.pair(name)

    def pair(self, name):
        (self.outbox / name).write_bytes(b"age " + name.encode())
        (self.outbox / f"{name}.sha256").write_text(f"{'0' * 64}  {name}\n", encoding="ascii")

    def run_tool(self, r2):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            code = locked.main(["--outbox", str(self.outbox), "--config", str(self.conf)], run=r2)
        for text in (out.getvalue(), err.getvalue(), *(part for argv in r2.argv for part in argv)):
            self.assertNotIn(FAKE_A, text)
            self.assertNotIn(FAKE_B, text)
        return code, out.getvalue(), err.getvalue()

    def test_newest_data_and_config_go_up_with_their_checksums(self):
        r2 = FakeR2()
        code, out, _ = self.run_tool(r2)
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out), {"ok": True, "uploaded": [HOURLY, f"{HOURLY}.sha256", CONFIG, f"{CONFIG}.sha256"],
                                           "already": [], "locked": True})
        self.assertEqual(r2.files[f"ban-khoa/{HOURLY}"], (self.outbox / HOURLY).read_bytes())
        self.assertNotIn(f"ban-khoa/{OLD_DAILY}", r2.files)

    def test_second_run_uploads_nothing_but_still_tests_the_lock(self):
        r2 = FakeR2()
        self.run_tool(r2)
        code, out, _ = self.run_tool(r2)
        self.assertEqual((code, json.loads(out)["uploaded"]), (0, []))
        self.assertEqual(len(r2.deletes), 2)

    def test_only_the_probe_is_ever_deleted(self):
        r2 = FakeR2(rule=False)
        code, _, err = self.run_tool(r2)
        self.assertEqual(code, 2)
        self.assertIn("LUẬT KHÓA KHÔNG CÒN", err)
        self.assertEqual(r2.deletes, [f"ban-khoa/thu-xoa/{CONFIG}.sha256"])
        self.assertEqual(sorted(r2.files), sorted(f"ban-khoa/{name}" for name in (HOURLY, f"{HOURLY}.sha256", CONFIG, f"{CONFIG}.sha256")))

    def test_failed_upload_and_different_size_are_errors(self):
        code, _, err = self.run_tool(FakeR2(drop_uploads=True))
        self.assertEqual(code, 2)
        self.assertIn("HTTP 500 InternalError", err)
        r2 = FakeR2()
        r2.files[f"ban-khoa/{HOURLY}"] = b"khac"
        code, _, err = self.run_tool(r2)
        self.assertEqual(code, 2)
        self.assertIn("khác cỡ", err)
        self.assertEqual(r2.files[f"ban-khoa/{HOURLY}"], b"khac")

    def test_package_without_checksum_is_still_being_written(self):
        (self.outbox / f"{HOURLY}.sha256").unlink()
        self.assertEqual(locked.newest(self.outbox, locked.DATA).name, OLD_DAILY)
        (self.outbox / f"{CONFIG}.sha256").unlink()
        self.assertEqual(self.run_tool(FakeR2())[0], 2)

    def test_curl_failure_is_an_error(self):
        def broken(argv, **_):
            return subprocess.CompletedProcess(argv, 6, b"", b"curl: (6) Could not resolve host")
        broken.argv = []
        code, _, err = self.run_tool(broken)
        self.assertEqual(code, 2)
        self.assertIn("curl lỗi 6", err)

    def test_bad_config_names_the_setting_never_its_value(self):
        for text, expected in ((CONF.replace(FAKE_B, FAKE_B + '"\nurl'), "không đọc được"), (CONF.replace(FAKE_B, FAKE_B + '"'), "key-secret"),
                               (CONF.replace("repo2-type=s3", "repo2-type=posix"), "đúng một kho s3"), ("", "không đọc được")):
            with self.subTest(expected=expected):
                self.conf.write_text(text, encoding="utf-8")
                code, _, err = self.run_tool(FakeR2())
                self.assertEqual(code, 2)
                self.assertIn(expected, err)


if __name__ == "__main__":
    unittest.main()
