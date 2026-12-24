# Xóa nhiều khoản phụ phí một lệnh (XOA-PHI-MOT-LENH-01) lên hao (23/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 06:54–06:58 UTC ngày 23/12/2026 (13:54–13:58 giờ VN). Trên web thật: ĐÃ LÊN, CHỜ KIỂM** (lúc ghi, 23/12/2026) — người dùng chưa xóa một
nhóm phụ phí thật nào bằng bản mới; Claude không xóa phụ phí thật để thử. Người dùng xem bản đã code ở máy và đồng ý cùng ngày
([quyết định](../decisions/xoa-phi-mot-lenh-01.md)). Claude làm theo [`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và
[runbook](../v7-deploy-runbook.md#xóa-nhiều-khoản-phụ-phí-một-lệnh-xoa-phi-mot-lenh-01--nâng-db-đang-có).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1120 (merge `d321efbd`); release tay lên bản thử rồi máy thật. Trước đó: `ea574dbb` |
| Vì sao làm tay | Diff có migration nên `Deploy hao` dừng ở bước kiểm diff, đúng thiết kế |
| Migration | `2026-12-23-v7-xoa-nhieu-phi.sql`, SHA-256 `ed44f3e4e932a4de…`, trùng giữa commit và `hao` |
| Review | Một phiên riêng review `fef01f5b`: không thấy số tiền sai. Sau đó chỉ gộp `main`; dòng code chạy thật của phần xóa không đổi |
| Kiểm trước | `v7_migrate.py status` hai DB chỉ có file này "chưa áp", bốn file cũ chưa ghi như đã biết; không có lượt nào khác đang chạy |

## Triển khai

- **Bản thử:** áp 87 ms, `CHECKER đạt`; release `kiểm sau deploy ĐẠT`.
- **DB thật:** `--dry-run` mã 0; sao lưu đọc lại được (dump SHA-256 `37bcc0da7405252b…`); áp 89 ms; `TỔNG KHÁCH trước/sau: trùng
  (260 sổ)`; `CHECKER đạt`. Chỉ đổi số dòng của bảng ghi migration.
- **Release máy thật:** `current` = `d321efbd`; API active; `/healthz` 200; journal không có Traceback hay mã 5xx.

## Đo trên bản thử của `hao` (bản sao dữ liệu thật, bấm qua trình duyệt)

| Sổ | Khoản xóa một lần | Lệnh gửi | Máy chủ (log API) | Từ lúc bấm tới lúc máy chủ trả lời |
| --- | --- | --- | --- | --- |
| Mã 79, tháng 10 | 156 | 1 | 430 ms | 0,6 giây |
| Mã 104, tháng 11 | 15 | 1 | 373 ms | không đo |
| Mã 107, tháng 11 | 9 | 1 | khoảng 0,2 giây | 0,5 giây |

- Mã 79: 156 ô trống sau 0,4 giây. Mã 79 và 107: số khoản mất đúng số đã chọn, nợ giảm đúng tổng các khoản đã xóa, không khoản nào khác đổi,
  mỗi lần một sự kiện `void_trip_fee` (mã 79 thêm một sự kiện phân bổ lại).
- Trước đó cùng ngày trên web thật: 491 khoản mất 2 phút 24 giây, mỗi khoản một lệnh.
- Bản thử được phục hồi lại từ bản sao lưu lúc 04:30, nên các khoản xóa thử tự có lại.

## Kiểm trên web thật (chỉ đọc)

| Kiểm | Kết quả |
| --- | --- |
| Số tiền từng sổ (tổng nợ, tháng, chuyến, phiếu thu; so mã băm trước và sau) | 260 sổ trùng, không sổ nào có người sửa giữa chừng |
| Mở hai sổ và Lịch sử | Mở được; không lỗi JS, không phản hồi lỗi |
| Trang gọi đường mới | `so-khach-v7-pack.js` trên web có `/fees/void-many` |

## Bằng chứng và rollback

- `/srv/v7/backup-20261223-xoa-nhieu-phi/` (dump ngay trước migration). Thư mục 700 trên `hao`, ngoài Git.
- Lùi: lùi code về `ea574dbb` là đủ, vì trang cũ gọi `void_trip_fee` vẫn còn. Bỏ hàm mới thì chạy
  `2026-12-23-v7-xoa-nhieu-phi.rollback.sql` sau khi đã lùi code.

## Còn mở

- Người dùng xóa một nhóm phụ phí thật, rồi đọc số ms của `/fees/void-many` trong log API.
