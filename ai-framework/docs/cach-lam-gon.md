# Nhìn rộng và hoàn tất

Chỉ mở khi việc đáng kể cần làm rõ cách vận hành. Người dùng và dự án có ưu tiên cao hơn. Không thay hook, model hoặc effort.

## Một lượt xem hướng đi

Trước thiết kế hoặc sửa đáng kể, trả lời ngắn bốn điều bằng dữ kiện đã có.

- Ai cần kết quả gì và thất bại gây hậu quả nào?
- Vấn đề riêng hay thuộc nhóm lỗi lặp? Ai sở hữu trạng thái và nơi nào giữ luật?
- Cơ chế và quyết định nào đã có? Đề xuất có mâu thuẫn lộ trình đã duyệt không?
- Bước nhỏ nhất kiểm chứng hướng đi và tiêu chí đủ để kết thúc là gì?

Chưa có bằng chứng thì nêu giả thuyết và phép thử phân biệt. Mơ hồ vẫn Grill một câu mỗi lượt. Việc nhỏ không phải viết bốn mục. Không mặc định chia nhiều PR hoặc review mọi việc, theo rủi ro của dự án.

## Hồ sơ tiếp quản

Dùng initiative/spec/thẻ hiện có làm đầu mối. Ghi mục tiêu, phạm vi duyệt, repo/nhánh/SHA, quyết định, bằng chứng mới nhất, phần mở và bước tiếp. Dùng đường dẫn tới bản hiện hành, tránh sao chép nhiều tài liệu. Không ghi bí mật hoặc dữ liệu khách. Hồ sơ cũ phải đối chiếu Git trước khi tin.

Đọc hướng dẫn bắt buộc. Tìm file/symbol từ đầu mối, đọc vùng liên quan. Mở rộng để xác nhận giả thuyết, xung đột hoặc thiếu nguồn. Đủ để trả lời thì dừng đọc và nêu giới hạn. Tra nhiều worktree khi có bằng chứng công việc bị chia, không coi là bước mặc định. Không cắt kiểm tiền vì ngân sách đọc.

## Điểm dừng

Chốt nghiệm thu bằng kết quả quan sát được ở đầu việc. Đã sửa hai lần chưa tiến triển thì rà giả thuyết và bằng chứng trước khi sửa tiếp, không tự nâng model. Test hẹp khi sửa. Kiểm bản cuối theo dự án. Lặp kiểm sâu vì thay đổi, thất bại hoặc nghi ngờ mới, ghi lý do.

Với công cụ tìm lỗi, phân biệt regression kiểm tình huống đã chốt với khám phá tình huống mới. Lỗi sản phẩm mới không tự mở rộng phạm vi công cụ. Nếu nó chứng minh công cụ sai, không ổn định hoặc bỏ lọt lỗi thì sửa công cụ kèm regression. Phát hiện ngoài phạm vi ghi để chủ dự án ưu tiên. Thay tiêu chí nghiệm thu hay workflow đã duyệt phải nêu đánh đổi và xin quyết định khi cần.

Hoàn tất khi tiêu chí duyệt đạt, bằng chứng ứng với đúng phiên bản và giới hạn được nêu rõ. Đề xuất bước tiếp không tự triển khai thêm. Tiến trình nền phải thu kết quả và mã thoát. Không thấy callback thì kiểm trạng thái thật, không chờ vô hạn hay ghi đạt vì không có output.
