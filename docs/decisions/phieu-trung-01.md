# PHIEU-TRUNG-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 2/12/2026: **phiếu nghi trùng là phiếu chưa hủy của cùng sổ, cùng số tiền, ngày trả cách không quá 31
ngày.** Luật này áp cho cả hai cách ghi phiếu thu trong khung Ghi phiếu thu của Sổ khách:

- **Ghi một phiếu:** bước Xem lại hiện phiếu nghi trùng (mã phiếu, ngày, hình thức, tham chiếu) kèm ô "Vẫn ghi". Chưa bấm "Vẫn
  ghi" thì nút Ghi phiếu không gửi lệnh, câu lỗi nói lý do và tiêu điểm về ô đó. Trước đây khung này không kiểm trùng.
- **Dán nhiều phiếu** (bỏ từ 23/12/2026, [`PHIEU-WEB-01`](phieu-web-01.md) mục 3)**:** dòng có thể đã ghi vẫn mặc định không ghi như [`PHIEU-WEB-01`](phieu-web-01.md) mục 3, nhưng khoảng ngày
  đổi từ 3 lên 31 ngày, cho cả hai trường hợp (sổ đã có phiếu giống; dòng trước trong cùng bảng cùng số tiền và tham chiếu).

Nhiều phiếu cùng khớp thì hiện phiếu có ngày gần nhất. Phiếu đã hủy không tính. "Vẫn ghi" gắn với đúng phiếu đang hiện: sổ đổi dưới
tay mà ra phiếu nghi trùng khác thì hỏi lại.

Không đổi:

- Khung "Một lần chuyển cho nhiều sổ" (`PHIEU-WEB-01` mục 2, bỏ từ 23/12/2026) vẫn so theo Bảng thu, không tham chiếu thì cùng số tiền và ngày ±3
  ngày.
- Hàng chờ phiếu Sheet (±3 ngày) đã tắt cùng máy theo Sheet sổ nợ ngày 1/12/2026, không sửa.
- Không đổi DB, API, quyền hay luật phân bổ. Đây chỉ là câu hỏi lại trên trang trước khi gửi lệnh `record_receipt`.

## Lý do

Chỉ số M4 của [`UX-NEN-01`](ux-nen-01.md) (đã chốt 1/11/2026): "phiếu nghi trùng (cùng khách, cùng số tiền, gần ngày) được hỏi
lại". Khung ghi một phiếu chưa làm điều này.

Đo chỉ đọc trên `hao` sáng 2/12/2026, Lịch sử từ 29/11 tới 2/12/2026: người nhập ghi 6 phiếu thu, 2 phiếu bị hủy trong vòng 3 phút
sau khi ghi. Phiếu hủy sáng 1/12 có lý do "trùng": sổ đã có phiếu chưa hủy cùng số tiền, cùng hình thức, người ghi từ 9/11, ngày trả
lệch 21 ngày. Khoảng ±3 ngày của màn dán nhiều phiếu cũng không bắt được ca này.

## Ngày / nguồn

2/12/2026, chat. Claude đề xuất "xét phiếu cùng số tiền trong 31 ngày cho cả hai màn ghi phiếu"; người dùng trả lời "Làm mục 1, 31
ngày".

## Hiệu lực và giới hạn

ĐÃ CHỐT 2/12/2026. Coi là sửa lỗi theo [`DONG-BANG-01`](dong-bang-01.md): hành vi trang chưa đúng M4 đã chốt; khoảng 31 ngày do người
dùng chọn. Mã: `nearReceipt` và `RECEIPT_DUPLICATE_DAYS` trong `so-khach-v7-model.js`, bước Xem lại trong
`so-khach-v7-entry-ui.js`. ĐÃ KIỂM CHỨNG bằng `test-so-khach-v7-model.js` và `test-so-khach-v7-entry-browser.js` (dữ liệu giả).
Trạng thái triển khai theo lượt `Deploy hao` của PR.

CÒN MỞ: khách trả cùng một số tiền mỗi tháng sẽ được hỏi "Vẫn ghi" ở mọi phiếu. Trang không lưu lần bấm "Vẫn ghi", nên chỉ xét thu
hẹp khi người nhập báo bị hỏi quá nhiều.
