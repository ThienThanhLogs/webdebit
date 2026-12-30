# Sổ tay bảo trì web công nợ

Cho người nhận dự án từ 29/11/2026, làm tiếp bằng tay hay bằng Claude Code. Viết 28/11/2026, đối chiếu mã `main` tại
`d33abc1`. Trang này chỉ đường và ghi bẫy. Trạng thái máy thật ở [van-hanh.md](van-hanh.md), cách cài từng phần ở
[runbook](v7-deploy-runbook.md). Báo cáo cũ không là trạng thái hôm nay, kiểm lại trên máy.

Người mới đọc theo thứ tự: [README](../README.md), [AGENTS.md](../AGENTS.md), [nghiệp vụ](business-rules.md),
[van-hanh.md](van-hanh.md), rồi trang này.

## 1. Kiến trúc trong một trang

### Đường đi của một lệnh

```text
Trình duyệt trên máy trong tailnet
  → Tailscale Serve trên hao, HTTPS cổng 8443 (gắn danh tính người gọi)
  → 127.0.0.1:8780: web/v7_ledger_api.py (http.server, ThreadingHTTPServer)
  → web/v7_psql.py: mỗi lệnh một tiến trình psql, payload JSON qua stdin
    (đọc nhẹ trong POOL_READS: kết nối giữ sẵn của web/v7_db_pool.py khi bật)
  → PostgreSQL 18: hàm PL/pgSQL sokhach.<lệnh>(…) kiểm, ghi, trả JSON
```

- **HTTP:** điểm vào [`v7_ledger_api.py`](../cong-no-web-handoff/web/v7_ledger_api.py) chỉ dựng máy chủ; các file `v7_api_*`
  kiểm Host, Origin, Content-Type, kích thước; giải danh tính một lần; tra route; phục vụ trang tĩnh và SSE. Không framework: thư viện chuẩn Python, gói duy nhất trong
  `requirements.txt` là `tzdata`. Bảng tra (`PAGES`, `ROUTES`, `ERRORS`, SQL sinh từ `ARGUMENTS`) ở `v7_api_tables.py`; kiểm thân
  lệnh POST và tham số GET (`GET_ROUTES`) ở `v7_api_validate.py`. Đủ các file: [bố cục API V7](development.md#bố-cục-api-v7-web-từ-31102026).
- **Cầu sang DB:** [`v7_psql.py`](../cong-no-web-handoff/web/v7_psql.py) là chỗ duy nhất dựng lệnh `psql` (luật `ARCH-01`,
  `npm run check` kiểm). Người làm vào DB bằng `SET LOCAL sokhach.actor`, hàm đọc lại qua `sokhach._actor()`. Tối đa 12 lệnh
  DB cùng lúc (từ 9/12/2026 `hao` đặt `max_connections` = 30, trước đó 20; trần 12 giữ nguyên). Đọc nhẹ (số sổ, dấu bộ nhớ đọc, phần chiếu) đi pool psycopg chỉ đọc khi unit
  đặt `WEBDEBIT_DB_POOL_SIZE`, chia chung trần 12; pool hỏng thì lượt đó chạy psql ([`DOC-POOL-01`](decisions/doc-pool-01.md)).
- **Luật tiền:** hàm `SECURITY DEFINER` của `sokhach_owner`. Role của API (`v7_app`, thuộc `sokhach_app`) chỉ được gọi hàm,
  không chạm thẳng bảng. Nguồn:
  - [`specs/v7-backend/schema-draft.sql`](../specs/v7-backend/schema-draft.sql): bảng, ràng buộc, role;
  - [`tools/v7_backend_functions.sql`](../cong-no-web-handoff/tools/v7_backend_functions.sql): hàm và view cho bản cài mới,
    harness và CI nạp file này;
  - [`tools/migrations/`](../cong-no-web-handoff/tools/migrations/): đường nâng DB đang chạy trên `hao`, áp tay;
  - bản để đọc: [`schema/v7_schema_current.pgsql`](../cong-no-web-handoff/schema/v7_schema_current.pgsql), sinh tự động,
    mỗi hàm một lần; đọc ở đây, đừng dò migration cuối;
  - [`tools/v7_catalog_manifest.json`](../cong-no-web-handoff/tools/v7_catalog_manifest.json): md5 từng hàm, view, trigger,
    index; checker sau triển khai và lưới an toàn của máy canh so DB thật với file này.

  Schema `doixe` (Đội xe) chỉ có ở migration `*-v7-doi-xe*.sql`, file đọc không chụp. Quy tắc nghiệp vụ:
  [business-rules.md](business-rules.md), [quyết định](decisions.md).
- **Giao diện:** [`preview/`](../cong-no-web-handoff/preview/) là HTML và JS thuần, không framework, không bước build; file
  nạp nhau bằng thẻ `<script>` và biến toàn cục (khai trong `eslint.config.js`). API chỉ phục vụ trang có trong `PAGES` và
  đúng các file `.js`/`.css` trang đó nạp, file khác trả 404. Số học tiền chỉ ở `*-model.js` (luật `ARCH-03`); `*-ui.js`
  chỉ định dạng số API trả. `preview/mockups/` là bản xem tĩnh, không được phục vụ.
- **Danh tính và quyền:**
  - [`v7_identity.py`](../cong-no-web-handoff/web/v7_identity.py) hỏi `tailscaled` (`whois`) ai đang gọi. Header danh tính
    chỉ được tin khi socket loopback thuộc uid 0 (tailscaled). Module chỉ xác thực, không cấp quyền.
  - [`ACCESS-01`](decisions/access-01.md): chỉ login trong danh sách được vào. Danh sách là drop-in trên `hao`
    (`WEBDEBIT_ALLOWED_LOGINS`), không nằm trong Git; chế độ Serve thiếu danh sách thì API không khởi động.
  - [`QUYEN-01`](decisions/quyen-01.md), [`v7_role.py`](../cong-no-web-handoff/web/v7_role.py): quản lý thấy mọi trang,
    người dùng chỉ các trang trong `USER_PAGES`. API chỉ cho quản lý nằm dưới `ADMIN_API_PREFIXES`;
    API khác mở cho mọi login được vào. Vai trò chỉ chia màn, không đổi quyền ghi tiền.
  - [`QUYEN-02`](decisions/quyen-02.md), [`v7_access.py`](../cong-no-web-handoff/web/v7_access.py): trang Người dùng sửa
    danh sách trong file `WEBDEBIT_ACCESS_FILE`, gộp với danh sách cố định. File hỏng thì chỉ dùng phần cố định và không
    cho ghi.
  - Máy dev: `--insecure-dev-actor <tên>` thay danh tính; cờ này không đi cùng chế độ Serve.
- **Máy nền và timer:** bảng nhịp, có ghi tiền không, ai biết khi dừng, cách dừng ở [van-hanh.md](van-hanh.md#máy-và-việc);
  đường nào ghi tiền ở [architecture.md](architecture.md#các-đường-ghi-tiền). Mã các máy nằm trong `cong-no-web-handoff/tools/`, trừ máy 15 phút chạy
  trong API (`web/v7_inbox.py`).

## 2. Việc hay gặp

Mọi việc: worktree mới từ `origin/main`, PR nhỏ, `npm run check` xanh, rồi vào merge queue
([quy trình](development.md#quy-trình-pr-và-triển-khai)). Merge vào `main` là `Deploy hao` tự đưa lên `hao`, trừ thay
đổi SQL.

### Sửa một hàm SQL

Mẫu đủ các bước: ThienThanhLogs/webdebit#695 (KHACH-THANG-02) và nhật ký [đợt 28/11](deploys/2026-11-28-so-thang.md).

1. Một lúc chỉ một phiên sửa SQL ([lý do](development.md#nhiều-phiên-claude-code-cùng-lúc)). Đọc bản đang hiệu lực của
   hàm trong `v7_schema_current.pgsql`.
2. Sửa hàm trong `tools/v7_backend_functions.sql`.
3. Viết migration mới `tools/migrations/<YYYY-MM-DD>-v7-<việc>.sql` mang đúng bản đó: `BEGIN; SET LOCAL ROLE sokhach_owner;
   … COMMIT;`, chạy lại được, đầu file ghi đổi gì và không đổi gì (tiền, dữ liệu, `schema_level`).
4. Nối tên migration vào cuối chuỗi trong `check_migration` của `tools/test_pg_v7_backend.py`. Hàm có bản chuẩn trong
   `tests/test_v7_fee_sql_sync.py` thì trỏ test sang migration mới: test so từng byte định nghĩa giữa migration mới nhất
   và `v7_backend_functions.sql`, chạy trong `npm run check`.
5. Viết ca trong `tools/test_pg_v7_backend_<nhóm>.py`, thêm vào `CASES` và `CHECKS`. Chạy harness theo
   [bảng phạm vi](development.md#khi-nào-chạy-harness-postgresql-ở-máy) (cần Docker), tối thiểu
   `test_pg_v7_backend.py --migration-test`.
6. Sinh lại file đọc và bảng băm: `python cong-no-web-handoff/tools/v7_schema_snapshot.py` (cần Docker). Commit cả
   `v7_schema_current.pgsql` và `v7_catalog_manifest.json`; CI chạy lại với `--check`.
7. Thêm một mục cuối [runbook](v7-deploy-runbook.md): thứ tự migration và release, cách kiểm, rollback. Cập nhật quyết định
   và spec liên quan.
8. Merge. `Deploy hao` đỏ ở bước kiểm diff vì diff có migration hoặc `.sql` (cũng vậy với `specs/v7-backend/` và loader
   `tools/v7_load*`). Đây là chủ ý. Mọi lượt sau cũng dừng tới khi triển khai tay xong.
9. Triển khai tay theo runbook ([`DEPLOY-CLAUDE-01`](decisions/deploy-claude-01.md)):
   - lấy file SQL bằng `git show <sha>:<đường dẫn>` và so SHA-256, vì gói release không mang `.sql`;
   - thử trên bản sao: dump DB V7, phục hồi vào DB thử, áp hai lượt, dấu vân tay dữ liệu không đổi;
   - DB thật: dừng timer đối soát và API, dump, áp với `psql -X -v ON_ERROR_STOP=1`, chạy `tools/v7_post_deploy_check.sql`
     với manifest của commit merge, so tổng từng khách trước và sau;
   - release tay ngay sau đó ([lệnh và bẫy](#triển-khai-tay-lên-hao)), rồi kiểm qua tailnet.
10. Nhật ký là một file mới trong [`deploys/`](deploys/README.md), kèm trạng thái mới trong file quyết định, ở một PR tài
    liệu riêng.

### Thêm hay sửa một trang

1. Luồng mới hay đổi luồng đáng kể: spec có luồng người dùng và đối chiếu dữ liệu trước khi code
   ([quy trình frontend](development.md#quy-trình-frontend)), làm theo skill
   [`thiet-ke-ux`](../.claude/skills/thiet-ke-ux/SKILL.md). Đổi chữ, khoảng cách, lỗi hiển thị thì không cần spec.
2. Trang mới: `preview/<tên>.html` cùng `.js`, `.css`; thêm route vào `PAGES` (`web/v7_api_tables.py`). Trang cho người
   dùng thì thêm vào `USER_PAGES` (`web/v7_role.py`), không thì chỉ quản lý mở được. Menu trái chung là `app-nav.js`: trang
   đặt `<aside class="app-nav" data-active="…">` rồi nạp file đó.
3. File JS hay CSS mới cho trang có sẵn: chỉ thêm thẻ `<script>`/`<link>` vào HTML, API tự phục vụ.
4. Tiền tính trong `*-model.js`, có test. Chuỗi, ngày, tháng dùng `cong-no-format.js`; gọi API dùng `cong-no-net.js`. Sổ
   khách chia theo vùng màn hình, mỗi vùng một file: [bảng file](development.md#bố-cục-mã-sổ-khách-v7-từ-29102026).
5. Cần API mới: lệnh ghi thêm dòng vào `ROUTES` và `ARGUMENTS` (SQL tự sinh), luật kiểm vào `validate`; đường đọc thêm vào
   `GET_ROUTES`. Route ngoài DB hay tự kiểm thân thì thêm một dòng vào bảng của `web/v7_api_routes.py`, không thêm nhánh vào
   `handle`: `POST_HANDLERS` (lệnh ghi), `QUIET_POSTS` (POST không ghi sổ, không đánh thức luồng tính sẵn), `GET_HANDLERS`
   (GET tự trả thân). API chỉ cho quản lý thì đặt dưới `ADMIN_API_PREFIXES`. Hàm SQL mới làm theo mục trên.
6. Test đặt tên `test-<tên>.js` (Node) hoặc `test-<tên>-browser.js` (Playwright, lấy `test` từ `shared-browser.js`) trong
   `preview/` là tự được chạy. CSS phải qua `lint:css` và `lint:tok` (cỡ chữ, màu, bo góc theo token).
7. Merge là lên `hao`. Người dùng tự đi hết luồng trên `hao` mới là nghiệm thu; test xanh không thay bước đó.

### Sửa máy nền

1. Hầu hết máy chạy mã từ release (`/srv/v7/auto-releases/current`): sửa trong `cong-no-web-handoff/tools/` (máy 15 phút:
   `web/v7_inbox.py` và các hàng chờ `web/v7_*_queue.py`), merge là `Deploy hao` đưa lên. Ngoại lệ:
   - sao lưu chạy bản ghim `/opt/webdebit-backup`: đổi `tools/v7_backup.py` thì ghim lại theo
     [B1 của runbook](v7-deploy-runbook.md#b1-bản-ghim-và-thư-mục);
   - agent Zalo chạy trên PC `anhhao`, triển khai riêng bằng `tools/zalo_agent_release.ps1`
     ([spec](../specs/zalo-agent.md#triển-khai-agent-từ-bản-ghim-23112026)).
2. Module mới mà máy nạp phải có trong [`scripts/deploy/release-paths.txt`](../scripts/deploy/release-paths.txt);
   `tools/v7_*.py` đã có sẵn. Đổi loader `tools/v7_load*` thì `Deploy hao` dừng như SQL, phải release tay.
3. Unit, timer, drop-in không nằm trong gói release; bản mẫu từng unit ghi trong runbook. Sửa tay trên `hao`
   (`systemctl daemon-reload`, rồi `restart` hoặc `enable --now`), sửa luôn đoạn unit trong runbook, ghi nhật ký trong
   `deploys/`. Unit mới chạy mã release thì ghi `ExecStart` vào runbook như các unit khác: `tests/test_release_paths.py`
   đọc runbook để kiểm module của unit có trong gói.
4. Máy 15 phút ghi tiền (máy đối soát theo Sheet gỡ 10/12/2026): chạy harness liên quan, đối chiếu luật tiền trong
   `AGENTS.md`. Cần dừng trong lúc sửa: [dừng mọi máy ghi tiền](van-hanh.md#dừng-mọi-máy-ghi-tiền).
5. Máy mới hay cách hỏng mới: thêm phép kiểm vào máy canh `tools/v7_watchdog.py` để có email
   ([`CANH-BAO-01`](decisions/canh-bao-01.md)).

### Đọc log trên `hao`

- Vào máy bằng `ssh hao` qua tailnet; cần tài khoản quản trị ([mục 5](#5-thứ-còn-nằm-ngoài-repo)).
- Từng máy xem ở đâu: [van-hanh.md](van-hanh.md#nhìn-ở-đâu). Lệnh chung:
  - `systemctl list-timers 'v7-*' 'webdebit-*'`: lượt trước, lượt sau của mọi timer;
  - `systemctl status <unit>`, `journalctl -u <unit> --since -2h -o cat`;
  - `journalctl -u v7-ledger-api | grep ACCESS-01`: login bị từ chối (thêm bằng trang Người dùng);
  - `curl -s http://127.0.0.1:8780/healthz`: tiến trình sống, đường psql tới DB, tuổi bản chụp Sheet;
  - `cat /srv/v7/auto-releases/current/.release-sha`: release đang chạy.
- Tab **Máy chạy** trên web hiện trạng thái từng job. Email cảnh báo đến từ healthchecks.io theo nhóm
  ([ai biết khi có chuyện](van-hanh.md#ai-biết-khi-có-chuyện)).
- Gọi API từ chính `hao` (ngoài `/healthz`) nhận 403 `NOT_TAILNET`: xem bẫy ở mục 3.

## 3. Bẫy đã gặp

Chép từ ghi chép của Claude trên PC chủ dự án, kiểm lại với mã ngày 28/11/2026. Bẫy đã có chỗ khác thì chỉ trỏ tới:

- worktree thiếu `.venv`, test đỏ ở ranh giới tháng giờ VN, `ERR_NO_BUFFER_SPACE`, Playwright mất mạng: skill
  [`go-loi-co-he-thong`](../.claude/skills/go-loi-co-he-thong/SKILL.md);
- Docker Desktop (`sailor-ingest.sock`, Resource Saver, RAM của WSL), UTF-8 giữa PowerShell và Git Bash:
  [agent-environment.md](agent-environment.md);
- lỗi khi cài `Deploy hao`, cờ `-B` khi chạy Python tay với mã release: [hao-auto-deploy.md](hao-auto-deploy.md).

### Máy dev Windows

Ba bẫy dưới đây trước là ghi chú phải nhớ; từ 6/12/2026 `npm run check` tự chặn hoặc tự tránh
([Lint và lệnh check](development.md#lint-và-lệnh-check)):

- **Chạy từ PowerShell.** PATH của PowerShell có `C:\Windows\System32` trước, nên `bash` là trình khởi chạy WSL, không nhận
  biến môi trường và đường dẫn Windows; test gọi `bash` đỏ giả (`test_v7_api_healthz`, `test_zalo_agent`: `tar: : Cannot open`).
  `check.js` nay tự đặt thư mục `bash` của Git lên đầu PATH cho mọi bước, nên chạy từ PowerShell hay Git Bash đều được.
  Chạy riêng một file test Python ngoài `npm run check` thì vẫn phải từ Git Bash.
- **Ruff khác bản CI ghim.** `check.js` tìm ruff trong `.venv` của thư mục đang chạy, không có thì dùng `ruff` trên PATH;
  worktree không có `.venv`, và Dependabot nâng bản ghim hằng tuần nên `.venv` cũ cũng lệch. Bản lệch báo lỗi ở file không
  ai sửa (đã gặp `I001`). Bước `lint:py` nay so `ruff --version` với `requirements-dev.txt`, lệch thì đỏ ngay kèm lệnh chạy
  đúng bản: `uv run --no-project --python 3.14 --with-requirements requirements.txt --with-requirements requirements-dev.txt node scripts/check.js`.
- **File mới chưa `git add`.** Luật nghiệp vụ, quét secrets và test đường release chỉ quét file git đã biết, nên file mới
  từng lọt qua lệnh check ở máy rồi đỏ trên CI. Bước đầu `lint:git` nay đỏ khi còn file mới chưa `git add` (file không thuộc
  repo thì đưa vào `.gitignore`).
- **`node` là shim Volta** (máy cài Volta): `node -e` nhiều dòng có thể bị nuốt, mà harness gọi `node -e` để so với mô hình
  JS. Đặt `PATH="/c/Program Files/nodejs:$PATH"` trước khi chạy harness PostgreSQL.

### Triển khai tay lên `hao`

- **Release tay** dùng đúng gói của `Deploy hao`:

  ```bash
  git archive <sha> $(grep -v -e '^#' -e '^$' scripts/deploy/release-paths.txt) \
    | ssh hao "sudo -n runuser -u webdebit-deploy -- /usr/local/sbin/webdebit-release.sh deploy <sha>"
  ```

  Script đổi symlink, restart, kiểm `/healthz`, lỗi thì quay lại bản trước, và ghi `.release-sha`, nên lượt `Deploy hao`
  sau có mốc diff đúng.
- **Release ngay sau migration.** Thứ tự ghi ở mục runbook của từng đợt, thường là migration trước. Lưới an toàn của máy
  canh so md5 hàm trong DB với `v7_catalog_manifest.json` của release đang chạy; để lâu giữa hai bước thì nhóm lưới an toàn
  báo đỏ.
- **Chờ máy đối soát chạy xong** sau khi dừng timer: service `oneshot` đang chạy ở trạng thái `activating`, `systemctl
  is-active` trả khác 0 nên vòng chờ theo lệnh đó không chờ. Xem `systemctl show <service> -p ActiveState --value`.
- **Checker báo `manifest is not JSON`.** `v7_post_deploy_check.sql` đọc manifest bằng `cat` dưới user chạy `psql`
  (`postgres`). Manifest của commit merge lấy vào thư mục bằng chứng (quyền 700) thì `postgres` không đọc được. Chép bằng
  `install -m 644 <file> /tmp/<tên>-manifest.json` rồi trỏ `-v manifest=` vào đó.
- **Gọi API từ chính `hao` nhận 403 `NOT_TAILNET`**, kể cả dưới user deploy; chỉ `/healthz` nhận curl loopback. Kiểm trang
  và API thật bằng trình duyệt trên máy trong tailnet, cổng 8443; các cổng khác của `hao` là app khác. Chỉ đếm, không chép
  tên khách hay số tiền ra ngoài.
- **PC không có Docker** thì không sinh được `v7_schema_current.pgsql` và manifest. Cách đã dùng: dựng DB thử từ dump trên
  `hao` (cùng bản PostgreSQL với harness), áp migration, lấy `pg_get_functiondef` và dòng của hàm trong
  `sokhach._catalog_manifest()` chèn vào hai file; đối chứng bằng một hàm cũ trùng manifest. Job `postgres-v7-backend`
  (`v7_schema_snapshot.py --check`) là cổng cuối.

### Diễn tập trên bản sao với giờ giả

Dùng khi cần xem máy làm gì vào một ngày khác (ví dụ ngày 1 sang tháng) mà không chạm `hao` hay Sheet thật. Kết quả lần
18/11/2026 ở dòng E5 của [checklist chuyển hẳn](chuyen-han-checklist.md).

- **DB:** chép bản backup giờ mới nhất bằng `ssh hao "sudo tar -C /srv/v7-backup-hourly -cf - <bản>" > <tệp>.tar` (chỉ
  tar ra stdout, không ghép lệnh khác vào stdout), để ngoài repo vì là dữ liệu thật. Phục hồi bằng
  `v7_backup.restore(<thư mục>, <db>, pg=v7_backup.Pg(prefix=['docker', 'exec', '-i', '-u', 'postgres', <container>]))`
  vào container PostgreSQL 18 chạy `--network none`.
- **Nhãn container:** `codex.test=webdebit-v7-backend` và `codex.run=<bất kỳ>`; thiếu thì `v7_psql.Psql` từ chối
  (`not isolated V7 test container`). Cần sẵn role `sokhach_owner`, `sokhach_app`, `sokhach_reader` (NOLOGIN) và
  `v7_app LOGIN IN ROLE sokhach_app`.
- **Giờ giả trong SQL:** hàm `sokhach` ghim `search_path` với `pg_catalog` đứng đầu, nên hàm cùng tên ở schema khác không
  che được `clock_timestamp()` hay `now()`. Cách chạy được: viết lại thân các hàm gọi chúng, cùng cột mặc định `now()`,
  sang hàm giờ giả trong một schema riêng; độ lệch giữ ở một bảng.
- **Giờ giả trong Python:** `sitecustomize.py` trong `PYTHONPATH` thay `datetime.datetime`, `datetime.date` (metaclass giữ
  `isinstance`) và `time.time`. Mã V7 lấy giờ qua `datetime.now(...)`.
- **Chạy:** API thật `web/v7_ledger_api.py --container <c> --insecure-dev-actor <tên> --real-copy`, mọi `WEBDEBIT_*_PATH`
  trỏ thư mục diễn tập (vòng tự ghi nằm trong API). Máy đối soát chạy qua wrapper thay `PsqlDirect` bằng
  `Psql(container…)`.
- **Bản chụp Sheet:** bản chụp chuyến phải có `sha256` đúng 64 hex và `row_count` khớp số dòng, sai thì hộp việc đánh lỗi
  mọi sổ mà không báo. `runner.created_at` và mtime phải theo giờ giả, không thì kiểm booking báo `SEA_STALE`. Sửa xlsx
  bằng cách chèn XML vào đúng tab (bộ đọc đọc thẳng XML, cả cache công thức); lưu bằng openpyxl làm mất cache.
- **Dọn:** xóa container, cả volume ẩn danh của image postgres, và bản `.tar` đã chép, vì đều chứa dữ liệu thật.

## 4. Hai cách tiếp tục

Hai đường dùng chung repo, CI và cách triển khai; người nhận chọn, có thể đổi giữa chừng.

### Bằng Claude Code

Cần:

- tài khoản Claude (gói trả phí hoặc key API) và Claude Code (CLI, app desktop hoặc IDE);
- các công cụ của đường dev bên dưới cài trên máy (Node 24, Python 3.12+, Docker, `gh` đã đăng nhập, Git Bash trên
  Windows): Claude chạy chúng qua shell;
- quyền GitHub để push và merge; muốn Claude tự triển khai SQL thì thêm Tailscale và tài khoản trên `hao`.

Repo đã có:

- [`CLAUDE.md`](../CLAUDE.md) nạp [`AGENTS.md`](../AGENTS.md) (nghiệp vụ, an toàn, kiểm tra) và thêm phần Harness: đọc
  [`MAP.md`](../MAP.md) trước việc lớn, mục tiêu ở [`SPEC.md`](../SPEC.md), kế hoạch ở [`PLAN.md`](../PLAN.md), bối cảnh ở
  [`contexte/`](../contexte/du-an.md) theo việc.
- Agent trong `.claude/agents/`: `planner` (chỉ đọc, chia phạm vi file), `implementer` (sửa đúng phạm vi), `reviewer`
  (review diff, không sửa).
- Skill trong `.claude/skills/`: `kiem-tra-truoc-pr` (trước commit, PR), `thiet-ke-ux` (mọi việc giao diện),
  `go-loi-co-he-thong` (gặp lỗi, test đỏ), `kiem-chung-truoc-khi-bao-xong` (trước khi báo xong hay đã triển khai),
  `kiem-chung-web` (lái một màn bằng bản thử để lấy bằng chứng, kèm bản đồ tính năng từng màn).
- Quyền trong [`.claude/settings.json`](../.claude/settings.json):
  - chạy không hỏi: `npm run check`, `lint`, `test*`, `check-secrets`; `git` status, diff, log, add, commit, push, worktree,
    `branch -d`; `gh pr create/merge/view/checks`, `gh run`;
  - hỏi trước: `rm`, `del`, `Remove-Item`, `git init`, `gh repo create`;
  - cấm: force push, `git reset --hard`, `git clean`, `git branch -D`, `rm -rf`, đọc `.env*`;
  - lệnh khác (ssh, psql, docker) hỏi theo chế độ quyền của người dùng. `.claude/settings.local.json` là quyền riêng từng
    máy, không vào Git.

Cần biết:

- Bộ nhớ Claude của chủ cũ nằm trên PC của họ, không đi theo repo. Phần kỹ thuật có ích đã chép vào mục 3; Claude ở máy mới
  bắt đầu không có bộ nhớ đó.
- `CLAUDE.md` hiện cho Claude tự push, mở PR, merge (merge là lên `hao`), tự triển khai SQL
  ([`DEPLOY-CLAUDE-01`](decisions/deploy-claude-01.md)), tự nạp dữ liệu, ghi Sheet, đổi quyền ngoài runbook
  ([`TU-LAM-01`](decisions/tu-lam-01.md)) mà không hỏi trước; vẫn hỏi trước khi đổi quy tắc tiền, force push hay xóa dữ
  liệu không phải của việc; chủ sổ chỉ xem trước việc mới, sửa nhỏ thì
  lên web rồi báo, mã tiền phải được một phiên riêng review và GitHub chặn khi thiếu
  ([`DUYET-THEO-LOAI-01`](decisions/duyet-theo-loai-01.md)). Đó là ủy quyền của chủ cũ. Người nhận đọc rồi giữ, thu hẹp hay bỏ bằng cách sửa `CLAUDE.md` và
  quyết định tương ứng.

### Bằng dev

Cần vững:

- **PostgreSQL 18, PL/pgSQL:** luật tiền nằm trong hàm `SECURITY DEFINER` (thu trừ nợ cũ trước, khóa tháng, Lịch sử sự kiện,
  phiên bản sổ chống ghi đè); role `sokhach_owner`, `sokhach_app`, `sokhach_reader`; migration chạy lại được; `psql`
  (`ON_ERROR_STOP`, biến `-v`), `pg_dump` và phục hồi.
- **Python thư viện chuẩn** (3.12+, `hao` chạy 3.14): `http.server`, `subprocess`, `unittest`. Module phẳng nạp qua
  `sys.path`, không framework, không ORM.
- **systemd:** unit, timer, drop-in (`<unit>.service.d/*.conf`), `journalctl`. Cấu hình máy là drop-in trên `hao`, không
  nằm trong Git.
- **Tailscale:** Serve (HTTPS cổng 8443 về loopback), danh tính qua `whois`, ACL và tag (`tag:ci` của `Deploy hao`), OAuth
  client cho GitHub Actions.

Thêm: JS thuần và Playwright (giao diện), Docker (harness PostgreSQL dùng một lần), GitHub Actions (merge queue, Environment
`hao`), Google Sheets API (máy bản chụp), `age` (mã hóa bản sao lưu). Quy trình chung: [development.md](development.md).

## 5. Thứ còn nằm ngoài repo

Xin chủ dự án trước khi bắt đầu. Repo không ghi link, ID hay thông tin đăng nhập của các mục dưới.

- **Canvas thiết kế:** Artifact kiểu Design tên «Sổ khách» trên claude.ai của chủ dự án. Spec nhắc "canvas thiết kế" là nó
  (ví dụ [Chi phí xe](../specs/chi-phi-xe-01.md), [Đội xe thu](../specs/doi-xe-thu-01.md)); mỗi màn là một trang
  `project/<Tên>.dc.html`. Repo chỉ có bản xem tĩnh trong `preview/mockups/`. Xin quyền xem hoặc bản xuất các trang.
- **Tài khoản:**
  - tổ chức GitHub chứa repo: quyền admin để sửa secret và variable của Environment `hao` (tên ở
    [hao-auto-deploy.md](hao-auto-deploy.md)), merge queue, luật nhánh `main`;
  - Tailscale: quản trị tailnet (thêm máy, ACL, tag `tag:ci`, OAuth client của `Deploy hao`);
  - healthchecks.io: các check của máy canh và email nhận cảnh báo;
  - Cloudflare: DNS của tên miền cổng 8445 và token gia hạn chứng chỉ;
  - Google Cloud: tài khoản dịch vụ chỉ đọc mà máy bản chụp dùng đọc Sheet;
  - key Anthropic: trang Nhật ký, Theo dõi việc (`web/v7_nhat_ky.py`) và bot Zalo, khi bật.
- **Thứ khác:**
  - tài khoản quản trị trên `hao` (SSH qua tailnet, sudo);
  - khóa `age` giải mã bản sao lưu và các PC đang kéo bản sao ([rebuild-hao.md](rebuild-hao.md));
  - quyền trên các Google Sheet nguồn và Apps Script log sửa Sheet;
  - danh sách tên khách cho bước `lint:sec`: file `webdebit-ten-khach.txt` trong thư mục git chung ở máy, secret
    `WEBDEBIT_TEN_KHACH` trên CI;
  - PC `anhhao` chạy agent Zalo.
