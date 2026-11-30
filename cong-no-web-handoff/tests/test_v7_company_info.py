"""THONG-TIN-CTY-01: job đọc Sheet thông tin khách hàng và route GET /api/v7/company-info. Dữ liệu giả."""

import datetime as dt
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "web"))
import v7_company_info as served  # noqa: E402
import v7_company_info_snapshot as job  # noqa: E402
import v7_ledger_api as api  # noqa: E402

# Hình dạng như tab thật (đo trên bản đọc ngày 12/11/2026, chỉ số đếm): phần đầu có tên ở A và nhãn ở B, phần sau không nhãn,
# dòng ngân hàng ở E có lúc nằm sau một dòng trống. Dữ liệu giả.
CUSTOMERS = [
    [],
    ["", "", "SHIPPER", "THONG TIN XUAT HOA DON", "THONG TIN NGAN HANG"],
    ["THU A", "COMPANY:", "THU A COMPANY LIMITED", "CONG TY TNHH THU A", "THU A COMPANY LIMITED"],   # dòng 3
    ["", "ADD", "1 FAKE ST", "1 DUONG GIA", "1 FAKE ST"],
    ["", "TAX CODE", "0000000001", "0000000001", ""],
    ["", "PHONE/MAIL", "", "", "a@thu.test"],
    ["", "", "", "", "BANK: NH GIA A"],
    [],
    ["", "", "", "", "ACC: 111"],                                                                  # dòng 9: ngân hàng của THU A
    [],
    ["", "", "THU B CO.,LTD", "CONG TY TNHH THU B", "THU B CO.,LTD"],                               # dòng 11: phần không nhãn
    ["", "", "ADD: 2 FAKE RD", "DC: 2 DUONG GIA", ""],
    ["", "", "TAX CODE: 0000000002", "MST: 0000000002", ""],
    ["", "", "DIRECTOR: MR B", "GIAM DOC: ONG B", ""],
    ["", "", "", "", "ACC: 222"],
    ["", "", "THU C CO.,LTD", "CONG TY TNHH THU C", ""],                                           # dòng 16: liền sau, không dòng trống
    ["", "", "ADD: 3 FAKE RD", "", ""],
    ["", "", "", "D3", ""],
    ["", "", "THU D CO.,LTD", "CONG TY TNHH THU D", ""],                                           # dòng 19: sau dòng chỉ có D
    ["", "", "", "", ""],
]
ACCOUNTS = [
    [],
    ["", "收款人资料\nACCOUNT NUMBER INFORMATION\n(VND)\nNGAN HANG GIA", "公司全称 \nACC NAME", "CONG TY GIA"],
    ["", "", "公司地址\nADDRESS", "1 DUONG GIA"],
    ["", "", "银行名称\nBANK NAME", "TEST BANK"],
    ["", "", "银行地址\nBANK ADDRESS", "2 DUONG NGAN HANG GIA"],
    ["", "", "银行账户\nACCOUNT NUMBER", "1,234,567,890"],
    [],
    ["", "收款人资料\nACCOUNT NUMBER INFORMATION\n(USD)\nBANK B", "ACC NAME", "TEST CO"],
    ["", "", "BANK NAME", "BANK B"],
    ["", "", "ACCOUNT NUMBER", "000123"],
    ["", "", "SWIFT CODE", "TESTVNVX"],
    ["", "", "GHI CHU", "chi de doc"],
    ["", "KHOI KHONG SO", "BANK NAME", "BANK C"],
]


class ParseTest(unittest.TestCase):
    def test_customers_are_blocks_labeled_and_unlabeled(self):
        customers, skipped = job.parse_customers(CUSTOMERS)
        self.assertEqual(skipped, 0)
        self.assertEqual([(item["name"], item["rows"]) for item in customers],
                         [("THU A", [3, 9]), ("THU B CO.,LTD", [11, 15]), ("THU C CO.,LTD", [16, 18]), ("THU D CO.,LTD", [19, 19])])
        a, b, c, _ = customers
        self.assertEqual(a["company"], "THU A COMPANY LIMITED")
        self.assertEqual(a["invoice"], "CONG TY TNHH THU A\nADD: 1 DUONG GIA\nTAX CODE: 0000000001")   # nhãn cột B in kèm, trừ COMPANY
        self.assertEqual(a["bank"], "THU A COMPANY LIMITED\n1 FAKE ST\na@thu.test\nBANK: NH GIA A\nACC: 111")   # dòng sau dòng trống vẫn của A
        self.assertEqual(b["invoice"], "CONG TY TNHH THU B\nDC: 2 DUONG GIA\nMST: 0000000002\nGIAM DOC: ONG B")
        self.assertEqual(b["bank"], "THU B CO.,LTD\nACC: 222")
        self.assertEqual(c["invoice"], "CONG TY TNHH THU C\nD3")
        self.assertEqual(a["header"], {"name": "THU A COMPANY LIMITED", "address": "1 FAKE ST", "tax_id": "0000000001", "tel": None, "email": None})
        self.assertEqual(b["header"], {"name": "THU B CO.,LTD", "address": "2 FAKE RD", "tax_id": "0000000002", "tel": None, "email": None})

    def test_header_fields_prefer_new_address_and_split_phone_mail(self):
        self.assertEqual(job.header_fields("THU E CO.,LTD\nADD: cu\nNEW ADD: moi\nTAX CODE: 0000000005\nPHONE/MAIL: 0900 000 000 / e@thu.test"),
                         {"name": "THU E CO.,LTD", "address": "moi", "tax_id": "0000000005", "tel": "0900 000 000", "email": "e@thu.test"})
        # Không nhãn: dòng thứ hai là địa chỉ; nhãn MST, TEL viết trong ô.
        self.assertEqual(job.header_fields("THU F CO.,LTD\n5 FAKE AVE, FAKE CITY\nMST: 0000000006\nTEL: 028 000"),
                         {"name": "THU F CO.,LTD", "address": "5 FAKE AVE, FAKE CITY", "tax_id": "0000000006", "tel": "028 000", "email": None})
        self.assertEqual(job.header_fields(""), dict.fromkeys(("name", "address", "tax_id", "tel", "email")))

    def test_cell_label_replaces_column_b_label(self):
        # Hình dạng đo trên Sheet thật ngày 30/11/2026 (chỉ nhãn và số đếm): cột B có nhãn mà ô cũng tự ghi nhãn. Dữ liệu giả.
        rows = [
            ["", "", "SHIPPER", "THONG TIN XUAT HOA DON", "THONG TIN NGAN HANG"],
            ["THU G", "COMPANY:", "THU G COMPANY LIMITED", "CÔNG TY TNHH THU G", ""],
            ["", "NEW ADD", "ADD: 1 FAKE ST", "Địa chỉ nhà máy: 1 ĐƯỜNG GIẢ", ""],
            ["", "ADD", "2 OLD ST", "Đ/C: 2 ĐƯỜNG CŨ", ""],
            ["", "TAX CODE", "TAX CODE: 0000000007", "MST: 0000000007", ""],
            ["", "PHONE/MAIL", "PHONE: 0900 000 007", "ĐT: 0900 000 007", ""],
            ["", "CONTACT PERSON", "DIRECTOR: MR G\nGHI CHU", "Giám đốc: ÔNG G", ""],
        ]
        ((g,), _) = job.parse_customers(rows)
        self.assertEqual(g["shipper"], "THU G COMPANY LIMITED\nNEW ADD: 1 FAKE ST\nADD: 2 OLD ST\nTAX CODE: 0000000007\n"
                                       "PHONE: 0900 000 007\nDIRECTOR: MR G\nGHI CHU")
        self.assertEqual(g["invoice"], "CÔNG TY TNHH THU G\nNEW ADD: Địa chỉ nhà máy: 1 ĐƯỜNG GIẢ\nĐ/C: 2 ĐƯỜNG CŨ\nMST: 0000000007\n"
                                       "ĐT: 0900 000 007\nGiám đốc: ÔNG G")
        self.assertEqual(g["header"], {"name": "THU G COMPANY LIMITED", "address": "1 FAKE ST", "tax_id": "0000000007",
                                       "tel": "0900 000 007", "email": None})

    def test_header_takes_the_value_the_cell_label_names(self):
        # Cột B ghi một trường, ô lại ghi trường khác: giá trị đi theo nhãn trong ô, không nhét nhầm vào đầu trang debit note.
        rows = [
            ["", "", "SHIPPER", "THONG TIN XUAT HOA DON"],
            ["THU H", "COMPANY:", "THU H CO", ""],
            ["", "ADD", "3 FAKE ST", ""],
            ["", "NEW ADD", "TAX CODE: 0000000008", ""],
            ["", "TAX CODE", "PHONE: 0900 000 008 / EMAIL: h@thu.test", ""],
            ["", "TAX CODE", "Chức vụ: Giám đốc", ""],
            ["THU I", "COMPANY:", "THU I CO", ""],
            ["", "PHONE/MAIL", "CONTACT PERSON: MR I", ""],
            ["", "TAX CODE", "TAX CODE:", ""],
        ]
        ((h, i), _) = job.parse_customers(rows)
        self.assertEqual(h["header"], {"name": "THU H CO", "address": "3 FAKE ST", "tax_id": "0000000008", "tel": "0900 000 008",
                                       "email": "h@thu.test"})
        self.assertEqual(i["shipper"], "THU I CO\nCONTACT PERSON: MR I\nTAX CODE:")
        self.assertEqual(i["header"], {"name": "THU I CO", "address": None, "tax_id": None, "tel": None, "email": None})

    def test_header_fields_read_vietnamese_labels(self):
        self.assertEqual(job.header_fields("CÔNG TY THỬ K\nĐịa chỉ: 4 ĐƯỜNG GIẢ\nMã số thuế: 0000000009\nSố điện thoại: 028 000 009"),
                         {"name": "CÔNG TY THỬ K", "address": "4 ĐƯỜNG GIẢ", "tax_id": "0000000009", "tel": "028 000 009", "email": None})
        # Dòng địa chỉ có nhãn lạ ở vị trí địa chỉ vẫn là địa chỉ (bỏ nhãn); nhãn không phải địa chỉ thì không.
        self.assertEqual(job.header_fields("THU L CO\nFACTORY ADDRESS: 5 FAKE ST")["address"], "5 FAKE ST")
        self.assertIsNone(job.header_fields("THU M CO\nMã số CVNM: ABC")["address"])

    def test_follow_lines_never_become_a_company_name(self):
        # Ba hình dạng đo trên Sheet thật ngày 30/11/2026 làm tên công ty lấy nhầm dòng phụ. Dữ liệu giả.
        rows = [
            ["", "", "SHIPPER", "THONG TIN XUAT HOA DON", "THONG TIN NGAN HANG"],
            # Người đại diện viết sau dòng thuế; công ty kế thiếu MST, liền sau lại là một công ty nữa.
            ["", "", "THU N CO.,LTD", "CÔNG TY TNHH THỬ N", ""],                                    # dòng 2
            ["", "", "TAX CODE: 0000000011", "MST: 0000000011", ""],
            ["", "", "Legal representative: Mr. N", "Người đại diện: ÔNG N", ""],
            ["", "", "THU O COMPANY LIMITED", "CÔNG TY TNHH THỬ O", ""],                            # dòng 5
            ["", "", "Address: 6 FAKE ST", "Địa chỉ: 6 ĐƯỜNG GIẢ", ""],
            ["", "", "THU P JOINT STOCK COMPANY", "CÔNG TY CỔ PHẦN THỬ P", "ACC: 333"],             # dòng 7
            ["", "", "7 FAKE ST", "7 ĐƯỜNG GIẢ", ""],
            ["", "", "TAX CODE: 0000000012", "MST: 0000000012", ""],
            # Khối chỉ ghi tên ở cột xuất hóa đơn.
            ["", "", "THU Q CO.,LTD", "", "ACC: 444"],                                              # dòng 10
            ["", "", "8 FAKE VILLAGE", "", ""],
            ["", "", "", "", "SWIFT: GIAQVNVX"],
            ["", "", "", "CÔNG TY TNHH THỬ R", "ACC: 555"],                                         # dòng 13
            ["", "", "Address: 9 FAKE ST", "Đ/C: 9 ĐƯỜNG GIẢ", ""],
            ["", "", "TAX: 0000000013", "MST: 0000000013", ""],
            # Mấy dòng đuôi chỉ có cột shipper vẫn thuộc khách đang đọc.
            ["", "", "Địa chỉ cơ sở đóng gói : 10 FAKE ST", "", ""],                                # dòng 16
            ["", "", "Mã số CVNM: GIA001", "", ""],
            ["", "", "NGUYEN VAN GIA", "", ""],
            ["", "", "THU S JOINT STOCK COMPANY", "CÔNG TY CỔ PHẦN THỬ S", ""],                     # dòng 19
            ["", "", "TAX ID: 0000000014", "MST: 0000000014", ""],
        ]
        customers, _ = job.parse_customers(rows)
        self.assertEqual([(item["company"], item["rows"]) for item in customers],
                         [("THU N CO.,LTD", [2, 4]), ("THU O COMPANY LIMITED", [5, 6]), ("THU P JOINT STOCK COMPANY", [7, 9]),
                          ("THU Q CO.,LTD", [10, 12]), ("CÔNG TY TNHH THỬ R", [13, 18]), ("THU S JOINT STOCK COMPANY", [19, 20])])
        r = customers[4]
        self.assertEqual(r["name"], "CÔNG TY TNHH THỬ R")
        self.assertEqual(r["header"], {"name": "CÔNG TY TNHH THỬ R", "address": "9 FAKE ST", "tax_id": "0000000013", "tel": None,
                                       "email": None})
        self.assertEqual([[account["account"] for account in item["accounts"]] for item in customers],
                         [[], [], ["333"], ["444"], ["555"], []])

    def test_invoice_only_customers_are_their_own_blocks(self):
        # Khách chỉ ghi ở cột xuất hóa đơn nằm giữa hai khách song ngữ; dòng chức danh có chữ "công ty" không mở khách mới.
        rows = [
            ["", "", "SHIPPER", "THONG TIN XUAT HOA DON"],
            ["", "", "THU T CO.,LTD", "CÔNG TY TNHH THỬ T"],                  # dòng 2
            ["", "", "11 FAKE ST", "11 ĐƯỜNG GIẢ"],
            ["", "", "", "MST: 0000000015"],
            ["", "", "", "ÔNG T - Chủ tịch công ty kiêm Giám đốc"],
            ["", "", "", "CÔNG TY TNHH THỬ U"],                               # dòng 6
            ["", "", "", "12 ĐƯỜNG GIẢ"],
            ["", "", "", "MST: 0000000016"],
            ["", "", "THU V CO.,LTD", "CÔNG TY TNHH THỬ V"],                  # dòng 9
            ["", "", "TAX CODE: 0000000017", "MST: 0000000017"],
        ]
        customers, _ = job.parse_customers(rows)
        self.assertEqual([(item["company"], item["rows"], item["header"]["tax_id"]) for item in customers],
                         [("THU T CO.,LTD", [2, 5], "0000000015"), ("CÔNG TY TNHH THỬ U", [6, 8], "0000000016"),
                          ("THU V CO.,LTD", [9, 10], "0000000017")])

    def test_director_and_code_lines_stay_with_their_company(self):
        # Rà toàn Sheet ngày 30/11/2026: dòng giám đốc, tên người, mã CVNM sau dòng thuế bị hiểu là khách mới và lấy mất
        # phần ngân hàng của công ty. Dữ liệu giả.
        rows = [
            ["", "", "SHIPPER", "THONG TIN XUAT HOA DON", "THONG TIN NGAN HANG"],
            ["", "", "THU A CO.,LTD", "CÔNG TY TNHH THỬ A", "BENEFICIARY NAME: THU A CO.,LTD"],        # dòng 2
            ["", "", "TAX ID: 0000000021", "MST: 0000000021", "ACCOUNT NUMBER: 21000001"],
            ["", "", "NGUYEN VAN GIA", "NGUYỄN VĂN GIẢ - GIÁM ĐỐC", "BANK : NH GIA A"],
            ["", "", "A TAG - CVNM00000000000001", "", "SWIFT: GIAAVNVX"],
            ["", "", "TRAN THI GIA", "Điện thoại: 0900 000 021", ""],
            ["", "", "PHUNG VAN GIA", "PHÙNG VĂN GIẢ", ""],
            ["", "", "THU B JOINT STOCK COMPANY", "CÔNG TY CỔ PHẦN THỬ B", ""],                        # dòng 8
            ["", "", "NO. 5, GIA WARD, GIA PROVINCE, VIETNAM", "", ""],
            ["", "", "TAX ID: 0000000022", "MST: 0000000022", ""],
            [],
            ["", "", "B TAG - CVNM00000000000002", "", ""],                                           # sau hàng trống vẫn của B
            [],
            ["", "", "", "26215", ""],                                                                # số lạc, không phải khách
        ]
        customers, skipped = job.parse_customers(rows)
        self.assertEqual([(item["company"], item["rows"]) for item in customers],
                         [("THU A CO.,LTD", [2, 7]), ("THU B JOINT STOCK COMPANY", [8, 12])])
        self.assertEqual(skipped, 1)
        self.assertEqual([(a["bank"], a["account"], a["swift"]) for a in customers[0]["accounts"]],
                         [("NH GIA A", "21000001", "GIAAVNVX")])

    def test_header_joins_wrapped_address_and_prefers_registered_or_new(self):
        def address(text):
            return job.header_fields(text)["address"]
        self.assertEqual(address("THU C CO\nADD: 1 GIA ST, GIA DISTRICT,\nNEW ADD: GIA PROVINCE, VIETNAM\nTAX CODE: 0000000023"),
                         "1 GIA ST, GIA DISTRICT, GIA PROVINCE, VIETNAM")
        self.assertEqual(address("THU D CO\n2 GIA ST, GIA COMMUNE,\nGIA PROVINCE, VIETNAM"), "2 GIA ST, GIA COMMUNE, GIA PROVINCE, VIETNAM")
        self.assertEqual(address("THU E CO\nADD: 3 GIA ST\nNEW ADD: FACTORY ADDRESS: 4 NHA MAY"), "3 GIA ST")
        self.assertEqual(address("THU E2 CO\nNEW ADD: FACTORY ADDRESS: 4 NHA MAY"), "4 NHA MAY")
        self.assertEqual(address("CÔNG TY F\nĐịa chỉ cũ: 5 CŨ\nĐ/C mới: 6 MỚI"), "6 MỚI")
        self.assertIsNone(job.header_fields("THU G CO\nPHONE/MAIL: UPDATE 25/8/2025")["tel"])

    def test_header_takes_missing_fields_from_invoice_copy(self):
        rows = [
            ["", "", "SHIPPER", "THONG TIN XUAT HOA DON"],
            ["", "", "THU H CO.,LTD", "CÔNG TY TNHH THỬ H"],
            ["", "", "", "ĐỊA CHỈ: 7 ĐƯỜNG GIẢ"],
            ["", "", "TRADE REGISTER NO: 0000000024", "MÃ SỐ DOANH NGHIỆP: 0000000024"],
            ["", "", "", "Điện thoại: 0900 000 024"],
        ]
        ((h,), _) = job.parse_customers(rows)
        self.assertEqual(h["header"], {"name": "THU H CO.,LTD", "address": "7 ĐƯỜNG GIẢ", "tax_id": "0000000024",
                                       "tel": "0900 000 024", "email": None})

    def test_bank_column_branch_alias_and_trailing_bank_line(self):
        def one(lines):
            return [(item["beneficiary"], item["bank"], item["account"]) for item in job.parse_bank_column(lines, "THU CO")]
        self.assertEqual(one(["ACCOUNT NAME: THU I", "BANK BRANCH：NH GIA I BANK", "BANK ACCOUNT INFO (USD): 31000001"]),
                         [("THU I", "NH GIA I BANK", "31000001")])
        self.assertEqual(one(["COMPANY NAME: BRANCH 5 - THU CO", "BANK NAME: NH GIA K", "ACCOUNT NAME: CHI NHANH 5 - CONG TY THU",
                              "ACCOUNT NUMBER: 31000002"]), [("CHI NHANH 5 - CONG TY THU", "NH GIA K", "31000002")])
        self.assertEqual(one(["ACC NAME: THU L", "STK: 31000003", "Ngân hàng Giả L"]), [("THU L", "Ngân hàng Giả L", "31000003")])
        # Tên ngân hàng ngắt hai dòng: dòng trên bỏ dở thì ghép dòng dưới.
        self.assertEqual(one(["Bank Name: NH GIA P JOINT STOCK COMMERCIAL", "BANK FOR GIA TRADE", "Account Number: 31000006"]),
                         [("THU CO", "NH GIA P JOINT STOCK COMMERCIAL BANK FOR GIA TRADE", "31000006")])
        self.assertEqual(one(["BANK: NH GIA Q COMMERCIAL BANK FOR", "INDUSTRY GIA – CHI NHANH Q.", "Account Number: 31000007"]),
                         [("THU CO", "NH GIA Q COMMERCIAL BANK FOR INDUSTRY GIA – CHI NHANH Q.", "31000007")])
        # Dòng trên bỏ dở nhưng dòng dưới là trường khác thì không ghép.
        self.assertEqual(one(["BANK: NH GIA R JOINT STOCK", "SWIFT CODE: GIARVNVX", "Account Number: 31000008"]),
                         [("THU CO", "NH GIA R JOINT STOCK", "31000008")])
        self.assertEqual(one(["BANK: NH GIA M", "BANK TELEPHONE NUMBER: (8400) 31 000 004"]), [])
        # Loại tiền viết trước số tài khoản không phải một phần của số (nút Chép và debit note lấy đúng số).
        for value in ("(USD) 3100 0005", "USD 3100 0005", "3100 0005 (USD)"):
            (item,) = job.parse_bank_column(["BANK: NH GIA N", f"Account number: {value}"], "THU N CO")
            self.assertEqual((item["account"], item["currency"]), ("3100 0005", "USD"))

    def test_account_rows_without_label_continue_the_line_above(self):
        accounts, _ = job.parse_accounts([
            ["", "KHOI (CNY)", "ACCOUNT NUMBER", "41000001"],
            ["", "", "BANK IN COOPERATION", "NH DOI TAC 1"],
            ["", "", "", "NH DOI TAC 2"],
        ])
        self.assertEqual(accounts[0]["lines"][-1], {"label": "BANK IN COOPERATION", "value": "NH DOI TAC 1\nNH DOI TAC 2"})

    def test_customers_without_header_is_a_shape_error(self):
        with self.assertRaises(job.SheetShapeError):
            job.parse_customers([["", "", "TEN", "HOA DON"]])
        with self.assertRaises(job.SheetShapeError):
            job.parse_customers([["SHIPPER", "GHI CHU"]])

    def test_accounts_split_by_title_column_and_labels_read_in_english(self):
        accounts, skipped = job.parse_accounts(ACCOUNTS)
        self.assertEqual(skipped, 1)   # khối không có số tài khoản
        first, second = accounts
        self.assertEqual((first["label"], first["currency"], first["beneficiary"], first["address"], first["bank"], first["bank_address"],
                          first["account"], first["swift"]),
                         ("VND · NGAN HANG GIA", "VND", "CONG TY GIA", "1 DUONG GIA", "TEST BANK", "2 DUONG NGAN HANG GIA", "1234567890", None))
        self.assertEqual((second["label"], second["account"], second["swift"]), ("USD · BANK B", "000123", "TESTVNVX"))
        self.assertEqual(second["lines"][-1], {"label": "GHI CHU", "value": "chi de doc"})   # nhãn lạ vẫn hiện ở tab
        self.assertRegex(first["id"], r"^a[0-9a-f]{12}$")
        self.assertNotEqual(first["id"], second["id"])
        again, _ = job.parse_accounts(ACCOUNTS)
        self.assertEqual([item["id"] for item in again], [first["id"], second["id"]])   # id bền qua các lần đọc

    def test_bank_column_accounts_belong_to_their_block(self):
        # TAI-KHOAN-COT-E-01: cột E cùng khối là tài khoản của chính công ty; dòng sau chỗ hở vẫn của khối đó.
        customers, _ = job.parse_customers(CUSTOMERS)
        a, b, c, _d = customers
        self.assertEqual([(item["beneficiary"], item["bank"], item["account"]) for item in a["accounts"]],
                         [("THU A COMPANY LIMITED", "NH GIA A", "111")])
        self.assertEqual([(item["beneficiary"], item["account"]) for item in b["accounts"]], [("THU B CO.,LTD", "222")])
        self.assertEqual(c["accounts"], [])

    def test_bank_column_handwritten_labels(self):
        # Các kiểu viết đo trên Sheet thật ngày 12/11/2026, dữ liệu giả.
        two_with_gap = ["THU M COMPANY LIMITED", "ADD: 1 FAKE ST", "ACCOUNT NUMBER: 1000 0001", "ACCOUNT CURRENCY: USD",
                        "NAME OF BANK: NH GIA M1, CHI NHANH A", "BANK'S ADDRESS: 2 DUONG NGAN HANG", "SWIFT CODE: GIAMVNVX",
                        "", "-THU M COMPANY LIMITED", "-ADD: 1 FAKE ST", "-BANK NAME: NH GIA M2", "-BANK ADDRESS:3 DUONG",
                        "-ACCOUNT NUMBER :20000002  (USD)", "-SWIFTCODE:GIAM2VNX"]
        first, second = job.parse_bank_column(two_with_gap, "THU M CO")
        self.assertEqual((first["beneficiary"], first["address"], first["bank"], first["bank_address"], first["account"], first["currency"], first["swift"]),
                         ("THU M COMPANY LIMITED", "1 FAKE ST", "NH GIA M1, CHI NHANH A", "2 DUONG NGAN HANG", "1000 0001", "USD", "GIAMVNVX"))
        self.assertEqual((second["bank"], second["bank_address"], second["account"], second["currency"]), ("NH GIA M2", "3 DUONG", "20000002", "USD"))
        self.assertRegex(first["id"], r"^e[0-9a-f]{12}$")
        self.assertNotEqual(first["id"], second["id"])

        # Không chỗ hở: ACC NAME lặp lại là tài khoản mới; BENEFICIARY’S BANK là ngân hàng; ADD sau ngân hàng là địa chỉ ngân hàng.
        repeated = ["GHI CHU KHACH X DUNG TK NAY:", "ACC NAME : THU N CO", "5 FAKE RD", "TEL/FAX : 000 / 111", "TAX CODE : 0 0 0",
                    "BENEFICIARY’S BANK: NH GIA N1", "ADDRESS : 6 DUONG, PHUONG A", "QUAN B, THANH PHO C", "USD ACCOUNT NUMBER: 3000003",
                    "SWIFT CODE: GIANVNVX", "ACC NAME: CONG TY THU N", "BANK NAME: NH GIA N2", "ADD: 7 DUONG", "ACCOUNT NO.:4000004",
                    "SWIFT CODE: GIAN2VNX", "RMB ACCOUNT", "NEW UPDATE 3/11/2026"]
        n1, n2 = job.parse_bank_column(repeated, "THU N CO")
        self.assertEqual((n1["beneficiary"], n1["address"], n1["bank"], n1["bank_address"], n1["account"], n1["currency"]),
                         ("THU N CO", "5 FAKE RD", "NH GIA N1", "6 DUONG, PHUONG A QUAN B, THANH PHO C", "3000003", "USD"))
        self.assertEqual((n2["beneficiary"], n2["bank_address"], n2["account"], n2["currency"]), ("CONG TY THU N", "7 DUONG", "4000004", "CNY"))

        # Không có tên người nhận thì lấy tên công ty; NEW ADD thay địa chỉ cũ; ACOUNT viết sai vẫn nhận; dòng không có số bị bỏ.
        bare = ["ACC NAME: THU P CO", "1 DUONG CU", "NEW ADD: 2 DUONG MOI", "ACOUNT NUMBER (USD): 0500  0000  0005", "BANK: NH GIA P"]
        (p,) = job.parse_bank_column(bare, "THU P CO")
        self.assertEqual((p["address"], p["account"], p["currency"], p["bank"]), ("2 DUONG MOI", "0500 0000 0005", "USD", "NH GIA P"))
        (q,) = job.parse_bank_column(["ACCOUNT NO.: 5000005", "BANK: NH GIA Q"], "THU Q CO")
        self.assertEqual((q["beneficiary"], q["currency"]), ("THU Q CO", None))
        self.assertEqual(job.parse_bank_column(["ACC NAME: THU R", "BANK NAME: NH GIA R", "VND ACCOUNT NO:"], "THU R"), [])

    def test_bank_column_more_handwritten_shapes(self):
        # Đo lại trên toàn bộ Sheet thật sau khi bật (12/11/2026), dữ liệu giả.
        def one(lines):
            accounts = job.parse_bank_column(lines, "THU CO")
            return [tuple(item[key] for key in ("beneficiary", "bank", "account", "currency", "swift")) for item in accounts]
        # "Bank account (USD)：" là số tài khoản, "Bank number：" chỉ có chữ là SWIFT (dấu hai chấm full-width).
        self.assertEqual(one(["THU S JSC", "1 DUONG", "Bank account (USD)：0700000001", "Bank name: NH GIA S", "Bank number：GIASVNVX"]),
                         [("THU S JSC", "NH GIA S", "0700000001", "USD", "GIASVNVX")])
        # Tên công ty / địa chỉ công ty có nhãn; "Bank Acc" là số; "SELLER BANK ACCOUNT" là số.
        self.assertEqual(one(["Company name: THU T CO", "Company add: 2 DUONG", "Bank’s Name: NH GIA T", "Swift Code: GIATVNVX", "Bank Acc: 1100000002"]),
                         [("THU T CO", "NH GIA T", "1100000002", None, "GIATVNVX")])
        self.assertEqual(one(["SELLER BANK ACCOUNT : 1900000003", "BENEFICIARY NAME:  THU U"]), [("THU U", None, "1900000003", None, None)])
        # Ngân hàng đại lý và SWIFT của nó bỏ qua; dòng điện thoại không là số tài khoản; nhãn dài trong ngoặc vẫn đọc.
        self.assertEqual(one(["Bank name (Ngân hàng người nhận): NH GIA V", "Swift code: GIAVVNVX", "Correspondent bank (Ngân hàng đại lý): NH NUOC NGOAI",
                              "Swift code: NGOAUS33", "Beneficiary name: THU V", "Beneficiary address, tell number (Địa chỉ, số điện thoại): 3 DUONG",
                              "Tel Number: 0900000000", "Account number (Số tài khoản người hưởng tại Ngân hàng V): 0001000004"]),
                         [("THU V", "NH GIA V", "0001000004", None, "GIAVVNVX")])
        # Ba số dưới cùng một ngân hàng: ba tài khoản chung ngân hàng, người nhận, SWIFT.
        self.assertEqual(one(["Beneficiary: THU W", "Bank name: NH GIA W", "Swiftcode: GIAWVNVX", "Account No - USD: 8600000005",
                              "Account No - VND:  8600000006", "Account No – CNY: 8600000007"]),
                         [("THU W", "NH GIA W", "8600000005", "USD", "GIAWVNVX"), ("THU W", "NH GIA W", "8600000006", "VND", "GIAWVNVX"),
                          ("THU W", "NH GIA W", "8600000007", "CNY", "GIAWVNVX")])
        # SWIFT hoặc số ghi lại y hệt không tách; dòng không nhãn giữa chừng không thành tên người nhận; "ACC WITH BANK" là ngân hàng.
        self.assertEqual(one(["SWIFT Code: GIAXVNVX", "GHI CHU", "BANK NAME: NH GIA X", "ACCOUNT NAME: THU X", "ACCOUNT NUMBER: 0500000008 (USD)",
                              "Account No.: 0500000008", "SWIFT CODE: GIAXVNVX", "COMPANY NAME: THU X ENGLISH"]),
                         [("THU X", "NH GIA X", "0500000008", "USD", "GIAXVNVX")])
        self.assertEqual(one(["BENEFICIARY: THU Y", "ACCOUNT NUMBER: 121.000.0009", "ACC WITH BANK: NH GIA Y"]), [("THU Y", "NH GIA Y", "121.000.0009", None, None)])
        # Dòng ghi chú sau một số không mở tài khoản giả; tên ngân hàng không nhãn bị dòng có nhãn ghi đè, không tách.
        self.assertEqual(one(["THU Z COMPANY LIMITED", "BANK NAME: NH GIA Z1", "USD ACCOUNT NUMBER: 1130000010", "Swiftcode: GIAZVNVX",
                              "NH GIA Z2 BANK", "THU Z COMPANY LIMITED", "NEW ADD: 4 DUONG MOI", "Beneficiary’s bank: NH GIA Z2, CHI NHANH B",
                              "USD ACCOUNT NUMBER: 1100000011", "Swift Code: GIAZ2VNX", "THU Z TK MOI", "Bank Code: 79310001", "Bank Branch: CN B"]),
                         [("THU Z COMPANY LIMITED", "NH GIA Z1", "1130000010", "USD", "GIAZVNVX"),
                          ("THU Z COMPANY LIMITED", "NH GIA Z2, CHI NHANH B", "1100000011", "USD", "GIAZ2VNX")])
        # Nhãn không có dấu hai chấm; nhãn tiếng Việt; nhãn để trống.
        self.assertEqual(one(["Name of customer CT TNHH THU AA", "BENEFICIARY BANK:", "Tên ngân hàng: NH GIA AA", "Số tài khoản tiền: 1100000012",
                              "Currency: USD"]),
                         [("CT TNHH THU AA", "NH GIA AA", "1100000012", "USD", None)])

    def test_no_account_number_anywhere_is_a_shape_error(self):
        with self.assertRaises(job.SheetShapeError):
            job.parse_accounts([["", "KHOI", "BANK NAME", "X"]])

    def test_fold_ignores_nfd_and_case(self):
        self.assertEqual(job.fold("TÀI KHOẢN usd"), job.fold("TÀI KHOẢN USD"))
        self.assertEqual(job.fold("Đường"), "DUONG")


class RunTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.dir = Path(directory.name)
        self.credentials = self.dir / "sa.json"
        self.credentials.write_text(json.dumps({"type": "service_account", "client_email": "x@y", "private_key": "k"}), encoding="utf-8")
        self.output = self.dir / "company-info.json"

    def opener(self, customers, accounts, titles=("WEB THÔNG TIN CTY", "WEB TÀI KHOẢN USD", "WEB ĐỒNG BỘ", "KHAC"), stamp=None):
        seen = []
        stamp = dt.datetime.now(dt.UTC).isoformat().replace("+00:00", "Z") if stamp is None else stamp

        def open_(request, timeout):
            seen.append(request.full_url)
            if "values:batchGet" in request.full_url:
                body = {"valueRanges": [{"range": "'WEB THÔNG TIN CTY'!A1:Z9", "values": customers},
                                        {"range": "'WEB TÀI KHOẢN USD'!A1:Z9", "values": accounts},
                                        {"range": "'WEB ĐỒNG BỘ'!A1", "values": [[stamp]] if stamp else []}]}
            else:
                body = {"sheets": [{"properties": {"title": title}} for title in titles]}
            return io.BytesIO(json.dumps(body).encode())
        return open_, seen

    def test_run_writes_snapshot_mode_600_and_reads_formatted_values(self):
        opener, seen = self.opener(CUSTOMERS, ACCOUNTS)
        snapshot = job.run_once(str(self.credentials), "s" * 30, str(self.output), token_exchange=lambda _c: "tok", opener=opener)
        self.assertEqual(snapshot["counts"], {"accounts": 2, "customers": 4, "skipped_accounts": 1, "skipped_customers": 0})
        self.assertIn("valueRenderOption=FORMATTED_VALUE", seen[-1])
        self.assertIn("TA%CC%80I", seen[-1])   # dùng đúng tên tab trên Sheet (NFD), không tên gõ trong code
        self.assertEqual(json.loads(self.output.read_text(encoding="utf-8"))["counts"]["accounts"], 2)
        if os.name == "posix":
            self.assertEqual(self.output.stat().st_mode & 0o777, 0o600)

    def test_shape_error_keeps_previous_file(self):
        self.output.write_text('{"old": true}', encoding="utf-8")
        opener, _ = self.opener([["khong co tieu de"]], ACCOUNTS)
        with self.assertRaises(job.SheetShapeError):
            job.run_once(str(self.credentials), "s" * 30, str(self.output), token_exchange=lambda _c: "tok", opener=opener)
        self.assertEqual(self.output.read_text(encoding="utf-8"), '{"old": true}')
        opener, _ = self.opener(CUSTOMERS, ACCOUNTS, titles=("WEB THÔNG TIN CTY", "THÔNG TIN CTY", "TÀI KHOẢN USD", "WEB ĐỒNG BỘ"))   # tab thô không thay được tab WEB
        with self.assertRaises(job.SheetShapeError):
            job.run_once(str(self.credentials), "s" * 30, str(self.output), token_exchange=lambda _c: "tok", opener=opener)

    def test_read_at_is_copy_time_and_a_stale_or_missing_copy_keeps_previous_file(self):
        def once(opener):
            return job.run_once(str(self.credentials), "s" * 30, str(self.output), token_exchange=lambda _c: "tok", opener=opener)
        recent = (dt.datetime.now(dt.UTC) - dt.timedelta(minutes=50)).isoformat()
        opener, _ = self.opener(CUSTOMERS, ACCOUNTS, stamp=recent)
        self.assertEqual(once(opener)["runner"]["created_at"], recent)
        kept = self.output.read_text(encoding="utf-8")
        old = (dt.datetime.now(dt.UTC) - dt.timedelta(hours=3)).isoformat()
        for stamp in (old, "", "hom qua", "2026-11-30T10:00:00"):
            opener, _ = self.opener(CUSTOMERS, ACCOUNTS, stamp=stamp)
            with self.subTest(stamp=stamp), self.assertRaises(job.SheetShapeError):
                once(opener)
        self.assertEqual(self.output.read_text(encoding="utf-8"), kept)

    def test_main_prints_counts_only(self):
        opener, _ = self.opener(CUSTOMERS, ACCOUNTS)
        argv = ["v7_company_info_snapshot.py", "--credentials", str(self.credentials), "--spreadsheet-id", "s" * 30, "--output", str(self.output)]
        real = job.run_once
        with patch.object(sys, "argv", argv), patch("sys.stdout", new_callable=io.StringIO) as out, \
                patch.object(job, "run_once", lambda *a: real(*a, token_exchange=lambda _c: "tok", opener=opener)):
            self.assertEqual(job.main(), 0)
        printed = out.getvalue()
        self.assertIn('"accounts": 2', printed)
        self.assertNotIn("1234567890", printed)
        self.assertNotIn("CONG TY TNHH THU A", printed)


class RouteTest(unittest.TestCase):
    def write(self, data) -> str:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        path = Path(directory.name) / "company-info.json"
        path.write_text(data if isinstance(data, str) else json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return str(path)

    def test_missing_file_is_not_available_and_bad_file_is_503(self):
        self.assertEqual(served.handle_get("", str(Path(tempfile.gettempdir()) / "khong-co-company-info.json")), (200, {"available": False}))
        for data in ("{oops", {"accounts": "x", "customers": []}, {"accounts": [{"id": 1, "lines": []}], "customers": []}):
            with self.subTest(data=data), self.assertRaises(served.InfoError) as caught:
                served.handle_get("", self.write(data))
            self.assertEqual((caught.exception.status, caught.exception.code), (503, "COMPANY_INFO_UNAVAILABLE"))
        with self.assertRaises(served.InfoError) as caught:
            served.handle_get("x=1", self.write({}))
        self.assertEqual(caught.exception.status, 400)

    def test_snapshot_from_job_is_served(self):
        snapshot = job.build(CUSTOMERS, ACCOUNTS)
        status, body = served.handle_get("", self.write(snapshot))
        self.assertEqual(status, 200)
        self.assertTrue(body["available"])
        self.assertEqual(body["read_at"], snapshot["runner"]["created_at"])
        self.assertEqual([item["label"] for item in body["accounts"]], ["VND · NGAN HANG GIA", "USD · BANK B"])
        self.assertEqual((body["customers"][0]["name"], body["customers"][0]["rows"]), ("THU A", [3, 9]))
        own = body["customers"][0]["accounts"]
        self.assertEqual([(item["beneficiary"], item["bank"], item["account"]) for item in own], [("THU A COMPANY LIMITED", "NH GIA A", "111")])
        self.assertNotIn("lines", own[0])

    def test_old_snapshot_without_own_accounts_still_served(self):
        snapshot = job.build(CUSTOMERS, ACCOUNTS)
        for item in snapshot["customers"]:
            del item["accounts"]
        _, body = served.handle_get("", self.write(snapshot))
        self.assertEqual([item["accounts"] for item in body["customers"]], [[], [], [], []])
        snapshot["customers"][0]["accounts"] = "x"
        with self.assertRaises(served.InfoError):
            served.handle_get("", self.write(snapshot))

    def test_route_goes_through_api_without_db(self):
        runner = Mock()
        args = {"port": 8780, "host": "127.0.0.1", "actor": "nguoi-thu"}
        with patch.dict(os.environ, {"WEBDEBIT_COMPANY_INFO_PATH": self.write(job.build(CUSTOMERS, ACCOUNTS))}):
            status, body = api.handle("GET", "/api/v7/company-info", {"Host": "127.0.0.1:8780"}, b"", runner, **args)
        self.assertEqual((status, body["counts"]["accounts"]), (200, 2))
        runner.run.assert_not_called()
        self.assertEqual(api.ASSETS["/thong-tin-cty.html"][0], "thong-tin-cty.html")


if __name__ == "__main__":
    unittest.main()
