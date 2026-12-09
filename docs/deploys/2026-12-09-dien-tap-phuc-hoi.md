# Diễn tập phục hồi hằng tuần: cài phía `hao` và PC (9/12/2026)

**ĐÃ TRIỂN KHAI 9/12/2026: phía `hao` 05:27–05:33 giờ VN, phía PC 12:54–12:56 giờ VN. ĐÃ KIỂM CHỨNG: lượt thật đầu tiên
`PASS … | reported`, máy canh không báo.** Quyết định: [`PHUC-HOI-THU-01`](../decisions/phuc-hoi-thu-01.md); cách làm theo
[runbook](../v7-deploy-runbook.md#diễn-tập-phục-hồi-hằng-tuần-bổ-sung-8122026--task-webdebit-v7-restore-drill). Không
migration, không đổi DB, không ghi tiền. Người dùng dặn phiên điều phối "có gì cứ duyệt và làm cho xong"; phiên điều phối cấp lượt
ghi `hao` lúc 05:27 (phía `hao`) và lần nữa trưa cùng ngày (lượt thật trên PC). Bằng chứng trên `hao`: `/srv/v7/backup-20261209-dien-tap-phuc-hoi`
(bản `authorized_keys` trước khi sửa).

## Phía `hao`

| Việc | Kết quả |
| --- | --- |
| Chép `authorized_keys` của tài khoản quản trị vào thư mục bằng chứng | 7 dòng |
| `/usr/local/sbin/webdebit-restore-report` | root:root 755, trùng từng byte với khối trong runbook |
| `install -d -o <admin> -g v7app -m 2750 /var/lib/webdebit-restore-drill` | đúng chủ, nhóm, bit setgid |
| Thêm một dòng `restrict,from="<IP PC>",command="/usr/local/sbin/webdebit-restore-report <nhãn>" ssh-ed25519 … webdebit-v7-restore-report` | 7 → 8 dòng; `diff` với bản trước chỉ có dòng đó; không ký tự CR |

Lần chạy đầu dừng trước bước sửa `authorized_keys`: khóa công khai sinh bằng `ssh-keygen` của Windows kết thúc bằng CRLF và
script từ chối dòng khóa lạ. Bỏ CR rồi chạy lại. Thử khóa một lần bằng một dòng JSON giả: lệnh bắt buộc trả `ok` và ghi
`<nhãn>.json`; đã xóa file đó trước lượt máy canh kế tiếp (thư mục trống thì máy canh im).

## Phía PC

Lượt thật chờ migration `2026-12-09-v7-view-so-sanh-hang.sql` lên `hao` (có trong `sokhach.schema_migration` lúc 12:50 giờ VN,
release `97f7df07`), vì bản sao lưu trước đó hỏng ở bước `catalog` (xem quyết định).

| Việc | Kết quả |
| --- | --- |
| Thư mục mã riêng `<drill_tools>`: `v7_restore_drill.py` và `v7_backup.py` của cùng commit `7e847c4d`, chép bằng `git show` | SHA-256 trùng `git show`; `v7_restore_drill.py` không đổi tới `07cad017`, `v7_backup.py` của `07cad017` chỉ thêm một đường dẫn vào gói cấu hình phía `hao` (không dùng khi phục hồi) |
| Bản clone trần `<drill_tools>\repo.git`; khóa ed25519 riêng cho lệnh nhận | |
| Docker Desktop | đang tắt (PC vừa khởi động lại, `AutoStart` tắt); bật bằng `docker desktop start --detach`, engine 29.6.2 |
| Lượt tay `--force` 12:54 | mã thoát 0; `PASS step=done archive=<bản giờ 12:00> config=<gói cấu hình 02:50> tables=38 customers=<số sổ> checker=07cad017dfef seconds=27 \| reported` |
| Dọn | `docker ps -a --filter label=codex.test` không còn `webdebit-restore-drill-*`; `%TEMP%` không còn thư mục giải mã |
| Trên `hao` | `/var/lib/webdebit-restore-drill/<nhãn>.json` 640, `<admin>:v7app` |
| Máy canh `--dry-run` dưới `v7app` (release `97f7df07` rồi `07cad017`), rồi lượt thật 13:02 (`07cad017`) | không có dòng "Diễn tập phục hồi"; lưới an toàn: catalog khớp |
| `Register-ScheduledTask 'Webdebit V7 Restore Drill'` mỗi ngày 12:15, `pythonw.exe`, chạy khi chủ máy đăng nhập | `Start-ScheduledTask` → `LastTaskResult` 0 (lượt tay còn mới, job in `NOT DUE`, không ghi log); lượt kế 10/12 12:15 |

Lần đăng ký đầu hỏng trước khi tạo task: PowerShell 5.1 đọc file `.ps1` không BOM theo mã ANSI, chữ Việt trong `-Description`
làm vỡ chuỗi. Ghi file có BOM UTF-8 rồi chạy lại.

## ANALYZE sau phục hồi (#933), 13:52 giờ VN

`v7_backup.py restore` chạy `ANALYZE` các schema vừa nạp trước khi cộng tổng nợ (đo trên PC: câu tổng nợ mọi sổ 20 giây còn
10 giây, xem [spec](../../specs/v7-phuc-hoi-thu.md)). Phiên điều phối cấp lượt ghi `hao` lúc 13:52.

| Việc | Kết quả |
| --- | --- |
| PC: chép `v7_backup.py` và `v7_restore_drill.py` của `b230a9bc` vào `<drill_tools>` bằng `git show` | SHA-256 trùng commit; `v7_restore_drill.py` không đổi |
| `hao`: ghim lại `v7_backup.py` theo [B1](../v7-deploy-runbook.md#b1-bản-ghim-và-thư-mục) từ release đang chạy `b230a9bc` | SHA-256 `60f44537…` trùng `git show`, root:root 644; bản ghim trước (`07cad017`) và commit, hash bản mới ở `/srv/v7/backup-20261209-analyze-phuc-hoi` |
| `systemctl start v7-backup-config.service` một lần | `ok`, 206 file, 29 liên kết; `missing` vẫn chỉ `command:inventory/lvm.txt` |
| Máy canh `--dry-run` dưới `v7app` | không có dòng sao lưu, diễn tập phục hồi hay lưu WAL; lưới an toàn: catalog khớp |

Bản ghim trên `hao` chỉ dùng `restore` khi phục hồi tay (O5, dựng lại) và khi làm mới bản thử; sao lưu hằng ngày không đổi.

## Còn

- Docker Desktop không tự bật khi đăng nhập: hôm Docker tắt thì lượt là `SKIP`; cả tuần không bật thì sau 8 ngày máy canh báo
  "không PC nào đạt". Bật `AutoStart` của Docker Desktop hay để vậy là việc của người dùng (đổi cài đặt máy).
- PITR từ kho WAL vào diễn tập hằng tuần: việc sau ([`WAL-PITR-01`](../decisions/wal-pitr-01.md)).

## Tắt

Theo runbook: `Disable-ScheduledTask -TaskName 'Webdebit V7 Restore Drill'` trên PC; trên `hao` xóa dòng `authorized_keys` (bản
trước ở thư mục bằng chứng), `/usr/local/sbin/webdebit-restore-report` và `/var/lib/webdebit-restore-drill`.
