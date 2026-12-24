# PHI-ROI-O-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách: **gõ số vào ô cột phụ phí rồi rời ô là lưu**, như ô Đơn giá. Rời ô là nhấn Tab, bấm ô khác hay bấm chỗ khác trong trang.
**Xóa trắng ô rồi rời ô thì hỏi trước khi xóa.**

1. Ô Neo đang trống, gõ 500 nghìn rồi bấm ô Neo của chuyến dưới: chuyến trên lưu 500 nghìn. Trước đây số vừa gõ mất, câu báo chỉ
   hiện một thoáng.
2. Xóa trắng ô rồi rời ô: hiện đúng câu hỏi của phím Delete, tiêu điểm ở Thôi. Bấm Thôi thì số cũ còn nguyên. Enter ở ô trắng vẫn xóa
   luôn, như trước.

Cách làm do Claude đặt, trong phạm vi câu đã chốt:

- Không ghi khi chưa gõ gì (ô có thể đang hiện số dự kiến của đối soát phụ phí, chưa phải số của sổ), số không đọc được, số bằng số
  cũ, hay sang cửa sổ khác. Sang cửa sổ khác thì ô vẫn mở với số đang gõ.
- Ô nhận số phí (cột riêng, khoản mới, khoản đang sửa) không tự bỏ dấu cách giữa số, như ô Đơn giá (25/12/2026): hai ô Sheet dán vào
  một ô nhập thành hai số cách nhau một dấu cách, ghép lại là sai tiền. Gõ hay dán số có dấu cách thì báo "Có dấu cách giữa số", ô còn mở.
- Dòng sổ gốc còn hỏi "Thành tiền sẽ đổi" thì rời ô cũng hỏi.
- Ô Nội địa dùng chung ô nhập này nên theo cùng luật.
- Số gõ dở bị sổ vẽ đè thì ô ghi `Chưa lưu "…"` tới khi người nhập mở lại ô, hoặc ô nhận số khác. Câu nằm trong ô của nó: đặt đè lên
  dòng dưới thì bấm ô phí của dòng dưới lại mở ô của dòng trên, số gõ vào nhầm chuyến.

## Lý do

"Enter, Tab hay rời ô là lưu" đã chốt cho mọi ô sửa tại chỗ ở [`SO-GON-08`](so-gon-08.md) (4), hai spec cũng viết vậy cho ô phụ phí.
Nhưng mỗi loại ô tự viết phần lưu của mình, và ô cột phụ phí chỉ nghe Enter với Esc từ khi có nó (29/10/2026). Luật chỉ nằm trong tài
liệu, không test nào kiểm; nay một test đi qua mọi loại ô sửa được của bảng chuyến.

Xóa trắng khác gõ số: số gõ nhầm còn thấy trong ô, khoản bị xóa thì không còn gì để thấy, và một ô có thể gộp nhiều khoản.

## Ngày / nguồn

23/12/2026, chat. Claude tái hiện lỗi trên dữ liệu giả, trình nguyên nhân gốc và hỏi cách xử lý ô bị xóa trắng; người dùng trả lời
"Fix, ask first".

Số đếm trên `hao` cùng ngày (chỉ đọc): cả 260 sổ đều có các ô này; 68 lần lưu từ 3/12 đến 23/12. Số bị mất không để lại dấu vết nên
không biết đã mất bao nhiêu lần. Không có số sai nào được lưu, không có gì phải sửa lại.

## Hiệu lực và giới hạn

Hướng sửa ĐÃ CHỐT 23/12/2026. Phiên riêng review ([`SUA-LOI-01`](sua-loi-01.md)) đạt cùng ngày, ở `c84da66c`: đúng nguyên nhân gốc,
bỏ bản sửa thì 23 trên 34 test đỏ, không tìm thấy trường hợp nào lưu số sai. Phiên đó không viết code này, nhưng không phải phiên mới mở
và đã đọc lời giải thích của tác giả trước khi tự lần nguyên nhân.

Bản sửa chỉ merge sau khi người dùng xem ở máy và đồng ý ([`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md)). Lên `hao` rồi vẫn là
đã triển khai, chờ kiểm, tới khi thấy số còn lại trên web thật.

Không đổi quy tắc tiền, phân bổ, quyền, khóa tháng, lệnh gửi lên máy chủ hay dữ liệu đang có. Còn lại, chưa làm ở đây:

- Đóng tab hay tải lại trang khi đang gõ dở thì số vẫn mất, như ô Đơn giá.
- Số quá nhỏ (gõ 500 thay vì 500 nghìn) vẫn ghi không hỏi, như khi nhấn Enter: ô phụ phí gõ tay chưa có ngưỡng
  ([`GIA-DON-VI-01`](gia-don-vi-01.md)).
- Các ô của khối phiếu thu chưa theo luật rời ô là lưu.
