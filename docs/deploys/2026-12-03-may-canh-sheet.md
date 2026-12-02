# Máy canh Sheet: cài unit trên `hao` (3/12/2026)

**ĐÃ CHẠY trên `hao` 3/12/2026, khoảng 00:05–00:12 giờ VN.** Không migration, không đổi DB, không ghi tiền, không ghi Sheet.
Claude làm theo [runbook](../v7-deploy-runbook.md#máy-canh-sheet--đọc-sheet-ngay-khi-file-nguồn-đổi-canh-sheet-01) mục W1–W2
sau khi PR merge. Quyết định [`CANH-SHEET-01`](../decisions/canh-sheet-01.md). Đóng băng: ngoại lệ 2/12/2026 23:00 ở
[`DONG-BANG-01`](../decisions/dong-bang-01.md).

| Mục | Nội dung |
| --- | --- |
| PR | ThienThanhLogs/webdebit#754, merge `475afcf` |
| Release | `475afcf`, lên bằng `Deploy hao` chạy tay (mục dưới), `current` → `475afcf` |
| Unit | `/etc/systemd/system/webdebit-sheet-watch.service` đúng như runbook W1; drop-in `50-hardening.conf` chép từ runner chuyến; `enable --now`. Chỉ thêm file mới, không thay file nào |
| Env | Không đổi: dùng `/etc/webdebit/sheet-sync.env` của runner |
| Google | Drive API của dự án đã bật sẵn (kiểm trước khi viết mã). Tài khoản dịch vụ chỉ xin thêm scope `drive.metadata.readonly`; không đổi quyền chia sẻ file |

## Kiểm (W2)

- **Trước merge:** chạy mã nhánh `--once` hai lượt với file tín hiệu và trạng thái tạm: ghi mốc giờ sửa của cả hai file, không
  phát tín hiệu, `error` rỗng. Thư mục tạm đã xóa.
- **Sau khi cài (00:10:39):** unit `active`, `enabled`; `sheet-watch.json` có `polled_at` mới, `error` rỗng, mốc của hai file.
- **Thử trọn đường đi (00:11):** dừng service, lùi mốc của file booking trong `sheet-watch.json` về 1/12, bật lại. Máy phát tín
  hiệu ngay lượt đầu (`actor` "máy canh Sheet"); runner PS và runner chuyến chạy ngoài lịch 15 phút; `snapshot.json` mới sau
  14 giây, biển 5.946 dòng, bộ 2.758 dòng như lượt theo lịch; `NRestarts=0`. Mốc sau đó là giờ sửa thật nên máy không phát lại.
  Lượt này chỉ là một lượt đọc Sheet thêm, như bấm "Làm mới".
- **Máy canh lớn:** chạy `check_sheet_watch` trên `hao` ra rỗng (không báo).
- Chưa có lượt người sửa thật (lúc cài là nửa đêm). Khi có, `journalctl -u webdebit-sheet-watch` phải có dòng `"signal"`.

## Deploy tự động hụt lần này

- Đường push: cổng `queue-checked` đếm ra 0 lượt Tests `merge_group` xanh trên `475afcf`, dù lượt `merge_group` đó đã xanh. Hỏi lại
  API `actions/runs?head_sha=475afcf…` lúc 00:15 vẫn ra rỗng, kể cả bỏ hết lọc; cùng câu đó với `68b5a4f` thì ra đúng. Phía GitHub
  chưa ghi chỉ mục theo SHA cho commit này.
- Đường `workflow_run`: lượt Tests trên push `main` xanh lúc 00:02, nhưng GitHub không tạo lượt `Deploy hao` nào sau đó.
- Đã chạy `Deploy hao` bằng tay cho đúng SHA (Actions → Run workflow, theo [hao-auto-deploy](../hao-auto-deploy.md)): xanh.

## Rollback

`sudo systemctl disable --now webdebit-sheet-watch.service`, rồi xóa `/var/lib/webdebit-sheet-sync/sheet-watch.json` để máy canh
lớn thôi canh. Sheet lên web theo lịch 15 phút và nút Làm mới như cũ.

## CÒN MỞ

- Đo Google mất bao lâu từ lúc gõ tới lúc giờ sửa đổi: một lần sửa thử có ghi giờ, so với `lag_seconds`.
- Lần merge sau mà đường tự động lại hụt thì xem lại cổng đếm theo `head_sha`. Lần này coi là lỗi phía GitHub.
