# DEBIT-TREN-TO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Trên màn từ 761px, bấm **Debit note** là tờ debit (mẫu v4) hiện hết màn, bỏ cột chọn bên trái; chọn thẳng ở đúng chỗ in của nó trên tờ, theo cách của Excel:

| Ô trên tờ | Chọn gì |
| --- | --- |
| Tên công ty ở đầu trang | Đứng tên |
| Dòng tên pháp lý, địa chỉ ở BILL TO | Gửi cho |
| Tiêu đề cột Loading place | Kho |
| Bốn dòng Beneficiary, Bank, Account, SWIFT ở PAYMENT | Nhận tiền vào |

Phần chưa in trên tờ thì không có chỗ để bấm, nên nằm ở đầu hộp: VAT 8%, ô tích In thêm ACCOUNT STATUS, cạnh tháng, PDF, Tải Excel và ✕.

Cách của Excel: ô đổi được có nút mũi tên như nút lọc; rê chuột hiện viền ô; bấm thì gõ thẳng trong ô (viền đậm), danh sách thả liền dưới ô; chọn xong viền ở lại ô vừa đổi.

Claude chọn, chờ người dùng xem (ĐỀ XUẤT):

1. Ô còn in `[Tên trường]` (chưa chọn khách, tài khoản) nền vàng nhạt. Chỉ nhắc, không chặn xuất, đúng ý "bảng có gì xuất nấy" của [DEBIT-NOTE-03](debit-note-03.md).
2. Màn đủ cao thì thấy trọn một tờ, khỏi cuộn (chữ bảng còn từ 11px); màn thấp thì tờ vừa bề ngang và cuộn. Khi chưa thấy trọn khối PAYMENT, một dải ở đáy hộp ghi tiền về tài khoản nào (tên, loại tiền, 4 số cuối), bấm là tới và đổi được ngay. Lý do: đổi công ty đứng tên thì tài khoản tự đổi theo ([TAI-KHOAN-COT-E-01](tai-khoan-cot-e-01.md)), người xuất phải thấy.
3. Mở danh sách rồi Enter ngay thì giữ lựa chọn đang có, không nhảy về "Chưa chọn" như trước.
4. Xuất xong, tên file và lời nhắn là thẻ nổi, tờ debit vẫn thấy; đổi lựa chọn thì thẻ tự đóng vì lời nhắn đã cũ.
5. Điện thoại (tới 760px) giữ nguyên bố cục của [DIEN-THOAI-DEBIT-01](dien-thoai-debit-01.md): tờ debit thu vào 390px thì chữ quá nhỏ để bấm.

Không đổi: nội dung và số trên chứng từ, file Excel, PDF, phép kiểm, cách nhớ lựa chọn theo sổ, mẫu v3.

Đã thử và bỏ: vùng chọn có khung viền, `+VAT` ở lề tờ, thanh nổi che khối PAYMENT (người dùng 23/12/2026: đúng hướng nhưng trình bày kém); vùng nền xanh có chữ "Đổi" (thêm khối màu mà chứng từ không có).

## Ngày / nguồn

23/12/2026, người dùng, chat, kèm ảnh hộp hai cột: "cái UI này cũng ko ok. mình nghĩ khi bấm xuất debit thì phải hiện gần full screen ra cái debit luôn, xong cho vùng chọn trực tiếp trên đó luôn nhỉ". Cùng ngày, sau khi xem bản đầu: "right direction but poorly design", rồi gửi ảnh file debit mở trong Excel: "any ideas? inspire from excel?".

## Hiệu lực và giới hạn

Hướng ĐÃ CHỐT theo lời trên; năm điểm Claude chọn là ĐỀ XUẤT. Lên web khi người dùng đã xem ở máy và đồng ý ([GIAO-DIEN-CHO-DUYET-01](giao-dien-cho-duyet-01.md)). Thay bố cục màn rộng của luồng D ở [DEBIT-NOTE-03](debit-note-03.md); các ý khác của luồng D giữ nguyên.
