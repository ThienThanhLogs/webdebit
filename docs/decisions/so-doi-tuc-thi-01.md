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
| Web sang web (người ghi, người khác đang mở cùng sổ) | tới 60 giây | khoảng 1–2 giây; đo được tin tới trong vòng 1 giây (mục dưới) |
| Sheet sang web (máy canh Sheet) | khoảng 3–6 phút: 60 giây đứng yên, 0–30 giây hỏi, ~22 giây đọc, 90 giây chờ, 0–60 giây nhịp, lượt nền, 0–60 giây trang | khoảng 1,5–2,5 phút; đo được 2,3–2,7 phút (mục dưới) |

## Số đo trên `hao` 3/12/2026

Claude đo trong buổi sáng và đầu giờ chiều: journal của máy canh Sheet, runner và API, `GET /api/v7/inbox` mỗi giây, một kết nối nghe luồng SSE (tab
riêng, không báo online). Chỉ ghi giờ và số đếm.

- **Máy canh Sheet**, 7:00–11:50: 75 lần báo, đều do file booking (người ta sửa gần như liên tục), khoảng 3 phút một lần.
  Từ giờ sửa cuối Drive ghi tới lúc báo: trung vị 81 giây, 90% dưới 148 giây, một lần 453 giây (7:39, chưa rõ vì sao).
- **Đọc Sheet** (runner chuyến): 89 lượt, trung vị 9 giây, chậm nhất 55 giây.
- **Hộp việc**: lượt nền bắt đầu khoảng 17 giây sau bản chụp cuối (15 giây chờ cộng nhịp 5 giây), đúng thiết kế. Lượt đó đọc lại
  cả 253 sổ bằng 2 luồng mất 34,5–36 giây (ba lượt đo) rồi máy mới xét các sổ có việc, mỗi lượt 4–5 giây. Bảng ước trên bỏ sót
  35 giây này.
- **Hai lượt đo trọn**:

| Bước | Lượt 11:41 | Lượt 11:43 |
| --- | --- | --- |
| Giờ sửa cuối theo Drive | 11:39:58 | 11:42:05 |
| Máy canh báo | 11:41:19 | 11:43:23 |
| Đọc Sheet xong | 11:41:45 | 11:43:31 |
| Lượt nền bắt đầu | 11:41:59 | 11:43:46 |
| Đọc xong 253 sổ | 11:42:35 | 11:44:20 |
| Máy xét xong các sổ có việc | 11:42:40 | 11:44:25 |
| Từ giờ sửa cuối tới lúc máy xét xong | 2 phút 42 giây | 2 phút 20 giây |

Hai lượt này máy không ghi gì (năm tin `books` mỗi lượt là tin thừa, sửa ở dưới); lượt có chuyến mới thì dán ở cùng bước, trang
nhận tin ngay sau đó.

- Từ khi có máy canh Sheet, lượt nền 35 giây chạy khoảng 3 phút một lần trong giờ làm thay vì 15 phút một lần. Thêm luồng thì nhanh
  hơn nhưng làm người đang mở sổ chờ lâu hơn (đo 1/11/2026: 4 luồng làm mở sổ chậm 1,36 giây, 2 luồng 0,84 giây). ĐỀ XUẤT giữ 2 luồng.
- **Sửa cùng ngày:** máy báo sổ đổi cho mọi sổ có việc, kể cả khi không ghi được gì (chuyến sau hôm nay, vướng sổ khác). Đo được
  5 sổ bị báo ở mỗi lượt theo tín hiệu trong khi số việc máy làm hôm nay đứng yên. Từ bản sửa, máy chỉ báo khi phiên bản sổ đổi sau
  các bước máy, hoặc khi đọc lại sổ lỗi nên không biết.
- **Sau bản sửa** (PR #766, chạy trên `hao` từ 12:44): nghe trọn bốn lượt nền (12:46, 12:58, 13:02 và 13:10, lượt đầu sau khi API
  khởi động lại), máy không phát tin `books` nào.
- **Web sang web**: ba lệnh ghi từ web lúc 13:03 và 13:10 (ghi phiếu thu, sửa giá chuyến, sửa phụ phí). Mỗi lệnh có đúng một tin
  `books`, tới máy nghe khoảng 1 giây trước dòng log API của lệnh đó. Dòng log ghi khi lệnh đã trả lời xong; giờ PC và `hao` có
  thể lệch vài trăm mili giây, nên chỉ kết luận tin tới trong vòng 1 giây. Phần trang nhận tin rồi đọc lại sổ (chờ 0,3 giây, rồi
  một lượt đọc sổ) chưa đo trên trình duyệt.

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

- Đo trên trình duyệt thật từ lúc trang nhận tin `books` tới lúc sổ vẽ lại. Phần máy chủ của cả hai đường đã đo (mục trên).
- Rút 60 giây đứng yên của máy canh Sheet xuống 30 giây: chờ số đo của [`CANH-SHEET-01`](canh-sheet-01.md).
- Tổng quan, Công nợ theo tháng, Đòi nợ có nghe sự kiện `books` không.
