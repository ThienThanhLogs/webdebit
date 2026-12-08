"""Windows scheduled entry point for collection, verified publication and fee posting."""
import argparse
import hashlib
import io
import json
import os
import subprocess
import sys
import tarfile
import tempfile
from datetime import UTC, datetime
from pathlib import Path

from zalo_agent.processors.insurance import build_rows, encode, rows_hash


def run(live, ocr_python, target):
    sys.path.insert(0, str(live))
    import collect_pdfs
    import insurance_sync

    group = collect_pdfs.resolve_conversation(insurance_sync.DEFAULT_CONVERSATION)
    state = live / "insurance-job-gone.json"
    gone = json.loads(state.read_text(encoding="utf-8")) if state.exists() else {}
    collected = collect_pdfs.collect(group, [live / "insurance-inbox"], gone=gone, log=lambda _msg: None)
    tmp = state.with_suffix(".tmp")
    tmp.write_text(json.dumps(gone, ensure_ascii=False), encoding="utf-8")
    tmp.replace(state)
    with tempfile.TemporaryDirectory(dir=live) as scratch:
        # The extractor also uses booking documents in the shared cache. Only
        # certificate PDFs attached in the configured group may leave the machine.
        subprocess.run([ocr_python, "-X", "utf8", live / "insurance_link.py", "--out-dir", scratch],
                       stdout=subprocess.DEVNULL, check=True,
                       env={**os.environ, "OMP_NUM_THREADS": "2", "MKL_NUM_THREADS": "2"})
        snapshot = json.loads((Path(scratch) / "insurance-snapshot.json").read_text(encoding="utf-8"))
        files = {}
        for _, _, urls, size, md5 in collect_pdfs.pdf_messages(group):
            for url in urls:
                if not collect_pdfs.allowed(url):
                    continue
                path = collect_pdfs.STORE / (hashlib.sha256(url.encode()).hexdigest() + ".pdf")
                if path.is_file():
                    data = path.read_bytes()
                    if (size is None or len(data) == size) and (not md5 or hashlib.md5(data).hexdigest() == md5):
                        files[hashlib.sha256(data).hexdigest()] = path
        rows = [row for row in build_rows(snapshot) if row["sha256"] in files]
        if not rows:
            raise RuntimeError("no verified certificates in group cache")
        manifest = encode(rows, rows_hash(rows), datetime.now(UTC).isoformat())
        archive = Path(scratch) / "bundle.tar"
        with tarfile.open(archive, "w") as bundle:
            member = tarfile.TarInfo("manifest.json")
            member.size = len(manifest)
            bundle.addfile(member, io.BytesIO(manifest))
            for digest in sorted({r["sha256"] for r in rows}):
                bundle.add(files[digest], arcname=digest, recursive=False)
        with archive.open("rb") as stream:
            published = subprocess.run(["ssh", "-o", "BatchMode=yes", target,
                            "flock -w 60 ~/webdebit-insurance/job.lock python3 ~/webdebit-insurance/tools/insurance_receive.py"],
                           stdin=stream, stdout=subprocess.PIPE, check=True)
    posted = subprocess.run(["ssh", "-o", "BatchMode=yes", target,
                    "flock -w 60 ~/webdebit-insurance/job.lock python3 ~/webdebit-insurance/tools/insurance_post.py --apply"],
                   stdout=subprocess.PIPE, check=True)
    report = {**json.loads(published.stdout), **json.loads(posted.stdout), "at": datetime.now(UTC).isoformat(),
              "expired_links": len(collected["gone"]), "failed_downloads": len(collected["failed"])}
    status = live / "insurance-job-status.json"
    tmp = status.with_suffix(".tmp")
    tmp.write_text(json.dumps(report), encoding="utf-8")
    tmp.replace(status)
    if collected["failed"]:
        raise RuntimeError(f"{len(collected['failed'])} downloads pending retry")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", required=True, type=Path)
    parser.add_argument("--ocr-python", required=True, type=Path)
    parser.add_argument("--target", required=True)
    args = parser.parse_args()
    run(args.live, args.ocr_python, args.target)
