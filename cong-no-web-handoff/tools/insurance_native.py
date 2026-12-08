#!/usr/bin/env python3
"""Receive from the bound Chromium extension: completed downloads of the insurance group, the texts of the booking
group (only their container-booking pairs are kept), and the extension's status."""
import hashlib
import json
import os
import re
import struct
import sys
import unicodedata
from datetime import UTC, datetime
from pathlib import Path

CONT_TOKEN = re.compile(r"(?<![A-Z0-9])[A-Z]{4}\d{7}(?![A-Z0-9])")


def filename_key(name):
    return "".join(c for c in unicodedata.normalize("NFKC", name) if unicodedata.category(c) != "Cf").strip().casefold()


def single_field(text, *labels):
    """The value after the first 'Label:' line, as insurance_link._single_field of the Windows job."""
    for label in labels:
        # [ \t]* not \s*: an empty 'Booking:' line must stay empty instead of swallowing the next line
        match = re.search(rf"^\W*{label}[ \t]*:[ \t]*(.+)$", text, re.I | re.M)
        if match:
            return match.group(1).strip()
    return None


def booking_pair(text):
    """(container, booking) of a message naming exactly one container and a booking line, else None.

    The rules of insurance_link.build_chat_index on the Windows job, so both read the same pair from a message."""
    tokens = set(CONT_TOKEN.findall(text))
    if len(tokens) != 1:
        return None
    booking = single_field(text, "Booking", "Book")
    found = re.search(r"[A-Z0-9]{6,}", booking.upper()) if booking else None
    return (tokens.pop(), found.group(0)) if found else None


def store_bookings(inbox, texts):
    """Merge the pairs of these texts into bookings.json. The texts themselves are not written anywhere.

    booking-reader.js sends its batches one at a time and waits for each answer, so no two writers meet here."""
    if not isinstance(texts, list) or not all(isinstance(text, str) for text in texts):
        return False
    path = inbox / "bookings.json"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        data = {"pairs": {}, "texts": 0}
    for container, booking in filter(None, map(booking_pair, texts)):
        data["pairs"][container] = sorted({*data["pairs"].get(container, []), booking})
    data["texts"] += len(texts)
    data["updated"] = datetime.now(UTC).isoformat(timespec="seconds")
    tmp = inbox / ("bookings-" + str(os.getpid()) + ".tmp")
    tmp.write_text(json.dumps(data, sort_keys=True), encoding="utf-8")
    tmp.chmod(0o600)
    tmp.replace(path)
    return True


def known_keys(value, ints=(), bools=(), texts=()):
    """Only these keys of a dict the page sent, each of its own type; anything else is dropped."""
    if not isinstance(value, dict):
        return None
    status = {k: value[k] for k in ints if type(value.get(k)) is int}
    status.update({k: value[k] for k in bools if type(value.get(k)) is bool})
    status.update({k: value[k][:80] for k in texts if isinstance(value.get(k), str)})
    return status


def booking_status(value):
    """Counts of the last visit to the booking group."""
    return known_keys(value, ("steps", "messages", "texts", "sent"), ("opened", "gap"), ("at", "error"))


def open_status(value):
    """Where the page stands for the insurance group (conversation.js state()): rows listed, rows selected, selected
    rows that are the group's, rows titled with its name, its bound row present, a search box, its name in the box."""
    return known_keys(value, ("rows", "selected", "mine", "titled"), ("bound", "box", "typed"))


def handle(msg, downloads=Path("/config/Downloads")):
    inbox = downloads / "webdebit-insurance"
    inbox.mkdir(mode=0o700, exist_ok=True)
    if msg["type"] == "status":
        status = {k: msg[k] for k in ("heading", "files", "controls")}
        # Automatic-download setting Chromium reports for Zalo Web ("allow" once the extension has set it).
        status["autoDownloads"] = str(msg.get("autoDownloads", ""))[:200]
        status["booking"] = booking_status(msg.get("booking"))
        status["open"] = open_status(msg.get("open"))
        tmp = inbox / ("status-" + str(os.getpid()) + ".tmp")
        tmp.write_text(json.dumps(status))
        tmp.replace(inbox / "status.json")
        return True
    if msg["type"] == "bookings":
        return store_bookings(inbox, msg["texts"])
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
                return handle({"type": "pdf", "path": str(candidate), "expected": name}, downloads)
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
