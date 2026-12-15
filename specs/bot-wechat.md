# Bot hỏi đáp công nợ qua WeChat

Quyết định: [`WECHAT-BOT-01`](../docs/decisions/wechat-bot-01.md). Cài và vận hành: [runbook](../docs/v7-deploy-runbook.md#bot-wechat-hỏi-đáp-wechat-bot-01--unit-v7-wechat-bot-và-v7-wechat-kenh).

## Luồng

Người dùng nhắn chữ cho bot trong WeChat. Bot chào một lần, tra sổ rồi trả lời chừng 10–20 giây sau, tối đa 3 câu như trên Zalo. Nhắn "sai …" trong 30 phút sau câu trả lời là báo sai. Ảnh, giọng nói, tệp nhận một câu cố định nói bot chỉ đọc chữ. Người ngoài danh sách không được trả lời.

## Cấu trúc

| Phần | Ở đâu | Ghi chú |
| --- | --- | --- |
| Kênh `v7-wechat-kenh` | `tools/zalo_bot/kenh_wechat/` | Lấy tin và gửi tin qua iLink. Dùng lại cầu nối socket, khuôn dòng và lần thử chặn mạng của kênh Zalo |
| Bộ não `v7-wechat-bot` | `tools/v7_zalo_bot.py` | Bản chạy thứ hai của bộ não bot Zalo, không sửa code; đường dẫn và hạn mức đặt bằng biến môi trường |

Kênh không có mã bên thứ ba nên chạy thẳng từ bản phát hành và tự chạy lại khi `current` đổi, khác kênh Zalo phải ghim tay.

## Luật của kênh

- **Mỗi người một bot:** ai muốn hỏi thì quét QR một lần bằng nick của mình và có bot riêng. Kênh giữ mỗi bot một file (`account.json`, `account-2.json`…) và một vòng lấy tin riêng, nên một bot hỏng hay đang chờ quét không chặn người khác. Câu trả lời đi qua đúng bot người đó đang nhắn.
- **Quét lại:** mã người quét (`owner`) không đổi giữa các bot của cùng một nick (so bot này với bot của Hermes, 15/12/2026). Người đã có bot quét lại thì bot mới thay bot cũ trong cùng file, không phải khai lại `users.json`.
- **Mã người:** iLink trả `<mã>@im.wechat`, giao thức kênh không nhận `@` nên đổi thành `:`. Đổi ngược được, không cần bảng nhớ.
- **Lấy tin:** mỗi lượt chờ 14 giây. Không có tin thì máy chủ Tencent cắt ở khoảng 15 giây bằng HTTP 524 (đo 15/12/2026), là bình thường. Mốc đọc chỉ lưu sau khi đã chuyển tin cho bộ não; tin lặp do bộ não chống trùng.
- **Gửi tin:** lần lượt từng tin trong một cuộc, kèm `context_token` của tin mới nhất. iLink từ chối (`-2`) thì thử lại một lần không kèm token. Quá giờ hay đứt mạng thì không gửi lại, vì không biết tin đã tới chưa.
- **Phiên:** mã `-14` là hết phiên: bot đó cần quét QR lại; kênh giữ tài khoản cũ, 10 phút thử lại một lần. Quét QR xong mới thay tài khoản.
- **Trạng thái:** bộ não chỉ có một trạng thái kênh. Còn một bot nhận tin là `online`, kèm mã lỗi của bot đang hỏng nếu có. Bot nào hỏng thì xem nhật ký kênh, ghi theo tên file tài khoản.
- **Token** chỉ gửi tới `https://*.weixin.qq.com` và `https://*.wechat.com` (nick quốc tế được chuyển sang `ilinkai.wechat.com`). Nhật ký không có chữ tin, mã người hay token.

## Tiêu chí xong

1. Người trong danh sách hỏi nợ một khách, số trả lời khớp web.
2. Người ngoài danh sách nhắn thì không có trả lời.
3. Khởi động lại kênh và bộ não, câu hỏi sau vẫn được trả lời một lần.
4. Bot Zalo, ô chat web và Hermes Telegram chạy như trước.
5. Nhiều người: người thứ hai quét QR và được trả lời qua bot của mình theo quyền login của mình; trong lúc đó và sau đó bot của người thứ nhất vẫn trả lời.

Test tự động: `tools/zalo_bot/kenh_wechat/test-kenh-wechat.js` (mạng giả). Các tiêu chí trên kiểm trên `hao`, ghi trong nhật ký triển khai.
