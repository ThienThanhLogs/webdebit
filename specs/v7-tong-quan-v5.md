# Tổng quan v5: dựng lại theo số liệu thật

Trạng thái: ĐỀ XUẤT ([`DASH-11`](../docs/decisions/dash-11.md)), chờ người dùng xem bản đã code

Initiative: việc riêng, yêu cầu trực tiếp của người dùng ngày 25/12/2026 qua chat.

- [ ] Kiểm lại 2027-01-25: xem Tổng quan mở mấy ngày trong tháng, có ai bấm cột tháng và hai nút còn/ngừng đi hàng không; không ai bấm thì bỏ nút đó.

## Bài toán và bằng chứng

Màn cũ có năm nhóm hạn trả, ba mức rủi ro, thẻ thu tháng, bộ chọn tháng và bảng 10 dòng. Người dùng muốn thiết kế lại cả thông tin lẫn bố cục cho hiệu quả hơn.

Đo chỉ đọc trên `hao` 25/12/2026. Chỉ in số đếm và tỷ lệ; tỷ lệ của công ty (tập trung, phần còn nợ từng tháng, trả đúng hạn) không ghi ở đây vì repo công khai.

| Giả thuyết | Cách đo | Kết quả |
|---|---|---|
| Nợ dồn vào ít khách | cộng dồn nợ quá hạn theo khách | Đúng: dưới 10 khách giữ hơn 80% |
| Nợ mới xấu đi, không phải nợ cũ | phần còn nợ của từng tháng phát sinh | Đúng: nằm ở vài tháng gần nhất |
| Nhãn Rủi ro cao chọn đúng khách cần đòi | đếm khách bị gắn | Sai: trúng hơn nửa số khách |
| Khách lâu chưa trả là khách khó đòi | số thu được trong 2 tháng sau, 24 tháng | Sai: còn đi hàng thì vẫn trả gần đủ |
| Khách ngừng đi hàng là khách khó đòi | như trên, tách theo ngày chuyến cuối | Đúng: hơn 90 ngày không chuyến thì thu được chưa tới 1/10, còn đi hàng khoảng 3/4 |

## Yêu cầu đã thống nhất

- Dùng thành phần chung, nhưng thiết kế lại cả thông tin và bố cục (chat 25/12/2026).
- Người dùng giao Claude làm phân tích, tự đặt giả thuyết và dựng màn; việc chọn bố cục là của Claude, người dùng duyệt trên bản đã code.
- Giữ luật hạn trả của [`DASH-03`](../docs/decisions/dash-03.md); không đổi tiền, API, quyền.

## Người dùng và luồng

Người quản lý mở trang đầu ngày, nhìn trong khung 1280×560:

1. Đọc số còn phải thu, tăng hay giảm so với cuối tháng trước, vì sao.
2. Thấy phần quá hạn và phần sắp thành quá hạn cuối tháng này.
3. Thấy tháng nào còn nợ nhiều; bấm cột đó để xem khách nào.
4. Đọc bảng: ít khách nhất giữ 80% số nợ, ai đã ngừng đi hàng. Bấm một dòng để mở sổ; Quay lại thì về đúng dòng.

## Đầu ra

Trang Tổng quan mới ở máy tính, màn lớn và điện thoại, chạy trên API đang có.

## Đối chiếu dữ liệu và code hiện có

| Số trên màn | Nguồn |
|---|---|
| Còn phải thu, chuyến chưa giá, khách trả thừa | `/api/v7/dashboard` |
| Nợ, tháng còn nợ, hạn, ngày trả và ngày chuyến từng khách; phát sinh, đã thu tháng này | `/api/v7/dashboard/debt` |
| Phát sinh từng tháng của cả công ty | `/api/v7/month-end-totals` |
| Phát sinh từng khách của tháng đã bấm | `/api/v7/month-customers` |

Nợ cuối tháng trước tính ngược từ còn phải thu hôm nay, kể cả phần khách trả thừa đổi trong tháng.

## Hành vi và bất biến

- Mỗi số bấm vào phải mở ra đúng các khách cộng lại bằng số đó. Tổng ở chân bảng bằng khối phía trên.
- Số từng khách không khớp tổng của máy chủ thì trang chỉ hiện tổng và ghi "Số từng khách chưa khớp tổng"; không lọc.
- Tiền là số nguyên VND, chỉ rút gọn lúc hiện. Chưa có số là `—`, không phải 0.
- Link cũ của trang (`?thang=`, `?han=1`, `?xep=tong`) vẫn mở đúng số tương ứng.
- Danh sách khách, nợ quá hạn hoặc số từng tháng tải lỗi thì phần còn lại vẫn đọc được.

## Tiêu chí nghiệm thu

- [x] `node --test preview/test-dashboard-v7-model.js` và bốn file `test-v7-dashboard-*browser.js` xanh.
- [x] Mọi cột tháng: mở hết khách rồi cộng tay thì bằng số còn phải thu.
- [x] Từ 360 tới 1920px: trang không cuộn ngang, chữ không cắt, không rớt dòng, kể cả phông rộng.
- [ ] Số trên dữ liệu thật khớp máy chủ (soi chỉ đọc).
- [ ] Người dùng tự xem bản đã code ở máy và đồng ý.

## Ảnh chụp giao diện

Dùng kịch bản trong [bản đồ màn Tổng quan](../.claude/skills/kiem-chung-web/man/dashboard-v7.md).

## Hoàn tác

Revert PR; không đụng dữ liệu.

## Câu hỏi mở

- Bỏ sổ tháng của mọi khách ở màn này có làm ai thiếu việc không? Hỏi lúc người dùng xem bản đã code.
- Có làm tiếp tỷ lệ trả đúng hạn theo tháng không? Cần một hàm đọc mới ở máy chủ.
