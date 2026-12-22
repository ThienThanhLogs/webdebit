# Quyền đọc trạng thái bot WeChat và hai check riêng trên `hao` (CANH-BAO-01, 23/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` 23/12/2026, 06:11–06:34 giờ VN:** hai bước chuẩn bị trước khi merge phần canh bot WeChat. **Mã đọc hai thứ này CHƯA MERGE,
nên máy canh chưa canh bot WeChat.** Người dùng duyệt cả hai bước trong chat ("Approve both steps"); merge duyệt riêng. Làm theo
[runbook](../v7-deploy-runbook.md#bot-wechat-bổ-sung-23122026). Không đổi DB, tiền, bot, quyền file nào của bot; không bật thêm nhật ký; không khởi động lại dịch vụ
chạy thường trực nào. Giờ dưới đây là giờ VN.

| Lúc | Việc | Kết quả |
| --- | --- | --- |
| 06:10 | Đọc trước khi ghi | bot, kênh, API `active`; máy canh `"ok": true`, `"checks": 6`; không phiên nào khác đang ghi `hao` |
| 06:11 | Đặt drop-in `bot-wechat.conf` (root, 644), `daemon-reload`, chạy một lượt máy canh thật ngay trước và ngay sau | hai lượt cùng một dòng: `"ok": true`, `"checks": 6`; `Result=success`, không có lỗi 226 |
| 06:12 | Đọc file trạng thái bằng `systemd-run` dưới `v7app`, có `ProtectSystem=strict`, `ProtectHome=true` và cùng dòng `BindReadOnlyPaths` | đọc được bản mới (22 giây tuổi); lượt sau 40 giây thấy bản mới hơn (2 giây tuổi). Ghi file và mở thư mục của bot đều bị chặn |
| 06:13–06:14 | Claude tạo hai check trên healthchecks.io trong Chrome của người dùng, đọc lại trên trang | `webdebit bot WeChat` 15 phút, chờ 20 phút; `webdebit bot WeChat trong ngày` 15 phút, chờ 45 phút; cả hai bật email, chưa nhận ping nào |
| 06:33–06:34 | Người dùng dán hai link vào script trên `hao` (Claude không gõ link). Script chặn link sai dạng, đảo chỗ hay trùng nhóm khác | `alert.env` thêm đúng hai dòng, các dòng khác không đổi, vẫn `root:v7app` 640; lượt máy canh sau đó `"ok": true`, `"checks": 6` |

`"checks"` vẫn 6 là đúng: mã đang chạy chưa biết hai nhóm mới. Cố ý không ping thử hai check: ping đầu tiên bắt đầu đếm giờ, mà mã đang chạy không ping tiếp thì
35 phút sau có email quá hạn nhầm. Vì vậy email của hai check chưa thử, để dành bước 3 của runbook.

`Deploy hao` của một PR khác (`0d74098e`) chạy xen giữa; lượt máy canh 06:34 chạy trên bản đó và vẫn sạch.

## Backup

- Drop-in cũ và `systemctl cat` của unit: `/srv/v7-luu-tay/20261222T231119Z-bot-wechat-dropin`.
- `alert.env` trước khi thêm: `/srv/v7-luu-tay/20261222T233401Z-bot-wechat-link`.

## Hoàn tác (khi mã chưa merge)

Xóa `/etc/systemd/system/v7-watchdog.service.d/bot-wechat.conf`, `daemon-reload`, chạy một lượt máy canh; xóa hai dòng `WEBDEBIT_ALERT_PING_URL_WECHAT…`. Hai check chưa nhận
ping nào nên không tự báo. Sau khi merge thì theo thứ tự quay lại ở runbook.

## CÒN MỞ

- Người dùng duyệt merge.
- Sau `Deploy hao`: `"checks"` phải là 8, thử email từng check, rồi dừng thử có hẹn từng unit và ghi thời gian email tới.
