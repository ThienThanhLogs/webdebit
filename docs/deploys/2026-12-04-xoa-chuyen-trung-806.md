# Xóa chuyến trùng 806 ở sổ 33 do booking sửa số container (4/12/2026)

**ĐÃ CHẠY trên `hao` ngày 4/12/2026, 13:56 giờ VN.** Theo [`TU-LAM-01`](../decisions/tu-lam-01.md): sửa dữ liệu không hỏi trước, backup trước, đối soát tổng khách sau. Ca này là lý do của [`MAY-SUA-CONT-01`](../decisions/may-sua-cont-01.md); người dùng hỏi trên Báo cáo tháng vì sao "Booking không có" mà web có, rồi chốt máy phải tự theo booking, không cần người duyệt.

| Mục | Kết quả |
| --- | --- |
| Code | Không đổi lúc chạy. Bản sửa máy đồng bộ đi cùng PR với nhật ký này |
| DB | 1 lệnh `delete_trip` ở sổ 33 (chuyến 806, tháng 12 đang mở), người làm `claude`; không phân bổ lại phiếu nào |
| Backup | `v7-20261204-135554` (backup giờ chạy tay ngay trước, thành công) |
| Bằng chứng | `/srv/v7/backup-20261204-xoa-806/` trên `hao` (thư mục 700): kịch bản, log chạy thử, log ghi, chuyến cũ, tổng từng sổ trước và sau |

## Vì sao trùng

Một dòng booking ngày 4/12 ghi nhầm một chữ số container (chữ số kiểm tra ISO 6346 sai). Lượt máy 08:29 dán chuyến 806 theo số nhầm; 08:32 booking sửa đúng số, lượt sau máy thấy container mới và dán chuyến 807. Cả hai cùng số booking, cùng ngày, cùng dòng nguồn. Booking không còn số nhầm nên Báo cáo tháng hiện chuyến 806 là "Booking không có".

## Đã làm

1. Chạy thử (không ghi): booking không còn dòng READY nào có container của 806; booking đó ngày 4/12 có đúng một dòng, đúng container của 807; chuyến 806 chưa có giá, không dòng phí; tháng 12 của sổ đang mở.
2. Backup giờ chạy tay, rồi xóa chuyến 806.

## Kiểm sau cùng

- Trong 254 sổ không sổ nào đổi tổng (chuyến 806 chưa có giá nên chưa cộng nợ).
- Sổ 33 còn đúng một chuyến của booking đó ngày 4/12: chuyến 807.

## Rollback

Dán lại chuyến theo `truoc-33-806.json` (tháng 12 đang mở, không cần mở khóa). Backup `v7-20261204-135554` là bản trước.
