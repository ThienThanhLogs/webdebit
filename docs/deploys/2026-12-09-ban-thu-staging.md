# Bản thử (staging) lên `hao` (9/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` 05:16–05:19 giờ VN ngày 9/12/2026, ĐÃ KIỂM CHỨNG (bảng dưới).** Không migration, không ghi hay sửa
dữ liệu DB thật, không đổi release, unit hay drop-in của máy thật. Cổng `STAGING_CONF` trên `hao` **chưa bật** (xem dưới).
Thiết kế: [bản thử](../hao-auto-deploy.md#bản-thử-staging). Claude làm theo [`TU-LAM-01`](../decisions/tu-lam-01.md); phiên
điều phối cấp lượt ghi `hao` từ 05:12 giờ VN, kèm điều kiện: cài đúng SHA đầu nhánh, làm mới lần đầu bằng tay, giới hạn 2 kết
nối, không đụng máy thật, chỉ quản lý được vào bản thử.

## Bản đã cài

PR #926, commit đầu nhánh lúc bắt đầu `b212bde7df5b1282e06a9c1185ebfdc545e3138c` (đã gộp `origin/main` = `7e847c4d`). Sáu
file lấy bằng `git show b212bde7:<đường dẫn>` trên PC, tính `sha256sum`, chép lên `/tmp/ban-thu/`, `sha256sum -c` trên `hao`
khớp cả sáu: `scripts/deploy/hao-release.sh` và năm file trong `scripts/deploy/staging/`.

Commit sau `b212bde7` trên nhánh chỉ đổi tài liệu và dòng chú thích số kết nối trong `webdebit-staging-refresh.sh` (20 → 30
chỗ). File đó cài lại từ commit có nhật ký này, so SHA-256 với `git show`; mã chạy không đổi.

`/usr/local/sbin/webdebit-release.sh` (script forced-command của máy thật) đổi từ bản của `main` sang bản của nhánh. Conf máy
thật không có `STAGING_CONF` nên lượt deploy máy thật chạy như cũ; khác duy nhất là chữ thừa sau SHA bị từ chối (mã 2), trừ
`bo-qua-ban-thu`. Workflow trên `main` lúc đó chỉ gửi `current` và `deploy <sha>`.

## Các bước (giờ VN)

1. **05:13, chỉ đọc.** Máy thật `active`, release `7e847c4d`, `/healthz` 200, `systemctl --failed` trống; PostgreSQL
   `max_connections` 30, 4 kết nối client; cổng Serve 8446 trống; chưa có file nào của bản thử.
2. **05:16, cài** (`sudo bash -s`): sao lưu `/srv/backups/staging-install-20261208T221603Z/` (script release cũ, conf deploy,
   `pg_hba.conf`, `sudoers.d`, `tailscale serve status --json`); cài script, conf, ba unit; drop-in bản thử `serve-host.conf`
   (tên tailnet, chỉ trên `hao`) và liên kết `admin-logins.conf` tới drop-in cùng tên của máy thật; thư mục
   `/srv/v7/staging-releases` của `webdebit-deploy`; sudoers một lệnh `systemctl restart v7-ledger-api-staging.service`
   (`visudo -c` đạt); `pg_hba.conf` thêm một dòng `local webdebit_v7_staging v7_app peer map=v7_peer` ngay sau các dòng của
   DB thật, `pg_reload_conf()`, 0 dòng lỗi trong `pg_hba_file_rules`; `daemon-reload`, `systemd-analyze verify` không báo gì về
   unit bản thử.
3. **05:16–05:17, làm mới lần đầu bằng tay**: `systemctl start v7-staging-refresh.service`, 58 giây. Bản sao lưu
   `v7-20261209-045709`, phục hồi **MATCH** (38 bảng, 255 sổ) rồi mới đổi tên thành `webdebit_v7_staging`, `CONNECTION LIMIT 2`,
   chép danh sách login: 1 quản lý.
4. **05:17, release bản thử** đúng SHA máy thật đang chạy: `git archive 7e847c4d` theo `release-paths.txt` của SHA đó (20 đường),
   gửi qua `sudo -n runuser -u webdebit-deploy -- /usr/local/sbin/webdebit-release.sh staging deploy 7e847c4d…`: kiểm sống và
   kiểm sau deploy ĐẠT. Dòng `find: Failed to restore initial working directory` vô hại: `runuser` giữ thư mục của người chạy;
   qua SSH thật thư mục là nhà của `webdebit-deploy`.
5. **05:18, mở**: `tailscale serve --bg --https=8446 http://127.0.0.1:8781`; `systemctl enable v7-ledger-api-staging`;
   `systemctl enable --now v7-staging-refresh.timer` (lượt tự chạy đầu tiên 04:30 ngày 10/12).

## Kiểm (05:19–05:21)

| Kiểm | Kết quả |
| --- | --- |
| Máy thật | `active`, release `7e847c4d` (không đổi), `NRestarts=0`, chạy liền từ 05:10:21 (lượt bật pool đọc của phiên khác); `/healthz` 200; `/healthz/sau-deploy` 200 ĐẠT; 23 drop-in, không file nào của lượt này |
| Kết nối cả máy (`pg_stat_activity`, client backend) | 3 trên 30 (dưới mức 27): `postgres` 1, `v7_app` vào DB thật 2. `datconnlimit` của DB bản thử = 2 |
| Bản thử | `active`, release `7e847c4d`, `/healthz` 200. `Requires` không có PostgreSQL. `IPAddressDeny` mọi địa chỉ, chỉ cho loopback; `MemoryMax` 512 MB, `Nice` 10, `CPUWeight` 20, `IOWeight` 10, `OOMScoreAdjust` 500; `WEBDEBIT_DB_CONNECTIONS=1`, `WEBDEBIT_AUTO_SHEET` trống, `WEBDEBIT_TELEGRAM=0` |
| Chỉ quản lý vào bản thử | Thử trên `hao` bằng `curl` của root (uid tailscaled, như Serve) với header `Tailscale-User-Login`, `Host` cổng 8446: 3/3 login không phải quản lý trong file trang Người dùng bị 403 `LOGIN_NOT_ALLOWED`; login quản lý trong file và login quản lý cố định 200; login lạ 403. Đối chứng: máy thật trả 200 cho cùng login không phải quản lý |
| Từ PC qua tailnet | `https://<hao>:8446/api/v7/customers` 200 (login của PC là quản lý); `/healthz` qua Serve 403 (chỉ loopback) |
| Không chạm ra ngoài | Tiến trình bản thử: 0 kết nối TCP ngoài loopback (`ss -tnp`); journal 20 phút: 0 dòng nhắc Telegram, Sheet, Zalo, GitHub, Hermes hay lỗi mạng; 0 `Traceback`/`ERROR` |

## Cổng `STAGING_CONF` chưa bật

Cập nhật: cổng bật 13:44 cùng ngày, sau khi chốt [`MIGRATION-BAN-THU-01`](../decisions/migration-ban-thu-01.md)
([nhật ký](2026-12-09-bat-cong-ban-thu.md)). Đoạn dưới là tình trạng lúc cài bản thử.

Thứ tự bước trong workflow (bản thử rồi máy thật, cùng một lượt tự động, không ai duyệt, có `bo_qua_ban_thu` khi khẩn) lên khi
merge #926. Phiên điều phối xác nhận phần này vẫn là merge xong tự deploy, không đổi quyết định 28/10. Dòng `STAGING_CONF`
trong `/etc/webdebit-deploy.conf` thì **chưa bật, theo phiên điều phối** (9/12, 05:3x): nó chặn cả release tay theo runbook
([`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md)) khi bản thử chưa chạy SHA đó. Lúc này DB bản thử chưa nhận
migration (xem CÒN MỞ), nên mọi release kèm migration sẽ phải dùng `bo-qua-ban-thu` và cờ khẩn thành cờ thường. Bật sau khi
chốt cách áp migration lên bản thử: thêm dòng đó (root), không cần restart gì; gỡ: xóa dòng.

## Rollback

```bash
B=/srv/backups/staging-install-20261208T221603Z
sudo systemctl disable --now v7-ledger-api-staging.service v7-staging-refresh.timer
sudo tailscale serve --https=8446 off
sudo install -o root -g root -m 755 "$B/webdebit-release.sh" /usr/local/sbin/webdebit-release.sh
sudo rm /etc/sudoers.d/webdebit-deploy-staging && sudo visudo -c
sudo sed -i '/^local webdebit_v7_staging v7_app peer map=v7_peer$/d' /etc/postgresql/18/main/pg_hba.conf
sudo -u postgres psql -c "SELECT pg_reload_conf()"   # bản pg_hba trước lượt này ở "$B/pg_hba.conf" để so
sudo -u postgres psql -c "DROP DATABASE webdebit_v7_staging WITH (FORCE)"
```

Trước đó bỏ hai bước bản thử khỏi `deploy-hao.yml`, không thì mọi lượt deploy đỏ ở bước bản thử.

## CÒN MỞ

- Cách đưa migration lên bản thử chưa chốt. DB bản thử chỉ làm mới mỗi đêm 04:30, nên từ lúc migration áp lên máy thật
  (đợt tay theo runbook) tới đêm đó, DB bản thử thiếu migration. Bản nào cần hàm, view hay cột mới sẽ hỏng ở bước bản thử,
  kể cả lượt `Deploy hao` của lần merge mã app kế tiếp. Hai cách đang bàn: (1) `v7_migrate.py apply` lên
  `webdebit_v7_staging` trước khi release bản thử; (2) làm mới DB bản thử ngay sau khi áp lên máy thật và có bản sao lưu mới.
- Cổng `STAGING_CONF`: chưa bật theo phiên điều phối; bật sau khi chốt điểm trên.
- [`DEPLOY-DOT-01`](../decisions/deploy-dot-01.md) (đưa lên máy thật theo đợt): ĐỀ XUẤT, chờ người dùng.
- Lượt `Deploy hao` đầu tiên đi qua bản thử là lượt merge có đổi mã app kế tiếp; #926 không đổi file trong `web/`, `preview/`,
  `tools/` nên lượt của nó bỏ qua.
- Lượt làm mới tự chạy đầu tiên 04:30 ngày 10/12: xem `journalctl -u v7-staging-refresh -n 20`.
- Bản thử vẫn chạy các lượt nền đọc DB bản thử (hộp việc, tính sẵn); cờ tắt chúng là PR nhỏ riêng.
- `docs/decisions/doc-pool-01.md`, `docs/so-tay-bao-tri.md`, `docs/v7-deploy-runbook.md` còn ghi `max_connections` 20;
  không thuộc phạm vi lượt này.
