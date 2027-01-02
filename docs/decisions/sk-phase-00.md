# SK-PHASE-00

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng duyệt phân tích Phase 00 của Sổ khách và chốt năm hướng. Bản phân tích: [`livrables/phase-00-so-khach/`](../../livrables/phase-00-so-khach/06-open-questions.md). **Chưa triển khai code trong giai đoạn này.**

1. **Giá booking (Q1).** Người nhập ghi một lần cả đơn giá và phụ phí booking, sau một bảng xem trước. Phải chống cộng trùng phụ phí.
2. **Lời nhắn debit note khi còn cont chưa có giá (Q2).** Dùng cách nói "Tổng tạm tính" và "Đã tính 8/10 container · 2 chưa có giá". Không tự cam kết sẽ gửi bổ sung. Xuất vẫn không bị chặn ([DEBIT-NOTE-03](debit-note-03.md)).
3. **Tháng cũ (Q3).** Phân biệt hai số: số dư lịch sử của kỳ, và số còn lại của riêng kỳ đó đến hiện tại.
4. **Cột phụ phí trống (Q4).** Ẩn hiện theo chỗ trống (Adaptive Column Visibility): ưu tiên ẩn cột trống khi thiếu không gian; tôn trọng kiểu xem và lựa chọn của người dùng; không tự đổi bố cục trong lúc đang nhập.
5. **Phân bổ phiếu thu (Q11).** Hiện ngay trong bước Xem lại, không thêm bước thao tác, giữ nguyên luật nợ cũ trước.

Ghi nhận hai lỗi cần sửa khi sang giai đoạn code: hộp VAT mở sai tháng đang xem; Enter ở dòng điều chỉnh cả tháng ghi luôn mà không cho thấy nợ trước → sau.

## Cách hiểu hai số ở mục 3

Máy chủ đã trả cả hai số cho từng tháng (`GET /api/v7/ledger`), không cần tính mới. Ví dụ giả: T9 có nợ đầu 50 triệu, phát sinh 30 triệu, khách chưa trả. Tháng 10 khách trả 60 triệu.

| Số | Trường | T9 trong ví dụ | Đổi khi khách trả ở tháng sau |
| --- | --- | --- | --- |
| Số dư lịch sử của kỳ | `end_of_month_vnd` | 80 triệu, gồm cả 50 triệu dồn từ trước | Không |
| Riêng kỳ đến hiện tại | `outstanding_vnd` | 20 triệu: 60 triệu trừ 50 triệu cũ trước, còn 10 triệu trừ vào T9 | Có |

## Ngày / nguồn

19/12/2026, chat: "Chốt Q1, Q2, Q3 và Q11 theo hướng đề xuất", kèm năm điều kiện ở trên. Bảng hai số là cách hiểu của Claude theo điều kiện của Q3.

## Hiệu lực và giới hạn

ĐÃ CHỐT hướng. CHƯA CODE, CHƯA TRIỂN KHAI. Chữ trên màn, chỗ đặt và ngưỡng chiều rộng chọn ở giai đoạn thiết kế.

Khi triển khai sẽ thay:
- [SO-GON-07](so-gon-07.md), sửa đổi 25/11/2026 mục 1: tháng hiện tại luôn hiện đủ cột phí.
- [SO-GON-04](so-gon-04.md) mục 5 (H5): phân bổ chỉ hiện sau khi ghi.
- [GIA-BOOKING-01](gia-booking-01.md), phần giới hạn 25/11/2026: ô Sổ khách chỉ điền đơn giá.

Tới lúc đó ba quyết định trên vẫn là hành vi đang chạy. Không đổi: booking chỉ là gợi ý, người bấm ghi; luật phân bổ; phép tính tiền; quyền.
