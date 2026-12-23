# GHI-CHU-KHACH-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách có giấy nhớ màu vàng ở chỗ trống bên phải phiếu thu. Spec: [`specs/ghi-chu-khach.md`](../../specs/ghi-chu-khach.md).

1. **Nhiều tờ nhỏ, mỗi tờ một ý**, xếp cạnh nhau, tờ mới nhất trước. Mỗi tờ tối đa 500 ký tự, ghi tên người viết và ngày.
2. **Của cả khách, không của tháng:** đang xem tháng nào cũng thấy đủ các tờ.
3. **Thêm tờ không đẩy bảng chuyến.** Khối cao cố định; tờ không đủ chỗ thì có nút "còn n" mở hết.
4. **Vàng tươi chỉ dùng cho giấy nhớ.** Chữ thẳng, cùng phông với web; không nghiêng, không chữ viết tay, không nhiều màu.
5. **Không vào phép tính nào**, không đổi phiên bản sổ, không lên debit note hay bản in, bot Hỏi đáp không đọc.

## Đi kèm

- Lưu ở dấu `note` của `contact_mark` qua `/api/v7/marks` có sẵn ([ZALO-GROUP-01](zalo-group-01.md)); không có migration. API trả thêm `created_name`, tên ngắn của người viết.
- API không có lệnh sửa: sửa là ghi tờ mới rồi gỡ tờ cũ, nên tờ sửa mang tên người sửa và ngày sửa.
- Gỡ không hỏi lại, có nút Hoàn tác. Chữ, người và giờ gỡ còn trong DB, chưa có chỗ xem trên web, không vào Lịch sử của sổ.
- Khác [GHI-CHU-CHUYEN-01](https://github.com/ThienThanhLogs/webdebit/pull/1122): đó là ghi chú của một ô ở bảng chuyến (góc xanh), đây là của cả khách.

## Ngày / nguồn

23/12/2026, chat. Người dùng: "for the space left, we should build like space for user to pin yellow", "pin yellow note i mean", rồi "where the note" khi bản phiếu thu một cột chưa có, và gửi ảnh nhiều giấy nhớ dán cạnh nhau trên tường, hỏi có hợp không. Điểm 1 và màu vàng theo ý người dùng; điểm 2, 3, 5 và phần Đi kèm là cách làm của Claude.

## Hiệu lực và giới hạn

Người dùng đã giao làm; **chờ người dùng xem ở máy rồi mới merge**.

- Màn điện thoại: chưa có tờ nào thì không hiện gì, nên tờ đầu tiên phải thêm trên máy tính.
- Người khác vừa thêm tờ thì thấy sau khi quay lại tab hoặc khi sổ có bản mới.
- Trước ngày này `contact_mark` chưa có ghi chú nào. Sau hai tuần dùng thật thì đếm số tờ; không ai dùng thì bỏ, như thẻ Trao đổi ([BO-THE-KHACH-01](bo-the-khach-01.md)).
