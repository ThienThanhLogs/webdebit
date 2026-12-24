"""Import the PDFs the Zalo bot channel downloaded (zalo_bot/kenh/giay.js) on hao under the existing insurance job lock.

Each PDF is read on its own. One that cannot be read (OCR timeout, broken file) waits 1 h, 2 h, 4 h ... at most a
day before the next try and never holds back the others. A PDF that is not a certificate is remembered, so OCR runs
once per PDF for each version of the reading code instead of every five minutes.

Bookings come from the booking group's messages, as on the Windows job: the bot channel keeps the
container-booking pairs in bookings.json, and bookings-seed.json holds the pairs of the messages before it ran. The
certificate itself adds the booking that its label or its bill of lading names. A certificate already in the snapshot
whose container has a booking message its rows lack is read again once to take it.
"""
import contextlib
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import time
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path

import insurance_link as parser
import pymupdf
from insurance_receive import load_insurance_snapshot, receive
from zalo_agent.processors.insurance import build_rows, encode, rows_hash

STATE = "webdebit-insurance/import-state.json"
INBOX = Path("/srv/v7/zalo-giay")   # v7zalokenh writes, the aohanh group reads
SEED = "webdebit-insurance/bookings-seed.json"
CONTAINER = re.compile(r"[A-Z]{4}\d{7}")
BOOKING = re.compile(r"[A-Z0-9]{6,}")
BILL_OF_LADING = re.compile(r"[A-Z]{4}([A-Z0-9]{8,})")   # carrier code, then its number; a container has only 7 after it
RETRY_SECONDS = 3600
RETRY_LIMIT_SECONDS = 86400
# Tesseract drops or swaps digits of clearly printed amounts, on different scans at each resolution: no single one reads
# them all. A scan is read at the first; only a certificate that fails its own checks is read again at the second.
OCR_DPI, SECOND_OCR_DPI = 200, 300


def load_chat(paths):
    """container -> {"bookings": set}, the part of the Windows job's chat index that linking uses."""
    chat = defaultdict(lambda: {"bookings": set()})
    for path in paths:
        try:
            pairs = json.loads(path.read_text(encoding="utf-8"))["pairs"]
        except FileNotFoundError:
            continue
        for container, bookings in pairs.items():
            if CONTAINER.fullmatch(container):
                chat[container]["bookings"].update(b for b in bookings if isinstance(b, str) and BOOKING.fullmatch(b))
    return dict(chat)


def missing_bookings(rows, chat):
    """Bookings the chat index has for these certificate rows' containers that the rows do not carry yet."""
    return sorted({booking for row in rows if row.get("container")
                   for booking in chat.get(row["container"], {}).get("bookings", ())
                   if booking not in (row.get("bookings") or [])})


def read_text(pdf, dpi):
    runtime = Path.home() / "webdebit-insurance/text-runtime/usr"
    env = {**os.environ, "LD_LIBRARY_PATH": str(runtime / "lib/x86_64-linux-gnu"),
           "TESSDATA_PREFIX": str(runtime / "share/tesseract-ocr/5/tessdata"), "OMP_THREAD_LIMIT": "1"}
    pages = []
    with pymupdf.open(pdf) as doc:
        for page in list(doc)[:4]:
            text_layer = page.get_text()
            if len(text_layer.strip()) >= 80:
                pages.append(text_layer)
            else:
                image = page.get_pixmap(dpi=dpi).tobytes("png")
                pages.append(subprocess.run([runtime / "bin/tesseract", "stdin", "stdout", "-l", "vie+eng"],
                                            input=image, capture_output=True, env=env, timeout=120,
                                            check=True).stdout.decode("utf-8"))
    return "\n".join(pages)


def confirmed(first, second):
    """Whether a second reading may replace one that failed its checks: it passes its own, makes and passes every check
    the first failed, and contradicts nothing the first read. The certificate number keys the posted fee, so both must
    have read the same one."""
    return (second["status"] == "ok" and second["cert_no"] == first["cert_no"]
            and first["containers"] in ([], second["containers"])
            and first["total_vnd"] in (None, second["total_vnd"])
            and all(second["checks"].get(name) for name, passed in first["checks"].items() if not passed))


def extract(pdf, digest, chat):
    text = read_text(pdf, OCR_DPI)
    if parser.classify(text) != "certificate":
        return []
    named = parser.CONT_TOKEN.findall(pdf.name.upper())
    cert = parser.parse_certificate(text, named)
    if cert["status"] != "ok":
        # Without a confirmed second reading the first goes to a person, as it is.
        with contextlib.suppress(subprocess.SubprocessError):
            second_text = read_text(pdf, SECOND_OCR_DPI)
            second = parser.parse_certificate(second_text, named)
            if confirmed(cert, second):
                text, cert = second_text, second
    document = {"file": str(pdf), "meta": {}, "kind": "certificate", "cert": cert, "sha256": digest}
    rows = parser.link([document], chat)
    # A printed booking label counts as well, and so does a bill of lading that is the booking number behind the
    # carrier's four letters. Neither identifies a trip alone: the web and the posting worker still ask for one trip
    # with both this container and this booking, so a bill the carrier numbered on its own matches nothing.
    printed = {b.upper() for b in re.findall(
        r"(?im)\b(?:Booking|BKG)\s*(?:No\.?|number|#)\s*[:|]\s*([A-Z0-9][A-Z0-9-]{5,30})\b", text)}
    if bill := BILL_OF_LADING.fullmatch(cert.get("bl_no") or ""):
        printed.add(bill[1])
    for row in rows:
        row["chat_bookings"] = sorted(set(row["chat_bookings"]) | printed)
    return build_rows({"schema_version": 1, "rows": rows})


def reader_version():
    """Hash of the code that turns a PDF into rows: when it changes, earlier verdicts are read again."""
    digest = hashlib.sha256()
    for source in (__file__, getattr(parser, "__file__", None),
                   getattr(sys.modules.get(build_rows.__module__), "__file__", None)):
        if source:
            digest.update(Path(source).read_bytes())
    return digest.hexdigest()


def load_state(path, version):
    """Verdicts of earlier runs (not a certificate, failed, bookings already read again for); all forgotten when the
    reading code changed."""
    try:
        state = json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        state = {}
    if not isinstance(state, dict) or state.get("reader") != version:
        state = {}
    return {"reader": version, "other": set(state.get("other", [])), "failed": dict(state.get("failed", {})),
            "relinked": dict(state.get("relinked", {}))}


def save_state(path, state):
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps({"reader": state["reader"], "other": sorted(state["other"]), "failed": state["failed"],
                               "relinked": state["relinked"]}), encoding="utf-8")
    tmp.chmod(0o600)
    tmp.replace(path)


def due(failure, now):
    wait = min(RETRY_SECONDS * 2 ** (failure["count"] - 1), RETRY_LIMIT_SECONDS)
    return now >= failure["at"] + wait


def add(root, digest, data, rows):
    """Hand one certificate to the receiver the Windows job also uses, as a bundle of one PDF."""
    content = encode(rows, rows_hash(rows), datetime.now(UTC).isoformat())
    with tempfile.TemporaryFile() as stream:
        with tarfile.open(fileobj=stream, mode="w") as bundle:
            for name, payload in (("manifest.json", content), (digest, data)):
                info = tarfile.TarInfo(name)
                info.size = len(payload)
                bundle.addfile(info, io.BytesIO(payload))
        stream.seek(0)
        receive(root, stream)


def run(now=time.time):
    root = Path("/srv/v7/insurance")
    state_path = Path.home() / STATE
    state = load_state(state_path, reader_version())
    chat = load_chat([INBOX / "bookings.json", Path.home() / SEED])
    known = defaultdict(list)
    for row in load_insurance_snapshot(root / "insurance-web.json")["rows"]:
        known[row["sha256"]].append(row)
    counts = {"downloads": 0, "known": 0, "added": 0, "relinked": 0, "other": 0, "failed": 0, "waiting": 0}
    for pdf in sorted(INBOX.glob("*.pdf")):
        if pdf.is_symlink() or not 0 < pdf.stat().st_size <= 25 * 1024 * 1024:
            continue
        data = pdf.read_bytes()
        if not data.startswith(b"%PDF-"):
            continue
        counts["downloads"] += 1
        digest = hashlib.sha256(data).hexdigest()
        failure = state["failed"].get(digest)
        # Already in the snapshot: read again only for bookings its rows lack, once for each set of them, or when it
        # still needs a person, once for each version of the reading code.
        missing = missing_bookings(known[digest], chat) if digest in known else []
        unread = digest in known and any(row.get("status") == "review" for row in known[digest])
        if digest in known and (not (missing or unread) or state["relinked"].get(digest) == missing):
            counts["known"] += 1
            continue
        if digest in state["other"]:
            counts["other"] += 1
            continue
        if failure and not due(failure, now()):
            counts["waiting"] += 1
            continue
        try:
            rows = extract(pdf, digest, chat)
            if rows:
                add(root, digest, data, rows)
        except Exception as error:  # noqa: BLE001 - one unreadable PDF must not hold back the others
            state["failed"][digest] = {"at": now(), "count": (failure or {}).get("count", 0) + 1}
            counts["failed"] += 1
            # Only the error class and a hash prefix: the log must not carry file names or certificate text.
            print(f"failed {digest[:12]} {type(error).__name__}", file=sys.stderr)
        else:
            state["failed"].pop(digest, None)
            if digest in known:
                state["relinked"][digest] = missing
                counts["relinked"] += 1
            elif rows:
                known[digest] = rows
                counts["added"] += len(rows)
            else:
                state["other"].add(digest)
                counts["other"] += 1
        save_state(state_path, state)
    print(json.dumps(counts))
    return 1 if counts["failed"] or counts["waiting"] else 0


if __name__ == "__main__":
    sys.exit(run())
