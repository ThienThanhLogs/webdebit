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
3. Ghi chú của điều chỉnh in sau nhãn, bỏ dấu tiếng Việt như mọi chữ trên chứng từ: `Additional charge · 附加费用 · <ghi chú>`.
   Điều chỉnh không có ghi chú chỉ in nhãn. Phí của chuyến chỉ có phí vẫn không in ghi chú.
4. VAT 8% tự chọn tính trên dòng này như dòng phí lẻ: theo Unit price thì 0, theo cả dòng thì 8%. Tháng sổ có VAT thì ô VAT
   trống, số như sổ.
5. Dòng Adjustments của ACCOUNT STATUS giữ cách tính của DEBIT-NOTE-05 (`charges_vnd − Total`), nên điều chỉnh cả tháng không
   còn nằm ở đó. Dòng chỉ in khi còn chênh khác, như điều chỉnh của một chuyến.
6. Mọi dòng không container (chuyến chỉ có phí và điều chỉnh cả tháng) có nền `#F2F5F8`, nhạt hơn nền tiêu đề bảng `#E6EBF2`, ở
   bản in và Excel, để khách thấy nhóm khoản ngoài container. Dòng container giữ nền trắng.

Không đổi: Sổ khách, DB, cách sổ tính nợ; điều chỉnh của một chuyến hay của dòng sổ gốc; mẫu v3 (vẫn không cộng điều chỉnh cả
tháng; chỉ dùng khi cấu hình chọn v3, `hao` đang chạy v4).

## Ngày / nguồn

03/12/2026, chat: người dùng viết "cái phần điều chỉnh tháng khi đưa vào debit nó phải ở trong sổ luôn, kiểu như có vài chi
phí ngoài cont mà người dùng thêm riêng í". Claude hiểu "trong sổ" là trong bảng của chứng từ, như Sổ khách đã hiện điều chỉnh
cả tháng thành một dòng của tháng. Nhãn `Additional charge` và cột Other fees là Claude chọn theo dòng phí lẻ có sẵn. Bản đầu
không in ghi chú; Claude báo khách sẽ chỉ thấy "Additional charge" mà không biết khoản gì, người dùng trả lời "in ghi chú"
(cùng ngày). Người dùng hỏi tiếp "có kiểu để nó nền màu khác hay làm gì đó cho dễ phân biệt ko"; Claude đưa ba cách (nền nhạt
mọi dòng ngoài container, nền nhạt chỉ dòng điều chỉnh, chữ nghiêng và kẻ nhóm không tô màu), người dùng chọn "Nền nhạt mọi
dòng ngoài cont". Mã màu là Claude chọn.

## Trạng thái

ĐÃ CHỐT 03/12/2026: điều chỉnh cả tháng lên bảng debit note như chi phí ngoài container, cộng vào Total, in kèm ghi chú; mọi
dòng không container có nền nhạt. Nhãn, cột và mã màu là ĐỀ XUẤT. Điểm 1, 2, 4, 5 ĐÃ TRIỂN KHAI trên `hao` 03/12/2026 (#763). Thay câu "bảng và Total không đổi" của DEBIT-NOTE-05; cách tính dòng Adjustments giữ nguyên.
