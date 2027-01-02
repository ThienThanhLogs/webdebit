# Ngày và số booking của chuyến web theo Sheet

Trạng thái: ĐÃ CHỐT hướng (người dùng, 23/12/2026, [`THEO-BOOKING-01`](../docs/decisions/theo-booking-01.md)); đã lên `hao` 23/12/2026; bản 26/12/2026 (chuyến có tiền sang tháng khác) đã lên `hao` 26/12/2026 ([nhật ký](../docs/deploys/2026-12-26-theo-booking-co-tien.md))

Initiative: không gắn; nguồn là hai ảnh người dùng gửi ngày 23/12/2026 (khung "Sheet ghi khác sổ, cần chọn" ở Sổ khách).

## Bài toán và bằng chứng

Sheet booking sửa ngày hay số booking sau khi chuyến đã vào sổ thì web chỉ báo rồi chờ người bấm. Số đo ở quyết định: ai cũng trả lời giống
nhau, và câu trả lời là "theo Sheet".

## Đầu ra

Sheet đổi ngày hoặc số booking thì trong vài phút chuyến web đổi theo, có dòng Lịch sử cũ → mới. Ngày sang tháng khác thì tiền của chuyến đi theo
và Sổ khách có dấu ở cả hai tháng; các trường hợp khác tiền không đổi. Người chỉ còn bị hỏi ở các ca "Còn để người quyết" của quyết định.

## Đường đi

| Bước | Ở đâu |
|---|---|
| Chọn ô máy được lấy | `web/v7_sheet_queue.py` `machine_fields`; hàng chờ trả `machine_fields` cạnh `changed_fields` |
| Máy ghi | `web/v7_auto_text.py` `take` (nhịp chạy ở `web/v7_inbox.py` `_auto_text`) → `resolve_sheet_conflict` với `use_sheet`; ngày gom theo tháng, mở và khóa lại tháng khóa |
| DB | cột `trip_info_rev.booking` (NULL là bản sửa ấy không đụng booking), `v_trip_current` lấy bản sửa booking mới nhất, `resolve_sheet_conflict` nhận `event_date` và `booking` của chuyến web |
| Dấu ở hai tháng | `resolve_sheet_conflict` ghi `moved_from_month`, `moved_to_month`, `moved_vnd` (số tiền rời tháng cũ, chỉ khi chuyến đang tính nợ) vào Lịch sử; `web/v7_sheet_moves.py` đọc Lịch sử thành `sheet_moves` của chuyến trong thân GET sổ; `so-khach-v7-trips-ui.js` (tháng mới), `so-khach-v7-month-ui.js` (tháng cũ) vẽ. Chuỗi đổi dừng ở lần đầu do người đổi; đi rồi về tháng ban đầu thì không có dấu |
| Người | Sổ khách: ô của máy chỉ ghi khi nào máy lấy; ô của người có Giữ web / Lấy Sheet. Dòng chỉ còn ô của máy không nằm trong "Cần xử lý" và Việc cần làm |

DB từ chối nguyên lệnh, không để lại gì: `SHEET_DUPLICATE_TRIP` (thành nghi trùng), `SHEET_DATE_HAS_MONEY` (chỉ còn ở DB chưa có bản 26/12/2026),
`FUTURE_DATE`, `MONTH_LOCKED` (máy), `INVALID_SHEET_RESOLUTION` (Sheet trống, dòng sổ gốc), `STALE_LEDGER`.

## Bất biến

- Số booking và ngày trong cùng tháng: tổng nợ, nợ từng tháng, dòng phân bổ và trạng thái chuyến không đổi sau mỗi lệnh.
- Ngày sang tháng khác: nợ từng tháng và dòng phân bổ đúng bằng khi người sửa ô Ngày (`edit_trip_info`); tổng nợ không đổi, trừ khi hai tháng đặt
  VAT khác nhau. Trạng thái chuyến không đổi.
- Khóa chống ghi trùng của ngày có phiên bản sổ: người gõ lại ngày cũ khi Sheet chưa đổi thì máy ghi lại thật, không nhận câu trả lời cũ.
- Hai mã từ chối đầu là câu trả lời, không phải lỗi máy: không cộng vào số lỗi của máy canh. Nhớ trong RAM của API; khởi động lại thì máy hỏi
  DB một lần nữa.

## Tiêu chí nghiệm thu

- [x] `tools/test_pg_v7_backend.py --strict --theo-booking-only`, chuỗi `--migration-test`
- [x] `tests/test_sheet_queue.py` (MachineFieldTests), `tests/test_v7_inbox.py` (AutoDateBookingTests)
- [x] `preview/test-so-khach-v7-sheet-browser.js`, `test-may-chay-model.js`, `test-so-khach-v7-model.js`
- [x] Chạy mã mới trên dữ liệu `hao`, chỉ đọc: 56 số booking, 4 ngày, không lệnh nào mở khóa tháng
- [x] Người dùng được mời xem khung ở máy và đồng ý đưa lên web (23/12/2026)
- [x] Sau khi lên `hao`: tổng nợ 260 sổ trùng trước và sau, số lệch còn lại bằng 0 ([nhật ký](../docs/deploys/2026-12-23-theo-booking.md))

Bản 26/12/2026 (chuyến có tiền sang tháng khác, ngày người gõ):

- [x] `tools/test_pg_v7_backend.py --strict --theo-booking-only`, chuỗi `--migration-test`: chuyến sang tháng theo Sheet cho cùng nợ từng tháng và phân bổ
  như người sửa ô Ngày; gửi lại không ghi hai lần; chuyển về thì số cũ trở lại; file rollback trả đúng hàm bản 23/12
- [x] `tests/test_sheet_queue.py`, `tests/test_v7_inbox.py`, `tests/test_v7_sheet_moves.py`
- [x] `preview/test-so-khach-v7-theo-sheet-browser.js`: dấu ở hai tháng, còn sau khi tải lại trang, chuyển tay rồi máy đổi lại thì không nói sai
- [x] Phiên riêng review mã tiền; người dùng xem bản đã code xong ở máy và đồng ý
- [x] Trước khi lên `hao`: đếm số chuyến lượt đầu sẽ sang tháng, người dùng đồng ý với số đó
- [x] Sau khi lên `hao`: nợ từng tháng chỉ lệch ở đúng các sổ đã đếm, tổng nợ trùng (trừ sổ có hai tháng đặt VAT khác nhau)

## Hoàn tác

Lùi code không cần lùi DB: bản cũ đọc view mới bình thường. Lùi DB bằng file rollback; file này dừng với `BOOKING_REVISIONS_IN_USE` khi đã có
số booking sửa theo Sheet. Bản 26/12/2026 lùi bằng file riêng, chuyến đã sang tháng thì ở nguyên. Cách áp ở [runbook](../docs/v7-deploy-runbook.md#ngày-và-số-booking-theo-sheet-theo-booking-01--nâng-db-đang-có).
