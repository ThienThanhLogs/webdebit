# GHI-CHU-CHUYEN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách có ghi chú cho từng ô của bảng chuyến. Spec: [`specs/ghi-chu-chuyen.md`](../../specs/ghi-chu-chuyen.md).

1. **Bấm chuột phải vào ô bất kỳ** của chuyến (trừ STT), chọn Thêm ghi chú. Bấm chuột trái vẫn là sửa ô. Không đặt mục ghi chú trong ⋯ cuối dòng.
2. **Mỗi ô một ghi chú**, tối đa 500 ký tự; một chuyến có thể có nhiều. Áp cho chuyến web và dòng sổ gốc, ở mọi tháng.
3. **Ô có ghi chú mang góc xanh.** Rê chuột đọc người ghi, ngày, nội dung. Nút "Ghi chú (n)" lọc các chuyến có ghi chú.
4. **Không vào phép tính nào.** Ghi chú không đổi Thành tiền, nợ, phân bổ phiếu thu hay VAT.
5. **Mọi lần thêm, sửa, xóa có trong Lịch sử**, trước → sau. Xóa không hỏi lại vì chữ cũ vẫn đọc được ở đó.
6. **Không ra ngoài sổ:** không lên debit note, không theo khi chép ô, không gửi cho bot Hỏi đáp.

## Đi kèm

- Bảng riêng `sokhach.cell_note_rev`, chỉ thêm dòng. Không dùng cột `trip.note`: máy so chữ của cột đó để nhận ra chuyến do nó dán.
- `get_ledger` và các hàm tính tiền giữ nguyên. API đọc ghi chú bằng `get_cell_notes` rồi ghép vào bản đọc sổ; đọc ghi chú hỏng thì sổ vẫn mở đủ số, chỉ không hiện ghi chú.
- Khóa tháng áp như mọi ô: chỉ chặn máy ([BO-KHOA-THANG-01](bo-khoa-thang-01.md)).
- Role chỉ đọc của DB không đọc được ghi chú, như Lịch sử.

## Ngày / nguồn

23/12/2026, chat. Người dùng chọn "About one trip" (ghi chú cho một chuyến), bấm thử bản mở ở ⋯ thì chê không tiện và đề nghị chuột phải ở ô bất kỳ, rồi giao làm phần lưu và đưa lên web ("Build it"). Điểm 1–3 theo ý người dùng; điểm 4–6 và phần Đi kèm là cách làm của Claude.

## Hiệu lực và giới hạn

ĐÃ CHỐT, ĐÃ TRIỂN KHAI trên `hao` 23/12/2026 ([nhật ký](../deploys/2026-12-23-ghi-chu-o.md)). Migration `2026-12-23-v7-ghi-chu-o.sql`.

- Điện thoại chỉ đọc. Chuyến chờ vào sổ chưa có mã nên chưa ghi chú được.
- File xuất cả sổ chưa có ghi chú.
- Sau hai tuần đếm số ghi chú người dùng đã gõ; không ai dùng thì bỏ, như thẻ Trao đổi ([BO-THE-KHACH-01](bo-the-khach-01.md)).
- Hoàn tác DB dừng khi đã có ghi chú, để không mất chữ người dùng gõ; khi đó chỉ lùi code.
