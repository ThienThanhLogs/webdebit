# Quản lý job và code trên mọi máy

Trạng thái: ĐÃ CHỐT hướng và bốn trong năm câu hỏi mở ([`JOB-01`](../docs/decisions/job-01.md), 9/12/2026); phần 1 và phần 2
ĐÃ CÓ trong repo (phần 2 từ 9/12/2026, cài theo runbook), phần 3 CHƯA LÀM. Ngày 9/12/2026 người dùng giao hướng làm ba phần ("viết spec làm 1 2 3"), sau khi job giá WeChat trên MSI
ngưng 5 ngày mà không ai biết.

## Vấn đề

- Job chạy trên ba máy (`hao`, MSI, PC `anhhao`) và trên GitHub, Google, nhưng chỉ job trên `hao` có trong
  [van-hanh.md](../docs/van-hanh.md) và được máy canh theo dõi. Ngày 4/12/2026 MSI tắt, job giá WeChat (Hermes cron trên MSI) đứng
  tới 9/12/2026. Không email nào được gửi và tab Máy chạy cũng không có dòng nào cho job này.
- Bảng trong `van-hanh.md` viết tay nên đã cũ: thiếu `webdebit-giu-mo-thang`, `webdebit-khoa-lai-thang`, `webdebit-sheet-watch`,
  `ha-tang-don-var-tmp` và các container Hermes; dòng bot Zalo ghi "CHƯA CÀI" trong khi `v7-zalo-bot.service` đang chạy.
  Danh sách job cho tab Máy chạy lại là một bảng thứ hai, viết cứng trong code (`JOBS` ở `web/v7_machine.py:59`).
- Code của job nằm rải rác: một phần trong repo này, một phần trong repo riêng tư, một phần không có Git. Không chỗ nào cho biết
  máy nào đang chạy bản nào, và bản đó có sửa tay hay không.

## Đầu ra

1. **Một danh sách job duy nhất trong repo**, ghi mọi job phục vụ web trên mọi máy. Bảng trong `van-hanh.md` và danh sách job của
   tab Máy chạy đều sinh ra từ danh sách này. `npm run check` báo đỏ khi hai bên lệch nhau.
2. **Mọi máy tự báo tình trạng job của nó lên `hao`.** Máy canh đối chiếu với danh sách rồi gửi email khi máy im, job trễ, job
   lỗi hoặc job bị tắt ngoài ý muốn. Tab Máy chạy hiện mọi job, xếp theo máy.
3. **Code nào cũng có Git và bản trên GitHub.** Mỗi máy chạy một bản ghim theo commit. Máy tự báo commit đang chạy và số file
   sửa tay, nên tab thấy được máy nào chạy lệch bản.

## Kiểm kê ngày 9/12/2026 (chỉ đọc)

Đọc bằng `systemctl list-timers`, `docker ps`, `crontab -l` trên `hao`; `Get-ScheduledTask` và `cron/jobs.json` của Hermes trên
hai PC. Đây là ảnh chụp tại thời điểm kiểm, không phải trạng thái hôm nay.

| Máy | Job phục vụ web | Có trong `van-hanh.md` | Máy canh theo dõi |
| --- | --- | --- | --- |
| `hao`: systemd | API, API bản thử, làm mới DB bản thử, đối soát, bản chụp Sheet, PS, theo dõi Sheet (`sheet-watch`), thông tin cty, giữ mở tháng, khóa lại tháng, sao lưu (giờ, ngày, cấu hình, ngoài máy ×2, pgBackRest ×2, WAL), SMART, máy canh, bot Zalo, Hermes sổ (`v7-hermes-so@`), dọn `/var/tmp` | thiếu 4 | phần lớn |
| `hao`: cron người dùng | nhập giấy bảo hiểm (5 phút), ghi phí bảo hiểm (15 phút), chép trạng thái cho máy canh | có | có (F3) |
| `hao`: Docker | `webdebit-zalo-web`, `hermes-web`, `hermes-telegram` | 1/3 | không |
| MSI: Task Scheduler | `ZaloAgent`, `ZaloInsuranceSync`, `Zalu-Collector-Autostart`, `Zalu-Document-Service`, `HTH-XingXing-AutoReply`, `Webdebit Hermes Quan Ly`, kéo bản sao ×2 | 2/8 | `ZaloAgent`, kéo bản sao |
| MSI: Hermes cron | giá WeChat mỗi giờ, tóm tắt 8:00, phí cont Zalo mỗi giờ (bật); tự trả lời 星星 (tắt) | không | không (giá WeChat có ping healthchecks.io riêng) |
| `anhhao`: Task Scheduler | `ZaloAgentNewPC`, `ZaloAuditWatchdog`, `ZaloBossAlert`, `WebDebitInsuranceSync`, kéo bản sao ×2, diễn tập phục hồi | 3/7 | kéo bản sao, diễn tập |
| `anhhao`: Hermes cron | đối chiếu cont (thứ Hai 8:45) | không | không: lỗi đăng nhập Google từ 23/11, không chạy từ 3/12 |
| GitHub, Google | `Deploy hao`, `Tests`, `flaky-nightly`, Dependabot; Apps Script log sửa Sheet | có | email GitHub; máy canh đọc log |

Ngoài phạm vi (cùng máy nhưng không phục vụ web): Vaultwarden, `techies-bcm`, 9router, tailfleet, AdGuard, runner GitHub của repo
khác, phần mềm và game cá nhân trên hai PC.

Code của các job ngoài repo này:

| Chỗ chứa code | Git | GitHub | Ghi chú |
| --- | --- | --- | --- |
| Script Hermes giá WeChat (`%LOCALAPPDATA%\hermes\scripts` trên MSI) | có | `hermes-scripts`, riêng tư | commit mới nhất (4/12) chưa push |
| Bộ đọc WeChat `D:\deibt\wechat-mcp-pilot` | có | `wechat-mcp-pilot`, riêng tư | commit mới nhất (4/12) chưa push |
| `D:\zalo-audit-viewer` (live-sync, `ZaloAuditWatchdog`, `ZaloInsuranceSync`) | có | `zalo-audit-viewer`, riêng tư | hai PC ở hai commit khác nhau, cả hai có file sửa tay |
| `D:\remoteonha` (`ZaloBossAlert`) | có | chưa có remote | 13 file sửa tay |
| `D:\zalu` (phí cont, collector, document service) | không | không | |
| Công cụ kéo bản sao, diễn tập (`D:\secuy`, `D:\backups\webdebit-v7`) | không | bản gốc trong repo này | bản chép tay, không ghi từ commit nào |
| `D:\webdebit-agent` (`ZaloAgentNewPC`) | có | trỏ về remote cũ của repo này | commit 3/12 |
| `D:\webdebit\repo` trên MSI (`Webdebit Hermes Quan Ly`) | có | repo này | 4 file sửa tay |
| `zalo-agent` trên MSI | bản ghim | repo này | đúng cách: `D:\zalo-agent\releases\<sha>` ([spec](zalo-agent.md#triển-khai-agent-từ-bản-ghim-23112026)) |

## Phần 1: danh sách job

- File `cong-no-web-handoff/web/v7_jobs.json` nằm trong gói release, vì API trên `hao` đọc file này.
- Mỗi job là một mục gồm:
  - `id` (chữ thường, gạch ngang) và `name` (câu tiếng Việt cho tab Máy chạy).
  - `machine`: `hao`, `msi`, `anhhao`, `github` hoặc `google`.
  - `kind`: `systemd-timer`, `systemd-service`, `cron`, `docker`, `win-task`, `hermes-cron` hoặc `external`.
  - `ref`: tên unit, tên task hay mã job Hermes để máy tra trạng thái.
  - `every` (chữ) và `late_after` (giây; bỏ trống với dịch vụ chạy liên tục).
  - `hours`: khung giờ phải chạy, ví dụ `7-20`, ngoài khung không báo.
  - `writes_money` (có/không).
  - `alert`: nhóm email (`tien`, `sao-luu`, `zalo`, `may-pc`, `khong`).
  - `stop`: cách dừng.
  - `code`: repo, đường dẫn và cách ghim.
  - `status`: `on`, `paused` (tạm dừng có chủ ý, kèm lý do), `off` hoặc `retired`.
- Lệnh `tools/v7_jobs.py` có hai việc:
  - `render`: viết lại bảng "Máy và việc" trong `van-hanh.md`, giữa hai dòng đánh dấu.
  - `verify`: kiểm cấu trúc file, `id` không trùng, và bảng trong `van-hanh.md` đúng với bản sinh ra.
  `verify` chạy trong `npm run check` qua `tests/test_v7_jobs.py`.
- `web/v7_machine.py` thôi viết cứng `JOBS`: đọc các mục có `tab: true` (chỉ nhận timer systemd trên `hao` có `late_after`), giữ
  đúng 10 job và thứ tự cũ của tab. Hàm `_jobs` giữ nguyên.
- Job ngoài phạm vi không vào danh sách. Mục cuối của `van-hanh.md` ghi một dòng liệt kê tên chúng để người trông máy khỏi hỏi.

## Phần 2: máy tự báo, máy canh và tab Máy chạy

Mỗi PC thêm một task nhỏ là **máy báo** (`tools/job_reporter.py`, chỉ dùng thư viện chuẩn). Cứ 5 phút nó chạy một lần, ẩn bằng
`pythonw`, không mở cửa sổ. Nó đọc danh sách job của máy mình rồi gom tình trạng từng job:

| `kind` | Đọc từ | Báo |
| --- | --- | --- |
| `win-task` | `Get-ScheduledTaskInfo` (qua `powershell -NoProfile`, ra JSON) | bật/tắt, đang chạy, lần chạy cuối, mã kết quả, lượt tới |
| `hermes-cron` | `cron/jobs.json` và `cron/executions.db` của Hermes | bật/tạm dừng, lượt cuối, `status`, lượt tới; gateway còn sống (tiến trình `hermes_cli.main gateway run`) |
| mọi job có `code` | `git rev-parse HEAD`, `git status --porcelain` tại thư mục code | commit đang chạy, số file sửa tay |

- Gửi lên `hao` bằng `ssh` với khóa riêng của từng PC. Khóa có `restrict`, `from="<IP tailnet của PC>"` và
  `command="/usr/local/sbin/webdebit-job-report <máy>"`, cùng khuôn khóa của diễn tập phục hồi
  ([`PHUC-HOI-THU-01`](../docs/decisions/phuc-hoi-thu-01.md)).
- Lệnh nhận (`scripts/deploy/job-report/webdebit-job-report`) đọc stdin tối đa 64 KiB, lấy tên máy theo đối số của khóa (không tin
  tên máy trong dữ liệu; tên `hao` bị từ chối), rỗng hay quá cỡ thì bỏ cả lượt, rồi ghi nguyên khối
  `/var/lib/webdebit-job-report/<máy>.json` (640, nhóm `v7app`; theo khuôn thư mục diễn tập phục hồi để máy canh dưới
  `ProtectSystem=strict` đọc được). Bộ đọc `web/v7_job_status.py` kiểm khuôn, tên máy bằng tên file, giữ đúng những trường đã khai,
  trường lạ bỏ. Không đường nào khác ghi được vào thư mục này ngoài bước báo container của root.
- Dữ liệu chỉ có mã, giờ, số đếm và commit. Không có chữ tin nhắn, đường dẫn tài khoản, khóa hay URL healthcheck.
- Job trên `hao` không qua máy báo: máy canh đọc systemd như hiện nay. Riêng Docker thì timer root `webdebit-job-report-local`
  (5 phút) ghi `hao.json` cùng thư mục (tên, đang chạy, giờ bật, số lần khởi động lại của mọi container), vì máy canh chạy dưới
  `v7app` nên không đọc được Docker. Ba cron của job bảo hiểm đã có phép kiểm F3 nên không vào bước này.

Máy canh (`tools/v7_watchdog.py`) thêm nhóm `maypc` với check mới `WEBDEBIT_ALERT_PING_URL_MAYPC` trên healthchecks.io (gói
miễn phí còn chỗ; chưa có thì về check chính). Bộ đọc dùng chung với tab ở `web/v7_job_status.py`. Nhóm này báo khi:

- File của một máy PC cũ quá 20 phút (theo giờ sửa file trên `hao`) trong 7–20 giờ. Câu báo: "MSI im từ 12:26 ngày 04/12: …".
  Máy chưa từng báo là chưa cài: im.
- Với job có `alert: may-pc`: trễ quá `late_after` (tính từ lượt cuối hoặc lúc máy thức, mốc nào muộn hơn: máy báo ghi
  `awake_since` là lượt đầu sau một quãng im quá 20 phút, vì giờ khởi động Windows không đổi khi tắt máy có Fast Startup), lượt cuối lỗi hai lần liền (một lần chỉ hiện trên tab), task hay job Hermes
  đang tắt, không thấy trên máy, task có `always_on: true` không chạy. Job có nhóm khác (`zalo`, `sao-luu`…) đã có check riêng,
  chỉ hiện trên tab.
- Job `paused` hay `off` mà đang bật (mọi nhóm).
- Hermes gateway của máy không chạy, khi máy có job Hermes `alert: may-pc`.
- Container `alert: may-pc` trên `hao` không chạy, hay `hao.json` cũ quá 20 phút: cả ngày đêm.
- Commit đang chạy khác bản ghim, hoặc có file sửa tay: chỉ hiện trên tab, không gửi email (so bản ghim là phần 3).

Task Scheduler chỉ giữ kết quả lượt cuối, nên máy báo nhớ số lượt lỗi liền của từng task trong
`%LOCALAPPDATA%\webdebit-job-reporter\job-reporter-state.json`. Mã "đang chạy", "chưa chạy", "lượt mới bị bỏ vì lượt cũ còn
chạy" không tính là lỗi. Một lượt xong tốt thì xóa số đếm; job `always_on` không có lượt xong, nên lượt đang chạy đủ 15 phút là
đã khỏi và cũng xóa (23/12/2026). Job Hermes đếm lỗi liền từ `executions.db`.

Tab Máy chạy thêm khối **Mọi job trên mọi máy**: mỗi máy một nhóm, mỗi job một dòng gồm tên, tình trạng, lượt trước, lượt kế,
bản đang chạy. Dòng cần xem luôn hiện, dòng ổn hay xám gập trong "Xem N job ổn hoặc không cần canh". Máy im thì đầu nhóm đỏ kèm
giờ báo cuối, các dòng xám. Dữ liệu đi qua `GET /api/v7/machine/now` hiện có (khóa `all_jobs`, đọc lại 30 giây một lần), không
thêm API mới. Spec màn: [v7-may-chay.md](v7-may-chay.md#mọi-job-trên-mọi-máy-job-01-phần-2).

## Phần 3: code về Git, chạy bản ghim

Quy tắc: job nào cũng chạy từ một commit đã push lên GitHub, cây làm việc sạch, commit ghi trong `code.pin` của danh sách.
Repo này để công khai, nên code có dữ liệu nghiệp vụ nằm ở repo riêng tư.

Thứ tự:

1. Push commit đang treo của `hermes-scripts` và `wechat-mcp-pilot`. Chỉ cần đọc diff trước khi push, rủi ro thấp.
2. Gom phần sửa tay của `zalo-audit-viewer` trên hai PC thành commit hoặc bỏ, sau khi đọc diff cùng người dùng. Thống nhất hai PC về
   một commit.
3. `D:\zalu` và `D:\remoteonha`: tạo repo riêng tư, commit bản đang chạy làm mốc. Trước đó kiểm không có khóa hay token trong cây
   (khóa chuyển ra file ngoài Git như các job khác).
4. Job chạy từ code của repo này (công cụ kéo bản sao, diễn tập, Hermes quản lý, `zalo-agent` máy mới) chạy từ bản ghim dưới
   `releases\<sha>` như `zalo-agent` trên MSI, không chạy từ thư mục chép tay hay checkout đang sửa dở.
5. Máy báo của phần 2 báo commit, nên tab thấy được bản lệch ngay khi có.

## Nguồn quyết định

- [`JOB-01`](../docs/decisions/job-01.md): người dùng giao hướng ba phần và trả lời câu hỏi mở ngày 9/12/2026.
- Liên quan: [`CANH-BAO-01`](../docs/decisions/canh-bao-01.md) (nhóm email, healthchecks.io), [`MAY-CHAY-01`](../docs/decisions/may-chay-01.md)
  (tab Máy chạy chỉ hiện tín hiệu thật), [`PHUC-HOI-THU-01`](../docs/decisions/phuc-hoi-thu-01.md) (khóa SSH có lệnh bắt buộc),
  [`WECHAT-01`](../docs/decisions/wechat-01.md) (WeChat chỉ một máy tính đăng nhập).

## Hành vi và bất biến

- Chỉ đọc với sổ tiền: không phần nào ghi DB, đổi quy tắc tiền hay đụng schema `tien`.
- Máy báo không điều khiển job: không bật, tắt hay chạy lại. Chỉ người dùng hoặc phiên được giao mới đổi job.
- Đường nhận trên `hao` chỉ ghi một thư mục, với khóa giới hạn theo IP và lệnh. Dữ liệu lạ hay quá cỡ thì bỏ, không ghi nửa chừng.
- Không có dữ liệu thật trong repo: danh sách job chỉ có tên máy, tên task, đường dẫn thư mục. Không IP, không URL ping, không tên
  khách, không tên nhóm chat có tên khách.
- Một job tắt có chủ ý phải được ghi `paused`/`off` kèm lý do trong danh sách. Máy canh không báo những job đó, nhưng báo khi job
  `on` bị tắt.
- Máy báo hỏng thì chỉ làm máy đó thành "im". Không làm hỏng trang hay máy canh của `hao`.

## Tiêu chí nghiệm thu

- [ ] `v7_jobs.json` có đủ job trong bảng kiểm kê. `python tools/v7_jobs.py verify` xanh và nằm trong `npm run check`. Sửa tay
      một dòng bảng trong `van-hanh.md` thì check đỏ.
- [ ] `web/v7_machine.py` không còn `JOBS` viết cứng; test tab Máy chạy cũ vẫn xanh.
- [x] Test `job_reporter`: đọc mẫu JSON của `Get-ScheduledTaskInfo` và một `executions.db` mẫu, ra đúng trạng thái; thiếu Hermes hay
      thư mục code không làm hỏng lượt báo (`tests/test_job_reporter.py`).
- [x] Test lệnh nhận: JSON hợp lệ ghi đúng file; quá cỡ thì bỏ (`tests/test_deploy_job_report.py`, chỉ Linux); sai khuôn, trường
      lạ thì bộ đọc bỏ; tên máy lấy theo khóa (`tests/test_v7_job_status.py`).
- [x] Test máy canh: máy im 21 phút trong giờ thì báo, ngoài giờ không; job lỗi hai lượt liền thì báo, một lượt thì không;
      `paused` không báo (`tests/test_v7_job_status.py`).
- [x] Trên bản thử (staging): tắt máy báo của một PC 25 phút trong giờ thì check "máy PC" đỏ và có email; bật lại thì xanh. Ghi
      vào nhật ký triển khai. Làm trên `hao` thật 10/12/2026 (người dùng bảo thử ngay): đỏ 14:32, xanh 14:47, có email cả hai
      chiều ([nhật ký](../docs/deploys/2026-12-10-moi-job-cai.md#thử-báo-tiêu-chí-của-spec)).
- [ ] Tab Máy chạy hiện khối Mọi job với ba máy; người dùng mở trên điện thoại và máy tính, xác nhận đọc được.
- [ ] Phần 3: mọi `code.pin` khớp commit trên GitHub, máy báo không còn job nào có file sửa tay.

## Phạm vi agent

- Agent: claude (`CLAUDE-ALL-01`)
- Review: opus
- Chia PR, theo thứ tự:
  - PR 1, phần 1: `cong-no-web-handoff/web/v7_jobs.json`, `cong-no-web-handoff/tools/v7_jobs.py`, `cong-no-web-handoff/web/v7_machine.py`, `docs/van-hanh.md`, test, `package.json` (bước check), `MAP.md`.
  - PR 2, phần 2 trên `hao`: lệnh nhận, timer `webdebit-job-report-local`, nhóm máy PC trong `tools/v7_watchdog.py`, khối Mọi job trên tab, runbook. Cài lên `hao` theo lượt ghi của phiên điều phối, bản thử trước.
  - PR 3, máy báo trên PC: `cong-no-web-handoff/tools/job_reporter.py`, script cài theo bản ghim cho MSI và `anhhao`.
  - Phần 3 chủ yếu làm ở các repo khác; trong repo này chỉ cập nhật `code.pin`.
- Cấm: ghi DB, đổi quy tắc tiền; bật, tắt hay sửa job của người khác ngoài phần được giao; đưa IP, URL ping, khóa vào repo.

## Hoàn tác

- PR 1: revert; bảng `van-hanh.md` trở về viết tay.
- PR 2, 3: tắt task máy báo trên PC và timer trên `hao`; xóa khóa SSH khỏi `authorized_keys`; Pause check "máy PC". Không dữ
  liệu nào của sổ bị đụng.

## Bằng chứng

- Kiểm kê ngày 9/12/2026, chỉ đọc: `systemctl list-timers`, `docker ps`, `crontab -l` trên `hao`; `Get-ScheduledTask`,
  `cron/jobs.json`, `executions.db` của Hermes, `git log`/`git status`/`git remote` tại các thư mục code trên MSI và `anhhao`;
  `gh repo view` cho trạng thái riêng tư và commit mới nhất trên GitHub.
- Sự cố dẫn tới spec: MSI im từ 12:26 ngày 4/12 tới 12:47 ngày 9/12/2026; lượt giá WeChat đầu tiên sau khi bật máy ghi 16 dòng dồn.

## Câu hỏi mở

Đã trả lời 9/12/2026 ([`JOB-01`](../docs/decisions/job-01.md)): máy im báo 7–20 giờ; cho nghỉ "Đối chiếu cont",
`HTH-XingXing-AutoReply`, `Webdebit Hermes Quan Ly`, `ZaloAgentNewPC`, `WebDebitInsuranceSync`; `D:\zalu`, `D:\remoteonha` lên
`ThienThanhLogs` (riêng tư); container Hermes vào danh sách và máy canh.

Câu "check riêng hay gộp Zalo" người dùng chưa trả lời khi giao phần 2 (9/12/2026): làm theo mặc định là check riêng
`WEBDEBIT_ALERT_PING_URL_MAYPC`, chưa có thì về check chính.
