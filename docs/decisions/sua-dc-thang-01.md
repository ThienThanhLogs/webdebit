# SUA-DC-THANG-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng cho **sửa dòng điều chỉnh cả tháng** tại dòng trên Sổ khách V7, thêm vào [`XOA-DC-THANG-01`](xoa-dc-thang-01.md) (trước đó chỉ xóa được; muốn đổi số thì xóa rồi thêm dòng mới). Claude chốt cách làm:

1. Nút ⋯ của dòng "Điều chỉnh cả tháng" có mục **Sửa điều chỉnh…** đứng trước **Xóa điều chỉnh…**. Bấm thì dòng nhập (như "+ Điều chỉnh cả tháng") thay chỗ dòng, điền sẵn số có dấu và ghi chú. Enter ghi; Esc bỏ, dòng cũ hiện lại. Không đổi gì thì Enter chỉ đóng dòng nhập. Số 0 không nhận: muốn bỏ dòng thì dùng Xóa.
2. Tháng khóa: mục Sửa mờ như mục Xóa; bấm thì báo mở khóa tháng trước. Máy chủ trả `MONTH_LOCKED`.
3. Máy chủ làm một lệnh `edit_month_adjustment`: ghi dòng mới cùng tháng (đúng `adjust_month`) rồi xóa dòng cũ (đúng `delete_month_adjustment`: dòng đảo dấu, cặp ẩn khỏi sổ), cùng giao dịch, tất cả hoặc không. Ghi trước xóa sau để tháng chỉ có dòng này vẫn qua điều kiện tháng của `adjust_month`. Phân bổ lại phiếu chưa hủy theo nợ cũ trước như hai lệnh riêng. Quy tắc tiền không đổi.
4. Lịch sử có hai dòng của cùng lệnh: "Điều chỉnh cả tháng" với số mới và "Xóa điều chỉnh cả tháng" với số, ghi chú cũ → 0, người làm. Không có nút hoàn tác; sửa lại thì sửa tiếp.
5. Chỉ dòng điều chỉnh cả tháng. Điều chỉnh chuyến, điều chỉnh do sửa/xóa dòng sổ gốc và phần chênh khi sửa giá không sửa theo lối này.

## Ngày / nguồn

8/12/2026, chat: người dùng gửi ảnh dòng "Điều chỉnh cả tháng" và hỏi có sửa được không; Claude trả lời chỉ xóa được và hỏi có thêm mục Sửa không; người dùng trả lời "Thêm mục Sửa".

## Hiệu lực và giới hạn

ĐÃ CHỐT. Code: hàm `edit_month_adjustment`, migration `2026-12-08-v7-sua-dieu-chinh-thang.sql` (+ rollback; chỉ thêm hàm, không đổi bảng, view, ràng buộc, dữ liệu), API `POST /api/v7/months/adjust/edit`, mục Sửa trong ⋯ của Sổ khách. Không có hộp tính thử số nợ trước → sau như lúc xóa: sổ đọc lại ngay sau khi ghi.

**ĐÃ TRIỂN KHAI trên `hao` 8/12/2026** (release `f8cf9dbd`, nhật ký [`deploys/2026-12-08-sua-dc-thang.md`](../deploys/2026-12-08-sua-dc-thang.md)): migration áp không dừng API, dấu vân tiền trùng trước/sau, checker OK, bấm thử mở/Esc trên sổ thật không ghi. CÒN MỞ: người dùng chưa tự sửa một dòng thật.
