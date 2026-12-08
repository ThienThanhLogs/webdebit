"""Merge one machine's certificates into the existing insurance snapshot on hao."""
import hashlib
import json
import os
import sys
import tarfile
import tempfile
from pathlib import Path

from insurance_post import load_insurance_snapshot
from v7_insurance_queue import HEX64, MAX_PDF_BYTES, rows_hash


def replace(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
        try:
            handle.write(data)
            handle.flush()
            os.fchmod(handle.fileno(), 0o640)
            os.fsync(handle.fileno())
            handle.close()
            os.replace(handle.name, path)
        finally:
            Path(handle.name).unlink(missing_ok=True)


def receive(directory, stream):
    path = directory / "insurance-web.json"
    old = load_insurance_snapshot(path)
    with tarfile.open(fileobj=stream, mode="r|*") as archive:
        incoming = None
        for item in archive:
            if not item.isfile() or not 0 < item.size <= MAX_PDF_BYTES:
                raise ValueError("invalid bundle member")
            data = archive.extractfile(item).read()
            if item.name == "manifest.json" and incoming is None:
                incoming = json.loads(data)
                continue
            if not HEX64.fullmatch(item.name) or hashlib.sha256(data).hexdigest() != item.name:
                raise ValueError("invalid PDF digest")
            pdf = directory / "pdf" / (item.name + ".pdf")
            if not pdf.exists() or hashlib.sha256(pdf.read_bytes()).hexdigest() != item.name:
                replace(pdf, data)
    if not incoming or incoming["sha256"] != rows_hash(incoming["rows"]):
        raise ValueError("invalid manifest")
    rows = incoming["rows"]
    files = {row["sha256"] for row in rows}
    for digest in files:
        if not HEX64.fullmatch(digest) or not (directory / "pdf" / (digest + ".pdf")).is_file():
            raise ValueError("missing PDF")
    rows += [row for row in old["rows"] if row["sha256"] not in files]
    rows.sort(key=lambda r: (r["sha256"], r["cert_no"] or "", r["container"] or ""))
    digest = rows_hash(rows)
    if digest != old["sha256"]:
        incoming.update(rows=rows, sha256=digest, row_count=len(rows))
        replace(path, json.dumps(incoming, ensure_ascii=False).encode())
    print(json.dumps({"received_pdfs": len(files), "total_rows": len(rows)}))


if __name__ == "__main__":
    receive(Path("/srv/v7/insurance"), sys.stdin.buffer)
