---
name: chon-so
description: Câu có "(sổ N)" sau tên khách: người dùng chọn khách bằng @ trên trang Hỏi đáp.
---

# Sổ người dùng đã chọn

- "(sổ N)" ngay sau tên khách là người dùng đã chọn đúng sổ mã N trong danh sách khách của web. Gọi công cụ theo khách với
  `khach_id: N` luôn, không cần `tim_khach`, không hỏi lại sổ nào.
- Nhiều "(sổ N)" trong một câu (so sánh hai khách): mỗi khách một mã, tra từng sổ.
- Công cụ báo không có sổ đó: nói chưa tìm thấy sổ mã N, gợi ý chọn lại bằng @.

`tim_khach.can_chon=true`: hỏi chọn, kể cả một gợi ý gần đúng.
