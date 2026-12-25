# DEBIT-NHIEU-THANG-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Hộp Debit note (mẫu v4) xuất được **một file Excel một trang cho nhiều tháng**, để gửi khách giữa tháng mà không phải ghép tay trên Sheet.

1. Cạnh ô Tháng có ô chọn tháng bắt đầu, mặc định **Chỉ tháng này** (hộp và file như cũ). Tháng cũ nhất còn nợ đứng đầu danh sách, có chữ "còn nợ từ đây".
2. File có một tab, từ trên xuống: từng tháng bao nhiêu container, bao nhiêu tiền; bên cạnh là từng lần trả; ô **Còn nợ** to nhất; rồi mọi container, chia theo tháng, thu gọn được từng tháng; cuối cùng là tài khoản nhận tiền.
3. Số lấy nguyên từ sổ: nợ đầu + các tháng − các lần trả phải bằng còn nợ cuối tháng của sổ. Lệch thì không cho tải, nói rõ lệch bao nhiêu.
4. Chứng từ chỉ có tiếng Anh và tiếng Trung như debit một tháng.

Claude chọn (ĐỀ XUẤT):

1. **Không in ghi chú phiếu thu.** Đó là ghi chú nội bộ (người chuyển, bên thứ ba trả thay). File chỉ ghi loại khoản: `Payment received · 收款`, `Compensation · 赔偿`, `Offset · 抵扣`, thêm `USD 美金` khi ghi chú có chữ USD hoặc 美金.
2. Lần trả của sổ gốc không ghi ngày thì ô ngày để trống, chân hộp nhắc có mấy lần. Ô ngày trên Sheet có thể đã đảo ngày và tháng thì cũng để trống.
3. Nợ trước tháng bắt đầu khác 0 thì có dòng `Opening balance · 期初余额` ở đầu bảng tháng. Phát sinh của tháng không nằm trên bảng container thì có dòng `Adjustments · 本期调整`, như [DEBIT-NOTE-05](debit-note-05.md).
4. Khi chọn nhiều tháng: VAT theo sổ của từng tháng, không có Kho, không có VAT tự chọn, không có Kèm số dư (số dư đã ở đầu trang); các ô đó ẩn đi. "Xem bản in" và PDF là đúng nội dung file Excel trên A4 ngang, dài thì sang trang. Máy tính hiện đủ mọi dòng sẽ có trong file; điện thoại hiện từng tháng, từng lần trả và còn nợ, danh sách container thì xem trong file hoặc PDF.
5. Cột phí nào không tháng nào có số thì không in (mẫu một tháng vẫn in đủ bảy cột, [DEBIT-NOTE-04](debit-note-04.md)).
6. Tổng trong file là công thức, sửa một ô thì tổng tự tính lại.
7. Không nhớ lựa chọn nhiều tháng: mở hộp luôn là một tháng.

## Lý do

Người xuất vẫn tự ghép bảng nhiều tháng trên Google Sheet vì web chỉ xuất từng tháng. Khách hỏi giữa tháng thì cần thấy một lần: tháng nào bao nhiêu, đã trả lần nào, còn nợ bao nhiêu.

## Ngày / nguồn

25/12/2026, người dùng, chat. Xem hai bản phác Excel (A một trang, B mỗi tháng một tab), Claude đề xuất A; người dùng trả lời "Mẫu một trang". Cùng ngày xem bản đã code: "ko có bản in xem thử hả", nên có thêm Xem bản in và PDF.

## Hiệu lực và giới hạn

Hướng ĐÃ CHỐT theo lời trên. ĐANG CODE, chờ người dùng xem bản đã xong ở máy rồi mới lên web ([GIAO-DIEN-CHO-DUYET-01](giao-dien-cho-duyet-01.md)).

CÒN MỞ, chờ người xuất trả lời: khách có hai sổ thì có gộp vào một file không; khách Việt có cần file tiếng Việt không. Bản này: mỗi sổ một file, tiếng Anh và tiếng Trung.

- [ ] Kiểm lại 2027-01-15: hỏi người xuất đợt gửi khách giữa tháng 1 có dùng file nhiều tháng không, còn ghép tay trên Sheet cho sổ nào và vì sao; không ai dùng thì đề xuất bỏ.
