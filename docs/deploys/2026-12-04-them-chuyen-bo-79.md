# Thêm một chuyến bộ ngày 30/11 vào sổ 79 (4/12/2026)

**ĐÃ CHẠY trên `hao` ngày 4/12/2026, 16:42 giờ VN.** Theo [`TU-LAM-01`](../decisions/tu-lam-01.md): sửa dữ liệu không hỏi trước, backup trước, đối soát tổng khách sau. Người dùng hỏi trên Báo cáo tháng vì sao chuyến này "Cần người" với lý do "Booking bộ ghi container này hai lần", rồi giao trong chat: "Để Claude thêm".

| Mục | Kết quả |
| --- | --- |
| Code | Không đổi. Release đang chạy `813e5d9` |
| DB | 1 lệnh `paste_trips` ở sổ 79 (đi qua `paste_sheet_rows`, như máy dán chuyến bộ), người làm `claude`: chuyến 811, `confirmed`, chưa giá. Tháng 11 của sổ đang mở |
| Backup | `v7-20261204-164140` (backup giờ chạy tay ngay trước, thành công) |
| Bằng chứng | `/srv/v7/backup-20261204-them-chuyen-79/` trên `hao` (thư mục 700): kịch bản, log chạy thử, log ghi, tổng từng sổ trước và sau |

## Vì sao máy không tự dán

- Tab "CONT BỘ" của booking có hai lượt khác nhau của cùng một container trong tháng 11: dòng 2722 (16/11) và dòng 2757 (30/11). Hai lượt cùng xe nhưng khác chủ hàng, khác shipper, khác cửa khẩu, khác người nhận, cách nhau 14 ngày. Không phải booking ghi trùng.
- Lượt 16/11 đã là chuyến 526 ở sổ 82. Chủ hàng của lượt 30/11 là tên booking đã gán cho sổ 79 ([`KHACH-WEB-01`](../decisions/khach-web-01.md)), và các lượt tháng 6–9 cùng container, cùng chủ hàng đều đã ở sổ 79.
- Tab Sheet của sổ 82 có một dòng container này **không ghi ngày**, tháng nợ 11. `_near` của hàng chờ chuyến bộ cho dòng không ngày khớp mọi lượt cùng tháng, nên cả hai lượt cùng "nhận" dòng đó. Hai lượt nhận một dòng tab thì hàng chờ để cả hai `AMBIGUOUS_SOURCE`. Lượt 16/11 đã vào sổ từ trước khi booking có lượt 30/11, nên báo cáo chỉ còn hiện lượt 30/11.
- Quét toàn bộ bản chụp ngày 4/12: đây là dòng tab duy nhất bị hai lượt từ tháng 10/2026 cùng nhận. Tab Sheet đứng yên từ 1/12 ([`WEB-CHINH-01`](../decisions/web-chinh-01.md)), nên không sửa luật.

## Đã làm

1. Đọc thẳng file booking (tài khoản dịch vụ, chỉ đọc, cả 37 tab): container chỉ có ở tab "CONT BỘ" (19 dòng, khớp bản chụp `road.json`) và hai dòng năm 2025 ở tab đường bộ cũ; không có ở tab biển nào.
2. Chạy thử (không ghi): dòng 2757 đúng container, ngày, xe, chủ hàng, `READY`; sổ 79 đang hoạt động, đường bộ, có tên booking đó; hàng chờ để lượt này `AMBIGUOUS_SOURCE` và không tự dán; sổ 79 chưa có container quanh 30/11; sổ 82 chỉ có chuyến 526 của container trong tháng 11.
3. Backup giờ chạy tay, rồi dán chuyến (mục dựng như `v7_road_queue._item`, nguồn là dòng 2757 của bản chụp).
4. Chạy sớm một lượt `v7-reconcile-auto` (`--booking-only`, chỉ đọc DB) để Báo cáo tháng tính lại.

## Kiểm sau cùng

- Trong 254 sổ không sổ nào đổi tổng (chuyến chưa có giá nên chưa cộng nợ).
- DB: container trong tháng 11 có đúng hai chuyến, 526 ở sổ 82 (16/11) và 811 ở sổ 79 (30/11).
- `booking-web.json` lúc 16:44: cả hai lượt tháng 11 ở trạng thái `khop`, không còn ở mục "Chuyến booking có, web chưa có".

## Rollback

Xóa chuyến 811 ở sổ 79 (`delete_trip`, tháng 11 đang mở). Backup `v7-20261204-164140` là bản trước.

## CÒN MỞ

- Chuyến 811 chưa có giá. Tab Sheet không có dòng nào cho lượt này nên máy ghi giá không có gì để chép; người dùng gõ giá trên web.
