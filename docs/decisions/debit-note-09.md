# DEBIT-NOTE-09

[← Sổ quyết định](../decisions.md)

## Quyết định

Debit note v4 (bản in/PDF và Excel):

1. **Đầu trang bỏ MST, điện thoại, email khi trống.** Công ty đứng tên không có trường nào thì bỏ cả nhãn của trường đó, không in
   `[Tax ID]`, `[Phone]`, `[Email]`; chân trang không có email thì bỏ `Billing queries 账单查询`. Hai bản in cùng một câu.
2. Các trường khác trống vẫn in `[Tên trường]` để người lập thấy mà điền: địa chỉ công ty, tên pháp lý và địa chỉ khách, người
   thụ hưởng, ngân hàng, số tài khoản, SWIFT.
3. **Excel theo đúng bố cục bản in.** Khi bảng rộng hơn một trang A4 ngang (sổ thật luôn có bảy cột phí), tiêu đề Anh của cột phí
   xuống tối đa hai dòng như điểm 3 của [DEBIT-NOTE-04](debit-note-04.md), hàng tiêu đề cao theo số dòng. DOCUMENT và ACCOUNT
   STATUS đếm cột từ mép phải, giá trị nằm sát cột Amount. Không in ACCOUNT STATUS thì tên ngân hàng được trải sang phải, không
   nới cột nơi đóng. Bề rộng chữ ước theo từng nhóm chữ của Times New Roman thay cho đếm số ký tự.

Không đổi: các cột và thứ tự cột, số tiền, phép kiểm, mẫu v3, cách đọc Sheet thông tin khách hàng.

## Ngày / nguồn

23/12/2026, chat: người dùng gửi ảnh đầu trang có `[Tax ID]`, `[Phone]` và viết "some of these dont have tax id or phone number, can
we hide it?", rồi gửi ảnh file Excel: "when i export to excel, the layout is not good". Ảnh Excel cho thấy tiêu đề Loading date bị cắt
dòng đầu, khối DOCUMENT đứng giữa trang, cột Generator / electricity fee trống mà rộng nhất trong các cột phí. Email (cùng dòng, cùng
lý do), chân trang và cách sửa Excel là Claude chọn. 23/12/2026, chat: Claude gửi ảnh Trước/Sau, file Excel mẫu và địa chỉ xem ở máy, hỏi
file Excel đã đúng ý để merge chưa; người dùng trả lời "ok".

Đếm qua API chỉ đọc cùng ngày: 121 công ty, 5 không có MST, 88 không có điện thoại, 105 không có email; không công ty nào có nhãn MST
trên Sheet mà máy đọc sót.

## Hiệu lực và giới hạn

ĐÃ CHỐT, người dùng đồng ý trước khi merge ([GIAO-DIEN-CHO-DUYET-01](giao-dien-cho-duyet-01.md)). Lên `hao` qua `Deploy hao` khi PR
merge. Bố cục Excel kiểm bằng số đo trong file, chưa mở bằng Microsoft Excel trong lúc kiểm. Sửa một phần
[DEBIT-NOTE-03](debit-note-03.md) (ô trống in `[Tên trường]`). Công ty mặc định trong cấu hình máy chủ chưa có MST dù Sheet có: chọn
công ty đó ở ô Đứng tên thì MST được in; điền thêm vào cấu hình là việc riêng.
