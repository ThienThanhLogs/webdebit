# VAT-SO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ web cộng VAT 8% theo từng sổ. Spec: [`specs/v7-so-vat.md`](../../specs/v7-so-vat.md).

1. **Theo từng sổ**, mặc định tắt. Bật ở menu Cài đặt của sổ; sổ không bật thì mọi số giữ nguyên.
2. **Mỗi sổ chọn cơ sở tính**: `Trên đơn giá` (mặc định khi bật) hoặc `Trên cả chuyến (giá + phụ phí)`.
3. **Chỉ áp từ tháng đang mở trở đi**. Không áp ngược tháng khóa; muốn áp tháng cũ thì mở khóa tháng đó trước, như mọi
   thao tác tiền khác.
4. **Phụ phí loại Bảo hiểm không chịu VAT** khi tính trên cả chuyến, vì số theo giấy đã gồm VAT (`BAO-HIEM-ZALO-01`).
   Loại khác chịu VAT.
5. **Không tự đối soát hay điều chỉnh tháng cũ** khi bật. Nếu khách đã trả số có VAT trước khi bật, sổ hiện khoản trả dư
   như hiện nay; người lập sổ tự điều chỉnh nếu cần.
6. **Mức cố định 8%**. DB lưu mức thuế để đổi sau, màn chưa cho chọn.
7. **Báo cáo chỉ dùng số đã gồm VAT** (Tổng quan, Bảng thu, Báo cáo tháng). Cột VAT riêng chỉ có ở bảng tháng của sổ và
   trên debit note.
8. **Triển khai sau ngày 1/12/2026**: không đổi DB trước buổi chuyển sang nhập trên web (`WEB-CHINH-01`); code và diễn tập
   trên bản sao trước, lên `hao` khi việc ngày 1/12 đã ổn.

## Ngày / nguồn

30/11/2026, chat: người dùng giao "xem và chọn hướng tốt nhất cho mình" với 7 câu trong spec. Claude chọn theo
[`CLAUDE-ALL-01`](claude-all-01.md). Lý do chính: an toàn nhất cho số đã có (mặc định tắt, không sửa tháng khóa, không đánh
thuế hai lần), ít việc nhất (một mức thuế, báo cáo không đổi bố cục), và không chồng rủi ro lên ngày 1/12.

## Hiệu lực và giới hạn

ĐÃ CHỐT (Claude chọn theo ủy quyền của người dùng, 30/11/2026); bỏ đóng băng [`DONG-BANG-01`](dong-bang-01.md) cho riêng việc
này. Đã code (30/11/2026, hai PR: gom công thức nợ chuyến, rồi VAT), CHƯA TRIỂN KHAI: chạy tay lên `hao` sau 1/12/2026 theo
[runbook](../v7-deploy-runbook.md). ĐÃ KIỂM CHỨNG ở máy: harness PostgreSQL (ca `VAT-SO.01`), unit JS, trình duyệt với máy chủ
giả; người dùng chưa đi luồng trên bản thử. Câu 5 dựa trên giả định chưa kiểm: chưa biết khách nào đang trả số có VAT; nếu có, người dùng báo để xử lý.
