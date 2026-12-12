# HOI-LOI-DAN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Quản lý gõ **lời dặn thêm** cho bot Hỏi đáp ngay trên trang Hỏi đáp; lưu là bot làm theo từ câu hỏi sau, không cần sửa code hay
triển khai. Spec: [`hoi-loi-dan.md`](../../specs/hoi-loi-dan.md).

1. Chỉ quản lý thấy và sửa (nút cuối thanh Các cuộc hỏi, API dưới `/api/v7/admin`). Tối đa 2.000 chữ.
2. Áp cho mọi câu của mọi người hỏi, trên web và Zalo, cả Hermes web lẫn bộ trả lời cũ.
3. Lời dặn đi ở **lượt người hỏi**, không ghép vào lời dặn hệ thống hay SOUL của Hermes web: hai chỗ đó được nhớ đệm, đổi là mất đệm,
   và SOUL sát trần 20.000 ký tự.
4. Lời dặn không đổi luật: bộ kiểm số, chỉ đọc, quyền công cụ theo vai trò giữ nguyên.
5. Lưu trong thư mục bộ não (`loi-dan.json`), ngoài DB; giữ 20 lần sửa gần nhất (người, giờ, nguyên văn), quản lý dùng lại được bản cũ.
6. Không làm thang Safety score như bot Discord techies-bcm: web dùng nội bộ, không cần nới cho bot nói tục.
7. **Thử trước khi lưu (12/12/2026):** nút "Thử với câu mẫu" trong hộp lời dặn cho quản lý so lời dặn đang gõ với lời dặn đang lưu trên
   tối đa 10 câu khó (đúng/sai và điểm văn phong, [`ZALO-BOT-01`](zalo-bot-01.md) mục 4). Không bắt buộc trước khi Lưu; không đổi
   lời dặn đang lưu; tối đa 6 lần mỗi ngày, mỗi lần khoảng 1,4 USD trong hạn mức ngày riêng của câu chấm. Cách làm trong
   [spec](../../specs/hoi-loi-dan.md#thử-lời-dặn-trước-khi-lưu-bổ-sung-12122026).

## Người chốt và phạm vi

Người dùng chốt 11/12/2026: chọn làm ô "Lời dặn thêm" cho quản lý ("Làm đi"), cùng ngày chốt (3). Mục 7: phiên điều phối giao
12/12/2026 (việc "chấm bot theo chuẩn ngành"). Mục 1, 2, 4, 5, 7 và cách làm là ĐỀ XUẤT của Claude. Không đổi luật tiền, quyền ghi, DB, hạn mức chi phí.
