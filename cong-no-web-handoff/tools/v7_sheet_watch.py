"""Máy canh Sheet (CANH-SHEET-01): đọc Sheet ngay khi file nguồn đổi, thay vì chờ lượt 15 phút.

Mỗi 30 giây hỏi Drive API giờ sửa (`modifiedTime`) của các file nguồn: CHAU_HAO (`WEBDEBIT_SHEET_ID`) và file booking của đối tác
(`WEBDEBIT_BOOKING_SHEET_ID`). File nào đổi so với lần đã báo thì chờ file đứng yên 60 giây (người còn đang gõ dở thì chưa đọc),
hoặc đã chờ quá 5 phút khi người ta gõ liền tay, rồi ghi file tín hiệu của nút "Làm mới" (specs/v7-sheet-refresh.md): unit `.path`
chạy các runner chỉ đọc y như khi bấm tay. Máy không đọc nội dung Sheet, không ghi gì ngoài file tín hiệu và file trạng thái của nó.
Lịch 15 phút giữ nguyên làm lưới đỡ khi máy này dừng.

Chạy dài (systemd `Restart=always`); thấy symlink release đổi thì tự thoát để systemd chạy lại bằng mã mới.
"""

from __future__ import annotations

import argparse
import datetime as dt
import http.client
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from pathlib import Path
from typing import Any

from sheet_sync_runner import exchange_token, load_credentials

DRIVE_FILE = "https://www.googleapis.com/drive/v3/files/"
DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.metadata.readonly"
WATCH_ENV = ("WEBDEBIT_SHEET_ID", "WEBDEBIT_BOOKING_SHEET_ID")
SIGNAL = "/var/lib/webdebit-sheet-sync/refresh.request"
STATE = "/var/lib/webdebit-sheet-sync/sheet-watch.json"
INTERVAL = 30.0
QUIET = 60.0          # file đứng yên chừng này giây mới đọc: tránh đọc dòng đang gõ dở
MAX_WAIT = 300.0      # gõ liền tay không nghỉ đủ 60 giây thì vẫn đọc sau chừng này giây
TOKEN_SECONDS = 45 * 60   # token Google sống 1 giờ; đổi sớm
ACTOR = "máy canh Sheet"


def parse_time(text: str) -> float:
    return dt.datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp()


def iso(seconds: float) -> str:
    return dt.datetime.fromtimestamp(seconds, dt.UTC).isoformat()


def fetch_modified(file_id: str, token: str, opener: Callable[..., Any] = urllib.request.urlopen) -> str:
    """Giờ sửa của file theo Drive (chỉ thông tin file, không đọc nội dung)."""
    url = DRIVE_FILE + urllib.parse.quote(file_id, safe="") + "?fields=modifiedTime&supportsAllDrives=true"
    request = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
    with opener(request, timeout=20) as response:
        modified = json.loads(response.read().decode("utf-8")).get("modifiedTime")
    if not isinstance(modified, str) or not modified:
        raise ValueError("Drive không trả modifiedTime")
    parse_time(modified)
    return modified


def decide(observed: dict[str, str], files: dict[str, dict], now: float,
           quiet: float = QUIET, max_wait: float = MAX_WAIT) -> tuple[list[str], dict[str, dict]]:
    """(file cần đọc ngay, trạng thái mới). `files[key]` = {"acted": giờ sửa đã báo, "pending_since": lúc thấy đổi}.

    Lần đầu thấy một file thì chỉ ghi mốc, không báo: lượt 15 phút đã đọc bản hiện tại."""
    files = {key: dict(entry) if isinstance(entry, dict) else {} for key, entry in files.items()}
    ready = []
    for key, modified in observed.items():
        entry = files.get(key)
        try:
            acted = parse_time(entry["acted"])
        except (TypeError, KeyError, ValueError, AttributeError):   # chưa có, hoặc file trạng thái hỏng: ghi lại mốc
            files[key] = {"acted": modified}
            continue
        changed = parse_time(modified)
        if changed <= acted:
            entry.pop("pending_since", None)
            continue
        since = entry.setdefault("pending_since", now)
        if now - changed >= quiet or now - since >= max_wait:
            ready.append(key)
            files[key] = {"acted": modified}
    return ready, files


def write_signal(path: str | os.PathLike[str], now: float) -> None:
    # Cùng dạng với nút Làm mới (web/v7_sheet_refresh.py). Ghi thẳng, không đổi tên: unit .path bắt sự kiện đóng file sau khi ghi.
    with open(path, "w", encoding="utf-8") as stream:
        json.dump({"requested_at": iso(now), "actor": ACTOR}, stream, ensure_ascii=False)
        stream.write("\n")


def load_state(path: str | os.PathLike[str]) -> dict:
    try:
        state = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"files": {}}
    return state if isinstance(state, dict) and isinstance(state.get("files"), dict) else {"files": {}}


def save_state(path: str | os.PathLike[str], state: dict) -> None:
    target = Path(path)
    temp = target.with_name(target.name + ".tmp")
    temp.write_text(json.dumps(state, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    os.replace(temp, target)


class Watcher:
    """Một lượt hỏi (`poll`) tách khỏi vòng lặp để test không cần mạng hay giờ thật."""

    def __init__(self, credentials: dict[str, str], watch: dict[str, str], signal: str, state_path: str, *,
                 exchange: Callable[..., str] = exchange_token, fetch: Callable[[str, str], str] = fetch_modified,
                 log: Callable[[str], None] = lambda line: print(line, flush=True)):
        self.credentials, self.watch, self.signal, self.state_path = credentials, watch, signal, state_path
        self.exchange, self.fetch, self.log = exchange, fetch, log
        self.state = load_state(state_path)
        self.token: tuple[str, float] | None = None

    def _token(self, now: float) -> str:
        if self.token is None or now - self.token[1] >= TOKEN_SECONDS:
            self.token = (self.exchange(self.credentials, scope=DRIVE_SCOPE), now)
        return self.token[0]

    def poll(self, now: float) -> list[str]:
        """Hỏi giờ sửa mọi file, báo đọc khi cần, ghi trạng thái. Trả các file vừa báo."""
        try:
            token = self._token(now)
            observed = {key: self.fetch(file_id, token) for key, file_id in self.watch.items()}
        except (OSError, ValueError, http.client.HTTPException) as exc:   # URLError/HTTPError là OSError; lượt sau thử lại
            if isinstance(exc, urllib.error.HTTPError) and exc.code == 401:
                self.token = None
            error = f"{type(exc).__name__}: {exc}"
            if error != self.state.get("error"):
                self.log(json.dumps({"error": error}, ensure_ascii=False))
            self.state["error"] = error
            save_state(self.state_path, self.state)
            return []
        if self.state.get("error"):
            self.log(json.dumps({"recovered": True}))
        ready, self.state["files"] = decide(observed, self.state.get("files", {}), now)
        if ready:
            write_signal(self.signal, now)
            self.state["signaled_at"] = iso(now)
            # Trễ từ lúc sửa cuối tới lúc báo: đo để chỉnh QUIET/INTERVAL (CANH-SHEET-01, CÒN MỞ).
            lag = {key: round(now - parse_time(observed[key])) for key in ready}
            self.log(json.dumps({"signal": ready, "lag_seconds": lag}, ensure_ascii=False))
        self.state.update(error=None, polled_at=iso(now))
        save_state(self.state_path, self.state)
        return ready


def release_of(path: str) -> Path:
    return Path(path).resolve().parent


def main(argv: list[str] | None = None, sleep: Callable[[float], None] = time.sleep) -> int:
    parser = argparse.ArgumentParser(description="Canh giờ sửa file Google Sheet nguồn, báo đọc Sheet ngay khi file đổi")
    parser.add_argument("--credentials", default=os.getenv("WEBDEBIT_GOOGLE_CREDENTIALS"))
    parser.add_argument("--signal", default=SIGNAL)
    parser.add_argument("--state", default=STATE)
    parser.add_argument("--interval", type=float, default=INTERVAL)
    parser.add_argument("--once", action="store_true", help="hỏi một lượt rồi thoát")
    args = parser.parse_args(argv)
    watch = {name: os.environ[name].strip() for name in WATCH_ENV if os.getenv(name, "").strip()}
    if not args.credentials or not watch:
        parser.error("cần WEBDEBIT_GOOGLE_CREDENTIALS và ít nhất một trong " + ", ".join(WATCH_ENV))
    watcher = Watcher(load_credentials(args.credentials), watch, args.signal, args.state)
    started = release_of(__file__)
    while True:
        watcher.poll(time.time())
        if args.once:
            return 0
        sleep(args.interval)
        if release_of(__file__) != started:
            print(json.dumps({"restart": "release đổi"}), flush=True)
            return 0


if __name__ == "__main__":
    sys.exit(main())
