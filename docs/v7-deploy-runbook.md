# Runbook triển khai V7

**V7 ĐÃ CHẠY trên `hao` từ 22/10/2026** (API, sổ, các máy theo Sheet, sao lưu, máy canh). Mục 0–8 là quy trình dựng ban đầu, giữ
làm tham chiếu; các mục sau ghi từng đợt nâng, mỗi mục tự ghi trạng thái (ĐÃ CHẠY / CHƯA CHẠY) và nhật ký trong `deploys/`.
Cái gì đang chạy ở đâu, ai biết khi nó dừng, cách dừng mọi máy ghi: [van-hanh.md](van-hanh.md). Dựng lại `hao` từ bản sao lưu:
[rebuild-hao.md](rebuild-hao.md). File append-only: thêm mục mới ở dưới, sửa mục cũ chỉ khi nó sai.
Claude tự chạy nâng release/migration theo [`DEPLOY-CLAUDE-01`](decisions/deploy-claude-01.md) (29/10/2026) và nạp dữ liệu/mốc,
DB legacy, quyền ngoài runbook theo [`TU-LAM-01`](decisions/tu-lam-01.md) (22/11/2026): backup trước, nhật ký sau. Không bước nào
tự chạy từ task tài liệu. Migration V7 áp bằng `v7_migrate.py` có ghi bảng
([mục](#bảng-ghi-migration-và-lệnh-áp-v7_migratepy-migration-ghi)), không `psql -f` tay như các mục cũ.

| Trạng thái | Phạm vi |
| --- | --- |
| ĐÃ CHẠY | Quy trình 0–8 dựng V7 trên `hao` 22/10/2026; từ đó mọi đợt nâng theo các mục bên dưới. SQL nguồn `schema-draft.sql` giữ tên cũ |
| ĐÃ CHỐT | Người dùng + phiên điều phối, 21/10/2026: PostgreSQL 18 trực tiếp/systemd, chỉ unix socket `/var/run/postgresql`; DB V7 riêng; app/loader dùng OS user riêng, peer, không mật khẩu |
| ĐÃ KIỂM CHỨNG (bản sao Docker) | Tổng duyệt 21/10/2026 trên PostgreSQL 18.6 dùng một lần (`--network none`, xác thực trust, API chạy ở máy chạy kịch bản): `status=pass` đủ bước 1–7 kể cả rollback B/C và dọn sạch, với bản sạch thật 236 khách / 877 dòng mở đầu (báo cáo và hash ở thư mục log ngoài repo) và với bản giả; đo thời gian từng bước ghi trong báo cáo. KHÔNG phải kiểm máy chủ thật: peer, systemd, Tailscale chưa thử |
| CÒN MỞ | Peer/pg_hba thực tế; dung lượng thật; backup V7 hằng ngày đã cài 29/10/2026 ([timer](#backup-hằng-ngày--timer-v7-backup-daily)), bản sao ra PC đã cài 29/10/2026 ([mục](#bản-sao-ngoài-máy--timer-v7-backup-offsite)); backup mỗi giờ, gói cấu hình/globals và PC kéo thứ hai đã cài 31/10/2026 ([giờ](#backup-mỗi-giờ--timer-v7-backup-hourly), [cấu hình](#gói-cấu-hình-và-globals--timer-v7-backup-config)); quyền người chạy; nghiệm thu danh tính/service; triển khai chính sách mới còn gate |

Giới hạn: Sheet vẫn chính thức theo [SONG-SONG-01](decisions.md#song-song-01).
Opening theo [OPENING-SO-GOC](decisions.md#opening-so-goc); mốc chuyến là bản xuất mới nhất
ngày bắt đầu chạy song song, làm sạch bằng `v7_export_clean.py`, không lấy bản tổng duyệt cũ
([MOC-CHUYEN-MOI](decisions.md#moc-chuyen-moi)). Danh tính theo [V7-ID](decisions.md#v7-id).
[Gate chưa đóng](decisions.md#gate-chưa-đóng), gồm triển khai V7-CSM, không được tự đóng bằng test.
VND `bigint`; NULL/blank không thành 0.

## Quy ước và hợp đồng hoàn thành

Thay tất cả `<...>` trước khi chạy; không gõ nguyên placeholder vào shell.
`<db_v7>` khác `webdebit_ledger`, `<restore_db>` là DB mới chưa tồn tại; tên DB/role chỉ ASCII
`[A-Za-z_][A-Za-z0-9_]*`, tối đa 63 ký tự. `<loader_role>` khác `v7_app` và `postgres`.
`<release>` là gói mã từ đúng commit, ngoài repo, chỉ đọc với user app/loader.
`<backup_dir>`, `<evidence_dir>`, `<clean_dir>`, `<new_outside_repo_dir>` ngoài mọi checkout,
không công khai. Backup/evidence quyền 700, tệp 600; lệnh chuyển hướng chạy trong shell admin
đã `umask 077`. PostgreSQL admin ở các lệnh DB dưới đây là OS user `postgres`.
User app không có sudo/role loader. User loader chỉ dùng khi nạp, không chạy service.
Python chạy tay trên `hao` mà import mã release thì luôn có `-B`
([lý do](hao-auto-deploy.md#chạy-python-tay-trên-hao-với-mã-release)).

Đạt: backup phục hồi thử khớp exact counts; DB riêng có ACL đúng; nạp từ manifest/hash;
GET và đối soát đạt; legacy counts không đổi. Dừng ngay khi lệnh lỗi, thiếu evidence hoặc gate;
không chạy tiếp, không sửa SQL/API/nạp để né lỗi. Không ghi phiếu thử trên dữ liệu thật.
Thời gian các mục **chưa đo**, không phải cam kết; JSON tổng duyệt ghi `steps[].seconds`.

## 0. Gate, commit và gói mã

Mục đích: khóa đúng revision. Ai: người dùng + admin DB. Đạt: lệnh đi tiếp rõ của người dùng,
commit `<commit>` được review và CI xanh đúng SHA (không chỉ xanh nhánh). Dừng: thiếu bất kỳ gate.
Thời gian: chưa đo, lấy log điều phối; phần này không đo bằng Docker.

```bash
umask 077
```

```bash
install -d -m 700 <evidence_dir>
```

Trích gói từ commit, không từ working tree. Gói gồm schema/hàm, checker, toàn bộ tools/web
và preview cần cho API; kiểm lại không có dữ liệu/bí mật. Không dùng gói handoff/release cũ.

```bash
install -d -m 755 <release>
```

```bash
git archive <commit> specs/v7-backend/schema-draft.sql cong-no-web-handoff/tools cong-no-web-handoff/web cong-no-web-handoff/preview | tar -x -C <release>
```

Hash bytes từ `git show`, lưu đường dẫn tương đối + SHA-256 ngoài repo; gồm mã API, identity,
nạp trực tiếp, bộ đọc bản sạch và các module import. Không lấy hash working tree.

```bash
git ls-tree -r --name-only <commit> specs/v7-backend/schema-draft.sql cong-no-web-handoff/tools cong-no-web-handoff/web | while IFS= read -r file; do printf '%s  %s\n' "$(git show "<commit>:$file" | sha256sum | cut -d ' ' -f 1)" "$file"; done > <evidence_dir>/release.sha256
```

```bash
sha256sum -c <evidence_dir>/release.sha256
```

Lệnh kiểm hash chạy với thư mục hiện tại là `<release>`. Ghi commit/tree, CI URL và người chạy
trong hồ sơ ngoài Git. Không copy tên khách, số tiền hoặc cấu hình máy vào PR.

## 1. Preflight CHỈ ĐỌC

Mục đích: chứng minh máy/DB nền đúng trước ghi. Ai: admin DB (sudo hệ thống chỉ cho kiểm service/socket).
Đạt: 18.x; client cùng major; service active; unix socket đúng; không TCP kể cả cổng khác;
DB/roles V7 chưa có; trống ít nhất 3× `pg_database_size('webdebit_ledger')` tại nơi backup và data.
Dừng: khác kỳ vọng hoặc không đủ quyền đọc. Thời gian: chưa đo, xem `preflight.seconds`.

```bash
sudo systemctl is-active <postgres_unit>
```

```bash
sudo ss -lxnp
```

```bash
sudo ss -ltnp
```

Không được có PostgreSQL TCP listener; đặc biệt không có `:5432`. Không coi `grep` rỗng khi
lệnh `ss` lỗi là đạt. Phiên SQL khung dùng dưới đây, nhập câu SQL rồi `\q`:

```bash
psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d postgres
```

```bash
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -d postgres -c "SELECT current_setting('server_version'),current_setting('listen_addresses'),current_setting('unix_socket_directories'); SELECT datname FROM pg_database ORDER BY datname; SELECT rolname FROM pg_roles WHERE rolname ~ '^(sokhach_|v7_)' OR rolname='<loader_role>'; SELECT pg_database_size('webdebit_ledger');" > <evidence_dir>/preflight.txt
```

```bash
psql --version
```

```bash
pg_dump --version
```

```bash
pg_restore --version
```

```bash
df -B1 <backup_parent>
```

```bash
df -B1 <postgres_data_mount>
```

Lưu script exact counts ngoài repo. Chỉ đọc tên bảng từ catalog và `count(*)`, không đọc khách/tiền.
`<evidence_dir>/counts.sql` chứa:

```sql
SELECT format('SELECT %L, count(*) FROM %I.%I;', schemaname||'.'||tablename,schemaname,tablename)
FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema') AND schemaname NOT LIKE 'pg_toast%'
ORDER BY schemaname,tablename
\gexec
```

```bash
sudo -u postgres psql -X -qAt -v ON_ERROR_STOP=1 -h /var/run/postgresql -d webdebit_ledger < <evidence_dir>/counts.sql > <evidence_dir>/baseline.counts
```

Baseline này phải giữ đến rollback. Nếu viewer có writer khác thì dừng, chọn cửa sổ không ghi;
count không chứng minh nội dung từng hàng, backup vẫn là bắt buộc.

## 2. Backup toàn phần trước mọi ghi DB/cấu hình

Mục đích: phục hồi được baseline. Ai: admin DB. Đạt: globals + custom dump, list đọc được,
restore thử khớp exact counts, xóa DB thử và hash mọi tệp backup. Dừng: restore/hash/count lỗi;
giữ backup lỗi, không tái dùng thư mục. Thời gian: chưa đo, `backup_restore.seconds`; dữ liệu thật có thể lâu hơn.

```bash
install -d -m 700 <backup_dir>
```

Lệnh khung chạy dưới OS postgres; shell admin giữ output ngoài repo:

```bash
pg_dumpall -h /var/run/postgresql -U postgres --globals-only
```

```bash
sudo -u postgres pg_dumpall -h /var/run/postgresql -U postgres --globals-only > <backup_dir>/globals.sql
```

```bash
pg_dump -h /var/run/postgresql -U postgres -Fc webdebit_ledger
```

```bash
sudo -u postgres pg_dump -h /var/run/postgresql -U postgres -Fc webdebit_ledger > <backup_dir>/ledger.dump
```

```bash
pg_restore --list < <backup_dir>/ledger.dump > <backup_dir>/restore.list
```

```bash
sudo -u postgres createdb -h /var/run/postgresql <restore_db>
```

```bash
sudo -u postgres pg_restore -h /var/run/postgresql -U postgres --exit-on-error --single-transaction -d <restore_db> < <backup_dir>/ledger.dump
```

```bash
sudo -u postgres psql -X -qAt -v ON_ERROR_STOP=1 -h /var/run/postgresql -d <restore_db> < <evidence_dir>/counts.sql > <evidence_dir>/restore.counts
```

```bash
diff -u <evidence_dir>/baseline.counts <evidence_dir>/restore.counts
```

```bash
sudo -u postgres dropdb -h /var/run/postgresql <restore_db>
```

```bash
sudo -u postgres psql -X -At -h /var/run/postgresql -d postgres -c "SELECT count(*) FROM pg_database WHERE datname='<restore_db>';"
```

Kỳ vọng 0. Không restore globals vào cluster đang chạy. Giữ globals cho sự cố cluster và review riêng.

```bash
sha256sum <backup_dir>/globals.sql <backup_dir>/ledger.dump <backup_dir>/restore.list > <evidence_dir>/backup.sha256
```

```bash
chmod 600 <backup_dir>/globals.sql <backup_dir>/ledger.dump <backup_dir>/restore.list
```

## 3. Provision một lần

Mục đích: DB V7 riêng, least privilege. Ai: admin DB; hệ thống sửa cấu hình sau backup.
Đạt: checker OK; app/loader peer qua đúng OS user; không đổi legacy.
Dừng: role/DB đã tồn tại, DDL/checker lỗi hoặc peer lỗi. Không chạy lại schema sau lỗi; rollback B rồi review.
Thời gian: chưa đo, `provision.seconds`; cấu hình peer không có số đo Docker.

Trong phiên admin SQL bước 1:

```bash
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -d postgres -c 'CREATE DATABASE <db_v7>;'
```

```bash
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d <db_v7> -f <release>/specs/v7-backend/schema-draft.sql
```

```bash
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d <db_v7> -f <release>/cong-no-web-handoff/tools/v7_backend_functions.sql
```

```bash
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -d <db_v7> -c 'CREATE ROLE v7_app LOGIN IN ROLE sokhach_app; CREATE ROLE <loader_role> LOGIN IN ROLE sokhach_owner; REVOKE CONNECT ON DATABASE <db_v7> FROM PUBLIC; GRANT CONNECT ON DATABASE <db_v7> TO v7_app,<loader_role>;'
```

Không mật khẩu, không SUPERUSER/CREATEROLE/CREATEDB/REPLICATION/BYPASSRLS. DB tạo bằng admin;
app chỉ 14 hàm. Loader có owner membership, không cấp cho app và không dùng `postgres` để nạp.
OS users tạo theo chính sách máy; không tạo trong kịch bản Docker.

Trước sửa, sao lưu cấu hình thật (đường dẫn lấy bằng `SHOW hba_file; SHOW ident_file;`):

```bash
sudo cp --preserve=all <pg_hba_path> <backup_dir>/pg_hba.before
```

```bash
sudo cp --preserve=all <pg_ident_path> <backup_dir>/pg_ident.before
```

Thêm trước rule local tổng quát, giữ nguyên rule quản trị/legacy. `pg_hba.conf`:

```text
local <db_v7> v7_app peer map=v7_peer
local <db_v7> <loader_role> peer map=v7_peer
```

`pg_ident.conf`:

```text
v7_peer <os_user_app> v7_app
v7_peer <os_user_loader> <loader_role>
```

```bash
sha256sum <backup_dir>/pg_hba.before <backup_dir>/pg_ident.before > <evidence_dir>/config.sha256
```

```bash
sudo systemctl reload <postgres_unit>
```

```bash
sudo -u <os_user_app> psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -U v7_app -d <db_v7> -c 'SELECT current_user;'
```

```bash
sudo -u <os_user_loader> psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -U <loader_role> -d <db_v7> -c 'SELECT current_user;'
```

```bash
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d <db_v7> -v db_v7=<db_v7> -v loader_role=<loader_role> -v manifest=<release>/cong-no-web-handoff/tools/v7_catalog_manifest.json -f <release>/cong-no-web-handoff/tools/v7_post_deploy_check.sql
```

Thêm `-v expect_customers=0 -v expect_openings=0` trước nạp. Checker chỉ đọc, không in khách/tiền.
Kiểm `pg_hba_file_rules`/`pg_ident_file_mappings` không lỗi; reload thành công chưa chứng minh peer đúng.

## 4. Kế hoạch và nạp mốc

Mục đích: nạp đúng bản xuất ngày bắt đầu song song. Ai: OS loader, không phải user app/admin DB.
Đạt: bản sạch mới nhất qua `v7_export_clean.py`, source XLSX hash/manifest đúng, count khách/tháng/dòng
khớp; plan không đổi DB, apply đạt và checker count đúng. Dừng: hash/count lỗi, thiếu mỏ neo,
ngoại lệ chưa giải quyết hoặc target không rỗng. Không thêm `--allow-nonempty`.
Thời gian: chưa đo, `load.seconds`.

```bash
sha256sum <clean_dir>/manifest.json <clean_dir>/clean_customers.csv <clean_dir>/clean_months.csv <clean_dir>/clean_rows.csv > <evidence_dir>/clean.sha256
```

CLI không có `--plan`/`--report`: mặc định là PLAN, stdout chuyển vào hồ sơ riêng. Lệnh khung:

```bash
python <release>/cong-no-web-handoff/tools/v7_load_direct.py --from-clean <clean_dir> --socket-dir /var/run/postgresql --database <db_v7> --loader-role <loader_role>
```

```bash
sudo -u <os_user_loader> <python> <release>/cong-no-web-handoff/tools/v7_load_direct.py --from-clean <clean_dir> --socket-dir /var/run/postgresql --database <db_v7> --loader-role <loader_role> > <evidence_dir>/load-plan.json
```

Admin kiểm khách/mốc còn 0, so PLAN `books`/`openings` với manifest `counts.customers`/`counts.months`,
so `input_sha256` manifest; không đưa số tiền ra terminal công khai. `clean_data` kiểm cả hash file/count.

```bash
python <release>/cong-no-web-handoff/tools/v7_load_direct.py --from-clean <clean_dir> --socket-dir /var/run/postgresql --database <db_v7> --loader-role <loader_role> --apply
```

```bash
sudo -u <os_user_loader> <python> <release>/cong-no-web-handoff/tools/v7_load_direct.py --from-clean <clean_dir> --socket-dir /var/run/postgresql --database <db_v7> --loader-role <loader_role> --apply > <evidence_dir>/load-apply.json
```

Loader còn lưu báo cáo tại thư mục temp `v7-direct-reports`; người chạy bảo vệ/chuyển vào hồ sơ riêng,
không upload. Kết nối loader là một transaction; lỗi chưa rõ commit thì dừng và đọc lại trạng thái.

## 5. Service API và danh tính

Mục đích: API loopback với peer và danh tính từng người từ Tailscale Serve. Ai: admin hệ thống,
service chạy OS app. Đạt: unit active, peer đúng `v7_app`, người khác nhau ghi actor khác nhau
trong tổng duyệt danh tính riêng; không test ghi trên bản thật. Dừng: port 8777, DB TCP,
dev actor, identity không xác minh hoặc scope Serve đè dịch vụ khác. Thời gian: chưa đo; Docker thay bằng host API.

Mẫu `<unit>.service` (không có biến môi trường mật khẩu):

```ini
[Unit]
Description=V7 ledger API
After=<postgres_unit> tailscaled.service
# Không Requires=/Wants= tới PostgreSQL: Requires= làm API tắt theo khi gói PostgreSQL nâng cấp (stop rồi start) mà không bật
# lại; Wants= làm restart API bật lại PostgreSQL đang dừng bảo trì (docs/deploys/2026-12-09-api-dung-khi-nang-cap-postgresql.md).

[Service]
User=<os_user_app>
WorkingDirectory=<release>
ExecStart=<python> <release>/cong-no-web-handoff/web/v7_ledger_api.py --direct-socket-dir /var/run/postgresql --database <db_v7> --db-user v7_app --behind-tailscale-serve --serve-host <serve_fqdn>:<serve_port> --port <port>
Restart=on-failure
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
LimitNOFILE=8192

[Install]
WantedBy=multi-user.target
```

`LimitNOFILE=8192` (audit API 23/11/2026, F3): mặc định mềm 1024 file descriptor dùng chung cho cả hai cổng và ống của `psql`;
trên `hao` đặt bằng drop-in `limits.conf`. Không dùng `ProcSubset=pid` cho unit này: API đọc `/proc/net/tcp*` để
biết kết nối loopback có phải của `tailscaled` không ([ACCESS-01](decisions/access-01.md)); ẩn `/proc/net` thì mọi
yêu cầu qua Serve nhận 403 `UNTRUSTED_LOCAL_PEER`.

`<serve_fqdn>` lấy từ cấu hình Serve được admin kiểm; giá trị chữ thường,
khớp chính xác Host công khai gồm cổng HTTPS (bỏ `:443` nếu URL dùng cổng mặc định).
`--serve-host` lặp được, chỉ dùng cùng `--behind-tailscale-serve`; mặc định rỗng giữ
Host loopback cũ. Không wildcard/suffix, không suy allowlist từ header. API và asset
cùng nhận Host đã cấu hình; POST chỉ nhận Origin `https://<serve-host>` tương ứng.
`<port>` khác 8777, chỉ bind mặc định loopback. Không `--insecure-dev-actor`.
Kiểm cổng trống và lưu `tailscale serve status --json` ngoài repo trước đổi. Dùng cổng HTTPS
riêng chưa có route, không `tailscale serve reset` vì có thể ảnh hưởng viewer.

**Danh sách login ([`ACCESS-01`](decisions/access-01.md), từ 31/10/2026):** chế độ Serve bắt buộc có danh sách login
được dùng sổ, không có thì service từ chối khởi động. Đặt bằng drop-in, ngoài Git vì chứa login:

```ini
# /etc/systemd/system/<unit>.service.d/allowed-logins.conf
[Service]
Environment=WEBDEBIT_ALLOWED_LOGINS=<login1>,<login2>
```

Thêm người: sửa dòng này rồi `sudo systemctl daemon-reload` và `sudo systemctl restart <unit>`. Login bị từ chối
nhận 403 `LOGIN_NOT_ALLOWED` và được ghi vào journal của unit (dòng `ACCESS-01: từ chối login …`), nên tra
`journalctl -u <unit>` để biết cần thêm ai.

**Danh sách quản lý ([`QUYEN-01`](decisions/quyen-01.md), từ 20/11/2026):** login trong danh sách này thấy mọi trang;
login được vào mà không có ở đây chỉ thấy các trang làm sổ. Mỗi login quản lý phải có trong danh sách trên, không thì
service từ chối khởi động. Không đặt thì ai được vào cũng là quản lý.

```ini
# /etc/systemd/system/<unit>.service.d/admin-logins.conf
[Service]
Environment=WEBDEBIT_ADMIN_LOGINS=<login1>
```

**Quản lý người dùng trên web ([`QUYEN-02`](decisions/quyen-02.md), từ 20/11/2026):** trang Người dùng ghi file
`WEBDEBIT_ACCESS_FILE`. Login trong file cộng thêm vào hai danh sách trên; hai danh sách trên là đường cứu, web không sửa
được. Thư mục phải có trước khi restart, chủ `v7app`, mode 700, và unit cần quyền ghi đúng thư mục đó:

```ini
# /etc/systemd/system/<unit>.service.d/access-file.conf
[Service]
Environment=WEBDEBIT_ACCESS_FILE=/var/lib/webdebit-sheet-sync/access/access.json
ReadWritePaths=/var/lib/webdebit-sheet-sync/access
```

File hỏng thì API chỉ dùng hai danh sách cố định, trang báo hỏng, journal có dòng `QUYEN-02: file danh sách login hỏng`.
Sửa hoặc xóa file rồi thử lại; không cần restart.

```bash
sudo systemctl daemon-reload
```

```bash
sudo systemctl enable --now <unit>.service
```

```bash
sudo tailscale serve --bg --https=<serve_port> http://127.0.0.1:<port>
```

```bash
sudo systemctl is-active <unit>.service
```

```bash
sudo tailscale serve status --json > <evidence_dir>/serve.after.json
```

Serve phải cung cấp danh tính Tailscale tin cậy, tailnet gate riêng theo người; không public Funnel.
Header client tự khai không là bằng chứng. Docker dùng dev actor loopback có tên, chỉ thay thế kiểm DB/API,
không xác nhận systemd/Serve/peer. Quyền truy cập và thu hồi phải review trước mở dùng thật.

## 6. Kiểm sau triển khai, không ghi thử

Mục đích: đọc/đối soát thật mà không tạo tiền thử. Ai: admin DB chạy SQL; user app/chủ nghiệp vụ đọc API.
Đạt: checker OK với `<customer_count>` và `<opening_count>` từ manifest, GET 200, `DOI SOAT: DAT`,
legacy exact counts không đổi. Dừng: sai bất kỳ mục nào, giữ evidence và rollback A.
Thời gian: chưa đo, `api_reconcile.seconds`.

```bash
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d <db_v7> -v db_v7=<db_v7> -v loader_role=<loader_role> -v expect_customers=<customer_count> -v expect_openings=<opening_count> -v manifest=<release>/cong-no-web-handoff/tools/v7_catalog_manifest.json -f <release>/cong-no-web-handoff/tools/v7_post_deploy_check.sql
```

```bash
curl --fail --silent --show-error https://<serve_fqdn>:<serve_port>/api/v7/customers > <evidence_dir>/customers.json
```

```bash
curl --fail --silent --show-error 'https://<serve_fqdn>:<serve_port>/api/v7/ledger?customer=<customer_id>' > <evidence_dir>/ledger.json
```

Chạy GET và đối soát từ máy trong tailnet qua URL Serve ở trên, xác minh TLS bình thường;
không dùng `-k`, header Host hay header danh tính tự gắn. Serve cung cấp danh tính.
GET loopback trực tiếp không mặc nhiên có actor và có thể trả 403.
Công cụ nhận HTTPS chỉ khi authority (FQDN và cổng như URL) khớp chính xác một
`--serve-host`; lặp được. HTTP loopback có port vẫn dùng cho test/dev cũ.
Mọi redirect bị từ chối, kể cả cùng host. Không thêm header giả/dev actor để né lỗi.

```bash
python <release>/cong-no-web-handoff/tools/v7_reconcile_sheet.py --api https://<serve_fqdn>:<serve_port> --serve-host <serve_fqdn>:<serve_port> --sheet-dir <clean_dir> --out <new_outside_repo_dir> --brief
```

```bash
sudo -u postgres psql -X -qAt -v ON_ERROR_STOP=1 -h /var/run/postgresql -d webdebit_ledger < <evidence_dir>/counts.sql > <evidence_dir>/after.counts
```

```bash
diff -u <evidence_dir>/baseline.counts <evidence_dir>/after.counts
```

## Đối soát tổng khách cuối ngày — SONG-SONG-02

Người nhập chạy cuối ngày; chủ nghiệp vụ xem tổng kết cuối tuần/cuối tháng.
Dùng **bản xuất Sheet mới nhất** qua `v7_export_clean.py`, không dùng lại bản mốc
`clean-v2` để kết luận phát sinh sau mốc đã khớp. Công cụ chỉ đọc hai CSV
`clean_customers.csv` (`anchor_vnd`) và `clean_months.csv`; không tự xuất Sheet,
không nạp DB, không sửa Sheet hay web. Manifest của exporter có `format_version`;
đối soát đọc theo tên cột và ghi hash hai CSV, không xác minh toàn bộ manifest
hay khách bị loại/giữ ở khâu xuất. Phải xem báo cáo xuất riêng.

```text
python cong-no-web-handoff/tools/v7_reconcile_sheet.py --sheet-dir <latest_clean_dir> --ledger-json <ledger_json_dir> --out <new_outside_repo_dir> --totals-only --brief
```

Hoặc thay `--ledger-json <ledger_json_dir>` bằng
`--api https://<serve_fqdn>:<serve_port> --serve-host <serve_fqdn>:<serve_port>`.
Chỉ GET `/api/v7/customers` rồi `/api/v7/ledger?customer=<id>`; không ghi DB.
JSON offline là phản hồi ledger chưa bọc, tên file (bỏ `.json`) là tên khách.
Ghép tên chỉ chuẩn hóa khoảng trắng, không đoán/gộp khách gần giống.

Hợp đồng: `--totals-only` so tổng từng khách, bỏ qua khác biệt/ô trống ở bucket
tháng khi tổng đã rõ; cấu trúc đầu vào vẫn phải hợp lệ. Không đổi chế độ kiểm
tháng mặc định phục vụ nạp. `NO_BASELINE` hoặc tổng trống/NULL là `THIEU_SO`,
không đổi thành 0. Tổng lệch là `LECH_TONG`; thiếu một phía là `CHI_CO_SHEET`
hoặc `CHI_CO_WEB`; còn lại `KHOP`. Chênh lệch = web trừ Sheet, VND nguyên chính xác.
Mã thoát 0 = khớp, 1 = lệch/thiếu, 2 = lỗi đầu vào/đầu ra; lỗi không được coi là đạt.

`reconcile_customer.csv` ghi tên, tổng hai phía, chênh lệch và trạng thái;
`reconcile_index.csv` nối số thứ tự với tên; `summary.json` ghi đếm/hash và
`comparison_scope=customer_totals`; `reconcile_month.csv` chỉ có header trong
chế độ này. Thư mục kết quả bắt buộc mới và ngoài mọi repo. Console mặc định
im lặng; `--brief` chỉ in trạng thái/đếm/số thứ tự, không tên hay tiền.
Không đưa báo cáo thật vào Git. Không tự sửa lệch hay tạo lịch chạy.

Map kiểm: lệnh trên → `v7_reconcile_sheet.main/read_sheet/read_api/reconcile`
→ `tests/test_v7_reconcile_sheet.py` → `npm run check` (dữ liệu giả, không kiểm
Sheet/API/DB thật). GET nhiều lần không tạo snapshot đồng thời: chạy lúc hai
bên đã ngừng nhập, nếu còn thay đổi thì đối soát lại; chưa có bằng chứng snapshot
liên hệ thống hay kiểm thay đổi từng dòng sau mốc.

## Backup hằng ngày — timer `v7-backup-daily`

**ĐÃ CÀI trên `hao` 29/10/2026** ([nhật ký](deploys/2026-10-29-v7-backup-daily.md)); lượt timer đầu 30/10 02:40 giờ VN.
Phạm vi: mục C1/C2 của [checklist song song](song-song-checklist.md). Không migration, không đổi DB, không ghi tiền.
Cài lần đầu là đổi systemd ngoài runbook nên đã hỏi người dùng theo [`DEPLOY-CLAUDE-01`](decisions/deploy-claude-01.md).
Không thay backup của mục 2 trước mỗi đợt nâng.

| Mục | Chọn | Lý do |
| --- | --- | --- |
| Lệnh | `v7_backup.py daily` | dump `-Fc` lớp `sokhach` và `MANIFEST.json` (số dòng từng bảng, tổng nợ từng khách) lấy trong cùng một snapshot; ảnh chứng từ `bytea` nằm trong dump |
| Giờ | 02:40 giờ VN mỗi ngày, `Persistent=true` (máy tắt lúc đó thì chạy khi bật lại) | ngoài giờ nhập; lệch lượt 15 phút của runner Sheet và backup vaultwarden 03:30. Bản ngày D có dữ liệu hết ngày D−1 |
| Nơi lưu | `/srv/v7-backup-daily/v7-YYYYMMDD-HHMMSS/` (giờ VN), chủ `postgres`, thư mục 700, tệp 600 | `/srv` là LV riêng còn nhiều chỗ; ngoài mọi checkout và release |
| Giữ | 30 bản có `MANIFEST.json` mới nhất | qua được một kỳ cuối tháng. Bản lỗi (không có `MANIFEST.json`) giữ để xem, tới khi cũ hơn bản giữ cũ nhất |
| Đĩa | dừng trước khi dump nếu chỗ trống dưới 2048 MB hoặc dưới 3 lần dump gần nhất | không làm đầy `/srv`; lượt lỗi không xóa bản nào |
| User chạy | OS `postgres`, peer, như mục 2 | đọc được mọi bảng `sokhach`; không tạo role mới |
| Mã chạy | bản ghim `/opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup.py`, chủ root, 644, khớp SHA-256 với commit | `Deploy hao` cố ý không được đổi DB; chạy mã release tự triển khai dưới `postgres` sẽ vượt cổng đó |

`daily`: kiểm đĩa → backup như `backup --out` → `verify` đọc lại hash → xóa bản cũ theo luật giữ. Chỉ đụng thư mục con tên
`v7-YYYYMMDD-HHMMSS` (không theo link), thứ khác trong gốc giữ nguyên. Journal có một dòng JSON: `ok`, tên bản,
`dump_bytes`, số bảng, số khách, `kept`, `pruned`, `free_bytes`; không tên khách, không tiền. Lỗi thì in `ERROR: …`,
mã thoát 2, unit `failed`, không xóa gì.

### B1. Bản ghim và thư mục

Từ 18/11/2026 (CHI-PHI-XE-01) bản dump gồm cả schema đội xe `doixe` khi DB có schema đó (cùng tên file `sokhach.dump`, cùng ảnh dữ liệu); manifest thêm `doixe_row_counts`, phục hồi so cả số dòng `doixe` và từ chối đích đã có `sokhach` hoặc `doixe`. Bản cũ (chỉ `sokhach`) vẫn kiểm và phục hồi được. Đổi `v7_backup.py` thì cài lại bản ghim theo mục này.

Lấy file từ release đang chạy sau khi PR đã merge và `Deploy hao` xanh (hoặc chép từ commit), rồi so hash với
`git show <commit>:cong-no-web-handoff/tools/v7_backup.py | sha256sum` ở một checkout; khác thì dừng. Ghi commit và hash
vào `<evidence_dir>`. Công cụ coi thư mục hai cấp trên (`/opt/webdebit-backup`) là gốc mã, từ chối ghi backup vào đó;
gốc không có `.git` nên không gọi git. Liệt kê đủ ba cấp: `install -d` chỉ đặt `-m` cho thư mục được nêu, thư mục cha tự
tạo theo `umask 077` của shell admin thành 700 và `postgres` không vào được (đã vấp 29/10/2026).

```bash
sudo install -d -o root -g root -m 755 /opt/webdebit-backup /opt/webdebit-backup/cong-no-web-handoff /opt/webdebit-backup/cong-no-web-handoff/tools
```

```bash
sudo install -o root -g root -m 644 <current_link>/cong-no-web-handoff/tools/v7_backup.py /opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup.py
```

```bash
sha256sum /opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup.py
```

```bash
sudo install -d -o postgres -g postgres -m 700 /srv/v7-backup-daily
```

### B2. Unit

`/etc/systemd/system/v7-backup-daily.service`:

```ini
[Unit]
Description=V7 daily backup of webdebit_v7 (schema sokhach, v7_backup.py daily)
# Chỉ xếp thứ tự lúc khởi động; không Requires/Wants để timer không bật lại PostgreSQL đang dừng bảo trì.
After=postgresql@18-main.service

[Service]
Type=oneshot
User=postgres
Group=postgres
UMask=0077
Environment=PGHOST=/var/run/postgresql PGDATABASE=webdebit_v7 PGAPPNAME=v7-backup-daily
ExecStart=/usr/bin/python3 -I /opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup.py daily --root /srv/v7-backup-daily --keep 30 --min-free-mb 2048
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/v7-backup-daily
TimeoutStartSec=30min
```

`/etc/systemd/system/v7-backup-daily.timer`:

```ini
[Unit]
Description=V7 daily backup schedule (02:40 Vietnam time)

[Timer]
OnCalendar=*-*-* 02:40:00 Asia/Ho_Chi_Minh
Persistent=true
Unit=v7-backup-daily.service

[Install]
WantedBy=timers.target
```

Máy để giờ UTC: lịch ghi múi giờ như `vaultwarden-backup.timer`. Kiểm trước khi nạp:

```bash
sudo systemd-analyze verify /etc/systemd/system/v7-backup-daily.service /etc/systemd/system/v7-backup-daily.timer
```

### B3. Chạy tay lần đầu, chưa bật timer

```bash
sudo systemctl daemon-reload
```

```bash
sudo systemctl start v7-backup-daily.service
```

```bash
sudo journalctl -u v7-backup-daily.service -n 20 --no-pager
```

Đạt khi: dòng JSON có `"ok": true` và `customers` bằng số khách đang có; unit kết thúc `status=0/SUCCESS`; thư mục mới
700, `sokhach.dump` và `MANIFEST.json` 600, chủ `postgres`; `verify` in `MATCH`:

```bash
sudo ls -la /srv/v7-backup-daily /srv/v7-backup-daily/<ban_moi>
```

```bash
sudo -u postgres /usr/bin/python3 -I /opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup.py verify --from /srv/v7-backup-daily/<ban_moi>
```

### B4. Phục hồi thử ra DB mới (C2)

`<restore_db>` là tên mới chưa tồn tại. `restore` kiểm hash trước khi kết nối, từ chối DB đã có `sokhach`, nạp một
transaction, rồi so số dòng mọi bảng và tổng nợ từng khách với `MANIFEST.json`; mã thoát 0 là khớp.

```bash
sudo -u postgres createdb -h /var/run/postgresql <restore_db>
```

```bash
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -d postgres -c 'REVOKE CONNECT ON DATABASE <restore_db> FROM PUBLIC;'
```

```bash
sudo -u postgres env PGHOST=/var/run/postgresql /usr/bin/python3 -I /opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup.py restore --from /srv/v7-backup-daily/<ban_moi> --target-db <restore_db> > <evidence_dir>/restore-check.txt
```

```bash
head -n 2 <evidence_dir>/restore-check.txt
```

Đạt: dòng 1 `MATCH`, dòng 2 `<N> tables; <M> customers`. Báo cáo có id khách và tổng nợ: chỉ giữ trong `<evidence_dir>`.
Từ 9/12/2026 lệnh `restore` chạy `ANALYZE` các schema vừa nạp trước khi đếm và cộng tổng nợ: `pg_restore` không mang thống
kê, chưa có thì câu tổng nợ mọi sổ chậm gấp hai tới ba (đo trên PC 20 giây còn 10 giây), sát hạn 60 giây của phiên đọc.

```bash
sudo -u postgres dropdb -h /var/run/postgresql <restore_db>
```

```bash
sudo -u postgres psql -X -At -h /var/run/postgresql -d postgres -c "SELECT count(*) FROM pg_database WHERE datname='<restore_db>';"
```

Kỳ vọng 0.

### B5. Bật timer và theo dõi

```bash
sudo systemctl enable --now v7-backup-daily.timer
```

```bash
systemctl list-timers v7-backup-daily.timer --no-pager
```

NEXT là 02:40 giờ VN kế tiếp (19:40 UTC). Hằng ngày xem cột LAST và `systemctl is-failed v7-backup-daily.service`
(`failed` là lượt gần nhất lỗi, đọc journal). Hằng tháng phục hồi thử bản mới nhất như B4. C1 đạt khi có `MANIFEST.json`
của hai ngày liên tiếp do unit này tạo.

Rollback: `sudo systemctl disable --now v7-backup-daily.timer`, giữ các bản đã có. Gỡ hẳn: xóa hai unit rồi
`daemon-reload`; chỉ xóa `/opt/webdebit-backup` và `/srv/v7-backup-daily` khi người dùng đồng ý.

Còn mở:
- Dữ liệu PostgreSQL (`/`) và `/srv` là hai LV trên cùng một ổ vật lý: hỏng ổ là mất cả hai. Bản sao ra máy khác: mục
  [Bản sao ngoài máy](#bản-sao-ngoài-máy--timer-v7-backup-offsite).
- Không có cảnh báo khi lượt backup lỗi; phải xem trạng thái unit.
- Globals (role) không nằm trong dump: gói [`v7-backup-config`](#gói-cấu-hình-và-globals--timer-v7-backup-config) có
  `globals.sql`; không có gói đó thì phục hồi sang cluster mới phải tạo role trước.
- `pg_dump` trong công cụ giới hạn 300 giây; ảnh làm dump lớn dần, xem `dump_bytes` khi phục hồi thử hằng tháng.
- `v7_backup.py` đổi trên `main` không tự vào bản ghim: làm lại B1 khi cần.

Map kiểm: lệnh trên → `v7_backup.daily/stamped/repository_roots` → `tests/test_v7_backup_daily.py` (dữ liệu giả, không DB,
trong `npm run check`) và `tools/test_v7_backup.py` (PostgreSQL 18.6 Docker `--network none`, chạy tay). Không chứng minh
systemd hay peer trên `hao`.

## Backup mỗi giờ — timer `v7-backup-hourly`

**ĐÃ CÀI trên `hao` 31/10/2026** ([nhật ký](deploys/2026-10-31-v7-backup-hourly-config.md)); lượt timer đầu 14:00 giờ VN
cùng ngày đạt. Người dùng duyệt cài ngày 31/10/2026 trong chat (unit mới, [`DEPLOY-CLAUDE-01`](decisions/deploy-claude-01.md)), trước
khi người nhập ghi thật song song với Sheet từ 1/11/2026. Lý do: bản hằng ngày cho RPO 24 giờ; trong giờ nhập, lỡ tay hay
lỗi app chỉ mất tối đa một giờ. Không migration, không đổi DB, không ghi tiền. Không thay bản hằng ngày.

| Mục | Chọn | Lý do |
| --- | --- | --- |
| Lệnh | `v7_backup.py daily` với gốc riêng | cùng dump `-Fc` + `MANIFEST.json`, kiểm đĩa, `verify`, luật giữ như B; chỉ đụng thư mục con `v7-YYYYMMDD-HHMMSS` của gốc mình |
| Giờ | 06:00–22:00 giờ VN, đầu mỗi giờ (17 lượt/ngày), `Persistent=false` | giờ nhập; ngoài khung đó bản 02:40 phủ. Máy tắt thì bỏ lượt, không chạy bù lúc bật |
| Nơi lưu | `/srv/v7-backup-hourly/`, chủ `postgres`, 700/600 | tách gốc với bản ngày để hai luật giữ không đụng nhau |
| Giữ | 51 bản có `MANIFEST.json` (3 ngày) | lỗi phát hiện sau cuối tuần vẫn còn bản giờ của thứ Sáu; dài hơn thì dùng bản ngày. 31/10/2026 dump ~2 MB, 51 bản ~110 MB |
| Mã chạy | bản ghim của [B1](#b1-bản-ghim-và-thư-mục) | như bản ngày |
| Ra máy khác | không | bản sao ngoài máy vẫn là bản ngày 02:40 (gần như bằng bản 22:00); hỏng ổ thì RPO vẫn tới bản 02:40 |

`pg_dump` giữ khóa ACCESS SHARE trên mọi bảng `sokhach` trong ~10 giây: migration cần khóa độc quyền (ALTER TABLE) chờ hết
lượt đó. Trước cửa sổ dừng ghi của một đợt nâng DB, xem `systemctl list-timers v7-backup-hourly.timer` để tránh phút :00.

### H1. Thư mục

Bản ghim phải có cùng commit với B1/O2 (lệnh `daily` không đổi). Thư mục:

```bash
sudo install -d -o postgres -g postgres -m 700 /srv/v7-backup-hourly
```

### H2. Unit

`/etc/systemd/system/v7-backup-hourly.service`:

```ini
[Unit]
Description=V7 hourly backup of webdebit_v7 during entry hours (schema sokhach, v7_backup.py daily)
# Chỉ xếp thứ tự lúc khởi động; không Requires/Wants để timer không bật lại PostgreSQL đang dừng bảo trì.
After=postgresql@18-main.service

[Service]
Type=oneshot
User=postgres
Group=postgres
UMask=0077
Environment=PGHOST=/var/run/postgresql PGDATABASE=webdebit_v7 PGAPPNAME=v7-backup-hourly
ExecStart=/usr/bin/python3 -I /opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup.py daily --root /srv/v7-backup-hourly --keep 51 --min-free-mb 2048
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/v7-backup-hourly
TimeoutStartSec=20min
```

`/etc/systemd/system/v7-backup-hourly.timer`:

```ini
[Unit]
Description=V7 hourly backup schedule (06:00-22:00 Vietnam time)

[Timer]
OnCalendar=*-*-* 06..22:00:00 Asia/Ho_Chi_Minh
Persistent=false
Unit=v7-backup-hourly.service

[Install]
WantedBy=timers.target
```

```bash
sudo systemd-analyze verify /etc/systemd/system/v7-backup-hourly.service /etc/systemd/system/v7-backup-hourly.timer
```

```bash
sudo systemd-analyze calendar --iterations=3 '*-*-* 06..22:00:00 Asia/Ho_Chi_Minh'
```

### H3. Chạy tay, phục hồi thử, bật timer

```bash
sudo systemctl daemon-reload
```

```bash
sudo systemctl start v7-backup-hourly.service
```

```bash
sudo journalctl -u v7-backup-hourly.service -n 20 --no-pager
```

Đạt như [B3](#b3-chạy-tay-lần-đầu-chưa-bật-timer) (thay gốc `/srv/v7-backup-hourly`). Phục hồi thử bản đó ra DB tạm như
[B4](#b4-phục-hồi-thử-ra-db-mới-c2), rồi bật timer:

```bash
sudo systemctl enable --now v7-backup-hourly.timer
```

```bash
systemctl list-timers v7-backup-hourly.timer --no-pager
```

Đạt khi có ít nhất một lượt do timer tạo (`LAST` có giá trị, journal `"ok": true`).

### H4. Theo dõi và rollback

Hằng ngày: `systemctl is-failed v7-backup-hourly.service`; `ls /srv/v7-backup-hourly` (qua sudo) có bản của giờ gần nhất.
Rollback: `sudo systemctl disable --now v7-backup-hourly.timer`, giữ các bản. Gỡ hẳn: xóa hai unit, `daemon-reload`;
xóa `/srv/v7-backup-hourly` chỉ khi người dùng đồng ý.

Còn mở: không có cảnh báo khi lượt lỗi (audit DevOps 31/10 #2; máy canh có từ 5/11). Bản giờ ra ngoài từ 25/11/2026: [O7](#o7-bản-giờ-ra-ngoài--timer-v7-backup-offsite-hourly-bổ-sung-25112026).

Map kiểm: như B (`v7_backup.daily`, `tests/test_v7_backup_daily.py`). Không chứng minh systemd hay lịch giờ VN.

## Bản sao ngoài máy — timer `v7-backup-offsite`

**ĐÃ CÀI trên `hao` và PC 29/10/2026** ([nhật ký](deploys/2026-10-29-v7-backup-offsite.md)); lượt timer đầu 30/10 03:00
giờ VN, PC kéo 04:30. Lý do: dữ liệu PostgreSQL và `/srv/v7-backup-daily` nằm trên cùng một ổ của `hao`. Người dùng chọn
đích ngày 29/10/2026: PC Windows chính trong tailnet (dưới đây gọi là PC). Không migration, không đổi DB, không ghi tiền.
Cài lần đầu là thêm khóa SSH, thư mục, unit và lịch Windows ngoài các mục đã có, nên đã hỏi người dùng
([`DEPLOY-CLAUDE-01`](decisions/deploy-claude-01.md)). Ngày 31/10/2026 người dùng duyệt thêm PC thứ hai (máy làm việc chính
từ 30/10) kéo cùng hộp chờ, **đã cài cùng ngày**, kéo 04:40 ([nhật ký](deploys/2026-10-31-v7-backup-hourly-config.md)): mỗi PC một khóa age, một khóa SSH, một dòng `authorized_keys`; làm lại O1, O2 (phần recipient
và khóa), O4, O5 cho PC đó. Cùng ngày thêm PC thứ ba (máy làm việc chính từ 31/10) theo đúng các bước đó, kéo 04:50
([nhật ký](deploys/2026-10-31-v7-backup-pull-pc3.md)). Ngày 10/12/2026 người dùng thôi dùng PC thứ hai (`desktop`) để kéo:
`hao` đã gỡ khóa SSH, khóa age và nhãn máy canh của nó ([nhật ký](deploys/2026-12-10-thoi-keo-desktop.md)); còn PC
`anhhao` (04:30); `msi` thôi kéo từ 23/12/2026, khóa SSH của nó còn giữ. Hộp chờ còn có gói cấu hình [`v7-config-…`](#gói-cấu-hình-và-globals--timer-v7-backup-config);
script kéo từ commit có `config` kéo cả hai họ, bản cũ hơn bỏ qua gói cấu hình.

| Mục | Chọn | Lý do |
| --- | --- | --- |
| Hướng | PC kéo từ `hao`, như bản Vaultwarden đang chạy trên PC | `hao` không giữ quyền nào vào PC; PC tắt thì lượt sau kéo bù |
| Mã hóa | `v7_backup.py offsite`: tar `MANIFEST.json` + `sokhach.dump` của bản mới nhất có `MANIFEST.json`, đổ thẳng vào `age` tới một recipient | dump có tên khách, số tiền, ảnh chứng từ; không có bản rõ thứ hai trên đĩa; khóa giải mã chỉ ở PC |
| Kiểm hash | trước khi mã hóa: `verify` (SHA-256 dump khớp `MANIFEST.json`); sau: `<bản>.tar.age.sha256` dạng `sha256sum`; PC tính lại trước khi giữ file; giải mã xong lại `verify` | bắt hỏng ở `hao`, trên đường truyền và trên đĩa PC; hai bước đầu không cần khóa |
| Hộp chờ | `/srv/v7-backup-offsite`, chủ `postgres`, nhóm `<admin>`, 2750; tệp 640 (`UMask=0027`); giữ 14 bản | chỉ có bản đã mã hóa; PC tắt hai tuần vẫn kéo bù được |
| Giờ | `hao` 03:00 giờ VN (`Persistent=true`, `After=v7-backup-daily.service`); PC 04:30, PC thứ ba 04:50 (`StartWhenAvailable`; PC thứ hai 04:40 thôi kéo từ 10/12/2026) | sau backup 02:40 và gói cấu hình 02:50; lệch Vaultwarden 03:30 trên `hao` và 04:15 trên PC; các PC không kéo cùng lúc |
| Kênh | SFTP qua tailnet bằng khóa ed25519 riêng của từng PC; mỗi PC một dòng `authorized_keys` của `<admin>` có `restrict`, `from="<pc_ip>"`, `command="/usr/lib/openssh/sftp-server -R -d /srv/v7-backup-offsite"` | không shell, không ghi, không forward, chỉ từ đúng PC; gỡ một PC không đụng PC kia; không đổi `sshd_config`. Giới hạn: SFTP chỉ đọc vẫn đọc được tệp mà `<admin>` đọc được, chấp nhận vì PC đã có khóa quản trị `hao` |
| Đích | `<pc_dir>` trên ổ dữ liệu của PC, ngoài OneDrive; giữ 30 cặp mỗi họ (bản dữ liệu, gói cấu hình); `pull.log` một dòng mỗi lượt | 30 bản qua được một kỳ cuối tháng; log không có tên khách hay tiền |
| Khóa age | `age-keygen` trên từng PC, file trong `%USERPROFILE%\.ssh\`; `v7-offsite.recipients` mỗi dòng một PC nên mỗi bản giải được bằng khóa của bất kỳ PC nào; chủ máy chép thêm một bản mỗi khóa ra USB hoặc giấy, cất riêng | mất khóa là mọi bản trên PC đó vô dụng; khóa không lên `hao`, không vào repo |

`offsite`: chọn bản mới nhất có `MANIFEST.json` → `verify` → ghi `<bản>.tar.age` rồi mới ghi `.sha256` (bên đọc không bao
giờ thấy checksum thiếu archive) → giữ 14 archive mới nhất, xóa checksum trước archive. Cặp còn nguyên thì không mã hóa
lại; archive lệch checksum thì mã hóa lại. Journal một dòng JSON (`ok`, `source`, `sealed`, `archive_bytes`, `kept`,
`pruned`, `free_bytes`). Lỗi: `ERROR: …`, mã thoát 2, không xóa gì. `v7_offsite_pull.py` trên PC: liệt kê hộp chờ, kéo cặp
còn thiếu trong cửa sổ `--keep` về `.partial`, giữ file chỉ khi SHA-256 khớp, chỉ xóa bản cũ khi cả lượt không lỗi, ghi
`PASS`/`FAIL` vào `pull.log`; không giải mã.

Ký hiệu: `<admin>` là user quản trị trên `hao`; `<hao_ip>`, `<pc_ip>` là địa chỉ tailnet; `<pc_tools>`, `<pc_dir>` là thư
mục script và thư mục đích trên PC; `<python_dir>` là thư mục Python 3.12+ trên PC (`python.exe` chạy tay, `pythonw.exe`
cho lịch để không bật cửa sổ). Không ghi giá trị thật vào repo.

### O1. Khóa trên PC (PowerShell, user chủ máy)

```powershell
age-keygen -o "$env:USERPROFILE\.ssh\webdebit-v7-backup-age-key.txt"
```

Dòng `Public key: age1…` là `<age_recipient>`. `icacls` file khóa chỉ được có chủ máy, `SYSTEM`, `Administrators`
(thừa hưởng từ `.ssh`). Khóa SSH để kéo; PowerShell 5.1 bỏ đối số rỗng nên viết `'""'`:

```powershell
ssh-keygen -t ed25519 -N '""' -C webdebit-v7-offsite-pull -f "$env:USERPROFILE\.ssh\webdebit-v7-offsite-pull-ed25519"
```

PowerShell 7 (`pwsh`) truyền nguyên `'""'` thành passphrase hai dấu nháy, rồi lịch `BatchMode` báo `Permission denied
(publickey)` dù server nhận khóa (vấp 31/10/2026). Ở PowerShell 7 viết `-N ''`. Kiểm khóa không có passphrase:

```powershell
ssh-keygen -y -P '' -f "$env:USERPROFILE\.ssh\webdebit-v7-offsite-pull-ed25519"
```

### O2. Trên `hao`: mã, recipient, hộp chờ, khóa SSH

Ghim lại `v7_backup.py` theo [B1](#b1-bản-ghim-và-thư-mục) từ commit có `offsite`, so hash rồi mới dùng; lệnh `daily` không
đổi. Kiểm bản ghim đọc được bản mới nhất:

```bash
sudo -u postgres /usr/bin/python3 -I /opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup.py verify --from /srv/v7-backup-daily/<ban_moi>
```

```bash
sudo install -d -o root -g root -m 755 /etc/webdebit-backup
```

```bash
printf '%s\n' '<age_recipient>' | sudo tee /etc/webdebit-backup/v7-offsite.recipients >/dev/null
```

PC thứ hai trở đi: chép file vào `<evidence_dir>` rồi thêm dòng (`tee -a`), không ghi đè; bản sau đó mã hóa cho mọi dòng:

```bash
printf '%s\n' '<age_recipient_pc2>' | sudo tee -a /etc/webdebit-backup/v7-offsite.recipients >/dev/null
```

```bash
sudo chmod 644 /etc/webdebit-backup/v7-offsite.recipients
```

```bash
sudo install -d -o postgres -g <admin> -m 2750 /srv/v7-backup-offsite
```

Chép `~/.ssh/authorized_keys` của `<admin>` vào `<evidence_dir>`, rồi thêm đúng một dòng (khóa công khai từ O1):

```text
restrict,from="<pc_ip>",command="/usr/lib/openssh/sftp-server -R -d /srv/v7-backup-offsite" ssh-ed25519 AAAA… webdebit-v7-offsite-pull
```

Kiểm từ PC bằng khóa này: `ssh -n … <admin>@<hao_ip> id` không in `uid=` (lệnh bị thay bằng `sftp-server`), `sftp`
liệt kê được hộp chờ, `put` bị từ chối. Khóa quản trị cũ vẫn đăng nhập bình thường.

### O3. Unit trên `hao`

`/etc/systemd/system/v7-backup-offsite.service`:

```ini
[Unit]
Description=V7 off-host copy: age-encrypt newest daily backup for the PC pull (v7_backup.py offsite)
# Chỉ xếp thứ tự: lượt bù lúc khởi động chạy sau backup ngày; không Requires/Wants để không kéo backup chạy theo.
After=v7-backup-daily.service

[Service]
Type=oneshot
User=postgres
Group=postgres
UMask=0027
ExecStart=/usr/bin/python3 -I /opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup.py offsite --root /srv/v7-backup-daily --outbox /srv/v7-backup-offsite --recipients /etc/webdebit-backup/v7-offsite.recipients --keep 14
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/v7-backup-offsite
TimeoutStartSec=30min
```

`/etc/systemd/system/v7-backup-offsite.timer`:

```ini
[Unit]
Description=V7 off-host copy schedule (03:00 Vietnam time)

[Timer]
OnCalendar=*-*-* 03:00:00 Asia/Ho_Chi_Minh
Persistent=true
Unit=v7-backup-offsite.service

[Install]
WantedBy=timers.target
```

```bash
sudo systemd-analyze verify /etc/systemd/system/v7-backup-offsite.service /etc/systemd/system/v7-backup-offsite.timer
```

```bash
sudo systemctl daemon-reload
```

```bash
sudo systemctl start v7-backup-offsite.service
```

```bash
sudo journalctl -u v7-backup-offsite.service -n 20 --no-pager
```

Đạt khi: JSON `"ok": true`, `sealed` là `<ban_moi>.tar.age`, unit `status=0/SUCCESS`; trong hộp chờ hai tệp 640 chủ
`postgres` nhóm `<admin>`; `sha256sum -c` khớp:

```bash
sudo ls -la /srv/v7-backup-offsite
```

```bash
cd /srv/v7-backup-offsite && sha256sum -c <ban_moi>.tar.age.sha256
```

```bash
sudo systemctl enable --now v7-backup-offsite.timer
```

### O4. Trên PC: script và lịch

Đặt `<pc_tools>` và `<pc_dir>` dưới một thư mục cha riêng, chỉ bỏ thừa hưởng ở thư mục cha: `icacls "<cha>" /inheritance:r /grant:r
"<user>:(OI)(CI)F" "SYSTEM:(OI)(CI)F" "Administrators:(OI)(CI)F"`, để thư mục con và file thừa hưởng lại. Chạy `/inheritance:r` kèm `/T`
thì file con trống quyền, chính chủ máy cũng không đọc được (gặp 18/11/2026; sửa bằng `icacls "<con>" /inheritance:e /T`).
Chép `cong-no-web-handoff/tools/v7_offsite_pull.py` và `v7_backup.py` của cùng commit vào `<pc_tools>`; `Get-FileHash`
phải khớp `git show <commit>:<đường dẫn> | sha256sum` ở một checkout. `known_hosts` của chủ máy phải có khóa máy của
`<hao_ip>` (bản Vaultwarden dùng cùng địa chỉ); lần đầu thì so fingerprint với `/etc/ssh/ssh_host_ed25519_key.pub` trên `hao`.
Lượt đầu chạy tay bằng `python.exe` để thấy kết quả và mã thoát:

```powershell
& "<python_dir>\python.exe" -I "<pc_tools>\v7_offsite_pull.py" --host <hao_ip> --user <admin> --identity "$env:USERPROFILE\.ssh\webdebit-v7-offsite-pull-ed25519" --dest "<pc_dir>" --keep 30 --sftp "$env:WINDIR\System32\OpenSSH\sftp.exe"
```

Đạt: mã thoát 0, dòng cuối `<pc_dir>\pull.log` là `PASS pulled=1 newest=<ban_moi>.tar.age …`; script từ commit có
`config` thêm `config_pulled=… config_newest=v7-config-….tar.age …` (`config_newest=-` khi hộp chờ chưa có gói cấu hình).
Lịch, chạy khi chủ máy đăng nhập như bản Vaultwarden (không lưu mật khẩu Windows; PC thứ hai đặt `-At 04:40`):

```powershell
Register-ScheduledTask -TaskName 'Webdebit V7 Backup Pull' -Description 'Kéo bản V7 đã mã hóa age từ hao (v7_offsite_pull.py)' -Action (New-ScheduledTaskAction -Execute '<python_dir>\pythonw.exe' -Argument '-I "<pc_tools>\v7_offsite_pull.py" --host <hao_ip> --user <admin> --identity "<pc_ssh_dir>\webdebit-v7-offsite-pull-ed25519" --dest "<pc_dir>" --keep 30 --sftp "C:\Windows\System32\OpenSSH\sftp.exe"') -Trigger (New-ScheduledTaskTrigger -Daily -At 04:30) -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew) -Principal (New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited)
```

`<pc_ssh_dir>` là đường dẫn đầy đủ của `%USERPROFILE%\.ssh` (Task Scheduler không mở biến môi trường trong đối số).
Kiểm `Start-ScheduledTask`, rồi `Get-ScheduledTaskInfo` có `LastTaskResult` 0 và `pull.log` thêm một dòng `PASS pulled=0`.

**PC tự báo kết quả kéo (bổ sung 23/11/2026, audit vận hành O8).** Máy canh trên `hao` chỉ thấy PC đăng nhập SSH, không thấy
kéo xong. Mỗi PC một check riêng trên healthchecks.io (chủ sổ tạo, tên `webdebit kéo bản sao <tên PC>`, chu kỳ 1 ngày, thời
gian chờ 1 ngày, bật email). Lưu link vào `<pc_dir>\ping-url.txt` (chỉ một dòng, quyền như `<pc_dir>`), rồi thêm
`--ping-url-file "<pc_dir>\ping-url.txt"` vào đối số của task (`Set-ScheduledTask` với action mới, hoặc gỡ rồi đăng ký lại
như trên). Kéo xong (`PASS`) thì script ping check; lỗi thì ping `/fail` chỉ với chữ `FAIL` (chi tiết ở `pull.log`); dòng
`pull.log` có thêm `| pinged` hoặc lý do không ping được. Script trên PC phải từ commit có `--ping-url-file`, chép như trên.

### O5. Phục hồi thử từ bản trên PC (sau khi cài và hằng tháng)

Làm trong một thư mục mới, rỗng, ngoài OneDrive và ngoài mọi checkout; xóa ngay khi xong. Đây cũng là đường phục hồi thật
khi `hao` hỏng ổ.

```powershell
Get-FileHash -Algorithm SHA256 "<pc_dir>\<ban>.tar.age"
```

Phải bằng chuỗi hex trong `<ban>.tar.age.sha256`. Giải mã và giải nén (`tar` có sẵn trong Windows):

```powershell
age --decrypt -i "$env:USERPROFILE\.ssh\webdebit-v7-backup-age-key.txt" -o "<restore_dir>\<ban>.tar" "<pc_dir>\<ban>.tar.age"
```

```powershell
tar -xf "<restore_dir>\<ban>.tar" -C "<restore_dir>"
```

```powershell
& "<python_dir>\python.exe" -I "<pc_tools>\v7_backup.py" verify --from "<restore_dir>\<ban>"
```

Kỳ vọng `MATCH SHA-256 and manifest structure (offline)`. Phục hồi thật vào PostgreSQL 18 mới: dựng role và DB theo
[mục 3](#3-provision-một-lần), rồi `v7_backup.py restore` như [B4](#b4-phục-hồi-thử-ra-db-mới-c2). Backup không có role:
dump hiện tham chiếu `sokhach_owner` (chủ), `sokhach_app` và `sokhach_reader` (được cấp quyền); lược đồ đổi thì kiểm lại
bằng `pg_restore -l`. Bản tập trên PostgreSQL 18.6 Docker `--network none`, xác thực trust, role NOLOGIN:

```bash
docker run --detach --name <container> --network none --env POSTGRES_HOST_AUTH_METHOD=trust postgres:18.6
```

Chờ `docker logs` có `PostgreSQL init process complete; ready for start up.` rồi `docker exec <container> pg_isready -U
postgres` trả 0 (máy chủ khởi động lại sau dòng đó).

```bash
docker exec <container> psql -X -v ON_ERROR_STOP=1 -U postgres -c 'CREATE ROLE sokhach_owner NOLOGIN; CREATE ROLE sokhach_app NOLOGIN; CREATE ROLE sokhach_reader NOLOGIN;' -c 'CREATE DATABASE v7_offsite_check;'
```

`restore` gọi `psql`/`pg_restore` trong container qua tiền tố `docker exec` (cách harness `tools/test_v7_backup.py` làm), so
số dòng mọi bảng và tổng nợ từng khách với `MANIFEST.json`, mã thoát 0 là khớp. Báo cáo có id khách và tổng nợ: chỉ lưu ở
thư mục bằng chứng ngoài Git.

```bash
python -I -c "import sys; sys.path.insert(0, sys.argv[1]); import v7_backup as b; sys.exit(b.restore(sys.argv[2], 'v7_offsite_check', b.Pg(prefix=['docker', 'exec', '-i', '--env', 'PGUSER=postgres', sys.argv[3]])))" <tools_dir> <restore_dir>/<ban> <container> > <evidence_dir>/offsite-restore-check.txt
```

Đạt: dòng 1 `MATCH`, dòng 2 `<N> tables; <M> customers` bằng số trong `MANIFEST.json`. Dọn: `docker rm --force --volumes
<container>`, xóa `<restore_dir>`.

### O6. Theo dõi và rollback

Hằng ngày: `systemctl is-failed v7-backup-offsite.service` và dòng cuối `pull.log` là `PASS` với `newest=` của ngày đó.
Hằng tháng: O5 với bản mới nhất; từ 8/12/2026 phần phục hồi chạy tự động mỗi tuần trên PC
([diễn tập phục hồi](#diễn-tập-phục-hồi-hằng-tuần-bổ-sung-8122026--task-webdebit-v7-restore-drill)). Rollback: `sudo systemctl disable --now v7-backup-offsite.timer`,
`Disable-ScheduledTask -TaskName 'Webdebit V7 Backup Pull'` trên PC, xóa dòng `authorized_keys` của O2; giữ các bản đã có.
Gỡ hẳn: xóa hai unit, `daemon-reload`; chỉ xóa hộp chờ và bản trên PC khi người dùng đồng ý. Đổi khóa age (mất hoặc lộ):
tạo cặp mới ở O1, thay `/etc/webdebit-backup/v7-offsite.recipients`; giữ khóa cũ tới khi bản mã hóa bằng nó hết hạn giữ.
Gỡ một PC (thôi dùng máy đó để kéo): chép bản trước vào `<evidence_dir>`, rồi xóa dòng `authorized_keys` của khóa kéo PC đó,
nhãn của nó trong `WEBDEBIT_OFFSITE_PULL_KEYS` (`/etc/webdebit/alert.env`) và dòng của nó trong
`v7-offsite.recipients`; PC khác không đổi. Trên PC: `Disable-ScheduledTask` hai task kéo. Chủ sổ xóa check
`webdebit kéo bản sao <tên PC>`. Các bản đã có trên PC đó vẫn giải được bằng khóa của nó
([làm ngày 10/12/2026](deploys/2026-12-10-thoi-keo-desktop.md)).

Còn mở:
- PC và `hao` cùng một nơi: đã có bản mã hóa trên R2, gồm kho pgBackRest (L) và bản khóa (O8).
- Không có cảnh báo khi lượt lỗi ở cả hai phía; PC phải bật và chủ máy đăng nhập thì lịch mới chạy.
- Bản khóa age thứ hai (USB/giấy) do chủ máy giữ; repo không có bằng chứng.

Map kiểm: lệnh trên → `v7_backup.offsite/seal/sealed` → `tests/test_v7_backup_offsite.py` (dữ liệu giả, `age` giả; vòng
`age` thật chạy khi máy có `age`) và `v7_offsite_pull.pull/fetch` → `tests/test_v7_offsite_pull.py` (SFTP giả), cả hai trong
`npm run check`. Không chứng minh systemd, `authorized_keys`, Task Scheduler hay mạng tailnet.

### O7. Bản giờ ra ngoài — timer `v7-backup-offsite-hourly` (bổ sung 25/11/2026)

Lý do: từ 1/12/2026 web là sổ duy nhất ([`WEB-CHINH-01`](decisions/web-chinh-01.md)), không còn Sheet để dựng lại phần sau
bản ngày. Trước bổ sung này bản mỗi giờ chỉ nằm trên ổ `hao`, PC chỉ kéo bản ngày: mất ổ là mất tới khoảng 26 giờ ghi. Cùng
hộp chờ, cùng recipient, cùng khóa SSH và dòng `authorized_keys` như O2; không đổi DB, quyền hay tiền.

| Mục | Chọn | Lý do |
| --- | --- | --- |
| Niêm | `v7_backup.py offsite --hourly --root /srv/v7-backup-hourly`: bản giờ mới nhất thành `v7-hourly-<ngày>-<giờ>.tar.age` + `.sha256`; thư mục trong tar vẫn tên `v7-<ngày>-<giờ>` nên `verify`, `restore` không đổi | tên riêng nên luật giữ của họ giờ không xóa bản ngày và ngược lại (`tests/test_v7_backup_offsite.py`) |
| Giờ trên `hao` | :20 mỗi giờ, 6–22 giờ VN; bản giờ chạy :00 và mất khoảng 1 phút | có bản mới để niêm; lượt :20 không gặp bản đang ghi dở (chỉ bản có `MANIFEST.json`) |
| Giữ trên `hao` | 24 bản giờ (khoảng 3 MB mỗi bản) | PC tắt qua đêm và sáng hôm sau vẫn kéo bù được bản cuối ngày trước |
| Kéo trên PC | task riêng `Webdebit V7 Backup Pull Hourly`, `v7_offsite_pull.py --hourly`, đích riêng `<pc_dir>\gio`, giữ 24; mỗi giờ :35/:40/:45 (PC 1/2/3) từ 6:35 tới 22:45 | task, thư mục, `pull.log` riêng: lượt giờ không xóa `.partial` của lượt ngày, không đụng cửa sổ giữ của bản ngày |
| Báo | một check chung `webdebit kéo bản giờ` trên healthchecks.io (lịch cron `45 6-22 * * *`, múi `Asia/Ho_Chi_Minh`, chờ 3 giờ), mọi PC ping cùng link; phía `hao` máy canh báo timer `v7-backup-offsite-hourly` (nhóm sao lưu, 12 giờ) | một PC nào kéo được là đủ; không PC nào kéo 3 giờ trong ngày thì email. Mọi PC tắt cả ngày cũng có email: là đúng, không bản giờ nào rời `hao` |

**RPO sau bổ sung:** trong 6–22 giờ, tối đa khoảng 1 giờ 45 phút (bản :00, niêm :20, PC kéo :35–:45 giờ sau) khi ít nhất
một PC bật. Ngoài giờ không có bản giờ (bản ngày 02:40 kéo 04:30–04:50), nên ghi sau 22:00 tới sáng chỉ an toàn khi lượt :20
sáng hôm sau đã được kéo. PC đều tắt thì RPO quay về bản cuối cùng đã kéo.

`/etc/systemd/system/v7-backup-offsite-hourly.service`:

```ini
[Unit]
Description=V7 off-host copy of the newest hourly backup for the PC pull (v7_backup.py offsite --hourly)
After=v7-backup-hourly.service

[Service]
Type=oneshot
User=postgres
Group=postgres
UMask=0027
ExecStart=/usr/bin/python3 -I /opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup.py offsite --hourly --root /srv/v7-backup-hourly --outbox /srv/v7-backup-offsite --recipients /etc/webdebit-backup/v7-offsite.recipients --keep 24
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/v7-backup-offsite
TimeoutStartSec=15min
```

`/etc/systemd/system/v7-backup-offsite-hourly.timer`:

```ini
[Unit]
Description=V7 hourly off-host copy schedule (:20, 06-22 Vietnam time)

[Timer]
OnCalendar=*-*-* 06..22:20:00 Asia/Ho_Chi_Minh
Persistent=true
Unit=v7-backup-offsite-hourly.service

[Install]
WantedBy=timers.target
```

Cài: ghim lại `v7_backup.py` theo B1 từ commit có `--hourly` (cũ không có cờ này, unit sẽ lỗi), rồi `systemd-analyze verify`,
`daemon-reload`, `systemctl start v7-backup-offsite-hourly.service`. Đạt khi journal có JSON `"ok": true`, `sealed` là
`v7-hourly-….tar.age`, và trong hộp chờ hai tệp 640 chủ `postgres` nhóm `<admin>`. Rồi `systemctl enable --now
v7-backup-offsite-hourly.timer`. Cài trước khi `Deploy hao` đưa máy canh mới lên, không thì máy canh báo timer thiếu.

Trên mỗi PC: chép `v7_offsite_pull.py` từ commit có `--hourly` (so hash như O4), tạo `<pc_dir>\gio` (thừa hưởng quyền của
`<pc_dir>`), đặt link check chung vào `<pc_dir>\gio\ping-url.txt`, chạy tay một lượt bằng `python.exe` với `--hourly --dest
"<pc_dir>\gio" --keep 24`. Đạt: mã thoát 0, `pull.log` trong `gio` có `PASS pulled=… newest=v7-hourly-….tar.age … | pinged`.
Lịch (PC 2, 3 đổi `06:35` thành `06:40`, `06:45`):

```powershell
$trigger = New-ScheduledTaskTrigger -Daily -At 06:35; $trigger.Repetition = (New-ScheduledTaskTrigger -Once -At 06:35 -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration (New-TimeSpan -Hours 16 -Minutes 30)).Repetition; Register-ScheduledTask -TaskName 'Webdebit V7 Backup Pull Hourly' -Description 'Kéo bản giờ V7 đã mã hóa age từ hao (v7_offsite_pull.py --hourly)' -Action (New-ScheduledTaskAction -Execute '<python_dir>\pythonw.exe' -Argument '-I "<pc_tools>\v7_offsite_pull.py" --hourly --host <hao_ip> --user <admin> --identity "<pc_ssh_dir>\webdebit-v7-offsite-pull-ed25519" --dest "<pc_dir>\gio" --keep 24 --sftp "C:\Windows\System32\OpenSSH\sftp.exe" --ping-url-file "<pc_dir>\gio\ping-url.txt"') -Trigger $trigger -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -MultipleInstances IgnoreNew) -Principal (New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited)
```

Phục hồi từ bản giờ: như O5, thay `<ban>` bằng `v7-hourly-…`; sau `tar -xf` thư mục ra là `v7-<ngày>-<giờ>`. Rollback:
`disable --now` timer, `Disable-ScheduledTask -TaskName 'Webdebit V7 Backup Pull Hourly'` trên PC, Pause check chung; bản
ngày không bị ảnh hưởng.

Map kiểm: `v7_backup.offsite(hourly=True)` → `tests/test_v7_backup_offsite.py` (tên riêng, hai họ không xóa nhau, thư mục
trong tar); `v7_offsite_pull --hourly` → `tests/test_v7_offsite_pull.py` (chỉ kéo họ giờ, không xóa `.partial` của họ khác).

### O8. Bản sao khóa trên R2 — timer `v7-backup-cloud-locked` (BAN-SAO-KHOA-01)

Đưa bản đã niêm trong hộp chờ lên thư mục `ban-khoa/` của bucket pgBackRest, nơi có luật khóa 35 ngày
([`BAN-SAO-KHOA-01`](decisions/ban-sao-khoa-01.md)). Cần hộp chờ (O2, O7, K) và kho R2 trong `/etc/pgbackrest.conf` (L2) có trước.
Không đổi DB, quyền hay tiền.

**Cloudflare (chủ tài khoản đăng nhập và bấm):** R2, bucket của pgBackRest, tab Settings.

| Mục | Điền |
| --- | --- |
| Bucket lock rules → Add rule | tên `ban-khoa-35-ngay`, prefix `ban-khoa/`, giữ 35 ngày |
| Object lifecycle rules → Add rule | tên `ban-khoa-xoa-40-ngay`, prefix `ban-khoa/`, xóa đối tượng sau 40 ngày |

Prefix phải đúng `ban-khoa/`. **Để trống prefix là khóa cả kho pgBackRest: bản nền kế tiếp sẽ lỗi**, xóa luật đó ngay.

**`hao`:** chép `v7_backup_cloud_locked.py` vào bản ghim như B1 (cùng thư mục, 644 `root:root`, so hash). Hai unit
`v7-backup-cloud-locked.service` và `.timer` theo mẫu dưới; `SupplementaryGroups` vì gói cấu hình trong hộp chờ là `root:<admin>` 640.

```ini
[Unit]
Description=V7 locked cloud copy: newest sealed packages to the R2 folder with a bucket lock (v7_backup_cloud_locked.py)
# Chỉ xếp thứ tự; không Requires/Wants để không kéo lượt sao lưu chạy theo.
After=network-online.target v7-backup-offsite.service v7-backup-offsite-hourly.service v7-backup-config.service
Wants=network-online.target

[Service]
Type=oneshot
User=postgres
Group=postgres
SupplementaryGroups=<admin>
UMask=0077
Nice=10
IOSchedulingClass=idle
ExecStart=/usr/bin/python3 -I /opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup_cloud_locked.py --outbox /srv/v7-backup-offsite
TimeoutStartSec=60min
NoNewPrivileges=true
CapabilityBoundingSet=
AmbientCapabilities=
PrivateTmp=true
PrivateDevices=true
ProtectSystem=strict
ProtectHome=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectKernelLogs=true
ProtectControlGroups=true
ProtectClock=true
ProtectHostname=true
ProtectProc=invisible
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6 AF_NETLINK
RestrictNamespaces=true
RestrictRealtime=true
RestrictSUIDSGID=true
LockPersonality=true
MemoryDenyWriteExecute=true
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallErrorNumber=EPERM
```

```ini
[Unit]
Description=V7 locked cloud copy schedule (03:10, 12:30, 17:30, 22:30 Vietnam time)

[Timer]
OnCalendar=*-*-* 03:10:00 Asia/Ho_Chi_Minh
OnCalendar=*-*-* 12,17,22:30:00 Asia/Ho_Chi_Minh
Persistent=true
Unit=v7-backup-cloud-locked.service

[Install]
WantedBy=timers.target
```

`systemd-analyze verify` hai unit, `daemon-reload`, `systemctl start v7-backup-cloud-locked.service`. Đạt khi journal có JSON
`"ok": true` và `"locked": true`; rồi `systemctl enable --now v7-backup-cloud-locked.timer`. `LUẬT KHÓA KHÔNG CÒN` là chưa có luật
khóa hay prefix sai. Bật timer trước khi `Deploy hao` đưa máy canh mới lên, không thì máy canh báo timer thiếu.

**Lấy bản về khi cần:** chủ tài khoản tải từ trang bucket (thư mục `ban-khoa/`) một bản dữ liệu, gói cấu hình gần giờ đó và hai file
`.sha256`, rồi làm như bản trên PC (O5, [rebuild-hao.md](rebuild-hao.md) mục A). Rollback: mục Hoàn tác của quyết định.

Map kiểm: `v7_backup_cloud_locked.upload/put/delete_refused/store` → `tests/test_v7_backup_cloud_locked.py` (kho giả trong bộ nhớ: đưa lên
đúng cặp, lượt sau không đưa lại, chỉ xóa file thử, mất luật thì lỗi, không lộ khóa). Không chứng minh luật khóa thật: xem nhật ký.

## Gói cấu hình và globals — timer `v7-backup-config`

**ĐÃ CÀI trên `hao` 31/10/2026** ([nhật ký](deploys/2026-10-31-v7-backup-hourly-config.md)); lượt tay đạt, giải mã và
phục hồi globals + dump trên PC thứ hai đạt; lượt timer đầu 1/11 02:50 giờ VN. Người dùng duyệt cài ngày 31/10/2026 trong
chat, gồm dump hằng ngày hai DB legacy (unit mới chạy root,
[`DEPLOY-CLAUDE-01`](decisions/deploy-claude-01.md)). Lý do (audit DevOps 31/10 #4): dump `sokhach` thiếu role, và hỏng ổ
`hao` thì unit, drop-in, env, khóa SA Google, sshd, sudoers, cấu hình PostgreSQL, Tailscale Serve chỉ còn trong trí nhớ.
Chỉ đọc: không đổi DB, role, `pg_hba`, Tailscale hay cấu hình nào.

| Mục | Chọn | Lý do |
| --- | --- | --- |
| Lệnh | `v7_backup.py config` | gom mọi thứ vào bộ nhớ rồi đổ thẳng vào `age` như `offsite`: env, khóa SA, hash mật khẩu role không có bản rõ thứ hai trên đĩa |
| Nội dung | `globals.sql` (`pg_dumpall --globals-only`), `tailscale-serve.json` (`tailscale serve status --json`), `databases/webdebit_ledger.dump` và `databases/webdebit_pilot_system.dump` (`pg_dump -Fc`), `files/…`: `CONFIG_PATHS` trong công cụ (unit/timer/path `v7-*`, `webdebit-*` và drop-in, symlink bật trong `*.wants`, `/etc/webdebit`, `/etc/webdebit-backup`, `/srv/v7/customer-name-mapping.json`, `sshd_config` + `.d`, `sudoers` + `.d`, `/etc/postgresql/18/main`, rule ufw) | đủ dựng lại máy theo runbook; không lấy trạng thái `tailscaled` (có khóa node) |
| Kiểm | `CONFIG.json` đầu gói: SHA-256 và số byte từng tệp, đích từng symlink, mẫu không khớp tệp nào (`missing`); `config-verify` đọc lại tar đã giải mã | phát hiện gói thiếu hoặc hỏng mà không cần giải nén ra `/` |
| User | root; `pg_dumpall`/`pg_dump` hạ xuống `postgres` (không nhóm phụ) để peer như mục 2 | `/etc/sudoers.d` 440 root và `/etc/webdebit` 700 `v7app`; không tạo role, không sudo mới |
| Giờ | 02:50 giờ VN, `Persistent=true` | sau bản ngày 02:40, trước `offsite` 03:00, để PC kéo 04:30/04:40 lấy cả hai |
| Nơi lưu | hộp chờ `/srv/v7-backup-offsite`, tên `v7-config-YYYYMMDD-HHMMSS.tar.age` + `.sha256`; tệp root, nhóm `<admin>` (setgid của hộp chờ), 640 | cùng kênh SFTP chỉ đọc; `offsite` và gói cấu hình xóa theo họ riêng, không đụng nhau |
| Giữ | 14 gói trên `hao`, 30 trên mỗi PC | cấu hình ít đổi; 31/10/2026 mỗi gói vài MB (phần lớn là hai DB legacy) |

`config`: chạy các lệnh trên (lệnh nào lỗi hoặc không in gì thì dừng) → gom tệp theo `CONFIG_PATHS` (thư mục lấy cả cây,
symlink giữ nguyên, không theo) → `<tên>.tar.age` rồi `.sha256` qua `.partial` → giữ 14 gói `v7-config-…` mới nhất. Journal
một dòng JSON (`ok`, `sealed`, `archive_bytes`, `files`, `links`, `missing`, `kept`, `pruned`, `free_bytes`): chỉ tên mẫu,
không nội dung. Lỗi: `ERROR: …`, mã thoát 2, không xóa gì.

### K1. Mã

Bản ghim của [B1](#b1-bản-ghim-và-thư-mục) phải từ commit có lệnh `config` (cùng file với `daily`/`offsite`); so hash rồi
mới dùng. Hộp chờ và recipient đã có từ O2.

### K2. Unit

`/etc/systemd/system/v7-backup-config.service`:

```ini
[Unit]
Description=V7 config backup: PostgreSQL globals, legacy DB dumps and hao config, age-encrypted for the PC pull (v7_backup.py config)
# Chỉ xếp thứ tự lúc khởi động; không Requires/Wants để timer không bật lại PostgreSQL đang dừng bảo trì.
After=postgresql@18-main.service tailscaled.service

[Service]
Type=oneshot
# root để đọc /etc/sudoers.d và /etc/webdebit; pg_dumpall/pg_dump chạy dưới postgres (peer).
UMask=0027
Environment=PGHOST=/var/run/postgresql PGDATABASE=postgres PGAPPNAME=v7-backup-config
ExecStart=/usr/bin/python3 -I /opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup.py config --outbox /srv/v7-backup-offsite --recipients /etc/webdebit-backup/v7-offsite.recipients --keep 14 --database webdebit_ledger --database webdebit_pilot_system
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/v7-backup-offsite
TimeoutStartSec=30min
```

`/etc/systemd/system/v7-backup-config.timer`:

```ini
[Unit]
Description=V7 config backup schedule (02:50 Vietnam time)

[Timer]
OnCalendar=*-*-* 02:50:00 Asia/Ho_Chi_Minh
Persistent=true
Unit=v7-backup-config.service

[Install]
WantedBy=timers.target
```

```bash
sudo systemd-analyze verify /etc/systemd/system/v7-backup-config.service /etc/systemd/system/v7-backup-config.timer
```

### K3. Chạy tay, bật timer

```bash
sudo systemctl daemon-reload
```

```bash
sudo systemctl start v7-backup-config.service
```

```bash
sudo journalctl -u v7-backup-config.service -n 20 --no-pager
```

Đạt khi: JSON `"ok": true`, `missing` rỗng (hoặc chỉ mẫu đã biết là chưa có trên máy), unit `status=0/SUCCESS`; trong hộp
chờ cặp `v7-config-….tar.age` + `.sha256` 640 nhóm `<admin>`; `sha256sum -c` khớp:

```bash
cd /srv/v7-backup-offsite && sha256sum -c <ban_config>.tar.age.sha256
```

```bash
sudo systemctl enable --now v7-backup-config.timer
```

### K4. Kiểm trên PC (sau khi cài và hằng tháng, cùng O5)

Kéo về như O4 (script từ commit có `config`). Trong `<restore_dir>` mới, rỗng, ngoài OneDrive và mọi checkout:

```powershell
age --decrypt -i "$env:USERPROFILE\.ssh\webdebit-v7-backup-age-key.txt" -o "<restore_dir>\<ban_config>.tar" "<pc_dir>\<ban_config>.tar.age"
```

```powershell
& "<python_dir>\python.exe" -I "<pc_tools>\v7_backup.py" config-verify --tar "<restore_dir>\<ban_config>.tar"
```

Kỳ vọng `MATCH config archive: <N> files, <M> links, <K> missing patterns`; `<K>` bằng số mẫu `missing` trong journal của
lượt đó (từ 23/11/2026 có thể gồm `command:inventory/lvm.txt` khi máy không dùng LVM). Không giải nén cả gói trên Windows (symlink, quyền
POSIX); lấy từng tệp cần bằng `tar -xf <tar> <thành_viên>`. Thử globals: PostgreSQL 18.6 Docker `--network none` như O5
nhưng **không** tạo trước ba role: `psql -X -f globals.sql` (dòng lỗi `role "postgres" already exists` là bình thường),
rồi `restore` bản dữ liệu cùng ngày; `MATCH` là globals đủ cho dump. Hai dump legacy: `pg_restore -l` liệt kê được là đọc
được. Dọn container, volume và `<restore_dir>`.

Dựng lại máy thật: chép từng tệp dưới `files/` về đúng đường dẫn, chủ và quyền theo tar (`tar -tvf`), sửa sau khi so với
máy mới; `globals.sql` chạy trước mọi `pg_restore`; Serve dựng lại bằng lệnh `tailscale serve` theo `tailscale-serve.json`.

### K5. Theo dõi và rollback

Hằng ngày: `systemctl is-failed v7-backup-config.service`; dòng cuối `pull.log` của PC có `config_newest=` của ngày đó.
Rollback: `sudo systemctl disable --now v7-backup-config.timer`, giữ các gói. Gỡ hẳn: xóa hai unit, `daemon-reload`.

Bổ sung 23/11/2026 (audit vận hành O5): `CONFIG_PATHS` thêm `/etc/webdebit-deploy.conf`, danh sách đăng nhập web
`/var/lib/webdebit-sheet-sync/access/access.json`, bộ CSV mốc sổ gốc `/srv/v7/so-goc-20261020` (máy đối soát cần),
`/var/lib/webdebit-sheet-sync/baseline-refs.json`, `/etc/fstab`, `/etc/hostname`, `/etc/hosts`, nguồn apt và crontab. Thêm
`CONFIG_INVENTORY`: bảng kê gói (`dpkg-query`, `apt-mark showmanual`), user/nhóm (`getent`, không đọc shadow), đĩa (`lsblk`,
`lvs`), unit đang bật và timer, vào `inventory/` của gói. Lệnh bảng kê lỗi hay in rỗng thì ghi `command:<tên>` vào `missing`,
không làm hỏng lượt. Cài: ghim lại `v7_backup.py` theo [B1](#b1-bản-ghim-và-thư-mục), chạy `sudo systemctl start
v7-backup-config.service`, journal có `missing` chỉ gồm mẫu đã biết. Dựng lại máy theo gói: [rebuild-hao.md](rebuild-hao.md).

Bổ sung 5/12/2026: `CONFIG_PATHS` thêm `/var/lib/webdebit-sheet-sync/nhat-ky/theo-doi*.json`, tức bảng Theo dõi việc
(`theo-doi.json`, thẻ gõ tay không có nguồn nào khác) và bản hỏng API đã giữ lại (`theo-doi.hong-<giờ>.json`). Ảnh và bản thử
của thẻ (`theo-doi-tep/`) không vào gói. Cài: ghim lại `v7_backup.py` theo [B1](#b1-bản-ghim-và-thư-mục).

Bổ sung 8/12/2026 ([`WAL-PITR-01`](decisions/wal-pitr-01.md), ĐỀ XUẤT): `CONFIG_PATHS` thêm `/etc/pgbackrest.conf` (khóa kho R2
và mật khẩu mã hóa kho pgBackRest); chưa cài pgBackRest thì nằm ở `missing`. Cài: ghim lại `v7_backup.py` theo [B1](#b1-bản-ghim-và-thư-mục).

Còn mở:
- Gói có hash mật khẩu role và khóa SA Google: ai có khóa age là có cả hai. Đổi khóa age theo O6; xoay khóa SA theo audit #18.
- Danh sách `CONFIG_PATHS` nằm trong công cụ: thêm unit/cấu hình mới ngoài các mẫu trên thì sửa danh sách, ghim lại (B1).
- Lượt lỗi có cảnh báo qua máy canh (timer `v7-backup-config`, nhóm sao lưu) từ 18/11/2026.

Map kiểm: lệnh trên → `v7_backup.config/collect/config_members/verify_config` → `tests/test_v7_backup_config.py` (lệnh và
`age` giả; vòng `age` thật khi máy có `age`), `v7_offsite_pull` họ `v7-config-…` → `tests/test_v7_offsite_pull.py`; cả hai
trong `npm run check`. Không chứng minh chạy root, peer của `pg_dumpall`, `tailscale` hay systemd trên `hao`.

## Lưu WAL liên tục — pgBackRest (WAL-PITR-01)

Quyết định: [`WAL-PITR-01`](decisions/wal-pitr-01.md) (kho trên máy ĐÃ CÀI trên `hao` 9/12/2026, [nhật ký](deploys/2026-12-09-luu-wal.md); kho R2 ĐÃ CÀI 10/12/2026, [nhật ký](deploys/2026-12-10-wal-r2.md)); spec: [v7-wal-pitr](../specs/v7-wal-pitr.md). Thêm cạnh các sao
lưu ở trên, không thay. PostgreSQL đẩy từng đoạn WAL ra hai kho (kho 1 `/srv/pgbackrest`, kho 2 Cloudflare R2 mã hóa trên `hao`; số theo cấu hình thật trên `hao`),
timer chụp bản nền mỗi đêm; phục hồi được về bất kỳ thời điểm nào trong khoảng 2 tuần. Diễn tập trước trên PC có Docker (S3 giả,
dữ liệu giả; dòng cuối `XONG: mọi bước đạt`):

```bash
bash cong-no-web-handoff/tools/rehearse_wal_pitr.sh
```

**Dừng trước khi làm, không tự làm:** (1) người dùng đồng ý đưa bản đã mã hóa lên R2; (2) người dùng tự tạo bucket `<bucket>` và
khóa API chỉ đọc/ghi bucket đó, tự điền khóa và mật khẩu mã hóa vào `/etc/pgbackrest.conf` ở L2, không gửi qua chat; (3) L3 khởi
động lại PostgreSQL: xin lượt ở phiên điều phối, ngoài giờ nhập. Nhật ký trong `deploys/`. Trước L3 chạy bản ngày tay
(`sudo systemctl start v7-backup-daily.service`, xem `journalctl -u v7-backup-daily -n 1 -o cat`) và chép `/etc/postgresql/18/main`
vào `<evidence_dir>`. Người dùng chưa đồng ý cloud thì cài một kho trên máy: ở L2 bỏ mọi dòng `repo2-*` (chống xóa nhầm, không chống hỏng
ổ); ở L4 chỉ một lệnh backup (`--repo=1`), `ExecStart` của timer bỏ vòng `for`.

Đợt cài 9/12/2026 (phiên điều phối duyệt thay người dùng, xem bổ sung của [`WAL-PITR-01`](decisions/wal-pitr-01.md)): chỉ kho trên
máy như trên; cùng lần khởi động lại ở L3 nâng `max_connections` 20 → 30 bằng `conf.d/webdebit-ket-noi.conf`. Thêm kho R2 sau này
(người dùng đồng ý và tự điền khóa) không cần khởi động lại PostgreSQL: thêm `repo2-*` theo L2, `stanza-create`, bản full vào kho
mới, timer lặp `for repo in 1 2`. Đã làm 10/12/2026 ([nhật ký](deploys/2026-12-10-wal-r2.md)): người dùng dán khóa vào script
trên `hao` (không qua chat), mật khẩu mã hóa sinh trên `hao`; script trả cấu hình về bản trước nếu `stanza-create` hay `check` lỗi.

### L1. Gói và thư mục

```bash
sudo apt-get install -y pgbackrest
pgbackrest version                       # 2.58 trở lên (Ubuntu 26.04 universe)
sudo install -d -o postgres -g postgres -m 750 /srv/pgbackrest /var/spool/pgbackrest /var/log/pgbackrest
sudo install -d -o postgres -g v7app -m 750 /var/lib/webdebit-wal
```

`/var/lib/webdebit-wal` để máy canh (`v7app`, qua nhóm) đọc file trạng thái; script ghi file 644.

### L2. Cấu hình (người dùng điền phần bí mật)

`/etc/pgbackrest.conf`, `root:postgres` 640 (gói cài sẵn một file mẫu, ghi đè). Mật khẩu mã hóa người dùng tự sinh
(`openssl rand -base64 48`) và lưu vào trình quản lý mật khẩu trước khi dùng; mất nó là mất kho 2 (R2). Gói cấu hình `v7-config` mang
file này từ lần chạy kế (ghim lại `v7_backup.py` theo [B1](#b1-bản-ghim-và-thư-mục)).

```ini
[global]
repo1-type=posix
repo1-path=/srv/pgbackrest
repo1-retention-full=2
repo2-type=s3
repo2-path=/webdebit
repo2-s3-bucket=<bucket>
repo2-s3-endpoint=<account_id>.r2.cloudflarestorage.com
repo2-s3-region=auto
repo2-s3-uri-style=path
repo2-s3-key=<người dùng điền>
repo2-s3-key-secret=<người dùng điền>
repo2-cipher-type=aes-256-cbc
repo2-cipher-pass=<người dùng điền>
repo2-retention-full=2
compress-type=zst
archive-async=y
spool-path=/var/spool/pgbackrest
archive-push-queue-max=4GiB
process-max=1
start-fast=y
log-level-console=warn
log-level-file=info

[main]
pg1-path=/var/lib/postgresql/18/main
```

`archive-push-queue-max=4GiB`: kho không tới được lâu thì pgBackRest bỏ WAL cũ (chuỗi có lỗ, máy canh đã báo từ trước) thay vì
làm đầy ổ và dừng PostgreSQL. Sau khi người dùng điền, chỉ kiểm bằng lệnh, không mở file.

### L3. Bật lưu WAL (khởi động lại PostgreSQL; xin lượt, ngoài giờ nhập)

```bash
sudo -u postgres psql -XAtc "SHOW wal_level"           # replica (đo 8/12/2026); minimal thì dừng
printf '%s\n' "archive_mode = on" "archive_command = 'pgbackrest --stanza=main archive-push %p'" "archive_timeout = 300" | sudo tee /etc/postgresql/18/main/conf.d/wal-archive.conf
sudo systemctl restart postgresql@18-main
sudo -u postgres psql -XAtc "SHOW archive_mode"         # on
sudo -u postgres pgbackrest --stanza=main stanza-create
sudo -u postgres pgbackrest --stanza=main check
```

Web trả lỗi vài giây lúc khởi động lại. Giữa lúc khởi động lại và `stanza-create` lệnh đẩy WAL lỗi, WAL chờ trong `pg_wal`;
`failed_count` của `pg_stat_archiver` lớn hơn 0 lúc này là bình thường. **Đạt khi** `check` in không lỗi và
`SELECT last_archived_wal, last_failed_time < last_archived_time FROM pg_stat_archiver` có tên đoạn và `t`.

### L4. Bản nền đầu, script trạng thái, timer

```bash
sudo -u postgres pgbackrest --stanza=main --repo=1 --type=full backup
sudo -u postgres pgbackrest --stanza=main --repo=2 --type=full backup
sudo -u postgres pgbackrest --stanza=main info
```

Script trạng thái không nằm trong gói release: chép từ PC như migration (`git show origin/main:cong-no-web-handoff/tools/webdebit-wal-status.sh`
qua `scp`, so SHA-256 hai đầu), rồi `sudo install -o root -g root -m 755 <file> /usr/local/sbin/webdebit-wal-status`.

`/etc/systemd/system/webdebit-pgbackrest-full.service` (bản `-diff` giống hệt, thay `full` bằng `diff` ở hai chỗ):

```ini
[Unit]
Description=pgBackRest bản nền full ra hai kho (WAL-PITR-01)
After=postgresql.service

[Service]
Type=oneshot
User=postgres
Group=postgres
Nice=10
IOSchedulingClass=idle
ExecStart=/bin/sh -c 'rc=0; for repo in 1 2; do /usr/bin/pgbackrest --stanza=main --repo=$repo --type=full backup || rc=1; done; exit $rc'
```

`/etc/systemd/system/webdebit-pgbackrest-full.timer` (`-diff.timer`: `OnCalendar=Mon..Sat *-*-* 04:00:00 Asia/Ho_Chi_Minh`; `hao` chạy giờ UTC nên phải ghi múi; 04:00 sau sao lưu
Vaultwarden 03:30 cùng ổ, trước lượt PC kéo 04:30):

```ini
[Unit]
Description=pgBackRest bản nền full Chủ nhật 04:00 (WAL-PITR-01)

[Timer]
OnCalendar=Sun *-*-* 04:00:00 Asia/Ho_Chi_Minh
Persistent=true

[Install]
WantedBy=timers.target
```

`/etc/systemd/system/webdebit-wal-status.service` và `.timer`:

```ini
[Unit]
Description=Ghi trạng thái lưu WAL cho máy canh (WAL-PITR-01)
After=postgresql.service

[Service]
Type=oneshot
User=postgres
Group=postgres
ExecStart=/usr/local/sbin/webdebit-wal-status
```

```ini
[Unit]
Description=Trạng thái lưu WAL 15 phút một lần (WAL-PITR-01)

[Timer]
OnBootSec=5min
OnUnitActiveSec=15min

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now webdebit-pgbackrest-full.timer webdebit-pgbackrest-diff.timer webdebit-wal-status.timer
sudo systemctl start webdebit-wal-status.service
ls -l /var/lib/webdebit-wal                         # archiver.json, info.json, 644
sudo -u v7app python3 -B /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_watchdog.py --dry-run
```

**Đạt khi** `--dry-run` không có dòng nào về lưu WAL hay kho bản nền. Ba unit theo mẫu `webdebit-*` nên đã vào gói cấu hình.
Máy canh ([spec](../specs/v7-canh-bao.md), nhóm sao lưu) báo khi: `archive_mode` tắt; đẩy lỗi quá 30 phút; chậm từ 8 đoạn
(128 MB); kho báo lỗi hay chưa có bản nền; bản nền mới nhất của một kho quá 26 giờ hay lỗi checksum; file trạng thái cũ quá 1
giờ (timer dừng, hay `pgbackrest info` không tới được kho).

### L5. Phục hồi về một thời điểm

Không phục hồi đè `hao` đang chạy để lấy lại vài dòng: phục hồi ra máy hay cụm khác rồi chép. PITR đưa **cả cụm** về thời điểm đó.

- **Dựng lại `hao` trên máy mới** ([rebuild-hao.md](rebuild-hao.md), nhánh PITR): cài PostgreSQL 18 và pgBackRest, đặt
  `/etc/pgbackrest.conf` từ gói cấu hình, rồi trên cụm trống (`sudo systemctl stop postgresql@18-main`, làm trống
  `/var/lib/postgresql/18/main`):

  ```bash
  sudo -u postgres pgbackrest --stanza=main --repo=2 restore                       # kho R2; tới cuối WAL đã đẩy
  sudo -u postgres pgbackrest --stanza=main --repo=2 --type=time "--target=2026-12-20 10:15:00+07" --target-action=promote restore
  sudo systemctl start postgresql@18-main
  ```

  Còn đọc được ổ cũ thì dùng `--repo=1` (nhanh, không tải). Sau khi lên: `SELECT pg_is_in_recovery()` là `f`, chạy checker sau
  triển khai như rebuild-hao.md. Bật lại lưu WAL (L3) khi máy mới thay hẳn `hao`: cụm mới chạy timeline mới cùng stanza.
- **Lấy lại dữ liệu xóa nhầm:** phục hồi vào PostgreSQL 18 khác (PC trong Docker như `tools/rehearse_wal_pitr.sh`, hoặc cụm thứ
  hai trên `hao` với `--pg1-path` khác và cổng khác, không bật lưu WAL ở cụm đó) với `--type=time`, rồi chép bảng hay dòng cần
  bằng `pg_dump --table`/`COPY`. Ghi nhật ký, đối soát tổng khách sau khi chép.
  Cụm thứ hai cần `postgresql.conf`, `pg_hba.conf` riêng trong thư mục dữ liệu (Debian để bản thật ở `/etc`), `archive_mode = off`,
  và `max_connections` không thấp hơn cụm thật (30; thấp hơn thì cụm đang phục hồi không khởi động). Làm mẫu: script thử phục hồi
  từ R2 ngày 10/12/2026 ([nhật ký](deploys/2026-12-10-wal-r2.md)).

### L6. Theo dõi và rollback

Hằng tuần: `sudo -u postgres pgbackrest --stanza=main info` có bản full trong 7 ngày ở cả hai kho; hằng tháng
`sudo -u postgres pgbackrest --stanza=main --repo=2 verify` (kho R2). Rollback (cần khởi động lại, xin lượt như L3):
`sudo rm /etc/postgresql/18/main/conf.d/wal-archive.conf && sudo systemctl restart postgresql@18-main`, rồi
`sudo systemctl disable --now webdebit-pgbackrest-full.timer webdebit-pgbackrest-diff.timer webdebit-wal-status.timer` và xóa
`/var/lib/webdebit-wal` (thư mục không có thì máy canh im). Kho giữ nguyên tới khi người dùng xóa bucket.

Map kiểm: `v7_wal_watch.check` → `tests/test_v7_wal_watch.py` (khuôn `pgbackrest info --output=json` và `pg_stat_archiver` đo
trong diễn tập); nối vào máy canh → `tests/test_v7_watchdog.py`; `/etc/pgbackrest.conf` trong gói cấu hình →
`tests/test_v7_backup_config.py`; cả ba trong `npm run check`. `tools/rehearse_wal_pitr.sh` chứng minh pgBackRest, S3 mã hóa,
PITR, script trạng thái và máy canh với nhau trong Docker; không chứng minh R2 thật, systemd hay `hao`: phần đó ở nhật ký cài.

## Đối soát cuối tháng — mốc xét chuyển hẳn (SONG-SONG-01)

**Đã gỡ 10/12/2026** (đợt 2 của [gỡ mã theo Sheet sổ nợ](../specs/go-ma-theo-sheet-so-no.md)): `v7_sheet_export_xlsx.py` và `v7_cutover_audit.py` đã xóa; lượt audit cuối chạy 10/12/2026 ([nhật ký](deploys/2026-12-10-audit-chuyen-han-thang-11.md)). Lệnh dưới là lịch sử.

Theo [`SONG-SONG-01`](decisions/song-song-01.md), chỉ chuyển hẳn sang web sau ít nhất một lần cuối tháng Sheet và web khớp tổng từng khách. Chạy sau khi người nhập đã dán hết thay đổi tháng đó lên web và cả hai bên ngừng nhập. Claude chạy được toàn bộ, chỉ đọc, không ghi Sheet hay DB. Kết quả có tên khách và số tiền nên nằm ngoài Git: bản tải xlsx trong `captures/<ngày>-doi-soat-cuoi-thang/`, còn thư mục `--out` của bước 2 và 3 phải ở ngoài `D:\webdebit\` (ví dụ `D:\doi-soat\<ngày>\`), vì `D:\webdebit\` có `.git` bao ngoài và hai công cụ từ chối ghi vào thư mục nằm trong một Git.

1. **Tải sổ gốc trên `hao`** (user `v7app`, cùng env với runner giá):
   ```text
   sudo systemd-run --quiet --wait --pipe --collect -p User=v7app -p Group=v7app \
     -p EnvironmentFile=/etc/webdebit/sheet-sync.env -p EnvironmentFile=/etc/webdebit/sheet-prices.env \
     -p ProtectHome=true /usr/bin/python3 <current>/cong-no-web-handoff/tools/v7_sheet_export_xlsx.py \
     --output /var/lib/webdebit-sheet-sync/export/so-goc-<ngày>.xlsx
   ```
   Chép về máy làm việc (`sudo cat … > captures/…/source-google-export.xlsx`), so sha256 với dòng in ra, rồi xóa file trên `hao`.
2. **Làm sạch:** `v7_export_clean.py --xlsx <xlsx> --out <captures>/clean`. Mã 2 kèm `held_customers` nghĩa là có khách dữ liệu lỗi trên Sheet. Chạy lại với `--hold-out` vào thư mục mới: phần còn lại vẫn đối soát được, còn tên và lý do khách bị giữ ghi ở `held.csv`. Bản `--hold-out` không nạp được (`CLEAN_HAS_HELD_CUSTOMERS`).
3. **Đối soát tổng:** `v7_reconcile_sheet.py --api https://<serve_fqdn>:<serve_port> --serve-host <serve_fqdn>:<serve_port> --sheet-dir <clean> --out <captures>/ket-qua --totals-only --brief`. Trên máy Windows, Python có thể báo chứng chỉ "has expired" dù chứng chỉ của `hao` còn hạn: kho gốc của Windows giữ một chứng chỉ trung gian cũ. Khi đó đặt `SSL_CERT_FILE` trỏ tới bộ CA của Git (`C:\Program Files\Git\usr\ssl\certs\ca-bundle.crt`). Chạy khoảng 3 phút cho 236 khách.

4. **Audit trước chuyển hẳn** (chỉ đọc, cùng bản tải ở bước 1): `v7_cutover_audit.py --api … --serve-host … --xlsx <xlsx> --reconcile <reconcile.json> --since <ngày đầu tháng> --until <hôm nay> --out <thư mục mới ngoài Git>`. `reconcile.json` chép từ `/var/lib/webdebit-sheet-sync/` trên `hao`. So từng dòng và từng tháng, tab TONG với các tab khách, lệnh máy đã ghi, thao tác đã có người làm. Mã thoát 1 là còn mục tiền phải có người xem, đọc `bao-cao.txt`. Danh mục và cách ghi kết quả: [checklist chuyển hẳn](chuyen-han-checklist.md).

**Đạt** khi `DOI SOAT: DAT`: mọi khách `KHOP`, không còn `held.csv`. Khác thì với từng khách lệch, so tháng trong `clean_months.csv` với `/api/v7/ledger`: chênh nằm ở phát sinh hay đã thu, tháng nào. Sửa phía sai (thường là thay đổi trên Sheet chưa dán lên web), rồi chạy lại từ bước 1. Ghi kết luận của mỗi lần cuối tháng vào nhật ký `docs/deploys/` (chỉ số đếm, không tên hay tiền).

## 7. Rollback theo mức

### A — dừng đường truy cập

Mục đích: ngừng phục vụ, giữ dữ liệu để điều tra. Ai: admin hệ thống. Đạt: unit inactive,
route riêng biến mất, port API hết listener. Dừng: không xác định được route thuộc task thì không gỡ route khác.
Thời gian: chưa đo, không mô phỏng systemd/Serve bằng Docker.

```bash
sudo tailscale serve --https=<serve_port> off
```

```bash
sudo systemctl disable --now <unit>.service
```

```bash
sudo systemctl is-active <unit>.service
```

```bash
sudo tailscale serve status --json
```

```bash
sudo ss -ltnp
```

### B — xóa V7, giữ legacy

Mục đích: trở về trước provision. Ai: admin DB/hệ thống, sau A và sau khi lưu hồ sơ V7 cần giữ.
Xóa DB V7 mất dữ liệu V7; chỉ chạy khi người dùng đã chọn rollback mức B.
Đạt: DB/roles V7 hết, config/unit đã gỡ, legacy counts khớp. Dừng: dependencies/phiên DB còn mở;
không `DROP OWNED`/CASCADE rộng. Thời gian: chưa đo, `rollback_B.seconds` chỉ đo phần DB.

```bash
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -d postgres -c 'DROP DATABASE <db_v7>;'
```

```bash
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -d postgres -c 'DROP ROLE v7_app; DROP ROLE <loader_role>; DROP ROLE sokhach_app; DROP ROLE sokhach_reader; DROP ROLE sokhach_owner;'
```

Gỡ đúng hai dòng peer và hai map thêm ở bước 3, so với bản sao cấu hình; không chép đè thay đổi
của người khác. Gỡ đúng unit đã tạo, không xóa thư mục release/backup.

```bash
sudo rm -- <systemd_unit_dir>/<unit>.service
```

```bash
sudo systemctl daemon-reload
```

```bash
sudo systemctl reload <postgres_unit>
```

```bash
sudo -u postgres psql -X -At -v ON_ERROR_STOP=1 -h /var/run/postgresql -d postgres -c "SELECT count(*) FROM pg_database WHERE datname='<db_v7>'; SELECT count(*) FROM pg_roles WHERE rolname ~ '^(sokhach_|v7_)' OR rolname='<loader_role>';"
```

Hai count phải 0; kiểm config hết map/rule task, unit not-found, rồi chạy lại exact counts/diff bước 6.

### C — sự cố legacy (không được xảy ra)

Mục đích: kiểm khả năng phục hồi khi `webdebit_ledger` lệch baseline. Ai: admin DB + người dùng,
gate khẩn cấp riêng. Đạt: hash dump đúng, restore DB tạm khớp baseline và đã xóa DB tạm.
Dừng: mọi lỗi hash/restore/count; không tự ghi đè `webdebit_ledger` hay restore globals toàn cluster.
Thời gian: chưa đo, `rollback_C.seconds` chỉ restore thử.

```bash
sha256sum -c <evidence_dir>/backup.sha256
```

Lặp đầy đủ create/restore/count/diff/drop DB tạm bước 2. Giữ bản lệch và log trước khi phục hồi thật.
Việc thay DB đang phục vụ cần kế hoạch outage/backup hiện trạng/duyệt riêng, không tự động hóa ở runbook này.

Nếu người dùng chọn phục hồi thật mức C: dừng `<legacy_viewer_unit>`, bảo đảm không còn phiên DB,
lưu dump hiện trạng lệch trước; giữ DB lệch bằng đổi tên thay vì xóa. `<quarantine_db>` chưa tồn tại.
Các lệnh dưới đây chỉ cho sự cố này, **không chạy trong triển khai bình thường hoặc tổng duyệt**:

```bash
sudo systemctl stop <legacy_viewer_unit>
```

```bash
sudo -u postgres pg_dump -h /var/run/postgresql -U postgres -Fc webdebit_ledger > <backup_dir>/incident.dump
```

```bash
sudo -u postgres psql -X -At -h /var/run/postgresql -d postgres -c "SELECT count(*) FROM pg_stat_activity WHERE datname='webdebit_ledger';"
```

Count phải 0; không terminate phiên của người khác một cách tự động.

```bash
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -d postgres -c 'ALTER DATABASE webdebit_ledger RENAME TO <quarantine_db>;'
```

```bash
sudo -u postgres createdb -h /var/run/postgresql webdebit_ledger
```

```bash
sudo -u postgres pg_restore -h /var/run/postgresql -U postgres --exit-on-error --single-transaction -d webdebit_ledger < <backup_dir>/ledger.dump
```

Admin khôi phục owner/ACL/thiết lập DB từ globals và hồ sơ bước 1 đã review, không nạp globals toàn cluster.
Chạy lại counts/diff bước 6, kiểm quyền kết nối viewer và kiểm chỉ đọc viewer trước mở dịch vụ.
Nếu restore lỗi, giữ cả DB mới lẫn DB cách ly, không đổi tên ngược khi chưa xử lý dependencies.

```bash
sudo systemctl start <legacy_viewer_unit>
```

```bash
sudo systemctl is-active <legacy_viewer_unit>
```

Chỉ start sau count/ACL/read đạt. Không xóa `<quarantine_db>` trong đợt xử lý.

## 8. Tổng duyệt, lệnh khung và điểm dừng

Chỉ tổng duyệt Docker với API loopback giả (không chứng minh Serve), template cũ giữ riêng:

```bash
python <release>/cong-no-web-handoff/tools/v7_reconcile_sheet.py --api http://127.0.0.1:<port> --sheet-dir <clean_dir> --out <new_outside_repo_dir> --brief
```

`rehearse_v7_deploy.py` dùng ảnh PostgreSQL ghim digest của harness, volume có label/run-id, `--network none`,
không host mount/port publish. Chỉ xóa tài nguyên trùng ID/name/labels/volume; không chạm container có sẵn.
Giả lập legacy từ `pg_ledger_schema.sql` với vài dòng GIẢ; socket trong container; host API dùng
`PsqlDirect(psql_command=["docker","exec","-i",<container>,"psql"])` và dev actor loopback.
Không chứng minh peer/systemd/Tailscale. Mặc định tạo clean GIẢ, `--from-clean` chỉ đọc đường dẫn được cấp;
stdout/JSON không tên khách/tiền/đường dẫn nguồn. File đối soát chi tiết ở temp ngoài repo và được dọn.
Không chạy script này trong sandbox Codex; runner ngoài sandbox/CI chịu trách nhiệm Docker.

```bash
python cong-no-web-handoff/tools/rehearse_v7_deploy.py --list
```

```bash
python cong-no-web-handoff/tools/rehearse_v7_deploy.py --strict --report <outside_repo_report>.json
```

```bash
python cong-no-web-handoff/tools/rehearse_v7_deploy.py --from-clean <clean_dir> --strict --report <outside_repo_report>.json
```

| Thứ tự / mục đích | Kiểm / bằng chứng | Thời gian / dừng an toàn |
| --- | --- | --- |
| 0 Gate/revision/hash | CI đúng commit, hash git show | Chưa đo; trước ghi |
| 1 Preflight | version/socket/no TCP/disk/roles/exact counts | `preflight.seconds`, chưa chạy; trước backup |
| 2 Backup/restore thử | dump/globals/list/hash, restore counts | `backup_restore.seconds`, chưa chạy; trước provision |
| 3 Provision/check | schema/hàm/roles/CONNECT/checker | `provision.seconds`, chưa chạy; rollback B khi lỗi |
| 4 Plan/apply | manifest hash/count, empty target, active openings | `load.seconds`, chưa chạy; không retry mù |
| 5–6 Host API/GET/reconcile | `DOI SOAT: DAT`, legacy nguyên count | `api_reconcile.seconds`, chưa chạy; rollback A |
| Chỉ Docker: thu/hủy/cấn | một phiếu, hủy có lý do, một cấn trên khách đã nạp | `receipt_void_offset.seconds`, chưa chạy |
| 7B Rollback | DB/roles V7 hết, legacy counts khớp | `rollback_B.seconds`, chưa chạy |
| 7C Restore thử | hash + count backup, xóa DB tạm | `rollback_C.seconds`, chưa chạy |

Unittest so nguyên văn mọi template `COMMANDS` với tài liệu; template chuyển vào container bằng
`docker exec -i`, SQL file truyền stdin, dump binary truyền bytes. Các template không tự chạy:

```text
CREATE DATABASE <db_v7>;
```

```text
DROP DATABASE <db_v7>;
```

```text
pg_restore --list
```

```text
pg_restore -h /var/run/postgresql -U postgres --exit-on-error --single-transaction -d <restore_db>
```

```text
psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d <db_v7> -f <release>/specs/v7-backend/schema-draft.sql
```

```text
psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d <db_v7> -f <release>/cong-no-web-handoff/tools/v7_backend_functions.sql
```

```text
psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d <db_v7> -v db_v7=<db_v7> -v loader_role=<loader_role> -v manifest=<release>/cong-no-web-handoff/tools/v7_catalog_manifest.json -f <release>/cong-no-web-handoff/tools/v7_post_deploy_check.sql
```

CÒN MỞ: peer/pg_hba thật (container dùng trust); dung lượng thật và thời gian restore;
backup định kỳ V7 (mẫu timer, retention, phục hồi thử hằng tháng ở mục [Backup hằng ngày](#backup-hằng-ngày--timer-v7-backup-daily); đã cài 29/10/2026; bản sao ra PC ở mục [Bản sao ngoài máy](#bản-sao-ngoài-máy--timer-v7-backup-offsite), đã cài 29/10/2026); quyền người chạy, route Serve và kiểm
danh tính. Chính sách ai xem Lịch sử đã chốt V7-CSM, việc triển khai/quyền truy cập backup vẫn cần kiểm.
Đường Host/Origin/asset và allowlist HTTPS đối soát có regression test dữ liệu giả
(`test_v7_ledger_api.py`, `test_v7_reconcile_sheet.py`); không chứng minh Serve live.
CÒN MỞ: kiểm hai actor khác nhau cần hai tài khoản tailnet (hiện chỉ một); kiểm
systemd/Serve/GET/đối soát thực tế ở bước 5–6 sau deploy riêng. Tiến trình cục bộ trên
hao vẫn gọi được loopback và nằm trong ranh giới tin cậy Serve của V7-ID bản thử.
Gate V7-CSM chưa triển khai vẫn cần điều phối; không báo sẵn sàng production từ CI xanh.

## Giao diện sửa/xóa tại ô — chỉ đổi release app (ĐÃ CHẠY trên hao 22/10/2026)

**Đã triển khai 22/10/2026** (commit `a72712b`, PR #71, CI xanh đúng SHA sau khi chạy lại job
`postgres-v7-grants-direct` lỗi hạ tầng "database system is starting up"). Chỉ đổi 4 file
`cong-no-web-handoff/preview/so-khach-v7-*` (giao diện nối 4 route NHAP-SHEET-01 đã có từ đợt trước);
không migration, không đổi API/SQL. Trình tự: backup `webdebit_v7` và restore thử vào DB mới
(số dư từng khách khớp); gói release mới từ `git archive` đúng commit, kiểm hash; diff với release
đang chạy chỉ có các file preview dự kiến; đổi đường dẫn release trong unit, `daemon-reload`, restart.
Đạt: service active chạy từ release mới, checker OK (236 khách, 877 kỳ), số dư 236/236 khách không đổi,
không có event/chuyến/phiếu mới, trang live tải giao diện mới. Không ghi thử trên sổ thật nên
**chưa kiểm** sửa/xóa qua giao diện với dữ liệu thật. Rollback: trả đường dẫn release cũ trong unit
(bản unit trước lưu ở thư mục evidence), `daemon-reload`, restart; DB không cần restore.

## Ghi giá từ Sheet — đổi release app và thêm runner bản chụp giá

**Đã gỡ 11/12/2026** (đợt 3 của [gỡ mã theo Sheet sổ nợ](../specs/go-ma-theo-sheet-so-no.md)): `v7_price_snapshot.py` và hàng chờ giá đã xóa; unit `webdebit-sheet-prices` vẫn `mask` tới đợt 5. Mục giữ làm lịch sử.

Phạm vi: PR FinanceBullkk/webdebit#109, spec [`specs/v7-price-queue.md`](../specs/v7-price-queue.md). Soạn 27/10/2026.

**ĐÃ TRIỂN KHAI trên `hao` tối 27/10/2026.** Kiểm chỉ đọc lúc 11:41 ngày 28/10/2026 (giờ VN), bằng `systemctl`, `journalctl` và `ls` trên `hao`:
- Release V7 `current` trỏ tới `522556f` (commit merge #109), đổi lúc 23:54 ngày 27/10 (giờ VN). `v7-ledger-api.service` đang chạy.
- `webdebit-sheet-prices.timer` bật, `OnCalendar=*:0/15`, `RandomizedDelaySec=60`, `Persistent=true`: cùng nhịp 15 phút với `webdebit-sheet-sync.timer`. Runner chạy từ `current`, chỉ đọc Sheet qua Sheets API.
- `prices.json` mode 600, chủ `v7app`, cùng thư mục với `snapshot.json`; cập nhật mỗi lượt.
- Log runner: lúc cài có vài lượt lỗi và một lượt `row_count` 0, sau đó 40 lượt liên tiếp `"ok": true` từ 00:28 ngày 28/10 (giờ VN), mỗi lượt 10.358 dòng, khoảng 21 giây.
- Người dùng thấy trên sổ khách nút "Ghi N giá từ Sheet" và dòng vàng "giá Sheet / chưa tính" (ảnh chụp trong chat 28/10/2026).

**Chưa kiểm trong lần đối chiếu này:** bằng chứng P2 (backup), P4 (so bản chụp API với `.xlsx` cùng thời điểm) và lần ghi thật đầu tiên ở P5 không có trong repo; kiểm ở thư mục bằng chứng ngoài Git. Các bước dưới giữ làm hồ sơ và để làm lại khi cần.
- **Không migration, không đổi schema hay hàm SQL.** Ghi giá đi qua `edit_trip_price` và `edit_legacy_trip` đã có trên `hao`.
- Thêm route `GET /api/v7/ledger` → `sheet_prices` và `POST /api/v7/sheet/prices`.
- Thêm một runner chỉ đọc Sheet, ghi file `prices.json`.

Ai làm: admin trên `hao`; chủ nghiệp vụ cho phép từng mốc (P1–P5).

**Vì sao không dùng luồng tự triển khai:** diff có `cong-no-web-handoff/tools/v7_load_real_copy.py`. Bộ lọc của `deploy-hao.yml` gặp `tools/v7_load*` thì **dừng** ([hao-auto-deploy](hao-auto-deploy.md#phạm-vi-và-những-gì-bị-chặn)), nên làm tay như mục "Giao diện sửa/xóa tại ô". Thay đổi trong loader chỉ tách `scan_tabs` khỏi `scan_workbook`, hành vi giữ nguyên: test nạp thật vẫn xanh. Không chạy lại nạp mốc.

**Thứ tự với PR #107:** hai PR ghép không xung đột (kiểm 27/10 bằng `git merge-tree`). #107 có migration `2026-10-27-v7-sheet-conflict-date-booking.sql`, nên đi theo trình tự nâng DB (backup, chạy trên bản sao, rồi DB thật). Nếu triển khai cùng đợt thì chạy #107 trước, rồi đổi release lên SHA `main` chứa cả hai.

### P1. Gate trước khi đụng `hao`

- #109 đã merge; `Tests` xanh trên đúng SHA `main` sẽ triển khai.
- Đã có quyết định chủ nghiệp vụ cho mở đường ghi mới (nút "Ghi N giá").
- Ghi SHA, giờ bắt đầu và người chạy vào thư mục bằng chứng `<evidence_dir>` (ngoài Git).

### P2. Backup trước, dù release không đổi DB

Lý do: từ lúc nút xuất hiện, người dùng có thể ghi giá thật. Dùng đúng lệnh backup và restore thử ở [mục 2](#2-backup-toàn-phần-trước-mọi-ghi-dbcấu-hình). Đạt khi số dư 236 khách của bản restore khớp bản đang chạy.

### P3. Đổi release app

Như mục "Giao diện sửa/xóa tại ô":
1. Gói `git archive <sha>`, kiểm hash.
2. Diff với release đang chạy chỉ được có các file dưới đây. Có file khác thì **dừng**.
   - `cong-no-web-handoff/web/v7_ledger_api.py`, `web/v7_price_queue.py`
   - `cong-no-web-handoff/preview/so-khach-v7-{ui,model}.js`, `so-khach-v7-live.html`
   - `cong-no-web-handoff/tools/v7_{price_match,price_snapshot,sheets_api_reader,load_real_copy}.py`
   - test, spec, mockup
3. Đặt symlink `CURRENT_LINK` sang release mới, ghi `.release-sha` = SHA.
4. `sudo systemctl restart <unit>`.

Chưa có `prices.json` thì sổ vẫn đọc bình thường: `sheet_prices.unavailable = true`, không hiện nút.

Kiểm chỉ đọc qua URL Serve, **không bấm ghi**:
- `GET /api/v7/customers` trả 200.
- `GET /api/v7/ledger?customer=<id>` có khóa `sheet_prices` với `unavailable: true`.
- Checker sau triển khai OK; số dư từng khách không đổi so với P2.

### P4. Runner bản chụp giá

Chạy cùng OS user, cùng file biến môi trường và cùng tài khoản dịch vụ với runner đồng bộ chuyến hiện có (`sheet_sync_runner.py`, chỉ `spreadsheets.readonly`). Không xin thêm quyền Google.

File do runner ghi có mode 600, nên API phải đọc được bằng chính user đó. Dùng đúng cách đã làm cho `snapshot.json`: cùng thư mục `/var/lib/webdebit-sheet-sync/`.

| Biến | Giá trị | Ghi chú |
| --- | --- | --- |
| `WEBDEBIT_SHEET_ID` | ID Sheet sổ chính | đã có trong env của runner đồng bộ; không ghi vào repo |
| `WEBDEBIT_GOOGLE_CREDENTIALS` | đường dẫn JSON tài khoản dịch vụ | đã có; mode 600 |
| `WEBDEBIT_PRICE_SNAPSHOT_PATH` | `/var/lib/webdebit-sheet-sync/prices.json` | runner và API cùng mặc định này; chỉ đặt nếu đổi chỗ, khi đó đặt ở **cả hai** unit |

Mẫu `webdebit-sheet-prices.service`:

```ini
[Unit]
Description=V7 Sheet price snapshot (read-only Sheets API)
After=network-online.target tailscaled.service
Wants=network-online.target

[Service]
Type=oneshot
User=<os_user_sheet_sync>
EnvironmentFile=<env_file_sheet_sync>
WorkingDirectory=<current_link>
ExecStart=<python> <current_link>/cong-no-web-handoff/tools/v7_price_snapshot.py --output /var/lib/webdebit-sheet-sync/prices.json
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/webdebit-sheet-sync
TimeoutStartSec=300
```

Mẫu `webdebit-sheet-prices.timer`:

```ini
[Unit]
Description=V7 Sheet price snapshot schedule

[Timer]
OnCalendar=*:0/15
RandomizedDelaySec=60
Persistent=true

[Install]
WantedBy=timers.target
```

- Nhịp chạy lấy theo timer đồng bộ chuyến hiện có (15 phút trên `hao`), để giá và chuyến cùng độ mới. Giá gõ trên Sheet hiện lên web chậm nhất khoảng 15 phút cộng thời gian chạy, sau khi tải lại sổ; không phải thời gian thực. Mỗi lượt khoảng 11 yêu cầu Sheets API (1 lấy danh sách tab, 25 tab mỗi `batchGet`), không chạm hạn mức.
- Ghi file nguyên tử: người đọc không thấy file dở.
- `ProtectHome=true`: nếu file JSON tài khoản dịch vụ nằm trong `/home` thì làm như unit đồng bộ chuyến (cùng tùy chọn bảo vệ), không nới riêng unit này.

Chạy lần đầu **bằng tay**, chưa bật timer:

```bash
sudo systemctl daemon-reload
```

```bash
sudo systemctl start webdebit-sheet-prices.service
```

```bash
sudo journalctl -u webdebit-sheet-prices.service -n 20 --no-pager
```

Đạt khi:
- Log có `{"ok": true, "row_count": N, "sha256": …}`, với N cùng cỡ bản tải gần nhất (27/10: 10.358).
- `prices.json` mode 600, chủ là user runner.
- Log không có tên khách hay số tiền.

Có `"ok": false` thì **dừng**, đọc `reason`:
- `HTTPError` hoặc `URLError`: quyền chia sẻ Sheet hoặc mạng.
- `ValueError`: phản hồi khác dạng mong đợi.

**So với bản tải `.xlsx` cùng thời điểm** (lần đầu là bước bắt buộc). Hai đường đã được kiểm tương đương bằng dữ liệu mô phỏng, chưa kiểm bằng Sheets API thật:
1. Tải `.xlsx` ngay sau khi runner chạy.
2. Tạo bản chụp ra thư mục tạm ngoài repo: `v7_price_snapshot.py --xlsx <file> --output <tmp>/prices-xlsx.json`.
3. So hai bản bằng lệnh dưới. Lệnh chỉ in số đếm, không in tên hay tiền.

```bash
<python> -c "import json,sys; a,b=(json.load(open(p, encoding='utf-8')) for p in sys.argv[1:]); k=lambda r:(r['customer_tab'],r['source_row']); A={k(r):r for r in a['rows']}; B={k(r):r for r in b['rows']}; f=('sheet_unit_price_vnd','sheet_other_fee_vnd','sheet_total_vnd','date'); print(len(A),len(B),len(A.keys()^B.keys()),sum(1 for x in A.keys()&B.keys() if any(A[x][g]!=B[x][g] for g in f)))" /var/lib/webdebit-sheet-sync/prices.json <tmp>/prices-xlsx.json
```

Đạt khi in ra `N N 0 0`: cùng số dòng, không lệch khóa, không lệch giá, phụ phí, tổng hay ngày. Ô container có thể khác ở dòng gõ số (đã gặp `4.2E7` và `42000000`); lệnh không so container. Lệch thì **dừng**, giữ timer tắt, báo Claude kèm 4 con số.

Đạt rồi mới bật timer:

```bash
sudo systemctl enable --now webdebit-sheet-prices.timer
```

### P5. Kiểm sau khi có bản chụp, vẫn không ghi

- `GET /api/v7/ledger?customer=<id>` của một khách có giá chờ: `sheet_prices.ready_count` lớn hơn 0, `snapshot_sha256` khớp log.
- Số lần đo 27/10 để đối chiếu: 36 dòng ghi được ở 3 khách; "Cần xem" 43 dòng ở 10 khách. Số thật đổi theo Sheet.
- Mở sổ khách đó trên máy người dùng (1280×720): có nút "Ghi N giá từ Sheet", dòng vàng có "giá Sheet / chưa tính", tổng còn nợ **không đổi**.
- Số dư từng khách vẫn bằng P2; không có event mới.

**Lần ghi thật đầu tiên:**
- Do người nhập bấm, chủ nghiệp vụ chứng kiến, chọn khách ít dòng.
- Sau đó kiểm:
  - Lịch sử có một dòng sửa giá cho mỗi chuyến, ghi đúng tên người bấm.
  - Tổng còn nợ tăng đúng số trong khung xác nhận.
  - Đối soát tổng khách của khách đó không lệch thêm.

### Rollback

- **Runner:**
  - `sudo systemctl disable --now webdebit-sheet-prices.timer`.
  - Đổi tên `prices.json` thành `prices.json.disabled` (giữ làm bằng chứng). API tự về `unavailable`, nút biến mất.
- **App:** trỏ `CURRENT_LINK` về release trước (giữ 5 bản), restart unit. DB không cần restore.
- **Giá đã ghi sai:** sửa lại bằng chính ô giá trên sổ; mọi lần sửa có Lịch sử. Chỉ restore backup P2 khi ghi sai hàng loạt và chủ nghiệp vụ quyết định; sau restore phải đối soát lại.

### Còn mở sau triển khai

- Nút "Giữ web" cho dòng lệch giá chưa có.
- Ghi nguồn tab/dòng Sheet vào Lịch sử chưa có.
- Số đếm ở trang Tổng quan chưa có.
- Harness PostgreSQL cho lệnh ghi lô chưa có: lệnh ghi lô chỉ gọi hai hàm SQL đã có test.

## Nút "Làm mới" đọc Sheet ngay — cài unit `.path` (ĐÃ CHẠY trên hao 28/10/2026)

Phạm vi: spec [`specs/v7-sheet-refresh.md`](../specs/v7-sheet-refresh.md). Không migration, không đổi DB, không thêm quyền đọc Sheet.

**Đã chạy 28/10/2026** (người dùng cho phép trong chat): cài R1–R2 lúc 12:41 (giờ VN), release `5e0b184` lên lúc 12:54. Bấm thật lúc 12:56 trên sổ khách: chữ "Đang lấy từ Sheet…" rồi "Sheet vừa lấy lúc 12:56"; log có lượt ngoài lịch, chuyến 12 giây rồi giá 25 giây, `"ok": true`; file tín hiệu ghi đúng người bấm; dữ liệu `/api/v7/dashboard` trước và sau giống hệt. Trạng thái unit trước khi sửa lưu ở thư mục bằng chứng ngoài Git.

**Lỗi gặp khi triển khai:** `v7-ledger-api.service` chạy với `ProtectSystem=strict`, nên lần bấm đầu API trả 503 `SHEET_REFRESH_UNAVAILABLE` (không ghi được file tín hiệu). Đã sửa bằng `ReadWritePaths` cho đúng một file ở R2. File tín hiệu phải có sẵn trước khi khởi động API (systemd bind đúng file đó).

**Đổi release:** code chỉ nằm trong `cong-no-web-handoff/{web,preview}`, nên luồng [tự triển khai](hao-auto-deploy.md) đưa lên sau khi merge. Chưa đặt biến môi trường thì API trả `unavailable`, nút "Làm mới" giữ cách cũ. Các bước dưới cần người dùng cho phép riêng.

### R1. Unit nhận tín hiệu

`/etc/systemd/system/webdebit-sheet-refresh.path`:

```ini
[Unit]
Description=V7 manual Sheet refresh signal

[Path]
PathChanged=/var/lib/webdebit-sheet-sync/refresh.request
Unit=webdebit-sheet-refresh.service

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/webdebit-sheet-refresh.service`:

```ini
[Unit]
Description=V7 manual Sheet refresh (starts the two read-only runners)
Wants=webdebit-sheet-sync.service webdebit-sheet-prices.service

[Service]
Type=oneshot
ExecStart=/bin/true
```

Hai runner chạy song song, không đặt thứ tự: hàng chờ giá ghép với sổ web trong DB, không đọc bản chụp chuyến. (Bản đầu có drop-in `webdebit-sheet-prices.service.d/after-sync.conf` với `After=webdebit-sheet-sync.service`; bỏ ngày 28/10/2026 để nút nhanh hơn. Gỡ: xóa file đó rồi `sudo systemctl daemon-reload`.)

- `PathChanged` bắt sự kiện đóng file sau khi ghi; API ghi thẳng, không đổi tên file.
- Hai runner giữ nguyên unit, user `v7app`, quyền chỉ đọc. Đang chạy thì systemd gộp yêu cầu vào lượt đang chạy.

### R2. Bật cho API

Drop-in cho `v7-ledger-api.service` (cùng thư mục với `customer-name-mapping.conf`):

```ini
[Service]
Environment=WEBDEBIT_SHEET_REFRESH_PATH=/var/lib/webdebit-sheet-sync/refresh.request
# ProtectSystem=strict: chỉ mở ghi đúng file tín hiệu, không mở cả thư mục bản chụp.
ReadWritePaths=/var/lib/webdebit-sheet-sync/refresh.request
```

API chạy bằng `v7app`. Tạo sẵn file tín hiệu (chủ `v7app`) trước khi restart API, ví dụ `sudo -u v7app touch /var/lib/webdebit-sheet-sync/refresh.request`; lệnh này cũng làm runner chạy một lượt. Sau đó:

```bash
sudo systemctl daemon-reload
```

```bash
sudo systemctl enable --now webdebit-sheet-refresh.path
```

```bash
sudo systemctl restart v7-ledger-api.service
```

### R3. Kiểm

- `GET /api/v7/sheet/refresh` trả `state: idle` và `sheet_at` bằng giờ lượt 15 phút gần nhất.
- Bấm "↻ Làm mới" trên sổ khách: chữ đổi "Đang lấy từ Sheet…"; `journalctl -u webdebit-sheet-sync.service -u webdebit-sheet-prices.service` có một lượt ngoài phút 00/15/30/45, hai runner bắt đầu cùng lúc; xong cả hai thì chữ đổi "Sheet vừa lấy lúc …". Bấm lại ngay sau đó phải chạy được lượt mới.
- Số dư từng khách không đổi, không có event mới (nút không ghi sổ).

### Rollback

- `sudo systemctl disable --now webdebit-sheet-refresh.path`, xóa drop-in của API rồi `daemon-reload` và restart API: nút về cách cũ. Lịch 15 phút không bị ảnh hưởng.

## Máy canh Sheet — đọc Sheet ngay khi file nguồn đổi (CANH-SHEET-01)

Phạm vi: [`CANH-SHEET-01`](decisions/canh-sheet-01.md), spec [`v7-sheet-refresh`](../specs/v7-sheet-refresh.md#tự-đọc-khi-file-nguồn-đổi-canh-sheet-01).
Không migration, không đổi DB. Tài khoản dịch vụ chỉ xin thêm scope `drive.metadata.readonly` (giờ sửa file, không đọc nội dung);
Drive API của dự án Google đã bật sẵn (kiểm 2/12/2026). Cần unit `.path` của nút Làm mới ở mục trên. Mã lên `hao` theo
`Deploy hao`; các bước dưới cài unit một lần.

### W1. Unit

`/etc/systemd/system/webdebit-sheet-watch.service`:

```ini
[Unit]
Description=V7 Sheet watch: read the Sheet soon after a source file changes (Drive file metadata only)
Wants=network-online.target
After=network-online.target

[Service]
Type=simple
User=v7app
Group=v7app
EnvironmentFile=/etc/webdebit/sheet-sync.env
WorkingDirectory=/srv/v7/auto-releases/current/cong-no-web-handoff/tools
ExecStart=/usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_sheet_watch.py
Restart=always
RestartSec=10
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/webdebit-sheet-sync

[Install]
WantedBy=multi-user.target
```

Hạn chế quyền như runner Sheet: chép drop-in của runner.

```bash
sudo mkdir -p /etc/systemd/system/webdebit-sheet-watch.service.d && sudo cp /etc/systemd/system/webdebit-sheet-sync.service.d/50-hardening.conf /etc/systemd/system/webdebit-sheet-watch.service.d/
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now webdebit-sheet-watch.service
```

Đổi release thì máy tự thoát sau lượt hỏi kế tiếp và systemd chạy lại bằng mã mới, nên `hao-release.sh` không cần restart nó.

### W2. Kiểm

- `systemctl is-active webdebit-sheet-watch` ra `active`; `/var/lib/webdebit-sheet-sync/sheet-watch.json` có `polled_at` mới dưới
  1 phút và `error` rỗng. Lượt đầu chỉ ghi mốc giờ sửa, không báo đọc.
- Có người sửa file booking hoặc CHAU_HAO: `journalctl -u webdebit-sheet-watch` có dòng `"signal"` kèm `lag_seconds`, rồi
  `webdebit-sheet-sync` có một lượt ngoài phút 00/15/30/45.
- Máy canh lớn không báo phần "máy canh Sheet".

### Rollback

`sudo systemctl disable --now webdebit-sheet-watch.service`, rồi xóa `/var/lib/webdebit-sheet-sync/sheet-watch.json` để máy canh
lớn thôi canh. Sheet về lên web theo lịch 15 phút và nút Làm mới như cũ.

## Hợp đồng đọc Sheet giai đoạn 1 — runner đồng bộ theo release, đổi tên tab ghép khách (ĐÃ CHẠY trên hao 29/10/2026)

Spec [`v7-sheet-contract`](../specs/v7-sheet-contract.md), nhật ký [`deploys/2026-10-29-sheet-contract.md`](deploys/2026-10-29-sheet-contract.md). Không migration, không đổi DB. Code đã bỏ đường đọc tên cũ; rollback bước 2 nay phải trả code về cùng lúc. **Thứ tự bắt buộc:** deploy code đọc được tên `WEB_GHEP_KHACH` (bản cũ vẫn đọc được tên cũ) → bước 1 → bước 2 → bước 3. Đổi tên tab trước bước 1 thì runner đồng bộ cũ ở `/opt` hỏng, vì nó chỉ biết tên cũ.

1. **Runner đồng bộ chạy từ release.** Lưu bản `webdebit-sheet-sync.service` hiện tại vào thư mục backup. Đổi `WorkingDirectory` và `ExecStart` sang `/srv/v7/auto-releases/current/cong-no-web-handoff/tools/` (`sheet_sync_runner.py`), giữ nguyên `EnvironmentFile`, user, sandbox; rồi `daemon-reload` và chạy một lượt. Đạt khi: `Result=success`; số dòng bằng lượt trước (± chuyến mới); bản chụp có `durian_type` ở chuyến sầu riêng nhận ra được. Chỉ ghi số đếm vào nhật ký. Giữ `/opt/webdebit-sheet-sync` một tuần để quay lại, rồi xóa.
2. **Đổi tên tab trên Sheet** `REVIEW_KHACH_2026-10-24` → `WEB_GHEP_KHACH` (`updateSheetProperties`, giữ `sheetId` và dữ liệu). Chạy lại ba runner; log hai runner CHAU_HAO không còn dòng "đọc tên cũ".
3. **Vùng cảnh báo** (`addProtectedRange`, `warningOnly: true`): dòng tiêu đề `WEBDEBIT_EXPORT`, `CONT_MASTER` (dòng 1–2) và `WEB_GHEP_KHACH` (chỉ dòng 1: người nhập điền cột F hằng ngày). `BOOKING_DATA` đã có vùng khóa cứng cả tab từ trước, không thêm. Đọc lại qua API để thấy đủ.

Rollback: bước 1 trả unit đã lưu rồi `daemon-reload`. Bước 2 đổi tên tab lại (code đọc được cả hai tên tới PR bỏ tên cũ). Bước 3 xóa vùng bảo vệ.

## Đổi nguồn đồng bộ chuyến sang CONT_NGUON — đối chiếu rồi đổi mặc định (giai đoạn 2a, ĐÃ CHẠY trên hao 30/10/2026)

Spec [`v7-sheet-contract`](../specs/v7-sheet-contract.md) mục "Giai đoạn 2a", nhật ký [`deploys/2026-10-30-cont-nguon.md`](deploys/2026-10-30-cont-nguon.md). Không migration, không đổi DB, không ghi Sheet. Code (`--source`, công cụ so) lên `hao` qua `Deploy hao` như thường.

1. **Chụp thử từ tab mới**, cùng user và env của runner, ra file tạm (có tên khách: xóa sau khi so):
   ```text
   sudo systemd-run --quiet --wait --pipe --collect -p User=v7app -p Group=v7app      -p EnvironmentFile=/etc/webdebit/sheet-sync.env -p ProtectHome=true      /usr/bin/python3 <current>/cong-no-web-handoff/tools/sheet_sync_runner.py --source cont_nguon      --output /var/lib/webdebit-sheet-sync/export/cont-nguon-thu.json
   ```
2. **So với bản chụp đang dùng:** `… v7_sheet_source_diff.py /var/lib/webdebit-sheet-sync/snapshot.json /var/lib/webdebit-sheet-sync/export/cont-nguon-thu.json --detail /var/lib/webdebit-sheet-sync/export/cont-nguon-lech.json` (chạy cùng cách bước 1, cách nhau dưới 15 phút để Sheet chưa kịp đổi; nếu `only_old`/`only_new` có `READY` thì chạy lại cả hai sát nhau trước khi kết luận). Đạt khi mã thoát 0 và `identical_ready: true`; dòng `INVALID` nhiều hơn ở bản mới là bình thường (dòng thiếu số cont mà `WEBDEBIT_EXPORT` đã lọc). Ghi các số đếm vào nhật ký `docs/deploys/`, xóa hai file tạm.
3. **Đổi mặc định** bằng PR: `DEFAULT_SOURCE = "cont_nguon"` trong `sheet_sync_runner.py`; đường `export` giữ lại để quay lại, bỏ khi phía Sheet đã xóa `BOOKING_DATA`. Sau `Deploy hao`, chờ một lượt timer: `journalctl -u webdebit-sheet-sync.service` có `Result=success`, `snapshot.json` có `runner.source = cont_nguon`, số `READY` như bước 2 (± chuyến mới). Mở một sổ khách có chuyến đồng bộ: không có chuyến nào bị báo "không còn trên Sheet", nút duyệt vẫn đếm đúng.
4. **Báo phía Sheet** được bỏ `BOOKING_DATA` và `CONT_BO`; `WEBDEBIT_EXPORT` bỏ được sau khi không còn gì đọc (API không đọc tab này). `CONT_MASTER` và `WEB_GHEP_KHACH` giữ. **Sửa 3/11/2026:** `CONT_BO` giữ lại, là nguồn chuyến bộ theo [`NGUON-CHUYEN-01`](decisions/nguon-chuyen-01.md).

Rollback: trước bước 3 không có gì phải trả. Sau bước 3, drop-in cho unit `webdebit-sheet-sync.service` với `[Service]` `Environment=WEBDEBIT_SHEET_SOURCE=export`, `daemon-reload`, chạy một lượt; chỉ còn tác dụng khi `BOOKING_DATA` và `WEBDEBIT_EXPORT` chưa bị xóa trên Sheet.

## Đổi nguồn đồng bộ chuyến sang file booking (giai đoạn 2b, ĐÃ CHẠY 2/12/2026)

**ĐÃ CHẠY 2/12/2026** ([nhật ký](deploys/2026-12-02-nguon-booking.md)): bước 1–3 trên `hao`, bước 4 bằng PR đổi mặc định rồi `Deploy hao`.

Spec [`v7-sheet-contract`](../specs/v7-sheet-contract.md) mục "Giai đoạn 2b". Không migration, không đổi DB, không ghi Sheet. Cần trước: chủ file booking đã chia sẻ quyền Xem cho tài khoản dịch vụ (đọc thử `spreadsheets.get` bằng `sheet_sync_runner.exchange_token` không còn 403).

1. **Env:** thêm `WEBDEBIT_BOOKING_SHEET_ID=<ID file booking>` vào `/etc/webdebit/sheet-sync.env` (ID ở `CAU_HINH!B3` của CHAU_HAO; sao lưu file env trước). Runner `cont_nguon` bỏ qua biến này.
2. **Chụp thử**, cùng user và env của runner, ra file tạm (có tên khách: xóa sau khi so). Trước khi merge thì chạy bản code của nhánh từ thư mục tạm thay cho `<current>`:
   ```text
   sudo systemd-run --quiet --wait --pipe --collect -p User=v7app -p Group=v7app      -p EnvironmentFile=/etc/webdebit/sheet-sync.env -p ProtectHome=true      /usr/bin/python3 <current>/cong-no-web-handoff/tools/sheet_sync_runner.py --source booking      --output /var/lib/webdebit-sheet-sync/export/booking-thu.json --road-output /var/lib/webdebit-sheet-sync/export/booking-road-thu.json
   ```
3. **So với bản chụp đang dùng**, cách nhau dưới 15 phút: `v7_sheet_source_diff.py snapshot.json export/booking-thu.json --detail export/booking-lech.json` và `v7_sheet_source_diff.py road.json export/booking-road-thu.json --detail export/booking-road-lech.json`. Đạt khi cả hai mã thoát 0 (`identical_ready: true`). Số dòng `INVALID` có thể khác: bản `booking` báo tab thiếu cột bằng lỗi thay vì để trống. Ghi số đếm vào nhật ký `docs/deploys/`, xóa file tạm.
4. **Đổi mặc định** bằng PR: `DEFAULT_SOURCE = "booking"`. Sau `Deploy hao` và một lượt timer: `snapshot.json`, `road.json` có `runner.source = booking`, số `READY` như bước 3 (± chuyến mới), `booking-check.json` lượt kế không có nhóm mới.

Rollback: drop-in `[Service]` `Environment=WEBDEBIT_SHEET_SOURCE=cont_nguon` cho `webdebit-sheet-sync.service`, `daemon-reload`, chạy một lượt; còn tác dụng khi CHAU_HAO giữ `CONT_NGUON` và `CONT_BO`.

## Group Zalo: gắn sổ và dấu tin — nâng DB đang có (ĐÃ CHẠY trên hao 1/11/2026, [nhật ký](deploys/2026-11-01-zalo-group.md))

Migration `cong-no-web-handoff/tools/migrations/2026-11-01-v7-zalo-group.sql` ([`ZALO-GROUP-01`](decisions/zalo-group-01.md), spec [`v7-zalo-group-web`](../specs/v7-zalo-group-web.md)) chỉ THÊM, ngoài đường tiền. Không đổi bảng tiền, ràng buộc, loại event, view nợ, dòng phân bổ, dữ liệu hay quyền cũ.
- Bảng `sokhach.zalo_link`: group Zalo gắn với sổ; bỏ gắn giữ vết.
- Bảng `sokhach.contact_mark`: dấu hứa trả, khách báo đã chuyển, ghi chú. Đây cũng là B2 Hứa trả của TRANG-KHACH-01.
- Hàm cấp cho app: `link_zalo`, `unlink_zalo`, `record_mark`, `cancel_mark`.
- Hàm cấp cho app và reader: `get_zalo_links`, `get_marks`.
- Hàm nội bộ: `_mark_json`, tính trạng thái từ phiếu thu chưa hủy, chỉ đọc.

Chạy lại được. **Chạy sau `2026-11-01-v7-chan-trung-hang-cho.sql`.**

Thứ tự với release: release mới gọi `/api/v7/zalo/links` và `/api/v7/marks` khi mở trang Chat Zalo và thẻ Trao đổi. Nếu release lên trước migration, hai chỗ đó báo lỗi đọc kèm nút Thử lại; sổ và tiền không ảnh hưởng. Release cũ chạy được với DB mới.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, chạy migration hai lượt. Số dư từng khách/tháng, số dòng mọi bảng và số event không đổi. `v7_post_deploy_check.sql` OK. App EXECUTE được 4 hàm ghi và 2 hàm đọc, không EXECUTE được `_mark_json`.
2. **Cửa sổ dừng ghi:** như các đợt trước: dừng API, dump kèm hash, chạy migration một transaction, đối soát tổng từng khách và số event trước bằng sau, chạy checker, bật lại API.
3. **Sau:** `GET /api/v7/zalo/links` trả `{"links":[]}` và `GET /api/v7/marks?customer=<id>` trả `{"marks":[]}`.

Rollback: `DROP TABLE sokhach.contact_mark, sokhach.zalo_link` và `DROP FUNCTION` sáu hàm cùng `_mark_json`, dưới `sokhach_owner`; không gì tham chiếu tới. Hoặc restore dump lúc dừng.

## Xác nhận khoản thu chi Zalo (ZALO-THU-CHI-01 PR-3) — nâng DB đang có (21/11/2026)

Migration `cong-no-web-handoff/tools/migrations/2026-11-21-v7-cash-report-review.sql` ([spec](../specs/zalo-thu-chi-real-time.md)) chỉ THÊM, ngoài đường tiền như `contact_mark`:

- Bảng `sokhach.cash_report_review`: xác nhận, sửa số, gắn đối tượng, loại một khoản báo trong nhóm Zalo; chỉ thêm dòng.
- Hàm cấp cho app: `record_cash_review(jsonb)`. Cấp cho app và reader: `get_cash_reviews(jsonb)`.
- Hàm nội bộ: `_cash_review_state`, `_cash_review_json`.

Không đổi bảng tiền, view nợ, phân bổ, khóa tháng, `customer.version`, dữ liệu hay quyền cũ. Chạy lại được. **Chạy sau `2026-11-19-v7-tach-phi-loai-moi.sql`.**

Thứ tự với release: release mới đọc `get_cash_reviews` khi dựng trang Thu chi và có route `POST /api/v7/cash-chat/review`. Release lên trước migration thì trang Thu chi ghi `reviews` vào `sources_failed` (vẫn hiện khoản) và route xác nhận báo lỗi; sổ và tiền không ảnh hưởng. Release cũ chạy được với DB mới.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, chạy migration hai lượt. Số dư từng khách/tháng, số dòng mọi bảng và số event không đổi. `v7_post_deploy_check.sql` OK. App EXECUTE được `record_cash_review` và `get_cash_reviews`; reader chỉ `get_cash_reviews`; không role nào EXECUTE hàm nội bộ hay chạm thẳng bảng. Gọi thử dưới `v7_app` trong một transaction rồi ROLLBACK.
2. **Cửa sổ dừng ghi:** như đợt ZALO-GROUP-01: dừng API, dump kèm hash, chạy migration một transaction, đối soát tổng từng khách và số event trước bằng sau, chạy checker, bật lại API.
3. **Đổi release** bằng `webdebit-release.sh deploy <sha>` (`Deploy hao` dừng ở cổng SQL). **Sau:** `/healthz` 200; dưới `v7_app`, `sokhach.get_cash_reviews('{"message_ids":[]}')` trả `{"reviews": {}}`; `GET /api/v7/cash-chat` không có `reviews` trong `sources_failed`.

Rollback: `DROP TABLE sokhach.cash_report_review` và `DROP FUNCTION` bốn hàm, dưới `sokhach_owner`; không gì tham chiếu tới. Hoặc restore dump lúc dừng. Release cũ không gọi bảng hay hàm mới.

## Chuyến từ booking vào đúng sổ theo mặt hàng, máy tự đưa chuyến mới vào sổ (P3b, ĐỀ XUẤT 1/11/2026)

Không có SQL: `Deploy hao` tự lên khi PR merge ([spec P3b](../specs/v7-hop-ngoai-le-p3b.md)).

1. **Chọn sổ theo mặt hàng (luôn chạy, không ghi):** bản chụp Sheet thêm cột `commodity`. Runner `webdebit-sheet-sync` chạy lượt 15 phút kế tiếp từ release mới thì hàng chờ mới chọn sổ theo mặt hàng; trước đó dòng không có `commodity` giữ sổ trùng tên như cũ. Đo trước/sau (chỉ đọc) bằng hàm chiếu trên cả 236 sổ: số "chuyến mới", `OTHER_BOOK_LEGACY`, chuyến web báo "Sheet không còn dòng".
   - Khi lên, máy lấy chữ (P3a, đang bật) sẽ lấy theo Sheet các dòng lệch chữ ở sổ vừa nhận dòng đúng mặt hàng.
2. **Bật máy đưa chuyến (chỉ khi người dùng đồng ý):** sửa drop-in `auto-sheet.conf` thành `Environment=WEBDEBIT_AUTO_SHEET=text,trips`, `daemon-reload`, restart. Đo trước/sau: số chuyến mới đủ điều kiện (`NEW`, `COMMODITY_OK`, tháng mở, không ngày tương lai), số event `paste` của `may-theo-sheet`, số dư 236 khách (phải bằng nhau: chuyến vào chưa có giá).
3. **Tắt máy đưa chuyến:** bỏ `trips` khỏi biến, restart. Chuyến máy đã đưa vào vẫn nằm trong sổ và Lịch sử; xóa tay nếu sai.

## Bảng thu (BANG-THU-01) — nâng DB đang có (ĐÃ CHẠY trên hao 4/11/2026, [nhật ký](deploys/2026-11-04-bang-thu.md))

Migration `cong-no-web-handoff/tools/migrations/2026-11-04-v7-bang-thu.sql` ([`BANG-THU-01`](decisions/bang-thu-01.md), spec [`v7-bang-thu`](../specs/v7-bang-thu.md)) chỉ THÊM hai hàm đọc: `get_receipt_book(date)` cấp cho app và reader, `_legacy_pay_date(text)` nội bộ. Không đổi bảng, view, hàm ghi, loại event, phân bổ, dữ liệu hay quyền cũ. Chạy lại được. **Chạy sau `2026-11-02-v7-hoan-tac-lo.sql`.**

Thứ tự với release: chạy migration trước. Release cũ không gọi hàm mới. Nếu release lên trước migration, riêng trang Bảng thu báo lỗi đọc kèm nút Thử lại; sổ và tiền không ảnh hưởng.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, chạy migration hai lượt. Số dư từng khách/tháng, số dòng mọi bảng và số event không đổi. `v7_post_deploy_check.sql` OK. Gọi thử `get_receipt_book` dưới `v7_app`; đẳng thức: mọi tháng cộng lại, mọi sổ cộng lại bằng tổng `received_vnd` của `get_ledger`.
2. **Cửa sổ dừng ghi:** như các đợt trước, thêm kiểm không có lượt máy nào đang chạy (`v7-reconcile-auto` đi thẳng vào DB, không dừng theo API): dừng API, dump kèm hash, áp migration một transaction, đối soát tổng từng khách và số event trước bằng sau, chạy checker, bật lại API.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha` như các đợt trước.
4. **Sau:** `/bang-thu.html` trả 200. `GET /api/v7/receipt-book` trả tháng hiện tại. Tổng tháng hiện tại cộng không rõ ngày bằng `this_month.received_vnd` của `GET /api/v7/dashboard/debt`.

Rollback: `DROP FUNCTION sokhach.get_receipt_book(date), sokhach._legacy_pay_date(text);` dưới `sokhach_owner`; không gì tham chiếu tới. App: quay về release trước.

**Lần 2** (`2026-11-04-v7-bang-thu-2.sql`, ĐÃ CHẠY trên hao 4/11/2026, [nhật ký](deploys/2026-11-04-bang-thu-2.md)): chỉ thay `get_receipt_book`, giữ quyền EXECUTE: bỏ dòng Sheet số tiền 0, Theo khách xếp theo cột Đã trả, ghi chú không hiện số serial ngày. Các bước như trên. Quay lại: chạy lại `2026-11-04-v7-bang-thu.sql`.

## Máy tự đối soát (MAY-DOI-SOAT-01) — timer `v7-reconcile-auto`

**Đã gỡ 10/12/2026** (đợt 2 của [gỡ mã theo Sheet sổ nợ](../specs/go-ma-theo-sheet-so-no.md)): `v7_reconcile_auto.py` đã xóa; unit chạy `v7_booking_web_hourly.py` từ đợt 1 (mục cuối runbook). Lệnh dưới là lịch sử, đừng cài lại.

Không có SQL: mã lên bằng `Deploy hao` ([quyết định](decisions/may-doi-soat-01.md), [spec](../specs/v7-may-doi-soat.md)). Chưa cài timer thì release mới không đổi gì; API thấy chưa có `reconcile.json` thì không hiện dải đối soát. Có `--fix` là **ghi tiền**.

Unit chạy dưới `v7app`, đọc bản tải Sheet bằng tài khoản dịch vụ như runner giá, vào DB như API. Cần thêm bộ CSV mốc sổ gốc mà `v7_export_clean` dùng (`loader.FILES`, trừ xlsx) ở `/srv/v7/so-goc-20261020`, chủ `root:v7app`, thư mục 750, file 640, ngoài Git.

`/etc/systemd/system/v7-reconcile-auto.service`:

```ini
[Unit]
Description=V7 may tu doi soat Sheet-web va tu sua khi khop (MAY-DOI-SOAT-01)
After=network-online.target tailscaled.service postgresql@18-main.service
Wants=network-online.target

[Service]
Type=oneshot
User=v7app
Group=v7app
EnvironmentFile=/etc/webdebit/sheet-sync.env
EnvironmentFile=/etc/webdebit/sheet-prices.env
Environment=WEBDEBIT_CUSTOMER_NAME_MAPPING_PATH=/srv/v7/customer-name-mapping.json
Environment=PYTHONDONTWRITEBYTECODE=1
WorkingDirectory=/srv/v7/auto-releases/current
ExecStart=/usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_reconcile_auto.py --source-dir /srv/v7/so-goc-20261020 --fix
Nice=10
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/webdebit-sheet-sync
TimeoutStartSec=1500
```

`/etc/systemd/system/v7-reconcile-auto.timer` (phút :05, tránh phút :00 của `v7-backup-hourly`):

```ini
[Unit]
Description=V7 may tu doi soat moi gio 7-22 gio VN

[Timer]
OnCalendar=*-*-* 07..22:05:00 Asia/Ho_Chi_Minh

[Install]
WantedBy=timers.target
```

1. **Chỉ báo trên DB thật:** chạy unit tạm không có `--fix`, `--output` trỏ chỗ khác. Đọc từng khách `WOULD_FIX`, nhóm nào được chọn, có đúng dự tính không.
2. **Thử trên bản sao:** dump `webdebit_v7`, restore vào DB tạm (vào bằng `postgres` rồi `SET ROLE v7_app`, vì `pg_hba` không mở cho bản sao), chạy với `--fix` trên cùng một bản tải (`--xlsx`). Đạt khi:
   - khách `FIXED` khớp đúng tổng Sheet (hoặc tổng Sheet cộng phần web đi trước); tổng nợ đổi đúng bằng tổng các nhóm đã chọn; khách khác giữ nguyên;
   - mọi tháng máy mở đã khóa lại; `v7_post_deploy_check.sql` đạt;
   - chạy lại lần hai trên cùng bản tải không còn `WOULD_FIX` ở các khách đã sửa. Xóa DB tạm.
3. **Bật:** sao lưu như mọi lần trước khi đổi; đặt hai unit, `systemd-analyze verify`, `daemon-reload`, `systemctl start v7-reconcile-auto.service` chạy lượt đầu, đo như bước 2 trên DB thật, rồi `systemctl enable --now v7-reconcile-auto.timer`.
4. **Theo dõi:** tab Việc cần làm, `reconcile-log.jsonl`, `journalctl -u v7-reconcile-auto`. Stdout của unit chỉ có số đếm. Phép kiểm tab TONG ([`KIEM-TONG-01`](decisions/kiem-tong-01.md)) nằm ở khối `tong` của `reconcile.json`; log và journal chỉ có số đếm `tong`. `skipped: ERROR` là lượt đó không kiểm được TONG (mã ở `error`, journal có một dòng), phần đối soát vẫn đạt.
5. **Tắt:** `systemctl disable --now v7-reconcile-auto.timer`. Muốn vẫn đối soát mà không ghi thì bỏ `--fix` khỏi `ExecStart`, `daemon-reload`, rồi bật lại timer. Việc máy đã ghi vẫn nằm trong sổ và Lịch sử; sửa tay nếu sai: hủy phiếu, xóa dòng điều chỉnh, sửa giá tại ô (tháng khóa: mở khóa trước).

**Kiểm booking trong cùng lượt** ([`KIEM-BOOKING-01`](decisions/kiem-booking-01.md)). Không có unit hay timer mới, mã lên bằng `Deploy hao`.

- **Cách chạy:** mỗi lượt mở thêm một tiến trình con, chỉ đọc. Nó chạy `tools/v7_booking_check.py` trên bản tải của lượt, cùng `snapshot.json` và `road.json` (đường dẫn lấy từ `WEBDEBIT_SNAPSHOT_PATH`, `WEBDEBIT_ROAD_SNAPSHOT_PATH` của `sheet-sync.env`). Kết quả ghi `/var/lib/webdebit-sheet-sync/booking-check.json`, mode 600, có tên khách.
- **Chi phí:** khoảng 250 giây và 286 MB, song song với lượt nên lượt không dài thêm. Lượt chờ con xong trước khi xóa bản tải, tối đa 900 giây.
- **Theo dõi:**
  - Khối `booking` ở stdout, `reconcile.json` và `reconcile-log.jsonl` chỉ có số đếm, hoặc `{"error": "<mã>"}`.
  - Journal có một dòng `V7 kiểm booking: không kiểm được (<mã>)` khi lỗi.
  - `SEA_*`/`ROAD_*` (`MISSING`, `UNREADABLE`, `EMPTY`, `STALE`): xem timer `webdebit-sheet-sync`.
  - `SHEET_EMPTY`: bản tải không có dòng chuyến nào trong khoảng kiểm, thường do Sheet đổi cấu trúc.
  - `RUN_FAILED`: lượt đối soát lỗi giữa chừng, phép kiểm bị dừng theo. Xem journal của lượt.
  - `TIMEOUT`: quá 900 giây tính từ lúc bắt đầu.
  - `START_*`, `EXIT_*`: không mở được tiến trình con, hoặc nó dừng mà không in kết quả.
  - Lượt lỗi giữ kết quả cũ, trang Máy chạy ghi rõ là lỗi.
- **Tắt** mà không đổi release: thêm drop-in `[Service]` `Environment=WEBDEBIT_BOOKING_CHECK=off` cho `v7-reconcile-auto.service`, rồi `daemon-reload`. Muốn trang báo "chưa có lượt kiểm" thì xóa `booking-check.json`.
- **Chạy tay chỉ đọc:** tải xlsx như bước 1 của "Đối soát cuối tháng", rồi `v7_booking_check.py --xlsx <xlsx> --output <thư mục ngoài Git>/booking-check.json`.

Trước cửa sổ dừng ghi của một đợt nâng DB: `systemctl stop v7-reconcile-auto.timer v7-doanh-thu-tinh-lai.path` (`.path` từ DOANH-THU-01 mục 7, khi đã cài), đợi `v7-reconcile-auto.service` không còn chạy, xong đợt thì bật lại. Một lượt dài khoảng 9 phút; dừng API không làm dừng lượt này vì nó vào DB trực tiếp.

## Thông tin cty (THONG-TIN-CTY-01) — timer `webdebit-company-info`

Không có SQL, không ghi DB: mã lên bằng `Deploy hao` ([quyết định](decisions/thong-tin-cty-01.md), [spec](../specs/v7-thong-tin-cty.md)). Chưa cài timer thì tab Thông tin cty báo "Chưa có bản đọc từ Sheet", hộp debit note dùng như cũ.

1. **Chia sẻ Sheet:** chủ Sheet "thông tin khách hàng" thêm `client_email` của tài khoản dịch vụ (trong file `WEBDEBIT_GOOGLE_CREDENTIALS`) với quyền **Viewer**. Người dùng không phải chủ Sheet gốc nên từ 12/11/2026 job đọc **Sheet cầu** "Thông tin cty – cho web" trong Drive của người dùng: hai tab cùng tên, ô A1 mỗi tab là `IMPORTRANGE` cả tab gốc (`A1:AA`), lưới đủ rộng (3000 và 2000 dòng, 30 cột); người dùng bấm "Cho phép truy cập" một lần, Sheet cầu chia sẻ Viewer cho tài khoản dịch vụ. `WEBDEBIT_COMPANY_SHEET_ID` là mã Sheet cầu. In email chỉ bằng `sudo python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["client_email"])' <file>`; không in cả file.
   **Apps Script của Sheet cầu** (từ 30/11/2026, bỏ chữ gạch ngang): mở Sheet cầu → Extensions → Apps Script, dán [`scripts/thong-tin-cty/Code.gs`](../scripts/thong-tin-cty/Code.gs), lưu, chạy hàm `caiDat`; chủ Sheet cầu tự bấm cấp quyền. Xong thì có ba tab `WEB …` và một lịch `dongBo` 15 phút (trang Triggers). Job chỉ đọc ba tab này; journal báo "bản đồng bộ đã quá 2 giờ" thì xem trang Executions của script (mất quyền xem Sheet gốc, tab bị đổi tên, hết quyền). Đổi `Code.gs` trong repo thì dán lại tay, `Deploy hao` không đụng Apps Script. Cài script **trước** khi đưa mã job đọc tab `WEB …` lên.
2. **Biến môi trường** `/etc/webdebit/company-info.env`, chủ `root:v7app`, mode 640: `WEBDEBIT_COMPANY_SHEET_ID=<mã Sheet>`. Mã Sheet không ghi vào repo. Credentials lấy từ `sheet-sync.env` như runner giá.
3. **Unit** `/etc/systemd/system/webdebit-company-info.service`:

```ini
[Unit]
Description=V7 Thong tin cty: doc Sheet thong tin khach hang (read-only Sheets API, THONG-TIN-CTY-01)
After=network-online.target tailscaled.service
Wants=network-online.target

[Service]
Type=oneshot
User=v7app
Group=v7app
EnvironmentFile=/etc/webdebit/sheet-sync.env
EnvironmentFile=/etc/webdebit/company-info.env
Environment=PYTHONDONTWRITEBYTECODE=1
WorkingDirectory=/srv/v7/auto-releases/current
ExecStart=/usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_company_info_snapshot.py --output /var/lib/webdebit-sheet-sync/company-info.json
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/webdebit-sheet-sync
TimeoutStartSec=300
```

   `/etc/systemd/system/webdebit-company-info.timer` (phút :20, tránh :00 sao lưu và :05 đối soát):

```ini
[Unit]
Description=V7 Thong tin cty moi gio

[Timer]
OnCalendar=*-*-* *:20:00
Persistent=true

[Install]
WantedBy=timers.target
```

4. **Bật:** `systemd-analyze verify`, `daemon-reload`, `systemctl start webdebit-company-info.service`; journal chỉ có một dòng số đếm (`accounts`, `customers`, `skipped_*`). Thoát mã 1 kèm "Sheet sai cấu trúc" là không thấy tiêu đề `SHIPPER` hoặc không có khối tài khoản nào có số tài khoản: file cũ giữ nguyên. Rồi `systemctl enable --now webdebit-company-info.timer`.
5. **Kiểm:** `/thong-tin-cty.html` trả 200; `GET /api/v7/company-info` có `available: true` và số đếm bằng journal (chỉ đọc số đếm, không chép nội dung ra ngoài).
6. **Tắt:** `systemctl disable --now webdebit-company-info.timer`; xóa `company-info.json` thì trang về "Chưa có bản đọc".

## Lưu ETA và giữ, nhả mỗi đêm (CRD-001) — timer `webdebit-hold-history`

**CHƯA CÀI: chỉ cài khi người dùng nói đồng ý.** Không có SQL, không ghi DB, không ghi Sheet ([spec](../specs/luu-giu-nha-moi-dem.md)). Merge chỉ đưa mã lên; chưa có timer thì không có gì chạy và máy canh im.

1. **Unit** `/etc/systemd/system/webdebit-hold-history.service`:

```ini
[Unit]
Description=V7 luu ETA va chu giu, nha cua file booking (read-only Sheets API, CRD-001)
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=v7app
Group=v7app
EnvironmentFile=/etc/webdebit/sheet-sync.env
Environment=PYTHONDONTWRITEBYTECODE=1
WorkingDirectory=/srv/v7/auto-releases/current
ExecStart=/usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_hold_history.py --output-dir /var/lib/webdebit-sheet-sync/giu-nha
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/webdebit-sheet-sync
TimeoutStartSec=300
```

   Chép drop-in `50-hardening.conf` của `webdebit-ps-snapshot.service.d` sang `webdebit-hold-history.service.d`. `/etc/systemd/system/webdebit-hold-history.timer` (ba lượt mỗi tối, lượt sau thay file lượt trước, nên một lượt lỗi không mất ngày; trước gói sao lưu cấu hình 02:50):

```ini
[Unit]
Description=V7 luu ETA va giu, nha moi dem

[Timer]
OnCalendar=*-*-* 21..23:30:00 Asia/Ho_Chi_Minh
Persistent=true

[Install]
WantedBy=timers.target
```

2. **Bật:** `systemd-analyze verify` hai file, `daemon-reload`, `systemctl start webdebit-hold-history.service`; journal có một dòng số đếm với `tabs_missing_columns` bằng 0. Rồi `systemctl enable --now webdebit-hold-history.timer`.
3. **Sao lưu:** gói cấu hình chạy từ bản ghim tay `/opt/webdebit-backup`, `Deploy hao` không cập nhật: chép `v7_backup.py` mới sang đó, không thì lịch sử không vào gói. Chạy `v7-backup-config.service` một lượt, `missing` không có dòng `giu-nha`.
4. **Cảnh báo:** tạo check riêng trên healthchecks.io, đặt `WEBDEBIT_ALERT_PING_URL_GIUNHA` trong `/etc/webdebit/alert.env`. Chưa đặt thì đi chung check sao lưu: một tab thiếu cột làm check đó đỏ kéo dài và che lỗi sao lưu thật.
5. **Ghi trạng thái:** đổi `status` của job `luu-giu-nha` trong `web/v7_jobs.json` thành `on`, bỏ `reason`, chạy `tools/v7_jobs.py render`.
6. **Tắt:** `systemctl disable --now webdebit-hold-history.timer`, rồi đổi tên thư mục `giu-nha` thành `giu-nha-dung`: còn thư mục tên cũ thì máy canh báo quá 26 giờ; tên mới vẫn phải bắt đầu bằng `giu-nha` để còn trong gói sao lưu. Không xóa: file cũ không lấy lại được.

## Log sửa Sheet (SHEET-LOG-01)

**Đã gỡ 10/12/2026** (đợt 2 của [gỡ mã theo Sheet sổ nợ](../specs/go-ma-theo-sheet-so-no.md)): `v7_sheet_log.py` và `scripts/sheet-capture/` đã xóa; biến `WEBDEBIT_EDIT_LOG_ID` không còn ai đọc. Apps Script đã gắn trên file Sheet (nếu còn) nằm ngoài repo, không tự gỡ.

Không có SQL, không ghi tiền theo log ([quyết định](decisions/sheet-log-01.md), [spec](../specs/sheet-log-doi-soat.md)). Mã lên bằng `Deploy hao`; chưa đặt biến thì `edit_log.status` là `OFF`, màn như cũ.

1. **Quyền:** chủ file log chia sẻ quyền **xem** cho tài khoản dịch vụ (cùng địa chỉ đang đọc Sheet sổ gốc). Không đổi quyền nào khác.
2. **Biến:** thêm `WEBDEBIT_EDIT_LOG_ID=<id file log>` vào `/etc/webdebit/sheet-sync.env`. ID không vào repo. Runner khác đọc cùng file không dùng biến này.
3. **Thử:**

   ```text
   sudo systemd-run --quiet --wait --pipe --collect -p User=v7app -p Group=v7app \
     -p EnvironmentFile=/etc/webdebit/sheet-sync.env -p ProtectHome=true \
     /usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_sheet_log.py --hours 4
   ```

   Dòng đầu phải là `Log: OK`. Lệnh in tên tab, thêm `--tab` thì in cả số tiền: chỉ xem tại terminal, không chép ra ngoài.
4. **Theo dõi:** lượt sau, journal `v7-reconcile-auto` có `"edit_log": "OK"`, `reconcile-log.jsonl` có `editing`. `UNAVAILABLE` là đọc lỗi (mã ở `edit_log.reason` và journal, 403 là chưa chia sẻ), `STALE` là bộ ghi Apps Script không còn dòng mới quá 26 giờ: xem Executions ở project Apps Script. Cả hai đều không hỏng lượt.
5. **Tắt:** bỏ dòng biến. Lượt sau là `OFF`.

## Việc đã ghi theo ngày (HOAT-DONG-01) — nâng DB đang có (ĐÃ CHẠY trên hao 9/11/2026)

Đã chạy 9/11/2026, xem [nhật ký](deploys/2026-11-09-hoat-dong.md).

Migration `cong-no-web-handoff/tools/migrations/2026-11-09-v7-hoat-dong.sql` ([`HOAT-DONG-01`](decisions/hoat-dong-01.md)) chỉ THÊM hàm đọc `get_activity(date)` cấp cho app (không cấp reader). Không đổi bảng, view, hàm ghi, loại event, phân bổ, dữ liệu hay quyền cũ. Chạy lại được. **Chạy sau `2026-11-09-v7-thu-thang-theo-so.sql`.**

Thứ tự với release: độc lập. Release cũ không gọi hàm; release mới trên DB cũ thì tab Đã làm báo không tải được, có Thử lại.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, chạy migration hai lượt. Số dư từng khách, số dòng mọi bảng và số event không đổi; checker đạt. Gọi `get_activity(NULL)` và một ngày cũ dưới `v7_app`: số event bằng `count(*)` của `sokhach.event` trong ngày đó (giờ VN); `v7_reader` bị từ chối; đo thời gian (bảng event không có chỉ mục theo giờ, quét cả bảng).
2. **Cửa sổ dừng ghi:** dừng timer `v7-reconcile-auto` và đợi lượt đang chạy xong, dừng API, dump kèm hash, áp migration với `ON_ERROR_STOP`, đối soát tổng từng khách và số event trước và sau, checker, bật lại API và timer.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha` như các đợt trước.
4. **Sau:** `GET /api/v7/activity` trả hôm nay, `?day=` một ngày cũ trả đúng số event của ngày đó.

Rollback: `DROP FUNCTION sokhach.get_activity(date);` dưới `sokhach_owner`; không gì tham chiếu tới. App: quay về release trước.

## Thu tháng theo từng sổ (DASH-08) — nâng DB đang có (ĐÃ CHẠY trên hao 9/11/2026)

Đã chạy 9/11/2026, xem [nhật ký](deploys/2026-11-09-thu-thang-theo-so.md).

Migration `cong-no-web-handoff/tools/migrations/2026-11-09-v7-thu-thang-theo-so.sql` chỉ thay thân hàm đọc `get_dashboard_debt` (`DASH-08`): `this_month` có thêm `customers` (thu và phát sinh tháng này từng sổ có số khác 0, kèm mặt hàng và cảng/bộ) để thẻ Thu tháng của Tổng quan lọc được. Mọi trường khác giữ nguyên từng byte; tổng `this_month` không đổi vì là tổng của các sổ. Không đổi bảng, view, hàm ghi, phân bổ, dữ liệu, quyền hay ngưỡng. Chạy lại được. **Chạy sau `2026-11-06-v7-ngay-tra-that.sql`. Chạy lại file đó hoặc `2026-10-29-v7-tong-quan-quan-ly-no.sql` thì phải chạy lại file này**, vì chúng trả hàm về thân cũ. Sau file này phải chạy lại `2026-11-18-v7-tong-quan-tat-jit.sql` (HIEU-NANG-02).

Thứ tự với release: độc lập. Release cũ bỏ qua trường mới; release mới trên DB cũ thì thẻ Thu tháng giữ nhãn "cả công ty" khi lọc.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử. Lưu `get_dashboard_debt` trước, chạy migration hai lượt, so sau: bỏ `this_month.customers` thì JSON trùng; cộng `this_month.customers` bằng `charges_vnd` / `received_vnd`; từng sổ bằng dòng tháng này của `get_ledger`. Checker đạt.
2. **Cửa sổ dừng ghi:** dừng timer `v7-reconcile-auto` và đợi lượt đang chạy xong, dừng API, dump kèm hash, áp migration với `ON_ERROR_STOP`, đối soát tổng từng khách và số event trước và sau, checker, bật lại API và timer.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha` như các đợt trước.

Rollback: chạy lại `2026-11-06-v7-ngay-tra-that.sql`: hàm về thân trước, dữ liệu và quyền giữ nguyên.

## Ngày trả gần nhất là ngày tiền về (DASH-03) — nâng DB đang có (ĐÃ CHẠY trên hao 6/11/2026)

Migration `cong-no-web-handoff/tools/migrations/2026-11-06-v7-ngay-tra-that.sql` chỉ thay thân hàm đọc `get_dashboard_debt` ([`DASH-03`](decisions/dash-03.md) mục 3). Không đổi bảng, view, hàm ghi, phân bổ, dữ liệu, quyền hay ngưỡng 60/90 ngày; tiền trên Tổng quan phải giữ nguyên, chỉ ngày trả và nhãn rủi ro đổi. Chạy lại được. **Chạy sau `2026-11-04-v7-bang-thu.sql`. Chạy lại `2026-10-29-v7-tong-quan-quan-ly-no.sql` thì phải chạy lại file này**, vì nó trả hàm về thân cũ.

1. **Bản sao trước:** dump, restore vào DB thử, chạy migration hai lượt. So `get_dashboard_debt` trước và sau theo từng sổ: mọi trường tiền trùng, chỉ `last_receipt_*`, `pay_days`, `risk` và hai số đếm rủi ro trong `summary` được đổi. Checker đạt.
2. **Cửa sổ dừng ghi:** dừng timer `v7-reconcile-auto` và đợi lượt đang chạy xong, dừng API, dump kèm hash, áp migration với `ON_ERROR_STOP`, đối soát tổng từng khách và số event, checker, bật lại API và timer.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha`. App không đọc trường mới, nên release cũ và mới đều chạy được với DB mới.

Rollback: chạy lại `2026-10-29-v7-tong-quan-quan-ly-no.sql`: hàm về thân cũ, kết quả trùng bản trước từng byte, dữ liệu và quyền giữ nguyên (đã thử trên bản sao).

## Chuẩn hóa chữ rỗng (KIEM-TAB-01 đợt 2) — nâng DB đang có (ĐÃ CHẠY trên hao 16/11/2026, [nhật ký](deploys/2026-11-16-kiem-tab.md))

Migration `cong-no-web-handoff/tools/migrations/2026-11-16-v7-chuan-hoa-chu.sql` chạy sau `2026-11-16-v7-bao-cao-thang.sql` và mọi migration trước nó ([spec](../specs/v7-kiem-tab-dot2.md)). Chỉ thay thân hai hàm: `resolve_sheet_conflict` (so trước–sau bằng `nullif(btrim(...),'')`; chủ hàng của dòng sổ gốc lấy hãng tàu khi chủ hàng trống hoặc toàn khoảng trắng) và `edit_trip_info` (sửa ô chữ rỗng thành rỗng là `NO_CHANGE`). Không đổi bảng, ràng buộc, event, quyền, dữ liệu hay trường tiền. Chạy lại được.

Thứ tự: chạy migration rồi mới đổi release (release mới gửi NULL cho chủ hàng rỗng; với hàm cũ vẫn báo `STALE_LEDGER` như trước, không sai tiền). Release cũ chạy được với DB mới.

Kiểm: `--migration-test`, backup và kiểm đọc lại, áp hai lượt trên bản sao (catalog ổn định, checker), đối soát tổng từng khách trước/sau (không đổi). Không cần cửa sổ dừng ghi riêng ngoài thứ tự trên.

Rollback: chạy lại `2026-11-01-v7-khoa-chu.sql` (bản trước của cả hai hàm), dữ liệu và quyền giữ nguyên.

## "Đã xem, hết báo" theo dòng Sheet (KIEM-TAB-01 đợt 4, K3) — nâng DB đang có (ĐÃ CHẠY trên hao 16/11/2026, [nhật ký](deploys/2026-11-16-nguon-het-bao.md))

Migration `cong-no-web-handoff/tools/migrations/2026-11-16-v7-nguon-het-bao.sql` chạy sau `2026-11-16-v7-chuan-hoa-chu.sql` ([spec](../specs/v7-kiem-tab-truoc-khi-ghi.md#k3-hết-báo-chung-theo-dấu-vân-dòng-sheet-gốc-của-5)). Chỉ `CREATE OR REPLACE sokhach.keep_sheet_task`: nhận thêm `task_kind = 'source'` (không cần chuyến đích). Không đổi bảng, view, hàm khác, event hiện có, quyền, dữ liệu hay trường tiền. Chạy lại được.

Thứ tự: bản sao thử trước (restore dump vào DB tạm, áp hai lượt, catalog ổn định, gọi hàm trong giao dịch rồi `ROLLBACK`), merge, rồi cửa sổ dừng ghi (dừng `v7-reconcile-auto` và API, dump kèm hash, áp với `ON_ERROR_STOP`, đối soát tổng từng khách và số event, `v7_post_deploy_check.sql`, bật lại), rồi đổi release. Migration trước release: release mới gửi `task_kind = 'source'` mà hàm cũ trả `INVALID_SHEET_RESOLUTION` (không ghi gì); release cũ chạy được với hàm mới. Tránh phút :05–:15 vì máy đối soát mỗi giờ ghi vào DB.

Rollback: áp lại `2026-11-09-v7-ps-khong-thu.sql` (bản trước của hàm; các event `task_source` đã ghi vẫn nằm trong Lịch sử, không ảnh hưởng tiền; các dòng đã "hết báo" khi đó hiện lại ở bản mới của hàng chờ).

## Hai kiểm thiếu của lệnh ghi từ audit kiến trúc 19/11 (A12, A08) — nâng DB đang có (ĐÃ CHẠY trên hao 19/11/2026, [nhật ký](deploys/2026-11-19-audit-kien-truc.md))

Migration `cong-no-web-handoff/tools/migrations/2026-11-19-v7-audit-kien-truc.sql` chạy sau `2026-11-16-v7-chuan-hoa-chu.sql`, `2026-11-01-v7-zalo-group.sql` và mọi migration trước nó. Chỉ thay thân hai hàm: `edit_trip_info` (đổi container/ngày của chuyến `confirmed` thêm luật dòng sổ gốc không ngày `BASELINE_UNDATED_MONTH` như `paste_trips`, đúng hợp đồng [specs/v7-sua-xoa-chuyen.md](../specs/v7-sua-xoa-chuyen.md) mục 2) và `record_mark` (gửi lại cùng khóa mà tiền, ngày, ghi chú hay tin gắn khác thì `IDEMPOTENCY_CONFLICT`). Không đổi bảng, ràng buộc, event, quyền, dữ liệu hay trường tiền; chuyến đã `confirmed` không bị quét lại, chỉ lần sửa container/ngày sau đó mới xét. Chạy lại được.

Thứ tự: chạy migration rồi đổi release (release mới hiểu `IDEMPOTENCY_CONFLICT` ở hộp đánh dấu Zalo). Release cũ chạy được với DB mới: hộp chỉ hiện câu lỗi của máy chủ thay vì báo "đã lưu" số chưa lưu.

Kiểm: `--migration-test` (ca `AUDIT-KT.01`), backup và kiểm đọc lại, áp hai lượt trên bản sao (catalog ổn định, checker), đối soát tổng từng khách trước/sau (không đổi vì không có lệnh ghi nào chạy).

Rollback: chạy lại `2026-11-16-v7-chuan-hoa-chu.sql` (bản trước của `edit_trip_info`) và phần `record_mark` của `2026-11-01-v7-zalo-group.sql` (cả file chạy lại được), dữ liệu và quyền giữ nguyên.

## Vùng ô Sheet cho khối "Sheet cần sửa" (KIEM-TAB-01 đợt 3c) — đổi release và thêm drop-in cho API (ĐÃ CHẠY trên `hao` 16/11/2026, [nhật ký](deploys/2026-11-16-kiem-tab.md))

**Đã gỡ 10/12/2026** (đợt 2 của [gỡ mã theo Sheet sổ nợ](../specs/go-ma-theo-sheet-so-no.md)): `web/v7_sheet_region.py` và khối Sheet cần sửa đã xóa; drop-in của API để nguyên, không còn ai đọc.

Route mới `GET /api/v7/sheet/vung-o?customer=<id>&finding=<số>` ([spec](../specs/v7-sheet-can-sua.md)) đọc **một vùng nhỏ** của Sheet (`spreadsheets.get` kèm `includeGridData`, tài khoản dịch vụ chỉ đọc có sẵn) khi người dùng mở một chỗ sai. Vùng do server tính, client không gửi A1; cache 60 giây; không ghi gì. Không SQL, không migration, không `v7_load*`: `Deploy hao` tự đổi release.

Cần một **drop-in cho `v7-ledger-api.service`**, phiên điều phối duyệt 16/11/2026 theo quyền người dùng trao 21/10 (không đổi quyền, role hay mạng; chỉ hai biến môi trường), để API có ID Sheet và đường dẫn khóa; API chạy bằng `v7app`, khóa `/etc/webdebit/google-sheet-reader.json` cũng của `v7app`, không đổi quyền file:

```ini
# /etc/systemd/system/v7-ledger-api.service.d/sheet-region.conf
[Service]
EnvironmentFile=/etc/webdebit/sheet-prices.env
Environment=WEBDEBIT_GOOGLE_CREDENTIALS=/etc/webdebit/google-sheet-reader.json
```

`sheet-prices.env` chỉ có `WEBDEBIT_SHEET_ID` (không đưa giá trị vào Git hay chat). Chữ ký RS256 bằng `openssl` (có sẵn), khóa đi qua bộ nhớ (`memfd`), không ghi ra đĩa. Thiếu cấu hình thì route trả `503 SHEET_REGION_UNAVAILABLE` và màn nói "chưa đọc được Sheet"; các route khác không đổi.

Thứ tự: đổi release (tự động) rồi drop-in, `daemon-reload`, restart `v7-ledger-api`, kiểm `/healthz` 200 và gọi route cho một khách có chỗ sai (chỉ đọc; kiểm số dòng, cột, `read_at`, link mở ô có `gid`). Bản chụp giá cần chạy lại một lượt (15 phút) để có `blocks` cho `chain_break`.

Rollback: xóa `/etc/systemd/system/v7-ledger-api.service.d/sheet-region.conf`, `systemctl daemon-reload`, `systemctl restart v7-ledger-api`; hoặc `webdebit-release.sh deploy <sha trước>`. Làm ngoài khoảng :05–:15 của giờ (lượt đối soát). Mỗi lần gọi Google tối đa 8 giây; log (`journalctl -u v7-ledger-api`) chỉ có tên tab, vùng, thời gian và mã lỗi, không có nội dung ô.

## Báo cáo tháng (BAO-CAO-THANG-01) — nâng DB đang có (ĐÃ CHẠY trên hao 16/11/2026, [nhật ký](deploys/2026-11-16-bao-cao-thang.md))

Migration `cong-no-web-handoff/tools/migrations/2026-11-16-v7-bao-cao-thang.sql` chạy sau `2026-11-13-v7-dau-doc.sql` ([`BAO-CAO-THANG-01`](decisions/bao-cao-thang-01.md), [spec](../specs/v7-bao-cao-thang.md)). Chỉ thêm hàm đọc `get_trip_month(date)` và cấp `EXECUTE` cho `sokhach_app`, `sokhach_reader`; không đổi bảng, view, hàm có sẵn, tiền hay dữ liệu. Chạy lại được.

Thứ tự: chạy migration rồi mới đổi release. Release mới với DB cũ: trang Báo cáo tháng báo không tải được (hàm chưa có), các trang khác không đổi. Release cũ chạy được với DB mới (hàm mới không ai gọi).

Kiểm: `--migration-test`, backup và kiểm đọc lại, áp hai lượt trên bản sao (catalog ổn định, dấu vân tay không đổi, checker), gọi `get_trip_month('<tháng>-01')` trên bản sao và so số chuyến với `get_ledger` của vài sổ. Vì là hàm đọc, không cần cửa sổ dừng ghi; vẫn đối soát tổng từng khách trước/sau.

Job: phép kiểm booking (`tools/v7_booking_check.py`, chạy trong lượt `v7-reconcile-auto`) ghi thêm `booking-report.json` (mode 600, có tên tab khách và số tiền) cạnh `booking-check.json` trong `/var/lib/webdebit-sheet-sync`. API đọc qua `WEBDEBIT_BOOKING_REPORT_PATH` hoặc thư mục máy (`WEBDEBIT_MACHINE_DIR`). Trước lượt đầu sau khi đổi release, trang ghi "Chưa có kết quả đối chiếu" và chỉ có cột Web.

Từ 29/11/2026 (R2 của `specs/go-ma-theo-sheet-so-no.md`): lượt so sổ web với booking (`run_web_safely`, chạy trong lượt `v7-reconcile-auto` ở cả hai chế độ) ghi thêm `booking-report-web.json` cạnh `booking-web.json`. File cùng dạng, `"compare": "web"`, mode 600. Có file `/etc/webdebit/debt-sheet-off` thì API đọc file này (đường riêng: `WEBDEBIT_BOOKING_REPORT_WEB_PATH`) và trang bỏ cột Sheet. Không đổi DB, không cần bước tay.

Rollback: `DROP FUNCTION sokhach.get_trip_month(date);` (không gì phụ thuộc). Release cũ không đọc file mới; file có thể để lại.

## Tìm số cont và khách theo tháng (TIM-CONT-01, KHACH-THANG-01) — nâng DB đang có (ĐÃ CHẠY trên hao 28/11/2026, [nhật ký](deploys/2026-11-28-tim-cont-khach-thang.md))

Migration `cong-no-web-handoff/tools/migrations/2026-11-28-v7-tim-cont-khach-thang.sql` chạy sau `2026-11-25-v7-thang-hien-tai.sql` ([`TIM-CONT-01`](decisions/tim-cont-01.md), [`KHACH-THANG-01`](decisions/khach-thang-01.md), [spec](../specs/v7-tim-cont-khach-thang.md)). Chỉ thêm hai hàm đọc `find_container(text)`, `get_month_customers(date)` và cấp `EXECUTE` cho `sokhach_app`, `sokhach_reader`; không đổi bảng, view, hàm có sẵn, tiền hay dữ liệu, không tăng `schema_level`. Chạy lại được.

Thứ tự: chạy migration rồi mới đổi release. Release mới với DB cũ: khối Khách theo tháng báo không tải được và ô tìm không có khối Số cont (hàm chưa có), phần khác không đổi. Release cũ chạy được với DB mới (hàm mới không ai gọi).

Kiểm: backup, áp hai lượt trên bản sao (dấu vân tay không đổi, checker có `catalog_manifest`), gọi `get_month_customers(NULL)` và so với `get_dashboard_debt()->'this_month'->'customers'` (lệch 0 sổ), gọi `find_container` với một số cont có thật. Hàm đọc nên không cần cửa sổ dừng ghi; vẫn đối soát tổng từng khách trước/sau.

Rollback: `DROP FUNCTION sokhach.find_container(text); DROP FUNCTION sokhach.get_month_customers(date);` (không gì phụ thuộc), rồi release cũ.

## Sổ tháng ở bảng khách Tổng quan (KHACH-THANG-02) — nâng DB đang có (ĐÃ CHẠY trên hao 28/11/2026, [nhật ký](deploys/2026-11-28-so-thang.md))

Migration `cong-no-web-handoff/tools/migrations/2026-11-28-v7-khach-thang-so-thang.sql` chạy sau `2026-11-28-v7-tim-cont-khach-thang.sql` ([`KHACH-THANG-02`](decisions/khach-thang-02.md), [spec](../specs/v7-tim-cont-khach-thang.md#sổ-tháng-khach-thang-02-28112026)). Chỉ thay hàm đọc `get_month_customers(date)`: thêm `prior_months_vnd`, `end_of_month_vnd` mỗi sổ, giữ chữ ký, quyền và các trường cũ; không đổi bảng, view, tiền hay dữ liệu, không tăng `schema_level`. Chạy lại được.

Thứ tự: chạy migration rồi đổi release ngay (lưới an toàn so md5 hàm với `v7_catalog_manifest.json` của release đang chạy). Release mới với DB cũ: bảng lọc tháng có hai ô "—" (Nợ đầu tháng, Còn nợ cuối tháng), phần khác không đổi. Release cũ với DB mới: hai trường thừa không ai đọc.

Kiểm: backup; áp hai lượt trên bản sao (dấu vân tay không đổi); so `prior_months_vnd`, `end_of_month_vnd` mọi sổ, mọi tháng từ 1/2025 với `months[]` của `get_ledger` (lệch 0) và đẳng thức đầu + phát sinh − đã thu = cuối; tập sổ và ba số cũ không đổi so với hàm cũ; tháng hiện tại `end_of_month_vnd` bằng `outstanding_vnd` của `get_dashboard_debt`; checker có `catalog_manifest` với manifest của commit merge. Hàm đọc nên không cần cửa sổ dừng ghi; vẫn dừng API vài giây để so dấu vân trước/sau như đợt trước.

Rollback: chạy lại `2026-11-28-v7-tim-cont-khach-thang.sql` (thay lại hai hàm bằng bản cũ, chạy lại được), rồi release cũ.

## Gom công thức nợ chuyến (bước 1 của sổ cộng VAT) — nâng DB đang có (ĐÃ CHẠY trên hao 30/11/2026, [nhật ký](deploys/2026-11-30-vat-so.md))

Migration `cong-no-web-handoff/tools/migrations/2026-11-30-v7-gom-no-chuyen.sql` chạy sau `2026-11-28-v7-khach-thang-so-thang.sql` ([spec](../specs/v7-so-vat.md), thiết kế điểm 2). Thêm hàm `sokhach._trip_amount(bigint,bigint,text)` (không cấp `EXECUTE` cho vai nào) và thay hai view `v_adjustment_current`, `v_outstanding_month_raw`, sáu hàm `delete_trip`, `adjust_trip`, `reallocate`, `get_ledger`, `get_dashboard_debt`, `get_month_customers` bằng bản gọi hàm đó thay công thức chép tay. Cùng phép tính, nên không đổi một đồng nào; không đổi bảng, dữ liệu, quyền, chữ ký hay `schema_level`. `get_ledger`, `get_dashboard_debt`, `get_month_customers` mang sẵn `SET jit = off` trong định nghĩa. Chạy lại được.

Thứ tự: chạy migration rồi đổi release ngay (lưới an toàn so md5 với `v7_catalog_manifest.json` của release đang chạy). Release nào cũng chạy được với DB nào: không đổi trường API.

Kiểm: backup; áp hai lượt trên bản sao (dấu vân tay không đổi); tổng từng khách, từng tháng (`get_ledger` mọi sổ: `months[]`, `amount_vnd` từng chuyến) và `get_dashboard_debt()` trước/sau bằng nhau tới từng đồng; checker có `catalog_manifest` với manifest của commit merge. Hàm ghi `delete_trip`, `adjust_trip`, `reallocate` cũng thay nên dừng API trong lúc áp như các đợt sửa hàm ghi.

Rollback: `2026-11-30-v7-gom-no-chuyen.rollback.sql` (đưa tám đối tượng về bản trước, bỏ hàm; chạy lại được), rồi release cũ.

## Sổ cộng VAT (VAT-SO-01) — nâng DB đang có (ĐÃ CHẠY trên hao 30/11/2026, [nhật ký](deploys/2026-11-30-vat-so.md))

Migration `cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so.sql` chạy ngay sau `2026-11-30-v7-gom-no-chuyen.sql`
([`VAT-SO-01`](decisions/vat-so-01.md), [spec](../specs/v7-so-vat.md)). Thêm bảng `sokhach.customer_vat` (chỉ thêm dòng, trigger
chặn sửa/xóa), năm hàm VAT không cấp quyền, lệnh `set_customer_vat` (`EXECUTE` cho `sokhach_app`); thay `v_outstanding_month_raw`,
`adjust_trip`, `reallocate`, `get_ledger` (thêm `vat`, `vat_vnd`), `get_dashboard_debt`, `get_month_customers`,
`_safety_fingerprints` (phần `customer_vat`), `schema_level` 2026113001. Bảng mới rỗng nên không đổi một đồng nào. Chạy lại được.

Thứ tự: hai migration rồi đổi release ngay. Release mới với DB cũ: mục VAT 8% trong Cài đặt báo lỗi khi lưu (chưa có lệnh), còn
lại không đổi. Release cũ với DB mới: trường thừa không ai đọc; không được đặt VAT khi release cũ còn chạy (bảng không có cột VAT).

Kiểm: backup; áp hai lượt trên bản sao; tổng từng khách, từng tháng trước/sau bằng nhau (chưa sổ nào có mốc); trên bản sao đặt VAT
cho một sổ giả lập rồi xem tổng sổ, Tổng quan, debit note khớp; checker có `catalog_manifest` với manifest của commit merge.
Lưới an toàn có phần mới `customer_vat`: lượt đầu sau triển khai không báo vì bảng rỗng.

Rollback: `2026-11-30-v7-vat-so.rollback.sql` (về bản gom nợ chuyến, bỏ lệnh, hàm và bảng; mốc đã đặt mất theo bảng), rồi release
cũ.

## VAT cả dòng sổ gốc (VAT-SO-02) — nâng DB đang có

Đã nâng DB và đổi release 30/11/2026, xem [nhật ký](deploys/2026-11-30-vat-so-goc.md).

Migration `cong-no-web-handoff/tools/migrations/2026-11-30-v7-vat-so-goc.sql` chạy sau `2026-11-30-v7-vat-so.sql`
([`VAT-SO-02`](decisions/vat-so-02.md), [spec](../specs/v7-so-vat.md)). Thêm hai hàm VAT, ba view `v_vat_row_web`,
`v_vat_row_legacy`, `v_charge_computed` (không cấp quyền) và `preview_customer_vat` (`EXECUTE` cho `sokhach_app`); thay
`v_outstanding_month_raw`, `reallocate`, `get_ledger` (dòng sổ gốc có `vat_vnd`), `get_dashboard_debt`, `get_month_customers`;
`set_customer_vat` đổi chữ ký (thêm `confirm_typed`); `schema_level` 2026113002. Cuối giao dịch, với từng sổ có dòng
`customer_vat`, gọi `sokhach.reallocate` (người làm `migration vat-so-goc`, khóa `vat-so-goc-<mã sổ>`). Chạy lại được:
lượt sau phân bổ đã khớp nên không ghi thêm Lịch sử.

**Đổi số.** Sổ đã có mốc VAT, và tháng đó có dòng chuyến sổ gốc, cộng VAT ngay khi áp. Phiếu chưa hủy của mọi sổ có mốc
được phân bổ lại theo nợ cũ trước trong cùng giao dịch; phân bổ không đổi thì không ghi Lịch sử. Mốc giữ nguyên: không đặt
`none`, không gõ lại khoản VAT tay. Sổ không có mốc không đổi một đồng.

Trước cửa sổ, chỉ đọc: sổ nào có mốc, tháng nào có dòng sổ gốc sẽ cộng VAT, tháng đó đang khóa hay không. Migration tự dừng
cả lượt khi số tháng đó đổi mà tháng đang khóa (`MONTH_LOCKED`), hoặc dòng mới chịu VAT còn khoản phụ phí đúng bằng 8%
đơn giá (`VAT_ALREADY_TYPED`, VAT gõ tay vẫn nằm trong nợ). Lần chạy lại không đổi số thì không bị chặn. Không xác nhận
hộ, không gõ lại khoản đó: gỡ khoản gõ tay trước, mở khóa tháng, rồi áp lại.

Thứ tự: migration rồi đổi release ngay, trong cửa sổ dừng API. Release mới với DB cũ: khung VAT không xem trước được nên
không lưu được. Release cũ với DB mới: lệnh đặt VAT lỗi (thiếu `confirm_typed`), phần còn lại đọc bình thường.

Kiểm: backup; áp hai lượt trên bản sao; sổ không có mốc thì tổng từng khách, từng tháng trước/sau bằng nhau; sổ có mốc thì
đối chiếu phát sinh, VAT dòng sổ gốc, còn nợ và phân bổ phiếu với số đọc sau khi áp (không đặt lại mốc); đo thời gian
`get_ledger`, `get_dashboard_debt`; checker có `catalog_manifest` với manifest của commit merge.

Rollback: `2026-11-30-v7-vat-so-goc.rollback.sql` (mốc giữ nguyên, dòng sổ gốc thôi cộng VAT, phân bổ lại phiếu với khóa
`vat-so-goc-lui-<mã sổ>`, người làm vẫn `migration vat-so-goc`) rồi release trước.

## Dấu dữ liệu cho bộ nhớ đọc (HIEU-NANG-01) — nâng DB đang có (ĐÃ CHẠY trên hao 13/11/2026, [nhật ký](deploys/2026-11-13-dau-doc.md))

Migration `cong-no-web-handoff/tools/migrations/2026-11-13-v7-dau-doc.sql` chạy sau `2026-11-13-v7-cot-phu-phi-mac-dinh.sql` ([spec](../specs/hieu-nang-01.md)). Chỉ thêm hàm đọc `get_read_stamp` (md5 của số dòng và tổng xmin mọi bảng `sokhach`, ngày VN) và cấp `EXECUTE` cho `sokhach_app`, `sokhach_reader`; không đổi bảng, hàm có sẵn hay dữ liệu. Chạy lại được.

Thứ tự: chạy migration rồi mới đổi release. Release mới với DB cũ đọc thẳng như trước (lấy dấu lỗi thì bỏ qua bộ nhớ). Release cũ chạy được với DB mới (hàm mới không ai gọi).

Kiểm: `--migration-test`, backup và kiểm đọc lại, áp hai lượt trên bản sao (catalog ổn định, dấu vân tay không đổi, checker), gọi `get_read_stamp` hai lần liền trên bản sao (trùng) rồi sau một lệnh ghi thử trên bản sao (khác). Sau đổi release: đo lại `GET /api/v7/dashboard/debt` hai lần (lần hai nhanh), ghi một lệnh rồi đọc lại sổ đó (thấy ngay).

**Sửa tay** (migration dữ liệu, `psql` trực tiếp, `CREATE OR REPLACE` hàm hay view trong `sokhach`): đều đổi dấu, nên API tự đọc lại; không cần khởi động lại dịch vụ. Đổi thứ gì ngoài schema `sokhach` mà các hàm đọc phụ thuộc (hiện không có) thì phải khởi động lại API.

Rollback: `DROP FUNCTION sokhach.get_read_stamp();` (không dữ liệu nào phụ thuộc); release mới khi đó tự đọc thẳng DB.

## Xem lại trước khi lưu bảng giá (BANG-GIA-05) — nâng DB đang có (ĐÃ CHẠY trên hao 13/11/2026)

Migration `cong-no-web-handoff/tools/migrations/2026-11-13-v7-xem-truoc-bang-gia.sql` chạy sau `2026-11-13-v7-noi-den-tuy-chon.sql` ([`BANG-GIA-05`](decisions/bang-gia-05.md)). Chỉ thêm hàm `preview_price_table` (gọi đúng `save_price_table` trong khối con rồi hoàn tác) và cấp `EXECUTE` cho `sokhach_app`; không đổi bảng, hàm có sẵn, giá chuyến hay số dư. Chạy lại được.

Thứ tự: chạy migration rồi mới đổi release. Release mới với DB cũ vẫn lưu được: bước xem lại báo "Chưa tính được trước chuyến nào đổi giá" rồi cho lưu như trước. Release cũ chạy được với DB mới (hàm mới không ai gọi).

Kiểm như mục dưới: `--migration-test`, backup và kiểm đọc lại, thử hai lượt trên bản sao (catalog ổn định, dấu vân tay không đổi, checker), gọi thử `preview_price_table` trên bản sao cho một sổ có bảng giá rồi so `version`, số event và dấu vân tay trước/sau (phải trùng), cửa sổ dừng ghi rồi đối soát tổng từng khách. Rollback: `DROP FUNCTION sokhach.preview_price_table(bigint,bigint,text,jsonb);` (không dữ liệu nào phụ thuộc); release mới khi đó tự lùi về lưu không xem trước.

## Nơi đến không bắt buộc (BANG-GIA-04) — nâng DB đang có (ĐÃ CHẠY trên hao 13/11/2026)

Migration `cong-no-web-handoff/tools/migrations/2026-11-13-v7-noi-den-tuy-chon.sql` chạy sau `2026-11-10-v7-bang-gia-noi-den.sql` ([`BANG-GIA-04`](decisions/bang-gia-04.md)). Chỉ thay thân `_lookup_price` (Nơi đến trống là giá chung, đúng nơi đến thắng) và `save_price_table` (nhận Nơi đến rỗng). Không đổi bảng, giá chuyến hay số dư. Chạy migration trước khi đổi release: giao diện mới gửi Nơi đến rỗng, DB cũ trả `INVALID_PRICE_TABLE`; release cũ chạy được với DB mới.

Kiểm như mục dưới: `--migration-test`, backup và kiểm đọc lại, thử hai lượt trên bản sao, đếm trước/sau số chuyến có gợi ý giá theo bảng (`get_price_status`) để báo lại, cửa sổ dừng ghi rồi đối soát tổng từng khách. Rollback: chạy lại `2026-11-10-v7-bang-gia-noi-den.sql` (chạy lại được, không đổi dữ liệu); dòng Nơi đến rỗng thôi là giá chung nhưng không mất, và giá đã ghi vào chuyến giữ nguyên.

## Bảng giá theo Nơi đến (BANG-GIA-03) — nâng DB đang có

Migration `cong-no-web-handoff/tools/migrations/2026-11-10-v7-bang-gia-noi-den.sql` chạy sau `2026-11-05-v7-gia-tu-doi.sql`. Thêm `destination` và `destination_key` vào `price_rate`, đổi khóa chính, cập nhật hàm tra/lưu/áp giá. Dòng cũ giữ nơi đến trống nên chỉ áp giá sau khi người dùng bổ sung nơi đến. Migration không đổi giá chuyến hay số dư. Release mới cần migration này trước khi phục vụ bảng giá; giữ API dừng đến lúc kiểm xong.

Theo [DEPLOY-CLAUDE-01](decisions/deploy-claude-01.md): chạy `test_pg_v7_backend.py --migration-test` trên PostgreSQL dùng một lần, backup toàn phần và kiểm đọc lại, thử migration trên bản sao, dừng writer/API, chụp tổng từng khách trước, áp bằng `psql -X -v ON_ERROR_STOP=1`, chạy `v7_post_deploy_check.sql`, so tổng sau, rồi đổi release và đặt `.release-sha`. Ghi bằng chứng vào file mới trong `docs/deploys/`. Nếu bước nào lỗi, giữ writer dừng và theo mục rollback 7.

## Lưu bảng giá tự đổi giá chuyến (BANG-GIA-02) — nâng DB đang có (ĐÃ CHẠY trên hao 5/11/2026)

Đã chạy 5/11/2026, xem [nhật ký](deploys/2026-11-05-gia-tu-doi.md). Migration `cong-no-web-handoff/tools/migrations/2026-11-05-v7-gia-tu-doi.sql` ([`BANG-GIA-02`](decisions/bang-gia-02.md)) thay thân `save_price_table` và thêm `_reprice_from_table` (không cấp cho ai). Không đổi bảng, ràng buộc, loại event, dữ liệu hay quyền app. Bản thân migration không đổi giá chuyến nào, nên số dư từng khách phải giữ nguyên; giá chỉ đổi khi có người lưu bảng giá. Chạy lại được. **Chạy sau `2026-11-04-v7-ledger-events.sql`. Chạy lại `2026-10-29-v7-bang-gia.sql` thì phải chạy lại file này**, vì nó trả `save_price_table` về thân cũ.

Đổi release cùng đợt: giao diện mới đọc `repriced_trips`. Release cũ chạy được với DB mới (vẫn có `affected_trips`) nhưng thông báo sẽ nói sai là giá không tự đổi, nên không để lệch lâu.

Rollback: áp lại `save_price_table` từ `2026-10-29-v7-bang-gia.sql`, `DROP FUNCTION sokhach._reprice_from_table(bigint,text)` dưới `sokhach_owner`, trỏ release về bản trước. Giá đã tự đổi là `trip_price_rev` bình thường: giữ trong Lịch sử, sửa bằng lệnh sửa giá nếu cần.

## Thêm loại Cân hàng, Local charge và máy tách theo tên cột (TACH-PHI-TIEU-DE-01 bổ sung) — nâng DB, release, bật máy

**Máy tách đã gỡ 11/12/2026** (đợt 3 của [gỡ mã theo Sheet sổ nợ](../specs/go-ma-theo-sheet-so-no.md)): cờ `headers` không còn tác dụng; hai loại phụ phí giữ.

Đã nâng DB, ghi 11 chuyến và bật máy 19/11/2026, xem [nhật ký](deploys/2026-11-19-tach-phi-loai-moi.md). DB thử không vào được bằng `v7_app` (`pg_hba` chỉ cho `webdebit_v7`): thử máy bằng `postgres` rồi `SET ROLE v7_app` đầu phiên, như nhật ký.

Migration `cong-no-web-handoff/tools/migrations/2026-11-19-v7-tach-phi-loai-moi.sql` ([`TACH-PHI-TIEU-DE-01`](decisions/tach-phi-tieu-de-01.md)) thêm hai dòng `fee_type` (Cân hàng, Local charge), không phải cột mặc định. Không đổi bảng, hàm, quyền, dòng phụ phí hay số dư. Chạy lại được; tên đã có thì giữ. Không cần cửa sổ dừng ghi.

1. **Bản sao trước:** dump, restore vào DB tạm, áp migration hai lượt với `ON_ERROR_STOP`; số dư từng khách, `trip_fee_line`, `book_fee_column` không đổi, `fee_type` tăng đúng hai dòng (hoặc ít hơn nếu tên đã có); checker 9/9. Xóa DB tạm.
2. **DB thật:** backup, áp một lần dưới `sokhach_owner` với `ON_ERROR_STOP`, đo lại như bước 1, `v7_post_deploy_check.sql`. Release mới tự lên qua `Deploy hao` (runner giá từ lượt kế tiếp ghi `sheet_fees` vào `prices.json`).
3. **Công cụ một lần (hỏi người dùng trước khi ghi):** `v7_split_fee_by_header.py` chỉ đếm, gửi số; người dùng đồng ý thì thêm `--apply`. Ghi bằng `rewrite_trip_fees` (không đổi tiền), thêm cột riêng cho loại vừa tách. Đo trước/sau như [nhật ký 19/11](deploys/2026-11-19-tach-phi-tieu-de.md).
4. **Bật máy (hỏi người dùng trước):** drop-in `auto-sheet.conf` thêm `headers` vào `WEBDEBIT_AUTO_SHEET`, `daemon-reload`, restart. Đo: số event `rewrite_trip_fees` (nguồn `sheet_header`) và `set_book_fee_columns` của `may-theo-sheet`; số dư mọi khách không đổi. Tắt: bỏ `headers`, restart.

Rollback DB: loại chưa dùng thì tắt bằng `set_fee_type_active`; loại đã có khoản thì giữ (đổi lại loại trong khung chi tiết phụ phí nếu cần). Release cũ chạy được với DB mới và với `prices.json` có `sheet_fees`.

## Mốc sổ mới 60 ngày (KHACH-MOI-01) — nâng DB (ĐÃ CHẠY trên hao 19/11/2026)

Đã chạy 19/11/2026, xem [nhật ký](deploys/2026-11-19-khach-moi-60-ngay.md).

Migration `cong-no-web-handoff/tools/migrations/2026-11-19-v7-khach-moi-60-ngay.sql` thay thân `get_dashboard_debt`: điều kiện sổ mới từ 90 xuống 60 ngày kể từ chuyến đầu, `rule.new_days` thành 60. Mốc 30 / 45 ngày, các trường khác, bảng, view, hàm ghi, dữ liệu và quyền giữ nguyên; giữ `SET jit = off`. Chạy lại được. **Chạy sau `2026-11-19-v7-khach-moi.sql`.** Frontend đọc `rule.new_days` nên không cần release mới để đổi chữ; release vẫn đặt theo `main` như mọi đợt tay.

Các bước như mục dưới (bản sao trước: so JSON `get_dashboard_debt` bỏ các trường khách mới, `get_dashboard`, `get_safety_net` phải trùng; đếm sổ mới và cờ trước/sau; DB thật: backup, áp với `ON_ERROR_STOP`, so lại, checker; release tay; lưới an toàn `--dry-run`). Không cần cửa sổ dừng ghi. Rollback: chạy lại `2026-11-19-v7-khach-moi.sql`.

## Cờ khách mới ở Tổng quan (KHACH-MOI-01) — nâng DB (ĐÃ CHẠY trên hao 19/11/2026)

Đã chạy 19/11/2026, xem [nhật ký](deploys/2026-11-19-khach-moi.md). Spec [`v7-khach-moi`](../specs/v7-khach-moi.md), quyết định [`KHACH-MOI-01`](decisions/khach-moi-01.md). Migration `cong-no-web-handoff/tools/migrations/2026-11-19-v7-khach-moi.sql` thay thân hàm đọc `get_dashboard_debt`: mỗi sổ đang nợ có thêm `first_trip_day`, `first_trip_exact`, `is_new`, `new_flag`, `oldest_unpaid_trip_day`, và `rule` có thêm `new_days`, `new_no_pay_days`, `new_unpaid_days`. Mọi trường cũ giữ nguyên giá trị. Không đổi bảng, view, hàm ghi, phân bổ, dữ liệu hay quyền. Khai báo hàm giữ `SET jit = off` (HIEU-NANG-02), nên không cần chạy lại `2026-11-18-v7-tong-quan-tat-jit.sql`. Chạy lại được. **Chạy sau `2026-11-18-v7-tong-quan-tat-jit.sql`. Chạy lại một migration cũ hơn có `CREATE OR REPLACE get_dashboard_debt` thì phải chạy lại file này.**

Thứ tự với release: độc lập. Release cũ không đọc trường mới; release mới (frontend, PR riêng) gặp DB cũ thì không hiện nhãn. Chỉ thay một hàm đọc nên không cần cửa sổ dừng ghi. Tránh phút :05–:15 khi máy đối soát chạy.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử (thu `CONNECT` của PUBLIC), `ANALYZE`. Lưu JSON `get_dashboard_debt` và băm `get_safety_net` mọi phần. Chạy migration hai lượt. So JSON mới với cũ sau khi bỏ các trường mới: phải trùng. Băm `get_safety_net` phải trùng. Đếm sổ `is_new` và từng loại `new_flag` (chỉ số đếm). Đo giờ `get_dashboard_debt` trước/sau. `proconfig` vẫn có `jit=off`. Dấu vân dữ liệu trùng, checker đạt.
2. **DB thật:** backup toàn phần và kiểm đọc lại; ghi dấu vân, JSON `get_dashboard_debt` và băm `get_safety_net`; áp với `psql -X -v ON_ERROR_STOP=1`; so lại như bước 1; chạy `v7_post_deploy_check.sql`.
3. **Release:** `Deploy hao` dừng ở cổng SQL. Đưa release tay bằng đúng gói của workflow, đặt `.release-sha`.
4. **Sau:** lưới an toàn `--dry-run` (không có mục nào, vì dữ liệu không đổi).

Rollback: chạy lại `2026-11-09-v7-thu-thang-theo-so.sql` rồi `2026-11-18-v7-tong-quan-tat-jit.sql`. Các trường mới biến mất, trường cũ giữ nguyên.

## Mở sổ lớn không JIT (MO-SO-NHANH-03) — nâng DB (ĐÃ CHẠY trên hao 18/11/2026)

Đã chạy 18/11/2026, xem [nhật ký](deploys/2026-11-18-mo-so-tat-jit.md). Spec [`mo-so-nhanh-03`](../specs/mo-so-nhanh-03.md). Migration `cong-no-web-handoff/tools/migrations/2026-11-18-v7-mo-so-tat-jit.sql` chỉ có `ALTER FUNCTION sokhach.get_ledger(bigint) SET jit = off` dưới `sokhach_owner`. Thân hàm không đổi, nên kết quả `get_ledger` trùng từng byte. Không đổi bảng, view, dữ liệu, chủ, quyền, cấu hình cụm hay role. Chạy lại được. **Chạy lại `2026-11-04-v7-ledger-events.sql` (hoặc rollback của nó, hoặc migration cũ hơn có `CREATE OR REPLACE` cho `get_ledger`) thì phải chạy lại file này**, vì `CREATE OR REPLACE` xóa cấu hình hàm.

Thứ tự với release: độc lập, vì release cũ và mới gọi cùng một hàm. Chỉ đổi cấu hình của một hàm đọc nên không cần cửa sổ dừng ghi. Tránh phút :05–:15 khi máy đối soát chạy.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử (thu `CONNECT` của PUBLIC), `ANALYZE`. Băm JSON `get_ledger` mọi sổ và đo giây sổ 104, 79, 149. Chạy migration hai lượt, rồi băm và đo lại: băm phải trùng từng sổ. Chạy `ALTER FUNCTION … RESET jit` rồi nâng lại, băm vẫn trùng. Dấu vân dữ liệu trùng, checker đạt.
2. **DB thật:** backup toàn phần và kiểm đọc lại; ghi dấu vân và băm mọi sổ; áp với `psql -X -v ON_ERROR_STOP=1`; ghi lại dấu vân và băm (phải trùng); `proconfig` có `jit=off`; chạy `v7_post_deploy_check.sql`.
3. **Release:** `Deploy hao` dừng ở cổng SQL. Đưa release tay bằng đúng gói của workflow, đặt `.release-sha`.
4. **Sau:** đo lại `get_ledger(104)` và GET sổ 104; chạy lưới an toàn `--dry-run` (không có mục nào, vì dữ liệu không đổi).

Rollback: `ALTER FUNCTION sokhach.get_ledger(bigint) RESET jit;` dưới `sokhach_owner`. Kết quả không đổi, chỉ chậm lại như trước.

## Tổng quan không JIT (HIEU-NANG-02) — nâng DB (ĐÃ CHẠY trên hao 18/11/2026)

Đã chạy 18/11/2026, xem [nhật ký](deploys/2026-11-18-tong-quan-tat-jit.md). Spec [`hieu-nang-02`](../specs/hieu-nang-02.md). Migration `cong-no-web-handoff/tools/migrations/2026-11-18-v7-tong-quan-tat-jit.sql` chỉ có `ALTER FUNCTION sokhach.get_dashboard_debt() SET jit = off` dưới `sokhach_owner`. Thân hàm không đổi, nên kết quả `get_dashboard_debt` trùng từng byte, và kết quả `get_safety_net` (hàm gọi nó) cũng vậy. Không đổi bảng, view, dữ liệu, chủ, quyền, cấu hình cụm hay role. Chạy lại được. **Chạy lại `2026-11-09-v7-thu-thang-theo-so.sql` (hoặc migration cũ hơn có `CREATE OR REPLACE` cho `get_dashboard_debt`: `2026-11-06-v7-ngay-tra-that.sql`, `2026-10-29-v7-tong-quan-quan-ly-no.sql`) thì phải chạy lại file này**, vì `CREATE OR REPLACE` xóa cấu hình hàm.

Thứ tự với release: độc lập, vì release cũ và mới gọi cùng một hàm. Chỉ đổi cấu hình của một hàm đọc nên không cần cửa sổ dừng ghi. Tránh phút :05–:15 khi máy đối soát chạy.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử (thu `CONNECT` của PUBLIC), `ANALYZE`. Băm JSON kết quả các hàm đọc: `get_dashboard_debt`, `get_dashboard`, `get_receivables_matrix`, `get_receivables_detail`, `get_receipt_book`, `get_trip_month`, `get_activity`, `get_ledger` mọi sổ và `get_safety_net` mọi phần. Đo `get_dashboard_debt`. Chạy migration hai lượt, rồi băm và đo lại: băm phải trùng. Chạy `ALTER FUNCTION … RESET jit` rồi nâng lại, băm vẫn trùng. Dấu vân dữ liệu trùng, checker đạt.
2. **DB thật:** backup toàn phần và kiểm đọc lại; ghi dấu vân và băm; áp với `psql -X -v ON_ERROR_STOP=1`; ghi lại dấu vân và băm (phải trùng); `proconfig` có `jit=off`; chạy `v7_post_deploy_check.sql`.
3. **Release:** `Deploy hao` dừng ở cổng SQL. Đưa release tay bằng đúng gói của workflow, đặt `.release-sha`.
4. **Sau:** đo lại `get_dashboard_debt` như API (mỗi lần một psql mới dưới `v7_app`), và chạy `auto_explain` để thấy không câu nào trong hàm bị JIT; chạy lưới an toàn `--dry-run` (không có mục nào, vì dữ liệu không đổi).

Rollback: `ALTER FUNCTION sokhach.get_dashboard_debt() RESET jit;` dưới `sokhach_owner`. Kết quả không đổi, chỉ chậm lại như trước.

## Lịch sử đọc riêng (MO-SO-NHANH-02) — nâng DB (ĐÃ CHẠY trên hao 4/11/2026)

Đã chạy 4/11/2026, xem [nhật ký](deploys/2026-11-04-ledger-events.md). Spec [`mo-so-nhanh-02`](../specs/mo-so-nhanh-02.md). Migration `cong-no-web-handoff/tools/migrations/2026-11-04-v7-ledger-events.sql` tách biểu thức `events` của `get_ledger` thành `_ledger_events` (không cấp cho ai) và thêm `get_ledger_events` (cấp cho app, không cấp reader). Kết quả `get_ledger` giữ nguyên từng byte. Không đổi bảng, view, loại event, hàm ghi, dữ liệu hay quyền cũ. Chạy lại được. **Chạy lại `2026-10-29-v7-phu-phi-b-p2.sql` thì phải chạy lại file này**, vì nó trả `get_ledger` về thân cũ (kết quả vẫn đúng). Sau file này (và sau rollback của nó) phải chạy lại `2026-11-18-v7-mo-so-tat-jit.sql` (MO-SO-NHANH-03).

Thứ tự với release: **chạy migration trước.** Release cũ chạy được với DB mới vì `get_ledger` không đổi kết quả. Release mới trên DB cũ thì mở Lịch sử báo "Không tải được lịch sử", sổ vẫn đọc được.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, `ANALYZE`. Băm JSON của `get_ledger` mọi sổ trên bản cũ, chạy migration hai lượt, băm lại: phải trùng từng sổ. `get_ledger_events` trả đúng `events` và `version` của `get_ledger` ở mọi sổ. Chạy rollback rồi nâng lại, băm vẫn trùng. Checker đạt.
2. **Cửa sổ dừng ghi:** dừng timer `v7-reconcile-auto` và đợi lượt đang chạy xong, dừng API, dump kèm hash, áp migration với `ON_ERROR_STOP`, đối soát tổng từng khách và số event trước và sau, checker, bật lại API và timer.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha` như các đợt trước.
4. **Sau:** đo lại thân và thời gian GET sổ từ trình duyệt, mở Lịch sử một sổ lớn; ghi vào nhật ký `docs/deploys/`.

Rollback: release cũ trước (`webdebit-release.sh deploy <sha>`), rồi nếu muốn gỡ hàm thì chạy `2026-11-04-v7-ledger-events.rollback.sql` (`get_ledger` về bản `2026-10-29-v7-phu-phi-b-p2.sql`, bỏ hai hàm mới). Không đụng dữ liệu.

## Đọc dòng sổ gốc theo container — nâng DB đang có (ĐÃ CHẠY trên hao 4/11/2026)

Đã chạy 4/11/2026, xem [nhật ký](deploys/2026-11-04-index-container.md).

Migration `cong-no-web-handoff/tools/migrations/2026-11-04-v7-index-container.sql` thêm hai index biểu thức (`legacy_row_container_key`, `legacy_trip_rev_container_key`), chạy `ANALYZE` hai bảng và thay thân `list_legacy_trip_refs` (`IN (SELECT ...)` thành `= ANY(mảng)`). Kết quả hàm giữ nguyên từng byte. Không đổi cột, ràng buộc, loại event, dữ liệu hay quyền. Chạy lại được. **Chạy sau `2026-11-01-v7-chan-trung-hang-cho.sql`; chạy lại migration đó thì phải chạy lại file này**, vì nó trả về thân hàm cũ (vẫn đúng kết quả, chỉ chậm).

Dùng `CREATE INDEX` thường trong transaction, không `CONCURRENTLY`: hai bảng nhỏ, mỗi index dưới 0,2 giây, chỉ chặn ghi và đã nằm trong cửa sổ dừng ghi. Đổi thân `_normalize_key` về sau thì phải `REINDEX` hai index này trong cùng migration, nếu không index giữ khóa cũ và hàm trả thiếu dòng.

Thứ tự với release: độc lập, release cũ và mới đều gọi cùng một hàm. Chạy migration rồi đổi release.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử. Ghi đầu vào thật của hàm ở mọi sổ (chỉ đọc), thêm bộ đầu vào lạ (mọi container của sổ gốc, chữ thường, có khoảng trắng và NBSP, chuỗi rỗng, lặp, số không tồn tại). Băm JSON trên bản cũ, chạy migration hai lượt, băm lại: phải trùng. Dump DB thử đã có index rồi restore sang DB thử thứ hai, phải thành công (index biểu thức gọi hàm người dùng là chỗ dễ hỏng khi restore). Checker đạt.
2. **Cửa sổ dừng ghi:** dừng timer `v7-reconcile-auto` và đợi lượt đang chạy xong, dừng API, dump kèm hash, áp migration với `ON_ERROR_STOP`, đối soát tổng từng khách và số event trước và sau, checker, bật lại API và timer.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha` như các đợt trước.
4. **Sau:** phát lại cùng đầu vào trên DB thật, chỉ đọc. So băm với lần đo trước cửa sổ nếu chưa có event mới; ghi thời gian trước và sau vào nhật ký `docs/deploys/`.

Sau khi restore DB bằng `pg_restore` tay, chạy `ANALYZE` (hoặc đợi autovacuum; `v7_backup.py restore` tự chạy từ 9/12/2026): `pg_dump` không mang thống kê, chưa có thống kê thì planner quét tuần tự và hàm chậm hơn cả bản cũ (đo 4/11/2026: 234 ms so với 159 ms; sau `ANALYZE` còn dưới 20 ms). Kết quả vẫn đúng, chỉ chậm.

Rollback: chạy lại `2026-11-01-v7-chan-trung-hang-cho.sql` (trả thân hàm cũ, hai hàm còn lại trong file trùng bản hiện hành), rồi `DROP INDEX sokhach.legacy_row_container_key, sokhach.legacy_trip_rev_container_key;` dưới `sokhach_owner` nếu muốn bỏ index. Release cũ chạy được với DB mới.

## Máy canh báo email (CANH-BAO-01) — timer `v7-watchdog`

Không có SQL: mã lên bằng `Deploy hao` ([quyết định](decisions/canh-bao-01.md), [spec](../specs/v7-canh-bao.md)). Chưa cài timer thì release mới không đổi gì.

`/etc/systemd/system/v7-watchdog.service`:

```ini
[Unit]
Description=V7 may canh: bao email khi may cong no loi hoac dung (CANH-BAO-01)
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=v7app
Group=v7app
EnvironmentFile=-/etc/webdebit/alert.env
Environment=PYTHONDONTWRITEBYTECODE=1
WorkingDirectory=/srv/v7/auto-releases/current
ExecStart=/usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_watchdog.py
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
TimeoutStartSec=180
```

`/etc/systemd/system/v7-watchdog.timer`:

```ini
[Unit]
Description=V7 may canh moi 15 phut (CANH-BAO-01)

[Timer]
OnCalendar=*:02/15
AccuracySec=1min
Persistent=false

[Install]
WantedBy=timers.target
```

Cài: đặt hai file, `systemd-analyze verify`, `daemon-reload`, `systemctl enable --now v7-watchdog.timer`. Chưa có link thì máy canh chỉ ghi journal: `journalctl -u v7-watchdog.service -n 5 -o cat`.

Bổ sung 18/11/2026 (nguồn booking, hộp việc): không đổi unit hay file nào trên `hao`, mã lên bằng `Deploy hao`. Máy canh đọc thêm `rows[].event_date` của `snapshot.json`, `road.json` và phần `inbox` của `/healthz` (API mới có sau lượt deploy này; API cũ thì phép kiểm hộp việc im). Muốn đổi khung "nguồn không có chuyến mới" (mặc định 3 ngày) thì thêm `WEBDEBIT_ALERT_SOURCE_DAYS=<số ngày>` vào `/etc/webdebit/alert.env`. Kiểm sau deploy: `sudo systemctl start v7-watchdog.service`, rồi `journalctl -u v7-watchdog.service -n 3 -o cat` ra `"ok": true`.

Bổ sung 18/11/2026 (bản sao ngoài máy, [nhật ký](deploys/2026-11-18-canh-bao-keo-ngoai-may.md)): drop-in `/etc/systemd/system/v7-watchdog.service.d/doc-log-ssh.conf` chỉ có `[Service]` `SupplementaryGroups=systemd-journal` (riêng unit này đọc journal, không thêm nhóm cho user `v7app`), và một dòng `WEBDEBIT_OFFSITE_PULL_KEYS=<nhãn>=<dấu vân>,…` trong `/etc/webdebit/alert.env`. Dấu vân lấy bằng `ssh-keygen -lf` trên từng dòng `webdebit-v7-offsite-pull*` của `authorized_keys` của `<admin>`; thêm hay bỏ một PC kéo thì sửa dòng này cùng lúc với `authorized_keys`. Ngưỡng mặc định 48 giờ, đổi bằng `WEBDEBIT_ALERT_OFFSITE_HOURS`. Tắt phép kiểm: xóa dòng khóa. Rollback hẳn: xóa drop-in, `daemon-reload`.

Bổ sung 9/12/2026 (làm mới bản thử, [`CANH-BAO-01`](decisions/canh-bao-01.md#bổ-sung-9122026-làm-mới-bản-thử)): không đổi unit hay file nào trên `hao`, mã (`tools/v7_staging_watch.py`) lên bằng `Deploy hao`. Máy canh hỏi `systemctl show` của `v7-staging-refresh.timer`/`.service` như phép kiểm timer, không đọc DB bản thử. Kiểm sau deploy: lệnh `systemd-run … --dry-run` ở bước 6 của mục [giấy bảo hiểm Zalo](#giấy-bảo-hiểm-zalo-bổ-sung-9122026--bước-chép-insurance_watch_copysh) không có dòng nào về bản thử; thêm `-p Environment=WEBDEBIT_ALERT_STAGING_HOURS=0` thì có đúng một câu "Bản thử chưa làm mới được từ … (quá 0 giờ)". Check riêng (tùy chủ sổ): tạo check `webdebit bản thử` như bước 1 của [Nhiều check](#nhiều-check-bổ-sung-23112026-audit-vận-hành-o2), thêm dòng `WEBDEBIT_ALERT_PING_URL_BANTHU=…` vào `alert.env`; chưa có thì bản thử đi chung check sao lưu. Map kiểm: `v7_staging_watch.check` → `tests/test_v7_staging_watch.py`; nối vào máy canh → `tests/test_v7_watchdog.py`.

**Bật email (chủ sổ làm):** tạo tài khoản healthchecks.io bằng email nhận cảnh báo. Thêm một check: chu kỳ 15 phút, thời gian chờ 45 phút. Sao chép link ping, đặt vào `/etc/webdebit/alert.env` dòng `WEBDEBIT_ALERT_PING_URL=…`, `root:v7app`, quyền 640. Không đưa link vào Git hay nhật ký.

**Thử:** chạy `v7_watchdog.py --test-fail` dưới `v7app` với cùng biến môi trường: email tới trong vài phút; lượt timer kế gửi email hết lỗi. Dừng thử: `systemctl stop v7-watchdog.timer` quá 60 phút thì có email, `start` lại thì hết.

**Tắt:** `systemctl disable --now v7-watchdog.timer`, rồi tắt hoặc xóa check trên healthchecks.io để không báo nhầm là máy dừng. Khi bảo trì `hao` lâu thì bấm Pause trên trang của check.

### Nhiều check (bổ sung 23/11/2026, audit vận hành O2)

Không đổi unit; mã lên bằng `Deploy hao`. Chưa thêm biến nào thì máy canh chạy y như cũ (mọi nhóm về check chính).

1. **Chủ sổ, trên healthchecks.io** (cùng tài khoản, gói miễn phí tới 20 check): đổi tên check cũ thành `webdebit nhịp sống`.
   Tạo bốn check mới, mỗi cái chu kỳ 15 phút, thời gian chờ 45 phút: `webdebit tiền`, `webdebit lưới an toàn`,
   `webdebit sao lưu`, `webdebit Zalo`. Trong trang từng check, mục *Notification Methods* phải bật email (check mới
   thường bật sẵn; tắt thì bấm bật). Muốn người thứ hai cũng nhận: *Integrations* → thêm email của người đó, bật cho mọi check.
2. **Claude, trên `hao`:** chép `/etc/webdebit/alert.env` ra thư mục backup, thêm bốn dòng
   `WEBDEBIT_ALERT_PING_URL_TIEN=…`, `WEBDEBIT_ALERT_PING_URL_LUOI=…`, `WEBDEBIT_ALERT_PING_URL_SAOLUU=…`,
   `WEBDEBIT_ALERT_PING_URL_ZALO=…` (giữ dòng cũ: check chính thành nhịp sống), giữ `root:v7app` 640.
   Chạy `sudo systemctl start v7-watchdog.service`; `journalctl -u v7-watchdog.service -n 1 -o cat` có `"checks": 5`.
3. **Thử một lần:** `--test-fail` như trên: mỗi check một email thử; lượt timer kế mỗi check một email hết lỗi. Chủ sổ xác
   nhận đủ năm email tới hộp thư (đóng E3 của [checklist chuyển hẳn](chuyen-han-checklist.md)).

Nhóm nào chưa có link riêng thì về check chính; riêng lưới an toàn chưa có link riêng thì đi chung check tiền. Nghỉ dài
(Tết) muốn yên thì Pause check của nhóm ồn (thường là tiền: nguồn chuyến trống), **không Pause nhịp sống**. Máy canh cũng
báo hai việc mới trong nhóm tiền: `reconcile.json` ghi `mode` khác `fix`, và cầu dao hơn 40 khách lệch giữ hai lượt liền. Hai việc này gỡ 10/12/2026 cùng máy đối soát.
Rollback: xóa bốn dòng, mọi nhóm về lại check chính.

**Bổ sung 9/12/2026: check giấy bảo hiểm** ([`CANH-BAO-01`](decisions/canh-bao-01.md#bổ-sung-9122026-check-riêng-cho-giấy-bảo-hiểm)).
Chủ sổ tạo check `webdebit giấy bảo hiểm` như bước 1 (chu kỳ 15 phút, chờ 45 phút, bật email). Claude làm như bước 2 với một
dòng `WEBDEBIT_ALERT_PING_URL_BAOHIEM=…` (backup trước, giữ `root:v7app` 640): lượt máy canh sau đó có `"checks"` hơn trước một.
Thử riêng check này: lệnh kiểm ở bước 6 của mục [giấy bảo hiểm Zalo](#giấy-bảo-hiểm-zalo-bổ-sung-9122026--bước-chép-insurance_watch_copysh),
thay `--dry-run` bằng `--test-fail baohiem`, ra `"checks": 1` và chỉ check này có email thử; lượt timer kế gửi email hết lỗi
khi job đang chạy đúng. Chưa có dòng này thì giấy bảo hiểm đi chung check Zalo. Rollback: xóa dòng.

**Bổ sung 25/12/2026: ảnh của Zalo audit viewer** ([`CANH-BAO-01`](decisions/canh-bao-01.md#bổ-sung-25122026-lượt-gắn-ảnh-của-zalo-audit-viewer)).
Merge xong `Deploy hao` đưa phần máy canh lên; trên PC chạy `zalo_agent_release.ps1 Deploy` để agent gửi thêm `photos`. Làm theo thứ tự nào cũng
được: thiếu một bên thì phần này im. Kiểm: `status.json` trên `hao` có `photos`, lượt máy canh sau đó không có câu "Zalo audit viewer". Check riêng (tùy
chủ sổ): tạo check `webdebit ảnh Zalo` như bước 1, thêm dòng `WEBDEBIT_ALERT_PING_URL_ANHZALO=…` như check giấy bảo hiểm, thử bằng `--test-fail anhzalo`.
Chưa có dòng này thì đi chung check Zalo. Rollback: xóa dòng.

Máy 15 phút trong API (O4): `/healthz` phần `inbox` có `auto_flags`, `auto_errors_last_round`, `auto_error_rounds`,
`last_write_at`. Nhóm tiền báo khi máy lỗi hai lượt liền, hay khi thiếu cờ so với `WEBDEBIT_ALERT_AUTO_FLAGS` (mặc định
`text,trips,prices,road,ps,headers,table`, đúng drop-in `auto-sheet.conf`; đã thôi Sheet sổ nợ thì bỏ `prices,headers`). Sửa `WEBDEBIT_AUTO_SHEET` có chủ ý thì sửa biến này
trong `alert.env` cùng lúc. Xem cờ đang chạy: `curl -s http://127.0.0.1:8780/healthz | python3 -m json.tool`.

### Bot WeChat (bổ sung 23/12/2026)

Cả bốn bước ĐÃ CHẠY trên `hao` 23/12/2026 ([nhật ký](deploys/2026-12-23-bot-wechat-quyen-doc-hai-check.md)), chủ sổ duyệt từng phần
([`CANH-BAO-01`](decisions/canh-bao-01.md#bổ-sung-23122026-bot-wechat-hỏi-đáp)). Phép kiểm bắt được gì
và không bắt được gì: [spec](../specs/v7-canh-bao.md#bot-wechat-bắt-được-gì-không-bắt-được-gì).

**Bước 1 và 2 làm trước khi merge**, vì merge là tự triển khai. Mã cũ bỏ qua cả drop-in lẫn hai link nên làm sớm không đổi gì (đã diễn tập). Merge trước
thì lượt máy canh kế gửi email "máy canh không có quyền đọc" vào check chính.

1. **Cho máy canh đọc đúng một file.** `/etc/systemd/system/v7-watchdog.service.d/bot-wechat.conf` (root, 644):

   ```ini
   # CANH-BAO-01 bo sung 23/12/2026: may canh doc dung mot file trang thai cua bot WeChat, chi doc.
   # Thu muc cua bot giu 0750, khong doi quyen file nao. Dau "-": chua co file thi may canh van chay.
   [Service]
   BindReadOnlyPaths=-/srv/v7/wechat-bot/status.json:/run/v7-bot-status/wechat.json
   Environment=WEBDEBIT_WECHAT_BOT_STATUS=/run/v7-bot-status/wechat.json
   ```

   `systemd-analyze verify /etc/systemd/system/v7-watchdog.service`, `daemon-reload`, `systemctl start v7-watchdog.service`; lượt đó
   phải ra dòng JSON như lượt trước. **Không ra dòng nào hay unit lỗi `226/NAMESPACE` là cả máy canh đã ngừng, không riêng phần WeChat:** xóa drop-in,
   `daemon-reload`, chạy lại ngay. `systemd-analyze verify` không bắt được lỗi này.
2. **Hai check riêng, bắt buộc.** Chủ sổ tạo trên healthchecks.io, cả hai chu kỳ 15 phút, bật email:
   - `webdebit bot WeChat`, thời gian chờ **20 phút**: `hao` tắt hay máy canh ngừng thì check này báo sau 35 phút (các check khác 60 phút);
   - `webdebit bot WeChat trong ngày`, thời gian chờ 45 phút.

   Thêm vào `alert.env` (backup trước, giữ `root:v7app` 640) `WEBDEBIT_ALERT_PING_URL_WECHAT=…`, `WEBDEBIT_ALERT_PING_URL_WECHAT_DEM=…`. Check mới chưa
   nhận ping nào thì không tự báo quá hạn. Thiếu link thứ nhất: lỗi bot dừng về check chính và **mất email nếu check chính đang đỏ**. Thiếu link thứ hai: phần
   trong ngày chỉ ghi journal.
3. **Merge, rồi kiểm sau `Deploy hao`:** `systemctl start v7-watchdog.service`, `journalctl -u v7-watchdog.service -n 3 -o cat` có `"checks": 8` (trước là 6)
   và không có câu "Bot WeChat". Thử email từng check bằng lệnh `systemd-run`
   ở bước 6 của mục [giấy bảo hiểm Zalo](#giấy-bảo-hiểm-zalo-bổ-sung-9122026--bước-chép-insurance_watch_copysh), thay `--dry-run` bằng `--test-fail wechat`, rồi `--test-fail wechatdem`.
4. **Dừng thử, có hẹn với người đang dùng bot:** `systemctl stop v7-wechat-kenh`, ghi giờ, chờ email, `start` lại, chờ email hết lỗi. Làm lại với
   `v7-wechat-bot`. Ghi hai khoảng thời gian vào nhật ký.

Ngưỡng 15 phút, máy canh 15 phút một lượt: đúng mục tiêu 35 phút. Đổi ngưỡng: `WEBDEBIT_ALERT_WECHAT_MINUTES=<3 tới 15>`.

**Cách gắn này chỉ đúng khi máy canh là oneshot.** Bot thay file bằng `rename` mỗi phút; mỗi lượt máy canh gắn lại nên thấy bản mới nhất, nhưng trong một lượt
thì bản đã gắn đứng yên. Đổi máy canh thành tiến trình chạy mãi thì phải đổi cách gắn, không thì bot luôn trông như im.

| Tình huống (đã diễn tập trên systemd 259) | Máy canh làm gì |
|---|---|
| Bot chưa ghi file, mất file hay mất cả thư mục bot | Vẫn chạy, báo "không có file"; có file lại thì tự hết |
| File mất quyền đọc, hay chưa có drop-in | Vẫn chạy, báo "máy canh không có quyền đọc" |
| `hao` vừa khởi động lại, `/run` trống | systemd tự dựng lại điểm gắn, không phải làm gì |
| Không dựng được điểm gắn (có file tên `/run/v7-bot-status`), hay drop-in thiếu dấu `-` lúc chưa có file | **Unit lỗi 226, mọi nhóm ngừng báo**; chỉ còn email quá hạn của healthchecks.io |

Ngoài unit, `/run/v7-bot-status/wechat.json` là file trống, nên chạy tay bằng `sudo -u v7app` sẽ báo "không có file": dùng `systemctl start v7-watchdog.service`,
hoặc thêm hai dòng của drop-in vào `systemd-run` bằng `-p`.

**Quay lại, theo đúng thứ tự** (xóa drop-in trước thì mã mới báo nhầm; để hai check chạy mà mã cũ không ping thì chúng báo quá hạn):

1. Chủ sổ bấm Pause hai check WeChat.
2. Quay mã về bản trước (revert PR, hoặc quay tay theo [Rollback](hao-auto-deploy.md#rollback)); `"checks"` về 6.
3. Xóa drop-in, `daemon-reload`, `systemctl start v7-watchdog.service` ra dòng JSON như trước; xóa hai dòng link.

`Deploy hao` tự quay lại vì kiểm sống lỗi cũng là bước 2: quá 35 phút chưa lên lại được thì Pause hai check. Làm lại từ đầu: đặt lại drop-in và hai link trước, rồi mới
lên mã; ping đầu tiên tự bỏ Pause. Tắt hẳn bot có chủ ý (`systemctl disable --now v7-wechat-bot v7-wechat-kenh`) thì máy canh tự im, không cần Pause.

### Ổ cứng (bổ sung 3/12/2026) — timer `webdebit-smart`

Mã đọc (`tools/v7_smart_watch.py`) lên bằng `Deploy hao`; chưa cài timer thì thư mục kết quả không có và phép kiểm im. Đọc SMART
cần root trên thiết bị ổ, máy canh thì chạy dưới `v7app` với `PrivateDevices`, nên một unit root riêng đọc rồi ghi JSON cho máy
canh. Unit chạy script shell trong `/usr/local/sbin` (gói cấu hình đã chép thư mục này và `webdebit-*` của systemd), không chạy
mã của release dưới root. `smartmontools` đã có sẵn trên `hao`.

`/usr/local/sbin/webdebit-smart-read` (root, 755):

```sh
#!/bin/sh
# CANH-BAO-01 (bo sung 3/12/2026): doc SMART tung o cho may canh. Chay duoi root boi webdebit-smart.service.
# Chi doc o; ghi /var/lib/webdebit-smart/<o>.json cho may canh (v7app) doc. Khong chay ma cua release duoi root.
set -u
out=/var/lib/webdebit-smart
for disk in $(lsblk -dno NAME,TYPE,TRAN | awk '$2 == "disk" && $3 != "usb" {print $1}'); do
    timeout 120 smartctl --json=c -H -A -l error "/dev/$disk" > "$out/$disk.json.tmp"
    mv -f "$out/$disk.json.tmp" "$out/$disk.json"
done
```

`smartctl` thoát khác 0 cả khi đọc được (mã là bit trạng thái), nên script không dừng theo mã; máy canh đọc `exit_status` trong
JSON. Không lấy `-i` để file không có số serial. Ổ USB bị bỏ qua để cắm USB không thành báo "không mở được ổ".

`/etc/systemd/system/webdebit-smart.service`:

```ini
[Unit]
Description=Doc SMART o cung cho may canh (CANH-BAO-01, bo sung 3/12/2026)

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/webdebit-smart-read
StateDirectory=webdebit-smart
StateDirectoryMode=0755
UMask=0022
TimeoutStartSec=600
NoNewPrivileges=true
PrivateNetwork=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
```

`/etc/systemd/system/webdebit-smart.timer`:

```ini
[Unit]
Description=Doc SMART o cung moi gio (CANH-BAO-01)

[Timer]
OnCalendar=*:50
AccuracySec=1min
Persistent=true

[Install]
WantedBy=timers.target
```

Cài: đặt ba file, `systemd-analyze verify webdebit-smart.service webdebit-smart.timer`, `daemon-reload`,
`systemctl start webdebit-smart.service`. **Đạt khi** `/var/lib/webdebit-smart/sda.json` có (644 root, thư mục 755) và
`smart_status.passed` là `true`. Rồi `systemctl enable --now webdebit-smart.timer`. Máy canh không cần đổi unit: mốc nằm ở
`/var/lib/v7-watchdog/smart.json` (thư mục riêng đã có từ lưới an toàn), lượt đầu lấy mốc.

Máy canh báo về nhóm **sao lưu** khi: ổ tự báo hỏng (SMART FAILED) hoặc smartctl không mở được ổ; có sector đang đọc không được
(197) hay hỏng không sửa được (198), báo tới khi về 0; số sector đã thay (5) hay số lỗi trong nhật ký lỗi của ổ tăng so với mốc,
báo 24 giờ rồi tự hết (tăng tiếp thì báo lại); kết quả cũ quá 3 giờ. Xem tay: `sudo smartctl -H -A -l error /dev/sda`.

**Thử không gửi email:** dưới `v7app` trong sandbox của máy canh, trỏ `WEBDEBIT_SMART_DIR` vào một thư mục có JSON giả báo
hỏng rồi chạy `--dry-run`; dòng "Ổ cứng … tự báo sắp hỏng" phải có trong kết quả.

**Tắt:** `systemctl disable --now webdebit-smart.timer`, xóa ba file, `daemon-reload`, `rm -r /var/lib/webdebit-smart` (thư mục
không có thì phép kiểm im). `/var/lib/v7-watchdog/smart.json` để lại cũng không sao.

### Diễn tập phục hồi hằng tuần (bổ sung 8/12/2026) — task `Webdebit V7 Restore Drill`

Quyết định: [`PHUC-HOI-THU-01`](decisions/phuc-hoi-thu-01.md) (ĐỀ XUẤT); spec: [v7-phuc-hoi-thu](../specs/v7-phuc-hoi-thu.md).
PC kéo bản sao chạy `tools/v7_restore_drill.py`: giải mã bản mới nhất đã kéo, phục hồi vào PostgreSQL dùng một lần trong
Docker, chạy checker, dọn sạch, gửi một dòng JSON lên `hao`. Máy canh đọc kết quả bằng `tools/v7_restore_watch.py` (lên bằng
`Deploy hao`); thư mục kết quả chưa có thì im. Không đổi unit nào của `hao`, không chạy mã release dưới root.

**Trên `hao` (một lần, sudo; xin lượt, nhật ký trong `deploys/`).** Chép `~/.ssh/authorized_keys` của `<admin>` vào
`<evidence_dir>` trước. Lệnh nhận `/usr/local/sbin/webdebit-restore-report` (root, 755; gói cấu hình đã chép `/usr/local/sbin`):

```sh
#!/bin/sh
# PHUC-HOI-THU-01: nhan ket qua dien tap phuc hoi tu PC. Lenh bat buoc cua mot khoa SSH (authorized_keys command=).
# Nhan la doi so co dinh trong authorized_keys, PC khong chon duoc. Doc toi da 4096 byte stdin, ghi nguyen van vao
# /var/lib/webdebit-restore-drill/<nhan>.json cho may canh (v7app, qua nhom) doc; may canh kiem noi dung.
set -eu
label=${1:-}
case $label in
    ''|-*|*[!a-z0-9-]*) echo "bad label" >&2; exit 2 ;;
esac
[ "${#label}" -le 32 ] || { echo "bad label" >&2; exit 2; }
dir=/var/lib/webdebit-restore-drill
umask 027
tmp=$(mktemp "$dir/.$label.XXXXXX")
trap 'rm -f "$tmp"' EXIT
head -c 4096 > "$tmp"
chmod 640 "$tmp"
mv -f "$tmp" "$dir/$label.json"
trap - EXIT
echo ok
```

```bash
sudo install -d -o <admin> -g v7app -m 2750 /var/lib/webdebit-restore-drill
```

Nhóm `v7app` thừa hưởng theo bit setgid nên máy canh (chạy dưới `v7app`, `ProtectSystem=strict` vẫn đọc được `/var/lib`) đọc được
file 640. Thêm đúng một dòng vào `authorized_keys` của `<admin>` (khóa công khai ở bước PC 1; `<nhãn>` là tên PC, chữ thường):

```text
restrict,from="<pc_ip>",command="/usr/local/sbin/webdebit-restore-report <nhãn>" ssh-ed25519 AAAA… webdebit-v7-restore-report
```

**Trên PC (PowerShell, chủ máy).**

1. Khóa SSH riêng để báo kết quả (cách tạo và lưu ý PowerShell 7 như [O1](#o1-khóa-trên-pc-powershell-user-chủ-máy)):
   `ssh-keygen -t ed25519 -N '""' -C webdebit-v7-restore-report -f "$env:USERPROFILE\.ssh\webdebit-v7-restore-report-ed25519"`.
   `known_hosts` đã có khóa máy của `<hao_ip>` từ task kéo.
2. Thư mục riêng `<drill_tools>` (không dùng chung thư mục ghim của task kéo, để đổi bản này không đụng task kéo), quyền như O4.
   Chép `cong-no-web-handoff/tools/v7_restore_drill.py` và `v7_backup.py` **của cùng một commit** vào đó; `Get-FileHash` phải
   bằng `git show <commit>:<đường dẫn> | sha256sum` (chép bằng `git show … > file` ở Git Bash để giữ LF, không chép từ checkout
   Windows đã đổi sang CRLF).
3. Bản clone trần để lấy checker và bảng băm theo commit (job tự `fetch` `main` mỗi lượt, lỗi mạng thì dùng bản đang có):
   `git clone --bare --single-branch --branch main https://github.com/ThienThanhLogs/webdebit.git "<drill_tools>\repo.git"`.
4. Lượt đầu chạy tay để thấy kết quả (đường dẫn đầy đủ của `age.exe`, `docker.exe`, `git.exe`; Task Scheduler không chắc có
   cùng `PATH`):

```powershell
& "<python_dir>\python.exe" -I "<drill_tools>\v7_restore_drill.py" --pulled "<pc_dir>" --identity "$env:USERPROFILE\.ssh\webdebit-v7-backup-age-key.txt" --repo "<drill_tools>\repo.git" --label <nhãn> --report-host <hao_ip> --report-user <admin> --report-key "$env:USERPROFILE\.ssh\webdebit-v7-restore-report-ed25519" --age "<age.exe>" --docker "<docker.exe>" --git "<git.exe>" --ssh "C:\Windows\System32\OpenSSH\ssh.exe" --force
```

**Đạt khi** mã thoát 0, dòng cuối `<pc_dir>\restore-drill.log` là `<giờ> PASS step=done archive=… tables=<N> customers=<M>
checker=<commit> … | reported`, `docker ps -a --filter label=codex.test` không còn container `webdebit-restore-drill-*`, `%TEMP%`
không còn `webdebit-restore-drill-*`; trên `hao` có `/var/lib/webdebit-restore-drill/<nhãn>.json` (640, nhóm `v7app`) và
`sudo -u v7app … v7_watchdog.py --dry-run` không có dòng "Diễn tập phục hồi". Mã thoát 2 là hỏng (bước và chi tiết ở log);
3 là đạt mà không gửi được lên `hao` (khóa, `authorized_keys`, mạng).

5. Lịch: gọi mỗi ngày, job tự bỏ qua khi lượt đạt gần nhất chưa gần 7 ngày (in `NOT DUE`, không ghi log). Giờ chọn lúc PC thường
   bật và Docker đang chạy; Docker tắt thì lượt là `SKIP`, hôm sau thử lại. Chạy khi chủ máy đăng nhập như task kéo:

```powershell
Register-ScheduledTask -TaskName 'Webdebit V7 Restore Drill' -Description 'Diễn tập phục hồi bản V7 đã kéo vào PostgreSQL dùng một lần trong Docker (v7_restore_drill.py, PHUC-HOI-THU-01)' -Action (New-ScheduledTaskAction -Execute '<python_dir>\pythonw.exe' -Argument '-I "<drill_tools>\v7_restore_drill.py" --pulled "<pc_dir>" --identity "<pc_ssh_dir>\webdebit-v7-backup-age-key.txt" --repo "<drill_tools>\repo.git" --label <nhãn> --report-host <hao_ip> --report-user <admin> --report-key "<pc_ssh_dir>\webdebit-v7-restore-report-ed25519" --age "<age.exe>" --docker "<docker.exe>" --git "<git.exe>" --ssh "C:\Windows\System32\OpenSSH\ssh.exe"') -Trigger (New-ScheduledTaskTrigger -Daily -At 12:15) -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 45) -MultipleInstances IgnoreNew) -Principal (New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited)
```

`Start-ScheduledTask` rồi `Get-ScheduledTaskInfo`: `LastTaskResult` 0 (lượt vừa chạy tay còn mới nên job in `NOT DUE`).

**Máy canh** (nhóm sao lưu, [spec](../specs/v7-canh-bao.md)): báo khi lượt gần nhất của mọi PC là hỏng (nêu bước, giờ, PC), hoặc
không PC nào đạt trong 8 ngày (`WEBDEBIT_ALERT_RESTORE_DAYS` trong `alert.env`). File sai khuôn thì báo "Không đọc được kết quả
… của PC <nhãn>". Thử không gửi email: dưới `v7app` trỏ `WEBDEBIT_RESTORE_DRILL_DIR` vào thư mục có `<nhãn>.json` giả với
`"status":"FAIL"` rồi chạy `--dry-run`.

**Hỏng thì làm gì.** Đọc dòng cuối `restore-drill.log` trên PC (`detail=`): `pick`/`checksum` là task kéo có vấn đề (xem
`pull.log`); `decrypt` là sai khóa age; `globals`/`database`/`restore` là bản hay gói cấu hình không dựng lại được, làm tay theo
[O5](#o5-phục-hồi-thử-từ-bản-trên-pc-sau-khi-cài-và-hằng-tháng) và [K4](#k4-kiểm-trên-pc-sau-khi-cài-và-hằng-tháng-cùng-o5) để
thấy lỗi; `catalog` là DB phục hồi không khớp bảng băm nào trên `main` (`detail` nêu tên hàm/view lệch); `checker` là checker
sau triển khai báo lỗi trên bản phục hồi; `cleanup` là còn sót container hay thư mục giải mã, xóa tay. Sửa xong chạy lại bằng
`--force`.

**Tắt:** `Disable-ScheduledTask -TaskName 'Webdebit V7 Restore Drill'` trên PC; trên `hao` xóa dòng `authorized_keys`,
`/usr/local/sbin/webdebit-restore-report` và `/var/lib/webdebit-restore-drill` (thư mục không có thì máy canh im). Thêm PC thứ
hai: một khóa và một dòng `authorized_keys` với nhãn khác; máy canh lấy lượt mới nhất của mọi PC.

Map kiểm: `v7_restore_drill.execute/match_commit/due` → `tests/test_v7_restore_drill.py` (lệnh giả, tar thật nhỏ);
`v7_restore_watch.check` → `tests/test_v7_restore_watch.py`; nối vào máy canh → `tests/test_v7_watchdog.py`; cả ba trong
`npm run check`. Không chứng minh Task Scheduler, `authorized_keys`, lệnh nhận hay Docker thật: phần đó ở nhật ký cài.

### Giấy bảo hiểm Zalo (bổ sung 9/12/2026) — bước chép `insurance_watch_copy.sh`

Quyết định: [`BAO-HIEM-ZALO-01`](decisions/bao-hiem-zalo-01.md) F3 và
[`CANH-BAO-01`](decisions/canh-bao-01.md#bổ-sung-9122026-job-giấy-bảo-hiểm-zalo); spec:
[F3](../specs/v7-bao-hiem-zalo.md#f3-cảnh-báo-khi-job-đứng-giao-9122026). Mã đọc (`tools/v7_insurance_watch.py`) lên bằng
`Deploy hao`; thư mục `/srv/v7/insurance/watch` chưa có thì phép kiểm im. Job chạy dưới `aohanh` và để file trong nhà `aohanh`,
máy canh chạy dưới `v7app` với `ProtectHome=true`, nên một script trong crontab của `aohanh` chép ba file trạng thái ra chỗ máy
canh đọc được. Không đổi unit máy canh, không nới quyền nhà `aohanh`, không chạy mã của release dưới `aohanh`.

**ĐÃ CÀI trên `hao` 9/12/2026** ([nhật ký](deploys/2026-12-09-canh-bao-bao-hiem-zalo-f3.md)); lượt máy canh thật đầu tiên 05:17
giờ VN không báo gì.

**Cài (dưới `aohanh`; nhật ký trong `deploys/`).**

1. Backup crontab: `crontab -l > ~/webdebit-insurance/backup-<giờ UTC>-f3/crontab` (thư mục 700).
2. Script chép tay như các tool khác của job, từ commit đã merge, giữ LF:
   `git show <commit>:cong-no-web-handoff/tools/insurance_watch_copy.sh > ~/webdebit-insurance/tools/insurance_watch_copy.sh`,
   rồi `chmod 755`; `sha256sum` phải bằng bản trong commit.
3. Thư mục cho máy canh: `(umask 027; mkdir /srv/v7/insurance/watch)`, ra `drwxr-s--- aohanh:v7app` như `pdf/`: thư mục cha
   `aohanh:v7app` có setgid nên thư mục mới tự mang nhóm `v7app` và bit setgid. Không dùng `install -m` hay `chmod`: `aohanh`
   không ở nhóm `v7app` nên kernel bỏ bit setgid khi `aohanh` đổi quyền thư mục đó, và bản chép sau đó mang nhóm `aohanh`.
4. Chạy một lần, lúc không có lượt nhập hay ghi phí đang chạy (log chỉ chép khi `job.lock` rảnh):
   `/bin/sh ~/webdebit-insurance/tools/insurance_watch_copy.sh`. **Đạt khi** `watch/` có `copied`, `status.json`,
   `import-last.log`, `post-last.log` (640, nhóm `v7app`) và giờ sửa của ba bản chép bằng giờ sửa của file gốc.
5. Thêm đúng một dòng vào crontab, giữ nguyên các dòng khác (so `crontab -l` trước và sau):

```text
1-59/5 * * * * /bin/sh /home/aohanh/webdebit-insurance/tools/insurance_watch_copy.sh 2>&1 | /usr/bin/logger -t webdebit-insurance-watch
```

   Phút 1, 6, 11…: một phút trước mỗi lượt máy canh (`*:02/15`), lệch khỏi phút 0 của hai cron của job.
6. Kiểm dưới `v7app` trong sandbox của máy canh, không gửi email:

```bash
sudo systemd-run --wait --pipe --quiet -p User=v7app -p Group=v7app -p SupplementaryGroups=systemd-journal \
  -p StateDirectory=v7-watchdog -p StateDirectoryMode=0700 -p EnvironmentFile=/etc/webdebit/alert.env \
  /usr/bin/python3 <current>/cong-no-web-handoff/tools/v7_watchdog.py --dry-run
```

   Job chạy đúng thì không có dòng "Giấy bảo hiểm Zalo". Thử câu báo: tạo `/srv/v7/insurance/watch-thu` như bước 3, chép các
   file của `watch/` vào bằng `cp --preserve=timestamps`, lùi giờ sửa của `copied` một giờ (`touch -d '-1 hour'`), thêm
   `-p Environment=WEBDEBIT_INSURANCE_WATCH_DIR=/srv/v7/insurance/watch-thu` vào lệnh trên: chỉ có một câu "bước chép trạng thái
   … dừng từ …". Xóa `watch-thu` sau đó.

**Máy canh** (nhóm bảo hiểm, cả ngày đêm; check riêng `webdebit giấy bảo hiểm` từ 9/12/2026, chưa có link thì chung check Zalo,
xem [Nhiều check](#nhiều-check-bổ-sung-23112026-audit-vận-hành-o2)): bảng ca và ngưỡng ở [spec F3](../specs/v7-bao-hiem-zalo.md#f3-cảnh-báo-khi-job-đứng-giao-9122026).
Từ F4 (16/12/2026) `status.json` do kênh bot Zalo ghi ở `/srv/v7/zalo-giay`, và mốc `/var/lib/v7-watchdog/bao-hiem-zalo.json` thôi dùng.

**Hỏng thì làm gì.**

- Bước chép dừng: `journalctl -t webdebit-insurance-watch`, `crontab -l` của `aohanh` còn dòng không, `systemctl status cron`.
  Hai cron của job nằm cùng crontab nên có thể cũng đã dừng.
- Nhóm bảo hiểm chưa mở: câu báo kèm số đếm của trang (khóa `open` trong `status.json`); xử lý theo
  [nhật ký F2](deploys/2026-12-08-bao-hiem-zalo-f2.md), khởi động lại container có thể kẹt lại như lần đó.
- Bộ đọc booking không ghé, lỗi hay sót tin: đọc khóa `booking` của `status.json` gốc; sót tin thì so với máy có Zalo như tiêu
  chí (a) của F2.
- "Không đọc được trạng thái extension", hay booking không ghé mà `status.json` gốc vẫn mới: xem file gốc có là symlink (ở file
  hay thư mục) hoặc lớn quá 1 MiB không. Script chép bỏ symlink và chỉ lấy 1 MiB vì container ghi được thư mục đó.
- Bước nhập hay bước ghi phí: đọc `~/webdebit-insurance/import-last.log`, `post-last.log` (dòng `failed <băm> <lớp lỗi>` của
  bước nhập nêu PDF lỗi). Không có kết quả mới mà crontab còn dòng: xem có lượt treo giữ `job.lock` không
  (`pgrep -af 'insurance_(import_downloads|post)'`).

**Tắt:** xóa dòng crontab thì 20 phút sau máy canh báo bước chép dừng; gỡ hẳn thì xóa dòng crontab rồi
`rm -r /srv/v7/insurance/watch` (máy canh im). `bao-hiem-zalo.json` để lại cũng không sao.

Map kiểm: `v7_insurance_watch.check` → `tests/test_v7_insurance_watch.py` (file giả, giờ giả; trên Linux chạy chính script
chép); nối vào máy canh → `tests/test_v7_watchdog.py`; cả hai trong `npm run check`. Không chứng minh crontab, quyền thật trên
`hao` hay extension thật: phần đó ở nhật ký cài.

### Mọi job: máy PC tự báo, container trên hao (bổ sung 9/12/2026) — `webdebit-job-report`, task `Webdebit Job Report`

Quyết định: [`JOB-01`](decisions/job-01.md) phần 2; spec: [van-hanh-danh-sach-job](../specs/van-hanh-danh-sach-job.md#phần-2-máy-tự-báo-máy-canh-và-tab-máy-chạy).
Mã đọc (`web/v7_job_status.py`, dùng chung cho máy canh và khối Mọi job của tab Máy chạy) lên bằng `Deploy hao`; thư mục báo
chưa có thì cả hai im. Không đổi DB, unit API hay máy canh.

**Trên `hao` (một lần, sudo; xin lượt phiên điều phối, nhật ký trong `deploys/`).** Chép `~/.ssh/authorized_keys` của `<admin>`
vào `<evidence_dir>` trước. Chép ba file từ **cùng một commit** đã merge (`git show <sha>:<đường> > file` để giữ LF):

```bash
sudo install -o root -g root -m 755 webdebit-job-report webdebit-job-report-local /usr/local/sbin/
sudo install -o root -g root -m 644 webdebit-job-report-local.service webdebit-job-report-local.timer /etc/systemd/system/
sudo install -d -o <admin> -g v7app -m 2770 /var/lib/webdebit-job-report
sudo systemctl daemon-reload && sudo systemctl enable --now webdebit-job-report-local.timer
```

Nguồn: `scripts/deploy/job-report/`. Thư mục 2770: `<admin>` (lệnh nhận qua SSH) và root (timer Docker) ghi, nhóm `v7app` (máy
canh, API) đọc file 640 nhờ bit setgid. Mỗi PC thêm đúng một dòng vào `authorized_keys` của `<admin>` (khóa ở bước PC 1; `<máy>`
là tên máy trong danh sách job: `msi`, `anhhao`; tên `hao` lệnh nhận từ chối):

```text
restrict,from="<pc_ip>",command="/usr/local/sbin/webdebit-job-report <máy>" ssh-ed25519 AAAA… webdebit-job-report
```

Email (JOB-01, check riêng như đề xuất của spec): tạo check `webdebit mọi job` như bước 1 của
[Nhiều check](#nhiều-check-bổ-sung-23112026-audit-vận-hành-o2), chu kỳ 15 phút, chờ 45 phút; thêm
`WEBDEBIT_ALERT_PING_URL_MAYPC=…` vào `/etc/webdebit/alert.env`. Chưa có thì nhóm này báo về check chính.

**Trên PC (PowerShell, chủ máy, làm cho từng máy).**

1. Khóa SSH riêng: `ssh-keygen -t ed25519 -N '""' -C webdebit-job-report -f "$env:USERPROFILE\.ssh\webdebit-job-report-ed25519"`.
   `known_hosts` đã có khóa máy của `<hao_ip>` từ task kéo.
2. Thư mục riêng `<job_tools>` (không dùng chung thư mục ghim của task kéo hay diễn tập). Chép `cong-no-web-handoff/tools/job_reporter.py`
   và `cong-no-web-handoff/web/v7_jobs.json` **của cùng một commit** (`git show <commit>:<đường> > file` ở Git Bash); ghi commit vào
   `<job_tools>\COMMIT`. Đổi danh sách job thì chép lại cả hai.
3. Lượt đầu chạy tay, xem khối JSON rồi gửi thật:

```powershell
& "<python_dir>\python.exe" -I "<job_tools>\job_reporter.py" --jobs "<job_tools>\v7_jobs.json" --label <máy> --dry-run
& "<python_dir>\python.exe" -I "<job_tools>\job_reporter.py" --jobs "<job_tools>\v7_jobs.json" --label <máy> --report-host <hao_ip> --report-user <admin> --report-key "$env:USERPROFILE\.ssh\webdebit-job-report-ed25519" --ssh "C:\Windows\System32\OpenSSH\ssh.exe" --git "<git.exe>"
```

   **Đạt khi** mã thoát 0, dòng cuối `%LOCALAPPDATA%\webdebit-job-reporter\job-reporter.log` là `SENT jobs=<N> …`, trên `hao` có
   `/var/lib/webdebit-job-report/<máy>.json` (640, nhóm `v7app`). Mã 3 là không gửi được (khóa, `authorized_keys`, mạng).
4. Lịch 5 phút một lần, ẩn (`pythonw`; script tự chạy powershell, ssh, git không cửa sổ), khi chủ máy đăng nhập:

```powershell
Register-ScheduledTask -TaskName 'Webdebit Job Report' -Description 'Báo tình trạng job của máy lên hao (job_reporter.py, JOB-01)' -Action (New-ScheduledTaskAction -Execute '<python_dir>\pythonw.exe' -Argument '-I "<job_tools>\job_reporter.py" --jobs "<job_tools>\v7_jobs.json" --label <máy> --report-host <hao_ip> --report-user <admin> --report-key "<pc_ssh_dir>\webdebit-job-report-ed25519" --ssh "C:\Windows\System32\OpenSSH\ssh.exe" --git "<git.exe>"') -Trigger (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)) -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 4) -MultipleInstances IgnoreNew) -Principal (New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited)
```

**Kiểm sau cài.** Trên `hao`, dưới `v7app`: `sudo systemd-run --quiet --wait --pipe --collect -p User=v7app -p Group=v7app
-p SupplementaryGroups=systemd-journal -p EnvironmentFile=/etc/webdebit/alert.env
/usr/bin/python3 <current>/cong-no-web-handoff/tools/v7_watchdog.py --dry-run` không có dòng nào về MSI, PC hay container (thiếu
nhóm `systemd-journal` thì có thêm dòng báo giả "thiếu nhóm systemd-journal"). `ref` của job Docker là tên container thật trong
`docker ps` (compose đặt `<project>-<service>-<số>`, ví dụ `hermes-web-hermes-1`), không phải tên project.
Tab Máy chạy có khối "Mọi job trên mọi máy", mỗi máy một nhóm, "Báo lúc …" mới. Thử báo (theo tiêu chí của spec, trong giờ 7–20):
`Disable-ScheduledTask 'Webdebit Job Report'` trên một PC 25 phút thì máy canh có câu "<máy> im từ …" và check `webdebit mọi job`
đỏ, có email; `Enable-ScheduledTask` thì lượt sau xanh. Ghi giờ và kết quả vào nhật ký cài.

**Máy canh** (nhóm `maypc`): máy PC im quá 20 phút trong 7–20 giờ; với job `alert: may-pc` trên PC: task/job đang tắt, không thấy
trên máy, lỗi 2 lượt liền, quá `late_after` chưa chạy, task `always_on` không chạy; job `paused`/`off` mà đang bật; Hermes gateway
không chạy khi máy có job Hermes cần canh. Cả ngày đêm: container `alert: may-pc` trên `hao` không chạy, `hao.json` cũ quá 20 phút.
File sai khuôn thì "Không đọc được file báo job của <máy>". Job canh nơi khác (`zalo`, `sao-luu`…) chỉ hiện trên tab, không email
lần hai. Commit lệch bản ghim, file sửa tay chỉ hiện trên tab (phần 3).

**Hỏng thì làm gì.** Máy im: PC tắt hay mất mạng, hoặc đọc dòng cuối `job-reporter.log` (`FAIL` là không gửi được: thử lệnh ở bước 3
bỏ `--dry-run`). Job lỗi hay trễ: xem task đó trong Task Scheduler hoặc `hermes cron list` trên máy; máy báo không đổi gì.
Container: `docker ps -a`, `docker logs` của container đó. `hao.json` cũ: `systemctl status webdebit-job-report-local`.

**Tắt:** `Disable-ScheduledTask 'Webdebit Job Report'` trên PC (máy đó thành "im": muốn máy canh im hẳn thì xóa thêm
`<máy>.json`); xóa dòng `authorized_keys`; `systemctl disable --now webdebit-job-report-local.timer`; gỡ hẳn thì xóa
`/var/lib/webdebit-job-report` (máy canh và tab im) và Pause check `webdebit mọi job`. Không dữ liệu nào của sổ bị đụng.

Map kiểm: `v7_job_status.parse/machines/check` → `tests/test_v7_job_status.py`; `job_reporter` → `tests/test_job_reporter.py`
(mẫu JSON của `Get-ScheduledTaskInfo`, `executions.db` mẫu, Git thật); hai script sh → `tests/test_deploy_job_report.py` (chỉ
Linux); nối vào máy canh → `tests/test_v7_watchdog.py`; khối trên tab → `preview/test-may-chay-browser.js`. Không chứng minh
Task Scheduler, `authorized_keys`, Docker hay healthchecks.io thật: phần đó ở nhật ký cài.

## Bot Zalo hỏi đáp (ZALO-BOT-01) — unit `v7-zalo-bot` và `v7-zalo-kenh`

Bộ não `v7-zalo-bot` ĐÃ CÀI trên `hao` 4/12/2026 cho ô chat trên web ([nhật ký](deploys/2026-12-04-hoi-dap-web.md)); kênh Zalo `v7-zalo-kenh` và user `v7zalokenh` ĐÃ CÀI 11/12/2026 ([nhật ký](deploys/2026-12-11-kenh-zalo.md)).

Spec: [`specs/zalo-bot.md`](../specs/zalo-bot.md). PR-1 chỉ trả câu cố định; trả lời số từ PR-2. Cài lần đầu theo [`TU-LAM-01`](decisions/tu-lam-01.md), ghi nhật ký trong `docs/deploys/`.

**Bộ não gọi API thế nào (từ 23/11/2026, audit API F4):** API chỉ tin header `Tailscale-User-Login` từ socket loopback của `tailscaled` (uid 0). Bộ não vẫn gửi header qua `127.0.0.1:8780`, nhưng phải khai uid của `v7zalobot` cho API là peer chỉ đọc: drop-in `/etc/systemd/system/v7-ledger-api.service.d/zalo-bot-peer.conf` với `[Service]` `Environment=WEBDEBIT_READ_ONLY_PEER_UIDS=<id -u v7zalobot>`, rồi `daemon-reload` và restart API. uid này chỉ được GET (POST nhận 403 `READ_ONLY_PEER`), login vẫn qua danh sách ACCESS-01 và vai trò QUYEN-01. Thiếu drop-in thì mọi lượt gọi của bot nhận 403 `UNTRUSTED_LOCAL_PEER` (journal API ghi uid). Không bao giờ khai uid 0 hay uid của kênh `v7zalokenh`.

**Vì sao hai user và chặn mạng:** trước 23/11/2026 API tin header `Tailscale-User-Login` từ mọi tiến trình loopback, và header đó mở được cả đường ghi. Kênh chạy zca-js (mã bên thứ ba), nên unit chặn kênh tới `127.0.0.1:8780` và dải tailnet; bộ não không nạp zca-js. Nhóm `v7zalosock` chỉ để hai tiến trình dùng chung socket. Kênh không ở nhóm `v7zalobot`, nên không đọc được danh sách người hỏi, nhật ký hay khóa API.

Provision một lần (root):

```bash
useradd --system --no-create-home --shell /usr/sbin/nologin v7zalobot
useradd --system --no-create-home --shell /usr/sbin/nologin v7zalokenh
groupadd --system v7zalosock
usermod -aG v7zalosock v7zalobot
usermod -aG v7zalosock v7zalokenh
install -d -o v7zalobot -g v7zalobot -m 0755 /srv/v7/zalo-bot        # status.json 0644 cho tab Máy chạy và máy canh
install -d -o v7zalobot -g v7zalobot -m 0750 /srv/v7/zalo-bot/log
install -d -o v7zalokenh -g v7zalokenh -m 0700 /srv/v7/zalo-kenh      # credentials.json, qr.png
# setgid: socket bộ não tạo trong thư mục này mang nhóm v7zalosock, kênh nối được mà không vào nhóm v7zalobot
printf 'd /run/v7-zalo-sock 2750 v7zalobot v7zalosock -\n' > /etc/tmpfiles.d/v7-zalo-sock.conf
systemd-tmpfiles --create /etc/tmpfiles.d/v7-zalo-sock.conf
# Danh sách người hỏi không để trong /etc/webdebit: thư mục đó 0700 của v7app, bộ não không vào được.
install -d -o root -g v7zalobot -m 0750 /etc/webdebit-zalo-bot
printf '{"users": []}\n' | install -o root -g v7zalobot -m 0640 /dev/stdin /etc/webdebit-zalo-bot/zalo-bot.json
```

`/etc/webdebit-zalo-bot/` và `/etc/tmpfiles.d/v7-zalo-*.conf` không nằm trong gói cấu hình `v7-config-…` (unit và drop-in `v7-*` có): dựng lại máy thì làm lại các dòng trên.

Danh sách người hỏi: `{"users": [{"zalo_id": "<uid>", "login": "<login Tailscale>", "role": "admin" | "user"}]}`. Lấy `<uid>` ở dòng `"outcome": "stranger"` trong `/srv/v7/zalo-bot/log/<tháng>.jsonl` sau khi người dùng nhắn nick phụ lần đầu (dòng đó có id, không có chữ tin), rồi `systemctl restart v7-zalo-bot`.

Nhóm nội bộ được trả lời ([`ZALO-BOT-01`](decisions/zalo-bot-01.md#q8-sửa-đổi--đã-chốt-11122026), chỉ nhóm không có khách, người dùng chốt từng nhóm): mục `"groups": [{"group_id": "<mã nhóm>", "login": "<login Tailscale>", "role": "admin" | "user"}]`, ai nhắn trong nhóm cũng hỏi bằng login và quyền đó. Cần kênh từ 0.2.0. Lấy `<mã nhóm>` ở dòng `"outcome": "group_other"` của nhật ký sau khi có người nhắn trong nhóm (mỗi nhóm một dòng mỗi lượt chạy bộ não, không có người gửi hay chữ tin); nhiều nhóm thì hỏi người dùng nhóm nào vừa nhắn. Sao lưu file trước khi sửa, giữ `root:v7zalobot` 0640, `v7_zalo_bot.py --check` in "N nhóm Zalo", rồi `systemctl restart v7-zalo-bot`.

Kênh chạy từ bản cài riêng `/opt/webdebit-zalo-kenh`, không theo deploy tự động: mã bên thứ ba cầm phiên nick phụ thì chỉ nâng có chủ đích.

```bash
/usr/bin/node --version    # zca-js 2.4.0 cần Node 18 trở lên; unit chạy /usr/bin/node
NEEDRESTART_MODE=l apt-get install -y nodejs    # khi chưa có: Node của Ubuntu (22 trên hao 11/12/2026), needrestart chỉ liệt kê
install -d -o root -g root -m 0755 /opt/webdebit-zalo-kenh
cd /srv/v7/auto-releases/current/cong-no-web-handoff/tools/zalo_bot/kenh
install -o root -g root -m 0644 package.json package-lock.json core.js giay.js zalo.js kenh.js /opt/webdebit-zalo-kenh/
cd /opt/webdebit-zalo-kenh && npm ci --ignore-scripts --omit=dev --no-audit --no-fund
```

`hao` không cài `npm` của distro (gói kéo theo nhiều gói `node-*`): chạy `npm ci` bằng npm của nvm trong nhà `aohanh`, thêm `PATH=/home/aohanh/.nvm/versions/node/<bản>/bin:$PATH` trước lệnh. `--ignore-scripts` nên không mã nào của gói chạy lúc cài; Node của nvm chỉ dùng lúc cài, unit không dùng (`ProtectHome`).

`/etc/systemd/system/v7-zalo-bot.service`:

```ini
[Unit]
Description=Bot Zalo hỏi đáp: bộ não (ZALO-BOT-01)
After=network-online.target v7-ledger-api.service

[Service]
Type=simple
User=v7zalobot
Group=v7zalobot
SupplementaryGroups=v7zalosock
Environment=PYTHONDONTWRITEBYTECODE=1
Environment=WEBDEBIT_ZALO_BOT=1
WorkingDirectory=/srv/v7/auto-releases/current
ExecStart=/usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_zalo_bot.py
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/v7/zalo-bot /run/v7-zalo-sock
UMask=0027

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/v7-zalo-kenh.service`:

```ini
[Unit]
Description=Bot Zalo hỏi đáp: kênh zca-js (ZALO-BOT-01)
Wants=network-online.target
After=network-online.target v7-zalo-bot.service

[Service]
Type=simple
User=v7zalokenh
Group=v7zalokenh
SupplementaryGroups=v7zalosock
Environment=ZALO_KENH_SOCKET=/run/v7-zalo-sock/kenh.sock
Environment=ZALO_KENH_STATE=/srv/v7/zalo-kenh
Environment=ZALO_KENH_REQUIRE_SANDBOX=1
Environment=ZALO_KENH_GIAY=/srv/v7/zalo-giay
WorkingDirectory=/opt/webdebit-zalo-kenh
ExecStart=/usr/bin/node /opt/webdebit-zalo-kenh/kenh.js
Restart=always
RestartSec=10
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/v7/zalo-kenh /srv/v7/zalo-giay
UMask=0077
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
# Chỉ ra Internet: chặn loopback và dải tailnet (API web, Tailscale Serve), chừa máy DNS cục bộ.
IPAddressDeny=localhost 100.64.0.0/10 fd7a:115c:a1e0::/48
IPAddressAllow=127.0.0.53

[Install]
WantedBy=multi-user.target
```

Trước khi bật, xem máy DNS trong `/etc/resolv.conf`: `127.0.0.53` (systemd-resolved) thì giữ như trên; `100.100.100.100` (MagicDNS của Tailscale) thì thêm đúng địa chỉ đó vào `IPAddressAllow=`. Không chừa thêm địa chỉ nào khác.

<!-- du-lieu-gia: 100.100.100.100 -->
<!-- Địa chỉ trên là IP máy DNS của Tailscale, không phải số tiền; lint dữ liệu thật đọc nhầm vì có dấu chấm. -->


Bật và kiểm:

```bash
systemd-analyze verify /etc/systemd/system/v7-zalo-bot.service /etc/systemd/system/v7-zalo-kenh.service
systemctl daemon-reload
sudo -u v7zalobot python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_zalo_bot.py --check
systemctl enable --now v7-zalo-bot v7-zalo-kenh
journalctl -u v7-zalo-kenh -n 20 --no-pager
```

Dòng `state login_required no_credentials` là đúng khi chưa quét QR. Dòng `state sandbox_missing api_reachable` nghĩa là unit thiếu chặn mạng: kênh không đăng nhập, sửa unit rồi khởi động lại. Kernel của `hao` (7.0, systemd 259) bỏ gói tin bị chặn chứ không trả `EPERM`, nên lần nối thử chỉ quá giờ; từ 11/12/2026 kênh thử thêm cổng loopback 9 (không ai nghe): cũng quá giờ mới là có chặn. Kiểm tay cùng cách: `systemd-run --pipe --wait -p User=v7zalokenh -p IPAddressDeny=127.0.0.0/8 /usr/bin/curl -m 3 http://127.0.0.1:8780/` phải quá giờ.

Máy canh thấy unit thì canh kênh ([`CANH-BAO-01`](decisions/canh-bao-01.md#bổ-sung-9122026-kênh-bot-zalo-chưa-cài)): cài xong mà chưa quét QR thì 7–20 giờ có email "nick phụ cần quét QR".

**Quét QR** (người dùng quét bằng app Zalo của nick phụ trên điện thoại; không mở nick phụ trên Zalo Web hay Zalo PC):

```bash
install -o v7zalokenh -g v7zalokenh -m 0600 /dev/null /srv/v7/zalo-kenh/login-request    # sudo của aohanh chỉ chạy dưới root: không dùng sudo -u
```

Trong 10 giây kênh ghi `/srv/v7/zalo-kenh/qr.png` (3 mã liền, mỗi mã 100 giây). Claude chép ảnh về cho người dùng quét; quét xong kênh lưu `credentials.json` (0600) và xóa ảnh.

**Nâng kênh:** chép lại sáu file như trên, `npm ci --ignore-scripts --omit=dev`, `systemctl restart v7-zalo-kenh`. Kênh 0.2.0 gửi cả tin nhóm kèm `thread_type`; bộ não chưa có mã nhóm (trước 11/12/2026) không đọc khóa đó, coi tin nhóm như chat riêng có thread khác người gửi và bỏ (`not_private` hay `stranger`), nên nâng theo thứ tự nào cũng không trả lời sai chỗ. Vẫn nâng kênh sau khi Deploy hao xong. Đổi bản zca-js thì đọc diff thư viện trước. Bộ não tự thoát khi `current` đổi, systemd chạy lại bằng mã mới.

**Kênh 0.5.0** (11/12/2026, [`ZALO-BOT-01`](decisions/zalo-bot-01.md#nhóm-bot-tự-nhận-ra-tin-liên-quan-đọc-ảnh-trên-zalo--đã-chốt-11122026): mã tin đã gửi, nhắc tên, tin được trích, tải ảnh). Thứ tự: merge PR → chờ `Deploy hao` xanh (bộ não mới chạy, có bộ lọc tin nhóm) → nâng kênh tay như trên ngay sau đó. Giữa hai bước, kênh cũ không gửi `msg_id`/`mentions`/`quote` nên không có gọi thẳng bot, mọi tin chữ nhóm qua bộ lọc, ảnh nhóm chỉ đọc khi cùng người vừa được trả lời, ảnh chat riêng vẫn nhận câu "chưa đọc ảnh". Kênh mới với bộ não cũ: khóa mới bị bỏ qua, nên lỡ nâng kênh trước cũng không trả lời sai chỗ. Kiểm sau khi nâng: `kenh.version` trong `/srv/v7/zalo-bot/status.json` là `0.5.0`; trong nhóm Test, trả lời (trích) một câu bot vừa gửi thì được trả lời và nhật ký hỏi đáp không có dòng lọc cho tin đó; gửi một ảnh chuyển khoản vào chat riêng thì nhật ký hỏi đáp có dòng `anh`; tin chuyện phiếm trong nhóm ra dòng `bo_qua` (không có chữ tin). Bộ đếm `anh_no_image` tăng nghĩa là host CDN ảnh khác `zdn.vn`/`zadn.vn`: dừng, báo lại, không nới danh sách host khi chưa xem URL thật.

**Kênh 0.6.0** (15/12/2026, [`CANH-BAO-01`](decisions/canh-bao-01.md#bổ-sung-15122026-kênh-bot-zalo-đứng-tin): đứng tin thì tự đăng nhập lại một lần). Thứ tự: merge PR → chờ `Deploy hao` xanh (máy canh, bộ não, trang) → nâng kênh tay như trên. Kênh cũ với máy canh mới: không có mã `no_messages` nên không báo gì thêm. Khởi động lại kênh là đăng nhập lại bằng file đã lưu, **kể cả khi kênh đang `kicked`**: hỏi người dùng có ai đang mở nick trên Zalo Web không rồi mới khởi động lại. Kiểm sau khi nâng: `kenh.version` trong `/srv/v7/zalo-bot/status.json` là `0.6.0`, `kenh.state` là `online`, `kenh.code` trống. Email "kênh vẫn nối mà không có tin mới": nhắn thử nick của bot từ nick khác; không thấy trả lời thì tạo `login-request` và quét QR như trên.

**Kênh 0.7.0** (16/12/2026, [`BAO-HIEM-ZALO-01`](decisions/bao-hiem-zalo-01.md) F4, [spec](../specs/v7-bao-hiem-zalo.md#f4-kênh-bot-zalo-tải-giấy-chốt-16122026): tải giấy bảo hiểm, tách booking của hai nhóm). Cài sau khi `Deploy hao` xanh; bước 5 khởi động lại kênh nên hỏi người dùng trước như 0.6.0.

1. Thư mục giấy (root): `install -d -o v7zalokenh -g aohanh -m 2750 /srv/v7/zalo-giay`. Bit setgid để file kênh ghi mang nhóm `aohanh`; kênh không tự tạo hay đổi quyền thư mục này được.
2. Mã hai nhóm: `/srv/v7/zalo-kenh/nhom-giay.json`, `v7zalokenh` 0600, `{"bao_hiem": "<mã>", "booking": "<mã>"}`. Mã là phần số của `group-item-g<số>` trong `~/webdebit-insurance/insurance-browser/group-config.js`; không in ra, không vào repo.
3. Dừng hai cron của job (giữ `job.lock`), sao lưu `~/webdebit-insurance/tools`, `bookings-seed.json`, hộp `~/webdebit-zalo-browser/Downloads/webdebit-insurance`. Gộp cặp của `bookings.json` cũ vào `bookings-seed.json`; chép PDF cũ sang `/srv/v7/zalo-giay` (`install -o v7zalokenh -g aohanh -m 0640`).
4. Chép `insurance_import_downloads.py`, `insurance_watch_copy.sh` từ commit đã merge vào `~/webdebit-insurance/tools/`, so SHA-256, thả `job.lock`.
5. Dừng `webdebit-zalo-web` (`docker update --restart=no` rồi `docker stop`), sửa unit (dòng `ZALO_KENH_GIAY` và `ReadWritePaths` ở trên), chép sáu file của kênh, `daemon-reload`, `systemctl restart v7-zalo-kenh`.
6. Kiểm: kênh `online`; trong một phút `status.json` có `visit.at` mới, `error` rỗng, `gap` false; lượt nhập kế `failed` 0; máy canh `--dry-run` không có câu "Giấy bảo hiểm Zalo".

**Lưu ảnh cho trang Bot Zalo** (11/12/2026, [`ZALO-BOT-01`](decisions/zalo-bot-01.md#lưu-ảnh-trên-hao-hiện-trên-trang-bot-zalo--đã-chốt-11122026)). Chỉ bộ não và API đổi, lên theo `Deploy hao`; kênh giữ 0.5.0, không nâng tay. Cần kênh 0.5.0 đã chạy: kênh cũ thì bộ não không xin tải, tin ảnh hiện "[ảnh]" như trước. Bộ não tự tạo `/srv/v7/zalo-bot/anh` (0700, file 0600 của `v7zalobot`, đã trong `ReadWritePaths`); không cần đổi unit. Trước khi lên: `df -h /srv` còn trống trên 2 GB cộng chỗ cho DB (trần ảnh 2 GB do Claude chốt, người dùng chưa chọn mức khác). Kiểm sau khi `Deploy hao` xanh: `kenh.version` trong `status.json` là `0.5.0`; gửi một ảnh vào chat riêng với nick của bot (từ nick khác trong danh sách) thì `ls -l /srv/v7/zalo-bot/anh` có một file `<64 hex>.jpg` (hay `.png`, `.webp`) quyền `-rw-------`; trang Bot Zalo mở cuộc đó thấy ảnh nhỏ, bấm xem lớn; nhật ký hỏi đáp không có mã ảnh (`grep -c <mã> /srv/v7/zalo-bot/log/*.jsonl` ra 0). Có file `<mã>.loi` nghĩa là kênh tải lỗi: xem bộ đếm `anh_<mã lỗi>` trong `status.json`. Dung lượng: `du -sh /srv/v7/zalo-bot/anh`; bộ não tự giữ dưới 2 GB và 90 ngày. Hoàn tác: revert PR (bộ não cũ bỏ qua khóa `anh` của hộp thư); muốn bỏ ảnh đã lưu thì `rm -rf /srv/v7/zalo-bot/anh`.

**Bật trả lời bằng model (PR-2b)** — chỉ sau P0, khi người dùng đã chốt Q1 (model), Q4 (trần chi phí) và Q5 (dữ liệu gửi Anthropic):

```bash
apt-get install -y python3-venv                  # hao chưa có ensurepip
python3 -m venv /opt/webdebit-zalo-bot/venv
/opt/webdebit-zalo-bot/venv/bin/pip install --require-hashes --no-deps \
  -r /srv/v7/auto-releases/current/cong-no-web-handoff/tools/zalo_bot/requirements.txt
install -o root -g root -m 0600 /dev/null /etc/webdebit/zalo-bot.env
```

Người dùng tự gõ khóa API vào terminal của mình (không dán vào chat): `sudo sh -c 'read -rs k; printf "ANTHROPIC_API_KEY=%s\n" "$k" > /etc/webdebit/zalo-bot.env'`. File 0600 chủ root: systemd đọc rồi đưa vào biến môi trường của tiến trình; user của bộ não không đọc được file.

Cách đã làm 4/12/2026: dùng lại khóa Anthropic đã có của nút "Giải thích với AI" (`/etc/webdebit/anthropic.key`, chỉ có khóa, không xuống dòng), khóa không qua chat hay dòng lệnh: `{ printf 'ANTHROPIC_API_KEY='; tr -d '\r\n' < /etc/webdebit/anthropic.key; printf '\n'; } > /etc/webdebit/zalo-bot.env`. Muốn tách tiền của bot ra khóa riêng có trần chi tiêu ở Anthropic thì ghi đè file bằng lệnh `read -rs` ở trên rồi `systemctl restart v7-zalo-bot`. `apt-get install python3-venv` làm needrestart khởi động lại `v7-ledger-api` một lần.

Drop-in `/etc/systemd/system/v7-zalo-bot.service.d/model.conf`:

```ini
[Service]
EnvironmentFile=/etc/webdebit/zalo-bot.env
Environment=WEBDEBIT_ZALO_BOT_MODEL=<model chốt ở Q1>
Environment=WEBDEBIT_ZALO_BOT_EFFORT=medium
Environment=WEBDEBIT_ZALO_BOT_CAP_USD=<trần chốt ở Q4>
Environment=WEBDEBIT_ZALO_BOT_LINK_BASE=https://<địa chỉ Tailscale Serve của web>
ExecStart=
ExecStart=/opt/webdebit-zalo-bot/venv/bin/python /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_zalo_bot.py
```

Rồi `systemctl daemon-reload`, chạy `--check` bằng python của venv (in model, mức suy nghĩ, trần), `systemctl restart v7-zalo-bot`. Tắt model mà vẫn giữ bot: xóa drop-in, `daemon-reload`, `restart` (bot về câu cố định). Đặt thêm trần chi tiêu cho khóa ở trang của Anthropic.

**Bộ câu hỏi mẫu (PR-3c)** — mỗi lần chạy tốn tiền model, chỉ chạy khi người dùng đồng ý chi phí lần đó. Chạy dưới user của bộ não với cùng file khóa, khóa không lộ ra dòng lệnh:

```bash
systemd-run --uid=v7zalobot --gid=v7zalobot --pipe --wait -p EnvironmentFile=/etc/webdebit/zalo-bot.env \
  /opt/webdebit-zalo-bot/venv/bin/python /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_zalo_bot_eval.py --model <model>
```

Lượt đầu chỉ in số câu và ước tính USD; thêm `--yes` để chạy thật. Kết quả nằm ở `/srv/v7/zalo-bot/eval/<giờ>-<model>.json` (0600, có tên khách, không chép ra ngoài); báo người dùng chỉ số đếm theo mức chấm và chi phí.

**Chấm nhiều lần: pass@1 và pass^k (bổ sung 12/12/2026, [`ZALO-BOT-01`](decisions/zalo-bot-01.md#chấm-theo-chuẩn-ngành--đã-chốt-12122026)).** Model không trả lời giống nhau mỗi lần, một lượt chạy mỗi câu che mất câu lúc đúng lúc sai. Thêm `--lan K` (1–5) thì mỗi câu được hỏi K lần, từng vòng một, rồi in và lưu (`tong_hop` trong file kết quả) theo nhóm: pass@1 = số lượt `dung` trên mọi lượt, pass^K = số câu đúng cả K lần trên số câu (câu `xem_tay` và `bo_qua` không tính). `--kho` chỉ chạy tập câu khó (`zalo_bot/cau_kho.py`: nhóm tên gần giống, ngày tương đối, công cụ lỗi, tra container, dữ liệu chèn, so sánh hai khách, ba khách đứng đầu, câu người dùng đã báo sai, và câu thật đánh dấu `"kho": true` trong file `--cau-them`). Ước tính tiền in trước là số câu × K × giá mỗi câu của bộ; vượt hạn mức ngày của câu chấm (`cham_hai_bo.CAP_USD`) thì lệnh từ chối chạy. Số do lượt hết hạn mức hay do bộ khác trả lời thay (Hermes bận hay đang nghỉ) hiện ở dòng CHÚ Ý: số đó kém tin, chạy lại khi hết bận.

```bash
systemd-run --uid=v7zalobot --gid=v7zalobot --pipe --wait -p EnvironmentFile=/etc/webdebit/zalo-bot.env \
  /opt/webdebit-zalo-bot/venv/bin/python /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_zalo_bot_eval.py \
  --model <model> --bo hermes --kho --lan 3 --cau-them <file câu thật> [--yes]
```

Hermes ~9 giây mỗi câu, hỏi lần lượt (hỏi song song làm bộ não chuyển câu dư sang bộ cũ): tập khó ~20 câu × 3 lần chừng 10 phút và 4 USD. `sai_so` là có số tiền không có trong kết quả công cụ của câu đó (số có thật mà không phải đáp án mẫu là `thieu`, 12/12/2026): khi so trước/sau, đọc cả câu `thieu` mới, không chỉ `sai_so` mới. **Cách đọc số khi chấm `--bo hermes` (12/12/2026):** Hermes chỉ nhận câu không dễ, câu `cau_de.de` đi bộ cũ (như trên Zalo thật), nên nhiều câu của tập khó (tên gần giống, ngày tương đối, tra cont…) thật ra do bộ cũ trả lời: đo 12/12 có 19-20 trên 26 lượt như vậy. Dòng "chung" và "tập khó" vì thế lẫn hai bộ; số của Hermes thật là dòng "bộ hermes trả lời" (pass@1 các lượt Hermes trả lời, pass^K chỉ tính câu mà cả K lượt đều do Hermes trả lời), cạnh dòng "bộ cũ trả lời" (`theo_bo` trong file kết quả). Báo cả hai dòng, không báo riêng dòng "tập khó". Nhóm `phan_tich` (tổng nợ quá hạn, số khách nợ trễ) và `no_tre` gồm câu `cau_de.de` trả False nên Hermes thật trả lời; muốn thêm câu cho Hermes thì thêm câu không dễ. **Quy tắc cho PR đổi cách bot trả lời** (`model.SYSTEM`, `hermes.NOTE`, `scripts/hermes-web/SOUL.md`, kỹ năng `scripts/hermes-web/skills/`, lời dặn thêm lưu sẵn): chạy `--kho --lan 3` cho bộ bị đổi và ghi số đếm (pass@1, pass^3, số câu, tiền; không tên khách, không mã câu) vào mô tả PR. Bộ chấm chỉ hỏi được bộ não đang chạy trên `hao`, nên bản chưa merge chưa đo được: số **trước** chạy trước khi merge (bản đang chạy), số **sau** chạy khi `Deploy hao` xanh; số **sau** tệ hơn số **trước** (pass^3 tập khó giảm hay có `sai_so` mới, chốt 12/12/2026) thì revert PR ngay rồi mới điều tra, không sửa tiếp trên bản đang chạy. Đổi chỉ là chữ lời dặn thì thử trước khi lưu bằng `--loi-dan FILE`. Mỗi lần ghi hay chạy trên `hao` xin lượt phiên điều phối trước, và tiền chấm trong hạn mức ngày riêng (30 USD), không ăn hạn mức của người hỏi thật.

**Đo model rẻ hơn cho câu dễ (bổ sung 12/12/2026, [`ZALO-BOT-01`](decisions/zalo-bot-01.md#chấm-theo-chuẩn-ngành--đã-chốt-12122026) mục 5).** Câu dễ trên Zalo (`cau_de.de`) đã đi bộ cũ; model của bộ cũ là Sonnet 5.5 mức nghĩ `medium`. Muốn biết Haiku 5.5 (rẻ chừng 20 lần giá nhập) có đủ đúng cho các câu này không, chạy cùng tập câu dễ bằng hai model, mỗi câu 3 lần, rồi so pass@1, pass^3, trung vị giây và tiền một lượt. Chỉ đo: **không đổi model đang chạy**, luật chọn model là "rẻ nhất không sai số tiền nào" (Q1, 4/12/2026), đổi model cần người dùng chốt khi có số. `--de` chỉ chạy câu dễ; `--model-bo` (chỉ `--bo cu`) đặt model của bộ cũ cho riêng các câu chấm qua bộ não nên tiền vào hạn mức ngày của câu chấm (`cham-budget.json`), bot đang trả lời người thật không đổi; không có `--model-bo` thì chạy model đang dùng. Hỏi lần lượt như mọi lần chạy `--bo`, không đụng Hermes:

```bash
# cùng tiền tố systemd-run như các lệnh chấm ở trên; --limit 100 để dựng đủ câu mẫu rồi mới lọc
... v7_zalo_bot_eval.py --model <model đang dùng> --bo cu --de --lan 3 --limit 100 --cau-them <file câu thật> [--yes]
... v7_zalo_bot_eval.py --model <model đang dùng> --bo cu --de --lan 3 --limit 100 --cau-them <file câu thật> --model-bo claude-haiku-5-5 [--yes]
```

Lượt đầu chỉ in số câu và ước tính (Haiku: giá nhập đổi theo bảng `budget.PRICES`, in bốn chữ số thập phân), thêm `--yes` khi người dùng đã đồng ý. Kết quả in thêm "trung vị N giây một câu trả lời được; tiền trung bình X USD một lượt" (tiền chỉ tính câu trả lời, không tính chấm văn phong) và lưu ở `eval/<giờ>-cu-<model>-de-lan3.json` (có tên khách, 0600). Báo người dùng chỉ số đếm; câu thật chưa có đáp án vào mẫu số tốc độ và tiền nhưng không vào pass@1.

**Báo sai thành câu chấm nháp (bổ sung 12/12/2026).** Mỗi câu người dùng báo sai (nút "Báo sai" trên web, "sai, …" trong nhóm Zalo) là một ca thử có thật. `zalo_bot.bao_sai_nhap` đọc các dòng `flagged` trong nhật ký và thêm một mục nháp mỗi câu vào file `--cau-them` của bộ chấm: câu hỏi, chữ bot đã trả lời và ghi chú của người báo, kèm `"nhom": "bao_sai"`, `"kho": true`, `"nhap": true`, `"dap_an": []`. Chạy dưới user của bộ não (để file ghi ra đọc lại được, 0600); không `--thu` thì ghi file, màn hình chỉ in số đếm. Câu đã có trong file (không phân biệt hoa thường, dấu, dấu câu) không thêm lần nữa, mục có sẵn giữ nguyên; chat riêng Zalo chưa gom (như `xem_nhom`).

```bash
systemd-run --uid=v7zalobot --gid=v7zalobot --pipe --wait -p EnvironmentFile=/etc/webdebit/zalo-bot.env \
  -p WorkingDirectory=/srv/v7/auto-releases/current/cong-no-web-handoff/tools \
  /opt/webdebit-zalo-bot/venv/bin/python -B -m zalo_bot.bao_sai_nhap --cau-them <file câu thật> [--tu YYYY-MM-DD] [--den YYYY-MM-DD] [--thu]
```

Mục nháp có `nhap`: bộ chấm bỏ qua cho tới khi người (hay Claude, đọc chữ bot trả lời và đối chiếu sổ) điền `dap_an` theo khuôn `--cau-them` rồi xóa khóa `nhap`; từ đó câu là ca chấm máy trong tập khó. Các khóa `nguon`, `luc`, `ghi_chu`, `tra_loi_bi_che` chỉ để người đọc. Dòng dry-run của bộ chấm tính nháp vào số "bỏ qua".

**Chấm văn phong bằng Haiku (bổ sung 12/12/2026).** Bộ chấm số chỉ thấy đúng hay sai; người dùng chê "nhiều thông tin thừa" thì đo bằng điểm văn phong 1–5 (`zalo_bot/cham_van_phong.py`): Haiku (`claude-haiku-5-5`, không công cụ, không nghĩ) đọc câu hỏi và câu bot đã gửi, chấm theo lời dặn `SYSTEM` ("chỉ trả đúng điều được hỏi, không kể thêm số hay lời khuyên, không chữ nội bộ, Zalo tối đa 3 câu ngắn") và nêu một lý do. Chỉ chấm văn phong, không chấm số liệu. Dữ liệu gửi Anthropic là câu hỏi và câu trả lời đã gửi (trong phạm vi Q5), không lời dặn thêm, không dữ liệu sổ khác. Gọi Haiku ở bộ não qua dòng `cham_van` trên socket kênh web (chỉ quản lý) để tiền vào hạn mức ngày riêng của câu chấm, cùng file `cham-budget.json` với tiền câu trả lời; chừng 0,0001 USD một câu. Ba cách chạy:

```bash
# kèm lần chấm (cần --bo); thêm ước tính ~0,0004 USD mỗi câu mỗi lần vào dòng in trước
... v7_zalo_bot_eval.py --model <model> --bo hermes --van-phong [--kho --lan 3] [--yes]
# riêng, trên file kết quả có sẵn (chấm câu chưa có điểm, ghi lại file; --kenh web nếu là câu của ô chat web)
... -m zalo_bot.cham_van_phong --ket-qua /srv/v7/zalo-bot/eval/<file>.json [--kenh zalo|web] [--yes]
# đối chiếu với điểm người cho: file [{"cau","tra_loi","nguoi":1-5,"kenh"}], in độ khớp, lý do từng mục ghi ra <file>.doi-chieu-ket-qua.json
... -m zalo_bot.cham_van_phong --doi-chieu <file>.json [--yes]
```

(`...` là tiền tố `systemd-run` của lệnh bộ chấm ở trên; hai lệnh `-m` thêm `-p WorkingDirectory=…/tools` như lệnh báo sai.) Kết quả: điểm trung bình (số nguyên ×100), phân bố 1–5, số câu còn thừa (≤ 3) chung và theo nhóm, nằm trong file kết quả (`van_phong`, từng dòng có `van_phong.diem` và `ly_do`); màn hình chỉ in số đếm. Chỉnh `SYSTEM` bằng `--doi-chieu`: độ khớp báo ba con số (khớp đúng, lệch 1, lệch từ 2) và người chê / Haiku có chê, người ưng / Haiku có ưng; lệch nhiều thì sửa tiêu chí trong `SYSTEM`, chạy lại.

**Thử lời dặn trước khi lưu (bổ sung 12/12/2026, [`HOI-LOI-DAN-01`](decisions/hoi-loi-dan-01.md)).** Quản lý thử một lời dặn ngay trong hộp "Lời dặn cho bot" trên trang Hỏi đáp (nút "Thử với câu mẫu"), không cần lệnh. Bộ não chạy lần thử ở luồng nền (`zalo_bot/thu_loi_dan.py`, `thu_chay.py`): tối đa 10 câu khó dựng từ sổ, mỗi câu hỏi hai lần (lời dặn đang gõ, lời dặn đang lưu) bằng bộ trả lời web đang dùng (Hermes, không có thì bộ cũ), chấm đúng/sai và văn phong như bộ chấm. Kết quả (có tên khách) chỉ nằm trong RAM bộ não và trên trang của quản lý, không vào nhật ký hay file. Trần 6 lần mỗi ngày giờ VN (đếm trong RAM, khởi động lại bộ não thì đếm lại) và một lần một lúc; tiền (khoảng 1,4 USD một lần với Hermes, bên đang lưu dùng lại kết quả 1 giờ nếu lời dặn đang lưu không đổi) tính vào `cham-budget.json`, hạn mức ngày còn ít hơn một lần thử thì từ chối. Kiểm sau triển khai: đăng nhập quản lý, mở hộp, sửa một chữ rồi Thử, thấy tiến độ rồi bảng hai bên; `journalctl -u v7-zalo-bot` có dòng `kenh: cham`, `outcome: thu_loi_dan` với `so_cau` và `cost_nano_usd` (không có chữ câu hỏi); lời dặn đang lưu không đổi. Hoàn tác: revert PR, không có dữ liệu cần dọn.

**Bộ lọc tin nhóm bằng Gemini (16/12/2026, [`ZALO-BOT-01`](decisions/zalo-bot-01.md#bộ-lọc-nhóm-dùng-gemini--đã-chốt-16122026)).** Không có khóa thì Haiku lọc như cũ. Khóa phải thuộc dự án Google đã bật thanh toán (gói miễn phí cho Google dùng nội dung); đặt thêm trần chi tiêu ở trang của Google. Bốn bước:

1. Người dùng tự dán khóa vào terminal của mình, không qua chat: `sudo bash -c 'umask 077; read -rs k; printf "GEMINI_API_KEY=%s\n" "$k" > /etc/webdebit/zalo-bot-gemini.env'` (0600, chủ root).
2. So hai model trên tin giả, chưa đụng bot đang chạy. Không `--yes` thì chỉ in số tin; chạy thật chừng 0,06 USD (`tat-ca` chừng 0,3 USD), tính riêng ở `so-loc-budget.json`. `--bo kiem-3` là bộ kiểm không dùng để sửa lời hỏi (các bộ khác: `chinh`, `kiem`, `kho`, `kiem-2`, `map-mo`, `ca-hai`, `tat-ca`); `--lan 3` hỏi mỗi tin 3 lần; `--cung-luc 8` hỏi 8 tin một lúc:

   ```bash
   systemd-run --uid=v7zalobot --gid=v7zalobot --pipe --wait -p EnvironmentFile=/etc/webdebit/zalo-bot.env \
     -p EnvironmentFile=/etc/webdebit/zalo-bot-gemini.env -p WorkingDirectory=/srv/v7/auto-releases/current/cong-no-web-handoff/tools \
     /opt/webdebit-zalo-bot/venv/bin/python -B -m zalo_bot.so_loc --bo kiem-3 --lan 3 --cung-luc 8 [--yes]
   ```

   **Có `http_429` trong lần chạy này thì khóa còn ở gói miễn phí** (trần 50.000 token mỗi phút, gặp 16/12/2026): dừng, bật thanh toán cho dự án của khóa ở trang [hạn mức](https://aistudio.google.com/rate-limit) rồi chạy lại. Không bật bot với khóa miễn phí. **`http_402` là hết tiền nạp trước:** Google bắt nạp tối thiểu 5 USD ở trang [Billing](https://aistudio.google.com/billing), gắn tài khoản thanh toán thôi chưa đủ. Hộp chọn tài khoản ở đó không ghi mã, nên nhìn số thẻ trước khi trả.

3. Gemini không kém Haiku (tổng bỏ sót và chen nhầm) thì bật bằng drop-in `/etc/systemd/system/v7-zalo-bot.service.d/gemini.conf`: `[Service]` và `EnvironmentFile=/etc/webdebit/zalo-bot-gemini.env`. Rồi `systemctl daemon-reload`, `systemctl restart v7-zalo-bot`. Khóa sai khuôn (thừa dấu cách, dán hai lần) thì bộ não không chạy và báo `gemini_key`: bước 2 đã bắt được trước.
4. Kiểm: nhắn một câu vào nhóm thử, dòng `lien_quan` hay `bo_qua` trong `/srv/v7/zalo-bot/log/<tháng>.jsonl` có `"model": "gemini-decision-2"` và `xac_suat`. Có `loi_gemini` là Haiku vừa quyết thay: `http_400`/`http_403` là khóa sai hay chưa bật thanh toán, `http_402` là hết tiền nạp trước, `http_429` là hết hạn mức phía Google.

Tắt: xóa `gemini.conf`, `daemon-reload`, `restart`; về Haiku.

**Hoàn tác:** `systemctl disable --now v7-zalo-kenh v7-zalo-bot`, xóa hai unit và `/etc/tmpfiles.d/v7-zalo-sock.conf`, `rm -rf /srv/v7/zalo-kenh` (file đăng nhập nick phụ).

**Xem nhóm thử (bổ sung 11/12/2026, chỉ đọc, [`ZALO-BOT-01`](decisions/zalo-bot-01.md#báo-sai-trên-zalo--đã-chốt-11122026)):** gom nhật ký và hộp thư của các nhóm bật thành từng lượt hỏi đáp, kèm báo sai ("sai…" trích tin bot). In ra màn hình, không ghi file; dữ liệu có tên khách và số tiền thật nên không chép vào repo hay nhật ký triển khai.

```bash
sudo -n systemd-run --uid=v7zalobot --gid=v7zalobot --pipe --wait --quiet -p EnvironmentFile=/etc/webdebit/zalo-bot.env \
  -p WorkingDirectory=/srv/v7/auto-releases/current/cong-no-web-handoff/tools \
  /opt/webdebit-zalo-bot/venv/bin/python -B -m zalo_bot.xem_nhom [--tu YYYY-MM-DD] [--den YYYY-MM-DD] [--nhom <16 hex chat_id>|--tat-ca] [--json]
```

Mặc định 7 ngày gần nhất, nhóm trong mục `groups` và nhóm bật trên trang; `--tat-ca` thêm mọi nhóm có hộp thư.

**Câu bot trả lời hỏng (bổ sung 16/12/2026, [`ZALO-BOT-01`](decisions/zalo-bot-01.md#câu-cần-xem--đã-chốt-16122026)):** cùng danh sách với tab Cần xem của trang Bot Zalo, thêm câu web của mọi người. Đọc trước khi sửa bot; sửa xong, bản mới đã lên `hao` và hỏi lại thấy đúng thì đánh dấu kèm số PR. Chạy dưới user của bộ não để file đánh dấu không đổi chủ. Màn hình có tên khách thật: không chép vào repo hay nhật ký triển khai.

```bash
sudo -n systemd-run -q --uid=v7zalobot --gid=v7zalobot --pipe --wait -p EnvironmentFile=/etc/webdebit/zalo-bot.env \
  -p WorkingDirectory=/srv/v7/auto-releases/current/cong-no-web-handoff/tools \
  /opt/webdebit-zalo-bot/venv/bin/python -B -m zalo_bot.cau_hong [--tu YYYY-MM-DD] [--den YYYY-MM-DD] [--ca-xong]
# đánh dấu đã xử lý: cùng tiền tố, thay phần tham số
... -m zalo_bot.cau_hong --xong <mã 16 hex> [<mã> …] --ghi-chu "#<PR>"
```

Mặc định 7 ngày gần nhất, bỏ câu đã đánh dấu. Đánh dấu nhầm thì xóa mã đó trong `/srv/v7/zalo-bot/cau-hong.json`; xóa cả file thì mọi câu hiện lại.

### Ô chat hỏi đáp trên web (HOI-WEB-01) — kênh web của bộ não

ĐÃ CÀI trên `hao` 4/12/2026 ([nhật ký](deploys/2026-12-04-hoi-dap-web.md)).

Spec: [`specs/hoi-web.md`](../specs/hoi-web.md). Kênh web chỉ cần bộ não `v7-zalo-bot` có model (mục "Bật trả lời bằng model" ở trên); không cần kênh Zalo `v7-zalo-kenh` hay nick phụ. API nối socket `/run/v7-zalo-web/web.sock` và khai login người đang mở web, nên chỉ API (`v7app`) được vào thư mục socket; kênh `v7zalokenh` không vào nhóm `v7zaloweb`.

Provision một lần (root):

```bash
groupadd --system v7zaloweb
usermod -aG v7zaloweb v7zalobot
printf 'd /run/v7-zalo-web 2750 v7zalobot v7zaloweb -\n' > /etc/tmpfiles.d/v7-zalo-web.conf
systemd-tmpfiles --create /etc/tmpfiles.d/v7-zalo-web.conf
```

Drop-in `/etc/systemd/system/v7-zalo-bot.service.d/web.conf` (bộ não tạo socket trong thư mục này):

```ini
[Service]
SupplementaryGroups=v7zaloweb
ReadWritePaths=/run/v7-zalo-web
```

Drop-in `/etc/systemd/system/v7-ledger-api.service.d/hoi-web.conf` (API nối được socket):

```ini
[Service]
SupplementaryGroups=v7zaloweb
```

Người hỏi trên web: mọi login ở mục `users` của `/etc/webdebit-zalo-bot/zalo-bot.json`, cộng mục `web` cho người chỉ hỏi trên web: `{"users": [], "web": [{"login": "<login Tailscale>", "role": "admin" | "user"}]}`. Dòng `{"login": "*"}` ở mục `web` mở cho mọi login web cho vào ([`HOI-WEB-01`](decisions/hoi-web-01.md) mục 6, đang dùng trên `hao` từ 4/12/2026); giữ thêm dòng riêng của một admin để bộ câu mẫu có login tra API. Sửa file thì `systemctl restart v7-zalo-bot`; API giữ trạng thái "được hỏi" 60 giây.

```bash
systemctl daemon-reload
systemctl restart v7-zalo-bot v7-ledger-api
sudo -u v7zalobot /opt/webdebit-zalo-bot/venv/bin/python /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_zalo_bot.py --check
ls -l /run/v7-zalo-web/        # web.sock: srw-rw---- v7zalobot v7zaloweb
```

`--check` in số login hỏi trên web (có dòng `"*"` thì in "mọi login web cho vào"). Journal bộ não có dòng "chưa có thư mục socket kênh web" nghĩa là thiếu bước tmpfiles. Kiểm trên trình duyệt bằng login trong danh sách: góc phải dưới có nút "Hỏi đáp"; login khác không thấy nút.

**Hoàn tác:** xóa hai drop-in và `/etc/tmpfiles.d/v7-zalo-web.conf`, `daemon-reload`, restart `v7-zalo-bot` và `v7-ledger-api`; bộ não thôi mở kênh web, trang không vẽ nút.

## Bot WeChat hỏi đáp (WECHAT-BOT-01) — unit `v7-wechat-bot` và `v7-wechat-kenh`

Spec: [`specs/bot-wechat.md`](../specs/bot-wechat.md). Bộ não là bản chạy thứ hai của `v7_zalo_bot.py`, cùng user `v7zalobot` nên API đã khai sẵn uid chỉ đọc và không phải khởi động lại; `ReadWritePaths` giữ nó không ghi được vào thư mục của bot Zalo. Kênh chạy dưới user riêng vì giữ token của bot.

Provision một lần (root), sau khi mục bot Zalo ở trên đã cài:

```bash
useradd --system --user-group --no-create-home --shell /usr/sbin/nologin v7wechatkenh    # sudo hỏi mật khẩu: người dùng tự chạy
install -d -o v7zalobot -g v7zalobot -m 0750 /srv/v7/wechat-bot
install -d -o v7wechatkenh -g v7wechatkenh -m 0700 /srv/v7/wechat-kenh     # account.json có token của bot
ln -s /srv/v7/zalo-bot/loi-dan.json /srv/v7/wechat-bot/loi-dan.json         # dùng chung lời dặn của quản lý (HOI-LOI-DAN-01)
# setgid: socket bộ não tạo ở đây mang nhóm của kênh, nên kênh nối được mà không cần nhóm chung
printf 'd /run/v7-wechat-sock 2750 v7zalobot v7wechatkenh -\n' > /etc/tmpfiles.d/v7-wechat-sock.conf
install -d -o v7zalobot -g v7wechatkenh -m 2750 /run/v7-wechat-sock         # như tmpfiles sẽ dựng lại sau mỗi lần khởi động máy
# API (nhóm v7zaloweb, đã cài ở mục ô chat web) nối bộ não ở đây cho trang Nối WeChat
printf 'd /run/v7-wechat-web 2750 v7zalobot v7zaloweb -\n' > /etc/tmpfiles.d/v7-wechat-web.conf
install -d -o v7zalobot -g v7zaloweb -m 2750 /run/v7-wechat-web
install -d -o root -g v7zalobot -m 0750 /etc/webdebit-wechat-bot
printf '{"users": []}\n' | install -o root -g v7zalobot -m 0640 /dev/stdin /etc/webdebit-wechat-bot/users.json
```

`/etc/systemd/system/v7-wechat-bot.service`:

```ini
[Unit]
Description=Bot WeChat hỏi đáp: bộ não (WECHAT-BOT-01)
After=network-online.target v7-ledger-api.service

[Service]
Type=simple
User=v7zalobot
Group=v7zalobot
Environment=PYTHONDONTWRITEBYTECODE=1
Environment=WEBDEBIT_ZALO_BOT=1
Environment=WEBDEBIT_ZALO_BOT_SOCKET=/run/v7-wechat-sock/kenh.sock
Environment=WEBDEBIT_ZALO_BOT_STATE=/srv/v7/wechat-bot
Environment=WEBDEBIT_ZALO_BOT_USERS=/etc/webdebit-wechat-bot/users.json
# Socket cho trang Nối WeChat, riêng của bộ não này: bỏ dòng này thì bộ não nhắm vào socket ô chat web của bot Zalo.
Environment=WEBDEBIT_ZALO_BOT_WEB_SOCKET=/run/v7-wechat-web/web.sock
EnvironmentFile=/etc/webdebit/zalo-bot.env
Environment=WEBDEBIT_ZALO_BOT_MODEL=<model đang dùng của v7-zalo-bot>
Environment=WEBDEBIT_ZALO_BOT_EFFORT=medium
Environment=WEBDEBIT_ZALO_BOT_CAP_USD=1
Environment=WEBDEBIT_ZALO_BOT_LINK_BASE=https://<địa chỉ Tailscale Serve của web>
WorkingDirectory=/srv/v7/auto-releases/current
ExecStart=/opt/webdebit-zalo-bot/venv/bin/python /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_zalo_bot.py
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/v7/wechat-bot /run/v7-wechat-sock /run/v7-wechat-web
UMask=0027

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/v7-wechat-kenh.service`:

```ini
[Unit]
Description=Bot WeChat hỏi đáp: kênh iLink (WECHAT-BOT-01)
Wants=network-online.target
After=network-online.target v7-wechat-bot.service

[Service]
Type=simple
User=v7wechatkenh
Group=v7wechatkenh
WorkingDirectory=/srv/v7/auto-releases/current
ExecStart=/usr/bin/node /srv/v7/auto-releases/current/cong-no-web-handoff/tools/zalo_bot/kenh_wechat/kenh.js
Restart=always
RestartSec=10
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/v7/wechat-kenh
UMask=0077
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
# Chỉ ra Internet, như kênh Zalo (máy DNS khác 127.0.0.53 thì xem ghi chú ở mục bot Zalo).
IPAddressDeny=localhost 100.64.0.0/10 fd7a:115c:a1e0::/48
IPAddressAllow=127.0.0.53

[Install]
WantedBy=multi-user.target
```

Kênh cần Node 21 trở lên. Bật và kiểm:

```bash
systemd-analyze verify /etc/systemd/system/v7-wechat-bot.service /etc/systemd/system/v7-wechat-kenh.service
systemctl daemon-reload
systemctl enable --now v7-wechat-bot v7-wechat-kenh
journalctl -u v7-wechat-bot -u v7-wechat-kenh -n 20 --no-pager
```

Chưa quét QR thì kênh ghi `state login_required no_credentials`. Bộ não ghi "chưa có thư mục socket kênh web" là thiếu bước tmpfiles: trang Bot WeChat báo bot chưa chạy. Trong `status.json` của `/srv/v7/zalo-bot` kênh Zalo vẫn phải `online`.

**Thêm, gỡ người hỏi trên web** (từ 16/12/2026, `WECHAT-BOT-01` mục 8; spec [`noi-wechat.md`](../specs/noi-wechat.md)). Quản lý mở Quản trị, Người dùng, gạt cột Bot WeChat của người đó rồi gửi họ link mời nối (nút Chép link mời nối); họ mở link trên máy tính, bấm Bắt đầu và quét. Gạt tắt là gỡ. Bộ não giữ danh sách này ở `/srv/v7/wechat-bot/noi.json` (0600), gộp với `users.json`; không phải khởi động lại. File hỏng thì journal bộ não ghi "noi.json hỏng" và chỉ người trong `users.json` còn dùng được: lấy lại từ bản lưu, hoặc xóa file rồi bật, nối lại từ trang. Ba đoạn dưới đây là cách làm tay, dùng khi web không mở được hay cho người cố định trong cấu hình.

**Quét QR.** Mỗi người hỏi quét một lần bằng nick của mình và có bot riêng; các bot khác vẫn chạy trong lúc chờ quét. Hỏi người dùng trước: nick đang ghép bot khác (như Hermes) thì bot kia mất phiên (thấy một lần, 15/12/2026). Mã sống khoảng 2 phút nên chỉ tạo khi người quét đang cầm máy.

```bash
install -o v7wechatkenh -g v7wechatkenh -m 0600 /dev/null /srv/v7/wechat-kenh/login-request
```

Trong vài giây kênh ghi `/srv/v7/wechat-kenh/qr-link.txt`. Vẽ chữ đó thành QR trên PC bằng thư viện có sẵn (`python -c "import qrcode, sys; qrcode.make(sys.stdin.read()).save('qr.png')"`), không dán vào trang web tạo QR. Mã hết hạn thì kênh tự thay chữ mới, tối đa 3 mã trong 8 phút. Quét xong kênh xóa `qr-link.txt` và ghi nhật ký `account-2.json added` (người mới, file trống kế tiếp) hay `account.json replaced` (người đã có bot quét lại, giữ nguyên file).

**Thêm người hỏi.** Mã của người vừa quét QR là khóa `owner` trong file tài khoản mà nhật ký vừa nêu. Chưa có trong `users.json` thì bot không trả lời. Ghi vào `users.json` theo khuôn của bot Zalo, mã đặt ở `zalo_id`, login web của đúng người đó ở `login`, rồi `systemctl restart v7-wechat-bot`. Hạn mức ngày chung cho mọi người hỏi.

**Gỡ một người:** bỏ dòng của họ trong `users.json` và khởi động lại `v7-wechat-bot` là bot thôi trả lời. Muốn bỏ cả bot thì `systemctl stop v7-wechat-kenh`, xóa file tài khoản có `owner` đó, rồi `start` lại (xóa lúc đang chạy thì kênh ghi lại file).

**Một bot hết phiên:** nhật ký kênh ghi `<file tài khoản> login_required session_expired`; người có `owner` trong file đó quét lại QR.

**Nâng:** cả hai theo `Deploy hao` và tự chạy lại khi `current` đổi. Máy canh canh hai unit này từ 23/12/2026 ([cách cài và quay lại](#bot-wechat-bổ-sung-23122026)).

**Ảnh bảng** (15/12/2026, `WECHAT-BOT-01` mục 7). Cần Pillow trong venv của bot và hai gói phông `fonts-noto-core`, `fonts-noto-cjk`; thiếu một thứ thì bot trả lời bằng chữ, không báo lỗi. Venv này bot Zalo cũng dùng, nên chỉ cài riêng Pillow: cài cả `requirements.txt` sẽ nâng luôn SDK `anthropic`, việc đó làm riêng. Ghi lại danh sách gói trước:

```bash
/opt/webdebit-zalo-bot/venv/bin/pip freeze > /srv/backups/zalo-bot-venv-$(date +%Y%m%d-%H%M).txt
awk '/^[a-z]/{p=/^pillow==/} p' /srv/v7/auto-releases/current/cong-no-web-handoff/tools/zalo_bot/requirements.txt \
  | /opt/webdebit-zalo-bot/venv/bin/pip install --require-hashes --no-deps --only-binary=:all: -r /dev/stdin
systemctl restart v7-wechat-bot
cd /srv/v7/auto-releases/current/cong-no-web-handoff/tools && /opt/webdebit-zalo-bot/venv/bin/python -c 'from zalo_bot import ve_bang; print(ve_bang.available())'
```

Lệnh cuối in `True`. Hỏi một câu danh sách thì nhật ký hỏi đáp có `"anh_bang": "ok"`; mã khác là ảnh không đi được và danh sách đã đi bằng chữ. Bỏ ảnh: `pip uninstall pillow` trong venv đó rồi khởi động lại `v7-wechat-bot`.

**Hoàn tác:** `systemctl disable --now v7-wechat-kenh v7-wechat-bot`, xóa hai unit, `/etc/tmpfiles.d/v7-wechat-sock.conf` và `/etc/tmpfiles.d/v7-wechat-web.conf`, `rm -rf /srv/v7/wechat-kenh` (token của bot). Bot Zalo, ô chat web và Hermes không liên quan.

## Hermes chat Telegram (HERMES-HAO-01)

Hermes Agent riêng của người dùng (chat Telegram) chạy 24/7 trên `hao` trong container khóa và tra sổ chỉ đọc qua socket. Quyết định: [`HERMES-HAO-01`](decisions/hermes-hao-01.md). Cài lần đầu theo [`TU-LAM-01`](decisions/tu-lam-01.md), ghi nhật ký trong `docs/deploys/`.

| Phần | Chạy ở đâu | Cập nhật |
| --- | --- | --- |
| Công cụ tra sổ `v7_hermes_so.py` | `v7-hermes-so.socket` + `v7-hermes-so@.service`, user `v7hermes`, mỗi kết nối một tiến trình từ bản phát hành | Theo `Deploy hao`: kết nối mới chạy mã mới; kết nối đang mở tự thoát sau lượt trả lời đầu tiên kể từ khi `current` đổi, Hermes tự sinh lại và gọi lại lượt sau |
| Cổng ra và Hermes | Docker compose `hermes-telegram` từ bản cài `/opt/webdebit-hermes` | Tay, có chủ đích: image bên thứ ba ghim digest trong `scripts/hermes-hao/compose.yaml` |
| Cấu hình, trí nhớ, kỹ năng, khóa của Hermes | volume Docker `hermes-telegram-home` | Hermes tự ghi; không vào repo |
| Plugin WeChat `weixin` | `/opt/data/plugins/weixin` trong volume đó | Tay (`hermes plugins update weixin`); cập nhật xong phải vá lại, xem dưới |

**Vì sao không ghi được sổ:** công cụ gọi API qua `127.0.0.1:8780` kèm header login như bộ não bot, dưới uid `v7hermes` được khai là peer chỉ đọc, nên mọi lệnh không phải GET nhận 403 `READ_ONLY_PEER`. Container không có đường nào khác tới sổ: mạng internal, ra ngoài chỉ qua `egress` (máy công khai cổng 443, địa chỉ nội bộ/loopback/tailnet bị chặn, một cổng chuyển thẳng tới router model); chỉ gắn volume của nó, cầu nối `so_bridge.py` và thư mục socket.

Provision một lần (root):

```bash
useradd --system --no-create-home --shell /usr/sbin/nologin v7hermes
groupadd --system v7hermessock
install -d -o root -g v7hermes -m 0750 /etc/webdebit-hermes
# Login quản lý mà Hermes dùng để đọc (phải có trong danh sách ACCESS-01); không ghi vào repo.
printf 'WEBDEBIT_HERMES_LOGIN=<login>\n' | install -o root -g v7hermes -m 0640 /dev/stdin /etc/webdebit-hermes/so.env
# Biến của compose, chỉ root đọc.
printf 'HERMES_SO_DIR=/run/v7-hermes\nHERMES_SO_GID=%s\n' \
  "$(getent group v7hermessock | cut -d: -f3)" | install -o root -g root -m 0600 /dev/stdin /etc/webdebit-hermes/compose.env
# Router model nghe 0.0.0.0:20128 nhưng ufw mặc định chặn vào: mở cổng này cho đúng mạng hermes-out (subnet cố định trong compose.yaml).
ufw allow from 172.30.20.0/24 to any port 20128 proto tcp comment 'Hermes Telegram egress -> 9router (HERMES-HAO-01)'
```

Trước khi cài, kiểm `172.30.20.0/24` chưa trùng mạng Docker hay mạng nào của `hao` (`docker network inspect`, `ip route`); trùng thì đổi subnet trong `compose.yaml` bằng PR, cùng luật ufw.

Khai uid cho API: sửa drop-in `/etc/systemd/system/v7-ledger-api.service.d/zalo-bot-peer.conf` thành `Environment=WEBDEBIT_READ_ONLY_PEER_UIDS=<id -u v7zalobot>,<id -u v7hermes>` (một dòng, cách nhau bằng **dấu phẩy**: systemd tách `Environment=` theo dấu cách nên `982 983` chỉ giữ uid đầu; hai dòng `Environment=` cùng tên thì dòng sau đè dòng trước). Kiểm: `systemctl show v7-ledger-api -p Environment` có đủ hai uid, rồi `systemctl daemon-reload && systemctl restart v7-ledger-api`.

`/etc/systemd/system/v7-hermes-so.socket`:

```ini
[Unit]
Description=Hermes: socket tra sổ chỉ đọc (HERMES-HAO-01)

[Socket]
ListenStream=/run/v7-hermes/so.sock
SocketUser=root
SocketGroup=v7hermessock
SocketMode=0660
DirectoryMode=0755
Accept=yes
MaxConnections=8

[Install]
WantedBy=sockets.target
```

`/etc/systemd/system/v7-hermes-so@.service`:

```ini
[Unit]
Description=Hermes: công cụ tra sổ chỉ đọc, một kết nối (HERMES-HAO-01)

[Service]
Type=simple
User=v7hermes
Group=v7hermes
StandardInput=socket
StandardOutput=socket
StandardError=journal
EnvironmentFile=/etc/webdebit-hermes/so.env
Environment=PYTHONDONTWRITEBYTECODE=1
WorkingDirectory=/srv/v7/auto-releases/current
ExecStart=/usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_hermes_so.py
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
IPAddressDeny=any
IPAddressAllow=localhost
UMask=0077
```

```bash
systemctl daemon-reload
systemctl enable --now v7-hermes-so.socket
```

Kiểm công cụ trước khi có Hermes (root): gửi `tools/list` và một lượt `tong_quan` vào socket, xem journal.

```bash
python3 -c 'import socket,sys; s=socket.socket(socket.AF_UNIX); s.connect("/run/v7-hermes/so.sock"); s.sendall(sys.stdin.buffer.read()); s.shutdown(1); print(s.makefile().read()[:300])' <<'EOF'
{"jsonrpc":"2.0","id":1,"method":"tools/list"}
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"tong_quan","arguments":{}}}
EOF
journalctl -u 'v7-hermes-so@*' --since -5min -o cat | grep hermes-so    # "hermes-so: tong_quan ok"
sudo -u v7zalobot python3 -c 'import socket; socket.socket(socket.AF_UNIX).connect("/run/v7-hermes/so.sock")'   # PermissionError
```

Bản cài compose: chép từ repo theo SHA đã merge, ví dụ từ PC `git archive <sha> scripts/hermes-hao scripts/hermes-office/egress_proxy.py | ssh hao sudo tar -x -C /opt/webdebit-hermes` (thư mục `install -d -m 0755`, chủ root). Đổi bản Hermes thì đổi digest trong `compose.yaml` bằng PR, chép lại rồi `up -d`.

**Chuyển dữ liệu từ PC, một lần:**

1. Dừng Hermes trên PC trước khi chép, để SQLite không đang ghi và Telegram không có hai nơi cùng nhận tin: tắt tiến trình gateway, `schtasks /Change /TN Hermes_Gateway /DISABLE`.
2. `docker volume create hermes-telegram-home`, rồi từ thư mục Hermes trên PC (`%LOCALAPPDATA%\hermes`, Git Bash) chép mọi thứ trừ mã cài, bản sao lưu, log, cache và file khóa/pid của PC:

   ```bash
   tar -cf - --exclude=./hermes-agent --exclude=./bin --exclude=./installs --exclude=./hermes-setup.exe --exclude=./backups --exclude=./logs \
     --exclude=./cache --exclude=./audio_cache --exclude=./image_cache --exclude=./bootstrap-cache --exclude=./tools \
     --exclude=./tmp-gemini-cli --exclude=./gateway-service --exclude=./desktop-plugins --exclude=./sandboxes \
     --exclude=./terminal-sessions --exclude=./runtime --exclude='*.lock' --exclude='*_cache.json' --exclude=./gateway.pid \
     --exclude=./processes.json . |
     ssh hao 'sudo docker run --rm -i -v hermes-telegram-home:/opt/data --entrypoint tar <image> -x -C /opt/data'
   ssh hao 'sudo docker run --rm -v hermes-telegram-home:/opt/data --entrypoint chown <image> -R 10000:10000 /opt/data'
   ```

   `<image>` là đúng tên kèm digest trong `compose.yaml`. Không in hay mở `.env`, `auth.json`, file token: chỉ chép nguyên khối.
3. Sửa cấu hình cho container (model qua `egress`, thêm MCP `so`, bật `mcp-so` cho Telegram và CLI); giữ bản cũ ở `config.yaml.bak-pc`:

   ```bash
   cd /opt/webdebit-hermes/scripts/hermes-hao
   docker compose --env-file /etc/webdebit-hermes/compose.env run --rm --no-deps -v ./adapt_config.py:/office/adapt_config.py:ro \
     --entrypoint /opt/hermes/.venv/bin/python3 hermes /office/adapt_config.py
   ```

**Chạy:** `docker compose --env-file /etc/webdebit-hermes/compose.env up -d` trong `/opt/webdebit-hermes/scripts/hermes-hao`. Hai container `restart: unless-stopped`: Docker tự chạy lại sau khi `hao` khởi động (socket `v7-hermes-so` có từ lúc boot).

**Kiểm sau khi chạy:**

- `docker compose ... logs --tail 50 hermes`: gateway nối Telegram, không lỗi model; `docker compose ... logs egress | grep DENY` không có máy cần dùng.
- Trong container `hermes`: `id` là uid 10000; không có `/var/run/docker.sock`, `/root/.ssh`; nối thẳng ra Internet, tới IP tailnet của `hao` hay tới `172.30.20.1:20128` đều hỏng (mạng internal); CONNECT qua egress tới tên máy trỏ về địa chỉ nội bộ bị từ chối; `http://egress:20128/v1/models` trả lời.
- Một câu thử bằng CLI trong container (`hermes chat -q "Tổng nợ hiện tại bao nhiêu?"`) gọi công cụ `so`; journal có dòng `hermes-so: tong_quan ok`.
- Người dùng nhắn Hermes trên Telegram, Hermes trả lời.

**WeChat: vá lượt chờ tin.** Cổng WeChat cắt lượt chờ ở khoảng 15 giây và trả HTTP 524 khi không có tin; plugin `weixin` coi là lỗi và nghỉ 30 giây sau mỗi ba lượt. `patch_weixin_poll.py` cho mỗi lượt dừng ở 14 giây. Chạy lại sau mỗi lần cập nhật plugin; plugin đổi mã thì script báo `KHÔNG VÁ` và không ghi. Trong `/opt/webdebit-hermes/scripts/hermes-hao` (`</dev/null` để lệnh không nuốt phần còn lại của script gửi qua SSH):

```bash
docker compose --env-file /etc/webdebit-hermes/compose.env run --rm --no-deps \
  -v ./patch_weixin_poll.py:/office/patch_weixin_poll.py:ro --entrypoint /opt/hermes/.venv/bin/python3 hermes \
  /office/patch_weixin_poll.py /opt/data/plugins/weixin/adapter.py </dev/null
docker compose --env-file /etc/webdebit-hermes/compose.env up -d --force-recreate </dev/null
```

Tin có tới hay không thì xem `/opt/data/logs/gateway.log` trong container (`inbound message: platform=weixin`); `docker logs` chỉ có cảnh báo trở lên.

**Tạo lại container khi `docker exec` báo `task ... not found`:** Docker đã mất dấu tiến trình. `docker compose stop` báo "Stopped" nhưng tiến trình cũ vẫn sống, dựng bản mới lúc đó là hai Hermes cùng nhận tin. Lấy id container trước, `docker compose ... stop`, rồi `systemctl stop docker-<id đầy đủ>.scope` cho từng container; chỉ `up -d --force-recreate` khi `grep -l <id> /proc/[0-9]*/cgroup` không còn gì ([nhật ký 15/12/2026](deploys/2026-12-15-hermes-wechat.md)).

**Hoàn tác:** `docker compose ... down` (giữ volume); bật lại Hermes trên PC: `schtasks /Change /TN Hermes_Gateway /ENABLE` rồi chạy tác vụ. Gỡ hẳn: `ufw delete allow from 172.30.20.0/24 to any port 20128 proto tcp`; `systemctl disable --now v7-hermes-so.socket`, xóa hai unit, bỏ uid `v7hermes` khỏi drop-in API, `daemon-reload`, restart `v7-ledger-api`. Volume chỉ xóa khi người dùng muốn bỏ hẳn dữ liệu Hermes trên `hao`.

## Hermes web (HERMES-WEB-01)

Hermes thứ hai, dựng riêng cho webdebit, làm bộ trả lời của ô chat hỏi đáp cho login trong mục `hermes_web`. Quyết định: [`HERMES-WEB-01`](decisions/hermes-web-01.md), spec [`hermes-web.md`](../specs/hermes-web.md). Cài theo [`TU-LAM-01`](decisions/tu-lam-01.md), nhật ký trong `docs/deploys/`. Tách hẳn Hermes Telegram: bản cài, compose, volume, nhóm và khóa riêng.

| Phần | Chạy ở đâu | Cập nhật |
| --- | --- | --- |
| Chọn bộ trả lời, phiên công cụ, kiểm số, hạn mức | bộ não `v7-zalo-bot` (`zalo_bot/hermes.py`, `hermes_tools.py`) | Theo `Deploy hao` (bộ não tự thoát khi `current` đổi) |
| Socket công cụ `/run/v7-hermes-web/so.sock` | bộ não mở, thư mục `2750 v7zalobot:v7hermesweb` (tmpfiles) | Cùng bộ não |
| Cổng ra và Hermes web | Docker compose `hermes-web` từ bản cài `/opt/webdebit-hermes-web` | Tay: `config.yaml` và `SOUL.md` ghép kỹ năng (`skills/`) ghi vào volume mỗi lần container khởi động, nên đổi bot hay kỹ năng = chép bản cài mới rồi `up -d` |
| Khóa | `/etc/webdebit-hermes-web/` (root 600): `hermes.env` (ANTHROPIC_API_KEY, API_SERVER_KEY), `brain.env` (URL và khóa cho bộ não), `compose.env` (gid nhóm socket) | Tay |

Provision một lần (root), không in khóa:

```bash
groupadd --system v7hermesweb
printf 'd /run/v7-hermes-web 2750 v7zalobot v7hermesweb -\n' > /etc/tmpfiles.d/v7-hermes-web.conf
systemd-tmpfiles --create /etc/tmpfiles.d/v7-hermes-web.conf
install -d -m 700 /etc/webdebit-hermes-web
umask 077
key=$(openssl rand -hex 32)
{ grep '^ANTHROPIC_API_KEY=' /etc/webdebit/zalo-bot.env; echo "API_SERVER_KEY=$key"; } > /etc/webdebit-hermes-web/hermes.env
printf 'WEBDEBIT_ZALO_BOT_HERMES_URL=http://172.30.21.10:8642\nWEBDEBIT_ZALO_BOT_HERMES_KEY=%s\n' "$key" > /etc/webdebit-hermes-web/brain.env
echo "HERMES_WEB_SO_GID=$(getent group v7hermesweb | cut -d: -f3)" > /etc/webdebit-hermes-web/compose.env
```

Trước khi cài, kiểm `172.30.21.0/24` chưa trùng mạng nào (`docker network inspect`, `ip route`); trùng thì đổi subnet và IP trong `compose.yaml` bằng PR, cùng URL trong `brain.env`. Mạng kín vẫn cho máy `hao` gọi vào container (Docker 29), không cần luật ufw: container không gọi ra cổng nào của `hao`.

Drop-in bộ não `/etc/systemd/system/v7-zalo-bot.service.d/hermes-web.conf` (bộ não chạy mã cũ vẫn bỏ qua các biến này):

```ini
[Service]
SupplementaryGroups=v7hermesweb
ReadWritePaths=/run/v7-hermes-web
EnvironmentFile=/etc/webdebit-hermes-web/brain.env
```

Ai được Hermes web trả lời: mục `hermes_web` trong `/etc/webdebit-zalo-bot/zalo-bot.json`, danh sách login hoặc `["*"]` (mọi người hỏi web). Sao lưu file trước khi sửa, giữ chủ `root:v7zalobot` và quyền 640 (600 thì bộ não không đọc được); bộ não kiểm khuôn khi khởi động (`v7_zalo_bot.py --check` in "Hermes web: N login").

```bash
systemctl daemon-reload && systemctl restart v7-zalo-bot
```

Bản cài compose: `git archive <sha> scripts/hermes-web scripts/hermes-hao/so_bridge.py scripts/hermes-office/egress_proxy.py | ssh hao sudo tar -x -C /opt/webdebit-hermes-web` (thư mục `install -d -m 0755`, chủ root), rồi trong `/opt/webdebit-hermes-web/scripts/hermes-web`: `docker compose --env-file /etc/webdebit-hermes-web/compose.env up -d`. Gateway mất gần một phút mới nghe API; trong lúc đó câu hỏi rơi về bộ trả lời cũ (`web_hermes_down` trong `status.json`). Bản cài cũ có kỹ năng đã bỏ thì chép vào thư mục mới rồi đổi tên thay cho bản cũ (tar chỉ thêm, không xóa).

Đổi kỹ năng ([spec](../specs/hermes-web.md#kỹ-năng)): PR sửa `scripts/hermes-web/skills/<tên>/SKILL.md`, merge, rồi cài lại bản compose như trên và `up -d --force-recreate` (container đang chạy thì `up -d` không tạo lại nó, file gắn vẫn trỏ bản cài cũ; tạo lại thì `boot.py` ghép lại SOUL). Kiểm: `docker exec hermes-web-hermes-1 grep -c '^## Kỹ năng' /opt/data/SOUL.md` bằng số thư mục kỹ năng; `docker logs` có `hermes-web: đã chép config.yaml, SOUL.md`. Kỹ năng sai khuôn thì log báo `không chép được cấu hình` và container khởi động lại liên tục: sửa bằng PR, trong lúc đó câu hỏi về bộ trả lời cũ.

**Kiểm sau khi chạy:**

- `curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer <khóa trong brain.env>" http://172.30.21.10:8642/v1/models` → 200; không khóa → 401.
- `docker exec hermes-web-hermes-1 tail /opt/data/logs/gateway.log`: `api_server connected`; `errors.log` không có `MCP server 'so' ... parking`. Hermes đã "đỗ" công cụ (socket vắng lâu hơn một phút, ví dụ cài container trước bộ não) thì `docker restart hermes-web-hermes-1`.
- Hỏi một câu trên web bằng login trong `hermes_web`: nhật ký bộ não (`/srv/v7/zalo-bot/log/<tháng>.jsonl`) có `"bo": "hermes"`; login khác vẫn `"bo": "bot"`.
- Trong container: nối thẳng ra Internet hỏng (mạng kín); CONNECT qua egress tới máy khác `api.anthropic.com` bị từ chối.

**Hoàn tác:** bỏ mục `hermes_web` (hay để `[]`) rồi restart `v7-zalo-bot`: mọi câu về bộ trả lời cũ. Gỡ hẳn: `docker compose ... down -v`, xóa drop-in `hermes-web.conf`, `/etc/tmpfiles.d/v7-hermes-web.conf`, `/etc/webdebit-hermes-web`, nhóm `v7hermesweb`, `daemon-reload`, restart bộ não.

## Lưới an toàn (LUOI-AN-TOAN-01) — nâng DB và drop-in cho máy canh

ĐÃ CHẠY trên `hao` 18/11/2026 ([nhật ký](deploys/2026-11-18-luoi-an-toan.md)).

Máy canh thêm mục "lưới an toàn": bốn phép kiểm chỉ đọc trên sổ thật ([quyết định](decisions/luoi-an-toan-01.md), [spec](../specs/v7-luoi-an-toan.md)). Cần một hàm đọc mới (migration `2026-11-18-v7-luoi-an-toan.sql`, cấp `sokhach_app`), mã theo release, và một drop-in cho unit máy canh. Không đổi role, quyền bảng hay pg_hba: máy canh vào DB bằng `v7_app` như API.

1. **Nâng DB** theo mục chung ([`DEPLOY-CLAUDE-01`](decisions/deploy-claude-01.md)): backup, bản sao hai lượt, dấu vân trước/sau, `v7_post_deploy_check.sql`. Chỉ thêm hàm đọc nên không cần cửa sổ dừng ghi. Trên bản sao gọi thử như máy canh, đo giây:

   ```sql
   BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY; SET LOCAL ROLE v7_app; SET LOCAL sokhach.actor = 'may-canh';
   SELECT sokhach.get_safety_net('{"ledger_slices": 8, "ledger_slice": 0}'); ROLLBACK;
   ```

2. **Release:** `Deploy hao` dừng ở gate SQL; đổi release tay như mọi đợt. Release mới trên DB chưa nâng thì mục này im (journal ghi `"skipped"`).
3. **Drop-in** `/etc/systemd/system/v7-watchdog.service.d/luoi-an-toan.conf` (root, 644):

   ```ini
   [Service]
   StateDirectory=v7-watchdog
   StateDirectoryMode=0700
   ```

   `systemd-analyze verify v7-watchdog.service`, `daemon-reload`; unit là oneshot nên lượt timer kế tự dùng. systemd tạo `/var/lib/v7-watchdog` (chủ `v7app`, 700), ghi được dù `ProtectSystem=strict`, và đặt `STATE_DIRECTORY` cho máy canh. Chạy lượt đầu: `sudo systemctl start v7-watchdog.service`, rồi `journalctl -u v7-watchdog.service -n 5 -o cat`: có dòng `lưới an toàn: {… "baseline": "lần đầu, lấy mốc" …}` và `"ok": true`. Lượt sau dòng đó ghi `"so với lượt …"`.
4. **Chạy tay, không ghi mốc:**

   ```bash
   sudo -u v7app python3 -B /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_safety_net.py --state-dir /var/lib/v7-watchdog --dry-run
   ```

   Thêm `--full` để so `get_ledger` của mọi sổ (8 câu SQL, mỗi câu trong giới hạn 60 giây của câu đọc nền); mỗi lượt máy canh chỉ so 1/8 số sổ. Luôn chạy bằng `sudo -u v7app`: lệnh từ chối chạy bằng root vì file mốc của root làm máy canh không ghi được nữa.
5. **Khi có báo.** Kiểm 1, 2 (phiếu thu chia, Tổng quan, sổ lưu trữ, tổng trong sổ): mở sổ đó trên web, sửa bằng lệnh (hủy và ghi lại phiếu, điều chỉnh…), không sửa tay DB; sổ đúng lại thì lượt sau tự hết báo. Kiểm 3, 4 (đổi không qua lệnh, số lần ghi lùi, sổ biến mất, Lịch sử bị sửa): tìm việc ngoài lệnh vừa xảy ra (migration, loader, phục hồi bản sao, phiên psql quản trị); cần thì so với bản `v7-backup-hourly` trước giờ thấy báo. Xem xong thì chấp nhận:

   ```bash
   sudo -u v7app python3 -B /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_safety_net.py --state-dir /var/lib/v7-watchdog --accept
   ```

   Lệnh in các mục được chấp nhận rồi lấy mốc mới. **Sau mỗi migration hay loader đổi dữ liệu sổ hoặc Lịch sử mà không qua lệnh:** ngay sau đợt nâng chạy `--dry-run`, danh sách phải đúng phạm vi migration, rồi `--accept`. Lượt máy canh lỡ chạy trước thì có một email; chấp nhận xong lượt kế báo ổn lại.
6. **Tắt:** xóa drop-in rồi `daemon-reload`: kiểm 3, 4 nghỉ, kiểm 1, 2 vẫn chạy. Gỡ hẳn mục: quay release. Gỡ hàm: `DROP FUNCTION sokhach.get_safety_net(jsonb), sokhach._safety_fingerprints(), sokhach._safety_events(bigint,interval);` (không gì phụ thuộc, không đụng dữ liệu); `/var/lib/v7-watchdog` xóa được.

## Bộ cột phụ phí chung (COT-PHU-PHI-02) — nâng DB đang có

Người dùng chốt bản C 4/12/2026: mọi sổ dùng một bộ cột phụ phí, đổi ở tên cột trên Sổ khách; máy thôi tự thêm cột
([quyết định](decisions/cot-phu-phi-02.md), [spec](../specs/v7-cot-phu-phi-chung.md)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-04-v7-cot-phu-phi-chung.sql`:
- thay `_fee_columns` (đọc `fee_type.default_position`, bỏ qua mã sổ) và `_change_fee_type` (ngừng dùng thì bỏ cột);
- thêm `set_fee_columns(text,jsonb,jsonb)` (cấp `sokhach_app`) và `get_fee_type_overview()` (cấp `sokhach_app`, `sokhach_reader`);
- bỏ `set_book_fee_columns`;
- bỏ `default_position` của loại đã ngừng dùng hay loại hệ thống (bộ chung chỉ gồm loại đang dùng).

Không đổi bảng, dòng phụ phí, tiền hay `version` sổ; `book_fee_column` giữ nguyên để hoàn tác. Không tăng `schema_level`. Chạy lại được.
Sổ có bộ cột riêng khác bảy cột mặc định sẽ hiện bộ chung (chỉ đổi cách hiện; tiền loại không có cột vào cột Khác).

Thứ tự với release: chạy migration rồi đổi release ngay. Release cũ trên DB mới: hộp Cài đặt cũ đổi cột lỗi, máy nhận PS ghi lỗi
"chọn cột phụ phí" (lệnh ghi chuyến không ảnh hưởng). Release mới trên DB cũ: menu cột và trang Loại phụ phí lỗi; bảng băm hàm
của release mới bắt DB thiếu hàm.

1. **Đo chỉ đọc trước:** `default_position` đúng bảy loại đang dùng; đếm sổ có bộ `book_fee_column` khác bảy cột đó (ghi số
   đếm vào nhật ký, không ghi tên sổ).
2. **DB thật:** dump kèm hash ngay trước, áp với `ON_ERROR_STOP`, so dấu vân tiền trước/sau (phải trùng), checker
   `v7_post_deploy_check.sql` với bảng băm của release mới, đối soát tổng khách trước = sau. Máy canh: `--dry-run` rồi `--accept`
   nếu có mục (chỉ `fee_type`).
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha`. Sau khi API chạy lại:
   `get_ledger` của hai sổ trả cùng `fee_columns`; mở Quản trị › Loại phụ phí thấy bảy cột; trên sổ bấm tên một cột rồi Esc
   (không đổi).
4. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-04-v7-cot-phu-phi-chung.rollback.sql` (trả ba hàm cũ, bỏ hai hàm mới; mỗi sổ về bộ `book_fee_column` cũ);
lùi DB thì lùi code cùng lúc.

## Cột riêng của sổ (COT-PHU-PHI-03) — nâng DB đang có

Người dùng 4/12/2026: + Cột phí chỉ thêm cho sổ đang mở; ba sổ có lại cột riêng cũ
([quyết định](decisions/cot-phu-phi-03.md), [spec](../specs/v7-cot-phu-phi-chung.md#cột-riêng-của-sổ-cot-phu-phi-03)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-04-v7-cot-rieng-cua-so.sql`, chạy sau COT-PHU-PHI-02:
- lần chạy đầu (chưa có `set_book_fee_columns`): xóa dòng `book_fee_column` của loại hiện không ở bộ chung mà từng ở bộ chung
  theo `fee_type_audit`; dòng còn lại của loại ngoài bộ chung là cột riêng được trả lại;
- thay `_fee_columns` (bộ chung rồi cột riêng của sổ, `"book": true`), `_change_fee_type`, `set_fee_columns` (loại rời bộ chung
  thì xóa cột riêng của nó), `get_fee_type_overview` (thêm `own_books`);
- thêm `set_book_fee_columns(bigint,bigint,text,jsonb)` (lệnh sổ, cấp `sokhach_app`).

Không đổi bảng, dòng phụ phí, tiền hay `version` sổ. Không tăng `schema_level`. Chạy lại được (bước dọn chỉ chạy lần đầu).

Thứ tự với release: chạy migration rồi đổi release ngay. Release cũ trên DB mới: sổ có cột riêng thấy thêm cột đó, + Cột phí vẫn
thêm vào bộ chung. Release mới trên DB cũ: + Cột phí lỗi (thiếu hàm); bảng băm hàm của release mới bắt DB thiếu hàm.

1. **Đo chỉ đọc trước:** số dòng `fee_type_audit` từ COT-PHU-PHI-02 (đổi bộ chung, ngừng dùng); số sổ, số loại có dòng
   `book_fee_column` ngoài bộ chung; số dòng bước dọn sẽ xóa. Ghi số đếm, không ghi tên sổ.
2. **DB thật:** như COT-PHU-PHI-02 (dump kèm hash, `ON_ERROR_STOP`, dấu vân tiền trùng, checker, đối soát tổng khách trước = sau,
   máy canh `--dry-run` rồi `--accept` nếu có mục).
3. **Đổi release** như COT-PHU-PHI-02. Sau khi API chạy lại: `get_ledger` của một sổ được trả cột có cột đó với `"book": true`,
   sổ khác không có.
4. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-04-v7-cot-rieng-cua-so.rollback.sql` (trả bốn hàm bản COT-PHU-PHI-02, bỏ `set_book_fee_columns`); lùi DB thì
lùi code cùng lúc. Lệnh cột riêng thay mọi dòng `book_fee_column` của sổ bằng đúng các cột riêng, nên sổ nào đã đổi cột riêng thì
rollback tiếp COT-PHU-PHI-02 không còn bộ cột cũ đầy đủ cho sổ đó.

## Tách phụ phí theo PS phân bổ lại khi tiền tháng đổi (SOAT-TIEN-01) — nâng DB đang có (ĐÃ CHẠY trên hao 6/12/2026, [nhật ký](deploys/2026-12-06-ps-phan-bo-lai.md))

Người dùng chốt 6/12/2026 sau lượt soát logic tiền ([`SOAT-TIEN-01`](decisions/soat-tien-01.md) (2)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-06-v7-ps-phan-bo-lai.sql` thay đúng một hàm trong,
`_rewrite_trip_fees(bigint,bigint,text,jsonb,jsonb,jsonb,jsonb)`: sau khi ghi lại các khoản, nếu tiền tính nợ của dòng đó
(`v_charge_computed`, gồm VAT) khác trước thì gọi `reallocate` ngay trong lệnh và trả thêm `reallocated`. Tiền không đổi thì
không phân bổ lại, như trước. Không đổi bảng, view, dữ liệu, quyền; không tăng `schema_level`. Chạy sau
`2026-12-04-v7-cot-rieng-cua-so.sql`; chạy lại được. Trần tiền một dòng (`SOAT-TIEN-01` (1)) chỉ là code app, đi cùng release.

Thứ tự với release: chạy migration trước. Release mới trên DB còn hàm cũ: bảng băm hàm của release mới báo lệch. Release cũ
trên DB mới: kết quả lệnh có thêm khóa `reallocated`, code cũ không đọc tới.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử (thu `CONNECT` của PUBLIC); áp migration hai lượt; dấu vân tiền
   trước/sau trùng (migration không ghi dữ liệu); rollback rồi áp lại; `v7_post_deploy_check.sql` với bảng băm của release mới
   đạt. Trên DB thử, đếm sổ đang có dòng phân bổ vượt tiền tháng (dấu vết của lỗi cũ) để biết trước; không sửa các sổ đó bằng
   tay, lệnh tiền kế tiếp của từng sổ tự xếp lại.
2. **DB thật:** chỉ thay hàm, không cần dừng ghi; dump kèm hash ngay trước, áp với `ON_ERROR_STOP`, so dấu vân tiền
   trước/sau (phải trùng), checker. Không gọi thử `rewrite_trip_fees` trên DB thật.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha`. Sau khi API chạy lại: gửi
   một lệnh sửa giá với số vượt một nghìn tỷ qua API → 422 `VND_TOO_LARGE`, phiên bản sổ không đổi.
4. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-06-v7-ps-phan-bo-lai.rollback.sql` (trả hàm bản `MAY-PS-01`; các lượt phân bổ lại đã ghi là sự kiện
`reallocation` hợp lệ, giữ nguyên); lùi DB thì lùi code cùng lúc.

## Khóa tên loại phụ phí Bảo hiểm (SOAT-TIEN-02) — nâng DB đang có

**ĐÃ CHẠY trên `hao` 14/12/2026** (bản thử và máy thật, [nhật ký](deploys/2026-12-14-khoa-ten-bao-hiem.md)).

Người dùng chốt sau lượt soát hàm ghi tiền (chat 13/12/2026, [quyết định](decisions/soat-tien-02.md)): phí Bảo hiểm miễn VAT theo tên
loại, nên tên đó cố định. Migration `cong-no-web-handoff/tools/migrations/2026-12-13-v7-khoa-ten-bao-hiem.sql` chạy sau
`2026-12-12-v7-bao-cao-thang-gia.sql`, chỉ thay hàm nội bộ `_change_fee_type(text,text,bigint,text,text)` (cùng chữ ký, không cấp cho
vai nào): `rename_fee_type` từ chối `FEE_TYPE_NAME_LOCKED` khi đổi tên loại Bảo hiểm sang tên khác hoặc đặt tên loại khác thành Bảo
hiểm. Không đổi bảng, view, dữ liệu, tiền; không tăng `schema_level`. Chạy lại được. Harness `PRB.02`.

Thứ tự với release: chạy migration trước. Release mới trên DB chưa áp: đổi tên vẫn lọt như cũ, checker báo lệch bảng băm đúng hàm đó.
Release cũ trên DB đã áp: lệnh bị từ chối vẫn không ghi gì nhưng báo "Sổ tạm thời không truy cập được." (503) thay câu riêng,
vì mã chưa có trong bảng của API.

1. **DB:** theo mục "Áp một migration V7" (bản thử trước, máy thật sau). `CREATE OR REPLACE FUNCTION` không cần dừng ghi. Tổng
   khách trước/sau trùng. Kiểm: `pg_get_functiondef` của `_change_fee_type` có `FEE_TYPE_NAME_LOCKED`; tên loại Bảo hiểm không đổi.
2. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha`. Không thử đổi tên trên máy thật
   (lệnh bị từ chối không ghi gì, nhưng không cần chạm danh mục thật).
3. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-13-v7-khoa-ten-bao-hiem.rollback.sql` (trả hàm bản `COT-PHU-PHI-03`); lùi DB thì lùi code cùng lúc (bảng băm).

## Giá từng cont ở Báo cáo tháng (BAO-CAO-THANG-03) — nâng DB đang có

**ĐÃ CHẠY trên `hao` 13/12/2026** (bản thử và máy thật, [nhật ký](deploys/2026-12-13-bao-cao-thang-gia.md)).

Người dùng chốt cho Báo cáo tháng (sổ web) hiện tiền theo khách và bung từng khách ra giá từng cont (chat 12/12/2026,
[quyết định](decisions/bao-cao-thang-03.md)). Migration `cong-no-web-handoff/tools/migrations/2026-12-12-v7-bao-cao-thang-gia.sql`
chạy sau `2026-12-09-v7-view-so-sanh-hang.sql`, chỉ thay hàm đọc `get_trip_month(date)` (cùng chữ ký, cùng quyền `sokhach_app`,
`sokhach_reader`): mỗi chuyến thêm `status`, `debt_month`, `unit_price_vnd`, `other_fee_vnd`, `amount_vnd` như dòng chuyến của
`get_ledger`. Không đổi bảng, view, hàm ghi, dữ liệu; không tăng `schema_level`. Chạy lại được. Harness `BAO-CAO-THANG.03`.

Thứ tự với release: chạy migration trước. Release mới trên DB chưa áp: trang vẫn chạy nhưng bảng bung ghi "Chưa có giá" ở mọi
cont (API chỉ lấy khóa có trong kết quả); checker báo lệch bảng băm đúng hàm đó. Release cũ trên DB đã áp: như cũ (bỏ qua khóa mới).

1. **DB:** theo mục "Áp một migration V7" (bản thử trước, máy thật sau). `CREATE OR REPLACE FUNCTION` không cần dừng ghi. Tổng
   khách trước/sau trùng.
2. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha`. Sau khi API chạy lại: mở Báo cáo
   tháng hiện tại, bung vài khách: dòng "Phát sinh tháng" ở cuối bảng bung bằng cột Phát sinh của hàng khách và bằng Phát sinh của
   khách đó ở Tổng quan lọc cùng tháng (chỉ ghi khớp/lệch, không chép số).
3. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-12-v7-bao-cao-thang-gia.rollback.sql` (trả hàm bản `BAO-CAO-THANG-01`); lùi DB thì lùi code cùng lúc (bảng băm).

## View giữ bảng băm sau phục hồi (PHUC-HOI-THU-01) — nâng DB đang có

**ĐÃ CHẠY trên `hao` 9/12/2026** ([nhật ký](deploys/2026-12-09-view-so-sanh-hang.md)); bản thử chưa áp (thiếu quyền TEMP).

Diễn tập phục hồi 8/12/2026 ([`PHUC-HOI-THU-01`](decisions/phuc-hoi-thu-01.md)): DB dựng từ `pg_dump` lệch bảng băm đúng ở view
`v_vat_row_legacy`, vì so sánh hàng `(a,b)=(c,d)` đứng trước `AND` được PostgreSQL phân tích lại khác cây đã lưu. Migration
`cong-no-web-handoff/tools/migrations/2026-12-09-v7-view-so-sanh-hang.sql` chạy sau `2026-12-08-v7-bang-ghi-migration.sql`, chỉ
viết lại view đó thành `a=c AND b=d AND x`: cùng cột, cùng dòng (khối cuối so kết quả view trước/sau, khác thì hủy cả lượt). Không
đổi bảng, hàm, dữ liệu; không tăng `schema_level`. Chạy lại được. Harness `PHUC-HOI.01` so mọi view và cả bảng băm trước/sau
`pg_dump -Fc` → `pg_restore`.

Thứ tự với release: chạy migration rồi đổi release ngay. Release mới trên DB chưa áp, hay release cũ trên DB đã áp: checker và lưới
an toàn báo lệch đúng view đó; số trên sổ không đổi.

1. **Bản sao:** dump, khôi phục vào DB thử (view đã ở dạng mới do khôi phục); rollback trả dạng cũ thì checker báo lệch đúng view
   đó; áp hai lượt thì checker đạt; dấu vân tiền trùng. Xóa DB thử.
2. **DB thật:** sau đợt đầu của [bảng ghi migration](#bảng-ghi-migration-và-lệnh-áp-v7_migratepy-migration-ghi), áp theo mục
   "Áp một migration V7" (`v7_migrate.py apply`: sao lưu đọc lại, `lock_timeout` 10 giây, tổng khách trước/sau, checker).
   `CREATE OR REPLACE VIEW` khóa view chốc lát, không cần dừng ghi. Dấu vân tiền trước/sau trùng.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha`.
4. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-09-v7-view-so-sanh-hang.rollback.sql` (trả so sánh hàng); lùi DB thì lùi code cùng lúc (bảng băm).

## Tổng nợ cuối tháng cả công ty (TONG-NO-THANG-01) — nâng DB đang có

Người dùng chốt cho bot trả lời tổng nợ cả công ty cuối từng tháng (chat 8/12/2026, [quyết định](decisions/tong-no-thang-01.md)).
Migration `cong-no-web-handoff/tools/migrations/2026-12-08-v7-tong-no-cuoi-thang.sql` chạy sau
`2026-12-08-v7-ten-nhieu-so.sql`, chỉ thêm một hàm đọc, cấp cho `sokhach_app` và `sokhach_reader`:
`get_month_end_totals(date,date)`. Không đổi bảng, view, ràng buộc, dữ liệu, hàm có sẵn; không tăng `schema_level`. Chạy lại được.

Thứ tự với release: chạy migration trước. Release mới trên DB chưa có hàm: công cụ `no_cuoi_thang` của bot báo lỗi; bảng băm hàm
của release mới bắt DB thiếu hàm. Release cũ trên DB mới: như cũ (không gọi hàm mới).

1. **DB thật:** chỉ thêm hàm đọc, không cần dừng ghi; dump kèm hash ngay trước, áp với `ON_ERROR_STOP`, so dấu vân tiền
   trước/sau (phải trùng), checker với bảng băm của release mới.
2. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha`, cài lại Hermes web (kỹ năng
   `tong-quan-no` đổi). Sau khi API chạy lại: gọi `get_month_end_totals(NULL,NULL)` bằng vai đọc, kiểm 12 tháng, tháng cuối là
   tháng hiện tại, nợ cuối tháng hiện tại bằng thẻ Tổng nợ của `get_dashboard` (chỉ in khớp/lệch, không in số).
3. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-08-v7-tong-no-cuoi-thang.rollback.sql` (bỏ hàm); lùi DB thì lùi code cùng lúc.

## Sửa dòng điều chỉnh cả tháng (SUA-DC-THANG-01) — nâng DB đang có

Người dùng chốt thêm mục Sửa cho dòng điều chỉnh cả tháng (chat 8/12/2026, [quyết định](decisions/sua-dc-thang-01.md)).
Migration `cong-no-web-handoff/tools/migrations/2026-12-08-v7-sua-dieu-chinh-thang.sql` chỉ thêm một hàm, cấp cho `sokhach_app`:
`edit_month_adjustment(bigint,bigint,text,bigint,bigint,text)` ghi dòng mới bằng `adjust_month` rồi xóa dòng cũ bằng
`delete_month_adjustment` (khóa con `<khóa>#1`, `#2`) trong một giao dịch. Không đổi bảng, view, ràng buộc, dữ liệu, hàm có sẵn;
không tăng `schema_level`. Chạy lại được.

Thứ tự với release: chạy migration trước. Release mới trên DB chưa có hàm: mục Sửa lỗi khi ghi; bảng băm hàm của release mới bắt
DB thiếu hàm. Release cũ trên DB mới: như cũ (không gọi hàm mới).

1. **DB thật:** chỉ thêm hàm, không cần dừng ghi; dump kèm hash ngay trước, áp với `ON_ERROR_STOP`, so dấu vân tiền trước/sau
   (phải trùng), checker với bảng băm của release mới. Không gọi thử `edit_month_adjustment` trên DB thật.
2. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha`. Sau khi API chạy lại: mở một sổ
   có dòng điều chỉnh cả tháng ở tháng mở, bấm ⋯ → "Sửa điều chỉnh…": dòng nhập điền sẵn số và ghi chú, rồi Esc (không ghi).
3. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-08-v7-sua-dieu-chinh-thang.rollback.sql` (bỏ hàm; các dòng đã sửa là sự kiện của `adjust_month` và
`delete_month_adjustment` như hai lệnh riêng); lùi DB thì lùi code cùng lúc.

## Cột Cước tàu, Nội địa (COT-CUOC-TAU-01) — nâng DB đang có

**ĐÃ CHẠY trên `hao` 16/12/2026** (bản thử và máy thật, [nhật ký](deploys/2026-12-16-cot-cuoc-tau.md)).

Người dùng giao 16/12/2026 ([quyết định](decisions/cot-cuoc-tau-01.md), [spec](../specs/v7-cot-cuoc-tau.md)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-16-v7-cot-cuoc-tau.sql`:

- thêm loại phụ phí hệ thống "Cước tàu" (`system_key` `ocean`, luôn âm), dừng `FEE_TYPE_NAME_TAKEN` nếu danh mục đã có loại người
  dùng đặt trùng tên;
- thêm bảng `trip_domestic_rev` (rỗng, không sửa xóa được) và lệnh `set_trip_domestic(bigint,bigint,text,bigint,bigint)` cấp `sokhach_app`;
- thay `_fee_columns`, `set_book_fee_columns`, `get_fee_type_overview` (nhận loại `ocean` làm cột riêng của sổ), `get_ledger` (thêm
  `domestic_vnd` mỗi chuyến) và `get_ledger_stamp` (dấu theo sổ tính thêm bảng mới).

Không đổi khoản phụ phí, tiền, VAT, phân bổ, version sổ; không tăng `schema_level`. Chạy lại được.

Thứ tự với release: chạy migration trước. Release mới trên DB cũ: bảng băm hàm bắt thiếu. Release cũ trên DB mới: như cũ.

1. **Trước khi áp** (chỉ đọc): `SELECT id,name,system_key FROM sokhach.fee_type WHERE name_key='cước tàu'` phải ra 0 dòng.
2. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật.
3. **Sau release:** mở một sổ ở tháng mở, bấm "+ Cột phí": có dòng "Cước tàu". Không bấm thêm ở sổ không dùng.
4. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-16-v7-cot-cuoc-tau.rollback.sql`, dừng `OCEAN_FEE_IN_USE` khi đã có khoản Cước tàu (chuyển sang Giảm trừ bằng lệnh
sổ trước); lùi DB thì lùi code cùng lúc.

## Bỏ khóa tháng cho người dùng (BO-KHOA-THANG-01) — nâng DB đang có

Người dùng chốt 16/12/2026 ([quyết định](decisions/bo-khoa-thang-01.md)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-16-v7-nguoi-qua-khoa-thang.sql` thay thân bốn hàm:

- `_month_open`: người làm là login web (có `@`) đi qua ở mọi tháng; tên máy, công cụ vẫn nhận `MONTH_LOCKED`;
- `set_customer_vat`: thôi tự đọc cờ khóa, đi qua chốt trên;
- `get_ledger`: `editable`, `info_editable` theo trạng thái chuyến, không theo khóa tháng;
- `get_price_status`: người thấy chuyến chờ điền giá, áp lại giá của mọi tháng; máy chỉ thấy tháng đang mở.

Không đổi bảng, dữ liệu, cờ khóa, tiền, version sổ; không tăng `schema_level`. Chạy lại được.

Thứ tự với release: chạy migration trước, release ngay sau. Release cũ trên DB mới: người sửa được tháng cũ, màn vẫn còn ổ khóa. Release
mới trên DB cũ: bảng băm hàm bắt thiếu.

1. **Trước khi áp** (chỉ đọc): mọi người làm là người trong `sokhach.event` có `@`, mọi tên máy không có:
   `SELECT DISTINCT actor FROM sokhach.event WHERE position('@' in actor) = 0` chỉ ra tên máy và công cụ.
2. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật.
3. **Sau release:** mở một sổ ở tháng trước: không có ổ khóa, ô đơn giá bấm vào mở ô nhập; Esc, không ghi. Lượt máy kế tiếp trong
   journal không có lỗi mới.
4. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-16-v7-nguoi-qua-khoa-thang.rollback.sql`; lùi DB thì lùi code cùng lúc (màn mới không có nút mở khóa).

## Sửa ngày thu của khoản thu sổ gốc (NGAY-THU-GOC-01) — nâng DB đang có

Người dùng chốt 17/12/2026 ([quyết định](decisions/ngay-thu-goc-01.md)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-17-v7-ngay-thu-goc.sql` thay thân năm hàm: `_change_legacy` (nhận ô ngày của khoản thu,
không đổi tiền), `get_ledger` (trả ngày đã sửa), `get_receipt_book` và `get_dashboard_debt` (đọc ngày đã sửa trước),
`list_legacy_trip_refs` (chỉ trả dòng chuyến).

Không đổi bảng, dữ liệu, tiền, version sổ, quyền; không tăng `schema_level`. Chạy lại được.

Thứ tự với release: chạy migration trước, release ngay sau. Release cũ trên DB mới: như trước, vì chưa khoản nào có bản sửa. Release mới
trên DB cũ: bảng băm hàm bắt thiếu.

1. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật.
2. **Sửa ngày** chỉ sau khi release mới chạy: backup riêng ngay trước; với từng khoản, đọc lại `legacy_row.display->>'raw_date'` và so với
   ngày đã đối chiếu, khớp mới gọi `edit_legacy_trip(sổ, version, khóa chống lặp, id, 'event_date', 'yyyy-mm-dd')`. Cả lượt trong một giao
   dịch; tổng nợ và từng tháng của mọi sổ phải trùng trước và sau, lệch thì `ROLLBACK`.
3. **Kiểm từ PC** (chỉ đọc): sổ hiện ngày mới, Lịch sử có ngày cũ → ngày mới, Bảng thu xếp khoản vào tháng của ngày mới.
4. Ghi nhật ký trong `docs/deploys/`: mã sổ và số đếm, không ghi số tiền.

Rollback: `2026-12-17-v7-ngay-thu-goc.rollback.sql`; lùi DB thì lùi code cùng lúc. Bản sửa ngày còn trong `legacy_trip_rev` nhưng không màn
nào đọc, khoản thu hiện lại ngày của sổ gốc. Muốn bỏ riêng một lần sửa thì gọi lại `edit_legacy_trip` với ngày cũ.

## Cước tàu trả hộ, Nội địa của dòng sổ gốc (CUOC-TAU-TRA-HO-01) — nâng DB đang có

Người dùng chốt 18/12/2026 ([quyết định](decisions/cuoc-tau-tra-ho-01.md)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-18-v7-cuoc-tau-tra-ho.sql`: thêm loại phụ phí "Cước tàu trả hộ"; bảng `trip_domestic_rev`
nhận thêm cột `legacy_row_id` (mỗi bản thuộc đúng một chuyến hoặc một dòng sổ gốc); thay thân năm hàm `_vat_exempt`,
`_vat_exempt_legacy`, `_change_fee_type`, `_change_legacy`, `get_ledger`.

Không đổi tiền, VAT, phân bổ, version sổ, quyền; không tăng `schema_level`. Chạy lại được. Dừng với `FEE_TYPE_NAME_TAKEN` nếu danh mục đã
có loại người dùng tự đặt đúng tên đó và loại ấy đang có khoản: khoản đó đang chịu VAT, đổi hàm là đổi nợ; khi đó hỏi người dùng trước.

Thứ tự với release: chạy migration trước, release ngay sau. Release cũ trên DB mới: như trước, vì loại mới chưa có khoản nào. Release mới
trên DB cũ: bảng băm hàm bắt thiếu.

1. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật.
2. **Chỉ ghi khoản trả hộ sau khi release mới chạy**: màn, debit note và hàng chờ phụ phí cũ chưa biết loại này.
3. **Kiểm từ PC** (chỉ đọc): Quản trị › Loại phụ phí có "Cước tàu trả hộ"; tổng nợ các sổ như trước.
4. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-18-v7-cuoc-tau-tra-ho.rollback.sql`; lùi DB thì lùi code cùng lúc. Rollback dừng với `PAID_OCEAN_FEE_IN_USE` khi đã có
khoản Cước tàu trả hộ (kể cả khoản đã hủy), `LEGACY_DOMESTIC_IN_USE` khi dòng sổ gốc nào đã có số Nội địa.

## Ghi chú ô ở Sổ khách (GHI-CHU-CHUYEN-01) — nâng DB đang có

**ĐÃ CHẠY trên `hao` 23/12/2026** (bản thử và máy thật, [nhật ký](deploys/2026-12-23-ghi-chu-o.md)).

Người dùng chốt 23/12/2026 ([quyết định](decisions/ghi-chu-chuyen-01.md), [spec](../specs/ghi-chu-chuyen.md)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-23-v7-ghi-chu-o.sql`: bảng `cell_note_rev` (rỗng, chỉ thêm dòng), lệnh
`set_cell_note(bigint,bigint,text,jsonb,text,text)` và hàm đọc `get_cell_notes(bigint)`, cả hai chỉ cấp `sokhach_app`.

Không thay hàm nào đang có, không đổi tiền, VAT, phân bổ, version sổ; không tăng `schema_level`. Chạy lại được.

Thứ tự với release: chạy migration trước, release ngay sau. Release cũ trên DB mới: như trước. Release mới trên DB cũ: sổ vẫn mở, không
hiện chỗ ghi chú, mỗi lần mở sổ có một dòng log; bảng băm hàm bắt thiếu.

1. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật.
2. **Kiểm từ PC** (chỉ đọc): bản đọc một sổ có `cell_notes` ở mọi chuyến và dòng sổ gốc; tổng nợ các sổ như trước. Không gõ ghi chú thử
   vào sổ thật.
3. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-23-v7-ghi-chu-o.rollback.sql`; lùi DB thì lùi code cùng lúc. Rollback dừng với `CELL_NOTES_IN_USE` khi đã có ghi chú.

## Ảnh trong giấy nhớ của khách (GHI-CHU-KHACH-01) — nâng DB đang có

**ĐÃ CHẠY trên `hao` 23/12/2026** (bản thử và máy thật, [nhật ký](deploys/2026-12-23-ghi-chu-khach-anh.md)).

Người dùng giao 23/12/2026 ([quyết định](decisions/ghi-chu-khach-01.md), [spec](../specs/ghi-chu-khach.md)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-23-v7-ghi-chu-khach-anh.sql`: bảng `mark_image` (rỗng, chỉ thêm dòng), cột
`contact_mark.image_id`, ràng buộc `contact_mark_check` cho ghi chú chỉ có ảnh, hai hàm `add_mark_image(bigint,text,bytea)` và
`get_mark_image(bigint,bigint)` chỉ cấp `sokhach_app`; thay thân `_mark_json`, `record_mark`.

Không đổi tiền, VAT, phân bổ, version sổ; không tăng `schema_level`. Chạy lại được. Ai chạy lại `2026-11-19-v7-audit-kien-truc.sql`
hay `2026-11-01-v7-zalo-group.sql` thì chạy file này sau, vì hai file đó trả `record_mark` về bản cũ.

Thứ tự với release: chạy migration trước, release ngay sau. Release cũ trên DB mới: như trước. Release mới trên DB cũ: giấy nhớ chữ vẫn
ghi được, thêm ảnh thì báo lỗi và khung giữ nguyên; bảng băm hàm bắt thiếu.

1. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật.
2. **Kiểm từ PC** (chỉ đọc): `GET /api/v7/marks?customer=<mã sổ>` trả 200; tổng nợ các sổ như trước. Không dán ảnh thử vào sổ thật.
3. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-23-v7-ghi-chu-khach-anh.rollback.sql`; lùi DB thì lùi code cùng lúc. Rollback dừng với `MARK_IMAGES_IN_USE` khi đã có ảnh.

## Xóa nhiều khoản phụ phí một lệnh (XOA-PHI-MOT-LENH-01) — nâng DB đang có

Người dùng chốt 23/12/2026 ([quyết định](decisions/xoa-phi-mot-lenh-01.md)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-23-v7-xoa-nhieu-phi.sql`: một hàm mới `void_trip_fees`, chỉ `sokhach_app` gọi được.
Không đổi bảng, view, dữ liệu, hàm có sẵn hay version sổ; không tăng `schema_level`. Chạy lại được.

**ĐÃ CHẠY trên `hao` 23/12/2026** (bản thử và máy thật, [nhật ký](deploys/2026-12-23-xoa-nhieu-phi.md)).

Thứ tự với release: chạy migration trước, release ngay sau. Release cũ trên DB mới: như trước, vì nó vẫn gọi `void_trip_fee`. Release
mới trên DB cũ: bảng băm hàm bắt thiếu.

1. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật.
2. **Kiểm từ PC** (chỉ đọc): tổng nợ các sổ như trước; Lịch sử của một sổ mở được. Việc xóa thật để người dùng thử.
3. **Đo lại sau lần xóa hàng loạt đầu tiên**: log API có một lệnh `/fees/void-many` và số ms của nó, thay cho mỗi khoản một lệnh.
4. Ghi nhật ký trong `docs/deploys/`: số khoản và thời gian, không ghi tên khách hay số tiền.

Rollback: `2026-12-23-v7-xoa-nhieu-phi.rollback.sql` bỏ hàm; lùi DB thì lùi code cùng lúc, không thì trang không xóa được phụ phí. Các
khoản đã xóa giữ nguyên.

## VAT theo từng tháng, từng khoản, mức 8% hoặc 10% (VAT-SO-03) — nâng DB đang có (ĐÃ CHẠY 23/12/2026, [nhật ký](deploys/2026-12-23-vat-tung-khoan.md))

Người dùng chốt 23/12/2026 ([quyết định](decisions/vat-so-03.md), [spec](../specs/v7-so-vat.md#tự-chọn-khoản-chịu-vat-vat-so-03)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-23-v7-vat-tung-khoan.sql`, chạy sau `2026-12-23-v7-ghi-chu-khach-anh.sql` và `2026-12-23-v7-xoa-nhieu-phi.sql`: `customer_vat` thêm ba cột bộ
khoản và cách `custom`; view `v_vat_mark`; phép VAT, bốn hàm đọc và `set_customer_vat`, `preview_customer_vat` đổi chữ ký (`EXECUTE` cho
`sokhach_app` như trước).

**Không đổi tiền.** Cuối file so từng dòng với số trước khi chạy, lệch thì cả lượt bị hủy (`VAT_AMOUNT_CHANGED`). Không phân bổ lại, không đổi
version sổ, không tăng `schema_level`. Chạy lại được.

Thứ tự với release: chạy migration trước, release ngay sau. Release cũ trên DB mới: đọc sổ đúng nhưng không đặt được VAT (lệnh cũ không còn).
Release mới trên DB cũ: bảng băm hàm bắt thiếu.

1. **Trước khi áp** (chỉ đọc): đếm sổ có mốc VAT; ghi lại tổng nợ và từng tháng của mọi sổ.
2. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật.
3. **Đối soát**: tổng nợ và từng tháng của mọi sổ trùng trước và sau, tới từng đồng.
4. **Kiểm từ PC** (chỉ đọc): mở hộp VAT của một sổ có VAT, dấu tích đúng với cách tính cũ. Không bấm Lưu trên sổ thật.
5. **Bot Hỏi đáp** đổi câu đọc VAT: cài lại Hermes web sau release.
6. Ghi nhật ký trong `docs/deploys/`: số đếm, không ghi số tiền.

Rollback: `2026-12-23-v7-vat-tung-khoan.rollback.sql`; lùi DB thì lùi code cùng lúc. Dừng với `VAT_SET_IN_USE` khi đã có mốc tự chọn khoản hoặc mức
khác 8%: khi đó sửa tiến, không lùi.

## Sửa mọi ô của phiếu thu, kể cả số tiền (SUA-PHIEU-01) — nâng DB đang có

Người dùng chốt 25/12/2026 ([quyết định](decisions/sua-phieu-01.md)). Migration `cong-no-web-handoff/tools/migrations/2026-12-26-v7-sua-phieu.sql`:
thay `edit_receipt_meta` (thêm tham số số tiền ở cuối, để trống là giữ nguyên), `guard_receipt_change` (đổi số tiền phải kèm dòng Lịch sử ghi
đúng số cũ và số mới) và `get_dashboard` ("đã thu hôm nay" theo số hiện tại của phiếu). Không đổi bảng, view, quyền hay dữ liệu đang có; không
tăng `schema_level`. Chạy lại được. Ai chạy lại `2026-11-23-v7-audit-sql.sql` (có `get_dashboard` cũ) thì chạy file này sau.

Thứ tự với release: chạy migration trước, release ngay sau. Release cũ trên DB mới: như trước, chưa có nút Chỉnh sửa; lưới an toàn báo ba hàm
lệch bảng băm cho tới khi release mới vào, là chủ ý. Release mới trên DB cũ (đưa release trước, hoặc chỉ lùi DB): **mọi** lần sửa phiếu đều
hỏng, cả ngày, hình thức, ghi chú, với câu "Sổ tạm thời không truy cập được."; không gì được ghi. `Deploy hao` dừng ở cổng SQL là chủ ý: đưa
release tay.

1. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật.
2. **Kiểm từ PC** (chỉ đọc): tổng nợ các sổ, số phiếu chưa hủy và tổng tiền phiếu như trước khi áp.
3. **Kiểm triệu chứng**: ⋯ của một phiếu thu có "Chỉnh sửa", hộp mở ra đúng số đang lưu; không bấm Lưu trên sổ thật. Lần sửa số đầu tiên
   của người nhập: đọc Lịch sử thấy số cũ → số mới, còn nợ đổi đúng phần chênh.
4. Ghi nhật ký trong `docs/deploys/`: số đếm, không ghi tên khách hay số tiền.

Rollback: `2026-12-26-v7-sua-phieu.rollback.sql` trả ba hàm cũ; phiếu đã sửa số giữ số mới và dòng Lịch sử. Lùi DB thì lùi code cùng lúc.

## Bỏ VAT của riêng một chuyến (VAT-MOT-CHUYEN-01) — nâng DB đang có

[Quyết định](decisions/vat-mot-chuyen-01.md), [spec](../specs/v7-so-vat.md#bỏ-vat-của-riêng-một-chuyến-vat-mot-chuyen-01). Migration
`cong-no-web-handoff/tools/migrations/2026-12-25-v7-vat-mot-chuyen.sql`, chạy sau `2026-12-23-v7-vat-tung-khoan.sql` và `2026-12-23-v7-theo-booking.sql`:
bảng `vat_skip_rev`, hàm `_vat_skip`, lệnh `set_row_vat` (`EXECUTE` cho `sokhach_app`), thay thân `_trip_vat`, `v_charge_computed`,
`_vat_by_set`, `preview_customer_vat`, `get_ledger`, `get_ledger_stamp`, `_safety_fingerprints`.

**Không đổi tiền.** Cuối file so từng dòng với số trước khi chạy, lệch thì cả lượt bị hủy (`VAT_AMOUNT_CHANGED`). Không phân bổ lại, không đổi
version sổ, không tăng `schema_level`. Chạy lại được.

Thứ tự với release: chạy migration trước, release ngay sau. Release cũ trên DB mới chạy như cũ. Release mới trên DB cũ: bảng băm hàm bắt thiếu.

1. **Trước khi áp** (chỉ đọc): ghi lại tổng nợ và từng tháng của mọi sổ.
2. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật.
3. **Đối soát**: tổng nợ và từng tháng của mọi sổ trùng trước và sau, tới từng đồng.
4. **Kiểm từ PC** (chỉ đọc): chuột phải ở ô VAT của một chuyến trong tháng có VAT thì thấy mục "Không tính VAT chuyến này". Không bấm trên sổ thật.
5. Ghi nhật ký trong `docs/deploys/`: số đếm, không ghi số tiền.

Rollback: `2026-12-25-v7-vat-mot-chuyen.rollback.sql`; lùi DB thì lùi code cùng lúc. Dừng với `VAT_SKIP_IN_USE` khi đã có chuyến từng bỏ VAT:
khi đó sửa tiến, không lùi.

## Sửa số ở ô cột phụ phí giữ ghi chú (GIU-GHI-CHU-PHI-01) — nâng DB đang có

Người dùng chốt 23/12/2026 ([quyết định](decisions/giu-ghi-chu-phi-01.md)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-23-v7-giu-ghi-chu-phi.sql`: thay thân một hàm `_change_trip_fees`. Không đổi bảng, view, dữ
liệu đang có, tiền, phân bổ, quyền hay version sổ; không tăng `schema_level`. Chạy lại được.

Thứ tự với release: chạy migration trước, release ngay sau. Release cũ trên DB mới: ghi chú đã được giữ, màn hiện lại sau khi sổ đọc lại;
lưới an toàn báo hàm `_change_trip_fees` lệch bảng băm cho tới khi release mới vào, là chủ ý. Release mới trên DB cũ: bảng băm hàm bắt thiếu.
`Deploy hao` dừng ở cổng SQL là chủ ý: đưa release tay.

1. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật.
2. **Kiểm từ PC** (chỉ đọc): tổng nợ các sổ như trước; số khoản phụ phí đang có ghi chú không đổi so với trước khi áp.
3. **Kiểm triệu chứng**: người dùng sửa số ở một ô cột phí đang có ghi chú, mở chi tiết thấy ghi chú còn. Trước đó chỉ ghi là đã triển
   khai, chờ kiểm.
4. Ghi nhật ký trong `docs/deploys/`: số đếm, không ghi tên khách hay số tiền.

Rollback: `2026-12-23-v7-giu-ghi-chu-phi.rollback.sql` trả thân hàm cũ; ghi chú đã giữ được còn nguyên, từ lúc đó sửa số ở ô cột lại làm
mất ghi chú. Lùi DB thì lùi code cùng lúc.

## Ngày và số booking theo Sheet (THEO-BOOKING-01) — nâng DB đang có

Người dùng chốt 23/12/2026 ([quyết định](decisions/theo-booking-01.md), [spec](../specs/theo-booking.md)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-23-v7-theo-booking.sql`: cột `trip_info_rev.booking` (trống ở mọi dòng đang có), thay view
`v_trip_current` và thân `resolve_sheet_conflict`.

Không đổi tiền, VAT, phân bổ, version sổ, quyền; không tăng `schema_level`. Chạy lại được. Ai chạy lại một migration cũ có
`resolve_sheet_conflict` (từ `2026-10-25` tới `2026-11-16`) thì chạy file này sau.

Thứ tự với release: chạy migration trước, release ngay sau. Release cũ trên DB mới: như trước. Release mới trên DB cũ: mỗi lượt máy bị từ chối
`INVALID_SHEET_RESOLUTION` ở ngày, số booking và máy canh báo lỗi; bảng băm hàm bắt thiếu.

1. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật.
2. **Sau release**, máy sửa mọi chỗ lệch đang có ngay lượt đầu (23/12/2026: 56 số booking, 4 ngày). Chờ một lượt rồi đếm lại.
   **Cách đếm:** script chạy ngoài dịch vụ phải nhận đủ biến `WEBDEBIT_*` của unit `v7-ledger-api` (`systemctl show v7-ledger-api -p Environment`).
   Thiếu `WEBDEBIT_CUSTOMER_NAME_MAPPING_PATH` thì script dừng, đừng đếm: dòng booking ghép sổ bằng bảng tên khách sẽ bị bỏ sót mà không báo lỗi
   (23/12/2026 đếm ra 47, đúng là 56).
3. **Kiểm từ PC** (chỉ đọc): tổng nợ từng sổ trùng trước và sau; trang Máy chạy có "Đổi số booking", "Đổi ngày", số lỗi của máy bằng 0;
   không tháng nào máy mở mà chưa khóa lại.
4. Ghi nhật ký trong `docs/deploys/`: số đếm, không ghi số booking hay container.

Muốn dừng máy mà không lùi gì: bỏ `text` khỏi `WEBDEBIT_AUTO_SHEET` (dừng luôn việc lấy ô chữ). Rollback:
`2026-12-23-v7-theo-booking.rollback.sql`; dừng với `BOOKING_REVISIONS_IN_USE` khi đã có số booking sửa theo Sheet. Lùi code không cần lùi DB.

### Bản 26/12/2026: chuyến có tiền cũng sang tháng theo Sheet

Migration `cong-no-web-handoff/tools/migrations/2026-12-26-v7-theo-booking-co-tien.sql`, chạy sau `2026-12-23-v7-theo-booking.sql`: chỉ thay thân
`resolve_sheet_conflict` (bỏ `SHEET_DATE_HAS_MONEY`, phân bổ lại phiếu thu, ghi `moved_vnd` vào Lịch sử). Không đổi bảng, view, quyền, dữ liệu;
không tăng `schema_level`. Chạy lại được. Ai chạy lại file 23/12 thì chạy file này sau.

Thứ tự với release: chạy migration trước, release ngay sau. Release cũ trên DB mới: như trước (máy không gửi các ngày đó). Release mới trên DB cũ:
DB từ chối, các ngày đó thành việc của người và máy nhớ tới khi API khởi động lại, nên nâng DB sau thì phải khởi động lại API.

**Khác các lần nâng trước: lượt đọc Sheet đầu tiên sau release đổi nợ của tháng.**

1. **Trước khi áp** (chỉ đọc): đếm các ô ngày đang lệch mà máy sẽ lấy (cách đếm ở trên), tách số chuyến có tiền sang tháng khác; người dùng xem số đó
   và đồng ý rồi mới áp. **Đếm bằng `machine_fields` của bản sắp lên**, không bằng mã đang chạy: mã cũ không coi chuyến có tiền sang tháng khác là việc
   của máy nên luôn đếm ra 0. Thử cách đếm trên một chuyến giả có giá, 30/11 thành 1/12, phải ra 1, rồi mới tin số đếm được. Ghi lại tổng nợ, Phát
   sinh (`charges_vnd`) và nợ từng tháng của mọi sổ.
2. **Áp** theo [Áp một migration V7](#áp-một-migration-v7): bản thử rồi máy thật. Ngay sau khi áp, tổng nợ và nợ từng tháng phải trùng.
3. **Sau release và một lượt máy:** tổng nợ từng sổ trùng, trừ sổ có hai tháng đặt VAT khác nhau; số của từng tháng chỉ lệch ở đúng các sổ đã đếm. So phần
   lệch bằng **Phát sinh** của từng tháng, không bằng nợ còn lại: nợ còn lại phụ thuộc phiếu thu, chuyến 500 đã trả đủ thì trước sau đều còn 0. Mỗi tháng,
   phần lệch bằng tiền các chuyến đến trừ `moved_vnd` các chuyến đi. Chuyến đến tính bằng `moved_vnd`, tháng mới đặt VAT khác thì tính lại theo VAT tháng
   mới. Ví dụ số giả: 500 đi và 300 đến cùng một tháng thì tháng đó giảm 200, không phải 800. Số lỗi của máy bằng 0, không tháng nào máy mở mà chưa khóa lại.
4. Ghi nhật ký trong `docs/deploys/`: số đếm, không ghi tên khách, container hay số tiền.

Rollback: `2026-12-26-v7-theo-booking-co-tien.rollback.sql` trả hàm bản 23/12. Chuyến đã sang tháng thì ở nguyên; muốn trả về tháng cũ thì sửa ngày ở
Sheet. Lùi code không cần lùi DB; code cũ không vẽ dấu ở hai tháng.

### Bản 1/1/2027: máy chủ so số đã thấy (SK-001)

Migration `cong-no-web-handoff/tools/migrations/2027-01-01-v7-so-da-thay.sql` chạy sau `2026-12-26-v7-theo-booking-co-tien.sql`, **trước** khi lên
API mới, rồi mới tới trang. Chạy lại được; chạy lại một migration cũ của các hàm sửa ô thì chạy lại file này sau. Rollback:
`2027-01-01-v7-so-da-thay.rollback.sql`, sau khi đã lùi trang rồi API.

## Một tên chủ hàng nhiều sổ theo mặt hàng (TEN-MAT-HANG-01) — nâng DB đang có

Người dùng chốt "làm A + B" (chat 8/12/2026, [quyết định](decisions/ten-mat-hang-01.md)). Migration
`cong-no-web-handoff/tools/migrations/2026-12-08-v7-ten-nhieu-so.sql`: bảng `sokhach.booking_name` đổi khóa chính từ `(name)` sang
`(name, customer_id)` (dữ liệu có sẵn thỏa khóa mới, không đổi dòng nào) và thay `set_booking_name`: gán tên đã ở sổ khác được khi sổ
này và mọi sổ giữ tên đều có mặt hàng, không đi bộ, khác mặt hàng; bỏ tên chỉ bỏ ở sổ này. Không đổi tiền, view, quyền; không tăng
`schema_level`. Chạy lại được.

Thứ tự với release: chạy migration trước. Release mới trên DB cũ: "Vào sổ, nhớ tên" với tên đã ở sổ khác bị DB từ chối
(`BOOKING_NAME_TAKEN`), bảng băm hàm của release mới bắt hàm cũ. Release cũ trên DB mới: hàng chờ cũ bỏ tên ở hai sổ (như hai sổ
trùng khóa hôm nay), không đưa nhầm sổ.

1. **DB thật:** đổi khóa chính giữ khóa bảng trong giây lát; dump kèm hash ngay trước, áp với `ON_ERROR_STOP`, so dấu vân tiền và
   số dòng `booking_name` trước/sau (phải trùng), checker với bảng băm của release mới. Không gọi thử `set_booking_name` trên DB thật.
2. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha`. Sau khi API chạy lại: mở Việc cần
   làm, sổ có chuyến "Sheet ghi …, khác mặt hàng sổ này" (nếu có) hiện ô sổ gợi ý và nút "Vào sổ, nhớ tên"; không bấm.
3. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-08-v7-ten-nhieu-so.rollback.sql` trả khóa `(name)` và hàm bản KHACH-WEB-01; dừng `BOOKING_NAME_SHARED` khi còn tên
ở hai sổ (người bỏ tên ở sổ thừa trước, không xóa hộ). Lùi DB thì lùi code cùng lúc.

## Xóa nhiều dòng và số nợ trước → sau (NUT-XOA-DONG-02) — nâng DB đang có

Người dùng chốt phương án C cho việc xóa/hủy dòng ở Sổ khách (chat 3/12/2026, sửa lỗi UX trong đóng băng `DONG-BANG-01`).
Migration `cong-no-web-handoff/tools/migrations/2026-12-03-v7-xoa-nhieu-dong.sql` chỉ thêm hai hàm, cấp cho `sokhach_app`:
`delete_rows(bigint,bigint,text,jsonb)` xóa 1–50 dòng (chuyến web, dòng sổ gốc, điều chỉnh cả tháng) trong một giao dịch bằng
chính `delete_trip`, `delete_legacy_trip`, `delete_month_adjustment` (khóa con `<khóa>#<thứ tự>`), và
`preview_delete_rows(bigint,bigint,text,jsonb)` chạy lệnh đó (hoặc hủy một phiếu) rồi hoàn tác để trả số tháng trước → sau.
Không đổi bảng, view, dữ liệu, hàm có sẵn; không tăng `schema_level`. Chạy lại được. [Spec](../specs/v7-xoa-dong-c.md).

Thứ tự với release: chạy migration trước. Release mới trên DB chưa có hàm: hộp hỏi không ra số nợ và lệnh xóa lỗi; bảng băm
hàm của release mới bắt DB thiếu hàm. Release cũ trên DB mới: như cũ (không gọi hàm mới).

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử (thu `CONNECT` của PUBLIC); áp migration hai lượt; với một sổ thử
   có tháng mở: `preview_delete_rows` không đổi `version`, số sự kiện, khóa idempotency, `get_ledger`; dấu vân tiền trước/sau
   trùng; rollback rồi áp lại; `v7_post_deploy_check.sql` với bảng băm của release mới đạt. Không gọi `delete_rows` trên
   bản sao của sổ thật ngoài DB thử.
2. **DB thật:** chỉ thêm hàm, không cần dừng ghi; dump kèm hash ngay trước, áp với `ON_ERROR_STOP`, so dấu vân tiền
   trước/sau (phải trùng), checker. Không gọi thử `delete_rows` trên DB thật.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha`. Sau khi API chạy lại: mở
   một sổ, bấm ⋯ của một chuyến → "Xóa chuyến…": hộp ra số trước → sau, rồi "Thôi" (không xóa).
4. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-03-v7-xoa-nhieu-dong.rollback.sql` (bỏ hai hàm; các dòng đã xóa bằng `delete_rows` là sự kiện của lệnh xóa
một dòng như cũ); lùi DB thì lùi code cùng lúc.

## Dấu dữ liệu theo từng sổ (HIEU-NANG-03) — nâng DB đang có (ĐÃ CHẠY trên hao 2/12/2026, [nhật ký](deploys/2026-12-02-dau-theo-so.md))

Đo trên `hao` 1/12/2026: một lệnh ghi ở bất kỳ sổ nào làm bộ nhớ đọc của API bỏ mọi sổ, nên lượt mở sổ lớn kế tiếp tính lại
0,8–2 s. Người dùng bỏ đóng băng cho việc này (chat 1/12/2026, `DONG-BANG-01`). Migration
`cong-no-web-handoff/tools/migrations/2026-12-01-v7-dau-theo-so.sql` chỉ thêm hàm đọc `get_ledger_stamp(bigint)` (cấp cho
`sokhach_app`, `sokhach_reader`). Không đổi bảng, view, dữ liệu, hàm có sẵn; không tăng `schema_level`. Chạy lại được.
[Spec](../specs/hieu-nang-03.md).

Thứ tự với release: chạy migration trước. Release mới trên DB chưa có hàm vẫn chạy (sổ dùng dấu chung, journal ghi một dòng),
nhưng bảng băm hàm của release mới bắt DB thiếu hàm. Release cũ trên DB mới: như cũ (không gọi hàm mới).

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử (thu `CONNECT` của PUBLIC), `ANALYZE`; áp migration hai lượt;
   `get_ledger_stamp` mọi sổ trả md5 và giống nhau giữa hai lần gọi; dấu vân tiền trước/sau trùng; rollback rồi áp lại;
   `v7_post_deploy_check.sql` với bảng băm của release mới đạt.
2. **DB thật:** hàm đọc, không cần dừng ghi; dump kèm hash ngay trước, áp với `ON_ERROR_STOP`, so dấu vân trước/sau, checker.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha`. Sau khi API chạy lại: journal
   không có dòng "dấu theo sổ không dùng được"; đo lại bảng số đo của spec.
4. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-01-v7-dau-theo-so.rollback.sql` (bỏ hàm; API tự dùng dấu chung); lùi DB thì lùi code cùng lúc.

## Mở sổ lớn tính nợ tháng một lần (SO-DOC-NHANH) — nâng DB đang có (ĐÃ CHẠY trên hao 1/12/2026, [nhật ký](deploys/2026-12-01-so-doc-nhanh.md))

Kiểm tra Sổ khách 1/12/2026: `get_ledger` của sổ có nhiều dòng sổ gốc mất ~1,3 s vì mỗi tháng tính lại cả view
`v_outstanding_month` (sổ 595 dòng gọi `_legacy_current` ~13.500 lần). Người dùng duyệt sửa trong đóng băng `DONG-BANG-01`
(chat 1/12/2026). Migration `cong-no-web-handoff/tools/migrations/2026-12-01-v7-so-doc-nhanh.sql` chỉ thay thân
`get_ledger(bigint)`: CTE `outstanding AS MATERIALIZED` tính nợ còn lại theo tháng một lần, `month_keys` và `figures` đọc từ
đó. Giữ `SET jit = off`, chủ, quyền. Không đổi bảng, view, dữ liệu, hàm ghi; JSON trả về trùng từng byte. Không tăng
`schema_level`. Chạy lại được. **Chạy lại `2026-11-30-v7-vat-so-goc.sql` (hoặc migration cũ hơn có `CREATE OR REPLACE`
cho `get_ledger`) thì phải chạy lại file này.**

Thứ tự với release: chạy migration trước (bảng băm hàm của release mới bắt DB thiếu bản này). Release cũ trên DB mới: như cũ.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử (thu `CONNECT` của PUBLIC), `ANALYZE`. Lưu `get_ledger` mọi
   sổ, áp migration hai lượt, so: `get_ledger` mọi sổ trùng từng byte, dấu vân tiền trùng; rollback rồi áp lại cho cùng
   kết quả; `v7_post_deploy_check.sql` với bảng băm của release mới đạt; đo thời gian sổ chậm nhất trước/sau.
2. **DB thật:** hàm đọc, không cần dừng ghi; vẫn dump kèm hash ngay trước, áp với `ON_ERROR_STOP`, so dấu vân và
   `get_ledger` mọi sổ trước/sau (phải trùng từng byte), checker.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha`.
4. Ghi nhật ký trong `docs/deploys/`.

Rollback: `2026-12-01-v7-so-doc-nhanh.rollback.sql` (trả `get_ledger` bản `vat-so-goc`); lùi DB thì lùi code cùng lúc.

## Tháng hiện tại luôn có dòng trong GET sổ (SK-C1) — nâng DB đang có (ĐÃ CHẠY trên hao 25/11/2026)

Đã nâng DB và đổi release 25/11/2026, xem [nhật ký](deploys/2026-11-25-thang-hien-tai.md).

Migration `cong-no-web-handoff/tools/migrations/2026-11-25-v7-thang-hien-tai.sql` ([spec](../specs/v7-thang-hien-tai.md), mục SK-C1 của [audit Sổ khách](ux-audit-so-khach-2026-11-25.md)) chỉ thay thân `get_ledger(bigint)`: CTE `month_keys` thêm tháng hiện tại theo giờ VN. Giữ `SET jit = off`, chủ, quyền. Không đổi bảng, view, dữ liệu, hàm ghi, phân bổ hay `total_outstanding_vnd`. Không tăng `schema_level`. Chạy lại được. **Chạy lại `2026-11-23-v7-so-gon.sql` (hoặc migration cũ hơn có `CREATE OR REPLACE` cho `get_ledger`) thì phải chạy lại file này.**

Thứ tự với release: chạy migration trước. Release cũ trên DB mới: chip tháng hiện tại có số (trang đã vẽ được dòng này). Release mới trên DB cũ: thẻ tháng hiện tại vẫn "–" như trước; không ghi gì sai.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử (thu `CONNECT` của PUBLIC), `ANALYZE`. Lưu `get_ledger` mọi sổ. Chạy migration hai lượt, rồi so: với mọi sổ, `total_outstanding_vnd`, `version` và mọi phần ngoài `months` trùng; `months` trùng sau khi bỏ dòng tháng hiện tại nếu trước đó không có; dòng thêm có phát sinh, đã thu, còn nợ của kỳ 0 và Nợ đầu tháng = Còn nợ cuối tháng = Còn nợ cuối của dòng liền trước. Dấu vân tiền trùng, `v7_post_deploy_check.sql` với bảng băm của release mới đạt.
2. **DB thật:** hàm đọc nên không cần cửa sổ dừng ghi; vẫn dump kèm hash ngay trước, áp với `ON_ERROR_STOP`, đối soát tổng từng khách và số event trước/sau (phải bằng nhau), checker.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha` như các đợt trước.
4. **Sau:** mở sổ 10 chỉ xem: thẻ tháng hiện tại có Nợ đầu tháng bằng tổng còn nợ. Ghi nhật ký trong `docs/deploys/`.

Rollback: chạy lại `2026-11-23-v7-so-gon.sql` dưới `sokhach_owner` (bản `get_ledger` đó đã mang `SET jit = off`, không cần chạy lại file JIT); thẻ tháng hiện tại về "–", số khác không đổi.

## Khách mới và tên chủ hàng booking trên web (KHACH-WEB-01) — nâng DB đang có (ĐÃ CHẠY trên hao 24/11/2026)

Đã nâng DB và đổi release 24/11/2026, xem [nhật ký](deploys/2026-11-24-khach-web.md).

Migration `cong-no-web-handoff/tools/migrations/2026-11-24-v7-khach-web.sql` ([quyết định](decisions/khach-web-01.md), [spec](../specs/v7-khach-web.md)) chỉ THÊM bảng `booking_name`, hai lệnh `create_customer(text,text,text,jsonb,text)`, `set_booking_name(bigint,bigint,text,text,boolean)` cấp cho app, hàm phụ `_booking_names(bigint)` không cấp ai, và thay `list_customers()` (thêm trường `booking_names` và `archived`, quyền giữ nguyên). Không đổi tiền, phân bổ, dữ liệu cũ. Không tăng `schema_level`. Chạy lại được.

Thứ tự với release: chạy migration trước. Release mới mà DB chưa có bảng thì `list_customers` cũ không có `booking_names` (hàng chờ coi như chưa có tên nào), còn trang Khách gửi lệnh thì lỗi hàm không có; không ghi gì sai.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, chạy migration hai lượt, `v7_post_deploy_check.sql` với bảng băm của release mới đạt. Gọi thử `create_customer` và `set_booking_name` dưới `SET ROLE v7_app` trên DB thử: sổ nợ 0, tên gán và bỏ được, tổng nợ các sổ khác không đổi.
2. **Cửa sổ dừng ghi:** dừng timer `v7-reconcile-auto` và đợi lượt đang chạy xong, dừng API, dump kèm hash, áp migration với `ON_ERROR_STOP`, đối soát tổng từng khách và số event trước và sau (phải bằng nhau), checker, bật lại API và timer.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha` như các đợt trước.
4. **Sau:** `GET /api/v7/admin/customers` trả `unmapped.state: ok` và số tên khớp số đo trước khi triển khai; mở trang Khách. Ghi nhật ký trong `docs/deploys/`.

Rollback: revert PR (bỏ route và trang). Bảng và hai lệnh không đụng tiền nên để lại được; bỏ hẳn thì `DROP FUNCTION` hai lệnh, `_booking_names`, rồi chạy lại `2026-10-23-v7-mat-hang.sql` để `list_customers` về bản cũ, sau cùng `DROP TABLE sokhach.booking_name`, dưới `sokhach_owner`.

## Máy tự tạo sổ cho khách mới (MAY-TAO-SO-01) — nâng DB đang có

**Đã gỡ 10/12/2026** (đợt 2 của [gỡ mã theo Sheet sổ nợ](../specs/go-ma-theo-sheet-so-no.md)): đường máy gọi `create_book_from_sheet` đã xóa; hàm SQL giữ (đợt 2 không đổi SQL).

Đã nâng DB, đổi release và cho máy tạo sổ 4/11/2026, xem [nhật ký](deploys/2026-11-04-may-tao-so.md).

Migration `cong-no-web-handoff/tools/migrations/2026-11-04-v7-tao-so.sql` ([quyết định](decisions/may-tao-so-01.md), [spec](../specs/v7-may-tao-so.md)) chỉ THÊM một hàm ghi `create_book_from_sheet(text,text,text,jsonb,jsonb,jsonb,bigint,text)`, cấp cho app, không cấp reader. Không đổi bảng, view, hàm cũ, quyền cũ hay dữ liệu. Chạy lại được.

Thứ tự với release: chạy migration trước. Release mới mà chưa có hàm thì lúc gặp tab mới, máy báo lỗi ở dòng khách đó, không ghi gì; các khách khác không ảnh hưởng.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, chạy migration hai lượt. Chạy mã của nhánh với `--fix` trên DB thử: sổ mới đúng như dự kiến, tổng nợ tăng đúng bằng tổng các tab mới, sổ khác không đổi, lượt thứ hai không ghi thêm, `v7_post_deploy_check.sql` đạt, dán thử chuyến vào sổ mới được.
2. **Cửa sổ dừng ghi:** dừng timer `v7-reconcile-auto` và đợi lượt đang chạy xong, dừng API, dump kèm hash, áp migration với `ON_ERROR_STOP`, đối soát tổng từng khách và số event trước và sau, checker, bật lại API và timer.
3. **Đổi release:** `Deploy hao` dừng ở cổng SQL là chủ ý; đưa release tay và đặt `.release-sha` như các đợt trước.
4. **Sau:** lượt đối soát kế tiếp (hoặc `systemctl start v7-reconcile-auto.service`) tạo sổ. Kiểm tổng tăng đúng bằng tổng tab, đọc lại Lịch sử sổ mới, mở sổ trên web.

Rollback: dừng tạo sổ bằng cách bỏ `--fix` như mục máy đối soát. Sổ đã tạo là sổ thật, không xóa được bằng lệnh nào của app; muốn về hẳn thì restore bản dump vào DB mới (quy trình M2-11). Bỏ hàm: `DROP FUNCTION sokhach.create_book_from_sheet(text,text,text,jsonb,jsonb,jsonb,bigint,text);` dưới `sokhach_owner`, không gì tham chiếu tới.

## Máy tự ghi giá Sheet (MAY-GIA-01)

**Đã gỡ 11/12/2026** (đợt 3 của [gỡ mã theo Sheet sổ nợ](../specs/go-ma-theo-sheet-so-no.md)): cờ `prices` không còn tác dụng. Mục giữ làm lịch sử.

Không có SQL: `Deploy hao` tự lên khi PR merge ([`MAY-GIA-01`](decisions/may-gia-01.md), [spec](../specs/v7-price-queue.md#máy-tự-ghi-giá-sheet-may-gia-01-3112026)). Công tắc tắt thì release mới không ghi gì thêm. Máy này **ghi tiền**, nên tổng nợ đổi sau khi bật.

1. **Đo trước (chỉ đọc):** với cả 236 sổ, đếm dòng `sheet_prices` mà máy ghi được (`READY` và `MONTH_LOCKED`, tháng từ 10/2026) và tổng tiền sẽ cộng (đơn giá + phụ phí của dòng web chưa có giá). Ghi lại tổng nợ từng khách.
2. **Thử trên bản sao:** dump `webdebit_v7`, restore vào DB tạm. Chạy một lượt `Inbox.refresh_all` của release mới trên DB tạm với `WEBDEBIT_AUTO_SHEET=prices`, đọc đúng các bản chụp Sheet đang dùng. Đạt khi: không lỗi; tổng nợ từng khách sau trừ trước bằng tổng giá máy ghi ở khách đó; khách không có dòng máy ghi giữ nguyên số dư; mọi tháng máy mở đã khóa lại; dòng `CONFLICT`/`AMBIGUOUS`/`MANUAL` còn nguyên. Xóa DB tạm.
3. **Bật (người dùng đã chốt 3/11/2026):** sao lưu như mọi lần trước khi đổi; sửa drop-in `auto-sheet.conf` thành `Environment=WEBDEBIT_AUTO_SHEET=text,trips,prices`, `daemon-reload`, restart. Lượt hộp việc đầu tiên sau khởi động chạy máy. Đo sau như bước 2 trên DB thật, cộng số event sửa giá của `may-theo-sheet`; chạy đối soát cuối ngày.
4. **Tắt:** bỏ `prices` khỏi biến, restart. Giá máy đã ghi vẫn nằm trong sổ và Lịch sử; sửa tay tại ô nếu sai (tháng khóa: mở khóa trước).

## Chuyến bộ từ `CONT_BO` (NGUON-CHUYEN-01 GĐ2–GĐ3)

Không có SQL: `Deploy hao` tự lên khi PR merge ([quyết định](decisions/nguon-chuyen-01.md), [spec](../specs/v7-chuyen-theo-nguon.md)). Chưa có `road.json` và công tắc `road` tắt thì release mới không đổi gì. Bật máy là **ghi tiền**: chuyến vào sổ chưa có giá, rồi máy ghi giá (`prices`) cộng giá tab vào nợ.

1. **Runner đọc `CONT_BO` (không ghi DB):** thêm `WEBDEBIT_ROAD_SNAPSHOT_PATH=/var/lib/webdebit-sheet-sync/road.json` vào `/etc/webdebit/sheet-sync.env`. Unit `webdebit-sheet-sync` đã được ghi vào thư mục này. API mặc định đọc `road.json` cạnh `snapshot.json`.
   - Đạt khi lượt timer kế tiếp thoát 0 và in hai dòng JSON (`cont_nguon`, `cont_bo`); `road.json` mode 600, có `runner.created_at`, số dòng không ít hơn số đo ở spec.
   - Việc cần làm hiện chuyến bộ ở các sổ liên quan, chưa ghi gì.
   - Đọc lỗi thì unit `failed`, `road.json` giữ bản trước. Bỏ dòng env là về như cũ.
2. **Thử trên bản sao** (cách làm như mục MAY-GIA-01): DB tạm, `Inbox.refresh_all` của release mới với `WEBDEBIT_AUTO_SHEET=road,prices`, đọc đúng các bản chụp đang dùng kể cả `road.json`. Đạt khi:
   - không lỗi; số chuyến dán bằng số dòng NEW của `sheet_road`;
   - tổng nợ mỗi sổ tăng đúng bằng giá tab của các chuyến đã dán (dòng tab chưa có giá không cộng); sổ khác giữ nguyên;
   - mọi tháng máy mở đã khóa lại; số chuyến vào "chờ kiểm" được giải thích.
3. **Bật (chỉ khi người dùng đồng ý):** sao lưu; drop-in `auto-sheet.conf` thành `Environment=WEBDEBIT_AUTO_SHEET=text,trips,prices,road`, `daemon-reload`, restart. Đo sau như bước 2 trên DB thật, đếm event `paste` của `may-theo-sheet`, rồi chạy đối soát cuối ngày.
4. **Tắt:** bỏ `road` khỏi biến, restart. Chuyến đã dán vẫn nằm trong sổ và Lịch sử; xóa tay nếu sai (tháng khóa: mở khóa trước).

## Bù phụ phí theo TOTAL Sheet (PHU-PHI-BU-01) — ghi dữ liệu một lần

Đã chạy trên `hao` 6/11/2026, xem [nhật ký](deploys/2026-11-06-bu-phu-phi.md).

Công cụ `cong-no-web-handoff/tools/v7_fill_fee_gap.py` ([`PHU-PHI-BU-01`](decisions/phu-phi-bu-01.md)) không đổi schema hay hàm. Mặc định chỉ đếm, `--apply` mới ghi; chạy lại an toàn vì dòng đã bù không còn lệch.

1. **Bản sao trước:** dump, restore vào DB tạm, chạy `--apply`. Đạt khi: số dư từng khách, `counted_vnd` mọi dòng sổ gốc, bảng `adjustment`, `receipt_line` có hiệu lực không đổi; dòng lệch giải thích được về 0; tháng đang mở giữ nguyên; checker OK. Xóa DB tạm.
2. **Cửa sổ dừng ghi:** kiểm phiên khác, dừng `v7-reconcile-auto.timer`, đợi lượt đang chạy xong, dừng API, dump kèm hash, chạy `--apply` với `--customer` đã đếm, đo như bước 1, bật lại API và timer.

Rollback: mỗi dòng có event `rewrite_trip_fees` kèm `before`; sửa lại khoản phụ phí trong khung chi tiết, hoặc restore dump nếu cần cả đợt.

## Gán cảng/bộ tại Việc cần làm — nâng DB đang có (ĐÃ CHẠY trên hao 4/11/2026)

Đã chạy 4/11/2026, xem [nhật ký](deploys/2026-11-04-gan-cang-bo.md).

Migration `cong-no-web-handoff/tools/migrations/2026-11-04-v7-gan-cang-bo.sql` ([spec](../specs/v7-viec-can-lam-bang.md#xử-lý-tại-dòng-codex-làm-211-claude-rà-và-hoàn-tất)) chỉ THÊM một hàm ghi `set_customer_transport`, cấp cho `sokhach_app`, thu hồi từ `PUBLIC` và `sokhach_reader`. Không đổi bảng, ràng buộc, loại event, số dư hay hàm cũ. Chạy lại được. Chạy sau `2026-11-02-v7-gan-mat-hang.sql`.

Các bước như mục "Chặn tính trùng": bản sao thử hai lượt, cửa sổ dừng ghi, checker, đổi release, đặt `.release-sha`. Đổi DB trước rồi mới đổi release, vì trang mới gọi hàm mới. Rollback: `DROP FUNCTION sokhach.set_customer_transport(bigint,bigint,text,text)` dưới `sokhach_owner`, gỡ hàm khỏi checker; cảng/bộ đã gán giữ trong Lịch sử.

## Loại gộp Health + KĐ và máy tự tách theo PS (MAY-PS-01) — nâng DB đang có (ĐÃ CHẠY trên hao 4/11/2026; máy đã bật)

Đã nâng DB, đổi release và bật máy 4/11/2026, xem [nhật ký](deploys/2026-11-04-ps-gop.md).

Migration `cong-no-web-handoff/tools/migrations/2026-11-04-v7-ps-gop.sql` ([`MAY-PS-01`](decisions/may-ps-01.md), [spec](../specs/v7-phu-phi-tu-ps.md#máy-tự-làm-may-ps-01-4112026)) thêm một dòng `fee_type` và thay thân `_rewrite_trip_fees`. Không đổi bảng, ràng buộc, loại event, quyền hay số dư. Chạy lại được. Chạy sau `2026-10-29-v7-ps-fee.sql`; chạy lại migration đó thì phải chạy lại migration này.

1. **Bản sao trước, cửa sổ dừng ghi, đổi release:** như mục "Chặn tính trùng" (dump, restore, migration hai lượt, dấu vân tay và số dư không đổi, checker; dừng API và đợi `v7-reconcile-auto` xong, áp một transaction, bật API, `webdebit-release.sh deploy`). Dấu vân tay `fee_type` tăng đúng một dòng.
2. **Thử máy trên bản sao:** DB tạm, `Inbox.refresh_all` của release mới với `WEBDEBIT_AUTO_SHEET=ps`, đọc đúng `ps.json` đang dùng. Đạt khi: không lỗi; số dư từng khách và `counted_vnd` mọi dòng sổ gốc không đổi; mọi tháng máy mở đã khóa lại; `TOTAL_DIFF`, `TYPED_CONFLICT` còn nguyên; cột riêng chỉ đổi ở sổ máy vừa tách. Xóa DB tạm.
3. **Bật máy:** drop-in `auto-sheet.conf` thêm `ps` vào `WEBDEBIT_AUTO_SHEET`, `daemon-reload`, restart. Lượt hộp việc đầu tiên chạy máy. Đo như bước 2 trên DB thật, đếm event `rewrite_trip_fees` và `set_book_fee_columns` của `may-theo-sheet`.
4. **Tắt máy:** bỏ `ps` khỏi drop-in, restart. Việc đã làm giữ trong Lịch sử; đổi lại loại trong khung chi tiết phụ phí nếu cần.

Rollback DB: lấy thân `_rewrite_trip_fees` ở `main` trước PR này, chạy dưới `sokhach_owner` trong một transaction; loại phí đã dùng thì giữ, chưa dùng thì tắt bằng `set_fee_type_active`. Release cũ chạy được với DB mới.

## Sửa chữ ở tháng khóa (KHOA-CHU-01) và máy lấy chữ theo Sheet — nâng DB đang có (ĐÃ CHẠY trên hao 1/11/2026; máy đã bật)

Đã nâng DB và đổi release 1/11/2026, xem [nhật ký](deploys/2026-11-01-khoa-chu.md). Bước 2 (bật máy) chạy 19:22 cùng ngày: lệch chữ 944 → 0, số dư không đổi.

Migration `cong-no-web-handoff/tools/migrations/2026-11-01-v7-khoa-chu.sql` ([`KHOA-CHU-01`](decisions/khoa-chu-01.md), [spec P3a](../specs/v7-hop-ngoai-le-p3a.md)) chỉ thay thân ba hàm `edit_trip_info`, `_change_legacy` (bản 8 tham số) và `resolve_sheet_conflict`: bốn ô chữ (hãng tàu, shipper, nơi đi, nơi đến) không đòi tháng mở. Tiền, ngày, container, xóa vẫn kiểm khóa. Không đổi bảng, ràng buộc, loại event, dữ liệu hay quyền. Chạy lại được. **Chạy sau `2026-11-01-v7-chan-trung-hang-cho.sql`; độc lập với `2026-11-01-v7-zalo-group.sql`.** Đã đối chiếu 1/11/2026: sáu hàm liên quan trên `hao` trùng mã băm `pg_get_functiondef` với file chuẩn.

1. **Bản sao trước, cửa sổ dừng ghi, đổi release:** như mục "Chặn tính trùng" (dump, restore, migration hai lượt, dấu vân tay và số dư không đổi, checker; dừng API, áp một transaction, bật API, `webdebit-release.sh deploy <sha>`).
2. **Bật máy (chỉ khi người dùng đồng ý):** drop-in cho `v7-ledger-api.service` với `[Service]` `Environment=WEBDEBIT_AUTO_SHEET=text`, `daemon-reload`, restart. Lượt tính hộp đầu tiên sau khởi động sẽ chạy máy. Đo trước/sau: số lệch chữ trong `GET /api/v7/inbox`, số event `sheet_conflict_resolved` của `may-theo-sheet`, số dư 236 khách (phải bằng nhau).
3. **Tắt máy:** bỏ drop-in, restart. Việc máy đã làm vẫn nằm trong Lịch sử; sửa lại tại ô nếu cần.

Rollback DB: lấy thân ba hàm từ `cong-no-web-handoff/tools/v7_backend_functions.sql` ở commit `main` ngay trước PR này (`git show <sha>:...`; đã kiểm trùng mã băm với `hao` trước khi nâng), chạy dưới `sokhach_owner` trong một transaction; hoặc restore dump trước nâng vào DB mới. Việc sửa chữ đã ghi giữ nguyên trong Lịch sử.

## Chặn tính trùng ở hàng chờ chuyến mới — nâng DB đang có (ĐÃ CHẠY trên hao 1/11/2026)

Đã chạy 1/11/2026, xem [nhật ký](deploys/2026-11-01-chan-trung-hang-cho.md).

Migration `cong-no-web-handoff/tools/migrations/2026-11-01-v7-chan-trung-hang-cho.sql` ([UX bước 02](ux-luong-du-lieu.md) mục 3.3 và 8; áp luật [`DUP-01`](decisions/dup-01.md) cho cả hàng chờ) chỉ THÊM hai hàm và thay thân `paste_trips`. Không đổi bảng, ràng buộc, loại event, dữ liệu hay quyền cũ.
- `_legacy_undated_match(text,date)` là hàm nội bộ, không cấp cho app.
- `list_legacy_trip_refs(jsonb)` là hàm đọc, chỉ cấp cho `sokhach_app`.
- `paste_trips` đưa chuyến cùng container với dòng sổ gốc **không có ngày**, cùng tháng nợ, ở bất kỳ sổ nào, vào chờ kiểm với lý do `BASELINE_UNDATED_MONTH`.

Chạy lại được. **Chạy sau `2026-10-30-v7-doi-no.sql`.**

Thứ tự với release: release mới gọi `list_legacy_trip_refs` mỗi lần mở sổ. Nếu `Deploy hao` lên trước migration, phần chuyến mới từ Sheet của mọi sổ hiện "không lấy được" (`sheet_sync.unavailable`) và không duyệt được. Sổ vẫn đọc bình thường, không ghi sai gì. Vì vậy chạy migration ngay sau khi merge. Release cũ chạy được với DB mới.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, chạy migration hai lượt. Số dư từng khách/tháng, số dòng mọi bảng và số event không đổi (migration không ghi dữ liệu). `v7_post_deploy_check.sql` OK. Đo thời gian `list_legacy_trip_refs` với 1.000 container và `paste_trips` một lô 50 chuyến (không chậm rõ).
2. **Cửa sổ dừng ghi:** như các đợt trước (dừng API, dump + hash, chạy migration một transaction, đối soát tổng từng khách và số event trước = sau, checker, bật lại API).
3. **Sau:** đo lại hàng chờ của cả 236 sổ bằng hàm chiếu của API, chỉ đọc. Đạt khi:
   - các dòng tháng 1–9 đã có ở sổ gốc của sổ khác chuyển từ `NEW` sang `CONFLICT` / `OTHER_BOOK_LEGACY` (đo 1/11/2026: 226 dòng);
   - số `NEW` của tháng 10–11 không giảm vì luật này, trừ dòng thật sự đã có ở sổ khác.

   Ghi số đếm vào nhật ký `docs/deploys/`.

Rollback: áp lại `paste_trips` từ `2026-10-29-v7-ra-ghi-tien.sql`, hoặc chạy cả migration đó (nó chỉ thay thân hàm). Hai hàm mới để lại không ảnh hưởng. Release cũ không gọi chúng.

## Cấn khoản dư vào tháng nợ cũ nhất — nâng DB đang có (ĐÃ CHẠY trên hao 30/10/2026)

Đã chạy 30/10/2026, xem [nhật ký](deploys/2026-10-30-can-du.md).

Migration `cong-no-web-handoff/tools/migrations/2026-10-30-v7-can-du.sql` ([`CAN-DU-01`](decisions/can-du-01.md), spec [`v7-can-du`](../specs/v7-can-du.md)) chỉ đổi view đọc và hai hàm, không đổi bảng, ràng buộc, loại event, dữ liệu, dòng phân bổ hay quyền: tạo `v_outstanding_month_raw` (thân cũ của `v_outstanding_month`), thay `v_outstanding_month` bằng bản cấn khoản dư, `record_receipt` xếp tạm theo view thô, `get_receivables_detail` thêm `credit_applied_vnd`, rồi `ANALYZE` các bảng `sokhach`. Trong cùng transaction tự kiểm tổng từng khách trước = sau = view thô (`CAN_DU_TOTAL_MISMATCH`) và không khách nào vừa có kỳ dương vừa có kỳ âm (`CAN_DU_CREDIT_LEFT`); lệch thì hủy cả lượt. Chạy lại được. **Chạy sau `2026-10-29-v7-ra-ghi-tien.sql`.**

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, chạy migration hai lượt; tổng từng khách, số dòng mọi bảng, dòng phân bổ hiệu lực không đổi; `md5` của `v_outstanding_month_raw` sau nâng bằng `md5` của `v_outstanding_month` trước nâng; đo thời gian `get_receivables_matrix(năm hiện tại)` và `get_dashboard()` trước/sau (không chậm hơn rõ); `v7_post_deploy_check.sql` OK.
2. **Cửa sổ dừng ghi:** như các đợt trước (dừng API, dump + hash, chạy migration một transaction, kiểm tổng, đổi release để có `credit_applied_vnd` trên ngăn kéo).
3. **Sau:** checker OK; đối soát tổng từng khách trước/sau bằng nhau; ghi số khách có kỳ đổi số nợ (chỉ số đếm, không số tiền khách).

Rollback: `CREATE OR REPLACE VIEW sokhach.v_outstanding_month AS SELECT * FROM sokhach.v_outstanding_month_raw` dưới `sokhach_owner`, rồi áp lại `get_receivables_detail` từ `2026-10-29-v7-matrix-drawer-receipts.sql` và `record_receipt` từ `2026-10-29-v7-ra-ghi-tien.sql` (chạy cả migration đó cũng được, chỉ thay thân hàm). View thô để lại không ảnh hưởng. Release app cũ chạy được với hàm mới (ngăn kéo bỏ qua trường lạ).

## Nhật ký đòi nợ (tab Đòi nợ) — nâng DB đang có (ĐÃ CHẠY trên hao 30/10/2026)

Đã chạy 30/10/2026, xem [nhật ký](deploys/2026-10-30-nhac-no.md).

Migration `cong-no-web-handoff/tools/migrations/2026-10-30-v7-doi-no.sql` ([`NHAC-NO-01`](decisions/nhac-no-01.md)) chỉ THÊM bảng `sokhach.reminder_log` + hàm `record_reminder`/`get_reminders` (ghi chú "đã nhắc", NGOÀI đường tiền: không VND, không khóa tháng, không phân bổ, không bump version); không đổi bảng tiền, view nợ, loại event, dữ liệu hay quyền cũ. Chạy lại được.

1. **Bản sao trước:** dump `webdebit_v7`, restore DB thử, chạy migration hai lượt (idempotent); tổng từng khách, số event, số dòng không đổi; `reminder_log` tạo, 2 hàm có; `v7_post_deploy_check.sql` 9/9 OK.
2. **Cửa sổ dừng ghi:** dừng API, dump + hash, migration một transaction, đối soát tổng từng khách và số event trước=sau, checker 9/9, bật lại API; rồi đổi release để có tab Đòi nợ.
3. **Sau:** `/doi-no.html` và `GET /api/v7/reminders` trả 200.

Rollback: `DROP TABLE sokhach.reminder_log; DROP FUNCTION sokhach.record_reminder(bigint,text), sokhach.get_reminders();` dưới `sokhach_owner` (không gì tham chiếu tới); release app cũ chạy được dù DB có bảng/hàm mới.

## Tab Máy chạy (MAY-CHAY-01) — bảng việc của quản lý

**Đã gỡ 10/12/2026** (đợt 2 của [gỡ mã theo Sheet sổ nợ](../specs/go-ma-theo-sheet-so-no.md)): phần lượt đối soát của trang và `reconcile-run.json`, `reconcile-run-history.jsonl` thôi đọc; file cũ trên `hao` để nguyên.

Trang và job tự lên qua `Deploy hao`, không có migration. Job tự tạo `reconcile-run.json` và `reconcile-run-history.jsonl` (mode 600) cạnh `reconcile.json`; unit của job đã có `ReadWritePaths` cho thư mục đó. Tab đọc được ngay.

Riêng API phải ghi được bảng việc, mà API chạy `ProtectSystem=strict`. Thêm một lần, trong drop-in của `v7-ledger-api.service`, chỉ mở đúng một thư mục:

```ini
[Service]
ReadWritePaths=/var/lib/webdebit-sheet-sync/office
```

Tạo thư mục trước khi restart, chủ `v7app`, mode 700, rồi `daemon-reload` và restart API. Chưa làm bước này thì `POST /api/v7/machine/office` trả 503 `OFFICE_UNAVAILABLE`, mọi phần đọc vẫn chạy.

**Kiểm:** `/may-chay.html` trả 200; `GET /api/v7/machine/summary` không có tên khách và số tiền; bảng job có tình trạng, không phải toàn `—` (API đọc bằng `systemctl show`).

## Rà đường ghi tiền 29/10 — nâng DB đang có (ĐÃ CHẠY trên hao 30/10/2026)

Đã chạy 30/10/2026, xem [nhật ký](deploys/2026-10-30-ra-ghi-tien.md).

Migration `cong-no-web-handoff/tools/migrations/2026-10-29-v7-ra-ghi-tien.sql` ([`FUTURE-01`](decisions/future-01.md), [`V7-SO`](decisions/v7-so.md), [`BANG-GIA-01`](decisions/bang-gia-01.md)) chỉ thay thân hàm, không đổi bảng, ràng buộc, loại event, dữ liệu hay quyền: `paste_trips` chặn ngày xe nhập kho sau hôm nay (`FUTURE_DATE`); `record_receipt` phân bổ lại theo (ngày, mã phiếu) ngay khi ghi; `apply_price_table` không ghi đè đơn giá gõ tay (`PRICE_TYPED_PRICE`); đồng bộ ba hàm Sheet (`list_sheet_trip_refs`, `guard_sheet_cross_customer`, `resolve_sheet_conflict`) với file chuẩn — thân hàm giữ nguyên bản 24/10 và 27/10, nên DB đã có không đổi, DB thiếu thì được bổ sung. Chạy lại được. **Chạy sau `2026-10-29-v7-matrix-drawer-receipts.sql`; độc lập với `2026-10-29-v7-tong-quan-quan-ly-no.sql` (DASH-03 chỉ thêm hàm đọc), chạy trước hay sau đều được.** Từ đợt này `v7_backend_functions.sql` đã có đủ ba hàm Sheet, nên cài mới theo mục 3 không cần chạy thêm migration 24–27/10 cho phần đó.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, chạy migration hai lượt; số dư từng khách/tháng, số dòng mọi bảng và dòng phân bổ hiệu lực không đổi (migration không phân bổ lại gì); `v7_post_deploy_check.sql` OK.
2. **Cửa sổ dừng ghi:** như các đợt trước (dừng API, dump + hash, chạy migration một transaction, kiểm số dư, đổi release).
3. **Sau:** checker OK; đối soát tổng từng khách trước/sau bằng nhau. Lần ghi phiếu đầu tiên trên một sổ có phiếu ghi lệch thứ tự ngày sẽ sinh event `reallocation` cho các phiếu đó — đúng chủ ý, tổng từng tháng không đổi.

Rollback: áp lại ba hàm từ bản migration liền trước (`2026-10-29-v7-bang-gia.sql` cho `apply_price_table`, `2026-10-28-v7-phu-phi-core-a.sql` cho `paste_trips`, `2026-10-22-v7-nhap-sheet.sql` cho `record_receipt`) rồi chạy lại các migration dựng ràng buộc event theo thứ tự tới `ps-fee`; hoặc restore dump trước nâng vào DB mới. Release app cũ còn trong `RELEASES_DIR`.

## Giấy bảo hiểm Zalo — biến môi trường API (PR-1 chỉ đọc, BAO-HIEM-ZALO-01)

Không có SQL, không có DDL. API đọc `WEBDEBIT_INSURANCE_SNAPSHOT_PATH` (mặc định `/srv/v7/insurance/insurance-web.json`, file `schema_version` 1 do máy có Zalo đẩy lên) và lấy PDF ở `pdf/<sha256>.pdf` cạnh file đó, hoặc ở `WEBDEBIT_INSURANCE_PDF_DIR`. Thiếu file, sai phiên bản hay sai hash thì `get_ledger` trả `insurance: {unavailable: true}` và sổ vẫn mở. Nhóm "Giấy bảo hiểm chưa có chuyến" của Việc cần làm chỉ có sau lượt nền đầu tiên đọc đủ mọi sổ. API cần quyền đọc thư mục đó (chỉ đọc). Hoàn tác: revert PR; chưa có dữ liệu nào bị ghi.

## Tách phụ phí theo bảng PS — migration + runner bản chụp (ĐÃ CHẠY trên hao 29/10/2026)

Spec [`v7-phu-phi-tu-ps`](../specs/v7-phu-phi-tu-ps.md). Migration `cong-no-web-handoff/tools/migrations/2026-10-29-v7-ps-fee.sql`
chỉ thêm loại event `rewrite_trip_fees` và hai hàm (`rewrite_trip_fees` cho app, `_rewrite_trip_fees` không ai được EXECUTE);
không đổi hàm cũ, tiền, phân bổ hay dữ liệu. Chạy lại được. **Thứ tự bắt buộc: `2026-10-29-v7-chung-tu.sql` →
`2026-10-29-v7-xoa-dieu-chinh-thang.sql` (mục [Xóa điều chỉnh cả tháng](#xóa-điều-chỉnh-cả-tháng--nâng-db-đang-có-đã-chạy-trên-hao-29102026)) →
`2026-10-29-v7-ps-fee.sql`.** Migration PS dựng lại `event_kind_check`/`event_snapshot_check` gồm mọi loại tới nay, cả
`adjust_month_delete` lẫn `rewrite_trip_fees`; chạy lại một migration cũ hơn sau nó sẽ làm mất loại `rewrite_trip_fees` (và
ngược lại). Auto-deploy dừng ở gate SQL; chỉ chạy khi người dùng cho phép.

0. **Quyền đọc bộ lập bill (CHỈ ĐỌC):** dưới user runner chạy một lần
   `v7_ps_snapshot.py --output /tmp/ps-thu.json`, chỉ nạp `/etc/webdebit/sheet-sync.env` (**không** nạp `sheet-prices.env`: file đó ghi đè
   `WEBDEBIT_SHEET_ID` sang sổ gốc, ra `HTTPError` dù quyền đã có — đã vấp 29/10/2026). `ok: true` là tài khoản dịch vụ đọc được `CONT_MASTER`; lỗi `HTTPError`
   (403/404) nghĩa là `WEBDEBIT_SHEET_ID` trỏ file khác: đặt `WEBDEBIT_PS_SHEET_ID` = ID file bộ lập bill trong env runner
   (không ghi vào repo) và người dùng chia sẻ file đó (chỉ xem) cho email tài khoản dịch vụ. Xóa `/tmp/ps-thu.json` sau khi xem số dòng.
1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, chạy migration hai lượt; số dư từng khách/tháng và số dòng mọi
   bảng cũ không đổi; `v7_post_deploy_check.sql` OK (app thêm `rewrite_trip_fees`; `_rewrite_trip_fees` không được EXECUTE).
2. **Cửa sổ dừng ghi:** như các đợt trước (dừng API, dump + hash, chạy migration một transaction, kiểm số dư, đổi release).
3. **Runner:** `webdebit-ps-snapshot.service` giống mẫu `webdebit-sheet-prices.service` ở P4 (cùng user, `EnvironmentFile` chỉ `sheet-sync.env`,
   `ReadWritePaths`), `ExecStart=<python> <current_link>/cong-no-web-handoff/tools/v7_ps_snapshot.py --output /var/lib/webdebit-sheet-sync/ps.json`;
   `.timer` 15 phút như runner giá. Thêm `Wants=webdebit-ps-snapshot.service` vào `webdebit-sheet-refresh.service` để nút
   "↻ Làm mới" đọc luôn bảng PS. API đọc `WEBDEBIT_PS_SNAPSHOT_PATH` (mặc định đúng đường dẫn trên). Mỗi lượt 1 yêu cầu Sheets API.
4. **Kiểm sau (chỉ đọc):** `GET /api/v7/ledger?customer=<id>` có khóa `ps_fees` (không còn `unavailable`); ghi số `ready`/`review`
   theo vài khách vào nhật ký. Không bấm tách thật khi chưa có giao diện (PR-2) và lệnh người dùng.

Rollback: tắt timer runner (sổ trả `ps_fees.unavailable`, không ảnh hưởng chức năng khác). Hàm mới không đổi dữ liệu nên để
nguyên được; cần gỡ hẳn thì restore dump trước nâng. Các lần tách đã ghi giữ tổng tiền; muốn bỏ thì đổi loại trong khung chi tiết.

## Xóa điều chỉnh cả tháng — nâng DB đang có (ĐÃ CHẠY trên hao 29/10/2026)

Migration `cong-no-web-handoff/tools/migrations/2026-10-29-v7-xoa-dieu-chinh-thang.sql` ([`XOA-DC-THANG-01`](decisions.md#xoa-dc-thang-01)).
Thêm cột `sokhach.adjustment.reverses_adjustment_id` (NULL với mọi dòng cũ), loại event `adjust_month_delete`, hàm
`delete_month_adjustment`, và thay view `v_adjustment_current` để ẩn cặp gốc + đảo. Không đổi dữ liệu có sẵn; chưa có
dòng đảo nào thì view trả đúng như cũ, số dư không đổi. Chạy lại được. **Chạy sau `2026-10-29-v7-chung-tu.sql`** (dựng lại
`event_kind_check`/`event_snapshot_check` gồm loại event ảnh). Auto-deploy dừng ở gate SQL; chỉ chạy khi người dùng cho phép.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, chạy migration hai lượt; số dư từng khách/tháng và số dòng
   `v_adjustment_current` không đổi; `v7_post_deploy_check.sql` OK (app thêm `delete_month_adjustment`).
2. **Cửa sổ dừng ghi:** như các đợt trước (dừng API, dump + hash, chạy migration một transaction, kiểm số dư, đổi release).

Rollback: chưa có lệnh xóa nào thì trỏ release về bản trước là đủ (cột mới để trống, view cho kết quả như cũ); đã có
dòng đảo thì giữ DB (cặp vẫn tổng 0) hoặc restore dump trước nâng.

## Ảnh chứng từ phiếu thu — nâng DB đang có (CHƯA CHẠY)

Migration `cong-no-web-handoff/tools/migrations/2026-10-29-v7-chung-tu.sql` ([`CHUNG-TU-01`](decisions.md#chung-tu-01),
spec [`v7-dan-chung-tu`](../specs/v7-dan-chung-tu.md)). Chỉ thêm bảng `sokhach.receipt_image`, hai loại event và bảy hàm;
không đổi hàm cũ, tiền, phân bổ hay dữ liệu có sẵn. Chạy lại được. **Chạy sau PR-B và PR-B P2** (migration này dựng lại
`event_kind_check`/`event_snapshot_check` gồm cả loại event phụ phí; chạy PR-B sau nó sẽ làm mất hai loại event ảnh).
Auto-deploy dừng ở gate SQL; chỉ chạy khi người dùng cho phép.

1. **Bản sao trước:** dump `webdebit_v7`, restore vào DB thử, chạy migration hai lượt; số dư từng khách/tháng và số dòng
   mọi bảng cũ không đổi; `v7_post_deploy_check.sql` OK (app thêm `attach_receipt_image`, `remove_receipt_image`;
   app và reader thêm `list_receipt_images`, `get_receipt_image`, `find_receipt_image`; hai helper không được EXECUTE).
2. **Cửa sổ dừng ghi:** như các đợt trước (dừng API, dump + hash, chạy migration một transaction, kiểm số dư, đổi release).
3. **Dung lượng:** ảnh lưu `bytea` ngay trong DB nên `v7_backup.py` sao lưu luôn ảnh. Ước tính 10–30 ảnh/ngày, mỗi ảnh
   tối đa 2 MB (thường 200–500 KB): khoảng 1–5 GB/năm. Kiểm chỗ trống đĩa và thời gian dump trước khi bật.

Rollback: `2026-10-29-v7-chung-tu.rollback.sql` chỉ chạy khi chưa có ảnh hay event ảnh nào (có thì dừng
`RECEIPT_IMAGES_PRESENT`, không xóa chứng từ); đã có ảnh thì tắt giao diện là đủ, hoặc restore dump trước nâng.

## Đã thu theo ngày thu — nâng DB đang có (ĐÃ CHẠY trên hao 28/10/2026)

Migration `cong-no-web-handoff/tools/migrations/2026-10-28-v7-da-thu-theo-ngay-thu.sql` (PR #125, [`DA-THU-01`](decisions.md#da-thu-01)),
chỉ thay hàm đọc `get_ledger`, chạy sau hai migration phụ phí và xóa khoản thu sổ gốc. Auto-deploy dừng ở gate SQL như
thiết kế; người dùng cho chạy tay 28/10/2026 ("Chạy triển khai thật"). Trình tự như đợt phụ phí:

1. **Bản sao trước:** dump `webdebit_v7` đang chạy, restore vào DB thử (thu hồi CONNECT của PUBLIC), chạy migration hai lượt;
   số dư 236/236 khách không đổi; 0/236 sổ lệch đẳng thức `nợ tháng trước + phát sinh − đã thu = cộng dồn` và
   tháng cuối = tổng còn nợ; checker 9/9 OK trước và sau migration; xóa DB thử.
2. **Cửa sổ dừng ghi** (API dừng khoảng 12 giây): dừng `v7-ledger-api.service`, dump + hash, restore thử khớp số dư và số dòng,
   chạy migration (một transaction), kiểm số dư/số dòng không đổi và đẳng thức từng sổ, rồi `webdebit-release.sh deploy c407664`.
3. **Kết quả:** release `c407664`, service active, cổng loopback 403 (sống); số dư không đổi sau release; checker 9/9 OK.
   Script, dump và log ở thư mục evidence/backup ngày 28/10 (`-da-thu`) trên `hao`, ngoài Git.

Rollback: áp lại `get_ledger` của `2026-10-28-v7-phu-phi-core-a.sql` (hàm đọc, không đụng dữ liệu) và trỏ release về `b846240`;
hoặc restore dump trước nâng vào DB mới theo quy trình M2-11. CÒN MỞ: chưa thử tay trên web sau nâng.

## Phụ phí PR-A — nâng DB đang có (ĐÃ CHẠY trên hao 28/10/2026)

Migration `cong-no-web-handoff/tools/migrations/2026-10-28-v7-phu-phi-core-a.sql` (PR #117), spec
[`specs/v7-phu-phi-backend.md`](../specs/v7-phu-phi-backend.md). Auto-deploy dừng ở gate SQL như thiết kế;
người dùng cho chạy tay 28/10/2026 ("ok xử lý đi"), Claude chạy theo trình tự các đợt trước.

1. **Bản sao trước:** dump `webdebit_v7` đang chạy, restore vào DB thử (thu hồi CONNECT của PUBLIC), chạy migration
   hai lượt (~18 s, ~15 s): số dư từng khách không đổi, lượt hai không đổi số dòng, dry-run sau là `0|0`.
2. **Cửa sổ dừng ghi** (API tắt 23 giây): dừng `v7-ledger-api.service`, dump + hash, restore thử khớp số dư và số dòng
   với DB thật, chạy migration (một transaction, tự đối chiếu `v_outstanding_month` và `get_ledger` từng khách/tháng),
   rồi đổi release app bằng `webdebit-release.sh deploy <sha>` (chạy dưới user deploy; script tự restart và kiểm sống).
3. **Kết quả:** số dư 236/236 khách không đổi sau migration và sau đổi release; 122 event `fee_migration`;
   2117 dòng phí sổ gốc chỉ để xem, 0 dòng phí chuyến web; checker 9/9 OK. Bằng chứng, dump và báo cáo ID ở thư mục
   evidence/backup ngày 28/10 trên `hao`, ngoài Git.
4. **Checker:** bản trên `main` lúc đó báo nhầm `legacy counted amount mismatch` cho dòng thu sổ gốc đã xóa
   (điều chỉnh của dòng thu đảo dấu theo XOA-THU-GOC-01; nợ khách đúng, chỉ phép kiểm thiếu dấu). Lỗi có trước migration.
   Đợt này dùng bản checker đã vá dấu; bản vá vào `main` cùng PR ghi mục này.

Rollback: file `.rollback.sql` cùng tên (một transaction, kiểm tổng; dừng nếu dòng phí đã phân loại hoặc giá đã sửa sau
migration), hoặc restore dump trước nâng vào DB mới theo quy trình M2-11. Release cũ còn trong `RELEASES_DIR`.
CÒN MỞ: giao diện phụ phí (PR-B) chưa có; chưa thử tay trên web sau nâng.

## Kết luận CHỜ KIỂM — nâng DB đang có (ĐÃ CHẠY trên hao 22/10/2026)

Chạy `cong-no-web-handoff/tools/migrations/2026-10-22-v7-trip-review.sql` sau migration CSM,
theo đúng trình tự đợt nâng 22/10: backup và restore thử, chạy trên bản sao, rồi DB thật khi
người dùng xác nhận; nâng service API lên cùng commit (route `/api/v7/trips/review`). Đạt:
checker sau triển khai OK (danh sách hàm có `review_trip`), số dư từng khách không đổi,
`DOI SOAT: DAT`. Migration không đổi dòng tiền; chuyến đang CHỜ KIỂM giữ nguyên trạng thái.
Rollback: restore backup trước nâng. Spec: [`specs/v7-trip-review.md`](../specs/v7-trip-review.md).

## M2-11 — nâng DB đang có (phần B, đã chạy trên hao trước đợt nâng 22/10/2026)

Người dùng cho phép chuẩn bị; Claude review, người dùng merge, Claude triển khai sau gate riêng.
Bước này nâng `webdebit_v7` đã có schema, không chạy lại schema-draft và không đụng `webdebit_ledger`.
Chuẩn bị release mới từ commit được duyệt, gồm migration cùng toàn bộ tools; giữ release cũ và backup.
Giá trị 236 khách / 877 kỳ / 10.165 chuyến là mốc người dùng cung cấp ngày 21/10, không phải kết quả task này.

1. Dừng service V7 và chặn mọi writer/loader khác suốt backup → migration → nạp → kiểm. Nếu chưa dừng được, DỪNG.
2. Backup **webdebit_v7**, hash và restore thử vào DB mới. Dừng khi backup/restore/count khác nhau.
3. Lưu số dư từng khách trước; chạy migration trên bản sao trước rồi trên DB đích theo gate. Migration dùng một transaction, lock khách, tự đối chiếu tổng từng khách và đủ 14 hàm app. Chạy lại cùng migration không đổi kết quả.
4. PLAN kiểm đủ ba CSV với manifest; chỉ dùng đúng clean-v2 đã nạp. APPLY chạy OS user/role `v7_loader`; cutover_id và SHA manifest phải khớp DB active. Chuyến không có container (thường là phí lẻ) không thể so trùng theo container nên không có dòng tham chiếu: loader đếm và in `skipped_no_container`, PLAN kiểm `trips + skipped_no_container` = manifest, APPLY kiểm số dòng legacy khớp cả hai phần; không bỏ âm thầm (người dùng đồng ý 21/10/2026 sau khi bản mốc có 230 chuyến như vậy; các chuyến này không được chặn dán trùng). Ngày chưa rõ giữ NULL, không đoán.
5. So số dư từng khách trước/sau, checker và reconcile; chỉ restart khi tất cả đạt. Dán thử chuyến mốc/chuyến mới chỉ trên DB bản sao, không trên sổ thật.

Lệnh khung Linux, thay placeholder theo quy ước ở đầu tài liệu, chạy từ gốc release mới:

```bash
sudo systemctl stop <unit>.service
sudo -u postgres pg_dump -h /var/run/postgresql -Fc webdebit_v7 > <backup_dir>/v7-before-m211.dump
sha256sum <backup_dir>/v7-before-m211.dump > <evidence_dir>/v7-before-m211.sha256
sudo -u postgres createdb -h /var/run/postgresql <restore_db>
sudo -u postgres pg_restore -h /var/run/postgresql --exit-on-error --single-transaction -d <restore_db> < <backup_dir>/v7-before-m211.dump
```

Lưu cùng truy vấn trước và sau; tệp nằm ngoài repo, quyền 600. Dùng LEFT JOIN để giữ khách chưa có số dư, NULL không đổi thành 0:

```sql
SELECT c.id, v.total FROM sokhach.customer c LEFT JOIN
 (SELECT customer_id,sum(outstanding_vnd)::text total FROM sokhach.v_outstanding_month GROUP BY customer_id) v
 ON v.customer_id=c.id ORDER BY c.id;
```

```bash
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -d webdebit_v7 -f specs/v7-backend/migrations/001-m2-11-dedup.sql
sudo -u <loader_os_user> python3 cong-no-web-handoff/tools/v7_load_baseline_refs.py <clean_dir> --database webdebit_v7 --cutover-id <active_cutover_id>
sudo -u <loader_os_user> python3 cong-no-web-handoff/tools/v7_load_baseline_refs.py <clean_dir> --database webdebit_v7 --cutover-id <active_cutover_id> --apply
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -d webdebit_v7 -v db_v7=webdebit_v7 -v loader_role=v7_loader -v expect_customers=236 -v expect_openings=877 -f cong-no-web-handoff/tools/v7_post_deploy_check.sql
diff -u <evidence_dir>/v7-before.balances <evidence_dir>/v7-after.balances
```

Đạt: PLAN trips + skipped_no_container khớp manifest (mốc cung cấp: 10.165), số tham chiếu khớp multiset legacy cùng cutover, retry không nhân dòng; checker xanh, số dư từng khách không đổi, reconcile với clean-v2 đạt. DB thử phải chứng minh dán mốc `pending_review`, chuyến mới `confirmed`, chuyến chờ ngoài tiền và không sửa được. Không lấy test giả thay cho kết quả 236 khách thật. API hiện không nhận trường booking; đường hiện tại dùng ALT-KEY-01. Không đổi API/UI trong M2-11.

Dừng: thiếu hash/bản mốc, container rỗng, khác cutover, khác số dòng, thiếu quyền, SQL lỗi, số dư lệch, checker/reconcile lỗi hoặc chưa có backup phục hồi thử. Giữ service dừng; không chạy tiếp để né lỗi. Migration lỗi tự rollback transaction; loader lỗi rollback toàn bộ lô.

Rollback sau migration đã commit: giữ dump sự cố và DB nâng lỗi để điều tra; giữ service dừng, restore `v7-before-m211.dump` vào DB mới, đối chiếu counts/số dư/checker cũ. Sau gate phục hồi, chuyển cấu hình service sang DB phục hồi và release cũ, rồi mới start. Không drop/ghi đè DB nâng lỗi, không chạy SQL “down” xóa cột khi đã có chuyến pending. Giữ cả hai DB tới khi người dùng chốt phục hồi.

Kiểm bản sao (chạy qua orchestrator, dữ liệu giả, Docker `--network none`):

```text
py -3.13 cong-no-web-handoff/tools/test_pg_v7_backend.py --migration-test --report <outside_repo_report>.json
```

Harness cần đối tượng Git `460882d9d5d60c3fc8eeac5161a0058219dc09d4` để dựng đúng schema/hàm CŨ; thiếu đối tượng thì dừng, không thay bằng schema mới. So catalog hàm/cột/view/ràng buộc với khởi tạo mới ngay trên DB chưa chạy case nào; checker 14 quyền; migration chạy hai lần; loader dùng role thật trên DB giả. Peer/systemd/hao và số dư thật còn gate triển khai.

Từ 4/11/2026 job CI `postgres-v7-backend` chạy lệnh này, nên đỏ ở máy trong khi `main` xanh thì thay đổi đang làm là nguyên nhân. Migration mới phải thêm vào chuỗi trong `check_migration` theo thứ tự triển khai; thiếu thì lệnh báo tên file.
# PR-B phụ phí nhiều loại — runbook kiểm chứng (chưa triển khai)

ĐÃ CODE: migration `2026-10-29-v7-phu-phi-b.sql`, hàm/API PR-B, danh mục và cột phí.
ĐÃ KIỂM CHỨNG cục bộ: `npm run check`, unit/API, SQL copy và `check-secrets`; PostgreSQL 18.6 dùng một lần: 10 ca schema + 53 ca hành vi đạt, 0 lỗi. Hai mục `SKIPPED_OPEN` có sẵn (7.11c, 7.15c) vẫn chưa được chứng minh; `--strict` toàn bộ trả 1 vì hai mục này. Harness chạy qua `codex-check-loop.ps1`; lệnh CI backend dùng chế độ mặc định.
CHƯA TRIỂN KHAI: không chạy `hao`/DB thật. Trước gate deploy, chạy harness backend hai lượt theo lệnh CI, harness quyền `test_pg_v7_grants.py --strict`, kiểm snapshot tổng từng khách/tháng, review diff cuối trước khi mở PR.
Quyết định bổ sung 29/10/2026: dòng sổ gốc thiếu đơn giá bị chặn với `LEGACY_NO_UNIT_PRICE` khi add/set/replace/void hoặc sửa tổng phí cũ; bổ sung đơn giá trước, giữ nguyên TOTAL, opening và adjustment khi bị từ chối. Xóa chuyến/dòng sổ gốc chụp đầy đủ `fee_lines` trong event. Người dùng đã bỏ gate opus; vẫn giữ gate kiểm cục bộ và CI.
Thứ tự nâng: PR-A (gồm chuyển dữ liệu) trước PR-B, rồi `2026-10-29-v7-phu-phi-b-p2.sql` (chỉ thay `_change_trip_fees` và `get_ledger`: mã `FEE_LINE_NOT_FOUND`, cờ `counted_differs`; không đổi dữ liệu, chạy lại được); không chạy lại phần tạo dòng Phụ phí ban đầu của PR-A sau khi đã nạp trigger PR-B. Loại phí ngừng dùng vẫn giữ cột sổ đã chọn và lịch sử; chỉ chặn chọn mới, không tự dọn cấu hình sổ.
Phục hồi: PR-B và PR-B P2 **không có** file `.rollback.sql` như PR-A. Lỗi trong transaction thì tự rollback; nếu đã commit mà cần quay lại, restore dump chụp ngay trước khi nâng vào DB mới (như mục rollback M2-11), không viết SQL “down” tay. Không chạy `2026-10-28-v7-phu-phi-core-a.rollback.sql` sau khi đã có lệnh phí PR-B (nó dừng ở `ROLLBACK_CLASSIFIED_LINES`).
Trước khi làm giao diện phụ phí: đếm trên bản sao `hao` số dòng sổ gốc có `counted_differs` (chỉ đếm, báo cáo ngoài repo).
Sau đợt nâng tay được duyệt riêng, phải chạy `v7_post_deploy_check.sql`: app chỉ EXECUTE chữ ký công khai, reader chỉ đọc (gồm `get_fee_types()`); toàn bộ helper/dry-run không được cấp EXECUTE cho hai role. Checker không cấp quyền hay sửa dữ liệu.

# Ngăn kéo Công nợ theo tháng đọc sổ gốc (29/10/2026)

Migration `2026-10-29-v7-matrix-drawer-so-goc.sql` chỉ thay `get_receivables_detail` (chạy sau `2026-10-29-v7-phu-phi-b-p2.sql`; không đổi dữ liệu, giữ quyền EXECUTE, chạy lại được). Hàm đọc số tháng từ `get_ledger`: phát sinh/đã thu như dòng Tổng tháng (tháng sổ gốc lấy số Sheet), danh sách gồm chuyến web và dòng chuyến sổ gốc (`historical`); `outstanding_vnd` vẫn là ô ma trận, thêm `allocated_vnd` là thu đã phân bổ vào kỳ.
ĐÃ KIỂM CHỨNG cục bộ: `test_pg_v7_matrix.py` (ca D1–D4), harness backend gồm lượt nâng migration hai lần so catalog với khởi tạo mới. CHƯA TRIỂN KHAI: nâng tay trên `hao` cần người dùng duyệt; sau nâng chạy `v7_post_deploy_check.sql` và mở thử ngăn kéo một tháng sổ gốc, một tháng có chuyến web.

# Ngăn kéo Công nợ theo tháng: phiếu thu của tháng (29/10/2026)

Migration `2026-10-29-v7-matrix-drawer-receipts.sql` chỉ thay `get_receivables_detail` (chạy sau `2026-10-29-v7-matrix-drawer-so-goc.sql`; không đổi dữ liệu, giữ quyền EXECUTE, chạy lại được). Thêm trường `receipts`: phiếu chưa hủy có ngày thu trong tháng (`id`, `pid`, `date`, `method`, `reference`, `amount_vnd`, `counterparty_name`) kèm `allocations` gộp theo kỳ/loại từ dòng phân bổ hiệu lực. Các trường cũ giữ nguyên.
ĐÃ KIỂM CHỨNG cục bộ: `test_pg_v7_matrix.py` (thêm ca D5–D6), `test_pg_v7_backend_locks.py` (nâng migration hai lần, catalog khớp khởi tạo mới).

# Migration NHAP-SHEET-01 — sửa/xóa chuyến (22/10/2026)

**Đã triển khai 22/10/2026** (commit `723d1ac`, CI xanh đúng SHA): trip-review rồi nhap-sheet chạy trên `webdebit_v7` thật
trong cửa sổ dừng ghi, sau backup, restore thử và chạy thử hai lượt trên bản sao. Cả hai migration mã thoát 0,
checker sau triển khai OK (236 khách, 877 kỳ), số dư 0/236 khách lệch, `DOI SOAT: DAT` 236/236.
Chưa đo thời gian khóa bảng trên dữ liệu thật; chưa kiểm nhập/sửa/xóa chuyến qua giao diện.
Lưu ý khi dựng DB restore thử: `createdb` để PUBLIC có CONNECT, cần thu hồi trước khi chạy checker.

Phạm vi mã: `cong-no-web-handoff/tools/migrations/2026-10-22-v7-nhap-sheet.sql`;
chạy sau M2-11, CSM và trip-review. Mục này là hướng dẫn cho gate triển khai riêng,
không cho phép chạy trên `hao` trong task backend.

1. Backup trước; restore vào PostgreSQL dùng một lần và chạy migration hai lượt.
   Kiểm `test_pg_v7_backend.py`, `test_pg_v7_grants.py --strict`,
   `rehearse_v7_deploy.py --strict` và `npm run check` qua bộ điều phối.
2. Dừng ghi trong cửa sổ triển khai đã được duyệt. Chạy bằng `psql -X -v ON_ERROR_STOP=1`.
   Migration giữ khóa bảng trong một transaction (`NOWAIT`: còn giao dịch đang dùng
   bảng thì dừng ngay), chụp tổng nợ **từng khách** trước/sau;
   lỗi `NHAP_SHEET_BALANCE_CHANGED` làm transaction thất bại, phải ROLLBACK.
   Không sửa `opening_balance`, `legacy_row`, `trip` hay các dòng `adjustment` cũ.
3. Chạy `v7_post_deploy_check.sql`: kiểm quyền, `adjustment_one_target`, số góp dòng
   sổ gốc và event của revision. Đối soát Sheet–web theo tổng từng khách:
   yêu cầu `DOI SOAT: DAT` đủ 236 khách của mốc đang dùng, giữ báo cáo ngoài Git.
4. Chỉ mở ghi sau khi kiểm và đối soát đạt, theo gate triển khai riêng. Nếu lỗi,
   giữ dừng ghi; dùng backup và quy trình rollback hiện có. Không xóa revision hoặc
   sửa opening để ép tổng khớp. Giao diện nhập kiểu Sheet triển khai riêng.

Chuẩn bị kiểm tại gốc worktree: kích hoạt venv đã cài requirements theo README,
chạy `npm ci --ignore-scripts` để cài đúng dependency trong lockfile, rồi
`npx playwright install chromium` nếu chưa có browser. Sau đó chạy `npm run check`
qua bộ điều phối; runner này tự chạy unittest từ `cong-no-web-handoff`.
Không thêm dependency hoặc sửa test để bù môi trường thiếu package.

Nếu dùng venv ngoài worktree trên Windows, đặt đủ biến môi trường trong tiến trình
bộ điều phối trước khi gọi kiểm (thay `<venv>` bằng đường dẫn venv đã cài requirements):

```powershell
$env:VIRTUAL_ENV = '<venv>'
$env:WEBDEBIT_PYTHON = Join-Path $env:VIRTUAL_ENV 'Scripts\python.exe'
$env:PATH = (Join-Path $env:VIRTUAL_ENV 'Scripts') + ';' + $env:PATH
$handoffPath = Join-Path (Get-Location).Path 'cong-no-web-handoff'
$env:PYTHONPATH = $handoffPath + [IO.Path]::PathSeparator + $env:PYTHONPATH
& $env:WEBDEBIT_PYTHON -c "import tools, pilot; print('imports OK')"
ruff --version
& $env:WEBDEBIT_PYTHON -m unittest discover -s cong-no-web-handoff/tests
npm run check
```

`VIRTUAL_ENV` phục vụ runner chính; viewer dùng `WEBDEBIT_PYTHON`, còn ruff cần
thư mục `Scripts` trên `PATH`. Chỉ đặt `VIRTUAL_ENV` không đủ cho hai bước này.
`PYTHONPATH` cho phép giữ nguyên lệnh unittest từ gốc worktree trong spec.
Kiểm import và phiên bản trên là kiểm setup, không thay kết quả test.

Cách khác cho unittest riêng: đặt thư mục làm việc là
`<worktree>/cong-no-web-handoff`, dùng Python của venv và chạy:

```text
<venv_python> -m unittest discover -s tests
```

Nếu không đặt `PYTHONPATH`, lệnh `-m unittest discover -s cong-no-web-handoff/tests`
từ gốc worktree thiếu `cong-no-web-handoff` trên đường import, gây `No module named 'tools'`
và `No module named 'pilot'`. Đây là yêu cầu thư mục chạy của bộ test hiện có;
không thay đổi backend hoặc bốn test ngoài phạm vi để né lỗi import.

## Tắt máy theo Sheet sổ nợ ngày 1/12/2026 (WEB-CHINH-01) — CHƯA CHẠY

ĐÃ CHẠY 1/12/2026 (bước 1–7; tiêu đề giữ nguyên chữ để link không gãy), xem
[nhật ký](deploys/2026-12-01-tat-may-theo-sheet.md).

Bản để agent hoặc người chạy một mạch, lệnh đối chiếu cấu hình thật ngày 29/11/2026, bước 7 kiểm theo Lịch sử thay vì so số dư:
[tat-may-theo-sheet-ngay-1-12.md](tat-may-theo-sheet-ngay-1-12.md). Ngày 1/12 chạy theo bản đó.

Theo [`WEB-CHINH-01`](decisions/web-chinh-01.md): từ 1/12/2026 người nhập thôi gõ Sheet sổ nợ "2026 debit", web là sổ chính thức. Mục này tắt mọi đường đọc Sheet sổ nợ, **giữ** mọi đường đọc CHAU_HAO (chuyến biển `CONT_NGUON`, chuyến bộ `CONT_BO`, bảng PS của bộ lập bill): đó là nguồn nghiệp vụ, không phải sổ nợ. Chạy **sau** lượt đối soát cuối cùng có giá trị (lượt 22:05 ngày 30/11, hoặc lượt đối soát cuối tháng 11 nếu người dùng chọn giờ khác), trước 07:05 ngày 1/12. Không đổi DB, không đổi release. Nhật ký mới trong `deploys/`.

| Thứ | Đọc từ | Ngày 1/12 |
| --- | --- | --- |
| Cờ `WEBDEBIT_AUTO_SHEET` (drop-in `v7-ledger-api.service.d/auto-sheet.conf`, đang `text,trips,prices,road,ps,headers`) | `prices`, `headers`: bản chụp giá = tab Sheet sổ nợ. `text`, `trips`: `snapshot.json` = `CONT_NGUON`. `road`: `road.json` = `CONT_BO`. `ps`: `ps.json` = bảng PS của bộ lập bill (cùng `sheet-sync.env` với chuyến) | bỏ `prices`, `headers`; **giữ** `text,trips,road,ps` |
| `v7-reconcile-auto` (mỗi giờ 7–22): đối soát + tự ghi, KIEM-TONG-01, MAY-TAO-SO-01, KIEM-BOOKING-01 (Sheet ↔ booking) và phép so sổ web ↔ booking DU-CHUYEN-01 | xlsx Sheet sổ nợ; phần DU-CHUYEN-01 chỉ đọc DB + bản chụp booking | đổi sang `--booking-only`: chỉ còn DU-CHUYEN-01, không tải Sheet, không đọc hay ghi `reconcile.json` |
| `webdebit-sheet-prices` (15 phút: `prices.json`, `receipts.json`) | Sheet sổ nợ | tắt timer. **Không xóa** `prices.json`: hàng chờ chuyến bộ vẫn học chủ hàng → sổ từ lịch sử tab (thiếu file cũng không lỗi từ 25/11, nhưng khi đó chỉ còn tên booking gán trên web) |
| `webdebit-sheet-sync`, `webdebit-ps-snapshot` | CHAU_HAO | giữ |
| File đánh dấu `/etc/webdebit/debt-sheet-off` (nội dung: ngày thôi dùng, `2026-12-01`) | | tạo. API đọc mỗi lần (không cần restart): hàng chờ giá/phiếu từ Sheet rỗng, không còn kết quả đối soát (Việc cần làm bỏ tab Số nợ lệch, cột phiếu thu từ Sheet, dòng đầu nói Sheet sổ nợ đã thôi dùng; Máy chạy có dòng báo, bỏ job giá Sheet, quản lý không nhận khách lệch cũ). Máy canh `v7-watchdog` đọc cùng file: bỏ canh `prices.json`, `receipts.json`, timer `webdebit-sheet-prices`, canh `booking-web.json` thay `reconcile.json`, cờ phải có mặc định thành `text,trips,road,ps` |

**Chuẩn bị đã làm (25/11/2026):** 24 chủ hàng chuyến bộ máy học từ tab đã có tên booking gán trên web ([nhật ký](deploys/2026-11-25-ten-chu-hang.md)); đo trên `hao`: bỏ hẳn bản chụp giá thì cả 250 chuyến bộ từ 10/2026 vẫn vào đúng sổ cũ. Mã `--booking-only`, dự phòng thiếu `prices.json` và công tắc máy canh có từ PR "Chuẩn bị tắt máy theo Sheet sổ nợ". Diễn tập chỉ đọc trên `hao` 25/11 bằng mã nhánh đó, thư mục tạm: `--booking-only` thoát 0 sau 31 giây, ghi đúng một file `booking-web.json` (7.707 chuyến booking, 7.643 ghép được), không đụng `reconcile.json` thật; máy canh `--dry-run` với `WEBDEBIT_ALERT_DEBT_SHEET=off` và cờ `text,trips,road,ps` không còn dòng nào về Sheet sổ nợ, cờ hay đối soát (chỉ còn hai dòng có sẵn không liên quan, giống hệt khi để mặc định).

### Lệnh (trên `hao`, theo thứ tự)

1. **Ghi lại trạng thái trước:** `systemctl list-timers --all | grep -E 'reconcile|sheet|ps-snap'`, `systemctl cat v7-ledger-api.service | grep AUTO_SHEET`, chép `reconcile.json` của lượt cuối vào thư mục bằng chứng `/srv/v7/backup-20261201-tat-may/` (mode 700).
2. **Đợi lượt đối soát đang chạy xong:** `systemctl is-active v7-reconcile-auto.service` phải là `inactive`.
3. **Cờ máy 15 phút:** sửa `/etc/systemd/system/v7-ledger-api.service.d/auto-sheet.conf` thành `[Service]` `Environment=WEBDEBIT_AUTO_SHEET=text,trips,road,ps`, rồi `sudo systemctl daemon-reload && sudo systemctl restart v7-ledger-api.service`. Kiểm: `/api/v7/machine` (tab Máy chạy) hiện cờ `text,trips,road,ps`.
4. **Runner giá:** `sudo systemctl disable --now webdebit-sheet-prices.timer`, chuyển file thật `/etc/systemd/system/webdebit-sheet-prices.service` vào thư mục bằng chứng (đuôi `.truoc`), `sudo systemctl daemon-reload && sudo systemctl mask webdebit-sheet-prices.service` (còn file thật ở đó thì `mask` báo đã tồn tại). Phải `mask`: nút "Làm mới" (`webdebit-sheet-refresh.service`) kéo cả runner giá qua `Wants=`; service đã mask thì `Wants=` bỏ qua, hai runner CHAU_HAO vẫn chạy. Kiểm: `systemctl is-enabled webdebit-sheet-prices.service` là `masked`, bấm "Làm mới" một lần thì `snapshot.json` đổi giờ sửa còn `prices.json` không.
5. **Lượt mỗi giờ sang chỉ so booking:** tạo `/etc/systemd/system/v7-reconcile-auto.service.d/60-booking-only.conf`:
   ```ini
   [Service]
   ExecStart=
   ExecStart=/usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_reconcile_auto.py --booking-only
   ```
   rồi `sudo systemctl daemon-reload` và chạy một lượt tay: `sudo systemctl start v7-reconcile-auto.service`. Kiểm: journal in `"mode": "booking-only"`, `"ok": true`; `booking-web.json` có `checked_at` mới; `reconcile.json` không đổi giờ sửa.
6. **Công tắc chung cho API và máy canh:** `echo 2026-12-01 | sudo tee /etc/webdebit/debt-sheet-off >/dev/null && sudo chown v7app:v7app /etc/webdebit/debt-sheet-off && sudo chmod 600 /etc/webdebit/debt-sheet-off`. Kiểm giao diện: Việc cần làm có dòng "Sheet sổ nợ đã thôi dùng từ 01/12/2026", không còn tab Số nợ lệch; Máy chạy có dòng báo và câu đầu trang là "So sổ với booking đang nghỉ…"; nhãn nút "↻ Làm mới" chỉ theo bản chụp chuyến (`prices.json` đứng yên không còn làm nút báo "Chưa lấy được từ Sheet"; cần mã có `refresh_snapshot_paths`), bấm một lần thì khoảng một phút sau hiện "Sheet vừa lấy lúc …"; Sổ khách không còn bảng chi tiết (bảng kê từ tab "CHI TIET …", cần mã có R3 của `specs/go-ma-theo-sheet-so-no.md`); Báo cáo tháng chỉ còn ba hàng Booking có, Web đã ghi, Booking có web chưa có, không còn cột Sheet (cần mã có R2; số lấy từ `booking-report-web.json`). Kiểm máy canh: `sudo systemd-run --wait --pipe --quiet -p User=v7app -p Group=v7app -p SupplementaryGroups=systemd-journal -p StateDirectory=v7-watchdog -p StateDirectoryMode=0700 -p EnvironmentFile=/etc/webdebit/alert.env /usr/bin/python3 <current>/cong-no-web-handoff/tools/v7_watchdog.py --dry-run` không có dòng nào về `prices.json`, `receipts.json`, `webdebit-sheet-prices`, đối soát hay cờ.
7. **Sau một giờ:** lượt 08:05 ngày 1/12 thoát 0 ở chế độ `booking-only`; máy canh lượt kế không gửi email; số dư 250 sổ không đổi so với bước 1 (không đường nào vừa tắt ghi tiền nên phải giống hệt).

### Lùi lại

Từng bước lùi độc lập, theo thứ tự ngược: `sudo rm /etc/webdebit/debt-sheet-off` (giao diện và máy canh về như cũ ngay, không cần restart); xóa `60-booking-only.conf` rồi `daemon-reload` (lượt mỗi giờ lại đối soát + tự ghi theo Sheet, nhưng theo [nguyên tắc 3](decisions/web-chinh-01.md) chỉ thêm); `sudo systemctl unmask webdebit-sheet-prices.service`, chuyển file unit đã lưu về `/etc/systemd/system/`, `daemon-reload`, `sudo systemctl enable --now webdebit-sheet-prices.timer`; trả `auto-sheet.conf` về `text,trips,prices,road,ps,headers`, `daemon-reload`, restart API. Chỉ lùi khi người nhập quay lại gõ Sheet; Sheet không còn được gõ mà bật lại thì máy chỉ thấy dữ liệu cũ, không hại nhưng vô ích.

### CÒN MỞ (không thuộc lệnh ở trên)

- Audit chuyển hẳn (`v7_cutover_audit.py`): lượt cuối chạy 10/12/2026, mã gỡ cùng ngày (đợt 2).
- Chuyến bộ có chủ hàng mới (chưa có tên gán trên web) sau 1/12 nằm ở "chờ tab" mãi: cần nút chọn sổ (`AMBIGUOUS_TAB` / `TAB_FAR` / `NO_TAB`), thuộc phiên kiểm đường nhập web.
- Tháng 11 tự khóa ngày 1/12 (WEB-CHINH-01 mục 5): xem mục [Giữ tháng 11 mở ở sổ còn chuyến chưa giá](#giữ-tháng-11-mở-ở-sổ-còn-chuyến-chưa-giá-web-chinh-01--chưa-chạy).

## Lượt mỗi giờ chạy file riêng, không nạp mã Sheet sổ nợ (đợt 1 của gỡ mã theo Sheet) — ĐÃ CHẠY 10/12/2026

Đã chạy trên `hao` lúc 11:33 giờ VN ngày 10/12/2026 ([nhật ký](deploys/2026-12-10-go-sheet-dot-1.md)).

Đợt 1 của [gỡ mã theo Sheet sổ nợ](../specs/go-ma-theo-sheet-so-no.md): lượt so sổ web với booking mỗi giờ (DU-CHUYEN-01) chạy
`tools/v7_booking_web_hourly.py` thay cho `v7_reconcile_auto.py --booking-only`. Cùng kết quả (`booking-web.json`,
`booking-report-web.json`), cùng dòng journal (`"mode": "booking-only"`), cùng tên unit `v7-reconcile-auto` (máy canh, trang Máy chạy
không đổi). Khác: không nạp loader sổ gốc, runner giá hay đối soát, và unit thôi nạp `sheet-prices.env` (mã Sheet sổ nợ). Không đổi DB.
Làm sau khi release có file mới đã lên `hao` (`Deploy hao` xanh); trước đó cờ `--booking-only` cũ vẫn chạy và chuyển sang file mới.

1. **Trước:** chép `60-booking-only.conf` vào thư mục bằng chứng riêng của lượt (mode 700); ghi `checked_at` và số đếm `booking`, `web`
   của `booking-web.json`, `systemctl is-active v7-reconcile-auto.service` phải là `inactive`.
2. **Đổi drop-in** `/etc/systemd/system/v7-reconcile-auto.service.d/60-booking-only.conf`:
   ```ini
   [Service]
   EnvironmentFile=
   EnvironmentFile=/etc/webdebit/sheet-sync.env
   ExecStart=
   ExecStart=/usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_booking_web_hourly.py
   ```
   `EnvironmentFile=` rỗng xóa hai dòng của unit gốc, rồi chỉ nạp lại `sheet-sync.env` (đường hai bản chụp booking). Rồi
   `sudo systemd-analyze verify v7-reconcile-auto.service`, `sudo systemctl daemon-reload`, `sudo systemctl start v7-reconcile-auto.service`.
3. **Kiểm:** journal in `"mode": "booking-only"`, `"ok": true`; `booking-web.json` có `checked_at` mới và số đếm như lượt trước (lệch
   chỉ vì chuyến mới nhập giữa hai lượt); `systemctl show -p Environment,EnvironmentFiles v7-reconcile-auto.service` không còn
   `sheet-prices.env`; lượt `:05` kế tiếp thoát 0 và máy canh lượt kế không báo.
4. **Lùi:** chép lại `60-booking-only.conf` từ thư mục bằng chứng, `daemon-reload`.

## Gỡ đối soát theo Sheet sổ nợ (đợt 2 của gỡ mã theo Sheet) — lên `hao` bằng `Deploy hao`

Đã lên `hao` 10/12/2026 (#962, `3bb8f613`), kiểm sau triển khai đạt ([nhật ký](deploys/2026-12-10-go-sheet-dot-2.md)).

Đợt 2 của [gỡ mã theo Sheet sổ nợ](../specs/go-ma-theo-sheet-so-no.md), sau lượt audit chuyển hẳn cuối tháng 11
([nhật ký](deploys/2026-12-10-audit-chuyen-han-thang-11.md)). Chỉ xóa mã: máy đối soát, xuất xlsx, log sửa Sheet, gợi ý lệch,
audit chuyển hẳn, phía Sheet của kiểm booking; ở web là route đối chiếu, vùng ô, giải thích lệch, tab Số nợ lệch và khối Sheet cần sửa
ở Việc cần làm, phần lượt đối soát và nút "Sheet sổ nợ" ở Máy chạy. Không đổi DB, unit hay drop-in: unit `v7-reconcile-auto` đã chạy
`v7_booking_web_hourly.py` từ đợt 1. API `/api/v7/machine/booking` chỉ còn `web_check`; máy canh thôi đọc `reconcile.json`.

- **Kiểm sau `Deploy hao`:** lượt `:05` kế tiếp của `v7-reconcile-auto` thoát 0; máy canh lượt kế không báo mới; Sổ khách, Việc cần làm,
  Máy chạy mở được qua cổng 8443 và không còn các khối đã gỡ. File cũ (`reconcile*.json*`, `booking-check.json`, `reconcile-run*`) để nguyên.
- **Lùi:** revert PR rồi `Deploy hao`; không có gì trên máy phải đổi lại.

## Gỡ đường giá, phiếu, phụ phí theo tên cột, bảng chi tiết (đợt 3 của gỡ mã theo Sheet) — lên `hao` bằng `Deploy hao`

Đợt 3 của [gỡ mã theo Sheet sổ nợ](../specs/go-ma-theo-sheet-so-no.md). Chỉ xóa mã: runner giá (`v7_price_snapshot.py`), hàng chờ giá
và phiếu từ Sheet, máy tự ghi giá (cờ `prices`), máy tách phụ phí theo tên cột (cờ `headers`), Bảng chi tiết; ở web là route
`/api/v7/sheet/prices`, `/prices/conflicts`, `/receipts`, `/receipts/review`, `/tasks/price`, phần chiếu `sheet_prices`,
`sheet_receipts`, `sheet_details`, dòng "Giá Sheet" ở Máy chạy. Không đổi DB, unit hay drop-in: `webdebit-sheet-prices` đã `mask` từ
1/12/2026 (mục tắt máy ở dưới) nên mục "Ghi giá từ Sheet" P4 không dùng lại được. API vẫn đọc `prices.json` đứng yên (chỉ `rows`) cho
hàng chờ chuyến bộ và chuyến bị giữ ngoài sổ. Máy canh thôi canh `prices.json`, `receipts.json`, timer giá và bỏ công tắc
`debt-sheet-off`; hộp việc lên phiên bản 2 nên lần khởi động đầu tính lại từ đầu (không hiện kết quả cũ).

- **Kiểm sau `Deploy hao`:** máy canh lượt kế không báo mới; `/healthz` của hộp việc về `ready`; Sổ khách, Việc cần làm, Bảng thu,
  Đòi nợ, Máy chạy mở được qua cổng 8443 và không còn khối đã gỡ. File cũ (`prices.json`, `receipts.json`, `details.json`) để nguyên.
- **Lùi:** revert PR rồi `Deploy hao`; không có gì trên máy phải đổi lại.

## Nút tính lại ở trang Doanh thu — cài unit `.path` (DOANH-THU-01 mục 7)

Phạm vi: [spec](../specs/doanh-thu-ca-nam.md#nút--tính-lại-ngay-doanh-thu-01-mục-7). Không migration, không đổi DB, không đổi unit của API hay lượt mỗi giờ, không khởi động
lại dịch vụ nào. Làm sau khi release có `web/v7_revenue_refresh.py` đã lên `hao`. API đã được ghi thư mục `office` (drop-in `machine-office.conf`).

1. **Trước:** lưu `systemctl cat v7-reconcile-auto.service v7-reconcile-auto.timer`, `systemctl list-timers` và `ls -l` thư mục `office` vào thư mục bằng chứng (mode 700).
2. **Unit** `/etc/systemd/system/v7-doanh-thu-tinh-lai.path`:
   ```ini
   [Unit]
   Description=V7 trang Doanh thu xin tinh lai (DOANH-THU-01)

   [Path]
   PathChanged=/var/lib/webdebit-sheet-sync/office/doanh-thu.request
   Unit=v7-reconcile-auto.service

   [Install]
   WantedBy=multi-user.target
   ```
   `systemd-analyze verify`, `systemctl daemon-reload`, `systemctl enable --now v7-doanh-thu-tinh-lai.path`.
3. **Bật nút:** tạo file tín hiệu trống, chủ `v7app`, mode 600: `/var/lib/webdebit-sheet-sync/office/doanh-thu.request`. Từ lúc này API trả `idle` thay vì `unavailable`. Tạo file
   cũng làm lượt chạy một lần, vô hại.
4. **Kiểm:** bấm ↻ trên trang thật: chữ "Đang tính lại…", khoảng một phút sau giờ số liệu mới; `journalctl -u v7-reconcile-auto` có lượt ngoài phút 05, `"ok": true`; timer vẫn
   hẹn phút 05 kế tiếp.
5. **Lùi:** `systemctl disable --now v7-doanh-thu-tinh-lai.path`, xóa unit và file tín hiệu, `daemon-reload`. Nút về cách chỉ tải lại số; lượt mỗi giờ không bị ảnh hưởng.

## Giữ tháng 11 mở ở sổ còn chuyến chưa giá (WEB-CHINH-01) — CHƯA CHẠY

Lịch đã đặt trên `hao` 25/11/2026, chưa lượt ghi nào chạy: [nhật ký](deploys/2026-11-25-giu-mo-thang-11.md). Tiêu đề giữ "CHƯA CHẠY" để link cũ không gãy, tới lượt 30/11.

Theo [`WEB-CHINH-01`](decisions/web-chinh-01.md) mục 5: từ 1/12/2026 giá và phụ phí tháng 11 nhập trễ phải gõ trên web, mà tháng không có cờ khóa thì hết tháng tự khóa ([`V7-SO`](decisions/v7-so.md)). Người dùng chốt 25/11/2026 "Mở sẵn T11": mở ở sổ còn chuyến chưa giá tới hết ngày 15/12/2026 rồi khóa lại; chạy thật từ tối 30/11, sau lượt chép Sheet cuối, không sớm hơn. Không đổi luật khóa, không đổi DB hay release: công cụ `cong-no-web-handoff/tools/v7_giu_mo_thang.py` gọi đúng lệnh ổ khóa của sổ (`set_month_lock`), mỗi lần một dòng Lịch sử "Mở khóa tháng"/"Khóa tháng" với người làm `giu-mo-thang`, như người bấm ổ khóa ([`V7-CSM`](decisions/v7-csm.md)).

- `--open`: ghi cờ mở tháng ở sổ còn việc cần tháng mở: chuyến đã duyệt chưa giá (luật `is_missing_price` của server), chuyến chờ kiểm, dòng sổ gốc là chuyến chưa có đơn giá (đo 25/11: hai loại sau đang là 0). Bỏ qua sổ đã mở, sổ đủ giá, sổ lưu trữ, và sổ mà người đã chủ động khóa tháng đó.
- `--relock`: khóa lại tháng mà lựa chọn gần nhất là của công cụ. Người đã mở hoặc khóa sau đó thì giữ ý người; sổ người mở lại in ở `opened_by_other` để người xem. In số việc còn lại ở các sổ vừa khóa.
- "Lựa chọn gần nhất" là lần mở/khóa gần nhất không phải của máy theo Sheet: máy mở–ghi–khóa trong một lượt, không phải ý ai. Người khóa rồi máy mở–ghi–khóa thì công cụ vẫn coi là người đã khóa.
- Sổ đổi phiên bản giữa lúc đọc và ghi (người đang gõ, máy đang ghi): đọc lại, xét lại, thử tới 3 lần. Vẫn lỗi thì sổ nằm ở `error_books`, mã thoát 1, lượt timer sau chạy lại.
- Không `--apply` thì chỉ đếm. Stdout chỉ có số đếm và id sổ. Lượt nền của máy theo Sheet chỉ khóa lại tháng chính nó mở (`machine_left_open`), không đụng tháng công cụ mở.

Chạy thử chỉ đếm trên `hao` 25/11/2026 (mã nhánh, thư mục tạm): 24 sổ cần mở, 113 chuyến tháng 11 chưa giá, 226 sổ đủ giá, 0 lỗi, 30 giây.

`/etc/systemd/system/webdebit-giu-mo-thang.service`:

```ini
[Unit]
Description=V7 giu thang 11 mo o so con chuyen chua gia (WEB-CHINH-01)
After=postgresql@18-main.service

[Service]
Type=oneshot
User=v7app
Group=v7app
Environment=PYTHONDONTWRITEBYTECODE=1
WorkingDirectory=/srv/v7/auto-releases/current
ExecStart=/usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_giu_mo_thang.py --month 2026-11 --open --apply
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
TimeoutStartSec=600
```

`/etc/systemd/system/webdebit-giu-mo-thang.timer` (lượt đầu sau lượt đối soát cuối 22:05 ngày 30/11; mỗi tối tới 15/12 để bắt chuyến tháng 11 vào sổ trễ). Không `Persistent`: máy tắt lỡ một lượt thì tối sau bù, và không có lượt chạy bù nào mở lại sổ sau lượt khóa 16/12:

```ini
[Unit]
Description=V7 giu thang 11 mo, 30/11 den 15/12

[Timer]
OnCalendar=2026-11-30 23:30:00 Asia/Ho_Chi_Minh
OnCalendar=2026-12-01..15 23:30:00 Asia/Ho_Chi_Minh

[Install]
WantedBy=timers.target
```

`/etc/systemd/system/webdebit-khoa-lai-thang.service` giống service trên, khác `Description=V7 khoa lai thang 11 da giu mo (WEB-CHINH-01)` và `ExecStart=/usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_giu_mo_thang.py --month 2026-11 --relock --apply`; `webdebit-khoa-lai-thang.timer` có `OnCalendar=2026-12-16..18 00:30:00 Asia/Ho_Chi_Minh`, `Persistent=true`: tháng mở hết ngày 15/12; lượt 17 và 18/12 khóa nốt sổ lượt trước lỗi (chạy lại an toàn: sổ đã khóa thì bỏ qua).

1. **Chạy thử trên `hao`:** `sudo systemd-run --wait --pipe --quiet -p User=v7app /usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_giu_mo_thang.py --month 2026-11 --open`. Đạt khi `errors` rỗng, `to_write` là các sổ Việc cần làm báo chưa giá tháng 11.
2. **Đặt bốn unit:** `systemd-analyze verify` cả bốn, `daemon-reload`, `systemctl enable --now webdebit-giu-mo-thang.timer webdebit-khoa-lai-thang.timer`. Kiểm `systemctl list-timers` có hai lượt kế: 30/11 23:30 và 16/12 00:30 giờ VN. Nhật ký trong `deploys/` ghi lời chốt của người dùng.
3. **Sau lượt 30/11:** journal in `written` bằng `to_write`; ở một sổ trong danh sách, Lịch sử có "Mở khóa tháng 11/2026" của `giu-mo-thang`; sáng 1/12 ô giá tháng 11 ở sổ đó sửa được, còn sổ đủ giá thì tháng 11 khóa như mọi tháng cũ. Số dư 250 sổ không đổi (mở/khóa không ghi tiền).
4. **Sau lượt 16/12:** journal in `written` bằng số sổ còn mở do công cụ, `error_books` rỗng (lượt 17, 18/12 khóa nốt nếu không). `unpriced_trips` là số việc còn lại, người nhập mở khóa từng sổ nếu cần. Sổ ở `opened_by_other` là sổ người mở lại sau công cụ: báo người dùng để xem có cần khóa không, công cụ không tự khóa. Sau lượt 18/12, `systemctl disable webdebit-giu-mo-thang.timer webdebit-khoa-lai-thang.timer`.

Lùi lại: `systemctl disable --now` hai timer; khóa lại ngay thì chạy service khóa lại (`systemctl start webdebit-khoa-lai-thang.service`). Cờ đã ghi chỉ là cờ mở/khóa, không có tiền phải hoàn.

## Bảng ghi migration và lệnh áp `v7_migrate.py` (MIGRATION-GHI)

**ĐÃ CHẠY trên `hao` 9/12/2026** (đợt đầu: tạo bảng, ghi bù 89 file; [nhật ký](deploys/2026-12-09-bang-ghi-migration.md)).
Cách làm ĐỀ XUẤT ở [`MIGRATION-GHI`](decisions/migration-ghi.md). Migration
`cong-no-web-handoff/tools/migrations/2026-12-08-v7-bang-ghi-migration.sql` thêm bảng `sokhach.schema_migration` (file, SHA-256,
lúc áp, người áp, ghi chú; `before_table` cho file áp trước khi có bảng). Không đổi dữ liệu, hàm, view hay quyền; không role nào
của web/loader chạm bảng; không tăng `schema_level`; chạy lại được. Bảng băm `v7_catalog_manifest.json` của release này có ràng
buộc của bảng, nên checker đỏ tới khi áp migration: áp trước, release sau.

Từ đợt này, migration V7 áp bằng `cong-no-web-handoff/tools/v7_migrate.py` thay cho `psql -f` ở các mục cũ. Lệnh kiểm SHA-256,
từ chối file đã áp, file sửa sau khi áp và áp sai thứ tự; sao lưu bằng `v7_backup.py` rồi đọc lại; chạy với `ON_ERROR_STOP`,
dòng ghi bảng chèn trước `COMMIT` cuối (cùng giao dịch); đối soát tổng còn nợ từng sổ trước/sau; chạy `v7_post_deploy_check.sql`
với bảng băm của cùng bản (đi qua stdin, không cần chép ra `/tmp`). Đủ điều kiện 2–3 của
[`DEPLOY-CLAUDE-01`](decisions/deploy-claude-01.md). Mã thoát: 0 xong; 2 từ chối hoặc lỗi, DB không đổi; 3 DB đã đổi nhưng
cần xem (checker đỏ, tổng khách lệch); `status` trả 1 khi có file chưa áp, đã sửa hay mất.

### Áp một migration V7

`<sha>` là commit merge, `<sha12>` 12 ký tự đầu, `<file>` tên file trong `migrations/`, `<đợt>` tên thư mục bằng chứng.

1. Máy dev (Git Bash), đưa mã của đúng commit lên `hao`:

   ```bash
   git archive <sha> cong-no-web-handoff/tools | ssh hao 'sudo -n bash -c "install -d -m 755 /srv/v7/migrate-<sha12> && tar -x -C /srv/v7/migrate-<sha12>"'
   ```

2. Máy dev: `git show <sha>:cong-no-web-handoff/tools/migrations/<file> | sha256sum` cho `<sha256>`.
3. Thư mục bằng chứng chủ `postgres`: `ssh hao 'sudo -n install -d -m 700 -o postgres -g postgres /srv/v7/backup-<đợt>'`.
4. Trên `hao`, gọi tắt `M <lệnh>` cho

   ```bash
   cd /tmp && sudo -n runuser -u postgres -- env PGHOST=/var/run/postgresql python3 -I -B /srv/v7/migrate-<sha12>/cong-no-web-handoff/tools/v7_migrate.py <lệnh>
   ```

   - `M status --db webdebit_v7` và `M status --db webdebit_v7_staging`: file mới là "chưa áp"; không có "ĐÃ SỬA",
     "KHÔNG CÒN FILE".
   - Thứ tự từ 9/12/2026 ([`MIGRATION-BAN-THU-01`](decisions/migration-ban-thu-01.md)): bản thử trước, máy thật sau, cùng phiên.
   - **(1) Bản thử:** `M apply <file> --db webdebit_v7_staging --by claude --sha256 <sha256> --ban-thu`. Đạt: mã 0, `ĐÃ ÁP`,
     `CHECKER đạt`; không sao lưu, không đối soát tổng khách (DB bản sao). Mã 2 hay 3: dừng, máy thật chưa đổi gì.
   - **(2) Release bản thử:** gói của commit merge theo `scripts/deploy/release-paths.txt` của nó, qua
     `webdebit-release.sh staging deploy <sha>` ([cách gọi](hao-auto-deploy.md#migration-với-bản-thử)). Đạt: `kiểm sau deploy
     ĐẠT`. Hỏng: bản thử tự quay lại code cũ; dừng, lùi migration trên bản thử (`M rollback <file> --db webdebit_v7_staging
     --backup-dir …`) hoặc sửa rồi làm lại. Đừng để qua 04:30: làm mới đêm thấy bản thử có migration máy thật chưa có thì giữ DB
     bản thử cũ và báo `failed`.
   - **(3) Máy thật:** `M apply <file> --db webdebit_v7 --by claude --sha256 <sha256> --dry-run` (in kế hoạch, không ghi), rồi
     `M apply <file> --db webdebit_v7 --by claude --sha256 <sha256> --backup-dir /srv/v7/backup-<đợt>/truoc-<tên>`. Đạt: mã 0,
     in `SAO LƯU đọc lại được`, `ĐÃ ÁP`, `TỔNG KHÁCH trước/sau: trùng` (migration không đổi tiền) và `CHECKER đạt` (checker đóng khi lỗi,
     gồm so catalog với bảng băm). Mã 2: đọc lý do, không né (thêm `--sai-thu-tu` chỉ khi đã hiểu vì sao thứ tự khác). Mã 3: dừng, đọc
     lý do; cần lùi thì theo bước 6; bản sao lưu ngay trước nằm trong `--backup-dir`.
   - **(4) Release máy thật:** cùng gói, `webdebit-release.sh deploy <sha>`. Cổng `STAGING_CONF` đã bật thì máy thật chỉ nhận
     SHA bản thử đang chạy (mã 6 nếu chưa). `main` có commit mới hơn `<sha>` thì `gh workflow run deploy-hao.yml -f sha=<SHA mới
     nhất>`: lượt tự động của nó đã đỏ lúc chờ đợt này và không tự chạy lại.
5. Nhiều file một đợt: áp lần lượt theo tên (lệnh từ chối vượt file chưa áp đứng trước) trên bản thử, release bản thử, rồi
   lần lượt trên máy thật, release máy thật.
6. Lùi: `M rollback <file> --db webdebit_v7 --backup-dir /srv/v7/backup-<đợt>/truoc-lui-<tên>` chạy `<tên>.rollback.sql` và xóa
   dòng trong cùng giao dịch, từ chối khi còn file áp sau nó; rồi lùi code và chạy checker của release cũ.
7. Giữ `/srv/v7/backup-<đợt>`; xóa `/srv/v7/migrate-<sha12>` khi xong đợt.

### Đợt đầu: tạo bảng và ghi bù

1. Bước 1–3 ở trên với `<file>` là `2026-12-08-v7-bang-ghi-migration.sql`.
2. `M apply 2026-12-08-v7-bang-ghi-migration.sql --db webdebit_v7 --by claude --sha256 <sha256> --backup-dir /srv/v7/backup-<đợt>/truoc-bang-ghi`:
   bảng chưa có nên lệnh không xét thứ tự; dòng của chính file ghi cùng giao dịch.
3. `M ghi-bu --db webdebit_v7 --by claude --dry-run`, rồi bỏ `--dry-run`: một giao dịch ghi 89 file `before_table` theo
   `cong-no-web-handoff/tools/v7_migrate_ghi_bu.json` (bằng chứng từng file nằm trong ghi chú của dòng), không chạy lại file
   nào; chạy lần nữa thì từ chối.
4. `M status --db webdebit_v7`: mã 0; chỉ bốn file `khong_ro` của danh sách hiện "chưa ghi, cũ hơn file đã ghi".
5. Kiểm từ chối chạy lại: `M apply 2026-11-23-v7-so-gon.sql --db webdebit_v7 --by claude --dry-run` trả 2, "đã áp (có trước bảng)".
6. Release tay commit merge (`Deploy hao` dừng ở cổng SQL là chủ ý).

Rollback đợt đầu: `M rollback 2026-12-08-v7-bang-ghi-migration.sql --db webdebit_v7 --backup-dir …` bỏ bảng cùng mọi dòng, rồi
lùi code về release trước (bảng băm cũ không có bảng). Chỉ lùi code thì DB thừa bảng, checker của release cũ báo lệch ràng buộc.

## Pool đọc psycopg của API (DOC-POOL-01) — gói apt và drop-in

[Quyết định](decisions/doc-pool-01.md) (ĐỀ XUẤT), [spec](../specs/doc-pool-01.md). Code đi theo release thường; pool tắt cho tới
khi unit API có biến dưới đây. Không đổi DB, không cần cửa sổ dừng ghi. Cần lượt ghi `hao` (gói, unit).

1. **Gói:** `sudo apt-get install python3-psycopg` (Ubuntu, 3.3.2, cùng bản ghim ở `requirements-dev.txt`). needrestart có thể
   khởi động lại API: được. Nếu nó hỏi hay định khởi động lại PostgreSQL thì dừng, không chọn gì. Sau khi cài:
   `systemctl is-active v7-ledger-api` ra `active`, `/healthz` 200 (gọi từ chính `hao`), `python3 -c 'import psycopg'` dưới
   `v7app` chạy được.
2. **Drop-in** `/etc/systemd/system/v7-ledger-api.service.d/doc-pool.conf` (root, 644), file riêng để việc sửa unit chính không
   đụng tới:

   ```ini
   [Service]
   Environment=WEBDEBIT_DB_POOL_SIZE=4
   ```

   `systemctl daemon-reload`, `systemctl restart v7-ledger-api`. Trần kết nối của tiến trình (`WEBDEBIT_DB_CONNECTIONS`, mặc định
   12) giữ nguyên: pool 4, `psql` còn 8.
3. **Kiểm:** `/healthz` 200; mở một sổ trên web rồi
   `sudo -u postgres psql -XAt -c "select count(*) from pg_stat_activity where application_name = 'v7-ledger-api-pool'"` ra 1–4;
   `journalctl -u v7-ledger-api` không có `pool đọc tắt`, `pool lỗi`, `không nối được`. Đo lại mở sổ nguội và đọc lại sổ sau khi
   ghi như lúc trước; theo dõi RAM (`free -m`, mỗi kết nối giữ sẵn 9–65 MB).

**Bản staging cùng cụm PostgreSQL:** đặt `WEBDEBIT_DB_CONNECTIONS=1`, không đặt `WEBDEBIT_DB_POOL_SIZE`. Cả cụm có 27 chỗ cho role
thường (`max_connections` 30 từ 9/12/2026, trừ 3 chỗ superuser); prod API 12 (trần mỗi tiến trình giữ nguyên), timer khoảng 3,
loader 1, staging tối đa 3.

Rollback: xóa `doc-pool.conf` (hoặc đặt `WEBDEBIT_DB_POOL_SIZE=0`), `daemon-reload`, restart API: mọi lượt đọc về `psql`. Gói apt
để lại cũng không sao (không gì nạp khi pool tắt).
