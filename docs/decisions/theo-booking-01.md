# THEO-BOOKING-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 23/12/2026 (chat): "sheet đổi thông tin thì web cũng phải đổi theo chứ?", rồi "Build both" cho cả ngày và số
booking. Ngày 26/12/2026 người dùng chốt thêm "phai dong bo het theo sheet booking chu nhi": hai hàng in đậm đổi từ "Vẫn hỏi" sang "Máy tự lấy".

| Sheet booking đổi | Web làm gì |
|---|---|
| Ngày chuyến, cùng tháng; hoặc sang tháng khác mà chuyến chưa có tiền | Máy tự lấy |
| Số booking | Máy tự lấy |
| **Ngày sang tháng khác, chuyến đã có tiền** | **Máy tự lấy (từ 26/12/2026): tiền của chuyến sang tháng mới, có dấu ở cả hai tháng** |
| **Ngày trên web do người gõ tay** | **Máy tự lấy (từ 26/12/2026): muốn đổi ngày thì sửa ở Sheet booking** |
| Ô trên Sheet thành trống | Vẫn hỏi, không bao giờ xóa |

Giá, phụ phí và phiếu thu không theo Sheet. Mỗi lần máy đổi có một dòng Lịch sử, cũ → mới, người làm là "Máy (theo Sheet)".

**Còn để người quyết** (người dùng chốt 26/12/2026): ngày hay booking mới làm chuyến nghi trùng chuyến khác; ngày trước 10/2026; dòng Sheet
chưa chắc là chuyến nào; chuyến thêm tay trên web; ô Sheet để trống; chuyến Sheet đã xóa hay gạch
([`MAY-XOA-CHUYEN-01`](may-xoa-chuyen-01.md), [`BOOKING-GACH-01`](booking-gach-01.md)). Ngày sau hôm nay thì máy chờ tới ngày đó.

**Dấu ở Sổ khách** (người dùng chọn bản B trong hai bản phác, 26/12/2026): tháng mới có dòng "↪ Từ T11 (ngày cũ 30/11), theo Sheet booking" dưới
chuyến; tháng cũ có một dòng mờ ghi container, ngày cũ, số tiền đã đi và nút Xem. Dấu còn sau khi tải lại trang.

Cách làm do Claude đặt (ĐỀ XUẤT, trong phạm vi bảng trên):

1. **Chỉ chuyến web vào sổ từ booking, và chắc là cùng một chuyến:** đúng một dòng Sheet nhận đúng một chuyến, cùng container, và cùng số
   booking hoặc lệch ngày không quá 3 ngày. Trùng số dòng Sheet thôi chưa đủ. Dòng sổ gốc giữ nguyên cách cũ
   ([`CHUYEN-KHONG-HOI-01`](chuyen-khong-hoi-01.md)).
2. **"Giữ web"** là chọn giữa đúng hai ngày đang lệch, nên còn giữ tới khi Sheet hoặc web đổi ngày lần nữa. Một ô quyết nhiều lần thì lần mới
   nhất tính. Người gõ ô Ngày thì không giữ: lượt đọc Sheet kế tiếp máy đổi lại.
3. **Đổi tháng thì tiền đi theo như người sửa tay:** giá, phụ phí, điều chỉnh của chuyến sang tháng mới, phiếu thu phân bổ lại theo nợ cũ trước,
   số tiền rời tháng cũ ghi vào Lịch sử. **Tổng nợ không đổi, trừ khi hai tháng đặt VAT khác nhau: chuyến theo VAT của tháng mới.** Ví dụ số
   giả: chuyến giá 1000, tháng cũ VAT 8% là 1080, sang tháng mới VAT 10% là 1100, tổng nợ của khách tăng 20; dòng mờ ở tháng cũ vẫn ghi 1080,
   là số đã rời tháng đó. Ca này gặp nhiều nhất ở ngày 31/12 và 1/1, khi sổ có VAT đổi mức từ 1/1/2027
   ([`VAT-SO-03`](vat-so-03.md)). Trong cùng tháng thì không đổi tiền. Giá trị mới làm chuyến trùng một chuyến khác trong sổ thì lệnh từ chối (đưa vào CHỜ KIỂM là rút khỏi nợ), ô đó
   thành việc của người, máy không thử lại mỗi lượt.
4. **Ngày sau hôm nay** thì chờ tới ngày đó. **Tháng trước 10/2026** để người, như [`MAY-KHOA-01`](may-khoa-01.md); tháng khóa từ 10/2026
   thì máy mở, ghi, khóa lại.
5. **"Đã xem, hết báo" cũ không giữ số booking cũ nữa.** Trước đây đó là nút duy nhất, không phải một lựa chọn giữa hai số. Sổ chưa có
   số booking mà Sheet nay có thì máy điền.
6. Người bấm được "Lấy Sheet" cho số booking ở các ca còn hỏi. Chạy cùng cờ `text` của `WEBDEBIT_AUTO_SHEET`; tắt cờ thì mọi chỗ lệch hỏi
   người như trước.

## Vì sao

Đo trên `hao` 23/12/2026, chỉ đọc: mọi lần người dùng xử lý lệch số booking đều là bấm "Đã xem, hết báo" (27 lần), chưa ai chọn "Giữ web"
cho ngày lần nào; 17 trong 19 lần sửa ngày là sửa cho khớp booking. Web hỏi một câu mà ai cũng trả lời giống nhau. Chạy thử mã mới
trên 260 sổ, không ghi gì: máy sẽ sửa 56 số booking và 4 ngày; 4 ngày đều cùng tháng, chuyến chưa có giá; không còn ô nào phải hỏi. Khi lên
web máy sửa đúng 56 và 4. (Bản trước của mục này ghi 47 và nói Sheet đổi: sai, lần đếm đó thiếu bảng ghép tên khách,
[nhật ký](../deploys/2026-12-23-theo-booking.md#đếm-sai-trước-khi-lên).)

Ngày 26/12/2026: hai hàng "Vẫn hỏi" làm web và Sheet lệch tháng cho tới khi có người bấm, trong khi ngày đúng là ngày trên Sheet. Đổi lại, một
ngày gõ sai trên Sheet nay đổi nợ của hai tháng mà không ai bấm: dấu ở cả hai tháng là để thấy ngay việc đó.

- [ ] Kiểm lại 2027-01-12: trên `hao`, chỉ đọc, đếm trong Lịch sử số lần máy chuyển tháng chuyến có tiền (sự kiện `sheet_conflict_resolved` có
  `moved_vnd`), và trong đó bao nhiêu chuyến ngày trên Sheet bị sửa lại sau đó (Sheet gõ sai).

## Thay thế

- [`BOOKING-EDIT-01`](booking-edit-01.md): vế "giữ nguyên" không còn áp cho số booking và ngày của chuyến web. Vế về tiền giữ nguyên.
- [`HANG-CHO-01`](hang-cho-01.md) Q1 "Đổi ngày, container, booking… để người quyết", [`MAY-KHOA-01`](may-khoa-01.md) "vẫn để người quyết: lệch
  ngày khi dòng cũ đã có ngày, lệch booking": thay cho chuyến web, trừ các ca còn để người quyết ở trên.
- [`DUYET-TAI-HANG-01`](duyet-tai-hang-01.md) mục 4: nút "Đã xem, hết báo" chỉ còn khi Sheet để trống số booking.

Không đổi: cách tính tiền, thứ tự phân bổ, luật ghép chuyến, chuyến bộ, container ([`MAY-SUA-CONT-01`](may-sua-cont-01.md)), quyền.

## Trạng thái

ĐÃ CHỐT hướng 23/12/2026. Người dùng đồng ý đưa lên web cùng ngày. ĐÃ TRIỂN KHAI lên `hao` 23/12/2026, ĐÃ KIỂM CHỨNG tổng nợ và số ô máy sửa
([nhật ký](../deploys/2026-12-23-theo-booking.md)).
Bản 26/12/2026 (chuyến có tiền sang tháng khác, ngày người gõ): ĐÃ CHỐT; ĐÃ TRIỂN KHAI lên `hao` 26/12/2026, ĐÃ KIỂM CHỨNG số của mọi sổ
không đổi khi lên ([nhật ký](../deploys/2026-12-26-theo-booking-co-tien.md)). Spec: [`theo-booking`](../../specs/theo-booking.md).
