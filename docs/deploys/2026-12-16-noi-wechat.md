# Mở trang Nối WeChat trên `hao` (WECHAT-BOT-01 mục 8, 16/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 23:51 giờ VN ngày 16/12/2026.** Người dùng giao trong chat ("Làm đi") sau khi Claude đề xuất trang tự nối. Theo [`WECHAT-BOT-01`](../decisions/wechat-bot-01.md) mục 8 và [`TU-LAM-01`](../decisions/tu-lam-01.md). Không đụng DB hay sổ.

| Mục | Kết quả |
| --- | --- |
| Mã | PR #1055, `72880b89`, `Deploy hao` xanh |
| Đổi cấu hình một lần | `/etc/tmpfiles.d/v7-wechat-web.conf` và thư mục `/run/v7-wechat-web` (2750, `v7zalobot:v7zaloweb`); unit `v7-wechat-bot`: `WEBDEBIT_ZALO_BOT_WEB_SOCKET` và `ReadWritePaths` |
| Backup | `/srv/backups/noi-wechat-20261216-165039`: unit, `/etc/webdebit-wechat-bot`, `/srv/v7/wechat-bot` |
| Khởi động lại | chỉ `v7-wechat-bot` |
| Phiên khác | không có phiên điều phối đang chạy để xin lượt ghi |

Hai lượt chạy đầu dừng giữa chừng, trước khi đụng tới unit. `systemd-tmpfiles` không nằm trong danh sách lệnh `sudo` không mật khẩu, nên tạo thư mục bằng `install -d` như thư mục socket WeChat cũ. `install` đọc `/dev/stdin` báo không thấy file (máy dùng bản uutils), nên ghi qua file tạm.

## Kiểm

| Kiểm | Kết quả |
| --- | --- |
| Dịch vụ | `v7-wechat-bot`, `v7-wechat-kenh`, `v7-zalo-bot`, `v7-zalo-kenh`, `v7-ledger-api` đều `active`; kênh WeChat và kênh Zalo `online` |
| Socket | `/run/v7-wechat-web/web.sock` 0660 `v7zalobot:v7zaloweb` |
| API bằng login quản lý | `/api/v7/noi-wechat` và `/api/v7/admin/noi-wechat` trả 200, kênh sẵn sàng, đủ 5 login web; người đang dùng bot hiện Cố định, còn kết nối; việc lạ trả 400 |
| Trang | `/noi-wechat.html` và các file của trang trả 200; trang Hỏi đáp có dòng Hỏi qua WeChat |
| Lấy mã QR và quét thật qua trang | CHƯA KIỂM: cần một người cầm điện thoại |
| Vai trò nhân viên trên web thật | CHƯA KIỂM trên `hao`; test tự động đã phủ |

## Hoàn tác

Chép lại unit từ bản backup, `systemctl daemon-reload`, `systemctl restart v7-wechat-bot`: trang báo bot WeChat chưa chạy, người trong `users.json` vẫn hỏi bot như trước. Người đã nối qua trang nằm ở `/srv/v7/wechat-bot/noi.json`.
