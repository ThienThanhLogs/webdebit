# HERMES-HAO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Hermes Agent riêng của người dùng (trợ lý chat qua Telegram, trước đây chạy trên PC lúc đăng nhập Windows) chuyển lên `hao` chạy 24/7 và được tra sổ công nợ chỉ đọc:

1. **Chạy trên `hao`, trong container khóa** (`scripts/hermes-hao/compose.yaml`): uid 10000 không quyền đặc biệt, bỏ mọi capability, không gắn ổ đĩa máy, không khóa SSH, không docker socket, không sudo. Lệnh và file Hermes chạy chỉ ở trong container. Cấu hình, trí nhớ, kỹ năng và khóa của Hermes nằm trong volume riêng trên `hao`, không vào repo. Bản trên PC thôi chạy để Telegram không có hai nơi cùng nhận tin.
2. **Ra ngoài chỉ qua cổng ra** (`scripts/hermes-office/egress_proxy.py`, chế độ công khai): máy công khai cổng 443 (Telegram, trang web Hermes đọc) và một cổng chuyển thẳng tới router model trên `hao`. Địa chỉ nội bộ, loopback và tailnet bị chặn, nên Hermes không chạm được API web, PostgreSQL hay dịch vụ khác trên `hao` ngoài router.
3. **Tra sổ chỉ đọc bằng bộ công cụ của bot hỏi đáp** (`cong-no-web-handoff/tools/v7_hermes_so.py`), cùng danh sách trường của [`ZALO-BOT-01`](zalo-bot-01.md#q5-nới--đã-chốt-5122026) (Q5 nới): tên khách, tiền, chuyến, số cont, người sửa sổ, tài xế, biển số. Vẫn không có email hay login, ghi chú, lý do gõ tay, tin chat, ảnh. Vai trò theo login trên web ([`QUYEN-01`](quyen-01.md)).
4. **Không có đường ghi sổ, chặn bằng quyền chứ không bằng lời dặn:** công cụ chạy ngoài container dưới user `v7hermes`, uid này khai cho API là peer chỉ đọc (audit API F4), nên mọi lệnh không phải GET nhận 403 `READ_ONLY_PEER`. Container chỉ thấy socket của công cụ này.
5. **Không đổi:** ô chat trên web vẫn do bộ não bot trả lời, có bộ kiểm số và hạn mức ([`HOI-WEB-01`](hoi-web-01.md) mục 1). Từ 5/12/2026 ô chat có thêm Hermes web ([`HERMES-WEB-01`](hermes-web-01.md)), là Hermes khác, không phải Hermes Telegram này. Hermes quản lý tab Máy chạy ([`MAY-CHAY-01`](may-chay-01.md)) là bản khác, vẫn chỉ thấy mã và số đếm, vẫn chưa chạy.

Cách làm ở các mục 1–4 (container, cổng ra, socket, uid chỉ đọc) là ĐỀ XUẤT của Claude trong quyết định đã chốt.

## Rủi ro đã nêu, người dùng chấp nhận

- Tên khách và số tiền đi sang nhà cung cấp model của Hermes (GPT qua router trên `hao`), không chỉ Anthropic như bot hỏi đáp.
- Hermes không có bộ kiểm số như bot: số tiền Hermes nói ra có thể sai; số chính thức vẫn là số trên web.
- Điều khoản dùng gói ChatGPT cá nhân cho việc chạy tự động chưa xác minh (CÒN MỞ ở [`MAY-CHAY-01`](may-chay-01.md)); chạy 24/7 làm điểm này nặng hơn.
- `hao` chưa có UPS: `hao` tắt thì Hermes nghỉ cùng web.
- Trong container, Hermes không còn điều khiển được PC như khi chạy thẳng trên Windows.

## Ngày / nguồn

5/12/2026, chat. Sau khi bot hỏi đáp được nới Q5, người dùng hỏi "dung hermes cho bot nay dc ko". Claude trả lời không nên vì Hermes cố ý không thấy tên và tiền; người dùng trả lời "ko can bit mat". Claude nêu hai cách dùng và hệ quả dữ liệu đi sang OpenAI; người dùng hỏi "dua hermes len may hao chay 24/7 dc ko". Claude kiểm `hao` (RAM, ổ đĩa, Docker), nêu bốn điều cần biết; người dùng trả lời "Làm đi". Thấy trên PC có Hermes riêng chat Telegram khác với Hermes quản lý trong repo, Claude hỏi lại; người dùng chọn "Hermes chat Telegram".

## Hiệu lực và giới hạn

**ĐÃ TẮT 15/12/2026 16:47**: người dùng bảo "tatt bot telegram kia di" sau khi nick WeChat chuyển sang bot công nợ ([`WECHAT-BOT-01`](wechat-bot-01.md)). Hai container dừng, volume `hermes-telegram-home` còn nguyên; bật lại bằng `docker compose -p hermes-telegram start` trên `hao`. Việc hẹn giờ "Đối chiếu cont định kỳ" trong Hermes nghỉ theo; các lần gần đây việc này đã lỗi vì token Google hết hiệu lực. Các đoạn dưới là trạng thái trước khi tắt.

ĐÃ CHỐT 5/12/2026. ĐÃ TRIỂN KHAI trên `hao` 5/12/2026 ([nhật ký](../deploys/2026-12-05-hermes-hao.md)). Không đổi luật tiền, quyền ghi, DB, danh sách đăng nhập web hay vai trò của bộ não bot. Cài đặt theo [runbook](../v7-deploy-runbook.md#hermes-chat-telegram-hermes-hao-01) và [`TU-LAM-01`](tu-lam-01.md).

WeChat (15/12/2026): người dùng nhắn thật qua WeChat, Hermes trả lời và tra được sổ bằng cùng công cụ chỉ đọc (nền tảng không khai trong `platform_toolsets` vẫn nhận mọi MCP đang bật). Lỗi `HTTP 524` là lượt chờ không có tin, đã vá ([nhật ký](../deploys/2026-12-15-hermes-wechat.md)). Hermes chỉ gửi được sau khi người dùng nhắn trước. Tên khách và số tiền trong câu trả lời đi qua máy chủ WeChat: đã nói với người dùng ngày 15/12, kèm cách tắt; chưa có quyết định riêng.

CÒN MỞ: MCP `rea` của PC không chạy trong container; giọng nói và trình duyệt chưa kiểm; điều khoản gói ChatGPT như trên.
