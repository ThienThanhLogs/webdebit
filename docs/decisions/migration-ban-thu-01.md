# MIGRATION-BAN-THU-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Mỗi đợt triển khai tay có migration ([`DEPLOY-CLAUDE-01`](deploy-claude-01.md), lệnh của [`MIGRATION-GHI`](migration-ghi.md))
đi qua [bản thử](../hao-auto-deploy.md#bản-thử-staging) trước máy thật, đúng thứ tự:

1. Áp migration lên DB bản thử: `v7_migrate.py apply <file> --db webdebit_v7_staging --ban-thu`. Cùng kiểm file, thứ tự và
   checker như máy thật, ghi vào `sokhach.schema_migration` của DB bản thử; không sao lưu, không đối soát tổng khách (DB bản thử
   là bản sao, đêm nào cũng làm lại). Cờ `--ban-thu` chỉ nhận DB có chữ `staging` trong tên và không nhận `--backup-dir`.
2. Release bản thử: `webdebit-release.sh staging deploy <sha>`, qua kiểm sống và kiểm sau deploy.
3. Áp migration lên `webdebit_v7` như runbook: sao lưu, đối soát tổng khách trước/sau, checker.
4. Release máy thật: `webdebit-release.sh deploy <sha>`.

Bước 1 hay 2 hỏng thì dừng: máy thật chưa đổi gì. Bước 3 phải làm cùng phiên với bước 1, không để qua đêm.

**Ca biên lúc làm mới đêm.** Timer 04:30 phục hồi DB bản thử từ bản sao lưu của máy thật. Nếu một migration đã lên bản thử mà
máy thật chưa có (đợt dừng giữa bước 2 và 3), bản phục hồi thiếu nó trong khi code bản thử lại cần nó. Script làm mới so
`schema_migration` (tên và SHA-256) của DB bản thử cũ với bản vừa phục hồi trước khi thay: bản thử có file nào bản phục hồi
không có (hay khác SHA-256) thì giữ DB bản thử cũ, thoát mã 6, unit `failed`. Gỡ: áp lên máy thật (bước 3–4) hoặc lùi trên bản
thử bằng `v7_migrate.py rollback`, rồi chạy lại `systemctl start v7-staging-refresh`. Chọn cách này thay vì để script tự áp lại
migration, vì gói release không mang thư mục `migrations/` (chỉ file chạy thật) và một lệnh tự ghi DB lúc nửa đêm khó xem hơn
một unit `failed`.

Làm xong quyết định này (lệnh, script, runbook) thì bật cổng `STAGING_CONF` trên `hao`: máy thật từ chối SHA bản thử chưa
chạy, kể cả release tay; sửa gấp đi qua cờ `bo-qua-ban-thu` ([hao-auto-deploy.md](../hao-auto-deploy.md#sửa-gấp-khi-bản-thử-hỏng)).

## Ngày / nguồn

9/12/2026, 12:58 giờ VN: người dùng chốt "Chốt theo đề xuất" cho thứ tự bước 1–4 do phiên điều phối đề xuất. Cách xử lý ca
biên lúc làm mới đêm do Claude (phiên (f)) chọn theo hai cách phiên điều phối nêu.

## Trạng thái

ĐÃ CHỐT (9/12/2026). Lệnh `--ban-thu`, kiểm lúc làm mới và runbook vào `main` ở #932 (`71f0bda0`). ĐÃ TRIỂN KHAI trên `hao`
13:41–13:50 cùng ngày: script làm mới cài lại, cổng `STAGING_CONF` bật, SHA bản thử chưa chạy bị từ chối mã 6
([nhật ký](../deploys/2026-12-09-bat-cong-ban-thu.md)). Chưa có đợt migration nào đi theo thứ tự này.
