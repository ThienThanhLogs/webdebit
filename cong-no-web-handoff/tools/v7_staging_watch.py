"""Máy canh: bản thử còn được làm mới mỗi đêm (MIGRATION-BAN-THU-01; CANH-BAO-01 bổ sung 9/12/2026; specs/v7-canh-bao.md).

Timer `v7-staging-refresh` (04:30 giờ VN) chạy `/usr/local/sbin/webdebit-staging-refresh` dưới root: phục hồi bản sao lưu mới nhất
của máy thật vào DB bản thử, chép quyền DB thật, đối chiếu bảng ghi migration rồi mới thay DB. Script dừng ở bước nào thì DB bản
thử cũ giữ nguyên và unit `failed` với mã của bước đó (`STEPS`). Mục này chỉ hỏi systemd (`systemctl show`), không đọc DB, và báo khi:
- timer không `active`;
- lượt gần nhất không `success`: nêu giờ và bước theo mã thoát;
- lượt thành công gần nhất cũ quá 26 giờ (`WEBDEBIT_ALERT_STAGING_HOURS`).
Giờ lấy từ systemd, cái muộn nhất trong: lúc service xong (`ExecMainExitTimestamp`, `InactiveEnterTimestamp`) và lần timer chạy
(`LastTriggerUSec`, còn giữ qua khởi động lại nhờ `Persistent=true`; đang chạy thì là giờ bắt đầu). Chưa có giờ nào thì im, như
sao lưu. systemd không giữ kết quả qua khởi động lại: lượt lỗi ngay trước khi `hao` khởi động lại chỉ được báo ở lượt sau.
Unit chưa cài (`not-found`) hay máy không có systemd thì im. Nội dung báo chỉ có giờ và mã bước.
"""

from __future__ import annotations

import datetime as dt
import os
from collections.abc import Callable
from zoneinfo import ZoneInfo

VN = ZoneInfo("Asia/Ho_Chi_Minh")
UNIT = "v7-staging-refresh"
HOURS = int(os.getenv("WEBDEBIT_ALERT_STAGING_HOURS") or 26)   # mỗi đêm một lượt, thêm 2 giờ cho lượt chậm
# Mã thoát của scripts/deploy/staging/webdebit-staging-refresh.sh. Các mã này đều thoát trước khi đụng DB bản thử đang chạy.
STEPS = {2: "cấu hình bản thử sai (tên DB, giới hạn kết nối hay DB nguồn)",
         3: "đang có lượt làm mới khác",
         4: "không thấy bản sao lưu nào có MANIFEST.json",
         5: "phục hồi bản sao lưu không khớp MANIFEST",
         6: "bản thử có migration máy thật chưa có, hay không đọc được bảng ghi migration (áp migration lên máy thật hoặc lùi trên "
            "bản thử, rồi chạy lại)",
         7: "không đọc được quyền DB thật"}


def stamp(value: str | None) -> int | None:
    """`@<giây>` của `systemctl show --timestamp=unix`; rỗng hay `n/a` là chưa có."""
    if not value or not value.startswith("@"):
        return None
    try:
        return int(value[1:].split(".")[0])
    except ValueError:
        return None


def when(moment: float) -> str:
    return f"{dt.datetime.fromtimestamp(moment, VN):%H:%M ngày %d/%m}"


def check(now: float, show: Callable[..., dict[str, str]]) -> list[str]:
    try:
        timer = show(f"{UNIT}.timer", "LoadState", "ActiveState", "LastTriggerUSec")
    except FileNotFoundError:   # máy không có systemctl (máy dev, CI Windows): không có bản thử
        return []
    if timer.get("LoadState") == "not-found":
        return []
    service = show(f"{UNIT}.service", "Result", "ExecMainStatus", "ExecMainExitTimestamp", "InactiveEnterTimestamp")
    found = []
    if timer.get("ActiveState") != "active":
        found.append(f"Timer {UNIT} không chạy: bản thử không còn được làm mới từ bản sao lưu.")
    exited = stamp(service.get("ExecMainExitTimestamp"))
    result = service.get("Result")
    if result != "success":
        code = service.get("ExecMainStatus") or ""
        known = result == "exit-code" and code.isdigit() and int(code) in STEPS
        why = STEPS[int(code)] if known else f"mã {code}" if result == "exit-code" else result
        at = f" lúc {when(exited)}" if exited else ""
        found.append(f"Làm mới bản thử lỗi{at}: {why}." + (" DB bản thử cũ giữ nguyên." if known else ""))
        return found
    moments = [moment for moment in (exited, stamp(service.get("InactiveEnterTimestamp")), stamp(timer.get("LastTriggerUSec")))
               if moment is not None]
    if moments and (now - max(moments)) / 3600 > HOURS:
        found.append(f"Bản thử chưa làm mới được từ {when(max(moments))} (quá {HOURS} giờ).")
    return found
