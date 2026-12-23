# GHI-CHU-KHACH-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách có giấy nhớ ở chỗ trống bên phải phiếu thu. Spec: [`specs/ghi-chu-khach.md`](../../specs/ghi-chu-khach.md).

1. **Nhiều tờ nhỏ, mỗi tờ một ý**, xếp cạnh nhau, tờ mới nhất trước. Mỗi tờ tối đa 500 ký tự, ghi tên người viết và ngày.
2. **Của cả khách, không của tháng:** đang xem tháng nào cũng thấy đủ các tờ.
3. **Thêm tờ không đẩy bảng chuyến.** Khối không cao hơn khối phiếu thu; mở đủ phiếu thu thì hiện thêm một hàng tờ, còn thiếu chỗ thì có nút "Xem cả n".
4. **Màu xanh nhạt sẵn có của web**, cùng xanh với góc báo ghi chú ở ô bảng chuyến; không thêm màu mới. Chữ thẳng, cùng phông với web; không nghiêng, không chữ viết tay, không nhiều màu.
5. **Không vào phép tính nào**, không đổi phiên bản sổ, không lên debit note hay bản in, bot Hỏi đáp không đọc.
6. **Mỗi tờ kèm được một ảnh**, có chữ hay không đều được: dán Ctrl + V, kéo vào khung hoặc chọn trong máy (điện thoại: máy ảnh). Ảnh nhỏ nằm cạnh chữ, cỡ tờ không đổi; bấm vào ảnh trong khung sửa thì xem lớn. Ảnh trong ghi chú không phải ảnh chứng từ của phiếu thu.

## Đi kèm

- Lưu ở dấu `note` của `contact_mark` qua `/api/v7/marks` có sẵn ([ZALO-GROUP-01](zalo-group-01.md)). API trả thêm `created_name`, tên ngắn của người viết.
- Ảnh nằm ở bảng mới `mark_image`, theo từng sổ, cùng ảnh thì chỉ lưu một lần; tờ trỏ tới ảnh nên sửa chữ không gửi lại ảnh. Chỉ thêm, không sửa hay xóa: gỡ tờ thì ảnh vẫn còn trong DB. PNG, JPG, WebP, dưới 2 MB; trang thu cạnh dài về 1600px trước khi gửi. Có migration, triển khai theo [runbook](../v7-deploy-runbook.md#ảnh-trong-giấy-nhớ-của-khách-ghi-chu-khach-01--nâng-db-đang-có).
- API không có lệnh sửa: sửa là ghi tờ mới rồi gỡ tờ cũ, nên tờ sửa mang tên người sửa và ngày sửa.
- Gỡ không hỏi lại, có nút Hoàn tác. Chữ, người và giờ gỡ còn trong DB, chưa có chỗ xem trên web, không vào Lịch sử của sổ.
- Khác [GHI-CHU-CHUYEN-01](ghi-chu-chuyen-01.md): đó là ghi chú của một ô ở bảng chuyến (góc xanh), đây là của cả khách.

## Ngày / nguồn

23/12/2026, chat. Người dùng: "for the space left, we should build like space for user to pin yellow", "pin yellow note i mean", rồi "where the note" khi bản phiếu thu một cột chưa có, và gửi ảnh nhiều giấy nhớ dán cạnh nhau trên tường, hỏi có hợp không. Xem bản vàng ở máy, người dùng chê: "we should change colour of the note, yellow so ugly with our screen"; Claude so bốn màu trên màn thật rồi chọn xanh nhạt. Sau đó người dùng giao thêm ảnh: "cho chèn ảnh vô note luôn nha". Điểm 1 theo ý người dùng; mỗi tờ một ảnh, điểm 2, 3, 5, màu thay thế và phần Đi kèm là cách làm của Claude.

## Hiệu lực và giới hạn

ĐÃ CHỐT 23/12/2026: người dùng thử giấy nhớ trên bản xem ở máy, rồi giao đưa lên web ("Put it live") sau khi có thêm ảnh. Lên `hao` 23/12/2026 ([nhật ký](../deploys/2026-12-23-ghi-chu-khach-anh.md)).

- ĐÃ CHỐT 23/12/2026, lượt hai: cỡ và khoảng cách của các tờ (điểm 3), bấm ảnh lúc đang tải vẫn mở, và cách đặt hai nút khi cửa sổ hẹp (dưới khoảng 1000px, đã lên web từ lượt đầu mà chưa ai xem). Bản đầu có một dải 84px cố định, mở đủ phiếu thu thì dưới các tờ trống mà vẫn còn tờ bị giấu; người dùng: "about the scaling, space, im not sure if it is good enough", được đưa ảnh Trước / Sau và trang xem ở máy, rồi trả lời "Put it live".
- Màn điện thoại: chưa có tờ nào thì không hiện gì, nên tờ đầu tiên phải thêm trên máy tính.
- Người khác vừa thêm tờ thì thấy sau khi quay lại tab hoặc khi sổ có bản mới.
- Trước ngày này `contact_mark` chưa có ghi chú nào. Sau hai tuần dùng thật thì đếm số tờ; không ai dùng thì bỏ, như thẻ Trao đổi ([BO-THE-KHACH-01](bo-the-khach-01.md)).
