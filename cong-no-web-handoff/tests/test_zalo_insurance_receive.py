import hashlib
import io
import json
import os
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from insurance_receive import receive, rows_hash


def manifest(rows):
    return {"schema_version": 1, "rows": rows, "row_count": len(rows), "sha256": rows_hash(rows)}


def archive(files):
    stream = io.BytesIO()
    with tarfile.open(fileobj=stream, mode="w") as bundle:
        for name, data in files:
            item = tarfile.TarInfo(name)
            item.size = len(data)
            bundle.addfile(item, io.BytesIO(data))
    stream.seek(0)
    return stream


@unittest.skipUnless(os.name == "posix", "receiver runs on hao")
class ReceiveTest(unittest.TestCase):
    def test_preserves_history_replay_and_rejects_corrupt_transfer(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "pdf").mkdir()
            path = root / "insurance-web.json"
            old = {"sha256": "0" * 64, "cert_no": "OLD", "container": "A"}
            path.write_text(json.dumps(manifest([old])))
            data = b"%PDF-fixture"
            digest = hashlib.sha256(data).hexdigest()
            new = {"sha256": digest, "cert_no": "NEW", "container": "B"}
            files = [("manifest.json", json.dumps(manifest([new])).encode()), (digest, data)]
            receive(root, archive(files))
            first = path.read_bytes()
            self.assertEqual(json.loads(first)["rows"], [old, new])
            receive(root, archive(files))
            self.assertEqual(path.read_bytes(), first)
            with self.assertRaises(ValueError):
                receive(root, archive([files[0], (digest, b"bad")]))
            self.assertEqual(path.read_bytes(), first)
