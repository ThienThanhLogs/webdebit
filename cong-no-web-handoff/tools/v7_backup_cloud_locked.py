#!/usr/bin/env python3
"""Bản sao khóa trên Cloudflare R2 (BAN-SAO-KHOA-01). Stdlib và `curl`, chạy trên `hao` dưới `postgres` (timer).

Đưa bản dữ liệu mới nhất (bản ngày hay bản giờ) và gói cấu hình mới nhất trong hộp chờ `v7-backup-offsite`, đều đã mã hóa age,
lên thư mục `ban-khoa/` của bucket pgBackRest đang dùng. Bucket có luật khóa cho thư mục đó: trong thời hạn khóa không ai cầm
khóa S3 của `hao` xóa hay ghi đè được file ở đây. Mỗi file một tên có giờ, ghi một lần, không bao giờ sửa: khác kho pgBackRest,
nơi file chỉ mục được ghi đè sau mỗi bản nền nên không khóa được.

Mỗi lượt cuối cùng thử XÓA một file thử vừa đưa lên và phải bị từ chối. Xóa được nghĩa là luật khóa đã mất: lượt lỗi, máy canh
báo. Tool không xóa gì khác; file quá hạn do luật vòng đời của bucket dọn.

Khóa S3 đọc từ cấu hình pgBackRest và đưa cho curl qua stdin, không qua dòng lệnh, biến môi trường hay log.
"""
from __future__ import annotations

import argparse
import base64
import configparser
import hashlib
import json
import re
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

PREFIX = "ban-khoa/"
DATA = re.compile(r"v7-(?:hourly-)?([0-9]{8}-[0-9]{6})\.tar\.age\Z")
CONFIG = re.compile(r"v7-config-([0-9]{8}-[0-9]{6})\.tar\.age\Z")
LOCKED = "ObjectLockedByBucketPolicy"
SAFE = {"bucket": re.compile(r"[a-z0-9-]+\Z"), "endpoint": re.compile(r"[A-Za-z0-9.-]+\Z"), "region": re.compile(r"[a-z0-9-]+\Z"),
        "key": re.compile(r"[A-Za-z0-9]+\Z"), "key-secret": re.compile(r"[A-Za-z0-9/+=]+\Z")}


class LockedCopyError(RuntimeError):
    pass


def store(path: Path) -> dict[str, str]:
    """Kho S3 duy nhất trong cấu hình pgBackRest. Lỗi chỉ nêu tên mục, không nêu giá trị."""
    parser = configparser.RawConfigParser(delimiters=("=",), strict=True)
    try:
        parser.read_string(path.read_text(encoding="utf-8"))
        settings = dict(parser["global"])
    except (configparser.Error, KeyError, UnicodeDecodeError):
        raise LockedCopyError("không đọc được cấu hình pgBackRest") from None   # lỗi gốc có thể chép cả dòng chứa khóa
    repos = [name.removesuffix("-type") for name, value in settings.items()
             if re.fullmatch(r"repo[0-9]+-type", name) and value == "s3"]
    if len(repos) != 1:
        raise LockedCopyError(f"cần đúng một kho s3 trong cấu hình pgBackRest, thấy {len(repos)}")
    found = {name: settings.get(f"{repos[0]}-s3-{name}", "") for name in SAFE}
    wrong = [name for name, pattern in SAFE.items() if not pattern.match(found[name])]
    if wrong:
        raise LockedCopyError(f"cấu hình kho s3 thiếu hoặc sai dạng: {', '.join(wrong)}")
    return found


class Bucket:
    def __init__(self, settings: dict[str, str], run: Callable = subprocess.run):
        self.settings, self.run = settings, run

    def call(self, key: str, *lines: str) -> tuple[int, str]:
        """(mã HTTP, phần trả về) của một lệnh S3; `lines` là các dòng cấu hình thêm cho curl."""
        s3 = self.settings
        config = "\n".join((f'url = "https://{s3["endpoint"]}/{s3["bucket"]}/{key}"', f'aws-sigv4 = "aws:amz:{s3["region"]}:s3"',
                            f'user = "{s3["key"]}:{s3["key-secret"]}"', "silent", "show-error", "retry = 2", "connect-timeout = 20",
                            "max-time = 600", *lines, ""))
        try:
            result = self.run(["curl", "--disable", "--config", "-"], input=config.encode("ascii"), capture_output=True, timeout=1900,
                              check=False)
        except (OSError, subprocess.TimeoutExpired):
            raise LockedCopyError("không chạy được curl hoặc quá giờ") from None
        body, _, status = result.stdout.decode("utf-8", errors="replace").rpartition("\n")
        if result.returncode or not status.isdigit():
            raise LockedCopyError(f"curl lỗi {result.returncode}: " + result.stderr.decode("utf-8", errors="replace")[-300:].strip())
        return int(status), body

    def size(self, key: str) -> int | None:
        """Cỡ file trên kho; chưa có thì None."""
        status, body = self.call(key, "head", 'output = "/dev/null"', 'write-out = "%header{content-length}\\n%{http_code}"')
        if status == 404:
            return None
        if status != 200 or not body.strip().isdigit():
            raise LockedCopyError(f"không hỏi được {key} trên kho (HTTP {status})")
        return int(body)

    def put(self, source: Path, key: str) -> bool:
        """Đưa lên nếu chưa có; đã có thì chỉ so cỡ. Kho tự so MD5 khi nhận; `If-None-Match` không cho ghi đè kể cả khi mất khóa."""
        local, remote = source.stat().st_size, self.size(key)
        if remote is None:
            md5 = base64.b64encode(hashlib.md5(source.read_bytes(), usedforsecurity=False).digest()).decode("ascii")
            status, body = self.call(key, f'upload-file = "{source.as_posix()}"', f'header = "Content-MD5: {md5}"',
                                     'header = "If-None-Match: *"', 'write-out = "\\n%{http_code}"')
            if self.size(key) != local:
                raise LockedCopyError(f"chưa đưa được {key} lên kho (HTTP {status} {error_code(body)})")
            return True
        if remote != local:
            raise LockedCopyError(f"{key} trên kho khác cỡ bản ở hao: xem lại trước khi tin bản này")
        return False

    def delete_refused(self, key: str) -> bool:
        """Thử xóa: True khi kho từ chối vì luật khóa, False khi xóa được."""
        status, body = self.call(key, 'request = "DELETE"', 'write-out = "\\n%{http_code}"')
        if status == 409 and error_code(body) == LOCKED:
            return True
        if status in (200, 204):
            return False
        raise LockedCopyError(f"thử khóa không rõ kết quả (HTTP {status} {error_code(body)})")


def error_code(body: str) -> str:
    """Mã lỗi của lần gọi cuối: curl thử lại thì phần trả về của các lần trước vẫn nằm phía trên."""
    codes = re.findall(r"<Code>([A-Za-z0-9]+)</Code>", body)
    return codes[-1] if codes else "?"


def newest(outbox: Path, pattern: re.Pattern) -> Path:
    """Bản có giờ muộn nhất đã đủ cặp `.sha256` (hộp chờ ghi file này sau cùng)."""
    found = [(match[1], entry) for entry in outbox.iterdir()
             if (match := pattern.match(entry.name)) and entry.is_file() and (outbox / f"{entry.name}.sha256").is_file()]
    if not found:
        raise LockedCopyError("hộp chờ chưa có bản nào đủ cặp để đưa lên")
    return max(found)[1]


def upload(outbox: Path, bucket: Bucket) -> dict:
    """Bản dữ liệu trước, gói cấu hình sau; file `.sha256` đi cùng để bản tải về chạy thẳng được diễn tập phục hồi."""
    report: dict = {"ok": True, "uploaded": [], "already": []}
    data, config = newest(outbox, DATA), newest(outbox, CONFIG)
    small = outbox / f"{config.name}.sha256"
    for source in (data, outbox / f"{data.name}.sha256", config, small):
        report["uploaded" if bucket.put(source, PREFIX + source.name) else "already"].append(source.name)
    probe = f"{PREFIX}thu-xoa/{small.name}"
    bucket.put(small, probe)
    if not bucket.delete_refused(probe):
        raise LockedCopyError("LUẬT KHÓA KHÔNG CÒN: xóa được file thử trên kho. Bản đã đưa lên vẫn ở đó nhưng không được bảo vệ; "
                              "xem Bucket lock rules của bucket")
    report["locked"] = True
    return report


def main(argv=None, run: Callable = subprocess.run) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--outbox", required=True, type=Path)
    parser.add_argument("--config", type=Path, default=Path("/etc/pgbackrest.conf"))
    args = parser.parse_args(argv)
    try:
        print(json.dumps(upload(args.outbox, Bucket(store(args.config), run)), ensure_ascii=False))
        return 0
    except (LockedCopyError, OSError) as exc:
        print("ERROR: " + str(exc), file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
