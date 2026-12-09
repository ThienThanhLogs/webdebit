# PHUC-HOI-THU-01

[← Sổ quyết định](../decisions.md)

## Quyết định

ĐỀ XUẤT (Claude, 8/12/2026, trong việc "vận hành theo chuẩn ngành" người dùng giao qua phiên điều phối). Bản sao lưu chỉ đáng
tin khi đã phục hồi được, nên **mỗi tuần một lượt phục hồi thử tự động**, kết quả vào máy canh ([`CANH-BAO-01`](canh-bao-01.md),
nhóm sao lưu).

1. **Một lượt làm gì.** Lấy bản dữ liệu mới nhất mà PC đã kéo (bản ngày hay bản giờ, bản nào muộn hơn) cùng gói cấu hình mới
   nhất; so SHA-256; giải mã bằng khóa age của PC; `verify` và `config-verify`; dựng PostgreSQL 18.6 dùng một lần trong Docker
   (`--network none`, dữ liệu trên tmpfs, nhãn `codex.test`); chạy `globals.sql`; tạo DB theo `databases.txt` (chủ, locale, quyền);
   `v7_backup.py restore` (số dòng mọi bảng và tổng nợ từng khách bằng `MANIFEST.json`); chạy `v7_post_deploy_check.sql` của
   commit trên `main` có bảng băm catalog bằng catalog của DB vừa phục hồi. Xong thì xóa container và bản giải mã, kể cả khi hỏng.
2. **Chạy ở PC kéo bản sao, không ở `hao`.** Task `Webdebit V7 Restore Drill` gọi mỗi ngày; chỉ chạy thật khi lượt đạt gần nhất
   đã gần 7 ngày, hoặc lượt gần nhất hỏng (thử lại hôm sau). Docker của PC không chạy thì lượt là BỎ QUA, không giải mã gì.
3. **Báo về `hao` bằng một khóa SSH chỉ làm được một việc.** PC gửi một dòng JSON (trạng thái, bước, giờ, tên bản, số bảng, số
   khách) qua khóa có lệnh bắt buộc `/usr/local/sbin/webdebit-restore-report <nhãn PC>`; lệnh đó chỉ ghi file
   `/var/lib/webdebit-restore-drill/<nhãn>.json`. Máy canh báo nhóm sao lưu khi lượt gần nhất hỏng (nêu bước, giờ, PC), hoặc không
   có lượt đạt trong 8 ngày. Lỗi chi tiết chỉ nằm ở `restore-drill.log` trên PC.

**Vì sao ở PC:**

- Khóa age chỉ nằm ở PC; luật hiện hành là khóa không lên `hao` ([runbook O1–O2](../v7-deploy-runbook.md#o1-khóa-trên-pc-powershell-user-chủ-máy)),
  để ai lấy được `hao` cũng không đọc được bản ngoài máy. Chạy ở `hao` thì phải đưa khóa lên, hoặc chỉ thử được dump chưa mã hóa.
- Thử đúng đường dựng lại thật ([rebuild-hao.md](../rebuild-hao.md) mục A và D): bản đã ra khỏi `hao`, khóa của PC, PostgreSQL mới,
  role và DB từ gói cấu hình. Chạy ở `hao` chỉ chứng minh dump đọc được, không chứng minh bản trên PC dùng được.
- `hao` có một ổ HDD và đang phục vụ sổ; một lượt `pg_restore` cỡ cả DB và một PostgreSQL thứ hai là thêm tải lên đúng ổ đó.
- PC có Docker (harness PostgreSQL đang dùng) và bản clone repo để lấy checker và bảng băm theo commit; `hao` chỉ có gói release,
  không có file SQL hay lịch sử Git.

**Vì sao báo qua máy canh, không ping thẳng healthchecks.io:** nhiệm vụ yêu cầu vào nhóm sao lưu của máy canh; không thêm check
mới (gói miễn phí 20 check) và không cần link ping trên PC. Ngưỡng 8 ngày ở `hao` vẫn kêu khi PC tắt hẳn hay task chết, vì khi đó
file kết quả không còn mới.

**Vì sao chọn checker theo bảng băm:** migration áp tay, nên `main` có thể đi trước `hao` một migration. Checker của commit có bảng
băm khớp bản đã phục hồi kiểm đúng lược đồ đang chạy; không commit nào khớp (trong 400 lần đổi bảng băm gần nhất) thì lượt hỏng
ở bước "dò bảng băm catalog": `hao` chạy lược đồ không có trên `main`, hoặc thiếu một migration.

## Hiệu lực và giới hạn

ĐỀ XUẤT; chi tiết ở [spec](../../specs/v7-phuc-hoi-thu.md), cài ở
[runbook](../v7-deploy-runbook.md#diễn-tập-phục-hồi-hằng-tuần-bổ-sung-8122026--task-webdebit-v7-restore-drill). Không đổi DB,
quyền hay tiền trên `hao`; chỉ thêm một file lệnh nhận, một thư mục kết quả và một dòng `authorized_keys`. Dữ liệu thật chỉ ở PC;
không lên GitHub, CI hay log công khai.

Giới hạn:

- Chỉ thử phần dữ liệu (A, D của rebuild-hao.md). Dựng app, Tailscale, web chạy đúng số đã diễn tập riêng 25/11/2026, chưa tự động.
- Hai DB legacy trong gói cấu hình không được phục hồi; K4 của runbook vẫn là cách thử tay.
- PC tắt cả tuần (nghỉ dài) thì có email sau 8 ngày: là báo đúng, Pause check sao lưu nếu muốn yên.
- Một PC là đủ; nhiều PC thì mỗi PC một nhãn, một dòng `authorized_keys`, máy canh lấy lượt mới nhất của mọi PC.

**Lượt thật đầu tiên (8/12/2026, PC, chưa gửi lên `hao`):** giải mã, dựng role và DB, nạp và so MANIFEST đều đạt, nhưng bước dò bảng
băm hỏng: view `sokhach.v_vat_row_legacy` (từ migration 30/11/2026) không giữ nguyên định nghĩa qua `pg_dump`/`pg_restore`, nên
mọi lần dựng lại `hao` từ bản sao sẽ làm checker sau triển khai và lưới an toàn báo lệch catalog. Chạy lại `CREATE OR REPLACE VIEW`
của view đó sau khi nạp thì cả lượt đạt. Chưa sửa thì chưa cài task định kỳ, vì một lượt hỏng tuần nào cũng giữ nhóm sao lưu đỏ
và che các lỗi sao lưu khác. Sửa 9/12/2026: migration `2026-12-09-v7-view-so-sanh-hang.sql` viết lại view (chỉ cú pháp), harness
`PHUC-HOI.01` so mọi view và cả bảng băm trước/sau dump→restore; cài task sau khi migration đã lên `hao`. Bẫy khi dựng lại:
[rebuild-hao.md](../rebuild-hao.md) bước 16.

**ĐÃ TRIỂN KHAI 9/12/2026** ([nhật ký](../deploys/2026-12-09-dien-tap-phuc-hoi.md)): lệnh nhận và dòng `authorized_keys` trên `hao`,
task `Webdebit V7 Restore Drill` trên PC. Lượt thật đầu tiên sau khi migration view lên `hao`: `PASS … | reported`, máy canh
không báo.
