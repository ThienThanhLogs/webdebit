# Đường đọc nhẹ của API qua pool psycopg (DOC-POOL-01)

Trạng thái: ĐỀ XUẤT (Claude, 9/12/2026). Quyết định: [`DOC-POOL-01`](../docs/decisions/doc-pool-01.md).

## Đầu ra

API V7 trên `hao` đọc số sổ, dấu bộ nhớ đọc và các phần chiếu nhẹ qua tối đa 4 kết nối PostgreSQL giữ sẵn (psycopg 3), thay vì
mỗi lần mở một tiến trình `psql` và một kết nối mới. Mở sổ lần đầu sau khi dữ liệu đổi và đọc lại sổ sau khi ghi nhanh hơn. Lệnh
ghi, xuất sổ, hàm Tổng quan nặng, timer và công cụ vẫn chạy `psql` như cũ. Người dùng không thấy gì khác ngoài tốc độ.

Lý do và số đo: báo cáo đo ngày 8/12/2026 (ngoài repo, phiên điều phối giữ). Mỗi lần gọi `psql` tốn khoảng 12 ms mở tiến trình
và kết nối, và backend mới phải nạp catalog, biên dịch plpgsql lại: `get_fee_types` 25 ms qua `psql` mỗi lần, 2 ms khi giữ kết
nối. Mở sổ nguội bớt 40–51%, đọc lại sổ sau khi ghi bớt 36–62%; sổ lớn nhất và Tổng quan gần như không đổi. Chuyển cả đường ghi
lợi 7–13% và phải làm lại nghĩa `RESULT_UNKNOWN`: không làm.

## Nguồn quyết định

- [`DOC-POOL-01`](../docs/decisions/doc-pool-01.md) (ĐỀ XUẤT): phạm vi, danh sách hàm, ngân sách kết nối.
- Luật `ARCH-01` ([Lint và lệnh check](../docs/development.md#lint-và-lệnh-check)): chỉ tầng DB gọi `psql`; nay thêm chỉ
  `web/v7_db_pool.py` được nạp psycopg.
- Bộ nhớ đọc và dấu: [`hieu-nang-01.md`](hieu-nang-01.md), [`hieu-nang-03.md`](hieu-nang-03.md). Không đổi.

## Hành vi và bất biến

- **Danh sách tường minh.** `POOL_READS` trong `web/v7_db_pool.py`: `get_ledger`, `get_ledger_stamp`, `get_read_stamp`,
  `list_customers`, `get_fee_types`, `list_sheet_trip_refs`, `list_legacy_trip_refs`. Hàm khác, kể cả mọi hàm trong `ROUTES`
  (POST), đi `psql`. `run_snapshot` (xuất sổ, nhiều hàm trong một giao dịch) luôn đi `psql`.
- **Ghi không qua pool, hai lớp.** (1) `_PsqlRunner.run_text` chỉ chọn pool khi tên hàm nằm trong `POOL_READS`, và tập này không
  giao với `ROUTES`. (2) Mọi kết nối pool mở với `default_transaction_read_only=on`: hàm có ghi lọt vào danh sách thì PostgreSQL
  từ chối (SQLSTATE 25006), không ghi gì.
- **Cùng nghĩa với `psql`.** Cùng chữ SQL (`SQL[function]` + `with_payload`), cùng đầu giao dịch (`begin_sql`: `READ ONLY`, có
  `REPEATABLE READ` khi bộ nhớ đọc cần ảnh nhất quán), cùng `SET LOCAL ROLE`, cùng người làm (`set_config('sokhach.actor', …,
  true)` như `SET LOCAL`), cùng `statement_timeout` 15 giây và `lock_timeout` 12 giây của phiên, cùng hạn mỗi loại lệnh (đọc 25
  giây, như giết tiến trình `psql`). Kết quả trả về là chữ JSON thô (json/jsonb đọc như text, không parse lại).
- **Lỗi.** Lỗi nghiệp vụ (`P0001` có mã đã biết) thành `ApiError` y như đường `psql` (hàm dùng chung `business_error`). Lỗi khác
  thành `DB_UNAVAILABLE` 503 và một dòng log có SQLSTATE. Hết giờ: hủy truy vấn (`cancel_safe`), bỏ kết nối.
- **Hỏng thì lùi về `psql`.** Thiếu psycopg, nối không được (nghỉ 60 giây rồi thử lại, log một lần), pool đầy, kết nối chết giữa
  chừng: lượt đó chạy `psql`, API không lỗi. Kết nối chết bị bỏ cùng các kết nối rảnh khác; lượt sau tự nối lại. Kết nối rảnh
  quá 5 phút hoặc sống quá 30 phút thì thay; máy chủ tự đóng phiên rảnh quá 10 phút (`idle_session_timeout`).
- **Tắt mặc định.** Chỉ tiến trình đặt `WEBDEBIT_DB_POOL_SIZE` (1–4) mới bật. Timer và công cụ dùng cùng `PsqlDirect` nhưng không
  đặt biến này. Giá trị sai dạng hoặc lớn hơn 4 thì tắt và log.
- **Ngân sách kết nối.** `WEBDEBIT_DB_CONNECTIONS` (mặc định 12, như `DB_SLOTS` cũ) là trần của cả tiến trình: pool lấy phần mình,
  `psql` lấy phần còn lại, luôn chừa ít nhất một chỗ cho `psql`. Prod: 12 = 8 `psql` + 4 pool, đỉnh không tăng so với trước. Cả
  cụm (từ 9/12/2026): `max_connections` 30, trừ 3 chỗ dành cho superuser còn 27 cho role thường; prod API 12 + timer khoảng 3 +
  loader 1 + bản staging tối đa 3 (`WEBDEBIT_DB_CONNECTIONS=1` mỗi tiến trình, pool tắt) = 19. Trần 12 mỗi tiến trình giữ nguyên.
- **Không đổi:** schema, hàm SQL, quyền role, luật tiền, file `v7_ledger_api.py`, unit và `ExecStart` (bật bằng drop-in `Environment=`).

## Tiêu chí nghiệm thu

- [x] `tests/test_v7_db_pool.py` (21 ca, kết nối giả): thứ tự lệnh và dùng lại kết nối, NULL và sai hình dạng, pool đầy, nối
  hỏng rồi nghỉ, kết nối chết, `P0001` giữ kết nối còn lỗi khác thay, hết giờ hủy và bỏ kết nối, thay kết nối rảnh/quá tuổi,
  ngân sách và biến sai dạng, thiếu psycopg; tuyến: `POOL_READS` ⊆ `SQL`, không giao `ROUTES` và hàm Tổng quan nặng, **mọi** hàm
  trong `SQL` đi đúng đường (lệnh ghi không bao giờ chạm pool), lùi về `psql`, ánh xạ lỗi, `run_snapshot` không chạm pool.
- [x] `tools/test_pg_v7_backend_doc_pool.py` (PostgreSQL 18 thật, container dùng một lần, chỉ Linux; job CI
  `postgres-v7-doc-pool`): mỗi hàm trong `POOL_READS` × 3 kiểu đầu giao dịch trả đúng từng byte như `psql` (cả sổ không có, dữ
  liệu có `%`, `'`, `$$`); phiên đúng role, chỉ đọc, hạn giờ và người làm; gọi hàm ghi qua pool bị 25006, không có dòng nào
  được ghi; hết giờ phía máy chủ và phía API đều 57014 dưới 3 giây, truy vấn không còn chạy; kết nối bị ngắt thì lượt đó đi `psql`
  đúng kết quả rồi pool nối lại; 6 luồng × 8 lượt với pool 2 không vượt 2 kết nối.
- [x] Luật `ARCH-01` chặn import psycopg ngoài `web/v7_db_pool.py` (`scripts/test-business-rules.js`).
- [x] Trên `hao` sau triển khai (9/12/2026): `/healthz` xanh; mở sổ nguội và đọc lại sổ sau khi ghi đo lại, pool tắt và bật trên
  cùng release; nhật ký [`2026-12-09-pool-doc.md`](../docs/deploys/2026-12-09-pool-doc.md).
- [ ] RAM và journal sau một ngày làm việc.

## Triển khai trên `hao`

Lệnh đầy đủ: [runbook](../docs/v7-deploy-runbook.md#pool-đọc-psycopg-của-api-doc-pool-01--gói-apt-và-drop-in).

1. Cài `python3-psycopg` bằng apt (Ubuntu, cùng bản 3.3.2 với ghim ở `requirements-dev.txt`). Chọn apt thay venv khóa hash:
   API và timer chạy `/usr/bin/python3` không venv; gói apt đi cùng `libpq` của hệ điều hành và được vá bảo mật cùng máy; venv
   phải đổi `ExecStart` và tự cập nhật. `needrestart` có thể khởi động lại API, vô hại vì pool còn tắt.
2. Drop-in `/etc/systemd/system/v7-ledger-api.service.d/doc-pool.conf`: `[Service]` `Environment=WEBDEBIT_DB_POOL_SIZE=4`,
   `daemon-reload`, restart API. File riêng, không đụng phần unit chính do việc staging sửa (phiên điều phối chia 9/12/2026).
3. Kiểm: `/healthz`; `pg_stat_activity` có kết nối `application_name = v7-ledger-api-pool`, tối đa 4; journal không có
  `pool lỗi`/`không nối được`.

## Hoàn tác

Xóa drop-in (hoặc đặt `WEBDEBIT_DB_POOL_SIZE=0`), `daemon-reload`, restart API: mọi lượt đọc về `psql`, `DB_SLOTS` về 12. Không
đụng dữ liệu. Revert PR nếu cần bỏ code.

## Phạm vi agent

- Agent: claude
- Review: opus
- Được sửa:
  - `cong-no-web-handoff/web/v7_db_pool.py` (mới), `cong-no-web-handoff/web/v7_psql.py`
  - `cong-no-web-handoff/tests/test_v7_db_pool.py` (mới)
  - `cong-no-web-handoff/tools/test_pg_v7_backend_doc_pool.py` (mới), `cong-no-web-handoff/tools/pg_v7_harness.py` (thêm thư mục socket)
  - `.github/workflows/test.yml`, `requirements-dev.txt`, `scripts/business-rules.js`, `scripts/test-business-rules.js`
  - tài liệu: spec này, `docs/decisions/doc-pool-01.md`, `docs/decisions.md`, `docs/development.md`, `docs/so-tay-bao-tri.md`, `README.md`
- Lệnh kiểm:
  - `npm run check`
  - `cd cong-no-web-handoff && python -m unittest tests.test_v7_db_pool tests.test_v7_direct tests.test_v7_api_hardening tests.test_v7_psql_snapshot tests.test_v7_ledger_api`
  - `python cong-no-web-handoff/tools/test_pg_v7_backend_doc_pool.py` (Linux, Docker)
- Cấm: sửa `web/v7_ledger_api.py` (phiên khác đang tách); đưa lệnh ghi, `run_snapshot` hay hàm Tổng quan nặng vào pool; đổi
  schema, hàm SQL, quyền.

## Bằng chứng

- Máy Windows: unittest 150 ca OK (6 file trên + `test_release_paths`); ruff, pyright, luật nghiệp vụ OK.
- Harness chạy ở máy qua TCP (Windows không gắn được socket): 5 nhóm ca đạt, PostgreSQL 18.6, container dọn sạch. CI chạy qua socket.

## Câu hỏi mở

- Nâng `max_connections`: đã lên 30 ngày 9/12/2026 khi cụm khởi động lại vì việc sao lưu, không do việc này. Nâng pool quá 4 hay trần 12 là việc riêng, cần đo lại RAM.
