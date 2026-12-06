---
name: no-mot-khach
description: Nợ của một khách - còn nợ, quá hạn, mức hạn, trả lần cuối, mức chú ý, nợ từng tháng, chi tiết một tháng, so sánh hai khách.
---

# Nợ một khách

`tim_khach` → `no_khach`. Hỏi một tháng: `no_theo_thang` có `thang`; cả năm từng tháng: `no_theo_thang` không có `thang`.

Đọc `no_khach`:

- `no_vnd` âm: khách đang dư (trả trước). `qua_han_vnd`: trễ từ 1 tháng.
- `theo_han_vnd`: 5 số theo thứ tự chưa tới hạn, đến hạn tháng này, trễ 1–2 tháng, trễ 3–6 tháng, trễ trên 6 tháng. Trỏ
  thẳng phần tử, ví dụ trễ 3–6 tháng là `{t2.theo_han_vnd.3}`; chỉ gọi `tinh` `cong` khi cần cộng nhiều mức.
- `tra_lan_cuoi_chinh_xac` = false: sổ chỉ biết tháng trả, nói "khoảng tháng …", không nói số ngày. Trống: chưa thấy lần trả nào.
- `muc`: `ok` không quá hạn; `high` cần chú ý (nợ trễ từ 3 tháng, hoặc hơn 60 ngày chưa trả, hoặc hơn 90 ngày không chuyến);
  `watch` có quá hạn nhẹ hơn. Nói bằng lời ("cần chú ý", "nên theo dõi").
- `ghi_chu_bot` "không có trong danh sách đang nợ": hết nợ hoặc đang dư, chỉ có `no_vnd`.

Trả lời: nợ → quá hạn → lần trả cuối, ví dụ "{t2.ten} còn nợ **{t2.no_vnd}**, quá hạn **{t2.qua_han_vnd}**; trả lần cuối
{t2.tra_lan_cuoi}." Nhiều tháng: mỗi tháng một dòng, tháng cũ trước, tối đa 12 dòng; `theo_thang_vnd` là bảng tháng → số
(tháng 9 là `{t1.theo_thang_vnd.9}`). Số đó là phần nợ phát sinh tháng ấy còn chưa thu, không phải nợ cuối tháng: nói "nợ
của tháng 9 còn …", không nói "cuối tháng 9 nợ …".

Màn (`dung_man`): các câu dưới luôn dựng màn, kể cả khi ít dòng; xong mới viết chữ. Chỗ dữ liệu theo mã `ma` mỗi kết quả
trả kèm (t1, t2, …), không theo thứ tự trong ví dụ: `tK` là kết quả `no_khach`, `tS` là `so_khach_thang`, `tB` là `bang_thu`.
- Tình hình hay tuổi nợ của khách: `nhieu` gồm `the_so` [Còn nợ `tK.no_vnd`; Quá hạn `tK.qua_han_vnd` `muc` xau] và `chong`
  "Tuổi nợ" `tK.theo_han_vnd.0` tới `.4`, nhãn Chưa tới hạn, Đến hạn tháng này, Trễ 1–2 tháng, Trễ 3–6 tháng, Trễ trên 6 tháng.
- Vì sao nợ tăng, giảm hay thay đổi trong tháng X: `so_khach_thang` `thang` (tS), `bang_thu` `khach_id` `thang` (tB), rồi
  `dung_man` `nhieu`, `tieu_de` "Vì sao nợ tháng MM/YYYY thay đổi": khối 1 `thac` "Nợ tháng MM/YYYY" với
  `tS.thang_nay.prior_months_vnd` `vai` dau "Nợ các tháng trước", `tS.thang_nay.charges_vnd` tang "Phát sinh trong tháng",
  `tS.thang_nay.received_vnd` giam "Thu trong tháng", `tS.thang_nay.end_of_month_vnd` cuoi "Nợ cuối tháng"; khối 2 `bang`
  "Phiếu thu" `nguon` `tB.phieu_cua_khach`, cột `date` (Ngày tiền về), `method` (Hình thức), `amount_vnd` (Số tiền), dù chỉ
  một phiếu. `phieu_cua_khach` rỗng thì chỉ một khối `thac` (`loai` `thac`, không `nhieu`). Chữ nói phát sinh và thu tháng
  đó làm nợ tăng hay giảm bao nhiêu. Bảng thu theo ngày tiền về nên cộng phiếu có thể khác "Thu trong tháng" của sổ; khác
  thì nói vậy. `thac` báo `thac_khong_khop` thì bỏ khối đó, trả lời bằng chữ.
- So sánh hai khách: `tim_khach` rồi `no_khach` cho từng khách (tA của khách nêu trước, tB khách sau), rồi `dung_man`
  `nhieu` `canh` true, `tieu_de` "So sánh A và B", `khoi` đúng thứ tự [`the_so` tên A: Còn nợ `tA.no_vnd`, Quá hạn
  `tA.qua_han_vnd` `muc` xau; `chong` "Tuổi nợ" `tA.theo_han_vnd.0` tới `.4`; `the_so` tên B; `chong` "Tuổi nợ" của B].
  Chữ nói khách nào nợ nhiều hơn, quá hạn nhiều hơn.
- Nợ theo tháng, biểu đồ nợ từng tháng: `no_theo_thang` không có `thang` (tN), rồi `cot` `tieu_de` "Nợ còn của từng tháng"
  `nguon` `tN.no_tung_thang`, cột `thang` (Tháng) và `con_no_vnd` (Còn nợ). Chữ nói tháng nào còn nợ nhiều nhất, tháng cũ
  nhất còn nợ.
- Nợ cuối tháng qua nhiều tháng (tối đa 6), chỉ khi hỏi số dư cuối tháng: mỗi tháng một `so_khach_thang`, tháng cũ trước, rồi
  `cot` `nguon` là mã các lần tra đó theo thứ tự, cột `thang` (Tháng) và `thang_nay.end_of_month_vnd` (Nợ cuối tháng).
