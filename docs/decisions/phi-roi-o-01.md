# PHI-ROI-O-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách: **gõ số vào ô cột phụ phí rồi rời ô là lưu**, như ô Đơn giá. Rời ô là nhấn Tab, bấm ô khác hay bấm chỗ khác trong trang.
**Xóa trắng ô rồi rời ô thì hỏi trước khi xóa**, hỏi ngay tại ô (sửa đổi 30/12/2026).

1. Ô Neo đang trống, gõ 500 nghìn rồi bấm ô Neo của chuyến dưới: chuyến trên lưu 500 nghìn. Trước đây số vừa gõ mất, câu báo chỉ
   hiện một thoáng.
2. Xóa trắng ô rồi rời ô: khoản **chờ xóa** tại ô. Phí còn nguyên và vẫn tính vào nợ tới khi người dùng xác nhận. Con trỏ đi tiếp tới đúng ô
   vừa chọn. Ô hiện số cũ kèm "xóa?", dòng tổng đếm "n khoản chờ xóa". Quay lại ô thì câu hỏi mở cạnh ô: "Xóa" mới gửi lệnh, "Giữ lại" thì ô
   trở về như cũ. Enter ở ô trắng vẫn xóa luôn, như trước.
   *(23/12 tới 30/12/2026: hiện hộp của phím Delete giữa màn. Hộp đó lấy con trỏ, giá đang gõ liền rơi vào hộp hay thành phụ phí: thẻ v416.)*

Cách làm do Claude đặt, trong phạm vi câu đã chốt:

- Không ghi khi chưa gõ gì (ô có thể đang hiện số dự kiến của đối soát phụ phí, chưa phải số của sổ), số không đọc được, số bằng số
  cũ, hay sang cửa sổ khác. Sang cửa sổ khác thì ô vẫn mở với số đang gõ.
- Ô nhận số phí (cột riêng, khoản mới, khoản đang sửa) không tự bỏ dấu cách giữa số, như ô Đơn giá (25/12/2026): hai ô Sheet dán vào
  một ô nhập thành hai số cách nhau một dấu cách, ghép lại là sai tiền. Gõ hay dán số có dấu cách thì báo "Số có dấu cách", ô còn mở.
- Dòng sổ gốc còn hỏi "Thành tiền sẽ đổi" thì rời ô cũng hỏi. Riêng lúc xóa trắng, câu hỏi tại ô nêu luôn Thành tiền trước và sau.
- Khoản chờ xóa (30/12/2026): Esc, Tab, Delete, Backspace ở ô không xóa; bằng phím thì → rồi Enter. Trả lời xong con trỏ về chỗ đang gõ dở.
  Gõ số khác vào ô thì ghi số đó, gõ lại đúng số cũ là giữ lại. Người khác đổi đúng khoản đó thì thôi chờ, có câu báo, không xóa số mới.
  Chờ xóa chỉ ở trong tab đang mở: đóng tab thì trình duyệt hỏi, tắt máy thì phí còn nguyên.
  Chọn một vùng ô phí rồi Delete thì vẫn hỏi cho cả vùng. Mở Debit note lúc còn khoản chờ xóa: khoản vẫn trong file, hộp nói "n khoản chờ xóa còn tính".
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

Sửa đổi điểm 2: 30/12/2026, người dùng, chat: "Chọn A: hỏi ngay tại ô, có dấu hiệu rõ và số đếm khoản chờ xóa. Phí vẫn được giữ và tính vào
nợ tới khi xác nhận." Kèm tiêu chí: con trỏ tiếp tục ở ô vừa chọn, chỉ gửi lệnh khi xác nhận, máy chủ trả lời muộn không kéo con trỏ, chờ xóa
khác hẳn đã xóa.

## Hiệu lực và giới hạn

Sửa đổi 30/12/2026: có mã, CHƯA merge, CHƯA triển khai. Phím Delete trên ô chưa mở và câu hỏi "Thành tiền sẽ đổi" vẫn là hộp giữa màn.

CÒN MỞ: "Thành tiền sẽ đổi" vẫn làm lạc số gõ tiếp. Dòng sổ gốc có Thành tiền khác đơn giá + phụ phí, gõ **số** vào ô phí rồi bấm ô giá, hay
Enter (cả Enter ở ô trắng) rồi gõ tiếp: hộp lấy con trỏ, số kế tiếp mất, Enter theo đà là bấm Ghi, số sau nữa thành phụ phí. Dựng lại 31/12/2026 trên dữ
liệu giả. Có sẵn từ trước, ngoài câu đã chốt 30/12 (xóa trắng rồi rời ô); đổi cách hỏi thì chờ người dùng chọn.

- [ ] Kiểm lại 2027-01-14: đếm trong Lịch sử của `hao` (chỉ đọc) các lần xóa phụ phí rồi ghi lại đúng số cũ trong 10 phút, so với trước khi đổi; hỏi người nhập có lần nào quên trả lời khoản chờ xóa không.

Hướng sửa ĐÃ CHỐT 23/12/2026. Phiên riêng review ([`SUA-LOI-01`](sua-loi-01.md)) đạt cùng ngày, ở `c84da66c`: đúng nguyên nhân gốc,
bỏ bản sửa thì 23 trên 34 test đỏ, không tìm thấy trường hợp nào lưu số sai. Phiên đó không viết code này, nhưng không phải phiên mới mở
và đã đọc lời giải thích của tác giả trước khi tự lần nguyên nhân.

Bản sửa chỉ merge sau khi người dùng xem ở máy và đồng ý ([`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md)). Lên `hao` rồi vẫn là
đã triển khai, chờ kiểm, tới khi thấy số còn lại trên web thật.

Không đổi quy tắc tiền, phân bổ, quyền, khóa tháng, lệnh gửi lên máy chủ hay dữ liệu đang có. Còn lại, chưa làm ở đây:

- Số quá nhỏ (gõ 500 thay vì 500 nghìn) vẫn ghi không hỏi, như khi nhấn Enter: ô phụ phí gõ tay chưa có ngưỡng
  ([`GIA-DON-VI-01`](gia-don-vi-01.md)).

Đóng tab khi đang gõ dở và các ô của khối phiếu thu làm ở [`PHIEU-ROI-O-01`](phieu-roi-o-01.md) (25/12/2026).
