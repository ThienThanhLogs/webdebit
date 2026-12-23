# GIU-GHI-CHU-PHI-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách: **sửa số ở ô cột phụ phí thì ghi chú của khoản đi theo số mới.** Máy chủ giữ ghi chú, nên gõ tay, dán cả cột và sửa nhiều
lần liền nhau đều như nhau.

1. Khoản Neo 10, ghi chú "hai ngày"; gõ 12 vào ô cột Neo thì còn Neo 12, ghi chú "hai ngày". Trước đây ghi chú mất, không có câu báo nào.
2. Chuyến có nhiều khoản cùng loại thì vẫn gộp thành một khoản bằng số vừa gõ, như trước; các ghi chú khác nhau nối lại bằng "; " theo
   thứ tự khoản, bỏ ghi chú trống và ghi chú lặp.
3. Xóa trắng ô vẫn bỏ cả khoản lẫn ghi chú. Gõ số lại sau đó là khoản mới, không ghi chú.

Cách làm do Claude đặt, trong phạm vi câu đã chốt: ghi chú nối dài quá 2.000 ký tự thì từ chối lệnh, không cắt bớt.

## Lý do

Lệnh `set_trip_fee_type` hủy mọi khoản cùng loại rồi ghi một khoản mới không ghi chú. Spec phụ phí nhiều loại viết sẵn như vậy ("ghi một
dòng số mới (ghi chú trống)"), chưa tính tới việc người nhập đã gõ ghi chú ở khung chi tiết.

Không sửa riêng ở màn (gọi lệnh sửa theo mã khoản): số vừa gõ hiện ngay trước khi máy chủ trả mã khoản mới, nên lần sửa thứ hai liền
sau đó không có mã đúng và bị từ chối.

## Ngày / nguồn

23/12/2026, chat. Claude tái hiện lỗi, trình nguyên nhân và hai cách; người dùng trả lời "Fix on the server".

Số đếm trên `hao` cùng ngày (chỉ đọc): 1.419 khoản nằm ở cột riêng, 88 khoản có ghi chú, ở 2 sổ. Trong 680 lần dùng lệnh này chưa lần
nào sửa một số đang có, nên chưa ghi chú nào bị mất; không có gì phải khôi phục.

## Hiệu lực và giới hạn

ĐÃ CHỐT 23/12/2026; người dùng đã xem ở máy và đồng ý, phiên riêng review đạt. ĐÃ TRIỂN KHAI trên `hao` cùng ngày ở `836974f7`
([nhật ký](../deploys/2026-12-23-giu-ghi-chu-phi.md)), chưa thử trên web thật: người dùng chọn bỏ bước đó, nên chưa
ghi là đã sửa ([`SUA-LOI-01`](sua-loi-01.md) (3)).

Thay cụm "(ghi chú trống)" ở mục Ô cột riêng của [`specs/v7-phu-phi-nhieu-loai.md`](../../specs/v7-phu-phi-nhieu-loai.md). Không đổi quy
tắc tiền, phân bổ, quyền, khóa tháng, dữ liệu đang có; Lịch sử vẫn ghi đủ các khoản bị thay.
