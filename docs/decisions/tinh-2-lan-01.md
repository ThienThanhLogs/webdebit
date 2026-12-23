# TINH-2-LAN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách nhắc chuyến có thể đang tính tiền hai lần. Áp cho mọi sổ, mọi tháng.

1. Hai dòng trong cùng một sổ, cùng số container, cùng ngày và đều đang tính tiền thì mỗi dòng mang nhãn **"Tính 2 lần?"** ở ô Tuyến. Rê chuột đọc dòng kia là dòng số mấy, bao nhiêu tiền. Bấm nhãn thì tới dòng kia, kể cả khi nó ở tháng khác.
2. Các dòng này vào **"Cần xử lý (n)"** và làm tháng có chấm, như chuyến thiếu giá.
3. **Chỉ nhắc.** Máy không xóa, không sửa, không đổi nợ. Người giữ sổ kết luận: thừa thì xóa một dòng, ghi nhầm ngày thì sửa ngày. Làm một trong hai là hết nhắc ngay.

## Đi kèm

Cách làm của Claude:

- Đọc thẳng từ sổ đang mở (`doubled` ở `so-khach-v7-trips-ui.js`), không chờ lượt so booking mỗi giờ, không đổi máy chủ hay DB. Cùng điều kiện với nhóm TRUNG của [KIEM-BOOKING-01](kiem-booking-01.md): số container đủ bốn chữ bảy số, cùng ngày, cả hai dòng có tiền.
- Không tính: phí lẻ, dòng đã xóa, chuyến chờ kiểm, chuyến đã loại, dòng chưa có tiền.
- Điện thoại ghi "tính 2 lần?" dưới số container, câu đủ ở khung chi tiết.

Đo chỉ đọc trên web 23/12/2026, 260 sổ: 14 cặp ở 7 sổ, đều là dòng sổ gốc. Lượt so booking thấy 8 cặp cùng sổ và cả 8 nằm trong 14 cặp này; phần còn lại là tháng trước khoảng kiểm của lượt đó, hoặc dòng nó xếp vào nhóm lệch ngày.

## Ngày / nguồn

23/12/2026, người dùng, chat: hỏi vì sao một chuyến bị tính hai lần, rồi "i though these kind of trip should we put in this?" (kèm ảnh nút "Cần xử lý"). Claude đề xuất nhãn này, chỉ nhắc, không đổi nợ. Người dùng: "Add the warning".

## Hiệu lực và giới hạn

ĐÃ CHỐT. Thay ý "nghi tính hai lần chưa hiện ở Sổ khách" ở phần giới hạn của [DONG-MO-BOOKING-01](dong-mo-booking-01.md), và thêm một loại việc vào [SO-KHACH-MOT-TO-01](so-khach-mot-to-01.md) (6). Người dùng xem ảnh Trước/Sau và bản xem ở máy rồi đồng ý cho lên web 23/12/2026 ("Put it live", [GIAO-DIEN-CHO-DUYET-01](giao-dien-cho-duyet-01.md)).

- Chưa có nút "đúng là hai chuyến". Một container không chạy hai chuyến trong một ngày, nên hai chuyến thật thì có một dòng ghi sai ngày.
- Container nằm ở hai sổ khác nhau chưa nhắc ở đây; xem ở khối "Kiểm sổ với booking" của tab Máy chạy.
