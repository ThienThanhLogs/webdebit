# VAT-SO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ web cộng VAT 8% theo từng sổ. Spec: [`specs/v7-so-vat.md`](../../specs/v7-so-vat.md).

1. **Theo từng sổ**, mặc định tắt. Bật ở nút VAT của sổ (từ 4/12/2026 trên thanh chuyến, [`SO-GON-06`](so-gon-06.md) sửa đổi); sổ không bật thì mọi số giữ nguyên.
2. **Mỗi sổ chọn cơ sở tính**: `Trên đơn giá` (mặc định khi bật) hoặc `Trên cả chuyến (giá + phụ phí)`.
3. **Chỉ áp từ tháng đang mở trở đi**. Không áp ngược tháng khóa; muốn áp tháng cũ thì mở khóa tháng đó trước, như mọi
   thao tác tiền khác.
4. **Phụ phí loại Bảo hiểm không chịu VAT** khi tính trên cả chuyến, vì số theo giấy đã gồm VAT (`BAO-HIEM-ZALO-01`).
   Loại khác chịu VAT. Từ 18/12/2026 loại Cước tàu trả hộ cũng không chịu VAT ([`CUOC-TAU-TRA-HO-01`](cuoc-tau-tra-ho-01.md)).
5. **Không tự đối soát hay điều chỉnh tháng cũ** khi bật. Nếu khách đã trả số có VAT trước khi bật, sổ hiện khoản trả dư
   như hiện nay; người lập sổ tự điều chỉnh nếu cần.
6. **Mức cố định 8%**. DB lưu mức thuế để đổi sau, màn chưa cho chọn.
7. **Báo cáo chỉ dùng số đã gồm VAT** (Tổng quan, Bảng thu, Báo cáo tháng). Cột VAT riêng chỉ có ở bảng tháng của sổ và
   trên debit note.
8. **Triển khai ngay ngày 30/11/2026** (người dùng chốt trong chat ngày 30/11/2026: "mình muốn chuyển ngay hôm nay luôn";
   thay điểm cũ "triển khai sau ngày 1/12/2026"). Phạm vi lời chốt: đưa hai migration và release lên `hao` trong ngày 30/11,
   xong và bật lại API, timer đối soát trước lượt đối soát 22:05; vẫn diễn tập trên bản sao trước; không đặt VAT cho sổ thật
   nào (người dùng tự bật sau); không đổi các bước của ngày 1/12 (`WEB-CHINH-01`).

30/11/2026, cùng ngày: [`VAT-SO-02`](vat-so-02.md) thay phần thiết kế "dòng sổ gốc không chịu VAT" và cách xét tháng phải mở.

23/12/2026: [`VAT-SO-03`](vat-so-03.md) thay điểm 2 (chọn từng khoản thay cho hai cơ sở tính), điểm 4 (Bảo hiểm, Cước tàu trả hộ chỉ là
mặc định không tích) và điểm 6 (mức 8% hoặc 10% theo từng tháng).

## Ngày / nguồn

30/11/2026, chat: người dùng giao "xem và chọn hướng tốt nhất cho mình" với 7 câu trong spec. Claude chọn theo
[`CLAUDE-ALL-01`](claude-all-01.md). Lý do chính: an toàn nhất cho số đã có (mặc định tắt, không sửa tháng khóa, không đánh
thuế hai lần), ít việc nhất (một mức thuế, báo cáo không đổi bố cục), và không chồng rủi ro lên ngày 1/12.

30/11/2026, chat, sau đó trong ngày: người dùng chốt "mình muốn chuyển ngay hôm nay luôn" (điểm 8, phạm vi chỉ là ngày
triển khai).

## Hiệu lực và giới hạn

ĐÃ CHỐT (điểm 1–7 Claude chọn theo ủy quyền của người dùng, điểm 8 người dùng chốt; 30/11/2026); bỏ đóng băng
[`DONG-BANG-01`](dong-bang-01.md) cho riêng việc này. Đã code (30/11/2026, hai bước: gom công thức nợ chuyến, rồi VAT, gộp
một PR). ĐÃ TRIỂN KHAI trên `hao` 30/11/2026, release `83688daa` ([nhật ký](../deploys/2026-11-30-vat-so.md)); chưa đặt VAT
cho sổ nào. ĐÃ KIỂM CHỨNG: harness PostgreSQL (ca `VAT-SO.01`), unit JS, trình duyệt với máy chủ giả; diễn tập trên bản sao
DB `hao`; trên DB thật số mọi sổ trước bằng sau. Người dùng chưa đi luồng VAT trên `hao`. Câu 5 dựa trên giả định chưa
kiểm: chưa biết khách nào đang trả số có VAT; nếu có, người dùng báo để xử lý.
