# Cột phụ phí riêng của sổ (COT-PHU-PHI-03) lên hao (4/12/2026)

**ĐÃ CHẠY trên `hao` lúc 08:07 UTC (15:07 giờ VN) ngày 4/12/2026**, ngay sau khi PR merge qua merge queue. Làm theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md), mục "Cột riêng của sổ
(COT-PHU-PHI-03)". Xem thêm [quyết định](../decisions/cot-phu-phi-03.md) và
[spec](../../specs/v7-cot-phu-phi-chung.md#cột-riêng-của-sổ-cot-phu-phi-03).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#821, merge `3aaee188` qua merge queue; release tay `3aaee188` (release trước `fbd8ec4b`) |
| Migration | `2026-12-04-v7-cot-rieng-cua-so.sql`, SHA-256 `8860986f36343788…`; rollback `6945debb2adb968b…`. Trùng commit merge và trùng bản đã thử (không đổi từ `c4587a3`) |
| Checker / bảng băm | `v7_post_deploy_check.sql` `d6562bb8f919552d…`, `v7_catalog_manifest.json` `33ca51a0ca55fb3a…` (của commit merge) |
| Ghi tiền | Không. Migration thay bốn hàm và thêm lại `set_book_fee_columns`. Dòng phụ phí, tiền và version sổ không đổi |

## Đo chỉ đọc và thử trên bản sao (07:30 UTC)

Đo chỉ đọc trước khi áp:
- Bộ chung đúng bảy cột mặc định, giống sau [COT-PHU-PHI-02](2026-12-04-cot-phu-phi-chung.md).
- `fee_type_audit` có 4 dòng đổi bộ chung kể từ đợt đó, không có lần ngừng dùng nào.
- Bước dọn của migration xóa 0 dòng, vì không loại nào từng ở bộ chung mà nay đã rời.
- 4 dòng `book_fee_column` ngoài bộ chung, thuộc 3/254 sổ (mỗi sổ 1, 1 và 2 dòng), trở lại thành cột riêng. Đó là các loại Bảo hiểm,
  Cân hàng, Kiểm định, Local charge, đúng các cột đợt 02 đã chuyển vào cột Khác.
- Hàm `set_book_fee_columns` / `set_fee_columns` / `get_fee_type_overview` lúc đó: không/có/không có cột `own_books`.

Thử trên bản sao:
- Chuẩn bị: dump `webdebit_v7` (SHA-256 `0327dff1f316ea9c…`), khôi phục vào DB thử. `CONNECT` chỉ cấp cho `v7_app` và `v7_loader`,
  như DB thật. Chạy `ANALYZE`.
- Áp migration hai lượt (chạy lại được). Dấu vân trùng trước/sau.
- Đọc sổ: 3 sổ có cột riêng, tổng 4 cột. Ở một sổ có cột riêng, cột cuối là cột riêng, còn các cột đầu đúng bộ chung.
- Thêm một cột riêng cho một sổ chưa có cột riêng: ghi được, version sổ tăng 1. Gửi lại cùng khóa thì trả cùng kết quả. Sổ đọc được
  cột mới. `own_books` của loại đó tăng từ 1 lên 2. Lịch sử sổ ghi 1 dòng.
- Gửi một loại đang ở bộ chung làm cột riêng: bị chặn `FEE_COLUMNS_CHANGED`.
- Sau các lệnh, phần tiền của dấu vân vẫn trùng: nợ tháng, tổng khách, chuyến, phiếu, phân bổ. Chỉ event, version và khóa đổi, đúng
  như lệnh sổ.
- Rollback chạy được, sau đó áp lại được.
- Checker trên DB thử chỉ báo view `v_vat_row_legacy` lệch bảng băm, như các đợt trước (do dump và khôi phục). Đã xóa DB thử.

## DB thật (08:07:07–08:07:09 UTC)

- Lúc bắt đầu không phiên nào khác đang chạy lệnh.
- Dump ngay trước khi áp (SHA-256 `6fd4c24a4cda6846…`). Áp với `ON_ERROR_STOP` mất 144 ms, log không có lỗi.
- Dấu vân trùng trước/sau, nên không có ghi chen. Dấu vân gồm số sổ, nợ theo tháng, tổng theo khách, event, version, chuyến, phiếu,
  dòng phân bổ, mốc và khóa idempotency.
- Sau khi áp:
  - Ba hàm: có/có/có.
  - 4 cột riêng ở 3 sổ đọc được.
  - Không dòng nào bị dọn.
  - Checker đạt.

## Release

- Release tay `3aaee188` bằng gói `scripts/deploy/release-paths.txt` của commit merge, qua `webdebit-release.sh deploy` dưới user
  `webdebit-deploy`, khoảng 15 giây sau khi áp DB.
  - Lượt gọi đầu từ PowerShell hỏng trích dẫn: `sudo` báo cách dùng và không chạy gì. Lượt sau gọi bằng file `.sh` thì chạy được.
  - `auto-releases/current` = `3aaee188`. API `active` lại lúc 08:07:25 UTC, `/healthz` 200, journal không có Traceback.
  - Có cảnh báo không dọn được vài release cũ có file của user khác. Cảnh báo này có từ trước.
- Kiểm sau, bằng giao dịch chỉ đọc:
  - 3/254 sổ có cột riêng, tổng 4 cột.
  - Bộ chung giống nhau ở mọi sổ.
  - `get_fee_type_overview` trả 15 loại, tổng `own_books` = 4.
- Lưới an toàn `--dry-run`: `"ok": true`, không có mục nào, bảng băm `khớp`, 254 sổ. Không cần `--accept`, vì dữ liệu tiền không đổi.
- `Deploy hao` lượt push của `3aaee188` dừng ở cổng SQL, đúng chủ ý vì diff có migration và `.sql`. Lượt `workflow_run` sau đó xanh
  và không phát hành lại: API không khởi động lại, `current` vẫn là `3aaee188`.

Bằng chứng ngoài Git nằm ở `/srv/v7/backup-20261204-cot-rieng-cua-so/` trên `hao` (thư mục 700):
- dump bản sao và dump DB thật;
- dấu vân, số đo, log áp, log rollback thử, checker, kết quả lưới an toàn;
- kịch bản `thu.sh`, `thu-lenh.sql`, `ap.sh`, `sau.sh`.

## Rollback

- **DB:** chạy `2026-12-04-v7-cot-rieng-cua-so.rollback.sql`. Đã thử trên bản sao.
  - Bốn hàm trở về bản COT-PHU-PHI-02 (chỉ bộ chung) và `set_book_fee_columns` bị bỏ.
  - Dòng cột riêng còn trong `book_fee_column` nhưng không được đọc nữa.
  - Vì migration xóa 0 dòng, không có gì phải lấy lại từ dump.
- **Code:** `webdebit-release.sh deploy fbd8ec4b5f60ede1842dbe5bb6ccc66083dbeadc` (release trước). Lùi DB thì lùi code cùng lúc.

## Còn mở

- Chưa bấm thử trên giao diện thật. Các thao tác cần thử: mở một sổ có cột riêng, bấm tên cột gạch chân đứt rồi Esc; thêm cột cho một
  sổ thử rồi Hoàn tác; mở Quản trị › Loại phụ phí. Phía máy chủ đã kiểm bằng SQL chỉ đọc như trên.
- Người dùng tự đi hết luồng trên web là bước nghiệm thu của `UX-NEN-01`.
