# SO-GON-08

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách (bản live) giữ nguyên cách dùng; chỉ sửa chất lượng thị giác và độ rõ, đưa CSS về bộ biến chung.

**Giữ nguyên** (người dùng chốt trước khi giao việc):

1. Bố cục, bộ cột, thứ tự cột, số lần bấm, vị trí khối công nợ và khối phiếu thu.
2. Ba màu nhóm cột: xanh Đơn giá, vàng phụ phí, lục Thành tiền (nay là biến `--col-price*`, `--col-fee*`, `--col-total*`).
3. Cột phí trống không ẩn mặc định ở tháng mở ([SO-GON-07](so-gon-07.md)); nút "Ẩn N cột phí trống" giữ như cũ.
4. Sửa thẳng tại ô: Enter, Tab hay rời ô là lưu, Esc trả lại, không qua nút ⋯.
5. Nút giữ viền và chữ như cũ, không nhạt đi hay nhỏ đi.
6. Phiếu thu luôn hiện sẵn.
7. Khung chính 1280×560 (1265 khi có thanh cuộn); 1920×911 chỉ để kiểm thêm.

**Chốt thêm** (người dùng trả lời từng câu):

8. Tháng chỉ một chuyến vẫn giữ dòng cộng (nút "+ Điều chỉnh cả tháng" luôn một chỗ).
9. Hỏi đáp giữ cả hai lối vào: mục menu trái và nút nổi góc phải dưới.
10. Bỏ chữ "Sổ khách /" trước tên khách ở đầu trang (menu trái đã cho biết đang ở Sổ khách).
11. Tháng không có dữ liệu giữ thẻ mờ trên dải tháng.
12. Dòng cont có phụ phí phát sinh cần xem được gắn dấu ngay trên dòng, ngoài dải báo.
13. Giữ nút ổ khóa tháng như cũ (không tách chữ trạng thái khỏi nút).
14. Giữ chỗ các nút "+ Điều chỉnh cả tháng", "Ẩn cột trống", "+ Cột phí".
15. Cột STT dùng khi trao đổi với khách: giữ.
16. Bỏ nút ☰ bung menu rộng.
17. Màu tông xanh-xám riêng của Sổ khách gộp về biến chung của `cong-no-theme.css`; gói đổi hình phải gửi ảnh Trước/Sau chờ duyệt rồi mới merge.

**Chốt thêm 10/12/2026** (người dùng trả lời câu hỏi khi soát bảng vẽ canvas 9/12 với mã thật):

18. Giữ tông màu chung của `cong-no-theme.css`: không đổi xám sang tông lạnh, không làm nền trang sáng hơn.
19. Dòng chuyến giữ cao 35px (38px làm khung 1280×560 thấy 4 chuyến thay vì 5 trước khi cuộn).
20. Khung 1280: cột chữ (Hãng tàu, Shipper, Ngày chuyến, Tuyến) có lề 8px; Đơn giá hẹp lại nhường chỗ cho Shipper, tổng bề ngang bảng không đổi (chưa làm).

## Ngày / nguồn

9/12/2026, chat. Cùng ngày người dùng thử vẽ lại màn trên canvas thiết kế (ba hướng) và loại cả ba vì kém tiện hơn bản đang chạy. Mục 1–7 có trong lời giao việc; mục 8–17 trả lời câu hỏi Claude đưa ra cùng ngày. Mục 18–20: 10/12/2026, chat.

## Hiệu lực và giới hạn

ĐÃ CHỐT. Chỉ đổi cách hiện: không đổi luồng, dòng tiền, số dư, phân bổ, phím tắt hay quyền ghi. Nguồn đúng của biến là `cong-no-web-handoff/preview/cong-no-theme.css`; Sổ khách chưa nạp file đó nên chép các biến cùng tên, cùng giá trị vào khối `:root` của `so-khach-v7-priority.css`.

Triển khai theo gói: gói 1 (#948, biến cho màu lệch không đáng kể, bo góc, cỡ chữ; không đổi hình), gói 1b (#949, gộp các họ màu còn lại, mục 17), gói 2 (#950, ô gõ được: rê chuột hiện viền mảnh và con trỏ chữ, đang sửa có viền đậm; Thành tiền và dòng cộng không đổi khi rê; gạch ô phí trống nhạt hơn số thật nhưng vẫn đạt tương phản; dòng cộng của cột không có số để trống), gói 4 (#952, `mockups/DESIGN.md` cùng tên và giá trị token với `cong-no-theme.css`, có test giữ khớp) và gói 3 (#951, chia bề ngang: chỗ dư ở màn rộng cho cột phí riêng trước tới khi tên loại phí nằm một dòng, Tuyến và Shipper có trần 300/240px, phần còn lại chia đều; khối phiếu thu rộng tối đa 800px nên nút "+ Ghi phiếu thu" đứng gần bảng phiếu; màn 1280 và 1265 không đổi điểm ảnh nào). Mục 12 có sẵn từ trước gói 1: dòng có phụ phí phát sinh cần xem được tô nền vàng nhạt và có nhãn cam trong ô Khác ([PS-O-KHAC-01](ps-o-khac-01.md)). Gói 5 (#953): mục 10 (đầu trang chỉ còn "Tên khách ▾") và mục 16 (màn máy tính không còn nút ☰; điện thoại giữ ☰ vì đó là chỗ mở menu duy nhất). Mục 16 áp thêm cho menu chung của các trang khác (`app-nav.css`: Tổng quan, Công nợ theo tháng, Hỏi đáp…) cho menu giữa các trang khớp nhau (người dùng giao 10/12/2026): màn máy tính không còn ☰, menu bung rộng chỉ còn ở điện thoại. Gói 6 (10/12/2026): hai thẻ (công nợ tháng, chuyến) bo `--radius` và đổ bóng `--shadow` như `.card` của các trang khác; số "Còn nợ cuối tháng" 22px (bỏ dòng đè 20px nằm ngoài thang chữ); vị trí khối và bề ngang cột không đổi. Gói 7 (10/12/2026), dòng cộng cuối bảng chuyến ở màn máy tính: chữ "Cộng" ở cuối ô đầu, sát số tổng (điện thoại giữ "Cộng tháng, bằng Phát sinh"); trả lại nét trên 2px màu `--line`; nút "+ Điều chỉnh cả tháng" cùng kiểu nút "+ Cột phí" (chữ 14px, cao 36px, viền `--control-line`, bo `--radius-md`), vẫn ở chỗ cũ; dòng cộng vẫn cao 40px, bề ngang cột và màn điện thoại không đổi.
