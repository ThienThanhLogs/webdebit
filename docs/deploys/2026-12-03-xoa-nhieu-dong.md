# Xóa nhiều dòng và số nợ trước → sau (NUT-XOA-DONG-02) lên hao (3/12/2026)

**ĐÃ CHẠY trên `hao` lúc 11:36 UTC (18:36 giờ VN) ngày 3/12/2026**, sau khi PR merge qua merge queue. Theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md) mục "Xóa nhiều dòng và số nợ trước →
sau (NUT-XOA-DONG-02)"; [spec](../../specs/v7-xoa-dong-c.md). Phiên làm #782 thử xong trên bản sao nhưng không chạy được lệnh để
áp DB thật; phiên làm GIU-KET-NOI-01 (đang chờ release sau #782) nhận phần còn lại, hai phiên báo nhau trước khi làm.

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#782, merge `facb9e40` qua merge queue; release tay `facb9e40`, rồi `Deploy hao` theo SHA `0af28ba9` |
| Migration | `2026-12-03-v7-xoa-nhieu-dong.sql`, SHA-256 `f9c5a7d24ebea44d…` (rollback `268ea3651d8c90fa…`), trùng commit merge, `main` và bản đã thử |
| Checker / bảng băm | `v7_post_deploy_check.sql` `668f724c26a8…`, `v7_catalog_manifest.json` `c4006582defc…` (commit merge) |
| Ghi tiền | Không. Chỉ thêm hai hàm `delete_rows`, `preview_delete_rows`; dữ liệu trước = sau; không gọi `delete_rows` trên DB thật |

## Thử trên bản sao (10:44–10:46 UTC, phiên làm #782)

- Dump `webdebit_v7` (SHA-256 `a6430462519759c1…`), khôi phục vào DB thử, `CONNECT` chỉ cho `v7_app`, `v7_loader` như DB thật, `ANALYZE`; áp migration hai lượt (chạy lại
  được); dấu vân tiền trùng trước/sau.
- Lệnh thử trên một sổ của DB thử: xem trước xóa và xem trước hủy phiếu không ghi gì; số tháng đổi 2 (xóa) và 1 (hủy); xóa thật trên
  DB thử ra phiên bản mới; bảng và tổng khớp. Mọi cờ đều đúng.
- Rollback bỏ được hai hàm, áp lại được. Checker trên DB thử chỉ báo view `v_vat_row_legacy` lệch bảng băm, như các đợt trước (do
  dump/khôi phục). Đã xóa DB thử.
- Trước khi áp DB thật, phiên triển khai đọc lại các file kết quả trên `hao` và đối chiếu SHA-256 của migration, rollback, checker,
  bảng băm với commit merge.

## DB thật (11:36:43–11:36:45 UTC)

- Chỉ thêm hàm nên không dừng API; 1 phiên khác đang chạy lúc bắt đầu. Hai hàm chưa có trước, có sau.
- Dump ngay trước (SHA-256 `49b4b1fb69d5105a…`), áp với `ON_ERROR_STOP`: 173 ms.
- Dấu vân (số sổ, nợ theo tháng, tổng theo khách, event, version, chuyến, phiếu, dòng phân bổ, mốc, khóa idempotency) trùng
  trước/sau: không có ghi chen. Checker đạt (`OK catalog_manifest`).

## Release

- Release tay `facb9e40` bằng gói `scripts/deploy/release-paths.txt` của commit merge qua `webdebit-release.sh deploy` dưới
  `webdebit-deploy` (release trước `c02ab800`): `auto-releases/current` = `facb9e40`, API `active` lại lúc 11:37:12 UTC, dừng êm
  0,0 giây, hộp việc hiện kết quả lượt trước. Journal không có Traceback. Cảnh báo không dọn được vài release cũ có file của user
  khác (có từ trước).
- Bước 3 của runbook kiểm qua API thay vì bấm: `POST /api/v7/rows/delete/preview` cho một chuyến ở tháng mở của một sổ → 200,
  số 3 tháng trước → sau, phiên bản sổ đọc lại không đổi (không ghi).
- `Deploy hao` của `facb9e40`, `c5fecb1` (#786) và `0af28ba` (#787) dừng ở cổng SQL là chủ ý (bản đang chạy lúc đó `c02ab800`, diff
  có SQL). Sau release tay, chạy `Deploy hao` theo SHA `0af28ba` (diff từ `facb9e40` không có SQL): đạt, API `active` lúc 11:39:00
  UTC, dừng êm 0,8 giây.

Bằng chứng ngoài Git: `/srv/v7/backup-20261203-xoa-nhieu-dong/` trên `hao` (thư mục 700): dump bản sao và DB thật, dấu vân, log
áp, checker, kịch bản `thu.sh`, `thu-lenh.sql`, `ap.sh`.

## Rollback

- **DB:** `2026-12-03-v7-xoa-nhieu-dong.rollback.sql` (bỏ hai hàm; đã thử trên bản sao).
- **Code:** `webdebit-release.sh deploy c02ab800b72dc1e03b6fd14d4da3d0cfa983df8e` (release trước). Lùi DB thì lùi code cùng lúc
  (bảng băm hàm); chỉ lùi code thì DB thừa hàm, không hại.

## Còn mở

- Bấm thử trên giao diện (⋯ của một chuyến → "Xóa chuyến…" → hộp ra số trước → sau → "Thôi") chưa làm; phía máy chủ đã kiểm qua
  API như trên.
