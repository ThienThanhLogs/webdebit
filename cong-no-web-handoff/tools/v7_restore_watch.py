"""Máy canh: diễn tập phục hồi bản sao lưu còn đạt (PHUC-HOI-THU-01; CANH-BAO-01 bổ sung 8/12/2026; specs/v7-canh-bao.md).

PC kéo bản sao chạy `v7_restore_drill.py` (giải mã bản đã kéo, phục hồi vào PostgreSQL dùng một lần, chạy checker) rồi gửi một
dòng JSON lên `hao` qua khóa SSH có lệnh bắt buộc `/usr/local/sbin/webdebit-restore-report <nhãn>`; lệnh đó chỉ ghi nguyên văn
(tối đa 4096 byte) vào `/var/lib/webdebit-restore-drill/<nhãn>.json`. Mục này đọc các file đó, kiểm từng trường, và báo khi:
- lượt gần nhất (theo giờ chạy, mọi PC) HỎNG: nêu bước hỏng, giờ, PC;
- không PC nào có lượt ĐẠT trong 8 ngày (`WEBDEBIT_ALERT_RESTORE_DAYS`): nêu lần đạt cuối và lần thử gần nhất (BỎ QUA khi Docker
  của PC không chạy không tự báo, nhưng không thay được lượt đạt).
Thư mục không có hay trống là chưa cài: im. Nội dung báo chỉ có giờ, tên bước, nhãn PC.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

VN = ZoneInfo("Asia/Ho_Chi_Minh")
FOLDER = "/var/lib/webdebit-restore-drill"
DAYS = int(os.getenv("WEBDEBIT_ALERT_RESTORE_DAYS") or 8)   # 7 ngày một lượt + một ngày cho PC tắt
LABEL = re.compile(r"[a-z0-9][a-z0-9-]{0,31}\Z")
STEPS = {"pick": "chọn bản đã kéo", "docker": "Docker", "checksum": "kiểm SHA-256", "decrypt": "giải mã age",
         "verify": "kiểm bản giải mã", "globals": "dựng role", "database": "tạo DB", "restore": "nạp bản và so MANIFEST",
         "catalog": "dò bảng băm catalog", "checker": "checker sau triển khai", "cleanup": "dọn container/bản rõ", "done": "xong"}
STATUSES = {"PASS": "đạt", "FAIL": "hỏng", "SKIP": "bỏ qua"}


def when(moment: dt.datetime) -> str:
    return f"{moment.astimezone(VN):%H:%M ngày %d/%m}"


def stamp(value: Any) -> dt.datetime | None:
    if not isinstance(value, str):
        return None
    try:
        moment = dt.datetime.fromisoformat(value)
    except ValueError:
        return None
    return moment if moment.tzinfo is not None else None


def parse(path: Path) -> dict[str, Any] | None:
    """Kết quả hợp lệ của một PC, hoặc None. Nhãn trong file phải bằng tên file (nhãn do lệnh bắt buộc trên `hao` đặt)."""
    try:
        if path.stat().st_size > 4096:
            return None
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("format") != 1 or data.get("label") != path.stem \
            or data.get("status") not in STATUSES or data.get("step") not in STEPS:
        return None
    at = stamp(data.get("at"))
    last_pass = stamp(data.get("last_pass")) if data.get("last_pass") is not None else None
    if at is None or (data.get("last_pass") is not None and last_pass is None):
        return None
    if data["status"] == "PASS":
        last_pass = at
    return {"label": data["label"], "status": data["status"], "step": data["step"], "at": at, "last_pass": last_pass}


def check(now: float, *, folder: str | Path | None = None, days: int = DAYS) -> list[str]:
    root = Path(folder or os.getenv("WEBDEBIT_RESTORE_DRILL_DIR") or FOLDER)
    try:
        files = sorted(path for path in root.glob("*.json") if LABEL.fullmatch(path.stem))
    except OSError:
        return []
    found, results = [], []
    for path in files:
        result = parse(path)
        if result is None:
            found.append(f"Không đọc được kết quả diễn tập phục hồi của PC {path.stem}.")
        else:
            results.append(result)
    if not results:
        return found
    latest = max(results, key=lambda item: item["at"])
    if latest["status"] == "FAIL":
        found.append(f"Diễn tập phục hồi bản sao lưu hỏng ở bước {STEPS[latest['step']]} (lúc {when(latest['at'])} trên PC "
                     f"{latest['label']}): xem restore-drill.log cạnh bản đã kéo trên PC đó.")
    passes = [item["last_pass"] for item in results if item["last_pass"] is not None]
    best = max(passes, default=None)
    if best is None or now - best.timestamp() > days * 86400:
        last = f"lần đạt cuối {when(best)}" if best else "chưa có lượt đạt nào"
        found.append(f"Diễn tập phục hồi bản sao lưu không có lượt đạt trong {days} ngày ({last}; lần thử gần nhất "
                     f"{when(latest['at'])} trên PC {latest['label']}: {STATUSES[latest['status']]}, bước {STEPS[latest['step']]}): "
                     "xem task Webdebit V7 Restore Drill trên PC.")
    return found
