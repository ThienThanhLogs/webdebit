# Xóa chuyến bộ thừa 917 ở sổ 79 do booking sửa số container (12/12/2026)

**ĐÃ CHẠY trên `hao` ngày 12/12/2026, 13:16 giờ VN.** Người dùng bảo xóa trong chat sau khi hỏi vì sao Báo cáo tháng hiện "Booking không có". Làm theo [`TU-LAM-01`](../decisions/tu-lam-01.md): backup trước, đối soát tổng khách sau. Cách làm giống [lần xóa chuyến 806](2026-12-04-xoa-chuyen-trung-806.md).

| Mục | Kết quả |
| --- | --- |
| Code | Không đổi lúc chạy. Cùng PR với nhật ký này: máy tự xóa cả chuyến bộ ([`MAY-XOA-CHUYEN-01`](../decisions/may-xoa-chuyen-01.md), bổ sung 12/12/2026) |
| DB | 1 lệnh `delete_trip` ở sổ 79 (chuyến 917, tháng 12 đang mở), người làm `claude`. Không phiếu nào được phân bổ lại |
| Backup | `v7-20261212-131536`, chạy tay ngay trước khi xóa, thành công |
| Bằng chứng | Thư mục `/srv/v7/backup-20261212-xoa-917/` trên `hao` (quyền 700) có: kịch bản, log chạy thử, log ghi, bản chụp chuyến cũ, tổng từng sổ trước và sau |

## Vì sao thừa

Lúc 08:41, một dòng booking bộ (CONT_BO) ngày 9/12 ghi container thiếu một chữ số. Máy dán chuyến 917 theo số đó. Lúc 08:46 dòng được sửa đúng số và đổi ngày thành 11/12, máy dán thêm chuyến 918. Booking không còn số sai, nên Báo cáo tháng hiện chuyến 917 là "Booking không có".

Máy không tự gỡ được chuyến này vì hai lý do:

- [`MAY-SUA-CONT-01`](../decisions/may-sua-cont-01.md) (máy tự sửa container) và [`MAY-XOA-CHUYEN-01`](../decisions/may-xoa-chuyen-01.md) (máy tự xóa chuyến booking đã bỏ) chỉ áp cho chuyến biển.
- Chuyến bộ không có số booking để ghép dòng sửa với chuyến cũ.

Tính từ tháng 11/2026, đây là ca duy nhất ở chuyến bộ (nhóm "Trên web, booking không có" của lượt kiểm 12:05). Sau ca này người dùng chốt cho máy tự xóa cả chuyến bộ, nên ca như vậy từ nay máy tự dọn sau một giờ.

## Đã làm

1. Chạy thử, chưa ghi gì. Kết quả:
   - booking bộ không còn dòng READY nào mang số sai;
   - booking có đúng một dòng mang số đúng ngày 11/12;
   - chuyến 917 chưa có giá, không có dòng phí;
   - chuyến 918 còn giữ;
   - tháng 12 của sổ đang mở.
2. Backup tay, rồi xóa chuyến 917.
3. Chạy tay `v7-reconcile-auto.service` để Báo cáo tháng cập nhật ngay, không chờ lượt 14:05.

## Kiểm sau cùng

- Không sổ nào trong 257 sổ đổi tổng. Chuyến 917 chưa có giá nên chưa cộng vào nợ.
- Từ ngày 9/12, sổ 79 chỉ còn một chuyến của container này: chuyến 918.
- Lịch sử sổ 79 có thêm dòng `trip_delete` của `claude`.
- Lượt kiểm 13:18: nhóm "Trên web, booking không có" giảm từ 30 còn 29. Sổ 79 không còn dòng nào trong nhóm đó.

## Rollback

Dán lại chuyến từ `truoc-79-917.json`. Tháng 12 đang mở nên không cần mở khóa. Bản trước khi xóa là backup `v7-20261212-131536`.
