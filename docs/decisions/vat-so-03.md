# VAT-SO-03

[← Sổ quyết định](../decisions.md)

## Quyết định

VAT của sổ đặt theo từng tháng và từng khoản, mức 8% hoặc 10%. Sửa [`VAT-SO-01`](vat-so-01.md) điểm 2, 4, 6 và [`CUOC-TAU-TRA-HO-01`](cuoc-tau-tra-ho-01.md) điểm 1; một chỗ tính của [`VAT-SO-02`](vat-so-02.md) giữ nguyên. Spec: [`specs/v7-so-vat.md`](../../specs/v7-so-vat.md#tự-chọn-khoản-chịu-vat-vat-so-03).

1. **Mỗi tháng của một sổ có mức VAT riêng, 8% hoặc 10%.** Tháng chưa đặt gì là 8% và chưa tính khoản nào.
2. **Người dùng chọn từng khoản chịu VAT:** đơn giá, từng loại phụ phí có trong sổ, và một dòng cho loại phí thêm sau này.
3. **Bảo hiểm và Cước tàu trả hộ không tích sẵn, nhưng tích được.** Trước đây là luật cứng. Tích khoản đã gồm VAT là khách bị tính VAT hai lần; người dùng biết điều này khi chốt.
4. **Sổ đang có VAT giữ nguyên nợ** cho tới khi có người đổi mức hoặc đổi khoản. Không sổ nào tự chuyển sang 10%.

Cách làm, Claude chọn:

- Hộp VAT là bảng khoản × tháng, bấm hoặc kéo qua ô như Excel (bố cục người dùng chọn 23/12/2026). Hàng đầu là mức VAT. Cột "Về sau" là từ tháng liền sau tháng hiện tại trở đi.
- VAT tròn một lần cho mỗi chuyến, trên tổng các khoản đã chọn.
- Tiền phụ phí của dòng sổ gốc không tách được theo loại thì theo dòng "Phí mới sau này".
- Hỏi trước khi đơn giá bắt đầu chịu VAT mà chuyến đã có khoản phụ phí đúng bằng 8% hoặc 10% đơn giá.
- Debit note của sổ không đặt VAT có thêm hai lựa chọn 10% cạnh hai lựa chọn 8% của [`VAT-DEBIT-01`](vat-debit-01.md). Sổ có VAT thì lấy theo sổ.

## Ngày / nguồn

23/12/2026, chat. Người dùng: "user cant config what is account for VAT and what not", rồi "năm sau tăng VAT lên 10% thì có chỗ cho add luôn ko?". Claude đưa điểm 1, 3, 4 kèm cảnh báo tính hai lần và hỏi có làm bản thật không; người dùng trả lời "Build it now".

Mức 8% theo Nghị quyết 204/2025/QH15 áp tới hết 31/12/2026. Tới 14/12/2026 chưa thấy văn bản gia hạn; ngày đổi mức cần kế toán xác nhận.

## Hiệu lực và giới hạn

ĐÃ CHỐT điểm 1–4. Đã code 23/12/2026, migration `2026-12-23-v7-vat-tung-khoan.sql`; ĐÃ TRIỂN KHAI trên `hao` 23/12/2026 ([nhật ký](../deploys/2026-12-23-vat-tung-khoan.md)). Người dùng đã xem bản chạy ở máy và đồng ý đưa lên web (chat 23/12/2026, [`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md)).

- Từ 1/1/2027, sổ có mốc 8% vẫn tính 8% cho tới khi người dùng đổi cột "Về sau". Lựa chọn 8% đã nhớ trên debit note cũng vậy.
- Máy không hỏi khi người dùng gõ thêm khoản VAT tay vào chuyến của tháng đã tính VAT. ĐÃ CHỐT không làm 24/12/2026 (chat, "Drop it"): câu hỏi đã code thử ở [PR 1147](https://github.com/ThienThanhLogs/webdebit/pull/1147) rồi bỏ. Đếm chỉ đọc hôm đó: 271 khoản phụ phí ở các tháng có VAT, câu hỏi chỉ bật ở 1 khoản và khoản đó trông như phí thường trùng số.
- Từ 25/12/2026, một chuyến bỏ VAT riêng được, xem [`VAT-MOT-CHUYEN-01`](vat-mot-chuyen-01.md) (chưa triển khai).
