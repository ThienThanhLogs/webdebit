# Cảnh báo email khi máy công nợ lỗi hoặc dừng

Trạng thái: ĐÃ CHỐT (người dùng chọn email, 4/11/2026, [`CANH-BAO-01`](../docs/decisions/canh-bao-01.md))

## Đầu ra

- `tools/v7_watchdog.py`: kiểm tại chỗ, chỉ đọc, rồi báo về một check trên healthchecks.io. Có `--dry-run` và `--test-fail`.
- Timer `v7-watchdog` trên `hao`, 15 phút một lần, cả ngày. Link ping ở `/etc/webdebit/alert.env`, ngoài Git.
- Chủ sổ nhận email khi chuyển sang lỗi và khi hết lỗi. `hao` tắt thì email tới sau tối đa khoảng một giờ.

## Đối chiếu dữ liệu và code hiện có

| Kiểm | Lấy từ | Ngưỡng |
| --- | --- | --- |
| Web và DB | `GET /healthz` trên loopback, chạy `SELECT 1` qua đường psql của app | Khác 200 |
| Lượt đối soát còn mới | `checked_at`, `last_error` trong `reconcile.json` | Từ 10 tới 22 giờ VN quá 3 giờ, lúc nào cũng quá 14 giờ. Cùng luật với `reconcileOld` của tab Việc cần làm |
| Máy ghi có vấn đề | `customers[].reason` trong `reconcile.json` | `VERIFY_FAILED`; `WRITE_ERROR`, `CHECK_ERROR` trừ `STALE_LEDGER` (người vừa sửa sổ, lượt sau tính lại) |
| Log sửa Sheet | `edit_log` trong `reconcile.json` ([`SHEET-LOG-01`](../docs/decisions/sheet-log-01.md)) | `STALE`; `UNAVAILABLE` với mã 401, 403, 404. Hết giờ, lỗi 5xx của Google thì lượt sau tự lành, không báo |
| Bản chụp Sheet | Giờ sửa của `snapshot.json`, `prices.json`, `receipts.json`, `road.json`, `ps.json` | Quá 60 phút. Runner 15 phút một lần, lỗi lẻ tự lành (audit DevOps mục 14: 5 lần trong 2 ngày) |
| Nguồn booking còn chuyến mới (bổ sung 18/11/2026) | `rows[].event_date` của `snapshot.json` (chuyến biển) và `road.json` (chuyến bộ); câu báo nêu nguồn theo `runner.source`: file booking từ 2/12/2026, hoặc `CONT_NGUON`/`CONT_BO` khi quay lại | Không dòng nào mang ngày trong 3 ngày gần nhất kể cả hôm nay (`WEBDEBIT_ALERT_SOURCE_DAYS`). Bỏ qua ngày sau hôm nay và ô ngày hỏng. Đo từ 1/5/2026: hai nguồn chưa từng trống quá 2 ngày liền; Tết thì báo là đúng. Không áp cho bảng PS: chỉ giữ dòng có phí nên thưa (có lúc trống 85 ngày) |
| Tab tháng của file booking (bổ sung 2/12/2026) | `source.tabs` của `snapshot.json` khi `runner.source = booking` | Từ ngày 2 (giờ VN) không có tab nào máy đọc được là tháng hiện tại (`booking_file_source.month_key`). Tab tên khác dạng "THÁNG m/yyyy" bị bỏ qua mà không lỗi; dòng đầu tháng gõ vào tab tháng trước còn che phép kiểm 3 ngày ở trên |
| Bản sao ngoài máy còn được PC kéo (bổ sung 18/11/2026) | Dòng `Accepted publickey` của `sshd-session` trong journal, so dấu vân với `WEBDEBIT_OFFSITE_PULL_KEYS` ở `/etc/webdebit/alert.env` (ngoài Git). Unit máy canh có nhóm `systemd-journal` qua drop-in `doc-log-ssh.conf`, không cấp cho cả user `v7app` | Không khóa kéo nào đăng nhập quá 48 giờ (`WEBDEBIT_ALERT_OFFSITE_HOURS`), nêu giờ kéo cuối. Chưa khai khóa thì im; thiếu nhóm journal thì báo "không đọc được log SSH" chứ không báo nhầm "không PC nào kéo". Đăng nhập chưa chắc là kéo xong (`PASS` nằm ở `pull.log` của PC) |
| Hộp việc của API (bổ sung 18/11/2026) | Phần `inbox` của `GET /healthz`: `state`, `books`, `failed`, `failed_rounds`, `computed_age_seconds`, chỉ số đếm | `state` là `unavailable`; có sổ lỗi từ 2 lượt nền liền trở lên; chưa tính lại quá 90 phút. Web không trả lời thì im (phần web đã báo); API cũ chưa có phần này thì cũng im |
| Timer | `systemctl show`: đối soát, đồng bộ Sheet, giá Sheet, PS, 5 sao lưu (bản giờ ra ngoài `v7-backup-offsite-hourly` từ 25/11/2026) | Không `active` |
| Sao lưu | `Result` của service; `LastTriggerUSec` của timer | `Result` khác `success`; hourly quá 12 giờ, ba loại còn lại quá 26 giờ |
| Đĩa | `/`, `/srv`, `/var/lib/postgresql` | Dưới 10% trống |
| Ổ cứng (bổ sung 3/12/2026, nhóm sao lưu) | `/var/lib/webdebit-smart/<ổ>.json`: `smartctl --json -H -A -l error` do timer root `webdebit-smart` ghi mỗi giờ (máy canh không đọc thẳng ổ được: chạy dưới `v7app`, `PrivateDevices`). Mốc số đếm ở `/var/lib/v7-watchdog/smart.json` | `smart_status.passed` là `false` hoặc bit 3 của `exit_status`; bit 0–1 (không mở được ổ); thuộc tính 197 hay 198 khác 0, báo tới khi về 0; thuộc tính 5 hay `ata_smart_error_log.summary.count` lớn hơn mốc (chưa có mốc thì 0), báo 24 giờ kể từ lúc thấy tăng rồi tự hết để ổ đã thay vài sector mà vẫn ổn không làm nhóm sao lưu đỏ mãi; `local_time` cũ quá 3 giờ. Thư mục không có hay trống thì chưa cài: im |
| Diễn tập phục hồi (bổ sung 8/12/2026, nhóm sao lưu, [`PHUC-HOI-THU-01`](../docs/decisions/phuc-hoi-thu-01.md), [spec riêng](v7-phuc-hoi-thu.md)) | `/var/lib/webdebit-restore-drill/<nhãn PC>.json` do lệnh nhận `/usr/local/sbin/webdebit-restore-report` ghi (khóa SSH có lệnh bắt buộc, tối đa 4096 byte); `v7_restore_watch.py` kiểm khuôn: `format` 1, `label` bằng tên file, `status` PASS/FAIL/SKIP, `step` trong danh sách, giờ có múi | Lượt gần nhất (theo giờ, mọi PC) là FAIL: nêu bước, giờ, PC. Không PC nào có lượt đạt trong 8 ngày (`WEBDEBIT_ALERT_RESTORE_DAYS`): nêu lần đạt cuối và lần thử gần nhất; SKIP (Docker của PC tắt) không tự báo. File sai khuôn: "Không đọc được kết quả … của PC <nhãn>", không che PC khác. Thư mục không có hay trống thì chưa cài: im |
| Lưu WAL (bổ sung 8/12/2026, nhóm sao lưu, [`WAL-PITR-01`](../docs/decisions/wal-pitr-01.md), [spec riêng](v7-wal-pitr.md)) | `/var/lib/webdebit-wal/archiver.json` (một dòng `pg_stat_archiver`, `archive_mode`, đoạn WAL hiện tại) và `info.json` (`pgbackrest --output=json info`) do timer `webdebit-wal-status` dưới `postgres` ghi 15 phút một lần (máy canh chạy dưới `v7app`, không đọc được `/etc/pgbackrest.conf`) | `archive_mode` khác `on`; lần đẩy lỗi mới hơn lần đẩy được và lần đẩy được cuối quá 30 phút; đoạn hiện tại đi trước đoạn đã đẩy từ 8 đoạn cùng timeline; kho của một stanza báo mã khác 0 (dòng đầu thông báo, chỉ ký tự in được, tối đa 120); kho chưa có bản nền; bản nền mới nhất của một kho quá 26 giờ hay có lỗi checksum; `at` của archiver hay giờ sửa của `info.json` cũ quá 1 giờ; file hỏng, quá 1 MB, giờ không múi. Thư mục không có hay cả hai file không có thì chưa cài: im. Đêm không ghi gì (không có đoạn mới) không báo |
| Lưới an toàn (bổ sung 18/11/2026, [`LUOI-AN-TOAN-01`](../docs/decisions/luoi-an-toan-01.md)) | Hàm `sokhach.get_safety_net` qua `v7_app`, giao dịch chỉ đọc; mốc ở `/var/lib/v7-watchdog` | Phiếu thu chia không đủ, Tổng quan khác tổng các sổ, sổ đổi mà không qua lệnh, Lịch sử bị sửa. Chi tiết ở [spec riêng](v7-luoi-an-toan.md) |

Cấu hình trên healthchecks.io: một check, chu kỳ 15 phút, thời gian chờ 45 phút. Gói miễn phí có 20 check, giữ 100 sự kiện mỗi check. Đo trên `hao` 4/11/2026: gọi được ra ngoài qua HTTPS, chưa có dịch vụ gửi thư.

## Nguồn quyết định

- [`CANH-BAO-01`](../docs/decisions/canh-bao-01.md), [`MAY-DOI-SOAT-01`](../docs/decisions/may-doi-soat-01.md). Audit DevOps 31/10/2026 mục 2 và 14, ngoài Git.
- Hai phép kiểm bổ sung 18/11/2026 từ diễn tập sang tháng 12 trên bản sao (PC, Docker không mạng, giờ giả 30/11–3/12): (1) nguồn booking là tab gộp phía Sheet, tab tháng mới chưa vào tab gộp thì bản chụp vẫn mới mà không thêm chuyến, máy canh cũ không thấy; (2) bản chụp chuyến không đọc được làm hộp việc đánh lỗi mọi sổ, máy ngừng dán chuyến và ghi giá, bộ đếm lỗi tự ghi vẫn 0, máy canh cũ không thấy.

## Hành vi và bất biến

- Chỉ đọc. Không ghi DB. Từ 18/11/2026 chỉ ghi file mốc trong thư mục riêng của máy canh (`/var/lib/v7-watchdog`, systemd `StateDirectory`): của lưới an toàn, và từ 3/12/2026 của ổ cứng (`smart.json`); `--dry-run` không ghi các file đó.
- Một phép kiểm hỏng không che các phép kiểm khác: nó thành một dòng "Không kiểm được phần …".
- Nội dung gửi đi không có tên khách, số tiền. Link ping là bí mật: không in ra journal, không vào Git.
- Mạng chập chờn thì thử lại 3 lần. Vẫn không được thì thoát khác 0 và để dịch vụ tự báo khi quá giờ.
- Máy canh tự chết thì cũng không còn ping, nên vẫn có email.
- Không có link ping thì chỉ in ra journal, thoát 0.

## Tiêu chí nghiệm thu

- [x] `tests/test_v7_watchdog.py`: từng phép kiểm, lỗi lẻ không báo, đêm không tính là dừng, không lộ tên khách, thử lại khi mạng lỗi, không in link ping.
- [x] Bổ sung 18/11/2026: `tests/test_v7_watchdog.py` (nguồn trống theo từng nguồn, khoảng trống 2 ngày như dữ liệu thật không báo, ngày sau hôm nay và ô hỏng không che việc dừng; hộp việc: lỗi phải lặp 2 lượt, không đọc được bản chụp, nhịp nền dừng, thân của 503 vẫn đọc), `tests/test_v7_inbox.py` (đếm lượt lỗi liền, tự lành về 0, thiếu bản chụp thành `unavailable`), `tests/test_v7_api_healthz.py` (phần `inbox` chỉ có số đếm).
- [x] Bổ sung 18/11/2026: sau `Deploy hao` (bản `30f3abe`), `/healthz` có phần `inbox` (242 sổ, 0 lỗi) và một lượt máy canh thật trên `hao` ra `"ok": true` với hai phép kiểm mới.
- [x] Bổ sung 18/11/2026 (bản sao ngoài máy): `tests/test_v7_offsite_watch.py` (một PC kéo là đủ, khóa quản trị cùng PC không tính, thiếu nhóm journal nói rõ thay vì báo nhầm, không lộ IP hay khóa, đọc journal bỏ dòng hỏng). Chạy module trong sandbox của unit trên `hao` trước khi merge: ngưỡng 48 giờ im, ngưỡng 0 giờ báo đúng giờ kéo cuối.
- [ ] Chạy trên `hao` dưới `v7app`, trong sandbox của unit: mọi phép kiểm đọc được, kết quả "ổn" khớp thực tế.
- [x] Chủ sổ tạo check và đặt link ping lên `hao` (máy canh báo `configured`, 18/11/2026).
- [x] Bổ sung 23/11/2026 (audit vận hành O2, O4, O8): `tests/test_v7_watchdog.py` (nhóm về check riêng hay check chính, lưới an toàn chưa có check riêng thì theo tiền, check chính luôn có ping, mỗi check một ping mỗi lượt, `--test-fail` tới mọi check, link sai khuôn không gửi gì; chế độ `report`, cầu dao 40 khách phải giữ hai lượt, đọc đuôi sổ theo dõi), `tests/test_v7_offsite_pull.py` (PC ping sau `PASS`, `/fail` chỉ chữ `FAIL`, lỗi ping không đổi kết quả kéo, link không vào `pull.log`).
- [x] `--test-fail`: email tới hộp thư chủ sổ; lượt kế có email hết lỗi (23/11/2026, 5 check: [nhật ký](../docs/deploys/2026-11-23-van-hanh-canh-bao.md)).
- [x] Bổ sung 23/11/2026 (O4, hộp việc): `tests/test_v7_inbox.py` (lỗi máy theo lượt, đếm lượt liền, tự về 0, cờ đang bật, lần ghi cuối, chỉ giá trị đơn), `tests/test_v7_api_healthz.py` (đủ trường), `tests/test_v7_watchdog.py` (thiếu cờ, lỗi phải lặp hai lượt, API cũ im, cố ý tắt cờ thì sửa `WEBDEBIT_ALERT_AUTO_FLAGS`).
- [ ] Dừng thử: ngừng timer máy canh quá thời gian chờ thì có email, bật lại thì có email hết lỗi.
- [x] Bổ sung 3/12/2026 (ổ cứng): `tests/test_v7_smart_watch.py` (chưa cài thì im; ổ khỏe lấy mốc; ổ tự báo hỏng theo trạng thái hay bit thoát; sector đọc không được báo tới khi hết; số đếm tăng báo 24 giờ rồi tự hết, tăng tiếp báo lại từ mốc mới; không mở được ổ giữ mốc cũ; kết quả cũ; file hỏng không che ổ khác; `--dry-run` và thiếu thư mục mốc không ghi gì), `tests/test_v7_watchdog.py` (về nhóm sao lưu, module hỏng thành một dòng, `--dry-run` không ghi mốc).
- [x] Bổ sung 8/12/2026 (diễn tập phục hồi): `tests/test_v7_restore_watch.py` (chưa cài im, đạt gần im, hỏng nêu bước/giờ/PC, SKIP không báo khi đạt còn mới, 8 ngày không đạt, nhiều PC, file hỏng không che PC khác, không lộ số đếm), `tests/test_v7_watchdog.py` (về nhóm sao lưu, đọc thư mục theo biến môi trường).
- [ ] Bổ sung 8/12/2026: trên `hao`, một lượt thật từ PC ghi file kết quả; máy canh lượt thật không báo diễn tập phục hồi.
- [x] Bổ sung 8/12/2026 (lưu WAL): `tests/test_v7_wal_watch.py` (chưa cài im, đêm không có đoạn mới im, tắt, lỗi ngắn tự lành, lỗi quá 30 phút, lỗi cũ hơn lần đẩy được, chưa đẩy đoạn nào, chậm qua ranh giới log và đổi timeline, file cũ/hỏng/giờ không múi, mật khẩu sai cắt một dòng, kho lỗi/chưa có bản nền/bản nền cũ/lỗi checksum, `info.json` không được đọc lại), `tests/test_v7_watchdog.py` (về nhóm sao lưu sau diễn tập phục hồi, module hỏng thành một dòng, đọc thư mục theo `WEBDEBIT_WAL_STATUS_DIR`); `tools/rehearse_wal_pitr.sh` trong Docker: file trạng thái thật của pgBackRest 2.58 không chứa khóa và máy canh im.
- [ ] Bổ sung 8/12/2026: cài lưu WAL trên `hao` (chờ người dùng); máy canh lượt thật không báo lưu WAL.
- [x] Bổ sung 3/12/2026: trên `hao`, timer `webdebit-smart` ghi JSON đọc được; máy canh lượt thật không báo ổ cứng và có mốc; `--dry-run` với JSON giả báo hỏng ra đúng câu ([nhật ký](../docs/deploys/2026-12-03-canh-bao-o-cung.md)).
