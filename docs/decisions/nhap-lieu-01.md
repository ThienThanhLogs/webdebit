# NHAP-LIEU-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Nhập liệu Sổ khách được sửa tận gốc bằng kiến trúc, không vá từng thẻ. Thiết kế, bất biến, các chặng ở [spec](../../specs/kiem-nhap-lieu.md).

1. **Một lõi nhập liệu thuần** giữ con trỏ, số đang gõ, hàng đợi và kết quả từng số; thay dần từng cột sau công tắc. **Máy chủ so "số đã thấy"** của đúng ô đó trước khi ghi.
2. **Làm theo bảy chặng, giao từng chặng một.** Mới giao chặng 0: bộ kiểm và tài liệu, không sửa mã sản phẩm, không đổi cách nhập, không đụng dữ liệu thật.
3. **Lỗi đã biết có baseline rõ.** Lỗi mới làm đỏ; lỗi cũ hết thì cũng đỏ tới khi có người ghi nhận. Không bỏ phép kiểm hay bỏ qua ca để lấy xanh.
4. **Bộ nhanh chạy mỗi PR, bộ sâu chạy đêm.**
5. **PR chạy tình huống và seed cố định; seed mới chỉ ở lượt đêm và chạy tay, báo riêng** (30/12/2026). Lỗi mới ở lượt đêm vẫn đỏ. Ca phát lại không ổn định thì ghi chưa thể baseline.
6. **Lượt ngẫu nhiên không tự gán nguyên nhân** (30/12/2026). Bỏ cơ chế sửa chuỗi rồi chạy lại để đoán "lỗi này của thẻ nào". Mọi vi phạm được lưu và báo đỏ là "chưa nhận diện", dù giống lỗi đã biết; chuỗi chưa kiểm đủ là "không kết luận được", cũng không báo đạt. Khớp baseline chỉ có ở đúng ca và seed đã khai. Đêm có hai lượt: đầy đủ, chấp nhận đỏ tới khi web hết lỗi; và sạch, luôn ghi rõ mọi thao tác và tình huống không kiểm. Ở lượt sạch, từ chối một số mà không có lý do cũng là vi phạm, dù màn có báo.

## Ngày / nguồn

29/12/2026, người dùng, chat: "Mình duyệt hướng kiến trúc và cho phép triển khai chặng 0." và "Chưa tự merge, deploy hoặc triển khai chặng tiếp theo." Hướng do Claude đề xuất sau điều tra cùng ngày; người dùng đặt mục tiêu "loại bỏ cả một lớp lỗi nhập liệu trong tương lai, không chỉ làm xanh 19 thẻ lỗi hiện tại".

Điểm 5: 30/12/2026, chủ dự án duyệt, Codex chuyển lời: "mỗi PR chạy bộ tình huống và seed cố định kiểm regression; ban đêm khám phá seed mới và báo riêng".

Điểm 6: 30/12/2026, chủ dự án, chat: "Đồng ý hướng bỏ cơ chế tự quy lỗi bằng cách biến đổi chuỗi. Chưa duyệt thu hẹp cảnh báo đêm", rồi "Duyệt triển khai thiết kế này trong PR 1227". So hai phiên bản web trên cùng chuỗi để thành bước tùy chọn sau chặng 0, chưa làm.

## Hiệu lực và giới hạn

- Chưa đổi luật nào đang chạy. [`HANG-DOI-GIU-SO-01`](hang-doi-giu-so-01.md), [`GIA-DON-VI-01`](gia-don-vi-01.md), [`PHI-ROI-O-01`](phi-roi-o-01.md) giữ nguyên.
- CÒN MỞ: ba câu ở mục 10 của spec. Câu 3 (một ô xung đột thì ô khác vẫn ghi) sẽ thay điểm (4) của `HANG-DOI-GIU-SO-01` nếu được chọn.
- Tám thao tác lượt sạch bỏ ra, tên file, số chuỗi, giờ chạy đêm, và việc xếp v445 tới v448 vào chặng 1 là Claude đề xuất.
