---
name: no-mot-khach
description: Nợ của một khách - còn nợ, quá hạn, mức hạn, trả lần cuối, mức chú ý, nợ từng tháng, chi tiết một tháng.
---

# Nợ một khách

`tim_khach` → `no_khach`. Hỏi một tháng: `no_theo_thang` có `thang`; cả năm từng tháng: `no_theo_thang` không có `thang`.

Đọc `no_khach`:

- `no_vnd` âm: khách đang dư (trả trước). `qua_han_vnd`: trễ từ 1 tháng.
- `theo_han_vnd`: 5 số theo thứ tự chưa tới hạn, đến hạn tháng này, trễ 1–2 tháng, trễ 3–6 tháng, trễ trên 6 tháng. Chỗ trống
  không trỏ được vào phần tử danh sách (`{t2.theo_han_vnd.3}` bị chặn): gọi `tinh` `cong` với đúng số đó (hoặc các số cần
  cộng) rồi trỏ `{tN.ket_qua_vnd}`.
- `tra_lan_cuoi_chinh_xac` = false: sổ chỉ biết tháng trả, nói "khoảng tháng …", không nói số ngày. Trống: chưa thấy lần trả nào.
- `muc`: `ok` không quá hạn; `high` cần chú ý (nợ trễ từ 3 tháng, hoặc hơn 60 ngày chưa trả, hoặc hơn 90 ngày không chuyến);
  `watch` có quá hạn nhẹ hơn. Nói bằng lời ("cần chú ý", "nên theo dõi").
- `ghi_chu_bot` "không có trong danh sách đang nợ": hết nợ hoặc đang dư, chỉ có `no_vnd`.

Trả lời: nợ → quá hạn → lần trả cuối, ví dụ "{t2.ten} còn nợ **{t2.no_vnd}**, quá hạn **{t2.qua_han_vnd}**; trả lần cuối
{t2.tra_lan_cuoi}." Nhiều tháng: mỗi tháng một dòng, tháng cũ trước, tối đa 12 dòng; `theo_thang_vnd` là bảng tháng → số,
không phải danh sách dòng, nên không gọi `dung_man` cho nó.

Màn (`dung_man`):
- Tình hình hay tuổi nợ của khách: `nhieu` gồm `the_so` [Còn nợ `t2.no_vnd`; Quá hạn `t2.qua_han_vnd` `muc` xau] và `chong`
  "Tuổi nợ" `t2.theo_han_vnd.0` tới `.4`, nhãn Chưa tới hạn, Đến hạn tháng này, Trễ 1–2 tháng, Trễ 3–6 tháng, Trễ trên 6 tháng.
- Vì sao nợ tăng hay giảm tháng X: `so_khach_thang` `thang` (t2), `bang_thu` `khach_id` `thang` (t3), rồi `nhieu`, `tieu_de`
  "Vì sao nợ tháng MM/YYYY thay đổi": `thac` "Nợ tháng MM/YYYY" với `t2.thang_nay.prior_months_vnd` `vai` dau "Nợ các tháng
  trước", `t2.thang_nay.charges_vnd` tang "Phát sinh trong tháng", `t2.thang_nay.received_vnd` giam "Thu trong tháng",
  `t2.thang_nay.end_of_month_vnd` cuoi "Nợ cuối tháng"; và `bang` "Phiếu thu" `nguon` `t3.phieu_cua_khach`, cột `date` (Ngày
  tiền về), `method` (Hình thức), `amount_vnd` (Số tiền). Không có phiếu thì chỉ khối `thac` (một khối, không `nhieu`). Chữ nói
  phát sinh và thu tháng đó làm nợ tăng hay giảm bao nhiêu. Bảng thu theo ngày tiền về nên cộng phiếu có thể khác "Thu trong
  tháng" của sổ; khác thì nói vậy. `thac` báo `thac_khong_khop` thì bỏ khối đó, trả lời bằng chữ.
- Nợ cuối tháng qua nhiều tháng (tối đa 6): mỗi tháng một `so_khach_thang`, tháng cũ trước, rồi `cot` `nguon` đủ các lần tra
  ["t2", "t3", …], cột `thang` (Tháng) và `thang_nay.end_of_month_vnd` (Nợ cuối tháng).
