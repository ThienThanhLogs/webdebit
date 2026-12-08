# Sửa dòng điều chỉnh cả tháng (SUA-DC-THANG-01) lên hao (8/12/2026)

**ĐÃ CHẠY trên `hao` lúc 08:29 UTC (15:29 giờ VN) ngày 8/12/2026**, sau khi PR merge qua merge queue. Theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md) mục "Sửa dòng điều chỉnh cả tháng
(SUA-DC-THANG-01)"; [quyết định](../decisions/sua-dc-thang-01.md).
Người dùng giao việc trong chat 8/12/2026 ("Thêm mục Sửa"); Claude tự merge và triển khai theo quyền thường trực của
`DEPLOY-CLAUDE-01`.

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#899, merge `f8cf9dbd` qua merge queue; release tay `f8cf9dbd` (trước đó `8b458b75`) |
| Migration | `2026-12-08-v7-sua-dieu-chinh-thang.sql`, SHA-256 `f1ac5aae4a3928d3…` (rollback `53ea74e93f5aaa4c…`) |
| Checker / bảng băm | `v7_post_deploy_check.sql` `7f1ffdaf0e17fa79…`, `v7_catalog_manifest.json` `4eb8c400844dc5cd…` |
| Đối chiếu file | Bốn file trên `hao` trùng SHA-256 với commit merge trước khi áp |
| Ghi tiền | Không. Chỉ thêm hàm `edit_month_adjustment`; dấu vân tiền trước = sau; không gọi hàm mới trên DB thật |

## Kiểm trước

- Máy dev: `npm run check` (môi trường ghim bản CI) và `check-secrets` xanh; harness PostgreSQL 18.6 `--migration-test`
  95/96, gồm case mới `SUA-DC-THANG.01`; ca `7.02` đỏ chỉ trên Windows như các đợt trước. CI của PR và của merge queue xanh.
- Bản sao trên `hao` (dump SHA-256 `18a78ce7a6a39143…`, khôi phục vào DB thử, `CONNECT` như DB thật): áp hai lượt (chạy lại
  được), dấu vân trùng; checker chỉ báo view `v_vat_row_legacy` lệch bảng băm, như các đợt trước (do dump/khôi phục).
  Lệnh thử trên một sổ của DB thử: thêm điều chỉnh rồi sửa, phiên bản tăng 3, tổng nợ đúng theo số mới, sổ hiện dòng mới và ẩn
  dòng cũ, Lịch sử `adjust_month`, `adjust_month_delete`, gửi lại cùng khóa trả kết quả cũ, phân bổ hợp lệ; lệnh sửa 64 ms.
  Rollback bỏ được hàm, áp lại được. Đã xóa DB thử.

## DB thật (08:29:37–08:29:39 UTC)

- Chỉ thêm hàm nên không dừng API; không có phiên khác đang chạy lúc bắt đầu. Hàm chưa có trước, có sau.
- Dump ngay trước (SHA-256 `e5faa41c0459b423…`), đọc lại được (`pg_restore -l` 1127 mục), áp với `ON_ERROR_STOP`: 265 ms.
- Dấu vân (số sổ, nợ theo tháng, tổng theo khách, event, version, chuyến, phiếu, dòng phân bổ, mốc, khóa idempotency) trùng
  trước/sau: không có ghi chen. Checker đạt (`OK catalog_manifest`).

## Release

- `Deploy hao` của `f8cf9dbd` dừng ở cổng SQL là chủ ý. Release tay bằng gói `scripts/deploy/release-paths.txt` của commit merge
  qua `webdebit-release.sh deploy` dưới `webdebit-deploy`: `auto-releases/current` = `f8cf9dbd`, `.release-sha` đặt, API `active`,
  `/healthz` 200, journal không có Traceback. Cảnh báo không dọn được vài release cũ có file của user khác (có từ trước).
- Trang thật tải gói có mục mới; `POST /api/v7/months/adjust/edit` với thân sai trả 422 (kiểm thân trước DB, không ghi).
- Bước 2 runbook trên một sổ có dòng điều chỉnh ở tháng mở: ⋯ có "Sửa điều chỉnh…" và "Xóa điều chỉnh…", cả hai bấm được;
  "Sửa" mở dòng nhập điền sẵn, dòng gốc ẩn, tiêu điểm ở ô số; Esc trả dòng và tiêu điểm về ⋯; không có lệnh ghi nào.

Bằng chứng ngoài Git: `/srv/v7/backup-20261208-sua-dc-thang/` trên `hao` (thư mục 700): dump bản sao và DB thật, dấu vân, log
áp, checker, kịch bản `thu.sh`, `thu-lenh.sql`, `ap.sh`.

## Rollback

- **DB:** `2026-12-08-v7-sua-dieu-chinh-thang.rollback.sql` (bỏ hàm; đã thử trên bản sao).
- **Code:** `webdebit-release.sh deploy 8b458b757ea0f7ce713f5536a15f1320363d639a` (release trước). Lùi DB thì lùi code cùng lúc
  (bảng băm hàm); chỉ lùi code thì DB thừa hàm, không hại.

## Còn mở

- Người dùng chưa tự sửa một dòng thật trên web.
