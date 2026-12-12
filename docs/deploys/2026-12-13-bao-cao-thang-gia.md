# Giá từng cont ở Báo cáo tháng (BAO-CAO-THANG-03) lên hao (13/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 17:52:48–17:54:14 UTC ngày 12/12/2026 (00:52–00:54 giờ VN ngày 13/12), ĐÃ KIỂM CHỨNG (bảng
dưới).** Người dùng chốt và bảo làm thật trong chat 12/12/2026. Claude làm theo [`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md)
và [runbook](../v7-deploy-runbook.md#giá-từng-cont-ở-báo-cáo-tháng-bao-cao-thang-03--nâng-db-đang-có). Không ghi tiền, không đổi
dữ liệu: chỉ thay hàm đọc `get_trip_month(date)` và thêm một dòng vào `sokhach.schema_migration` của mỗi DB.

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1011 (merge `9cb897fd`); release tay `9cb897fd` lên bản thử rồi máy thật. Trước đó: `1e072142` |
| Vì sao làm tay | `Deploy hao` của `9cb897fd` dừng ở cổng SQL (diff có migration), đúng thiết kế; lượt `workflow_run` sau đó xanh vì `hao` đã chạy SHA này |
| Migration | `2026-12-12-v7-bao-cao-thang-gia.sql`, SHA-256 `023be94bf1bb2280…` |
| Đối chiếu file | `git archive 9cb897fd cong-no-web-handoff/tools` lên `/srv/v7/migrate-9cb897fde4e0`; migration và `v7_catalog_manifest.json` (`7258562f5215eea1…`) trùng SHA-256 với commit |
| Phiên điều phối | Không còn phiên điều phối đang chạy để xin lượt ghi; không có lượt release hay `v7_migrate.py` nào khác đang chạy lúc bắt đầu |

## Kiểm trước

`v7_migrate.py status` trên `webdebit_v7` và `webdebit_v7_staging`: file mới "chưa áp"; bốn file `khong_ro` cũ như đã biết; không có
"ĐÃ SỬA" hay "KHÔNG CÒN FILE".

## Bản thử (17:52:48 UTC)

- `v7_migrate.py apply … --db webdebit_v7_staging --ban-thu`: mã 0, áp 227 ms, `CHECKER đạt` (gồm so catalog với bảng băm).
- `webdebit-release.sh staging deploy 9cb897fd`: `kiểm sau deploy ĐẠT`.

## DB thật (17:53–17:53:39 UTC)

- `--dry-run`: mã 0.
- `v7_migrate.py apply … --db webdebit_v7 --backup-dir /srv/v7/backup-20261213-bao-cao-thang-gia/truoc-gia`: mã 0.
  - Sao lưu đọc lại được: dump SHA-256 `573ae92a75e0893e…`.
  - Áp 236 ms; dòng ghi bảng cùng giao dịch (`applied_at` 17:53:39 UTC, `applied_by` `claude`).
  - `TỔNG KHÁCH trước/sau: trùng (257 sổ)`; chỉ số dòng `schema_migration` đổi.
  - `CHECKER đạt`.

## Release máy thật (17:54:04–17:54:14 UTC)

Gói `scripts/deploy/release-paths.txt` của `9cb897fd`, qua `webdebit-release.sh deploy` dưới `webdebit-deploy`.

- `auto-releases/current` và `.release-sha` = `9cb897fd`.
- `v7-ledger-api`, `v7-zalo-bot` active; API khởi động lại 17:54:10 UTC; `/healthz` 200; journal không có Traceback.
- Cảnh báo không dọn được vài release cũ có file của user khác (có từ trước).

## Kiểm sau triển khai (dữ liệu thật, chỉ đọc, chỉ đếm)

| Kiểm | Kết quả |
| --- | --- |
| SQL, giao dịch `READ ONLY` vai `sokhach_app`: mọi chuyến web của `get_trip_month` tháng 11 và 12/2026 so với dòng chuyến `get_ledger` của sổ đó (container, ngày, trạng thái, tháng nợ, đơn giá, phụ phí, thành tiền) | 639 chuyến (50 và 31 sổ), 0 lệch; 10 dòng sổ gốc tháng 11 có thành tiền |
| API `/api/v7/report/month` so với `/api/v7/month-customers` (số Tổng quan lọc tháng), từng sổ | Tháng 11: 47 khách, 45 bằng Tổng quan, 2 Phát sinh 0 (không có dòng ở Tổng quan), 0 lệch. Tháng 12: 30 khách, 13 bằng, 16 Phát sinh 0, 1 chủ hàng chưa có sổ web, 0 lệch |
| Chuyến web trong báo cáo có khóa giá | 363/363 (tháng 11), 173/173 (tháng 12); có thành tiền 354 và 52 (tháng 12 còn nhập giá dần) |
| Trang thật tháng 11: bung lần lượt cả 47 khách | Dòng "Phát sinh tháng" cuối bảng bằng cột Phát sinh ở hàng khách 47/47; 4 khách Phát sinh 0 ghi "–" ở hàng và "0" ở cuối bảng (cùng giá trị) |

## Dọn

`/srv/v7/migrate-9cb897fde4e0` đã xóa. Giữ `/srv/v7/backup-20261213-bao-cao-thang-gia/` (700, chủ `postgres`): bản sao lưu ngay
trước, `ap-ban-thu.log`, `dry-run.log`, `ap-that.log`.

## Rollback

- **DB:** `v7_migrate.py rollback 2026-12-12-v7-bao-cao-thang-gia.sql --db webdebit_v7 --backup-dir …` (và `--db
  webdebit_v7_staging`) trả hàm bản `BAO-CAO-THANG-01`.
- **Code:** `webdebit-release.sh deploy 1e0721427b982c28887ee7c345bc4a95e2830302`. Lùi DB thì lùi code cùng lúc (bảng băm hàm).

## Còn mở

- Người dùng tự đi hết trang trên `hao`.
