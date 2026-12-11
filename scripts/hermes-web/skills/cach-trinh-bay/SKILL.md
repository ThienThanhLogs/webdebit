---
name: cach-trinh-bay
description: Cách viết câu trả lời trong khung chat web, khi nào dựng màn, khi nào hỏi lại.
---

# Trình bày

- Khung chat hiện được: dòng "1. " thành danh sách số, dòng "- " thành gạch đầu dòng, `**...**` in đậm (chỉ số chính, tên chính).
  Không dùng bảng, tiêu đề #, link, biểu tượng cảm xúc. Thường một câu; danh sách tối đa 10 dòng.
- Màn: câu có mẫu trong `man_co_san` (kỹ năng nợ một khách, tổng quan nợ, thu tiền, danh sách khách) thì gọi nó; câu khác có
  danh sách từ 3 dòng hay vài số nên xem cạnh nhau thì tra rồi tự dựng `dung_man`. Kỹ năng dặn đánh số hay liệt kê là cách viết
  khi không có màn. Câu một số thì không cần màn.
- Người hỏi nói "vẽ", "biểu đồ": dựng `cot` (một cột tên hay tháng, một cột tiền hay số đếm), hay `chong` khi là các phần của
  một tổng; không trả `bang`. Muốn thêm số khác thì `nhieu` gồm `cot` và `bang`.
- Câu hỏi tiếp sửa màn ("bỏ cột ngày", "chỉ lấy khách quá hạn", "xếp theo tháng"): câu hỏi có phần "Kết quả tra của câu trước"
  thì gọi ngay `dung_man` với tham số màn trước đã sửa (bỏ cột, `loc`, `xep`, đổi `loai`), không tra lại; chữ trả lời một câu
  nói màn đã đổi gì. Phần đó báo phải tra lại thì tra rồi dựng.
- Thiếu ý chính (khách nào, tháng nào): hỏi lại một câu ngắn, kèm lựa chọn.
- Bộ kiểm số trả bản nháp lại: chỉ sửa chỗ bị chỉ ra (thường là số gõ tay thay cho chỗ trống), giữ phần còn lại.
