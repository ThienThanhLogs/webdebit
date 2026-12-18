---
name: thu-tien
description: Tiền thu theo tháng, ngày, khách; vì sao số thu khác nhau giữa các trang; khách hứa trả khi nào.
---

# Tiền thu

- Tháng: `bang_thu` `thang`; ngày: `bang_thu` `ngay`; một khách: `tim_khach` → `bang_thu` `khach_id`. Hứa trả, báo chuyển:
  `tim_khach` → `hua_tra`.
- Nhiều ngày liền nhau (7 ngày gần nhất, tuần này): một lần `bang_thu` `tu_ngay` + `den_ngay`, không tra từng ngày;
  `tong_khoang.total_vnd`, `tong_khoang.count`, `theo_ngay` đã cộng sẵn. Phiếu trả vào tháng nợ nào: `tra_vao_thang` của phiếu.
- Bảng thu tính theo **ngày tiền về**: `tong_thang.total_vnd` tổng tiền, `tong_thang.count` số phiếu, `tong_thang.undated_count`
  phiếu chưa có ngày tiền về (chưa vào tổng). Phiếu đã hủy không tính, nằm ở `phieu_huy` (`so_phieu_huy`); cấn trừ ở `can_tru`.
- Hình thức thu: thu tiền, cấn trừ (bù trừ khoản khác, không phải tiền về), ứng trước, khác.

Trả lời: "Tháng {t1.thang} thu **{t1.tong_thang.total_vnd}** từ {t1.tong_thang.count} phiếu." Theo ngày: tối đa 10 ngày gần
nhất. Hứa trả: ngày hứa và đã giữ hay trễ; không có thì nói chưa ghi hứa nào.

Màn (`man_co_san`, rồi viết chữ theo `goi_y`): thu nhiều tháng `thu_nhieu_thang` `cac_thang` (tối đa 6); từng ngày trong
tháng `thu_tung_ngay`. Khách nào hứa trả mà lỡ hẹn (hỏi chung, không nêu tên): `hua_lo_hen`, không tra thêm khách.
