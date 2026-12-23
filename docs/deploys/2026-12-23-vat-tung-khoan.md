# VAT của sổ theo từng tháng, từng khoản, 8% hoặc 10% (VAT-SO-03) lên hao (23/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 08:09 UTC ngày 23/12/2026 (15:09 giờ VN), ĐÃ KIỂM CHỨNG (bảng dưới).** Người dùng xem bản chạy ở máy rồi giao
đưa lên web trong chat cùng ngày ([quyết định](../decisions/vat-so-03.md)). Phần SQL tiền được phiên điều phối review riêng trước khi merge. Claude
làm theo [`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md#áp-một-migration-v7).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1123 (merge `7b7ef308`); release tay lên bản thử rồi máy thật. Trước đó: `db596467` |
| Vì sao làm tay | Diff có migration nên `Deploy hao` dừng ở bước kiểm diff, đúng thiết kế |
| Migration | `2026-12-23-v7-vat-tung-khoan.sql`, SHA-256 `dcbdd66279ec2fb2…`, trùng giữa commit và `hao` |
| Kiểm trước | `v7_migrate.py status` hai DB chỉ có file này "chưa áp", bốn file cũ chưa ghi như đã biết; không có lượt nào khác đang chạy |

## Triển khai

- **Bản thử:** áp 1.008 ms, `CHECKER đạt`; release `kiểm sau deploy ĐẠT`; mở hộp VAT ở 8 sổ, không lỗi.
- **DB thật:** `--dry-run` mã 0; sao lưu đọc lại được (dump SHA-256 `8a804ac5450c5745…`); áp 1.284 ms; `TỔNG KHÁCH trước/sau: trùng (260 sổ)`;
  `CHECKER đạt`. Chỉ đổi số dòng của bảng ghi migration.
- **Release máy thật:** xong 14 giây sau migration; API active; `/healthz` 200; journal không có lỗi.
- **Bot Hỏi đáp:** khởi động lại container Hermes web để đọc câu mới về VAT; ba thư mục `scripts/hermes-*` không đổi từ bản đang cài nên không gói lại.

## Kiểm trên web thật (chỉ đọc)

| Kiểm | Kết quả |
| --- | --- |
| Tổng nợ, từng tháng, từng chuyến web, từng dòng sổ gốc, so dấu vân trước và sau | 260 sổ, lệch 0; không ai sửa sổ trong lúc đó |
| Mốc VAT đang có | 26 mốc trên 8 sổ, không đổi |
| Hộp VAT của 8 sổ đó | dấu tích và mức của tháng 12/2026 đúng với mốc đang dùng; không bấm Lưu |

Lượt kiểm hộp đầu tiên báo lệch 2 sổ là do câu truy vấn đối chiếu, không phải web: sổ có nhiều mốc cùng tháng, mốc ghi sau cùng mới có hiệu lực, còn
`SELECT DISTINCT ON (customer_id) customer_id AS id … ORDER BY …, id DESC` lại xếp theo bí danh `id` (mã sổ) nên lấy một mốc bất kỳ. Ghi rõ
`v.id` thì cả 8 sổ khớp.

## Bằng chứng và rollback

- `/srv/v7/backup-20261223-vat-tung-khoan/` (dump ngay trước migration). Thư mục 700 trên `hao`, ngoài Git.
- Lùi bằng `2026-12-23-v7-vat-tung-khoan.rollback.sql` cùng lúc với code về `db596467`. File này dừng với `VAT_SET_IN_USE` khi đã có mốc tự chọn khoản
  hoặc mức khác 8%; khi đó sửa tiến.

## Còn mở

- [ ] Kiểm lại 2026-12-29: trước 1/1/2027 kế toán xác nhận ngày áp lại mức 10%. Máy không tự đổi: sổ đang 8% giữ 8% cho tới khi người dùng đổi cột "Về sau", lựa chọn 8% đã
  nhớ trên debit note cũng vậy.
- Người dùng đặt VAT thật một lần trên web để xác nhận luồng ghi; tới lúc viết chưa có lượt nào.
