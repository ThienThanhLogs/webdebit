"""Máy canh: bot WeChat hỏi đáp còn chạy và còn nhận tin (WECHAT-BOT-01; CANH-BAO-01 bổ sung 23/12/2026; specs/v7-canh-bao.md).

Hai unit trên hao: bộ não `v7-wechat-bot` và kênh `v7-wechat-kenh`. Khác bot Zalo ở hai chỗ, nên là module riêng:
- hỏi systemd trước. Unit còn bật (`enabled`) mà đã dừng thì báo ngay, không chờ ngưỡng im lặng. Bot tự chạy lại khi đổi bản phát hành
  thì systemd ghi `activating`, không phải `inactive`, nên không báo nhầm; kẹt ở `activating` thì nhịp tim đứng và ngưỡng im lặng bắt. Bộ
  não đã tắt hẳn (`systemctl disable --now`) hay chưa cài thì im cả mục;
- đếm số lần systemd ghi unit thoát lỗi hay tự chạy lại (`restarts`): chết đi sống lại mà lần nào cũng kịp ghi nhịp tim thì file trạng thái
  trông vẫn tốt, số phút mất kênh cũng đếm lại từ 0 mỗi lần;
- không có file trạng thái là lỗi, không phải "chưa cài": máy canh thiếu quyền đọc hay bot chưa ghi được đều phải có người biết.

Trạng thái lấy từ `status.json` bộ não ghi mỗi phút (`zalo_bot/state.py`), đọc bằng bộ đọc của bot Zalo (`v7_machine.zalo_bot`): chỉ mã, số
đếm và giờ. Máy canh chỉ cần đọc được đúng file này; cách cấp quyền ở runbook, đường dẫn ở `WEBDEBIT_WECHAT_BOT_STATUS`.

`check`: không ai được bot trả lời (đứng máy, mất kênh, chết đi sống lại), cả ngày đêm vì hai unit chạy trên hao. `check_daily`: bot còn trả
lời mà có việc phải xem (bộ đếm trong ngày, một nick hỏng, bộ não báo lỗi, lượt tự kiểm). Hai nhóm báo riêng vì phần sau đỏ kéo dài: bộ đếm
tới nửa đêm, lượt tự kiểm tới 26 giờ, lỗi bộ não tới khi chạy lại; chung nhóm thì bot dừng sau đó không có email mới. Bộ đếm nằm trong bộ nhớ
của bộ não: bộ não chạy lại thì đếm lại từ 0. Không phép nào ở đây xét câu trả lời đúng hay sai.
"""

from __future__ import annotations

import datetime as dt
import json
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
# Chết đi sống lại, đếm trong LOOP_MINUTES phút. Đo trên hao 15–23/12/2026: chưa lần nào thoát lỗi; đổi bản phát hành là thoát sạch, nhiều nhất
# 6 lần một giờ. Nên thoát lỗi 3 lần đã là bất thường, còn chạy lại sau khi thoát sạch thì phải gấp đôi mức đó.
LOOP_MINUTES, FAILURES, RESTARTS = 60, 3, 12
UNIT_FAILED, UNIT_RESTARTED = "d9b373ed55a64feb8242e02dbe79a49c", "5eb03494b6584870a536b337290809b3"   # mã tin cố định của systemd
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


def restarts(run: Callable = subprocess.run, can_read: Callable[[], bool] | None = None) -> dict[str, tuple[int, int]] | None:
    """{unit: (số lần thoát lỗi, số lần systemd tự chạy lại)} trong LOOP_MINUTES phút qua. None: không đọc được journal, người gọi phải nói ra.
    `_PID=1`: chỉ tính dòng của chính systemd, tiến trình khác tự ghi trường UNIT thì bỏ."""
    import v7_offsite_watch  # máy canh đã có nhóm systemd-journal cho phép kiểm bản sao ngoài máy
    if not (can_read or v7_offsite_watch.readable)():
        return None
    names = {f"{name}.service": name for name in (BRAIN, CHANNEL)}
    try:
        output = run(["journalctl", "--quiet", "--no-pager", "--since", f"-{LOOP_MINUTES}min", "--output=json", "--output-fields=UNIT,MESSAGE_ID", "_PID=1",
                      *(f"UNIT={unit}" for unit in names), f"MESSAGE_ID={UNIT_FAILED}", f"MESSAGE_ID={UNIT_RESTARTED}"],
                     capture_output=True, text=True, timeout=30, check=True).stdout
        seen = [(names.get(entry.get("UNIT")), entry.get("MESSAGE_ID")) for entry in map(json.loads, output.splitlines())]
    except (OSError, ValueError, AttributeError, subprocess.SubprocessError):
        return None
    return {name: (seen.count((name, UNIT_FAILED)), seen.count((name, UNIT_RESTARTED))) for name in names.values()}


def loop_lines(counts: dict[str, tuple[int, int]] | None) -> list[str]:
    found = []
    for name, label in ((BRAIN, "bộ não"), (CHANNEL, "kênh")):
        failures, again = (counts or {}).get(name, (0, 0))
        if failures >= FAILURES:
            found.append(f"{PREFIX}{label} chết rồi chạy lại liên tục ({name}): {failures} lần thoát lỗi trong {LOOP_MINUTES} phút.")
        elif again >= RESTARTS:
            found.append(f"{PREFIX}{label} tự chạy lại liên tục ({name}): {again} lần trong {LOOP_MINUTES} phút.")
    return found


def unreadable_reason() -> str:
    """Mở thử file chứ không `stat`: file gắn qua `BindReadOnlyPaths` vẫn `stat` được khi không có quyền đọc. Bot không bao giờ ghi file trống
    (thay file một lần), nên trống là điểm gắn systemd để lại khi file gốc không có."""
    try:
        with status_path().open("rb") as stream:
            return "file sai khuôn hoặc sai giờ" if stream.read(1) else "không có file"
    except PermissionError:
        return "máy canh không có quyền đọc"
    except OSError:
        return "không có file"


def channel_lines(view: dict[str, Any], limit: int) -> list[str]:
    """Kênh không nhận được tin quá ngưỡng. Kênh giữ nhiều nick: còn một nick chạy thì vẫn `online`, kèm mã của nick đang hỏng."""
    state, code, minutes = view["kenh"], view["kenh_code"], view["kenh_minutes"]
    if not view["enabled"] or (state == "online" and not code):
        return []
    if minutes is not None and minutes < (max(limit, PAIRING_MINUTES) if state == "login_pending" else limit):
        return []
    if state == "online":
        text = "một nick WeChat đã nối không nhận được tin, nick khác vẫn chạy"
    elif state == "offline" and not code:   # bộ não tự đặt khi socket đứt
        text = "tiến trình kênh không nối với bộ não"
    else:
        text = CHANNEL_TEXT.get(state, "kênh báo trạng thái lạ")
    detail = [code] if code else []
    if minutes is not None:
        detail.append(f"{minutes} phút")
    return [f"{PREFIX}{text} ({', '.join(detail)})." if detail else f"{PREFIX}{text}."]


def check(now: float, show: Callable[..., dict[str, str]], journal: Callable[[], dict[str, tuple[int, int]] | None] = restarts) -> list[str]:
    """Không ai được bot trả lời. Bộ não đã dừng thì không kể thêm những gì đứng theo nó."""
    brain = unit_state(show, BRAIN)
    if brain == "off":
        return []
    if brain == "stopped":
        return [f"{PREFIX}bộ não đã dừng ({BRAIN}): không câu hỏi nào được trả lời."]
    limit = threshold()
    channel = unit_state(show, CHANNEL)
    stopped = [f"{PREFIX}kênh đã dừng hoặc bị tắt ({CHANNEL}): không nhận, không gửi được tin."] if channel != "up" else []
    found = [*loop_lines(journal()), *stopped]
    view = read(now)
    if view.get("at") is None:
        return [*found, f"{PREFIX}không đọc được trạng thái của bộ não ({unreadable_reason()})."]
    if view["silent_minutes"] >= limit:
        since = f"{dt.datetime.fromisoformat(view['at']):%H:%M ngày %d/%m}"
        return [*found, f"{PREFIX}im lặng từ {since}, bộ não không ghi nhịp tim {view['silent_minutes']} phút."]
    return found if stopped or view["kenh"] == "online" else [*found, *channel_lines(view, limit)]


def check_daily(now: float, show: Callable[..., dict[str, str]], journal: Callable[[], dict[str, tuple[int, int]] | None] = restarts) -> list[str]:
    """Bot còn trả lời mà có việc phải xem. Bộ não im hay file không đọc được là việc của `check`; bộ đếm của hôm qua thì bỏ."""
    if unit_state(show, BRAIN) != "up":
        return []
    found = [] if journal() is not None else [f"{PREFIX}máy canh không đọc được journal nên không biết bot có chết đi sống lại hay không."]
    view = read(now)
    if view["state"] != "ok":
        return found
    if view["kenh"] == "online":
        found += channel_lines(view, threshold())
    if view["error"]:
        found.append(f"{PREFIX}bộ não báo lỗi {view['error']}.")
    tools = view.get("tool_check") or {}
    if tools.get("failed") and tools.get("hours") is not None and tools["hours"] <= 26:
        names = ", ".join(item.split(":")[0] for item in tools["failed"][:5])
        found.append(f"{PREFIX}lượt tự kiểm lúc {dt.datetime.fromisoformat(tools['at']):%H:%M} có {len(tools['failed'])} công cụ đọc sổ lỗi ({names}).")
    if view["at"][:10] == dt.datetime.fromtimestamp(now, VN).date().isoformat():
        found += [f"{PREFIX}hôm nay {view['counts'][name]} {text}." for name, limit, text in DAILY if view["counts"].get(name, 0) >= limit]
    return found
