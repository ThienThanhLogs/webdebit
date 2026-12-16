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

## Bộ tải giấy — CÒN MỞ

Zalo Web trong container `webdebit-zalo-web` không nhận tin mới từ 11/12/2026 03:00 UTC. Kênh bot Zalo đăng nhập cùng nick lúc
03:04 UTC hôm đó, và Zalo chỉ giữ một phiên web cho mỗi nick. Trang vẫn mở được nhóm và đọc tin cũ, nên `status.json` trông bình
thường: `booking.messages` là 0 ở mọi lượt trong khi nhóm có gần trăm tin mỗi ngày. Máy canh chưa có ca này.

- **Giấy có thể sót:** bản đồng bộ tin trên PC Windows có đủ tin tới 22:09 ngày 14/12 (giờ VN); nhóm bảo hiểm không có PDF nào từ tối
  9/12 tới lúc đó. Từ đó tới nay chưa biết.
- Không khởi động lại container: phiên đó sẽ đá kênh bot hay người đang dùng nick làm việc trên Zalo Web.
- Người dùng chọn cho kênh bot tải giấy thay Zalo Web ([F4](../../specs/v7-bao-hiem-zalo.md#f4-kênh-bot-zalo-tải-giấy-chốt-16122026)).
