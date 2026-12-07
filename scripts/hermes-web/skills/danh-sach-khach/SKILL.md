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
- `tong_no_khop_vnd`, `tong_qua_han_khop_vnd` cộng mọi khách khớp, kể cả dòng không trả về: dùng cho câu "tổng nợ của các khách …".
- Có `khach_id` từng dòng: tra tiếp `no_khach`, `so_khach_thang` không cần `tim_khach`.

Màn: từ 3 khách gọi `dung_man` `loai` `bang`, `nguon` `tN.khach` (tN là mã kết quả `danh_sach_khach`), cột chọn theo câu hỏi
trong `ten` (Khách), `no_vnd` (Còn nợ), `qua_han_vnd` (Quá hạn), `qua_han_lau_vnd` (Trễ từ 3 tháng), `thang_no_cu_nhat` (Nợ từ
tháng), `tra_lan_cuoi` (Trả lần cuối), `so_ngay_tu_lan_tra` (Số ngày chưa trả), `mat_hang` (Mặt hàng); tối đa 6 cột. Chữ nêu số
khách khớp, tổng, khách đầu; `so_khach_khop` lớn hơn số dòng thì nói còn bao nhiêu và mời mở Tổng quan.

Trễ trên/từ ba tháng: `tre_thang=3`, `so_sanh=gt/gte`. Hai tháng vừa rồi: `khoang_thoi_gian`; nêu khoảng dùng.
