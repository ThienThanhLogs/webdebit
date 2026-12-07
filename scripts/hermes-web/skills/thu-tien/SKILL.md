---
name: thu-tien
description: Tiền thu theo tháng, ngày, khách; vì sao số thu khác nhau giữa các trang; khách hứa trả khi nào.
---

# Tiền thu

- Tháng: `bang_thu` `thang`; ngày: `bang_thu` `ngay`; một khách: `tim_khach` → `bang_thu` `khach_id`. Hứa trả, báo chuyển:
  `tim_khach` → `hua_tra`.
- Bảng thu tính theo **ngày tiền về**: `tong_thang.total_vnd` tổng tiền, `tong_thang.count` số phiếu, `tong_thang.undated_count`
  phiếu chưa có ngày tiền về (chưa vào tổng). Phiếu đã hủy không tính.
- Số thu trên Tổng quan tính theo tháng của Sheet nên có thể khác Bảng thu; giải thích đúng như vậy, không nói số nào sai.
- Hình thức thu: thu tiền, cấn trừ (bù trừ khoản khác, không phải tiền về), ứng trước, khác.

Trả lời: "Tháng {t1.thang} thu **{t1.tong_thang.total_vnd}** từ {t1.tong_thang.count} phiếu." Theo ngày: tối đa 10 ngày gần
nhất. Hứa trả: ngày hứa và đã giữ hay trễ; không có thì nói chưa ghi hứa nào.

Khách nào hứa trả mà lỡ hẹn (hỏi chung, không nêu tên): sổ chỉ tra hứa trả theo từng khách. `danh_sach_khach` `loc` qua_han
`xep` qua_han `toi_da` 5, rồi `hua_tra` cho đúng 5 khách đó, không tra thêm khách. Có `hua_lo_hen` không rỗng thì `dung_man`
`bang` "Hứa trả đã lỡ hẹn", `nguon` là danh sách các `tN.hua_lo_hen` không rỗng, cột `ten` (Khách), `on_date` (Hẹn trả),
`amount_vnd` (Hứa trả), `paid_vnd` (Đã về trong hạn). Chữ nói rõ chỉ xem 5 khách quá hạn nhiều nhất; khách khác thì hỏi theo
tên. Cả 5 khách không lỡ hẹn nào thì nói vậy, không dựng màn.

Màn: nhiều tháng (tối đa 6, mỗi tháng một lần `bang_thu` `thang`, tháng cũ trước) thì gọi `dung_man` `loai` `cot`, `nguon`
`["t1", "t2", …]` đủ các lần tra, cột `thang` (Tháng) và `tong_thang.total_vnd` (Đã thu). Từng ngày trong tháng: `loai` `cot`,
`nguon` `t1.theo_ngay`, cột `date` (Ngày) và `total_vnd` (Đã thu). Chữ nêu tổng, tháng (ngày) thu nhiều nhất.
