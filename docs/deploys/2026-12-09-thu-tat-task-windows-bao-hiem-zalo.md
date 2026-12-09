# Thử tắt task Windows `WebDebitInsuranceSync` (9/12/2026)

ĐÃ THỬ rồi HOÀN TÁC trên PC `anhhao`. Task `Disable` lúc 12:54:42 UTC (19:54 giờ VN), `Enable` lại lúc 13:07:21 UTC
(20:07), và vẫn chạy 15 phút một lần ([`BAO-HIEM-ZALO-01`](../decisions/bao-hiem-zalo-01.md)).

Người dùng giao trong chat lúc 19:19 giờ VN cùng ngày ("ok xử lý luôn 2 cái", qua phiên theo dõi việc tồn): kiểm (a) (b) (c)
ở mục F2 của [spec](../../specs/v7-bao-hiem-zalo.md#f2-hao-đọc-booking-từ-nhóm-zalo-giao-8122026) bằng số đếm, chỉ đọc;
đủ cả ba thì Disable (không xóa), thiếu thì để task bật. Ba điều kiện đạt. Nhưng sau khi tắt mới lộ ra một máy thứ ba đang
ghi snapshot là `msi` (xem mục Phát hiện), nên task được bật lại. Không đổi gì trên `hao` (code, DB, crontab, container) hay
trên `msi`, không chạy `--apply` bằng tay.

## Kiểm (chỉ đọc, 12:20–12:45 UTC)

Bộ đọc booking chạy từ 16:12:26 UTC ngày 8/12/2026 ([nhật ký F2](2026-12-08-bao-hiem-zalo-f2.md)).

- **(a) đạt.** Tách `messages.jsonl` của máy có Zalo bằng `insurance_native.booking_pair`. Từ lúc bộ đọc chạy, nhóm
  booking có 7 tin booking một container, cả 7 có cặp trong `bookings.json` trên `hao`. Một tin ở hội thoại khác chưa có
  cặp trên `hao`: ngoài phạm vi (a), xem mục CÒN MỞ.
- **(b) đạt.** Có 3 giấy mới (tải lúc 08:57 UTC ngày 9/12). Lần so đầu, lúc 12:21 UTC, so bước nhập của `hao` với dòng
  trong snapshot. Phát hiện ở dưới cho thấy lúc đó dòng của 3 giấy này có thể do chính bước nhập của `hao` ghi lại, nên lần
  so ấy không đủ làm bằng chứng. Khoảng 13:25 UTC so lại trực tiếp hai bản tách:
  - phía `hao`: hàm `extract` với chỉ mục chat của `hao`, không ghi, không giữ `job.lock`;
  - phía Windows: chạy cô lập `insurance_link.py --no-ocr` ra thư mục tạm, dựng dòng bằng `build_rows` như task, không
    đẩy, rồi xóa thư mục tạm.

  Kết quả: 3/3 cùng tập cặp container–booking, so bằng băm của tập cặp (2 giấy một cặp, 1 giấy không có booking ở cả hai
  bên). `import-state.json` ghi relinked 0, failed 0, other 0.
- **(c) đạt.** `status.json` lúc 12:20 UTC: lần ghé gần nhất lúc 12:20:12, `gap` false, không lỗi, nhóm đang mở. Máy canh
  không báo lần nào về bộ tải hay bộ đọc booking.
- Nguồn booking của giấy cũ: snapshot đã gộp có 55 dòng giấy. Cả 34/34 cặp container–booking của các dòng đó đều có ở
  nhóm booking, không cặp nào chỉ có ở hội thoại khác hay chỉ in trên giấy. Task Windows đọc mọi hội thoại (428 tin
  booking ở nhóm booking, 60 tin ở bảy hội thoại khác), nhưng tới nay mọi giấy chỉ cần nhóm booking.

## Các bước

1. Trước khi tắt, task ở trạng thái `Ready`: lượt cuối 12:46:04 UTC, lượt kế 13:01 UTC. Xuất task bằng
   `Export-ScheduledTask` ra `D:/zalo-agent/backup/WebDebitInsuranceSync-before-disable-20261209.xml` (1941 byte, SHA-256
   bắt đầu bằng `A12A96BF1B3F1CA5`), ngoài repo.
2. 12:54:42 UTC: `Disable-ScheduledTask -TaskName WebDebitInsuranceSync`. Task chuyển sang `Disabled`, không còn tiến
   trình `insurance_sync_job.py` nào chạy.
3. 13:07:21 UTC: `Enable-ScheduledTask -TaskName WebDebitInsuranceSync` sau phát hiện dưới đây. Task về `Ready`, lượt
   kế 13:16 UTC.

## Phát hiện: `msi` đè snapshot bằng bản cũ

- **12:56:04 UTC.** `/srv/v7/insurance/insurance-web.json` thành bản có `created_at` 25/11/2026 14:44 giờ VN: 37 dòng trên
  31 PDF, 19 dòng có booking. Thư mục PDF còn 31 file. Cả 18/18 giấy trong hộp tải của `hao`, gồm 3 giấy ngày 9/12, không
  còn trong snapshot.
- **Người ghi** là bộ xử lý `insurance` của `zalo_agent` trên `msi`. Task `ZaloAgent` chạy với `--insurance-target`: đây
  là đường đẩy có từ 20/11/2026, chưa tắt khi chuyển sang Q4. Ba bằng chứng:
  - `created_at` theo giờ +07:00 chỉ đường này ghi; task Windows và bước nhập của `hao` ghi giờ UTC. Đường này giữ nguyên
    từng byte khi bộ dòng không đổi, nên bộ dòng của `msi` đứng yên từ 25/11/2026.
  - Từ 10:00 tới 13:00 UTC, `msi` đăng nhập `hao` theo chùm vào phút :11, :26, :41, :56. Đó là ngay sau mỗi lượt
    `ZaloInsuranceSync` trên `msi` (:10, :25, :40, :55, kết quả 0). File `insurance-snapshot.json` của nó được ghi lại
    mỗi lượt nhưng vẫn 37 dòng.
  - Theo dõi từ 13:09 tới 13:17 UTC: lúc 13:11:06 snapshot về lại đúng bản đó, thư mục PDF từ 40 file còn 31.
- **Hệ quả lên `job.lock`.** Sau mỗi lần đè, bước nhập đọc lại từng giấy bị mất, mất 20–35 giây một giấy, và giữ
  `job.lock` suốt lúc đó. Lượt nhập 13:05 giữ khóa tới khoảng 13:13 UTC. Lần đè lúc 13:11 xóa 9 giấy nó vừa thêm. Lượt nhập
  13:15 giữ khóa tới 13:20 UTC để thêm lại 13 giấy. Trong lúc đó:
  - Bước ghi lượt 13:15 chờ khóa 60 giây rồi bỏ, log rỗng.
  - Task Windows lượt 13:16 cũng bỏ: lệnh `flock -w 60 … insurance_receive.py` trả mã 1. File trạng thái của task Windows
    thành công lần cuối lúc 12:01:39 UTC.
  - Bước ghi lượt 13:00 lấy được khóa nhưng chỉ thấy 37 dòng của bản `msi`.

  Ba cảnh báo "bước ghi … không có kết quả mới" ngày 9/12 khớp với cơ chế này. Chưa kiểm lại bằng cách tắt đường của `msi`.
- **Vì sao bật lại task Windows.** `msi` đè lúc :11, :26, :41, :56. Bước ghi theo cron chạy lúc :00, :15, :30, :45, cùng
  phút với một lượt nhập. Nên bước ghi theo cron gần như luôn chỉ thấy bản cũ của `msi`, hoặc không lấy được khóa. Phí của
  giấy mới chủ yếu được ghi khi task Windows lấy được khóa, ghép lại 28 giấy của nó rồi gọi bước ghi ngay. Tắt Windows thì
  mất luôn đường đó.

## Hoàn tác

Đã hoàn tác ở bước 3. Nếu task bị xóa, đăng ký lại từ file XML ở bước 1:
`Register-ScheduledTask -TaskName WebDebitInsuranceSync -Xml (Get-Content <file XML> -Raw)`.

## CÒN MỞ

- **Tắt đường đẩy `insurance` của `msi`** (chờ người dùng đồng ý, như lần tắt `ZaloInsurancePush`):
  1. Bỏ `--insurance-target` khỏi task `ZaloAgent` trên `msi` rồi khởi động lại agent. Không có đích thì không có bộ xử lý
     `insurance`; gói chat, ảnh tiền và WeChat chạy như cũ.
  2. `Disable-ScheduledTask ZaloInsuranceSync` trên `msi`.

  Sau đó xem bước nhập còn đọc lại giấy không, bước ghi và task Windows còn trượt lượt không, rồi mới thử tắt task Windows
  lần nữa (kiểm lại nhanh (a) (b) (c)).
- Một tin booking ở hội thoại khác, gửi sau lúc bộ đọc chạy, chưa có cặp trên `hao`. Nếu giấy của container đó tới mà
  booking không in trên giấy, thì khi Windows đã tắt, `hao` không có booking nên không tự ghi phí, và chưa có gì báo ca này.
- Check healthchecks.io riêng cho job bảo hiểm ([`CANH-BAO-01`](../decisions/canh-bao-01.md), bổ sung 9/12/2026) chờ người
  dùng tạo. Tới lúc đó, ban ngày lỗi mới của job không ra email vì nhóm Zalo đang đỏ.
