# GIA-DON-VI-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Mọi đường nhập **đơn giá chuyến** trên web hỏi lại tại chỗ, trước khi gửi, khi giá nằm ngoài khoảng từ 1 triệu đến 1 tỷ đồng một chuyến (luật và cách hỏi ở Sổ khách sửa đổi 26/12/2026, cuối trang):

1. Luật nằm ở một chỗ dùng chung (`so-khach-v7-gia-la.js`); ô gõ ở Sổ khách, dán lô giá và ô triệu của Việc cần làm cùng gọi, không mỗi nơi một ngưỡng.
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

ĐÃ CHỐT 23/11/2026, cách hỏi ở Sổ khách đổi 24/12/2026, sửa đổi 26/12/2026 (thẻ v400). Bảng giá (so-khach-v7-price-ui.js) chưa dùng luật này. Ô phụ phí gõ tay chưa có ngưỡng. Dán cả cột phụ phí riêng ở Sổ khách (từ 25/11/2026, WEB-CHINH-01, ĐỀ XUẤT của Claude) ghi cờ "nghi sai đơn vị" ở dòng xem lại khi một ô ngoài 10.000 đ – 100 triệu đ (trị tuyệt đối, `feeDoubt`); cũng chỉ hỏi, không chặn.

- [ ] Kiểm lại 2027-01-07: đếm trong Lịch sử (chỉ đọc) số đơn giá ghi ở Sổ khách ngoài khoảng 1 triệu đến 1 tỷ đồng từ khi bỏ nhãn đơn vị; có lần gõ nhầm lọt qua thì xem lại câu hỏi.

## Sửa đổi 26/12/2026: giá lạ chờ ở ô, so cả với giá của sổ

ĐÃ CHỐT hướng làm. Spec: [đơn giá lạ chờ ở ô](../../specs/v7-gia-la-cho-o.md).

1. **Luật.** Giá lạ là giá ngoài khoảng 1 triệu đến 1 tỷ đồng, hoặc thấp hơn hay cao hơn từ 5 lần so với mọi giá khác của sổ trong 90 ngày tới ngày chuyến, chỉ so với chuyến đang được tính tiền. Sổ chưa có giá nào trong 90 ngày đó, hay chuyến chưa có ngày, thì chỉ còn khoảng cố định. Ô giá, dán cột giá và Việc cần làm cùng gọi một luật. Bảng giá, phụ phí và máy chủ vẫn ngoài luật.
2. **Sổ khách không hỏi lúc đang gõ.** Giá lạ đứng chờ trong ô, chưa ghi, con trỏ đi tiếp như vừa lưu. Câu hỏi chỉ mở khi người dùng quay lại ô đó, con trỏ vẫn ở ô; trả lời xong, hay bấm Esc để giá đó chờ tiếp, thì con trỏ về chỗ đang gõ dở, để số kế tiếp trên giấy vào đúng chuyến của nó. Trang không chắc là ô nào (vừa gõ thêm số ở chỗ khác) thì không đoán: con trỏ dừng ở dòng tổng, số gõ ở đó chỉ được nêu ra. Cột giá gõ hết rồi mà giá ngay dưới cũng đang chờ thì trả lời xong con trỏ xuống đó, để trả lời một mạch. Với đơn giá ở Sổ khách, các vế này của (2) không còn áp dụng: hỏi trước khi gửi; nút "Sửa lại" lấy tiêu điểm; phím không phải câu trả lời đưa về "Sửa lại"; quay lại ô thì câu hỏi đóng; sổ vẽ lại thì câu hỏi đóng. Còn nguyên: câu hỏi ngắn, hai nút; chỉ hành động cố ý là đồng ý (bấm lại đúng chỗ vừa bấm không tính, dùng phím thì → rồi Enter hay phím cách); máy không đoán giá.
3. **Số chờ chưa phải giá.** Chuyến tính như chưa có giá, hoặc giữ giá cũ. Số chờ chỉ ở trong tab đang mở, người khác không thấy; đóng tab thì trình duyệt hỏi trước. Nó cũng chưa phải lệnh: không nằm trong hàng đợi, không lệnh nào phải chờ hay mang nó theo (ngoại lệ của "Một cửa cho mọi lệnh" ở [`HANG-DOI-GIU-SO-01`](hang-doi-giu-so-01.md)). Debit note xuất theo số trong sổ, không chặn ([`DEBIT-NOTE-03`](debit-note-03.md)).
4. **Hết chuyến.** Enter ở chuyến cuối đưa con trỏ xuống dòng tổng. Số gõ ở đó không vào chuyến nào và màn nói ra. Trước đó số gõ dư đè lên giá của chuyến cuối. Cũng dừng như vậy khi Enter đưa con trỏ tới một hàng mà tờ giấy có thể không có (chuyến chờ kiểm, bị loại, vừa bị xóa, dòng phí lẻ) và một số được gõ ở đó: đi tiếp hay nhảy qua đều có lúc làm mọi giá sau lệch một chuyến (ĐỀ XUẤT, điểm *(tự chọn)* trong spec).

**Lý do.** Audit Sổ khách 24/12/2026 dựng lại được ba lỗi trên số bịa: câu hỏi mở ra lấy con trỏ nên các giá gõ tiếp vào nhầm chuyến; gõ thiếu một số 0 thì hầu như không bị hỏi; gõ dư một giá thì đè giá cuối. Đo chỉ đọc trên 10.052 giá của 239 sổ: thiếu một số 0 bị hỏi 94,3% (khoảng cố định: 8,4%), giá đúng bị hỏi 6 lần (khoảng cố định: 3).

**Nguồn.** 26/12/2026, thẻ v400. Người dùng xem ảnh Bây giờ, A, B kèm trang gõ thử, đã đọc điểm yếu của A (chỉ người gõ thấy số chờ, đóng tab thì mất, xác nhận tốn hai lần bấm), rồi chọn A bằng câu "Pass on all four" cho bốn thẻ cùng lúc. Không chọn B, ghi luôn rồi đánh dấu: giá sai nằm trong nợ tới khi có người trả lời. Các điểm ghi *(tự chọn)* trong spec là ĐỀ XUẤT của Claude, chờ người dùng xem bản chạy được.
