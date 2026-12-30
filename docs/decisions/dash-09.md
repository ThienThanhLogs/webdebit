# DASH-09

[← Sổ quyết định](../decisions.md)

## Quyết định

Tổng quan sửa năm chỗ theo bản rà soát UX 17/12/2026, không đổi cách tính số nào:

1. **Quay lại từ sổ khách thì về đúng dòng vừa mở**, còn đủ số dòng đã mở, dòng đó được tô nền vài giây. Khách đã rời danh sách thì báo một câu, không tô nhầm dòng khác.
2. **Thanh màu chỉ vẽ phần có tiền.** Thanh ngắn chia đúng tỷ lệ, không ép bề rộng từng đoạn. Áp cho cả thanh mặt hàng và thanh hạn trả của từng khách.
3. **Tiêu đề cột ghim** khi cuộn bảng khách. Hàng chip mức rủi ro không ghim vì khung nhìn chỉ cao 560px.
4. **Phạm vi lọc đọc được ngay:** dòng tổng trên bảng (số khách, tiền khớp bộ lọc), nút "Xóa tất cả bộ lọc", cột "Nhóm này" ghi thẳng tên nhóm, dải đầu ghi "mọi hạn trả" khi đang lọc hạn trả. Quy tắc lọc chéo của [`DASH-08`](dash-08.md) giữ nguyên.
5. **Thẻ Thu tháng ghi sẵn tỷ lệ** "Thu bằng N% phát sinh" và nghĩa của vạch đen ("hôm nay"; vạch bỏ 18/12/2026 vì tiền và ngày không chung thước, [`AUDIT-UX-1217`](audit-ux-1217.md) mục 10). Đây là ngoại lệ của bản ít chữ ([`DASH-05`](dash-05.md)): hai câu này trước chỉ có khi rê chuột.

Không làm: chia hai cột 65/35 với bảng khách bên trái. Chỉ có tác dụng ở màn rộng từ khoảng 1490px trong khi khung chính là 1280×560, và đổi bố cục người dùng đã chọn ở [`DASH-07`](dash-07.md). Từ 18/12/2026 người dùng chốt bố cục mới ở [`DASH-10`](dash-10.md): có hai cột từ 1640px.

Spec: [`specs/v7-tong-quan-ra-soat-17-12.md`](../../specs/v7-tong-quan-ra-soat-17-12.md).

## Ngày / nguồn

17/12/2026, chat. Người dùng gửi bản rà soát sáu mục, thao tác trên web thật. Claude đối chiếu code, xác nhận cả sáu mô tả đúng, tìm thêm lỗi cùng kiểu ở thanh hạn trả của từng khách, đề xuất làm năm mục và để mục bố cục hai cột lại. Người dùng trả lời "ok". Cách làm chi tiết trong spec do Claude quyết theo [`CLAUDE-ALL-01`](claude-all-01.md).

## Hiệu lực và giới hạn

ĐÃ CHỐT. Chỉ đổi trang; không API, không migration, không đổi số tiền hay quyền. Trạng thái triển khai ghi theo lượt `Deploy hao`. PR frontend của [`DASH-06`](dash-06.md) sau này thay chip mức rủi ro thì giữ điểm 1, 3, 4. CÒN MỞ: người dùng tự đi lại luồng trên `hao`.

**Đề xuất 25/12/2026:** [`DASH-11`](dash-11.md) dựng lại màn Tổng quan, bỏ tỷ lệ thu; quay lại đúng dòng và ghim tên cột giữ. Chờ người dùng xem.
