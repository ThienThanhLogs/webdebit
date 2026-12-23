# Phiếu thu một cột, giấy nhớ của khách kèm ảnh (GHI-CHU-KHACH-01) lên hao (23/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 07:38–07:39 UTC ngày 23/12/2026 (14:39 giờ VN), ĐÃ KIỂM CHỨNG (bảng dưới).** Người dùng xem bản đã code
trên bản xem ở máy và giao đưa lên web trong chat cùng ngày ([quyết định](../decisions/ghi-chu-khach-01.md)). Claude làm theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và
[runbook](../v7-deploy-runbook.md#ảnh-trong-giấy-nhớ-của-khách-ghi-chu-khach-01--nâng-db-đang-có).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1124 (merge `db596467`); release tay lên bản thử rồi máy thật. Trước đó: `68bfa486` |
| Vì sao làm tay | Diff có migration nên `Deploy hao` dừng ở bước kiểm diff, đúng thiết kế |
| Migration | `2026-12-23-v7-ghi-chu-khach-anh.sql`, SHA-256 `ef290ae1e27be2a1…`, trùng giữa commit và `hao` |
| Thứ tự | Sau `2026-12-23-v7-xoa-nhieu-phi.sql` (#1120, áp trước đó cùng ngày). Hai file không đụng chung hàm; lệnh áp so theo ngày nên không từ chối |
| Kiểm trước | `v7_migrate.py status` hai DB chỉ có file này "chưa áp", bốn file cũ chưa ghi như đã biết; không có lượt nào khác đang chạy |

## Triển khai

- **Bản thử:** áp 213 ms, `CHECKER đạt`; release `kiểm sau deploy ĐẠT`. Đi luồng bằng trình duyệt trên một sổ của bản thử: ghi một tờ kèm ảnh
  vẽ bằng máy, tải lại trang còn đủ, xem ảnh lớn đúng cỡ, gỡ tờ, số tiền và version của sổ không đổi.
- **DB thật:** `--dry-run` mã 0; sao lưu đọc lại được (dump SHA-256 `f3973a7346a7addf…`); áp 284 ms; `TỔNG KHÁCH trước/sau: trùng
  (260 sổ)`; `CHECKER đạt`. Chỉ đổi số dòng của bảng mới và bảng ghi migration.
- **Release máy thật:** `current` = `db596467`; API active; `/healthz` 200; journal không có Traceback.

## Kiểm trên web thật (chỉ đọc)

| Kiểm | Kết quả |
| --- | --- |
| Số nợ, phát sinh, đã thu từng tháng của từng sổ | 260 sổ không đổi so với ngay trước khi triển khai |
| Khối giấy nhớ | Hiện ở 6 trên 6 sổ mở thử, cả 1265px và 800px (cửa sổ hẹp: nút đứng cùng hàng Ghi phiếu thu); không cuộn ngang, không lỗi trang |
| Điện thoại 390px | Không hiện vì chưa sổ nào có giấy nhớ, đúng [spec](../../specs/ghi-chu-khach.md) |
| Thời gian | Mở trang tới lúc thấy khối giấy nhớ 0,2–0,5 giây; đọc giấy nhớ giữa 38 ms, đọc sổ giữa 45 ms (60 sổ, lần lượt) |

Không ghi giấy nhớ hay ảnh thử vào sổ thật.

## Lỗi tìm thấy khi đi luồng trên bản thử

Bấm vào ảnh đúng lúc ảnh còn đang tải thì không có gì xảy ra, bấm lại mới mở. Không đụng dữ liệu nên vẫn đưa lên; sửa ở PR riêng
ThienThanhLogs/webdebit#1132, chờ người dùng xem ([GIAO-DIEN-CHO-DUYET-01](../decisions/giao-dien-cho-duyet-01.md)).

## Bằng chứng và rollback

- `/srv/v7/backup-20261223-ghi-chu-khach-anh/` (dump ngay trước migration). Thư mục 700 trên `hao`, ngoài Git.
- **Lùi code là đủ:** cột và bảng ảnh nằm yên, không hàm tiền nào đọc. Bỏ hẳn thì chạy `2026-12-23-v7-ghi-chu-khach-anh.rollback.sql`; file
  này dừng với `MARK_IMAGES_IN_USE` khi đã có ảnh.

## Còn mở

- **Một phần giao diện lên web mà người dùng chưa xem:** cửa sổ hẹp (dưới khoảng 900px, hoặc chữ phóng to) thì nút giấy nhớ đứng cùng hàng
  Ghi phiếu thu. Phần này sửa sau lời duyệt, khi test bố cục trên GitHub đỏ vì phiếu thu bị cắt chữ; đáng lẽ phải mời xem lại trước khi
  merge (GIAO-DIEN-CHO-DUYET-01, điểm 7). Mời xem cùng lượt với PR sửa ảnh.
  Đã xong 23/12/2026: người dùng được mời xem ở máy cùng lượt sửa cỡ và khoảng cách, rồi đồng ý.
- [ ] Kiểm lại 2027-01-06: đếm số giấy nhớ người dùng ghi, trên bao nhiêu sổ. Không ai dùng thì đề xuất bỏ.
