# SUA-LOI-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ba bước thêm vào quy trình sửa lỗi; cách làm từng bước ở skill
[`go-loi-co-he-thong`](../../.claude/skills/go-loi-co-he-thong/SKILL.md):

1. **Đủ thông tin trước khi chẩn đoán.** Lỗi người dùng báo phải rõ: màn và sổ nào, đã làm gì, mong thấy gì, đã thấy gì, lúc
   nào. Claude tự tìm phần thiếu trước, còn thiếu mới hỏi.
2. **Lỗi đụng tiền: chờ người dùng xem nguyên nhân gốc rồi mới sửa, và một phiên riêng review trước khi merge.**
3. **Chỉ báo "đã sửa" khi triệu chứng ban đầu đã hết trên web thật** sau `Deploy hao`. Trước đó ghi là đã triển khai, chờ kiểm.

**Sửa đổi 25/12/2026 ([`DUYET-THEO-LOAI-01`](duyet-theo-loai-01.md)):** ở mục 2, chỉ còn chờ người dùng khi phải đổi quy tắc tiền hay chỉnh dữ liệu
đã lưu; bản sửa mà các bước người dùng làm giữ nguyên thì qua phiên riêng review là đủ, và GitHub chặn PR thiếu review.

Lý do: cùng một phiên viết bản sửa, viết test, tự review rồi merge. Phiên đó hiểu sai lỗi thì test cũng sai theo mà vẫn xanh, và
không luật nào bắt xem lại triệu chứng ban đầu trên web thật.

**Lỗi đụng tiền** (Claude đặt định nghĩa): bản sửa làm đổi một số tiền mà web lưu, tính, hiện, xuất hoặc bot trả lời (giá, phụ phí,
phiếu thu, phân bổ, số dư, tổng, báo cáo), hoặc đổi khách, tháng, ngày, điều kiện ghi của số đó. Chỉ đổi cách trình bày mà con số giữ
nguyên thì không tính. Không chắc thì coi là đụng tiền.

## Sửa phạm vi quyết định khác

Thu hẹp quyền tự merge ở [`CLAUDE.md`](../../CLAUDE.md) (28/10/2026) và quyền tự triển khai, tự nạp ở
[`DEPLOY-CLAUDE-01`](deploy-claude-01.md), [`TU-LAM-01`](tu-lam-01.md): riêng bản sửa lỗi đụng tiền phải qua bước 2 trước. Việc khác
giữ nguyên quyền đang có; lỗi hiện trên màn, đụng tiền hay không, còn theo
[`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md). Không đổi luật tiền, dữ liệu, quyền đăng nhập hay check bắt buộc trên GitHub. Lúc chốt, luật này chỉ là lời dặn;
GitHub tự chặn PR thiếu review từ 25/12/2026.

## Ngày / nguồn

23/12/2026, chat. Người dùng lo rằng mở phiên mới rồi bảo Claude sửa thì chưa phải quy trình tốt. Claude soát quy trình đang có, nêu ba
chỗ hở và ba cách bù; người dùng trả lời "Add all three".

## Trạng thái

ĐÃ CHỐT 23/12/2026, áp dụng cho lỗi nhận từ khi PR này merge.
