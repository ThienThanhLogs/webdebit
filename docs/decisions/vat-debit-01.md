# VAT-DEBIT-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 29/11/2026 (ảnh mẫu debit note v4 có chú thích, rồi trả lời từng câu trong chat), bỏ đóng băng
[`DONG-BANG-01`](dong-bang-01.md) riêng cho việc này:

1. **Số debit note**: đuôi là số cuối tên sổ, ví dụ sổ `KHACH 324` tháng 11/2026 → `HTH-2611-324`. Tên sổ không tận cùng
   bằng số thì giữ `001`. Đóng một ô CÒN MỞ của [SPEC mục 8](../debit-note-v4/SPEC.md#8-đang-chờ-team-không-tự-điền-không-tự-đổi).
2. **Issue Date** là ngày bấm xuất theo giờ Việt Nam, không còn in `[Issue date]`. Đóng một ô CÒN MỞ của SPEC mục 8.
3. **VAT 8%**: hộp xuất có ô chọn *VAT 8%*: `Không` (mặc định) / `Trên Unit price` / `Trên cả dòng (giá + phí)`. Trình
   duyệt nhớ theo sổ như các ô khác.
   - Chọn VAT thì bảng có cột `VAT 8% 增值税` đứng trước Amount; Amount mỗi dòng và Total đã gồm VAT.
   - VAT làm tròn tới đồng ở từng dòng (nửa lên); Total = cộng các dòng.
   - Trên Unit price: dòng phí lẻ VAT 0. Chuyến chưa có giá: ô VAT trống như Unit price và Amount.
   - Từ 23/12/2026 ([`VAT-SO-03`](vat-so-03.md)) có thêm mức 10% cho cả hai cách; tên cột ghi đúng mức đã chọn.
4. **Sổ web chưa cộng VAT**, nên khi chọn VAT thì không in ACCOUNT STATUS (ô tích bị khóa); bỏ VAT thì lựa chọn cũ trở lại.

## Ngày / nguồn

29/11/2026, chat. Người dùng chọn "Cho chọn" cơ sở tính VAT, "Ô tích khi xuất", "Tròn từng dòng". Cách khóa ACCOUNT STATUS
khi có VAT do Claude chọn theo [`CLAUDE-ALL-01`](claude-all-01.md) cho tới khi sổ web cộng VAT.

## Hiệu lực và giới hạn

ĐÃ CHỐT điểm 1–4; code theo PR. Chỉ đổi chứng từ xuất ra, không đổi số nợ trong sổ hay DB.

CÒN MỞ: người dùng muốn **sổ web cũng cộng VAT** (khi hỏi về ACCOUNT STATUS). Đây là đổi quy tắc tiền ở DB và đường ghi tiền,
cần spec riêng trước khi làm: VAT gắn theo khách hay theo chuyến, từ tháng nào, phiếu thu đã ghi xử lý ra sao. Khi sổ đã cộng
VAT thì bỏ khóa ACCOUNT STATUS ở điểm 4. Hướng làm đã chốt ở [`VAT-SO-01`](vat-so-01.md).
