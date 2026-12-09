# Web tắt 36 phút khi bản vá đêm nâng PostgreSQL; API không còn đi theo PostgreSQL (9/12/2026)

**Sự cố 03:19–03:55 giờ VN ngày 9/12/2026: web không trả lời. Cách sửa ĐÃ TRIỂN KHAI trên `hao` 04:21 giờ VN cùng ngày,
ĐÃ KIỂM CHỨNG (systemd đọc lại unit, API không khởi động lại).** Không migration, không đổi DB, không ghi tiền, không đổi
release. Claude làm theo [`TU-LAM-01`](../decisions/tu-lam-01.md) (cấu hình máy ngoài runbook); phiên điều phối giao việc và
cấp lượt ghi `hao` ngày 9/12 (chỉ unit chính của API, chỉ `daemon-reload`).

## Chuyện đã xảy ra

Máy đặt giờ UTC. Giờ VN = UTC + 7.

| Giờ VN | Việc (journal, `/var/log/dpkg.log`, `/var/log/unattended-upgrades/`) |
| --- | --- |
| 03:16:43 | `unattended-upgrades` chạy theo lịch đêm ([dời giờ 3/12](2026-12-03-gio-tu-cap-nhat-hao.md)): 17 gói, trong đó `postgresql-18`, `postgresql-18-jit`, `postgresql-client-18` 18.6 → 18.7 (kho `resolute-security`) |
| 03:17:23 | needrestart khởi động lại API sau bản vá thư viện; API lên lại sau 1 giây (bình thường) |
| 03:19:35 | Gói `postgresql-18` dừng cụm `postgresql@18-main` để nâng cấp. Unit API có `Requires=postgresql@18-main.service` nên systemd **dừng API trước** |
| 03:19:43 | Gói bật lại cụm bằng một lệnh `start` riêng cho PostgreSQL. API **không** được bật lại |
| 03:20:14, 03:21:16 | Cụm tắt-bật thêm hai lần (gói kế tiếp, rồi needrestart); API vẫn tắt nên không gì kéo nó dậy |
| 03:21:17 | needrestart khởi động lại bot Zalo, Hermes tra sổ, Sheet watch: các dịch vụ này lên bình thường |
| 03:32 | Máy canh báo `Web không trả lời (URLError)` (lượt 15 phút đầu tiên sau sự cố) |
| 03:55:13 | Phiên điều phối chạy `sudo systemctl start v7-ledger-api`; web lên lại |

Web không trả lời 35 phút 38 giây, lúc không ai nhập. Không mất dữ liệu: PostgreSQL dừng và bật sạch, không lệnh ghi nào dở.

## Nguyên nhân

`Requires=` truyền **dừng** từ PostgreSQL sang API, nhưng không truyền **bật**: lệnh `start` của PostgreSQL chỉ bật
PostgreSQL. Gói PostgreSQL của Ubuntu nâng cấp bằng `stop` rồi `start` (hai việc riêng), không phải `restart`, nên API nằm
im. `Restart=on-failure` không giúp được: systemd không tự bật lại unit mà chính nó dừng theo lệnh.

Thử lại trên chính systemd của `hao` (259) bằng unit tạm của user, một "pg" giả và ba "api" giả, rồi đã dọn:

| Bước | `Requires=` + `After=` | `Wants=` + `After=` | chỉ `After=` | pg |
| --- | --- | --- | --- | --- |
| đầu | active | active | active | active |
| pg `stop` (như gói) | **inactive** | active | active | inactive |
| pg `start` riêng | **inactive** | active | active | active |
| pg đang tắt, `restart` api | – | active, **bật luôn pg** | active, pg vẫn tắt | – |

## Cách sửa

Bỏ dòng `Requires=postgresql@18-main.service` trong unit chính `/etc/systemd/system/v7-ledger-api.service`, giữ
`After=postgresql@18-main.service tailscaled.service`. Không thêm `Wants=`. Drop-in không xóa được `Requires=` (systemd
không cho đặt lại danh sách phụ thuộc), nên phải sửa file chính.

Vì sao chọn cách này:

- **API tự hồi, không cần ai.** PostgreSQL tắt thì API vẫn chạy, mỗi yêu cầu trả 503 `DB_UNAVAILABLE` "Sổ tạm thời không truy cập
  được" (mỗi lệnh mở một psql riêng, không giữ kết nối). PostgreSQL lên thì yêu cầu kế đạt luôn; bộ nhớ đọc tự bật lại ở
  lượt đọc dấu kế tiếp.
- **Giữ cách của các unit sao lưu.** Unit sao lưu đã chỉ dùng `After=` "để timer không bật lại PostgreSQL đang dừng bảo
  trì" ([runbook](../v7-deploy-runbook.md)). `Wants=` sẽ làm một lượt deploy (`systemctl restart v7-ledger-api`) bật lại
  PostgreSQL mà người quản trị đang cố ý tắt (bảng trên, dòng cuối). `Requires=` cũ cũng vậy.
- **Lúc khởi động máy không đổi.** `postgresql@18-main` đã được `multi-user.target` kéo lên; `After=` giữ thứ tự.
- **Không dùng `Upholds=`** (drop-in của PostgreSQL): PostgreSQL chạy là API bị bật lại, kể cả sau
  `systemctl stop v7-ledger-api` cố ý ([dừng mọi máy ghi tiền](../van-hanh.md#dừng-mọi-máy-ghi-tiền), cửa sổ dừng ghi của
  runbook).
- **Không dùng `Restart=always`:** không chữa được, như trên.

Mẫu unit trong [runbook](../v7-deploy-runbook.md#5-service-api-và-danh-tính) đổi theo trong cùng PR.

### Thử mức ứng dụng (PC, Docker)

PostgreSQL 18 trên Ubuntu 26.04 trong container dùng một lần (`--network none`), API mã nhánh này chạy trên PC qua
`--container`. Cùng một tiến trình API (một PID) suốt lượt thử:

| Bước | `/healthz` | API |
| --- | --- | --- |
| PostgreSQL chạy | 200 | sống |
| `pg_ctlcluster 18 main stop` | 503 | sống |
| tắt thêm 3 giây | 503 | sống |
| `pg_ctlcluster 18 main start` | 200 ngay lượt hỏi đầu | sống, cùng PID |
| `pg_ctlcluster 18 main restart` | 200 | sống |

Đường `--direct-socket-dir` trên `hao` chỉ khác lệnh gọi psql (không qua `docker exec`); lỗi psql đi cùng một đường thành 503.

## Rà các unit chạy lâu khác (đọc trên `hao` 9/12)

| Unit | Phụ thuộc PostgreSQL | Kết luận |
| --- | --- | --- |
| `v7-ledger-api` | `Requires=` + `After=` | sửa như trên |
| `v7-zalo-bot` | không; `After=v7-ledger-api`, `Restart=always` | không đổi; API tắt thì câu hỏi lỗi, API lên thì chạy tiếp |
| `webdebit-sheet-watch` | không; `Restart=always` | không đổi |
| `v7-hermes-so@` (socket) | không; mỗi kết nối một tiến trình | không đổi |
| Sao lưu, đối soát, giữ tháng (oneshot theo timer) | chỉ `After=` | không đổi, đúng cách đã chọn |
| `webdebit-view`, `webdebit-ledger-view` (sổ cũ) | `Requires=` | tắt và không bật lúc khởi động; để nguyên |
| Bản thử (staging, đang làm) | sẽ chỉ `After=` | theo cùng cách |

Trong các unit đã nạp, chỉ `v7-ledger-api` có `Requires=` tới PostgreSQL (`systemctl show postgresql@18-main -p RequiredBy`).

## Bản vá đêm và needrestart: ĐỀ XUẤT

Cấu hình hiện tại: `unattended-upgrades` cài từ `${distro_codename}`, `-security` và ESM, mỗi đêm 03:05–03:20 giờ VN;
needrestart (chế độ tự động khi chạy không người) khởi động lại dịch vụ dùng thư viện vừa vá, không có luật riêng cho
PostgreSQL. Bản 18.7 lần này nằm trong kho `-security`.

1. **Giữ nguyên (đề xuất, không đổi chính sách).** Sửa xong thì PostgreSQL nâng cấp lúc 3 giờ sáng chỉ làm sổ trả 503 vài
   giây. Bản vá bảo mật PostgreSQL vẫn tự vào trong một ngày.
2. **Cần người dùng chọn nếu muốn:** loại gói máy chủ PostgreSQL khỏi bản vá tự động (`Package-Blacklist`) và nâng tay
   theo lịch, sao lưu trước. Được: chọn giờ, có bản sao ngay trước khi đổi bản PostgreSQL. Mất: bản vá bảo mật PostgreSQL
   chờ tới khi có người làm; thêm một việc tay định kỳ. Không khuyên làm.
3. Không chặn needrestart khởi động lại PostgreSQL (`override_rc`): chặn thì PostgreSQL chạy tiếp với thư viện cũ đã vá lỗ.
4. Việc theo giờ nặng tránh 03:05–03:30: sao lưu đêm (02:40, 02:50, 03:00) xong trước 03:05; lượt làm mới DB bản thử đặt
   03:45.

## Đã làm trên `hao`

```bash
B=/srv/v7/backup-20261209-api-sau-pg; sudo install -d -m 700 "$B"
sudo cp -a /etc/systemd/system/v7-ledger-api.service "$B/"
systemctl show v7-ledger-api -p Requires -p Wants -p After | sudo tee "$B/show-truoc.txt" >/dev/null
sudo sed -i 's|^Requires=postgresql@18-main.service$|# Không Requires=: PostgreSQL tắt-bật (bản vá đêm) không được kéo API theo (docs/deploys/2026-12-09-api-dung-khi-nang-cap-postgresql.md)|' \
  /etc/systemd/system/v7-ledger-api.service
sudo systemd-analyze verify /etc/systemd/system/v7-ledger-api.service
sudo systemctl daemon-reload          # không khởi động lại API
systemctl show v7-ledger-api -p Requires -p After; systemctl show postgresql@18-main -p RequiredBy
```

Trước khi sửa, script dừng nếu không thấy đúng một dòng `Requires=` như trên. Thư mục bằng chứng
`/srv/v7/backup-20261209-api-sau-pg/` (700 root): unit cũ, `systemctl show` trước khi đổi, `sha256sum` của các drop-in.

| Kiểm | Kết quả |
| --- | --- |
| `systemctl show v7-ledger-api -p Requires` | trước: có `postgresql@18-main.service`; sau: `srv.mount sysinit.target system.slice -.mount` |
| `-p After` | vẫn có `postgresql@18-main.service` và `tailscaled.service` |
| `systemctl show postgresql@18-main -p RequiredBy` | trống (trước: `v7-ledger-api.service`) |
| `systemd-analyze verify` | unit API không báo gì (chỉ hai dòng cũ của unit `xfs_scrub` thuộc gói) |
| API | `active`, `ActiveEnterTimestamp` vẫn 20:55:13 UTC, cùng PID, `NRestarts=0`; `/healthz` 200 |
| 22 drop-in trong `v7-ledger-api.service.d/` | `sha256sum -c` khớp, không file nào đổi |

Rollback: `sudo cp -a /srv/v7/backup-20261209-api-sau-pg/v7-ledger-api.service /etc/systemd/system/ && sudo systemctl
daemon-reload`.

## Lần PostgreSQL tắt-bật đầu tiên sau khi sửa (04:58 cùng ngày)

ĐÃ KIỂM CHỨNG trên `hao`, đọc journal lúc 05:2x giờ VN. 04:58:04 giờ VN cụm `postgresql@18-main` dừng rồi bật lại, lên lúc
04:58:08. Đây là lượt nâng `max_connections` 20 → 30 có chủ đích của một phiên khác (`sudo bash -s` ngay trước đó, rồi đọc
lại `max_connections`, `archive_mode`); `unattended-upgrades` không chạy lúc đó. API thật không có dòng `Stopping` nào
quanh 04:58: nó chạy liền từ 04:55:14 tới lượt deploy 05:05:37. Không có dòng 503 `DB_UNAVAILABLE` từ 04:57:30 tới 05:00,
nhưng cũng không có lượt gọi nào trong cửa sổ đó, nên chưa thấy cảnh API trả 503 rồi tự hồi trên máy thật. Trước khi sửa,
cùng lần dừng này sẽ kéo API dừng theo.

## CÒN MỞ

- Đường bản vá đêm (gói `postgresql-18` dừng rồi bật bằng hai lệnh riêng) chưa gặp lại sau khi sửa. Cơ chế systemd giống lần
  04:58 nên dự kiến API cũng đứng yên; lần bản vá kế có đổi gói PostgreSQL thì xem `journalctl -u v7-ledger-api -u
  postgresql@18-main` quanh 03:05–03:30.
- Pool đọc psycopg bật trên `hao` lúc 05:10 giờ VN (drop-in `doc-pool.conf`), sau lần tắt-bật 04:58, nên chưa thấy pool tự
  nối lại sau khi PostgreSQL khởi động lại trên máy thật. Không nối lại được thì đọc qua pool hỏng dù API còn sống.
