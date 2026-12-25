# VAT-MOT-CHUYEN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Một chuyến trong tháng có VAT bỏ được VAT riêng, khi khách trả riêng chuyến đó và không lấy hóa đơn. Bổ sung [`VAT-SO-03`](vat-so-03.md): tháng và khoản vẫn đặt ở hộp VAT, quyết định này là ngoại lệ của từng chuyến.

1. **Bấm chuột phải vào ô VAT, chọn "Không tính VAT chuyến này".** Bấm lại thì là "Tính lại VAT chuyến này". Mục này cũng có trong menu ⋯ cuối dòng.
2. **Cả chuyến không có VAT**, gồm đơn giá và mọi phụ phí. Các chuyến khác giữ nguyên.
3. **Ô VAT ghi chữ "Không VAT"**, không để trống, để không đọc nhầm thành thiếu số.
4. **Debit note và file Excel** không có VAT ở chuyến đó.
5. **Phiếu thu phân bổ lại theo nợ cũ trước**, như khi sửa đơn giá.
6. **Lịch sử ghi người làm**, VAT và Thành tiền trước → sau.

Cách làm, Claude chọn:

- Dấu bỏ VAT đi theo chuyến. Sau đó sửa giá, thêm phụ phí hay đổi mức VAT của tháng thì chuyến vẫn không có VAT, tới khi có người bấm Tính lại.
- Chuyến chưa có giá cũng bỏ trước được; có giá sau thì Thành tiền không cộng VAT.
- Tháng không tính VAT thì không có mục này.
- Khóa tháng chỉ chặn máy, như mọi lệnh sửa tiền khác ([BO-KHOA-THANG-01](bo-khoa-thang-01.md)).

Không dùng phụ phí âm để trừ VAT: nợ ra đúng nhưng debit note vẫn in VAT cho chuyến đó.

## Ngày / nguồn

25/12/2026, chat. Người nhập sổ hỏi bỏ được VAT của riêng một container không, vì khách trả riêng và không lấy hóa đơn. Claude đưa hai bản phác: chuột phải ở ô VAT, hoặc tích dòng rồi bấm nút ở thanh việc làm. Người dùng chọn: "Right-click VAT cell".

Điểm 1 (chỗ bấm) người dùng chọn. Điểm 2–6 và việc dấu bỏ VAT đi theo chuyến do Claude đề xuất. Cùng ngày Claude đưa bản chạy ở máy, hỏi có đồng ý với cách làm và các quy tắc này không; người dùng trả lời: "Yes, I agree".

## Hiệu lực và giới hạn

Đã code 25/12/2026, migration `2026-12-25-v7-vat-mot-chuyen.sql`. ĐÃ CHỐT điểm 1–6; người dùng đồng ý bản chạy ở máy ([GIAO-DIEN-CHO-DUYET-01](giao-dien-cho-duyet-01.md)). Phiên riêng review cùng ngày: không thấy đường nào ra sai tổng; tìm ra một lỗi màn hình (bấm bỏ VAT khi còn thao tác chưa rõ kết quả thì không báo gì), đã sửa để hiện câu báo như các lệnh khác. Người dùng xem ảnh Trước/Sau của câu báo đó và đồng ý ("Message looks good"). ĐÃ TRIỂN KHAI trên `hao` 25/12/2026 ([nhật ký](../deploys/2026-12-25-vat-mot-chuyen.md)); chưa có lượt bỏ VAT thật nào.

Giới hạn:
- Mỗi lần một chuyến; điện thoại chỉ xem.
- Máy không biết VAT đã được trừ tay. Chuyến có phụ phí Giảm trừ hay điều chỉnh âm để bù VAT mà bấm bỏ VAT nữa thì nợ giảm hai lần: xóa khoản bù trước rồi mới bỏ VAT.
- Dấu bỏ VAT đi theo chuyến. Xóa chuyến rồi nhập lại thì là chuyến mới, có VAT như tháng đó, phải bấm lại.

- [ ] Kiểm lại 2027-01-15: đếm trên `hao` (chỉ đọc) số chuyến đã bỏ VAT (`vat_skip_rev`), trên bao nhiêu sổ; không ai dùng thì đề xuất bỏ.

[Spec](../../specs/v7-so-vat.md#bỏ-vat-của-riêng-một-chuyến-vat-mot-chuyen-01).
