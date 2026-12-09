# Vận hành: cái gì chạy ở đâu

Trang một chỗ cho người lạ phải trông hệ thống (audit vận hành 23/11/2026, O11). Chi tiết cài từng phần ở
[runbook](v7-deploy-runbook.md); tự động deploy ở [hao-auto-deploy.md](hao-auto-deploy.md); dựng lại máy ở
[rebuild-hao.md](rebuild-hao.md). Trạng thái ghi theo 23/11/2026; timer, cảnh báo và sao lưu kiểm lại trên `hao` ngày
28/11/2026. Báo cáo cũ không là trạng thái hôm nay, kiểm lại trên máy.

## Máy và việc

`hao` là laptop cũ một ổ HDD trong tailnet, chạy PostgreSQL 18 (DB V7 và hai DB legacy), API, các máy theo Sheet, sao lưu và máy
canh. Người dùng mở web qua Tailscale Serve (cổng 8443 → API `127.0.0.1:8780`). Mã chạy từ `/srv/v7/auto-releases/current`
(symlink tới release theo SHA của `main`), trừ sao lưu chạy bản ghim `/opt/webdebit-backup`.

| Việc | Ở đâu, nhịp | Ghi tiền? | Ai biết khi nó dừng (check healthchecks.io) | Dừng bằng |
| --- | --- | --- | --- | --- |
| API + web (`v7-ledger-api`) | `hao`, luôn chạy | qua nút bấm của người dùng | tiền (`/healthz` không 200) | `systemctl stop v7-ledger-api` (web tắt hẳn) |
| API bản thử (`v7-ledger-api-staging`, [bản thử](hao-auto-deploy.md#bản-thử-staging)): mỗi lượt `Deploy hao` lên đây trước máy thật; DB `webdebit_v7_staging`, cổng 8781, Serve 8446; chỉ quản lý được vào; không máy 15 phút, không ra mạng | `hao`, luôn chạy | không (chỉ DB bản sao) | lượt `Deploy hao` kế tiếp đỏ ở bước bản thử (email GitHub), máy thật không đổi | `systemctl stop v7-ledger-api-staging` (lượt deploy sau dừng ở bước bản thử) |
| Làm mới DB bản thử (`v7-staging-refresh`): phục hồi bản sao lưu mới nhất vào `webdebit_v7_staging`, chép danh sách login (chỉ quản lý); bản thử có migration máy thật chưa có thì giữ DB cũ | `hao`, 04:30 | không | bản thử (chưa có check riêng thì chung check sao lưu): timer tắt, lượt lỗi (nêu bước theo mã), quá 26 giờ chưa làm mới được; bản thử vẫn chạy DB cũ | `systemctl disable --now v7-staging-refresh.timer` |
| Máy 15 phút trong API (dán chuyến, phí PS, chữ, tách phí; chép giá từ Sheet sổ nợ tắt từ 1/12/2026) | `hao`, nhịp nền mỗi phút, tính lại mỗi đợt bản chụp | **có** | tiền (hộp việc không tính được, cũ quá 90 phút, máy lỗi hai lượt liền, thiếu cờ) | bỏ cờ trong `WEBDEBIT_AUTO_SHEET` (drop-in `auto-sheet.conf` của API), `daemon-reload`, restart |
| So sổ web với booking (`v7-reconcile-auto --booking-only`; trước 1/12/2026 là máy đối soát Sheet) | `hao`, mỗi giờ :05 từ 7 tới 22 giờ | không | tiền (`booking-web.json` cũ hoặc lỗi) | `systemctl disable --now v7-reconcile-auto.timer` |
| Bản chụp CHAU_HAO (`webdebit-sheet-sync`, `-ps-snapshot`) | `hao`, 15 phút | không | tiền (file cũ quá 60 phút, nguồn booking trống 3 ngày, một lượt mất từ 10 dòng chuyến: web tạm không báo "Sheet đã xóa" cho các dòng đó, [spec](../specs/v7-sheet-contract.md#nguồn-mất-nhiều-dòng-cùng-lúc-không-báo-sheet-đã-xóa-2122026)) | `systemctl disable --now <tên>.timer` |
| Bản chụp giá, phiếu từ Sheet sổ nợ (`webdebit-sheet-prices`) | TẮT từ 1/12/2026 ([nhật ký](deploys/2026-12-01-tat-may-theo-sheet.md)) | — | không canh | service đã `mask` |
| Thông tin cty (`webdebit-company-info`), nút Làm mới (`.path`) | `hao`, mỗi giờ :20 / khi bấm | không | không ai (chỉ chữ trên trang) | `systemctl disable --now` |
| Sao lưu DB (`v7-backup-hourly`, `-daily`), gói cấu hình (`-config`), hộp chờ ngoài máy (`-offsite`, bản giờ `-offsite-hourly`) | `hao`, mỗi giờ 6–22 / 02:40 / 02:50 / 03:00 / :20 mỗi giờ 6–22 | không | sao lưu (timer tắt, lỗi, quá 12/26 giờ; đĩa dưới 10%) | `systemctl disable --now <tên>.timer` |
| Đọc SMART ổ cứng (`webdebit-smart`, script `/usr/local/sbin/webdebit-smart-read`, ghi `/var/lib/webdebit-smart`) | `hao`, mỗi giờ :50 | không | sao lưu (ổ tự báo hỏng, có sector đọc không được, sector đã thay hay lỗi của ổ tăng, kết quả cũ quá 3 giờ) | `systemctl disable --now webdebit-smart.timer` |
| PC kéo bản sao (`Webdebit V7 Backup Pull`, bản giờ `… Hourly`) | các PC, mỗi ngày 04:30/04:40/04:50; bản giờ :35/:40/:45 từ 6 tới 22 giờ | không | sao lưu (không khóa kéo nào đăng nhập 48 giờ), check riêng của từng PC (kéo ngày không `PASS`), check chung `webdebit kéo bản giờ` (không PC nào kéo bản giờ 3 giờ trong ngày) | `Disable-ScheduledTask` trên PC |
| Diễn tập phục hồi (`Webdebit V7 Restore Drill`, [`PHUC-HOI-THU-01`](decisions/phuc-hoi-thu-01.md)): giải mã bản mới nhất đã kéo, phục hồi vào PostgreSQL dùng một lần trong Docker, chạy checker; kết quả lên `hao` qua lệnh nhận `/usr/local/sbin/webdebit-restore-report`, ghi `/var/lib/webdebit-restore-drill` | PC kéo, gọi mỗi ngày 12:15, chạy thật mỗi 7 ngày (hỏng thì thử lại hôm sau) | không | sao lưu (lượt gần nhất hỏng; không lượt đạt trong 8 ngày) | CHƯA CÀI; `Disable-ScheduledTask` trên PC |
| Lưu WAL liên tục (pgBackRest, [`WAL-PITR-01`](decisions/wal-pitr-01.md), ĐỀ XUẤT): PostgreSQL đẩy từng đoạn WAL ra `/srv/pgbackrest` (kho R2 mã hóa thêm khi người dùng đồng ý); bản nền `webdebit-pgbackrest-full`, `-diff`; trạng thái cho máy canh `webdebit-wal-status` (ghi `/var/lib/webdebit-wal`) | `hao`, WAL tối đa 5 phút một lần; bản nền full Chủ nhật, diff Thứ 2–7, 04:00; trạng thái 15 phút | không | sao lưu (lưu WAL tắt; đẩy lỗi quá 30 phút; chậm từ 8 đoạn; kho lỗi; bản nền quá 26 giờ hay lỗi checksum; trạng thái cũ quá 1 giờ) | kho trên máy ĐÃ CÀI 9/12/2026 ([nhật ký](deploys/2026-12-09-luu-wal.md)), kho R2 chưa; tắt lưu WAL cần khởi động lại PostgreSQL ([L6 của runbook](v7-deploy-runbook.md#l6-theo-dõi-và-rollback)) |
| Lưới an toàn (bốn phép kiểm chỉ đọc trên sổ thật) | trong máy canh, 15 phút | không | lưới an toàn | không cần dừng; chấp nhận một phát hiện bằng `v7_safety_net.py --accept` |
| Máy Zalo (agent đọc Zalo/WeChat, đẩy gói lên `hao`) | PC `msi`, mỗi phút | không | Zalo (7–20 giờ: im quá 15 phút, Zalo/WeChat chưa mở, lỗi xử lý) | task `ZaloAgent` trên `msi` |
| Bot Zalo hỏi đáp (`v7-zalo-bot`, `v7-zalo-kenh`) | `hao` | không | Zalo | CHƯA CÀI |
| Giấy bảo hiểm Zalo → phí Bảo hiểm ([`BAO-HIEM-ZALO-01`](decisions/bao-hiem-zalo-01.md)): extension trong container `webdebit-zalo-web` tải PDF và đọc nhóm booking, cron nhập (OCR), cron ghi phí `insurance_post.py`, bước chép trạng thái cho máy canh `insurance_watch_copy.sh` | `hao`, dưới `aohanh`: extension luôn chạy, ghé nhóm booking 15 phút; nhập 5 phút; ghi phí 15 phút; chép 5 phút | **có** (phí Bảo hiểm, người làm `zalo-insurance`) | Zalo, cả ngày đêm (từ 9/12/2026): bước chép dừng 20 phút, nhóm bảo hiểm chưa mở 30 phút, bộ đọc booking không ghé 45 phút hay lỗi, bước nhập hay ghi phí không có kết quả hoặc lỗi | dòng `insurance_post.py` trong crontab của `aohanh` (ghi phí); cả job: ba dòng `webdebit-insurance` của crontab và `docker stop webdebit-zalo-web`, muốn máy canh im thì xóa `/srv/v7/insurance/watch` |
| Máy canh (`v7-watchdog`) | `hao`, 15 phút | không | **nhịp sống**: không ping 15 + 45 phút thì healthchecks.io gửi email | `systemctl disable --now v7-watchdog.timer`, rồi Pause mọi check |
| Log sửa Sheet (Apps Script) | Google | không | tiền (không dòng mới 26 giờ) | trong Apps Script |
| `Deploy hao`, `Tests`, `flaky-nightly`, Dependabot | GitHub | không | email GitHub khi job đỏ | tắt workflow trên GitHub |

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

1. Máy đối soát không còn ghi từ 1/12/2026 (chạy `--booking-only`). Đã lùi về `--fix` thì
   `systemctl disable --now v7-reconcile-auto.timer`.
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
mỗi tuần trên PC ([`PHUC-HOI-THU-01`](decisions/phuc-hoi-thu-01.md)). Từ 9/12/2026 có lưu WAL vào kho trên máy ([`WAL-PITR-01`](decisions/wal-pitr-01.md)):
ổ `/srv` còn thì mất tối đa khoảng 5 phút và phục hồi được về một giờ cụ thể ([L5 của runbook](v7-deploy-runbook.md#l5-phục-hồi-về-một-thời-điểm)). Web là sổ chính thức từ 25/11/2026
([`WEB-CHINH-01`](decisions/web-chinh-01.md)). Tới hết 30/11 người nhập vẫn gõ Sheet: `hao` sập thì họ tiếp tục trên Sheet,
máy theo lại sau khi `hao` chạy. Từ 1/12/2026 web là nơi nhập duy nhất: phần sau bản đã kéo phải nhập lại tay. Ghi tạm
trong lúc dừng, nhập lại và tìm phần mất: [ghi-tam-khi-web-dung.md](ghi-tam-khi-web-dung.md)
([`GHI-TAM-01`](decisions/ghi-tam-01.md), chốt 4/12/2026, không diễn tập; E2 của [checklist chuyển hẳn](chuyen-han-checklist.md)).

## Nhìn ở đâu

| Cần | Lệnh hoặc chỗ |
| --- | --- |
| Máy canh thấy gì | `journalctl -u v7-watchdog.service -n 5 -o cat` |
| Lượt đối soát | tab Việc cần làm; `/var/lib/webdebit-sheet-sync/reconcile.json`, `reconcile-log.jsonl` |
| Máy 15 phút | `journalctl -u v7-ledger-api --since -1h \| grep "V7 máy"`; `/healthz` phần `inbox` |
| Sao lưu | `journalctl -u v7-backup-daily -n 1 -o cat`; `pull.log` trên PC |
| Diễn tập phục hồi | `restore-drill.log` cạnh bản đã kéo trên PC (bước hỏng, chi tiết); `sudo cat /var/lib/webdebit-restore-drill/<nhãn>.json` trên `hao` |
| Lưu WAL | `sudo -u postgres pgbackrest --stanza=main info`; `SELECT * FROM pg_stat_archiver`; log `/var/log/pgbackrest/`; `/var/lib/webdebit-wal/*.json` |
| Câu chậm (quá 2 giây), chờ khóa của sổ | `sudo grep -E "duration:\|still waiting" /var/log/postgresql/postgresql-18-main.log` (từ 8/12/2026, [nhật ký](deploys/2026-12-08-uu-tien-so-tren-hao.md)) |
| Release đang chạy | `cat /srv/v7/auto-releases/current/.release-sha`; tab Environments → hao trên GitHub |
