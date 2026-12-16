# COT-CUOC-TAU-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người lập sổ của một khách giữ công nợ trong file Excel và nhắn rằng không biết nhập web thế nào cho khớp. Khách này tự trả cước tàu cho hãng tàu, nên nợ của mỗi container là giá trọn gói trừ cước tàu, cộng phí phát sinh, rồi cộng VAT 8%. Web chỉ có một ô Đơn giá, không có chỗ ghi cước tàu. Ngày 16/12/2026 người dùng giao trong chat: "phải sửa cả giao diện (ý là các cột) cho c ấy điền được giống trên excel nữa".

1. **Cột Cước tàu.** Đây là khoản khách tự trả hãng tàu, trừ khỏi tiền. Người nhập gõ số dương như trong Excel, máy ghi thành khoản trừ. Khoản này đi đúng đường của phụ phí: vào Thành tiền, VAT trên cả chuyến, số dư, Lịch sử và phân bổ.
2. **Cột Cước tàu chỉ của từng sổ.** Thêm bằng "+ Cột phí" ở sổ cần dùng ([COT-PHU-PHI-03](cot-phu-phi-03.md)). Không đưa vào bộ cột chung được, vì đa số khách không tự trả cước tàu.
3. **Sổ có cột Cước tàu thì có thêm hai cột đứng ngay trước nó: DV hải quan và Nội địa.** Hai cột này tách giá trọn gói ra như Excel, không cộng thêm vào nợ.
   - **Nội địa** là số người nhập gõ, lưu theo chuyến. Sửa số này không đổi nợ.
   - **DV hải quan** do máy tính: Đơn giá trừ Cước tàu trừ Nội địa. Thiếu một trong ba số thì ô để trống, không coi số thiếu là 0. Ra số âm thì ô chữ đỏ, rê chuột có lời nhắc kiểm lại.
4. **Chuyến đã có giá mà chưa có cước tàu thì ô Cước tàu ghi "chưa nhập".** Nợ của chuyến đó đang cao hơn thật đúng bằng phần cước tàu, nên màn phải cho thấy.
5. **Sổ có cột Cước tàu gọn lại để đủ chỗ.** Cột chung còn trống ẩn cả ở tháng mở, nút "Hiện N cột phí trống" mở lại. Tháng đang xem chỉ có một shipper thì không có cột Shipper; tháng có hai shipper thì cột trở lại. Ở khung 1265 ô Cước tàu nằm trọn trong màn khi chưa cuộn. Cuộn ngang thì Số container đứng yên bên trái, Thành tiền đứng yên bên phải.
6. **Dán cả cột từ Excel được ở ba ô Cước tàu, Nội địa và Phí phát sinh**, qua bước xem lại như dán giá.

Debit note của sổ này in DV hải quan, Nội địa và Cước tàu như file Excel khách đang nhận, tổng giấy bằng tổng Thành tiền ([`DEBIT-NOTE-07`](debit-note-07.md), thay câu "hai cột tách là nội bộ, không in" cùng ngày).

## Ngày / nguồn

16/12/2026, chat. Người dùng giao việc và mục đích; công thức lấy từ file Excel người lập sổ gửi cùng ngày. Cách làm (1)–(6) là ĐỀ XUẤT của Claude theo mục đích đó.

## Hiệu lực và giới hạn

ĐÃ CHỐT mục đích (điền được như Excel) theo lời người dùng; cách làm là ĐỀ XUẤT. [Spec](../../specs/v7-cot-cuoc-tau.md). ĐÃ TRIỂN KHAI trên `hao` 16/12/2026, đã bật ở sổ 149 ([nhật ký](../deploys/2026-12-16-cot-cuoc-tau.md)).

- Không đổi quy tắc tiền: không thêm công thức nợ nào. Thành tiền vẫn là đơn giá cộng phụ phí cộng VAT ([VAT-SO-02](../decisions.md#vat-so-02)); cước tàu là một khoản phụ phí âm.
- Dòng sổ gốc (nhập từ Sheet cũ) có ô Cước tàu như mọi cột phí, không có ô Nội địa.
- Tháng khóa theo luật phụ phí: phải mở khóa mới sửa được Cước tàu và Nội địa.
- Bảng phụ phí của kho (hàng chờ PS) không nói tới cước tàu, nên phép so với bảng đó bỏ khoản này ra ngoài và ghi lại nguyên khi tách phí.
