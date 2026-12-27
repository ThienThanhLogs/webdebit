import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / "web"))
import v7_sheet_queue as sheet_queue
from v7_sheet_queue import (
    booking_price_vnd,
    build_queue,
    load_snapshot,
    plan_shipper_backfill,
    project_booking_prices,
    project_customer,
)

BASELINE = {"cutover_id": 1, "count": 1, "refs": [{
    "container_norm": "OLD123", "booking_norm": "ALT:OLD123:20261001", "event_date": "2026-10-01"
}]}


class SheetQueueTests(unittest.TestCase):
    def test_reconciled_baseline_rows_join_realtime_queue_by_source_row(self):
        snapshot = {"sha256": "a" * 64, "row_count": 2, "rows": [
            {"source_row": 2, "container": "OLD123", "event_date": "2026-10-01", "status": "READY", "customer_name": "Khách A", "durian_type": "frozen"},
            {"source_row": 3, "container": "NEW123", "event_date": "2026-10-02", "status": "READY", "customer_name": "Unknown"},
        ]}
        queue = build_queue(snapshot, [{"id": 7, "name": "KHÁCH A", "status": "active"}], BASELINE)
        self.assertEqual(queue["items"][0]["review_status"], "NEEDS_PRICE")
        self.assertEqual(queue["items"][0]["durian_type"], "frozen")
        self.assertEqual(queue["items"][0]["customer_id"], 7)
        self.assertEqual(queue["items"][1]["review_status"], "NEEDS_CUSTOMER")
        self.assertEqual(queue["ready_count"], 0)

    def test_book_chosen_by_customer_and_commodity(self):
        """P3b: khách nhiều sổ (cùng tên khách `display_name`) chọn sổ theo cột "Mặt hàng" của booking sheet."""
        books = [{"id": 1, "name": "KHÁCH A", "status": "active", "commodity": "Thanh long"},
                 {"id": 2, "name": "KHÁCH A - DỪA", "display_name": "Khách A", "status": "active", "commodity": "Dừa"},
                 {"id": 3, "name": "SR BỘ - KHÁCH A", "display_name": "KHÁCH A", "status": "active", "commodity": "Sầu riêng",
                  "transport_mode": "BO"},
                 {"id": 4, "name": "SR CẢNG - KHÁCH A", "display_name": "KHÁCH A", "status": "active", "commodity": "Sầu riêng",
                  "transport_mode": "CANG"},
                 {"id": 5, "name": "KHÁCH B", "status": "active", "commodity": "Chuối"},
                 {"id": 6, "name": "XOÀI - KHÁCH C", "display_name": "KHÁCH C", "status": "active", "commodity": "Xoài"},
                 {"id": 7, "name": "KHÁCH D", "status": "active"},
                 {"id": 8, "name": "KHÁCH F", "status": "active", "commodity": "Thanh long"},
                 {"id": 9, "name": "SR BỘ - KHÁCH F", "display_name": "KHÁCH F", "status": "active", "commodity": "Sầu riêng",
                  "transport_mode": "BO"},
                 {"id": 10, "name": "KHÁCH G", "status": "active", "commodity": "Sầu riêng", "transport_mode": "BO"}]
        cases = [("Khách A", "THANH LONG", 1, "COMMODITY_OK"), ("Khách A", "Dừa", 2, "COMMODITY_OK"),
                 ("Khách A", "SẦU RIÊNG", 4, "COMMODITY_OK"),                # bỏ sổ đường bộ: dòng booking là BIỂN
                 ("Khách A", "MÍT", 1, "COMMODITY_MISMATCH"),                # không sổ nào trùng: giữ sổ trùng tên
                 ("Khách A", "KHÁC", 1, "COMMODITY_UNKNOWN"), ("Khách A", "", 1, "COMMODITY_UNKNOWN"),
                 ("Khách B", "CHUỐI", 5, "COMMODITY_OK"), ("Khách B", "DỪA", 5, "COMMODITY_MISMATCH"),
                 ("Khách C", "XOÀI", 6, "COMMODITY_OK"),                     # chỉ có sổ mang tên khách
                 ("Khách D", "DỪA", 7, "COMMODITY_UNKNOWN"),                 # sổ chưa có mặt hàng
                 ("Khách F", "SẦU RIÊNG", 8, "COMMODITY_MISMATCH"),          # sổ sầu riêng là đường bộ: không chọn
                 ("Khách G", "SẦU RIÊNG", 10, "ROAD_BOOK"),                  # sổ duy nhất là đường bộ: máy không đụng
                 ("Khách E", "DỪA", None, None)]
        rows = [{"source_row": n, "container": f"C{n}", "event_date": "2026-11-01", "status": "READY",
                 "customer_name": name, "commodity": commodity} for n, (name, commodity, _, _) in enumerate(cases, 2)]
        queue = build_queue({"sha256": "a" * 64, "row_count": len(rows), "rows": rows}, books, BASELINE)
        self.assertEqual([(i["customer_id"], i["book_match"]) for i in queue["items"]], [(c[2], c[3]) for c in cases])
        self.assertEqual(queue["items"][-1]["review_status"], "NEEDS_CUSTOMER")
        self.assertEqual(queue["items"][1]["commodity"], "Dừa")

    def test_booking_name_set_on_the_web_picks_the_book(self):
        """KHACH-WEB-01: tên chủ hàng quản lý gán trên web thắng bảng WEB_GHEP_KHACH; sổ chưa hoạt động không nhận; khóa chuẩn hóa."""
        rows = [{"source_row": 2, "container": "FAKU1000001", "event_date": "2026-11-02", "status": "READY",
                 "customer_name": "chu  hang gia 413", "commodity": "Dừa"},
                {"source_row": 3, "container": "FAKU1000002", "event_date": "2026-11-03", "status": "READY",
                 "customer_name": "CHU HANG NHAP", "commodity": "Dừa"},
                {"source_row": 4, "container": "FAKU1000003", "event_date": "2026-11-04", "status": "READY",
                 "customer_name": "CHU HANG SO NHAP", "commodity": "Dừa"}]
        books = [{"id": 9, "name": "KHACH GIA NONG+ 413", "status": "active", "commodity": "Dừa", "booking_names": ["CHU HANG GIA 413"]},
                 {"id": 10, "name": "KHACH CU", "status": "active", "commodity": "Dừa", "booking_names": ["CHU HANG NHAP"]},
                 {"id": 11, "name": "KHACH NHAP", "status": "draft", "commodity": "Dừa", "booking_names": ["CHU HANG SO NHAP"]}]
        snapshot = {"sha256": "a" * 64, "row_count": 3, "rows": rows, "customer_aliases": {"CHU HANG NHAP": "KHACH KHAC"}}
        items = build_queue(snapshot, books + [{"id": 12, "name": "KHACH KHAC", "status": "active", "commodity": "Dừa"}],
                            BASELINE)["items"]
        self.assertEqual([(row["customer_id"], row["review_status"], row["book_match"]) for row in items],
                         [(9, "NEEDS_PRICE", "COMMODITY_OK"), (10, "NEEDS_PRICE", "COMMODITY_OK"), (None, "NEEDS_CUSTOMER", None)])
        self.assertEqual(sheet_queue.web_aliases(books), {"CHU HANG GIA 413": "KHACH GIA NONG+ 413", "CHU HANG NHAP": "KHACH CU"})
        # Review: tên ở sổ ghi đi bộ chỉ dẫn chuyến bộ, sổ lưu trữ không nhận, hai sổ cùng một khóa thì bỏ khóa (bảng WEB_GHEP_KHACH lại áp).
        extra = [{"id": 13, "name": "KHACH BO", "status": "active", "transport_mode": "BO", "booking_names": ["CHU HANG BO"]},
                 {"id": 14, "name": "KHACH LUU TRU", "status": "active", "archived": True, "booking_names": ["CHU HANG LUU"]},
                 {"id": 15, "name": "KHACH TRUNG 1", "status": "active", "booking_names": ["CHU HANG TRUNG"]},
                 {"id": 16, "name": "KHACH TRUNG 2", "status": "active", "booking_names": ["chu hang  trung"]}]
        self.assertEqual(sheet_queue.web_aliases(books + extra), {"CHU HANG GIA 413": "KHACH GIA NONG+ 413", "CHU HANG NHAP": "KHACH CU"})

    def test_name_written_another_way_with_the_same_number_goes_to_that_book(self):
        """MAY-NHAN-TEN-01: tên chưa ứng sổ mà chỉ viết khác tên một sổ biển (cùng tên gốc, cùng số) thì nhận vào sổ đó, vẫn qua luật
        mặt hàng; khác số thì chờ người; tên gán trên web luôn thắng."""
        def row(line, owner, commodity="Dừa"):
            return {"source_row": line, "container": f"FAKU100000{line}", "event_date": "2026-12-02", "status": "READY",
                    "customer_name": owner, "commodity": commodity}
        rows = [row(2, "KHACH GIA 阿 321"), row(3, "KHACH GIA 322"), row(4, "KHACH GIA HTH321", "Xoài"), row(5, "TRUC GIA 640")]
        books = [{"id": 1, "name": "KHACH GIA 321- DUA", "status": "active", "commodity": "Dừa"},
                 {"id": 2, "name": "TRUC GIA 640-SR", "status": "active", "commodity": "Dừa"},
                 {"id": 3, "name": "SO KHAC GIA", "status": "active", "commodity": "Dừa", "booking_names": ["TRUC GIA 640"]}]
        queue = build_queue({"sha256": "a" * 64, "row_count": len(rows), "rows": rows}, books, BASELINE)
        self.assertEqual([(item["customer_id"], item["review_status"], item["book_match"]) for item in queue["items"]],
                         [(1, "NEEDS_PRICE", "COMMODITY_OK"), (None, "NEEDS_CUSTOMER", None), (1, "NEEDS_PRICE", "COMMODITY_MISMATCH"),
                          (3, "NEEDS_PRICE", "COMMODITY_OK")])
        self.assertEqual(queue["name_variants"], {"KHACH GIA 阿 321": 1, "KHACH GIA HTH321": 1})
        self.assertNotIn("name_variants", queue["items"][0], "dấu vân dòng hàng chờ không đổi")

    def test_name_tied_to_one_book_still_picks_sibling_by_commodity(self):
        """Tên Sheet nối thẳng tới tên sổ sầu riêng (bí danh) vẫn tìm sổ mít cùng tên khách (đo trên hao 3/11/2026)."""
        books = [{"id": 1, "name": "KHÁCH H-SR", "display_name": "KHÁCH H", "status": "active", "commodity": "Sầu riêng"},
                 {"id": 2, "name": "MIT - KHÁCH H", "display_name": "KHÁCH H", "status": "active", "commodity": "Mít"},
                 {"id": 3, "name": "KHÁCH K", "status": "active", "commodity": "Thanh long"},
                 {"id": 4, "name": "KHÁCH K-SR", "display_name": "KHÁCH K", "status": "active", "commodity": "Sầu riêng"}]
        cases = [("KHÁCH H-SR", "MÍT", 2), ("KHÁCH H-SR", "SẦU RIÊNG", 1), ("KHÁCH H-SR", "DỪA", 1),
                 ("KHÁCH K-SR", "THANH LONG", 3)]
        rows = [{"source_row": n, "container": f"C{n}", "event_date": "2026-11-01", "status": "READY",
                 "customer_name": name, "commodity": commodity} for n, (name, commodity, _) in enumerate(cases, 2)]
        queue = build_queue({"sha256": "a" * 64, "row_count": len(rows), "rows": rows}, books, BASELINE)
        self.assertEqual([i["customer_id"] for i in queue["items"]], [c[2] for c in cases])

        snapshot = {"sha256": "a" * 64, "row_count": 1, "rows": [
            {"source_row": 2, "container": "OLD123", "event_date": "2026-10-01", "status": "READY", "customer_name": "Khách A"}
        ]}
        queue = build_queue(snapshot, [{"id": 7, "name": "KHÁCH A", "status": "active"}], BASELINE)
        result = project_customer(queue, {"customer_id": 7, "trips": [], "legacy_rows": []})
        self.assertEqual(result["items"][0]["sync_state"], "NEW")
        self.assertEqual(result["items"][0]["sync_reason"], "")

    def test_realtime_row_uses_source_mapping_when_sheet_date_changes(self):
        row = {"source_row": 8, "customer_id": 7, "container": "NEWNAME", "event_date": "2026-10-24",
               "carrier": "WH", "origin": "A", "destination": "B", "review_status": "NEEDS_PRICE"}
        queue = {"snapshot_sha256": "b" * 64, "items": [row]}
        ledger = {"customer_id": 7, "trips": [{"id": 9, "container": "OLDNAME", "source_ref": f"sheet:{'a' * 64}:8",
            "event_date": "2026-10-01", "carrier": "WH", "origin": "A", "destination": "B"}], "legacy_rows": []}
        result = project_customer(queue, ledger)
        self.assertEqual(result["items"][0]["existing_id"], 9)
        self.assertIn("event_date", result["items"][0]["changed_fields"])

    def test_durian_type_only_for_exact_source_trip(self):
        row = {"source_row": 8, "customer_id": 7, "container": "ABC1", "event_date": "2026-10-24",
               "durian_type": "fresh", "status": "READY", "review_status": "NEEDS_PRICE"}
        queue = {"snapshot_sha256": "b" * 64, "items": [row]}
        ledger = {"customer_id": 7, "trips": [
            {"id": 9, "container": "ABC1", "source_ref": f"sheet:{'a' * 64}:8", "event_date": "2026-10-24"},
            {"id": 10, "container": "ABC1", "source_ref": f"sheet:{'a' * 64}:9", "event_date": "2026-10-24"}],
            "legacy_rows": []}
        result = project_customer(queue, ledger)
        self.assertEqual(result["trip_types"], {"9": "fresh"})
        self.assertEqual(result["items"], [])

    def test_direct_source_match_does_not_grow_matches_while_scanning(self):
        row = {"source_row": 8, "customer_id": 7, "container": "ABC1", "event_date": "2026-10-24",
               "carrier": "COSCO", "origin": "A", "destination": "B", "review_status": "NEEDS_PRICE"}
        queue = {"snapshot_sha256": "b" * 64, "items": [row]}
        ledger = {"customer_id": 7, "trips": [{"id": 9, "container": "ABC1", "source_ref": f"sheet:{'a' * 64}:8",
            "event_date": "2026-10-24", "carrier": "WH", "origin": "A", "destination": "B"}], "legacy_rows": []}
        original_container = sheet_queue._container
        calls = 0

        def bounded_container(value):
            nonlocal calls
            calls += 1
            if calls > 5:
                raise AssertionError("container matcher looped")
            return original_container(value)

        with patch.object(sheet_queue, "_container", side_effect=bounded_container):
            result = project_customer(queue, ledger)

        # Một lần nhóm dòng sổ theo container (HIEU-NANG-03), một lần đếm dòng booking theo container (DU-CHUYEN-01), rồi
        # container và booking của dòng.
        self.assertEqual(calls, 4)
        self.assertEqual(result["items"][0]["existing_id"], 9)
        self.assertEqual(result["items"][0]["changed_fields"], ["carrier"])

    def test_trip_shipper_conflict_keeps_null_web_value(self):
        queue = {"snapshot_sha256": "a" * 64, "items": [{
            "source_row": 8, "customer_id": 7, "container": "ABC1", "event_date": "2026-10-24",
            "carrier": "COSCO", "shipper": "CHU HANG M", "origin": "A", "destination": "B",
            "review_status": "NEEDS_PRICE"}]}
        ledger = {"customer_id": 7, "trips": [{"id": 9, "container": "ABC1", "source_ref": f"sheet:{'a' * 64}:8",
            "event_date": "2026-10-24", "carrier": "COSCO", "shipper": None, "origin": "A", "destination": "B"}],
            "legacy_rows": []}
        conflict = project_customer(queue, ledger)["items"][0]
        self.assertEqual(conflict["changed_fields"], ["shipper"])
        self.assertEqual(conflict["existing_values"], {"shipper": None})

    def test_later_years_stay_in_queue_and_older_rows_are_counted(self):
        rows = [{"source_row": n, "container": f"Y{n}", "event_date": date, "status": "READY", "customer_name": "Khách A"}
                for n, date in ((2, "2025-12-31"), (3, "2026-12-31"), (4, "2027-01-02"), (5, "2030-06-01"))]
        queue = build_queue({"sha256": "a" * 64, "row_count": 4, "rows": rows},
                            [{"id": 7, "name": "KHÁCH A", "status": "active"}], BASELINE)
        self.assertEqual([item["source_row"] for item in queue["items"]], [3, 4, 5])
        self.assertEqual(queue["skipped_out_of_scope"], 1)

    def test_invalid_rows_remain_visible(self):
        snapshot = {"sha256": "b" * 64, "row_count": 1, "rows": [{"source_row": 2, "status": "INVALID"}]}
        queue = build_queue(snapshot, [], BASELINE)
        self.assertEqual(queue["items"][0]["review_status"], "INVALID")

    def test_load_snapshot_rejects_missing_hash(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "snapshot.json"
            path.write_text('{"rows":[],"row_count":0}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "hash"):
                load_snapshot(path)

    def test_customer_projection_new_same_and_changed(self):
        rows = [
            {"source_row": 2, "container": "NEW1", "event_date": "2026-10-24", "carrier": "WH",
             "origin": "A", "destination": "B", "status": "READY", "customer_name": "Khách A"},
            {"source_row": 3, "container": "OLD123", "event_date": "2026-10-01", "carrier": "WH", "shipper": "WH",
             "origin": "A", "destination": "B", "status": "READY", "customer_name": "Khách A"},
            {"source_row": 4, "container": "WEB1", "booking": "BK-NEW", "event_date": "2026-10-24", "carrier": "COSCO",
             "origin": "A", "destination": "B", "status": "READY", "customer_name": "Khách A"},
        ]
        queue = build_queue({"sha256": "a" * 64, "row_count": 3, "rows": rows},
                            [{"id": 7, "name": "KHÁCH A", "status": "active"}], BASELINE)
        ledger = {"customer_id": 7, "legacy_rows": [{"id": 1, "kind": "trip", "current": {
            "container": "OLD123", "event_date": "2026-10-01", "carrier": "WH", "origin": "A", "destination": "B"}}],
            "trips": [{"id": 9, "container": "WEB1", "booking": "BK-OLD", "event_date": "2026-10-24", "carrier": "WH",
                       "origin": "A", "destination": "B"}]}
        result = project_customer(queue, ledger)
        self.assertEqual([item["sync_state"] for item in result["items"]], ["NEW", "CONFLICT"])
        self.assertEqual(result["items"][1]["existing_id"], 9)
        self.assertEqual(result["items"][1]["changed_fields"], ["carrier", "booking"])
        self.assertEqual((result["new_count"], result["conflict_count"]), (1, 1))

    def test_kept_web_field_stays_resolved_until_either_value_changes(self):
        row = {"source_row": 4, "customer_id": 7, "container": "ABC1", "event_date": "2026-10-01",
               "carrier": "COSCO", "origin": "A", "destination": "B", "review_status": "NEEDS_PRICE"}
        queue = {"snapshot_sha256": "a" * 64, "items": [row]}
        ledger = {"customer_id": 7, "trips": [{"id": 9, "container": "ABC1", "event_date": "2026-10-01",
            "carrier": "WH", "origin": "A", "destination": "B"}], "legacy_rows": [], "events": []}
        self.assertEqual(project_customer(queue, ledger)["items"][0]["changed_fields"], ["carrier"])
        ledger["events"] = [{"kind": "sheet_conflict_resolved", "after": {"source_row": 4,
            "target": {"kind": "trip", "id": 9}, "field": "carrier", "target_value": "WH", "sheet_value": "COSCO"}}]
        self.assertEqual(project_customer(queue, ledger)["items"], [])
        queue["snapshot_sha256"] = "b" * 64
        self.assertEqual(project_customer(queue, ledger)["items"], [])
        row["source_row"] = 41   # source tab switched, row numbers moved: the decision still holds
        self.assertEqual(project_customer(queue, ledger)["items"], [])
        row["carrier"] = "MAERSK"
        self.assertEqual(project_customer(queue, ledger)["conflict_count"], 1)
        row["carrier"] = "COSCO"
        ledger["trips"][0]["carrier"] = "ONE"
        self.assertEqual(project_customer(queue, ledger)["conflict_count"], 1)

    def test_rows_match_book_containers_written_differently(self):
        # HIEU-NANG-03: vòng ghép đi theo nhóm khóa container; ô ghi khác dạng vẫn vào đúng nhóm, thứ tự dòng sổ giữ nguyên.
        def row(source, container, day):
            return {"source_row": source, "customer_id": 7, "container": container, "event_date": day, "carrier": "WH",
                    "origin": "A", "destination": "B", "review_status": "NEEDS_PRICE"}
        queue = {"snapshot_sha256": "a" * 64, "items": [
            row(2, "tcnu 1234567", "2026-10-05"),           # chữ thường, có khoảng trắng
            row(3, "chờ - MSKU7654321", "2026-10-06"),      # mã ISO kèm chữ
            row(4, "4.2E7", "2026-10-07"),                  # ô số dạng khoa học
            row(5, "DUP1", "2026-10-08"),                   # hai chuyến sổ cùng container, cùng gần ngày: hỏi lại
            row(6, "NONE1", "2026-10-09")]}                 # sổ chưa có: chuyến mới
        trip = {"carrier": "WH", "origin": "A", "destination": "B"}
        ledger = {"customer_id": 7, "legacy_rows": [], "events": [], "trips": [
            {"id": 11, "container": "TCNU1234567", "event_date": "2026-10-05", **trip},
            {"id": 12, "container": "MSKU 7654321", "event_date": "2026-10-06", **trip},
            {"id": 13, "container": "42000000", "event_date": "2026-10-07", **trip},
            {"id": 14, "container": "dup1", "event_date": "2026-10-08", **trip},
            {"id": 15, "container": "DUP1", "event_date": "2026-10-09", **trip}]}
        result = project_customer(queue, ledger)
        self.assertEqual([(item["source_row"], item["sync_state"], item["sync_reason"]) for item in result["items"]],
                         [(5, "CONFLICT", "AMBIGUOUS_MATCH"), (6, "NEW", "")])

    def test_container_key_memo_keeps_types_apart_and_accepts_unhashable(self):
        self.assertEqual(sheet_queue._container(1), "1")
        self.assertEqual(sheet_queue._container(True), "TRUE")   # không lẫn với khóa của 1 đã nhớ
        self.assertEqual(sheet_queue._container(" tcnu 1234567 "), "TCNU1234567")
        self.assertEqual(sheet_queue._container(["TCNU1234567"]), sheet_queue.normalize.container_key(["TCNU1234567"]))

    def test_container_reuse_is_reviewed_not_auto_approved(self):
        queue = {"snapshot_sha256": "a" * 64, "items": [{"source_row": 2, "customer_id": 7,
            "container": "SAME1", "event_date": "2026-10-24", "carrier": "WH", "origin": "A",
            "destination": "B", "review_status": "NEEDS_PRICE"}]}
        ledger = {"customer_id": 7, "legacy_rows": [], "trips": [{"id": 8, "container": "SAME1",
            "event_date": "2026-01-01", "carrier": "WH", "origin": "A", "destination": "B"}]}
        result = project_customer(queue, ledger)
        # CHUYEN-KHONG-HOI-01: không vào sổ, cũng không thành việc; chỉ nằm ở danh sách chờ tab Sheet.
        self.assertEqual((result["items"], result["new_count"], result["conflict_count"], result["waiting_count"]), ([], 0, 0, 1))
        self.assertEqual((result["waiting_items"][0]["sync_state"], result["waiting_items"][0]["sync_reason"]),
                         ("WAITING", "CONTAINER_REUSED_OR_CHANGED"))
        ledger["trips"][0]["event_date"] = None
        self.assertEqual((project_customer(queue, ledger)["new_count"], project_customer(queue, ledger)["waiting_count"]), (0, 1))

    def test_legacy_shipper_compares_with_booking_shipper_not_shipping_line(self):
        ledger = {"customer_id": 7, "legacy_rows": [{"id": 1, "kind": "trip", "current": {
            "container": "ABC1", "event_date": "2026-10-01", "carrier": "TAY NGUYEN",
            "origin": "A", "destination": "B"}}], "trips": []}
        source = {"source_row": 2, "customer_id": 7, "container": "ABC1", "event_date": "2026-10-01",
                  "carrier": "COSCO", "shipper": "TAY NGUYEN", "origin": "A", "destination": "B",
                  "review_status": "NEEDS_PRICE"}
        queue = {"snapshot_sha256": "a" * 64, "items": [source]}
        self.assertEqual(project_customer(queue, ledger)["conflict_count"], 0)
        queue["items"][0] = source | {"shipper": "CHU HANG M"}
        conflict = project_customer(queue, ledger)["items"][0]
        self.assertEqual(conflict["changed_fields"], ["shipper"])
        self.assertEqual(conflict["existing_values"], {"shipper": "TAY NGUYEN"})
        queue["items"][0] = {key: value for key, value in source.items() if key != "shipper"}
        self.assertEqual(project_customer(queue, ledger)["items"][0]["changed_fields"], ["shipper_unavailable"])

    def test_other_customer_trip_is_red_even_when_current_ledger_is_empty(self):
        queue = {"snapshot_sha256": "a" * 64, "items": [{"source_row": 2, "customer_id": 7,
            "container": "CROSS1", "event_date": "2026-10-24", "review_status": "NEEDS_PRICE"}]}
        ledger = {"customer_id": 7, "legacy_rows": [], "trips": []}
        result = project_customer(queue, ledger, {"CROSS1"})
        self.assertEqual((result["new_count"], result["conflict_count"]), (0, 1))
        self.assertEqual(result["items"][0]["sync_reason"], "OTHER_CUSTOMER")

    def test_other_book_original_row_is_not_offered_as_new(self):
        # docs/ux-luong-du-lieu.md 3.3: the same customer's other commodity book already has the trip in its original book.
        queue = {"snapshot_sha256": "a" * 64, "items": [{"source_row": 2, "customer_id": 7,
            "container": "dup 1", "event_date": "2026-03-18", "review_status": "NEEDS_PRICE"}]}
        ledger = {"customer_id": 7, "legacy_rows": [], "trips": []}
        cases = [
            ({"container": "DUP1", "event_date": None, "debt_month": "2026-03-01"}, "OTHER_BOOK_LEGACY"),
            ({"container": "DUP1", "event_date": "2026-03-21", "debt_month": "2026-03-01"}, "OTHER_BOOK_LEGACY"),
            ({"container": "DUP1", "event_date": None, "debt_month": "2026-04-01"}, ""),
            ({"container": "DUP1", "event_date": "2026-03-28", "debt_month": "2026-03-01"}, ""),
            ({"container": "OTHER", "event_date": None, "debt_month": "2026-03-01"}, ""),
        ]
        for ref, reason in cases:
            with self.subTest(ref=ref):
                item = project_customer(queue, ledger, set(), [{"customer_id": 8, **ref}])["items"][0]
                self.assertEqual((item["sync_state"], item["sync_reason"]), ("CONFLICT", reason) if reason else ("NEW", ""))
        self.assertEqual(project_customer(queue, ledger)["new_count"], 1)
        # Sổ kia cùng khách: chuyến đã tính ở đó, không hiện gì; sổ khách khác vẫn đỏ.
        same = {"customer_id": 8, "container": "DUP1", "event_date": "2026-03-18", "debt_month": "2026-03-01"}
        self.assertEqual(project_customer(queue, ledger, set(), [same], {8})["items"], [])
        other = {**same, "customer_id": 9}
        for refs in ([other], [other, same]):  # có ở sổ khách khác thì vẫn để người xem
            item = project_customer(queue, ledger, set(), refs, {8})["items"][0]
            self.assertEqual(item["sync_reason"], "OTHER_BOOK_LEGACY")

    def test_undated_original_row_in_same_month_is_this_trip(self):
        """MAY-KHOA-01 nhóm A: dòng sổ gốc không ngày cùng tháng nợ là chuyến này (lệch ngày), không phải container đã dùng."""
        queue = {"snapshot_sha256": "a" * 64, "items": [{"source_row": 2, "customer_id": 7, "container": "UND1",
                 "event_date": "2026-03-18", "review_status": "NEEDS_PRICE", "origin": "KHO", "destination": "CANG",
                 "shipper": "TN"}]}

        def legacy(n, month, date=None):
            return {"id": n, "kind": "trip", "month": month, "current": {"container": "UND1", "event_date": date,
                    "debt_month": month, "origin": "KHO", "destination": "CANG", "shipper": "TN"}}
        cases = [([legacy(5, "2026-03-01")], ("CONFLICT", "DIFFERENT_FIELDS", ["event_date"], 5, "2026-03-01")),
                 ([legacy(5, "2026-04-01")], "WAITING"),
                 ([legacy(5, "2026-03-01"), legacy(6, "2026-03-01")], "WAITING"),
                 ([legacy(5, "2026-03-01", "2026-03-18")], None)]   # có ngày, trùng ngày: không còn việc
        for rows, want in cases:
            with self.subTest(rows=len(rows), want=want):
                result = project_customer(queue, {"customer_id": 7, "trips": [], "legacy_rows": rows})
                items = result["items"]
                got = (items[0]["sync_state"], items[0]["sync_reason"], items[0]["changed_fields"], items[0]["existing_id"],
                       items[0]["existing_debt_month"]) if items else ("WAITING" if result["waiting_items"] else None)
                self.assertEqual(got, want)

    def test_shipper_backfill_only_proposes_unique_exact_matches(self):
        queue = {"items": [{"customer_id": 7, "status": "READY", "source_row": 8,
                            "container": "ABC1", "event_date": "2026-10-01",
                            "carrier": "COSCO", "shipper": "TAY NGUYEN"}]}
        ledger = {"customer_id": 7, "trips": [], "legacy_rows": [{"id": 3, "kind": "trip",
                  "current": {"container": "ABC1", "event_date": "2026-10-01", "carrier": "TAY NGUYEN"}}]}
        proposals = plan_shipper_backfill(queue, ledger)
        self.assertEqual(proposals[0]["after"], {"carrier": "COSCO", "shipper": "TAY NGUYEN"})
        queue["items"].append(queue["items"][0] | {"source_row": 9})
        self.assertEqual(plan_shipper_backfill(queue, ledger), [])


def first(result):
    """Dòng duy nhất của một lần chiếu: việc (`items`) hoặc dòng chờ tab Sheet (`waiting_items`), không bao giờ cả hai."""
    rows = result["items"] + result["waiting_items"]
    assert len(rows) == 1, rows
    return rows[0]


class KeptLegacyDateTests(unittest.TestCase):
    """CHUYEN-KHONG-HOI-01: dòng sổ gốc đã có ngày, lệch nguồn không quá 3 ngày: giữ ngày sổ gốc, không hỏi."""

    def items(self, source_date, old, **source):
        queue = {"snapshot_sha256": "a" * 64, "items": [{"source_row": 2, "customer_id": 7, "container": "DAY1",
                 "event_date": source_date, "review_status": "NEEDS_PRICE", "origin": "KHO", "destination": "CANG",
                 "shipper": "TN", **source}]}
        return project_customer(queue, {"customer_id": 7, **old})

    def legacy(self, date, **current):
        return {"trips": [], "legacy_rows": [{"id": 5, "kind": "trip", "month": "2026-03-01", "current": {
            "container": "DAY1", "event_date": date, "debt_month": "2026-03-01", "origin": "KHO", "destination": "CANG",
            "shipper": "TN", **current}}]}

    def test_date_within_three_days_is_not_a_question(self):
        for source_date in ("2026-03-15", "2026-03-19", "2026-03-21"):
            with self.subTest(source_date):
                result = self.items(source_date, self.legacy("2026-03-18"))
                self.assertEqual((result["items"], result["waiting_items"]), ([], []))

    def test_text_difference_stays_and_the_machine_may_take_it(self):
        item = self.items("2026-03-20", self.legacy("2026-03-18"), destination="CANG MOI")["items"][0]
        self.assertEqual((item["sync_reason"], item["changed_fields"], item["existing_id"]), ("DIFFERENT_FIELDS", ["destination"], 5))
        self.assertEqual(item["existing_values"], {"destination": "CANG"})

    def test_undated_original_row_still_gets_its_date(self):
        item = self.items("2026-03-20", self.legacy(None))["items"][0]   # MAY-KHOA-01 nhóm A giữ nguyên
        self.assertEqual(item["changed_fields"], ["event_date"])

    def test_web_trip_date_still_asks(self):
        trip = {"legacy_rows": [], "trips": [{"id": 8, "container": "DAY1", "event_date": "2026-03-18", "origin": "KHO",
                "destination": "CANG", "shipper": "TN", "carrier": None}]}
        item = self.items("2026-03-20", trip)["items"][0]
        self.assertEqual((item["existing_kind"], item["changed_fields"]), ("trip", ["event_date"]))

    def test_four_days_is_not_the_same_trip(self):
        result = self.items("2026-03-22", self.legacy("2026-03-18"))
        self.assertEqual((result["items"], result["waiting_count"]), ([], 1))

    def test_three_days_across_a_month_end_is_not_a_question_either(self):
        result = self.items("2026-04-02", self.legacy("2026-03-31"))   # tháng nợ của dòng sổ gốc vẫn là tháng 3
        self.assertEqual((result["items"], result["waiting_items"]), ([], []))

    def test_original_row_claimed_by_two_source_rows_keeps_asking(self):
        """Nguồn có hai chuyến cách nhau trong 3 ngày, sổ có một dòng: bỏ ô ngày thì máy lấy chữ theo dòng này rồi dòng kia."""
        def source(row, date, destination="CANG"):
            return {"source_row": row, "customer_id": 7, "container": "DAY1", "event_date": date, "review_status": "NEEDS_PRICE",
                    "origin": "KHO", "destination": destination, "shipper": "TN"}
        ledger = {"customer_id": 7, **self.legacy("2026-03-18")}
        both = {"snapshot_sha256": "a" * 64, "items": [source(2, "2026-03-18"), source(3, "2026-03-20", "CANG MOI")]}
        items = project_customer(both, ledger)["items"]
        self.assertEqual([(item["source_row"], item["changed_fields"]) for item in items], [(3, ["event_date", "destination"])])
        date_only = {"snapshot_sha256": "a" * 64, "items": [source(2, "2026-03-18"), source(3, "2026-03-20")]}
        self.assertEqual([item["changed_fields"] for item in project_customer(date_only, ledger)["items"]], [["event_date"]])
        # Chỉ một dòng nguồn nhận dòng sổ gốc: ô ngày không còn là câu hỏi, phần chữ để máy lấy.
        alone = {"snapshot_sha256": "a" * 64, "items": [source(3, "2026-03-20", "CANG MOI")]}
        self.assertEqual([item["changed_fields"] for item in project_customer(alone, ledger)["items"]], [["destination"]])


class ReusedContainerTests(unittest.TestCase):
    """CONTAINER-DUNG-LAI-01: container đã có trong sổ chỉ là chuyến mới khi tab khách ghi riêng chuyến đó."""

    def item(self, event_date, old_dates, tab_dates, **kwargs):
        queue = {"snapshot_sha256": "a" * 64, "items": [{"source_row": 500, "customer_id": 7, "container": "reuse 1",
                 "event_date": event_date, "booking": "BK-MOI", "review_status": "NEEDS_PRICE"}]}
        legacy = [{"id": n, "kind": "trip", "month": "2026-01-01",
                   "current": {"container": "REUSE1", "event_date": old, "debt_month": "2026-01-01"}}
                  for n, old in enumerate(old_dates, 1)]
        tab = [{"customer_tab": "Khách mẫu", "container": "REUSE1", "date": date} for date in tab_dates]
        return first(project_customer(queue, {"customer_id": 7, "trips": [], "legacy_rows": legacy}, tab_rows=tab, **kwargs))

    def assert_held(self, item):
        # CHUYEN-KHONG-HOI-01: giữ ngoài sổ như trước, nhưng là dòng chờ tab Sheet chứ không phải việc cần người xem.
        self.assertEqual((item["sync_state"], item["sync_reason"]), ("WAITING", "CONTAINER_REUSED_OR_CHANGED"))

    def test_tab_has_its_own_row_for_the_new_trip(self):
        item = self.item("2026-10-31", ["2026-02-01"], ["2026-02-01", "2026-10-31"])
        self.assertEqual((item["sync_state"], item["sync_reason"]), ("NEW", ""))
        near = self.item("2026-10-31", ["2026-02-01"], ["2026-02-01", "2026-10-28"])
        self.assertEqual(near["sync_state"], "NEW")

    def test_same_trip_with_another_date_stays_held(self):
        """Đo trên `hao` 4/11/2026: 15/17 dòng là một chuyến, nguồn và tab khác ngày; xét theo khoảng cách ngày sẽ cộng trùng."""
        cases = {"lệch vài tuần": ("2026-03-28", ["2026-03-10"], ["2026-03-10"]),
                 "tab sai năm": ("2026-01-04", ["2025-01-04"], ["2025-01-04"]),
                 "tab ngày lạ": ("2026-07-31", ["1909-01-29"], ["1909-01-29"]),
                 "tab không ngày": ("2026-08-18", [None], [None])}
        for name, case in cases.items():
            with self.subTest(name):
                self.assert_held(self.item(*case))

    def test_tab_without_the_new_row_yet_stays_held_then_passes(self):
        self.assert_held(self.item("2026-11-04", ["2026-04-20", "2026-07-19"], ["2026-04-20", "2026-07-19"]))
        item = self.item("2026-11-04", ["2026-04-20", "2026-07-19"], ["2026-04-20", "2026-07-19", "2026-11-04"])
        self.assertEqual(item["sync_state"], "NEW")

    def test_date_corrected_on_tab_is_not_a_second_trip(self):
        """Tab sửa đúng ngày mà sổ còn ngày cũ: vẫn một dòng tab, một dòng sổ."""
        self.assert_held(self.item("2026-07-31", ["1909-01-29"], ["2026-07-31"]))

    def test_tab_row_must_be_a_trip_of_its_own(self):
        cases = {"dòng lặp ở ngày cũ": ("2026-07-17", ["2026-07-27"], ["2026-07-27", "2026-07-27"]),
                 "dòng tab sát dòng sổ": ("2026-10-31", ["2026-10-25"], ["2026-10-25", "2026-10-28"]),
                 "dòng tab không ngày": ("2026-10-31", ["2026-02-01"], ["2026-02-01", None]),
                 "ngày tab đọc không được": ("2026-10-31", ["2026-02-01"], ["2026-02-01", "31/10"])}
        for name, case in cases.items():
            with self.subTest(name):
                self.assert_held(self.item(*case))

    def test_no_tab_data_keeps_the_old_rule(self):
        self.assert_held(self.item("2026-10-31", ["2026-02-01"], []))
        queue = {"snapshot_sha256": "a" * 64, "items": [{"source_row": 500, "customer_id": 7, "container": "REUSE1",
                 "event_date": "2026-10-31", "review_status": "NEEDS_PRICE"}]}
        ledger = {"customer_id": 7, "trips": [{"id": 1, "container": "REUSE1", "event_date": "2026-02-01"}], "legacy_rows": []}
        self.assert_held(first(project_customer(queue, ledger)))

    def test_other_rows_of_the_tab_do_not_count(self):
        queue = {"snapshot_sha256": "a" * 64, "items": [{"source_row": 500, "customer_id": 7, "container": "REUSE1",
                 "event_date": "2026-10-31", "review_status": "NEEDS_PRICE"}]}
        ledger = {"customer_id": 7, "trips": [{"id": 1, "container": "REUSE1", "event_date": "2026-02-01"}], "legacy_rows": []}
        tab = [{"container": "KHAC1", "date": "2026-10-31"}, {"container": "KHAC2", "date": "2026-10-31"}]
        self.assert_held(first(project_customer(queue, ledger, tab_rows=tab)))

    def test_other_book_checks_still_apply_to_a_new_trip(self):
        tab = ["2026-02-01", "2026-10-31"]
        near = {"customer_id": 8, "container": "REUSE1", "event_date": "2026-10-30", "debt_month": "2026-10-01"}
        item = self.item("2026-10-31", ["2026-02-01"], tab, other_legacy=[near])
        self.assertEqual((item["sync_state"], item["sync_reason"]), ("CONFLICT", "OTHER_BOOK_LEGACY"))
        item = self.item("2026-10-31", ["2026-02-01"], tab, other_customer_containers={"REUSE1"})
        self.assertEqual((item["sync_state"], item["sync_reason"]), ("CONFLICT", "OTHER_CUSTOMER"))



class BookingCountTests(unittest.TestCase):
    """DU-CHUYEN-01: container đã có trong sổ là chuyến mới khi booking có nhiều dòng container đó hơn sổ, không cần tab Sheet."""

    def states(self, booking_dates, book_dates, other_rows=()):
        rows = [{"source_row": n, "customer_id": 7, "container": "REUSE1", "event_date": day, "review_status": "NEEDS_PRICE"}
                for n, day in enumerate(booking_dates, 500)]
        rows += [{"source_row": 900 + n, "review_status": "NEEDS_PRICE", **row} for n, row in enumerate(other_rows)]
        trips = [{"id": n, "container": "REUSE1", "event_date": day, "month": day[:7] + "-01"} for n, day in enumerate(book_dates, 1)]
        result = project_customer({"snapshot_sha256": "a" * 64, "items": rows}, {"customer_id": 7, "trips": trips, "legacy_rows": []})
        return {row["event_date"]: row["sync_state"] for row in result["items"] + result["waiting_items"]}

    def test_booking_row_the_book_lacks_is_a_new_trip_without_the_tab(self):
        """Đo trên `hao` 25/11/2026: hai chuyến tháng 11 chờ tab Sheet, booking có số booking và nơi đóng hàng riêng."""
        self.assertEqual(self.states(["2026-04-20", "2026-07-19", "2026-11-04"], ["2026-04-20", "2026-07-19"]),
                         {"2026-11-04": "NEW"})

    def test_same_count_is_the_same_trip_with_another_date(self):
        self.assertEqual(self.states(["2026-10-20"], ["2026-10-02"]), {"2026-10-20": "WAITING"})
        self.assertEqual(self.states(["2026-02-01", "2026-10-20"], ["2026-02-01", "2026-10-02"]), {"2026-10-20": "WAITING"})

    def test_old_months_still_wait_for_the_owner(self):
        """Tháng trước BOOKING_COUNT_FROM đã tính tiền theo Sheet: booking không tự thêm, chủ sổ quyết (DU-CHUYEN-01 (3))."""
        self.assertEqual(self.states(["2026-03-01", "2026-07-20"], ["2026-03-01"]), {"2026-07-20": "WAITING"})

    def test_booking_rows_before_the_book_starts_do_not_count(self):
        """Dòng booking trước tháng đầu của sổ nằm trong số dư đầu kỳ, không phải chuyến sổ còn thiếu."""
        self.assertEqual(self.states(["2026-02-01", "2026-11-04"], ["2026-06-10"]), {"2026-02-01": "WAITING", "2026-11-04": "WAITING"})
        self.assertEqual(self.states(["2026-06-10", "2026-11-04"], ["2026-06-10"]), {"2026-11-04": "NEW"})

    def test_rows_of_other_books_and_containers_do_not_count(self):
        other = [{"customer_id": 8, "container": "REUSE1", "event_date": "2026-09-01"},
                 {"customer_id": 7, "container": "KHAC1", "event_date": "2026-09-01"}]
        self.assertEqual(self.states(["2026-11-04"], ["2026-04-20"], other)["2026-11-04"], "WAITING")

PROJECTION_SNAPSHOT = {"sha256": "c" * 64, "row_count": 1, "rows": [
    {"source_row": 500, "container": "REUSE1", "event_date": "2026-10-31", "status": "READY", "customer_name": "Khách mẫu",
     "carrier": "WH", "origin": "A", "destination": "B"}]}
PROJECTION_BASELINE = {"cutover_id": 1, "count": 0, "refs": []}
PROJECTION_LEDGER = {"customer_id": 7, "legacy_rows": [], "events": [],
                     "trips": [{"id": 1, "container": "REUSE1", "event_date": "2026-02-01"}]}
PROJECTION_CUSTOMERS = [{"id": 7, "name": "KHÁCH MẪU", "status": "active"}, {"id": 8, "name": "KHÁCH KHÁC", "status": "active"}]


class SheetProjectionTabRowsTests(unittest.TestCase):
    """sheet_projection lấy dòng tab đúng của sổ từ bản chụp giá; bản chụp hỏng thì giữ luật cũ, không làm hỏng hàng chờ."""

    def project(self, prices, ledger=PROJECTION_LEDGER, whole=False):
        import v7_api_sheet
        from v7_book_match import load_price_snapshot

        class Runner:
            def run(self, function, payload, actor):
                return {"customers": PROJECTION_CUSTOMERS} if function == "list_customers" else {"items": []}

        def load(loader, path):
            if loader is load_price_snapshot:
                if prices is None:
                    raise ValueError("Sheet price snapshot unavailable")
                return {"sha256": "d" * 64, "rows": prices}
            return PROJECTION_SNAPSHOT if loader is sheet_queue.load_snapshot else PROJECTION_BASELINE

        with patch.object(v7_api_sheet, "cached_load", load), patch.object(v7_api_sheet, "customer_name_mapping", return_value={}), \
                patch.object(v7_api_sheet, "other_book_checks", return_value=(set(), [])):
            result = v7_api_sheet.sheet_projection(Runner(), ledger, "test")
            return result if whole else first(result)

    def test_rows_come_from_this_book_tab_only(self):
        mine = [{"customer_tab": "KHÁCH MẪU", "container": "REUSE1", "date": day} for day in ("2026-02-01", "2026-10-31")]
        self.assertEqual(self.project(mine)["sync_state"], "NEW")
        other = [{**row, "customer_tab": "KHÁCH KHÁC"} for row in mine]
        self.assertEqual(self.project(other)["sync_reason"], "CONTAINER_REUSED_OR_CHANGED")

    def test_broken_price_snapshot_keeps_the_old_rule(self):
        self.assertEqual(self.project(None)["sync_reason"], "CONTAINER_REUSED_OR_CHANGED")

    def test_waiting_row_a_person_assigned_elsewhere_is_gone(self):
        """CHUYEN-KHONG-HOI-01: dòng chờ tab Sheet mà người đã gán vào một chuyến thì không còn chờ ở sổ này."""
        from v7_sheet_task_keep import trip_identity
        waiting = self.project(None)
        self.assertEqual(waiting["sync_state"], "WAITING")
        assigned = {"kind": "sheet_conflict_resolved", "after": {"field": "task_assignment", "target_customer_id": 7,
                    "target": {"kind": "trip", "id": 1}, "sheet_value": trip_identity(waiting)}}
        result = self.project(None, {**PROJECTION_LEDGER, "events": [assigned]}, whole=True)
        self.assertEqual((result["items"], result["waiting_items"], result["waiting_count"]), ([], [], 0))


class RemovedSheetTripTests(unittest.TestCase):
    def ready(self, container, date, booking=None, customer_id=7):
        return {"source_row": 2, "customer_id": customer_id, "container": container, "event_date": date,
                "booking": booking, "status": "READY", "review_status": "NEEDS_PRICE"}

    def trip(self, trip_id, container, date, booking=None, **extra):
        return {"id": trip_id, "month": date[:7] + "-01", "container": container, "event_date": date, "booking": booking,
                "note": "Chuyến đồng bộ", "status": "confirmed", "amount_vnd": "5000000", "info_editable": True, **extra}

    def project(self, rows, trips, legacy=(), source_drop=None):
        queue = {"snapshot_sha256": "c" * 64, "items": rows, "source_drop": source_drop}
        return project_customer(queue, {"customer_id": 7, "trips": trips, "legacy_rows": list(legacy)})

    def test_rows_lost_in_a_mass_source_drop_keep_their_trips(self):
        """Sự cố 2/12/2026: một tab tháng chưa vào CONT_NGUON, cả loạt dòng mất trong một lượt chụp: không báo "Sheet đã xóa"."""
        rows = [self.ready("KEEP1", "2026-10-20")]
        trips = [self.trip(9, "MOVED1", "2026-11-25"), self.trip(10, "moved 2", "2026-11-28"), self.trip(11, "GONE1", "2026-11-25")]
        held = {"since": "2026-12-02T07:15:00+00:00", "until": "2026-12-05T07:15:00+00:00", "count": 3,
                "missing": [["MOVED1", "2026-11-25"], ["MOVED2", "2026-11-26"], ["GONE1", "2026-10-01"], ["sai"], "sai"]}
        self.assertEqual([item["trip_id"] for item in self.project(rows, trips)["removed_items"]], [9, 10, 11])
        # Ghép như dòng nguồn: cùng container, ngày lệch không quá 3 ngày; GONE1 mất ngày khác nên vẫn báo.
        self.assertEqual([item["trip_id"] for item in self.project(rows, trips, source_drop=held)["removed_items"]], [11])

    def test_trip_without_sheet_row_is_reported_with_amount(self):
        result = self.project([self.ready("KEEP1", "2026-10-20")], [
            self.trip(9, "GONE1", "2026-09-10"),
            self.trip(10, "KEEP1", "2026-10-20")])
        self.assertRegex(result["removed_items"][0].pop("source_fingerprint"), r"^[0-9a-f]{64}$")
        self.assertEqual(result["removed_items"], [{"trip_id": 9, "container": "GONE1", "event_date": "2026-09-10",
            "month": "2026-09-01", "status": "confirmed", "amount_vnd": "5000000", "has_money": True, "machine_deletes": False}])
        self.assertEqual(result["removed_count"], 1)
        self.assertEqual(result["items"], [])

    def test_sheet_row_within_three_days_or_same_booking_keeps_trip(self):
        rows = [self.ready("ABC1", "2026-10-23"), self.ready("ABC2", "2026-10-01", "BK9")]
        result = self.project(rows, [self.trip(9, "ABC1", "2026-10-20"), self.trip(10, "abc 2", "2026-10-20", "bk9"),
                                     self.trip(11, "ABC1", "2026-10-19")])
        self.assertEqual([item["trip_id"] for item in result["removed_items"]], [11])

    def test_source_ref_trip_counts_and_other_customer_row_does_not_match(self):
        # TEN-MAT-HANG-01 (A): dòng sang sổ khác chỉ làm chuyến bị báo khi sổ đó nhận chắc (cùng mặt hàng).
        moved = {**self.ready("MOVED", "2026-10-20", customer_id=8), "book_match": "COMMODITY_OK"}
        trip = {**self.trip(9, "MOVED", "2026-10-20"), "note": None, "source_ref": f"sheet:{'a' * 64}:5"}
        self.assertEqual(self.project([self.ready("KEEP1", "2026-10-20"), moved], [trip])["removed_count"], 1)
        held = {**moved, "book_match": "COMMODITY_MISMATCH"}
        self.assertEqual(self.project([self.ready("KEEP1", "2026-10-20"), held], [trip])["removed_count"], 0)

    def test_unmapped_sheet_row_keeps_trip(self):
        rows = [self.ready("KEEP1", "2026-10-20"), self.ready("NONAME", "2026-10-20", customer_id=None)]
        self.assertEqual(self.project(rows, [self.trip(9, "NONAME", "2026-10-20")])["removed_items"], [])

    def test_legacy_manual_rejected_and_old_trips_are_not_reported(self):
        rows = [self.ready("KEEP1", "2026-10-20")]
        legacy = [{"id": 1, "kind": "trip", "current": {"container": "OLD1", "event_date": "2026-10-01"}}]
        trips = [{**self.trip(9, "MANUAL", "2026-10-20"), "note": None},
                 self.trip(10, "REJ1", "2026-10-20", status="rejected"),
                 self.trip(11, "OLDYEAR", "2025-12-30")]
        self.assertEqual(self.project(rows, trips, legacy)["removed_items"], [])

    def test_booking_container_fix_points_the_new_row_at_the_old_trip(self):
        """MAY-SUA-CONT-01 (ca thật 4/12/2026): booking gõ nhầm container, máy đưa chuyến vào sổ, ba phút sau booking sửa số."""
        rows = [self.ready("FIXED1", "2026-12-04", "BK1"), self.ready("OTHER1", "2026-12-04", "BK1")]
        trips = [self.trip(806, "TYPO1", "2026-12-03", "bk 1"), self.trip(5, "OTHER1", "2026-12-04", "BK1")]
        result = self.project(rows, trips)
        self.assertEqual((result["removed_items"], result["new_count"], result["conflict_count"]), ([], 0, 1))
        item = result["items"][0]
        self.assertEqual({key: item[key] for key in ("container", "sync_state", "sync_reason", "changed_fields", "existing_kind",
                                                     "existing_id", "existing_debt_month", "existing_values")},
                         {"container": "FIXED1", "sync_state": "CONFLICT", "sync_reason": "CONTAINER_CHANGED",
                          "changed_fields": ["container"], "existing_kind": "trip", "existing_id": 806,
                          "existing_debt_month": "2026-12-01", "existing_values": {"container": "TYPO1"}})

    def test_container_fix_needs_one_row_and_one_trip_of_the_same_booking_within_three_days(self):
        """Booking chung nhiều container là thường: hai bên không đúng một-một thì giữ như cũ (chuyến mới + "Sheet không còn")."""
        def states(rows, trips):
            result = self.project(rows, trips)
            return ([item["sync_state"] for item in result["items"]], [item["trip_id"] for item in result["removed_items"]])
        gone = self.trip(9, "TYPO1", "2026-12-04", "BK1")
        cases = {
            "hai dòng mới cùng booking": ([self.ready("NEW1", "2026-12-04", "BK1"), self.ready("NEW2", "2026-12-04", "BK1")],
                                          [gone], (["NEW", "NEW"], [9])),
            "hai chuyến mất cùng booking": ([self.ready("NEW1", "2026-12-04", "BK1")],
                                            [gone, self.trip(10, "TYPO2", "2026-12-05", "BK1")], (["NEW"], [9, 10])),
            "khác booking": ([self.ready("NEW1", "2026-12-04", "BK2")], [gone], (["NEW"], [9])),
            "dòng không booking": ([self.ready("NEW1", "2026-12-04")], [gone], (["NEW"], [9])),
            "chuyến không booking": ([self.ready("NEW1", "2026-12-04", "BK1")], [self.trip(9, "TYPO1", "2026-12-04")],
                                     (["NEW"], [9])),
            "lệch 4 ngày": ([self.ready("NEW1", "2026-12-08", "BK1")], [gone], (["NEW"], [9])),
        }
        for name, (rows, trips, expected) in cases.items():
            with self.subTest(name):
                self.assertEqual(states(rows, trips), expected)

    def crossed(self, container, date, booking=None, customer_id=7):
        return {**self.ready(container, date, booking, customer_id), "status": "CANCELLED", "review_status": "CANCELLED"}

    def ids(self, rows, trips, events=(), customer_id=7):
        """(chuyến của dòng bị xóa hẳn, chuyến của dòng bị gạch ngang)."""
        result = project_customer({"snapshot_sha256": "c" * 64, "items": [self.ready("KEEP1", "2026-10-20"), *rows]},
                                  {"customer_id": customer_id, "trips": trips, "legacy_rows": [], "events": list(events)})
        return tuple([item["trip_id"] for item in result[key]] for key in ("removed_items", "cancelled_items"))

    def test_a_crossed_out_row_is_never_a_new_trip(self):
        """BOOKING-GACH-01: dòng booking bị gạch ngang là chuyến đã hủy."""
        result = self.project([self.crossed("GONE1", "2026-12-17"), self.ready("KEEP1", "2026-12-17")], [])
        self.assertEqual(([item["container"] for item in result["items"]], result["new_count"]), (["KEEP1"], 1))

    def test_a_trip_whose_row_is_crossed_out_goes_to_its_own_list(self):
        trips = [self.trip(9, "CROSS1", "2026-12-17"), self.trip(10, "GONE1", "2026-12-17"),
                 self.trip(11, "CROSS2", "2026-12-01", "BK9")]
        rows = [self.crossed("CROSS1", "2026-12-18"), self.crossed("CROSS2", "2026-12-17", "BK9")]
        self.assertEqual(self.ids(rows, trips), ([10], [9, 11]))

    def test_the_machine_may_delete_a_crossed_out_trip_only_when_nobody_wrote_money_on_it(self):
        """Người dùng chốt 23/12/2026: chưa có tiền thì máy tự xóa như dòng bị xóa hẳn; có tiền thì có thể là phí hủy, để người."""
        bare = self.trip(9, "CROSS1", "2026-12-17", amount_vnd=None)
        fee = [{"id": 1, "fee_type_id": 12, "amount_vnd": "100"}]
        cases = {
            "chưa có tiền": ({**bare, "month": "2026-12-01"}, [], (False, True)),
            "có đơn giá": ({**bare, "month": "2026-12-01", "unit_price_vnd": "21000000", "amount_vnd": "21000000"}, [], (True, False)),
            "đơn giá 0 là đã ghi": ({**bare, "month": "2026-12-01", "unit_price_vnd": "0"}, [], (True, False)),
            "chỉ có phụ phí": ({**bare, "month": "2026-12-01", "other_fee_vnd": "500000"}, [], (True, False)),
            "chỉ có cước nội địa": ({**bare, "month": "2026-12-01", "domestic_vnd": "300000"}, [], (True, False)),
            "chỉ có VAT": ({**bare, "month": "2026-12-01", "vat_vnd": "100000"}, [], (True, False)),
            "có khoản phụ phí": ({**bare, "month": "2026-12-01", "fee_lines": fee}, [], (True, False)),
            "điều chỉnh của chuyến": ({**bare, "month": "2026-12-01"}, [{"trip_id": 9, "amount_vnd": "1"}], (True, False)),
            "điều chỉnh của chuyến khác": ({**bare, "month": "2026-12-01"}, [{"trip_id": 8, "amount_vnd": "1"}, {"trip_id": None}], (False, True)),
            "tháng trước 10/2026": ({**bare, "month": "2026-09-01"}, [], (False, False)),
            "không rõ tháng": ({**bare, "month": None}, [], (False, False)),
        }
        queue = {"snapshot_sha256": "c" * 64, "items": [self.ready("KEEP1", "2026-10-20"), self.crossed("CROSS1", "2026-12-17")]}
        for name, (trip, adjustments, expected) in cases.items():
            with self.subTest(name):
                result = project_customer(queue, {"customer_id": 7, "trips": [trip], "legacy_rows": [], "events": [], "adjustments": adjustments})
                item, = result["cancelled_items"]
                self.assertEqual((item["has_money"], item["machine_deletes"]), expected)
                self.assertEqual(result["removed_items"], [])

    def test_a_trip_with_money_waits_for_a_person_even_when_its_row_is_deleted(self):
        """Người dùng chốt 23/12/2026 (MAY-XOA-CHUYEN-01, bổ sung): "Always ask a person". Luật có tiền như dòng bị gạch ngang."""
        bare = self.trip(9, "GONE1", "2026-12-17", amount_vnd=None)
        cases = {"chưa có tiền": ({}, [], (False, True)), "có đơn giá": ({"unit_price_vnd": "1"}, [], (True, False)),
                 "đơn giá 0 là đã ghi": ({"unit_price_vnd": "0"}, [], (True, False)), "chỉ có phụ phí": ({"other_fee_vnd": "1"}, [], (True, False)),
                 "điều chỉnh của chuyến": ({}, [{"trip_id": 9, "amount_vnd": "1"}], (True, False))}
        for name, (money, adjustments, expected) in cases.items():
            with self.subTest(name):
                result = project_customer({"snapshot_sha256": "c" * 64, "items": [self.ready("KEEP1", "2026-10-20")]},
                                          {"customer_id": 7, "trips": [{**bare, **money}], "legacy_rows": [], "events": [], "adjustments": adjustments})
                item, = result["removed_items"]
                self.assertEqual((item["has_money"], item["machine_deletes"], result["cancelled_items"]), (*expected, []))

    def keep_event(self, item, trip, event_id=1):
        return {"id": event_id, "kind": "sheet_conflict_resolved", "after": {
            "field": "task_removed", "target": {"kind": "trip", "id": trip["id"]}, "sheet_value": item["source_fingerprint"],
            "target_value": {key: trip.get(key) for key in ("container", "event_date", "status", "booking")}}}

    def book(self, rows, trips, events=(), customer_id=7):
        return project_customer({"snapshot_sha256": "c" * 64, "items": [self.ready("KEEP1", "2026-10-20"), *rows]},
                                {"customer_id": customer_id, "trips": trips, "legacy_rows": [], "events": list(events)})

    def test_a_cancelled_trip_does_not_hold_back_the_next_trip_of_the_same_container(self):
        """Review riêng 23/12/2026: dòng bị gạch thôi là dòng booking mà chuyến của nó vẫn đếm là chuyến của sổ, nên chuyến mới bị giữ lại."""
        old = self.trip(9, "AGAIN1", "2026-12-15", "BKOLD")
        rows = [self.crossed("AGAIN1", "2026-12-15", "BKOLD"), self.ready("AGAIN1", "2026-12-22", "BKNEW")]
        flagged = self.book(rows, [old])

        def states(result):
            return [(item["event_date"], item["sync_state"]) for item in result["items"] if item["container"] == "AGAIN1"]
        self.assertEqual(states(flagged), [("2026-12-22", "NEW")])
        kept = self.book(rows, [old], [self.keep_event(flagged["cancelled_items"][0], old)])   # người bấm Giữ chuyến cũ
        self.assertEqual((kept["cancelled_items"], states(kept)), ([], [("2026-12-22", "NEW")]))
        # Dòng bị gạch chưa từng vào sổ: chuyến đang có là chuyến của dòng còn sống, ghi lệch ngày; không được thêm lần hai.
        only = self.book([self.crossed("AGAIN1", "2026-11-02", "BKOLD"), self.ready("AGAIN1", "2026-12-22", "BKNEW")],
                         [self.trip(10, "AGAIN1", "2026-12-10")])
        self.assertEqual((states(only), only["waiting_count"]), ([], 1))

    def test_a_trip_left_to_a_person_does_not_hold_back_the_next_trip_of_the_same_container(self):
        """Review riêng PR 1131: booking xóa hẳn dòng của chuyến có tiền thì chuyến chờ người; chuyến sau của container vẫn phải vào sổ."""
        rows = [self.ready("AGAIN1", "2026-12-22", "BKNEW")]

        def states(result):
            return ([item["trip_id"] for item in result["removed_items"]], result["waiting_count"],
                    [(item["event_date"], item["sync_state"]) for item in result["items"] if item["container"] == "AGAIN1"])
        new = [("2026-12-22", "NEW")]
        for name, money in (("có giá", {}), ("giá 0", {"amount_vnd": None, "unit_price_vnd": "0"})):
            with self.subTest(name):
                old = self.trip(9, "AGAIN1", "2026-12-15", "BKOLD", **money)
                flagged = self.book(rows, [old])
                self.assertEqual(states(flagged), ([9], 0, new))
                self.assertEqual(states(self.book(rows, [old], [self.keep_event(flagged["removed_items"][0], old)])), ([], 0, new))   # đã Giữ
        # Chưa có tiền: máy xóa chuyến cũ sau một giờ rồi chuyến mới mới vào, như trước.
        bare = self.trip(9, "AGAIN1", "2026-12-15", "BKOLD", amount_vnd=None)
        waiting = self.book(rows, [bare])
        self.assertEqual(states(waiting), ([9], 1, []))
        self.assertEqual(states(self.book(rows, [bare], [self.keep_event(waiting["removed_items"][0], bare)])), ([], 0, new))
        # Cùng số booking là chính chuyến đó đổi ngày: không thêm lần hai.
        moved = self.book([self.ready("AGAIN1", "2026-12-22", "BKOLD")], [self.trip(9, "AGAIN1", "2026-12-15", "BKOLD")])
        self.assertEqual(states(moved), ([], 0, [("2026-12-22", "CONFLICT")]))

    def test_a_crossed_out_row_that_lost_its_date_still_keeps_money_away_from_the_machine(self):
        """Đối tác gạch dòng rồi xóa ngày, hay sửa ngày và bỏ số booking: vẫn là dòng bị gạch, không phải dòng bị xóa hẳn."""
        priced, bare = self.trip(9, "CROSS1", "2026-12-17", "BK1"), self.trip(9, "CROSS1", "2026-12-17", "BK1", amount_vnd=None)
        for name, row in (("mất ngày", self.crossed("CROSS1", None)), ("đổi ngày, mất booking", self.crossed("CROSS1", "2026-12-28")),
                          ("mất cả tên khách", self.crossed("CROSS1", None, customer_id=None))):
            with self.subTest(name):
                result = self.book([row], [priced])
                self.assertEqual((result["removed_items"], [item["machine_deletes"] for item in result["cancelled_items"]]), ([], [False]))
                self.assertEqual([item["machine_deletes"] for item in self.book([row], [bare])["cancelled_items"]], [True])
        # Dòng bị gạch của khách khác, ở ngày khác, không nói gì về chuyến này: dòng của nó bị xóa hẳn thì theo luật cũ.
        self.assertEqual(self.ids([self.crossed("CROSS1", "2026-05-02", customer_id=8)], [priced]), ([9], []))

    def test_a_trip_someone_kept_is_asked_again_but_never_deleted_by_the_machine(self):
        """Giữ thắng máy: dòng khác cùng container đổi thì hỏi lại, nhưng để người trả lời."""
        trip = self.trip(9, "CROSS1", "2026-12-17", "BK1", amount_vnd=None)
        crossed = self.crossed("CROSS1", "2026-12-17", "BK1")
        other = {**self.ready("CROSS1", "2026-12-20", "BK2", customer_id=8), "book_match": "COMMODITY_OK", "destination": "CẢNG 1"}
        first = self.book([crossed, other], [trip])["cancelled_items"][0]
        self.assertTrue(first["machine_deletes"])
        events = [self.keep_event(first, trip)]
        self.assertEqual(self.ids([crossed, other], [trip], events), ([], []))
        changed = {**other, "destination": "CẢNG 2"}
        self.assertEqual([item["machine_deletes"] for item in self.book([crossed, changed], [trip], events)["cancelled_items"]], [False])
        # Đối tác dọn luôn dòng đã gạch: chuyến sang nhóm bị xóa hẳn, vẫn không giao cho máy.
        self.assertEqual([item["machine_deletes"] for item in self.book([changed], [trip], events)["removed_items"]], [False])

    def test_an_unmapped_live_row_of_another_owner_does_not_hide_the_crossed_out_one(self):
        """Dòng mới ghi khách chưa có sổ: so như dòng của sổ khác. Cùng tên với dòng bị gạch thì là đổi lịch, vẫn giữ chuyến."""
        trip = self.trip(9, "SAME1", "2026-12-17", "BKOLD")
        crossed = {**self.crossed("SAME1", "2026-12-17", "BKOLD"), "customer_name": "Khách A"}
        live = {**self.ready("SAME1", "2026-12-19", "BKNEW", customer_id=None), "review_status": "NEEDS_CUSTOMER"}
        for owner, expected in (("Khách Mới", ([], [9])), ("khách  a", ([], [])), ("", ([], []))):
            with self.subTest(owner):
                self.assertEqual(self.ids([crossed, {**live, "customer_name": owner}], [trip]), expected)

    def test_an_owner_name_the_system_cannot_place_leaves_the_choice_to_a_person(self):
        """Review riêng lượt 2: chữ khác không có nghĩa là khách khác. Tên dẫn tới sổ này thì giữ chuyến, tên lạ thì hỏi người."""
        trip = self.trip(9, "SAME1", "2026-12-17", "BKOLD", amount_vnd=None)
        crossed = {**self.crossed("SAME1", "2026-12-17", "BKOLD"), "customer_name": "KHACH A"}
        live = {**self.ready("SAME1", "2026-12-19", "BKNEW", customer_id=None), "source_row": 77, "review_status": "NEEDS_CUSTOMER",
                "customer_name": "CTY TNHH KHACH A VN"}

        def answer(old, new, row_books=None):
            queue = {"snapshot_sha256": "c" * 64, "items": [self.ready("KEEP1", "2026-10-20"), old, new], "row_books": row_books or {}}
            result = project_customer(queue, {"customer_id": 7, "trips": [trip], "legacy_rows": [], "events": []})
            self.assertEqual(result["removed_items"], [])
            return [item["machine_deletes"] for item in result["cancelled_items"]]
        self.assertEqual(answer(crossed, live), [False])                     # tên không ứng sổ nào: báo, máy không xóa
        self.assertEqual(answer(crossed, live, {77: [6, 7]}), [])            # tên dẫn tới sổ này (khách có hai sổ): đổi lịch
        self.assertEqual(answer(crossed, live, {77: [8]}), [False])          # tên dẫn tới sổ khác vẫn chỉ là đoán: không đủ để máy xóa
        self.assertEqual(answer(crossed, {**live, "event_date": "2026-12-17", "booking": "BKOLD"}), [])   # giống chuyến như nhau: dòng sống thắng
        self.assertEqual(answer({**crossed, "customer_name": ""}, live), [])   # dòng bị gạch không ghi chủ hàng: không so được, giữ chuyến

    def test_a_guess_from_a_name_never_lets_the_machine_delete(self):
        """Review riêng lượt 3: chuyến người đã xếp vào sổ 7, tên trên dòng là kho mà hệ thống biết là của sổ 8. Đối tác gạch dòng rồi ghi
        lại ngày khác: tên giống dòng bị gạch thì là đổi lịch, giữ chuyến; máy không được xóa chuyến thật ở sổ 7 rồi thêm vào sổ 8."""
        crossed = {**self.crossed("SAME1", "2026-12-17", "BKOLD", customer_id=None), "source_row": 76, "customer_name": "KHO X"}
        live = {**self.ready("SAME1", "2026-12-18", "BKNEW", customer_id=None), "source_row": 77, "review_status": "NEEDS_CUSTOMER",
                "customer_name": "KHO X"}
        bare = self.trip(9, "SAME1", "2026-12-17", "BKOLD", amount_vnd=None)
        priced = self.trip(9, "SAME1", "2026-12-17", "BKOLD")

        def answer(trip, *rows):
            queue = {"snapshot_sha256": "c" * 64, "items": [self.ready("KEEP1", "2026-10-20"), *rows], "row_books": {76: [8], 77: [8]}}
            result = project_customer(queue, {"customer_id": 7, "trips": [trip], "legacy_rows": [], "events": []})
            return [item["trip_id"] for item in result["removed_items"]], [item["machine_deletes"] for item in result["cancelled_items"]]
        for trip in (bare, priced):
            self.assertEqual(answer(trip, crossed, live), ([], []))
            # Dòng gạch cũ của chuyến khác cùng container không nói gì về tên ở lần này.
            self.assertEqual(answer(trip, {**crossed, "customer_name": "KHACH A"}, live, {**crossed, "source_row": 76, "event_date": "2026-10-02",
                                                                                         "booking": "BKXA"}), ([], [False]))
        # Dòng bị gạch đổi ngày quá xa, tên dẫn tới sổ khác: vẫn là dòng của container này, chuyến có tiền không rơi vào nhóm bị xóa hẳn.
        self.assertEqual(answer(priced, {**crossed, "event_date": "2026-12-25", "booking": ""}), ([], [False]))
        # Dòng mới đã gắn chắc sổ khác: cùng tên với dòng bị gạch thì hỏi người, khác tên (khách khác) thì máy xóa được, đúng ca gốc.
        placed = {**live, "customer_id": 8, "book_match": "COMMODITY_MISMATCH"}
        self.assertEqual(answer(bare, crossed, placed), ([], [False]))
        self.assertEqual(answer(bare, crossed, {**placed, "customer_name": "KHACH B"}), ([], [True]))

    def test_a_live_row_without_a_date_keeps_nothing_as_before(self):
        """Chỉ dòng bị gạch mới được nhận khi mất ngày; dòng sống không ngày không giữ chuyến, như trước BOOKING-GACH-01."""
        row = {**self.ready("SAME1", None, "BK1"), "status": "INVALID", "review_status": "INVALID"}
        self.assertEqual(self.ids([row], [self.trip(9, "SAME1", "2026-12-17", "BK1")]), ([9], []))

    def test_the_queue_says_which_books_an_unplaced_name_leads_to(self):
        """`row_books` để ngoài `items`: thêm trường vào dòng là đổi dấu vân của mọi chuyến đã Giữ."""
        rows = [{"source_row": line, "container": f"C{line}", "event_date": "2026-12-17", "customer_name": name, "status": "READY", "commodity": ""}
                for line, name in ((2, "KHACH HAI SO"), (3, "TEN LA"), (4, "KHACH MOT SO"))]
        books = [{"id": 7, "name": "HAI SO-SR", "display_name": "KHACH HAI SO", "status": "active", "commodity": "Sầu riêng"},
                 {"id": 8, "name": "HAI SO-CHUOI", "display_name": "KHACH HAI SO", "status": "active", "commodity": "Chuối"},
                 {"id": 9, "name": "KHACH MOT SO", "status": "active", "commodity": "Dừa"}]
        queue = build_queue({"sha256": "a" * 64, "row_count": 3, "rows": rows}, books, BASELINE)
        self.assertEqual([item["customer_id"] for item in queue["items"]], [None, None, 9])
        self.assertEqual(queue["row_books"], {2: [7, 8]})
        self.assertNotIn("row_books", queue["items"][0])

    def test_an_old_crossed_out_row_does_not_stop_a_container_correction(self):
        """Dòng 15/12 bị gạch; booking sửa số container ở dòng 22/12 của chuyến có giá: sửa tại chỗ (MAY-SUA-CONT-01), không thêm chuyến hai."""
        priced = self.trip(9, "TYPO1", "2026-12-22", "BKNEW")
        fixed = self.ready("FIXED1", "2026-12-22", "BKNEW")
        for name, old in (("dòng gạch của chuyến khác", self.crossed("TYPO1", "2026-12-15", "BKOLD")),
                          ("dòng gạch không ngày, không booking", self.crossed("TYPO1", None))):
            with self.subTest(name):
                result = self.book([old, fixed], [priced])
                self.assertEqual((result["removed_items"], result["cancelled_items"]), ([], []))
                self.assertEqual([(item["sync_reason"], item["existing_id"]) for item in result["items"] if item["container"] == "FIXED1"],
                                 [("CONTAINER_CHANGED", 9)])
        # Dòng bị gạch mất ngày mà còn đúng số booking của chuyến thì là dòng của chuyến: chuyến cũ để người, dòng mới là chuyến mới.
        result = self.book([self.crossed("TYPO1", None, "BKNEW"), fixed], [priced])
        self.assertEqual([item["trip_id"] for item in result["cancelled_items"]], [9])
        self.assertEqual([item["sync_state"] for item in result["items"] if item["container"] == "FIXED1"], ["NEW"])

    def test_a_live_row_wins_over_a_crossed_out_one(self):
        trips = [self.trip(9, "BOTH1", "2026-12-17")]
        rows = [self.crossed("BOTH1", "2026-12-17"), self.ready("BOTH1", "2026-12-19")]
        self.assertEqual(self.ids(rows, trips), ([], []))
        # Dòng còn sống thuộc sổ khác nhận chắc thì không giữ chuyến ở sổ này: đúng ca 23/12/2026.
        moved = {**self.ready("BOTH1", "2026-12-20", customer_id=8), "book_match": "COMMODITY_OK"}
        self.assertEqual(self.ids([rows[0], moved], trips), ([], [9]))

    def test_a_kept_trip_stays_kept_when_the_crossed_out_row_is_deleted_later(self):
        """Người bấm Giữ, rồi đối tác dọn file xóa hẳn dòng đã gạch: máy không được coi là chuyến mới mất mà xóa."""
        trip = self.trip(9, "CROSS1", "2026-12-17", "BK1")
        crossed = [self.crossed("CROSS1", "2026-12-17", "BK1")]
        queue = {"snapshot_sha256": "c" * 64, "items": [self.ready("KEEP1", "2026-10-20"), *crossed]}
        item = project_customer(queue, {"customer_id": 7, "trips": [trip], "legacy_rows": []})["cancelled_items"][0]
        event = {"id": 1, "kind": "sheet_conflict_resolved", "after": {
            "field": "task_removed", "target": {"kind": "trip", "id": 9}, "sheet_value": item["source_fingerprint"],
            "target_value": {"container": "CROSS1", "event_date": "2026-12-17", "status": "confirmed", "booking": "BK1"}}}
        self.assertEqual(self.ids(crossed, [trip]), ([], [9]))
        self.assertEqual(self.ids(crossed, [trip], [event]), ([], []))
        self.assertEqual(self.ids([], [trip], [event]), ([], []))
        self.assertEqual(self.ids([], [trip]), ([9], []))   # chưa ai bấm Giữ: xóa hẳn dòng thì theo MAY-XOA-CHUYEN-01 như cũ

    def test_a_trip_assigned_by_hand_is_reported_when_its_row_is_crossed_out(self):
        from v7_sheet_task_keep import trip_identity
        row = self.ready("CROSS1", "2026-12-17", customer_id=8)
        event = {"id": 1, "kind": "sheet_conflict_resolved", "after": {
            "field": "task_assignment", "sheet_value": trip_identity(row), "target": {"kind": "trip", "id": 9}}}
        trips = [self.trip(9, "CROSS1", "2026-12-17")]
        self.assertEqual(self.ids([row], trips, [event]), ([], []))
        self.assertEqual(self.ids([self.crossed("CROSS1", "2026-12-17", customer_id=8)], trips, [event]), ([], [9]))

    def test_a_crossed_out_row_never_renames_the_container_of_a_trip(self):
        """MAY-SUA-CONT-01 chỉ khi dòng cũ không còn: dòng cũ bị gạch thì dòng mới là chuyến mới, chuyến cũ chờ người chọn."""
        result = self.project([self.crossed("OLD1", "2026-12-17", "BK1"), self.ready("NEW1", "2026-12-17", "BK1")],
                              [self.trip(9, "OLD1", "2026-12-17", "BK1")])
        self.assertEqual([(item["container"], item["sync_state"]) for item in result["items"]], [("NEW1", "NEW")])
        self.assertEqual([item["trip_id"] for item in result["cancelled_items"]], [9])

    def test_the_original_case_the_other_book_opens_once_the_cancelled_trip_is_deleted(self):
        """Ca 23/12/2026 bằng dữ liệu giả: rớt tàu, dòng cũ ở sổ 8 bị gạch, dòng mới cùng container ở sổ 7."""
        # Dòng mới lệch đúng 3 ngày và chưa chắc sổ (mặt hàng khác sổ mặc định của khách), y như file thật.
        rows = [self.crossed("SAME1", "2026-12-17", "BKOLD", customer_id=8),
                {**self.ready("SAME1", "2026-12-20", "BKNEW"), "book_match": "COMMODITY_MISMATCH"}]
        old = self.trip(9, "SAME1", "2026-12-17", "BKOLD")
        self.assertEqual(self.ids(rows, [old], customer_id=8), ([], [9]))
        # Chuyến của chính dòng mới, đã ở một sổ khác của khách 7: dòng bị gạch cùng container không được báo nhầm chuyến này.
        self.assertEqual(self.ids(rows, [self.trip(12, "SAME1", "2026-12-20", "BKNEW")], customer_id=6), ([], []))
        # Hai dòng giống chuyến như nhau thì dòng còn sống thắng; không có dòng bị gạch thì luật giữ chuyến cũ không đổi.
        level = [self.crossed("SAME1", "2026-12-17", "BKOLD", customer_id=8), {**rows[1], "event_date": "2026-12-17", "booking": "BKOLD"}]
        self.assertEqual(self.ids(level, [old], customer_id=8), ([], []))
        self.assertEqual(self.ids(rows[1:], [old], customer_id=8), ([], []))
        queue, book = {"snapshot_sha256": "c" * 64, "items": rows}, {"customer_id": 7, "trips": [], "legacy_rows": []}
        blocked = project_customer(queue, book, {"SAME1"})["items"][0]
        self.assertEqual((blocked["sync_state"], blocked["sync_reason"]), ("CONFLICT", "OTHER_CUSTOMER"))
        self.assertEqual(project_customer(queue, book, set())["items"][0]["sync_state"], "NEW")

    def test_non_ready_row_keeps_trip_and_empty_snapshot_reports_nothing(self):
        # TEN-MAT-HANG-01 (A): dòng thiếu thông tin (ô chủ hàng trống...) vẫn là booking còn dòng, chuyến ở lại.
        invalid = {**self.ready("ABC1", "2026-10-20"), "status": "INVALID", "review_status": "INVALID"}
        trips = [self.trip(9, "ABC1", "2026-10-20")]
        self.assertEqual(self.project([invalid, self.ready("KEEP1", "2026-10-20")], trips)["removed_count"], 0)
        self.assertEqual(self.project([invalid], trips)["removed_count"], 0)
        self.assertEqual(self.project([], trips)["removed_items"], [])


class BookingPriceTests(unittest.TestCase):
    """GIA-BOOKING-01: chữ giá booking chỉ thành số gợi ý khi đọc chắc; ghép chuyến ±3 ngày, một dòng nguồn với một chuyến."""

    def test_text_reads_unit_then_fee_in_millions(self):
        cases = {"38TR": (38_000_000, None), "38TR+1": (38_000_000, 1_000_000), "41.5TR": (41_500_000, None),
                 "41,5tr": (41_500_000, None), " 38 TR + 1 + 0,5 ": (38_000_000, 1_500_000), "38TR+0": (38_000_000, 0),
                 "38": (38_000_000, None), "38TR+1TR": (38_000_000, 1_000_000), "38M+1": (38_000_000, 1_000_000),
                 "38 triệu": (38_000_000, None), "38,000001TR": (38_000_001, None)}
        for text, expected in cases.items():
            with self.subTest(text=text):
                self.assertEqual(booking_price_vnd(text), expected)
        for text in ("", None, "HC +38TR", "38TR+1 (TẾT)", "38TR+50USD", "38TR+1RMB", "SUA BILL", "38TR+", "+1", "0TR+1",
                     "1.500.000", "38,0000001TR", "38TR5", "38TR-1"):
            with self.subTest(text=text):
                self.assertIsNone(booking_price_vnd(text))

    def test_queue_keeps_price_text_beside_rows_so_task_fingerprints_stay(self):
        rows = [{"source_row": 2, "container": "MAUU0000001", "event_date": "2026-11-02", "status": "READY", "customer_name": "Khách A",
                 "booking_price": " 38TR+1 "},
                {"source_row": 3, "container": "MAUU0000002", "event_date": "2026-11-02", "status": "INVALID", "customer_name": "Khách A",
                 "booking_price": "40TR"},
                {"source_row": 4, "container": "MAUU0000003", "event_date": "2026-11-02", "status": "READY", "customer_name": "Khách A",
                 "booking_price": ""}]
        queue = build_queue({"sha256": "a" * 64, "row_count": 3, "rows": rows}, [{"id": 7, "name": "KHÁCH A", "status": "active"}], BASELINE)
        self.assertEqual(queue["booking_prices"], {2: "38TR+1"})
        self.assertTrue(all("booking_price" not in item for item in queue["items"]))

    @staticmethod
    def queue(*rows):
        items, texts = [], {}
        for n, (container, day, text, extra) in enumerate(rows, start=2):
            items.append({"source_row": n, "customer_id": 7, "container": container, "event_date": day, "status": "READY", **extra})
            if text:
                texts[n] = text
        return {"items": items, "booking_prices": texts}

    @staticmethod
    def trip(trip_id, container, day, **extra):
        return {"id": trip_id, "container": container, "event_date": day, "status": "confirmed", "unit_price_vnd": None, **extra}

    def project(self, rows, trips):
        return project_booking_prices(self.queue(*rows), {"customer_id": 7, "trips": trips})

    def test_one_source_row_for_one_trip_within_three_days(self):
        result = self.project([("MAUU0000001", "2026-11-02", "38TR+1", {}), ("MAUU0000002", "2026-11-02", "40TR", {})],
                              [self.trip(1, "mauu 0000001", "2026-11-05"), self.trip(2, "MAUU0000002", "2026-11-06")])
        self.assertEqual(result, {"1": {"text": "38TR+1", "unit_price_vnd": "38000000", "other_fee_vnd": "1000000"}})
        self.assertEqual(self.project([("MAUU0000002", "2026-11-02", "40TR", {})], [self.trip(2, "MAUU0000002", "2026-11-04")]),
                         {"2": {"text": "40TR", "unit_price_vnd": "40000000", "other_fee_vnd": None}})

    def test_two_rows_or_two_trips_on_one_row_give_no_number(self):
        two_rows = [("MAUU0000001", "2026-11-02", "38TR+1", {}), ("MAUU0000001", "2026-11-04", "", {})]
        self.assertEqual(self.project(two_rows, [self.trip(1, "MAUU0000001", "2026-11-03")]), {})
        one_row = [("MAUU0000001", "2026-11-02", "38TR+1", {})]
        for other in (self.trip(9, "MAUU0000001", "2026-11-01", unit_price_vnd="39000000"),
                      self.trip(9, "MAUU0000001", "2026-11-01", status="pending_review")):
            with self.subTest(other=other["status"]):
                self.assertEqual(self.project(one_row, [self.trip(1, "MAUU0000001", "2026-11-03"), other]), {})
        # Chuyến đã xóa hay đã loại không giành dòng nguồn.
        for gone in ({"deleted": True}, {"status": "rejected"}):
            with self.subTest(gone=gone):
                result = self.project(one_row, [self.trip(1, "MAUU0000001", "2026-11-03"), self.trip(9, "MAUU0000001", "2026-11-01", **gone)])
                self.assertEqual(list(result), ["1"])

    def test_only_ready_rows_of_this_book_count(self):
        trips = [self.trip(1, "MAUU0000001", "2026-11-03")]
        for extra in ({"customer_id": 8}, {"customer_id": None}, {"status": "DUPLICATE"}):
            with self.subTest(extra=extra):
                self.assertEqual(self.project([("MAUU0000001", "2026-11-02", "38TR", extra)], trips), {})
        self.assertEqual(self.project([("MAUU0000001", "2026-10-30", "38TR", {})], trips), {}, "lệch 4 ngày là chuyến khác")

    def test_trip_that_has_a_price_or_is_not_confirmed_gets_nothing(self):
        rows = [("MAUU0000001", "2026-11-02", "38TR", {})]
        for extra in ({"unit_price_vnd": "38000000"}, {"unit_price_vnd": "0"}, {"status": "pending_review"}, {"deleted": True},
                      {"event_date": None}):
            with self.subTest(extra=extra):
                self.assertEqual(self.project(rows, [self.trip(1, "MAUU0000001", "2026-11-02", **extra)]), {})

    def test_unreadable_or_implausible_text_is_shown_as_text_only(self):
        trips = [self.trip(1, "MAUU0000001", "2026-11-02")]
        for text in ("38TR+1 (TẾT)", "HC +38TR", "0,5TR", "38000000", "38TR+5000"):
            with self.subTest(text=text):
                self.assertEqual(self.project([("MAUU0000001", "2026-11-02", text, {})], trips),
                                 {"1": {"text": text, "unit_price_vnd": None, "other_fee_vnd": None}})
        self.assertEqual(self.project([("MAUU0000001", "2026-11-02", "", {})], trips), {})
        self.assertEqual(project_booking_prices({"items": []}, {"customer_id": 7, "trips": trips}), {})


BOOKING_SNAPSHOT = {"sha256": "e" * 64, "row_count": 2, "rows": [
    {"source_row": 2, "container": "MAUU0000001", "event_date": "2026-11-02", "status": "READY", "customer_name": "Khách mẫu",
     "carrier": "WH", "origin": "A", "destination": "B", "booking_price": "38TR+1"},
    {"source_row": 3, "container": "MAUU0000002", "event_date": "2026-11-02", "status": "READY", "customer_name": "Khách khác",
     "carrier": "WH", "origin": "A", "destination": "B", "booking_price": "40TR"}]}


class SheetProjectionBookingTests(unittest.TestCase):
    """sheet_projection trả `booking_prices` của chuyến trong sổ; GET /api/v7/sheet-queue không mang chữ giá của mọi dòng."""

    def load(self, loader, path):
        from v7_book_match import load_price_snapshot
        if loader is load_price_snapshot:
            raise ValueError("Sheet price snapshot unavailable")
        return BOOKING_SNAPSHOT if loader is sheet_queue.load_snapshot else PROJECTION_BASELINE

    def test_projection_carries_booking_prices_of_this_book_only(self):
        import v7_api_sheet

        class Runner:
            def run(self, function, payload, actor):
                return {"customers": PROJECTION_CUSTOMERS} if function == "list_customers" else {"items": []}

        ledger = {"customer_id": 7, "legacy_rows": [], "events": [], "trips": [
            {"id": 1, "container": "MAUU0000001", "event_date": "2026-11-03", "status": "confirmed", "unit_price_vnd": None},
            {"id": 2, "container": "MAUU0000002", "event_date": "2026-11-02", "status": "confirmed", "unit_price_vnd": None}]}
        with patch.object(v7_api_sheet, "cached_load", self.load), patch.object(v7_api_sheet, "customer_name_mapping", return_value={}), \
                patch.object(v7_api_sheet, "other_book_checks", return_value=(set(), [])):
            result = v7_api_sheet.sheet_projection(Runner(), ledger, "test")
        self.assertEqual(result["booking_prices"], {"1": {"text": "38TR+1", "unit_price_vnd": "38000000", "other_fee_vnd": "1000000"}})

    def test_sheet_queue_api_does_not_send_price_texts(self):
        import v7_api_sheet
        with patch.object(v7_api_sheet, "cached_load", self.load), patch.object(v7_api_sheet, "customer_name_mapping", return_value={}):
            body = v7_api_sheet.sheet_queue({"customers": PROJECTION_CUSTOMERS}, "")
        self.assertEqual(body["row_count"], 2)
        self.assertNotIn("booking_prices", body)


CONSIGNEE_SNAPSHOT = {"sha256": "c" * 64, "row_count": 4, "rows": [
    {"source_row": 2, "container": "MAUU0000001", "event_date": "2026-11-02", "status": "READY", "customer_name": "Khách mẫu",
     "carrier": "WH", "origin": "A", "destination": "B", "consignee": " Nhận A Co ", "vessel": "TAU THU 001N", "etd": "2026-11-05", "eta": ""},
    {"source_row": 3, "container": "MAUU0000002", "event_date": "2026-11-02", "status": "READY", "customer_name": "Khách mẫu",
     "carrier": "WH", "origin": "A", "destination": "B", "consignee": ""},
    {"source_row": 4, "container": "MAUU0000003", "event_date": "2026-11-02", "status": "INVALID", "customer_name": "Khách mẫu",
     "consignee": "Nhận lỗi", "vessel": "TAU LOI 009N"},
    {"source_row": 5, "container": "MAUU0000004", "event_date": "2026-11-02", "status": "READY", "customer_name": "Khách khác",
     "carrier": "WH", "origin": "A", "destination": "B", "consignee": "Nhận B"}]}
CONSIGNEE_LEDGER = {"customer_id": 7, "legacy_rows": [], "events": [], "trips": [
    {"id": 1, "container": "MAUU0000001", "event_date": "2026-11-04", "status": "confirmed", "unit_price_vnd": "1"},
    {"id": 2, "container": "MAUU0000002", "event_date": "2026-11-02", "status": "pending_review"},
    {"id": 3, "container": "MAUU0000004", "event_date": "2026-11-02", "status": "confirmed"}]}


class ConsigneeTests(unittest.TestCase):
    """CONSIGNEE-01: chữ CONSIGNEE của booking theo chuyến web ghép chắc, chỉ cho sổ được chọn; mọi sổ khác không có cột."""

    def test_queue_keeps_consignee_beside_rows_only_for_ready_rows(self):
        queue = build_queue(CONSIGNEE_SNAPSHOT, PROJECTION_CUSTOMERS, BASELINE)
        self.assertEqual(queue["consignees"], {2: "Nhận A Co", 5: "Nhận B"})
        self.assertEqual(queue["vessels"], {2: {"vessel": "TAU THU 001N", "etd": "2026-11-05", "eta": ""}})
        self.assertTrue(all(not {"consignee", "vessel", "etd", "eta"} & set(item) for item in queue["items"]))

    def test_trip_gets_text_of_its_only_booking_row_in_this_book(self):
        from v7_consignee import project_rows
        queue = build_queue(CONSIGNEE_SNAPSHOT, PROJECTION_CUSTOMERS, BASELINE)
        # Chuyến 3 cùng container với dòng của sổ khác: không lấy chữ của khách khác.
        self.assertEqual(project_rows(queue, CONSIGNEE_LEDGER, "consignees"), {"1": "Nhận A Co"})
        two_trips = {**CONSIGNEE_LEDGER, "trips": [*CONSIGNEE_LEDGER["trips"], {"id": 9, "container": "MAUU0000001", "event_date": "2026-11-01",
                                                                       "status": "confirmed"}]}
        self.assertEqual(project_rows(queue, two_trips, "consignees"), {}, "một dòng ghép hai chuyến: không biết của chuyến nào")
        gone = {**CONSIGNEE_LEDGER, "trips": [{**CONSIGNEE_LEDGER["trips"][0], "deleted": True}]}
        self.assertEqual(project_rows(queue, gone, "consignees"), {})

    def run_projection(self, customer_id, load=None, part="consignee_projection"):
        import v7_api_sheet

        class Runner:
            def run(self, function, payload, actor):
                return {"customers": PROJECTION_CUSTOMERS} if function == "list_customers" else {"items": []}

        def loader(read, path):
            return CONSIGNEE_SNAPSHOT if read is sheet_queue.load_snapshot else PROJECTION_BASELINE

        books = patch.multiple("v7_consignee", CONSIGNEE_BOOKS=frozenset({7}), VESSEL_BOOKS=frozenset({7}))
        with books, patch.object(v7_api_sheet, "cached_load", load or loader), patch.object(v7_api_sheet, "customer_name_mapping", return_value={}):
            return getattr(v7_api_sheet, part)(Runner(), {**CONSIGNEE_LEDGER, "customer_id": customer_id}, "test")

    def test_projection_only_for_chosen_books_and_keeps_the_column_when_snapshot_is_missing(self):
        self.assertEqual(self.run_projection(7), {"trips": {"1": "Nhận A Co"}})
        self.assertIsNone(self.run_projection(8))

        def broken(read, path):
            raise ValueError("Sheet snapshot unavailable")

        self.assertEqual(self.run_projection(7, broken), {"unavailable": True, "trips": {}})
        # DEBIT-NOTE-08: tên tàu, ETD, ETA đi cùng đường, danh sách sổ riêng.
        self.assertEqual(self.run_projection(7, part="vessel_projection"), {"trips": {"1": {"vessel": "TAU THU 001N", "etd": "2026-11-05", "eta": ""}}})
        self.assertIsNone(self.run_projection(8, part="vessel_projection"))
        self.assertEqual(self.run_projection(7, broken, "vessel_projection"), {"unavailable": True, "trips": {}})

    def test_sheet_queue_api_does_not_send_consignee_texts(self):
        import v7_api_sheet
        with patch.object(v7_api_sheet, "cached_load", lambda read, path: CONSIGNEE_SNAPSHOT if read is sheet_queue.load_snapshot
                          else PROJECTION_BASELINE), patch.object(v7_api_sheet, "customer_name_mapping", return_value={}):
            body = v7_api_sheet.sheet_queue({"customers": PROJECTION_CUSTOMERS}, "")
        self.assertFalse({"consignees", "vessels"} & set(body))



class MachineFieldTests(unittest.TestCase):
    """THEO-BOOKING-01: ô ngày, booking nào máy tự lấy theo Sheet, ô nào vẫn để người."""

    PERSON, MACHINE = "nguoi@example.test", "may-theo-sheet"

    def tearDown(self):
        sheet_queue.MACHINE_REFUSED.clear()

    def project(self, sheet=None, web=None, events=(), rows=None, machine=True, **ledger):
        row = {"source_row": 8, "customer_id": 7, "container": "THEO1", "event_date": "2026-11-12", "booking": "BK-MOI",
               "carrier": "COSCO", "review_status": "NEEDS_PRICE"} | (sheet or {})
        trip = {"id": 9, "container": "THEO1", "event_date": "2026-11-12", "booking": "BK-MOI", "carrier": "COSCO",
                "note": sheet_queue.SYNC_NOTE, "source_ref": f"sheet:{'a' * 64}:8"} | (web or {})
        book = {"customer_id": 7, "trips": [trip], "legacy_rows": [], "events": list(events)} | ledger
        items = project_customer({"snapshot_sha256": "a" * 64, "items": rows or [row]}, book, machine=machine)["items"]
        return [(item["sync_state"], item["changed_fields"], item["machine_fields"]) for item in items]

    def one(self, *args, **kwargs):
        return self.project(*args, **kwargs)[0][1:]

    def test_booking_and_date_of_a_synced_trip_are_the_machines(self):
        self.assertEqual(self.project(web={"event_date": "2026-11-10", "booking": "BK-CU"}),
                         [("CONFLICT", ["event_date", "booking"], ["event_date", "booking"])])
        self.assertEqual(self.one(web={"booking": "BK-CU", "carrier": "WH"}), (["carrier", "booking"], ["booking"]))
        # Người bấm Duyệt trên dòng Sheet: ghi chú khác, vẫn có dòng nguồn.
        self.assertEqual(self.one(web={"booking": "BK-CU", "note": "ghi chú"}), (["booking"], ["booking"]))
        # Sổ chưa có số booking mà Sheet nay có: máy điền.
        self.assertEqual(self.one(web={"booking": None}), (["booking"], ["booking"]))
        # Giá đã có vẫn lấy ngày trong tháng.
        self.assertEqual(self.one(web={"event_date": "2026-11-10", "unit_price_vnd": "100"}), (["event_date"], ["event_date"]))

    def test_a_priced_trip_moved_far_under_another_booking_is_not_followed(self):
        """MAY-XOA-CHUYEN-01 (bổ sung, 4): dời hơn 3 ngày mà số booking đổi hay trống thì không chắc cùng chuyến: dòng mới vào sổ, chuyến cũ chờ người."""
        web = {"event_date": "2026-11-02", "booking": "BK-CU", "source_ref": None, "unit_price_vnd": "100", "status": "confirmed"}
        for booking in ("BK-MOI", ""):
            with self.subTest(booking):
                self.assertEqual(self.project({"booking": booking, "status": "READY"}, web), [("NEW", [], [])])
        # Cùng số booking thì vẫn là chuyến đó.
        self.assertEqual(self.one({"booking": "BK-CU", "status": "READY"}, web), (["event_date"], ["event_date"]))

    def test_machine_off_is_exactly_the_old_behaviour(self):
        self.assertEqual(self.one(web={"event_date": "2026-11-10", "booking": "BK-CU"}, machine=False), (["event_date", "booking"], []))
        self.assertEqual(self.project(web={"booking": None}, machine=False), [])

    def test_hand_typed_trip_blank_cell_and_old_months_stay_with_a_person(self):
        typed = {"note": "gõ tay", "source_ref": None, "event_date": "2026-11-10", "booking": "BK-CU"}
        self.assertEqual(self.one(web=typed), (["event_date", "booking"], []))
        self.assertEqual(self.one(sheet={"booking": None}, web={"booking": "BK-CU"}), (["booking"], []))
        self.assertEqual(self.project(web={"booking": None, "note": "gõ tay", "source_ref": None}), [])
        self.assertEqual(self.one(sheet={"event_date": "2026-09-12"}, web={"event_date": "2026-09-10"}), (["event_date"], []))
        self.assertEqual(self.one(sheet={"event_date": "2026-09-30"}, web={"event_date": "2026-10-01"}), (["event_date"], []))

    def test_another_month_is_followed_with_or_without_money(self):
        """Bản 26/12/2026: chuyến đã có tiền sang tháng khác cũng theo Sheet."""
        sheet, web = {"event_date": "2026-12-01"}, {"event_date": "2026-11-30"}
        for money in ({}, {"unit_price_vnd": "100"}, {"other_fee_vnd": "100"}, {"unit_price_vnd": "0", "fee_lines": [{"id": 1}]}):
            with self.subTest(money):
                self.assertEqual(self.one(sheet, web | money), (["event_date"], ["event_date"]))
        self.assertEqual(self.one(sheet, web | {"unit_price_vnd": "100"}, adjustments=[{"trip_id": 9}]), (["event_date"], ["event_date"]))

    def test_a_date_a_person_typed_follows_the_sheet_but_an_explicit_keep_holds(self):
        """Bản 26/12/2026: ngày người gõ trên web cũng theo Sheet. "Giữ web" là chọn giữa đúng hai ngày đó, nên còn giữ tới khi Sheet đổi lần nữa."""
        def edit(actor, field="event_date"):
            return {"kind": "trip_edit", "actor": actor, "after": {"trip": {"id": 9, "field": field}}}

        def choice(actor, decision, web="2026-11-10", sheet="2026-11-12", trip_id=9, kind="trip"):
            return {"kind": "sheet_conflict_resolved", "actor": actor,
                    "after": {"field": "event_date", "decision": decision, "target": {"kind": kind, "id": trip_id}, "target_value": web, "sheet_value": sheet}}
        web = {"event_date": "2026-11-10"}
        for events in ([edit(self.PERSON)], [edit(self.MACHINE)], [edit(self.PERSON), choice(self.MACHINE, "use_sheet", "2026-11-12")],
                       [choice(self.PERSON, "keep_web", sheet="2026-11-11")],   # Sheet đã đổi sau lần Giữ web
                       [choice(self.PERSON, "keep_web", trip_id=10)], [choice(self.PERSON, "keep_web", kind="legacy")]):
            with self.subTest(events=events):
                self.assertEqual(self.one(web=web, events=events), (["event_date"], ["event_date"]))
        self.assertEqual(self.project(web=web, events=[choice(self.PERSON, "keep_web")]), [])
        # Nhiều lần quyết (get_ledger trả mới nhất trước): lần mới nhất tính. Máy hay người từng quyết trước đó không làm mất lần Giữ web sau cùng,
        # kể cả chuyến có tiền sang tháng khác; lần Giữ web cũ thì không giữ hộ khi sau đó người đã quyết với một ngày Sheet khác.
        kept = choice(self.PERSON, "keep_web")
        for older in (choice(self.MACHINE, "use_sheet", "2026-11-10", "2026-11-10"), choice(self.PERSON, "keep_web", sheet="2026-11-11")):
            with self.subTest(older=older):
                self.assertEqual(self.project(web=web, events=[kept, older]), [])
                self.assertEqual(self.one(web=web, events=[older, kept]), (["event_date"], ["event_date"]))
        paid = {"event_date": "2026-11-30", "unit_price_vnd": "100"}
        events = [choice(self.PERSON, "keep_web", "2026-11-30", "2026-12-01"), choice(self.MACHINE, "use_sheet", "2026-11-30", "2026-11-30")]
        self.assertEqual(self.project({"event_date": "2026-12-01"}, paid, events), [])

    def test_old_dismissal_no_longer_hides_a_new_booking(self):
        seen = {"kind": "sheet_conflict_resolved", "actor": self.PERSON,
                "after": {"source_row": 8, "field": "booking", "decision": "keep_web", "target": {"kind": "trip", "id": 9},
                          "target_value": "BK-CU", "sheet_value": "BK-MOI"}}
        web = {"booking": "BK-CU"}
        self.assertEqual(self.one(web=web, events=[seen]), (["booking"], ["booking"]))
        self.assertEqual(self.project(web=web | {"note": "gõ tay", "source_ref": None}, events=[seen]), [])
        blank = {**seen, "after": {**seen["after"], "sheet_value": ""}}
        self.assertEqual(self.project(sheet={"booking": None}, web=web, events=[blank]), [])   # Sheet xóa trống: đã xem là hết

    def test_refused_value_goes_to_a_person_until_the_sheet_changes_again(self):
        web = {"event_date": "2026-11-10", "booking": "BK-CU"}
        sheet_queue.MACHINE_REFUSED.add((9, "booking", "BK-MOI"))
        self.assertEqual(self.one(web=web), (["event_date", "booking"], ["event_date"]))
        self.assertEqual(self.one({"booking": "BK-KHAC"}, web), (["event_date", "booking"], ["event_date", "booking"]))

    def test_a_row_that_may_be_another_trip_stays_with_a_person(self):
        """Trùng số dòng Sheet thôi chưa chắc là chuyến này: dòng xê dịch thì cùng số dòng là container khác."""
        self.assertEqual(self.one(web={"container": "KHAC1", "booking": "BK-CU", "event_date": "2026-11-10"}), (["event_date", "booking"], []))
        self.assertEqual(self.one(web={"booking": "BK-CU", "event_date": "2026-11-08"}), (["event_date", "booking"], []))
        self.assertEqual(self.one(web={"booking": "BK-CU", "event_date": None}), (["event_date", "booking"], []))
        self.assertEqual(self.one(web={"event_date": "2026-11-01"}), (["event_date"], ["event_date"]))   # xa ngày mà cùng booking

    def test_two_sheet_rows_on_one_trip_stay_with_a_person(self):
        row = {"customer_id": 7, "container": "THEO1", "carrier": "COSCO", "review_status": "NEEDS_PRICE"}
        rows = [row | {"source_row": 21, "event_date": "2026-11-11", "booking": "BK-A"},
                row | {"source_row": 22, "event_date": "2026-11-12", "booking": "BK-B"}]
        found = self.project(web={"event_date": "2026-11-10", "booking": "BK-CU", "source_ref": None}, rows=rows)
        self.assertFalse([machine for _, _, machine in found if machine])


if __name__ == "__main__":
    unittest.main()
