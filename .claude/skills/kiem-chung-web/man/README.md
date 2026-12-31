# Bản đồ tính năng web công nợ

Mỗi màn một file, viết ở mức hành vi người dùng thấy, đủ ngắn để lái mà không phải đọc mã nguồn. Agent dùng để biết lái gì và bằng chứng nào tính; người dùng làm danh sách rà khi sợ hỏng rộng. Cách dùng: [skill `kiem-chung-web`](../SKILL.md).

## Điều kiện chung

- Kiểm sống trước: `node scripts/kiem-chung-web.js --kiem-song`.
- Lái: `node scripts/kiem-chung-web.js <tên file không đuôi> --ra <thư mục tạm của phiên>`.
- Khung 1280×560 là phần Chrome thật sự thấy của màn 1280×720.
- Mỗi trạng thái của kịch bản mở một trang mới: dữ liệu giả về lại ban đầu, trạng thái này không thấy việc trạng thái trước đã làm.
- Selector trong kịch bản phải khớp đúng một phần tử; khớp nhiều thì thêm `>> nth=0` hoặc viết hẹp lại. Ưu tiên `id`, `data-*`, `aria-label`; lớp CSS là đường lùi.
- Chờ kết quả bằng `waitFor` một thứ nhìn thấy, không chờ theo giây.
- Băng "Web vừa có bản mới" ([`BAN-MOI-01`](../../../../specs/v7-ban-moi.md)) ở góc dưới bên trái mọi màn không hiện trên bản thử
  (trang không có mã bản). Lái trên `hao` với tab mở từ trước một lượt deploy đổi giao diện thì băng có thể che góc đó: tải lại trang.
- Bước dùng được: `click`, `fill`, `select`, `check`, `uncheck`, `press`, `focus`, `hover`, `paste`, `waitFor` (xem `scripts/ui-capture.js`). Không có kéo thả.
- Không ghi số container, số tiền có dấu chấm hay tên khách vào file bản đồ, kể cả bản giả: `npm run check` chặn. Chỉ tới dòng bằng `data-id`, `data-trip`.

## Mỗi file có gì

Bốn mục, đúng tên và thứ tự này (test chặn):

- `## Có gì`: các việc người dùng làm được trên màn.
- `## Vào bằng đường nào`: mọi đường tới màn và tới từng việc, theo mắt người dùng.
- `## Ảnh chụp giao diện`: kịch bản lái, một khối json; `"page"` là tên file bản đồ đổi đuôi `.html`.
- `## Chỗ hay lừa`: thứ làm bằng chứng sai hoặc làm kịch bản đỏ oan.

## Rà cả web

Một lệnh lái hết: `node scripts/kiem-chung-web.js --tat-ca --ra <thư mục tạm của phiên>`; lệnh đi hết mọi màn rồi mới nêu tên các màn đỏ. Màn đỏ thì lái riêng màn đó, tìm nguyên nhân rồi mới đi tiếp. Job đêm chạy đúng lệnh này.

### Sổ và tiền

- [bao-cao-thang](bao-cao-thang.md): kiểm chuyến thiếu, đọc giá cả tháng và lọc chuyến chưa giá.
- [doanh-thu](doanh-thu.md): doanh thu và số cont cả năm theo loại hàng, đường, khách × 12 tháng; chỉ quản lý.

- [dashboard-v7](dashboard-v7.md): Tổng quan: còn phải thu theo hạn trả, thu tháng, công nợ theo mặt hàng, bảng khách cần đòi trước; lọc chồng hạn trả, mặt hàng, rủi ro, tháng.
- [so-khach-v7-live](so-khach-v7-live.md): sổ của một khách: chuyến theo tháng, ghi phiếu thu, sửa giá và phụ phí ở mọi tháng.
- [lich-su-ghi-so](lich-su-ghi-so.md): mọi lần ghi sổ trong một ngày, của máy và của người; lọc theo người, đổi ngày.

### Hỏi sổ

- [hoi-dap](hoi-dap.md): trang hỏi bot về sổ: gõ câu hỏi, đọc câu trả lời, xem màn bảng, biểu đồ, so sánh ở ngăn phải.
- [noi-wechat](noi-wechat.md): mỗi người tự nối WeChat của mình với bot, dẫn từng bước một.

### Quản trị

- [viec-can-lam](viec-can-lam.md): việc còn dở trên từng sổ web: giá chuyến, chuyến cần xử lý, thiết lập sổ; mở chi tiết tại dòng.
- [may-chay](may-chay.md): job máy chủ chạy đúng lịch không, việc máy ghi hôm nay, bảng việc Hermes, kiểm sổ với booking.
- [loai-phu-phi](loai-phu-phi.md): danh mục loại phụ phí dùng chung cho mọi sổ: thêm, đổi tên, đổi tính chất, ngừng dùng.
- [theo-doi-viec](theo-doi-viec.md): bảng việc cho sếp: hôm nay đã lên web gì, bảng cột, lịch sử theo ngày.
- [bot-zalo](bot-zalo.md): tình trạng bot Zalo, tin đi qua bot của từng người và nhóm trong danh sách, nhắn qua nick phụ.
- [thong-tin-cty](thong-tin-cty.md): tra thông tin xuất hóa đơn của khách và tài khoản nhận tiền: tìm, bấm mở đủ, chép.

## Chưa có bản đồ

Các trang còn lại trong `cong-no-web-handoff/preview/` (Công nợ theo tháng, Bảng thu, Đội xe, Người dùng, Khách…) chưa có file ở đây. Kiểm các màn đó bằng test trình duyệt của màn cho tới khi có bản đồ.

## Thêm một màn

1. Viết dữ liệu giả `cong-no-web-handoff/preview/ban-thu-du-lieu/<trang>.js` nếu chưa có (mẫu: các file cùng thư mục; chỉ dữ liệu bịa).
2. Tạo `<trang>.md` ở đây với bốn mục. Lấy đường vào và selector từ trang và từ `test-<trang>-browser.js`, không đoán.
3. Lái tới khi lệnh thoát 0 và đã xem ảnh từng trạng thái.
4. Thêm một dòng vào mục "Rà cả web" ở trên.
