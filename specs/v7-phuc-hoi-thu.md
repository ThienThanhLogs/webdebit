# Diễn tập phục hồi bản sao lưu hằng tuần

Trạng thái: ĐỀ XUẤT (Claude, 8/12/2026, [`PHUC-HOI-THU-01`](../docs/decisions/phuc-hoi-thu-01.md))

## Đầu ra

- `tools/v7_restore_drill.py` (PC kéo bản sao, Task Scheduler mỗi ngày): khi tới hạn thì phục hồi bản mới nhất PC đã kéo vào
  PostgreSQL 18.6 dùng một lần trong Docker, chạy checker sau triển khai, dọn sạch, ghi một dòng vào `restore-drill.log` cạnh bản
  đã kéo, gửi một dòng JSON lên `hao`.
- Lệnh nhận `/usr/local/sbin/webdebit-restore-report <nhãn>` trên `hao` (lệnh bắt buộc của một khóa SSH riêng): ghi
  `/var/lib/webdebit-restore-drill/<nhãn>.json`.
- `tools/v7_restore_watch.py`, gọi từ máy canh (`v7_watchdog.py`, nhóm sao lưu): báo khi lượt gần nhất hỏng hoặc 8 ngày không có
  lượt đạt.

## Đối chiếu dữ liệu và code hiện có

| Bước (`step`) | Dùng gì có sẵn | Hỏng khi |
| --- | --- | --- |
| `pick` | Tên bản như `v7_offsite_pull.py` kéo về: `v7-<ngày>-<giờ>.tar.age` ở `--pulled`, `v7-hourly-…` ở `--hourly` (mặc định `<pulled>\gio`), `v7-config-…` ở `--pulled`; mỗi bản có `.sha256` | Không có bản dữ liệu hay gói cấu hình kèm `.sha256` |
| `docker` | `docker info` | Docker không chạy: lượt là BỎ QUA (`SKIP`), chưa giải mã gì |
| `checksum` | Dòng `<hex>  <tên>` của `.sha256` | Hash khác, tên khác |
| `decrypt` | `age --decrypt -i <khóa age của PC>` vào `%TEMP%\webdebit-restore-drill-*` | Sai khóa, bản hỏng |
| `verify` | `v7_backup.verify` (SHA-256 từng file, cấu trúc `MANIFEST.json`), `v7_backup.verify_config`. Chỉ lấy `<stamp>/MANIFEST.json`, `<stamp>/sokhach.dump` từ tar dữ liệu; `globals.sql`, `databases.txt` từ gói cấu hình | Thiếu file, thừa thành viên lạ, hash lệch |
| `docker` (dựng) | Ảnh ghim của harness (`pg_v7_harness.IMAGE`, PostgreSQL 18.6), `--network none`, `--tmpfs /var/lib/postgresql`, nhãn `codex.test=webdebit-restore-drill`, trust; chờ dòng `PostgreSQL init process complete` rồi `pg_isready` | Không lên trong 120 giây |
| `globals` | `globals.sql` (`pg_dumpall --globals-only`) qua `psql`; bỏ qua đúng một lỗi `role "postgres" already exists` như rebuild-hao.md bước 14 | Lỗi khác |
| `database` | Dòng của DB V7 trong `databases.txt`: chủ, mã hóa, locale libc, quyền DB (`datacl`); `REVOKE ALL … FROM PUBLIC` rồi cấp lại đúng từng mục | Thiếu dòng, locale ngoài libc, quyền lạ |
| `restore` | `v7_backup.restore` (pg_restore, số dòng mọi bảng, tổng nợ từng khách so `MANIFEST.json`) | `MISMATCH`: log chỉ ghi số chỗ lệch, không id khách hay số tiền |
| `catalog` | `sokhach._catalog_manifest()` của DB vừa phục hồi so với `tools/v7_catalog_manifest.json` theo lịch sử `main` (cha thứ nhất, 400 lần đổi gần nhất); khớp ở lần đổi k thì checker là cha thứ nhất của lần đổi k−1 (k là mới nhất thì chính `main`) | Không bảng băm nào khớp: log nêu số và tên hàm/view lệch so bảng mới nhất |
| `checker` | `tools/v7_post_deploy_check.sql` của commit đó, `-v db_v7 loader_role manifest expect_customers` (số khách của `MANIFEST.json`) | Checker `ERROR`: log ghi dòng lỗi cuối |
| `cleanup` | `docker rm --force --volumes`, xóa thư mục giải mã | Còn sót: lượt đang đạt cũng thành hỏng |

Kết quả gửi lên `hao`: `{"format":1,"label","at","status","step","archive","backup_at","config","tables","customers",
"checker","seconds","last_pass"}`. Chỉ số đếm, tên bản, mã commit; không tên khách, số tiền, đường dẫn hay lỗi.

## Nguồn quyết định

- [`PHUC-HOI-THU-01`](../docs/decisions/phuc-hoi-thu-01.md) (ĐỀ XUẤT), [`CANH-BAO-01`](../docs/decisions/canh-bao-01.md) nhóm sao lưu.
- Đường phục hồi thật: [rebuild-hao.md](../docs/rebuild-hao.md) mục A và D; thử tay O5, K4 của
  [runbook](../docs/v7-deploy-runbook.md#o5-phục-hồi-thử-từ-bản-trên-pc-sau-khi-cài-và-hằng-tháng).

## Hành vi và bất biến

- Không chạm DB thật: container không mạng, dữ liệu trên tmpfs; mọi lệnh tới `hao` chỉ là một dòng JSON vào lệnh bắt buộc.
- Bản rõ chỉ ở `%TEMP%` của chủ máy trong lúc chạy; luôn xóa. Container và thư mục còn sót là lượt hỏng (`cleanup`).
- Tới hạn: lượt gần nhất hỏng, chưa có lượt đạt, hoặc lượt đạt gần nhất đã quá `--every-days` (7) trừ 12 giờ. BỎ QUA không ép
  chạy lại khi lượt đạt còn mới. `--force` chạy ngay.
- Mã thoát: 0 đạt, bỏ qua hay chưa tới hạn; 2 hỏng; 3 đạt mà không gửi được lên `hao`. Lệnh con không bật cửa sổ (`pythonw`,
  `CREATE_NO_WINDOW`).
- Máy canh: thư mục kết quả không có hay trống thì im (chưa cài). File quá 4096 byte, sai khuôn, nhãn khác tên file, giờ không
  múi giờ thì báo "Không đọc được kết quả … của PC <nhãn>" và không che PC khác. Lượt gần nhất (theo giờ, mọi PC) hỏng thì báo
  bước, giờ, PC. Không PC nào đạt trong 8 ngày (`WEBDEBIT_ALERT_RESTORE_DAYS`) thì báo lần đạt cuối và lần thử gần nhất.

## Tiêu chí nghiệm thu

- [x] `tests/test_v7_restore_drill.py` (lệnh giả, bản tar thật nhỏ): đạt trọn vòng; bản giờ mới hơn bản ngày; Docker tắt là BỎ
  QUA không giải mã; hash lệch; sai khóa; tar có thành viên lạ; globals lỗi; MANIFEST lệch chỉ ghi số đếm; chọn checker theo bảng
  băm; không bảng nào khớp; lỗi checker chỉ ở log PC; container sót thành hỏng; gửi lỗi thoát 3; lịch tới hạn; SQL tạo DB và quyền;
  ảnh ghim bằng ảnh của harness.
- [x] `tests/test_v7_restore_watch.py`: chưa cài im; đạt gần im; hỏng nêu bước, giờ, PC; BỎ QUA không báo khi đạt còn mới; 8 ngày
  không đạt; nhiều PC; lượt mới nhất theo giờ; file hỏng không che PC khác; không lộ số đếm.
- [x] `tests/test_v7_watchdog.py`: mục vào nhóm sao lưu; đọc thư mục theo `WEBDEBIT_RESTORE_DRILL_DIR`.
- [x] Docker thật trên PC (ảnh ghim, nhãn `codex.test`, khóa age của PC, bản giờ đã kéo 8/12/2026 22:00): giải mã, globals, tạo DB,
  nạp, so MANIFEST đạt; bước `catalog` HỎNG đúng (view `v_vat_row_legacy` lệch sau dump/restore, xem Bằng chứng); cùng bản mà
  chạy lại `CREATE OR REPLACE VIEW` của view đó sau khi nạp thì ĐẠT trọn (checker sau triển khai của `main` mới nhất). Container
  và thư mục giải mã không còn sau mỗi lượt.
- [x] `v7_backup.restore` chạy `ANALYZE` các schema vừa nạp trước khi đếm và cộng tổng nợ (9/12/2026): `test_v7_backup.py`
  (thứ tự gọi; Docker PostgreSQL 18: mọi bảng vừa nạp có `last_analyze`, schema có sẵn không bị đụng). Đo trên PC, bản giờ
  thật: câu tổng nợ mọi sổ 18,6 và 21,3 giây (chạy lại khi bộ đệm nóng 20,4) còn 6,1 và 9,8 giây, kết quả trùng.
- [x] Sửa SQL của view: migration `2026-12-09-v7-view-so-sanh-hang.sql` (chỉ cú pháp, khối cuối so kết quả trước/sau); harness
  `PHUC-HOI.01` so `pg_get_viewdef` của mọi view và cả bảng băm trước/sau `pg_dump -Fc` → `pg_restore` (9/12/2026).
- [x] Migration đó lên `hao`, rồi lượt thật trên PC: `PASS`, `reported`; máy canh trên `hao` không báo (9/12/2026,
  [nhật ký](../docs/deploys/2026-12-09-dien-tap-phuc-hoi.md)).

## Hoàn tác

`Disable-ScheduledTask -TaskName 'Webdebit V7 Restore Drill'` trên PC; trên `hao` xóa dòng khóa trong `authorized_keys`, lệnh nhận
và thư mục kết quả (thư mục không có thì máy canh im). Revert PR không đụng dữ liệu.

## Bằng chứng

- 8/12/2026 22:45 và 22:46, PC, dữ liệu thật (không gửi lên `hao`): `FAIL step=catalog … tables=37 customers=<số khách> … detail=catalog
  matches none of 19 manifests on refs/remotes/origin/main; newest differs: views 1 (v_vat_row_legacy)`. DB đang chạy trên `hao`
  (đọc lúc 22:45) khớp bảng băm mới nhất, nên lệch sinh ra ở dump/restore.
- Tái hiện không dữ liệu trên `postgres:18.6`: view có `JOIN b ON (b.x,b.y)=(a.x,a.y) AND b.s='active'` in ra `((… AND …) AND …)`;
  tạo lại view từ chính text đó thì in ra `(… AND … AND …)`, `pg_get_viewdef` khác. View có từ migration 30/11/2026.
- 22:52, cùng bản, chạy lại `CREATE OR REPLACE VIEW sokhach.v_vat_row_legacy` của `main` sau khi nạp: `PASS step=done …
  checker=0a97277a817e seconds=64`.
