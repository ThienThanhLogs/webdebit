# Bỏ VAT của riêng một chuyến (VAT-MOT-CHUYEN-01) lên hao (25/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 07:17 UTC ngày 25/12/2026 (14:17 giờ VN), ĐÃ KIỂM CHỨNG (bảng dưới).** Người dùng đồng ý bản chạy ở máy và câu báo
sửa thêm sau review ([quyết định](../decisions/vat-mot-chuyen-01.md)); một phiên riêng đã review phần tính tiền trước khi merge. Claude làm theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md#áp-một-migration-v7).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1167 (merge `fa471c76`); release tay lên bản thử rồi máy thật. Trước đó: `dc2a5230` |
| Vì sao làm tay | Diff có migration nên `Deploy hao` dừng ở bước kiểm diff, đúng thiết kế |
| Migration | `2026-12-25-v7-vat-mot-chuyen.sql`, SHA-256 `09a4ef1dae0e3b06…`, trùng giữa commit và `hao` |
| Kiểm trước | `v7_migrate.py status` hai DB chỉ có file này "chưa áp"; không có lượt nào khác đang chạy |

## Triển khai

- **Bản thử:** áp 1.569 ms, `CHECKER đạt`; dấu vân mọi sổ trùng trước và sau; release `kiểm sau deploy ĐẠT`.
- **Thử ghi trên bản thử, trong một giao dịch rồi ROLLBACK:** 8 sổ có VAT, 17 chuyến web và 9 dòng sổ gốc. Mỗi lượt bỏ VAT thì nợ giảm đúng VAT của dòng đó,
  dòng khác giữ nguyên; tính lại thì sổ về y như cũ. Sau ROLLBACK còn 0 dòng.
- **DB thật:** `--dry-run` mã 0; sao lưu đọc lại được (dump SHA-256 `1b1537dbcd92fd84…`); áp 10.104 ms; `TỔNG KHÁCH trước/sau: trùng (261 sổ)`;
  `CHECKER đạt`. Chỉ đổi số dòng của bảng ghi migration và bảng mới `vat_skip_rev`.
- **Release máy thật:** xong 11 giây sau migration; API active; `/healthz` 200; journal không có lỗi.

Trong 10 giây áp máy thật có 8 giây `CREATE OR REPLACE VIEW v_charge_computed` chờ khóa vì có lượt đọc sổ đang chạy. `lock_timeout` là 10 giây, nên suýt phải làm lại;
hết giờ thì cả lượt tự hủy, không đổi gì.

## Kiểm sau khi áp

| Kiểm | Kết quả |
| --- | --- |
| Từng chuyến, nợ từng tháng, chuỗi tháng, từng dòng sổ gốc của mọi sổ, so dấu vân trước và sau | 261 sổ, lệch 0; không ai sửa sổ trong lúc đó |
| Web thật từ PC, chỉ đọc (chặn mọi lệnh ghi) | gói JS/CSS đúng bản vừa merge; 7 sổ có chuyến web tính VAT: chuột phải ở ô VAT và menu ⋯ đều có "Không tính VAT chuyến này"; không lỗi trang, không lệnh nào gửi đi |
| Tốc độ mở sổ nhiều chuyến web nhất, mã 79 (`get_ledger`, bản thử, xen kẽ hàm cũ và mới, 30 lượt mỗi bên) | khoảng 0,95 giây lên 1,1 giây |

## Bằng chứng và rollback

- `/srv/v7/backup-20261225-vat-mot-chuyen/` (dump ngay trước migration, dấu vân trước và sau). Thư mục 700 trên `hao`, ngoài Git.
- Lùi bằng `2026-12-25-v7-vat-mot-chuyen.rollback.sql` cùng lúc với code về `dc2a5230`. File này dừng với `VAT_SKIP_IN_USE` khi đã có chuyến từng bỏ VAT; khi đó
  sửa tiến.

## Còn mở

- Người nhập bỏ VAT thật một chuyến trên web để xác nhận luồng ghi; tới lúc viết chưa có lượt nào.
