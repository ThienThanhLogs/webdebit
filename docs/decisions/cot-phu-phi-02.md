# COT-PHU-PHI-02

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt trong chat ngày 4/12/2026: "Chốt bản C" (bản thử cột phụ phí trên canvas thiết kế Sổ khách), rồi chọn ba câu: bắt đầu từ **7 cột mặc định**, **máy thôi tự thêm cột**, **mọi người dùng web** được đổi cột.

1. **Mọi sổ dùng chung một bộ cột phụ phí.** Bộ đầu tiên là bảy cột mặc định của [COT-PHU-PHI-01](cot-phu-phi-01.md) (1): Lưu bãi, Ghép, Điện, Neo, Health + KĐ, Phí hủy, Sửa bill. Bộ cột riêng của từng sổ thôi dùng, kể cả cột đã thêm ngoài bảy cột. Khoản của loại không có cột hiện ở cột Khác, như trước.
2. **Sửa ngay trên tiêu đề cột của Sổ khách.**
   - Bấm tên một cột phí: menu ghi "Cột X · áp dụng cho mọi sổ", có ba mục Dời sang trái, Dời sang phải, Ẩn cột.
   - Menu báo tháng đang xem có bao nhiêu tiền sẽ sang cột Khác, hoặc báo cột trống.
   - Nút **+ Cột phí** trên thanh Chuyến trong tháng thêm một loại đang dùng vào cuối bộ cột. Loại đang có số trong cột Khác của tháng xếp lên trước.
   - Bỏ hộp Cài đặt loại phụ phí và ba nút Bật tất cả, Tắt tất cả, Về mặc định.
3. **Không hỏi trước, có Hoàn tác.** Đổi xong hiện thông báo kèm nút Hoàn tác. Cột vừa đổi được tô nhạt và cuộn tới cho thấy. Hai người cùng đổi: lệnh mang theo bộ cột người gửi đang thấy, bộ trên máy chủ đã khác thì không ghi, trang tải bộ mới và báo.
4. **Mọi người dùng web được dời, ẩn, thêm cột.** Mỗi lần đổi ghi người làm và bộ cột trước → sau, xem ở trang Loại phụ phí.
5. **Quản trị › Loại phụ phí** (thẻ mới, chỉ quản lý) thay phần danh mục của hộp cũ:
   - danh mục chia ba nhóm: Có cột trên sổ (theo thứ tự trên sổ), Cộng vào cột Khác, Đã ngừng dùng;
   - mỗi loại có số chuyến và số sổ đã dùng;
   - Sửa: đổi tên, đánh dấu khoản chi hộ;
   - Ngừng dùng hỏi lại ngay trên dòng; + Thêm loại;
   - Lịch sử thay đổi của danh mục và bộ cột.
   Loại hệ thống (Khác, Giảm trừ, Phụ phí ban đầu) chỉ xem.
6. **Ngừng dùng một loại đang có cột thì bỏ cột đó khỏi bộ chung.** Dùng lại thì loại về nhóm Cộng vào cột Khác. Loại mới thêm cũng vào nhóm đó.
7. **Máy thôi tự thêm cột.** Máy tách phụ phí theo PS và máy đọc tên cột của Sheet vẫn ghi khoản theo đúng loại như trước. Khoản của loại chưa có cột nằm ở cột Khác cho tới khi người bấm + Cột phí.
8. **Sổ mới dùng bộ chung**, không còn bộ cột riêng.

Chỉ đổi cách hiện: không đổi dòng phụ phí, tiền, số dư, phân bổ, khóa tháng hay quyền ghi tiền. Tháng khóa vẫn ẩn cột trống như [SO-GON-07](so-gon-07.md). Debit note lấy cột phí từ bộ chung như trước lấy từ bộ của sổ ([DEBIT-NOTE-04](debit-note-04.md)).

## Ngày / nguồn

4/12/2026, chat. Người dùng chê hộp Cài đặt loại phụ phí "rối, khó hiểu, khó dùng". Lý do người dùng chọn: hai thẻ và hai danh sách, chữ khó hiểu, nhiều nút quá. Người dùng muốn mọi sổ giống nhau và sửa trên tiêu đề cột. Claude dựng bản C trên canvas, sửa theo audit UX rồi người dùng chốt. Điểm (6), cách hiện (menu, thông báo, tô cột, ba nhóm) và nơi lưu là ĐỀ XUẤT của Claude.

## Hiệu lực và giới hạn

Sửa đổi 4/12/2026 bởi [COT-PHU-PHI-03](cot-phu-phi-03.md): + Cột phí thêm cột riêng cho sổ đang mở (sau bộ chung), không thêm vào bộ chung; ba sổ có lại cột riêng cũ. Phần dưới đây giữ nguyên.

Sửa đổi 19/12/2026 bởi [MENU-COT-01](menu-cot-01.md): menu chỉ còn tên việc, chia nhóm theo phạm vi; Ẩn cột hỏi trước, số tiền sang cột Khác nằm ở hộp hỏi đó. Dời cột vẫn làm ngay, Hoàn tác giữ nguyên.

Sửa đổi 23/12/2026 bởi [KHUNG-PHU-PHI-01](khung-phu-phi-01.md) (7): mọi người dùng thêm được loại mới ngay ở khung phụ phí của Sổ khách; trang Loại phụ phí ở (5) vẫn chỉ quản lý.

ĐÃ CHỐT (1)–(5), (7), (8) theo lời người dùng; (6) và cách làm là ĐỀ XUẤT. [Spec](../../specs/v7-cot-phu-phi-chung.md).

ĐÃ TRIỂN KHAI trên `hao` 4/12/2026 ([nhật ký](../deploys/2026-12-04-cot-phu-phi-chung.md)): migration và release `50a94f19`; 3/254 sổ
có cột riêng ngoài bộ chung, khoản của các loại đó nay hiện ở cột Khác. ĐÃ KIỂM CHỨNG phía máy chủ (dấu vân tiền trùng, checker,
lưới an toàn sạch). CÒN MỞ: người dùng tự đi hết luồng trên web.

Thay:
- (3), (4), (5) của [COT-PHU-PHI-01](cot-phu-phi-01.md): bộ cột riêng mỗi sổ, ba nút Bật/Tắt tất cả, Về mặc định, máy thêm cột cho sổ;
- (3) của [MAY-PS-01](may-ps-01.md): máy tự chọn cột;
- cột riêng theo sổ của [PHU-PHI-01](phu-phi-01.md).

Lịch sử của từng sổ không ghi đổi cột nữa vì đó không phải việc của một sổ. Lần đổi cột cũ vẫn hiện trong Lịch sử sổ.

Lưu trữ:
- Bộ chung lưu ở `fee_type.default_position`.
- Bảng `book_fee_column` thôi đọc và giữ nguyên để hoàn tác; sổ mới vẫn được ghi bộ mặc định vào đó như trước.
- Lệnh `set_book_fee_columns` bỏ; thay bằng `set_fee_columns`, ghi `fee_type_audit`.
