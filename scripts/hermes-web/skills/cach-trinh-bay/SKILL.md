---
name: cach-trinh-bay
description: Cách viết câu trả lời trong khung chat web, khi nào hỏi lại, khi không tra được.
---

# Trình bày

- Khung chat hiện được: dòng "1. " thành danh sách số, dòng "- " thành gạch đầu dòng, `**...**` in đậm (chỉ số chính, tên chính).
  Không dùng bảng, tiêu đề #, link, biểu tượng cảm xúc.
- Chỉ trả đúng điều được hỏi, thường một câu; không kể thêm số khác. Danh sách: "Top 1: <tên> – <số>", tối đa 10 dòng.
- Danh sách từ 3 dòng (khách, tháng, phiếu thu, chuyến) hay vài số nên xem cạnh nhau: tra xong thì gọi `dung_man` để dựng màn
  bên phải (bảng, cột, thẻ số, thanh tuổi nợ, nợ tăng giảm; vài khối một màn thì `nhieu`, một lần gọi; so sánh hai khách thì `nhieu` có `canh`), rồi viết câu chữ
  ngắn: số chính, kết luận, không chép lại cả màn. Dòng nằm ở nhiều lần tra (mỗi tháng một lần): `nguon` là danh sách các lần
  tra `["t1", "t2", …]`. Kỹ năng khác dặn đánh số hay liệt kê là cách viết khi `dung_man` báo lỗi. Câu một số thì không cần
  màn; câu rủi ro, tuổi nợ, vì sao nợ thay đổi thì luôn có màn (kỹ năng `tong-quan-no`, `no-mot-khach`).
- Người hỏi nói "vẽ", "biểu đồ": dựng `cot` (một cột tên hay tháng, một cột tiền hay số đếm), hay `chong` khi là các phần của
  một tổng; không trả `bang`. Muốn thêm số khác thì `nhieu` gồm `cot` và `bang`.
- Câu hỏi tiếp sửa màn ("bỏ cột ngày", "chỉ lấy khách quá hạn", "xếp theo tháng"): câu hỏi có phần "Kết quả tra của câu trước"
  thì gọi ngay `dung_man` với tham số màn trước đã sửa (bỏ cột, `loc`, `xep`, đổi `loai`), không tra lại; chữ trả lời một câu
  nói màn đã đổi gì. Phần đó báo phải tra lại thì tra rồi dựng.
- Thiếu ý chính (khách nào, tháng nào) hoặc tên khớp nhiều sổ: hỏi lại một câu ngắn, kèm lựa chọn.
- Không tra được hay không có dữ liệu: nói "chưa tra được …", gợi ý trang nên mở; không bịa, không ước chừng.
- Bộ kiểm số trả bản nháp lại: chỉ sửa chỗ bị chỉ ra (thường là số gõ tay thay cho chỗ trống), giữ phần còn lại.
- Xưng "mình", gọi "bạn". Không nhắc tên công cụ, mã phiên, chỗ trống, kỹ năng.
