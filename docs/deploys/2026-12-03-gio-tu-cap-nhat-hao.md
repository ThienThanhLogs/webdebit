# Dời giờ tự cài bản vá của `hao` sang 3 giờ sáng (3/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` 13:45 giờ VN ngày 3/12/2026. ĐÃ KIỂM CHỨNG: lịch mới có hiệu lực, web không bị khởi động lại.**

- Người cho chạy: người dùng, trong chat chiều 3/12 ("Dời sang 3 giờ sáng"). Claude chạy, từ PC có `ssh hao`.
- Căn cứ: [`TU-LAM-01`](../decisions/tu-lam-01.md) (cấu hình máy ngoài runbook Claude tự làm, ghi nhật ký ở đây).
- Không đổi release, không ghi DB, không khởi động lại API.

## Sự cố dẫn tới việc này

Khoảng 13:39–13:40 giờ VN ngày 3/12, trình duyệt mở sổ khách qua cổng 8445 báo `ERR_CONNECTION_REFUSED`.

- `unattended-upgrades` (timer `apt-daily-upgrade`, mặc định Ubuntu `6:00` UTC cộng ngẫu nhiên tới 60 phút, tức khoảng
  13:00–14:00 giờ VN) cài bản vá `util-linux` và `openssl`.
- Cài xong, needrestart khởi động lại `v7-ledger-api` hai lần (13:39:35, và 13:40:01 → 13:40:07). Trong lúc đó cổng 8445
  không có gì nghe.
- Release đang chạy không đổi (bản deploy lúc 13:14); không có dịch vụ nào hỏng; không cần khởi động lại máy.

Hôm nào có bản vá thư viện mà API dùng thì web lại tắt vài giây giữa giờ làm như vậy.

## Đã làm

Thêm drop-in `/etc/systemd/system/apt-daily-upgrade.timer.d/webdebit-gio-dem.conf` (root, 644):

```ini
[Timer]
OnCalendar=
OnCalendar=*-*-* 03:05 Asia/Ho_Chi_Minh
RandomizedDelaySec=15m
```

rồi `systemctl daemon-reload` và `systemctl restart apt-daily-upgrade.timer`.

- Giờ chạy: 03:05–03:20 giờ VN. Lùi 5 phút vì 03:00 có `v7-backup-offsite` (chạy khoảng 1 giây); các bản sao lưu đêm khác
  (02:40, 02:50) và `vaultwarden-backup` (khoảng 03:30–03:40) xong trong vài giây đến 1 phút, không trùng.
- Máy đặt múi giờ UTC nên ghi múi giờ VN thẳng trong `OnCalendar`.
- `apt-daily.timer` (chỉ tải danh sách gói, không cài, không khởi động lại dịch vụ) giữ mặc định.
- Vẫn tự cài bản vá bảo mật, chỉ đổi giờ. `Persistent=true` của Ubuntu giữ nguyên: máy tắt lúc 3 giờ thì lượt cài chạy khi
  máy bật lại.

## Kiểm

| Kiểm | Kết quả |
| --- | --- |
| `systemctl show apt-daily-upgrade.timer -p TimersCalendar` | chỉ còn `*-*-* 03:05:00 Asia/Ho_Chi_Minh` (lịch `6:00` mặc định đã xóa) |
| `RandomizedDelayUSec` | `15min` |
| `systemctl list-timers apt-daily-upgrade.timer` | lượt kế 20:13 UTC = 03:13 giờ VN ngày 4/12 |
| `v7-ledger-api` | `active`, `ActiveEnterTimestamp` vẫn 13:40:07, không bị khởi động lại |
| Sổ khách qua cổng 8445 từ PC | HTTP 200 |

## Rollback

`sudo rm /etc/systemd/system/apt-daily-upgrade.timer.d/webdebit-gio-dem.conf && sudo systemctl daemon-reload && sudo
systemctl restart apt-daily-upgrade.timer` (trở lại lịch mặc định của Ubuntu).

## CÒN MỞ

- Gói cấu hình của `v7_backup.py config` không chép `/etc/systemd/system/apt-daily-upgrade.timer.d/`: dựng lại máy thì tạo
  lại tay theo bước 6 của [dựng lại `hao`](../rebuild-hao.md).
- Chưa thấy lượt cài đêm đầu tiên (4/12); kiểm bằng `/var/log/apt/history.log` và `journalctl -u v7-ledger-api` khi tiện.
