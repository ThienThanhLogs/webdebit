# GIA-DON-VI-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Mọi đường nhập **đơn giá chuyến** trên web hỏi lại tại chỗ, trước khi gửi, khi giá nằm ngoài khoảng từ 1 triệu đến 1 tỷ đồng một chuyến:

1. Luật nằm ở model dùng chung (`priceDoubt` trong `so-khach-v7-model.js`); ô gõ ở Sổ khách, dán lô giá và ô triệu của Việc cần làm cùng gọi, không mỗi nơi một ngưỡng.
2. Chỉ là câu hỏi, không chặn: Sổ khách hỏi trong hộp nhỏ cạnh ô, "Giá chỉ <số> đ?" hay "Giá tới <số> đ?", với nút "Sửa lại" (lấy tiêu điểm) và "Vẫn ghi", không giải thích; dán lô ghi cờ vào dòng xem lại; Việc cần làm nêu "Kiểm lại đơn vị" ở đầu bước xem lại.
   Ở Sổ khách chỉ hành động cố ý mới là đồng ý (24/12/2026): phím nào không phải câu trả lời (Tab, chữ số…) cũng đưa về "Sửa lại"; muốn ghi thì bấm chuột, hoặc phím → rồi Enter; nút chỉ ghi đúng số đã hỏi; dưới ô giá là câu hỏi chứ không phải nút "Vẫn ghi", để bấm hai lần ở ô giá hàng dưới không thành đồng ý; bấm lại đúng chỗ vừa bấm, nhanh hay chậm, ở cột nào cũng không tính là đồng ý, con trỏ phải rời chỗ đó rồi mới bấm được "Vẫn ghi" (câu hỏi mở bằng phím thì không cần, chuột nằm sẵn ở nút vẫn bấm được); quay lại ô thì câu hỏi đóng; câu hỏi còn mở thì ô gõ trước vừa ghi xong không làm mất câu hỏi. Ghi phiếu thu hay thêm khoản trong khung Phụ phí thì sổ vẽ lại, câu hỏi đóng và giá chưa ghi.
3. Việc cần làm hiện đơn vị "triệu" cạnh ô nhập. Sổ khách bỏ nhãn "đồng, không phải triệu" từ 24/12/2026: câu hỏi ở (2) lo việc gõ nhầm đơn vị.
4. Không đổi luật tiền phía máy chủ: máy chủ vẫn không chặn khoảng giá.
5. Lệnh ghi giá ở Sổ khách mang theo phụ phí của chuyến. Phụ phí gửi kèm là số đang có trong sổ lúc ghi, không phải số lúc mở ô hay lúc dán (24/12/2026): câu hỏi giá hoặc khung xem lại giá dán còn mở mà gõ phụ phí cùng chuyến thì lưu giá không trả phụ phí về số cũ. Máy chủ từ chối một ô thì ô đó về ngay số máy chủ xác nhận lần cuối, kể cả khi sổ không đọc lại được; ô đã lưu giữ nguyên. Ô gõ trong lúc sổ đang đọc lại vẫn nhận, gửi sau khi đọc xong; không chặn, vì ô bị chặn vẫn mở và giữ số, người gõ xuống cột sẽ gõ dính số kế tiếp vào. Sổ đọc về mà dòng của ô đó vừa bị người khác đổi thì không gửi, câu "Chưa lưu …" đếm cả ô đó. Bản sổ cũ hơn ô vừa lưu mà về muộn (bấm Làm mới lúc mạng chậm) thì bỏ, để giá gõ sau đó không gửi kèm phụ phí cũ.

Cùng đợt, mọi ô gõ số tiền (Thu chi "Số đúng", Chat Zalo "Đánh dấu", Sổ khách) đọc bằng một bộ đọc chặt (`CongNoFormat.readVnd`): chỉ chữ số hoặc nhóm ngăn nghìn đều; số lẻ như "1,5" bị từ chối, cả số có phẩy thập phân sau dấu chấm nghìn, không bỏ dấu rồi đọc thành số khác.

## Lý do

Ô Đơn giá của Sổ khách tính bằng đồng, ô giá của Việc cần làm tính bằng triệu. Gõ "45" ở Sổ khách ghi 45 đồng, nợ thấp đúng phần 45 triệu, không ai được hỏi (audit 23/11/2026). Giá trị số 1 của sản phẩm là hết ghi nhầm tiền: máy chặn sai trước khi hỏi người.

## Ngày / nguồn

23/11/2026, audit frontend F1, F2 và yêu cầu sửa của người dùng. 24/12/2026: người dùng chê câu hỏi nhiều chữ ("i dont like a UI which is condense of text and description like this"), xem hai bản phác và chọn bản hỏi ngắn ("Short question"); bản kia cho chọn sẵn số nhân một triệu, không lấy vì máy đoán số tiền. Mục (5): review bản hỏi ngắn trước khi đưa lên thấy phụ phí có thể về số cũ; người dùng xem nguyên nhân rồi bảo sửa ("Fix it"). Phiên riêng review thấy thêm hai chỗ, bấm chậm lần hai ở cột phí và phụ phí bị từ chối lúc máy chủ lỗi hai lần liền; người dùng bảo sửa cả hai ("Fix both"). Bản sửa đầu cho chỗ thứ hai chặn mọi ô tới khi đọc lại được sổ, làm phụ phí gõ liền nhau dính thành một số; người dùng đồng ý đổi cách ("Change the fix"). Lượt review kế tiếp thấy hai lỗi có từ trước, lúc máy chủ hay mạng chậm: gõ khi sổ đang đọc lại thì phụ phí dính số, và bản sổ cũ về muộn xóa phụ phí vừa lưu; người dùng xem nguyên nhân rồi bảo sửa cả hai ("Fix both bugs"). Đếm chỉ đọc trong Lịch sử: chưa có lần sửa giá nào trả phụ phí về số trước đó.

## Hiệu lực và giới hạn

ĐÃ CHỐT 23/11/2026, cách hỏi ở Sổ khách đổi 24/12/2026. Bảng giá (so-khach-v7-price-ui.js) chưa dùng luật này. Ô phụ phí gõ tay chưa có ngưỡng. Dán cả cột phụ phí riêng ở Sổ khách (từ 25/11/2026, WEB-CHINH-01, ĐỀ XUẤT của Claude) ghi cờ "nghi sai đơn vị" ở dòng xem lại khi một ô ngoài 10.000 đ – 100 triệu đ (trị tuyệt đối, `feeDoubt`); cũng chỉ hỏi, không chặn.

- [ ] Kiểm lại 2027-01-07: đếm trong Lịch sử (chỉ đọc) số đơn giá ghi ở Sổ khách ngoài khoảng 1 triệu đến 1 tỷ đồng từ khi bỏ nhãn đơn vị; có lần gõ nhầm lọt qua thì xem lại câu hỏi.
