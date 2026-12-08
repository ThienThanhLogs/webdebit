# Một tên chủ hàng nhiều sổ theo mặt hàng (TEN-MAT-HANG-01) lên hao (8/12/2026)

**ĐÃ CHẠY trên `hao` lúc 10:15 UTC (17:15 giờ VN) ngày 8/12/2026**, sau khi PR merge. Theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md) mục "Một tên chủ hàng nhiều sổ theo
mặt hàng (TEN-MAT-HANG-01)"; [quyết định](../decisions/ten-mat-hang-01.md).
Người dùng chốt trong chat 8/12/2026 ("Chốt, làm A + B"); Claude tự merge và triển khai theo quyền thường trực của
`DEPLOY-CLAUDE-01`.

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#907, merge `b314007b`; release tay `b314007b` (trước đó `fb5ffeb7`) |
| Migration | `2026-12-08-v7-ten-nhieu-so.sql`, SHA-256 `835a56a423d9ce43…` (rollback `7ae4e1fdd4ca74d6…`) |
| Checker / bảng băm | `v7_post_deploy_check.sql` `7f1ffdaf0e17fa79…`, `v7_catalog_manifest.json` `c80eede820b66e6e…` |
| Đối chiếu file | Bốn file trên `hao` trùng SHA-256 với commit merge trước khi áp |
| Ghi tiền | Không. Đổi khóa bảng tên booking từ `(name)` sang `(name, customer_id)` và thay hàm `set_booking_name`; dấu vân tiền và bảng tên trước = sau; không gọi lệnh ghi trên DB thật |

## Kiểm trước

- Máy dev: `npm run check` (môi trường ghim bản CI) và `check-secrets` xanh; harness PostgreSQL `--khach-web-only` và
  `--migration-test` có khối mới (áp hai lượt, rollback, kiểm khóa, áp lại; gán tên sổ khác mặt hàng, cùng mặt hàng bị từ chối);
  ca `7.02` đỏ chỉ trên Windows như các đợt trước. CI của PR xanh.
- Bản sao trên `hao` (dump SHA-256 `ddc54348f9ea41e4…`, khôi phục vào DB thử): áp ba lượt (chạy lại được), dấu vân trùng; checker
  chỉ báo view `v_vat_row_legacy` lệch bảng băm, như các đợt trước (do dump/khôi phục). Lệnh thử trên DB thử: gán tên của một sổ
  cho sổ khác mặt hàng thì phiên bản tăng 1 và tên ở hai sổ; gửi lại cùng khóa trả kết quả cũ; sổ cùng mặt hàng bị từ chối; bỏ tên
  ở sổ hai không đụng sổ đầu; mỗi lệnh dưới 25 ms. Rollback trả khóa `(name)`; còn tên ở hai sổ thì rollback dừng
  `BOOKING_NAME_SHARED`; áp lại sau rollback được. Đã xóa DB thử.

## DB thật (10:15:40–10:15:43 UTC)

- Đổi khóa và hàm trong một giao dịch nên không dừng API; không có phiên khác đang chạy lúc bắt đầu. Khóa `(name)` trước,
  `(name, customer_id)` sau.
- Dump ngay trước (SHA-256 `d80c7ed81a2906c4…`), đọc lại được (`pg_restore -l` 1129 mục), áp với `ON_ERROR_STOP`: 332 ms.
- Dấu vân (số sổ, nợ theo tháng, tổng theo khách, event, version, chuyến, phiếu, dòng phân bổ, mốc, khóa idempotency, bảng tên
  booking) trùng trước/sau: không có ghi chen. Checker đạt (`OK catalog_manifest`).

## Release

- `Deploy hao` của `b314007b` dừng ở cổng SQL là chủ ý. Release tay bằng gói `scripts/deploy/release-paths.txt` của commit merge
  qua `webdebit-release.sh deploy` dưới `webdebit-deploy`: `auto-releases/current` = `b314007b`, `.release-sha` đặt lúc 10:16 UTC,
  API `active`, `/healthz` 200, journal không có Traceback. Cảnh báo không dọn được vài release cũ có file của user khác (có từ
  trước).
- `POST /api/v7/admin/booking-names/remember` với thân sai trả 422 (kiểm thân trước DB, không ghi).

Bằng chứng ngoài Git: `/srv/v7/backup-20261208-ten-nhieu-so/` trên `hao` (thư mục 700): dump bản sao và DB thật, dấu vân, log áp,
checker, kịch bản `thu.sh`, `thu-lenh.sql`, `ap.sh`.

## Rollback

- **DB:** `2026-12-08-v7-ten-nhieu-so.rollback.sql` (trả khóa `(name)` và hàm cũ; đã thử trên bản sao). Dừng `BOOKING_NAME_SHARED`
  nếu đã có tên ở nhiều sổ: bỏ tên thừa trên web trước.
- **Code:** `webdebit-release.sh deploy fb5ffeb7408b6552f9b34c0a1bd55076d18fd123` (release trước). Lùi DB thì lùi code cùng lúc
  (bảng băm hàm); chỉ lùi code thì DB nhận thêm tên nhiều sổ mà code cũ không dùng, không hại.

## Còn mở

- Người dùng chưa bấm "Vào sổ, nhớ tên" trên dữ liệu thật; phần A (giữ chuyến khi booking đổi tên) chưa gặp ca thật sau triển khai.
- Dòng thêm tay trong file tên khách trên `hao` ([sửa tạm](2026-12-08-ten-khach-343.md)) còn giữ; bỏ được sau khi gán tên trên web.
