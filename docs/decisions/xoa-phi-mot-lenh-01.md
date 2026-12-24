# XOA-PHI-MOT-LENH-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 23/12/2026 (chat, "Build the fix" cho đề xuất ba phần dưới đây, sau khi Claude đo và trình nguyên nhân):

1. **Một lần xóa phụ phí là một lệnh.** Mọi khoản đã chọn ở Sổ khách đi chung một lệnh, phân bổ lại phiếu thu một lần. **Tất cả
   mất hoặc không khoản nào mất**: một khoản không xóa được (đã xóa ở chỗ khác, chuyến chờ kiểm, sổ vừa đổi) thì cả lệnh bị từ
   chối và sổ giữ nguyên.
2. **Sổ vẽ lại một lần** cho mỗi lần xóa.
3. **Lịch sử một dòng** cho mỗi lần xóa, ghi số khoản, số chuyến, tổng tiền; mở ra đọc được từng khoản đã xóa, không cắt bớt.

Bối cảnh: người dùng báo xóa và lưu dữ liệu chưa nhanh. Log API ngày 23/12/2026: 491 khoản xóa trong 2 phút 24 giây, Lịch sử thêm
491 dòng xóa và 384 dòng phân bổ lại. Mỗi khoản là một lệnh, một lần phân bổ lại và một lần vẽ lại cả sổ.

Thay câu "mỗi khoản một lệnh, đi lần lượt, không phải một lệnh chung" ở mục Xóa bằng phím của
[`specs/v7-phu-phi-nhieu-loai.md`](../../specs/v7-phu-phi-nhieu-loai.md) (30/11/2026). Trước đây lệnh giữa chừng bị từ chối thì các
khoản đứng trước đã xóa rồi; từ nay không còn xóa dở dang.

Cách làm do Claude đặt (ĐỀ XUẤT, trong phạm vi câu đã chốt):

- Hàm mới `sokhach.void_trip_fees`, đường `POST /api/v7/trips/fees/void-many`, 1–500 khoản. Mỗi khoản qua đúng điều kiện của
  `void_trip_fee`. Xóa quá 500 khoản thì trang chia lệnh, mỗi lệnh 500: "tất cả hoặc không" tính theo từng lệnh.
- Xóa một khoản ở khung chi tiết cũng đi đường này. `void_trip_fee` và đường `/fees/void` giữ nguyên cho công cụ và trang đang mở
  từ trước khi lên bản mới.
- Quá năm chuyến thì danh sách trong Lịch sử gập sẵn; ô tìm của trang Lịch sử ghi sổ vẫn tìm được số container nằm trong đó.

Không đổi: quy tắc tiền, cách phân bổ, quyền, hộp hỏi trước khi xóa, khóa tháng chặn máy. Sự kiện cũ trong Lịch sử giữ nguyên.

## Trạng thái

ĐÃ CHỐT 23/12/2026. Người dùng đã xem bản đã code ở máy và đồng ý cùng ngày ([`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md));
một phiên riêng đã review, không thấy số tiền sai ([`SUA-LOI-01`](sua-loi-01.md)). ĐÃ TRIỂN KHAI trên `hao` 23/12/2026, lúc ghi nhật ký còn chờ người dùng kiểm trên web thật
([nhật ký](../deploys/2026-12-23-xoa-nhieu-phi.md)).
