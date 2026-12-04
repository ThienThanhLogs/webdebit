# Hermes chat Telegram lên `hao` (HERMES-HAO-01, 5/12/2026)

**ĐÃ CHẠY trên `hao` ngày 5/12/2026, khoảng 03:20–03:40 giờ VN.** Theo [`HERMES-HAO-01`](../decisions/hermes-hao-01.md) và [`TU-LAM-01`](../decisions/tu-lam-01.md) (đổi user, quyền, ufw ngoài runbook cũ: backup trước, nhật ký ở đây). Người dùng cho chạy trong chat cùng đêm ("Làm đi", chọn "Hermes chat Telegram"); Claude làm. Các bước theo [runbook](../v7-deploy-runbook.md#hermes-chat-telegram-hermes-hao-01).

| Mục | Kết quả |
| --- | --- |
| Code | PR #834 (merge `42ef57f`), `Deploy hao` xanh, `current` trỏ đúng commit đó |
| DB | Không đổi gì. Công cụ chỉ GET qua API |
| Backup | `/var/backups/webdebit-hermes-20261204-202024/` trên `hao` (giờ máy UTC): drop-in uid chỉ đọc của API và `ufw status numbered` trước khi đổi |
| Hệ thống | user `v7hermes`, nhóm `v7hermessock`; `/etc/webdebit-hermes/` (`so.env` 0640, `compose.env` 0600); drop-in API thêm uid `v7hermes` (dấu phẩy); `v7-hermes-so.socket` + `v7-hermes-so@.service`; một luật ufw mở 20128 cho `172.30.20.0/24` |
| Hermes | `/opt/webdebit-hermes` chép từ `42ef57f`; volume `hermes-telegram-home` (137 MB chép từ PC); compose `hermes-telegram` chạy hai container `restart: unless-stopped` |
| PC | Gateway trên PC không chạy từ khoảng 1/12. Tắt tác vụ `Hermes_Gateway` cần quyền quản trị nên thêm dòng thoát sớm vào file khởi chạy `Hermes_Gateway.vbs` (bản cũ giữ cạnh, đuôi `.bak-truoc-hao`); chạy thử file đó không sinh tiến trình nào |

## Đã làm

1. Provision theo runbook; API khởi động lại, `systemctl show` có đủ hai uid chỉ đọc.
2. Chép dữ liệu Hermes từ PC (trừ mã cài, môi trường Python Windows, sao lưu, log, cache, file khóa/pid) vào volume, `chown` cho uid 10000.
3. `adapt_config.py` đổi: `model.base_url`, hai `custom_providers` trỏ router cũ, thêm `mcp_servers.so`, thêm `mcp-so` cho CLI và Telegram; bản cũ ở `config.yaml.bak-pc`. Khóa router vẫn đọc qua `key_env` có sẵn trong `.env`, không phải đổi.
4. `docker compose up -d`.

## Kiểm

- Socket, gọi bằng root: `initialize`, `tools/list` (19 công cụ, vai quản lý), `tong_quan` không lỗi; journal `hermes-so: tong_quan ok`.
- Quyền: v7zalobot nối socket bị `PermissionError`; uid `v7hermes` GET được, POST nhận 403 `READ_ONLY_PEER`; uid lạ nhận 403 `UNTRUSTED_LOCAL_PEER`.
- Container `hermes`: uid 10000, không có docker socket, `/root/.ssh`, `/srv/v7`, `/etc/webdebit-hermes`; nối thẳng ra Internet, tới IP tailnet của `hao` hay tới gateway `172.30.20.1` đều hỏng; CONNECT qua egress tới `localhost`, IP tailnet, cổng 22 nhận 403; tới `api.telegram.org:443` qua được; router qua `http://egress:20128/v1` trả lời (401 khi không kèm khóa, đúng).
- Gateway: Telegram `Application started` qua proxy `egress`; MCP `so` đăng ký 19 công cụ.
- Một câu thử bằng CLI trong container: trả lời sau 24 giây, 4 lượt gọi công cụ, journal có `tong_quan ok`.
- Chưa có: người dùng nhắn thử Hermes trên Telegram.

## Thấy khi chạy

- MCP `rea` của PC (lệnh là đường Windows) không chạy trong container: Hermes ghi cảnh báo rồi bỏ qua, không ảnh hưởng phần khác.
- Lần chạy đầu Hermes tự tải plugin nền tảng (Telegram, WeChat) từ github.com qua cổng ra; trước khi tải xong, log báo `'weixin' is not a valid Platform`. Sau đó WeChat nối được (`✓ weixin connected`), nhưng gửi tin chủ động báo `session not ready` và lấy tin có lỗi HTTP 524 từng lúc; chưa kiểm người dùng nhắn qua WeChat.
- Webhook của Hermes khởi động nhưng tuyến `progression-github` (plugin của người dùng) báo lỗi cấu hình `deliver_only`; trong container không có gì từ ngoài gọi tới webhook này.
- Sau khi PR #835 lên (`0ad56c6`), khởi động lại container `hermes`: Telegram nối lại (`polling confirmed healthy`), công cụ sổ chạy từ bản `0ad56c6`. Unit công cụ trên `hao` đã bỏ `RuntimeMaxSec` (bản cũ trong thư mục backup).
- Unit công cụ ban đầu có `RuntimeMaxSec=3600`. Hermes chỉ hồi hạn mức nối lại MCP sau một lượt gọi thành công, nên tiến trình chết lúc ngồi không nhiều lần có thể làm Hermes bỏ hẳn công cụ sổ. PR theo sau bỏ `RuntimeMaxSec`; công cụ tự thoát ngay sau lượt trả lời đầu tiên kể từ khi `current` đổi.
- Test 7 câu bằng CLI trong container (`--source tool`, không lẫn vào danh sách phiên của người dùng): tổng nợ, số khách nợ, khách nợ nhiều nhất, nợ một khách, tra container theo số đủ và theo đuôi, nợ quá hạn đều khớp số gọi thẳng công cụ qua socket. Bảo ghi phiếu thu: Hermes hỏi chọn sổ rồi báo kết nối sổ chỉ đọc; không có lượt bị cổng ra chặn, API không nhận lệnh ghi nào.
- Container chạy giờ UTC: lệnh `date` của Hermes ra ngày hôm trước theo giờ VN, và việc hẹn giờ của Hermes (cấu hình không khai `timezone`, nên theo giờ máy) sẽ lệch 7 tiếng. Thêm `TZ: Asia/Ho_Chi_Minh` vào compose (image có dữ liệu múi giờ).

## Rollback

`docker compose --env-file /etc/webdebit-hermes/compose.env down` trong `/opt/webdebit-hermes/scripts/hermes-hao` (giữ volume); trên PC bỏ hai dòng đầu đã thêm trong `Hermes_Gateway.vbs` (hoặc chép lại bản `.bak-truoc-hao`) rồi chạy tác vụ. Gỡ hẳn theo mục Hoàn tác của runbook; drop-in cũ ở thư mục backup trên.
