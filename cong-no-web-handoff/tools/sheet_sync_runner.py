"""Read-only Sheet snapshot runner for a service account."""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from typing import Any

from booking_file_source import read_booking, read_booking_road
from sheet_source_drop import source_drop
from webdebit_export_connector import read_export, read_road, read_source

TOKEN_URL = "https://oauth2.googleapis.com/token"
SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly"
# "booking": the partner booking file read directly (specs/v7-sheet-contract.md, phase 2b, booking_file_source.py),
# CONT BỘ included; needs --booking-id. Default since 2/12/2026 after both snapshots compared identical with
# "cont_nguon" on hao (READY rows and every compared field). "cont_nguon": the central tab of CHAU_HAO (phase 2a),
# kept as the rollback path (WEBDEBIT_SHEET_SOURCE=cont_nguon) while CHAU_HAO keeps CONT_NGUON and CONT_BO.
# "export": WEBDEBIT_EXPORT joined with BOOKING_DATA, older rollback path; remove it once the Sheet side drops them.
SOURCES = ("export", "cont_nguon", "booking")
DEFAULT_SOURCE = "booking"
# Hai lượt thử lại khi hết giờ; lượt đọc ~21 giây, cả ba lượt vẫn trong TimeoutStartSec=300 của unit.
RETRY_DELAYS = (5.0, 15.0)


def _b64(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def load_credentials(path: str | os.PathLike[str]) -> dict[str, str]:
    with open(path, encoding="utf-8") as stream:
        credentials = json.load(stream)
    if credentials.get("type") != "service_account":
        raise ValueError("credential is not a service account")
    for field in ("client_email", "private_key"):
        if not isinstance(credentials.get(field), str) or not credentials[field]:
            raise ValueError(f"credential missing {field}")
    return credentials


def make_assertion(credentials: dict[str, str], now: int | None = None,
                   signer: Callable[[bytes, bytes], bytes] | None = None, scope: str = SCOPE) -> str:
    issued = int(time.time()) if now is None else now
    header = _b64(json.dumps({"alg": "RS256", "typ": "JWT"}, separators=(",", ":")).encode())
    claims = _b64(json.dumps({
        "iss": credentials["client_email"],
        "scope": scope,
        "aud": TOKEN_URL,
        "iat": issued,
        "exp": issued + 3600,
    }, separators=(",", ":")).encode())
    signing_input = f"{header}.{claims}".encode("ascii")
    if signer is None:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", delete=False) as key:
            key.write(credentials["private_key"])
            key_path = key.name
        try:
            completed = subprocess.run(
                ["openssl", "dgst", "-sha256", "-sign", key_path],
                input=signing_input, capture_output=True, check=True,
            )
            signature = completed.stdout
        finally:
            os.unlink(key_path)
    else:
        signature = signer(signing_input, credentials["private_key"].encode())
    return f"{header}.{claims}.{_b64(signature)}"


def exchange_token(credentials: dict[str, str], opener: Callable[..., Any] = urllib.request.urlopen,
                   scope: str = SCOPE) -> str:
    assertion = make_assertion(credentials, scope=scope)
    body = urllib.parse.urlencode({
        "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
        "assertion": assertion,
    }).encode()
    request = urllib.request.Request(TOKEN_URL, data=body, method="POST",
                                     headers={"Content-Type": "application/x-www-form-urlencoded"})
    with opener(request, timeout=20) as response:
        payload = json.loads(response.read().decode("utf-8"))
    token = payload.get("access_token")
    if not isinstance(token, str) or not token:
        raise ValueError("token response missing access_token")
    return token


def _is_timeout(exc: BaseException) -> bool:
    # Hết giờ khi đang đọc là TimeoutError; hết giờ khi đang nối thì urllib bọc trong URLError.
    return isinstance(exc, TimeoutError) or (
        isinstance(exc, urllib.error.URLError) and isinstance(exc.reason, TimeoutError))


def with_timeout_retry(action: Callable[[], Any], delays: tuple[float, ...] = RETRY_DELAYS,
                       sleep: Callable[[float], None] = time.sleep) -> Any:
    """Gọi lại khi Google API hết giờ (audit DevOps 31/10, #14); lỗi khác hoặc hết lượt thì ném ra."""
    for attempt, delay in enumerate(delays, start=1):
        try:
            return action()
        except (TimeoutError, urllib.error.URLError) as exc:
            if not _is_timeout(exc):
                raise
            print(f"sheet-sync: Google API hết giờ (lượt {attempt}), thử lại sau {delay:g} giây",
                  file=sys.stderr, flush=True)
            sleep(delay)
    return action()


def run_once(credentials_path: str, spreadsheet_id: str, output_path: str,
             token_exchange: Callable[[dict[str, str]], str] = exchange_token,
             source: str = DEFAULT_SOURCE, sleep: Callable[[float], None] = time.sleep,
             booking_id: str | None = None) -> dict[str, Any]:
    if source not in SOURCES:
        raise ValueError("unknown sheet source")
    if source == "booking" and not booking_id:
        raise ValueError("booking source needs --booking-id/WEBDEBIT_BOOKING_SHEET_ID")
    credentials = load_credentials(credentials_path)

    def read() -> dict[str, Any]:
        token = token_exchange(credentials)
        if source == "booking":
            return read_booking(booking_id, token, spreadsheet_id)
        if source == "cont_nguon":
            return read_source(spreadsheet_id, token, include_mapping=True)
        return read_export(spreadsheet_id, token, include_booking=True, include_mapping=True)

    snapshot = with_timeout_retry(read, sleep=sleep)
    now = dt.datetime.now(dt.UTC)
    snapshot["runner"] = {"created_at": now.isoformat(), "mode": "read-only", "source": source}
    # Nguồn mất nhiều dòng cùng lúc: ghi các dòng mất để web không báo "Sheet đã xóa" (sheet_source_drop).
    drop = source_drop(read_previous(output_path), snapshot, now)
    if drop:
        snapshot["source_drop"] = drop
    write_snapshot(snapshot, output_path)
    return snapshot


def read_previous(output_path: str) -> dict[str, Any] | None:
    """Bản chụp đang nằm trên đĩa; chưa có hay hỏng thì None (không so được thì không chặn gì)."""
    try:
        previous = json.loads(pathlib.Path(output_path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return previous if isinstance(previous, dict) else None


def run_road_once(credentials_path: str, spreadsheet_id: str, output_path: str,
                  token_exchange: Callable[[dict[str, str]], str] = exchange_token,
                  sleep: Callable[[float], None] = time.sleep, booking_id: str | None = None) -> dict[str, Any]:
    """CONT_BO into `road.json` (NGUON-CHUYEN-01 GĐ2), or with `booking_id` the booking file's "CONT BỘ" tab (phase 2b).
    A failed read leaves the previous file as it was."""
    credentials = load_credentials(credentials_path)

    def read() -> dict[str, Any]:
        token = token_exchange(credentials)
        return read_booking_road(booking_id, token) if booking_id else read_road(spreadsheet_id, token)

    snapshot = with_timeout_retry(read, sleep=sleep)
    now = dt.datetime.now(dt.UTC)
    snapshot["runner"] = {"created_at": now.isoformat(), "mode": "read-only", "source": "booking" if booking_id else "cont_bo"}
    # Từ 12/12/2026 chuyến bộ cũng bị báo và máy xóa khi booking bộ không còn dòng (MAY-XOA-CHUYEN-01): chốt mất hàng loạt như biển.
    drop = source_drop(read_previous(output_path), snapshot, now)
    if drop:
        snapshot["source_drop"] = drop
    write_snapshot(snapshot, output_path)
    return snapshot


def write_snapshot(snapshot: dict[str, Any], output_path: str) -> None:
    """Atomic replace, mode 600: the API never reads a half-written file."""
    destination = pathlib.Path(output_path)
    destination.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=destination.parent,
                                     prefix=".sheet-snapshot-", delete=False) as stream:
        temporary = pathlib.Path(stream.name)
        json.dump(snapshot, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    try:
        os.chmod(temporary, 0o600)
        os.replace(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Read Sheet into a local review snapshot")
    parser.add_argument("--credentials", default=os.getenv("WEBDEBIT_GOOGLE_CREDENTIALS"))
    parser.add_argument("--spreadsheet-id", default=os.getenv("WEBDEBIT_SHEET_ID"))
    parser.add_argument("--output", default=os.getenv("WEBDEBIT_SNAPSHOT_PATH", "sheet-snapshot.json"))
    parser.add_argument("--source", choices=SOURCES, default=os.getenv("WEBDEBIT_SHEET_SOURCE", DEFAULT_SOURCE),
                        help="which tab(s) to read; env WEBDEBIT_SHEET_SOURCE")
    parser.add_argument("--road-output", default=os.getenv("WEBDEBIT_ROAD_SNAPSHOT_PATH"),
                        help="also read CONT_BO into this file (road.json); env WEBDEBIT_ROAD_SNAPSHOT_PATH, unset = skip")
    parser.add_argument("--booking-id", default=os.getenv("WEBDEBIT_BOOKING_SHEET_ID"),
                        help="partner booking file for --source booking; env WEBDEBIT_BOOKING_SHEET_ID")
    args = parser.parse_args()
    if not args.credentials or not args.spreadsheet_id:
        parser.error("set --credentials/WEBDEBIT_GOOGLE_CREDENTIALS and --spreadsheet-id/WEBDEBIT_SHEET_ID")
    if args.source == "booking" and not args.booking_id:
        parser.error("--source booking needs --booking-id/WEBDEBIT_BOOKING_SHEET_ID")
    # Nguồn booking đọc cả chuyến bộ từ cùng file; nguồn khác giữ CONT_BO trên CHAU_HAO.
    booking_id = args.booking_id if args.source == "booking" else None
    snapshot = run_once(args.credentials, args.spreadsheet_id, args.output, source=args.source, booking_id=booking_id)
    lost = {"source_drop": snapshot["source_drop"]["count"]} if snapshot.get("source_drop") else {}
    print(json.dumps({"output": args.output, "source": args.source, "row_count": snapshot["row_count"],
                      "sha256": snapshot["sha256"], **lost}))
    if args.road_output:
        try:
            road = run_road_once(args.credentials, args.spreadsheet_id, args.road_output, booking_id=booking_id)
        except (OSError, ValueError, urllib.error.URLError) as exc:
            # Bản chụp biển đã ghi; road.json giữ bản trước. Thoát lỗi để unit báo failed.
            print(f"sheet-sync: đọc CONT_BO lỗi: {exc}", file=sys.stderr, flush=True)
            return 1
        print(json.dumps({"output": args.road_output, "source": "booking" if booking_id else "cont_bo", "row_count": road["row_count"],
                          "sha256": road["sha256"]}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
