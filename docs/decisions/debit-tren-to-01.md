# DEBIT-TREN-TO-01

[← Sổ quyết định](../decisions.md)

**24/12/2026: thay một phần bằng [DEBIT-THONG-TIN-IN-01](debit-thong-tin-in-01.md).** Hộp mở ra là ba khối thông tin sẽ in và bảng gọn, tờ in nằm sau nút Xem bản in; bỏ bảy ô một hàng và lối bấm chữ trên tờ. Còn hiệu lực: hộp giữa màn không trải hết màn, mọi lựa chọn một vùng không trôi khi cuộn, tên cột và dòng tổng đứng yên, tờ liền gói gọn như Excel, các điểm 3, 4, 5, 6, 7.

## Quyết định

Trên màn từ 761px, bấm **Debit note** là tờ debit (mẫu v4) mở thành một hộp ở giữa màn, bỏ cột chọn bên trái; hộp cao vừa tờ nên không thừa chỗ, trang sổ mờ phía sau.

Mọi lựa chọn nằm **một hàng ở đầu hộp**, không trôi khi cuộn tờ, nên tháng nhiều chuyến cũng không phải đi tìm chỗ chọn: Tháng, Kho, Đứng tên, Nhận tiền vào, Gửi cho, VAT, In thêm ACCOUNT STATUS. Hàng trên là tên sổ, dòng tóm tắt, PDF, Tải Excel và ✕.

Bấm thẳng vào chữ in trên tờ vẫn đổi được, ô gõ mở ngay tại đó:

| Chữ trên tờ | Đổi gì |
| --- | --- |
| Tên công ty ở đầu trang | Đứng tên |
| Dòng tên pháp lý, địa chỉ ở BILL TO | Gửi cho |
| Bốn dòng Beneficiary, Bank, Account, SWIFT ở PAYMENT | Nhận tiền vào |

Tờ trên màn gói gọn như file Excel: trải hết bề ngang hộp, PAYMENT ngay dưới dòng tổng, cả danh sách là một tờ liền. Tháng nhiều chuyến thì tờ cuộn trong hộp, hàng tên cột và dòng tổng đứng yên như Freeze Panes. Khổ A4, chia trang và số trang chỉ có khi in PDF.

Ô VAT ghi đúng mức của tháng đang chọn ([VAT-SO-03](vat-so-03.md)) và vẽ lại khi đổi tháng trong hộp; cách tính nằm ở lời nhắc khi rê chuột.

Claude chọn (ĐỀ XUẤT, lên web cùng bản người dùng đồng ý):

1. Lựa chọn còn thiếu thì ô ở đầu hộp nền vàng, ghi "Chọn khách", "Chọn tài khoản"; chỗ in `[Tên trường]` trên tờ cũng nền vàng nhạt. Chỉ nhắc, không chặn xuất, đúng ý "bảng có gì xuất nấy" của [DEBIT-NOTE-03](debit-note-03.md).
2. Hộp rộng nhất 1400px, cao nhất tới cách mép màn 24px (màn nhỏ 12px). Ô Nhận tiền vào ghi loại tiền và 4 số cuối trước tên, nên đổi công ty đứng tên mà tài khoản tự đổi theo ([TAI-KHOAN-COT-E-01](tai-khoan-cot-e-01.md)) thì người xuất thấy ngay. Tên dài cắt bằng "…", tên đủ ở trên tờ và khi rê chuột.
3. Mở danh sách rồi Enter ngay thì giữ lựa chọn đang có, không nhảy về "Chưa chọn" như trước.
4. Xuất xong, tên file và lời nhắn là thẻ nổi, tờ debit vẫn thấy; đổi lựa chọn thì thẻ tự đóng vì lời nhắn đã cũ.
5. Đang xuất một kho mà tháng còn dòng chưa ghi kho thì dòng tóm tắt ghi "chưa gồm N dòng chưa ghi kho", để người xuất không sót tiền; nhóm "Chưa có kho / phí chung" đứng cuối danh sách kho.
6. Điện thoại (tới 760px) giữ nguyên bố cục của [DIEN-THOAI-DEBIT-01](dien-thoai-debit-01.md): tờ debit thu vào 390px thì chữ quá nhỏ để bấm.

7. Mở hộp hay đổi tháng thì hộp ở giữa màn; lọc kho, đổi công ty làm tờ dài ngắn khác đi thì đầu hộp đứng yên để nút không chạy khỏi con trỏ. Bấm ra nền mờ là đóng hộp như trước, trừ cú bấm chỉ để đóng danh sách đang mở.

Không đổi: nội dung và số trên chứng từ, file Excel, PDF, phép kiểm, cách nhớ lựa chọn theo sổ, mẫu v3.

Đã thử và bỏ: vùng chọn có khung viền, `+VAT` ở lề tờ, thanh nổi che khối PAYMENT (người dùng 23/12/2026: đúng hướng nhưng trình bày kém); vùng nền xanh có chữ "Đổi" (thêm khối màu mà chứng từ không có); tờ A4 nguyên khổ thu vừa màn (lề xám hai bên, khoảng trống lớn trước PAYMENT, chữ nhỏ) và ô Kho giấu sau mũi tên ở tiêu đề cột Loading place (người dùng 23/12/2026: thừa chỗ, tưởng thiếu xuất theo kho); tờ trải hết màn (cột bị kéo giãn, tháng ít chuyến trống nửa dưới); lựa chọn rải ba nơi, đầu hộp, đầu tờ và khối PAYMENT ở cuối tờ, kèm một dải đáy ghi tài khoản (người dùng 23/12/2026: nhiều chuyến thì phải di chuyển nhiều nơi để chọn).

## Ngày / nguồn

23/12/2026, người dùng, chat, kèm ảnh hộp hai cột: "cái UI này cũng ko ok. mình nghĩ khi bấm xuất debit thì phải hiện gần full screen ra cái debit luôn, xong cho vùng chọn trực tiếp trên đó luôn nhỉ". Cùng ngày, sau khi xem bản đầu: "right direction but poorly design", rồi gửi ảnh file debit mở trong Excel: "any ideas? inspire from excel?"; xem bản theo Excel: "CẦN GÓI GỌN LẠI CHỨ KO BỊ THỪA CHỖ NHƯ NÀY, VỚI THIẾU PHẦN XUẤT THEO KHO RỒI, UX UI CŨNG ĐANG KO TỐT"; xem bản hết màn: "mình nghĩ ko nên để full screen vậy, nên thu về giữa màn hình", kèm ảnh viền xanh đè mất chữ "Kho"; xem bản giữa màn: "nếu mà có nhiều chuyến là gây khó khăn sử dụng cho người dùng ngay, nên UX UI hiện tại tệ, ng dùng phải di chuyển nhiều nơi để chọn nữa".

## Hiệu lực và giới hạn

Hướng ĐÃ CHỐT theo lời trên. Người dùng đồng ý cho bản một hàng lên web 23/12/2026 ("Yes, put it live", [GIAO-DIEN-CHO-DUYET-01](giao-dien-cho-duyet-01.md)); bảy điểm Claude chọn đi cùng bản đó, chưa hỏi riêng từng điểm. Thay bố cục màn rộng của luồng D ở [DEBIT-NOTE-03](debit-note-03.md); các ý khác của luồng D giữ nguyên.
