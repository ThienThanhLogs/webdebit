# THEO-BOOKING-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 23/12/2026 (chat): "sheet đổi thông tin thì web cũng phải đổi theo chứ?", rồi "Build both" cho cả ngày và số
booking theo bảng Claude trình:

| Sheet booking đổi | Web làm gì |
|---|---|
| Ngày chuyến, cùng tháng; hoặc sang tháng khác mà chuyến chưa có tiền | Máy tự lấy |
| Số booking | Máy tự lấy |
| Ngày sang tháng khác, chuyến đã có tiền | Vẫn hỏi |
| Ô trên web do người gõ tay | Vẫn hỏi |
| Ô trên Sheet thành trống | Vẫn hỏi, không bao giờ xóa |

Giá và phiếu thu không theo Sheet. Mỗi lần máy đổi có một dòng Lịch sử, cũ → mới, người làm là "Máy (theo Sheet)".

Cách làm do Claude đặt (ĐỀ XUẤT, trong phạm vi bảng trên):

1. **Chỉ chuyến web vào sổ từ booking, và chắc là cùng một chuyến:** đúng một dòng Sheet nhận đúng một chuyến, cùng container, và cùng số
   booking hoặc lệch ngày không quá 3 ngày. Trùng số dòng Sheet thôi chưa đủ. Dòng sổ gốc giữ nguyên cách cũ
   ([`CHUYEN-KHONG-HOI-01`](chuyen-khong-hoi-01.md)).
2. **"Do người gõ tay"** với ngày: lần quyết ngày gần nhất của chuyến là người sửa ô Ngày hoặc bấm Giữ web. Với số booking: cả chuyến
   là chuyến gõ tay, vì web không có chỗ gõ riêng số booking.
3. **Không đổi tiền, kể cả gián tiếp.** Lệnh từ chối khi chuyến có tiền sang tháng khác, và khi giá trị mới làm chuyến trùng một chuyến
   khác trong sổ (đưa vào CHỜ KIỂM là rút khỏi nợ). Bị từ chối thì ô đó thành việc của người, máy không thử lại mỗi lượt.
4. **Ngày sau hôm nay** thì chờ tới ngày đó. **Tháng trước 10/2026** để người, như [`MAY-KHOA-01`](may-khoa-01.md); tháng khóa từ 10/2026
   thì máy mở, ghi, khóa lại.
5. **"Đã xem, hết báo" cũ không giữ số booking cũ nữa.** Trước đây đó là nút duy nhất, không phải một lựa chọn giữa hai số. Sổ chưa có
   số booking mà Sheet nay có thì máy điền.
6. Người bấm được "Lấy Sheet" cho số booking ở các ca còn hỏi. Chạy cùng cờ `text` của `WEBDEBIT_AUTO_SHEET`; tắt cờ thì mọi chỗ lệch hỏi
   người như trước.

## Vì sao

Đo trên `hao` 23/12/2026, chỉ đọc: mọi lần người dùng xử lý lệch số booking đều là bấm "Đã xem, hết báo" (27 lần), chưa ai chọn "Giữ web"
cho ngày lần nào; 17 trong 19 lần sửa ngày là sửa cho khớp booking. Web hỏi một câu mà ai cũng trả lời giống nhau. Chạy thử mã mới
trên 260 sổ, không ghi gì, lúc 20:07 giờ VN: máy sẽ sửa 47 số booking và 4 ngày; 4 ngày đều cùng tháng, chuyến chưa có giá; không còn ô nào
phải hỏi. Lúc 14:57 cùng ngày là 56 và 4. Chín số bớt đi là do Sheet đổi: mã trước và sau khi gộp PR 1131 cho kết quả trùng từng ô trên cùng
một bản chụp, và Lịch sử giữa hai lần đếm không có lần nào sửa số booking, sửa ngày hay xóa chuyến. Con số còn trôi theo Sheet: đếm lại ngay
trước khi triển khai.

## Thay thế

- [`BOOKING-EDIT-01`](booking-edit-01.md): vế "giữ nguyên" không còn áp cho số booking và ngày của chuyến web. Vế về tiền giữ nguyên.
- [`HANG-CHO-01`](hang-cho-01.md) Q1 "Đổi ngày, container, booking… để người quyết", [`MAY-KHOA-01`](may-khoa-01.md) "vẫn để người quyết: lệch
  ngày khi dòng cũ đã có ngày, lệch booking": thay cho chuyến web, trừ các ca "Vẫn hỏi" ở bảng trên.
- [`DUYET-TAI-HANG-01`](duyet-tai-hang-01.md) mục 4: nút "Đã xem, hết báo" chỉ còn khi Sheet để trống số booking.

Không đổi: quy tắc tiền, phân bổ, luật ghép chuyến, chuyến bộ, container ([`MAY-SUA-CONT-01`](may-sua-cont-01.md)), quyền.

## Trạng thái

ĐÃ CHỐT hướng 23/12/2026. Đổi giao diện nên chờ người dùng xem bản đã code ở máy ([`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md)).
Chưa triển khai. Spec: [`theo-booking`](../../specs/theo-booking.md).
