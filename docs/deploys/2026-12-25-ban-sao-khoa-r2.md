# Bản sao lưu khóa 35 ngày trên R2 (25/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` và Cloudflare 25/12/2026, ĐÃ KIỂM CHỨNG** (khóa từ chối xóa và ghi đè, bản nền và lượt dọn của
pgBackRest vẫn đạt, phục hồi thử từ bản tải ở R2 đạt: xem dưới). Không đổi DB, dữ liệu, quyền, release; không ghi tiền; không khởi động lại
dịch vụ nào. Quyết định: [`BAN-SAO-KHOA-01`](../decisions/ban-sao-khoa-01.md); cách cài:
[O8 của runbook](../v7-deploy-runbook.md#o8-bản-sao-khóa-trên-r2--timer-v7-backup-cloud-locked-ban-sao-khoa-01).

Người dùng đồng ý trong chat ("Yes, set it up"), tự đăng nhập Cloudflare rồi nhờ Claude thêm hai luật trong trình duyệt ("add for me").
Claude không gõ, xem hay in khóa nào. Giờ dưới đây là giờ VN. Bằng chứng: `/srv/v7/backup-20261225-ban-sao-khoa` (không có khóa).

## Cloudflare

Trước khi sửa: bucket không có luật khóa; một luật vòng đời mặc định (hủy lượt tải dở sau 7 ngày), giữ nguyên.

| Luật thêm | Prefix | Giá trị |
| --- | --- | --- |
| Bucket lock `ban-khoa-35-ngay` | `ban-khoa/` | giữ 35 ngày |
| Object lifecycle `ban-khoa-xoa-40-ngay` | `ban-khoa/` | xóa sau 40 ngày |

Tải lại trang, cả hai còn đủ và đang bật. Form luật khóa mở ra mặc định là khóa **mọi** đối tượng, **vô hạn**: phải đổi cả hai trước khi lưu.

## `hao`

| Giờ | Việc | Kết quả |
| --- | --- | --- |
| 12:51 | Ghim `v7_backup_cloud_locked.py` vào `/opt/webdebit-backup` (644 `root:root`), so hash với nhánh | khớp |
| 12:51 | Lượt tay đầu bằng `systemd-run`, chưa có `SupplementaryGroups` | lỗi quyền đọc gói cấu hình (`root:<admin>` 640); thêm nhóm vào unit |
| 12:51–12:52 | Lượt tay hai và lượt qua unit, chưa có luật khóa | đưa đủ bốn file; báo `LUẬT KHÓA KHÔNG CÒN`, thoát 2: đúng ý, phép tự thử bắt được lúc thiếu luật |
| 13:10 | Lượt qua unit, đã có luật | `"ok": true`, `"locked": true` |
| 13:11–13:18 | `webdebit-pgbackrest-diff.service` (cả hai kho), rồi `--repo=2 expire`, rồi `check` | đều thoát 0; kho 2 có bản diff mới |
| 13:20 | `systemctl enable --now v7-backup-cloud-locked.timer` | lượt đầu theo lịch 17:30 |

## Thử khóa bằng chính khóa kho của `hao`

Chỉ thử trên file thử nhỏ, không thử trên bản sao thật.

| Chỗ | Ghi đè | Xóa |
| --- | --- | --- |
| Trong `ban-khoa/` | 409 `ObjectLockedByBucketPolicy` | 409 `ObjectLockedByBucketPolicy` |
| Ngoài `ban-khoa/` | 200 | 204 |

File trong `ban-khoa/` còn nguyên cỡ sau hai lần thử. File thử ngoài thư mục đã xóa.

## Phục hồi thử

Tải bản giờ 12:00 và gói cấu hình trong ngày từ R2, `.sha256` khớp, rồi chạy `v7_restore_drill.py` trên PC với thư mục đó (không gửi kết quả lên
`hao`): PASS trước khi có luật (46 giây) và PASS sau khi có luật (29 giây), 41 bảng, 261 khách, checker khớp. Bản tải về đã xóa khỏi PC.

## Còn theo dõi

- Lượt `expire` hôm nay chưa có bản nào tới hạn để xóa. Lượt đầu thật sự xóa bản cũ khi đã có luật là sau bản full Chủ nhật 27/12/2026, 04:00:
  xem `webdebit-pgbackrest-full.service` thoát 0 và kho 2 còn hai bản full. Xóa ngoài `ban-khoa/` đã thử được ở bảng trên.
- Lượt đầu theo lịch 17:30 ngày 25/12/2026.
- Hẹn kiểm 5/2/2027 ghi ở quyết định.

Quay lại: mục Hoàn tác của [`BAN-SAO-KHOA-01`](../decisions/ban-sao-khoa-01.md#hoàn-tác).
