# Container Zalo web đọc extension và native host từ thư mục gắn (9/12/2026)

ĐÃ TRIỂN KHAI trên `hao` lúc 21:10–21:19 UTC ngày 8/12/2026 (4 giờ 10–4 giờ 19 sáng 9/12 giờ VN). Người dùng giao trong
chat ngày 9/12/2026 ("Làm luôn", trả lời đề xuất đưa extension, native host và cấu hình ra khỏi lớp ghi của container
sau F2, [`BAO-HIEM-ZALO-01`](../decisions/bao-hiem-zalo-01.md)). Không đổi code, DB, quyền, crontab, ảnh container
hay luật ghi; không chạy `--apply` bằng tay. Cách dựng container ghi ở đoạn Container của
[spec](../../specs/v7-bao-hiem-zalo.md#q4-hao-tự-ghi-phí-bảo-hiểm-chốt-8122026).

## Trước khi thay (chỉ đọc)

- `webdebit-zalo-web` dựng bằng `docker run` (không compose), ảnh `lscr.io/linuxserver/chromium:latest`
  (Chromium 156), một thư mục gắn `~/webdebit-zalo-browser` → `/config` (hồ sơ Chromium, có phiên Zalo). Biến đặt lúc
  chạy: `PUID`, `PGID`, `TZ`, `CHROME_CLI`; cổng 3000 chỉ mở ở 127.0.0.1; `--shm-size 1g`; `unless-stopped`. Trên
  `hao` không có watchtower hay việc nào tự dựng lại container.
- `docker diff`: lớp ghi giữ thư mục extension (6 file), `/usr/local/bin/webdebit-insurance-native` và
  `/etc/chromium/native-messaging-hosts/vn.webdebit.insurance.json`; phần còn lại do ảnh tự sinh khi khởi động.
- Ảnh nạp mọi thư mục trong `/usr/share/chromium/extensions/` (`/etc/chromium.d/extensions`); trình khởi động của
  ảnh xóa khóa `Singleton*` của hồ sơ khi chưa có Chromium nào chạy, nên container mới (tên máy khác) mở được hồ sơ cũ.
- Thư mục extension ở host và trong container mang quyền 707 (người dùng khác trên máy cũng ghi được).

## Thử cô lập

Từ 20:54 đến trước 21:10 UTC, ba lần chạy container tạm `webdebit-zalo-web-test` (nhãn `webdebit.test=persist`) từ
cùng ảnh, hồ sơ trống trong thư mục tạm, không mở cổng, ba thư mục gắn chỉ đọc như bản thật; mỗi lần xong thì xóa
container và hồ sơ tạm. Container thật không bị đụng.

1. Hồ sơ trống chưa đăng nhập, Zalo chuyển sang trang đăng nhập nên content script không chạy. Thấy được: cờ
   `--load-extension` đúng đường, `Preferences` có extension, hai thư mục gắn không ghi được.
2. `chat.zalo.me` trỏ về một trang HTTPS giả chạy trong container tạm (`--add-host`, chứng chỉ tự ký,
   `--ignore-certificate-errors`), đọc qua cổng gỡ lỗi chỉ mở trong container: content script chạy với cấu hình nhóm,
   worker 1.3.1 chạy từ thư mục gắn (`autoDownloads` = `allow`), Chromium tìm thấy file khai và chạy launcher; tool trả
   `ok: false` vì hồ sơ trống chưa có `Downloads/`.
3. Tạo sẵn `Downloads/` như hồ sơ thật: content script → worker → native host trả `ok: true`, `status.json` được ghi
   trong hồ sơ tạm. Lớp ghi của container tạm không có gì dưới ba điểm gắn.

## Các bước

1. 20:54:16 UTC, lúc thử lần đầu: tạo `~/webdebit-insurance/native-messaging-hosts/` (755) gồm file khai
   `vn.webdebit.insurance.json` (giữ `name`, `description`, `type`, `allowed_origins` của file khai cũ, đổi `path` sang
   launcher) và launcher `webdebit-insurance-native` (755); đổi quyền thư mục extension ở host từ 707 sang 755.
   Container thật chưa dùng các file này.
2. 21:10:47 UTC: script kiểm container cũ đúng cấu hình đã đọc (biến chạy, cổng, thư mục gắn, restart, shm, không
   thêm quyền hay thiết bị) và bản ở host trùng từng byte với bản container đang chạy (6 file extension, native host;
   file khai chỉ khác `path`). Backup `~/webdebit-insurance/backup-20261208T211047Z-gan-thu-muc/` (18 file: `docker
   inspect` của container cũ, extension, native host và file khai trong container, extension và `insurance_native.py`
   ở host, file khai cũ ở gốc `~/webdebit-insurance/` (chuyển vào đây, không xóa), `SHA256SUMS`).
3. 21:10:49 UTC dừng container cũ (`docker stop -t 30`), đổi tên thành
   `webdebit-zalo-web.rollback-gan-thu-muc-20261208T211047Z`, đặt `--restart=no`. 21:11:08 UTC chạy container mới bằng
   lệnh ở spec: cùng image id (tag `latest` trên `hao` vẫn trỏ id cũ, không kéo ảnh), cùng cổng, hồ sơ và biến, thêm
   ba thư mục gắn chỉ đọc.
4. Sự cố: từ 21:11:21 đến 21:12:56 UTC worker tải về 7 file `insurance-native-error*.json`, cùng lỗi
   `Specified native messaging host not found`; `status.json` đứng ở 20:59:24 UTC. Nguyên nhân: hồ sơ còn file khai cấp
   người dùng `.config/chromium/NativeMessagingHosts/vn.webdebit.insurance.json` từ lần thử sáng 8/12, trỏ tới
   `/usr/local/bin/webdebit-insurance-native`. Chromium đọc file khai này trước file khai hệ thống; container cũ còn
   đường đó nên vẫn chạy, container mới thì không. Container tạm không gặp vì hồ sơ trống.
5. 21:18 UTC: chuyển file khai cấp người dùng vào backup (thư mục `NativeMessagingHosts/` còn trống nên gỡ), khởi động
   lại container lúc 21:18:24 UTC. Sau khi kiểm, chuyển 7 file lỗi vào `native-errors-after-recreate/` trong backup để
   `Downloads/` không còn dấu lỗi cũ. Backup còn 26 file, `SHA256SUMS` cập nhật.

## Kiểm sau triển khai

ĐÃ KIỂM CHỨNG trên `hao`, chỉ đọc, chỉ số đếm:

- Sau lần khởi động lại 21:18:24 UTC, `status.json` theo từng chặng: +20 giây 17 dòng hội thoại, ô tìm đã giữ tên
  nhóm; +25 giây còn 1 dòng mang đúng id; +30 giây nhóm bảo hiểm đã mở; +40 giây `heading` true, 15 PDF, 15 nút tải,
  `autoDownloads` = `allow`. Không có file lỗi native host mới. Phiên Zalo giữ nguyên, không phải đăng nhập lại.
- 21:19:57 UTC ghé nhóm booking: mở được, không có tin mới, không `gap`, không lỗi; sau đó nhóm bảo hiểm mở lại
  (`heading` true). `bookings.json` giữ 56 container, 58 booking (lượt ghi trước lúc 19:59 UTC).
- Container mới: cờ `--load-extension` đúng đường, `/usr/local/bin/webdebit-insurance-native` không còn, `docker diff`
  không có gì dưới ba điểm gắn, cổng như cũ, `unless-stopped`. Container cũ: `exited`, `restart=no`.
- Bước nhập 21:20 UTC: 15 PDF, 15 đã biết, 0 lỗi. Bước ghi 21:15 UTC: 54 dòng giấy, 255 sổ; 0 ghi, 0 giữ, 0 lỗi.
- `hao` không tải giấy, không đọc booking từ 21:10:49 đến khoảng 21:19 UTC; task Windows vẫn chạy, hộp PDF không có
  giấy mới trong lúc đó.

## Hoàn tác

- Về container cũ: `docker stop webdebit-zalo-web`, đổi tên nó (ví dụ `webdebit-zalo-web.failed-gan-thu-muc`), rồi
  `docker rename webdebit-zalo-web.rollback-gan-thu-muc-20261208T211047Z webdebit-zalo-web`,
  `docker update --restart=unless-stopped webdebit-zalo-web`, `docker start webdebit-zalo-web`. Container cũ có sẵn
  file khai hệ thống và native host trong lớp ghi của nó, không cần trả file khai cấp người dùng về hồ sơ. Không chạy
  hai container cùng `/config`.
- `native-messaging-hosts/` và quyền 755 của thư mục extension không ảnh hưởng container cũ, để nguyên.
- Hoàn tác extension hay tool theo các nhật ký trước: từ nay chép bản cũ vào `~/webdebit-insurance/insurance-browser/`
  hoặc `~/webdebit-insurance/tools/`, không chép vào container; lệnh `docker exec ... cat >
  /usr/local/bin/webdebit-insurance-native` trong hai nhật ký ngày 8/12 không còn dùng.

## CÒN MỞ

- Container cũ `webdebit-zalo-web.rollback-gan-thu-muc-20261208T211047Z` để dừng; xóa khi container mới chạy ổn vài
  ngày.
- Chưa tắt task Windows `WebDebitInsuranceSync`: còn chờ (a) (b) (c) ở
  [mục F2 của spec](../../specs/v7-bao-hiem-zalo.md#f2-hao-đọc-booking-từ-nhóm-zalo-giao-8122026) và cảnh báo F3.
