# HOI-WEB-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Thêm ô chat hỏi đáp công nợ ngay trên web, theo spec [`hoi-web.md`](../../specs/hoi-web.md):

1. **Dùng bộ não của bot hỏi đáp [`ZALO-BOT-01`](zalo-bot-01.md), không dùng Hermes.** Web là một kênh mới của cùng bộ não: cùng công cụ chỉ đọc, cùng bộ kiểm số, cùng danh sách trường gửi Anthropic (Q5), cùng hạn mức ngày (Q4, 3 USD chung cho mọi kênh).
2. **Hermes giữ đúng vai quản lý ở tab Máy chạy** ([`MAY-CHAY-01`](may-chay-01.md)): chỉ thấy mã khách và số đếm, không có đường đọc tên hay tiền. Không nới bức tường đó để Hermes trả lời câu hỏi.
3. **Ai được hỏi:** login có trong danh sách người hỏi của bộ não (`/etc/webdebit-zalo-bot/zalo-bot.json`, mục `users` hoặc mục mới `web`). Giai đoạn đầu chỉ người dùng, như ZALO-BOT-01 mục 2. Người ngoài danh sách, hoặc khi bộ não chưa chạy hay chưa có model, không thấy nút chat.
4. **Danh tính lấy từ web**, không do người hỏi khai: API giải login Tailscale như mọi yêu cầu (ACCESS-01) rồi chuyển câu hỏi cho bộ não qua một socket riêng mà chỉ API nối được. Kênh Zalo (mã bên thứ ba) không nối được socket này.
5. **Câu trả lời hiện dạng chữ thường,** không link hay ảnh do model viết. Nút "Mở trang" chỉ trỏ tới trang của chính web, lấy từ kết quả công cụ.
6. **Mở cho mọi người trên web** (người dùng chốt 4/12/2026 chiều, thay câu "giai đoạn đầu chỉ người dùng" của mục 3): mọi login mà web đã cho vào ([`ACCESS-01`](access-01.md), trang Người dùng [`QUYEN-02`](quyen-02.md)) đều thấy nút và hỏi được, kể cả người được thêm sau. Cách làm (Claude đặt): danh sách người hỏi có dòng `{"login": "*"}`; login có dòng riêng thì theo dòng riêng. Bot vẫn tra API bằng chính login người hỏi và dò vai trò trên web mỗi câu, nên người vai trò người dùng chỉ thấy đúng các trang của mình ([`QUYEN-01`](quyen-01.md)), không có công cụ quản lý (đối soát, đội xe, thu chi, máy chạy, việc đã làm, nhật ký web). Hạn mức vẫn 3 USD/ngày chung cho mọi người và mọi kênh (Q4), không nâng. Câu mẫu thứ ba trong khung chat đổi từ câu đối soát Sheet (chỉ quản lý hỏi được) sang "Bao nhiêu khách đang quá hạn?".
7. **Nút "Báo sai" dưới mỗi câu đã trả lời** (người dùng chốt 4/12/2026, cùng ba khả năng mới của bot ở [`ZALO-BOT-01`](zalo-bot-01.md)). Bấm thì bộ não ghi một dòng nhật ký `flagged` trỏ về lượt trả lời đó để người xem lại; không sửa gì, không gửi gì cho model. Cách làm (Claude đặt): chỉ câu `answered`, chỉ login đã hỏi, trong một ngày; báo rồi thì thành "Đã báo", không bấm lại. Kênh Zalo (nhắn "sai") chưa làm.

## Ngày / nguồn

4/12/2026, chat. Người dùng hỏi có nên tích hợp Hermes vào webdebit rồi làm bubble chat để người dùng hỏi được không. Claude khuyên làm bubble nhưng không dùng Hermes: Hermes cố ý không thấy tên và tiền, đăng nhập bằng gói ChatGPT cá nhân (điều khoản dùng tự động CÒN MỞ ở MAY-CHAY-01), chạy trên PC MSI; bộ não bot đã có mục tiêu "hỏi tự do", công cụ chỉ đọc và bộ kiểm số. Người dùng trả lời "Làm đi". Các mục 3–5 do Claude đặt theo đề xuất trong cùng câu trả lời.

## Hiệu lực và giới hạn

ĐÃ CHỐT hướng làm 4/12/2026. Không đổi luật tiền, quyền ghi, DB hay vai trò của Hermes.

Bật trên `hao` cần đủ điều kiện của ZALO-BOT-01 trừ phần kênh Zalo (P0, nick phụ): cài bộ não, khóa API Anthropic do người dùng tự đặt, chạy bộ câu hỏi mẫu (tốn tiền model, hỏi người dùng từng lần), chọn model. Kênh Zalo vẫn chờ nick phụ.

**ĐÃ TRIỂN KHAI trên `hao` 4/12/2026** ([nhật ký](../deploys/2026-12-04-hoi-dap-web.md)): bộ não cài theo runbook, dùng lại khóa Anthropic đã có trên `hao` (người dùng giao "setup hết"), bộ câu mẫu chạy trên ba model với sự đồng ý về chi phí, bật Sonnet 5.5. ĐÃ KIỂM CHỨNG bằng trình duyệt headless trên web thật; người dùng chưa tự thử.

Mục 7: Claude đưa danh sách việc thêm cho bot, người dùng trả lời "làm 1 3 4 5" (chat, 4/12/2026); việc 1 là nút Báo sai.

Mục 6: người dùng nói "mở cho mọi người trên web" (chat, 4/12/2026). ĐÃ TRIỂN KHAI trên `hao` 4/12/2026 ([nhật ký](../deploys/2026-12-04-hoi-dap-web.md#mở-cho-mọi-người-trên-web)).

CÒN MỞ: hạn mức riêng từng người nếu một người dùng hết phần chung trong ngày; hạn mức 3 USD/ngày đang chặn cứng trong mã, nâng cần quyết định mới.
