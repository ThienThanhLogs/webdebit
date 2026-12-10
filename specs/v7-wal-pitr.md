# Lưu WAL liên tục và phục hồi về một thời điểm (pgBackRest)

Trạng thái: ĐỀ XUẤT (Claude, 8/12/2026, [`WAL-PITR-01`](../docs/decisions/wal-pitr-01.md)); kho trên máy ĐÃ CÀI trên `hao` 9/12/2026
([nhật ký](../docs/deploys/2026-12-09-luu-wal.md)); kho R2 ĐÃ CÀI 10/12/2026, là kho 2 trên `hao`
([nhật ký](../docs/deploys/2026-12-10-wal-r2.md)).

## Đầu ra

- Cách cài trên `hao`: [runbook L1–L6](../docs/v7-deploy-runbook.md#lưu-wal-liên-tục--pgbackrest-wal-pitr-01)
  (gói `pgbackrest`, `/etc/pgbackrest.conf`, `conf.d/wal-archive.conf`, stanza `main`, timer `webdebit-pgbackrest-full`, `-diff`,
  `webdebit-wal-status`); nhánh PITR trong [rebuild-hao.md](../docs/rebuild-hao.md).
- `tools/webdebit-wal-status.sh`: cài tay thành `/usr/local/sbin/webdebit-wal-status`, chạy dưới `postgres`, ghi
  `/var/lib/webdebit-wal/archiver.json` và `info.json`.
- `tools/v7_wal_watch.py`, gọi từ máy canh (`v7_watchdog.py`, nhóm sao lưu, mục "lưu WAL").
- `tools/rehearse_wal_pitr.sh`: diễn tập trong Docker ở PC, không đụng `hao`.
- `/etc/pgbackrest.conf` vào gói cấu hình `v7-config` (`v7_backup.CONFIG_PATHS`).

## Đối chiếu với cái đang có

| Phần | Đang có | Thêm |
| --- | --- | --- |
| Dữ liệu | `pg_dump` giờ (6–22) và ngày, age, PC kéo; mất tối đa khoảng 1 giờ 45 phút | WAL mỗi tối đa 5 phút ra R2 (mã hóa trên `hao`) và `/srv/pgbackrest`; bản nền vật lý hằng đêm |
| Phục hồi | `pg_restore` vào DB mới (bước 14–17 của rebuild-hao.md), về giờ của bản | `pgbackrest restore` cả cụm, về cuối WAL hoặc một giờ bất kỳ trong khoảng 2 tuần |
| Kiểm | diễn tập phục hồi hằng tuần ([`PHUC-HOI-THU-01`](../docs/decisions/phuc-hoi-thu-01.md)) | `pgbackrest check`, `verify`; máy canh đọc trạng thái 15 phút một lần |
| Khóa | khóa age chỉ ở PC | khóa R2 và mật khẩu mã hóa kho ở `/etc/pgbackrest.conf` (640 `root:postgres`), gói cấu hình, trình quản lý mật khẩu của người dùng |
| `postgresql.conf` | `wal_level=replica`, `archive_mode=off` (đo 8/12/2026) | `archive_mode=on`, `archive_command` của pgBackRest, `archive_timeout=300`: khởi động lại một lần |

## Hành vi và bất biến

- Mất mạng hay R2 lỗi không dừng sổ: `archive-async`, hàng chờ tối đa 4 GiB rồi bỏ WAL cũ (chuỗi có lỗ, bản nền kế tiếp nối lại).
  Máy canh báo khi lỗi quá 30 phút hoặc chậm từ 8 đoạn (128 MB), trước khi hàng chờ đầy.
- Dữ liệu ra R2 luôn đã mã hóa `aes-256-cbc` trên `hao` (đối tượng bắt đầu `Salted__`); không có mật khẩu thì không đọc được.
- Máy canh không đọc khóa: chỉ đọc file trạng thái; file trạng thái không chứa khóa hay mật khẩu (`pgbackrest info` không in chúng).
- Nội dung báo chỉ có giờ, tên đoạn WAL, số kho, số đoạn, dòng đầu thông báo của pgBackRest (chỉ ký tự in được, tối đa 120).
- Chưa cài (thư mục trạng thái không có) thì máy canh im. Đêm không ghi gì không báo (không có đoạn mới không phải lỗi).
- Không đổi DB, role, quyền hay dữ liệu tiền. PITR đưa cả cụm về một giờ; không phục hồi đè `hao` đang chạy để lấy vài dòng.

## Tiêu chí nghiệm thu

- [x] `tests/test_v7_wal_watch.py`: chưa cài im; đêm không có đoạn mới im; tắt; lỗi ngắn tự lành; lỗi quá 30 phút; lỗi cũ hơn lần
  đẩy được; chưa đẩy đoạn nào; chậm qua ranh giới log, đổi timeline thì không đếm; file cũ, hỏng, giờ không múi; mật khẩu sai
  (thông báo nhiều dòng lẫn byte rác) cắt còn một dòng in được; kho lỗi, chưa có bản nền, bản nền cũ theo từng kho, lỗi checksum;
  `info.json` không được đọc lại; khuôn file như diễn tập thì im.
- [x] `tests/test_v7_watchdog.py`: mục "lưu WAL" vào nhóm sao lưu sau diễn tập phục hồi; module hỏng thành một dòng, không che
  mục khác; đọc thư mục theo `WEBDEBIT_WAL_STATUS_DIR`.
- [x] `tests/test_v7_backup_config.py`: `/etc/pgbackrest.conf` trong `CONFIG_PATHS`.
- [x] `tools/rehearse_wal_pitr.sh` trong Docker trên PC: mọi bước đạt (Bằng chứng).
- [x] Người dùng đồng ý đưa bản đã mã hóa lên R2 (10/12/2026); bucket và khóa tạo trên tài khoản của người dùng, người dùng tự dán
  khóa vào `hao`.
- [x] Kho trên máy: cài trên `hao` 9/12/2026 bản một kho, `check` đạt, bản full đầu, `pg_stat_archiver` không lỗi
  ([nhật ký](../docs/deploys/2026-12-09-luu-wal.md)). Máy canh lượt thật không báo lưu WAL: kiểm sau khi mã máy canh lên release.
- [x] Kho R2: cài trên `hao` 10/12/2026 là kho 2 (không cần khởi động lại): `pgbackrest check` đạt, bản full ở hai kho, máy canh
  không báo lưu WAL, phục hồi thật từ R2 ra cụm tạm đạt ([nhật ký](../docs/deploys/2026-12-10-wal-r2.md)).
- [ ] Sau khi cài: thêm PITR từ kho thật vào diễn tập hằng tuần (việc sau).

## Hoàn tác

Runbook L6: bỏ `conf.d/wal-archive.conf`, khởi động lại PostgreSQL (xin lượt), tắt ba timer, xóa `/var/lib/webdebit-wal` (máy canh
im). Kho R2 giữ tới khi người dùng xóa bucket. Revert PR không đụng dữ liệu.

## Bằng chứng

8/12/2026 23:29–23:31, PC (Docker Desktop), `bash cong-no-web-handoff/tools/rehearse_wal_pitr.sh`, dữ liệu giả, khóa và mật khẩu
sinh ngẫu nhiên cho lượt đó; dòng cuối `== XONG: mọi bước đạt`, mã thoát 0, không còn container, mạng hay volume nhãn
`codex.test=webdebit-wal-rehearsal`:

- Ảnh Ubuntu 26.04 (như `hao`): pgBackRest 2.58.0, PostgreSQL 18.7 (`hao` đang 18.6, cùng bản chính). S3 giả: SeaweedFS ghim
  theo digest, TLS tự ký, mạng Docker nội bộ (MinIO không kéo được ảnh hôm đó).
- `stanza-create`, `check` đạt; bản full: cụm thử 22,8 MB thành 2,7 MB mỗi kho, 9 giây mỗi kho.
- Mốc PITR giữa 1000 dòng trước và 500 dòng sau (cộng 10 dòng xóa sau mốc); chữ đánh dấu có trong `pg_wal`, không có trong dữ
  liệu của kho S3; 13 đoạn WAL trong kho 1 đều bắt đầu `Salted__`; mật khẩu sai: `info` báo `FormatError`, không đọc được kho.
- WAL: 77,2 MiB sinh ra, kho 1 nhận 22,8 MiB, kho 2 22,8 MiB (tỉ lệ 0,30). `hao` sinh khoảng 100 MB WAL mỗi ngày (đo 8/12/2026)
  thì kho 1 nhận khoảng 30 MB mỗi ngày cộng bản nền. Đoạn đóng vì `archive_timeout` lúc rảnh: khoảng 1 KB sau nén (đo tay cùng
  ngày).
- PITR từ kho 1 (S3 mã hóa) vào máy mới: 17 giây; 1000 dòng trước mốc, 0 dòng sau mốc, bảng tạo sau mốc chưa có, timeline 2.
- Phục hồi tới cuối từ kho 1 vào máy mới: 14 giây; số dòng hai bảng và tổng một cột giống máy nguồn.
- `webdebit-wal-status.sh` chạy dưới `postgres` ghi hai file không chứa khóa, mật khẩu kho; `v7_wal_watch.check` trên hai file đó
  trả `[]`.
- Đo tay trước đó cùng ngày: mật khẩu sai làm `info` thoát 0 mà thông báo của kho có byte rác nhiều dòng; từ đó máy canh cắt
  thông báo còn một dòng in được.
- Trên `hao` (chỉ đọc 8/12/2026): Ubuntu 26.04.1, `pgbackrest` 2.58.0-1 có trong kho apt (chưa cài), `wal-g` không có gói;
  `wal_level=replica`, `archive_mode=off`; `/srv` (LVM, khoảng 390 GB) cùng ổ HDD với `/`.
