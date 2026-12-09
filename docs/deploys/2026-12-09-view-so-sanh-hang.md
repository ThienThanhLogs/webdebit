# View giữ bảng băm sau phục hồi (PHUC-HOI-THU-01) lên hao (9/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 05:49:43–05:50:34 UTC ngày 9/12/2026 (12:49–12:50 giờ VN), ĐÃ KIỂM CHỨNG (bảng dưới).**
Người dùng bảo làm trong chat lúc 12:35 giờ VN. Claude làm theo [`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và
[runbook](../v7-deploy-runbook.md#view-giữ-bảng-băm-sau-phục-hồi-phuc-hoi-thu-01--nâng-db-đang-có). Không ghi tiền, không đổi
dữ liệu: chỉ viết lại một view và thêm một dòng vào `sokhach.schema_migration`.

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#927 (merge `d2321bf4`); release tay `97f7df07` (đầu `main`, gồm cả #926). Trước đó: `3cb703e6` |
| Vì sao làm tay | `Deploy hao` của `97f7df07` dừng ở cổng SQL (diff có migration), đúng thiết kế |
| Migration | `2026-12-09-v7-view-so-sanh-hang.sql`, SHA-256 `cb62c70b5a8f6980…` |
| Lệnh áp / checker / bảng băm | `v7_migrate.py` `0d16f1cc3d2b8807…`, `v7_post_deploy_check.sql` `7adb62fa185ea558…`, `v7_catalog_manifest.json` `a8974f7ed12428e1…` |
| Đối chiếu file | Bốn file trên `hao` (chép bằng `git archive 97f7df07 cong-no-web-handoff/tools`) trùng SHA-256 với commit |

## Kiểm trước

- `v7_migrate.py status` trên DB thật và DB bản thử: file mới "chưa áp", không có "ĐÃ SỬA" hay "KHÔNG CÒN FILE". `apply --dry-run`
  trên DB thật: mã 0.
- **Bản thử (`webdebit_v7_staging`) từ chối migration**, mã 2, giao dịch lùi: `permission denied to create temporary tables`.
  Migration chạy `CREATE TEMP TABLE` dưới `sokhach_owner`. DB thật cho mọi role quyền TEMP (`=T/postgres`), còn DB bản thử thì
  không. DB bản thử không đổi.
- **Bản sao DB thật** (`pg_dump -Fc` lúc 05:37 UTC, khôi phục vào `webdebit_v7_thu_view`, khóa CONNECT như DB thật):
  - `v7_migrate.py apply` có sao lưu: mã 0, áp 2277 ms, tổng khách trùng 255 sổ, checker đạt.
  - `v7_migrate.py rollback` bị từ chối hai lần ở bước sao lưu, chưa áp gì: `snapshot query failed/timed out`. Trên bản sao,
    câu tổng còn nợ 255 sổ (`get_ledger` từng sổ) mất 55–60 giây, đụng mức chờ 60 giây của `Snapshot.query`. Bản thử cũng khoảng
    60 giây; DB thật 17 giây. Không liên quan migration (bản thử chưa áp cũng chậm như vậy).
  - Vì vậy thử lùi bằng `psql -f` trực tiếp trên bản sao, không qua lệnh: checker trước khi lùi đạt; sau `rollback.sql` thì đỏ
    đúng `catalog differs from repo manifest: views (1): v_vat_row_legacy`; áp hai lượt (khối cuối mỗi lượt so kết quả view
    trước/sau) rồi checker đạt.
  - Đã xóa DB thử, dump và các bản sao lưu của nó.

## DB thật (05:49:43–05:50:25 UTC)

`v7_migrate.py apply … --db webdebit_v7 --by claude --backup-dir /srv/v7/backup-20261209-view-so-sanh-hang/truoc-view`: mã 0.

- Sao lưu rồi đọc lại: dump SHA-256 `05751d1670153a24…`.
- Áp 3973 ms, dòng ghi bảng cùng giao dịch (`applied_at` 05:50:06 UTC, `applied_by` `claude`).
- `TỔNG KHÁCH trước/sau: trùng (255 sổ)`; chỉ số dòng `schema_migration` đổi.
- `CHECKER đạt`, gồm so catalog với bảng băm của `97f7df07`.
- `CREATE OR REPLACE VIEW` khóa view chốc lát, không dừng API.

## Release (05:50:32 UTC)

Gói `scripts/deploy/release-paths.txt` của `97f7df07`, qua `webdebit-release.sh deploy` dưới `webdebit-deploy`. Cổng
`STAGING_CONF` chưa bật nên release tay lên thẳng máy thật.

- `auto-releases/current` và `.release-sha` = `97f7df07`.
- `v7-ledger-api`, `v7-zalo-bot` active; API khởi động lại 05:50:34 UTC.
- `/healthz` 200; journal không có Traceback.
- Cảnh báo không dọn được vài release cũ có file của user khác (có từ trước).

## Trùng việc với một phiên khác

Phiên viết #927 đang giữ lượt ghi `hao` do phiên điều phối cấp. Lượt áp này do người dùng giao thẳng trong chat, không qua phiên
điều phối, nên hai phiên chạy song song. Từ 05:50:22 tới 05:51:05 UTC, phiên #927 thử song song trên DB tạm
`thu_view_so_sanh_hang` và ghi vào cùng thư mục `/srv/v7/backup-20261209-view-so-sanh-hang/`:

- Các file của phiên đó: hai file migration, `fp.sql`, bảng băm, checker, `v7-truoc-thu.dump(.sha256)`, `ap-thu-*.log`,
  `rb-thu.log`, `checker-thu-*.log`, `fp-thu-*.txt`. Thư mục `truoc-view/` là của lượt áp thật.
- Kết quả thử: khôi phục xong thì checker đạt; `rollback.sql` thì lệch đúng `v_vat_row_legacy`; áp hai lần thì đạt; dấu vân tay
  tiền trùng. DB tạm đã xóa.
- Dump lấy lúc 05:50:25 UTC, sau lượt áp thật, nên đây không phải lượt thử trước.

Phiên đó xác nhận không chạy `v7_migrate.py apply` hay release. DB thật có đúng một dòng áp.

Từ nay mọi lần ghi `hao` đều xin lượt ở phiên điều phối trước, kể cả việc người dùng giao thẳng.

Bằng chứng ngoài Git: `/srv/v7/backup-20261209-view-so-sanh-hang/truoc-view/` trên `hao` (thư mục 700, chủ `postgres`).

## Rollback

- **DB:** `v7_migrate.py rollback 2026-12-09-v7-view-so-sanh-hang.sql --db webdebit_v7 --backup-dir …` trả view về so sánh hàng.
  Trên DB thật, câu tổng mất 17 giây, dưới mức chờ 60 giây.
- **Code:** `webdebit-release.sh deploy 3cb703e6eddd59256baefea4055f930f6a1e486d`. Lùi DB thì lùi code cùng lúc (bảng băm view).

## Còn mở

- **Bản thử chưa có migration.** Nó vẫn ở release `7e847c4d`, DB bản thử vẫn view cũ. Đợt làm mới 04:30 đêm nay chép DB thật
  (đã có migration) sang. DB bản thử thiếu quyền TEMP cho mọi role, khác DB thật. Migration nào dùng bảng tạm sẽ hỏng ở bản thử,
  dù đi theo cách (1) hay (2) ở [migration với bản thử](../hao-auto-deploy.md#migration-với-bản-thử). Script làm mới nên cấp như
  DB thật.
- **Mức chờ 60 giây mỗi câu của `Snapshot`.** DB thật 17 giây, còn dư. Nhưng trên bản sao vừa khôi phục, lệnh sao lưu và lệnh lùi
  quá giờ: diễn tập phục hồi và thử migration trên bản sao sẽ gặp lại.
