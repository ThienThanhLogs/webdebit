# COT-PHI-CANH-KHAC-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng xem menu "Thêm cột cho sổ này" của Sổ khách ngày 25/12/2026: "cái phần thêm cột này mình vẫn chưa ưng ý lắm". Claude đưa hai bản phác trên màn thật; người dùng chọn bản B: "mình nghĩ B sẽ tốt hơn".

1. **Dấu + nằm ngay cạnh chữ Khác trên hàng tên cột.** Cột mới là tiền tách ra từ cột Khác, nên chỗ bấm ở đúng cột đó. Thanh bảng chuyến bớt một nút. Mọi việc của cột phí (dời, bỏ, thêm) nay cùng ở hàng tên cột.
2. **Menu chia hai nhóm theo việc:**
   - "Tách khỏi cột Khác": loại đang có tiền trong cột Khác của tháng đang xem, mỗi loại một dòng kèm số tiền, nhiều tiền trước. Không loại nào có tiền thì không có nhóm này.
   - "Thêm cột trống": các loại còn lại là nút nhỏ xếp ngang.
3. **"+ Loại mới…"** ở cuối menu: gõ tên là thêm loại vào danh mục dùng chung và thêm cột cho sổ này. Tên chỉ khác dấu, chữ hoa hay khoảng trắng với loại đã có thì dùng loại đó, như [KHUNG-PHU-PHI-01](khung-phu-phi-01.md).
4. **Cột vừa thêm luôn hiện, kể cả còn trống.** Trước đây ở màn 1280px, thêm một cột trống làm bảng hết chỗ thì cột đó không hiện và các cột trống khác cũng mất theo. Nay chỉ các cột trống khác tạm ẩn, thông báo nói rõ bao nhiêu cột. Tải lại trang thì cột trống theo quy tắc chung của [SO-GON-07](so-gon-07.md) và [SO-KHACH-MOT-TO-01](so-khach-mot-to-01.md) (5).

Giữ nguyên: thêm Cước tàu hỏi trước, loại khác thêm ngay và có Hoàn tác, bỏ cột ở tên cột. Không đổi API, DB, tiền, quyền hay Lịch sử.

## Ngày / nguồn

25/12/2026, chat. Người dùng chọn bản B gồm (1), (2) và chỗ của (3). Cách làm của Claude: câu chữ, hộp gõ tên ở (3), cách ẩn và thông báo ở (4), bỏ mục "Quản lý loại phụ phí" khỏi menu này (còn ở menu tên cột và ở Quản trị).

Đo chỉ đọc trên `hao` ngày 25/12/2026: việc thêm hay bỏ cột riêng còn rất ít người dùng, nên không làm thêm màn riêng cho nó.

## Hiệu lực và giới hạn

Sửa:
- [COT-PHU-PHI-03](cot-phu-phi-03.md) (1): nút + Cột phí chuyển từ thanh bảng chuyến sang tên cột Khác.
- [MENU-COT-01](menu-cot-01.md): nội dung menu Thêm cột phí.
- [THANH-CHUYEN-01](thanh-chuyen-01.md) (2): thanh không còn nút thêm cột phí.

Giới hạn: bảng rộng hơn màn thì phải kéo ngang tới cột Khác mới thấy dấu +. Điện thoại không có dấu +, như trước.

- [ ] Kiểm lại 2027-01-15: đếm trong Lịch sử (chỉ đọc) số lần thêm cột riêng (`set_book_fee_columns`), số sổ và số người từ ngày lên web, và số loại phí mới thêm bằng "+ Loại mới…"; không ai dùng "+ Loại mới…" thì đề xuất bỏ mục đó.

[Spec](../../specs/v7-menu-cot.md).
