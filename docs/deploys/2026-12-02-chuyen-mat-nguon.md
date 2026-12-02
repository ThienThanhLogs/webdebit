# Chuyến mất nguồn booking: người dùng xóa nhầm 16 chuyến, máy dán lại, ghi lại giá (2/12/2026)

**ĐÃ GHI trên `hao` ngày 2/12/2026, khoảng 17:47 giờ VN.** Người dùng nhờ "check lại khách" vì thấy đồng bộ có vẻ sai, Claude báo
nguyên nhân rồi hỏi; người dùng trả lời "Làm cả hai" (ghi lại giá và sửa bộ dò). Ghi DB theo [`TU-LAM-01`](../decisions/tu-lam-01.md).
Sửa bộ dò ở PR riêng, luật trong [spec](../../specs/v7-sheet-contract.md#nguồn-mất-nhiều-dòng-cùng-lúc-không-báo-sheet-đã-xóa-2122026).

## Chuyện gì đã xảy ra

- Lượt chụp `CONT_NGUON` 14:15 mất 63 dòng: các dòng booking cuối tháng 11 nằm ở tab `THÁNG 12/2026` của file booking, mà tab gộp
  chưa lấy được tab đó. Khoảng 16:50 tab đọc lại được ([nhật ký cấu hình tháng 12](2026-12-02-cau-hinh-ps-thang-11.md)); lượt
  17:00 có lại đủ, không chuyến web nào còn thiếu nguồn.
- Trong khoảng đó web báo "Sheet đã xóa" cho 66 chuyến ở khoảng 20 sổ. Ở sổ mã 155, người dùng xóa 16 chuyến tháng 11 (16:42–16:43)
  và chọn "Giữ web" cho 5 chuyến tháng 12. Đọc file booking (chỉ đọc): cả 21 container đều có ở tab `THÁNG 12/2026`, đúng chủ hàng
  của sổ, nên là chuyến thật.
- `get_ledger` không trả chuyến đã xóa, nên lượt chụp 17:00 thấy 16 dòng là chuyến mới; máy 15 phút dán lại cả 16 lúc 17:03, cùng ngày,
  booking, hãng tàu, nơi đi như chuyến cũ, **chưa có giá** (máy chép giá từ Sheet sổ nợ đã tắt từ 1/12).

## Ghi lại giá

| Mục | Kết quả |
| --- | --- |
| Sổ | mã 155, tháng 11/2026 đang mở |
| Ghép | chuyến mới ghép sự kiện `trip_delete` cùng sổ theo container + ngày: 16/16 khớp một-một |
| Ghi | `edit_trip_price` (role `v7_app`, actor `claude`), một lệnh một chuyến, cho 12 chuyến cũ có đơn giá; 4 chuyến cũ chưa có giá để nguyên |
| Bản trước | `pg_dump -Fc` toàn DB, `pg_restore --list` đọc được (1117 dòng), sha256 kèm theo; `get_ledger` trước/sau |

## Kiểm sau khi ghi

- Đơn giá và thành tiền từng chuyến bằng giá trong sự kiện xóa của chuyến cũ (12/12).
- Tổng còn nợ của sổ tăng đúng bằng tổng 12 đơn giá; phiên bản sổ 192 → 204, không lỗi.
- 4 chuyến còn chưa giá giống trước khi xóa.
- Chỉ sổ 155 có chuyến đồng bộ bị xóa trong khoảng 14:15–17:00 (đã quét mọi chuyến đồng bộ từ 15/11 ở mọi sổ).

**Bằng chứng:** thư mục `backup-20261202-gia-so-155` trong `/srv/v7` trên `hao`, ngoài Git (quyền 700): dump, sha256, bản ánh xạ,
log từng lệnh, `get_ledger` trước/sau, lệnh đã chạy.

## Rollback

Mỗi giá là một sự kiện `price_edit` trên chuyến 748–763 của sổ 155: sửa giá về trống trên web (tháng 11 đang mở), hoặc khôi phục
dump nếu cần cả DB.

## CÒN MỞ

- 4 chuyến của sổ 155 ngày 29–30/11 chưa có giá, như trước khi xóa: người dùng nhập.
