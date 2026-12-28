"""Bounded retries for individual read-only Sheets requests. Never log URLs or payloads."""
from __future__ import annotations

import gzip
import http.client
import json
import os
import sys
import time
import urllib.error
from contextlib import contextmanager
from contextvars import ContextVar

# Both services on hao have private /tmp but share the snapshot directory.
SHARED_DIR = "/var/lib/webdebit-sheet-sync"
DEADLINE = ContextVar("sheet_deadline", default=None)


class SheetReadError(OSError):
    """Request budget spent. Do not restart the whole booking via with_timeout_retry."""


@contextmanager
def budget(seconds):
    key = DEADLINE.set(time.monotonic() + seconds)
    try:
        yield
    finally:
        DEADLINE.reset(key)


def remaining(end):
    left = end - time.monotonic()
    if left <= 0:
        raise SheetReadError("sheet deadline")
    return left


@contextmanager
def serialize(stage, end):
    if stage == "monthly_tabs" or not sys.platform.startswith("linux") or not os.path.isdir(SHARED_DIR):
        yield
        return

    import fcntl
    fd = os.open(SHARED_DIR, os.O_RDONLY | os.O_DIRECTORY)
    try:
        while True:
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                time.sleep(min(0.25, remaining(end)))
        yield
    finally:
        os.close(fd)


def transient(exc):
    if isinstance(exc, urllib.error.HTTPError):
        return exc.code in (408, 429, 500, 502, 503, 504)
    if isinstance(exc, urllib.error.URLError):
        exc = exc.reason
    return isinstance(exc, (TimeoutError, ConnectionError, http.client.IncompleteRead))


def read_json(request, opener, stage) -> dict:
    request.add_header("Accept-Encoding", "gzip")
    request.add_header("User-Agent", "WebDebit (gzip)")
    end = DEADLINE.get() or time.monotonic() + 185
    for attempt, limit in enumerate((60, 90), 1):
        start = time.monotonic()
        metrics = {"sheet_read": stage, "attempt": attempt}
        try:
            with serialize(stage, end):
                sent = time.monotonic()
                metrics["wait_ms"] = round((sent - start) * 1000)
                with opener(request, timeout=min(limit, remaining(end))) as response:
                    metrics["headers_ms"] = round((time.monotonic() - sent) * 1000)
                    data = response.read()
                    metrics["bytes"] = len(data)
                    if getattr(response, "headers", {}).get("Content-Encoding") == "gzip":
                        data = gzip.decompress(data)
                payload = json.loads(data)
                if not isinstance(payload, dict):
                    raise SheetReadError(stage)
                return payload
        except (OSError, http.client.IncompleteRead, EOFError) as exc:
            metrics["error"] = type(exc).__name__
            if isinstance(exc, urllib.error.HTTPError):
                metrics["status"] = exc.code
                exc.close()
            if isinstance(exc, urllib.error.HTTPError) and not transient(exc):
                raise
            if not transient(exc) or attempt == 2:
                raise SheetReadError(stage) from exc
        finally:
            metrics["elapsed_ms"] = round((time.monotonic() - start) * 1000)
            print(json.dumps(metrics), file=sys.stderr, flush=True)
        # Release the shared book during backoff so another reader can proceed.
        time.sleep(min(5, remaining(end)))
    raise SheetReadError(stage)
