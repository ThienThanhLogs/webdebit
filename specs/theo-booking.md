# Ngày và số booking của chuyến web theo Sheet

Trạng thái: ĐÃ CHỐT hướng (người dùng, 23/12/2026, [`THEO-BOOKING-01`](../docs/decisions/theo-booking-01.md)); chưa triển khai

Initiative: không gắn; nguồn là hai ảnh người dùng gửi ngày 23/12/2026 (khung "Sheet ghi khác sổ, cần chọn" ở Sổ khách).

## Bài toán và bằng chứng

Sheet booking sửa ngày hay số booking sau khi chuyến đã vào sổ thì web chỉ báo rồi chờ người bấm. Số đo ở quyết định: ai cũng trả lời giống
nhau, và câu trả lời là "theo Sheet".

## Đầu ra

Sheet đổi ngày hoặc số booking thì trong vài phút chuyến web đổi theo, có dòng Lịch sử cũ → mới, tiền không đổi. Người chỉ còn bị hỏi ở ba ca
"Vẫn hỏi" của quyết định, và ca lấy theo Sheet làm chuyến trùng chuyến khác.

## Đường đi

| Bước | Ở đâu |
|---|---|
| Chọn ô máy được lấy | `web/v7_sheet_queue.py` `machine_fields`; hàng chờ trả `machine_fields` cạnh `changed_fields` |
| Máy ghi | `web/v7_auto_text.py` `take` (nhịp chạy ở `web/v7_inbox.py` `_auto_text`) → `resolve_sheet_conflict` với `use_sheet`; ngày gom theo tháng, mở và khóa lại tháng khóa |
| DB | cột `trip_info_rev.booking` (NULL là bản sửa ấy không đụng booking), `v_trip_current` lấy bản sửa booking mới nhất, `resolve_sheet_conflict` nhận `event_date` và `booking` của chuyến web |
| Người | Sổ khách: ô của máy chỉ ghi khi nào máy lấy; ô của người có Giữ web / Lấy Sheet. Dòng chỉ còn ô của máy không nằm trong "Cần xử lý" và Việc cần làm |

DB từ chối nguyên lệnh, không để lại gì: `SHEET_DATE_HAS_MONEY` (chuyến có tiền sang tháng khác), `SHEET_DUPLICATE_TRIP` (thành nghi trùng),
`FUTURE_DATE`, `MONTH_LOCKED` (máy), `INVALID_SHEET_RESOLUTION` (Sheet trống, dòng sổ gốc), `STALE_LEDGER`.

## Bất biến

- Tổng nợ, nợ từng tháng, dòng phân bổ và trạng thái chuyến không đổi sau mỗi lệnh.
- Hai mã từ chối đầu là câu trả lời, không phải lỗi máy: không cộng vào số lỗi của máy canh. Nhớ trong RAM của API; khởi động lại thì máy hỏi
  DB một lần nữa.

## Tiêu chí nghiệm thu

- [x] `tools/test_pg_v7_backend.py --strict --theo-booking-only`, chuỗi `--migration-test`
- [x] `tests/test_sheet_queue.py` (MachineFieldTests), `tests/test_v7_inbox.py` (AutoDateBookingTests)
- [x] `preview/test-so-khach-v7-sheet-browser.js`, `test-may-chay-model.js`, `test-so-khach-v7-model.js`
- [x] Chạy mã mới trên dữ liệu `hao`, chỉ đọc: 47 số booking, 4 ngày (20:07 giờ VN 23/12/2026; lúc 14:57 là 56 và 4, Sheet đổi ở giữa), không lệnh nào mở khóa tháng
- [ ] Người dùng xem khung ở máy và đồng ý
- [ ] Sau khi lên `hao`: tổng nợ mọi sổ trùng trước và sau, số lệch còn lại bằng 0 hoặc giải thích được từng ô

## Hoàn tác

Lùi code không cần lùi DB: bản cũ đọc view mới bình thường. Lùi DB bằng file rollback; file này dừng với `BOOKING_REVISIONS_IN_USE` khi đã có
số booking sửa theo Sheet. Cách áp ở [runbook](../docs/v7-deploy-runbook.md#ngày-và-số-booking-theo-sheet-theo-booking-01--nâng-db-đang-có).
