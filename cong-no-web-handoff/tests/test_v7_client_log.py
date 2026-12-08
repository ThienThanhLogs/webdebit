"""GHI-CAU-BAO-01: POST /api/v7/client-log chỉ in một dòng CAU-BAO vào log, không lộ số dài, có trần mỗi người."""

import io
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_api_handle  # noqa: E402
import v7_api_state  # noqa: E402
import v7_client_log as client_log  # noqa: E402
import v7_ledger_api as api  # noqa: E402
from v7_api_validate import ApiError  # noqa: E402

HEADERS = {"Host": "127.0.0.1:8780", "Origin": "http://127.0.0.1:8780", "Content-Type": "application/json"}


def body(kind="notice", page="/so-khach-v7-live.html", customer_id=232, text="Phím Delete chỉ xóa khoản phụ phí."):
    return json.dumps({"kind": kind, "page": page, "customer_id": customer_id, "text": text}).encode()


class MaskTest(unittest.TestCase):
    def test_long_numbers_become_hash_short_ones_stay(self):
        self.assertEqual(client_log.mask("Xóa Neo 2.000.000 của OERU4317918 tháng 9/2026, 3 dòng"),
                         "Xóa Neo # của OERU# tháng 9/2026, 3 dòng")

    def test_one_line_without_control_chars_and_cut(self):
        self.assertEqual(client_log.mask("a\nb\tc\x00d"), "a b c d")
        self.assertEqual(len(client_log.mask("x" * 500)), client_log.MAX_TEXT)


class ParseTest(unittest.TestCase):
    def test_accepts_each_kind_and_null_customer(self):
        for kind in sorted(client_log.KINDS):
            self.assertEqual(client_log.parse(body(kind=kind, customer_id=None))["kind"], kind)

    def test_rejects_bad_bodies(self):
        bad_bodies = [
            b"not json", b"[]", json.dumps({"kind": "notice"}).encode(),
            body(kind="sql"), body(page="https://elsewhere/x.html"), body(page="/../etc/passwd"),
            body(customer_id=0), body(customer_id="232"), body(text=""), body(text="   "), body(text="x" * 601),
            json.dumps({"kind": "notice", "page": "/", "customer_id": None, "text": "a", "extra": 1}).encode(),
        ]
        for raw in bad_bodies:
            with self.subTest(raw=raw[:60]), self.assertRaises(ApiError):
                client_log.parse(raw)


class PostTest(unittest.TestCase):
    def setUp(self):
        patcher = patch.object(client_log, "_SENT", {})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_prints_one_masked_line(self):
        out = io.StringIO()
        result = client_log.post(body(kind="ask", text="Xóa 10 khoản phụ phí? → Thôi (phím), tổng 73.500.000"), "nhap@example.test",
                                 now=0.0, out=out)
        self.assertEqual(result, (200, {"ok": True}))
        self.assertEqual(out.getvalue(),
                         "CAU-BAO: nhap@example.test ask /so-khach-v7-live.html sổ=232 | Xóa 10 khoản phụ phí? → Thôi (phím), tổng #\n")

    def test_cap_per_actor_per_minute_is_silent(self):
        out = io.StringIO()
        for second in range(client_log.PER_MINUTE + 5):
            self.assertEqual(client_log.post(body(customer_id=None), "a@example.test", now=float(second), out=out), (200, {"ok": True}))
        self.assertEqual(out.getvalue().count("CAU-BAO: a@example.test"), client_log.PER_MINUTE)
        client_log.post(body(), "b@example.test", now=40.0, out=out)            # người khác không bị chặn
        client_log.post(body(), "a@example.test", now=95.0, out=out)            # qua một phút thì ghi lại được
        self.assertEqual(out.getvalue().count("CAU-BAO: "), client_log.PER_MINUTE + 2)
        self.assertIn("sổ=- |", out.getvalue())


class ApiRouteTest(unittest.TestCase):
    def call(self, raw, headers=HEADERS):
        return api.handle("POST", client_log.PATH, headers, raw, None, port=8780, host="127.0.0.1", actor="nhap@example.test")

    def test_route_logs_without_touching_reads_inbox_or_warmer(self):
        out = io.StringIO()
        with patch.object(client_log, "_SENT", {}), patch.object(sys, "stderr", out), \
                patch.object(v7_api_state.READS, "forget_stamp") as forget, patch.object(v7_api_state.WARMER, "poke") as poke, \
                patch.object(v7_api_handle, "touch_inbox") as touch:
            self.assertEqual(self.call(body()), (200, {"ok": True}))
        self.assertIn("CAU-BAO: nhap@example.test notice /so-khach-v7-live.html sổ=232 | Phím Delete", out.getvalue())
        forget.assert_not_called()
        poke.assert_not_called()
        touch.assert_not_called()

    def test_route_keeps_origin_and_content_type_checks(self):
        with self.assertRaises(ApiError) as caught:
            self.call(body(), headers={**HEADERS, "Origin": "http://evil.example"})
        self.assertEqual(caught.exception.code, "INVALID_ORIGIN")
        with self.assertRaises(ApiError) as caught:
            self.call(b"oops")
        self.assertEqual(caught.exception.status, 422)


if __name__ == "__main__":
    unittest.main()
