# Tổng nợ cuối tháng cả công ty (TONG-NO-THANG-01) lên hao (8/12/2026)

**ĐÃ CHẠY trên `hao` lúc 11:14 UTC (18:14 giờ VN) ngày 8/12/2026**, sau khi PR merge qua merge queue. Theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md) mục "Tổng nợ cuối tháng cả công ty
(TONG-NO-THANG-01)"; [quyết định](../decisions/tong-no-thang-01.md).
Người dùng chốt làm trong chat 8/12/2026 ("Làm"); Claude tự merge và triển khai theo quyền thường trực của `DEPLOY-CLAUDE-01`.

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#909, merge `7d4cb37e` qua merge queue; release tay `7d4cb37e` (trước đó `b314007b`) |
| Migration | `2026-12-08-v7-tong-no-cuoi-thang.sql`, SHA-256 `da182438b332000f…` (rollback `7fd4f8e0fe319e23…`) |
| Checker / bảng băm | `v7_post_deploy_check.sql` `7adb62fa185ea558…`, `v7_catalog_manifest.json` `3e72ed2ea0b5d227…` |
| Đối chiếu file | Bốn file trên `hao` trùng SHA-256 với commit merge trước khi áp |
| Ghi tiền | Không. Chỉ thêm hàm đọc `get_month_end_totals`; dấu vân tiền trước = sau |

## Kiểm trước

- Máy dev: `npm run check` (môi trường ghim bản CI) và `check-secrets` xanh; harness PostgreSQL 18.6 `--migration-test`
  96/97, gồm case mới `TONG-NO-THANG.01`; ca `7.02` đỏ chỉ trên Windows như các đợt trước. CI của PR và của merge queue xanh.
- Bản sao trên `hao` (dump SHA-256 `baff427b42cee3cf…`, khôi phục vào DB thử): 255 sổ đang hoạt động; 36 tháng gần nhất, mọi
  tháng bằng tổng thanh tháng `get_ledger` của từng sổ (số dư ròng, nợ, trả dư, số khách) 36/36; đầu + phát sinh − đã thu = cuối
  36/36; 12 tháng mặc định trùng 12 tháng cuối của lần gọi 36 tháng; tháng hiện tại bằng thẻ Tổng nợ của `get_dashboard` (cả số
  khách). Áp hai lượt, rollback, áp lại không lỗi; dấu vân trùng; checker chỉ báo view `v_vat_row_legacy` lệch bảng băm, như các
  đợt trước (do dump/khôi phục). Gọi mặc định khoảng 0,3 s. Đã xóa DB thử.

## DB thật (11:14:39–11:14:42 UTC)

- Chỉ thêm hàm nên không dừng API; không có phiên khác đang chạy lúc bắt đầu. Hàm chưa có trước, có sau.
- Dump ngay trước (SHA-256 `a3d92e0bcbc4d515…`), đọc lại được (`pg_restore -l` 1129 mục), áp với `ON_ERROR_STOP`: 183 ms.
- Dấu vân (số sổ, nợ theo tháng, tổng theo khách, event, version, chuyến, phiếu, dòng phân bổ, mốc, khóa idempotency) trùng
  trước/sau: không có ghi chen. Checker đạt (`OK catalog_manifest`).

## Release và bot

- `Deploy hao` của `7d4cb37e` dừng ở cổng SQL là chủ ý. Release tay bằng gói `scripts/deploy/release-paths.txt` của commit merge
  qua `webdebit-release.sh deploy` dưới `webdebit-deploy`: `auto-releases/current` = `7d4cb37e`, `.release-sha` đặt, API và
  `v7-zalo-bot` khởi động lại, kiểm sống đạt, journal không có Traceback. Cảnh báo không dọn được vài release cũ có file của user
  khác (có từ trước).
- `GET /api/v7/month-end-totals` gọi từ PC (chỉ in số đếm): mặc định 200, 12 tháng tới tháng hiện tại; đầu + phát sinh − đã thu =
  cuối 12/12, tháng sau mở bằng tháng trước đóng 11/11, nợ + trả dư = số dư ròng 12/12; tháng hiện tại bằng thẻ Tổng nợ (cả số
  khách). Khoảng quá 36 tháng, tháng chưa tới, ngày giữa tháng, tham số lạ, tham số lặp đều trả 422.
- Cài lại Hermes web từ `7d4cb37e` (kỹ năng `tong-quan-no` đổi): hai container chạy, SOUL và config chép lại.
- Hỏi thử một câu "Vẽ biểu đồ tổng nợ cuối tháng 6 tháng gần đây" (chỉ đọc cấu trúc): bot gọi `no_cuoi_thang` rồi `dung_man`, ra
  biểu đồ `cot` 6 dòng (cột tháng, cột tiền), trả lời trong 8,5 s.

Bằng chứng ngoài Git: `/srv/v7/backup-20261208-tong-no-thang/` trên `hao` (thư mục 700): dump bản sao và DB thật, dấu vân, log
áp, checker, kịch bản `thu.sh`, `thu-lenh.sql`, `ap.sh`.

## Rollback

- **DB:** `2026-12-08-v7-tong-no-cuoi-thang.rollback.sql` (bỏ hàm; đã thử trên bản sao).
- **Code:** `webdebit-release.sh deploy b314007b79000a7e6c2ee660693e6177c5c67780` (release trước). Lùi DB thì lùi code cùng lúc
  (bảng băm hàm); chỉ lùi code thì DB thừa hàm, không hại.

## Còn mở

- Người dùng chưa tự hỏi câu tổng nợ cuối tháng trên web.
