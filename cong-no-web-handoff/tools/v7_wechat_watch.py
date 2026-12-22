"""Máy canh: bot WeChat hỏi đáp còn chạy và còn nhận tin (WECHAT-BOT-01; CANH-BAO-01 bổ sung 23/12/2026; specs/v7-canh-bao.md).

Hai unit trên hao: bộ não `v7-wechat-bot` và kênh `v7-wechat-kenh`. Khác bot Zalo ở hai chỗ, nên là module riêng:
- hỏi systemd trước. Unit còn bật (`enabled`) mà đã dừng thì báo ngay, không chờ ngưỡng im lặng. Bot tự chạy lại khi đổi bản phát hành
  thì systemd ghi `activating`, không phải `inactive`, nên không báo nhầm. Bộ não đã tắt hẳn (`systemctl disable --now`) hay chưa cài
  thì im cả mục;
- không có file trạng thái là lỗi, không phải "chưa cài": máy canh thiếu quyền đọc hay bot chưa ghi được đều phải có người biết.

Trạng thái lấy từ `status.json` bộ não ghi mỗi phút (`zalo_bot/state.py`), đọc bằng bộ đọc của bot Zalo (`v7_machine.zalo_bot`): chỉ mã, số
đếm và giờ. Máy canh chỉ cần đọc được đúng file này; cách cấp quyền ở runbook, đường dẫn ở `WEBDEBIT_WECHAT_BOT_STATUS`.

`check`: đứng máy và mất kênh, cả ngày đêm vì hai unit chạy trên hao. `check_daily`: bộ đếm trong ngày, nhóm báo riêng, vì đã vượt ngưỡng thì
đỏ tới nửa đêm và sẽ che lỗi đứng máy nếu chung nhóm. Bộ đếm nằm trong bộ nhớ của bộ não: bộ não chạy lại thì đếm lại từ 0.
"""

from __future__ import annotations

import datetime as dt
import os
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

VN = ZoneInfo("Asia/Ho_Chi_Minh")
STATUS = "/srv/v7/wechat-bot/status.json"
BRAIN, CHANNEL = "v7-wechat-bot", "v7-wechat-kenh"
PREFIX = "Bot WeChat: "
# Số phút im hay mất kênh thì báo. Chủ sổ chọn mức này (thời gian phát hiện đổi lấy khả năng báo nhầm): đổi bằng biến môi trường trong
# alert.env, không sửa mã. Dưới 3 phút thì một nhịp tim trễ đã thành báo nhầm; trên 15 phút thì bộ đọc chung đã coi là im.
MINUTES_ENV, MINUTES_DEFAULT, MINUTES_RANGE = "WEBDEBIT_ALERT_WECHAT_MINUTES", 15, (3, 15)
PAIRING_MINUTES = 15    # một lượt quét QR kéo tới 8 phút: đang có người quét thì chưa phải hỏng
CHANNEL_TEXT = {"login_required": "WeChat hết phiên hoặc chưa ai nối, phải quét lại QR ở trang Nối WeChat",
                "login_pending": "chờ quét QR mãi chưa xong", "offline": "kênh không nối được máy chủ WeChat",
                "connecting": "kênh nối mãi chưa được", "error": "kênh báo lỗi",
                "sandbox_missing": "kênh không chạy vì unit thiếu chặn mạng tới API"}
# (bộ đếm, ngưỡng trong ngày, câu). Ba dòng đầu cùng ngưỡng với bot Zalo; hai dòng sau là câu trả lời không tới người hỏi nên báo từ lần đầu.
DAILY = (("over_budget", 1, "câu bị từ chối vì hết hạn mức chi phí"), ("not_sure", 5, "câu trả lời \"chưa chắc\" (bộ kiểm số chặn)"),
         ("error", 3, "lần gọi model lỗi"), ("sent_failed", 1, "lần WeChat không nhận tin bot gửi"),
         ("reply_lost", 1, "câu trả lời mất vì kênh đang đứt"))


def threshold() -> int:
    """Ngưỡng phút. Ngoài khoảng hay không phải số: ValueError, máy canh báo "Không kiểm được phần bot WeChat" thay vì tự đoán."""
    minutes = int(os.getenv(MINUTES_ENV) or MINUTES_DEFAULT)
    low, high = MINUTES_RANGE
    if not low <= minutes <= high:
        raise ValueError(f"{MINUTES_ENV} phải từ {low} tới {high}")
    return minutes


def status_path() -> Path:
    return Path(os.getenv("WEBDEBIT_WECHAT_BOT_STATUS") or STATUS)


def read(now: float) -> dict[str, Any]:
    """Trạng thái theo bộ đọc chung của tầng web, import muộn như các phép kiểm khác của máy canh."""
    web = str(Path(__file__).resolve().parents[1] / "web")
    if web not in sys.path:
        sys.path.insert(0, web)
    import v7_machine
    return v7_machine.zalo_bot(now, status_path())


def unit_state(show: Callable[..., dict[str, str]], name: str) -> str:
    """"off": chưa cài hoặc đã tắt hẳn; "stopped": còn bật mà không chạy; "up": đang chạy, đang chạy lại, hay systemd không trả lời được
    (khi đó phần file trạng thái vẫn kiểm, không giấu lỗi). Máy không có systemctl (máy dev) là "off"."""
    try:
        unit = show(f"{name}.service", "LoadState", "UnitFileState", "ActiveState")
    except FileNotFoundError:
        return "off"
    except (OSError, subprocess.SubprocessError):
        return "up"
    if unit.get("LoadState") == "not-found":
        return "off"
    if unit.get("ActiveState") not in ("inactive", "failed"):
        return "up"
    return "stopped" if unit.get("UnitFileState", "").startswith("enabled") else "off"


def unreadable_reason() -> str:
    try:
        return "file sai khuôn hoặc sai giờ" if status_path().stat().st_size else "file trống"
    except PermissionError:
        return "máy canh không có quyền đọc"
    except OSError:
        return "không có file"


def channel_lines(view: dict[str, Any], limit: int) -> list[str]:
    state, code, minutes = view["kenh"], view["kenh_code"], view["kenh_minutes"]
    if not view["enabled"] or (state == "online" and not code):
        return []
    if minutes is not None and minutes < (max(limit, PAIRING_MINUTES) if state == "login_pending" else limit):
        return []
    if state == "online":   # kênh giữ nhiều nick: còn một nick chạy thì vẫn `online`, kèm mã của nick đang hỏng
        text = "một nick WeChat đã nối không nhận được tin, nick khác vẫn chạy"
    elif state == "offline" and not code:   # bộ não tự đặt khi socket đứt
        text = "tiến trình kênh không nối với bộ não"
    else:
        text = CHANNEL_TEXT.get(state, "kênh báo trạng thái lạ")
    detail = [code] if code else []
    if minutes is not None:
        detail.append(f"{minutes} phút")
    return [f"{PREFIX}{text} ({', '.join(detail)})." if detail else f"{PREFIX}{text}."]


def check(now: float, show: Callable[..., dict[str, str]]) -> list[str]:
    """Bot đứng máy hay mất kênh. Mỗi nguyên nhân một câu; bộ não đã dừng thì không kể thêm những gì đứng theo nó."""
    brain = unit_state(show, BRAIN)
    if brain == "off":
        return []
    if brain == "stopped":
        return [f"{PREFIX}bộ não đã dừng ({BRAIN}): không câu hỏi nào được trả lời."]
    limit = threshold()
    channel = unit_state(show, CHANNEL)
    stopped = [f"{PREFIX}kênh đã dừng hoặc bị tắt ({CHANNEL}): không nhận, không gửi được tin."] if channel != "up" else []
    view = read(now)
    if view.get("at") is None:
        return [*stopped, f"{PREFIX}không đọc được trạng thái của bộ não ({unreadable_reason()})."]
    if view["silent_minutes"] >= limit:
        since = f"{dt.datetime.fromisoformat(view['at']):%H:%M ngày %d/%m}"
        return [*stopped, f"{PREFIX}im lặng từ {since}, bộ não không ghi nhịp tim {view['silent_minutes']} phút."]
    found = stopped or channel_lines(view, limit)
    if view["error"]:
        found.append(f"{PREFIX}bộ não báo lỗi {view['error']}.")
    tools = view.get("tool_check") or {}
    if tools.get("failed") and tools.get("hours") is not None and tools["hours"] <= 26:
        names = ", ".join(item.split(":")[0] for item in tools["failed"][:5])
        found.append(f"{PREFIX}lượt tự kiểm lúc {dt.datetime.fromisoformat(tools['at']):%H:%M} có {len(tools['failed'])} công cụ đọc sổ lỗi ({names}).")
    return found


def check_daily(now: float, show: Callable[..., dict[str, str]]) -> list[str]:
    """Bộ đếm hôm nay vượt ngưỡng. Bộ não im hay file không đọc được là việc của `check`; số của hôm qua thì bỏ."""
    if unit_state(show, BRAIN) != "up":
        return []
    view = read(now)
    if view["state"] != "ok" or view["at"][:10] != dt.datetime.fromtimestamp(now, VN).date().isoformat():
        return []
    return [f"{PREFIX}hôm nay {view['counts'][name]} {text}." for name, limit, text in DAILY if view["counts"].get(name, 0) >= limit]
