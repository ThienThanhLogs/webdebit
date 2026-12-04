# Bảo mật `hao`: runner riêng, sao lưu tay cũ mã hóa, tắt trang quản trị thừa (3/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` ngày 3/12/2026, 18:33–18:50 giờ VN.** Claude làm sau đợt rà bảo mật chỉ đọc cùng ngày; người
dùng trả lời "Làm luôn" cho ba mục (runner, sao lưu tay, trang quản trị) trong chat. Theo [`TU-LAM-01`](../decisions/tu-lam-01.md)
(đổi quyền ngoài runbook được tự làm, có bản trước và nhật ký). Không đổi mã, DB, role PostgreSQL, `pg_hba`, Serve hay ACL;
không ghi tiền. Việc vận hành, không phải tính năng, nên không vướng [`DONG-BANG-01`](../decisions/dong-bang-01.md).

| Mục | Nội dung |
| --- | --- |
| Bản trước | `/var/backups/bao-mat-20261203/` (700 root): crontab `aohanh`, unit runner cũ, unit user cũ của `aohanh`, `docker inspect` ba container, `deploy.py` của trang :3002, `.path` cũ của runner, danh sách cổng nghe |
| Kiểm | từng mục bên dưới; API `/healthz` ok; `v7-watchdog` chạy tay một lượt: lưới an toàn khớp, `pending` 0, vấn đề duy nhất là máy Zalo chưa mở (có từ trước, không liên quan) |
| Rollback | ghi dưới từng mục |

## Rà chỉ đọc (cùng ngày)

- `tailscaled` cho mọi gói vào từ `tailscale0` đi qua trước ufw (`ts-input -i tailscale0 -j ACCEPT`), nên với lưu lượng
  tailnet thì ACL Tailscale là lớp chặn duy nhất. ACL đã áp: người dùng được chia sẻ chỉ vào 8443/8445 (sổ). Luật "mọi cổng"
  gồm các máy của chủ sổ và hai thiết bị của một login khác (CÒN MỞ).
- Hai runner GitHub của hai repo riêng chạy dưới `aohanh`, mà `aohanh` tương đương root (sudo ghi root, nhóm `docker`/`lxd`).
  Đây là mục CÒN MỞ của [đợt 23/11](2026-11-23-ha-tang.md).
- 265 file mọi user đọc được: bằng chứng ngày 28/10, một thư mục sao lưu tay 28/10, `/var/lib/webdebit-m1`, hai dump ngày
  13/10 trong home `postgres`, file chờ nạp trong `/tmp` và `/var/tmp`, mã của các release cũ.
- pgAdmin (5050), Uptime Kuma (3001, không có kênh báo nào), trang tĩnh "Vaultwarden · Hoạt động phiên" (3002, không đăng
  nhập, hiện email người dùng Vaultwarden) nghe trên IP tailnet.

## Đã làm

### Runner sang user `ghrunner`, Docker rootless

- apt: `uidmap`, `rootlesskit`, `slirp4netns`. **Bẫy:** `needrestart` sau apt khởi động lại `v7-ledger-api` (11:41 UTC);
  `/healthz` ok ngay sau đó, hộp việc ready. Lần sau cài gói trên `hao` thì tính như một lần restart API.
- User `ghrunner` (uid 1001, không sudo, không nhóm phụ, dải subuid riêng), linger. Docker rootless chạy trong user manager
  (`~/.config/systemd/user/docker.service`, đã bật); `~/.config/docker/daemon.json` đặt `"ip": "127.0.0.1"` nên cổng của
  `services:` trong CI chỉ nghe loopback.
- Drop-in `/etc/systemd/system/user@1001.service.d/50-bao-mat.conf`: `PrivateTmp`, `InaccessiblePaths` cho `/srv/v7`, ba
  thư mục sao lưu, `/srv/v7-luu-tay`, `/srv/appdata`, `/srv/backups`, `/srv/ops`, `/srv/services`, `/opt`, `/etc/webdebit*`,
  `/var/lib/webdebit-m1`, `/var/lib/webdebit-sheet-sync`, `/var/lib/postgresql`, socket PostgreSQL, home `aohanh`,
  `/var/backups`, `/root`. Container của `ghrunner` gắn `/srv/v7` hay `/srv/v7-backup-daily` thì nhận Permission denied.
- Hai thư mục runner chuyển sang `/home/ghrunner/actions-runner-<repo>` (cùng ổ), `.path` về PATH chuẩn. **Bẫy:** `bin` và
  `externals` là symlink tuyệt đối do runner tự cập nhật tạo ra; phải trỏ lại tương đối, nếu không `Runner.Listener` báo
  Permission denied (mã 126).
- Unit `gh-runner-<repo>.service`: `User=ghrunner`, `DOCKER_HOST` của Docker rootless, `Requires=user@1001.service`,
  `NoNewPrivileges`, `PrivateTmp`, `ProtectSystem=full`, cùng danh sách `InaccessiblePaths`.
- Crontab `aohanh`: ba dòng `@reboot` khởi động runner (một dòng của repo này, thư mục đã không còn từ trước) thành ghi chú;
  ba unit user `github-actions-*` cũ (không bật) cất vào bản trước.

Kiểm: `postgres:17` có healthcheck và publish cổng như `services:` của CI lên healthy, `psql` qua 127.0.0.1 trả 1; `ghrunner`
không đọc được thư mục sổ, thư mục sao lưu, `/etc/webdebit`, home `aohanh`, không chạm Docker root, không có sudo; GitHub báo
hai runner `online`, journal ghi `Listening for Jobs`. **Chưa kiểm bằng job thật:** mọi lượt của hai repo đó hỏng
`startup_failure` ("workflow file issue") từ trước đợt này, không tới runner. Lượt chạy tay lúc 11:45 UTC cũng vậy (CÒN MỞ).

Rollback: dừng hai unit, chép unit cũ từ bản trước, `mv` thư mục về `/home/aohanh/`, `chown -R aohanh:aohanh`, trả `.path`,
`daemon-reload`, start.

### Sao lưu tay cũ hơn 30 ngày sang age

- 29 thư mục `backup-*`, `evidence-*` trong `/srv/v7` có ngày trong tên trước 3/11/2026 (108 MB). Mỗi thư mục thành một
  `tar --sort=name` mã hóa age tới recipient của hộp chờ (khóa giải chỉ ở ba PC), đặt trong `/srv/v7-luu-tay/` (700 root);
  `MANIFEST.txt` ghi SHA-256 của luồng tar.
- PC giải thử cả 29 bản bằng khóa của PC: SHA-256 khớp 29/29. Sau đó mới xóa bản rõ, đúng các tên có trong manifest.
- 78 thư mục của 30 ngày gần đây giữ nguyên, bỏ quyền "người khác" (`chmod o-rwx`). Cũng bỏ quyền đó trên
  `/var/lib/webdebit-m1` và hai dump ngày 13/10 trong home `postgres`.

Giải lại một bản trên PC: `ssh <admin>@<hao> "sudo cat /srv/v7-luu-tay/<ten>.tar.age" | age -d -i <khóa age của PC> | tar -x`.
Quy ước từ nay: thư mục sao lưu tay quá 30 ngày thì làm lại đúng cách trên. Chưa có timer, vì máy mới phải chờ hết đóng băng.

### Trang quản trị

- pgAdmin, Uptime Kuma: `docker update --restart=no` rồi `docker stop`; dữ liệu giữ trong `/srv/appdata`. pgAdmin không có
  lượt đăng nhập nào từ lần khởi động 28/11; Kuma không có kênh báo, máy canh không dùng Kuma. Cron `vaultwarden-kuma` (đẩy
  nhịp lên Kuma) thành ghi chú.
- `vaultwarden-dashboard` (:3002): dựng lại container giữ nguyên cấu hình, mount và volume, cổng chỉ còn `127.0.0.1:3002`;
  bản cũ giữ ở trạng thái dừng, tên `vaultwarden-dashboard.rollback-bao-mat-20261203T113710Z`. Xem trang:
  `ssh -L 3002:127.0.0.1:3002 <admin>@<hao>` rồi mở `http://localhost:3002`. `deploy.py check` của trang đó sẽ báo lệch
  cổng: đúng ý, không chạy lại `deploy.py`.

Rollback: `docker update --restart=unless-stopped pgadmin uptime-kuma`, `docker start pgadmin uptime-kuma`, bỏ dấu ghi chú
dòng cron; trang :3002: dừng container mới, đổi tên bản rollback về `vaultwarden-dashboard`, start.

## CÒN MỞ

- ~~ACL: hai thiết bị của một login khác chủ sổ vào được mọi cổng của `hao`.~~ Đóng 4/12/2026: người dùng xác nhận trong
  chat hai thiết bị đó là của người tin được, giữ luật "mọi cổng", không đổi ACL. Lớp ứng dụng vẫn chặn login đó khỏi sổ
  ([`ACCESS-01`](../decisions/access-01.md)). Thêm thiết bị hay login mới vào luật "mọi cổng" thì hỏi lại.
- Hai repo của runner: mọi lượt `startup_failure`. Job sao lưu DB production của một trong hai repo không có lượt thành công
  từ 6/10/2026 (đọc qua API; chưa mở trang lỗi).
- File chờ nạp trong `/tmp` và `/var/tmp` vẫn đọc được bởi mọi user (bước triển khai có lúc cần `postgres` đọc chúng); runner
  có `PrivateTmp` nên không thấy. `/tmp` là tmpfs, xóa khi khởi động lại.
- Ổ đĩa `hao` không mã hóa (F9 của [gap analysis](../../specs/van-hanh-tai-chinh/C-gap-analysis.md)); làm cùng lần dựng lại máy.
- SSH `aohanh`: ghim `from=` cho các khóa còn lại.
