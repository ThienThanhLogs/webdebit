# Quy trình AI dùng chung

Nguồn phiên bản của framework ở [ai-framework](../ai-framework/README.md). Bản này xuất từ repo local D:/ai-engineering-framework tại commit 91b6fdf. Chỉ đưa file được Git theo dõi, không kèm audit-input, runs, cấu hình tài khoản hay log phiên.

Đã bổ sung khả năng nhìn rộng một lượt trước việc đáng kể, đọc theo hồ sơ và tiêu chí kết thúc. Việc mơ hồ vẫn hỏi từng câu theo AGENTS.md. Định tuyến Sổ khách ở ai-framework/projects/webdebit/CONTEXT.md, chỉ đọc quyết định và mục bảy chặng/câu còn mở từ Git theo SHA. Lộ trình không cấp quyền tự triển khai chặng tiếp theo.

Trên máy hiện tại, hai AI đã được cấu hình đọc D:/ai-engineering-framework/CORE.md. Giữ đường dẫn đó để không đổi hook hoặc xhigh. Khi nâng bản, đối chiếu thư mục ai-framework với bản cài, chỉ đồng bộ file framework đã theo dõi, giữ dữ liệu runs và audit-input riêng. Đừng chép đè sửa dở. Máy khác có thể đọc bản trong repo, nhưng các lệnh định tuyến/relay hiện cấu hình cho Windows và D:/webdebit, cần chọn đường dẫn phù hợp trước khi dùng. CI chỉ chạy test offline, không gọi Claude, Codex hay API tính phí.

Kiểm framework bằng node --test ai-framework/tests/*.test.js. Hai test đọc pilot cũ được báo skip khi pilot không tồn tại. Các test định tuyến dùng fixture để kiểm cả khi main chưa có hồ sơ, nhánh đã merge hoặc bị dọn. Không bỏ kiểm framework vì bộ test sản phẩm đã xanh.

PR quy trình không đổi mã web, luật tiền hay hồ sơ nhập liệu của PR 1227. Chưa thực hiện merge PR 1227. Merge PR quy trình có thể kích hoạt Deploy hao hiện có.

Quay lui bằng git revert PR này. Đối với bản cài ngoài repo, đối chiếu commit cũ để khôi phục riêng framework. Không hoàn lại dữ liệu khách hoặc cấu hình hook.
