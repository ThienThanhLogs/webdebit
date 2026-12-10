# Mọi job: cài phía `hao` và PC `anhhao` (10/12/2026)

**ĐÃ TRIỂN KHAI 10/12/2026: phía `hao` 11:43 giờ VN, PC `anhhao` 11:46 giờ VN. MSI CHƯA CÀI: máy tắt (Tailscale offline từ
khoảng 23 giờ ngày 9/12). ĐÃ KIỂM CHỨNG: PC `anhhao` gửi thật `SENT jobs=5`, file tới `hao` đúng quyền; máy canh đọc được.**
Quyết định: [`JOB-01`](../decisions/job-01.md) phần 2, người dùng chọn check email riêng (10/12/2026, hộp chọn trong chat);
cách làm theo [runbook](../v7-deploy-runbook.md#mọi-job-máy-pc-tự-báo-container-trên-hao-bổ-sung-9122026--webdebit-job-report-task-webdebit-job-report).
Không migration, không đổi DB, không ghi tiền. Phiên điều phối không còn chạy, không phiên nào khác đang giữ lượt ghi `hao`.
Bằng chứng trên `hao`: `/srv/v7/backup-20261210-job-report` (bản `authorized_keys` trước khi sửa).

## Phía `hao`

| Việc | Kết quả |
| --- | --- |
| Chép `authorized_keys` của tài khoản quản trị vào thư mục bằng chứng | 8 dòng |
| Bốn file của `scripts/deploy/job-report/` chép bằng `git show 33c90782:…` | không ký tự CR; SHA-256 trên `hao` trùng bản `git show` |
| `install` hai script vào `/usr/local/sbin/` (root 755), hai unit vào `/etc/systemd/system/` (644) | đúng |
| `install -d -o <admin> -g v7app -m 2770 /var/lib/webdebit-job-report` | `drwxrws---`, đúng chủ, nhóm |
| `enable --now webdebit-job-report-local.timer`, chạy service một lần | `hao.json` 640 nhóm `v7app`, đủ container |

**Lỗi tìm ra khi kiểm:** máy canh chạy thử báo "Hermes của web (container hermes-web): không thấy container" và tương tự cho
Hermes Telegram. Danh sách job ghi `ref` là tên project compose (`hermes-web`), còn `docker inspect` trả tên container
`hermes-web-hermes-1`. Đã **tắt timer và xóa `hao.json`** lúc 11:44, trước lượt máy canh 11:47, nên không email nào báo nhầm
(máy chưa từng báo thì máy canh im). Sửa `ref` thành tên container thật trong PR kèm nhật ký này; kiểm bằng danh sách container thật:
đủ chạy thì không dòng nào, dừng `hermes-web-hermes-1` thì có đúng một dòng. Container cổng ra (`*-egress-1`) không có job riêng,
không canh.

Sau khi [#958](https://github.com/ThienThanhLogs/webdebit/pull/958) lên `hao` (Deploy hao xanh, bản `2c3a88dd`, 12:13): bật lại
`webdebit-job-report-local.timer`, chạy service một lần (`hao.json` 12:15), máy canh `--dry-run` theo lệnh kiểm của runbook (có
`SupplementaryGroups=systemd-journal`, `EnvironmentFile`): không dòng nào về container Hermes.

## Check riêng trên healthchecks.io

| Giờ | Việc | Kết quả |
| --- | --- | --- |
| 12:21 | Tạo check `webdebit mọi job` (thẻ `webdebit`, chu kỳ 15 phút, ân hạn 45 phút, email) trong trình duyệt của app Claude; người dùng tự đăng nhập | check mới |
| 12:23 | Người dùng dán link ping vào script trên `hao` (Claude không gõ link): script lấy đúng dạng `hc-ping.com/<uuid>`, chặn nếu trùng link nhóm khác, chép `alert.env` vào thư mục bằng chứng rồi thêm `WEBDEBIT_ALERT_PING_URL_MAYPC` | `alert.env` giữ 640 `root:v7app`, 6 dòng ping |
| 12:24 | `systemctl start v7-watchdog.service` | `success`, 6 nhóm; check `webdebit mọi job` xanh, ping đầu 12:24 |

Bằng chứng (không có link): `/srv/v7/backup-20261210-wal-r2/maypc.log`, `alert.env.before-maypc`.

## PC `anhhao`

| Việc | Kết quả |
| --- | --- |
| Khóa `webdebit-job-report-ed25519` (ed25519, không mật khẩu) | tạo mới |
| Thư mục `<job_tools>` riêng: `job_reporter.py`, `v7_jobs.json` của commit `33c90782` (`git show`), file `COMMIT` | đủ |
| Chạy thử `--dry-run` | 5 job (`zalo-audit-watchdog`, `zalo-boss-alert`, kéo bản sao ngày, kéo bản giờ, diễn tập phục hồi), 2 thư mục code |
| Thêm một dòng `restrict,from="<IP PC>",command="/usr/local/sbin/webdebit-job-report anhhao" ssh-ed25519 … webdebit-job-report` | bỏ CR của khóa Windows trước; 8 → 9 dòng; `diff` với bản trước chỉ có dòng đó |
| Lượt gửi thật bằng tay | mã thoát 0, log `SENT jobs=5 code=2 gateway=None bad=0`; `/var/lib/webdebit-job-report/anhhao.json` 640 nhóm `v7app` |
| Task `Webdebit Job Report` (`pythonw`, 5 phút, người dùng đăng nhập) | lượt hẹn giờ 11:51:17 mã 0; `anhhao.json` trên `hao` đổi lúc 11:51:23 |

Bẫy khi kiểm từ phiên Claude: app Claude trên PC cài dạng MSIX, nên tiến trình nó chạy (kể cả lượt chạy tay ở trên) ghi
`%LOCALAPPDATA%` vào bản ảo `%LOCALAPPDATA%\Packages\Claude_…\LocalCache\Local\`, và đọc từ phiên Claude cũng thấy bản ảo đó.
Task hẹn giờ chạy ngoài gói nên ghi `job-reporter.log` và file trạng thái vào thư mục thật; log trong phiên Claude vì thế không
có dòng của lượt hẹn giờ. Kiểm task bằng giờ đổi của `<máy>.json` trên `hao` hoặc `Get-ScheduledTaskInfo`.

Thư mục code của hai job Zalo trên `anhhao` có file sửa tay (5 và 13 dòng `git status`): đúng như kiểm kê ngày 9/12, việc của phần 3,
chỉ hiện trên tab.

## Thử báo (tiêu chí của spec)

Người dùng bảo thử ngay, trên `hao` thật (chưa có bản thử riêng cho máy canh). Trong giờ 7–20; ngưỡng máy im 20 phút
(`SILENT_AFTER` trong `web/v7_job_status.py`), máy canh chạy :02, :17, :32, :47. Báo trước cho phiên đang chạy song song (việc
check kéo bản sao desktop) để nó không xử lý check đỏ.

| Giờ | Việc | Kết quả |
| --- | --- | --- |
| 14:06:44 | `Disable-ScheduledTask 'Webdebit Job Report'` trên `anhhao`; lần báo cuối 14:06:27 | task `Disabled` |
| 14:32:18 | lượt máy canh | dòng "PC anhhao im từ 14:06 ngày 10/12: máy tắt, mất mạng hay task Webdebit Job Report dừng…"; ping `/fail`; check `webdebit mọi job` up → down; email "DOWN \| webdebit mọi job" tới hộp thư người dùng |
| 14:32:52 | `Enable-ScheduledTask`, `Start-ScheduledTask` | mã 0; `anhhao.json` trên `hao` đổi lúc 14:32:58 |
| 14:47:14 | lượt máy canh | không còn dòng về `anhhao`; check down → up; email "UP \| webdebit mọi job" |

Đạt. Dòng còn lại trong cả hai lượt là nhóm Zalo (MSI tắt từ tối 9/12), báo vào check riêng của nhóm đó.

## Còn mở

- MSI: cài theo runbook khi máy bật lại (khóa, thư mục, dòng `authorized_keys` nhãn `msi`, task).
