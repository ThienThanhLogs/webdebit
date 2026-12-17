# CHUA-GIA-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Web có trang **Chưa giá** (`/chua-gia.html`): mọi chuyến chưa có đơn giá của mọi sổ trong một bảng, mọi login vào được. Spec: [`specs/chua-gia-01.md`](../../specs/chua-gia-01.md).

1. **Một hàng là một tuyến** của một khách, các chuyến cùng giá booking đi chung. Bung hàng thì thấy và sửa giá từng chuyến.
2. **Giá gợi ý nằm sẵn trong ô, chữ nhạt:** giá booking của chính chuyến đó ([`GIA-BOOKING-01`](gia-booking-01.md)), không có thì đơn giá chuyến web gần nhất cùng tuyến. Booking có chữ máy không đọc chắc thì không gợi ý, chỉ hiện chữ. Hai số nguồn (Booking, Chuyến trước) đứng cạnh ô giá.
3. **Máy không tự ghi.** Chỉ hàng được tích mới ghi: gõ giá hay Enter ở ô thì hàng tự tích, rồi người bấm "Ghi n chuyến". Tên khách có "Còn nợ trước → sau". Ghi xong có Hoàn tác.
4. **Tích cả sổ** bỏ qua hàng mà giá booking khác chuyến trước, ô sai và ô còn hỏi đơn vị ([`GIA-DON-VI-01`](gia-don-vi-01.md)): những hàng đó phải tự tay xem.
5. **Ô giá tính bằng triệu**, viết được "45+1,5" (đơn giá + phụ phí) như file booking. Số viết đủ đồng cũng nhận.
6. Viên chuyến chưa giá ở Tổng quan mở trang này cho mọi người; bỏ danh sách sổ bung tại chỗ ([`QUYEN-01`](quyen-01.md) điểm 6). Menu thêm mục Chưa giá sau Sổ khách.

## Ngày / nguồn

17/12/2026, chat: Claude đề xuất từ số đo dùng thật, "giá lần trước điền sẵn, người nhập xem rồi bấm ghi, máy không tự ghi", và hỏi có làm không. 18/12/2026 người dùng giao xử lý các việc đang chờ, trong đó có việc này.

## Hiệu lực và giới hạn

ĐÃ CHỐT mục đích và nguyên tắc máy không tự ghi; cách bày (1), (2), (4), (5) là ĐỀ XUẤT của Claude, chưa qua bước người nhập đi thử.

- Không đổi API, DB, luật tiền, phân bổ hay quyền ghi: mỗi chuyến vẫn là một lệnh `POST /api/v7/trips/price`.
- Việc cần làm giữ nhóm Chưa giá của nó ([`GIA-TUYEN-01`](../../specs/v7-gia-theo-tuyen.md)) cho quản lý.
- CÒN MỞ: bao nhiêu chuyến trống vì giá chưa chốt với khách. Trang chưa có chỗ ghi "chờ chốt giá"; hỏi người nhập rồi mới thêm.
