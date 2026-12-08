#!/usr/bin/env python3
"""Receive a completed, group-selected download from the bound Chromium extension."""
import hashlib
import json
import os
import re
import struct
import sys
import unicodedata
from pathlib import Path


def filename_key(name):
    return "".join(c for c in unicodedata.normalize("NFKC", name) if unicodedata.category(c) != "Cf").strip().casefold()


def handle(msg):
    downloads = Path("/config/Downloads")
    inbox = downloads / "webdebit-insurance"
    inbox.mkdir(mode=0o700, exist_ok=True)
    if msg["type"] == "status":
        status = {k: msg[k] for k in ("heading", "files", "controls")}
        # Automatic-download setting Chromium reports for Zalo Web ("allow" once the extension has set it).
        status["autoDownloads"] = str(msg.get("autoDownloads", ""))[:200]
        tmp = inbox / ("status-" + str(os.getpid()) + ".tmp")
        tmp.write_text(json.dumps(status))
        tmp.replace(inbox / "status.json")
        return True
    name = msg["expected"]
    name = filename_key(name)
    if msg["type"] == "ready":
        if Path(name).name != name or not name.lower().endswith(".pdf"):
            return False
        checks = [0, 0, 0]
        for candidate in downloads.glob("*.pdf"):
            checks[0] += 1
            pattern = re.escape(name[:-4]) + r"(?: \(\d+\))?\.pdf"
            match = re.fullmatch(pattern, filename_key(candidate.name), re.I)
            checks[1] += bool(match)
            if candidate.stat().st_ctime * 1000 < msg["at"] - 1000:
                continue
            checks[2] += 1
            if match:
                return handle({"type": "pdf", "path": str(candidate), "expected": name})
        def shape(s):
            return re.sub(r"[A-Za-z0-9]", "x", s)
        (inbox / "match-counts.json").write_text(json.dumps({"counts": checks, "expectedShape": shape(name),
            "latestShape": shape(max(downloads.glob("*.pdf"), key=lambda p: p.stat().st_ctime).name) if checks[0] else ""}))
        return False
    path = Path(msg["path"])
    if (msg["type"] != "pdf" or path.is_symlink() or path.resolve().parent != downloads or
            Path(name).name != name or not name.lower().endswith(".pdf") or
            not re.fullmatch(re.escape(name[:-4]) + r"(?: \(\d+\))?\.pdf", filename_key(path.name), re.I) or
            not 0 < path.stat().st_size <= 25 * 1024 * 1024):
        return False
    data = path.read_bytes()
    if not data.startswith(b"%PDF-"):
        return False
    folder = inbox / "pdf"
    folder.mkdir(mode=0o700, exist_ok=True)
    target = folder / (hashlib.sha256(data).hexdigest()[:24] + "-" + name)
    if not target.exists():
        os.link(path, target)
    return True


if __name__ == "__main__":
    size, = struct.unpack("=I", sys.stdin.buffer.read(4))
    try:
        ok = size < 16384 and handle(json.loads(sys.stdin.buffer.read(size)))
    except (OSError, ValueError, KeyError, TypeError):
        ok = False
    payload = json.dumps({"ok": bool(ok)}).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(payload)) + payload)
