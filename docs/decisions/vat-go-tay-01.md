# VAT-GO-TAY-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Tháng sổ đã tự cộng VAT mà người dùng gõ thêm một khoản phụ phí trông như VAT thì web hỏi trước khi ghi. **Hỏi, không chặn**: trả lời ghi thì vẫn ghi được.

1. Khoản trông như VAT là khoản có số tiền bằng đúng VAT đang hiện của chuyến, hoặc bằng đúng 8% hay 10% đơn giá khi đơn giá của tháng đó chịu VAT. So từng đồng, tròn như máy chủ.
2. So **số tiền**, không so tên loại: danh mục không có loại VAT, VAT gõ tay lâu nay nằm ở cột phí thường.
3. Áp cho mọi chỗ gõ phụ phí ở Sổ khách: ô cột riêng, hộp phụ phí (thêm, sửa số, thêm cho nhiều chuyến), dán cả cột.

Cách làm, Claude chọn:

- Ô cột riêng dùng dòng hỏi tại chỗ của [`GIA-DON-VI-01`](gia-don-vi-01.md): "Không ghi" giữ tiêu điểm và trả ô như cũ, gõ theo đà không thành lời đồng ý. Hộp phụ phí dùng hộp hỏi "Thôi". Dán cả cột thì nêu ở "Lưu ý" và ở đúng dòng của khung xem lại.
- Luật ở một chỗ (`typedVat` trong `so-khach-v7-phi-model.js`). Máy chủ không đổi, không có migration.
- Dòng hỏi về số tiền còn mở thì sổ chưa vẽ lại (cả câu hỏi đơn giá lạ). Trước đó gõ giá rồi gõ luôn ô sau, lệnh giá ghi xong là câu hỏi biến mất.

## Ngày / nguồn

24/12/2026, người dùng, chat. Claude rà lại [`VAT-SO-03`](vat-so-03.md), báo khả năng tính VAT hai lần khi gõ tay VAT vào tháng sổ đã tự cộng, đề xuất hỏi "VAT đã cộng rồi, ghi thêm khoản này?". Người dùng: "Build the warning".

Đo chỉ đọc trên web 24/12/2026, chỉ đếm: 7 sổ đang có chuyến ở tháng tính VAT, 271 khoản phụ phí ở các tháng đó. Áp luật này thì chỉ 1 khoản bị hỏi, và khoản đó là phí thường trùng số. Vì vậy câu hỏi nói "có thể", không khẳng định.

## Hiệu lực và giới hạn

ĐÃ CHỐT. Đóng điểm CÒN MỞ của [`VAT-SO-02`](vat-so-02.md) và [`VAT-SO-03`](vat-so-03.md) về khoản VAT gõ tay. Chưa hỏi ở các trường hợp sau:

- Gõ phụ phí trước rồi mới gõ đơn giá: lúc gõ phí chưa có giá để so.
- Chuyến đã có VAT gõ tay ở tháng không tính VAT, rồi đổi ngày sang tháng có tính.
- Phụ phí nhận từ file chi phí và tiền bảo hiểm máy ghi: không phải gõ tay.
- [ ] Kiểm lại 2027-01-07: đếm khoản phụ phí ghi từ 24/12 ở tháng có VAT mà trùng VAT (chỉ đọc, cùng phép đo trên), và hỏi người nhập có bị hỏi nhầm không. Hỏi nhầm nhiều, hoặc không ai còn gõ VAT tay, thì đề xuất bỏ.
