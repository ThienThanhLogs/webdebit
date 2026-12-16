# Bật bộ lọc tin nhóm Gemini trên `hao` (ZALO-BOT-01, 16/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 16:30 giờ VN ngày 16/12/2026**, bản web đang chạy `3f8b3072`. Người dùng chốt "ok dùng gemini", tự dán khóa và tự nạp tiền cho Google. Theo [`ZALO-BOT-01`](../decisions/zalo-bot-01.md#bộ-lọc-nhóm-dùng-gemini--đã-chốt-16122026) và [runbook](../v7-deploy-runbook.md#bot-zalo-hỏi-đáp-zalo-bot-01--unit-v7-zalo-bot-và-v7-zalo-kenh). Không đụng DB, API hay sổ.

| Mục | Kết quả |
| --- | --- |
| Đổi | thêm drop-in `/etc/systemd/system/v7-zalo-bot.service.d/gemini.conf`, trỏ tới `/etc/webdebit/zalo-bot-gemini.env` (0600, chủ root); `daemon-reload`, `restart v7-zalo-bot` |
| Backup | không cần: chỉ thêm một file mới, không sửa file đang có |
| Dịch vụ | `v7-zalo-bot`, `v7-zalo-kenh`, `v7-ledger-api` đều `active` sau khi bật |
| Phiên khác | không có lượt `Deploy hao` nào đang chạy; phiên điều phối không còn mở |

## Các bước trước khi bật

1. So lần đầu: 50 lượt bị `http_429`, khóa ở gói miễn phí. Dừng.
2. Gắn tài khoản thanh toán cho dự án của khóa: hết `http_429` nhưng cả 186 lượt `http_402`, vì Google bắt nạp trước. Dừng.
3. Người dùng nạp mức tối thiểu, tắt tự nạp. So lại thì đạt.

## Kiểm

| Kiểm | Kết quả |
| --- | --- |
| Bộ kiểm 62 tin giả, mỗi tin 3 lần, chạy từ bản đang chạy trên `hao` | Gemini đúng 186/186, không lỗi, trung vị 481 ms; Haiku đúng 171/186, trung vị 767 ms |
| Tiến trình bot có biến `GEMINI_API_KEY` | có |
| `v7_zalo_bot.py --check` với đúng môi trường của dịch vụ | `lọc tin nhóm: gemini-decision-2, dự phòng Haiku` |
| Một tin thật trong nhóm được Gemini lọc | CHƯA KIỂM lúc ghi nhật ký này: chờ người dùng nhắn vào nhóm |

## Hoàn tác

Xóa `gemini.conf`, `systemctl daemon-reload`, `systemctl restart v7-zalo-bot`: Haiku lọc như cũ.
