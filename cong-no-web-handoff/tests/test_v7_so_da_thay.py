"""SK-001 chặng 5: lớp API nhận "số đã thấy" (`saw`) và chuyển nguyên cho SQL (specs/so-khach-loi-nhap.md mục 2, 4)."""

import inspect
import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_api_tables as tables  # noqa: E402
import v7_api_validate as checks  # noqa: E402

COMMON = {"customer_id": 1, "expected_version": 4, "idempotency_key": "saw-request"}
PRICE = "/api/v7/trips/price"
INFO = "/api/v7/trips/info"
DOMESTIC = "/api/v7/trips/domestic"
LEGACY = "/api/v7/legacy/edit"
ADD = "/api/v7/trips/fees/add"
SET = "/api/v7/trips/fees/set"
REPLACE = "/api/v7/trips/fees/replace"
VOID = "/api/v7/trips/fees/void"

# Thân lệnh đúng của từng đường, chưa có saw: đúng như màn đang gửi hôm nay.
TODAY = {
    PRICE: {"trip_id": 7, "unit_price_vnd": "1000", "other_fee_vnd": None},
    INFO: {"trip_id": 7, "field": "event_date", "value": "2026-01-02"},
    DOMESTIC: {"trip_id": 7, "domestic_vnd": "400"},
    LEGACY: {"legacy_row_id": 9, "field": "unit_price_vnd", "value": "1000"},
    ADD: {"targets": [{"trip_id": 7}], "fee_type_id": 3, "amount_vnd": "500"},
    SET: {"target": {"trip_id": 7}, "fee_type_id": 3, "amount_vnd": "500"},
    REPLACE: {"fee_line_id": 11, "fee_type_id": 3, "amount_vnd": "500"},
    VOID: {"fee_line_id": 11},
}
OLD_ROW = [{"legacy_row_id": 9}]
LEGACY_DATE = {"field": "event_date", "value": "2026-01-02"}
LEGACY_DOMESTIC = {"field": "domestic_vnd", "value": "400"}


def seen(state="value", month="2026-01", **extra):
    """saw đúng hình: tháng nợ của dòng lúc gõ, trạng thái ô, và số hay ngày đang hiện."""
    return {"month": month, "state": state, **extra}


def body(path, saw=None, **changes):
    result = {**COMMON, **TODAY[path], **changes}
    if saw is not None:
        result["saw"] = saw
        if path == PRICE and "other_fee_vnd" not in changes:
            del result["other_fee_vnd"]
    return result


def validate(path, payload):
    return checks.validate(path, json.dumps(payload).encode("utf-8"))


# (đường, saw đúng, thay đổi trên thân lệnh).
GOOD = [
    (PRICE, seen("null"), {}),
    (PRICE, seen(vnd="0"), {}),
    (PRICE, seen(month="2026-12", vnd="7"), {}),
    (INFO, seen("null"), {}),
    (INFO, seen(text="2026-01-01"), {}),
    (DOMESTIC, seen("null"), {}),
    (DOMESTIC, seen(vnd="300"), {}),
    (DOMESTIC, seen(vnd="300"), {"domestic_vnd": None}),
    (LEGACY, seen(vnd="900", counted="1800"), {}),
    (LEGACY, seen("null", counted="-5"), {}),
    (LEGACY, seen(text="2026-01-01"), LEGACY_DATE),
    (LEGACY, seen("null"), LEGACY_DATE),
    (LEGACY, seen("null"), LEGACY_DOMESTIC),
    (LEGACY, seen(vnd="300"), LEGACY_DOMESTIC),
    (ADD, seen("missing"), {}),
    (ADD, seen(vnd="-300"), {}),
    (ADD, seen("missing", counted="1800"), {"targets": OLD_ROW}),
    (SET, seen("missing"), {}),
    (SET, seen(vnd="-300"), {}),
    (SET, seen(vnd="0"), {}),
    (SET, seen("missing", counted="1800"), {"target": OLD_ROW[0]}),
    (REPLACE, seen(vnd="300"), {}),
    (REPLACE, seen(vnd="300", counted="1800"), {}),
    (VOID, seen(vnd="300"), {}),
    (VOID, seen(vnd="-300", counted="1800"), {}),
]

# Mỗi saw dưới đây sai đúng một chỗ (tháng đúng), trừ nhóm sai tháng ở bài riêng.
WRONG = [
    (PRICE, {}, [seen("missing"), seen(), seen(vnd=1000), seen(vnd=""), seen(vnd="-1"), seen(vnd="01"), seen(vnd=None),
                 seen("null", vnd="0"), seen(text="2026-01-01"), seen("null", counted="0"), seen(vnd="1", extra=1)]),
    (INFO, {}, [seen("missing"), seen(vnd="1"), seen(text="01/01/2026"), seen(text="2026-02-30"), seen(text=None),
                seen("null", counted="0")]),
    (DOMESTIC, {}, [seen("missing"), seen(), seen(vnd="-1"), seen(text="2026-01-01"), seen("null", counted="0")]),
    (LEGACY, {}, [seen("missing", counted="0"), seen(vnd="900"), seen(vnd="900", counted=1800), seen("null")]),
    # Ngày và nội địa của dòng sổ gốc không làm Thành tiền đổi nên không được gửi counted.
    (LEGACY, LEGACY_DATE, [seen(text="2026-01-01", counted="0"), seen("null", counted="0")]),
    (LEGACY, LEGACY_DOMESTIC, [seen("null", counted="0"), seen(vnd="300", counted="0"), seen("missing")]),
    (ADD, {}, [seen("null"), seen(), seen("missing", vnd="0"), seen("missing", counted="0")]),
    (ADD, {"targets": OLD_ROW}, [seen("missing")]),
    (SET, {}, [seen("null"), seen(), seen(vnd="-0"), seen(vnd=5), seen("missing", vnd="0"), seen("missing", counted="0")]),
    (SET, {"target": OLD_ROW[0]}, [seen("missing")]),
    (REPLACE, {}, [seen("null"), seen(vnd="x"), seen(vnd="1", counted=None)]),
    (VOID, {}, [seen("null"), seen(text="2026-01-01")]),
]


class SeenValueApiTest(unittest.TestCase):
    def accepted(self, path, payload):
        _, result = validate(path, payload)
        self.assertEqual(result, payload)

    def refused(self, path, payload, code="INVALID_COMMAND"):
        with self.assertRaises(checks.ApiError) as raised:
            validate(path, payload)
        self.assertEqual(raised.exception.code, code, payload)
        self.assertEqual(raised.exception.status, 422)

    def test_without_saw_the_body_is_passed_on_unchanged(self):
        for path in TODAY:
            with self.subTest(path=path):
                _, result = validate(path, body(path))
                self.assertEqual(result, body(path))
                self.assertNotIn("saw", result)

    def test_each_cell_accepts_its_own_shapes(self):
        for path, saw, changes in GOOD:
            with self.subTest(path=path, saw=saw, changes=changes):
                self.accepted(path, body(path, saw, **changes))

    def test_a_shape_of_another_cell_or_a_wrong_type_is_an_invalid_command(self):
        # Ô nào nhận trạng thái nấy: đơn giá không có "missing", phụ phí không có "null"; blank khác 0.
        for path, changes, shapes in WRONG:
            for saw in shapes:
                with self.subTest(path=path, saw=saw, changes=changes):
                    self.refused(path, body(path, saw, **changes))
        for path in TODAY:
            for saw in ({}, [], "value", 0, True, seen(["null"])):
                with self.subTest(path=path, saw=saw):
                    self.refused(path, body(path, saw))
            with self.subTest(path=path, saw="json null"):
                self.refused(path, {**body(path), "saw": None})

    def test_every_saw_names_the_month_of_the_row(self):
        wrong = ["2026-1", "2026-13", "2026-00", "26-01", "2026-01-01", "01/2026", " 2026-01", "2026-01\n", "", 202601, None, ["2026-01"]]
        done = set()
        for path, saw, changes in GOOD:
            if (cell := (path, changes.get("field"))) in done:
                continue
            done.add(cell)
            without = {key: value for key, value in saw.items() if key != "month"}
            for bad in [without, *({**saw, "month": month} for month in wrong)]:
                with self.subTest(path=path, saw=bad):
                    self.refused(path, body(path, bad, **changes))
        self.assertEqual({path for path, _ in done}, set(TODAY))

    def test_price_with_saw_refuses_a_fee_from_the_screen(self):
        for fee in ("500", None):
            with self.subTest(fee=fee):
                self.refused(PRICE, body(PRICE, seen("null"), other_fee_vnd=fee))
        # Không có saw thì vẫn bắt buộc gửi phụ phí như hôm nay.
        today = body(PRICE)
        del today["other_fee_vnd"]
        self.refused(PRICE, today, "INVALID_VND")

    def test_saw_is_only_for_the_date_price_and_domestic_cells(self):
        self.refused(INFO, body(INFO, seen("null"), field="container", value="FAKE-1"))
        self.refused(LEGACY, body(LEGACY, seen("null", counted="0"), field="container", value="FAKE-1"))
        self.refused(LEGACY, body(LEGACY, seen("null", counted="0"), field="other_fee_vnd", value="1"))

    def test_adding_to_many_rows_takes_no_saw(self):
        many = [{"trip_id": 7}, {"trip_id": 8}]
        self.accepted(ADD, body(ADD, targets=many))
        self.refused(ADD, body(ADD, seen("missing"), targets=many))
        self.refused(ADD, body(ADD, seen("missing", counted="1"), targets=[*many, *OLD_ROW]))

    def test_other_commands_do_not_take_saw(self):
        others = {
            "/api/v7/trips/fees/void-many": {"fee_line_ids": [11]},
            "/api/v7/trips/delete": {"trip_id": 7},
        }
        for path, payload in others.items():
            with self.subTest(path=path):
                self.refused(path, {**COMMON, **payload, "saw": seen("missing")}, "INVALID_REQUEST")

    def test_saw_is_the_last_jsonb_argument_of_each_command(self):
        for name in ("edit_trip_price", "edit_trip_info", "edit_legacy_trip", "set_trip_fee_type", "replace_trip_fee", "void_trip_fee",
                     "add_trip_fees", "set_trip_domestic"):
            with self.subTest(name=name):
                self.assertEqual(tables.ARGUMENTS[name][-1], "saw")
                self.assertIn(", (j->'saw')::jsonb) FROM b;", tables.SQL[name])
        # Đường dán phí PS gọi add_trip_fees không kèm saw: trường vắng ra NULL nên lệnh chạy như trước.
        self.assertIn(tables.SQL["add_trip_fees"].removesuffix(";"), tables.SQL["ps_cell_add_trip_fees"])
        for name in ("void_trip_fees", "delete_legacy_trip"):
            with self.subTest(name=name):
                self.assertNotIn("saw", tables.SQL[name])

    def test_cell_changed_and_row_moved_are_conflicts_with_a_short_message(self):
        for code in ("CELL_CHANGED", "ROW_MOVED"):
            status, message = tables.ERRORS[code]
            with self.subTest(code=code):
                self.assertEqual(status, 409)
                self.assertTrue(0 < len(message) <= 100)
        self.assertEqual(tables.ERRORS["ROW_MOVED"][1], "Chuyến vừa chuyển sang tháng khác. Xem lại rồi chọn đúng ô.")


MIGRATIONS = ROOT / "tools/migrations"
CANONICAL = (ROOT / "tools/v7_backend_functions.sql", ROOT.parent / "specs/v7-backend/schema-draft.sql")
# Hàm so-da-thay định nghĩa lại → file cuối cùng định nghĩa nó trước đó (bản rollback phải trả về).
PREVIOUS = {
    "_begin_command": "2026-11-23-v7-audit-sql.sql",
    "edit_trip_info": "2026-11-23-v7-audit-sql.sql",
    "_change_legacy": "2026-12-18-v7-cuoc-tau-tra-ho.sql",
    "edit_legacy_trip": "2026-10-22-v7-nhap-sheet.sql",
    "edit_trip_price": "2026-10-28-v7-phu-phi-core-a.sql",
    "_change_trip_fees": "2026-12-23-v7-giu-ghi-chu-phi.sql",
    "set_trip_fee_type": "2026-10-29-v7-phu-phi-b.sql",
    "replace_trip_fee": "2026-10-29-v7-phu-phi-b.sql",
    "void_trip_fee": "2026-10-29-v7-phu-phi-b.sql",
    "add_trip_fees": "2026-10-29-v7-phu-phi-b.sql",
    "set_trip_domestic": "2026-12-16-v7-cot-cuoc-tau.sql",
}
HELPERS = {"_saw_check": "jsonb,text,text,bigint,bigint", "_saw_month": "jsonb,date"}
# Tám lệnh web gọi trước, hai hàm trong sau.
OLD_SIGNATURES = (
    "edit_trip_price(bigint,bigint,text,bigint,bigint,bigint)",
    "edit_trip_info(bigint,bigint,text,bigint,text,text)",
    "edit_legacy_trip(bigint,bigint,text,bigint,text,text)",
    "set_trip_fee_type(bigint,bigint,text,jsonb,bigint,bigint)",
    "replace_trip_fee(bigint,bigint,text,bigint,bigint,bigint,text)",
    "void_trip_fee(bigint,bigint,text,bigint)",
    "add_trip_fees(bigint,bigint,text,jsonb,bigint,bigint,text)",
    "set_trip_domestic(bigint,bigint,text,bigint,bigint)",
    "_change_trip_fees(bigint,bigint,text,text,jsonb,bigint,bigint,text,bigint)",
    "_change_legacy(bigint,bigint,text,bigint,text,text,boolean,bigint)",
)
PUBLIC_COUNT = 8
BLOCK = re.compile(r"(?ms)^CREATE (?:OR REPLACE )?FUNCTION sokhach\.(\w+)(\(.*?\$\$;)")


def bodies(path):
    """(tên, từ dấu ngoặc tham số tới `$$;`) của mọi hàm trong một file; hai _change_legacy thì giữ bản có p_fee_event."""
    found = {}
    for name, rest in BLOCK.findall(path.read_text(encoding="utf-8").replace("\r\n", "\n")):
        if name != "_change_legacy" or "p_fee_event bigint" in rest.split(" RETURNS")[0]:
            found[name] = rest
    return found


class SeenValueSqlTest(unittest.TestCase):
    """Không có PostgreSQL ở đây: chỉ chứng minh các bản chép SQL khớp nhau; hành vi kiểm ở tools/test_pg_v7_backend_so_da_thay*.py."""

    up = MIGRATIONS / "2027-01-01-v7-so-da-thay.sql"
    down = MIGRATIONS / "2027-01-01-v7-so-da-thay.rollback.sql"

    def test_migration_has_the_canonical_text(self):
        migration = bodies(self.up)
        self.assertEqual(set(migration), set(PREVIOUS) | set(HELPERS))
        functions, schema = (bodies(path) for path in CANONICAL)
        for name, text in migration.items():
            with self.subTest(name=name):
                self.assertEqual(text, functions[name])
                if name in schema:
                    self.assertEqual(text, schema[name])

    def test_rollback_restores_the_previous_text(self):
        rollback = bodies(self.down)
        self.assertEqual(set(rollback), set(PREVIOUS))
        for name, source in PREVIOUS.items():
            with self.subTest(name=name):
                self.assertEqual(rollback[name], bodies(MIGRATIONS / source)[name])

    def test_every_old_signature_is_dropped_and_restored(self):
        up, down = (path.read_text(encoding="utf-8") for path in (self.up, self.down))
        for old in OLD_SIGNATURES:
            new = old[:-1] + ",jsonb)"
            with self.subTest(old=old):
                self.assertIn(f"DROP FUNCTION IF EXISTS sokhach.{old};", up)
                self.assertIn(f"DROP FUNCTION IF EXISTS sokhach.{new};", down)
                self.assertIn(f"sokhach.{new}", up.split("REVOKE ALL ON FUNCTION")[1])
                self.assertIn(f"sokhach.{old}", down.split("REVOKE ALL ON FUNCTION")[1])
        for name, arguments in HELPERS.items():
            with self.subTest(helper=name):
                self.assertIn(f"DROP FUNCTION IF EXISTS sokhach.{name}({arguments});", down)
                self.assertIn(f"sokhach.{name}({arguments})", up.split("REVOKE ALL ON FUNCTION")[1])

    def test_only_the_public_commands_are_granted(self):
        public = OLD_SIGNATURES[:PUBLIC_COUNT]
        for path, suffix in ((self.up, ",jsonb)"), (self.down, ")")):
            granted = path.read_text(encoding="utf-8").split("GRANT EXECUTE ON FUNCTION")[1].split("TO sokhach_app;")[0]
            with self.subTest(path=path.name):
                self.assertEqual(sorted(re.findall(r"sokhach\.(\w+\([^)]*\))", granted)),
                                 sorted(old[:-1] + suffix for old in public))
        canonical = CANONICAL[0].read_text(encoding="utf-8")
        for old in public:
            with self.subTest(old=old):
                self.assertIn(f"GRANT EXECUTE ON FUNCTION sokhach.{old[:-1]},jsonb) TO sokhach_app;", canonical)
                self.assertNotIn(f"sokhach.{old}", canonical)


class SeenValueHarnessTest(unittest.TestCase):
    def test_cases_are_registered_before_the_catalog_audit_and_in_the_upgrade_chain(self):
        # Chỉ nạp module (không cần Docker): bắt lỗi cú pháp, import và đăng ký thiếu trước khi CI chạy PostgreSQL.
        sys.path.insert(0, str(ROOT / "tools"))
        import test_pg_v7_backend as harness

        ids = [case["id"] for case in harness.CASES]
        for case in ("SK001-SAW.01", "SK001-SAW.02"):
            with self.subTest(case=case):
                self.assertLess(ids.index(case), ids.index("AUDIT-SQL.01"))
                self.assertIn(harness.CASES[ids.index(case)]["check"], harness.CHECKS)
        chain = inspect.getsource(harness.check_migration)
        self.assertIn("SO_DA_THAY_ROLLBACK", chain)
        self.assertIn("SO_DA_THAY_MIGRATION", chain)


if __name__ == "__main__":
    unittest.main()
