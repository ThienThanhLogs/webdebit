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
- `theo_mat_hang`: chỉ sầu riêng tách cảng/bộ; mặt hàng nhỏ gộp "Khác"; null là chưa có số. Màn nợ theo mặt hàng: `cot`
  `nguon` `t1.theo_mat_hang`, cột `mat_hang` (Mặt hàng) và `con_phai_thu_vnd` (Còn phải thu); hỏi thêm quá hạn, số khách thì
  `nhieu` gồm `cot` đó và `bang` cột `mat_hang`, `qua_han_vnd` (Quá hạn), `so_khach` (Số khách).
- `hom_nay`: chuyến, phiếu thu, tiền thu, phiếu hủy hôm nay. `viec_cho`: sổ thiếu giá, chờ kiểm, chưa có số dư đầu, khách dư.
- "Thu tháng này" dùng kỹ năng `thu-tien`, không lấy `thu_thang_nay_theo_thang_sheet_vnd` trừ khi hỏi số trên Tổng quan.
- Tổng nợ cả công ty cuối một tháng, qua nhiều tháng, tăng hay giảm: `no_cuoi_thang` (mặc định 12 tháng tới tháng này; `tu`,
  `den` YYYY-MM). `theo_thang` mỗi dòng một tháng, cũ trước: `no_cuoi_thang_vnd` (như Tổng nợ trên Tổng quan),
  `so_khach_con_no`, `tra_du_vnd`, `so_du_rong_vnd`, `phat_sinh_vnd`, `da_thu_vnd`. Biểu đồ: `cot` `kieu_ve` `duong`
  `tieu_de` "Tổng nợ cuối tháng", `nguon` `tN.theo_thang`, cột `thang` (Tháng) và `no_cuoi_thang_vnd` (Nợ cuối tháng).
  Chữ nêu tháng đầu, tháng cuối và tăng/giảm (`tinh`). Tháng hiện tại chưa hết thì nói là số đến hôm nay.

Trả lời: "Có **{t1.so_khach_qua_han}** khách quá hạn, tổng **{t1.qua_han_vnd}**, trong đó trễ từ 3 tháng
**{t1.qua_han_lau_vnd}**." Tỉ lệ: `tinh` `ti_le`.

Hỏi khách nợ nhiều nhất (dù không nói "danh sách"): gọi `dung_man` `loai` `bang`, `nguon` `t1.khach_no_nhieu_nhat`, cột `name`
(Khách), `outstanding_vnd` (Còn nợ), `oldest_open_month` (Nợ từ tháng). Chữ chỉ nêu khách đầu, số của khách đó và mời xem bảng,
không kể lại cả danh sách. `dung_man` báo lỗi thì mới đánh số trong chữ, giữ thứ tự, đúng số lượng người hỏi muốn.

Hỏi rủi ro, tình hình nợ cả sổ hay tuổi nợ: sau `tong_quan` (t1), `tinh` `ti_le` [`qua_han_vnd`, `tong_no_vnd`] (t2) và
[`qua_han_lau_vnd`, `tong_no_vnd`] (t3; số đưa vào `tinh` chép nguyên chuỗi chữ số của kết quả, không dấu chấm, không
"đ"), rồi một lần `dung_man` `loai` `nhieu`, `tieu_de` "Rủi ro công nợ", ba khối:
1. `the_so` "Rủi ro": Quá hạn `t1.qua_han_vnd` `muc` xau, `phu` [`t2.ti_le_phan_tram` "tổng nợ", `t1.so_khach_qua_han`
   "khách quá hạn"]; Tổng nợ `t1.tong_no_vnd`, `phu` [`t1.so_khach_no` "khách còn nợ"]; Trễ từ 3 tháng `t1.qua_han_lau_vnd`
   `muc` xau, `phu` [`t3.ti_le_phan_tram` "tổng nợ"].
2. `chong` "Tuổi nợ cả sổ": `t1.theo_han.0.receivable_vnd` tới `.4.`, nhãn Chưa tới hạn, Đến hạn tháng này, Trễ 1–2 tháng,
   Trễ 3–6 tháng, Trễ trên 6 tháng.
3. `bang` "Khách nợ nhiều nhất" như trên.
Chữ: quá hạn bao nhiêu, chiếm bao nhiêu phần trăm tổng nợ, phần trễ từ 3 tháng; không kể lại bảng. Hỏi chỉ tuổi nợ: một khối
`chong`.
