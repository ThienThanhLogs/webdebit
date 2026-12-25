"""Công cụ tầng A của bot Zalo (ZALO-BOT-01 Phần 3): đọc API giả qua lớp chỉ GET thật, giữ quyền theo trang, gửi chữ nghiệp vụ
theo Q5 nới (5/12/2026) mà bỏ chữ tự do, cắt kết quả dài. Dữ liệu là dữ liệu giả."""

import datetime as dt
import io
import json
import sys
import tempfile
import unittest
import urllib.parse
from pathlib import Path
from unittest import mock
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from zalo_bot import man, model, tools, verify, webapi  # noqa: E402
from zalo_bot.config import User  # noqa: E402

VN = ZoneInfo("Asia/Ho_Chi_Minh")
NOW = dt.datetime(2026, 11, 22, 15, 0, tzinfo=VN).timestamp()
ADMIN = User("1111", "chu@example.com", "admin")
STAFF = User("2222", "nv@example.com", "user")

DATA = {
    "/api/v7/customers": {"customers": [
        {"id": 7, "name": "KHACH A - SR", "display_name": "Khách A", "status": "active", "commodity": "Sầu riêng", "transport_mode": "CANG"},
        {"id": 8, "name": "KHACH A2", "status": "active", "commodity": "Dừa", "transport_mode": None, "aliases": ["Khách Á hai"]},
        {"id": 9, "name": "KHACH B", "status": "active", "commodity": "Dừa"}]},
    "/api/v7/dashboard": {"as_of": "2026-11-22", "receivable": {"total_vnd": "1234567890", "customers": 3},
                          "top_debtors": [{"customer_id": 7, "name": "Khách A", "outstanding_vnd": "350000000", "truong_moi_cua_api": "bí mật"}],
                          "today": {"trips": 4, "receipts": 1, "received_vnd": "45000", "by_actor": [{"actor": "nv@example.com"}]}},
    "/api/v7/dashboard/debt": {"as_of": "2026-11-22", "summary": {"overdue_vnd": "120500000", "overdue_customers": 1},
                               "due_tiers": [{"tier": "not_due", "receivable_vnd": "229500000"}], "this_month": {"received_vnd": "45000"},
                               "customers": [{"customer_id": 7, "outstanding_vnd": "350000000", "overdue_vnd": "120500000",
                                              "tiers_vnd": ["229500000", "0", "120500000", "0", "0"], "oldest_open_month": "2026-08-01",
                                              "last_receipt_date": "2026-11-02", "pay_days": 20, "risk": "high",
                                              "months": [{"month": "2026-08-01", "outstanding_vnd": "120500000"}]}]},
    "/api/v7/ledger?customer=9": {"total_outstanding_vnd": "0", "months": [], "trips": [], "receipts": [], "adjustments": []},
    "/api/v7/ledger?customer=7": {
        "total_outstanding_vnd": "350000000", "months": [{"month": "2026-10-01", "outstanding_vnd": "100000000", "charges_vnd": "100000000"}],
        "trips": [{"id": 31, "container": "MAUU1000101", "booking": "BKG777", "origin": "Kho riêng", "destination": "Cửa khẩu",
                   "event_date": "2026-10-03", "amount_vnd": "100000000", "note": "ghi chú riêng", "shipper": "X"},
                  {"container": "MAUU1000102", "event_date": "2026-11-01", "amount_vnd": "250000000"}],
        "receipts": [{"pid": 5, "date": "2026-10-20", "amount_vnd": "45000", "reference": "STK 0123456789", "void_reason": None}],
        "adjustments": [], "legacy_rows": [{"display": "chữ thô"}], "sheet_sync": {"x": 1},
        "month_locks": [{"month": "2026-10-01", "locked": True}, {"month": "2026-11-01", "locked": False}],
        "today_month": "2026-12-01"},
    "/api/v7/ledger?customer=8": {"total_outstanding_vnd": "3300000", "months": [], "receipts": [], "adjustments": [], "trips": [
        {"id": 41, "month": "2026-11-01", "event_date": "2026-11-05", "container": "TESU 2000201", "status": "confirmed",
         "is_missing_price": False, "amount_vnd": "3300000", "origin": "Kho riêng"},
        {"id": 42, "month": "2026-11-01", "event_date": "2026-11-06", "container": "TESU2000202", "status": "confirmed",
         "is_missing_price": True, "amount_vnd": None},
        {"id": 43, "month": "2026-11-01", "event_date": "2026-11-07", "container": "TESU2000203", "status": "pending_review",
         "is_missing_price": True, "amount_vnd": None}]},
    "/api/v7/containers/find?q=TESU2000201": {"query": "TESU2000201", "more": False, "items": [
        {"customer_id": 8, "debt_month": "2026-11-01", "date": "2026-11-05", "container": "TESU2000201", "origin": "Kho riêng",
         "destination": "Cửa khẩu", "source": "web"}]},
    "/api/v7/containers/find?q=0020": {"query": "0020", "more": True, "items": [
        {"customer_id": 8, "debt_month": "2026-11-01", "date": "2026-11-06", "container": "TESU2000202", "source": "web"},
        {"customer_id": 8, "debt_month": "2026-11-01", "date": "2026-11-07", "container": "TESU2000203", "source": "pending"},
        {"customer_id": 9, "debt_month": "2026-10-01", "date": "2026-10-09", "container": "MAUU0020999", "source": "legacy"},
        {"customer_id": 9, "debt_month": "2026-11-01", "date": "2026-11-02", "container": "MAUU0020777", "source": "web"}]},
    "/api/v7/ledger/events?customer=7": {"events": [
        {"id": 1, "kind": "trip", "label": "Thêm chuyến", "actor": "nv@example.com", "actor_name": "Nhân viên", "at": "2026-11-20T09:00:00+07:00",
         "before": {"note": "a"}, "after": {"amount_vnd": "1"}},
        {"id": 3, "kind": "trip_edit", "label": "Sửa chuyến", "actor": "nv@example.com", "actor_name": "Nhân viên",
         "at": "2026-11-21T09:00:00+07:00", "before": {"trip": {"id": 31, "field": "note", "value": "gọi 0901 234 567"}},
         "after": {"trip": {"id": 31, "field": "note", "value": "chữ mới"}}},
        {"id": 4, "kind": "trip_edit", "label": "Sửa chuyến", "actor_name": "Máy", "at": "2026-11-21T10:00:00+07:00",
         "before": {"trip": {"id": 31, "field": "container", "value": "MAUU1000100"}},
         "after": {"trip": {"id": 31, "field": "container", "value": "MAUU1000101"}}},
        {"id": 2, "kind": "receipt", "label": "Thu", "actor_name": "Máy", "at": "2026-10-01T09:00:00+07:00"}]},
    "/api/v7/inbox": {"reconcile": {"checked_at": "2026-11-22T10:05:00+07:00", "counts": {"KHOP": 2, "LECH_TONG": 1}, "matched_ids": [7],
                                    "customers": [{"customer_id": 9, "status": "LECH_TONG", "reason": "HELD", "sheet_total_vnd": "45000",
                                                   "web_total_vnd": "0", "difference_vnd": "45000", "hints": ["chữ"]}]},
                      "books": [{"customer_id": 7, "receipts": {"items": ["chữ"]}}]},
    "/api/v7/receipt-book?month=2026-11-01": {"as_of": "2026-11-22", "summary": {"total_vnd": "45000", "count": 1},
                                              "days": [{"date": "2026-11-02", "total_vnd": "45000", "rows": [
                                                  {"pid": 5, "customer_id": 7, "name": "Khách A", "amount_vnd": "45000", "note": "chữ", "method": "CK"}]}]},
    "/api/v7/zalo/conversations?q=Kh%C3%A1ch+A": {"total": 1, "conversations": [
        {"conversation_id": "ab" * 32, "display_name": "Khách A", "is_group": True, "message_count": 12, "last_message_at": 1795316400000}]},
    "/api/v7/cash-chat": {"from": "2026-11-15", "to": "2026-11-22", "totals": {"thu_vnd": 45000, "chi_vnd": 0, "ung_vnd": 0},
                          "items": [{"direction": "thu", "amount_vnd": 45000, "status": "MATCHED", "target": {"kind": "so", "id": 7, "label": "Khách A"},
                                     "day": "2026-11-20", "text": "ck 45k", "sender_name": "Người gửi", "image": "x.jpg"},
                                    {"direction": "ung", "amount_vnd": 5000, "status": "OPEN", "target": {"kind": "tai_xe", "id": 3, "label": "Tài xế Tư"},
                                     "day": "2026-11-21"}],
                          "counts": {"MATCHED": 1, "Tên lạ": "x"}},
    # Ma trận Công nợ theo tháng: tháng → phần nợ phát sinh tháng đó còn chưa thu, chuỗi số như API; tháng 12 chưa tới vẫn có ô 0.
    "/api/v7/receivables/matrix?year=2026": {"as_of": "2026-11-22", "year": 2026, "customers": [
        {"customer_id": 7, "name": "KHACH A - SR", "months": {str(m): ("0" if m < 8 or m == 12 else str(m * 10000000)) for m in range(1, 13)},
         "total_year_vnd": "380000000", "total_all_vnd": "350000000", "oldest_open_month": "2026-08-01"}]},
    # Hứa trả, báo chuyển (contact_mark qua _mark_json): status do sổ chấm; ghi chú, trích tin nhắn là chữ tự do.
    "/api/v7/marks?customer=7": {"marks": [
        {"id": 3, "customer_id": 7, "kind": "promise", "amount_vnd": "50000000", "on_date": "2026-11-15", "status": "missed",
         "paid_vnd": "20000000", "note": "hẹn qua điện thoại", "message_excerpt": "để tuần sau", "created_on": "2026-11-10"},
        {"id": 2, "customer_id": 7, "kind": "promise", "amount_vnd": "30000000", "on_date": "2026-10-20", "status": "kept",
         "paid_vnd": "30000000", "created_on": "2026-10-15"},
        {"id": 1, "customer_id": 7, "kind": "paid_claim", "amount_vnd": "10000000", "on_date": "2026-10-01", "status": "received",
         "receipt_pid": "P-1"}]},
    "/api/v7/marks?customer=8": {"marks": [
        {"id": 5, "customer_id": 8, "kind": "promise", "amount_vnd": "3300000", "on_date": "2026-11-20", "status": "missed",
         "paid_vnd": "0", "created_on": "2026-11-18"},
        {"id": 4, "customer_id": 8, "kind": "promise", "amount_vnd": "1000000", "on_date": "2026-11-12", "status": "cancelled",
         "paid_vnd": "0", "cancelled_at": "2026-11-11T08:00:00+07:00"}]},
    "/api/v7/marks?customer=9": {"marks": []},
    # KHÁCH A: hai chuyến tháng 10 (một chờ kiểm), một chuyến booking lệch ngày mà ngày web sang tháng 11; dòng cuối là chủ hàng chưa có sổ.
    "/api/v7/report/month?month=2026-10": {"month": "2026-10", "state": "ok", "customers": [
        {"name": "Khách A", "book_id": 7, "commodity": "Dừa", "web": 2, "web_chua": 0, "rows": [
            {"cont": "X1", "web": {"date": "2026-10-03", "status": "confirmed"}}, {"cont": "X2", "web": {"date": "2026-10-09", "status": "pending_review"}},
            {"cont": "X3", "web": {"date": "2026-11-01", "status": "confirmed"}}]},
        {"name": "KHACH B", "book_id": 9, "commodity": None, "web": 3, "web_chua": 1, "rows": [
            *({"cont": f"Y{n}", "web": {"date": f"2026-10-1{n}", "status": None}} for n in range(3)), {"cont": "Y9", "web": None}]},
        {"name": None, "owner": "CHU LA", "book_id": None, "web": 0, "web_chua": 2, "rows": [{"cont": "Z1", "web": None}, {"cont": "Z2", "web": None}]}]},
    "/api/v7/report/month?month=2026-09": {"error": "x"},
    # COT-PHU-PHI-02: loại phụ phí kèm số chuyến, số sổ đang dùng; events là nhật ký sửa loại (người sửa, trước → sau).
    "/api/v7/admin/fee-types": {"fee_types": [
        {"id": 1, "name": "Nâng hạ", "kind": "service", "sign": "positive", "system_key": None, "active": True, "sort": 1, "trips": 40, "books": 6},
        {"id": 2, "name": "Phí cảng", "kind": "pass_through", "sign": "any", "active": True, "sort": 2, "trips": 12, "books": 3},
        {"id": 3, "name": "Giảm trừ cũ", "kind": "service", "sign": "negative", "active": False, "sort": 3, "trips": 0, "books": 0}],
        "events": [{"id": 9, "actor": "nv@example.com", "fee_type_id": 1, "before": {"name": "Nâng"}, "after": {"name": "Nâng hạ"}}]},
    "/api/v7/doixe?thang=2026-11-01": {"nguoi": [{"id": 3, "ten": "Tài xế Tư", "vai": "tai_xe", "so_du_vnd": "5000"}],
                                       "xe": [{"id": 5, "bien_so": "99C-11111", "nhom": "dau_keo", "chang": 2, "chua_phi": 0},
                                              {"id": 4, "bien_so": "99C-00000", "nhom": "dau_keo", "chang": 6, "chua_phi": 1}]},
    "/api/v7/doixe/bang-ke?thang=2026-11-01": {"cong_no_vnd": "7000", "dong": [{"tai_xe": "Tài xế Tư", "so_xe": "99C-00000"}]},
    "/api/v7/activity": {"day": "2026-11-22", "total": 2, "events": [
        {"customer_id": 7, "customer": "Khách A", "kind": "trip", "actor": "nv@example.com", "actor_name": "Nhân viên", "at": "2026-11-22T09:00+07:00"},
        {"customer_id": 7, "customer": "Khách A", "kind": "receipt", "actor_name": None, "at": "2026-11-22T10:00+07:00"}]},
    "/api/v7/nhat-ky": {"days": {"2026-11-22": {"changes": [["#1", "Tên PR", "web", 1, 1, 1, "09:00"], ["#2", "PR khác", "web", 1, 1, 1, "10:00"]],
                                                "headline": "Hai thay đổi"}}},
    # THEO-DOI-01: thẻ việc giả; giờ là giây epoch (updated, started), done_at là chuỗi giờ VN như bảng lưu.
    "/api/v7/admin/viec": {"checked_at": "2026-11-22T14:55:00+07:00", "error": None, "cards": [
        {"id": "a1", "title": "Việc đã lên cũ", "col": "xong", "lane": "so-khach", "updated": 1795000000, "done_at": "2026-11-20 10:00",
         "prs": [{"n": 801, "state": "merged", "title": "PR cũ"}], "tech": "chi tiết kỹ thuật riêng", "log": [[1, "Máy", "Thêm"]]},
        {"id": "a2", "title": "Việc đang làm", "summary": "Người dùng thấy một nút mới", "col": "dang", "lane": "bao-cao",
         "updated": 1795300000, "started": 1795290000, "done_at": None, "prs": [{"n": 812, "state": "draft", "title": "x"}],
         "files": {"truoc": "/anh.png"}},
        {"id": "a3", "title": "Chọn cách xếp bảng", "note": "Xếp theo nợ hay theo tên", "col": "quyet", "lane": "he-thong",
         "updated": 1795100000, "done_at": None, "prs": []},
        {"id": "a4", "title": "Việc đã lên mới", "col": "xong", "lane": "doi-xe", "updated": 1795200000, "done_at": "2026-11-22 09:30",
         "prs": [{"n": 815, "state": "merged", "title": "y"}, {"n": 816, "state": "la", "title": "z"}]},
        {"id": "a5", "title": "Thẻ cột lạ", "col": "khong_co", "prs": []}]},
    # QUYEN-02 + LAN-VAO-01: login là email giả; tên chưa đặt thì bot dùng phần trước @.
    "/api/v7/admin/users": {"configured": True, "seen_since": "2026-11-20", "users": [
        {"login": "chu@example.com", "name": "Chủ", "role": "admin", "me": True, "online": False, "last_seen": "2026-11-21T08:00:00+07:00"},
        {"login": "ketoan@example.com", "name": None, "role": "user", "me": False, "online": True, "last_seen": "2026-11-22T14:58:00+07:00"},
        {"login": "moi@example.com", "name": "Người mới", "role": "user", "me": False, "online": False, "last_seen": None},
        {"login": "nv@example.com", "name": "Nhân viên", "role": "user", "me": False, "online": False,
         "last_seen": "2026-11-22T07:10:00+07:00"}]},
}


class Opener:
    def __init__(self):
        self.calls = []

    def open(self, request, timeout=None):
        self.calls.append((request.get_method(), request.full_url))
        parts = urllib.parse.urlsplit(request.full_url)
        key = parts.path + (f"?{parts.query}" if parts.query else "")
        if key not in DATA:
            raise AssertionError(f"API giả không có {key}")
        return io.BytesIO(json.dumps(DATA[key]).encode("utf-8"))


class ToolTests(unittest.TestCase):
    def setUp(self):
        tools.reset_cache()
        self.opener = Opener()
        self.api = webapi.WebApi(opener=self.opener)

    def ctx(self, user=ADMIN):
        return tools.Context(self.api, user, now=NOW, link_base="https://web.example")

    def run_tool(self, name, args, user=ADMIN):
        return tools.run(self.ctx(user), name, args)

    def test_staff_only_get_the_six_user_pages_tools(self):
        staff = {tool.name for tool in tools.for_role("user")}
        self.assertEqual(len(staff), 18)                  # thêm cont nhiều khách, khoảng thời gian, tổng nợ cuối tháng, số cont từng khách
        self.assertIn("tra_tai_lieu", staff)
        self.assertIn("no_cuoi_thang", staff)             # TONG-NO-THANG-01: số cả công ty như Tổng quan, mọi login xem được
        self.assertFalse(staff & {"viec_da_lam", "may_chay", "doi_xe", "thu_chi", "nhat_ky_web", "viec_can_lam", "viec_web",
                                  "nguoi_dung_web", "loai_phu_phi", "chi_tiet_viec"})
        self.assertEqual(len(tools.for_role("admin")), 28)
        self.assertNotIn("doi_soat", tools.BY_NAME)       # WEB-CHINH-01: thôi đối chiếu Sheet sổ nợ từ 1/12/2026
        for tool in tools.TOOLS:
            schema = tool.schema()["input_schema"]
            self.assertEqual((schema["type"], schema["additionalProperties"]), ("object", False))
            self.assertTrue(set(schema["required"]) <= set(schema["properties"]))
        self.assertEqual(self.run_tool("thu_chi", {}, user=STAFF), ({"loi": "khong_co_cong_cu_nay"}, True))
        self.assertEqual(self.run_tool("xoa_so", {}), ({"loi": "khong_co_cong_cu_nay"}, True))
        self.assertEqual(self.opener.calls, [])

    def test_find_customer_without_accents_and_ask_back_when_several_match(self):
        result, error = self.run_tool("tim_khach", {"ten": "khach a"})
        self.assertFalse(error)
        self.assertEqual([row["khach_id"] for row in result["khach"]], [7, 8])
        self.assertIn("goi_y", result)
        self.assertEqual(self.run_tool("tim_khach", {"ten": "khách á hai"})[0]["khach"][0]["khach_id"], 8)

    def test_containers_per_customer_count_like_the_month_report(self):
        result, error = self.run_tool("so_cont_khach", {"thang": "2026-10"})
        self.assertFalse(error)
        self.assertEqual([(row["khach_id"], row["so_cont"], row["so_cont_cho_kiem"]) for row in result["khach"]], [(9, 3, 0), (7, 2, 1)])
        self.assertEqual((result["so_khach"], result["tong_so_cont"], result["so_cont_booking_chua_vao_so"]), (2, 5, 3))
        said = "{t1.so_khach} khách, {t1.tong_so_cont} cont"   # lời dặn của công cụ bảo mở đầu bằng hai số này: chỗ trống phải điền được
        self.assertEqual(model.check_draft(said, [result]), ("2 khách, 5 cont", []))
        short = self.run_tool("so_cont_khach", {"thang": "2026-10", "toi_da": 1})[0]   # cắt bớt thì nói rõ còn bao nhiêu
        self.assertEqual((len(short["khach"]), short["so_khach_con_lai"], short["so_cont_con_lai"], short["tong_so_cont"]), (1, 1, 2, 5))
        one = self.run_tool("so_cont_khach", {"thang": "2026-10", "khach_id": 7})[0]
        self.assertEqual((one["ten"], one["so_cont"], one["so_cont_cho_kiem"]), ("Khách A", 2, 1))
        self.assertEqual(self.run_tool("so_cont_khach", {"thang": "2026-10", "khach_id": 8})[0]["so_cont"], 0)   # khách không có chuyến
        self.assertEqual(self.run_tool("so_cont_khach", {"thang": "2026-09"}), ({"loi": "khong_co_bao_cao_thang"}, True))
        self.assertEqual(self.run_tool("so_cont_khach", {"toi_da": 0}), ({"loi": "toi_da_sai"}, True))

    def test_trips_of_one_day(self):
        """16/12/2026, WeChat "hôm qua có chuyến nào": bot đáp "Chưa tra được chuyến theo từng ngày"."""
        result, error = self.run_tool("so_cont_khach", {"ngay": "2026-10-09"})
        self.assertFalse(error)
        self.assertEqual((result["ngay"], result["so_khach"], result["tong_so_cont"]), ("2026-10-09", 1, 1))
        self.assertNotIn("thang", result)
        self.assertEqual(result["khach"][0]["chuyen"], [{"container": "X2", "cho_kiem": True}])
        self.assertEqual(model.check_draft("{t1.ngay}: {t1.khach.0.ten}, cont {t1.khach.0.chuyen.0.container}", [result]),
                         ("09/10/2026: Khách A, cont X2", []))
        self.assertEqual(self.run_tool("so_cont_khach", {"ngay": "2026-10-20"})[0]["khach"], [])
        self.assertEqual(self.run_tool("so_cont_khach", {"ngay": "2026-10-09", "khach_id": 9})[0]["so_cont"], 0)
        self.assertEqual(self.run_tool("so_cont_khach", {"ngay": "2026-10-9"}), ({"loi": "ngay_sai"}, True))
        self.assertNotIn("chuyen", self.run_tool("so_cont_khach", {"thang": "2026-10"})[0]["khach"][0])   # cả tháng: chỉ số đếm

    def test_day_log_counts_every_customer_and_person(self):
        """16/12/2026, WeChat "hqa đã điền khách nào": ngày có 72 thao tác, bot chỉ đọc 30 nên kể thiếu khách."""
        many = [{"customer_id": n % 35 + 1, "customer": f"Sổ {n % 35 + 1}", "kind": "paste", "actor_name": "An" if n % 2 else "Máy (theo Sheet)" if n % 3 else None,
                 "at": "2026-11-22T09:00+07:00"} for n in range(72)]
        with mock.patch.dict(DATA, {"/api/v7/activity": {"day": "2026-11-22", "total": 72, "events": many}}):
            result = self.run_tool("viec_da_lam", {})[0]
        self.assertEqual((result["so_khach"], len(result["theo_khach"]), sum(row["so_viec"] for row in result["theo_khach"])), (35, 35, 72))
        self.assertEqual(result["theo_khach"][0], {"khach_id": 1, "ten": "Sổ 1", "so_viec": 3})
        self.assertEqual(result["theo_nguoi"], [{"ten": "An", "so_viec": 36}, {"ten": "Máy (theo Sheet)", "so_viec": 24}, {"ten": "Máy", "so_viec": 12}])
        self.assertEqual((result["so_viec_nguoi_lam"], result["so_viec_may_lam"]), (36, 36))   # máy có tên vẫn là máy
        self.assertEqual(result["thao_tac"][-1], {"con_lai": 42})

    def test_leftover_counts_follow_the_customers_the_answer_lists(self):
        """16/12/2026: công cụ đưa 10 khách, bot kể 9 rồi chép "Còn 2 khách, 2 cont" của công cụ; đúng là 3 khách, 3 cont."""
        rows = [{"khach_id": n, "ten": f"Sổ {'ABCDE'[n]}", "so_cont": 9 - n} for n in range(5)]
        result = {"so_khach": 7, "tong_so_cont": 38, "khach": rows, "so_khach_con_lai": 2, "so_cont_con_lai": 3}
        listed = "\n".join(f"{{t1.khach.{n}.ten}} – {{t1.khach.{n}.so_cont}} cont" for n in range(4))
        text, problems = model.check_draft(listed + "\nCòn {t1.so_khach_con_lai} khách, {t1.so_cont_con_lai} cont.", [result])
        self.assertEqual((text.splitlines()[-1], problems), ("Còn 3 khách, 8 cont.", []))
        self.assertEqual(model.check_draft(listed + "\nCòn 3 khách nữa.", [result])[1], [])
        for typed, right in (("Còn 2 khách nữa.", "Còn 3 khách nữa."), ("4 khách còn lại mỗi khách 1 cont.", "3 khách còn lại mỗi khách 1 cont.")):
            text, problems = model.check_draft(f"{listed}\n{typed}", [result])   # số model đếm nhẩm: bot thay bằng phép trừ
            self.assertEqual((text.splitlines()[-1], problems), (right, []))
        other = listed + "\n5 khách đi từ 5 cont trở lên. Còn 2 khách dưới 5 cont."    # không phải "số khách chưa kể": giữ nguyên
        self.assertTrue(model.check_draft(other, [result])[0].endswith("5 khách đi từ 5 cont trở lên. Còn 2 khách dưới 5 cont."))
        named = listed + "\nCòn 3 khách, có {t1.khach.4.ten}."          # tên kể sau chữ "còn" là của phần còn lại
        self.assertEqual(model.check_draft(named, [result])[1], [])
        self.assertEqual(result["so_khach_con_lai"], 2)                 # kết quả gốc giữ nguyên cho màn và câu sau
        one = "Nhiều nhất {t1.khach.0.ten}. Còn {t1.so_khach_con_lai} khách không lên bảng."   # không phải danh sách: giữ số của công cụ
        self.assertEqual(model.check_draft(one, [result]), ("Nhiều nhất Sổ A. Còn 2 khách không lên bảng.", []))

    def test_a_list_that_drops_its_last_customers_names_them(self):
        """16/12/2026: "12 khách, 20 cont" rồi chỉ kể 11 khách, hai lần liền. Bot tự thêm tên khách bị rớt."""
        rows = [{"khach_id": n, "ten": f"Sổ {'ABCDEFG'[n]}", "so_cont": 9 - n} for n in range(7)]
        result = {"so_khach": 7, "tong_so_cont": 42, "khach": rows, "so_khach_con_lai": 0, "so_cont_con_lai": 0}

        def said(count, head="{t1.so_khach} khách:", mark=""):
            lines = [f"{mark and f'{n + 1}. '}{{t1.khach.{n}.ten}} – {{t1.khach.{n}.so_cont}} cont" for n in range(count)]
            text, problems = model.check_draft("\n".join([head, *lines]), [result])
            self.assertEqual(problems, [])
            return text.splitlines()[-1]

        self.assertEqual(said(6), "Sổ G – 3 cont")                      # bù đúng khuôn của dòng trên
        self.assertEqual(said(5, "Có 7 khách:"), "Sổ G – 3 cont")
        self.assertEqual(said(6, mark="1"), "Còn 1 khách: Sổ G.")       # dòng có số gõ tay (số thứ tự): không chép khuôn được
        self.assertEqual(said(7), "Sổ G – 3 cont")                      # kể đủ: không thêm gì
        self.assertEqual(said(4), "Sổ D – 6 cont")                      # kể vài khách đầu theo câu hỏi, không phải kể rớt
        self.assertEqual(said(6, "Khách đi từ 4 cont:"), "Sổ F – 4 cont")   # không nói tổng số khách thì không có gì để lệch

    def test_vat_of_a_book_follows_the_last_mark_before_the_month(self):
        marks = [{"from_month": "2026-10-01", "base": "price", "rate_pct": 8}, {"from_month": "2026-12-01", "base": "price", "rate_pct": 8},
                 {"from_month": "2026-12-01", "base": "none", "rate_pct": 8}]
        self.assertEqual([tools._vat({"vat": marks}, month)["vat"] for month in ("2026-09", "2026-10", "2026-11", "2026-12")], ["không", "có", "có", "không"])
        self.assertEqual(tools._vat({"vat": marks}, "2026-11"), {"vat": "có", "vat_tinh": "trên đơn giá", "vat_pct": 8, "vat_tu_thang": "2026-10"})
        chosen = [*marks, {"from_month": "2027-01-01", "base": "custom", "rate_pct": 10, "price": True, "other": False, "except": [3]}]
        self.assertEqual(tools._vat({"vat": chosen}, "2027-02"), {"vat": "có", "vat_tinh": "trên các khoản đã chọn ở hộp VAT",
                                                                  "vat_pct": 10, "vat_tu_thang": "2027-01"})   # VAT-SO-03
        self.assertEqual((tools._vat({"vat": []}, "2026-11"), tools._vat({}, "2026-11")), ({"vat": "không"}, {}))   # thiếu trường thì không nói

    def test_debt_answer_carries_money_and_link_without_sheet_status(self):
        result, error = self.run_tool("no_khach", {"khach_id": 7})
        self.assertFalse(error)
        self.assertEqual((result["no_vnd"], result["qua_han_vnd"], result["ten"]), ("350000000", "120500000", "Khách A"))
        self.assertEqual(result["link"], "https://web.example/so-khach-v7-live.html?customer=7")
        self.assertEqual(result["du_lieu_luc"], "2026-11-22T15:00+07:00")
        self.assertNotIn("doi_soat", result)
        self.assertFalse(any(url.endswith("/api/v7/inbox") for _, url in self.opener.calls))

    def test_debt_by_month_comes_as_rows_so_a_bar_chart_can_be_built(self):
        """Câu "vẽ biểu đồ nợ theo tháng" (hỏi thử trên hao 7/12/2026): bảng tháng → số không thành dòng nên `dung_man` báo
        `khong_co_truong «thang»`. `no_tung_thang` mang cùng số theo dòng, tháng 1 tới tháng hiện tại; tháng chưa tới không có."""
        result, error = self.run_tool("no_theo_thang", {"khach_id": 7})
        self.assertFalse(error)
        self.assertEqual(result["theo_thang_vnd"]["9"], "90000000")
        rows = result["no_tung_thang"]
        self.assertEqual([row["thang"] for row in rows], [f"2026-{m:02d}" for m in range(1, 12)])
        self.assertEqual(rows[8], {"thang": "2026-09", "con_no_vnd": "90000000"})
        self.assertEqual(rows[0]["con_no_vnd"], "0")
        self.assertEqual(verify.fill("Nợ của tháng 9 còn {t1.no_tung_thang.8.con_no_vnd}, tính từ {t1.no_tung_thang.8.thang}.",
                                     [result])[0], "Nợ của tháng 9 còn 90.000.000 đ, tính từ 09/2026.")
        screen, _ = man.build({"loai": "cot", "tieu_de": "Nợ còn của từng tháng", "nguon": "t1.no_tung_thang",
                               "cot": [{"truong": "thang", "nhan": "Tháng"}, {"truong": "con_no_vnd", "nhan": "Còn nợ"}]}, [result])
        self.assertEqual(screen["cot"], [{"nhan": "Tháng", "kieu": "ngay"}, {"nhan": "Còn nợ", "kieu": "tien"}])
        self.assertEqual(screen["dong"][7:], [["08/2026", 80000000], ["09/2026", 90000000], ["10/2026", 100000000],
                                              ["11/2026", 110000000]])
        self.assertTrue(screen["nguon"].startswith("Công nợ theo tháng · dữ liệu lúc"))

    def test_debt_by_month_without_the_customer_in_the_matrix_has_no_rows(self):
        result, error = self.run_tool("no_theo_thang", {"khach_id": 9})
        self.assertFalse(error)
        self.assertIsNone(result["no_tung_thang"])

    def test_missed_promises_carry_the_customer_name_so_one_table_joins_several_customers(self):
        """Câu "khách nào hứa trả mà quá hẹn" (hỏi thử trên hao 7/12/2026): bot gọi `hua_tra` cho từng khách tới trần 8 lần tra.
        `hua_lo_hen` chỉ giữ lời hứa sổ chấm `missed`, mỗi dòng có tên khách; vài lần tra ghép thành một bảng."""
        first, error = self.run_tool("hua_tra", {"khach_id": 7})
        self.assertFalse(error)
        self.assertEqual(first["hua_lo_hen"], [{"ten": "Khách A", "on_date": "2026-11-15", "amount_vnd": "50000000", "paid_vnd": "20000000"}])
        self.assertNotIn("note", first["hua_va_bao_chuyen"][0])
        self.assertNotIn("message_excerpt", first["hua_va_bao_chuyen"][0])
        second, _ = self.run_tool("hua_tra", {"khach_id": 8})
        self.assertEqual([row["amount_vnd"] for row in second["hua_lo_hen"]], ["3300000"])     # lời hứa đã hủy không vào
        none, _ = self.run_tool("hua_tra", {"khach_id": 9})
        self.assertEqual(none["hua_lo_hen"], [])
        screen, _ = man.build({"loai": "bang", "tieu_de": "Hứa trả đã lỡ hẹn", "nguon": ["t1.hua_lo_hen", "t2.hua_lo_hen"],
                               "cot": [{"truong": "ten", "nhan": "Khách"}, {"truong": "on_date", "nhan": "Hẹn trả"},
                                       {"truong": "amount_vnd", "nhan": "Hứa trả"}, {"truong": "paid_vnd", "nhan": "Đã về trong hạn"}]},
                              [first, second])
        self.assertEqual([cell["kieu"] for cell in screen["cot"]], ["chu", "ngay", "tien", "tien"])
        self.assertEqual(screen["dong"][0], ["Khách A", "15/11/2026", 50000000, 20000000])
        self.assertEqual(screen["dong"][1], ["KHACH A2", "20/11/2026", 3300000, 0])

    def test_price_rate_rows_go_on_screen_with_their_place_names(self):
        """Màn bảng giá (hỏi thử trên hao 7/12/2026): `dung_man` báo «location» không lên màn được. Nơi của dòng giá là chữ
        nghiệp vụ như `origin`, nên lên màn và trích được."""
        self.assertEqual(verify.field_kind("location"), "name")
        result = {"trang": "Sổ khách: Bảng giá", "bang_gia": [{"valid_from": "2026-10-01", "rates": [
            {"location": "Kho riêng", "destination": "Cửa khẩu", "tier": "a", "unit_price_vnd": "4500000"},
            {"location": "Kho hai", "destination": "Cảng", "tier": "b", "unit_price_vnd": "5200000"}]}]}
        screen, _ = man.build({"loai": "bang", "tieu_de": "Bảng giá", "nguon": "t1.bang_gia.0.rates",
                               "cot": [{"truong": "location", "nhan": "Nơi lấy"}, {"truong": "destination", "nhan": "Nơi đến"},
                                       {"truong": "unit_price_vnd", "nhan": "Đơn giá"}]}, [result])
        self.assertEqual(screen["dong"], [["Kho riêng", "Cửa khẩu", 4500000], ["Kho hai", "Cảng", 5200000]])

    def test_fee_types_page_without_its_edit_history(self):
        """Trang Loại phụ phí (đối chiếu menu 7/12/2026: trang quản lý duy nhất bot chưa đọc được). Chỉ quản lý, như trang."""
        result, error = self.run_tool("loai_phu_phi", {})
        self.assertFalse(error)
        self.assertEqual((result["so_loai"], result["so_dang_dung"]), (3, 2))
        self.assertEqual(result["loai_phu_phi"][1], {"ten": "Phí cảng", "loai": "chi hộ", "dau": "cộng hay trừ", "dang_dung": True,
                                                     "so_chuyen": 12, "so_so": 3})
        self.assertEqual([row["dau"] for row in result["loai_phu_phi"]], ["cộng", "cộng hay trừ", "trừ"])
        self.assertNotIn("events", result)
        self.assertNotIn("nv@example.com", json.dumps(result, ensure_ascii=False))
        self.assertEqual(self.run_tool("loai_phu_phi", {}, user=STAFF), ({"loi": "khong_co_cong_cu_nay"}, True))
        screen, _ = man.build({"loai": "bang", "tieu_de": "Loại phụ phí", "nguon": "t1.loai_phu_phi",
                               "cot": [{"truong": "ten", "nhan": "Phụ phí"}, {"truong": "loai", "nhan": "Loại"},
                                       {"truong": "so_chuyen", "nhan": "Số chuyến"}, {"truong": "so_so", "nhan": "Số sổ"}]}, [result])
        self.assertEqual(screen["dong"][0], ["Nâng hạ", "phí dịch vụ", 40, 6])

    def test_customer_not_owing_reads_ledger_total(self):
        result, _ = self.run_tool("no_khach", {"khach_id": 9})
        self.assertEqual(result["no_vnd"], "0")

    def test_month_view_keeps_trip_text_and_drops_free_text(self):
        """Q5 nới 5/12/2026: cont, booking, nơi đi/đến, shipper của chuyến đi ra; ghi chú, số tham chiếu phiếu thì không."""
        result, _ = self.run_tool("so_khach_thang", {"khach_id": 7, "thang": "2026-10"})
        self.assertEqual(result["chuyen"], [{"id": 31, "container": "MAUU1000101", "booking": "BKG777", "origin": "Kho riêng",
                                             "destination": "Cửa khẩu", "event_date": "2026-10-03", "amount_vnd": "100000000", "shipper": "X"}])
        self.assertEqual(result["phieu_thu"], [{"pid": 5, "date": "2026-10-20", "amount_vnd": "45000"}])
        text = json.dumps(result, ensure_ascii=False)
        for secret in ("ghi chú riêng", "STK", "chữ thô"):
            self.assertNotIn(secret, text)

    def test_month_view_does_not_mention_the_machine_lock(self):
        """BO-KHOA-THANG-01: khóa tháng chỉ còn chặn máy, màn không hiện; sổ có cờ khóa thì bot cũng không kể."""
        for month in ("2026-10", "2026-11"):
            self.assertNotIn("khoa", json.dumps(list(self.run_tool("so_khach_thang", {"khach_id": 7, "thang": month})[0])))

    def test_q5_reason_and_error_are_codes_only(self):
        """Q5 (24/11/2026): lý do, lỗi gửi model chỉ khi là mã máy; chữ gõ tay thành None."""
        rows = [{"customer_id": 7, "reason": "HELD"}, {"customer_id": 8, "reason": "khách hẹn trả, gọi 0901 234 567"},
                {"customer_id": 9, "reason": "WEB_AHEAD", "error": "Traceback: kết nối hỏng"}]
        self.assertEqual(tools.compact(rows, "bao_cao_thang"), [{"customer_id": 7, "reason": "HELD"}, {"customer_id": 8, "reason": None},
                                                                {"customer_id": 9, "reason": "WEB_AHEAD"}])
        self.assertEqual(tools.compact([{"name": "dong_bo", "error": "mat_ket_noi"}, {"name": "x", "error": "lỗi lạ: xem log"}], "may_chay"),
                         [{"name": "dong_bo", "error": "mat_ket_noi"}, {"name": "x", "error": None}])

    def test_q5_forbidden_fields_never_leave(self):
        """Q5 (24/11/2026, nới 5/12/2026): vẫn không gửi số điện thoại, số tài khoản, ảnh, tin chat, ghi chú, lý do và số tham
        chiếu gõ tay, email người làm, ở công cụ nào cũng vậy."""
        forbidden = {"phone": "0901234567", "so_dien_thoai": "0901234567", "bank_account": "0123456789", "account_number": "0123456789",
                     "so_tai_khoan": "0123456789", "image": "a.jpg", "image_url": "https://x/a.jpg", "anh": "a.jpg", "text": "tin khách",
                     "message": "tin khách", "message_excerpt": "tin khách", "body": "tin khách", "note": "ghi chú", "ghi_chu": "ghi chú",
                     "void_reason": "gõ tay", "comment": "ghi chú", "email": "a@example.com", "actor": "a@example.com",
                     "reference": "STK 0123456789", "review_reason": "gõ tay", "ly_do": "gõ tay"}
        for tool in tools.KEEP:
            with self.subTest(tool=tool):
                self.assertEqual(tools.compact({**forbidden, "amount_vnd": "1000"}, tool), {"amount_vnd": "1000"})
                self.assertFalse((tools.KEEP_COMMON | tools.KEEP[tool]) & set(forbidden))

    def test_history_names_who_and_before_after_without_free_text(self):
        """Q5 nới 5/12/2026: ai sửa (tên ngắn, không email), trước → sau; ô ghi chú sửa thì chỉ biết tên ô, không có chữ."""
        result, _ = self.run_tool("lich_su_so", {"khach_id": 7})
        self.assertEqual(result["so_thao_tac"], 3)                                   # thao tác 1/10 ngoài 7 ngày
        self.assertEqual(result["thao_tac"], [
            {"id": 4, "kind": "trip_edit", "label": "Sửa chuyến", "actor_name": "Máy", "at": "2026-11-21T10:00:00+07:00",
             "before": {"trip": {"id": 31, "field": "container", "value": "MAUU1000100"}},
             "after": {"trip": {"id": 31, "field": "container", "value": "MAUU1000101"}}},
            {"id": 3, "kind": "trip_edit", "label": "Sửa chuyến", "actor_name": "Nhân viên", "at": "2026-11-21T09:00:00+07:00",
             "before": {"trip": {"id": 31, "field": "note"}}, "after": {"trip": {"id": 31, "field": "note"}}},
            {"id": 1, "kind": "trip", "label": "Thêm chuyến", "actor_name": "Nhân viên", "at": "2026-11-20T09:00:00+07:00",
             "before": {}, "after": {"amount_vnd": "1"}}])
        text = json.dumps(result, ensure_ascii=False)
        for secret in ("nv@example.com", "0901", "chữ mới"):
            self.assertNotIn(secret, text)

    def test_cell_notes_never_leave(self):
        """GHI-CHU-CHUYEN-01: ghi chú ô người dùng gõ không ra ngoài, dù nằm trong thân sổ hay trong trước → sau của Lịch sử."""
        note = {"text": "gọi 0901 trước khi thu", "by": "Nhân viên", "at": "2026-12-23T09:00:00+07:00"}
        side = {"id": 31, "field": "cell_note", "cell": "route", "value": "gọi 0901 trước khi thu"}
        book = {"trips": [{"id": 31, "amount_vnd": "1", "cell_notes": {"unit_price_vnd": note, "fee:3": note}}],
                "events": [{"id": 9, "kind": "trip_edit", "before": {"trip": {**side, "value": None}}, "after": {"trip": side}}]}
        for tool in tools.KEEP:
            with self.subTest(tool=tool):
                self.assertNotIn("0901", json.dumps(tools.compact(book, tool), ensure_ascii=False))
        self.assertEqual(tools.compact(book["events"][0], "lich_su_so")["after"], {"trip": {"id": 31, "field": "cell_note"}})

    def test_receipt_book_by_day_and_by_customer(self):
        day, _ = self.run_tool("bang_thu", {"thang": "2026-11", "ngay": "2026-11-02"})
        self.assertEqual(day["ngay"]["rows"], [{"pid": 5, "customer_id": 7, "name": "Khách A", "amount_vnd": "45000", "method": "CK"}])
        self.assertTrue(day["link"].endswith("/bang-thu.html?month=2026-11&ngay=2026-11-02"))
        mine, _ = self.run_tool("bang_thu", {"thang": "2026-11", "khach_id": 7})
        self.assertEqual(len(mine["phieu_cua_khach"]), 1)
        for result in (day, mine):   # API không gửi phần phiếu hủy, cấn trừ: bot không nói có hay không
            self.assertFalse({"so_phieu_huy", "phieu_huy", "so_can_tru", "can_tru"} & set(result))

    def test_receipt_book_tells_voided_offset_and_undated_receipts_like_the_page(self):
        """Audit bot 18/12/2026: ngày có 2 phiếu tính tiền và 1 phiếu đã hủy, Bảng thu ghi cả ba mà công cụ chỉ đưa 2 phiếu, bot đáp
        "bảng không ghi phiếu hủy". Phiếu hủy theo ngày thu ghi trên phiếu như trang (BT-02); lý do hủy gõ tay không gửi (Q5)."""
        paid = {"source": "web", "customer_id": 7, "name": "KHACH A - SR", "method": "THU TIỀN"}
        book = {"as_of": "2026-11-22", "summary": {"total_vnd": "70000", "count": 2, "undated_vnd": "9000", "undated_count": 1},
                "days": [{"date": "2026-11-16", "total_vnd": "70000", "count": 2, "rows": [
                    {**paid, "pid": 11, "date": "2026-11-16", "amount_vnd": "40000"},
                    {**paid, "pid": 12, "customer_id": 9, "name": "KHACH B", "date": "2026-11-16", "amount_vnd": "30000"}]}],
                "undated": [{**paid, "pid": None, "source": "sheet", "date": None, "amount_vnd": "9000"},
                            {**paid, "pid": None, "source": "sheet", "customer_id": 9, "name": "KHACH B", "date": None, "amount_vnd": "1"}],
                "voided": [{"pid": 13, "customer_id": 7, "name": "KHACH A - SR", "date": "2026-11-16", "amount_vnd": "25000",
                            "voided_on": "2026-11-17", "void_reason": "gõ nhầm, gọi 0901 234 567"},
                           {"pid": 14, "customer_id": 9, "name": "KHACH B", "date": "2026-11-03", "amount_vnd": "8000",
                            "voided_on": "2026-11-04", "void_reason": None}],
                "offsets": [{"id": 4, "date": "2026-11-16", "amount_vnd": "5000", "source_customer_id": 7, "source_name": "KHACH A - SR",
                             "target_customer_id": 8, "target_name": "KHACH A2"},
                            {"id": 5, "date": "2026-11-09", "amount_vnd": "6000", "source_customer_id": 9, "source_name": "KHACH B",
                             "target_customer_id": 8, "target_name": "KHACH A2"}]}
        with mock.patch.dict(DATA, {"/api/v7/receipt-book?month=2026-11-01": book}):
            day, _ = self.run_tool("bang_thu", {"thang": "2026-11", "ngay": "2026-11-16"})
            quiet, _ = self.run_tool("bang_thu", {"thang": "2026-11", "ngay": "2026-11-20"})
            mine, _ = self.run_tool("bang_thu", {"thang": "2026-11", "khach_id": 7})
            month, _ = self.run_tool("bang_thu", {"thang": "2026-11"})
        void_a = {"pid": 13, "customer_id": 7, "name": "Khách A", "date": "2026-11-16", "amount_vnd": "25000", "voided_on": "2026-11-17"}
        offset_a = {"id": 4, "date": "2026-11-16", "amount_vnd": "5000",
                    "tu": {"customer_id": 7, "name": "Khách A"}, "sang": {"customer_id": 8, "name": "KHACH A2"}}
        self.assertEqual((day["ngay"]["count"], len(day["ngay"]["rows"])), (2, 2))
        self.assertEqual((day["so_phieu_huy"], day["phieu_huy"]), (1, [void_a]), "phiếu hủy của ngày theo ngày thu trên phiếu")
        self.assertEqual((day["so_can_tru"], day["can_tru"]), (1, [offset_a]))
        self.assertNotIn("phieu_chua_ro_ngay", day)
        # Ngày không có gì: số đếm 0 là "không có", khác với thiếu khóa là "bot không đọc được".
        self.assertEqual((quiet["ngay"]["rows"], quiet["so_phieu_huy"], quiet["phieu_huy"], quiet["so_can_tru"]), ([], 0, [], 0))
        self.assertEqual((mine["so_phieu_huy"], mine["phieu_huy"], mine["can_tru"]), (1, [void_a], [offset_a]))
        self.assertEqual([row["amount_vnd"] for row in mine["phieu_chua_ro_ngay"]], ["9000"], "phiếu không rõ ngày của đúng khách đó")
        self.assertEqual((month["so_phieu_huy"], [row["pid"] for row in month["phieu_huy"]], month["so_can_tru"]), (2, [13, 14], 2))
        self.assertNotIn("phieu_chua_ro_ngay", month, "cả tháng thì số đếm và tổng đã ở tong_thang")
        self.assertEqual(month["tong_thang"]["undated_count"], 1)
        text = json.dumps([day, mine, month], ensure_ascii=False)
        for secret in ("gõ nhầm", "0901", "void_reason"):
            self.assertNotIn(secret, text)
        for words in ("phieu_huy", "so_phieu_huy", "can_tru"):
            self.assertIn(words, day["ghi_chu_bot"])
        # Bot trích được ngày hủy và số phiếu hủy bằng chỗ trống (bộ kiểm số).
        self.assertEqual(verify.fill("{t1.so_phieu_huy} phiếu đã hủy, hủy ngày {t1.phieu_huy.0.voided_on}", [day])[0],
                         "1 phiếu đã hủy, hủy ngày 17/11/2026")

    def test_receipt_book_over_a_date_range_is_added_up_in_code(self):
        """Audit bot 18/12/2026 (BOT-16, BOT-19): câu "7 ngày gần nhất thu bao nhiêu" phải tra 7 lần từng ngày rồi nhờ model cộng,
        hết trần lần tra. Một lần gọi `tu_ngay`, `den_ngay`: bot đọc các tháng dính tới, cộng tổng, đếm phiếu, ngày không thu ghi 0."""
        row = {"source": "web", "customer_id": 7, "name": "KHACH A - SR", "method": "THU TIỀN"}
        november = {"as_of": "2026-12-03", "summary": {"total_vnd": "156000", "count": 4},
                    "days": [{"date": "2026-11-30", "total_vnd": "7000", "count": 1, "rows": [{**row, "pid": 33, "date": "2026-11-30", "amount_vnd": "7000"}]},
                             {"date": "2026-11-28", "total_vnd": "50000", "count": 2, "rows": [
                                 {**row, "pid": 31, "date": "2026-11-28", "amount_vnd": "30000", "allocations": [
                                     {"month": "2026-10-01", "kind": "trip", "amount_vnd": "20000"},
                                     {"month": "2026-10-01", "kind": "fee", "amount_vnd": "4000"},
                                     {"month": "2026-11-01", "kind": "trip", "amount_vnd": "6000"}]},
                                 {**row, "pid": None, "source": "sheet", "customer_id": 9, "name": "KHACH B", "date": "2026-11-28",
                                  "amount_vnd": "20000", "book_month": "2026-09-01", "allocations": []}]},
                             {"date": "2026-11-16", "total_vnd": "99000", "count": 1, "rows": [{**row, "pid": 30, "date": "2026-11-16", "amount_vnd": "99000"}]}],
                    "voided": [{"pid": 13, "customer_id": 7, "name": "KHACH A - SR", "date": "2026-11-29", "amount_vnd": "25000", "voided_on": "2026-11-30"},
                               {"pid": 14, "customer_id": 9, "name": "KHACH B", "date": "2026-11-03", "amount_vnd": "8000", "voided_on": "2026-11-04"}],
                    "offsets": [{"id": 4, "date": "2026-11-30", "amount_vnd": "5000", "source_customer_id": 7, "source_name": "KHACH A - SR",
                                 "target_customer_id": 8, "target_name": "KHACH A2"}]}
        december = {"as_of": "2026-12-03", "summary": {"total_vnd": "12000", "count": 1},
                    "days": [{"date": "2026-12-02", "total_vnd": "12000", "count": 1, "rows": [
                        {**row, "pid": 41, "customer_id": 9, "name": "KHACH B", "date": "2026-12-02", "amount_vnd": "12000"}]}],
                    "voided": [{"pid": 21, "customer_id": 9, "name": "KHACH B", "date": "2026-12-01", "amount_vnd": "3000", "voided_on": "2026-12-02"}],
                    "offsets": []}
        span = {"tu_ngay": "2026-11-28", "den_ngay": "2026-12-03"}
        with mock.patch.dict(DATA, {"/api/v7/receipt-book?month=2026-11-01": november, "/api/v7/receipt-book?month=2026-12-01": december}):
            whole, failed = self.run_tool("bang_thu", span)
            mine, _ = self.run_tool("bang_thu", {**span, "khach_id": 7})
            day, _ = self.run_tool("bang_thu", {"thang": "2026-11", "ngay": "2026-11-28"})
        self.assertFalse(failed)
        self.assertEqual(whole["tong_khoang"], {"total_vnd": "69000", "count": 4, "so_ngay": 6, "so_ngay_co_thu": 3})
        self.assertEqual(whole["theo_ngay"], [
            {"date": "2026-12-03", "total_vnd": "0", "so_phieu": 0}, {"date": "2026-12-02", "total_vnd": "12000", "so_phieu": 1},
            {"date": "2026-12-01", "total_vnd": "0", "so_phieu": 0}, {"date": "2026-11-30", "total_vnd": "7000", "so_phieu": 1},
            {"date": "2026-11-29", "total_vnd": "0", "so_phieu": 0}, {"date": "2026-11-28", "total_vnd": "50000", "so_phieu": 2}])
        self.assertEqual((whole["tu_ngay"], whole["den_ngay"]), ("2026-11-28", "2026-12-03"))
        self.assertFalse({"thang", "tong_thang", "ngay"} & set(whole), "khoảng ngày không mang tổng của một tháng nào")
        self.assertEqual(model.period(whole), "28/11/2026–03/12/2026")
        self.assertTrue(whole["link"].endswith("/bang-thu.html?month=2026-12"))
        self.assertEqual((whole["so_phieu_huy"], [item["pid"] for item in whole["phieu_huy"]], whole["so_can_tru"]), (2, [21, 13], 1))
        self.assertIn("tong_khoang", whole["ghi_chu_bot"])
        # Một khách trong khoảng ngày: chỉ phiếu của khách đó, tổng do bot cộng từ chính các phiếu ấy.
        self.assertEqual((mine["khach_id"], mine["tong_khoang"]), (7, {"total_vnd": "37000", "count": 2, "so_ngay": 6, "so_ngay_co_thu": 2}))
        self.assertEqual([item["pid"] for item in mine["phieu_cua_khach"]], [33, 31])
        self.assertEqual((mine["so_phieu_huy"], mine["so_can_tru"]), (1, 1))
        # Phiếu trả vào tháng nợ nào: gộp theo tháng (câu "phiếu này phân bổ vào những tháng nào" không phải tra Sổ khách từng tháng).
        paid = [{"month": "2026-10", "amount_vnd": "24000"}, {"month": "2026-11", "amount_vnd": "6000"}]
        self.assertEqual(mine["phieu_cua_khach"][1]["tra_vao_thang"], paid)
        self.assertEqual(day["ngay"]["rows"][0]["tra_vao_thang"], paid)
        self.assertNotIn("tra_vao_thang", day["ngay"]["rows"][1], "dòng thu sổ gốc không có phân bổ: tháng nợ ở book_month")
        self.assertNotIn("allocations", json.dumps([whole, mine, day]))
        self.assertEqual(verify.fill("{t1.tong_khoang.total_vnd} trong {t1.tong_khoang.so_ngay} ngày, {t1.tong_khoang.count} phiếu, "
                                     "{t1.tong_khoang.so_ngay_co_thu} ngày có thu; tháng {t2.ngay.rows.0.tra_vao_thang.0.month}", [whole, day])[0],
                         "69.000 đ trong 6 ngày, 4 phiếu, 3 ngày có thu; tháng 10/2026")
        # Khoảng ngày sai: mã lỗi để model sửa tham số, không đoán.
        for bad, code in (({"tu_ngay": "2026-11-28"}, "thieu_den_ngay"), ({"den_ngay": "2026-11-28"}, "thieu_tu_ngay"),
                          ({"tu_ngay": "2026-12-03", "den_ngay": "2026-11-28"}, "tu_ngay_sau_den_ngay"),
                          ({"tu_ngay": "2026-09-01", "den_ngay": "2026-12-03"}, "khoang_ngay_qua_62_ngay"),
                          ({**span, "ngay": "2026-11-28"}, "ngay_hoac_khoang_ngay"), ({**span, "tu_ngay": "28/11/2026"}, "tu_ngay_sai"),
                          ({"tu_ngay": "2026-02-27", "den_ngay": "2026-02-31"}, "khoang_ngay_sai")):
            with self.subTest(bad=bad):
                self.assertEqual(self.run_tool("bang_thu", bad), ({"loi": code}, True))

    def test_a_day_whose_amount_cannot_be_read_leaves_the_range_total_unknown(self):
        """NULL không phải 0: một ngày trong khoảng không đọc được tổng thì tổng khoảng để trống, không cộng thiếu."""
        book = {"days": [{"date": "2026-11-28", "total_vnd": None, "count": 1, "rows": [{"customer_id": 7, "name": "Khách A", "amount_vnd": None}]},
                         {"date": "2026-11-29", "total_vnd": "4000", "count": 1, "rows": [{"customer_id": 7, "name": "Khách A", "amount_vnd": "4000"}]}]}
        with mock.patch.dict(DATA, {"/api/v7/receipt-book?month=2026-11-01": book}):
            whole, _ = self.run_tool("bang_thu", {"tu_ngay": "2026-11-28", "den_ngay": "2026-11-29"})
            mine, _ = self.run_tool("bang_thu", {"tu_ngay": "2026-11-28", "den_ngay": "2026-11-29", "khach_id": 7})
        for result in (whole, mine):
            self.assertIsNone(result["tong_khoang"]["total_vnd"])
            self.assertEqual(result["tong_khoang"]["count"], 2)
            self.assertEqual([item["total_vnd"] for item in result["theo_ngay"]], ["4000", None])

    def test_last_chat_gives_times_only(self):
        result, error = self.run_tool("lan_cuoi_noi_chuyen", {"ten": "Khách A"})
        self.assertFalse(error)
        self.assertEqual(result["cuoc_tro_chuyen"][0]["last_message_at"], "2026-11-22T10:00+07:00")
        self.assertTrue(result["link"].endswith("/zalo-chat.html?q=Kh%C3%A1ch%20A"))

    def test_cash_chat_amounts_become_vnd_strings_without_chat_text(self):
        result, _ = self.run_tool("thu_chi", {})
        self.assertEqual(result["tong"], {"thu_vnd": "45000", "chi_vnd": "0", "ung_vnd": "0"})
        self.assertEqual(result["khoan"][0]["so_tien_vnd"], "45000")
        text = json.dumps(result, ensure_ascii=False)
        for secret in ("ck 45k", "Người gửi", "x.jpg", "Tên lạ"):
            self.assertNotIn(secret, text)
        self.assertEqual([row["doi_tuong"] for row in result["khoan"]],                  # loại thật của web: so, xe, tai_xe
                         [{"loai": "so", "id": 7, "ten": "Khách A"}, {"loai": "tai_xe", "id": 3, "ten": "Tài xế Tư"}])
        self.assertEqual(result["dem"], {"MATCHED": 1})

    def test_only_kept_keys_reach_the_model(self):
        """F7: khóa API mới và email người làm không đi ra ngoài; từ 5/12/2026 tên tài xế, biển số, tên ngắn người làm thì có
        (Q5 nới); nhật ký web chỉ đếm số thay đổi."""
        board, _ = self.run_tool("tong_quan", {})
        self.assertEqual(board["khach_no_nhieu_nhat"], [{"customer_id": 7, "name": "Khách A", "outstanding_vnd": "350000000"}])
        self.assertNotIn("nv@example.com", json.dumps(board))
        fleet, _ = self.run_tool("doi_xe", {"thang": "2026-11"})
        self.assertEqual((fleet["tai_xe"], fleet["xe"]), ([{"id": 3, "ten": "Tài xế Tư", "vai": "tai_xe", "so_du_vnd": "5000"}],
                                                          [{"id": 4, "bien_so": "99C-00000", "nhom": "dau_keo", "so_chang": 6,
                                                            "so_chang_chua_phi": 1},
                                                           {"id": 5, "bien_so": "99C-11111", "nhom": "dau_keo", "so_chang": 2,
                                                            "so_chang_chua_phi": 0}]))
        self.assertEqual(verify.field_kind("so_chang"), "count")   # số chặng trích được qua chỗ trống như số đếm
        done, _ = self.run_tool("viec_da_lam", {})
        self.assertEqual((done["so_viec_nguoi_lam"], done["so_viec_may_lam"]), (1, 1))
        self.assertEqual(done["trang"], "Lịch sử ghi sổ")   # LICH-SU-GHI-SO-01: màn trên menu, không còn là tab Đã làm
        self.assertTrue(done["link"].endswith("/lich-su-ghi-so.html"), done["link"])
        self.assertEqual([row.get("actor_name") for row in done["thao_tac"]], ["Nhân viên", None])
        self.assertNotIn("nv@example.com", json.dumps(done, ensure_ascii=False))
        news, _ = self.run_tool("nhat_ky_web", {})
        self.assertEqual(news["ngay"], [{"ngay": "2026-11-22", "so_thay_doi": 2, "tom_tat": "Hai thay đổi"}])
        self.assertEqual(set(tools.KEEP), {tool.name for tool in tools.TOOLS} - {"tim_khach", "lan_cuoi_noi_chuyen", "tra_tai_lieu", "thu_chi", "nhat_ky_web",
                                                                                     "tim_container", "viec_can_lam", "danh_sach_khach",
                                                                                 "viec_web", "nguoi_dung_web", "loai_phu_phi",
                                                                                 "chi_tiet_viec", "container_trung", "khoang_thoi_gian",
                                                                                 "no_cuoi_thang", "so_cont_khach"})

    def test_viec_web_lists_open_work_first_and_recent_done_without_tech_or_history(self):
        """THEO-DOI-01: việc chờ sếp quyết trước, rồi đang làm; việc đã lên mới trước; không chi tiết kỹ thuật, lịch sử, ảnh."""
        board, error = self.run_tool("viec_web", {})
        self.assertFalse(error)
        self.assertEqual((board["trang"], board["link"]), ("Theo dõi việc", "https://web.example/theo-doi-viec.html"))
        self.assertEqual(board["theo_cot"], [{"cot": "Cần sếp quyết", "so_viec": 1}, {"cot": "Đang làm", "so_viec": 1},
                                             {"cot": "Sắp làm", "so_viec": 0}, {"cot": "Tạm dừng", "so_viec": 0},
                                             {"cot": "Đã lên web", "so_viec": 2}])
        self.assertEqual([row["ten"] for row in board["viec"]], ["Chọn cách xếp bảng", "Việc đang làm", "Việc đã lên mới", "Việc đã lên cũ"])
        decide, doing, done = board["viec"][0], board["viec"][1], board["viec"][2]
        self.assertEqual((decide["can_chon"], decide["khu"], decide["pr"]), ("Xếp theo nợ hay theo tên", "Hệ thống", []))
        self.assertEqual((doing["mo_ta"], doing["bat_dau_luc"], doing["len_web_luc"]), ("Người dùng thấy một nút mới", "2026-11-22 02:40", None))
        self.assertEqual(doing["pr"], [{"so": 812, "trang_thai": "nháp"}])
        self.assertEqual((done["len_web_luc"], done["pr"]), ("2026-11-22 09:30", [{"so": 815, "trang_thai": "đã merge"},
                                                                                {"so": 816, "trang_thai": "chưa rõ"}]))
        self.assertEqual(board["tien_do_pr_luc"], "2026-11-22 14:55")
        text = json.dumps(board, ensure_ascii=False)
        for secret in ("chi tiết kỹ thuật riêng", "/anh.png", "Thẻ cột lạ", "PR cũ"):
            self.assertNotIn(secret, text)
        done_only, _ = self.run_tool("viec_web", {"cot": "xong"})
        self.assertEqual([row["ten"] for row in done_only["viec"]], ["Việc đã lên mới", "Việc đã lên cũ"])
        self.assertEqual(self.run_tool("viec_web", {"cot": "het"}), ({"loi": "cot_sai"}, True))
        self.assertEqual(self.run_tool("viec_web", {}, user=STAFF), ({"loi": "khong_co_cong_cu_nay"}, True))

    def test_nguoi_dung_web_shows_names_not_logins_online_first(self):
        """LAN-VAO-01: đang mở trước, rồi vào gần nhất; tên chưa đặt thì phần trước @, không gửi email."""
        people, error = self.run_tool("nguoi_dung_web", {})
        self.assertFalse(error)
        self.assertEqual((people["so_nguoi"], people["so_dang_mo"], people["so_vao_hom_nay"]), (4, 1, 2))
        self.assertEqual([(row["ten"], row["vai_tro"], row["dang_mo"], row["vao_gan_nhat_luc"]) for row in people["nguoi"]],
                         [("ketoan", "nhân viên", True, "2026-11-22 14:58"), ("Nhân viên", "nhân viên", False, "2026-11-22 07:10"),
                          ("Chủ", "quản lý", False, "2026-11-21 08:00"), ("Người mới", "nhân viên", False, None)])
        self.assertEqual([row.get("la_nguoi_hoi") for row in people["nguoi"]], [None, None, True, None])
        self.assertEqual(people["ngay_bat_dau_dem"], "2026-11-20")
        self.assertNotIn("@", json.dumps(people, ensure_ascii=False))
        self.assertEqual(self.run_tool("nguoi_dung_web", {}, user=STAFF), ({"loi": "khong_co_cong_cu_nay"}, True))

    def test_bad_arguments_are_short_errors_and_make_no_call(self):
        self.assertEqual(self.run_tool("no_khach", {"khach_id": "7"}), ({"loi": "khach_id_sai"}, True))
        self.assertEqual(self.run_tool("so_khach_thang", {"khach_id": 7, "thang": "10/2026"}), ({"loi": "thang_sai"}, True))
        self.assertEqual(self.run_tool("tim_khach", "Khách A"), ({"loi": "tham_so_sai"}, True))
        self.assertEqual(self.opener.calls, [])

    def test_inbox_read_once_per_minute_across_questions(self):
        self.run_tool("viec_can_lam", {})
        tools.run(tools.Context(self.api, ADMIN, now=NOW + 30), "viec_can_lam", {})
        self.assertEqual(sum(url.endswith("/api/v7/inbox") for _, url in self.opener.calls), 1)
        self.assertTrue(all(method == "GET" for method, _ in self.opener.calls))

    def docs(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        files = {
            "docs/business-rules.md": "# Luật nghiệp vụ\n\nVND nguyên chính xác; NULL hay ô trống không phải 0.\n\n"
                                      "## Thu tiền\n\nThu mới theo nợ cũ trước; không phân bổ lại opening.",
            "docs/decisions/quyen-01.md": "# QUYEN-01\n\n## Quyết định\n\nNgười dùng thường chỉ thấy sáu trang: Tổng quan, Công nợ theo tháng, "
                                          "Sổ khách, Bảng thu, Báo cáo tháng, Chat Zalo.",
            "specs/zalo-bot.md": "# Bot Zalo\n\nBot chỉ đọc qua API web và không ghi tiền, kể cả khi người hỏi nhờ.",
        }
        for rel, text in files.items():
            (root / rel).parent.mkdir(parents=True, exist_ok=True)
            (root / rel).write_text(text, encoding="utf-8")
        return root

    def test_docs_search_finds_rules_and_decisions_without_accents(self):
        ctx = tools.Context(self.api, STAFF, now=NOW, docs_root=self.docs())
        result, error = tools.run(ctx, "tra_tai_lieu", {"tu_khoa": "thu theo no cu truoc"})
        self.assertFalse(error)
        self.assertEqual((result["doan"][0]["nguon"], result["doan"][0]["muc"]), ("docs/business-rules.md", "Thu tiền"))
        found, _ = tools.run(ctx, "tra_tai_lieu", {"tu_khoa": "quyền người dùng thấy trang nào"})
        self.assertEqual(found["doan"][0]["ma_quyet_dinh"], "QUYEN-01")
        self.assertEqual(self.opener.calls, [])                                   # tra tài liệu không gọi API

    def test_docs_search_reads_how_to_sections_of_screen_maps_and_keeps_room_for_them(self):
        """Cách dùng màn (6/12/2026): chỉ mục Có gì, Vào bằng đường nào của bản đồ màn (không README, không chữ cho máy lái thử);
        trang ghi tạm khi web dừng; đoạn hướng dẫn khớp gần bằng đoạn tốt nhất vẫn có chỗ trong năm đoạn trả về."""
        root = self.docs()
        spec = "Ghi phiếu thu: phiếu thu ghi ngày trả, số tiền, hình thức; ghi xong vào sổ ở đâu cũng thấy. " * 2
        maps = {
            "specs/phieu-thu.md": "# Phiếu thu\n\n" + "\n\n".join(f"## Mục {n}\n\n{spec}" for n in range(6)),
            ".claude/skills/kiem-chung-web/man/so-khach-v7-live.md":
                "# Sổ khách\n\nTrang nạp gói sinh so-khach-v7-pack.js, test là test-so-khach.\n\n## Có gì\n\n- Bảng chuyến của tháng.\n\n"
                "## Vào bằng đường nào\n\n- Ghi phiếu thu: nút + Ghi phiếu thu trong khối Khách trả trong tháng của tháng đang xem.\n\n"
                "## Chỗ hay lừa\n\n- Ghi phiếu thu trong bản thử cần chờ selector .nut-ghi hiện rồi mới bấm, ở đâu cũng vậy.",
            ".claude/skills/kiem-chung-web/man/README.md": "# Bản đồ\n\n## Có gì\n\nCách viết bản đồ, ghi phiếu thu ở đâu cũng được.",
            "docs/ghi-tam-khi-web-dung.md": "# Khi web dừng\n\n## 1. Người nhập\n\nWeb không vào được quá 5 phút thì ghi vào sổ tạm.",
        }
        for rel, body in maps.items():
            (root / rel).parent.mkdir(parents=True, exist_ok=True)
            (root / rel).write_text(body, encoding="utf-8")
        ctx = tools.Context(self.api, STAFF, now=NOW, docs_root=root)
        result, error = tools.run(ctx, "tra_tai_lieu", {"tu_khoa": "ghi phiếu thu ở đâu"})
        self.assertFalse(error)
        sources = [(row["nguon"].rsplit("/", 1)[-1], row["muc"]) for row in result["doan"]]
        self.assertEqual(len(sources), 5)
        self.assertIn(("so-khach-v7-live.md", "Màn Sổ khách: Vào bằng đường nào"), sources)
        shown = json.dumps(result, ensure_ascii=False)
        for hidden in ("selector", "Cách viết bản đồ", "so-khach-v7-pack.js"):
            self.assertNotIn(hidden, shown)
        down, _ = tools.run(ctx, "tra_tai_lieu", {"tu_khoa": "web dừng không vào được"})
        self.assertEqual(down["doan"][0]["nguon"], "docs/ghi-tam-khi-web-dung.md")

    def test_docs_search_errors(self):
        with_docs = tools.Context(self.api, STAFF, now=NOW, docs_root=self.docs())
        self.assertEqual(tools.run(with_docs, "tra_tai_lieu", {"tu_khoa": "là của và"}), ({"loi": "tu_khoa_sai"}, True))
        self.assertEqual(tools.run(with_docs, "tra_tai_lieu", {"tu_khoa": 5}), ({"loi": "tu_khoa_sai"}, True))
        no_docs = tools.Context(self.api, STAFF, now=NOW, docs_root=Path(self.enterContext(tempfile.TemporaryDirectory())))
        self.assertEqual(tools.run(no_docs, "tra_tai_lieu", {"tu_khoa": "công nợ"}), ({"loi": "khong_co_tai_lieu"}, True))

    def test_container_full_number_one_book_with_charged_amount_and_highlight_link(self):
        """Tra cont (chốt 4/12/2026): khớp đủ số ở một sổ → sổ, tháng, ngày, đã tính tiền kèm tiền chuyến; link mở đúng tháng và tô dòng.
        Người dùng thường dùng được; gõ có khoảng trắng hay chữ thường vẫn ra cùng chuỗi tìm."""
        result, error = self.run_tool("tim_container", {"so": " tesu 2000201 "}, user=STAFF)
        self.assertFalse(error)
        self.assertEqual((result["tim"], result["container"], result["so_chuyen"], result["con_nua"], result["khach_id"]), ("TESU2000201", "TESU2000201", 1, False, 8))
        self.assertEqual(result["chuyen"], [{"khach_id": 8, "ten": "KHACH A2", "thang": "2026-11", "ngay": "2026-11-05",
                                             "container": "TESU2000201", "khop_du_so": True, "nguon": "so_web", "tinh_tien": "da_tinh",
                                             "tien_chuyen_vnd": "3300000"}])
        self.assertEqual(result["link"], "https://web.example/so-khach-v7-live.html?customer=8&month=2026-11&cont=TESU2000201")

    def test_container_partial_number_across_books_gives_full_numbers(self):
        """Vài số cuối khớp nhiều sổ: không có sổ chính, không link; chưa giá, chờ kiểm, sổ gốc, không thấy chuyến đều nói rõ;
        từ 5/12/2026 (Q5 nới) kèm số cont đầy đủ trong sổ để người hỏi biết đúng cont nào."""
        result, error = self.run_tool("tim_container", {"so": "0020"})
        self.assertFalse(error)
        self.assertFalse({"khach_id", "container"} & set(result))
        self.assertEqual((result["trang"], result["link"], result["so_chuyen"], result["con_nua"]), ("Tìm khách (số cont)", None, 4, True))
        self.assertEqual([(row["khach_id"], row["thang"], row["nguon"], row["tinh_tien"], row["khop_du_so"]) for row in result["chuyen"]],
                         [(8, "2026-11", "so_web", "chua_co_gia", False), (8, "2026-11", "cho_kiem", "cho_kiem", False),
                          (9, "2026-10", "so_goc", "so_goc", False), (9, "2026-11", "so_web", "khong_ro", False)])
        self.assertFalse(any("tien_chuyen_vnd" in row for row in result["chuyen"]))
        self.assertEqual([row["container"] for row in result["chuyen"]], ["TESU2000202", "TESU2000203", "MAUU0020999", "MAUU0020777"])
        self.assertEqual(sum(1 for _m, url in self.opener.calls if "/api/v7/ledger?customer=9" in url), 1)   # một lượt cho cả sổ

    def test_container_reads_at_most_five_books(self):
        """Mỗi sổ một lượt đọc sổ: quá năm sổ thì sổ thứ sáu là `khong_ro`, không gọi API."""
        found = {"query": "9999", "more": False, "items": [{"customer_id": 100 + i, "debt_month": "2026-11-01", "date": "2026-11-0" + str(i),
                                                           "container": f"ZZZU000999{i}", "source": "web"} for i in range(1, 7)]}
        books = {f"/api/v7/ledger?customer={100 + i}": {"trips": [{"id": i, "month": "2026-11-01", "event_date": "2026-11-0" + str(i),
                                                                    "container": f"ZZZU000999{i}", "status": "confirmed", "amount_vnd": "1000"}]}
                 for i in range(1, 6)}
        with mock.patch.dict(DATA, {"/api/v7/containers/find?q=9999": found, **books}):
            result, error = self.run_tool("tim_container", {"so": "9999"})
        self.assertFalse(error)
        self.assertEqual([row["tinh_tien"] for row in result["chuyen"]], ["da_tinh"] * 5 + ["khong_ro"])

    def test_container_bad_numbers_make_no_call(self):
        for bad in ("12", "AB&C1234", 1234, "x" * 21, "ABC 1234 !", "- 1234"):
            with self.subTest(so=bad):
                self.assertEqual(self.run_tool("tim_container", {"so": bad}), ({"loi": "so_sai"}, True))
        self.assertEqual(self.opener.calls, [])

    def test_customers_in_credit_are_named_and_every_tool_about_them_points_there(self):
        """15/12/2026: "khách nào trả dư" chỉ nói được số khách và tổng tiền, vì không công cụ nào chỉ tới tên (có sẵn trong Tổng quan)."""
        owed = {"customer_id": 9, "name": "KHACH B", "credit_vnd": "-2500000"}
        with mock.patch.dict(DATA, {"/api/v7/dashboard": {**DATA["/api/v7/dashboard"], "todo": {"credit": [owed]}}}):
            board, error = self.run_tool("tong_quan", {}, user=STAFF)
        self.assertFalse(error)
        self.assertEqual(board["viec_cho"]["credit"], [{"customer_id": 9, "name": "KHACH B", "tra_du_vnd": "2500000"}], "số dương: \"trả dư …\"")
        listing, _ = self.run_tool("danh_sach_khach", {})
        for text in (tools.BY_NAME["tong_quan"].schema()["description"], board["ghi_chu_bot"], listing["ghi_chu_bot"]):
            self.assertIn("viec_cho.credit", text)

    def test_one_customer_in_credit_has_a_positive_amount_to_say(self):
        with mock.patch.dict(DATA, {"/api/v7/ledger?customer=9": {**DATA["/api/v7/ledger?customer=9"], "total_outstanding_vnd": "-2500000"}}):
            result, _ = self.run_tool("no_khach", {"khach_id": 9})
        self.assertEqual((result["no_vnd"], result["tra_du_vnd"]), ("-2500000", "2500000"))
        self.assertIn("tra_du_vnd", result["ghi_chu_bot"])
        self.assertNotIn("tra_du_vnd", self.run_tool("no_khach", {"khach_id": 9})[0], "hết nợ thì không có số dư")

    def test_every_tool_calls_a_book_by_the_name_the_web_shows(self):
        """16/12/2026: 31 trong 54 sổ có hai tên, câu danh sách nói tên lúc lập sổ còn câu một khách nói tên web đang hiện."""
        old = {"customer_id": 7, "name": "KHACH A - SR"}
        other = {"customer_id": 7, "name": "Người khác"}
        with mock.patch.dict(DATA, {
                "/api/v7/dashboard": {**DATA["/api/v7/dashboard"], "top_debtors": [old], "todo": {"missing_price": [old, other]}},
                "/api/v7/receipt-book?month=2026-11-01": {"days": [{"date": "2026-11-02", "rows": [{"id": 8, **old}]}]}}):
            board, _ = self.run_tool("tong_quan", {})
            day, _ = self.run_tool("bang_thu", {"thang": "2026-11", "ngay": "2026-11-02"})
        self.assertEqual([row["name"] for row in (*board["khach_no_nhieu_nhat"], *day["ngay"]["rows"])], ["Khách A", "Khách A"])
        self.assertEqual([row["name"] for row in board["viec_cho"]["missing_price"]], ["Khách A", "Người khác"],
                         "chỉ đổi đúng tên cũ của mã sổ đứng cạnh, không đổi chữ khác")

    def test_names_stay_when_the_customer_list_cannot_be_read(self):
        old = {"customer_id": 7, "name": "KHACH A - SR"}
        with mock.patch.dict(DATA, {"/api/v7/dashboard": {**DATA["/api/v7/dashboard"], "top_debtors": [old]}}), \
                mock.patch.object(tools, "_names", side_effect=tools.ApiError("503")):
            board, error = self.run_tool("tong_quan", {})
        self.assertEqual((error, board["khach_no_nhieu_nhat"][0]["name"]), (False, "KHACH A - SR"))

    def test_overview_by_commodity_only_when_the_page_would_draw_it(self):
        """Luật ARCH-03: nợ theo mặt hàng là bản Python của khối Tổng quan (test_zalo_bot_mat_hang so với model JS); tổng không
        khớp thì null, không có số."""
        board, _ = self.run_tool("tong_quan", {})
        self.assertIsNone(board["theo_mat_hang"])
        golden = json.loads((ROOT / "tests" / "golden" / "tong-quan-mat-hang.json").read_text(encoding="utf-8"))
        tools.reset_cache()
        with mock.patch.dict(DATA, {"/api/v7/dashboard/debt": golden["debt"]}):
            board, error = self.run_tool("tong_quan", {})
        self.assertFalse(error)
        self.assertEqual(board["theo_mat_hang"], golden["cases"][0]["expect"])
        self.assertEqual(board["theo_mat_hang"][-2]["gom"], ["Mít · cảng", "Thanh long"])

    def test_todo_counts_like_the_menu_without_sheet_parts(self):
        """Hôm nay cần sửa gì (chốt 4/12/2026): số sổ như menu (so_con_viec, test so với JS), sổ nhiều việc trước; chỉ quản lý.
        Từ 5/12/2026 không còn phần lệch Sheet hay tab Sheet cần sửa (máy thôi đối chiếu Sheet sổ nợ 1/12, WEB-CHINH-01); từ 10/12/2026 sổ
        khớp Sheet cũng không còn bị ẩn (gỡ đối soát), như menu."""
        golden = json.loads((ROOT / "tests" / "golden" / "viec-can-lam-so.json").read_text(encoding="utf-8"))
        with mock.patch.dict(DATA, {"/api/v7/inbox": golden["inbox"], "/api/v7/dashboard": {"as_of": "2026-12-04", **golden["dashboard"]},
                                    "/api/v7/dashboard/debt": golden["debt"]}):
            self.assertEqual(self.run_tool("viec_can_lam", {}, user=STAFF), ({"loi": "khong_co_cong_cu_nay"}, True))
            result, error = self.run_tool("viec_can_lam", {})
        self.assertFalse(error)
        self.assertEqual((result["so_so_con_viec"], result["dang_tinh"]), (10, False))
        self.assertFalse({"so_khach_lech_sheet", "sheet_can_sua"} & set(result))
        self.assertFalse(any("/sheet/" in url for _, url in self.opener.calls))
        self.assertNotIn("so_phieu_thu_tu_sheet", result["theo_viec"])   # phiếu từ Sheet gỡ 11/12/2026
        self.assertEqual(result["theo_viec"]["so_chuyen_cho_kiem"], {"so_so": 1, "so_viec": 2})
        self.assertEqual(result["theo_viec"]["so_chuyen_booking_da_bo"], {"so_so": 1, "so_viec": 2})
        self.assertEqual([row["khach_id"] for row in result["cac_so"]], [3, 5, 2, 1, 4, 18, 13, 14, 15, 16])
        self.assertEqual(result["cac_so"][3]["viec"], {"so_chuyen_can_xem": 1})
        self.assertEqual((result["loai"], result["so_so_khong_hien"]), (None, 0))
        self.assertEqual(result["may_hom_nay"]["so_o_chu"], 3)
        self.assertEqual(result["link"], "https://web.example/viec-can-lam.html")

    def test_todo_lists_every_book_and_filters_by_kind(self):
        """7/12/2026: người dùng hỏi "list chi tiết" mà bot chỉ thấy 10 sổ nhiều việc nhất. Giờ kèm mọi sổ (tới MAX_ROWS) và lọc
        được theo `loai`; số sổ của một loại khớp `theo_viec`."""
        golden = json.loads((ROOT / "tests" / "golden" / "viec-can-lam-so.json").read_text(encoding="utf-8"))
        extra = [{"customer_id": 900 + i, "trips_new": 1} for i in range(tools.MAX_ROWS + 5)]
        inbox = {**golden["inbox"], "books": list(golden["inbox"].get("books") or []) + extra}
        with mock.patch.dict(DATA, {"/api/v7/inbox": inbox, "/api/v7/dashboard": {"as_of": "2026-12-04", **golden["dashboard"]},
                                    "/api/v7/dashboard/debt": golden["debt"]}):
            everything, error = self.run_tool("viec_can_lam", {})
            self.assertFalse(error)
            self.assertEqual(len(everything["cac_so"]), tools.MAX_ROWS)
            self.assertEqual(everything["so_so_khong_hien"], everything["so_so_con_viec"] - tools.MAX_ROWS)
            tools.reset_cache()
            only, error = self.run_tool("viec_can_lam", {"loai": "chuyen_cho_kiem"})
            self.assertFalse(error)
            self.assertEqual(len(only["cac_so"]), only["theo_viec"]["so_chuyen_cho_kiem"]["so_so"])
            self.assertTrue(all("so_chuyen_cho_kiem" in row["viec"] for row in only["cac_so"]))
            self.assertEqual(self.run_tool("viec_can_lam", {"loai": "het"}), ({"loi": "loai_sai"}, True))

    def test_long_results_are_cut_under_the_limit(self):
        big = {"trang": "x", "rows": [{"amount_vnd": str(i), "pad": "y" * 50} for i in range(1000)]}
        cut = tools.fit(big, limit=2000)
        self.assertTrue(cut["da_cat"])
        self.assertLessEqual(len(json.dumps(cut)), 2000)
        self.assertGreater(len(cut["rows"]), 1)


if __name__ == "__main__":
    unittest.main()
