# DASH-10

[← Sổ quyết định](../decisions.md)

## Quyết định

Tổng quan đổi bố cục, không đổi số nào:

1. **Một lưới chung.** Mọi khối cùng nền, viền và lề 20px; mép trái thẳng với tên trang, mép phải thẳng với nút Làm mới. Trang dùng hết bề ngang cửa sổ.
2. **Hàng trên** là Còn phải thu (hai phần) và **Đã thu tháng** (một phần), cùng một khuôn: nhãn, số lớn, thanh, hàng số nhỏ. Thẻ Đã thu có ba số nhỏ: Phát sinh, Tỷ lệ thu, Còn lại; tháng đã qua không có ô Còn lại.
3. **Khách cần đòi trước đứng ngay dưới hàng trên**, rồi mới tới Công nợ theo mặt hàng. Từ 1640px khối mặt hàng đứng bên phải bảng khách, đầu cột và từng dòng ngang nhau, kể cả khi đang lọc.
4. **Điện thoại:** Còn phải thu, Khách cần đòi trước, Đã thu, Mặt hàng. Năm nhóm hạn trả gập dưới hai hàng Trong hạn và Quá hạn, chạm hàng nào mở hàng đó; nhóm đang lọc luôn hiện. Thẻ Đã thu chỉ còn số đã thu và Phát sinh.

Thay: thứ tự khối và đánh đổi ở [`DASH-07`](dash-07.md) điểm 5; câu "Không làm: chia hai cột" của [`DASH-09`](dash-09.md), và câu "Thu bằng N% phát sinh" của điểm 5 ở đó nay là ô Tỷ lệ thu (không có phát sinh thì "–", lý do ở chú thích). Quy tắc lọc chéo của [`DASH-08`](dash-08.md) giữ nguyên.

## Ngày / nguồn

18/12/2026, chat. Claude vẽ bố cục mới cho mục DB-01 của bản audit 17/12/2026. Người dùng chê bản vẽ đầu "nhìn nó ko cân đối khó chịu quá"; Claude vẽ lại trên một lưới chung. Được hỏi có đưa bố cục này lên web không, người dùng trả lời "Đưa lên web". Cách xử lý các cỡ màn không có trong bản vẽ (701–1639px, đang lọc, mở hết bảng) là của Claude theo [`CLAUDE-ALL-01`](claude-all-01.md).

## Hiệu lực và giới hạn

ĐÃ CHỐT. Chỉ đổi trang; không API, không migration, không đổi cách tính hay quyền. Trạng thái triển khai ghi theo lượt `Deploy hao`. PR frontend của [`DASH-06`](dash-06.md) sau này giữ thứ tự khối và lưới này.

**Đề xuất 25/12/2026:** [`DASH-11`](dash-11.md) dựng lại màn Tổng quan, thay bố cục này. Chờ người dùng xem.
