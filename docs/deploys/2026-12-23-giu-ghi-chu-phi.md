# Sửa số ở ô cột phụ phí giữ ghi chú (GIU-GHI-CHU-PHI-01) lên hao (23/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 08:26–08:27 UTC ngày 23/12/2026 (15:26 giờ VN), CHƯA THỬ trên web thật: người dùng chọn bỏ bước đó.** Người dùng
duyệt cách sửa ("Fix on the server") và đã thử ở máy ("Yes, looks right") trong chat cùng ngày
([quyết định](../decisions/giu-ghi-chu-phi-01.md)). Claude làm theo [`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và
[runbook](../v7-deploy-runbook.md#áp-một-migration-v7).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1125 (merge `836974f7`); release tay lên bản thử rồi máy thật. Trước đó: `7b7ef308` |
| Vì sao làm tay | Diff có migration nên `Deploy hao` dừng ở bước kiểm diff, đúng thiết kế |
| Migration | `2026-12-23-v7-giu-ghi-chu-phi.sql`, SHA-256 `c1a1feae35b58421…`, trùng giữa commit và `hao`; thay thân một hàm `_change_trip_fees` |
| Kiểm trước | `v7_migrate.py status` hai DB chỉ có file này "chưa áp", bốn file cũ chưa ghi như đã biết; không có lượt nào khác đang chạy |
| Review | Phiên riêng đạt ở bản cuối `da41aecd` ([`SUA-LOI-01`](../decisions/sua-loi-01.md)); cây merge giống hệt bản đó |

## Triển khai

- **Bản thử:** áp 105 ms, `CHECKER đạt`; release `kiểm sau deploy ĐẠT`.
- **DB thật:** `--dry-run` mã 0; sao lưu đọc lại được (dump SHA-256 `58477dc389ca08e6…`); áp 90 ms; `TỔNG KHÁCH trước/sau: trùng (260 sổ)`;
  `CHECKER đạt`. Chỉ bảng ghi migration đổi số dòng.
- **Release máy thật:** `current` = `836974f7`; API active; `/healthz` 200; journal không có lỗi.

## Kiểm

| Kiểm | Kết quả |
| --- | --- |
| Đổi số một khoản có ghi chú ở cột riêng, trên bản thử, trong giao dịch rồi hủy | Trước migration: mất ghi chú. Sau: còn ghi chú, một khoản đúng số mới, nợ tăng đúng phần thêm |
| Dấu vân nợ từng tháng của 260 sổ, máy thật | Giống hệt trước và sau; không có sự kiện nào xen giữa hai lần đo |
| Khoản phụ phí còn hiệu lực / có ghi chú, máy thật | 2841 / 1200, trước và sau như nhau |
| Trang thật, chỉ cho đọc | Mở được với gói mới, không lỗi JS |

Phép thử trên bản thử lấy một khoản cho mỗi sổ hợp điều kiện (sổ không có VAT, một khoản cùng loại, có ghi chú, ở cột riêng); chỉ một sổ hợp. Ca nhiều khoản
cùng loại, dòng sổ gốc và sổ có VAT dựa vào harness và phiên review. Không sửa thử trên sổ thật.

## Bằng chứng và rollback

- `/srv/v7/backup-20261223-giu-ghi-chu-phi/` (dump ngay trước migration). Thư mục 700 trên `hao`, ngoài Git.
- Rollback: `2026-12-23-v7-giu-ghi-chu-phi.rollback.sql` trả thân hàm cũ, lùi code cùng lúc. Ghi chú đã giữ được vẫn còn; từ lúc lùi, sửa số ở ô
  cột lại làm mất ghi chú. Phải lùi file này trước khi lùi `2026-12-23-v7-vat-tung-khoan.sql`.

## Còn mở

- **Chưa ghi là đã sửa** ([`SUA-LOI-01`](../decisions/sua-loi-01.md) (3)). Tối 23/12/2026 người dùng thử trên web thật, nhưng bằng ghi chú ô
  (chuột phải, [`GHI-CHU-CHUYEN-01`](../decisions/ghi-chu-chuyen-01.md)); các khoản vừa gõ không có ghi chú riêng nên phép thử không chạm tới lỗi
  này. Người dùng đã xóa hết phần gõ thử, rồi chọn bỏ bước thử lại ("Skip the live test").
- Tới lúc đó chưa ai sửa số một khoản có ghi chú ở cột riêng trên máy thật. Lần đầu có người sửa thì xem Lịch sử: khoản mới phải mang ghi chú
  của khoản cũ, khi đó mới ghi là đã sửa.
