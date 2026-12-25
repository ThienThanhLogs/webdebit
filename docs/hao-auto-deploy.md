# Tự động đưa bản sửa lên hao

| Trạng thái | Phạm vi |
| --- | --- |
| ĐÃ CHỐT | Người dùng chọn cách 2 (GitHub Action đẩy qua Tailscale), 23/10/2026 |
| ĐÃ TRIỂN KHAI | `hao`, 23/10/2026: user deploy, script root-owned, sudoers, khóa SSH một lệnh, unit trỏ symlink release, Tailscale tag `tag:ci`, Environment `hao` có người duyệt. **28/10/2026:** người dùng bỏ *Required reviewers* (dự án chỉ một người làm), Environment chỉ còn luật nhánh `main`; kiểm bằng GitHub API cùng ngày |
| ĐÃ KIỂM CHỨNG | Lượt `Deploy hao` xanh trên GitHub cho commit `3608c9d` (từ đầu tới cuối: Tailscale, SSH, đẩy gói, restart, kiểm sống). Script thử trong Docker với `systemctl`/`curl` giả: deploy, tự quay lại khi kiểm sống lỗi, bỏ qua cùng SHA, từ chối SHA sai |
| ĐÃ TRIỂN KHAI (8/12/2026) | Script có bước đọc thử `/healthz/sau-deploy` ([`BAN-MOI-01`](../specs/v7-ban-moi.md)) cài lại trên `hao`, [nhật ký](deploys/2026-12-08-ban-moi.md); cùng ngày cài bản giữ mốc số sổ và in mã bất biến, [nhật ký](deploys/2026-12-08-kiem-bat-bien-sau-deploy.md) |
| ĐÃ TRIỂN KHAI (9/12/2026) | [Bản thử](#bản-thử-staging) chạy trên `hao` (script, unit, timer 04:30, DB bản sao, Serve 8446), [nhật ký](deploys/2026-12-09-ban-thu-staging.md). Lượt `Deploy hao` đầu tiên đi qua bản thử: `71f0bda0` (#932). Cổng `STAGING_CONF` **bật** trên `hao` 13:44 ngày 9/12/2026 ([`MIGRATION-BAN-THU-01`](decisions/migration-ban-thu-01.md), [nhật ký](deploys/2026-12-09-bat-cong-ban-thu.md)): SHA bản thử chưa chạy bị từ chối mã 6, đã thử |
| CÒN MỞ | Tự quay lại khi kiểm sống lỗi chưa thử trên `hao` thật; bước đọc thử chỉ soát một sổ mẫu và tổng Tổng quan (soát cả sổ là việc của [máy canh](../specs/v7-luoi-an-toan.md)); giao diện sau deploy cần người dùng thử tay; mọi action đã ghim SHA (31/10/2026, Dependabot nâng); setting repo *require SHA pinning*, Dependabot alerts và CodeQL default setup bật 23/11/2026 (người dùng cho phép, audit vận hành O10) |

Luồng: merge vào `main` → `Tests` xanh trên đúng SHA → job `Deploy hao` tự chạy (Environment `hao`, không người duyệt từ 28/10/2026)
→ runner GitHub vào Tailscale → SSH bằng khóa chỉ chạy được một lệnh → `scripts/deploy/hao-release.sh`
trên `hao` nhận gói mã, đổi symlink release, restart service, kiểm sống, lỗi thì tự quay lại bản trước. Từ 9/12/2026 gói lên
[bản thử](#bản-thử-staging) trước, bản thử đạt mới lên máy thật.

Từ 25/11/2026 ([`MERGE-QUEUE-01`](decisions/merge-queue-01.md)) PR vào `main` qua merge queue, nên `Tests` đã xanh trên
chính SHA đó ở sự kiện `merge_group`: `Deploy hao` chạy ngay khi push vào `main` (job `queue-checked` xác nhận lượt đó,
hỏi lại mỗi 10 giây, tối đa 3 phút). Không thấy lượt xanh thì job **đỏ**, chưa deploy: kiểm `Tests` rồi chạy tay với SHA đó. SHA
cũ hơn bản đang chạy thì bỏ qua, không deploy lùi. Lượt `Tests` chạy lại trên `main` và đường dự phòng `workflow_run` đã bỏ
25/12/2026 ([lý do](decisions/merge-queue-01.md#bỏ-lượt-chạy-lại-trên-main-25122026)).

Gói mã theo danh sách cho phép [`scripts/deploy/release-paths.txt`](../scripts/deploy/release-paths.txt) (từ 23/11/2026,
audit vận hành O9): `web`, `preview` trừ test trình duyệt, các máy trong `tools` và module chúng nạp, `tools/zalo_bot`, cùng
`docs/business-rules.md`, `docs/decisions.md`, `docs/decisions/`, `specs/*.md` cho công cụ tra tài liệu của bot Zalo (chỉ đọc).
Không còn migration, file `.sql` (kể cả `schema-draft.sql`), harness và test PostgreSQL không ai nạp lúc chạy, công cụ PC.
CÒN MỞ: máy giá và máy đối soát còn nạp harness qua `v7_load_real_copy`, nên vài file `test_pg_v7_backend*` vẫn phải đi theo.
Release tay dùng cùng danh sách: `git archive <sha> $(grep -v -e '^#' -e '^$' scripts/deploy/release-paths.txt)`.
Lượt chỉ đổi tài liệu không tự deploy: tài liệu trên `hao` theo lần deploy mã kế tiếp.
Chạy lại một SHA bất kỳ trên `main`: Actions → Deploy hao → Run workflow, nhập SHA đầy đủ.
Mỗi lượt ghi bảng *Tóm tắt triển khai* (kết quả, SHA trước/sau, commit trong đợt); đây là nhật ký triển khai app, không cần PR tài liệu riêng.

## Phạm vi và những gì bị chặn

- Chỉ đổi release của app (`cong-no-web-handoff/{web,preview,tools}`), như mục "Giao diện sửa/xóa tại ô" trong
  [runbook](v7-deploy-runbook.md#giao-diện-sửaxóa-tại-ô--chỉ-đổi-release-app-đã-chạy-trên-hao-22102026).
- Diff so với bản đang chạy có `specs/v7-backend/`, `tools/migrations/`, file `.sql` hoặc loader `v7_load*`
  → job **dừng**, phải triển khai tay theo runbook (backup, bản sao, gate). Job không chạy DDL, không nạp dữ liệu; Claude tự làm đợt tay cho SQL/migration theo [`DEPLOY-CLAUDE-01`](decisions/deploy-claude-01.md).
  Sau khi nâng DB tay, đặt `.release-sha` của release đang chạy bằng SHA `main` vừa triển khai để lượt sau có mốc diff đúng.
  Commit vào `main` trong lúc chờ đợt tay thì lượt của nó đã đỏ và không tự chạy lại: xong đợt tay, `main` có commit mới hơn thì
  `gh workflow run deploy-hao.yml -f sha=<SHA mới nhất của main>`.
- Không backup DB mỗi lượt vì không đụng DB.
- Đạt: service active và `GET /healthz` loopback trả **200** trong 30 giây; không thì quay lại release cũ, job đỏ.
  `/healthz` (từ 31/10/2026, audit DevOps #6) chỉ nhận curl trên chính máy (Host loopback, không header `Tailscale-*`/`X-Forwarded-For`),
  chạy `SELECT 1` qua đúng đường psql của app, trả `{"ok", "db", "sheet_snapshot_age_seconds"}`; DB hỏng thì 503.
  Trước đó script nhận cả 403 nên deploy làm hỏng đường psql vẫn xanh.
- Kiểm sống đạt rồi còn phải qua [bước đọc thử sổ](#kiểm-sau-deploy-đọc-thử-và-bất-biến-sổ) dưới đây.
  Script trên `hao` là bản cài tay (bước 1): khi chưa cài lại từ `main`, lượt deploy vẫn chạy theo bản script đang cài.

## Kiểm sau deploy: đọc thử và bất biến sổ

Từ 8/12/2026 ([`BAN-MOI-01`](../specs/v7-ban-moi.md) mục 2 và 3). Kiểm sống chỉ chứng minh tiến trình sống và psql chạy. Script gọi
`GET /healthz/sau-deploy` (cùng luật chỉ-loopback với `/healthz`, chỉ đọc): mọi file giao diện đọc được; danh sách khách, Tổng quan,
bảng hạn trả, một sổ mẫu còn nợ và số Việc cần làm qua đúng đường của trang; rồi đối chiếu bất biến trên chính các trả lời đó. Tối
đa ba lần, cách 5 giây, hạn 60 giây một lần (đo trên `hao` 8/12/2026 lúc chưa có bộ nhớ đọc: khoảng 2 giây). Không đạt thì quay lại
bản cũ, job đỏ; bản cũ lúc quay lại chỉ phải kiểm sống.

Log Actions của repo public chỉ có `ĐẠT`, hoặc `KHÔNG ĐẠT` kèm mã HTTP và mã dưới đây. Chi tiết ở
`journalctl -u <unit> | grep BAN-MOI-01` trên `hao`.

| Mã | Nghĩa |
| --- | --- |
| `BAN_GIAO_DIEN`, `FILE_GIAO_DIEN` | Không tính được mã bản; thiếu file giao diện trong gói |
| `DOC_KHACH`, `DOC_TONG_QUAN`, `DOC_HAN_TRA`, `DOC_SO`, `DOC_VIEC` | Đường đọc đó lỗi hoặc không trả 200 |
| `KHACH_RONG`, `KHACH_TUT` | Không còn sổ đang dùng; số sổ đang dùng ít hơn lượt đạt trước quá một phần mười (và quá 5 sổ) |
| `TONG_NO_LECH` | Thẻ Tổng nợ, bảng hạn trả và cộng các sổ còn nợ không ra cùng một số, cùng số sổ |
| `SO_SAI` | Hỏi một sổ mà nhận sổ khác, hoặc sổ chưa có số dư đầu |
| `SO_LECH_TONG_QUAN`, `SO_LECH_THANG`, `PHIEU_CHIA_LECH` | Sổ mẫu lệch số Tổng quan dùng cho nó; cộng các tháng khác nợ còn lại; phiếu thu chia không đủ (cùng phép tự kiểm của [bản xuất cả sổ](../specs/v7-xuat-ca-so.md)) |

Mốc số sổ nằm ở `<RELEASES_DIR>/.so-dang-dung` (script ghi sau mỗi lượt đạt; đổi chỗ bằng `COUNT_FILE` trong conf).

**Mã đỏ vì dữ liệu chứ không vì bản mới** (bản cũ cũng sẽ đỏ y vậy, mọi lượt deploy sau đều quay lại): xử lý dữ liệu trước. Số sổ
giảm là đúng thì xóa file mốc rồi chạy lại lượt deploy. Cần đưa một bản sửa lên ngay trong lúc dữ liệu còn lệch: đặt tạm
`CHECK_URL=<gốc>/healthz` trong `/etc/webdebit-deploy.conf` (chỉ còn kiểm sống), deploy xong thì bỏ dòng đó.

## Bản thử (staging)

Từ 9/12/2026. Mỗi lượt `Deploy hao` đưa cùng gói lên **bản thử** trước: API thứ hai trên `hao`, chạy trên
`webdebit_v7_staging`, bản sao DB thật làm mới mỗi đêm. Bản thử qua kiểm sống và [kiểm sau
deploy](#kiểm-sau-deploy-đọc-thử-và-bất-biến-sổ) (cùng mã) thì bước "Lên máy thật" mới chạy như trước. Bản thử hỏng thì bản thử
tự quay lại, job đỏ ở bước "Lên bản thử (staging)", máy thật không đổi. Gom các lượt lên máy thật thành đợt
([`DEPLOY-DOT-01`](decisions/deploy-dot-01.md)) đã bị bác 9/12/2026: merge xong vẫn tự lên máy thật ngay sau bản thử.

Cổng thứ hai, trên chính `hao`: **bật từ 9/12/2026** ([`MIGRATION-BAN-THU-01`](decisions/migration-ban-thu-01.md),
[migration với bản thử](#migration-với-bản-thử), [nhật ký](deploys/2026-12-09-bat-cong-ban-thu.md)), bằng dòng
`STAGING_CONF=/etc/webdebit-deploy-staging.conf` trong `/etc/webdebit-deploy.conf`. Script máy thật từ chối (mã 6, không mở
gói, không restart) mọi SHA mà bản thử chưa chạy, kể cả release tay; lối thoát duy nhất là
[sửa gấp](#sửa-gấp-khi-bản-thử-hỏng). Gỡ dòng đó thì chỉ còn thứ tự bước trong workflow giữ bản thử trước; release tay lại lên
thẳng máy thật.

| Phần | Repo → `hao` |
| --- | --- |
| Script deploy (chung hai máy) | `scripts/deploy/hao-release.sh` → `/usr/local/sbin/webdebit-release.sh`; thêm lệnh `staging current`, `staging deploy <sha>`, cùng khóa SSH |
| Conf bản thử | `scripts/deploy/staging/webdebit-deploy-staging.conf` → `/etc/webdebit-deploy-staging.conf`: `RELEASES_DIR=/srv/v7/staging-releases` (khóa lượt, mốc số sổ riêng), unit, cổng 8781, giữ 3 bản |
| API bản thử | `scripts/deploy/staging/v7-ledger-api-staging.service` → `/etc/systemd/system/`, user `v7app`, cổng 8781, Tailscale Serve `https://<hao>:8446`. Drop-in chỉ có trên `hao`: `serve-host.conf` (`STAGING_SERVE_HOST`), `admin-logins.conf` là liên kết tới drop-in cùng tên của `v7-ledger-api`. **Chỉ quản lý được vào** (xem dưới bảng) |
| Làm mới DB | `scripts/deploy/staging/webdebit-staging-refresh.sh` → `/usr/local/sbin/webdebit-staging-refresh`; `v7-staging-refresh.service`/`.timer` mỗi ngày 04:30, sau sao lưu đêm, bản vá đêm (03:05–03:20, có thể tắt-bật PostgreSQL) và sao lưu vaultwarden (khoảng 03:30–03:40), trước sao lưu theo giờ (06:00) |
| sudoers | `webdebit-deploy` thêm đúng `systemctl restart v7-ledger-api-staging.service` |

Trang của bản thử có băng "Dữ liệu thật · bản sao cô lập, chưa phải prod" (`--real-copy`). Ghi trên bản thử chỉ vào DB bản sao,
đêm sau bị đè. Gõ thử phụ phí, đơn giá, phiếu thu ở đây bằng máy: [`scripts/thu-ghi-staging.js`](development.md#gõ-thử-trên-bản-thử-staging).

**Chỉ quản lý được vào bản thử** (phiên điều phối chốt 9/12/2026). Người nhập lỡ mở nhầm bản thử rồi gõ phiếu hay giá thì đêm sau
mất sạch, mà băng trên trang chưa đủ chắc để chặn. Unit bản thử không có `WEBDEBIT_ALLOWED_LOGINS`. Danh sách được vào cố định
là `--allowed-login ${WEBDEBIT_ADMIN_LOGINS}`, tức danh sách quản lý của máy thật. Biến này trống thì API bản thử không khởi
động. Lúc làm mới, file trang Người dùng chép sang chỉ giữ người vai trò quản lý và bỏ lịch sử. Người nhập mở bản thử thì bị
từ chối (403 `LOGIN_NOT_ALLOWED`) như một login lạ.

### Bản thử không chạm ra ngoài

Kê từ code của `web/` (9/12/2026), mỗi đường ra ngoài có một chốt trong unit:

| Đường | Máy thật bật bằng | Bản thử |
| --- | --- | --- |
| Máy 15 phút ghi sổ | `WEBDEBIT_AUTO_SHEET` | để trống |
| Telegram | `WEBDEBIT_TELEGRAM=1` + `/etc/webdebit/telegram.env` | `WEBDEBIT_TELEGRAM=0`, file bị che |
| Hỏi đáp (Hermes web) | socket `/run/v7-zalo-web/web.sock`, nhóm `v7zaloweb` | `WEBDEBIT_HOI_SOCKET` trỏ chỗ không có, không nhóm, thư mục socket bị che |
| Nút Làm mới (máy đọc Sheet) | `WEBDEBIT_SHEET_REFRESH_PATH` | không đặt: nút không ghi tín hiệu |
| Đọc Sheet tại ô | `WEBDEBIT_GOOGLE_CREDENTIALS`, `WEBDEBIT_SHEET_ID` | không đặt, khóa bị che |
| Giải thích AI, tóm tắt Nhật ký | `WEBDEBIT_ANTHROPIC_KEY_FILE` | không đặt, khóa bị che |
| GitHub (Nhật ký, Theo dõi việc) | `WEBDEBIT_GITHUB_TOKEN_FILE` | không đặt, token bị che; lượt hỏi 5 phút báo "Chưa hỏi được GitHub" |
| Chat Zalo, bot đọc sổ | `WEBDEBIT_ZALO_EXPORT_DIR`, `WEBDEBIT_READ_ONLY_PEER_UIDS` | không đặt |
| Cổng 8445 (tên miền riêng) | `V7_TAILNET_*` | không đặt |
| Mạng nói chung | | `IPAddressDeny=any`, chỉ loopback: không ra Internet dù có đặt biến nào |
| Ghi file | `ReadWritePaths` từng thư mục | `ProtectSystem=strict`, chỉ ghi `/var/lib/webdebit-staging` (danh sách login chép sang, Lần vào gần nhất, hộp việc, Theo dõi việc). Bản chụp Sheet, booking, trạng thái máy của máy thật chỉ đọc |

Không có timer nào của máy thật chạy cho bản thử; trong tiến trình vẫn có lượt nền đọc DB bản thử (hộp việc theo đợt bản chụp
Sheet, tính sẵn Tổng quan, tính sẵn sổ), đi chung một kết nối như trên. Unit không `Requires=` PostgreSQL, như máy thật
([sự cố 9/12](deploys/2026-12-09-api-dung-khi-nang-cap-postgresql.md)). Bản thử nhường máy thật: `Nice=10`, `CPUWeight=20`, `IOWeight=10`,
`MemoryMax=512M`, `OOMScoreAdjust=500` (máy thật: `IOWeight=10000`, `OOMScoreAdjust=-500`).

### DB bản thử

`webdebit-staging-refresh` (root) lấy bản sao lưu mới nhất có `MANIFEST.json` trong `/srv/v7-backup-hourly` và
`/srv/v7-backup-daily`, tạo `webdebit_v7_staging_moi`, phục hồi bằng `v7_backup.py restore` của
bản ghim sao lưu (`/opt/webdebit-backup`). Chỉ khi bản phục hồi khớp MANIFEST mới xóa DB bản thử cũ và đổi tên DB mới; hỏng thì DB
cũ giữ nguyên, unit `failed`. Rồi chép danh sách login (chỉ quản lý), khởi động lại API bản thử. Script chỉ nhận tên DB có chữ `staging`. Journal
chỉ có tên bản sao lưu, số bảng và số sổ. Mỗi đêm vì thế cũng là một lượt phục hồi thử ngay trên `hao`. Máy canh báo khi
timer tắt, lượt lỗi hay quá 26 giờ chưa làm mới được (nhóm bản thử, [`CANH-BAO-01`](decisions/canh-bao-01.md#bổ-sung-9122026-làm-mới-bản-thử)).

Từ 9/12/2026 ([`MIGRATION-BAN-THU-01`](decisions/migration-ban-thu-01.md)), script làm thêm ba việc. Mỗi việc hỏng thì DB bản thử
cũ giữ nguyên và unit `failed`:

- **Quyền cấp DB chép từ `webdebit_v7`.** CONNECT, TEMPORARY, CREATE đọc từ datacl của DB thật lúc chạy, không ghi cứng.
  `pg_restore` không mang quyền cấp DB; trước đây DB bản thử thiếu TEMPORARY, nên migration tạo bảng tạm bị từ chối trên bản thử
  mà chạy được trên máy thật. Ai vào được bản thử vẫn do pg_hba quyết (chỉ `v7_app`). Không đọc được quyền của DB thật thì
  dừng trước khi tạo gì: mã 7.
- **So bảng ghi migration** với DB bản thử cũ ([migration với bản thử](#migration-với-bản-thử)): mã 6.
- **`ANALYZE`** trước khi đổi tên. `pg_restore` không tạo thống kê, mà bản phục hồi chưa có thống kê thì chậm: tổng 255 sổ
  mất 55–60 giây, so với 17 giây trên DB thật (đo 9/12/2026).

- **Kết nối.** `max_connections = 30` từ sáng 9/12/2026 (trước là 20; PostgreSQL khởi động lại lúc 04:58 cho việc này), 3 chỗ
  giữ cho superuser, còn 27 cho role thường: API máy thật tới 12 (`WEBDEBIT_DB_CONNECTIONS`, mặc định, gồm cả pool đọc), timer
  khoảng 3, loader 1. Bản thử vẫn giữ mức hẹp như lúc còn 20 chỗ: unit đặt `WEBDEBIT_DB_CONNECTIONS=1` (mọi psql của tiến trình
  nối đuôi nhau, không pool) và DB bản thử `CONNECTION LIMIT 2` (chỗ thứ hai cho người kiểm bằng psql). Biến
  `WEBDEBIT_DB_CONNECTIONS` có từ PR thư viện psycopg; không có nó, API bản thử mở tới 12 psql song song (lúc khởi động: hộp việc
  2, tính sẵn Tổng quan, tính sẵn sổ, kiểm sau deploy mở một sổ với 8 phần chiếu) và vấp `CONNECTION LIMIT`. Một kết nối làm bản
  thử chậm (lượt hộp việc đầu chừng gấp đôi), không làm máy thật thiếu chỗ. Nới cho bản thử (2–3 kết nối) giờ chỉ là đổi hai
  số này, chưa ai cần. Khởi động lại PostgreSQL làm sổ trả 503 vài giây, API tự hồi
  ([sự cố 9/12](deploys/2026-12-09-api-dung-khi-nang-cap-postgresql.md)).
- **Bản sao lệch bảng băm catalog.** View `sokhach.v_vat_row_legacy` phục hồi ra in khác bản gốc (phát hiện của diễn tập phục
  hồi 8/12/2026), nên `v7_post_deploy_check.sql` chạy trên DB bản thử đỏ phần catalog. Không ảnh hưởng API hay kiểm sau deploy.
  Migration `2026-12-09-v7-view-so-sanh-hang.sql` sửa view này; dự kiến hết lệch từ lượt làm mới đầu tiên sau khi máy thật áp
  nó (chưa kiểm). Còn lệch thì `v7_migrate.py --ban-thu` trả mã 3 vì checker đỏ dù migration đúng: đọc dòng lỗi, lệch đúng
  view này thì đi tiếp bước release bản thử.
- **WAL.** Mỗi lượt làm mới ghi cỡ một DB (khoảng 50 MB) vào WAL của cả cụm: khi bật lưu WAL thì kho WAL thêm chừng ấy mỗi đêm.

### Migration với bản thử

Diff có SQL/migration thì `Deploy hao` vẫn dừng ở kiểm diff. Đợt tay theo [`MIGRATION-BAN-THU-01`](decisions/migration-ban-thu-01.md)
(người dùng chốt 9/12/2026), cùng một phiên, đúng thứ tự ([các lệnh](v7-deploy-runbook.md#áp-một-migration-v7)):

1. Áp lên DB bản thử: `v7_migrate.py apply <file> --db webdebit_v7_staging --ban-thu …`. Ghi bảng của DB bản thử và chạy
   checker; không sao lưu, không đối soát tổng khách.
2. Release bản thử: `git archive <sha> <các đường của release-paths.txt> | ssh hao "sudo -n runuser -u webdebit-deploy --
   /usr/local/sbin/webdebit-release.sh staging deploy <sha>"`, qua kiểm sống và kiểm sau deploy.
3. Áp lên `webdebit_v7` như runbook: sao lưu, đối soát tổng khách, checker.
4. Release máy thật: cùng gói, `… webdebit-release.sh deploy <sha>`.

Bước 1 hay 2 hỏng thì dừng, máy thật chưa đổi gì. Khi đã bật cổng `STAGING_CONF`, bỏ bước 2 thì release máy thật bị từ chối
mã 6.

Bước 3 không để qua đêm. Lượt làm mới 04:30 phục hồi từ bản sao lưu của máy thật. Trước khi thay DB, nó so bảng ghi migration
(tên và SHA-256) của DB bản thử cũ với bản vừa phục hồi. Bản thử có file mà máy thật chưa có thì giữ DB bản thử cũ, thoát mã
6, unit `failed`; journal ghi tên file. Gỡ: áp lên máy thật, hoặc lùi trên bản thử bằng `v7_migrate.py rollback --db
webdebit_v7_staging`, rồi `systemctl start v7-staging-refresh`.

### Sửa gấp khi bản thử hỏng

Bản thử đỏ vì dữ liệu hay vì chính nó (làm mới hỏng, DB bản thử thiếu migration, unit dừng) mà phải đưa bản sửa lên máy thật
ngay: Actions → `Deploy hao` → Run workflow, ô `sha` là commit cần đưa lên, tích `bo_qua_ban_thu`. Hoặc
`gh workflow run deploy-hao.yml -f sha=<sha40> -f bo_qua_ban_thu=true`. Lượt đó bỏ bước bản thử và gửi
`deploy <sha> bo-qua-ban-thu`. Script máy thật bỏ qua cổng `STAGING_CONF`, ghi `BỎ QUA bản thử (sửa gấp)` vào log, còn kiểm sống,
kiểm sau deploy và tự quay lại vẫn chạy như mọi lượt. Chỉ lượt chạy tay có ô này; merge thường luôn qua bản thử. Không cần
sửa conf hay quyền root. Release tay từ PC cũng thêm `bo-qua-ban-thu` sau SHA. Bản thử vẫn hỏng thì mọi lượt tự động tiếp
theo vẫn dừng ở bước bản thử: sửa bản thử (xem journal ở dưới, chạy lại `systemctl start v7-staging-refresh`) trước lượt merge kế.

### Xem và gỡ

- Mở bản thử: `https://<hao>:8446` từ máy trong tailnet. Kiểm sống trên `hao`: `curl http://127.0.0.1:8781/healthz`.
- `journalctl -u v7-staging-refresh -n 20`; `journalctl -u v7-ledger-api-staging | grep BAN-MOI-01`;
  `cat /srv/v7/staging-releases/current/.release-sha`.
- Gỡ: trước hết bỏ hai bước bản thử khỏi workflow (không thì mọi lượt deploy đỏ ở bước bản thử) và dòng `STAGING_CONF` nếu đã bật; rồi
  `systemctl disable --now v7-ledger-api-staging v7-staging-refresh.timer`, `tailscale serve --https=8446 off`, xóa dòng sudoers,
  `DROP DATABASE webdebit_v7_staging`.

## Cài đặt một lần (người dùng/admin, ngoài repo)

1. **Hao:** tạo OS user `webdebit-deploy`; thư mục release riêng thuộc user này (khác thư mục release cũ để
   script dọn dẹp không đụng bản cũ). Chép `scripts/deploy/hao-release.sh` từ commit đã review, **kiểm SHA-256**,
   rồi cài vào đường dẫn root-owned. `/etc/webdebit-deploy.conf` (root-owned): `RELEASES_DIR`, `CURRENT_LINK`,
   `UNIT`, `HEALTH_URL` (loopback, ví dụ `http://127.0.0.1:<port>/api/v7/customers`). Script chỉ lấy gốc của nó và kiểm
   `<gốc>/healthz`, đòi 200; đặt `HEALTHZ_URL` trong conf nếu cần URL khác.
2. **Unit hiện tại:** đổi một lần `WorkingDirectory`/`ExecStart` sang `CURRENT_LINK` (symlink); chép release đang chạy
   làm bản đầu, ghi `.release-sha` bằng SHA thật của nó; lưu bản unit cũ để rollback; `daemon-reload`, restart.
3. **sudoers:** cho `webdebit-deploy` đúng một lệnh không mật khẩu: `systemctl restart <unit>`; kiểm `visudo -c`.
4. **Khóa SSH:** cặp khóa riêng cho deploy; trong `authorized_keys` đặt
   `command="/đường/dẫn/script",restrict` trước khóa công khai. Khóa này không mở được shell.
   Private key chỉ đi vào secret GitHub, không dán vào chat/ticket, rồi `shred` trên `hao`.
5. **sshd:** nếu `sshd -T` có `allowusers` thì user deploy bị từ chối ("not listed in AllowUsers"). Thêm bằng file riêng,
   chỉ cho đăng nhập từ dải Tailscale: `AllowUsers webdebit-deploy@100.64.0.0/10` trong
   `/etc/ssh/sshd_config.d/`; chạy `sshd -t` trước khi `reload`, giữ một phiên SSH đang mở phòng lỡ cấu hình sai.
6. **Tailscale:** `tagOwners` cho `tag:ci`; OAuth client scope Auth Keys → Write, tag `tag:ci`. Nếu chính sách mặc định
   "mọi thiết bị vào mọi thiết bị" (`"src": ["*"]`) thì quy tắc hẹp cho `tag:ci` vô tác dụng: thu hẹp quy tắc cũ về
   `autogroup:member` và thêm grant `tag:ci` → `hao` chỉ `tcp:22` (dùng `hosts` map cho `hao`).
   Máy nào gắn tag sẽ mất quyền ra ngoài sau khi thu hẹp: kiểm trước.
7. **GitHub:** Settings → Environments → `hao`, giới hạn *Deployment branches* về `main` (không bật *Required reviewers*: người dùng bỏ 28/10/2026). Secrets: `HAO_SSH_USER`,
   `HAO_SSH_KEY_B64` (private key base64 một dòng: `sudo base64 -w0 /tmp/<khóa>`; dán nhiều dòng từ terminal làm hỏng
   định dạng, lỗi `libcrypto`), `HAO_TS_OAUTH_CLIENT_ID`, `HAO_TS_OAUTH_SECRET`. Variables: `HAO_SSH_HOST` (tên Tailscale),
   `HAO_SSH_KNOWN_HOSTS` (một dòng `<tên> ssh-ed25519 <khóa>` lấy từ `/etc/ssh/ssh_host_ed25519_key.pub` trên `hao`;
   tên phải trùng `HAO_SSH_HOST`). Không ghi giá trị vào repo.

## Lỗi đã gặp khi cài (23/10/2026)

| Triệu chứng | Nguyên nhân | Cách sửa |
| --- | --- | --- |
| `Load key ... error in libcrypto` | Private key dán nhiều dòng bị sai định dạng | Dùng `HAO_SSH_KEY_B64` |
| `Permission denied (publickey)` dù khóa đúng | `AllowUsers` của sshd chỉ liệt kê tài khoản khác | Bước 5; xem `journalctl -u ssh` |
| Test Postgres lỗi `the database system is starting up` | Container CI chưa sẵn sàng | Chạy lại job lỗi |
| `ssh-keyscan` Windows báo `unsupported KEX` | Bản OpenSSH Windows cũ | Lấy host key trực tiếp trên `hao` (bước 7) |
| `rm: cannot remove '…/<sha>/…/__pycache__/….pyc': Permission denied` sau dòng `đã chạy <sha>` (29/10/2026, `376a5bd`) | Lệnh Python chạy tay bằng root (`sudo python3 -`, kể cả `-I`) import mã từ `current` qua `sys.path` ghi `__pycache__` của root vào release; user deploy không xóa được khi dọn bản cũ. Không phải service: kiểm 29/10/2026 mọi unit dùng mã release chạy bằng `v7app`, không ghi được vào release (thư mục 755 của `webdebit-deploy`). Bản mới đã chạy và kiểm sống xong, chỉ bước dọn làm đỏ | Script trên `main` từ 29/10/2026 chỉ cảnh báo (đã cài lại trên `hao` 29/10/2026); chạy tay theo mục dưới; còn `.pyc` của root thì admin dọn như bước 3 |

### Chạy Python tay trên `hao` với mã release

Script tạm cần import module trong `current` (ví dụ kiểm hàng chờ giá, thử backfill) thì chạy `python3 -B`
(`ssh hao 'sudo -n python3 -B -I -' < script.py`). `-I` không chặn ghi bytecode, còn `sudo` bỏ biến
`PYTHONDONTWRITEBYTECODE` của phiên gọi, nên phải có cờ `-B`. Không cần root thì chạy `sudo -u v7app python3 -B`.
Quên `-B` thì lượt deploy chỉ cảnh báo, release cũ không bị dọn: tìm bằng `sudo find "$RELEASES_DIR" -user root`.

### Dọn `__pycache__` của release cũ (admin, root, một lần)

**ĐÃ CHẠY trên `hao` 29/10/2026** (Claude, theo [`DEPLOY-CLAUDE-01`](decisions/deploy-claude-01.md)). Script cài đúng SHA-256 `fed3944b…`. Bước 2 làm bằng drop-in `no-bytecode.conf` thay cho `systemctl edit`; API sống lại (403). Đã xóa 1 thư mục `__pycache__`. Bản script và unit cũ lưu trong `/srv/backups/deploy-script-20261029-153500`. Chưa có lượt deploy code app nào chạy qua script mới.

1. Cài lại `scripts/deploy/hao-release.sh` từ `main` như bước 1 (kiểm SHA-256, giữ đường dẫn root-owned).
2. Tắt ghi bytecode: `systemctl edit <unit>`, thêm `[Service]` / `Environment=PYTHONDONTWRITEBYTECODE=1`, rồi
   `systemctl restart <unit>` và kiểm `curl http://127.0.0.1:<port>/healthz` trả 200.
3. Xóa `__pycache__` còn trong các release (bản đang chạy cũng được, Python không cần nó):
   `find "$RELEASES_DIR" -mindepth 2 -type d -name __pycache__ -prune -exec rm -rf {} +` (lấy `RELEASES_DIR` từ
   `/etc/webdebit-deploy.conf`). Lượt deploy sau tự dọn bản cũ quá `KEEP`.

## Rủi ro còn lại

- GitHub giữ khóa SSH và OAuth Tailscale. Giảm bằng: khóa chỉ chạy một lệnh, ACL tag hẹp, `AllowUsers` giới hạn dải
  Tailscale, workflow chỉ chạy từ `main` sau `Tests` xanh. Không còn người duyệt (bỏ 28/10/2026): merge vào `main` là lên `hao`,
  trừ diff có migration/SQL/loader vẫn bị chặn và làm tay.
- Ai sửa được `main` thì sửa được thứ được deploy: giữ nhánh `main` bảo vệ (PR + CI xanh).

## Rollback

Job tự quay lại bản trước khi kiểm sống lỗi. Quay tay: trỏ `CURRENT_LINK` về release cũ trong `RELEASES_DIR`
(giữ 5 bản gần nhất), `systemctl restart <unit>`. Gỡ hẳn auto-deploy: tắt/xóa workflow, trả unit về bản đã lưu ở bước 2.
DB không cần restore.
