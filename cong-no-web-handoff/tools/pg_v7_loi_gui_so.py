"""Cầu sang tiến trình Node `scripts/loi-gui-that.js` và hằng dùng chung của test_pg_v7_loi_gui.py.

Không mượn gì của file test nào: tên không bắt đầu bằng test_ nên cổng review tính là mã thường. Sổ riêng và tay lái máy ở
test_pg_v7_loi_gui_so.py. Dữ liệu bịa.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from pg_v7_harness import require

ROOT = Path(__file__).resolve().parents[2]
THANG, TRUOC = "2026-12", "2026-11"
NGUOI = {"A": "nhap-a@fake.test", "B": "nhap-b@fake.test", "C": "nhap-c@fake.test",
         "M": "may-nhap"}   # M không có @: là máy, nên khóa tháng chặn (BO-KHOA-THANG-01 không chặn người đăng nhập)


class Cau:
    """Tiến trình Node; mỗi lệnh một dòng JSON đi, một dòng về."""

    def __init__(self, sua: list[dict] | None = None) -> None:
        self.proc = subprocess.Popen(["node", str(ROOT / "scripts" / "loi-gui-that.js")], cwd=ROOT, text=True, encoding="utf-8",
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        if sua:
            self("nap", sua=sua)

    def __call__(self, lenh: str, may: str | None = None, **tham_so) -> dict:
        assert self.proc.stdin is not None and self.proc.stdout is not None
        self.proc.stdin.write(json.dumps({"lenh": lenh, **({"may": may} if may else {}), **tham_so}) + "\n")
        self.proc.stdin.flush()
        line = self.proc.stdout.readline()
        require(bool(line), "tiến trình Node đã dừng")
        ket = json.loads(line)
        require("ok" in ket, f"cầu, lệnh {lenh}: {ket.get('loi')}")
        return ket["ok"]

    def dong(self) -> None:
        assert self.proc.stdin is not None
        self.proc.stdin.close()
        try:
            self.proc.wait(timeout=20)
        except subprocess.TimeoutExpired:
            self.proc.kill()
