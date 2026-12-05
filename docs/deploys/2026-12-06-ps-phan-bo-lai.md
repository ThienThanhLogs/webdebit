# Tách phụ phí theo PS phân bổ lại khi tiền tháng đổi, trần tiền một dòng (SOAT-TIEN-01) lên hao (6/12/2026)

**ĐÃ CHẠY trên `hao` lúc 21:25 UTC ngày 5/12/2026 (04:25 giờ VN ngày 6/12/2026)**, sau khi PR merge qua merge queue. Theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md) mục "Tách phụ phí theo PS phân bổ
lại khi tiền tháng đổi (SOAT-TIEN-01)"; quyết định [`SOAT-TIEN-01`](../decisions/soat-tien-01.md) (người dùng chốt 6/12/2026).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#851, merge `71ba2290` qua merge queue; release tay `71ba2290` (release trước `2e6cd25c`) |
| Migration | `2026-12-06-v7-ps-phan-bo-lai.sql`, SHA-256 `2624b41e827f8bc7…` (rollback `eff66f04817c3ea4…`), trùng commit merge và bản đã thử |
| Checker / bảng băm | `v7_post_deploy_check.sql` `d6562bb8f919552d…`, `v7_catalog_manifest.json` `e213a34614f7075b…` (commit merge) |
| Ghi tiền | Không. Chỉ thay hàm trong `_rewrite_trip_fees`; dữ liệu trước = sau; không gọi `rewrite_trip_fees` trên DB thật |

## Thử trên bản sao (21:15:22–21:15:32 UTC)

- Dump `webdebit_v7` (SHA-256 `f2e550606d1b60ff…`), khôi phục vào DB thử, `CONNECT` chỉ cho `v7_app`, `v7_loader` như DB thật, `ANALYZE`;
  áp migration hai lượt (chạy lại được); dấu vân tiền trùng trước/sau.
- Rollback trả đúng hàm cũ (md5 định nghĩa hàm trở về bản trước), áp lại được.
- Checker trên DB thử chỉ báo view `v_vat_row_legacy` lệch bảng băm, như các đợt trước (do dump/khôi phục); không hàm nào lệch.
  Đã xóa DB thử.
- Số đo trên bản sao (chỉ đếm): không sổ nào đang bật VAT cả dòng; không tháng nào có dòng phân bổ vượt tiền tháng; 1.760 lệnh
  `rewrite_trip_fees` đã ghi từ trước. Lỗi được sửa chưa để lại dấu vết trên dữ liệu thật.

## DB thật (21:25:14–21:25:16 UTC)

- Chỉ thay hàm nên không dừng API; không phiên nào khác đang chạy lúc bắt đầu. Trước khi chạy đã đối chiếu SHA-256 của
  migration, rollback, checker, bảng băm trong thư mục bằng chứng với commit merge: trùng cả bốn.
- Dump ngay trước (SHA-256 `414c58d8044491a2…`), áp với `ON_ERROR_STOP`: 1.024 ms.
- Dấu vân (số sổ, nợ theo tháng, tổng theo khách, event, version, chuyến, phiếu, dòng phân bổ, mốc, khóa idempotency) trùng
  trước/sau: tổng theo khách không đổi, không có ghi chen. Checker đạt (`OK catalog_manifest`). Hàm sau khi áp có nhánh phân bổ lại.

## Release

- Release tay `71ba2290` bằng gói `scripts/deploy/release-paths.txt` của commit merge qua `webdebit-release.sh deploy` dưới
  `webdebit-deploy`: `auto-releases/current` = `71ba2290`, API `active` lại lúc 21:25:28 UTC, `/healthz` 200. Journal 3 phút sau đó
  không có Traceback. Cảnh báo không dọn được vài release cũ có file của user khác (có từ trước).
- Bước 3 của runbook, gọi API từ PC qua tailnet với một sổ không tồn tại (không thể ghi): đơn giá vượt trần một đồng → 422
  `VND_TOO_LARGE`; đơn giá đúng bằng trần → qua bước kiểm số tiền, dừng ở `CUSTOMER_NOT_FOUND`.
- Lưới an toàn chạy thử (`v7_safety_net.py --dry-run`): `ok`, không vấn đề, catalog khớp.
- `Deploy hao` của `71ba2290` dừng ở cổng SQL là chủ ý (diff có migration và `v7_backend_functions.sql`).

Bằng chứng ngoài Git: `/srv/v7/backup-20261206-ps-phan-bo-lai/` trên `hao` (thư mục 700): dump bản sao và DB thật, dấu vân, số đo,
log áp, checker, kết quả lưới an toàn, kịch bản `thu.sh`, `ap.sh`, `do.sql`, `fp.sql`.

## Rollback

- **DB:** `2026-12-06-v7-ps-phan-bo-lai.rollback.sql` (trả hàm bản `MAY-PS-01`; đã thử trên bản sao).
- **Code:** `webdebit-release.sh deploy 2e6cd25c18963646dd22e09770a5fa17ff88e15d` (release trước). Lùi DB thì lùi code cùng lúc
  (bảng băm hàm); chỉ lùi code thì mất trần tiền một dòng và bảng băm của release cũ báo lệch một hàm.

## Còn mở

- Chưa có sổ thật nào bật VAT cả dòng, nên nhánh phân bổ lại mới chỉ được kiểm bằng harness PostgreSQL dữ liệu giả (ca
  `VAT-SO.03`), chưa chạy trên dữ liệu thật.
- Chưa bấm thử trên giao diện (gõ một số quá trần vào ô đơn giá để xem câu báo tại ô); phía máy chủ đã kiểm qua API như trên.
