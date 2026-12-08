"""Native host of the insurance extension on hao (tools/insurance_native.py): booking pairs and status, fake data only.

The pairs must come out as insurance_link.build_chat_index of the Windows job cuts them, so both jobs give a
certificate the same bookings; the cases below follow its rules. Containers and bookings are made up (MAUU is the
repository's sample owner code). Named after test_pg_* on purpose (tools/ goes first on sys.path).
"""
import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import insurance_native as native


class BookingPairTests(unittest.TestCase):
    def test_rules_of_the_windows_job(self):
        cases = {
            "Cont: MAUU1000101\nBooking: bk123456 lô giả": ("MAUU1000101", "BK123456"),
            "MAUU1000101 rồi lại MAUU1000101\nBooking: BK123456": ("MAUU1000101", "BK123456"),
            "MAUU1000101 MAUU1000102\nBooking: BK123456": None,                      # two containers
            "\U0001F4E6 Booking : BK-12345678\nMAUU1000101": ("MAUU1000101", "12345678"),   # first run of six or more
            "Book: abc1234\nMAUU1000101": ("MAUU1000101", "ABC1234"),
            "MAUU1000101\nBook: BK333333\nBooking: BK444444": ("MAUU1000101", "BK444444"),  # Booking before Book
            "MAUU1000101\nBooking: BK111111\nBooking: BK222222": ("MAUU1000101", "BK111111"),
            "Booking:\nBK123456 MAUU1000101": None,          # an empty Booking line does not take the next line
            "Booking:\tBK123456\nMAUU1000101": ("MAUU1000101", "BK123456"),
            "Booking: BK12\nMAUU1000101": None,              # too short
            "Số Booking: BK123456\nMAUU1000101": None,       # the label starts its line
            "Booking: BK123456\nmauu1000101": None,          # containers are upper case
            "Booking: BK123456\nXMAUU1000101": None,
            "Booking: BK123456\nMAUU10001011": None,
            "Booking: BK123456": None,
        }
        for text, pair in cases.items():
            with self.subTest(text=text):
                self.assertEqual(native.booking_pair(text), pair)


class StoreBookingsTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.inbox = Path(tmp.name)
        self.path = self.inbox / "bookings.json"

    def test_pairs_are_merged_and_the_texts_are_not_kept(self):
        self.assertTrue(native.store_bookings(self.inbox, ["Booking: bk100001 lô giả\nMAUU1000101", "Chào nhóm book"]))
        self.assertTrue(native.store_bookings(self.inbox, ["Book: BK100002\nMAUU1000101",
                                                           "Booking: BK100001\nMAUU1000101",
                                                           "Booking: BK100003\nMAUU1000103 MAUU1000104"]))
        data = json.loads(self.path.read_text(encoding="utf-8"))
        self.assertEqual((data["pairs"], data["texts"]), ({"MAUU1000101": ["BK100001", "BK100002"]}, 5))
        raw = self.path.read_text(encoding="utf-8")
        for word in ("lô giả", "Chào", "Booking", "MAUU1000103"):
            self.assertNotIn(word, raw)
        self.assertEqual([p.name for p in self.inbox.iterdir()], ["bookings.json"])     # no temporary file left
        if os.name == "posix":
            self.assertEqual(stat.S_IMODE(self.path.stat().st_mode), 0o600)

    def test_anything_but_a_list_of_texts_is_refused(self):
        for texts in ("Booking: BK100001\nMAUU1000101", [1], None, {"text": "Booking: BK100001"}):
            with self.subTest(texts=texts):
                self.assertFalse(native.store_bookings(self.inbox, texts))
        self.assertFalse(self.path.exists())


class HandleTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.downloads = Path(tmp.name)
        self.inbox = self.downloads / "webdebit-insurance"

    def status(self, booking, open_state=None):
        self.assertTrue(native.handle({"type": "status", "heading": True, "files": 1, "controls": 1,
                                       "autoDownloads": "allow", "booking": booking, "open": open_state},
                                      self.downloads))
        return json.loads((self.inbox / "status.json").read_text(encoding="utf-8"))

    def test_status_keeps_only_the_counts_of_where_the_page_stands(self):
        page = {"rows": 0, "selected": 0, "mine": True, "titled": 2, "bound": False, "box": "yes", "typed": 1,
                "name": "Nhóm giấy (thử)", "id": "group-item-g1000000000000000001"}
        self.assertEqual(self.status(None, page)["open"], {"rows": 0, "selected": 0, "titled": 2, "bound": False})
        self.assertIsNone(self.status(None)["open"])                               # worker 1.3.0 sends none

    def test_status_keeps_only_the_counts_of_the_last_visit(self):
        visit = {"at": "2026-12-08T03:00:00.000Z", "opened": True, "steps": 2, "messages": True, "texts": 1,
                 "sent": 1, "gap": 0, "error": "x" * 100, "text": "Booking: BK100001\nMAUU1000101",
                 "seen": ["bb_msg_id_1765000000001"]}
        status = self.status(visit)
        self.assertEqual(status["booking"], {"at": "2026-12-08T03:00:00.000Z", "opened": True, "steps": 2,
                                             "texts": 1, "sent": 1, "error": "x" * 80})
        self.assertEqual((status["heading"], status["files"], status["autoDownloads"]), (True, 1, "allow"))
        self.assertIsNone(self.status(None)["booking"])                            # no visit yet

    def test_texts_of_the_booking_group_become_pairs(self):
        self.assertTrue(native.handle({"type": "bookings", "texts": ["Booking: BK100001\nMAUU1000101"]}, self.downloads))
        data = json.loads((self.inbox / "bookings.json").read_text(encoding="utf-8"))
        self.assertEqual(data["pairs"], {"MAUU1000101": ["BK100001"]})
        self.assertFalse(native.handle({"type": "bookings", "texts": "Booking: BK100001"}, self.downloads))


if __name__ == "__main__":
    unittest.main()
