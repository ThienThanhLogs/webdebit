# CONSIGNEE-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 10/12/2026: **một sổ cảng (mã sổ 107) có thêm cột Consignee ở Sổ khách và ở debit note**, vì khách của sổ mua bảo hiểm theo người nhận hàng (consignee) và cần đối chiếu.

1. **Nguồn:** cột CONSIGNEE của tab tháng trong file booking (ngay sau SHIPPER), đọc như các cột tùy chọn khác của bản chụp booking. Chữ giữ nguyên, chỉ cắt khoảng trắng hai đầu. Không ghi DB, không sửa trên web: sai thì sửa ở file booking.
2. **Ghép vào chuyến:** chuyến web nhận chữ khi ghép chắc đúng một dòng booking READY đã gắn đúng sổ đó (cùng container, ngày lệch không quá 3 ngày, luật (1) của [`NGUON-CHUYEN-01`](nguon-chuyen-01.md)), và dòng đó chỉ ghép một chuyến của sổ. Luật ghép dùng chung với giá booking ([`GIA-BOOKING-01`](gia-booking-01.md)). Ghép không chắc, dòng sổ gốc, dòng Sheet chờ duyệt: ô trống.
3. **Sổ khách:** cột Consignee ngay sau Shipper, chỉ xem. Chữ dài bị cắt "…", rê chuột xem đủ. Bản chụp booking thiếu thì cột vẫn còn, ô trống.
4. **Debit note v4:** cột Consignee 收货人 ngay sau Shipper, ở cả bản in và Excel; chữ bỏ dấu như mọi ô Latin của chứng từ. Bản in: Shipper và Consignee chia đều phần co giãn của bảng. Excel: Consignee là cột E (các cột sau lùi một), rộng theo chữ dài nhất, tối đa 40.
5. **Sổ nào có cột:** danh sách mã sổ `CONSIGNEE_BOOKS` trong `cong-no-web-handoff/web/v7_consignee.py`; thêm sổ là thêm mã. Repo chỉ ghi mã sổ, không ghi tên khách. Sổ khác không có cột, không đổi gì.

Không đổi tiền, phân bổ, khóa tháng, quyền hay mẫu debit note v3 (`hao` đang dùng v4). Chuyến bộ (tab CONT BỘ) không đọc cột này.

## Ngày / nguồn

10/12/2026, chat. Người dùng báo khách của sổ này xin "link thêm cái CONSIGNEE", vì mua bảo hiểm dựa trên cột này. Claude hỏi chỗ hiện và phạm vi. Người dùng chọn "Debit note + Sổ khách" và chỉ sổ đó, không phải mọi sổ.

Cách làm ở mục 2–5 (ghép chắc như giá booking, cột chỉ xem, chia chỗ trên chứng từ, danh sách mã sổ trong code) là ĐỀ XUẤT của Claude.

## Hiệu lực và giới hạn

ĐÃ CHỐT 10/12/2026. Lên `hao` qua `Deploy hao` khi PR merge; bản chụp booking có cột CONSIGNEE từ lượt đồng bộ kế tiếp sau đó. Chuyến ghép không chắc thì ô trống: người xem đối chiếu file booking.
