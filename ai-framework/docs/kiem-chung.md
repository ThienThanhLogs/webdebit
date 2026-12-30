# Kiểm chứng thay đổi quan trọng

Dùng khi đụng tiền, dữ liệu, quyền hoặc nhiều tầng. Dự án có quy trình riêng thì theo quy trình đó.

## Trước khi viết mã

Trả lời ngắn trong spec hoặc hồ sơ dự án đang dùng:

1. **Luật nằm ở đâu?** Trỏ tới quyết định còn hiệu lực. Chưa chốt thì hỏi chủ dự án, không cài giả định thành luật.
2. **Ai ghi, ai đọc?** Mỗi luật nên có một nơi quyết định. Thấy cùng điều kiện tính ở nhiều nơi thì nêu ra.
3. **Hỏng nặng nhất là gì?** Xét gửi lại sau mất mạng, hai người cùng sửa, dữ liệu cũ, ghi nhầm khách hoặc kỳ.
4. **Phát hiện và quay lui thế nào?** Ai thấy đầu tiên, dừng bằng gì, dữ liệu đã ghi xử lý ra sao.

## Trước khi báo xong

- Tính đáp án từ luật trước, rồi mới chạy mã. Không lấy kết quả của chính hàm đang sửa làm đáp án.
- Với lỗi: test đỏ trên bản lỗi, xanh trên bản sửa.
- Chạy kiểm kiến trúc nếu đổi cấu trúc hoặc import.
- Nói rõ đã kiểm ở đâu: dữ liệu giả, CI, bản thử hay thật.

Ghi thật, triển khai, quay lui và review độc lập làm theo repo. Framework không bắt gọi AI thứ hai cho mỗi việc. Khi repo yêu cầu review độc lập (WebDebit: mã tiền), một phiên riêng đọc đúng bản, tự tính đáp án và tìm phản ví dụ.

## Kiểm kiến trúc

```
node D:/ai-engineering-framework/tools/aef.js kien-truc --du-an webdebit --goc <đường dẫn worktree>
```

WebDebit dùng lại ba luật ARCH có sẵn trong repo, nên luật chỉ sửa một nơi. Lệnh này chạy mã `scripts/business-rules.js` của worktree được chỉ, vì vậy chỉ trỏ tới repo tin được. Nó không thay `npm run check`.

Dự án chưa có cơ chế: tạo `projects/<tên>/kien-truc.json`, xem mẫu ở `projects/aef/kien-truc.json`. Mỗi luật có `trong` (thư mục), `duoi`, `cam` (biểu thức cấm), `ly-do`, và `tru` nếu có ngoại lệ. Cách này soi từng dòng, không hiểu cú pháp, nên chỉ hợp với ranh giới dễ nhận bằng chữ.
