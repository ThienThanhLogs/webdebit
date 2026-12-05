"""SOAT-TIEN-01 (1): cổng API từ chối một số tiền quá trần một dòng, báo riêng; đúng trần thì nhận. Dữ liệu bịa."""

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_api_validate  # noqa: E402
from v7_api_tables import MAX_BIGINT, MAX_LINE_VND  # noqa: E402

COMMON = {"customer_id": 1, "expected_version": 0, "idempotency_key": "tran-tien"}
AT, OVER = str(MAX_LINE_VND), str(MAX_LINE_VND + 1)


def validate(path: str, body: dict) -> tuple[str, dict]:
    return v7_api_validate.validate(path, json.dumps(body).encode())


def price_table(price: str) -> dict:
    return COMMON | {"price_table": {"tt_shippers": [], "locations": [{"name": "KHO GIA"}], "periods": [
        {"valid_from": "2026-01-01", "valid_to": None,
         "rates": [{"location": "KHO GIA", "destination": "CANG GIA", "tier": "normal", "unit_price_vnd": price}]}]}}


class TranTienMotDong(unittest.TestCase):
    def too_large(self, path: str, body: dict) -> None:
        with self.assertRaises(v7_api_validate.ApiError) as caught:
            validate(path, body)
        self.assertEqual((caught.exception.status, caught.exception.code), (422, "VND_TOO_LARGE"))
        self.assertIn("1.000 tỷ", caught.exception.message)

    def test_limit_is_one_thousand_billion_and_far_below_bigint(self):
        self.assertEqual(MAX_LINE_VND, 1_000_000_000_000)
        # Cộng chín triệu dòng ở đúng trần vẫn chưa tới trần bigint: phép cộng lúc đọc sổ và Tổng quan không tràn.
        self.assertLess(9_000_000 * MAX_LINE_VND, MAX_BIGINT)

    def test_money_commands_reject_over_limit_and_accept_at_limit(self):
        receipt = COMMON | {"date": "2026-10-20", "method": "THU TIỀN", "reference": None}
        price = COMMON | {"trip_id": 1, "other_fee_vnd": None}
        fee = COMMON | {"fee_line_id": 1, "fee_type_id": 1}
        for path, body, field, negative in (
                ("/api/v7/receipts", receipt, "amount_vnd", False),
                ("/api/v7/trips/price", price, "unit_price_vnd", False),
                ("/api/v7/trips/price", COMMON | {"trip_id": 1, "unit_price_vnd": "5"}, "other_fee_vnd", True),
                ("/api/v7/trips/fees/replace", fee, "amount_vnd", True)):
            with self.subTest(path=path, field=field):
                validate(path, body | {field: AT})
                self.too_large(path, body | {field: OVER})
                if negative:
                    validate(path, body | {field: "-" + AT})
                    self.too_large(path, body | {field: "-" + OVER})

    def test_bigint_edge_is_now_too_large_not_accepted(self):
        # Ca của lượt soát 5/12/2026: đơn giá sát trần bigint từng được nhận rồi làm mọi lượt đọc sổ đó và Tổng quan lỗi tràn số.
        self.too_large("/api/v7/trips/price", COMMON | {"trip_id": 1, "unit_price_vnd": str(MAX_BIGINT), "other_fee_vnd": None})

    def test_price_table_rate_over_limit(self):
        self.assertEqual(validate("/api/v7/price-table", price_table(AT))[0], "save_price_table")
        for path in ("/api/v7/price-table", "/api/v7/price-table/preview"):
            with self.subTest(path=path):
                self.too_large(path, price_table(OVER))

    def test_output_check_is_not_capped(self):
        # `vnd` còn dùng để kiểm số máy chủ trả về (tổng có thể lớn hơn một dòng): không áp trần.
        self.assertTrue(v7_api_validate.vnd(OVER))
        self.assertTrue(v7_api_validate.vnd(str(MAX_BIGINT)))


if __name__ == "__main__":
    unittest.main()
