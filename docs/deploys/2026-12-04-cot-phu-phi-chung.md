# Bộ cột phụ phí chung mọi sổ (COT-PHU-PHI-02) lên hao (4/12/2026)

**ĐÃ CHẠY trên `hao` lúc 06:03 UTC (13:03 giờ VN) ngày 4/12/2026**, ngay sau khi PR merge qua merge queue. Theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md) mục "Bộ cột phụ phí chung
(COT-PHU-PHI-02)"; [quyết định](../decisions/cot-phu-phi-02.md), [spec](../../specs/v7-cot-phu-phi-chung.md).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#809, merge `50a94f19` qua merge queue; release tay `50a94f19` (release trước `0ffaed9d`) |
| Migration | `2026-12-04-v7-cot-phu-phi-chung.sql`, SHA-256 `cd965e803b325506…` (rollback `8dc999ff8491fdb9…`), trùng commit merge và bản đã thử |
| Checker / bảng băm | `v7_post_deploy_check.sql` `35676ecbdf1465b4…`, `v7_catalog_manifest.json` `a5216637e06db970…` (commit merge) |
| Ghi tiền | Không. Thay hai hàm, thêm `set_fee_columns`, `get_fee_type_overview`, bỏ `set_book_fee_columns`; dòng phụ phí, tiền, version sổ không đổi |

## Đo chỉ đọc trước (05:54 UTC)

- Bộ chung (`fee_type.default_position`) đúng bảy cột mặc định: Lưu bãi, Ghép, Điện, Neo, Health + KĐ, Phí hủy, Sửa bill. Không
  loại ngừng dùng hay loại hệ thống nào có vị trí cột, nên câu `UPDATE` đầu migration không đổi dòng nào.
- 3/254 sổ có bộ `book_fee_column` khác bảy cột đó. Cả ba đều đủ bảy cột chung, chỉ khác thứ tự hoặc thêm cột. Cột thêm ngoài bộ
  chung, mỗi loại ở một sổ: Bảo hiểm, Cân hàng, Kiểm định, Local charge. Sau đợt này khoản của các loại đó hiện ở cột Khác của ba sổ
  (tiền không đổi); muốn có cột thì bấm **+ Cột phí** trên Sổ khách (áp cho mọi sổ).

## Thử trên bản sao (05:54 UTC)

- Dump `webdebit_v7` (SHA-256 `67c37eb040592166…`), khôi phục vào DB thử, `CONNECT` chỉ cho `v7_app`, `v7_loader` như DB thật,
  `ANALYZE`. Áp migration hai lượt (chạy lại được). Dấu vân tiền trùng trước/sau. Hàm `set_book_fee_columns` / `set_fee_columns` /
  `get_fee_type_overview`: trước có/không/không, sau không/có/có.
- Lệnh thử: bộ 7 cột; hai sổ (mã nhỏ nhất, lớn nhất) trả cùng `fee_columns`; tổng quan đọc được (15 loại, 0 lần đổi). Đảo hai cột
  đầu: ghi được, gửi lại cùng khóa trả cùng kết quả, sổ đọc bộ mới. Gửi bộ cũ đã khác: bị chặn `FEE_COLUMNS_CHANGED`. Lịch sử ghi
  1 dòng. Dấu vân tiền vẫn trùng sau khi đổi cột.
- Rollback trả ba hàm cũ, bỏ hai hàm mới; áp lại được. Checker trên DB thử chỉ báo view `v_vat_row_legacy` lệch bảng băm, như các
  đợt trước (do dump/khôi phục). Đã xóa DB thử.

## DB thật (06:03:15–06:03:19 UTC)

- Không phiên nào khác đang chạy lệnh lúc bắt đầu. Dump ngay trước (SHA-256 `0c5df98749cbd53b…`), áp với `ON_ERROR_STOP`: 177 ms.
- Dấu vân (số sổ, nợ theo tháng, tổng theo khách, event, version, chuyến, phiếu, dòng phân bổ, mốc, khóa idempotency) trùng
  trước/sau: không có ghi chen. Hàm sau: không/có/có. Checker đạt (`OK catalog_manifest`).

## Release

- Release tay `50a94f19` bằng gói `scripts/deploy/release-paths.txt` của commit merge qua `webdebit-release.sh deploy` dưới
  `webdebit-deploy`, 18 giây sau khi áp DB (lượt đầu lỗi do truyền cả dòng chú thích của file danh sách cho `git archive`, không gửi
  gì; lượt sau lọc dòng `#` như hướng dẫn trong file). `auto-releases/current` = `50a94f19`, API `active` lại lúc 06:03:34 UTC,
  `/healthz` 200, journal không có Traceback hay lỗi. Cảnh báo không dọn được vài release cũ có file của user khác (có từ trước).
- Kiểm sau (giao dịch chỉ đọc): hai sổ trả cùng bộ 7 cột; `get_fee_type_overview` 15 loại, 0 lần đổi. Gói release có ba file trang
  Loại phụ phí.
- Lưới an toàn `--dry-run`: `"ok": true`, không mục nào, bảng băm `khớp`, 254 sổ. Không cần `--accept`, vì dữ liệu không đổi.
- `Deploy hao` của `50a94f19` dừng ở cổng SQL là chủ ý (diff có migration và `.sql`). Các lượt sau so diff từ `50a94f19` nên tự
  qua cổng.

Bằng chứng ngoài Git: `/srv/v7/backup-20261204-cot-phu-phi-chung/` trên `hao` (thư mục 700): dump bản sao và DB thật, dấu vân, số
đo, log áp, checker, kịch bản `thu.sh`, `thu-lenh.sql`, `ap.sh`, `sau.sh`.

## Rollback

- **DB:** `2026-12-04-v7-cot-phu-phi-chung.rollback.sql` (trả `_fee_columns`, `_change_fee_type`, `set_book_fee_columns` cũ, bỏ
  hai hàm mới; mỗi sổ về bộ `book_fee_column` cũ; đã thử trên bản sao). Lần đổi cột ghi sau đợt này nằm ở `default_position` và
  `fee_type_audit`, không chép ngược vào `book_fee_column`.
- **Code:** `webdebit-release.sh deploy 0ffaed9d42a3dbabad5f0600d390c8c74e2d86bc` (release trước). Lùi DB thì lùi code cùng lúc.

## Còn mở

- Chưa bấm thử trên giao diện thật (bấm tên một cột rồi Esc, mở Quản trị › Loại phụ phí); phía máy chủ đã kiểm bằng SQL chỉ đọc
  như trên. Người dùng tự đi hết luồng trên web là bước nghiệm thu của `UX-NEN-01`.
