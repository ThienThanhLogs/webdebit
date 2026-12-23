# DEBIT-TREN-TO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Trên màn từ 761px, bấm **Debit note** là tờ debit (mẫu v4) hiện gần hết màn, bỏ cột chọn bên trái; chọn thẳng ở đúng chỗ in của nó trên tờ:

| Trên tờ | Chọn gì |
| --- | --- |
| Tên và địa chỉ công ty ở đầu trang | Đứng tên |
| BILL TO | Gửi cho |
| Tiêu đề cột Loading place | Kho, như nút lọc của Excel |
| Lề phải cạnh cột Amount (`+VAT`), hoặc tiêu đề cột VAT 8% khi đã có | VAT 8% |
| PAYMENT INFORMATION | Nhận tiền vào |
| Trước chỗ in ACCOUNT STATUS | Ô tích In thêm ACCOUNT STATUS |

Tháng, Tải Excel, PDF và ✕ ở đầu hộp.

Claude chọn, chờ người dùng xem (ĐỀ XUẤT):

1. Vùng chọn có viền mảnh luôn thấy; chỗ còn in `[Tên trường]` (chưa chọn khách, tài khoản) tô vàng. Chỉ nhắc, không chặn xuất, đúng ý "bảng có gì xuất nấy" của [DEBIT-NOTE-03](debit-note-03.md).
2. Khối PAYMENT in ở cuối tờ nên thường nằm dưới màn. Khi chưa thấy nó, một thanh nổi ở đáy ghi tiền về tài khoản nào (tên, loại tiền, 4 số cuối), bấm là tới. Lý do: đổi công ty đứng tên thì tài khoản tự đổi theo ([TAI-KHOAN-COT-E-01](tai-khoan-cot-e-01.md)), người xuất phải thấy.
3. Mở danh sách rồi Enter ngay thì giữ lựa chọn đang có, không nhảy về "Chưa chọn" như trước.
4. Xuất xong, tên file và lời nhắn là thẻ nổi, tờ debit vẫn thấy; đổi lựa chọn thì thẻ tự đóng vì lời nhắn đã cũ.
5. Điện thoại (tới 760px) giữ nguyên bố cục của [DIEN-THOAI-DEBIT-01](dien-thoai-debit-01.md): tờ debit thu vào 390px thì chữ quá nhỏ để bấm.

Không đổi: nội dung và số trên chứng từ, file Excel, PDF, phép kiểm, cách nhớ lựa chọn theo sổ, mẫu v3.

## Ngày / nguồn

23/12/2026, người dùng, chat, kèm ảnh hộp hai cột: "cái UI này cũng ko ok. mình nghĩ khi bấm xuất debit thì phải hiện gần full screen ra cái debit luôn, xong cho vùng chọn trực tiếp trên đó luôn nhỉ".

## Hiệu lực và giới hạn

Hướng ĐÃ CHỐT theo lời trên; năm điểm Claude chọn là ĐỀ XUẤT. Lên web khi người dùng đã xem ở máy và đồng ý ([GIAO-DIEN-CHO-DUYET-01](giao-dien-cho-duyet-01.md)). Thay bố cục màn rộng của luồng D ở [DEBIT-NOTE-03](debit-note-03.md); các ý khác của luồng D giữ nguyên.
