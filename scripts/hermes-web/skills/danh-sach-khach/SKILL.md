---
name: danh-sach-khach
description: Danh sách khách đang nợ theo điều kiện - khách quá hạn, trễ trên 3 tháng, cần chú ý, khách mới, theo mặt hàng, lâu chưa trả.
---

# Danh sách khách

Hỏi nhiều khách theo điều kiện (hơn 10 khách, hay lọc, hay xếp khác "nợ nhiều nhất"): `danh_sach_khach`, không dùng
`khach_no_nhieu_nhat` của `tong_quan`.

- `loc`: `qua_han` có quá hạn, `tre_lau` trễ từ 3 tháng, `can_chu_y` mức cần chú ý, `moi` khách mới, `tat_ca`.
- `xep`: `no` nợ nhiều trước, `qua_han`, `lau_chua_tra` lâu chưa trả trước (chưa trả lần nào xếp cuối), `no_cu` nợ cũ trước.
- `mat_hang`: chữ như "sầu riêng", "dừa". `toi_da` mặc định 20, tối đa 40; `so_khach_khop` là số khách khớp thật.
- `tong_no_khop_vnd`, `tong_qua_han_khop_vnd` cộng mọi khách khớp, kể cả dòng không trả về. Có `tre_thang`: nợ đã trễ là
  `tre_vnd` (từng khách), `tong_tre_khop_vnd` (cả nhóm).
- Có `khach_id` từng dòng: tra tiếp `no_khach`, `so_khach_thang` không cần `tim_khach`.

Màn: muốn xem từ 3 khách thì gọi `man_co_san` `danh_sach_khach` với đúng `loc`, `xep`, `mat_hang`, `tre_thang`, `so_sanh`,
`toi_da` (thay cho `danh_sach_khach` và `dung_man`; bot chọn cột), rồi viết chữ theo `goi_y`.
