# Chuyến có tiền cũng sang tháng theo Sheet booking (THEO-BOOKING-01) lên hao (26/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 10:10 UTC ngày 26/12/2026 (17:10 giờ VN), ĐÃ KIỂM CHỨNG (bảng dưới).** Người dùng xem bản chạy ở máy và cho lên web
([quyết định](../decisions/theo-booking-01.md)); một phiên riêng đã review phần đổi tiền trước khi merge. Claude làm theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md#áp-một-migration-v7).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1199 (merge `d9a63711`); release tay lên bản thử rồi máy thật. Trước đó: `cc6dec43` |
| Vì sao làm tay | Diff có migration nên `Deploy hao` dừng ở bước kiểm diff, đúng thiết kế |
| Migration | `2026-12-26-v7-theo-booking-co-tien.sql`, SHA-256 `199214dded4d7ccc…`, trùng giữa commit và `hao`; chỉ thay hàm `resolve_sheet_conflict` |
| Kiểm trước | `v7_migrate.py status` hai DB chỉ có file này "chưa áp"; các phiên khác dừng merge trong lúc làm |
| Đếm chuyến lượt đầu sẽ đổi ngày | 263 sổ, 0 chuyến, đếm hai lần (trước khi merge, ngay trước khi áp máy thật) |

Điều kiện (1) của `DEPLOY-CLAUDE-01`: `--migration-test` chạy đủ và xanh trên GitHub. Ở máy không chạy được nguyên lệnh vì Docker trên PC không trả lời; đã chạy cùng hàm
`check_migration` trên PostgreSQL 17 cài sẵn: phần nâng cả chuỗi migration, so catalog với bản khởi tạo mới và `v7_post_deploy_check.sql` đạt. Phần sau đó (thử công cụ
`v7_migrate.py`, thử loader) cần socket Unix nên ở máy không chạy, chỉ có kết quả trên GitHub.

## Triển khai

- **Bản thử:** áp 377 ms, `CHECKER đạt`; release `kiểm sau deploy ĐẠT`.
- **Thử ghi trên bản thử, mỗi lượt tự hoàn lại:** 60 chuyến có giá, mỗi chuyến chuyển tháng theo Sheet rồi so với người sửa ngày bằng tay. Nợ từng tháng, tổng nợ,
  VAT và phân bổ phiếu thu trùng cả 60; Phát sinh tháng cũ giảm đúng số ghi trong Lịch sử cả 60; 3 chuyến đổi tổng nợ vì hai tháng đặt VAT khác nhau. Sau cùng còn 0 dòng.
- **DB thật:** `--dry-run` mã 0; sao lưu đọc lại được (dump SHA-256 `7515dcae2d93f3dd…`); áp 167 ms; `TỔNG KHÁCH trước/sau: trùng (263 sổ)`; `CHECKER đạt`.
  Chỉ đổi số dòng của bảng ghi migration.
- **Release máy thật:** API chạy lại 10:10:26 UTC; `/healthz` 200; journal không có lỗi. Từ lúc bắt đầu sao lưu tới khi xong 53 giây.

Lần so đầu trên bản thử báo lệch 21 chuyến: phép so gồm cả `id` của dòng phân bổ, số này mỗi lần chạy một khác. Chạy lại đúng một lệnh hai lần cũng "lệch" đúng 21 chuyến đó;
bỏ `id` thì không trường nào khác. So hai bản `get_ledger` thì bỏ `receipts[].allocations[].id`.

## Kiểm sau khi áp

| Kiểm | Kết quả |
| --- | --- |
| Tổng nợ, Phát sinh, đã thu và nợ từng tháng, từng chuyến web, khóa tháng của mọi sổ, trước và sau release | 263 sổ, 1.107 chuyến web, lệch 0 |
| Lượt máy theo Sheet đầu tiên | xong 10:18:00 UTC trên bản chụp Sheet 10:15:14 UTC, 0 lỗi, không đổi chuyến nào, đúng như số đếm; so lại 263 sổ vẫn lệch 0; máy canh 10:17 UTC đạt 8/8, catalog khớp |
| Web thật từ PC, chỉ đọc | gói JS/CSS trùng bản vừa merge; mở 3 sổ ở hai khung, không lỗi |

## Bằng chứng và rollback

- `/srv/v7/backup-20261226-theo-booking-co-tien/` (dump ngay trước migration). Thư mục 700 trên `hao`, ngoài Git.
- Lùi bằng `2026-12-26-v7-theo-booking-co-tien.rollback.sql` cùng lúc với code về `cc6dec43`; chuyến đã sang tháng thì ở nguyên.

## Còn mở

- Chưa có chuyến có tiền nào đổi tháng theo Sheet trên web thật, nên dấu ở hai tháng mới thấy trên dữ liệu giả và phần tiền mới thử trên bản thử.
