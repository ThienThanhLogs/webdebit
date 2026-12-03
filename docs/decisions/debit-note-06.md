# DEBIT-NOTE-06

[← Sổ quyết định](../decisions.md)

## Quyết định

Debit note v4 (bản in/PDF và Excel) đưa **điều chỉnh cả tháng vào bảng chứng từ** như khoản phí ngoài container, thay vì để
ngoài bảng ở dòng Adjustments của ACCOUNT STATUS ([`DEBIT-NOTE-05`](debit-note-05.md)).

1. Mỗi điều chỉnh cả tháng của tháng công nợ là một dòng cuối bảng, như chuyến chỉ có phí. Điều chỉnh cả tháng là phần tử của
   `adjustments[]` (`GET /api/v7/ledger`) có `trip_id` và `legacy_row_id` trống, đúng các dòng "Điều chỉnh cả tháng" Sổ khách
   hiện trong tháng. Dòng ghi `Additional charge · 附加费用`, không số thứ tự, không ngày, không tính vào số container.
2. Số tiền vào cột `Other fees · 其他费用` và ô Amount; số âm in trong ngoặc. Total Amount (số phải trả) và This debit note cộng
   các dòng này.
3. Không in ghi chú của điều chỉnh: chứng từ gửi khách không có tiếng Việt, và phí của chuyến chỉ có phí cũng không in ghi chú.
4. VAT 8% tự chọn tính trên dòng này như dòng phí lẻ: theo Unit price thì 0, theo cả dòng thì 8%. Tháng sổ có VAT thì ô VAT
   trống, số như sổ.
5. Dòng Adjustments của ACCOUNT STATUS giữ cách tính của DEBIT-NOTE-05 (`charges_vnd − Total`), nên điều chỉnh cả tháng không
   còn nằm ở đó. Dòng chỉ in khi còn chênh khác, như điều chỉnh của một chuyến.

Không đổi: Sổ khách, DB, cách sổ tính nợ; điều chỉnh của một chuyến hay của dòng sổ gốc; mẫu v3 (vẫn không cộng điều chỉnh cả
tháng; chỉ dùng khi cấu hình chọn v3, `hao` đang chạy v4).

## Ngày / nguồn

03/12/2026, chat: người dùng viết "cái phần điều chỉnh tháng khi đưa vào debit nó phải ở trong sổ luôn, kiểu như có vài chi
phí ngoài cont mà người dùng thêm riêng í". Claude hiểu "trong sổ" là trong bảng của chứng từ, như Sổ khách đã hiện điều chỉnh
cả tháng thành một dòng của tháng. Nhãn `Additional charge`, cột Other fees và việc không in ghi chú là Claude chọn theo dòng
phí lẻ có sẵn.

## Trạng thái

ĐÃ CHỐT 03/12/2026: điều chỉnh cả tháng lên bảng debit note như chi phí ngoài container, cộng vào Total. Cách in (nhãn, cột,
không in ghi chú) là ĐỀ XUẤT. Thay câu "bảng và Total không đổi" của DEBIT-NOTE-05; cách tính dòng Adjustments giữ nguyên.
