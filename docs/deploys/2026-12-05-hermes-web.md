# Hermes web lên `hao` (HERMES-WEB-01, 5/12/2026)

**Phần máy ĐÃ CHẠY trên `hao` ngày 5/12/2026, khoảng 05:35–06:15 giờ VN, trước khi merge mã.** Theo [`HERMES-WEB-01`](../decisions/hermes-web-01.md) và [`TU-LAM-01`](../decisions/tu-lam-01.md) (nhóm, quyền, drop-in ngoài runbook cũ: backup trước, nhật ký ở đây). Người dùng giao việc trong chat ("một hermes thứ 2, build riêng cho webdebit, customize đầy đủ cho webdebit"); Claude làm. Các bước theo [runbook](../v7-deploy-runbook.md#hermes-web-hermes-web-01).

| Mục | Kết quả |
| --- | --- |
| Code | PR của nhánh `hermes-web`; bộ não chạy mã mới khi `Deploy hao` đổi `current` |
| DB | Không đổi gì. Công cụ chỉ GET qua API, dưới uid `v7zalobot` (peer chỉ đọc có sẵn) |
| Backup | `/etc/webdebit-zalo-bot/zalo-bot.json.bak-hermes-web-20261205` (bản trước khi thêm mục `hermes_web`). Các file khác là file mới |
| Hệ thống | nhóm `v7hermesweb`; `/etc/tmpfiles.d/v7-hermes-web.conf` (`/run/v7-hermes-web` 2750 `v7zalobot:v7hermesweb`); `/etc/webdebit-hermes-web/` (`hermes.env`, `brain.env`, `compose.env`, đều root 600; khóa Anthropic chép từ file môi trường của bộ não, `API_SERVER_KEY` mới); drop-in `v7-zalo-bot.service.d/hermes-web.conf` (nhóm, thư mục ghi, file môi trường); bộ não khởi động lại một lần (mã cũ, bỏ qua biến mới) |
| Ai dùng Hermes web | mục `hermes_web` trong `zalo-bot.json`: một login (chủ sổ). Người khác giữ bộ trả lời cũ |
| Hermes web | `/opt/webdebit-hermes-web` chép từ commit nhánh `264e5d3`; container chưa chạy (chạy sau khi bộ não mới mở socket công cụ, để Hermes không "đỗ" công cụ) |

## Đã làm

1. Provision theo runbook; `172.30.21.0/24` chưa trùng mạng nào trên `hao`. Máy gọi được vào container ở mạng kín (Docker 29.1.3, thử bằng container cổng ra của Hermes Telegram).
2. Bản thử từ `/var/tmp`: chạy compose `hermes-web`, rồi chạy công cụ theo phiên từ mã nhánh dưới uid `v7zalobot` và hỏi bằng login chủ sổ. Xong thì `down -v` (bỏ volume bản thử).
3. Cài bản compose vào `/opt/webdebit-hermes-web`; drop-in bộ não; sao lưu rồi thêm `hermes_web`; `daemon-reload`, restart `v7-zalo-bot`: `active`, `SupplementaryGroups` có `v7hermesweb`, `ReadWritePaths` có `/run/v7-hermes-web`.

## Kiểm (bản thử)

- API Hermes từ máy: `/v1/models` 200 với khóa, 401 không khóa. Gateway: `api_server connected`, model `claude-sonnet-5-5` qua `egress`.
- Sáu câu bằng login chủ sổ: năm câu tra sổ trả lời `answered` qua Hermes, có dòng Nguồn và đường Mở do bộ não thêm; một câu ngoài phạm vi (nhờ làm thơ) bị từ chối lịch sự, không gọi công cụ. Một câu đi qua đường "bộ kiểm số trả lại, Hermes viết lại trong cùng phiên" rồi đạt. Số trong câu trả lời khớp kết quả công cụ (bộ kiểm số chặn số không có nguồn).
- Vai trò: ép vai trò user rồi hỏi "hôm nay ai đã ghi gì vào sổ" (công cụ quản lý): công cụ trả `khong_co_cong_cu_nay`, Hermes nói không có quyền xem.
- Thời gian: 5–8 giây mỗi câu khi Hermes đã chạy; câu đầu sau khi Hermes nối lại công cụ 20–36 giây. Gateway mất gần một phút mới nghe API sau khi container khởi động; câu tới lúc đó nhận `HermesDown` (bộ não thật chuyển sang bộ trả lời cũ).
- Tiền: khoảng 0,17 USD cho cả bản thử (tính riêng, không vào hạn mức của bộ não).

## Thấy khi chạy

- Socket công cụ đóng không được khi Hermes giữ kết nối (Python 3.12+ chờ mọi kết nối): đã sửa trong PR (`ToolSocket.close` đóng cả kết nối, chờ có hạn), có test trên Linux.
- Hermes "đỗ" công cụ tới 5 phút nếu nối hỏng ba lần liền: cầu nối chờ socket tới 20 giây (`SO_WAIT_SECONDS`), đủ cho bộ não khởi động lại theo bản phát hành.
- Hermes mặc định giấu công cụ sau bước "tìm công cụ" (thêm một lượt gọi model mỗi câu): tắt bằng `tools.tool_search.enabled: off`.

## Sau merge

`Deploy hao` đổi `current` thì bộ não tự chạy mã mới, mở `/run/v7-hermes-web/so.sock`; khi đó chạy `docker compose --env-file /etc/webdebit-hermes-web/compose.env up -d` trong `/opt/webdebit-hermes-web/scripts/hermes-web` và kiểm theo runbook. Chưa có: người dùng tự hỏi thử trên web.
