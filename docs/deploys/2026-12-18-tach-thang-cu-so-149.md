# Cước tàu trả hộ và tách các tháng cũ của sổ 149 (CUOC-TAU-TRA-HO-01, 18/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 18:07 UTC, ĐÃ GHI SỔ lúc 18:10 UTC ngày 17/12/2026 (01:07 và 01:10 ngày 18/12 giờ VN), ĐÃ KIỂM CHỨNG
(bảng dưới).** Người dùng nhờ "fix các tháng cũ" của sổ 149 và chốt trong chat ngày 18/12/2026: "Đồng ý, thêm khoản"
([`CUOC-TAU-TRA-HO-01`](../decisions/cuoc-tau-tra-ho-01.md)). Claude làm theo [`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md),
[`TU-LAM-01`](../decisions/tu-lam-01.md) và
[runbook](../v7-deploy-runbook.md#cước-tàu-trả-hộ-nội-địa-của-dòng-sổ-gốc-cuoc-tau-tra-ho-01--nâng-db-đang-có).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1070 (merge `60889499`); release tay lên bản thử rồi máy thật. Trước đó: `40a596c8` |
| Vì sao làm tay | Diff có migration nên lượt `Deploy hao` theo push dừng ở cổng SQL, đúng thiết kế |
| Migration | `2026-12-18-v7-cuoc-tau-tra-ho.sql`, SHA-256 `b0206b09d1677659…`: một loại phụ phí, một cột, năm hàm |
| Phiên khác | Không có lượt ghi `hao` nào khác đang chạy |

## Triển khai

- **Bản thử:** áp 152 ms, `CHECKER đạt`; release `kiểm sau deploy ĐẠT`.
- **DB thật:** `--dry-run` mã 0; sao lưu đọc lại được (dump SHA-256 `66ff999c16d01d35…`); áp 597 ms; `TỔNG KHÁCH trước/sau: trùng
  (258 sổ)`; `CHECKER đạt`. Chỉ đổi số dòng của bảng loại phụ phí và bảng ghi migration.
- **Release máy thật:** `current` = `60889499`; API active, `/healthz` 200, journal không có Traceback.

## Tách tháng 12/2025 đến 10/2026

Trước đó phần lớn container nằm ở hai dòng (470 dòng cho 282 container), nội địa, VAT và cước tàu nằm lẫn trong đơn giá và phụ phí. Nay mỗi
container một dòng: giá trọn gói, Cước tàu, Nội địa, Phí phát sinh (có ghi chú của Excel), Cước tàu trả hộ, và VAT do máy tính.

1. Kế hoạch lập từ file Excel của người lập sổ và bản đọc sổ 149: mỗi container có dòng giữ lại, các dòng phụ bỏ đi và các số sẽ ghi.
   Thành tiền từng container theo kế hoạch bằng đúng số đang có trong sổ.
2. Một script chạy cả lượt trong **một giao dịch**, chỉ gọi các lệnh sổ web đang dùng, người làm `claude`: mở khóa 11 tháng, ghi từng
   container, xóa 188 dòng phụ, đặt VAT "cả chuyến" từ 12/2025, khóa lại 11 tháng. Trước `COMMIT` script tự so trong giao dịch: từng
   tháng, tổng nợ, phân bổ từng phiếu thu, từng container; lệch một đồng là bỏ hết.
3. Bản thử: lượt đầu dừng ở `VAT_ALREADY_TYPED`, không ghi gì. Đúng một container tháng 2/2026 có phí phát sinh trùng 8% đơn giá; đối chiếu
   Excel thì khoản đó là phí thật, có ghi chú, VAT nằm riêng. Script xác nhận đúng một dòng ở đúng tháng đó, khác đi thì dừng. Sau đó chạy
   rồi `ROLLBACK`, rồi ghi thật trên bản thử, đều đạt.
4. Sổ thật: sao lưu riêng ngay trước (dump SHA-256 `92233ad0107e8a80…`, đọc lại được), 1.416 lệnh, 109 giây, phiên bản sổ 983 → 2399.

## Kiểm

| Kiểm | Kết quả |
| --- | --- |
| 258 sổ: tổng nợ; phát sinh, đã thu, còn nợ từng tháng, trước và sau | Trùng hết |
| Phân bổ từng phiếu thu của sổ 149 | Không đổi |
| Web thật, lật 11 tháng (chặn mọi lệnh ghi) | 282 dòng, mỗi dòng một container; dòng nào cũng cộng ngang đúng Thành tiền; không lỗi trang |
| Số trên màn so với Excel, từng container | 282 trên 282 khớp: Thành tiền; 240 container ở tab chính khớp cả bốn cột cước tàu, hải quan, nội địa, phí |
| Debit note tháng 9/2026 | Có cột trả hộ, tổng bằng Phát sinh của tháng |
| Bảng giá, hàng chờ phụ phí của sổ 149 | Không nảy việc mới |
| Khóa tháng | 11 tháng khóa lại như trước |

## Bằng chứng và rollback

- `/srv/v7/backup-20261218-cuoc-tau-tra-ho/` (sao lưu trước migration) và `/srv/v7/backup-20261218-kk-149-thang-cu/` (sao lưu trước khi ghi,
  kế hoạch, script, số của mọi sổ trước và sau), thư mục 700 trên `hao`, ngoài Git.
- Sổ đã có khoản trả hộ nên rollback của migration sẽ từ chối (`PAID_OCEAN_FEE_IN_USE`), đúng thiết kế. Sửa một container thì sửa thẳng
  trên web; muốn trả cả lượt về như cũ thì lấy số từ bản sao lưu trước khi ghi.

## CÒN MỞ

- Lịch sử của sổ 149 dài thêm 2.180 sự kiện của người làm `claude` (các lệnh trên và phần phân bổ lại phiếu thu đi kèm).
- Một container tháng 5/2026 có phí phát sinh mà Excel không ghi lý do, nên trên web cũng không có ghi chú.
