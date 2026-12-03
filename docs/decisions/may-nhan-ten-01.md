# MAY-NHAN-TEN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt (3/12/2026, chat, chọn "1+2" trong ba ý Claude nêu) cho tên chủ hàng trên booking chưa ứng sổ nào:

1. **Máy tự nhận tên khi chỉ là cách viết khác của tên một sổ, cùng số.** Ví dụ thêm chữ Hán, mã HTH, dấu cách hay đuôi mặt hàng của tên sổ. Phải đúng một sổ đi biển khớp. Khác số thì máy không nhận, vì nhiều khách có sổ riêng cho từng số booking.
2. **Còn lại thì trang Khách gợi ý, người bấm.** Trang chọn sẵn sổ cùng tên gốc và ghi lý do (cùng tên, cùng số, cùng mặt hàng, cùng nơi đi, cùng shipper).
   - Tên sổ ghi số khác số booking thì trang nhắc: khách có sổ riêng cho mỗi số thì bấm Tạo sổ mới.
   - Máy không đoán được sổ thì trang nói rõ, nút chính là Tạo sổ mới (tên, đường đã điền sẵn).
   - Máy không tự tạo sổ.

Ý không chọn: công tắc "nhận mọi số đuôi của tên này" trên từng sổ.

Cách làm là ĐỀ XUẤT của Claude:

- **Tên gốc:** viết hoa, bỏ dấu (Đ thành D), bỏ mã HTH/TTH, chữ Hán, số và dấu câu. Tên gốc dưới 3 chữ cái thì không so.
  - Hai tên cùng tên gốc khi bằng nhau, hoặc tên ngắn là phần đầu của tên dài, tới hết một từ. Ví dụ "KHACH GIA" và "KHACH GIA 321- VIET DUA" cùng tên gốc, còn "A GI" không là đầu của "A GIANG".
  - "Cùng số": mọi nhóm số của tên booking (bỏ số 0 đầu) đều có trong một tên của sổ. Tên booking không có số thì máy không nhận.
- **Tên của một sổ** gồm: tên sổ, tên khách, tên gán trên web và tên trong bảng `WEB_GHEP_KHACH` trỏ vào sổ. Chỉ xét sổ đang hoạt động, chưa lưu trữ, không ghi đi bộ.
- **Thứ tự chọn sổ của hàng chờ không đổi.** Tên sổ, tên khách, tên gán trên web và `WEB_GHEP_KHACH` được xét trước. Máy chỉ thử nhận tên khi các đường đó không ra sổ nào. Sau khi nhận, luật mặt hàng của P3b giữ nguyên: máy tự dán khi `COMMODITY_OK`, khác mặt hàng thì chuyến chờ Duyệt ở Việc cần làm.
- **Không ghi DB.** Mỗi lượt hàng chờ máy tính lại (`name_variants` của `build_queue`).
  - Không có dòng Lịch sử "máy gán tên", khác đề xuất đầu tiên của Claude. Chuyến máy dán vào sổ vẫn có Lịch sử như mọi chuyến máy dán.
  - Trang Khách hiện tên máy nhận ở dòng sổ đó: thẻ viền gạch ghi "máy nhận", không có nút bỏ.
- **Tên máy đang nhận vào một sổ được coi như tên của sổ đó:**
  - gán tên đó cho sổ khác bị chặn `BOOKING_NAME_ROUTED`, như [`KHACH-WEB-01`](khach-web-01.md) mục 1;
  - dòng PS của các chuyến đó gắn vào cùng sổ ([`MAY-PS-01`](may-ps-01.md));
  - muốn đưa tên đó vào sổ khác thì ghép bằng `WEB_GHEP_KHACH`, vì bảng này đứng trước máy.
- **Gợi ý** (`suggest_book`):
  - chỉ xét sổ đúng đường, cùng tên gốc;
  - chuyến biển: sổ khác mặt hàng thì bỏ; sổ đã có chuyến thì phải trùng nơi đi hoặc shipper;
  - xếp theo số lý do, rồi cùng số, rồi số chuyến; hai sổ ngang nhau thì không gợi ý.
  - Không cùng tên gốc thì không gợi ý, dù trùng nơi đi hay shipper: kho và shipper dùng chung cho nhiều khách.
  - Gợi ý theo tab Sheet (đã có từ `KHACH-WEB-01`) vẫn đứng trước.

## Ngày / nguồn

3/12/2026, chat. Người dùng gửi ảnh Báo cáo tháng 12 có hai chuyến "Web chưa có" vì tên chủ hàng chưa ứng sổ. Người dùng hỏi máy có tự xếp sổ hay tự tạo sổ được không, rồi hỏi có thêm dữ liệu (mặt hàng…) để quyết không.

Claude đo chỉ đọc trên `hao`:

- **130 tên chủ hàng đã có chuyến trên web,** coi mỗi tên như tên mới:
  - xếp theo tên bỏ số đuôi: đúng 28 tên, nhầm 14 tên;
  - phải trùng cả số: đúng 16 tên, nhầm 0.
- **5.604 dòng booking biển, 104 tên xuất hiện từ 2/2026.**
  - Tên gốc là dấu hiệu mạnh nhất: 88% sổ thật có, trung bình 1,5 sổ khác cũng có.
  - Mặt hàng chỉ lọc được, không chỉ ra sổ. Nơi đi và shipper xếp hạng được.
  - Nhà xe, hãng tàu, nơi đến, nhiệt độ gần như không phân biệt được sổ.
  - Gộp tên gốc, mặt hàng, nơi đi, shipper: 31/34 ca sổ thật đứng đầu. Có một ca trùng cả bốn mà là sổ riêng.
  - Cùng tên, khác số: tên sổ có số thì 41/50 ca số mới thuộc sổ khác; tên sổ không số thì 43/66 ca vào chung sổ. Không có quy luật chắc chiều nào.
- **Chạy thử mã trên dữ liệu thật (cùng ngày, chỉ đọc, 96 tên):**
  - máy tự nhận đúng 24, nhầm 0, để người 72;
  - trong 72 tên đó, gợi ý đúng 54, sai 3, không gợi ý 15.

## Hiệu lực và giới hạn

ĐÃ CHỐT lựa chọn "1+2" của người dùng. Phần cách làm là ĐỀ XUẤT. Chi tiết ở [spec trang Khách](../../specs/v7-khach-web.md#máy-nhận-tên-viết-khác-gợi-ý-sổ).

Không đổi DB, quyền, quy tắc tiền, phân bổ hay khóa tháng. Chỉ chuyến biển. Chuyến bộ giữ luật [`CHUYEN-BO-CHU-HANG-01`](chuyen-bo-chu-hang-01.md): booking bộ chỉ có chủ hàng, shipper, cổng, kho, và chưa đo.
