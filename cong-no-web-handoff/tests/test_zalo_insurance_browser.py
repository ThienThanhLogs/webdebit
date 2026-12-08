"""The insurance extension's service worker must reach the browser on hao.

Chromium keeps running its stored copy of an extension's service worker after the file changes and the browser
restarts. Checked on Chromium 156 (8/12/2026) with the extension loaded by --load-extension, as on hao:
- new manifest version, same worker file name: the old worker keeps running;
- new worker file name, same manifest version: no worker runs at all;
- both changed: the new worker runs from the first restart on.
So the worker's file name carries the manifest version, and its content is pinned here: a change to the worker
fails until the version is raised and the file renamed to match.
"""
import hashlib
import json
import unittest
from pathlib import Path

EXTENSION = Path(__file__).resolve().parents[1] / "tools" / "insurance-browser"
# sha256 of the worker with LF line endings. Change it only together with a new manifest version and file name.
WORKER_SHA256 = "22ee93fc62aff0465d6e006b4bdcde47828770f3c944bff3101784e35c52e87b"


class InsuranceWorkerReachesBrowserTests(unittest.TestCase):
    def setUp(self):
        self.manifest = json.loads((EXTENSION / "manifest.json").read_text(encoding="utf-8"))
        self.worker = self.manifest["background"]["service_worker"]

    def test_worker_file_name_carries_manifest_version(self):
        self.assertEqual(self.worker, f"download-worker-{self.manifest['version']}.js")

    def test_worker_changes_only_with_a_new_version(self):
        content = (EXTENSION / self.worker).read_bytes().replace(b"\r\n", b"\n")
        self.assertEqual(hashlib.sha256(content).hexdigest(), WORKER_SHA256,
                         "worker changed: raise the manifest version, rename the worker to match, "
                         "then update WORKER_SHA256")

    def test_no_stale_worker_file(self):
        self.assertEqual(sorted(p.name for p in EXTENSION.glob("download-worker*.js")), [self.worker])


if __name__ == "__main__":
    unittest.main()
