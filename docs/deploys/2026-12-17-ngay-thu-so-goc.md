# Sửa ngày thu của sáu khoản thu sổ gốc (NGAY-THU-GOC-01, 17/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 05:54 UTC, ĐÃ SỬA NGÀY lúc 05:55 UTC ngày 17/12/2026 (12:55 giờ VN), ĐÃ KIỂM CHỨNG (bảng dưới).**
Người dùng chốt trong chat cùng ngày: "Sửa cả sáu phiếu" ([`NGAY-THU-GOC-01`](../decisions/ngay-thu-goc-01.md)). Claude làm theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md), [`TU-LAM-01`](../decisions/tu-lam-01.md) và
[runbook](../v7-deploy-runbook.md#sửa-ngày-thu-của-khoản-thu-sổ-gốc-ngay-thu-goc-01--nâng-db-đang-có).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1062 (merge `1f56954a`); release tay lên bản thử rồi máy thật. Trước đó: `c80b2bd4` |
| Vì sao làm tay | Diff có migration nên lượt `Deploy hao` theo push dừng ở cổng SQL, đúng thiết kế |
| Migration | `2026-12-17-v7-ngay-thu-goc.sql`, SHA-256 `7a1aa96b459469f5…`; chỉ thay thân năm hàm |
| Phiên khác | Một phiên đang sửa giao diện Sổ khách, đã báo trước và báo lại khi xong; không có lượt ghi `hao` nào khác |

## Triển khai

- **Bản thử:** áp 128 ms, `CHECKER đạt`; release `kiểm sau deploy ĐẠT`; chạy trọn lệnh sửa sáu ngày trên bản thử, đạt.
- **DB thật:** `--dry-run` mã 0; sao lưu đọc lại được (dump SHA-256 `7d529e11ada4b0ca…`); áp 253 ms; `TỔNG KHÁCH trước/sau: trùng
  (258 sổ)`; `CHECKER đạt`. Chỉ đổi số dòng của bảng ghi migration.
- **Release máy thật:** `current` = `1f56954a`; `kiểm sau deploy ĐẠT`; API active; journal không có Traceback.

## Sửa sáu ngày

Sao lưu riêng ngay trước (dump SHA-256 `44f049a78ffb7de2…`, đọc lại được), chạy thử trên máy thật rồi `ROLLBACK`, sau đó chạy thật trong
một giao dịch. Sáu lệnh `edit_legacy_trip`, người làm `claude`. Mỗi lệnh kiểm trước: đúng sổ, đúng tháng ghi sổ, ngày đang lưu đúng như đã
đối chiếu với Sheet gốc, ngày mới đúng là ngày cũ đảo lại, chưa có bản sửa nào.

| Sổ | Tháng ghi sổ | Ngày cũ → ngày mới |
| ---: | --- | --- |
| 95 | 7/2024 | 08/06/2024 → 06/08/2024 |
| 104 | 7/2026 | 10/01/2026 → 01/10/2026 |
| 142 | 6/2026 | 08/02/2026 → 02/08/2026 |
| 149 | 4/2026 | 10/02/2026 → 02/10/2026 |
| 155 | 5/2026 | 07/02/2026 → 02/07/2026 |
| 205 | 7/2026 | 08/03/2026 → 03/08/2026 |

Lượt đọc trước khi ghi phát hiện mã dòng của sổ 155 trong ghi chú làm việc bị chép sai một dòng; tìm lại bằng ngày lưu trong DB rồi mới viết
lệnh. Cũng lượt đọc đó cho thấy khoản thu sổ gốc mang container của hàng Sheet, nên PR thêm `list_legacy_trip_refs` trước khi merge.

## Kiểm

| Kiểm | Kết quả |
| --- | --- |
| Nợ theo tháng của mọi sổ, trước và sau | 969 dòng trùng hết |
| Sáu sổ: từng tháng, tổng nợ, phiếu thu, điều chỉnh, các dòng sổ gốc khác | Không đổi |
| Số dòng thêm | Đúng 6 bản sửa và 6 sự kiện; điều chỉnh, phân bổ phiếu và dòng sổ gốc không thêm dòng nào |
| Web thật, mở sáu sổ (chặn mọi lệnh ghi) | Ngày mới hiện đúng, câu "ngày có thể là …?" hết, rê chuột thấy ngày sổ gốc; không lỗi trang |
| Bảng thu | Mỗi sổ thêm đúng một khoản ở ngày mới |

Ở Bảng thu, sáu khoản chuyển sang tháng của ngày mới nên tổng thu theo tháng ở trang đó đổi: tháng 1, 2, 3/2026 và 6/2024 bớt; tháng 7, 8,
10/2026 và 8/2024 thêm. Số dư và Đã thu từng tháng trên Sổ khách không đổi.

## Bằng chứng và rollback

- `/srv/v7/backup-20261217-ngay-thu-goc/` (hai bản sao lưu, lệnh sửa, log), thư mục 700 trên `hao`, ngoài Git.
- Trả một ngày về như cũ: gọi lại `edit_legacy_trip` với ngày cũ trong bảng trên. Lùi cả phần code:
  `2026-12-17-v7-ngay-thu-goc.rollback.sql`, lùi DB thì lùi code cùng lúc.

## CÒN MỞ

- Mười một khoản thu sổ gốc khác có ngày ngoài tháng ghi sổ (sổ 47, 149, 166, 199, 225) không nằm trong lượt này; cần đối chiếu chứng từ.
- Không có chứng từ ngân hàng cho sáu khoản đã sửa: căn cứ là ô ngày của Sheet gốc, cùng các khoản thu liền kề ở ba sổ.
