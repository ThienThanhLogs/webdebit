# SO-DOI-TUC-THI-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 3/12/2026: **sổ đổi ở đâu thì trang đang mở sổ đó tải lại ngay**, không đợi nhịp tự đọc 60 giây, và máy
dán chuyến chạy ngay sau lượt đọc Sheet do máy canh Sheet hoặc nút "Làm mới" gây ra.

Cách làm do Claude đặt (ĐỀ XUẤT, trong phạm vi câu đã chốt):

1. **Báo qua kênh đang có.** Luồng SSE của [`PRESENCE-01`](presence-01.md) (`/api/v7/presence/stream`) đẩy thêm sự kiện
   `books` với `{"customers": [mã sổ]}`. `null` nghĩa là không rõ sổ nào: trang nào cũng đọc lại, sổ không đổi đọc lại trúng
   bộ nhớ đọc theo sổ nên không tốn.
2. **Ai báo.** Mọi lệnh ghi thành công của API, theo mã sổ trong thân lệnh (`customer_id`, `source_customer_id`,
   `target_customer_id`; lệnh không mang mã sổ thì báo `null`). Máy trong API (dán chuyến, chuyến bộ, ô chữ, giá, PS, tách phụ phí,
   khóa lại tháng) báo sổ nó vừa làm. Ghi từ ngoài API (loader, psql tay) không báo: nhịp 60 giây vẫn giữ làm lưới đỡ.
3. **Trang.** Sổ khách đang mở sổ trong danh sách thì đọc lại sau 0,3 giây (gộp tín hiệu sát nhau). Đang nhập, đang mở chi tiết
   hay đang lưu thì nhớ lại, 2 giây xét một lần, rảnh mới đọc: không vẽ đè ô đang gõ. Thân sổ không đổi thì không vẽ lại.
   Trang khác chưa nghe sự kiện này.
4. **Dán ngay sau lượt đọc theo tín hiệu.** Nhịp nền của hộp việc từ 60 giây xuống 5 giây (chỉ stat vài file). Bản chụp mới
   đến từ lượt đọc có tín hiệu xin sau lượt nền trước, và lượt đọc đó đã xong (trạng thái nút Làm mới về `idle`), thì chỉ chờ
   bản chụp đứng yên 15 giây thay vì 90 giây. Lượt 15 phút vẫn chờ 90 giây. Runner ghi muộn hơn 15 giây thì thêm một lượt nền.

Trễ ước theo mã (chưa đo trên `hao`):

| Đường | Trước | Sau |
| --- | --- | --- |
| Web sang web (người ghi, người khác đang mở cùng sổ) | tới 60 giây | khoảng 1–2 giây |
| Sheet sang web (máy canh Sheet) | khoảng 3–6 phút: 60 giây đứng yên, 0–30 giây hỏi, ~22 giây đọc, 90 giây chờ, 0–60 giây nhịp, lượt nền, 0–60 giây trang | khoảng 1,5–2,5 phút |

## Ngày / nguồn

3/12/2026, chat. Người dùng dán ba ý tăng thời gian thực và hỏi có ổn không. Claude đối chiếu với mã, thấy bảng bỏ sót 90 giây
chờ trong hộp việc, đề xuất làm ý 2 (bản sửa) và ý 1, ý 3 (rút 60 xuống 30 giây) chờ số đo, rồi hỏi "Bạn cho phép làm ý 1 ngoài
đóng băng không, hay chỉ làm ý 2 trước?". Người dùng trả lời "ok bỏ đóng băng và làm ý 1 và 2".

## Hiệu lực và giới hạn

ĐÃ CHỐT 3/12/2026. Không đổi DB, quyền ghi hay quy tắc tiền. Mã triển khai tự động khi merge qua `Deploy hao`.

Giới hạn:

- Luồng SSE tự đóng mỗi 10 phút rồi nối lại; tín hiệu trong vài giây nối lại bị lỡ, nhịp 60 giây đỡ.
- Trình duyệt không mở được SSE (quá `MAX_STREAMS`) thì trang hỏi presence định kỳ, không nhận tín hiệu sổ.

CÒN MỞ:

- Đo trễ thật trên `hao` cho cả hai đường.
- Rút 60 giây đứng yên của máy canh Sheet xuống 30 giây: chờ số đo của [`CANH-SHEET-01`](canh-sheet-01.md).
- Tổng quan, Công nợ theo tháng, Đòi nợ có nghe sự kiện `books` không.
