# VAT-SO-02

[← Sổ quyết định](../decisions.md)

## Quyết định

VAT của sổ cộng cho mọi dòng chuyến, tính ở một chỗ duy nhất. Sửa [`VAT-SO-01`](vat-so-01.md); spec:
[`specs/v7-so-vat.md`](../../specs/v7-so-vat.md).

1. **Cả dòng sổ gốc.** Tháng có mốc VAT thì dòng chuyến sổ gốc cũng cộng VAT 8% (trên đơn giá, hoặc trên số đang tính nợ của
   dòng trừ Bảo hiểm, từ 18/12/2026 trừ cả Cước tàu trả hộ ([`CUOC-TAU-TRA-HO-01`](cuoc-tau-tra-ho-01.md))). Số dư đầu, điều chỉnh, phiếu thu và cấn trừ vẫn không chịu VAT. Dòng chưa có đơn giá và đang tính 0
   thì không có VAT.
2. **Một chỗ tính.** Mọi số nợ đọc `sokhach.v_charge_computed`; phép VAT chỉ có ở `sokhach._row_vat`. Trình duyệt không tự
   tính VAT, kể cả số xem trước.
3. **Khung đặt VAT nói đúng tác động.** Máy chủ trả trước → sau từng tháng, số chuyến web và dòng sổ gốc, tháng đang khóa,
   và mốc đã đặt chỉ áp tới trước mốc kế tiếp.
4. **Chặn tính hai lần.** Dòng từ không VAT thành có VAT mà đã có khoản phụ phí đúng bằng 8% đơn giá thì lệnh chỉ ghi khi
   người dùng tích xác nhận (`VAT_ALREADY_TYPED`). Từ [`VAT-SO-03`](vat-so-03.md) xét cả 8% lẫn 10%.
5. **Tháng phải mở.** Tháng áp và mọi tháng trong khoảng bị đổi có dòng chuyến phải đang mở (trước đây xét mọi tháng sau có
   chuyến web, kể cả tháng đã có mốc riêng).

## Ngày / nguồn

30/11/2026, chat: người dùng báo "tính năng VAT đang bị lỗi, mình mở khóa tháng cũ xong apply nó ko chạy", rồi giao "mở VAT lại
hết cho khách này" và "xử lý architecture của phần VAT này luôn để ko lỗi nữa". Claude chọn điểm 1–5 theo
[`CLAUDE-ALL-01`](claude-all-01.md).

Chẩn đoán cùng ngày (đọc `hao`): mọi lệnh đặt VAT đều được nhận, nhưng các tháng chỉ có dòng sổ gốc không đổi đồng nào vì
VAT-SO-01 không cộng vào đó, và khung không nói vậy. Người dùng đã bỏ khoản phụ phí VAT gõ tay ở một tháng sổ gốc để máy cộng
lại, nên tổng nợ của sổ thiếu đúng phần đó.

## Hiệu lực và giới hạn

ĐÃ CHỐT (người dùng giao việc 30/11/2026, Claude chọn chi tiết); bỏ đóng băng [`DONG-BANG-01`](dong-bang-01.md) cho riêng việc
này. Đã code 30/11/2026, migration `2026-11-30-v7-vat-so-goc.sql`; ĐÃ TRIỂN KHAI trên `hao` 30/11/2026, release `757c2ba4` ([nhật ký](../deploys/2026-11-30-vat-so-goc.md)); người dùng chưa xác nhận số.

Máy không nhận ra VAT đã gộp sẵn trong đơn giá của Sheet: tháng như vậy phải để `Không VAT`. Cảnh báo tính hai lần chỉ chạy lúc
đặt mốc; chuyến nhập sau vào tháng đã bật VAT mà gõ thêm khoản VAT tay thì không có cảnh báo (chốt không làm 24/12/2026, xem [`VAT-SO-03`](vat-so-03.md)).
