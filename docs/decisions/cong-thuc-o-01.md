# CONG-THUC-O-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Trên bảng chuyến của Sổ khách, ô do máy tính ra thì bấm vào là thấy công thức, như Excel. Spec: [`specs/v7-cong-thuc-o.md`](../../specs/v7-cong-thuc-o.md).

1. **Ba ô:** Thành tiền, VAT 8%, DV hải quan (chỉ sổ có cột Cước tàu). Áp cho mọi sổ, cả chuyến web và dòng sổ gốc.
2. **Cách hiện:** công thức ở giữa thanh trên bảng chuyến, kèm tên từng khoản (từ 19/12/2026, [SO-DOI-SOAT-01](so-doi-soat-01.md), [THANH-CHUYEN-01](thanh-chuyen-01.md); trước đó là khung nổi dưới ô, không có tên), dạng `= số + số + số`. Mỗi số một màu; ô cùng hàng mà số đó lấy từ đó viền cùng màu. Không thêm biểu tượng hay chữ thường trực nào vào bảng.
3. **Công thức theo các ô đang vẽ:** sổ có cột Cước tàu và đủ số thì Thành tiền cộng ngang DV hải quan, Nội địa, phí, VAT như file Excel; chưa đủ thì lấy Giá trọn gói và Cước tàu đã có. VAT ghi phần chịu thuế nhân 8%, bỏ Bảo hiểm ra; từ 23/12/2026 ghi đúng các khoản đã chọn và mức 8% hay 10% của tháng ([VAT-SO-03](vat-so-03.md)).
4. **Không bịa:** chỉ hiện công thức khi cộng lại đúng bằng số máy chủ trả. Khác (dòng sổ gốc có Thành tiền ghi riêng) thì nói "Số ghi sẵn, không cộng từ các ô".
5. **Chỉ để xem:** không sửa số ở đó, không gửi lệnh. Điện thoại giữ khung chi tiết chuyến đang có.

## Ngày / nguồn

17/12/2026, chat. Người dùng hỏi có nên xem được Thành tiền "cấu thành từ gì", "áp dụng cho những cái có tính toán khác như VAT", giao "Làm luôn", rồi chốt cách hiện: "mình muốn nó như excel í".

## Hiệu lực và giới hạn

ĐÃ CHỐT mục đích và cách hiện theo lời người dùng; màu, vị trí khung và câu ở điểm 4 là ĐỀ XUẤT của Claude.

- Không đổi phép tính nợ. Trang nhân 8% chỉ để đối chiếu với `vat_vnd` trước khi hiện công thức, không hiện số tự tính ([VAT-SO-02](vat-so-02.md) điểm 2 giữ nguyên).
- Dòng Cộng, "Còn nợ cuối tháng" và các trang khác chưa có công thức.
