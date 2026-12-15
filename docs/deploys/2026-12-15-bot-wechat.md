# Cài bot hỏi đáp công nợ qua WeChat trên hao (WECHAT-BOT-01, 15/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` ngày 15/12/2026: cài 16:06, nick của người dùng ghép 16:30, trả lời câu đầu 16:33.** Người dùng giao trong chat ("Làm đi"). Cài theo [runbook](../v7-deploy-runbook.md#bot-wechat-hỏi-đáp-wechat-bot-01--unit-v7-wechat-bot-và-v7-wechat-kenh). Không đụng DB, sổ, API, bot Zalo.

| Mục | Nội dung |
| --- | --- |
| Bản trước | `/var/backups/webdebit-wechat-bot-20261215-090014/` (700 root): `group`, `passwd`, unit và cấu hình bot Zalo, `users.json` lúc còn trống |
| User | `v7wechatkenh`, người dùng tự chạy `useradd` vì sudo của `aohanh` hỏi mật khẩu cho lệnh này |
| Unit | `v7-wechat-bot`, `v7-wechat-kenh`, `enable --now`, chạy từ `/srv/v7/auto-releases/current` |
| Người hỏi | 1 người, cùng login và quyền như ở bot Zalo |

## Quét QR

- 16:06, lượt đầu: quét được nhưng kênh dừng ở `bad_host`. Nick quốc tế được iLink chuyển sang `ilinkai.wechat.com`, kênh chỉ nhận `weixin.qq.com`. Sửa ở #1027, lên `hao` 16:24.
- 16:07:20: Hermes báo hết phiên WeChat (`-14`), 16 giây sau lượt quét bằng cùng nick. Người dùng chọn giữ nick này cho bot công nợ.
- 16:25–16:29: hai mã không ai quét. Mã sống khoảng 2 phút, nên chỉ tạo khi người dùng đang ngồi trước PC.
- 16:30: quét xong ở mã 16:29, kênh `online`.

## Kiểm

| Tiêu chí ([spec](../../specs/bot-wechat.md#tiêu-chí-xong)) | Kết quả |
| --- | --- |
| 1. Số khớp web | Đạt. 4 câu được trả lời, bộ kiểm số không báo lỗi. Tổng nợ hôm nay, số khách còn nợ và 11 khách nợ nhiều nhất khớp thẻ Tổng nợ và danh sách khách nợ. Nợ cuối tháng 12/2025 và 11/2026 khớp API nợ cuối tháng, cũng là nguồn bot dùng nên chưa phải phép so độc lập |
| 2. Người ngoài danh sách không được trả lời | Chưa thử trên WeChat thật; mới thử với mạng giả |
| 3. Khởi động lại không trả lời lặp | Đạt một phần: khởi động lại cả hai unit, không câu cũ nào bị trả lời lại. Chưa hỏi thêm câu mới sau đó |
| 4. Dịch vụ khác như trước | Bot Zalo `online`, API và Hermes web vẫn chạy. Hermes Telegram mất kênh WeChat như trên, container vẫn chạy; chưa nhắn thử qua Telegram |

Bốn câu đầu mất 2–8 giây mỗi câu ở bộ não và hết 0,07 USD.

Hoàn tác: mục Hoàn tác của runbook.
