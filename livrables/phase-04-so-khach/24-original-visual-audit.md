<!-- du-lieu-gia: 1.650.450.000 -->
# 24 · Soát phần nhìn của Sổ khách đang chạy

Phase 04, ngày 20/12/2026. Soát bản **0** trong [bản so sánh](25-original-refined-comparison.html): code thật của nhánh này, chạy với số bịa. Hình Trước/Sau từng chỗ ở [file 26](26-component-detailing.html), cách xử lý ở [file 27](27-visual-design-decisions.md).

**Kết luận.** Bố cục gốc đúng, không phải làm lại. Màn trông cũ vì mọi thứ cùng lên tiếng: chữ đậm, nền màu đậm và hình đều dùng ở mức cao nhất cùng lúc.

| Đếm trên màn 1440×900, sổ 16 chuyến, không tính menu trái | 0 Production | 2 A Phase 04 |
|---|---|---|
| Màu chữ | 14 | 6 |
| Màu nền | 15 | 4 |
| Chữ đậm ngoài bảng | 46% | 23% |
| Cỡ chữ | 7 | 4 |

Đây là số đếm để tìm chỗ ồn. Ít hơn không tự nó là đẹp hơn: người dùng xem bản 2 thấy tối giản quá mức, nên bản 3 lấy lại nền, khối và viền mảnh của B Phase 02 ([SK-PHASE-04](../../docs/decisions/sk-phase-04.md) mục 8, 10).

## Sửa trước

| Chỗ | Đang thấy | Vì sao kém |
|---|---|---|
| Hai số nợ | Nợ hiện tại 22px nét 800, nợ cuối tháng 18px nét 700, cùng màu navy | Hai số cạnh nhau, cùng giọng. Mắt không biết số nào là câu trả lời |
| Chuyến thiếu giá | Thành tiền hiện `0` đậm, màu xanh như số đã chốt | Trông như chuyến miễn phí. Số nợ ở đầu sổ cũng không nói là tạm tính |
| Ba nền cột | Xanh lam, vàng, xanh lá tô hết chiều cao bảng; chữ số đổi màu theo | Màu đã dùng để chia cột nên hết chỗ để báo việc |
| Booking chờ duyệt | Nền vàng, cao 88px, bốn dòng chữ, lệch lề 5px so với bảng | Một việc nhỏ thành thứ nổi nhất màn |
| Tích chọn dòng | Cả bảng tụt 53px | Tích dòng thứ hai là bấm trượt |

## Đầu màn

- **Màn 1920 lệch trái.** Tên và số nợ dồn vào 570px đầu, nút ⋯ đứng một mình cách đó gần 1.300px.
- **Hai dải cảnh báo, hai kiểu.** Một vàng viền vàng, một trắng viền xám. Mỗi dải vừa số đậm, vừa hình, vừa câu, vừa link gạch chân để nói một ý, và chiếm 63px.
- **Nhãn cách số 250px** trong khối tổng kết, vạch tổng đậm 2px.
- **"Ghi phiếu thu" 135×36px, xanh đặc.** Nút to nhất màn, cạnh tranh với số nợ.
- **Viên "Thu tiền" lặp ở mọi phiếu**, ghim xám hiện cả khi phiếu không có ảnh. Phiếu trừ vào bốn tháng thì cao bốn dòng; chín phiếu đẩy bảng xuống dưới nửa màn.

## Bảng

- **Cắt chữ khi vẫn còn chỗ.** Ở 1920, "Đại Dương Xanh" bị cắt trong khi cột Tuyến thừa khoảng 190px. Ở 1440, Shipper cắt hàng loạt, nơi đi thành "Cái …".
- **Tên cột "Phí nâng hạ" rớt ba dòng**, kéo cả hàng đầu bảng cao lên.
- **Số container dùng phông khác** (Consolas, số 0 gạch chéo), lạc giọng với phần còn lại.
- **Cột phí trống vẫn chiếm chỗ** và tô đầy dấu gạch đậm.
- **Ô tích 18px viền đậm**, lặp mỗi dòng.
- **Thanh bảng toàn hình không chữ**, trộn việc của bảng, của sổ và của cả web trong một hàng.

## Menu và hộp

- **Menu ⋯ của sổ** là hai nút có viền nằm trong một hộp, một chữ ở giữa, một chữ lệch trái.
- **Menu cột phí** để dời cột, ẩn cột ở mọi sổ và link quản trị chung một nhóm.
- **Điều chỉnh cả tháng** dùng ô nhập mặc định của trình duyệt, viền đen.
- **VAT** có khung viền, nút tròn mặc định, một đoạn giải thích dài, chữ "(đang dùng)" rớt dòng.
- **Chi tiết phụ phí** là ngăn phải che đúng cột tiền đang cần nhìn, có thẻ trong thẻ và thùng rác viền đỏ ở mỗi dòng.
- **Khác Sheet** chèn một khung khoảng 160px vào giữa bảng.
- **Công thức** dùng bốn, năm màu chữ, ở 1280 thì rớt hai dòng.

## Giữ, vì đang đúng

Bấm một lần là gõ. Phép cộng Nợ đầu tháng → Phát sinh → Đã thu → Nợ cuối tháng. Phiếu thu đứng cạnh tổng kết. Dòng 35px. Menu trái navy. Công thức ở giữa thanh bảng nên không đẩy bảng. Hộp hủy phiếu cho thấy nợ trước → sau.
