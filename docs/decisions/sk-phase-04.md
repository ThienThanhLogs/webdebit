# SK-PHASE-04

[← Sổ quyết định](../decisions.md)

## Quyết định

Sau khi tự bấm thử L1, L2, L3 và L4, người dùng **bỏ lựa chọn lấy L4 làm nền** và quay về **bố cục Sổ khách đang chạy**. Việc còn lại là nâng phần nhìn và chi tiết từng thành phần. **Chưa triển khai code.**

1. **Giữ tám khu của bố cục gốc, đúng thứ tự:** menu trái, đầu sổ, cảnh báo, dải năm tháng, tổng kết tháng bên trái, phiếu thu bên phải, bảng chuyến, dòng Cộng. Được chỉnh tỷ lệ, chiều cao, khoảng cách, cách gập mở và màn hẹp. **Bố cục A đã duyệt làm nền chính thức.**
2. **Không mặc định đưa tổng kết và phiếu thu xuống chân sổ.** Không biến cả màn thành bảng tính.
3. **Kế thừa có chọn lọc:** màu theo nghĩa, cột trống ẩn khi thiếu chỗ, số tạm tính, mở chi tiết khi cần, giữ chỗ đang đứng, bảng chia phiếu theo tháng (không hiện thường trực), thanh bảng gọn, thao tác bàn phím.
4. **Giữ hướng nhìn D và thông số mốc:** navy, nền sáng, Segoe UI, dòng 35px, số nợ 24px, tiền đầy đủ và căn phải. Được đổi thông số nếu có bằng chứng thị giác.
5. **Không thêm thẻ số, không tô màu hết thân cột, không biến mọi nút thành hình hay thành nút có viền.**
6. **Không có chế độ Tập trung.**
7. Mâu thuẫn với quyết định bố cục trước đây thì theo quyết định này.
8. **Phần nhìn lấy lại từ hướng B của Phase 02:** nền xám nhạt, khối trắng, viền mảnh, bo nhỏ, cảnh báo nền vàng nhạt, đầu bảng có nền trung tính, kẻ ngang và dọc rất mảnh, tháng đang xem có nền nhẹ, dòng chọn xanh nhạt, tách rõ tổng kết, phiếu thu và bảng chuyến. Lấy đúng giá trị CSS của B, không đoán.
9. **Giữ của Phase 04:** nợ tạm tính, phân biệt số 0 với chưa có giá, đi tới đúng ô có vấn đề, phân bổ phiếu theo tháng, không dịch bảng khi chọn dòng, dòng Cộng đứng lại, thanh bảng đúng phạm vi, menu cột phụ phí gọn, xem trước khi ghi tiền.
10. **Không lấy số khung viền làm thước đo** thiết kế tốt hơn. Nhãn cảnh báo bấm được không được trông như chữ thường.
11. **Bố cục và cấu trúc của bản 3 đã duyệt.** Màu thì chưa: bản 3 còn trắng quá, các vùng và nhóm cột khó phân biệt, đầu cột nhạt. Người dùng tự chọn màu bằng trang chỉnh màu; không đổi phông, khoảng cách, bo góc hay bố cục để làm đẹp cho một bộ màu.

## Ngày / nguồn

- 19/12/2026, chat: "Lấy layout production ban đầu làm nền tảng chính. Kế thừa có chọn lọc những cải tiến tốt từ các phase trước.", kèm đề bài Phase 04 (mục 1–7).
- 20/12/2026, chat: "Duyệt layout A làm nền tảng chính thức." và "chưa duyệt hoàn toàn visual design" (mục 1, 6, 8–10).
- 20/12/2026, đề bài Phase 04C: "Đã duyệt bố cục và cấu trúc giao diện bản 3 Phase 04. Tuy nhiên, khi xem thực tế, tôi thấy giao diện vẫn hơi trắng xóa" (mục 11).

## Hiệu lực và giới hạn

ĐÃ CHỐT mười một điểm trên. CHƯA CODE, CHƯA TRIỂN KHAI: không sửa web đang chạy, công thức tiền, quyền hay token dùng chung; không merge.

Thay [SK-PHASE-03](sk-phase-03.md) mục 1 (khung của L1), mục 2 (chân sổ gập mở) và mục 9 (số chuyến tối thiểu, đặt cho L4). Thay ba ý của [SK-PHASE-02](sk-phase-02.md): cảnh báo không khung vàng, dải tháng gạch chân, ít đường kẻ dọc. Các mục còn lại của hai quyết định đó vẫn dùng.

CHỜ CHỌN MÀU: trang chỉnh màu ở [`28`](../../livrables/phase-04c-so-khach/28-color-playground.html), đối chiếu với token web ở [`29`](../../livrables/phase-04c-so-khach/29-color-token-mapping.md). Bản 3 gốc ở [`25`](../../livrables/phase-04-so-khach/25-original-refined-comparison.html), từng thành phần ở [`26`](../../livrables/phase-04-so-khach/26-component-detailing.html), cách làm ở [`27`](../../livrables/phase-04-so-khach/27-visual-design-decisions.md).

CÒN MỞ: cách chọn nhiều dòng (Q19). Bấm một lần để gõ thì giữ như web hôm nay cho tới khi có người nhập dùng thử.
