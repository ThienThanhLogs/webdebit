# Bảng ghi migration (MIGRATION-GHI) lên hao (9/12/2026)

**ĐÃ CHẠY trên `hao` lúc 17:28–17:33 UTC ngày 8/12/2026 (00:28–00:33 giờ VN ngày 9/12)**, sau khi PR merge qua merge queue,
ngoài giờ nhập. Theo [`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md#bảng-ghi-migration-và-lệnh-áp-v7_migratepy-migration-ghi)
mục "Đợt đầu: tạo bảng và ghi bù"; [quyết định](../decisions/migration-ghi.md) (cách làm ĐỀ XUẤT). Phiên điều phối giao việc và
cho lượt ghi `hao`; Claude tự merge và triển khai theo quyền thường trực của `DEPLOY-CLAUDE-01`.

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#919, merge `0aac7064` qua merge queue; release tay `0aac7064` (trước đó `8b737b3b`) |
| Migration | `2026-12-08-v7-bang-ghi-migration.sql`, SHA-256 `6ce6834c81b73058…` |
| Lệnh áp / checker / bảng băm | `v7_migrate.py` `0d16f1cc3d2b8807…`, `v7_post_deploy_check.sql` `7adb62fa185ea558…`, `v7_catalog_manifest.json` `058b95673fc4507c…` |
| Đối chiếu file | Bốn file trên `hao` (chép bằng `git archive 0aac7064 cong-no-web-handoff/tools`) trùng SHA-256 với commit merge |
| Ghi tiền | Không. Chỉ thêm bảng `sokhach.schema_migration` và 90 dòng của nó; tổng còn nợ từng sổ trước = sau |

## Kiểm trước

- Máy dev: `npm run check` (gồm pyright, trần số dòng) và `check-secrets` xanh; harness PostgreSQL 18.6 `--migration-test`
  86/87, `migration: pass` (gồm lệnh áp chạy thật trên DB vừa nâng); ca `7.02` đỏ chỉ trên Windows như các đợt trước. CI của PR
  và của merge queue xanh.
- Chỉ đọc trên `hao` trước khi ghi: chưa có bảng; checker với bảng băm của `main` trước PR xanh trên DB thật (catalog trùng repo).
- Bản sao trên `hao` (dump SHA-256 `1fb0f6af7829523b…`, khôi phục vào DB thử, khóa CONNECT như DB thật), chạy đúng lệnh của đợt:
  - `status` mã 1 (chưa có bảng); `apply --dry-run` không tạo bảng.
  - `apply` có sao lưu (đọc lại được), áp 157 ms, tổng khách trùng ở 255 sổ.
  - Checker đỏ chỉ ở view `v_vat_row_legacy`, đúng lệch do dump/khôi phục mà phiên sao lưu đang sửa (đợt trước cũng thấy). Mã 3 như thiết kế.
  - Ghi bù 89 file; `status` mã 0.
  - Ba phép từ chối mã 2: chạy lại file đã áp, chạy file không rõ, ghi bù lần hai.
  - `rollback` có sao lưu thì bỏ bảng. Đã xóa DB thử và hai bản sao lưu của nó.

## DB thật (17:30:01–17:30:39 UTC)

- Chỉ thêm bảng nên không dừng API.
- `status` mã 1 (chưa có bảng); `apply --dry-run` mã 0.
- `apply --backup-dir …/truoc-bang-ghi` mã 0:
  - sao lưu `v7_backup.backup()` rồi `verify()` (dump SHA-256 `eb0934fed88f1152…`);
  - áp 325 ms, dòng của chính file ghi cùng giao dịch (`applied_at` 17:30:21 UTC, `applied_by` `claude`);
  - `TỔNG KHÁCH trước/sau: trùng (255 sổ)`, chỉ số dòng bảng `schema_migration` đổi;
  - `CHECKER đạt` (gồm so catalog với bảng băm của `0aac7064`).
- `ghi-bu --dry-run` rồi `ghi-bu`: 89 dòng `before_table` trong một giao dịch, ghi chú là bằng chứng từng file (17:30:38 UTC).
- `status` mã 0. 94 file:
  - 1 đã áp, 89 có trước bảng;
  - 4 "chưa ghi, cũ hơn file đã ghi": `receivables-detail`, `sheet-conflict-date-booking`, `shipper-write-sync`,
    `legacy-receipt-delete`. Đây là danh sách `khong_ro`: không đủ bằng chứng đã chạy riêng, nên không ghi, không đoán.
- Từ chối đều mã 2:
  - `apply 2026-11-23-v7-so-gon.sql` → "đã áp (có trước bảng)";
  - `apply 2026-10-26-v7-receivables-detail.sql` → "cũ hơn file đã ghi mới nhất";
  - `ghi-bu` lần hai → "đã có dòng".
- Bảng: 90 dòng (89 `before_table`, 1 áp bằng lệnh).

## Release

`Deploy hao` của `0aac7064` dừng ở cổng SQL là chủ ý. Lúc release, `main` vẫn ở `0aac7064`.

- Release tay bằng gói `scripts/deploy/release-paths.txt` của commit đó, qua `webdebit-release.sh deploy` dưới `webdebit-deploy`.
- Kết quả `kiểm sau deploy ĐẠT`: `auto-releases/current` và `.release-sha` = `0aac7064`; `v7-ledger-api`, `v7-zalo-bot` active;
  `/healthz` 200; journal không có Traceback.
- Cảnh báo không dọn được vài release cũ có file của user khác (có từ trước).
- Đã xóa thư mục tạm `/srv/v7/migrate-0aac70641633`.

Bằng chứng ngoài Git: `/srv/v7/backup-20261208-bang-ghi-migration/` trên `hao` (thư mục 700, chủ `postgres`). Gồm dump bản
sao, sao lưu trước khi áp (`truoc-bang-ghi/`), `thu.log`, `ap.log`.

## Rollback

- **DB:** `v7_migrate.py rollback 2026-12-08-v7-bang-ghi-migration.sql --db webdebit_v7 --backup-dir …` bỏ bảng cùng mọi dòng
  (đã thử trên bản sao).
- **Code:** `webdebit-release.sh deploy 8b737b3b856b81c52740e7ee72b1d9c5cbc0ba60` (release trước). Lùi DB thì lùi code cùng lúc
  (bảng băm có ràng buộc của bảng). Chỉ lùi code thì DB thừa bảng và checker của release cũ báo lệch.

## Còn mở

- Từ đợt sau, migration V7 áp bằng `v7_migrate.py apply`, không `psql -f`. Migration mà phiên khác áp tay trước khi biết điều
  này thì ghi bằng `ghi-bu --list` với danh sách riêng, không chạy lại.
- `Deploy hao` chưa nhắc migration chưa áp. Gói release không có `migrations/`, nên `v7_migrate.py status` chạy từ
  `auto-releases/current` sẽ báo "KHÔNG CÒN FILE" cho mọi dòng. Muốn nhắc thì job phải chạy lệnh từ `git archive` của commit.
- Bốn file `khong_ro` nằm mãi ở trạng thái "chưa ghi, cũ hơn" nhưng không làm `status` khác 0. Chỉ ghi chúng khi có bằng chứng.
