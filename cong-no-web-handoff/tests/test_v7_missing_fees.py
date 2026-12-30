"""Chuyến có thể thiếu phí (BAO-THIEU-PHI-01): theo giấy bảo hiểm và theo khoản sổ thường thu. Dữ liệu giả."""
import datetime as dt
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_inbox  # noqa: E402
import v7_missing_fees as missing  # noqa: E402
from v7_insurance_queue import ContainerIndex, book_entries  # noqa: E402

OTHER, DISCOUNT, HEALTH, INSURED, BOTH, NEO, KD, FREIGHT = 1, 2, 3, 4, 10, 11, 5, 18
TYPES = [{"id": OTHER, "name": "Khác", "system_key": "other", "active": True},
         {"id": DISCOUNT, "name": "Giảm trừ", "system_key": "discount", "active": True},
         *[{"id": i, "name": name, "system_key": None, "active": True} for i, name in
           ((HEALTH, "Health cert"), (INSURED, "Bảo hiểm"), (KD, "Kiểm định"), (BOTH, "Health + KĐ"), (NEO, "Neo"),
            (FREIGHT, "Cước tàu trả hộ"))]]
TODAY = dt.date(2026, 12, 30)
CONT = "FAKEU0000001"


def trip(trip_id, day, *fees, container=None, price="1000000", **extra):
    lines = [f if isinstance(f, tuple) else (f, 500000) for f in fees]
    return {"id": trip_id, "container": container or f"FAKEU{trip_id:07d}", "event_date": day, "month": day[:7] + "-01",
            "unit_price_vnd": price, "other_fee_vnd": None, "status": "confirmed", "deleted": False, "booking": "BKG001",
            "fee_lines": [{"id": n, "fee_type_id": f, "amount_vnd": str(a), "note": None} for n, (f, a) in enumerate(lines)]} | extra


def book(*trips, customer=7):
    return {"customer_id": customer, "today_month": "2026-12-01", "month_locks": [], "trips": list(trips), "legacy_rows": []}


def cert(container=CONT, depart="24/12/2026", amount=1234567, **extra):
    return {"cert_no": "G", "sha256": "a" * 64, "container": container, "bookings": [], "amount_vnd": amount,
            "depart_date": depart, "issue_date": None, "status": "ok", "warnings": []} | extra


def papers(rows, *books):
    index = ContainerIndex()
    for ledger in books:
        index.replace(ledger["customer_id"], book_entries(ledger, TYPES))
    index.mark_complete({ledger["customer_id"] for ledger in books})
    return missing.papers({"rows": rows}, index)


def shown(rows):
    return [(r["customer_id"], r["container"], r["date"], r["fee"]) for r in rows]


class PaperTest(unittest.TestCase):
    def test_paper_without_booking_still_reports_the_trip_that_lacks_the_fee(self):
        self.assertEqual(shown(papers([cert()], book(trip(1, "2026-12-20", container=CONT)))), [(7, CONT, "2026-12-20", "Bảo hiểm")])

    def test_line_goes_away_once_the_book_has_the_money(self):
        for name, fees in (("đúng số giấy", [(INSURED, 1234567)]), ("số khác", [(INSURED, 1)]), ("đang ở khoản Khác", [(OTHER, 1234567)])):
            with self.subTest(name):
                self.assertEqual(papers([cert()], book(trip(1, "2026-12-20", *fees, container=CONT))), [])

    def test_unreadable_amount_reports_only_when_the_fee_is_missing(self):
        paper = cert(amount=None, status="review")
        self.assertEqual(papers([paper], book(trip(1, "2026-12-20", INSURED, container=CONT))), [])
        self.assertEqual(len(papers([paper], book(trip(1, "2026-12-20", (OTHER, 5), container=CONT)))), 1)

    def test_same_container_uses_the_trip_next_to_the_sailing_date(self):
        old, new = trip(1, "2026-11-25", INSURED, container=CONT), trip(2, "2026-12-20", container=CONT)
        self.assertEqual(shown(papers([cert()], book(old, new))), [(7, CONT, "2026-12-20", "Bảo hiểm")])
        self.assertEqual(papers([cert(depart="28/11/2026")], book(old, new)), [])   # giấy của chuyến cũ, chuyến mới không dính

    def test_undated_paper(self):
        old, new = trip(1, "2026-11-25", (INSURED, 1234567), container=CONT), trip(2, "2026-12-20", container=CONT)
        self.assertEqual(papers([cert(depart=None)], book(old, new)), [])   # đã thu đúng số giấy ở chuyến cũ
        for unpaid in (old | {"fee_lines": []}, trip(1, "2026-07-01", INSURED, container=CONT)):   # chưa thu, hay thu từ quá lâu
            self.assertEqual(shown(papers([cert(depart=None)], book(unpaid, new))), [(7, CONT, "2026-12-20", "Bảo hiểm")])

    def test_money_already_on_another_trip_of_the_container_is_not_reported(self):
        """Hai chuyến cùng container đều trong khoảng của giấy: báo ở chuyến kia thì người nhập thu trùng."""
        for name, fee in (("Bảo hiểm", INSURED), ("Khác", OTHER)):
            with self.subTest(name):
                paid = trip(1, "2026-12-12", (fee, 1234567), container=CONT)
                self.assertEqual(papers([cert()], book(paid, trip(2, "2026-12-22", container=CONT))), [])

    def test_trip_settled_by_its_own_paper_does_not_hide_the_unpaid_one(self):
        own = trip(2, "2026-12-22", (INSURED, 999), container=CONT, booking="BKG9")
        settled = cert(sha256="b" * 64, amount=999, bookings=["BKG9"], depart="25/12/2026")
        unpaid = trip(1, "2026-12-12", container=CONT, booking="BKG8")
        self.assertEqual(shown(papers([cert(), settled], book(unpaid, own))), [(7, CONT, "2026-12-12", "Bảo hiểm")])
        # Giấy cấp lại của đúng chuyến đã khớp: không còn chuyến nào khác thì im, không thành "chưa thấy chuyến".
        self.assertEqual(papers([cert(), settled], book(own)), [])

    def test_second_file_of_a_settled_trip_does_not_blame_the_next_trip(self):
        """Chuyến đầu đã thu và khớp giấy của nó; file thứ hai của cùng container không được đòi phí ở chuyến sau."""
        def own(depart):
            return cert(sha256="b" * 64, bookings=["BKG9"], depart=depart)
        for name, day, second in (("không ngày, không số tiền", "2026-11-25", cert(depart=None, amount=None, status="review")),
                                  ("không ngày, cùng số tiền", "2026-11-25", cert(depart=None)),
                                  ("có ngày, cùng số tiền", "2026-12-12", cert())):
            with self.subTest(name):
                paid = trip(1, day, (INSURED, 1234567), container=CONT, booking="BKG9")
                rows = [second, own("28/11/2026" if day < "2026-12" else "15/12/2026")]
                self.assertEqual(papers(rows, book(paid, trip(2, "2026-12-20", container=CONT, booking="BKG8"))), [])

    def test_undated_paper_never_blames_a_later_trip(self):
        old, new = trip(1, "2026-11-25", (INSURED, 5), container=CONT), trip(2, "2026-12-20", container=CONT)
        self.assertEqual(papers([cert(depart=None, amount=None, status="review")], book(old, new)), [])

    def test_undated_paper_without_a_trip_waits_for_the_trip(self):
        self.assertEqual(papers([cert(depart=None)], book()), [])

    def test_trip_without_a_date_matches_by_month(self):
        undated = trip(1, "2026-12-20", container=CONT) | {"event_date": None}
        self.assertEqual(shown(papers([cert()], book(undated))), [(7, CONT, None, "Bảo hiểm")])
        self.assertEqual(shown(papers([cert(depart="24/10/2026")], book(undated))), [(None, CONT, "2026-10-24", "Bảo hiểm")])

    def test_same_trip_in_two_books_does_not_depend_on_reading_order(self):
        mine, free = book(trip(1, "2026-12-20", container=CONT)), book(trip(9, "2026-12-20", container=CONT), customer=3)
        with patch.object(missing, "NO_CHARGE_BOOKS", frozenset({3})):
            for books in ((mine, free), (free, mine)):
                self.assertEqual(shown(papers([cert()], *books)), [(7, CONT, "2026-12-20", "Bảo hiểm")])

    def test_book_that_never_charges_insurance_is_silent(self):
        with patch.object(missing, "NO_CHARGE_BOOKS", frozenset({7})):
            self.assertEqual(papers([cert()], book(trip(1, "2026-12-20", container=CONT))), [])

    def test_paper_whose_container_is_in_no_book(self):
        far = book(trip(1, "2025-09-04", container=CONT))   # chuyến năm trước không phải chuyến của giấy này
        for ledger in (book(), far):
            self.assertEqual(shown(papers([cert()], ledger)), [(None, CONT, "2026-12-24", "Bảo hiểm")])

    def test_not_every_book_read_yet(self):
        with self.assertRaises(ValueError):
            missing.papers({"rows": [cert()]}, ContainerIndex())


class UsualTest(unittest.TestCase):
    def history(self, *fees, count=8):
        return [trip(n, f"2026-11-{n:02d}", *fees) for n in range(1, count + 1)]

    def missing(self, *trips):
        return [(r["date"], r["fee"]) for r in missing.usual(book(*trips), TYPES)]

    def test_priced_trip_without_the_usual_fee(self):
        self.assertEqual(self.missing(*self.history(BOTH), trip(20, "2026-12-20", INSURED)), [("2026-12-20", "Health + KĐ")])
        self.assertEqual(self.missing(*self.history(BOTH), trip(20, "2026-12-20", BOTH)), [])

    def test_unpriced_or_pending_trip_is_not_reported(self):
        self.assertEqual(self.missing(*self.history(BOTH), trip(20, "2026-12-20", price=None)), [])
        self.assertEqual(self.missing(*self.history(BOTH), trip(20, "2026-12-20", status="pending_review")), [])

    def test_fee_charged_only_sometimes_or_short_history_is_not_usual(self):
        mixed = [*self.history(NEO, count=8), trip(9, "2026-11-09"), trip(10, "2026-11-10")]   # 8/10
        self.assertNotIn(("2026-12-20", "Neo"), self.missing(*mixed, trip(20, "2026-12-20")))
        self.assertEqual(self.missing(*self.history(NEO, count=4), trip(20, "2026-12-20")), [])
        self.assertEqual(self.missing(*self.history(NEO, count=5), trip(20, "2026-12-20")), [("2026-12-20", "Neo")])

    def test_combined_fee_equals_its_parts(self):
        self.assertEqual(self.missing(*self.history(BOTH), trip(20, "2026-12-20", HEALTH, KD)), [])
        self.assertEqual(self.missing(*self.history(HEALTH, KD), trip(20, "2026-12-20", BOTH)), [])

    def test_insurance_freight_and_system_fees_are_never_usual(self):
        self.assertEqual(self.missing(*self.history(INSURED, FREIGHT, OTHER, (DISCOUNT, -5)), trip(20, "2026-12-20")), [])

    def test_original_book_rows_count_as_history(self):
        ledger = book(trip(20, "2026-12-20"))
        ledger["legacy_rows"] = [
            {"id": n, "kind": "trip", "month": "2026-10-01", "fee_lines": t["fee_lines"],
             "current": {k: t[k] for k in ("container", "event_date", "unit_price_vnd", "deleted")} | {"month": "2026-10-01"}}
            for n in range(1, 7) for t in [trip(n, f"2026-10-{n:02d}", BOTH)]]
        self.assertEqual([(r["container"], r["fee"]) for r in missing.usual(ledger, TYPES)], [("FAKEU0000020", "Health + KĐ")])


class LinesTest(unittest.TestCase):
    def row(self, day, fee="Neo", customer=7, container=CONT):
        return {"customer_id": customer, "container": container, "date": day, "month": day[:7], "fee": fee}

    def test_one_line_per_trip_newest_first(self):
        got = missing.lines([self.row("2026-12-20", "Bảo hiểm")] * 2 + [self.row("2026-12-24", "Bảo hiểm", container="FAKEU0000002")],
                            [self.row("2026-12-20", "Health + KĐ")], TODAY)
        self.assertEqual(got, [{"customer_id": 7, "container": "FAKEU0000002", "date": "2026-12-24", "fees": ["Bảo hiểm"]},
                               {"customer_id": 7, "container": CONT, "date": "2026-12-20", "fees": ["Bảo hiểm", "Health + KĐ"]}])

    def test_old_guesses_expire_but_a_paper_with_its_trip_stays(self):
        old = "2026-10-31"
        self.assertEqual(missing.lines([self.row(old, customer=None)], [self.row(old)], TODAY), [])
        self.assertEqual(len(missing.lines([self.row(old, "Bảo hiểm")], [self.row("2026-11-01")], TODAY)), 2)
        self.assertEqual(missing.lines([], [self.row("2026-11-30")], dt.date(2027, 1, 1)), [])   # qua năm
        self.assertEqual(len(missing.lines([], [self.row("2026-12-01")], dt.date(2027, 1, 1))), 1)


class MissingFeesTest(unittest.TestCase):
    NOON = dt.datetime(2026, 12, 30, 5, tzinfo=dt.UTC).timestamp()

    class Runner:
        """Hộp việc đọc một sổ (7); `book` là sổ đang có."""
        def __init__(self, ledger):
            self.ledger = ledger

        def run(self, function, _payload, _actor):
            return {"get_ledger": self.ledger, "get_fee_types": {"fee_types": TYPES},
                    "list_customers": {"customers": [{"id": 7, "status": "active"}]}}[function]

    def test_line_disappears_once_the_fee_is_typed(self):
        history = [trip(n, f"2026-11-{n:02d}", BOTH) for n in range(1, 9)]
        runner = self.Runner(book(*history, trip(20, "2026-12-20", container=CONT)))
        index = ContainerIndex()
        fees = missing.MissingFees(lambda: {"rows": [cert()]}, index, clock=lambda: self.NOON)

        def project(shared, ledger, actor):   # như v7_api_state._inbox_projections, bỏ các phần chiếu Sheet
            index.replace(7, book_entries(ledger, TYPES))
            fees.note(shared, ledger, actor)
            return {"sheet_sync": {"items": [], "removed_items": []}, "ps_fees": {"ready": [], "review": []}}
        box = v7_inbox.Inbox(project, lambda: (), clock=lambda: self.NOON)
        box.refresh_all(runner)
        index.mark_complete({7})
        line = {"customer_id": 7, "container": CONT, "date": "2026-12-20"}
        self.assertEqual(fees.view(), {"unavailable": False, "items": [line | {"fees": ["Bảo hiểm", "Health + KĐ"]}]})
        for typed, left in (((INSURED,), [line | {"fees": ["Health + KĐ"]}]), ((INSURED, BOTH), [])):
            runner.ledger = book(*history, trip(20, "2026-12-20", *typed, container=CONT))
            box.mark_dirty(7)
            with patch.object(box, "tick", return_value=False):
                box.view(runner)
            self.assertEqual(fees.view()["items"], left)

    def test_broken_sources(self):
        def gone():
            raise ValueError("Insurance snapshot unavailable")
        fees = missing.MissingFees(gone, ContainerIndex(), clock=lambda: self.NOON)
        with patch("sys.stderr"):
            fees.note(object(), book(), "x")   # runner hỏng: không ném lỗi ra hộp việc
        self.assertEqual(fees.view(), {"unavailable": True, "items": []})

    def test_month_turns_at_vietnam_midnight(self):
        fees = missing.MissingFees(lambda: {"rows": []}, ContainerIndex(), clock=lambda: dt.datetime(2026, 12, 31, 17, tzinfo=dt.UTC).timestamp())
        fees.by_customer[7] = [{"customer_id": 7, "container": CONT, "date": "2026-11-30", "month": "2026-11", "fee": "Neo"}]
        self.assertEqual(fees.view()["items"], [])


if __name__ == "__main__":
    unittest.main()
