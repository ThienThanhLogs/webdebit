# Kế hoạch đưa dần thành phần vào Storybook

Trạng thái: **ĐỀ XUẤT** của Claude, 20/12/2026. Mỗi bước là một PR riêng, chờ người dùng giao.

## Đã có

Nền token, 12 thành phần của đợt đầu, bộ kiểm tự động, ảnh chuẩn trên Windows. Danh sách từng mục ở [bảng kiểm kê](component-inventory.md).

## Các bước

| Bước | Việc | Đụng mã web? | Xong khi |
| --- | --- | --- | --- |
| 1 | Story cho thứ gọi lẻ được còn thiếu: chú thích (`data-tip.js`), radio, ô ngày, ô tìm | Không | Mỗi mục có story và test xanh |
| 2 | Adapter cho phần còn lại của Sổ khách: cấn trừ, VAT, xem lại phiếu, khung điện thoại, thiếu cước tàu | Không | Như trên, thêm dữ liệu giả vào bộ sẵn có |
| 3 | Đưa `test:storybook` vào CI thành job riêng | Không | Job xanh trên Ubuntu; ảnh chuẩn Linux chụp bằng phông DejaVu đã có trong repo |
| 4 | Thành lớp chung: nút chỉ có hình, ô tích, ô nhập tiền | Có | Màn cũ dùng lớp mới, ảnh Sổ khách không đổi |
| 5 | Tách Sổ khách từng khối thành hàm nhận dữ liệu, trả HTML: tổng kết tháng → thanh tháng → dòng chuyến | Có | Story gọi thẳng hàm, bỏ adapter của khối đó |
| 6 | Dọn token: đổi tên `--head` chiều cao, bỏ 40 khai báo lặp, thêm token khoảng cách | Có | Story Soát token không còn dòng trùng tên khác nghĩa |

Bước 1 tới 3 không chạm web thật nên làm trước. Bước 4 tới 6 phải qua quy trình frontend và bộ test trình duyệt của màn.

Thứ tự tách ở bước 5 đi từ khối ít phụ thuộc nhất: tổng kết tháng chỉ đọc số có sẵn; dòng chuyến để sau cùng vì dính sửa tại ô, phím và cột ghim.

## Thiết kế mới (PR 1101)

Phase 04 chưa được duyệt. Khi duyệt, mỗi thành phần đổi hình sẽ có story `Đề xuất` đứng cạnh story hiện tại; đổi web xong thì xóa story `Đề xuất`.

## Chưa làm ở đợt này

| Việc | Vì sao |
| --- | --- |
| Chạy trong CI và `npm run check` | Thêm khoảng hai phút mỗi lượt; nên chờ người dùng thấy thư viện có ích (bước 3) |
| Ảnh chuẩn cho Linux | Phông mỗi hệ máy một khác, cần chụp trên máy CI |
| Kiểm tiếp cận bên trong khung adapter | Bộ kiểm của Storybook chỉ soi ngoài khung |
| Story cho các màn khác | Ngoài phạm vi đợt đầu; kiểm kê đã ghi nguồn |
