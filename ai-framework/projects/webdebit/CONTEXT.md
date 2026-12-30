# Đầu mối công việc WebDebit

Chỉ mở hồ sơ phù hợp nhiệm vụ. File này định tuyến, không thay quyết định repo hoặc cấp thêm quyền.

## Nhập liệu Sổ khách, lỗi giá/phụ phí, focus, draft và PR 1227

Chạy một lệnh chỉ đọc để lấy đúng bản đã commit của hồ sơ, SHA và phạm vi duyệt

`node D:/ai-engineering-framework/tools/project-context.js webdebit so-khach`

Lệnh ưu tiên origin/main khi đã có đủ hai hồ sơ. Chỉ khi main chưa có hồ sơ mới dùng claude/kiem-nhap-lieu. Không dựa quan hệ tổ tiên vì squash merge không giữ đầu nhánh trong lịch sử main. Không quét worktree. Không đọc bản sửa dở. Chỉ dựa ref trên máy, trạng thái PR/CI thật cần kiểm GitHub khi được giao nghiệm thu. Ref mất hoặc hồ sơ thiếu thì báo chưa xác định, không đoán trạng thái.

Nguồn gốc gồm docs/decisions/nhap-lieu-01.md và specs/kiem-nhap-lieu.md. Hướng kiến trúc và chặng 0 đã được duyệt, các chặng 1–6 là đề xuất chờ giao riêng. Đừng coi bảng bảy chặng là quyền tự triển khai. Không tự merge hoặc deploy. Trạng thái vận hành phải kiểm riêng.

Nếu công cụ shell không được phép, không tìm cách vượt quyền. Chỉ đọc hai file trên tại D:/webdebit/.claude/worktrees/kiem-nhap-lieu bằng công cụ đọc file. Đây là đường dự phòng đã biết, không cần tìm worktree khác. Báo rõ chưa đối chiếu SHA và có thể đang đọc bản sửa dở. Nếu đường này đã mất, dừng kết luận về quyết định hiện hành và nêu thiếu nguồn. Không tự chuyển sang thiết kế cũ trên checkout chính.

Đọc kết quả trước khi phân tích mã. Trả lời phải đối chiếu chặng đang được giao, chặng bị tác động, quyết định còn mở và điểm khác giữa đề xuất với lộ trình đó. Nếu yêu cầu nói sửa nhóm lỗi, trước tiên xác định nó thuộc chặng nào. Chỉ sau đó đọc file mã cần thiết. Không quét nhiều worktree để tìm lại hồ sơ đã định tuyến.

Đường dẫn này không tự cập nhật quyết định nghiệp vụ. Khi hồ sơ chuyển nguồn, sửa định tuyến và kiểm lại. Các việc khác dùng README/MAP và initiative của repo, không tự đọc hồ sơ nhập liệu.
