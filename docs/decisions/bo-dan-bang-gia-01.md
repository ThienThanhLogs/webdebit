# BO-DAN-BANG-GIA-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt: **bỏ dán nhiều ô trong khung Bảng giá.** Giá trong bảng chỉ gõ tay, hoặc dán một ô vào một ô.

1. **Bỏ:** dán một khối từ ô đang đứng; dán cả vùng bảng giá chép từ Sheet, cùng ô dán và hình mẫu ở sổ chưa có bảng giá.
2. **Giữ:** Tạo bảng giá (điền sẵn nơi đi), Đổi giá, gõ; dán một ô vào một ô (chép từ Excel hay Google Sheet); dán danh sách tên shipper ở màn "Ai tính giá TT?" (không có giá); máy điền giá theo bảng.
3. **Dán nhiều ô ở mọi chỗ khác trong khung thì không nhận gì**, chân khung nói "Chưa dán: mỗi lần chỉ dán một ô". Không để trình duyệt tự dán: nó dồn hết vào một ô, hai nơi đi thành một tên sai.

Thay phần dán vùng Sheet của giao diện lưới 29/10/2026 ([spec gốc](../../specs/v7-bang-gia-hieu-luc.md)), phần "dán gộp" của [`BANG-GIA-05`](bang-gia-05.md) và phần dán trong cách làm của [`BANG-GIA-07`](bang-gia-07.md). Không đổi luật tiền, API hay DB. Dán cả cột giá vào **bảng chuyến** của Sổ khách (GIA-O-01) là tính năng khác, giữ nguyên.

**Cái mất:** khách gửi bảng giá bằng Excel thì phải gõ tay từng giá. Người dùng biết điều này khi chọn.

## Ngày / nguồn

26/12/2026, chat. Thẻ v401 đang sửa lỗi dán từng cột giá mà giá vào nhầm nơi; bản sửa (PR 1194) qua nhiều lượt review vẫn còn trường hợp sai.

- 15:25, người dùng: "nhma giờ đâu ai dán nữa đâu nhỉ, có tính năng tạo rồi mà".
- Claude đếm trên web thật (chỉ đọc): 5 trên 263 sổ có bảng giá, mỗi bảng 4 đến 14 nơi; lần sửa gần nhất 30/11, tháng 12 không có lần nào. Lịch sử không ghi giá được dán hay gõ. Claude đề xuất bỏ hẳn, nói rõ cái mất ở trên.
- 15:29, người dùng: "Bỏ dán nhiều ô".

## Hiệu lực và giới hạn

ĐÃ CHỐT việc bỏ, phạm vi là khung Bảng giá của Sổ khách. Câu báo và chỗ hiện là Claude tự chọn, đổi lại được. Lên web sau khi một phiên riêng review và người dùng xem bản đã code xong ([`DUYET-THEO-LOAI-01`](duyet-theo-loai-01.md)).

- [ ] Kiểm lại 2027-01-14: cùng lần với `BANG-GIA-07`, đếm trong Lịch sử số lần lưu bảng giá từ ngày lên web, hỏi người dùng có lần nào phải gõ tay cả bảng khách gửi mà thấy lâu không; không có thì thôi.
