# NHAP-LIEU-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Nhập liệu Sổ khách được sửa tận gốc bằng kiến trúc, không vá từng thẻ. Thiết kế, bất biến, các chặng ở [spec](../../specs/kiem-nhap-lieu.md).

1. **Một lõi nhập liệu thuần** giữ con trỏ, số đang gõ, hàng đợi và kết quả từng số; thay dần từng cột sau công tắc. **Máy chủ so "số đã thấy"** của đúng ô đó trước khi ghi.
2. **Làm theo bảy chặng, giao từng chặng một.** Mới giao chặng 0: bộ kiểm và tài liệu, không sửa mã sản phẩm, không đổi cách nhập, không đụng dữ liệu thật.
3. **Lỗi đã biết có baseline rõ.** Lỗi mới làm đỏ; lỗi cũ hết thì cũng đỏ tới khi có người ghi nhận. Không bỏ phép kiểm hay bỏ qua ca để lấy xanh.
4. **Bộ nhanh chạy mỗi PR, bộ sâu chạy đêm.**

## Ngày / nguồn

29/12/2026, người dùng, chat: "Mình duyệt hướng kiến trúc và cho phép triển khai chặng 0." và "Chưa tự merge, deploy hoặc triển khai chặng tiếp theo." Hướng do Claude đề xuất sau điều tra cùng ngày; người dùng đặt mục tiêu "loại bỏ cả một lớp lỗi nhập liệu trong tương lai, không chỉ làm xanh 19 thẻ lỗi hiện tại".

## Hiệu lực và giới hạn

- Chưa đổi luật nào đang chạy. [`HANG-DOI-GIU-SO-01`](hang-doi-giu-so-01.md), [`GIA-DON-VI-01`](gia-don-vi-01.md), [`PHI-ROI-O-01`](phi-roi-o-01.md) giữ nguyên.
- CÒN MỞ: ba câu ở mục 10 của spec. Câu 3 (một ô xung đột thì ô khác vẫn ghi) sẽ thay điểm (4) của `HANG-DOI-GIU-SO-01` nếu được chọn.
- Tên file, số chuỗi, giờ chạy đêm, và việc xếp `moi-2` tới `moi-5` vào chặng 1 là Claude đề xuất.
