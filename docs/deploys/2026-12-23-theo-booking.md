# Ngày và số booking của chuyến theo Sheet (THEO-BOOKING-01) lên hao (23/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 13:55 UTC ngày 23/12/2026 (20:55 giờ VN), ĐÃ KIỂM CHỨNG (bảng dưới).** Người dùng đồng ý đưa lên web trong chat cùng
ngày ([quyết định](../decisions/theo-booking-01.md)). Claude làm theo [`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và
[runbook](../v7-deploy-runbook.md#áp-một-migration-v7).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1135 (merge `603850ac`); release tay lên bản thử rồi máy thật. Trước đó: `93332612` |
| Vì sao làm tay | Diff có migration nên `Deploy hao` dừng ở bước kiểm diff, đúng thiết kế |
| Migration | `2026-12-23-v7-theo-booking.sql`, SHA-256 `0469437d05b4b3a6…`, trùng giữa commit và `hao` |
| Kiểm trước | `v7_migrate.py status` hai DB chỉ có file này "chưa áp", bốn file cũ chưa ghi như đã biết |

## Triển khai

- **Bản thử:** áp 146 ms, `CHECKER đạt`; release `kiểm sau deploy ĐẠT`. Cho máy chạy một lượt trên DB bản thử: 43 số booking và 5 ngày ở 14 sổ, lỗi 0;
  tổng nợ, từng tháng, tiền từng chuyến, khóa tháng của 260 sổ không đổi.
- **DB thật:** `--dry-run` mã 0; sao lưu đọc lại được (dump SHA-256 `a28bef533fa80041…`); áp 145 ms; `TỔNG KHÁCH trước/sau: trùng (260 sổ)`;
  `CHECKER đạt`. Chỉ đổi số dòng của bảng ghi migration.
- **Release máy thật:** xong 13 giây sau migration; `/healthz` 200.

## Kiểm trên web thật (chỉ đọc)

| Kiểm | Kết quả |
| --- | --- |
| Tổng nợ, từng tháng, tiền từng chuyến, khóa tháng, so dấu vân 13:53 và 14:00 UTC | 260 sổ, lệch 0; không ai sửa sổ trong lúc đó |
| Máy đã sửa | 56 số booking, 4 ngày ở 17 sổ, mỗi chuyến một lần, từ 13:55:34 tới 13:56:10 UTC; ô trên web trùng Sheet ở cả 60 |
| Đếm lại sau một lượt | còn 0 ô lệch, máy không sửa thêm |
| Trang Máy chạy | có thẻ "Đổi số booking", "Đổi ngày" |
| Nhật ký dịch vụ từ lúc release | không có dòng lỗi |

## Đếm sai trước khi lên

Trước release đếm ra 47 số booking, máy sửa 56. Kịch bản đếm chạy ngoài dịch vụ nên thiếu `WEBDEBIT_CUSTOMER_NAME_MAPPING_PATH`; chín chuyến ở sổ 28,
149, 239 chỉ ghép được với dòng booking nhờ bảng tên khách đó, nên không được đếm, không báo lỗi. Dựng lại trạng thái trước release từ Lịch sử: thiếu
biến ra 47, có biến ra đúng 56. Cả 56 đều đúng luật, tiền không đổi, nên không lùi.

Lúc đầu Claude kết luận chín số bớt đi là do Sheet đổi. Kết luận đó sai: hai bản mã được so trên cùng một bản chụp, nhưng cả hai cùng thiếu biến
này nên cùng sai như nhau. Lượt chạy trên bản thử cũng thiếu biến, nên chưa thử chín chuyến đó.

## Bằng chứng và rollback

- `/srv/v7/backup-20261223-theo-booking/` (dump ngay trước migration). Thư mục 700 trên `hao`, ngoài Git.
- Muốn dừng máy: bỏ `text` khỏi `WEBDEBIT_AUTO_SHEET` (dừng luôn việc lấy ô chữ).
- Lùi code về `93332612` không cần lùi DB. `2026-12-23-v7-theo-booking.rollback.sql` nay dừng với `BOOKING_REVISIONS_IN_USE` vì đã có số booking sửa
  theo Sheet; cần lùi DB thì sửa tiến.
