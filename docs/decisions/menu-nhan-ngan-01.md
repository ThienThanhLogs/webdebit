# MENU-NHAN-NGAN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Menu trái của mọi trang (menu chung `app-nav` và menu viết sẵn của Sổ khách) theo **phương án A** trên canvas thiết kế, trang "Menu trái: nhãn ngắn, gom nhóm (9/12)":

1. **Nhãn một dòng.** Trên menu, "Công nợ theo tháng" đổi thành **Nợ tháng** và "Báo cáo tháng" đổi thành **Báo cáo**. Rê chuột vào mục thì thấy tên đầy đủ (`title`). Tiêu đề của từng trang vẫn giữ tên đầy đủ.
2. **Các ô cao đều nhau**, tối thiểu 48px. Trước đây ô tối thiểu 44px, và nhãn dài xuống hai, ba dòng nên các ô cao lệch nhau.
3. **Mục đang mở dễ thấy hơn.** Ngoài nền sáng có sẵn, mục đó có thêm vạch dọc 3px màu `--nav-active` sát mép trái dải menu, chữ trắng và nét biểu tượng đậm hơn.
4. **Thứ tự các mục giữ nguyên.** Không gom nhóm, không gợi ý phím "/" ở ô Tìm kiếm, và Quản trị vẫn hiện số sổ còn việc. Ba ý này thuộc phương án B, người dùng không chọn.

Từ 10/12/2026, màn máy tính không còn nút ☰ (`SO-GON-08` mục 16), nên thêm chiều cao cho các ô mà dải menu vẫn lọt khung 1280×560. Trên điện thoại, menu bung ra (☰) vẫn dùng nhãn ngắn, và vạch của mục đang mở nằm sát mép trái.

Không đổi DB, SQL, API, tiền hay quyền.

## Ngày / nguồn

11/12/2026, người dùng chốt trong chat: "Chốt A". Họ đã xem ba dải (Hiện tại, A, B) trên canvas. Ngày 9/12/2026, Claude đưa ra 6 ý nâng cấp thanh menu khi người dùng hỏi "có idea gì nâng cấp UI cho cái thanh này ko?" và dựng mockup lên canvas. Ngày 11/12, trước khi người dùng chốt, Claude sửa lại mockup cho khớp menu đang chạy (bỏ nút ☰).

## Hiệu lực và giới hạn

**Sửa đổi 30/12/2026** ([`DOI-CHIEU-01`](doi-chieu-01.md)): nhãn "Báo cáo" đổi thành "Đối chiếu", tên đầy đủ "Đối chiếu chuyến". Vị trí trong menu không đổi.

**Sửa đổi 17/12/2026** ([`AUDIT-UX-1217`](audit-ux-1217.md) mục 6, người dùng chốt "Đúng kiểu này"): trên điện thoại menu bung ra giống nhau ở mọi trang, Tìm kiếm đứng đầu, phần trang bên cạnh tối đi và bấm vào đó là đóng. Thứ tự các mục không đổi.

ĐÃ CHỐT (phương án A). Trạng thái triển khai ghi theo lượt `Deploy hao`. Nếu sau này muốn làm phương án B (gom nhóm, đổi chỗ Báo cáo, chấm thay số trên Quản trị) thì phải hỏi lại người dùng, vì đổi thứ tự mục làm người dùng bấm nhầm trong vài ngày đầu.
