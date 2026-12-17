# NGAY-THU-GOC-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt: **sửa ngày thu của sáu khoản thu sổ gốc bị đảo ngày và tháng** (người gõ ngày/tháng, Sheet hiểu tháng/ngày). Trước đó khoản thu sổ gốc chỉ xóa được ([`XOA-THU-GOC-01`](xoa-thu-goc-01.md) điểm 3), nên Claude mở thêm đúng một ô:

1. **Ngày thu** của khoản thu sổ gốc sửa được, có Lịch sử (ai, lúc nào, ngày cũ → ngày mới). Ô khác (số tiền, tháng, ghi chú) vẫn không sửa.
2. **Không đụng tiền:** khoản thu ở nguyên tháng sổ gốc đã ghi; số dư, Đã thu của từng tháng, điều chỉnh và phân bổ phiếu không đổi. Vì vậy tháng khóa cũng sửa được, như sửa phiếu thu.
3. **Ô của sổ gốc giữ nguyên.** Ngày mới nằm ở bản sửa riêng; rê chuột ở ô ngày thấy sổ gốc ghi gì.
4. **Nơi đọc ngày mới:** Sổ khách, file Excel xuất sổ, Bảng thu và lần trả gần nhất ở Tổng quan. Bảng thu xếp khoản theo ngày tiền về nên khoản đó **chuyển sang tháng của ngày mới**: tổng theo tháng ở Bảng thu đổi, tổng nợ thì không.
5. Chưa có nút sửa trên màn: người dùng chỉ giao sửa sáu khoản. Cần tự sửa trên web thì giao thêm.

## Ngày / nguồn

17/12/2026, chat. Đợt soát UX Sổ khách cùng ngày thêm câu "ngày có thể là …?" ở khoản thu có ngày ngoài tháng ghi sổ. Claude tìm được sáu khoản ở các sổ 95, 104, 142, 149, 155, 205 mà đảo ngày với tháng thì khớp tháng ghi sổ hoặc tháng ngay sau. Đối chiếu Sheet gốc (chỉ đọc): cả sáu ô là kiểu ngày, hiện tháng/ngày/năm; các khoản thu ngay trước và sau ở sổ 142, 155, 205 cũng khớp với ngày đã đảo. Không có chứng từ ngân hàng. Người dùng trả lời "Sửa cả sáu phiếu". Mười một khoản thu khác có ngày ngoài tháng ghi sổ không nằm trong lượt này.

## Cách làm

- `sokhach._change_legacy` nhận ô `event_date` của dòng `kind='receipt'`, ghi một hàng `legacy_trip_rev` và một event `legacy_edit`. Không cập nhật `legacy_row` (bảng này có trigger chặn sửa).
- `get_ledger` trả `current.event_date` cho khoản thu đã sửa ngày; chưa sửa thì `current` vẫn NULL. `get_receipt_book` và `get_dashboard_debt` đọc ngày đã sửa trước ngày của ô sổ gốc.
- `list_legacy_trip_refs` (tìm chuyến trùng theo container) chỉ trả dòng chuyến: bản sửa của khoản thu mang container của hàng Sheet nó nằm cùng, không lọc thì khoản thu bị coi là một chuyến.
- Ngày không được ở tương lai (`FUTURE_DATE`) và phải có thật (`INVALID_DATE`).

## Hiệu lực và giới hạn

ĐÃ CHỐT (sửa sáu khoản); cách làm là của Claude theo [`CLAUDE-ALL-01`](claude-all-01.md). Migration `2026-12-17-v7-ngay-thu-goc.sql` (năm hàm, có rollback). Trạng thái triển khai ghi ở `docs/deploys/`.
