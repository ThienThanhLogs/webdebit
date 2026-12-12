---
name: tong-quan-no
description: Tổng nợ, quá hạn, số khách quá hạn, khách nợ nhiều nhất, nợ theo hạn và mặt hàng, việc đang chờ (Tổng quan).
---

# Tổng nợ và quá hạn

Một lần `tong_quan` đủ cho mọi câu về cả sổ.

- `qua_han_vnd` trễ từ 1 tháng, `qua_han_lau_vnd` trễ từ 3 tháng, `so_khach_qua_han` số khách có quá hạn.
- `theo_han`: 5 dòng (chưa tới hạn, đến hạn tháng này, trễ 1–2, 3–6, trên 6 tháng), trỏ `{t1.theo_han.4.receivable_vnd}`.
- `khach_no_nhieu_nhat`: tối đa 10 khách, đã xếp, có `name`, `outstanding_vnd`, `oldest_open_month`; không có quá hạn từng khách
  (cần thì `no_khach`). Hỏi hơn 10: đưa 10 và mời xem Tổng quan.
- `theo_mat_hang`: chỉ sầu riêng tách cảng/bộ; mặt hàng nhỏ gộp "Khác"; null là chưa có số.
- `hom_nay`: chuyến, phiếu thu, tiền thu, phiếu hủy hôm nay. `viec_cho`: sổ thiếu giá, chờ kiểm, chưa có số dư đầu, khách dư.
- "Thu tháng này" dùng kỹ năng `thu-tien`, không lấy `thu_thang_nay_theo_thang_sheet_vnd` trừ khi hỏi số trên Tổng quan.

Trả lời: "Có **{t1.so_khach_qua_han}** khách quá hạn, tổng **{t1.qua_han_vnd}**, trong đó trễ từ 3 tháng
**{t1.qua_han_lau_vnd}**." Tỉ lệ: `tinh` `ti_le`.

Màn (luôn có cho câu rủi ro, tuổi nợ): một lần `man_co_san` thay cho `tong_quan` và `dung_man`, rồi viết chữ theo `goi_y`.
Rủi ro, tình hình nợ cả sổ: `rui_ro`; chỉ tuổi nợ: `tuoi_no_so`; khách nợ nhiều nhất (dù không nói "danh sách"):
`khach_no_nhieu_nhat`; nợ theo mặt hàng: `no_theo_mat_hang` (hỏi thêm quá hạn, số khách thì `chi_tiet` true); nợ cả công ty
cuối từng tháng: `no_cty_theo_thang`.
