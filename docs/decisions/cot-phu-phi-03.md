# COT-PHU-PHI-03

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng hỏi trong chat ngày 4/12/2026, sau khi [COT-PHU-PHI-02](cot-phu-phi-02.md) lên `hao`: "cái thêm cột thì chỉ thêm cho sổ đó thôi có được ko". Sau đó người dùng chọn hai phương án: **Menu của cột riêng** và **Trả lại**.

1. **+ Cột phí chỉ thêm cột cho sổ đang mở.** Cột này là cột riêng của sổ, đứng sau bộ cột chung. Sổ khác không thấy cột này. Bộ chung vẫn dùng cho mọi sổ như COT-PHU-PHI-02 (1).
2. **Bấm tên cột riêng thì mở menu "Cột X · chỉ sổ này".**
   - Menu có Dời sang trái, Dời sang phải (chỉ dời giữa các cột riêng), **Dùng cho mọi sổ** và **Bỏ cột X khỏi sổ này**.
   - Tên cột riêng có gạch chân đứt để phân biệt với cột chung.
   - Cột chung giữ menu "áp dụng cho mọi sổ": dời và ẩn ở mọi sổ, như COT-PHU-PHI-02 (2).
3. **Dùng cho mọi sổ** đưa loại đó vào cuối bộ chung. Từ đó nó là cột chung, kể cả ở sổ đang mở. Hoàn tác thì trả bộ chung về như trước, rồi trả cột riêng của sổ đang mở.
4. **Trả lại cột riêng cũ.** Ba sổ có cột ngoài bộ chung trước COT-PHU-PHI-02 có lại các cột đó. Chỉ trả loại chưa từng ở bộ chung. Loại đã ở bộ chung rồi bị ẩn hay ngừng dùng thì không trả. Tiền không đổi.
5. **Đổi cột riêng là việc của một sổ.**
   - Mỗi lần đổi ghi Lịch sử của sổ: người làm, cột riêng trước → sau.
   - Lệnh mang version sổ như các lệnh sổ khác.
   - Mọi người dùng web được thêm, dời, bỏ cột riêng, như COT-PHU-PHI-02 (4).
6. **Loại rời bộ chung thì không còn cột ở sổ nào.** Ẩn cột chung, hay ngừng dùng loại, thì bỏ luôn cột riêng của loại đó ở mọi sổ. Tiền của loại đó cộng vào cột Khác. Trang Quản trị › Loại phụ phí ghi "cột riêng ở N sổ" cho loại không có cột chung, và câu hỏi Ngừng dùng nói trước cột riêng cũng bỏ.

Như COT-PHU-PHI-02, đây chỉ là đổi cách hiện: không đổi dòng phụ phí, tiền, số dư, phân bổ, khóa tháng hay quyền ghi tiền. Tháng khóa vẫn ẩn cột trống như [SO-GON-07](so-gon-07.md). Debit note và xuất sổ lấy cột của sổ, gồm cả cột riêng.

## Ngày / nguồn

4/12/2026, chat. Người dùng nêu (1) và chọn (2), (4). Cách hiện (gạch chân đứt, chữ menu, nhóm dời) và các điểm (3), (5), (6) là ĐỀ XUẤT của Claude.

## Hiệu lực và giới hạn

ĐÃ CHỐT (1), (2), (4) theo lời người dùng; (3), (5), (6) và cách làm là ĐỀ XUẤT. [Spec](../../specs/v7-cot-phu-phi-chung.md#cột-riêng-của-sổ-cot-phu-phi-03).

ĐÃ TRIỂN KHAI trên `hao` 4/12/2026 ([nhật ký](../deploys/2026-12-04-cot-rieng-cua-so.md)): migration và release `3aaee188`. 3/254 sổ có lại 4 cột riêng, migration không xóa dòng nào. ĐÃ KIỂM CHỨNG phía máy chủ: dấu vân tiền trùng, checker đạt, lưới an toàn sạch. CÒN MỞ: người dùng tự đi hết luồng trên web.

Từ 16/12/2026 loại hệ thống Cước tàu cũng làm cột riêng của sổ được ([COT-CUOC-TAU-01](cot-cuoc-tau-01.md)).

Sửa đổi 19/12/2026 bởi [MENU-COT-01](menu-cot-01.md): mục ở (2) thành "Bỏ cột…" và hỏi trước khi bỏ; menu chia nhóm "Chỉ sổ này" và Dùng cho mọi sổ.

Sửa đổi 25/12/2026 bởi [COT-PHI-CANH-KHAC-01](cot-phi-canh-khac-01.md): nút + Cột phí ở (1) là dấu + cạnh chữ Khác trên hàng tên cột.

Thay (1) "bộ cột riêng của từng sổ thôi dùng" và (2) "+ Cột phí thêm vào cuối bộ cột" của COT-PHU-PHI-02. Phần còn lại của COT-PHU-PHI-02 giữ nguyên.

Lưu trữ:
- Cột riêng nằm ở bảng `book_fee_column`. Đó là các dòng của loại đang dùng, không phải loại hệ thống, không ở bộ chung (`default_position` NULL).
- Dòng của loại đang ở bộ chung bị bỏ qua khi đọc. Sổ mới vẫn được ghi bảy loại mặc định vào bảng như trước.
- Lệnh `set_book_fee_columns` có lại (lệnh sổ, ghi event `set_book_fee_columns`). Lệnh thay mọi dòng `book_fee_column` của sổ bằng đúng các cột riêng.
- `set_fee_columns` và ngừng dùng xóa dòng `book_fee_column` của loại rời bộ chung.
