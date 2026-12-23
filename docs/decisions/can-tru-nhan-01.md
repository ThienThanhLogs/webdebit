# CAN-TRU-NHAN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Ở hộp Ghi phiếu thu, **Cấn trừ chỉ là tên hình thức**, để biết khách trả bằng cách nào, như Thu tiền, Ứng trước, Khác.

1. Chọn Cấn trừ thì không hỏi sổ nào. Phiếu ghi như phiếu thu thường: chỉ trừ nợ sổ đang mở, đi bước xem lại, nhận cả "Không rõ ngày".
2. Trừ tiền dư của một sổ khác thì vào ⋯ (Thao tác khác) → "Cấn trừ từ sổ khác…". Ô Lấy từ sổ hiện ra; chọn sổ, xác nhận, hai sổ ghi trong một lệnh như [`CT-2SO`](ct-2so.md). Bấm lại hàng Hình thức thì ô này đóng.
3. Bỏ lựa chọn "Ngoài sổ" trong danh sách sổ: phiếu Cấn trừ thường chính là nó.

Mục 2 là đề xuất của Claude, người dùng nhận cùng lúc. Lý do giữ: sổ A dư 100, sổ B nợ 50, lấy tiền của A trả cho B. Chỉ ghi Cấn trừ ở B thì A vẫn dư 100, đúng phải còn 50; 50 bị tính hai lần.

## Ngày / nguồn

23/12/2026, chat. Người dùng: "actually the user dont use this feature, they just choose the method so they understand how did customer pay money", rồi "Make it a label".

Số đếm trên `hao` cùng ngày (chỉ đọc): người nhập đã ghi 86 phiếu từ 22/10/2026, không phiếu nào mang hình thức Cấn trừ, chưa có cặp cấn trừ hai sổ nào; 3 phiếu nhắc cấn trừ ở ô ghi chú.

## Hiệu lực và giới hạn

ĐÃ CHỐT. Thay ý "chọn `CẤN TRỪ` thì phải chọn sổ lấy tiền" và "giữ lựa chọn Ngoài sổ" của [`CT-2SO`](ct-2so.md); luật tiền, chặn vượt dư, hủy cả cặp của CT-2SO giữ nguyên. Không đổi máy chủ, schema hay phiếu đã ghi.

- Đã thu và Bảng thu cộng mọi hình thức, kể cả Cấn trừ, như trước.
- Thao tác khác chỉ còn mục này: Dán nhiều phiếu và Chia cho nhiều sổ bỏ cùng ngày ([`PHIEU-WEB-01`](phieu-web-01.md) mục 2, 3).
