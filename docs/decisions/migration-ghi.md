# MIGRATION-GHI

[← Sổ quyết định](../decisions.md)

## Quyết định

DB V7 tự ghi migration nào đã áp lên nó, và migration V7 áp bằng một lệnh có kiểm thay vì `psql -f` gõ tay. Trước đây DB không
ghi file nào đã chạy: muốn biết phải đọc nhật ký trong [`deploys/`](../deploys/README.md) và so thân hàm, còn chạy nhầm lại một
file cũ thì không gì chặn (kéo hàm về bản cũ; checker chỉ báo sau khi đã chạy).

Claude chọn cách làm (ĐỀ XUẤT):

1. Bảng `sokhach.schema_migration`: mỗi file `YYYY-MM-DD-v7-*.sql` một dòng gồm SHA-256 của đúng file đã chạy, lúc áp, người
   áp, ghi chú. Không role nào của web hay loader được đọc/ghi; không nâng `schema_level`. Migration
   `2026-12-08-v7-bang-ghi-migration.sql` (có `.rollback.sql`); bản cài mới (`schema-draft.sql`) có cùng bảng, để trống.
2. Lệnh `cong-no-web-handoff/tools/v7_migrate.py` (chạy bằng `postgres` trên `hao`):
   - `status`: file nào đã áp, có trước bảng, chưa áp, đã sửa sau khi áp.
   - `apply`: từ chối file đã áp (cùng SHA), file đã sửa sau khi áp (khác SHA), file cũ hơn file đã ghi hay vượt file chưa áp
     đứng trước (trừ khi cố ý thêm `--sai-thu-tu`); sao lưu bằng `v7_backup.py` vào thư mục mới rồi đọc lại; chạy với
     `ON_ERROR_STOP`; file đúng một khối `BEGIN; … COMMIT;` (mọi migration V7 hiện có) thì dòng ghi bảng nằm trong cùng giao
     dịch, lỗi ở đâu cũng không còn gì; đối soát tổng còn nợ từng sổ trước/sau; chạy `v7_post_deploy_check.sql`. `--dry-run` chỉ
     đọc và in kế hoạch.
   - `rollback`: chạy `.rollback.sql` và xóa dòng trong cùng giao dịch.
3. Ghi bù một lần các file đã áp trước khi có bảng (dòng `before_table`, không chạy lại), theo danh sách
   [`v7_migrate_ghi_bu.json`](../../cong-no-web-handoff/tools/v7_migrate_ghi_bu.json) lập từ nhật ký deploy, runbook và bằng
   chứng trên `hao` (đối chiếu chỉ đọc ngày 8/12/2026: catalog trên `hao` trùng bảng băm repo, mọi đối tượng các file tạo ra đều
   có). Bốn file 26–28/10/2026 không đủ bằng chứng đã chạy riêng (`receivables-detail`, `sheet-conflict-date-booking`,
   `shipper-write-sync`, `legacy-receipt-delete`): không ghi, không đoán; `status` hiện là "chưa ghi, cũ hơn file đã ghi" và
   lệnh áp từ chối chạy chúng.

Đây là cách làm các bước 2–3 của [`DEPLOY-CLAUDE-01`](deploy-claude-01.md) (sao lưu đọc lại được, `ON_ERROR_STOP`, checker, đối
soát tổng khách), không thay điều kiện nào của nó. Quy trình: [runbook](../v7-deploy-runbook.md#bảng-ghi-migration-và-lệnh-áp-v7_migratepy-migration-ghi).

## Phạm vi

Chỉ schema `sokhach` của DB V7. DB legacy `webdebit_ledger` và file `2026-10-16-ledger-f2f3.sql` ngoài phạm vi (lệnh từ chối tên
DB đó). Không đổi dữ liệu sổ, quy tắc tiền hay quyền của role nào. Không đổi job `Deploy hao`: diff có migration vẫn dừng ở cổng
SQL, áp bằng lệnh này rồi release tay như cũ.

## Ngày / nguồn

8/12/2026. Người dùng muốn web theo chuẩn ngành hơn (8/12/2026); phiên điều phối giao việc "bảng ghi migration đã áp + lệnh áp
có kiểm". Claude đặt cách làm ở trên.

## Trạng thái

ĐỀ XUẤT (cách làm, chưa có người dùng chốt). ĐÃ TRIỂN KHAI trên `hao` 9/12/2026: bảng có, ghi bù 89 file, lệnh áp từ chối chạy
lại file cũ ([nhật ký](../deploys/2026-12-09-bang-ghi-migration.md)).
CÒN MỞ: nhắc migration chưa áp từ job `Deploy hao` (chạy `v7_migrate.py status` sau release) chưa làm.
