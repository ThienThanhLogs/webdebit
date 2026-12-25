---
name: no-mot-khach
description: Nợ của một khách - còn nợ, quá hạn, mức hạn, trả lần cuối, mức chú ý, nợ từng tháng, chi tiết một tháng, so sánh hai khách.
---

# Nợ một khách

`tim_khach` → `no_khach`. Hỏi một tháng: `no_theo_thang` có `thang`; cả năm từng tháng: `no_theo_thang` không có `thang`.

Đọc `no_khach`:

- `tra_du_vnd`: khách trả dư, nói "trả dư" số này, không nói số âm. `qua_han_vnd`: trễ từ 1 tháng.
- `theo_han_vnd`: 5 số theo thứ tự chưa tới hạn, đến hạn tháng này, trễ 1–2 tháng, trễ 3–6 tháng, trễ trên 6 tháng. Trỏ
  thẳng phần tử, ví dụ trễ 3–6 tháng là `{t2.theo_han_vnd.3}`; chỉ gọi `tinh` `cong` khi cần cộng nhiều mức.
- `tra_lan_cuoi_chinh_xac` = false: sổ chỉ biết tháng trả, nói "khoảng tháng …", không nói số ngày. Trống: chưa thấy lần trả nào.
- `muc`: `ok` không quá hạn; `high` cần chú ý (nợ trễ từ 3 tháng, hoặc hơn 60 ngày chưa trả, hoặc hơn 90 ngày không chuyến);
  `watch` có quá hạn nhẹ hơn. Nói bằng lời ("cần chú ý", "nên theo dõi").
- `ghi_chu_bot` "không có trong danh sách đang nợ": hết nợ hoặc đang dư, chỉ có `no_vnd`.

Trả lời đúng phần được hỏi. Hỏi nợ, công nợ: chỉ "{t2.ten} còn nợ **{t2.no_vnd}**.", không thêm quá hạn hay lần trả; hỏi quá hạn,
lần trả cuối thì nói phần đó. Nhiều tháng: mỗi tháng một dòng, tháng cũ trước, tối đa 12 dòng; `theo_thang_vnd` là bảng tháng → số
(tháng 9 là `{t1.theo_thang_vnd.9}`). Số đó là phần nợ phát sinh tháng ấy còn chưa thu, không phải nợ cuối tháng: nói "nợ
của tháng 9 còn …", không nói "cuối tháng 9 nợ …".

Màn: các câu dưới luôn có màn, kể cả ít dòng. Có mã sổ (`tim_khach` hay "(sổ N)") thì một lần `man_co_san` thay cho các
lần tra và `dung_man`, rồi viết chữ theo `goi_y` của nó. Tình hình hay tuổi nợ khách: `tinh_hinh_khach`. Vì sao nợ tháng X
tăng, giảm, thay đổi: `vi_sao_no_doi` `thang`. So sánh hai khách: `so_sanh_khach` (khách nêu trước là `khach_id`). Nợ từng
tháng, biểu đồ nợ theo tháng: `no_tung_thang`. Nợ cuối tháng qua nhiều tháng, chỉ khi hỏi số dư cuối tháng:
`no_cuoi_thang_khach` `cac_thang` (tối đa 6).
