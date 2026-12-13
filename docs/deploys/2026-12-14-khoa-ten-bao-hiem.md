# Khóa tên loại phụ phí Bảo hiểm (SOAT-TIEN-02) lên hao (14/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 17:12:23–17:13:38 UTC ngày 13/12/2026 (00:12–00:13 giờ VN ngày 14/12), ĐÃ KIỂM CHỨNG (bảng
dưới).** Người dùng chốt hướng A trong chat 13/12/2026 ([quyết định](../decisions/soat-tien-02.md)). Claude làm theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và
[runbook](../v7-deploy-runbook.md#khóa-tên-loại-phụ-phí-bảo-hiểm-soat-tien-02--nâng-db-đang-có). Không ghi tiền, không đổi dữ liệu:
chỉ thay hàm nội bộ `_change_fee_type` và thêm một dòng vào `sokhach.schema_migration` của mỗi DB.

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1015 (merge `b3437acc`); release tay `3bb1f001` (đầu `main`: thêm #1016, chỉ đổi file lời dặn, không file nào trong `release-paths.txt`) lên bản thử rồi máy thật. Trước đó: `3d0a5104` |
| Vì sao làm tay | `Deploy hao` của `b3437acc` (push và `workflow_run`) dừng ở cổng SQL, đúng thiết kế; lượt của `3bb1f001` cũng dừng vì diff tính từ `3d0a5104` |
| Migration | `2026-12-13-v7-khoa-ten-bao-hiem.sql`, SHA-256 `8de3ee66c56d1048…` |
| Đối chiếu file | `git archive 3bb1f001 cong-no-web-handoff/tools` lên `/srv/v7/migrate-3bb1f0018de9`; migration và `v7_catalog_manifest.json` (`c1d42e18a7acacce…`) trùng SHA-256 với commit |
| Phiên điều phối | Không có phiên điều phối đang chạy; không có `v7_migrate.py` hay `webdebit-release.sh` nào khác đang chạy lúc bắt đầu |

## Kiểm trước

`v7_migrate.py status` trên `webdebit_v7` và `webdebit_v7_staging`: file mới "chưa áp"; bốn file cũ "chưa ghi, cũ hơn file đã ghi"
như đã biết; không có "ĐÃ SỬA" hay "KHÔNG CÒN FILE". Cả hai DB: hàm chưa có `FEE_TYPE_NAME_LOCKED`, đúng một loại có `name_key`
"bảo hiểm".

## Bản thử (17:12:23–17:12:34 UTC)

- `v7_migrate.py apply … --db webdebit_v7_staging --ban-thu`: mã 0, áp 143 ms, `CHECKER đạt` (gồm so catalog với bảng băm).
- `webdebit-release.sh staging deploy 3bb1f001`: `kiểm sau deploy ĐẠT`.

## DB thật (17:13–17:13:24 UTC)

- `--dry-run`: mã 0.
- `v7_migrate.py apply … --db webdebit_v7 --backup-dir /srv/v7/backup-20261213-khoa-ten-bao-hiem/truoc-khoa-ten`: mã 0.
  - Sao lưu đọc lại được: dump SHA-256 `5813c4aef95b3b90…`.
  - Áp 240 ms; dòng ghi bảng cùng giao dịch.
  - `TỔNG KHÁCH trước/sau: trùng (257 sổ)`; chỉ số dòng `schema_migration` đổi.
  - `CHECKER đạt`.

## Release máy thật (17:13:27–17:13:38 UTC)

Gói `scripts/deploy/release-paths.txt` của `3bb1f001`, qua `webdebit-release.sh deploy` dưới `webdebit-deploy`.

- `auto-releases/current` và `.release-sha` = `3bb1f001`.
- `v7-ledger-api`, `v7-zalo-bot` active; API khởi động lại 17:13:33 UTC; `/healthz` 200; journal 10 phút không có Traceback.
- Cảnh báo không dọn được vài release cũ có file của user khác (có từ trước).

## Kiểm sau triển khai

| Kiểm | Kết quả |
| --- | --- |
| Hàm `_change_fee_type` có `FEE_TYPE_NAME_LOCKED` | Cả `webdebit_v7` và `webdebit_v7_staging` |
| Loại Bảo hiểm còn tên cũ | Cả hai DB: đúng một loại có `name_key` "bảo hiểm" |
| Bản thử, vai `sokhach_app`, mỗi lệnh trong giao dịch rồi `ROLLBACK`: đổi tên loại Bảo hiểm thành tên khác; đặt tên một loại khác là " bảo hiểm " | Cả hai: `FEE_TYPE_NAME_LOCKED`; số dòng `fee_type_audit` 4 trước, 4 sau; tên giữ nguyên |
| Mã đang chạy có câu báo của mã lỗi | `v7_api_tables.py` của release hiện hành có `FEE_TYPE_NAME_LOCKED` |

Máy thật không thử đổi tên (không cần chạm danh mục thật).

## Dọn

`/srv/v7/migrate-3bb1f0018de9` đã xóa. Giữ `/srv/v7/backup-20261213-khoa-ten-bao-hiem/` (700, chủ `postgres`): bản sao lưu ngay
trước, `ap-ban-thu.log`, `dry-run.log`, `ap-that.log`.

## Rollback

- **DB:** `v7_migrate.py rollback 2026-12-13-v7-khoa-ten-bao-hiem.sql --db webdebit_v7 --backup-dir …` (và `--db
  webdebit_v7_staging`) trả hàm bản `COT-PHU-PHI-03`.
- **Code:** `webdebit-release.sh deploy 3d0a5104fdecc55eb2571f8e54903da7a6c3a612`. Lùi DB thì lùi code cùng lúc (bảng băm hàm).
