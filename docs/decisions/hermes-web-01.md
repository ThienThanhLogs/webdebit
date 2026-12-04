# HERMES-WEB-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Ô chat hỏi đáp trên web ([`HOI-WEB-01`](hoi-web-01.md)) có thêm một bộ trả lời là **Hermes thứ hai, dựng riêng cho webdebit**, theo spec [`hermes-web.md`](../../specs/hermes-web.md). Câu "không dùng Hermes" ở HOI-WEB-01 mục 1 không còn đúng cho phần bộ trả lời; câu "ô chat web không đổi" ở [`HERMES-HAO-01`](hermes-hao-01.md) mục 5 chỉ còn nói về Hermes Telegram.

Cách làm (Claude đặt):

1. **Tách hẳn Hermes Telegram của người dùng.** Container, volume và cấu hình riêng (`scripts/hermes-web/`); không chép trí nhớ, khóa, kỹ năng hay lịch sử của Hermes cá nhân. Cấu hình, lời dặn (`SOUL.md`) và kỹ năng nằm trong repo; mỗi lần container khởi động thì chép đè vào volume, nên sửa trong repo rồi triển khai là đổi bot.
2. **Hermes chỉ suy nghĩ và chọn công cụ; bộ não bot ([`ZALO-BOT-01`](zalo-bot-01.md)) vẫn là cổng.** Danh tính lấy từ API ([`ACCESS-01`](access-01.md)), vai trò dò trên web mỗi câu ([`QUYEN-01`](quyen-01.md)), công cụ chỉ đọc và danh sách trường gửi ra ngoài của bot (Q5 nới), bộ kiểm số (chỗ trống `{tN.…}`, kiểm số gõ tay, dòng Sổ/Nguồn do bot thêm), hạn mức 3 USD/ngày chung cho mọi kênh (tiền Hermes tiêu tính vào cùng hạn mức, không nâng), ngữ cảnh 10 lượt trong 2 giờ, nhật ký và nút Báo sai. Trang web, API và socket kênh web không đổi.
3. **Hermes web không có công cụ nào khác:** không lệnh máy, file, web, trình duyệt, trí nhớ, hẹn giờ hay giao việc con. Mạng ra ngoài chỉ tới `api.anthropic.com` qua cổng ra; không thấy API web, PostgreSQL hay router model của `hao`.
4. **Model:** khóa Anthropic đã có trên `hao` (bộ não đang dùng), Sonnet 5.5. Không dùng gói ChatGPT cá nhân: ô chat mở cho mọi người trên web, điều khoản dùng tự động của gói cá nhân vẫn CÒN MỞ ([`MAY-CHAY-01`](may-chay-01.md)).
5. **Công cụ chạy theo người hỏi:** mỗi câu hỏi bộ não cấp một mã phiên ngẫu nhiên, hết hạn khi câu xong. Công cụ sổ của Hermes web chỉ chạy với mã phiên còn sống, bằng login và vai trò của người hỏi câu đó; mã sai hay cũ thì công cụ báo lỗi, không tra.
6. **Bật dần:** danh sách login dùng Hermes nằm trong cấu hình bộ não trên `hao` (mục `hermes_web`), không có thì mọi người giữ bộ trả lời cũ. Đầu tiên chỉ login chủ sổ; người khác chuyển sang khi người dùng thử xong và bảo mở. Hermes web không nối được thì câu đó dùng bộ trả lời cũ.

## Ngày / nguồn

5/12/2026, chat. Người dùng hỏi "HERMES này trở thành chatbot trên webdebit dc ko" (sau khi Hermes Telegram lên `hao`, HERMES-HAO-01); Claude đưa ba cách và khuyên giữ bot hiện tại. Người dùng trả lời "một hermes thứ 2, build riêng cho webdebit, customize đầy đủ cho webdebit". Các mục 1–6 là cách Claude đặt để giữ nguyên các cổng của HOI-WEB-01 và ZALO-BOT-01.

## Hiệu lực và giới hạn

ĐÃ CHỐT hướng 5/12/2026 (người dùng). Cách làm là ĐỀ XUẤT của Claude. Không đổi luật tiền, quyền ghi, DB, hạn mức hay ai được hỏi.

CÒN MỞ: mở Hermes web cho mọi người (mục 6) sau khi người dùng tự hỏi thử; bỏ bộ trả lời cũ hay giữ làm dự phòng; kỹ năng riêng của webdebit cho Hermes (câu mẫu hay hỏi) ngoài lời dặn.
