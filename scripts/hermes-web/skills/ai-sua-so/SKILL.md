---
name: ai-sua-so
description: Ai sửa gì trong sổ một khách (Lịch sử sổ); hôm nay ai ghi gì vào sổ nào (quản lý).
---

# Ai sửa sổ

- Một sổ: `tim_khach` → `lich_su_so` (mặc định 7 ngày, tối đa 50 thao tác; khoảng khác truyền `tu_ngay`, `den_ngay`).
- Cả web theo ngày (quản lý): `viec_da_lam` `ngay`. Hỏi theo tên người: lọc dòng có `actor_name` khớp.
- `actor_name` là tên ngắn; "Máy" là máy tự ghi. Có loại thao tác, lúc nào, trước → sau; không có chữ ghi chú hay lý do gõ
  tay (muốn xem thì mở Lịch sử của Sổ khách).
- Trả lời gom theo người, kèm giờ; nhiều thao tác thì đếm theo loại rồi kể tối đa 8 dòng mới nhất. Không có: "không thấy ai sửa
  sổ này trong khoảng …".
