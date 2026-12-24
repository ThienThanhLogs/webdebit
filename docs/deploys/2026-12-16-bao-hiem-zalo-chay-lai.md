# Job giấy bảo hiểm Zalo chạy lại (16/12/2026)

Người dùng giao "Sửa luôn" trong chat sau khi Claude báo job ngừng cho mọi sổ ([`BAO-HIEM-ZALO-01`](../decisions/bao-hiem-zalo-01.md)).

## Bước nhập và bước ghi phí — ĐÃ SỬA, ĐÃ KIỂM CHỨNG

**Nguyên nhân.** Đợt gỡ mã theo Sheet (ThienThanhLogs/webdebit#988, 11/12/2026) chuyển `container_key` từ `v7_price_queue` sang
`v7_book_match`. File `insurance_post.py` trong repo đổi theo, bản chép tay ở `~/webdebit-insurance/tools/` thì chưa, còn
`~/webdebit-insurance/web` trỏ thẳng vào release đang chạy. Từ release đó cả hai cron dừng ở dòng nhập. Máy canh có báo suốt.

1. Chờ ThienThanhLogs/webdebit#1046 (`e7febdb5`) lên `hao` trước, để sổ 149 không bị ghi phí lại.
2. 09:52 UTC: sao lưu `~/webdebit-insurance/backup-20261216T095248Z-post-import/` (file cũ, `certificates.sqlite3`, snapshot, log,
   crontab, `SHA256SUMS`).
3. Chạy thử file từ `e7febdb5` ở thư mục riêng, không `--apply`: 57 giấy, 257 sổ, 0 khoản chờ ghi, 0 lỗi.
4. 09:53 UTC: giữ `job.lock`, thay file; SHA-256 `1c3c83679d8c116b…` trùng commit. Ba tool còn lại đã trùng repo từ trước.
5. Lượt theo lịch: ghi phí 10:00 UTC ra 57 giấy, 257 sổ, 0 ghi, 0 lỗi; nhập giấy 10:05 UTC ra 18 PDF, 18 đã biết, 0 lỗi. Máy canh
   (`--dry-run`) hết câu "Giấy bảo hiểm Zalo". Sổ 149: 13 giấy ra `NOT_CHARGED`, 0 câu nhắc, tổng nợ không đổi.

**Quay lại:** chép file từ thư mục sao lưu (giữ `job.lock`); bản cũ không chạy được với release hiện tại.

**Để không lặp lại:** PR đổi tên hay gỡ thứ gì trong `web/` mà `tools/insurance_*.py` đang nhập thì phải chép lại các file đó lên
`~/webdebit-insurance/tools/` ngay sau khi `Deploy hao` xanh.

## Bộ tải giấy — ĐÃ TRIỂN KHAI (hao, 16/12/2026), ĐÃ KIỂM CHỨNG

**Nguyên nhân.** Zalo Web trong container `webdebit-zalo-web` không nhận tin mới từ 11/12/2026 03:00 UTC: kênh bot Zalo đăng nhập cùng nick
lúc 03:04 UTC, và Zalo chỉ giữ một phiên web cho mỗi nick. Trang vẫn mở được nhóm và đọc tin cũ, nên `status.json` trông bình thường:
`booking.messages` là 0 ở mọi lượt trong khi nhóm có gần trăm tin mỗi ngày.

**Cách sửa.** Người dùng chọn "Cho bot tải luôn", rồi "Khởi động lại bot"
([F4](../../specs/v7-bao-hiem-zalo.md#f4-kênh-bot-zalo-tải-giấy-chốt-16122026), ThienThanhLogs/webdebit#1049, merge `82afec67`).

1. 11:04 UTC: sao lưu `~/webdebit-insurance/backup-20261216T110429Z-kenh-giay/` (tool của job, seed, sqlite, snapshot, hộp của extension,
   crontab, unit và mã kênh cũ, `SHA256SUMS`). Tạo `/srv/v7/zalo-giay` (2750), `nhom-giay.json` (0600), chép 18 PDF cũ, gộp 75 cặp của
   extension vào seed (359 thành 381 container).
2. 11:11 UTC: dừng `webdebit-zalo-web` (`--restart=no`), khởi động lại kênh 0.6.0 đang `kicked` từ 07:48 UTC: `online` sau 7 giây, không
   phải quét QR.
3. 11:16 UTC, sau khi `Deploy hao` xanh: chép `insurance_import_downloads.py` (`3c6cf59917f7c360…`), `insurance_watch_copy.sh`
   (`75f0daa6857fb7cc…`), sáu file kênh 0.7.0, thêm hai dòng unit, khởi động lại; `online` 11:17 UTC. `package-lock.json` không đổi nên
   không `npm ci`.

**Kiểm.**

- Lượt đọc lại đầu: 635 tin, không lỗi, không `gap`; lượt 11:32 UTC đúng nhịp 15 phút.
- Nhóm bảo hiểm: tải được 3 giấy mới sau ngày 9/12/2026 (tin cuối 15/12), bước nhập đã đưa vào (57 thành 60 dòng giấy); 21 PDF, 0 lỗi.
  Ghi phí 0 khoản là đúng: container của cả ba nằm ở sổ 149, sổ không thu bảo hiểm. Một giấy ghép được chuyến (`NOT_CHARGED`); hai giấy
  còn lại ở Việc cần làm vì một giấy không có booking và một giấy ghi booking khác với sổ. **Tới lúc ghi (16/12/2026) chưa thấy lượt tự ghi phí nào** cho giấy do kênh
  tải, vì chưa có giấy của sổ có thu.
- Nhóm booking: Zalo chỉ trả tin từ khoảng 7 giờ sáng 11/12/2026 (giờ VN), tức hơn 5 ngày, không đủ 10 ngày như đã xin. So với bản đồng bộ
  tin trên PC, 30 ngày có 285 cặp (PC dừng tối 14/12): cặp nào cũng có ở bot hoặc seed, 0 cặp thiếu.
- Máy canh `--dry-run`: không có câu "Giấy bảo hiểm Zalo".

**Giới hạn.** Kênh ngắt lâu hơn khoảng 5 ngày thì tin booking cũ nhất có thể không lấy bù được; lượt đọc đó báo `gap`.

**Quay lại (cách của đợt 16/12/2026, bản sao lưu không có các bản sửa tool về sau):** chép tool, unit và sáu file kênh từ thư mục sao lưu, `daemon-reload`, khởi động lại kênh. Đừng bật lại container bằng nick này:
hai bên lại tranh phiên.
