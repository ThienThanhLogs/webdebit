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
7. **Kỹ năng của webdebit** (người dùng giao 5/12/2026): mỗi kỹ năng một file `scripts/hermes-web/skills/<tên>/SKILL.md` (khuôn SKILL.md của Hermes: tên, mô tả, thân), dạy Hermes cách trả lời từng loại câu hay hỏi: giới thiệu và câu ngoài sổ, cách trình bày, nợ một khách, tổng quan nợ, thu tiền, chuyến và container, ai sửa sổ, việc của quản lý, trang và luật sổ. `boot.py` ghép các kỹ năng vào cuối `SOUL.md` trong volume mỗi lần container khởi động (dưới 20.000 ký tự, mức Hermes còn đọc hết), nên Hermes đọc mọi kỹ năng ở phần lời dặn có nhớ đệm. Không bật bộ công cụ kỹ năng của Hermes: nó kèm công cụ tạo/sửa kỹ năng (Hermes tự đổi cách trả lời ngoài repo) và lời dặn bắt đọc lại kỹ năng mỗi câu (thêm lượt gọi model). Cũng tắt lượt "tự rút kinh nghiệm" sau mỗi câu; nhớ đệm giữ 1 giờ. Câu hỏi gửi Hermes có thêm dòng "Vai trò người hỏi" (quản lý/người dùng) để chọn lời; công cụ vẫn chặn theo vai trò của phiên như mục 5. Câu mẫu trong kỹ năng chỉ dùng chỗ trống mà bộ kiểm số điền được (có test). Từ 12/12/2026 (người dùng giao sau khi soát cách dạy bot): công thức dựng các màn hay gặp chuyển từ kỹ năng sang công cụ `man_co_san` (Hermes chỉ nói mẫu, khách, tháng; code tự tra và dựng màn), và kỹ năng bỏ luật cách viết trùng với lời dặn chung của bot, để còn chỗ cho kỹ năng mới dưới trần 20.000 ký tự.

## Ngày / nguồn

5/12/2026, chat. Người dùng hỏi "HERMES này trở thành chatbot trên webdebit dc ko" (sau khi Hermes Telegram lên `hao`, HERMES-HAO-01); Claude đưa ba cách và khuyên giữ bot hiện tại. Người dùng trả lời "một hermes thứ 2, build riêng cho webdebit, customize đầy đủ cho webdebit". Các mục 1–6 là cách Claude đặt để giữ nguyên các cổng của HOI-WEB-01 và ZALO-BOT-01. Sau khi Hermes web chạy, người dùng hỏi Hermes có thông minh hơn không; Claude trả lời cùng model và công cụ, khác ở chỗ dạy được kỹ năng. Người dùng giao "ok bạn build các kỹ năng và dạy cho hermes đi" (5/12/2026); mục 7 là cách Claude làm.

## Hiệu lực và giới hạn

ĐÃ CHỐT hướng 5/12/2026 (người dùng). Cách làm là ĐỀ XUẤT của Claude. Không đổi luật tiền, quyền ghi, DB, hạn mức hay ai được hỏi.

CÒN MỞ: mở Hermes web cho mọi người (mục 6) sau khi người dùng tự hỏi thử; bỏ bộ trả lời cũ hay giữ làm dự phòng.
