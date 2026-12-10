# Thôi kéo bản sao ngoài máy về PC `desktop` (10/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` 10/12/2026, 15:13 giờ VN.** Người dùng chọn "Thôi dùng desktop" trong chat 10/12/2026, sau khi
check `webdebit kéo bản sao desktop` đỏ từ 2/12. Cách làm theo runbook
[O6 gỡ một PC](../v7-deploy-runbook.md#o6-theo-dõi-và-rollback). Lượt ghi `hao`: 15:09 đã nhắn phiên vừa thử email máy canh (thử
xong 14:47), phiên điều phối không chạy; không thấy trả lời nên ghi lúc 15:13. Phiên đó trả lời "cứ ghi" lúc 15:14, kèm ba điều
phải giữ; cả ba đã đúng (xem phần kiểm). Không migration, không đổi DB, không ghi tiền,
không khởi động lại dịch vụ. Bằng chứng trên `hao`: `/srv/backups/thoi-keo-desktop-20261210` (bản trước
và sau của ba file đổi).

## Vì sao check đỏ

`desktop` là PC thứ hai cài kéo ngày 31/10 ([nhật ký](2026-10-31-v7-backup-hourly-config.md)).
Nó không phải `anhhao`: `anhhao` dùng khóa kéo riêng, kéo `PASS` và ping mỗi ngày tới 10/12. Đọc nhật ký `sshd` trên `hao` và
Tailscale:

| Lúc (giờ VN) | Thấy gì |
| --- | --- |
| tới 29/11 | khóa kéo desktop vào mỗi ngày 04:40 và mỗi giờ :40 |
| 2/12 | máy chỉ kết nối `hao` quanh 11 giờ và 16–17 giờ; kéo đúng hai lúc đó (bù và mỗi giờ). Lần cuối dùng khóa kéo: 16:20 |
| 3/12–6/12 | máy tắt |
| 7/12 08:27–10:32 | máy bật, có người làm việc (phiên dùng khóa quản trị của máy chạy lệnh trên `hao`); khóa kéo không vào lần nào, không lần SSH nào bị từ chối |
| từ 7/12 10:32 | tắt |

Ngày 7/12 máy bật 2 giờ mà task kéo ngày (bù) và kéo giờ không chạy: task trên máy đó bị tắt, xóa, hoặc hỏng trước bước mạng.
Script không ping `/fail` nên check chỉ thấy im. Máy đang tắt nên không xem được task. Danh sách job
([`v7_jobs.json`](../../cong-no-web-handoff/web/v7_jobs.json), kiểm kê ngày 9/12) đã không có `desktop`; phần còn sót nằm trên
`hao` và healthchecks.io.

## Đã làm trên `hao`

Một script (chép bản trước vào thư mục bằng chứng; bước kiểm hỏng thì trả bản cũ), chạy thử trước trên bản chép trong `/tmp`:

| File | Đổi | Sau |
| --- | --- | --- |
| `authorized_keys` của tài khoản quản trị | bỏ dòng khóa kéo `webdebit-v7-offsite-pull-desktop` (SFTP chỉ đọc) | 9 → 8 dòng; giữ khóa quản trị của máy đó |
| `/etc/webdebit/alert.env` | bỏ nhãn `desktop=` trong `WEBDEBIT_OFFSITE_PULL_KEYS` | còn `pc-cu`, `msi`; `root:v7app 640`; các dòng khác không đổi |
| `/etc/webdebit-backup/v7-offsite.recipients` | bỏ khóa age thứ hai (thêm ngày 31/10 cho PC thứ hai) | còn 2 khóa (`anhhao`, `msi`); `age -R` mã hóa được |

Kiểm sau khi ghi:

- `diff` bản trước/sau: mỗi file đúng một dòng như bảng. Còn nguyên dòng khóa `webdebit-job-report` (thêm sáng 10/12) và 6 dòng
  `WEBDEBIT_ALERT_PING_URL*` của `alert.env`.
- Khóa age còn lại thứ nhất khớp `age-keygen -y` khóa riêng trên `anhhao`: gói `v7-config` từ lượt 02:50 ngày 11/12 (mang
  `/etc/pgbackrest.conf` có mật khẩu kho R2) vẫn giải được trên PC đang kéo.
- Máy canh `--dry-run` (lệnh kiểm của runbook, có `SupplementaryGroups=systemd-journal`, `EnvironmentFile`) trước và sau: cùng
  một kết quả, chỉ dòng "Máy Zalo im lặng" có từ trước, không thuộc việc này; nhóm sao lưu không báo gì.
- Khóa kéo của `anhhao` vẫn vào được hộp chờ (`sftp` liệt kê được); khóa quản trị vẫn đăng nhập.
- Lượt niêm bản giờ tự chạy 15:20: `Result=success`, `"ok": true`; bản `v7-hourly-20261210-150001.tar.age` có 2 khối khóa
  X25519 (bản 14:00, trước khi gỡ, có 3).

## Rollback

Chép lại ba file `*.before` trong thư mục bằng chứng (giữ chủ và quyền như bảng trên). Khóa age và khóa SSH của desktop vẫn ở
máy đó, nên trả file là máy kéo lại được ngay khi task chạy.

## CÒN MỞ

- **Chủ sổ xóa check `webdebit kéo bản sao desktop`** trên healthchecks.io; tới khi xóa, check vẫn đỏ.
- Lần tới bật desktop: `Disable-ScheduledTask` hai task `Webdebit V7 Backup Pull` và `Webdebit V7 Backup Pull Hourly`. Nếu còn
  chạy, lượt kéo sẽ bị từ chối ở bước SSH và ping `/fail`.
- Các bản đã kéo về desktop (tới 2/12) vẫn giải được bằng khóa age của máy đó; xóa hay giữ là việc của chủ máy.
- Còn hai PC kéo, và MSI đang tắt từ tối 9/12: lúc này chỉ `anhhao` kéo bản `pg_dump` về PC. Kho R2 (WAL-PITR-01) là bản ngoài máy
  thứ hai từ 10/12.
