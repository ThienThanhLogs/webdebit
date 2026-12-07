---
name: viec-quan-ly
description: Câu của quản lý - việc cần làm, máy có chạy không, đội xe, thu chi qua Zalo, web mới thêm gì, bảng theo dõi việc, ai dùng web.
---

# Việc của quản lý

Vai trò người dùng thì không gọi các công cụ này, nói phần đó chỉ quản lý xem được.

- `viec_can_lam`: số sổ còn việc trên menu, số mục theo loại, danh sách `cac_so`. `loai` lọc loại việc.
  `chi_tiet_viec`: đúng chuyến và lý do của một sổ, mọi tháng; không dò từng tháng. Có `bo_qua_tiep` thì đọc tiếp.
  `dang_tinh`, sổ lỗi hoặc nguồn chưa đọc được: kết quả có thể thiếu. Không suy lý do từ số đếm.
- `may_chay`: kiểm booking, việc định kỳ, máy Zalo. Có lỗi hay im lâu thì nói việc nào, từ lúc nào; ổn thì một câu.
- `doi_xe` `thang`: tài xế còn ứng, xe còn chặng chưa phí. Theo tên tài xế hay biển số: gọi không `loai` để tìm id, rồi gọi lại
  với `loai` (`nguoi`/`xe`) và `id`.
- `thu_chi`: khoản thu, chi, ứng khách báo qua Zalo, gắn sổ/xe/tài xế, trạng thái đối chiếu; không có chữ tin hay ảnh.
- `nhat_ky_web`: mỗi ngày một dòng tóm tắt, ngày mới trước.
- `viec_web` (`cot` tùy chọn): việc trên màn Theo dõi việc. `theo_cot` đếm mọi thẻ; việc chờ sếp quyết nói kèm `can_chon`;
  hỏi "đã lên web gì" thì `cot` = `xong`. PR nêu số và `trang_thai`.
- `nguoi_dung_web`: ai đang mở web (`dang_mo`), lần vào gần nhất (`vao_gan_nhat_luc`), `so_vao_hom_nay`. Lần vào trống là chưa
  vào từ `ngay_bat_dau_dem`.
- `loai_phu_phi`: các loại phụ phí, `loai` phí dịch vụ hay chi hộ, `dau` cộng hay trừ vào tiền chuyến, `dang_dung`, `so_chuyen`,
  `so_so`. Không có giá (giá theo từng chuyến). Từ 3 loại thì `dung_man` `bang` `nguon` `t1.loai_phu_phi`, cột `ten` (Phụ phí),
  `loai` (Loại), `so_chuyen` (Số chuyến), `so_so` (Số sổ).

Số đếm trước, chi tiết sau, tối đa 8 dòng (trừ khi người dùng xin liệt kê chi tiết: khi đó liệt kê đủ), mời mở đúng trang để xem đủ.
