# Đọc nhóm booking lên hao (F2, 8/12/2026)

ĐÃ TRIỂN KHAI trên `hao`: nhánh `feat/bao-hiem-doc-nhom-booking` (PR #914), commit `a7a0b5dc` (extension 1.3.0,
native host, bước nhập), rồi `8da5f569` và `72e57755` (extension 1.3.1 và native host, sửa sự cố ở bước 4 và 6).
Người dùng giao trong chat ngày 8/12/2026 ("Đọc thêm nhóm booking", [`BAO-HIEM-ZALO-01`](../decisions/bao-hiem-zalo-01.md)
F2). Job không nằm trong gói release: file chép tay vào
`~/webdebit-insurance/` và vào container `webdebit-zalo-web`
([spec](../../specs/v7-bao-hiem-zalo.md#f2-hao-đọc-booking-từ-nhóm-zalo-giao-8122026)). Không đổi DB, quyền, crontab
hay luật ghi; không chạy `--apply` bằng tay.

## Các bước

1. Thăm dò DOM (12:52–13:01 UTC): ba lần thay `group.js` trong container bằng bản thăm dò tạm, mỗi lần backup
   trước (`backup-20261208T125229Z-probe`, `…125636Z-probe`, `…130113Z-probe`, mỗi cái 8 file). Bản thăm dò chỉ ghi
   số đếm, cấu trúc DOM và id dòng nhóm ra file riêng ngoài repo, không chữ tin; lần thứ ba mở nhóm booking một lần rồi về nhóm bảo hiểm. Thêm tên nhóm
   booking vào `group-config.js` (host và container). Sau đó chép lại `group.js` của repo; trang đang chạy vẫn giữ
   bản thăm dò trong bộ nhớ tới lần khởi động lại ở bước 3.
2. 15:35:51 UTC, giữ `job.lock` trong lúc thay file: backup `~/webdebit-insurance/backup-20261208T153551Z-f2/`
   (12 file: hai tool, extension ở host và trong container, native host, crontab, `SHA256SUMS`). Cài hai tool,
   native host, extension 1.3.0 (`manifest.json`, `download-worker-1.3.0.js`, `conversation.js`,
   `booking-reader.js`, `group.js`); gỡ `download-worker-1.2.1.js`. Gắn id dòng nhóm booking vào `group-config.js`
   (bốn khóa: id và tên của hai nhóm, chỉ có trên `hao`). Đặt `bookings-seed.json` (quyền 600): 359 container,
   371 booking, dựng ở máy có Zalo bằng `insurance_link.build_chat_index` trên mọi hội thoại. Checksum và danh sách
   file ở host và trong container khớp (`verify bad=0`).
3. Khởi động lại container lúc 15:36:08 UTC.
4. Sự cố: sau lần khởi động lại này extension không mở lại được nhóm bảo hiểm. `status.json` chỉ ghi một lần lúc
   15:36:29 (`heading` false) rồi đứng; storage của extension không đổi từ 13:02, tức không tải PDF nào và chưa ghé
   nhóm booking. Task Windows vẫn chạy nên giấy vẫn vào bằng đường đó. Đọc chỉ đọc trên `hao`: bốn khóa của
   `group-config.js` (host, container) khớp bản backup trước F2; trang Zalo Web vẫn sống (IndexedDB, Local Storage
   ghi đều). Bản 1.3.0 không báo trang đang ở đâu, nên nguyên nhân chỉ đoán được từ code và số đếm lần thăm dò thứ
   ba (nhóm bảo hiểm không nằm trong danh sách trái, phải mở qua ô tìm): tên gõ vào ô lúc Zalo Web chưa tải xong thì
   không ra dòng nào, tên còn nằm trong ô, ô không tìm lại chữ không đổi, còn code chỉ gõ khi ô chưa giữ tên đó, nên
   chờ mãi. Giả thuyết này chưa thấy xảy ra trên `hao`; chỗ kẹt đo được là ở bước 6.
5. 16:06:19 UTC, giữ `job.lock`: backup `backup-20261208T160619Z-f2-retype/` (15 file: hai tool, extension ở host và
   trong container, native host, `SHA256SUMS`). Cài extension 1.3.1 và native host của commit `8da5f569`: ô đã giữ
   đúng tên quá 10 giây mà chưa ra dòng thì xóa ô rồi gõ lại; `status.json` có thêm khóa `open` (chỉ số đếm: số dòng,
   số dòng chọn, số dòng chọn là của nhóm, có dòng của nhóm không, ô tìm có giữ tên không). Bước nhập không đổi (đối
   chiếu với commit trước khi cài). Gỡ `download-worker-1.3.0.js`. `group-config.js` giữ nguyên. `verify bad=0`.
6. Khởi động lại container lúc 16:06:48 UTC. 16:07:09 worker 1.3.1 đã chạy (`status.json` có khóa `open`) nhưng vẫn
   chưa mở được nhóm: 16 dòng, 1 dòng đang chọn mà không phải của nhóm, không có dòng mang id nhóm, ô tìm không giữ
   tên nhóm. Tức là code không gõ tên: bước tìm dòng của bản 1.3.0 nhận cả dòng trùng tên hay chữ trùng tên ở chỗ
   khác, còn bước kiểm đã mở chỉ nhận đúng id, nên bấm mãi một chỗ không bao giờ được tính là đã mở. Đây nhiều khả
   năng cũng là chỗ kẹt ở bước 4. Bản 1.2.1 có cả hai chỗ hở (chỉ gõ khi ô trống; không thấy dòng đúng id thì bấm
   dòng trùng tên); lần khởi động lại sáng nay không gặp.
7. 16:12:14 UTC, giữ `job.lock`: backup `backup-20261208T161214Z-f2-retype/` (15 file như bước 5). Cài commit
   `72e57755`: đã gắn id thì bước tìm dòng chỉ nhận đúng id, không thấy thì gõ tên tìm; `open` đếm thêm số dòng mang
   tên nhóm và có ô tìm không. Worker không đổi, giữ version 1.3.1. `verify bad=0`. Khởi động lại container lúc
   16:12:26 UTC.

## Kiểm sau triển khai

ĐÃ KIỂM CHỨNG trên `hao` sau bước 7, chỉ đọc, chỉ số đếm:

- `status.json` theo từng chặng: 16:12:41 có 17 dòng, 1 dòng mang tên nhóm bảo hiểm mà không mang id đã gắn, ô tìm
  đã giữ tên; 16:12:46 còn 1 dòng (kết quả tìm, đúng id); 16:12:51 nhóm đã mở; 16:13:01 `heading` true, 15 file PDF
  và 15 nút tải trên màn, `autoDownloads` = `allow`. Cả 15 đã tải từ trước (hộp PDF vẫn 15 file); snapshot vẫn 54
  dòng giấy, tức bản Windows cũng chưa có giấy mới, nên chưa thấy một lượt tải mới sau lần sửa.
- Lần ghé nhóm booking đầu tiên lúc 16:13:49: mở được, cuộn 30 lần (mức trần lần đầu), 218 tin, 63 tin gửi native
  host, cả 63 đã lưu, không lỗi; rồi về lại nhóm bảo hiểm (`heading` vẫn true).
- `bookings.json`: 51 container, 53 booking, quyền 600. Bước nhập 16:15: 15 PDF đều đã có trong snapshot, chưa ghép
  thêm (`relinked` 0); bước ghi 16:15: không ghi phí mới.
- So với luật tách của task Windows trên `messages.jsonl` của máy có Zalo (bản đồng bộ, tin mới nhất trước lượt ghé
  490 giây): cả 53 cặp của `hao` đều có trên máy; trong 218 tin cuối trước lượt ghé (khoảng 60 giờ) máy tách được 21
  cặp, `hao` thiếu 0; trong 400 tin cuối (khoảng 112 giờ) 44 cặp, thiếu 1 ở mép xa nhất. Phần cũ hơn nằm trong
  `bookings-seed.json`.

## Hoàn tác

- Tắt bộ đọc, giữ extension: đặt `globalThis.bookingGroupName = '';` trong `group-config.js` ở host và trong container
  rồi khởi động lại container. Worker 1.3.1 vẫn tải PDF như 1.2.1.
- Tool: chép `insurance_import_downloads.py`, `insurance_native.py` từ `backup-20261208T153551Z-f2/` (trước F2),
  `backup-20261208T160619Z-f2-retype/` (bản 1.3.0) hoặc `backup-20261208T161214Z-f2-retype/` (bản `8da5f569`) về
  `~/webdebit-insurance/tools/` (giữ `job.lock`); native host chép lại vào container bằng
  `docker exec -i ... sh -c 'cat > /usr/local/bin/webdebit-insurance-native'`.
- Extension về code cũ: phải mang version và tên worker mới (ví dụ code 1.2.1 đặt tên `download-worker-1.3.2.js`,
  version 1.3.2), như nhật ký [lần trước](2026-12-08-bao-hiem-zalo-hao.md#hoàn-tác). Code 1.2.1 và 1.3.0 có cả hai
  chỗ hở ở bước 4 và 6, nên khởi động lại có thể kẹt như bước 4. Chỉ sửa content script (`conversation.js`,
  `group.js`, `booking-reader.js`) thì chép file rồi khởi động lại là đủ, không cần đổi version.
- `bookings-seed.json`, `bookings.json`: xóa là bước nhập thôi dùng; giấy đã ghép giữ nguyên booking.

## CÒN MỞ

Chưa tắt task Windows `WebDebitInsuranceSync`: chờ đủ (a) (b) (c) ở
[mục F2 của spec](../../specs/v7-bao-hiem-zalo.md#f2-hao-đọc-booking-từ-nhóm-zalo-giao-8122026); chưa có cảnh báo khi
bộ tải, bộ đọc, bước nhập hay bước ghi đứng (F3); extension, native host và cấu hình vẫn nằm trong lớp ghi của
container.
