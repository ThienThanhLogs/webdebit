# Job giấy bảo hiểm Zalo lên hao (8/12/2026)

ĐÃ TRIỂN KHAI trên `hao`: nhánh `fix/bao-hiem-zalo-hao` (PR #900), commit `34b1e239` (bước nhập, bước ghi phí,
native host, extension 1.2.0) rồi `706e843a` (extension 1.2.1). Người dùng giao sửa trong chat ngày 8/12/2026, sau
review cùng ngày ([`BAO-HIEM-ZALO-01`](../decisions/bao-hiem-zalo-01.md) Q4). Job không nằm trong gói release: file
chép tay vào `~/webdebit-insurance/` và vào container `webdebit-zalo-web`
([spec](../../specs/v7-bao-hiem-zalo.md#q4-hao-tự-ghi-phí-bảo-hiểm-chốt-8122026)). Không đổi DB, quyền, crontab hay
luật ghi; không chạy `--apply` bằng tay.

## Các bước

1. 08:35 UTC, giữ `job.lock` trong lúc thay file: backup `~/webdebit-insurance/backup-20261208T083515Z/`
   (21 file: bốn tool, extension ở host và trong container, native host, `certificates.sqlite3` chép bằng
   sqlite backup API, crontab, `SHA256SUMS`). Cài bốn tool, native host và extension 1.2.0; tên group chuyển từ
   `group.js` cũ sang `group-config.js` (chỉ có trên `hao`). Checksum host và container khớp. Khởi động lại container.
2. Kiểm sau bước 1: `status.json` có khóa `autoDownloads` nhưng giá trị rỗng, tức worker cũ vẫn chạy. Hồ sơ Chromium
   chỉ giữ một worker của extension, trùng từng byte với 1.1.0; luật tải của extension trống. Dựng lại ở máy với
   Chromium 156: chép file mới rồi khởi động lại không đổi worker, đổi tên mà giữ version thì không worker nào chạy,
   phải đổi cả hai. Bản 1.2.1 đặt tên worker theo version.
3. 09:01 UTC: backup `~/webdebit-insurance/backup-20261208T090120Z-extension/` (14 file), cài manifest,
   `download-worker-1.2.1.js`, `group.js`; gỡ bốn file worker mà manifest không còn trỏ tới (`worker.js`,
   `inbox-worker.js`, `collect-worker.js` từ các lần thử buổi sáng và `download-worker.js`). Checksum và danh sách
   file ở host và trong container khớp. Khởi động lại container lúc 09:01:33 UTC.

## Kiểm sau triển khai

- Bước nhập (cron 5 phút) chạy code mới: lượt 08:55 UTC đọc 2 PDF trong hộp, 2 đã biết, 0 lỗi, 0 chờ;
  `import-state.json` chưa sinh vì chưa có PDF lạ hay lỗi.
- Bước ghi phí (cron 15 phút, `--apply`) chạy code mới: lượt 08:45 UTC đọc 54 dòng giấy, 255 sổ; 0 ghi, 0 gọi lại,
  0 giữ, 0 lỗi. Task Windows lượt 08:46 UTC trả 0.
- Extension 1.2.1: 09:01:50 UTC `status.json` báo `autoDownloads` = `allow` (worker cũ không gửi khóa này); hồ sơ
  Chromium lưu đúng một luật tải nhiều file của extension, cho `https://chat.zalo.me`; bản worker lưu trong hồ sơ là
  bản mới. 09:02:15 UTC group mở: 15 PDF, 15 nút tải.
- Storage của extension lúc triển khai: 2 PDF đã tải xong, 21 PDF chờ thử lại sau khi lần tải bị chặn (đúng triệu chứng
  F1); 14 mục tới hạn thử lại trong 30 phút sau khi khởi động lại.
- Tải liền nhiều file trong một lần nạp trang: ĐÃ KIỂM CHỨNG. Từ 09:16 đến 09:20 UTC, vẫn trong lần nạp trang sau
  khi khởi động lại, 8 PDF tải xong, không lần nào bị ngắt (hộp PDF 2 → 10, mục đã tải 2 → 10). Lượt nhập 09:20 UTC
  đọc đủ 10 PDF: 10 đã biết (task Windows đã đẩy trước), 0 lỗi, 0 chờ.
- Mục `service_worker_registration_info` trong `Preferences` vẫn ghi 1.0.0 sau khi worker mới đã chạy: Chromium 156
  không cập nhật mục này, đừng dùng nó để đoán worker nào đang chạy; xem `status.json` và bản worker trong
  `Service Worker/ScriptCache`.

## Hoàn tác

- Tool: chép bốn file `.py` từ `backup-20261208T083515Z/` về `~/webdebit-insurance/tools/` (giữ `job.lock`);
  native host chép lại vào container bằng `docker exec -i ... sh -c 'cat > /usr/local/bin/webdebit-insurance-native'`.
- Extension: chép bản cần quay về vào thư mục extension ở host và trong container rồi khởi động lại container.
  Chromium chỉ nạp worker khác khi cả tên file worker lẫn version đổi, nên bản quay về phải mang version mới
  (ví dụ code 1.1.0 đặt tên `download-worker-1.2.2.js`, version 1.2.2).
- `certificates.sqlite3` chỉ phục hồi khi hỏng: bản trong backup chụp lúc 08:35 UTC.

## CÒN MỞ

Chưa tắt task Windows `WebDebitInsuranceSync`: bản `hao` chỉ lấy booking in trên giấy, trong khi 26/26 dòng giấy hiện
có booking chỉ nhờ tin nhắn; chưa có cảnh báo khi bộ tải, bước nhập hay bước ghi đứng; extension, native host và
cấu hình vẫn nằm trong lớp ghi của container.
