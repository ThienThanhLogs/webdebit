# DEBIT-THONG-TIN-IN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Hộp Debit note màn rộng (từ 761px): **thông tin sẽ in chính là chỗ chọn.** Người xuất nhìn một lần là biết file đứng tên ai, tiền vào tài khoản nào, gửi cho ai, tổng bao nhiêu, rồi mới tải.

| Từ trên xuống | Có gì |
| --- | --- |
| Hàng đầu | Tên sổ; Tháng, Kho, VAT, Kèm số dư; Xem bản in, PDF, Tải Excel, ✕ |
| Ba khối | Đứng tên, Nhận tiền vào, Gửi cho: tên đầy đủ, địa chỉ, MST, số tài khoản đủ số, ngân hàng, SWIFT, đúng chữ sẽ in. Bấm khối nào thì ô gõ tìm và danh sách thả ngay dưới khối đó |
| Bảng gọn | Đúng dòng, đúng tên cột của file, số viết kiểu web (nhóm chấm). Cột phí cả tháng không có số thì không hiện; tổng tiền là số to nhất |
| Dòng chân | Chỗ cần để ý (thiếu giá, chưa ghi kho…), số debit, "File in thêm N cột phí trống theo mẫu", phép tính Còn nợ khi chọn Kèm số dư |

- Khối còn thiếu thì nền vàng, nói file sẽ in gì nếu để trống ("Để trống thì file in [Account no.]"). Chỉ nhắc, không chặn xuất, đúng ý "bảng có gì xuất nấy" của [DEBIT-NOTE-03](debit-note-03.md).
- **Xem bản in** thay bảng gọn bằng đúng tờ sẽ xuất, đủ mọi cột; đầu hộp và ba khối đứng yên nên vẫn đổi lựa chọn được ở đó.
- Hàng đầu và ba khối không trôi khi cuộn, giữ ý 23/12/2026 "ng dùng phải di chuyển nhiều nơi để chọn nữa" của [DEBIT-TREN-TO-01](debit-tren-to-01.md).

Không đổi: file Excel, PDF, số trên chứng từ, phép kiểm, cách nhớ lựa chọn theo sổ, mẫu v3, và cả bố cục điện thoại ([DIEN-THOAI-DEBIT-01](dien-thoai-debit-01.md)).

Claude chọn (ĐỀ XUẤT):

1. Esc lùi từng bước: đóng danh sách hoặc lời nhắn, từ bản in về bảng gọn, rồi mới đóng hộp. Mở hộp luôn bắt đầu ở bảng gọn.
2. Bỏ lối bấm chữ trên tờ để đổi: ba khối thay hẳn việc đó, một lựa chọn chỉ còn một chỗ.
3. Chuyến chưa có giá mang nhãn "Thiếu giá". Không có số là "—", bằng 0 là "0" ([CHUAN-GIAO-DIEN-01](chuan-giao-dien-01.md)); cả tháng chưa có giá thì tổng cũng là "—".
4. Danh sách tài khoản hiện đủ số thay cho 4 số cuối; số viết liền tách nhóm ba cho dễ dò, số đã có dấu cách trên Sheet giữ nguyên.
5. Bảng không vừa hộp thì chữ nhỏ và khít hơn, rồi chữ dài xuống dòng, sau cùng mới cuộn ngang với cột Amount đứng yên.

## Lý do

Hộp cũ hiện tờ in thu nhỏ: chữ bé, sáu bảy cột phí toàn gạch chiếm chỗ, còn thứ dễ sai nhất (đứng tên, tài khoản, người nhận) nằm trong các ô cắt chữ "…" hoặc ở cuối tờ phải cuộn mới thấy.

## Ngày / nguồn

24/12/2026, người dùng, chat, kèm ảnh hộp đang chạy: "this is bad design, not user friendly, bad UX UI". Xem hai bản phác bấm thử, hỏi "which is better?"; Claude đề xuất bản B kèm nút Xem bản in; người dùng trả lời "Build B".

## Hiệu lực và giới hạn

Hướng ĐÃ CHỐT theo lời trên. ĐÃ CODE, chờ người dùng xem bản đã xong ở máy rồi mới lên web ([GIAO-DIEN-CHO-DUYET-01](giao-dien-cho-duyet-01.md)).

ĐÃ KIỂM CHỨNG ở máy 24/12/2026, chỉ đọc: mở hộp mới trên 55 sổ thật, tháng gần nhất có debit (1 tới 74 dòng), file Excel giống từng byte với web đang chạy, tổng trên bảng khớp tổng trên tờ, không chữ nào bị cắt ở ba cỡ màn.

Thay ở [DEBIT-TREN-TO-01](debit-tren-to-01.md): bảy lựa chọn một hàng, bấm chữ trên tờ, tờ in là phần chính của hộp.

- [ ] Kiểm lại 2027-01-08: sau đợt gửi debit tháng 12, hỏi người xuất có còn mở file lên dò lại tên, tài khoản không và có bấm "Xem bản in" không; không ai dùng nút đó thì đề xuất bỏ.
