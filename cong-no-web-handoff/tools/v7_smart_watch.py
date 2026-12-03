"""Máy canh: ổ cứng của hao còn khỏe (CANH-BAO-01, bổ sung 3/12/2026; specs/v7-canh-bao.md).

hao là laptop 2011 một ổ HDD; từ 1/12/2026 web là sổ duy nhất (WEB-CHINH-01), ổ hỏng là mất phần chưa kéo về PC. Đọc SMART cần
root trên thiết bị ổ, mà máy canh chạy dưới `v7app` trong sandbox (`PrivateDevices`). Nên timer root `webdebit-smart` (script shell
`/usr/local/sbin/webdebit-smart-read`, không chạy mã của release dưới root) mỗi giờ ghi `smartctl --json -H -A -l error` của từng
ổ vào `/var/lib/webdebit-smart/<ổ>.json`; mục này chỉ đọc các file đó. Thư mục không có hay trống là chưa cài: im.

Báo khi:
- ổ tự báo hỏng (SMART FAILED), hoặc smartctl không mở được ổ;
- có sector đang đọc không được (thuộc tính 197) hay hỏng không sửa được (198): báo tới khi về 0;
- số sector ổ đã phải thay (5) hay số lỗi trong nhật ký lỗi của ổ tăng so với mốc: báo 24 giờ kể từ lúc thấy tăng rồi tự hết, để
  một ổ đã thay vài sector mà vẫn chạy ổn không làm nhóm sao lưu đỏ mãi (che lỗi sao lưu); tăng tiếp thì báo lại;
- kết quả không được đọc lại quá 3 giờ (timer dừng hoặc smartctl treo).

Mốc ở `smart.json` trong thư mục riêng của máy canh (`$STATE_DIRECTORY`, như lưới an toàn); `save_state=False` (--dry-run) không ghi.
Chưa có mốc thì coi mọi số đếm là 0. Nội dung báo chỉ có tên ổ và số đếm.
"""

from __future__ import annotations

import datetime as dt
import json
import os
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

VN = ZoneInfo("Asia/Ho_Chi_Minh")
FOLDER = "/var/lib/webdebit-smart"
STATE_FILE = "smart.json"
STALE_HOURS = 3      # timer mỗi giờ: lỡ hai lượt liền mới báo
RAISED_HOURS = 24    # số đếm tăng: báo một ngày rồi tự hết
OPEN_FAILED = 0b11   # exit status của smartctl: bit 0 lệnh sai, bit 1 không mở được ổ (man smartctl, EXIT STATUS)
STATUS_FAILING = 0b1000   # bit 3: ổ tự báo "DISK FAILING"
PENDING, UNCORRECTABLE, REALLOCATED = 197, 198, 5
GROWING = {"reallocated": "sector ổ đã phải thay", "errors": "lỗi trong nhật ký lỗi của ổ"}
ADVICE = "kiểm bản sao mới nhất đã về PC và chuẩn bị ổ hoặc máy thay"


def state_dir_from_env() -> Path | None:
    """systemd đặt `STATE_DIRECTORY` khi unit có `StateDirectory=` (cùng cách `v7_safety_net`)."""
    first = (os.getenv("STATE_DIRECTORY") or "").split(os.pathsep)[0]
    return Path(first) if first else None


def raw(data: dict, attribute: int) -> int | None:
    """Giá trị thô của một thuộc tính ATA; ổ không có thuộc tính đó (SSD khác hãng, NVMe) thì None."""
    table = (data.get("ata_smart_attributes") or {}).get("table") or []
    for row in table:
        if isinstance(row, dict) and row.get("id") == attribute:
            value = (row.get("raw") or {}).get("value")
            return value if isinstance(value, int) and not isinstance(value, bool) else None
    return None


def counts(data: dict) -> dict[str, int]:
    """Số đếm chỉ tăng theo tuổi ổ: sector đã thay và số lỗi trong nhật ký lỗi. Thiếu mục nào thì bỏ mục đó."""
    found = {}
    reallocated = raw(data, REALLOCATED)
    if reallocated is not None:
        found["reallocated"] = reallocated
    errors = ((data.get("ata_smart_error_log") or {}).get("summary") or {}).get("count")
    if isinstance(errors, int) and not isinstance(errors, bool):
        found["errors"] = errors
    return found


def load(path: Path | None) -> dict[str, Any]:
    if path is None:
        return {}
    try:
        state = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return state if isinstance(state, dict) else {}


def save(path: Path, state: dict[str, Any]) -> None:
    temp = path.with_name(path.name + ".tmp")
    handle = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(handle, "w", encoding="utf-8") as out:
        json.dump(state, out, ensure_ascii=False, separators=(",", ":"))
    os.replace(temp, path)


def when(moment: float) -> str:
    return f"{dt.datetime.fromtimestamp(moment, VN):%H:%M ngày %d/%m}"


def check_disk(disk: str, data: dict, now: float, mark: dict[str, Any]) -> tuple[list[str], dict[str, Any]]:
    """(dòng báo, mốc mới) của một ổ."""
    found = []
    read_at = (data.get("local_time") or {}).get("time_t")
    if isinstance(read_at, int) and now - read_at > STALE_HOURS * 3600:
        found.append(f"Chưa đọc lại được tình trạng ổ cứng {disk} từ {when(read_at)}: xem timer webdebit-smart.")
    status = (data.get("smartctl") or {}).get("exit_status")
    status = status if isinstance(status, int) else 0
    if status & OPEN_FAILED:
        return [*found, f"smartctl không mở được ổ cứng {disk} (mã {status})."], mark
    if (data.get("smart_status") or {}).get("passed") is False or status & STATUS_FAILING:
        found.append(f"Ổ cứng {disk} tự báo sắp hỏng (SMART FAILED): kiểm bản sao mới nhất đã về PC và thay ổ ngay.")
    bad = [f"{count} {label}" for count, label in ((raw(data, PENDING), "sector đang đọc không được"),
                                                   (raw(data, UNCORRECTABLE), "sector hỏng không sửa được")) if count]
    if bad:
        found.append(f"Ổ cứng {disk} có {', '.join(bad)}: ổ đang hỏng, {ADVICE}.")
    before = mark.get("counts") if isinstance(mark.get("counts"), dict) else {}
    current = counts(data)
    grew = [f"{GROWING[key]} {before.get(key, 0)} → {value}" for key, value in current.items() if value > before.get(key, 0)]
    raised = mark.get("raised") if isinstance(mark.get("raised"), dict) else None
    if grew:
        raised = {"at": now, "text": ", ".join(grew)}
    elif raised is None or not isinstance(raised.get("at"), (int, float)) or now - raised["at"] > RAISED_HOURS * 3600:
        raised = None
    if raised:
        found.append(f"Ổ cứng {disk} vừa tăng {raised['text']} (lúc {when(raised['at'])}): ổ bắt đầu hỏng, {ADVICE}.")
    new_mark: dict[str, Any] = {"counts": current}
    if raised:
        new_mark["raised"] = raised
    return found, new_mark


def check(now: float, *, folder: Path | str | None = None, state_dir: Path | str | None = None,
          save_state: bool = True) -> list[str]:
    files = sorted(Path(folder or os.getenv("WEBDEBIT_SMART_DIR") or FOLDER).glob("*.json"))
    if not files:
        return []
    state_path = Path(state_dir) / STATE_FILE if state_dir else None
    marks = load(state_path)
    new_marks = dict(marks)
    found = []
    for path in files:
        disk = path.stem
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(data, dict):
                raise ValueError(disk)
        except (OSError, ValueError):
            found.append(f"Không đọc được kết quả SMART của ổ cứng {disk}.")
            continue
        mark = marks.get(disk) if isinstance(marks.get(disk), dict) else {}
        lines, new_marks[disk] = check_disk(disk, data, now, mark)
        found += lines
    if save_state and state_path is not None and new_marks != marks:
        save(state_path, new_marks)
    return found
