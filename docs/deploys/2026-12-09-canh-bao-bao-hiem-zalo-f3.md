# Cảnh báo khi job giấy bảo hiểm Zalo đứng lên hao (F3, 9/12/2026)

ĐÃ TRIỂN KHAI trên `hao` lúc 22:06–22:17 UTC ngày 8/12/2026 (5 giờ 06–5 giờ 17 sáng 9/12 giờ VN): PR #921, commit
`7e847c4d`. Phiên rà việc tắt task Windows `WebDebitInsuranceSync` giao ngày 9/12/2026
([`BAO-HIEM-ZALO-01`](../decisions/bao-hiem-zalo-01.md) F3,
[`CANH-BAO-01`](../decisions/canh-bao-01.md#bổ-sung-9122026-job-giấy-bảo-hiểm-zalo)); Claude tự triển khai theo
[`TU-LAM-01`](../decisions/tu-lam-01.md). Mã đọc của máy canh lên bằng `Deploy hao`; bước chép `insurance_watch_copy.sh` cài
tay dưới `aohanh` theo [runbook](../v7-deploy-runbook.md#giấy-bảo-hiểm-zalo-bổ-sung-9122026--bước-chép-insurance_watch_copysh).
Không đổi DB, tiền, unit máy canh hay quyền nhà `aohanh`; không chạm extension, container hay hai cron của job. Giờ dưới
đây là UTC.

## Thử trước khi merge

- 21:22: mã của bản đầu (`65866472`) chép vào thư mục tạm; `(umask 027; mkdir /srv/v7/insurance/watch-thu)` ra
  `drwxr-s--- aohanh:v7app`. Script chép thoát 0, bốn file 640 nhóm `v7app`, giờ sửa khớp file gốc. Module đọc chạy dưới
  `v7app` với `ProtectHome=true`, `ProtectSystem=strict`: job khỏe thì im; `copied` lùi một giờ thì đúng một câu về bước chép;
  `post-last.log` lùi 50 phút thì đúng một câu về bước ghi phí. Đã xóa các thư mục tạm.
- 21:30: rút PR khỏi hàng merge. Container gắn cả `~/webdebit-zalo-browser` vào `/config` với quyền ghi. Nếu `status.json` là
  symlink thì `cp` của bản đầu chép file đích, tức một file bất kỳ của `aohanh`, ra chỗ `v7app` đọc được. Bước nhập đã chặn
  việc này (`is_symlink`, trần cỡ file). Bản sửa bỏ file có symlink trên đường đi (`realpath -e`), mở bằng
  `dd iflag=nofollow`, lấy tối đa 1 MiB, giữ giờ sửa bằng `touch -r`. Test cho symlink ở file, ở thư mục và file lớn; test
  đỏ với bản đầu.
- 21:33: chạy thử bản sửa trên `hao` (coreutils 9.5, dash), ghi vào thư mục tạm trong `/tmp`. Bản chép khớp nội dung và giờ
  sửa, quyền 640. Với HOME giả có `status.json` là symlink thì chỉ có `copied`. Đã xóa thư mục tạm.

Phiên chính dựng lại container `webdebit-zalo-web` lúc 21:10–21:19
([nhật ký](2026-12-09-bao-hiem-zalo-gan-thu-muc.md)); `status.json` vẫn ở đường cũ trên host. Ba thư mục
`insurance-browser`, `tools`, `native-messaging-hosts` của job gắn vào container chỉ đọc. Vì vậy script nằm trong `tools/` thì
container thấy được mà không sửa được. Script không chứa bí mật.

## Các bước

1. 22:06:53 PR #921 merge (`7e847c4d`). Lượt `Deploy hao` của push xanh, job `deploy` có chạy;
   `/srv/v7/auto-releases/current` trỏ `7e847c4d` từ 22:07:22.
2. 22:11:13 backup crontab của `aohanh` vào `~/webdebit-insurance/backup-20261208T221113Z-f3/crontab` (thư mục 700, 9 dòng).
3. Script từ `7e847c4d` vào `~/webdebit-insurance/tools/insurance_watch_copy.sh` (755). sha256 khớp `git show` (`1f27d076…`).
4. `(umask 027; mkdir /srv/v7/insurance/watch)` ra `drwxr-s--- aohanh:v7app`.
5. 22:11:24 chạy tay một lần, lúc không lượt nhập hay ghi phí nào chạy: thoát 0. `copied`, `status.json`, `import-last.log`,
   `post-last.log` quyền 640 `aohanh:v7app`; nội dung và giờ sửa khớp file gốc.
6. 22:11:40 thêm dòng crontab (chỉ ghi khi crontab còn giống bản backup). So với bản backup chỉ thêm đúng dòng đó; bản sau
   lưu cạnh bản backup (`crontab.sau`).
7. 22:12 `--dry-run` dưới `v7app` bằng mã của `7e847c4d`, sandbox như unit (thêm `ProtectHome=true`,
   `ProtectSystem=strict` của unit thật): `ok: true`, không có câu nào. Thư mục giả `watch-thu` (bản chép của `watch/`,
   `copied` lùi một giờ) ra đúng một câu "bước chép trạng thái … dừng từ 04:12 ngày 09/12". Đã xóa `watch-thu`.
   `--dry-run` không ghi mốc: `/var/lib/v7-watchdog` chỉ có `luoi-an-toan.json`, `smart.json`.
8. 22:16:01 cron chạy bước chép lượt đầu (dòng `CRON` của `aohanh`), không in gì ra `webdebit-insurance-watch`. `copied`
   mang giờ 22:16:01. Bản chép hai log là lượt 22:15 của bước nhập và bước ghi phí; `status.json` là lần ghi 22:05:27 (lượt
   ghé booking).
9. 22:17 lượt máy canh thật: unit chạy từ `/srv/v7/auto-releases/current`, trỏ `7e847c4d` từ 22:07:22. Kết quả
   `{"ok": true, "problems": [], "configured": true, "checks": 5}`: không có câu nào về giấy bảo hiểm, nhóm Zalo báo ổn.
   Không ghi mốc vì `heading` đang true.

## Hoàn tác

Xóa dòng crontab: máy canh báo bước chép dừng sau 20 phút. Gỡ hẳn: xóa dòng rồi `rm -r /srv/v7/insurance/watch`, máy canh
im. Bản crontab trước khi thêm dòng ở thư mục backup trên. Mã đọc: revert PR #921.

## CÒN MỞ

- Job chung check với máy Zalo và bot (nhóm Zalo): nhóm đang đỏ vì việc khác thì lỗi mới của job không có email mới, giới
  hạn đã ghi ở `CANH-BAO-01`. Muốn tách cần người dùng tạo thêm một check trên healthchecks.io: ĐỀ XUẤT, chưa làm.
- Hỏng kiểu native host "not found" lúc dựng lại container (`status.json` đứng yên, `heading` giữ true cũ) chỉ bắt được qua
  ca bộ đọc booking, sau 45 phút ([giới hạn F3](../../specs/v7-bao-hiem-zalo.md#f3-cảnh-báo-khi-job-đứng-giao-9122026)).
- Tắt task Windows `WebDebitInsuranceSync` vẫn chờ các tiêu chí còn lại của F2.
