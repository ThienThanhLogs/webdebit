# Vận hành: cái gì chạy ở đâu

Trang một chỗ cho người lạ phải trông hệ thống (audit vận hành 23/11/2026, O11). Chi tiết cài từng phần ở
[runbook](v7-deploy-runbook.md); tự động deploy ở [hao-auto-deploy.md](hao-auto-deploy.md); dựng lại máy ở
[rebuild-hao.md](rebuild-hao.md). Trạng thái ghi theo 23/11/2026; timer, cảnh báo và sao lưu kiểm lại trên `hao` ngày
28/11/2026. Báo cáo cũ không là trạng thái hôm nay, kiểm lại trên máy. Bảng dưới sinh từ danh sách job chung [`web/v7_jobs.json`](../cong-no-web-handoff/web/v7_jobs.json)
([`JOB-01`](decisions/job-01.md)), kiểm kê ngày 9/12/2026: sửa danh sách rồi chạy `python cong-no-web-handoff/tools/v7_jobs.py render`.

## Máy và việc

`hao` là laptop cũ một ổ HDD trong tailnet, chạy PostgreSQL 18 (DB V7 và hai DB legacy), API, các máy theo Sheet, sao lưu và máy
canh. Người dùng mở web qua Tailscale Serve (cổng 8443 → API `127.0.0.1:8780`). Mã chạy từ `/srv/v7/auto-releases/current`
(symlink tới release theo SHA của `main`), trừ sao lưu chạy bản ghim `/opt/webdebit-backup`.

<!-- v7_jobs: bảng sinh từ web/v7_jobs.json, sửa ở đó rồi chạy tools/v7_jobs.py render -->
| Việc | Ở đâu, nhịp | Ghi tiền? | Ai biết khi nó dừng (check healthchecks.io) | Dừng bằng | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| API + web (`v7-ledger-api`): web và sổ, máy 15 phút chạy bên trong | `hao`, luôn chạy | **có** | tiền: `/healthz` không 200 | `systemctl stop v7-ledger-api` (web tắt hẳn) | chạy |
| API bản thử (`v7-ledger-api-staging`): mỗi lượt `Deploy hao` lên đây trước máy thật; DB `webdebit_v7_staging`, cổng 8781, Serve 8446; chỉ quản lý vào; không máy 15 phút, không ra mạng. [Bản thử](hao-auto-deploy.md#bản-thử-staging) | `hao`, luôn chạy | không | email GitHub: lượt `Deploy hao` kế tiếp đỏ ở bước bản thử, máy thật không đổi | `systemctl stop v7-ledger-api-staging` (lượt deploy sau dừng ở bước bản thử) | chạy |
| Làm mới DB bản thử (`v7-staging-refresh`): phục hồi bản sao lưu mới nhất vào `webdebit_v7_staging`, chép danh sách login (chỉ quản lý); bản thử có migration máy thật chưa có thì giữ DB cũ | `hao`, 04:30 | không | sao lưu: nhóm bản thử (chưa có check riêng thì về đây): timer tắt, lượt lỗi (nêu bước theo mã), quá 26 giờ chưa làm mới được; bản thử vẫn chạy DB cũ | `systemctl disable --now v7-staging-refresh.timer` | chạy |
| Máy 15 phút trong API (`WEBDEBIT_AUTO_SHEET`): dán chuyến, phí PS, chữ, tách phí; chép giá từ Sheet sổ nợ tắt từ 1/12/2026 | `hao`, nhịp nền mỗi phút, tính lại mỗi đợt bản chụp | **có** | tiền: hộp việc không tính được, cũ quá 90 phút, máy lỗi hai lượt liền, thiếu cờ | bỏ cờ trong `WEBDEBIT_AUTO_SHEET` (drop-in `auto-sheet.conf` của API), `daemon-reload`, restart | chạy |
| So sổ với booking (`v7-reconcile-auto`): So chuyến booking với sổ web và tính Doanh thu, không ghi sổ. Trước 1/12/2026 là lượt đối soát tự sửa theo Sheet sổ nợ; từ 10/12/2026 chạy `v7_booking_web_hourly.py`, mã đối soát đã gỡ | `hao`, Mỗi giờ, 7–22 giờ, hoặc khi bấm ↻ ở Doanh thu | không | tiền: `booking-web.json` cũ hoặc lỗi | `systemctl disable --now v7-reconcile-auto.timer` | chạy |
| Bản chụp Sheet (`webdebit-sheet-sync`): Đọc CONT_NGUON, CONT_BO | `hao`, 15 phút một lần | không | tiền: file cũ quá 60 phút, nguồn booking trống 3 ngày, một lượt mất từ 10 dòng chuyến ([spec](../specs/v7-sheet-contract.md#nguồn-mất-nhiều-dòng-cùng-lúc-không-báo-sheet-đã-xóa-2122026)) | `systemctl disable --now webdebit-sheet-sync.timer` | chạy |
| Phí PS (`webdebit-ps-snapshot`): Đọc cột PS | `hao`, 15 phút một lần | không | tiền: file cũ quá 60 phút | `systemctl disable --now webdebit-ps-snapshot.timer` | chạy |
| Máy canh (`v7-watchdog`): Báo email khi có lỗi. Lưới an toàn (bốn phép kiểm chỉ đọc trên sổ thật) chạy trong máy canh, báo nhóm lưới an toàn; chấp nhận một phát hiện bằng `v7_safety_net.py --accept` | `hao`, 15 phút một lần | không | **nhịp sống**: không ping 15 + 45 phút thì healthchecks.io gửi email | `systemctl disable --now v7-watchdog.timer`, rồi Pause mọi check | chạy |
| Máy canh Sheet (`webdebit-sheet-watch`): hỏi Drive API giờ sửa Sheet, có sửa thì chụp ngay. [`CANH-SHEET-01`](decisions/canh-sheet-01.md) | `hao`, luôn chạy | không | tiền: quá 10 phút không ghi nhịp; lịch 15 phút vẫn đỡ | `systemctl disable --now webdebit-sheet-watch` | chạy |
| Thông tin cty (`webdebit-company-info`): đọc thông tin công ty cho trang; nút Làm mới qua `webdebit-sheet-refresh.path` | `hao`, mỗi giờ :20, hoặc khi bấm | không | không ai: chỉ chữ trên trang | `systemctl disable --now webdebit-company-info.timer` | chạy |
| Lưu ETA và giữ, nhả (`webdebit-hold-history`): lưu ETA và chữ cột giữ, nhả của file booking, mỗi ngày một file. [spec](../specs/luu-giu-nha-moi-dem.md) | `hao`, mỗi tối 21:30, 22:30, 23:30 | không | sao lưu: quá 26 giờ không có file mới; tab thiếu cột | `systemctl disable --now webdebit-hold-history.timer` | tắt: chưa cài, chờ người dùng cho bật |
| Giữ tháng 11 mở (`webdebit-giu-mo-thang`): mở lại tháng 11 ở sổ còn chuyến chưa giá. [`WEB-CHINH-01`](decisions/web-chinh-01.md), [nhật ký](deploys/2026-11-25-giu-mo-thang-11.md) | `hao`, 23:30 ngày 30/11 và 1–15/12/2026 | **có** | không ai | `systemctl disable --now webdebit-giu-mo-thang.timer` | chạy |
| Khóa lại tháng 11 (`webdebit-khoa-lai-thang`): khóa lại các tháng đã giữ mở. [nhật ký](deploys/2026-11-25-giu-mo-thang-11.md) | `hao`, 00:30 ngày 16–18/12/2026 | **có** | không ai | `systemctl disable --now webdebit-khoa-lai-thang.timer` | chạy |
| Sao lưu giờ (`v7-backup-hourly`): Sao lưu DB | `hao`, Mỗi giờ, 6–22 giờ | không | sao lưu: timer tắt, lỗi, quá 12 giờ; đĩa dưới 10% | `systemctl disable --now v7-backup-hourly.timer` | chạy |
| Sao lưu ngày (`v7-backup-daily`): Sao lưu đêm | `hao`, Mỗi đêm | không | sao lưu: timer tắt, lỗi, quá 26 giờ | `systemctl disable --now v7-backup-daily.timer` | chạy |
| Sao lưu cấu hình (`v7-backup-config`): Sao lưu đêm | `hao`, Mỗi đêm | không | sao lưu: timer tắt, lỗi, quá 26 giờ | `systemctl disable --now v7-backup-config.timer` | chạy |
| Bản sao ngoài máy (`v7-backup-offsite`): Chuẩn bị bản kéo về | `hao`, Mỗi đêm | không | sao lưu: timer tắt, lỗi, quá 26 giờ | `systemctl disable --now v7-backup-offsite.timer` | chạy |
| Bản giờ ra ngoài (`v7-backup-offsite-hourly`): Chuẩn bị bản giờ kéo về | `hao`, Mỗi giờ, 6–22 giờ | không | sao lưu: timer tắt, lỗi, quá 12 giờ | `systemctl disable --now v7-backup-offsite-hourly.timer` | chạy |
| Bản sao khóa trên cloud (`v7-backup-cloud-locked`): đưa bản đã mã hóa mới nhất lên thư mục có luật khóa 35 ngày của R2, rồi thử xóa để chắc khóa còn. [`BAN-SAO-KHOA-01`](decisions/ban-sao-khoa-01.md) | `hao`, 03:10, 12:30, 17:30, 22:30 | không | sao lưu: timer tắt, lỗi (gồm mất luật khóa), quá 12 giờ | `systemctl disable --now v7-backup-cloud-locked.timer` | chạy |
| Đọc SMART ổ cứng (`webdebit-smart`): script `/usr/local/sbin/webdebit-smart-read`, ghi `/var/lib/webdebit-smart` | `hao`, mỗi giờ :50 | không | sao lưu: ổ tự báo hỏng, có sector đọc không được, sector đã thay hay lỗi của ổ tăng, kết quả cũ quá 3 giờ | `systemctl disable --now webdebit-smart.timer` | chạy |
| Bản nền WAL đầy đủ (`webdebit-pgbackrest-full`): pgBackRest full vào kho 1 `/srv/pgbackrest` rồi kho 2 Cloudflare R2 (mã hóa trên `hao`). [`WAL-PITR-01`](decisions/wal-pitr-01.md), nhật ký [kho máy](deploys/2026-12-09-luu-wal.md), [kho R2](deploys/2026-12-10-wal-r2.md) | `hao`, Chủ nhật 04:00 | không | sao lưu: bản nền quá 26 giờ hay lỗi checksum | `systemctl disable --now webdebit-pgbackrest-full.timer` | chạy |
| Bản nền WAL chênh lệch (`webdebit-pgbackrest-diff`): pgBackRest diff vào kho 1 `/srv/pgbackrest` rồi kho 2 R2 | `hao`, Thứ 2–7, 04:00 | không | sao lưu: bản nền quá 26 giờ hay lỗi checksum | `systemctl disable --now webdebit-pgbackrest-diff.timer` | chạy |
| Trạng thái lưu WAL (`webdebit-wal-status`): PostgreSQL đẩy từng đoạn WAL ra `/srv/pgbackrest` và kho R2 (tối đa 5 phút một lần); timer này ghi trạng thái cho máy canh vào `/var/lib/webdebit-wal` | `hao`, 15 phút | không | sao lưu: lưu WAL tắt; đẩy lỗi quá 30 phút; chậm từ 8 đoạn; kho lỗi; trạng thái cũ quá 1 giờ | timer: `systemctl disable --now webdebit-wal-status.timer`; tắt lưu WAL cần khởi động lại PostgreSQL ([L6 của runbook](v7-deploy-runbook.md#l6-theo-dõi-và-rollback)) | chạy |
| Dọn `/var/tmp` tháng 10 (`ha-tang-don-var-tmp`): xóa thư mục `/var/tmp` tháng 10 đã gom (giữ 30 ngày). [nhật ký](deploys/2026-11-23-ha-tang.md) | `hao`, một lần, 23/12/2026 | không | không ai | `systemctl disable --now ha-tang-don-var-tmp.timer` | chạy |
| Bộ não Hỏi đáp (`v7-zalo-bot`): trả lời ô chat trên web. [nhật ký](deploys/2026-12-04-hoi-dap-web.md) | `hao`, luôn chạy | không | Zalo | `systemctl stop v7-zalo-bot` | chạy |
| Kênh Zalo của bot (`v7-zalo-kenh`): nhận và gửi tin qua nick phụ; tải giấy bảo hiểm và tách booking từ hai nhóm (`BAO-HIEM-ZALO-01` F4). [nhật ký](deploys/2026-12-11-kenh-zalo.md) | `hao`, luôn chạy | không | Zalo | `systemctl stop v7-zalo-kenh` | chạy |
| Bộ não bot WeChat (`v7-wechat-bot`): trả lời câu hỏi công nợ qua WeChat. [`WECHAT-BOT-01`](decisions/wechat-bot-01.md) | `hao`, luôn chạy | không | WeChat: cả ngày đêm: unit dừng, chết đi sống lại, im quá 15 phút, không đọc được trạng thái; check riêng trong ngày: bộ đếm vượt ngưỡng, bộ não báo lỗi, công cụ đọc sổ lỗi | `systemctl disable --now v7-wechat-bot` | chạy |
| Kênh WeChat của bot (`v7-wechat-kenh`): nhận và gửi tin qua iLink. [`WECHAT-BOT-01`](decisions/wechat-bot-01.md) | `hao`, luôn chạy | không | WeChat: cả ngày đêm: unit dừng, chết đi sống lại, quá 15 phút không nối được hay hết phiên; check riêng trong ngày: một nick hỏng | `systemctl disable --now v7-wechat-kenh` | chạy |
| Công cụ tra sổ cho Hermes (`v7-hermes-so`): mỗi kết nối một tiến trình `v7_hermes_so.py`, user `v7hermes` | `hao`, khi Hermes gọi | không | không ai | `systemctl stop v7-hermes-so.socket` | chạy |
| Hermes của web (`hermes-web-hermes-1`): model trả lời Hỏi đáp trên web, kèm cổng ra. [`HERMES-WEB-01`](decisions/hermes-web-01.md) | `hao`, luôn chạy | không | máy PC và container: cả ngày đêm: container không chạy | `docker compose -p hermes-web stop` | chạy |
| Hermes Telegram (`hermes-telegram-hermes-1`): Hermes trả lời qua Telegram, kèm cổng ra. [nhật ký](deploys/2026-12-05-hermes-hao.md) | `hao`, luôn chạy | không | máy PC và container: cả ngày đêm: container không chạy | `docker compose -p hermes-telegram stop` | tắt: người dùng cho tắt 15/12/2026, ít dùng |
| Zalo Web giấy bảo hiểm (`webdebit-zalo-web`): extension trong container tải PDF giấy bảo hiểm và đọc nhóm booking. [`BAO-HIEM-ZALO-01`](decisions/bao-hiem-zalo-01.md) | `hao`, luôn chạy; ghé nhóm booking 15 phút | không | không ai | `docker stop webdebit-zalo-web` | tắt: kênh bot Zalo tải giấy thay từ 16/12/2026: cùng nick thì Zalo chỉ giữ một phiên web |
| Nhập giấy bảo hiểm (`insurance_import (crontab aohanh)`): OCR giấy đã tải, ghi `certificates.sqlite3` | `hao`, 5 phút | không | Zalo: không có kết quả hoặc lỗi | dòng nhập trong crontab của `aohanh` | chạy |
| Ghi phí Bảo hiểm (`insurance_post.py (crontab aohanh)`): ghi phí từ giấy đã nhập, người làm `zalo-insurance` | `hao`, 15 phút | **có** | Zalo: không có kết quả 45 phút hoặc lỗi | thêm `#` trước dòng `insurance_post.py` trong crontab của `aohanh` | chạy |
| Chép trạng thái bảo hiểm cho máy canh (`insurance_watch_copy.sh (crontab aohanh)`): chép trạng thái sang `/srv/v7/insurance/watch` | `hao`, 5 phút | không | Zalo: bước chép dừng 20 phút | dòng chép trong crontab của `aohanh`; muốn máy canh im thì xóa `/srv/v7/insurance/watch` | chạy |
| Đọc giấy bảo hiểm ở PC (`ZaloInsuranceSync`): `insurance_sync.py` đọc nhóm, tải PDF, OCR, ghi `insurance-snapshot.json` | PC `msi`, 15 phút | không | máy PC và container: 7–20 giờ: task tắt, lỗi 2 lượt liền, quá 45 phút không chạy | `Disable-ScheduledTask ZaloInsuranceSync` trên `msi` | tắt: người dùng cho tắt 9/12/2026 cùng lúc bỏ `--insurance-target` khỏi `ZaloAgent`: bản 37 dòng đứng từ 25/11 bị đẩy đè snapshot trên `hao`, nay `hao` tự đọc giấy (`BAO-HIEM-ZALO-01`) |
| Zalu: bộ gom tin (`Zalu-Collector-Autostart`): giữ bộ gom tin của Zalu chạy | PC `msi`, mỗi phút | không | máy PC và container: 7–20 giờ: task tắt, lỗi 2 lượt liền | `Disable-ScheduledTask Zalu-Collector-Autostart` trên `msi` | nghỉ: không có tin mới từ 19/11; người dùng thôi dùng `msi` 23/12/2026, task đã gỡ khỏi máy |
| Zalu: dịch vụ chứng từ (`Zalu-Document-Service`): dịch vụ chứng từ của Zalu | PC `msi`, luôn chạy, kiểm mỗi phút | không | máy PC và container: 7–20 giờ: task tắt, lỗi 2 lượt liền | `Disable-ScheduledTask Zalu-Document-Service` trên `msi` | nghỉ: không có tin mới từ 19/11; người dùng thôi dùng `msi` 23/12/2026, task đã gỡ khỏi máy |
| Phí cont Zalo (`c5bf43aef868`): đồng bộ HAO_DEBIT | PC `msi`, mỗi giờ | không | máy PC và container: 7–20 giờ: job tắt, lỗi 2 lượt liền, quá 3 giờ không chạy, gateway Hermes không chạy | `hermes cron pause c5bf43aef868` trên `msi` | nghỉ: không có tin mới từ 19/11; người dùng thôi dùng `msi` 23/12/2026, job đã gỡ khỏi máy |
| Tự trả lời 星星 (Hermes) (`797512a8673a`): tự trả lời tin WeChat | PC `msi`, đã tắt | không | không ai | `hermes cron pause 797512a8673a` trên `msi` | nghỉ: đã tắt từ trước; người dùng cho nghỉ cả việc tự trả lời 9/12/2026 |
| Tự trả lời 星星 (task) (`HTH-XingXing-AutoReply`): `watch_reply.py --watch` lúc đăng nhập | PC `msi`, lúc đăng nhập | không | không ai | `Disable-ScheduledTask HTH-XingXing-AutoReply` trên `msi` | nghỉ: người dùng cho nghỉ 9/12/2026, task đã Disable |
| Hermes quản lý (MSI) (`Webdebit Hermes Quan Ly`): bảng việc cho quản lý từ checkout `D:/webdebit/repo` | PC `msi`, 15 phút | không | không ai | `Disable-ScheduledTask 'Webdebit Hermes Quan Ly'` trên `msi` | nghỉ: không chạy từ 7/11; người dùng cho nghỉ 9/12/2026, task đã Disable |
| Kéo bản sao (MSI) (`Webdebit V7 Backup Pull`): kéo bản sao lưu ngày từ `hao` | PC `msi`, mỗi ngày 04:30–04:50 | không | sao lưu: check riêng của PC (kéo ngày không `PASS`); không khóa kéo nào đăng nhập 48 giờ | `Disable-ScheduledTask` trên PC | nghỉ: người dùng thôi dùng `msi` 23/12/2026, task đã gỡ khỏi máy; `anhhao` vẫn kéo |
| Kéo bản giờ (MSI) (`Webdebit V7 Backup Pull Hourly`): kéo bản sao lưu giờ từ `hao` | PC `msi`, :35/:40/:45 từ 6 tới 22 giờ | không | sao lưu: check chung `webdebit kéo bản giờ` (không PC nào kéo 3 giờ trong ngày) | `Disable-ScheduledTask` trên PC | nghỉ: người dùng thôi dùng `msi` 23/12/2026, task đã gỡ khỏi máy; `anhhao` vẫn kéo |
| Máy Zalo (`ZaloAgent`): agent đọc Zalo/WeChat, đẩy gói lên `hao`. [spec](../specs/zalo-agent.md#triển-khai-agent-từ-bản-ghim-23112026) | PC `anhhao`, luôn chạy, đọc mỗi phút | không | Zalo: 7–20 giờ: im quá 15 phút, Zalo/WeChat chưa mở, Zalo đứng tin quá 90 phút, lỗi xử lý; cả ngày đêm: Zalo audit viewer không gắn được ảnh mới | `Disable-ScheduledTask ZaloAgent` trên `anhhao` | chạy |
| Giá WeChat (`Gia WeChat`): ghi GIA_WECHAT và điền booking | PC `anhhao`, mỗi giờ | không | máy PC và container: 7–20 giờ: task tắt, lỗi 2 lượt liền, quá 3 giờ không chạy; job còn ping healthchecks.io riêng | `Disable-ScheduledTask 'Gia WeChat'` trên `anhhao` | chạy |
| Giá WeChat: tóm tắt (`Gia WeChat Tom Tat`): tóm tắt giá qua Telegram | PC `anhhao`, 8:00 | không | máy PC và container: 7–20 giờ: task tắt, lỗi 2 lượt liền, quá 26 giờ không chạy | `Disable-ScheduledTask 'Gia WeChat Tom Tat'` trên `anhhao` | chạy |
| Máy Zalo bản PC mới (`ZaloAgentNewPC`): agent song song, đẩy vào gói `zalo-bundle-new-pc` mà web không đọc | PC `anhhao`, lúc đăng nhập | không | không ai | `Disable-ScheduledTask ZaloAgentNewPC` trên `anhhao` | nghỉ: người dùng cho nghỉ 9/12/2026, task đã Disable |
| Live-sync Zalo (`ZaloAuditWatchdog`): giữ live-sync và trang xem tin Zalo chạy | PC `anhhao`, lúc đăng nhập, luôn chạy | không | máy PC và container: 7–20 giờ: task tắt hay không chạy, lỗi 2 lượt liền | `Disable-ScheduledTask ZaloAuditWatchdog` trên `anhhao` | chạy |
| Báo tin sếp (`ZaloBossAlert`): báo khi sếp nhắn trong Zalo, đọc từ live-sync | PC `anhhao`, lúc đăng nhập, luôn chạy | không | máy PC và container: 7–20 giờ: task tắt hay không chạy, lỗi 2 lượt liền | `Disable-ScheduledTask ZaloBossAlert` trên `anhhao` | chạy |
| Đồng bộ bảo hiểm (Windows) (`WebDebitInsuranceSync`): `insurance_sync_job.py` từ checkout chính, song song với job bảo hiểm trên `hao` | PC `anhhao`, 15 phút | **có** | không ai | `Disable-ScheduledTask WebDebitInsuranceSync` trên `anhhao` | nghỉ: người dùng cho nghỉ 9/12/2026; task `Disable` 21:17 giờ VN cùng ngày, sau khi `msi` thôi đẩy giấy bảo hiểm (`BAO-HIEM-ZALO-01`) |
| Đối chiếu cont (`a48622ca3b1a`): đối chiếu cont định kỳ | PC `anhhao`, thứ Hai 8:45 | không | không ai | `hermes cron pause a48622ca3b1a` trên `anhhao` | nghỉ: lỗi đăng nhập Google từ 23/11; người dùng cho nghỉ 9/12/2026, job đã pause |
| Kéo bản sao (anhhao) (`Webdebit V7 Backup Pull`): kéo bản sao lưu ngày từ `hao` | PC `anhhao`, mỗi ngày 04:30–04:50 | không | sao lưu: check riêng của PC (kéo ngày không `PASS`); không khóa kéo nào đăng nhập 48 giờ | `Disable-ScheduledTask` trên PC | chạy |
| Kéo bản giờ (anhhao) (`Webdebit V7 Backup Pull Hourly`): kéo bản sao lưu giờ từ `hao` | PC `anhhao`, :35/:40/:45 từ 6 tới 22 giờ | không | sao lưu: check chung `webdebit kéo bản giờ` (không PC nào kéo 3 giờ trong ngày) | `Disable-ScheduledTask` trên PC | chạy |
| Diễn tập phục hồi (`Webdebit V7 Restore Drill`): giải mã bản mới nhất đã kéo, phục hồi vào PostgreSQL dùng một lần trong Docker, chạy checker; kết quả lên `hao` qua `/usr/local/sbin/webdebit-restore-report`. [`PHUC-HOI-THU-01`](decisions/phuc-hoi-thu-01.md) | PC `anhhao`, gọi mỗi ngày 12:15, chạy thật mỗi 7 ngày | không | sao lưu: lượt gần nhất hỏng; không lượt đạt trong 8 ngày | `Disable-ScheduledTask` trên PC | chạy |
| Workflow GitHub (`.github/workflows`): `Deploy hao`, `Tests`, `flaky-nightly`, Dependabot | GitHub, theo push, merge, lịch đêm | không | email GitHub: job đỏ | tắt workflow trên GitHub | chạy |
| Log sửa Sheet (`Apps Script`): Apps Script ghi mỗi lần sửa Sheet. [`SHEET-LOG-01`](decisions/sheet-log-01.md) | Google, mỗi lần sửa | không | tiền: không dòng mới 26 giờ | trong Apps Script | chạy |
<!-- v7_jobs: hết bảng -->

Ngoài danh sách (cùng máy nhưng không phục vụ web, không canh): Vaultwarden, `techies-bcm`, 9router, tailfleet, AdGuard, runner GitHub của repo khác, phần mềm và game cá nhân trên hai PC.

## Ai biết khi có chuyện

Máy canh trên `hao` (15 phút) gom phép kiểm thành nhóm, mỗi nhóm một check trên healthchecks.io: **tiền**, **lưới an toàn**,
**sao lưu**, **Zalo**, cộng check chính là **nhịp sống**; mỗi PC kéo một check riêng ([`CANH-BAO-01`](decisions/canh-bao-01.md)).
Nhóm **bản thử** (từ 9/12/2026) chưa có check riêng thì đi chung check sao lưu.
healthchecks.io chỉ gửi email khi check đổi trạng thái: check đang đỏ thì lỗi mới cùng nhóm không có email mới, xem trang của
check hoặc `journalctl -u v7-watchdog.service -n 5 -o cat`. Nghỉ dài muốn yên thì Pause check của nhóm ồn, không Pause nhịp sống.

Email DOWN của **nhịp sống** thường là `hao` mất điện hoặc mất mạng. `hao` là laptop không pin, mất điện là tắt hẳn: kiểm điện,
bấm nguồn. Máy lên lại thì các dịch vụ và timer tự chạy, PostgreSQL tự phục hồi. Lần 28/11/2026: máy tắt lúc 04:48, email DOWN
lúc 05:47, máy lên lại lúc 13:38; PostgreSQL phục hồi sạch, sao lưu và đối soát chạy tiếp ngay lượt kế.

Bản vá đêm (03:05–03:20) có thể tắt-bật PostgreSQL. API không đi theo PostgreSQL (unit chỉ `After=`, không `Requires=`): trong
lúc PostgreSQL tắt, sổ trả "Sổ tạm thời không truy cập được", PostgreSQL lên là hết, không cần bật lại API. Email "Web không
trả lời" mà máy vẫn lên thì xem `systemctl is-active v7-ledger-api` trước ([sự cố 9/12/2026](deploys/2026-12-09-api-dung-khi-nang-cap-postgresql.md)).

Không có email cho: khách cần xem, web đi trước Sheet, tab chưa tạo được sổ (đầu tab Việc cần làm); thông tin cty; Hermes ở PC
(tab Máy chạy). Tab **Máy chạy** trên web hiện trạng thái từng job trực tiếp.

## Dừng mọi máy ghi tiền

Theo thứ tự, trên `hao` (sudo); nhớ ghi nhật ký vào `docs/deploys/`:

1. Máy đối soát không còn ghi từ 1/12/2026 và mã gỡ 10/12/2026: `v7-reconcile-auto` chỉ so sổ web với booking, không cần dừng.
2. Sửa `/etc/systemd/system/v7-ledger-api.service.d/auto-sheet.conf` thành `Environment=WEBDEBIT_AUTO_SHEET=` (chép bản cũ ra
   trước), `systemctl daemon-reload`, `systemctl restart v7-ledger-api` — máy 15 phút trong API. Web vẫn mở, người vẫn bấm được.
   Máy canh sẽ báo nhóm tiền vì thiếu cờ: đúng ý. Dừng lâu thì thêm `WEBDEBIT_ALERT_AUTO_FLAGS=` (trống) vào `alert.env`,
   bật lại thì bỏ dòng đó.
3. Muốn chặn cả người bấm: `systemctl stop v7-ledger-api` (web tắt). Máy canh sẽ báo nhóm tiền: là đúng.
4. Ghi phí bảo hiểm: dưới `aohanh`, chép `crontab -l` ra file rồi `crontab -e` thêm `#` trước dòng `insurance_post.py`. Task Windows
   `WebDebitInsuranceSync` còn chạy thì cũng gọi bước ghi: `Disable-ScheduledTask` trên máy có Zalo. Máy canh báo bước ghi phí
   không có kết quả sau 45 phút: là đúng.

Bản chụp, so sổ với booking, sao lưu, máy canh, máy Zalo, bot không ghi tiền, để chạy. Bật lại theo thứ tự ngược.

## Đưa mã lên

Merge vào `main` → `Tests` xanh → `Deploy hao` đẩy gói theo [`scripts/deploy/release-paths.txt`](../scripts/deploy/release-paths.txt)
(chỉ file chạy thật, không migration/SQL/test) lên [bản thử](hao-auto-deploy.md#bản-thử-staging) trước, bản thử đạt mới lên
máy thật (cổng trên chính `hao` chặn cả release tay khi bản thử chưa chạy SHA đó, bật từ 9/12/2026 theo [`MIGRATION-BAN-THU-01`](decisions/migration-ban-thu-01.md)). Diff có migration, `.sql` hay loader thì job dừng: migration V7 áp bằng
`v7_migrate.py apply` theo [runbook](v7-deploy-runbook.md#bảng-ghi-migration-và-lệnh-áp-v7_migratepy-migration-ghi) (so SHA-256
với `git show <sha>:<đường dẫn>`, sao lưu, ghi bảng `sokhach.schema_migration` cùng giao dịch, checker), `v7_migrate.py status`
cho biết file nào chưa áp; rồi release tay bằng cùng danh sách. Thứ tự: áp lên DB bản thử (`--ban-thu`), release bản thử, áp
lên máy thật, release máy thật, cùng phiên ([migration với bản thử](hao-auto-deploy.md#migration-với-bản-thử)). Sao lưu chạy bản ghim: đổi
`v7_backup.py` thì ghim lại (B1 của runbook). Mọi việc tay trên `hao` có nhật ký trong [`deploys/`](deploys/).

Bản mới chỉ ở lại khi kiểm sống đạt và [bước đọc thử sổ](hao-auto-deploy.md#kiểm-sau-deploy-đọc-thử-và-bất-biến-sổ) đạt, trên
bản thử rồi trên máy thật; không thì `hao` tự quay lại bản trước và job đỏ, kèm mã chỗ hỏng. Bản thử hỏng mà cần đưa bản sửa
lên ngay: [sửa gấp](hao-auto-deploy.md#sửa-gấp-khi-bản-thử-hỏng).

## Khi `hao` chết

Dữ liệu: bản mới nhất mà một PC đã kéo, mã hóa `age`: bản giờ trong 6–22 giờ (mất tối đa khoảng 1 giờ 45 phút khi có PC
bật), ngoài giờ là bản ngày 02:40. Dựng lại theo [rebuild-hao.md](rebuild-hao.md) (diễn tập lõi 25/11/2026 trên máy trống:
khoảng 13 phút từ giải mã tới web đúng số; cả máy thật ước 2–3 giờ). Phần giải mã → DB đúng số → checker được diễn tập lại
mỗi tuần trên PC ([`PHUC-HOI-THU-01`](decisions/phuc-hoi-thu-01.md)). Từ 9/12/2026 có lưu WAL vào kho trên máy ([`WAL-PITR-01`](decisions/wal-pitr-01.md)),
từ 10/12/2026 thêm kho Cloudflare R2 ngoài máy (mã hóa trên `hao`): mất tối đa khoảng 5 phút và phục hồi được về một giờ cụ thể,
kể cả khi mất máy hay ổ ([L5 của runbook](v7-deploy-runbook.md#l5-phục-hồi-về-một-thời-điểm), nhánh PITR của [rebuild-hao.md](rebuild-hao.md)). Đường cuối là bản khóa 35 ngày trên R2, khóa kho của `hao`
không xóa được ([`BAN-SAO-KHOA-01`](decisions/ban-sao-khoa-01.md)), mất tối đa khoảng nửa ngày. Web là sổ chính thức từ 25/11/2026
([`WEB-CHINH-01`](decisions/web-chinh-01.md)). Tới hết 30/11 người nhập vẫn gõ Sheet: `hao` sập thì họ tiếp tục trên Sheet,
máy theo lại sau khi `hao` chạy. Từ 1/12/2026 web là nơi nhập duy nhất: phần sau bản đã kéo phải nhập lại tay. Ghi tạm
trong lúc dừng, nhập lại và tìm phần mất: [ghi-tam-khi-web-dung.md](ghi-tam-khi-web-dung.md)
([`GHI-TAM-01`](decisions/ghi-tam-01.md), chốt 4/12/2026, không diễn tập; E2 của [checklist chuyển hẳn](chuyen-han-checklist.md)).

## Nhìn ở đâu

| Cần | Lệnh hoặc chỗ |
| --- | --- |
| Máy canh thấy gì | `journalctl -u v7-watchdog.service -n 5 -o cat` |
| So sổ với booking | trang Máy chạy, khối Kiểm sổ với booking; `/var/lib/webdebit-sheet-sync/booking-web.json` |
| Máy 15 phút | `journalctl -u v7-ledger-api --since -1h \| grep "V7 máy"`; `/healthz` phần `inbox` |
| Sao lưu | `journalctl -u v7-backup-daily -n 1 -o cat`; `pull.log` trên PC |
| Diễn tập phục hồi | `restore-drill.log` cạnh bản đã kéo trên PC (bước hỏng, chi tiết); `sudo cat /var/lib/webdebit-restore-drill/<nhãn>.json` trên `hao` |
| Lưu WAL | `sudo -u postgres pgbackrest --stanza=main info`; `SELECT * FROM pg_stat_archiver`; log `/var/log/pgbackrest/`; `/var/lib/webdebit-wal/*.json` |
| Câu chậm (quá 2 giây), chờ khóa của sổ | `sudo grep -E "duration:\|still waiting" /var/log/postgresql/postgresql-18-main.log` (từ 8/12/2026, [nhật ký](deploys/2026-12-08-uu-tien-so-tren-hao.md)) |
| Release đang chạy | `cat /srv/v7/auto-releases/current/.release-sha`; tab Environments → hao trên GitHub |
