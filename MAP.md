# MAP — bản đồ repo `webdebit`

Cập nhật file này mỗi khi cấu trúc hoặc thành phần Harness thay đổi. Workspace bao quanh (`D:\webdebit`: captures, release theo ngày, design, worktrees) nằm ngoài Git, xem `../README.md`.

| Vị trí | Vai trò |
| --- | --- |
| `AGENTS.md` | Lan can chung cho mọi agent (nghiệp vụ, an toàn, kiểm tra). `CLAUDE.md` nạp file này và thêm phần Harness |
| `SPEC.md`, `PLAN.md` | Mục tiêu/tiêu chí nghiệm thu và kế hoạch hiện tại |
| `contexte/` | Bối cảnh dự án và con trỏ tới quyết định còn hiệu lực theo từng mảng (không chép nội dung quyết định). Đọc theo nhiệm vụ |
| `livrables/` | Chỗ đặt sản phẩm bàn giao đã loại dữ liệu nhạy cảm |
| `.claude/settings.json` | Quyền: cho phép lệnh kiểm, commit/push/mở và merge PR (Claude tự merge từ 28/10/2026), hỏi trước psql/xóa file (ssh không hỏi từ 30/10/2026, lệnh có psql vẫn hỏi), cấm force push, đọc secrets và sửa tay ba file sinh (`so-khach-v7-pack.js`/`.css`, `v7_schema_current.pgsql`) |
| `.claude/agents/` | `planner.md` (chỉ đọc), `implementer.md` (sửa theo phạm vi), `reviewer.md` (review, không sửa) |
| `.claude/skills/kiem-tra-truoc-pr/` | Quy trình kiểm trước khi mở PR |
| `.claude/skills/thiet-ke-ux/` | Quy trình thiết kế, sửa, review giao diện: bài toán → cấu trúc → thị giác → trạng thái → kiểm bản render; `reference/` có danh sách chống giao diện "AI" và nền tảng học thuật UX/UI kèm nguồn |
| `scripts/check-css-tokens.js` | Bước `lint:tok`: màu viết thẳng, cỡ chữ ngoài thang, bo góc tự đặt, viền một bên trong CSS giao diện không vượt mức trần từng file (`scripts/css-tokens-baseline.json`, chỉ được hạ bằng `--update`) |
| `.claude/skills/go-loi-co-he-thong/` | Gỡ lỗi: nguyên nhân gốc → so mẫu → giả thuyết → test đỏ rồi sửa; bẫy môi trường đã biết (phỏng theo obra/superpowers, MIT) |
| `.claude/skills/kiem-chung-truoc-khi-bao-xong/` | Cổng bằng chứng trước mỗi câu báo xong/xanh/đã triển khai (phỏng theo obra/superpowers, MIT) |
| `.claude/skills/kiem-chung-web/` | Lái giao diện thật như người dùng để chứng minh một màn chạy đúng: chọn đường lái, chuẩn bằng chứng, và bản đồ tính năng `man/<trang>.md` mỗi màn một file (có gì, vào bằng đường nào, kịch bản lái, chỗ hay lừa; phỏng theo poteto/verification-skill-example). Lệnh lái `scripts/kiem-chung-web.js` (`--kiem-song`; `<màn> --ra <thư mục ngoài repo>`: dựng bản thử bằng `ban-thu.js`, chạy kịch bản bằng `ui-capture.js`, thoát 1 khi một bước hỏng); `scripts/test-kiem-chung-web.js` chặn file bản đồ sai mẫu |
| `.claude/skills/bang-viec-cho-sep/` | Gõ thẻ màn Theo dõi việc ([`THEO-DOI-01`](docs/decisions/theo-doi-01.md)): thêm việc, gắn PR, chờ chọn, dừng, ảnh Trước/Sau và bản bấm thử; tách khỏi `CLAUDE.md` 4/12/2026 để chỉ nạp khi cần |
| `scripts/check-secrets.js` | Quét secrets và dữ liệu thật trong tài liệu (số tiền nhóm chấm từ 7 chữ số, số container; stdlib Node) trên diff đã stage hoặc toàn bộ file đã theo dõi; `npm run check` chạy bản `--all` |
| `scripts/hermes-office/` | Quản lý Hermes của tab Máy chạy (`MAY-CHAY-01`): cấu hình container khóa, cổng ra danh sách trắng (thêm chế độ công khai và chuyển thẳng cho `HERMES-HAO-01`), script kiểm cách ly, dữ liệu mẫu |
| `scripts/hermes-hao/` | Hermes chat Telegram của người dùng trên `hao` (`HERMES-HAO-01`): compose container khóa, cầu nối tới socket tra sổ chỉ đọc (`tools/v7_hermes_so.py`) |
| `scripts/hermes-web/` | Hermes web (`HERMES-WEB-01`): Hermes thứ hai làm bộ trả lời ô chat hỏi đáp; compose container khóa (chỉ ra `api.anthropic.com`), `config.yaml` và `SOUL.md` chép vào volume mỗi lần khởi động (`boot.py`), kỹ năng webdebit `skills/<tên>/SKILL.md` ghép vào SOUL. Công cụ theo mã phiên chạy trong bộ não (`tools/zalo_bot/hermes_tools.py`), bộ trả lời ở `tools/zalo_bot/hermes.py` |
| `scripts/deploy/` | `hao-release.sh` (lệnh bắt buộc của khóa deploy trên `hao`: nhận gói, đổi symlink, kiểm sống, tự quay lại) và `release-paths.txt` (danh sách file được vào gói release; `cong-no-web-handoff/tests/test_release_paths.py` kiểm đủ module mà unit trên `hao` nạp) |
| `scripts/sheet-capture/` | Apps Script chỉ ghi vết sửa Sheet nguồn vào log riêng (`Code.gs`) và test giả lập (`test.js`); spec `specs/sheet-capture.md` |
| `scripts/thong-tin-cty/` | Apps Script của Sheet cầu Thông tin cty: bỏ chữ gạch ngang, ghi tab `WEB …` cho job đọc (`Code.gs`) và test giả lập (`test.js`); spec `specs/v7-thong-tin-cty.md` |
| `scripts/` (còn lại) | `check.js` (`npm run check`; tự chặn file mới chưa `git add` và ruff lệch bản CI ghim, tự dùng `bash` của Git trên Windows), `run-tests.js` (bộ test JS theo tên file), `flaky-repeat.js` + `flaky-reporter.js` (chạy lặp, đếm test chập chờn), luật nghiệp vụ; `ui-capture.js` (chụp và đo các trạng thái khai ở mục `## Ảnh chụp giao diện` của spec, mở bản thử của `ban-thu.js` dưới địa chỉ https giả; bước 5 của skill `thiet-ke-ux`); `agent-run.ps1` (giao Codex/Gemini) chỉ còn là lịch sử từ 29/10/2026 theo `CLAUDE-ALL-01` |
| `cong-no-web-handoff/tools/zalo_agent_release.ps1` | Triển khai/lùi agent Zalo ở máy `msi`: dựng bản ghim theo SHA của `main` dưới `D:\zalo-agent\releases`, trỏ task `ZaloAgent` sang, chờ tiến trình cũ chết rồi mới khởi động lại, kiểm `agent_version` ở máy và `hao` ([spec](specs/zalo-agent.md#triển-khai-agent-từ-bản-ghim-23112026)) |
| `cong-no-web-handoff/tools/insurance_*.py`, `cong-no-web-handoff/tools/insurance-browser/` | Job giấy bảo hiểm Zalo → phí Bảo hiểm trên `hao` ([`BAO-HIEM-ZALO-01`](docs/decisions/bao-hiem-zalo-01.md) Q4): extension Chromium + native host tải PDF và đọc tin nhóm booking (F2), cron nhập (OCR) và cron ghi phí; `insurance_sync_job.py` là task Windows đẩy giấy từ máy có Zalo. Chép tay vào `~/webdebit-insurance/`, không vào gói release ([spec](specs/v7-bao-hiem-zalo.md#q4-hao-tự-ghi-phí-bảo-hiểm-chốt-8122026)) |
| `cong-no-web-handoff/preview/ban-thu.js` | Dựng bản bấm thử một trang (giao diện thật + dữ liệu giả `preview/ban-thu-du-lieu/<trang>.js`, lớp giả `ban-thu-shim.js`) và chụp ảnh Trước/Sau (`--tu origin/main`) cho thẻ việc ([`THEO-DOI-01`](docs/decisions/theo-doi-01.md) mục 9). Chạy ở PC |
| `cong-no-web-handoff/tools/the_viec.py` | Claude gõ thẻ lên màn Theo dõi việc ([`THEO-DOI-01`](docs/decisions/theo-doi-01.md)) từ PC qua API của `hao`: `xem`, `them`, `pr`, `chuyen`, `sua`, `tep` (ảnh Trước/Sau, bản bấm thử); địa chỉ web lấy từ biến `WEBDEBIT_WEB_URL`, không ghi vào repo. Chạy ở PC, không vào gói release |
| `docs/` | Nghiệp vụ, quyết định (`decisions.md` mục lục + `decisions/<id>.md`), nhật ký triển khai tay (`deploys/`), quy trình (`development.md`; `multi-agent.md` chỉ còn là lịch sử), gói thiết kế debit note v4 (`debit-note-v4/`: SPEC, trang mẫu, dữ liệu mẫu) |
| `docs/van-hanh.md`, `docs/rebuild-hao.md`, `docs/ghi-tam-khi-web-dung.md` | Vận hành `hao`: cái gì chạy ở đâu, ai biết khi nó dừng, cách dừng mọi máy ghi; checklist dựng lại máy từ gói cấu hình + dump; web dừng thì ghi tạm ở đâu và nhập lại thế nào |
| `specs/` | Spec từng thay đổi, theo `specs/_template.md` |
| `cong-no-web-handoff/` | Mã web/tools/tests (Python + JS) đang phát triển |
| `cong-no-web-handoff/schema/v7_schema_current.pgsql` | SINH TỰ ĐỘNG bởi `tools/v7_schema_snapshot.py`: định nghĩa hiện hành của mọi hàm/view/bảng/quyền V7, mỗi thứ một lần. Đọc ở đây thay vì dò migration; không sửa tay, không chạy trên `hao`; CI so với SQL nguồn |
| `.github/workflows/test.yml` | CI chạy `npm run check` |
| `.github/workflows/flaky-nightly.yml` | Hằng đêm (và chạy tay) chạy bộ test browser 10 lượt trên ubuntu và windows bằng `scripts/flaky-repeat.js`, bảng ca nào đỏ mấy lần; thêm job lái mọi bản đồ tính năng của skill `kiem-chung-web` một lượt (`scripts/kiem-chung-web.js --tat-ca`); đỏ thì job đỏ ([cách đọc](docs/development.md#job-đêm-tìm-test-chập-chờn)) |
| `.github/workflows/deploy-hao.yml` | Sau `Tests` xanh trên `main`: vào tailnet, kiểm diff (SQL/migration/loader thì dừng), đẩy gói theo `scripts/deploy/release-paths.txt` lên `hao` |
| `.github/dependabot.yml` | Nâng phụ thuộc hằng tuần, gom một PR mỗi hệ (actions ghim SHA, npm, pip; thêm kênh và venv bot Zalo) |

Không tạo, có chủ đích: `.mcp.json` (chưa cần MCP cho dự án), `.env.example` (mã chỉ đọc vài biến `WEBDEBIT_*`/`PG*`, không nạp `.env`), `sources/` (đã có `docs/source-register.md`), `.claude/rules/` (nội dung đã nằm trong `AGENTS.md`).
