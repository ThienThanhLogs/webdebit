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
