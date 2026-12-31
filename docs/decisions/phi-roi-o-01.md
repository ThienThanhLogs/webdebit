# PHI-ROI-O-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách: **gõ số vào ô cột phụ phí rồi rời ô là lưu**, như ô Đơn giá. Rời ô là nhấn Tab, bấm ô khác hay bấm chỗ khác trong trang.
**Xóa trắng ô rồi rời ô thì hỏi trước khi xóa**, hỏi ngay tại ô (sửa đổi 30/12/2026).
**Ghi vào mà Thành tiền của dòng sổ gốc tính lại thì số vừa gõ chờ tại ô**, chỉ "Đồng ý" mới gửi lệnh (sửa đổi 31/12/2026).

1. Ô Neo đang trống, gõ 500 nghìn rồi bấm ô Neo của chuyến dưới: chuyến trên lưu 500 nghìn. Trước đây số vừa gõ mất, câu báo chỉ
   hiện một thoáng.
2. Xóa trắng ô rồi rời ô: khoản **chờ xóa** tại ô. Phí còn nguyên và vẫn tính vào nợ tới khi người dùng xác nhận. Con trỏ đi tiếp tới đúng ô
   vừa chọn. Ô hiện số cũ kèm "xóa?", dòng tổng đếm "n khoản chờ xóa". Quay lại ô thì câu hỏi mở cạnh ô: "Xóa" mới gửi lệnh, "Giữ lại" thì ô
   trở về như cũ. Enter ở ô trắng vẫn xóa luôn, như trước.
   *(23/12 tới 30/12/2026: hiện hộp của phím Delete giữa màn. Hộp đó lấy con trỏ, giá đang gõ liền rơi vào hộp hay thành phụ phí: thẻ v416.)*
3. Dòng sổ gốc có Thành tiền khác đơn giá + phụ phí: ghi một khoản phí là Thành tiền tính lại, phần chênh mất. Gõ số ở ô cột phí của dòng đó
   (Enter, Tab hay bấm chỗ khác) thì số **chờ tại ô**, hiện "800.000 ?" nền vàng, con trỏ đi tiếp. Chưa gửi lệnh nào; Thành tiền và nợ vẫn theo sổ.
   Dòng tổng đếm "n phí chưa ghi". Quay lại ô thì câu hỏi mở cạnh ô, nêu Thành tiền trước → sau, phí trước → sau và phần chênh của sổ cũ
   (dòng còn khoản khác đang lưu thì không nêu phần chênh, vì lúc đó không tách đúng được):
   "Đồng ý" mới gửi lệnh, "Giữ nguyên" thì ô về số của sổ. Xóa trắng ở dòng này, kể cả rồi Enter, thì chờ xóa như điểm 2.
   *(Tới 31/12/2026: hộp "Thành tiền sẽ đổi" giữa màn, lấy con trỏ: số gõ tiếp mất, Enter theo đà là đồng ý. Thẻ v458.)*

Cách làm do Claude đặt, trong phạm vi câu đã chốt:

- Không ghi khi chưa gõ gì (ô có thể đang hiện số dự kiến của đối soát phụ phí, chưa phải số của sổ), số không đọc được, số bằng số
  cũ, hay sang cửa sổ khác. Sang cửa sổ khác thì ô vẫn mở với số đang gõ.
- Ô nhận số phí (cột riêng, khoản mới, khoản đang sửa) không tự bỏ dấu cách giữa số, như ô Đơn giá (25/12/2026): hai ô Sheet dán vào
  một ô nhập thành hai số cách nhau một dấu cách, ghép lại là sai tiền. Gõ hay dán số có dấu cách thì báo "Số có dấu cách", ô còn mở.
- Phí chưa ghi (31/12/2026): → rồi Enter là đồng ý, Enter mở lại ô với số vừa gõ, Delete hay Backspace bỏ số đó, Esc đóng câu hỏi mà vẫn chờ. Người khác đổi
  đúng ô đó thì thôi chờ, câu "Chưa lưu …" nêu số vừa gõ và số mới; người khác đổi giá của dòng thì câu hỏi tính lại, Đồng ý theo câu cũ không gửi.
  Chép ô, thanh công thức, bảng PS và Debit note đều lấy số của sổ; chép và Debit note nói còn mấy phí chưa ghi. Sổ có VAT thì câu hỏi ghi "chưa gồm VAT".
  Đóng tab thì trình duyệt hỏi. Cột rộng thêm cho vừa số kèm dấu hỏi. Cột đang trống mà có số chờ thì không ẩn.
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

Sửa đổi điểm 3: 31/12/2026, người dùng, chat, sau khi bấm thử hai bản phác: "Chọn A" (A: hỏi ngay tại ô; B: bảng xem lại ở cuối bảng). Tiêu chí người
dùng đặt: không giành con trỏ khi đã sang ô khác, giữ rõ số vừa nhập và trạng thái chưa xác nhận, chưa xác nhận thì không gửi lệnh đổi tiền, thấy rõ
Đồng ý, Giữ nguyên và tiếp tục nhập. Đếm trên `hao` cùng ngày (chỉ đọc): 14 dòng như vậy ở 3 sổ, nhiều nhất 6 dòng trong một tháng của một sổ.

## Hiệu lực và giới hạn

Sửa đổi 30/12/2026: đã merge, đã triển khai 31/12/2026 (PR 1236). Phím Delete trên ô chưa mở vẫn là hộp giữa màn.

Sửa đổi 31/12/2026: có mã, CHƯA merge, CHƯA triển khai. Chỉ áp cho ô cột phí riêng. Bốn chỗ còn dùng hộp "Thành tiền sẽ đổi" giữa màn vì người dùng
đang đứng ở khung hay nút đó, không phải đang gõ dọc cột: khung của ô Khác, nút thùng rác, phím Delete trên ô chưa mở, thêm phụ phí cho nhiều chuyến.
Không đổi cách tính Thành tiền, lệnh gửi hay máy chủ. Sửa **đơn giá** ở dòng như vậy vẫn không hỏi gì: có sẵn từ trước, thẻ v462, chờ bàn riêng.

Đối chiếu PR 1210 (↓ ↑ lúc đang gõ, thẻ v425, còn nháp; bản `6dc52a10`), 31/12/2026:

- **Đã được thay thế:** ý "Thành tiền của dòng sổ gốc sẽ đổi: ↓ hỏi trước, đồng ý rồi mới đi" cùng ca kiểm của nó. Nay số chờ tại ô và con trỏ đi luôn.
- **Còn cần:** phần còn lại của PR đó. Chỉ có bản sửa điểm 3 này thì ↓ ↑ lúc đang gõ vẫn không làm gì, số gõ tiếp vẫn dính vào số trước.
- PR nào merge sau thì ghép ở hàm lưu của ô cột phí (`so-khach-v7-fee-ui.js`): giữ "chờ tại ô", nhận thêm phím ↓ ↑, sửa ca kiểm và dòng spec nói trên.

- [ ] Kiểm lại 2027-01-14: đếm trong Lịch sử của `hao` (chỉ đọc) các lần xóa phụ phí rồi ghi lại đúng số cũ trong 10 phút, so với trước khi đổi; hỏi người nhập có lần nào quên trả lời khoản chờ xóa không.
- [ ] Kiểm lại 2027-01-15: đếm trong Lịch sử của `hao` (chỉ đọc) các lần ghi phụ phí ở dòng sổ gốc có Thành tiền khác, và bao nhiêu lần bị sửa lại ngay sau đó; hỏi người nhập có số nào quên trả lời không.

Hướng sửa ĐÃ CHỐT 23/12/2026. Phiên riêng review ([`SUA-LOI-01`](sua-loi-01.md)) đạt cùng ngày, ở `c84da66c`: đúng nguyên nhân gốc,
bỏ bản sửa thì 23 trên 34 test đỏ, không tìm thấy trường hợp nào lưu số sai. Phiên đó không viết code này, nhưng không phải phiên mới mở
và đã đọc lời giải thích của tác giả trước khi tự lần nguyên nhân.

Bản sửa chỉ merge sau khi người dùng xem ở máy và đồng ý ([`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md)). Lên `hao` rồi vẫn là
đã triển khai, chờ kiểm, tới khi thấy số còn lại trên web thật.

Không đổi quy tắc tiền, phân bổ, quyền, khóa tháng, lệnh gửi lên máy chủ hay dữ liệu đang có. Còn lại, chưa làm ở đây:

- Số quá nhỏ (gõ 500 thay vì 500 nghìn) vẫn ghi không hỏi, như khi nhấn Enter: ô phụ phí gõ tay chưa có ngưỡng
  ([`GIA-DON-VI-01`](gia-don-vi-01.md)).

Đóng tab khi đang gõ dở và các ô của khối phiếu thu làm ở [`PHIEU-ROI-O-01`](phieu-roi-o-01.md) (25/12/2026).
