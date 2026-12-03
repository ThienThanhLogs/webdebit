# DEBIT-NOTE-05

[← Sổ quyết định](../decisions.md)

## Quyết định

Khối ACCOUNT STATUS của debit note v4 (bản in/PDF và Excel) có **dòng riêng `Adjustments · 本期调整`** cho phần phát sinh của tháng trên sổ không nằm trong bảng chứng từ (điều chỉnh cả tháng…), thay cho việc gộp phần này vào Payments received ở điểm 4 của [DEBIT-NOTE-03](debit-note-03.md).

1. Adjustments = `charges_vnd − Total` của tháng (`months[]` của `GET /api/v7/ledger`); số dương làm tăng nợ, số âm in trong ngoặc. Ô ngày để trống.
2. Payments received = `received_vnd` của tháng: chỉ phiếu thu và cấn trừ, không trừ điều chỉnh nữa; ngày vẫn là phiếu thu/cấn trừ muộn nhất trong tháng.
3. Dòng Adjustments nằm giữa This debit note và Payments received, chỉ in khi khác 0; tháng không có chênh thì khối như cũ.
4. Phép kiểm 6: Opening balance + This debit note + Adjustments − Payments received = Outstanding balance.

Không đổi: bảng chứng từ, Total Amount và số phải trả (vẫn không cộng điều chỉnh cả tháng, [`specs/v7-debit-note.md`](../../specs/v7-debit-note.md)); khối ACCOUNT STATUS vẫn tùy chọn và chỉ để tham khảo; mẫu v3.

> Từ 03/12/2026 [`DEBIT-NOTE-06`](debit-note-06.md) thay câu trên về bảng và Total: điều chỉnh cả tháng lên bảng thành dòng `Additional charge` (kèm ghi chú) và cộng vào Total, nên không còn nằm ở dòng Adjustments. Cách tính dòng Adjustments (điểm 1–4) giữ nguyên cho phần chênh còn lại.

## Ngày / nguồn

02/12/2026, chat: người dùng hỏi "khi xuất debit thì nó ko có tính cái điều chỉnh cả tháng vào hả". Claude báo bảng không cộng điều chỉnh (đúng spec), còn ACCOUNT STATUS gộp điều chỉnh vào Payments received nên tháng điều chỉnh tăng mà chưa thu thì Payments in số âm; câu báo "đã tính vào Payments received" không hiện trong hộp v4. Người dùng chọn **"Dòng riêng ACCOUNT"**. Việc này làm trong đóng băng [DONG-BANG-01](dong-bang-01.md) theo lựa chọn trực tiếp của người dùng. Nhãn tiếng Trung `本期调整` là Claude chọn.

## Hiệu lực và giới hạn

Adjustments là phần chênh giữa phát sinh tháng của sổ và chứng từ, nên ngoài điều chỉnh cả tháng còn gồm mọi khoản phát sinh của tháng không lên bảng (nếu có). Khi chọn VAT 8% bằng tay, ô ACCOUNT STATUS vẫn bị khóa như trước.
