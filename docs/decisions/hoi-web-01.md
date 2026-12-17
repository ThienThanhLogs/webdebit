# HOI-WEB-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Thêm ô chat hỏi đáp công nợ ngay trên web, theo spec [`hoi-web.md`](../../specs/hoi-web.md):

1. **Dùng bộ não của bot hỏi đáp [`ZALO-BOT-01`](zalo-bot-01.md), không dùng Hermes.** (Từ 5/12/2026 bộ não có thêm bộ trả lời Hermes web cho login trong mục `hermes_web`, [`HERMES-WEB-01`](hermes-web-01.md); các cổng của mục này giữ nguyên.) Web là một kênh mới của cùng bộ não: cùng công cụ chỉ đọc, cùng bộ kiểm số, cùng danh sách trường gửi Anthropic (Q5), cùng hạn mức ngày (Q4, 3 USD chung cho mọi kênh).
2. **Hermes giữ đúng vai quản lý ở tab Máy chạy** ([`MAY-CHAY-01`](may-chay-01.md)): chỉ thấy mã khách và số đếm, không có đường đọc tên hay tiền. Không nới bức tường đó để Hermes trả lời câu hỏi. (Hermes chat Telegram riêng của người dùng là bản khác, được tra sổ từ 5/12/2026 theo [`HERMES-HAO-01`](hermes-hao-01.md).)
3. **Ai được hỏi:** login có trong danh sách người hỏi của bộ não (`/etc/webdebit-zalo-bot/zalo-bot.json`, mục `users` hoặc mục mới `web`). Giai đoạn đầu chỉ người dùng, như ZALO-BOT-01 mục 2. Người ngoài danh sách, hoặc khi bộ não chưa chạy hay chưa có model, không thấy nút chat.
4. **Danh tính lấy từ web**, không do người hỏi khai: API giải login Tailscale như mọi yêu cầu (ACCESS-01) rồi chuyển câu hỏi cho bộ não qua một socket riêng mà chỉ API nối được. Kênh Zalo (mã bên thứ ba) không nối được socket này.
5. **Câu trả lời hiện dạng chữ thường,** không link hay ảnh do model viết. Nút "Mở trang" chỉ trỏ tới trang của chính web, lấy từ kết quả công cụ. (Từ 5/12/2026 có thêm trang Hỏi đáp kiểu khung chat; bot dựng màn bên phải là giai đoạn 2 của [`HOI-MAN-01`](hoi-man-01.md), màn là dữ liệu có khuôn, không phải chữ do model viết.)
6. **Mở cho mọi người trên web** (người dùng chốt 4/12/2026 chiều, thay câu "giai đoạn đầu chỉ người dùng" của mục 3): mọi login mà web đã cho vào ([`ACCESS-01`](access-01.md), trang Người dùng [`QUYEN-02`](quyen-02.md)) đều thấy nút và hỏi được, kể cả người được thêm sau. Cách làm (Claude đặt): danh sách người hỏi có dòng `{"login": "*"}`; login có dòng riêng thì theo dòng riêng. Bot vẫn tra API bằng chính login người hỏi và dò vai trò trên web mỗi câu, nên người vai trò người dùng chỉ thấy đúng các trang của mình ([`QUYEN-01`](quyen-01.md)), không có công cụ quản lý (đối soát, đội xe, thu chi, máy chạy, việc đã làm, nhật ký web). Hạn mức vẫn 3 USD/ngày chung cho mọi người và mọi kênh (Q4), không nâng. Câu mẫu thứ ba trong khung chat đổi từ câu đối soát Sheet (chỉ quản lý hỏi được) sang "Bao nhiêu khách đang quá hạn?".
7. **Nút "Báo sai" dưới mỗi câu đã trả lời** (người dùng chốt 4/12/2026, cùng ba khả năng mới của bot ở [`ZALO-BOT-01`](zalo-bot-01.md)). Bấm thì bộ não ghi một dòng nhật ký `flagged` trỏ về lượt trả lời đó để người xem lại; không sửa gì, không gửi gì cho model. Cách làm (Claude đặt): chỉ câu `answered`, chỉ login đã hỏi, trong một ngày; báo rồi thì thành "Đã báo", không bấm lại. Kênh Zalo (nhắn "sai") đã làm 11/12/2026: [`ZALO-BOT-01`](zalo-bot-01.md#báo-sai-trên-zalo--đã-chốt-11122026).
8. *Khung nổi bỏ 17/12/2026 ([`AUDIT-UX-1217`](audit-ux-1217.md) mục 5): nhóm (a), (b) còn ở trang Hỏi đáp, nút Phóng to và gợi ý theo trang (c) bỏ theo.* **Khung chat làm đẹp, vẫn là khung nổi** (người dùng chốt 4/12/2026, chọn trong hai cách bày Claude đưa: khung nổi góc phải hay ngăn bên phải đẩy trang co lại). Giữ khung nổi vì ở màn 1280 ngăn đẩy trang làm bảng sổ hẹp còn khoảng 800px; thêm nút **Phóng to** (rộng 680px, cao gần hết màn, nhớ trong tab). Ba nhóm người dùng chọn: (a) **câu trả lời dễ đọc**: dòng "1. …" thành danh sách đánh số, dòng "- …" thành gạch đầu dòng, số tiền và chữ bọc `**…**` in đậm, chữ số cùng độ rộng; vẫn chỉ gán chữ (`textContent`), không chạy HTML của câu trả lời; (b) **đang tra rõ hơn**: ba chấm, số giây, nút **Thôi chờ** (ngừng chờ câu đó, câu về muộn bị bỏ, có Hỏi lại); nút **↓ xuống câu mới nhất** khi cuộn lên đọc câu cũ; giờ hỏi dưới mỗi câu hỏi; (c) **gợi ý theo trang**: Sổ khách gợi ý câu có tên khách đang mở (bot không biết trang, câu phải tự đủ nghĩa), Bảng thu gợi ý tiền thu, Tổng quan / Công nợ theo tháng / Đòi nợ gợi ý nợ, Báo cáo tháng gợi ý số chuyến; trang khác giữ ba câu chung. Nút Chép câu trả lời không làm (người dùng không chọn). Từ 5/12/2026 đầu khung có thêm nút mở trang Hỏi đáp ([`HOI-MAN-01`](hoi-man-01.md)), cùng cuộc hỏi. Cách bày học từ các bộ chat mã nguồn mở nhiều sao trên GitHub (CopilotKit, vercel/chatbot, assistant-ui): chỉ học cách làm, không cài thư viện (chúng là React).

## Ngày / nguồn

4/12/2026, chat. Người dùng hỏi có nên tích hợp Hermes vào webdebit rồi làm bubble chat để người dùng hỏi được không. Claude khuyên làm bubble nhưng không dùng Hermes: Hermes cố ý không thấy tên và tiền, đăng nhập bằng gói ChatGPT cá nhân (điều khoản dùng tự động CÒN MỞ ở MAY-CHAY-01), chạy trên PC MSI; bộ não bot đã có mục tiêu "hỏi tự do", công cụ chỉ đọc và bộ kiểm số. Người dùng trả lời "Làm đi". Các mục 3–5 do Claude đặt theo đề xuất trong cùng câu trả lời.

## Hiệu lực và giới hạn

ĐÃ CHỐT hướng làm 4/12/2026. Không đổi luật tiền, quyền ghi, DB hay vai trò của Hermes.

Bật trên `hao` cần đủ điều kiện của ZALO-BOT-01 trừ phần kênh Zalo (P0, nick phụ): cài bộ não, khóa API Anthropic do người dùng tự đặt, chạy bộ câu hỏi mẫu (tốn tiền model, hỏi người dùng từng lần), chọn model. Kênh Zalo vẫn chờ nick phụ.

**ĐÃ TRIỂN KHAI trên `hao` 4/12/2026** ([nhật ký](../deploys/2026-12-04-hoi-dap-web.md)): bộ não cài theo runbook, dùng lại khóa Anthropic đã có trên `hao` (người dùng giao "setup hết"), bộ câu mẫu chạy trên ba model với sự đồng ý về chi phí, bật Sonnet 5.5. ĐÃ KIỂM CHỨNG bằng trình duyệt headless trên web thật; người dùng chưa tự thử.

Mục 8: người dùng hỏi bubble chat có thể tham khảo các repo trên GitHub để làm đẹp hơn không (chat, 4/12/2026); Claude đưa hai cách bày và bốn việc thêm, người dùng chọn khung nổi và ba việc (bỏ nút Chép). Triển khai tự động khi merge qua `Deploy hao`.

Mục 7: Claude đưa danh sách việc thêm cho bot, người dùng trả lời "làm 1 3 4 5" (chat, 4/12/2026); việc 1 là nút Báo sai.

Mục 6: người dùng nói "mở cho mọi người trên web" (chat, 4/12/2026). ĐÃ TRIỂN KHAI trên `hao` 4/12/2026 ([nhật ký](../deploys/2026-12-04-hoi-dap-web.md#mở-cho-mọi-người-trên-web)).

CÒN MỞ: hạn mức riêng từng người nếu một người dùng hết phần chung trong ngày; hạn mức chung nâng lên 10 USD/ngày 7/12/2026 ([`ZALO-BOT-01`](zalo-bot-01.md) Q4), vẫn chặn cứng trong mã, nâng nữa cần quyết định mới.
