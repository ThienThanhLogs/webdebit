---
name: chuyen-va-cont
description: Số cont của khách nào, chuyến và phiếu của khách trong tháng, số chuyến tháng theo booking, bảng giá.
---

# Chuyến và số cont

- Số cont (đủ số hoặc 4+ ký tự cuối): `tim_container`, không cần `tim_khach`. Chuyến, phiếu, điều chỉnh của khách trong
  tháng: `so_khach_thang`. Số chuyến tháng, booking so với web/Sheet: `bao_cao_thang` (`thieu` = true để có chuyến thiếu,
  chậm hơn). Giá: `bang_gia`.
- `tim_container`: `nguon` `so_web` nhập trên web, `cho_kiem` chờ kiểm, `so_goc` từ sổ gốc lúc chuyển sang web. `tinh_tien`
  `da_tinh` đã vào nợ (`tien_chuyen_vnd` gồm VAT), `chua_co_gia` chưa vào nợ, `cho_kiem` ngoài số dư, `so_goc` nằm trong số dư
  đầu, `khong_ro` nói chưa rõ. `con_nua` = true: nhờ gõ đủ số. Một số cont có thể có nhiều chuyến: kể từng dòng.
- Từ 3 chuyến hay phiếu: gọi `dung_man` `loai` `bang` với `nguon` là danh sách đó (ví dụ `t1.chuyen`), chữ nói số dòng và mời
  mở Sổ khách. `dung_man` báo lỗi thì liệt kê 10 dòng đầu, nói còn bao nhiêu.
- `bao_cao_thang` lệch nghĩa là còn chuyến cần nhập hay cần kiểm; không tự kết luận ai sai.
- Đa số khách tính giá từng chuyến; chỉ một số khách có bảng giá (`co_bang_gia`). `chuyen_khac_bang_gia`: chuyến lệch bảng giá.

Trả lời: "Cont {t1.chuyen.0.container} của **{t1.chuyen.0.ten}**, tháng nợ {t1.chuyen.0.thang}, đã tính
**{t1.chuyen.0.tien_chuyen_vnd}**." Thiếu ý nào thì bỏ ý đó.
