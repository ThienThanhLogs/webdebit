# MENU-COT-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng giao trong chat ngày 19/12/2026: rà soát và thiết kế lại menu tiêu đề cột của Sổ khách theo hướng gọn, nhất quán. Các ý dưới đây theo lời giao; giữ nguyên logic nghiệp vụ và nhận diện, không thêm chức năng.

1. **Một thành phần menu chung.** Menu tên cột phí, menu Thêm cột phí và menu ⋯ của dòng dùng chung `CongNoMenu` (`cong-no-menu.js`, kiểu `.cn-menu`). Màn không tự dựng menu nổi riêng.
2. **Mỗi mục một việc ngắn**, có hình bên trái cùng cỡ, cùng nét; chữ thẳng một cột. Không gạch chân, không câu hướng dẫn, không nhắc lại điều nhãn nhóm đã nói.
3. **Nhóm theo phạm vi ảnh hưởng.** Nhãn nhóm nói phạm vi: "Áp dụng cho mọi sổ" hoặc "Chỉ sổ này". Mục không mang tên cột.
4. **Hậu quả về tiền nằm ở bước xác nhận.** Ẩn cột ở mọi sổ, bỏ cột khỏi sổ này và thêm cột Cước tàu thì hỏi trước. Hộp hỏi nói số tiền của tháng đang xem sang cột Khác, sổ khác ra sao, tổng tiền và số nợ không đổi. Nút Thôi nhận tiêu điểm.
5. **Dời cột, dùng cho mọi sổ và thêm loại phí thường** vẫn làm ngay, có Hoàn tác như trước: không đụng tới chỗ của số tiền nào đang có cột.

Chỉ đổi cách hiện và thêm bước hỏi: không đổi API, DB, tiền, quyền, lệnh gửi lên hay Lịch sử.

## Ngày / nguồn

19/12/2026, chat. Phạm vi và các yêu cầu (một thành phần chung, icon SVG bên trái, không gạch chân, bỏ hướng dẫn dài, nhóm theo phạm vi, đưa hậu quả tài chính vào bước xác nhận) là của người dùng. Câu chữ, thứ tự mục, việc nào hỏi và việc nào không ở (4), (5) là cách làm của Claude.

Mẫu tham khảo: [W3C APG Menu Button](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/), [Radix UI Dropdown Menu](https://www.radix-ui.com/primitives/docs/components/dropdown-menu) (bàn phím, tránh mép màn, nhãn nhóm); Airtable, Notion (menu mở từ tên cột); Linear (bớt chữ, hình và chữ thẳng hàng).

## Hiệu lực và giới hạn

Sửa:
- [COT-PHU-PHI-02](cot-phu-phi-02.md) (2) và (3): menu thôi ghi tên cột, số tiền sang cột Khác; Ẩn cột hỏi trước. Hoàn tác giữ nguyên.
- [COT-PHU-PHI-03](cot-phu-phi-03.md) (2): tên mục "Bỏ cột…", hỏi trước.

Sửa đổi 25/12/2026 bởi [COT-PHI-CANH-KHAC-01](cot-phi-canh-khac-01.md): menu Thêm cột phí mở từ dấu + cạnh chữ Khác, chia nhóm theo việc.

Mở rộng [CHUAN-GIAO-DIEN-01](chuan-giao-dien-01.md): menu là một thành phần chuẩn của bộ đó.

Ngoài phạm vi: menu ⋯ ở đầu trang Sổ khách (chỉ còn Lịch sử) và menu "Thao tác" của trang Người dùng còn kiểu riêng. [Spec](../../specs/v7-menu-cot.md).
