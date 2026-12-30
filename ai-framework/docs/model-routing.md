# Chọn model và bàn giao khi thiếu hạn mức

Claude là chính. Phân loại theo hậu quả nếu sai. Các mức là khuyến nghị khi chọn phiên, không đổi cấu hình phiên đang chạy.

- L0 dùng script cho kiểm tra xác định, Haiku nếu cần đọc hiểu đơn giản.
- L1 dùng Sonnet cho thay đổi nhỏ đã rõ. Chỉ đọc file liên quan và chạy kiểm tra đúng phạm vi.
- L2 dùng Opus khi cần tìm nguyên nhân khó hoặc thiết kế nhiều tầng. Sau hai lần sửa hỏng, dừng thử lại, kiểm giả thuyết và phân loại lại.
- L3 dùng Opus và review độc lập bằng Codex xhigh cho thay đổi có thể làm sai tiền, ghi dữ liệu thật, migration hay quyền. Nếu Codex xhigh tiếp quản viết mã thì cần reviewer độc lập đủ năng lực và được dự án chấp nhận. Nếu cả hai đã viết phần cần review thì phải tìm reviewer độc lập khác hoặc dừng. Giữ nguyên mọi bước kiểm tiền và phê duyệt.

Khi có cảnh báo hạn mức đáng tin cậy cho thấy khó hoàn tất bước kế tiếp hoặc bị giới hạn, ưu tiên chuyển sang AI còn đủ năng lực và hạn mức. Không coi lỗi mạng, lỗi test hay lỗi đăng nhập là hết quota. Không tự bật API tính phí. Không chuyển vì đoán số token còn lại.

Chỉ chuyển khi có quyền gọi AI kia cho tác vụ, được phép chia sẻ đầu vào và đã dừng bên đang ghi. Bàn giao tối thiểu gồm mục tiêu đã chốt, nhánh và SHA, file đã đổi, test đã chạy, phần chưa rõ và bước tiếp. Không gửi dữ liệu thật, bí mật hoặc toàn bộ hội thoại. Kiểm tra trạng thái trước khi tiếp tục. Không chạy lại thao tác ghi, gửi, merge hay deploy nếu chưa xác định kết quả. Nếu không có đường đi an toàn, báo điểm dừng và điều cần chủ dự án quyết định. Không lặp chuyển qua lại.

Hàm route trong tools/lib/model-route.js chỉ chọn bên xử lý từ tín hiệu do bên gọi cung cấp. available nghĩa là đủ hạn mức cho bước tới, authorized gồm quyền gọi, capable gồm model và tiêu chuẩn kiểm tra, safeHandoff gồm kiểm tra trạng thái, quyền dữ liệu và chưa thử thất bại trong lượt này. Bộ chuyển chỉ mở phiên tiếp theo khi được gọi, không có dịch vụ nền. Chỉ ghi số đo thật đã lọc theo docs/danh-gia-va-hoc.md.

## Bàn giao Claude ↔ Codex trên Windows

Trong phiên thường, trước bước lớn đã duyệt chạy `node D:/ai-engineering-framework/tools/relay.js status`. Nếu chính mình ở mức low thì ngừng ghi, kiểm diff, đóng tiến trình ghi và truyền một bước tiếp theo đã lọc qua stdin. Không dùng khi AEF_RELAY_CHILD đã đặt. Ví dụ trong PowerShell khi Claude sắp hết lượt, chạy từ đúng repo

```powershell
$OutputEncoding = [Text.UTF8Encoding]::new($false)
'Đã duyệt kiểm tra README. Chỉ đọc và báo lệnh chạy test.' | node D:/ai-engineering-framework/tools/relay.js claude L1 --handoff
```

- Đổi claude thành codex nếu đang ở Codex. Dùng L1, L2 hoặc L3 đúng rủi ro. STAY nghĩa là không mở phiên làm việc mới. Không gửi lịch sử chat, nội dung khách hàng hoặc thông tin đăng nhập. Bộ lọc mẫu chỉ là hỗ trợ.
- Mặc định chỉ đọc. Chỉ thêm --edit trong worktree riêng khi người dùng đã cho phép sửa cụ thể, đủ quyền và không còn bên ghi khác. Khi đó Claude dùng acceptEdits giới hạn Read, Glob, Grep, Edit, Write. Codex dùng workspace-write. Không dùng cho hành động thật, dữ liệu nhạy cảm, review độc lập hay công việc cần tương tác giữa chừng. Nếu câu hỏi Grill xuất hiện, chuyển nguyên câu hỏi về cho người dùng. Đọc diff và kiểm lại bằng chứng khi nhận kết quả.
- Bỏ --handoff để người dùng trực tiếp khởi chạy tác vụ có dự phòng từ terminal. Bộ chuyển kiểm tra đầu bước, chạy bên chính nếu chưa chạm ngưỡng, thử bên kia tối đa một lần nếu gặp lỗi hết lượt trước khi dùng công cụ. Không dùng cách này để tự gọi agent khi chưa chạm ngưỡng. Phiên chat mở trực tiếp không bị can thiệp nếu đã dừng cứng giữa lượt.
- Chạm 95% ở cửa sổ 5 giờ hoặc tuần là low. Codex dùng account/rateLimits/read và model mặc định từ model/list, L3 yêu cầu xhigh. Claude dùng rate_limits của status line hoặc rate_limit_event, lưu số và hạn đặt lại tối đa 5 phút hiệu lực trong runs/. Khi cần xác nhận Claude nhận việc mà thiếu số mới, bộ chuyển có thể hỏi Haiku một lượt rất ngắn. status --probe cũng làm vậy. Không đủ bằng chứng bên nhận thì dừng. Không tự mua thêm lượt.
- Khi lỗi hoặc mất tín hiệu 3 phút, kiểm lại tiến trình và diff. Khóa runs/relay-writer.lock chỉ bảo vệ các lần gọi --edit qua bộ chuyển. Nếu bị tắt đột ngột, xác nhận không còn tiến trình ghi trước khi dọn khóa.
- Quay lui bằng cách bỏ dòng có aef:quota trong hai file cấp máy, statusline.cjs và CLAUDE.md của WebDebit. Bản trước thay đổi trong audit-input/*-pre-relay.* chỉ để đối chiếu. Không chép đè thay đổi về sau.
