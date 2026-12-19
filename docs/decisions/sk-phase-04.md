# SK-PHASE-04

[← Sổ quyết định](../decisions.md)

## Quyết định

Sau khi tự bấm thử L1, L2, L3 và L4, người dùng **bỏ lựa chọn lấy L4 làm nền** và quay về **bố cục Sổ khách đang chạy**. Việc còn lại là nâng phần nhìn và chi tiết từng thành phần. **Chưa triển khai code.**

1. **Giữ tám khu của bố cục gốc, đúng thứ tự:** menu trái, đầu sổ, cảnh báo, dải năm tháng, tổng kết tháng bên trái, phiếu thu bên phải, bảng chuyến, dòng Cộng. Được chỉnh tỷ lệ, chiều cao, khoảng cách, cách gập mở và màn hẹp.
2. **Không mặc định đưa tổng kết và phiếu thu xuống chân sổ.** Không biến cả màn thành bảng tính.
3. **Kế thừa có chọn lọc:** màu theo nghĩa, cột trống ẩn khi thiếu chỗ, số tạm tính, mở chi tiết khi cần, giữ chỗ đang đứng, bảng chia phiếu theo tháng (không hiện thường trực), thanh bảng gọn, thao tác bàn phím.
4. **Giữ hướng nhìn D và thông số mốc:** navy, nền sáng, Segoe UI, dòng 35px, số nợ 24px, tiền đầy đủ và căn phải. Được đổi thông số nếu có bằng chứng thị giác.
5. **Không thêm thẻ số, không tô màu hết thân cột, không biến mọi nút thành hình hay thành nút có viền.**
6. **Chế độ Tập trung chỉ là thử nghiệm,** không thêm nếu lợi ích nhỏ.
7. Mâu thuẫn với quyết định bố cục trước đây thì theo quyết định này.

## Ngày / nguồn

19/12/2026, chat: "Lấy layout production ban đầu làm nền tảng chính. Kế thừa có chọn lọc những cải tiến tốt từ các phase trước.", kèm đề bài Phase 04.

## Hiệu lực và giới hạn

ĐÃ CHỐT bảy điểm trên. CHƯA CODE, CHƯA TRIỂN KHAI: không sửa web đang chạy, công thức tiền, quyền hay token dùng chung; không merge.

Thay [SK-PHASE-03](sk-phase-03.md) mục 1 (khung của L1), mục 2 (chân sổ gập mở) và mục 9 (số chuyến tối thiểu, đặt cho L4). Các mục còn lại của SK-PHASE-03 và cả [SK-PHASE-02](sk-phase-02.md) vẫn dùng.

ĐỀ XUẤT, chờ duyệt hình: bản A ở [`25`](../../livrables/phase-04-so-khach/25-original-refined-comparison.html), từng thành phần ở [`26`](../../livrables/phase-04-so-khach/26-component-detailing.html), cách làm ở [`27`](../../livrables/phase-04-so-khach/27-visual-design-decisions.md).

CÒN MỞ: cách chọn nhiều dòng (Q19). Bấm một lần để gõ thì giữ như web hôm nay cho tới khi có người nhập dùng thử.
