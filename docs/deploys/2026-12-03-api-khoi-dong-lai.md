# API khởi động lại không đứt: drop-in giữ cổng trên `hao` (3/12/2026)

**ĐÃ CHẠY trên `hao` 3/12/2026, khoảng 16:22–16:37 giờ VN.** Không migration, không đổi DB, không ghi tiền, không ghi Sheet.
Claude làm theo [spec](../../specs/v7-api-khoi-dong-lai.md#cài-trên-hao-sau-khi-mã-đã-lên-qua-deploy-hao) (`KHOI-DONG-LAI-01`),
tự làm theo [`TU-LAM-01`](../decisions/tu-lam-01.md): người dùng hỏi "architect lại cho tải ok hơn dc ko?" rồi "đã bỏ đóng băng
r mà".

| Mục | Nội dung |
| --- | --- |
| PR | ThienThanhLogs/webdebit#779, merge `9dd5a06` |
| Release | `9dd5a06`, lên bằng `Deploy hao` tự động (xanh), `current` → `9dd5a06` |
| Drop-in | Thêm `/etc/systemd/system/v7-ledger-api.service.d/giu-cong.conf` đúng như spec (`FileDescriptorStoreMax=4`, `FileDescriptorStorePreserve=restart`, `NotifyAccess=main`), `daemon-reload`. Chỉ thêm file mới, không sửa drop-in nào |
| Bằng chứng | `/srv/v7/backup-20261203-giu-cong/` (700 root): `systemctl cat`, danh sách drop-in, `systemctl show` trước khi đổi |
| File mới | `/var/lib/webdebit-sheet-sync/access/hop-viec.json` (600 `v7app`), API ghi sau mỗi lượt nền hộp việc |

## Thứ tự

1. **16:22, trước merge:** chép trạng thái unit vào thư mục bằng chứng, cài drop-in, `daemon-reload`. API đang chạy (mã cũ, không
   gửi gì cho systemd) giữ nguyên PID, `/healthz` 200.
2. **16:32:20, `Deploy hao` của #779:** API khởi động lại một lần như mọi lượt deploy (fd store còn rỗng nên lần này cổng vẫn đóng
   chừng một giây, hộp việc tính từ đầu). Journal: `systemd giữ 2 cổng qua lần khởi động lại`; `NFileDescriptorStore=2`. Lượt
   nền đầu xong thì có `hop-viec.json`.
3. **16:34:47, một lần `systemctl restart` để đo** (mục dưới).

## Kiểm

- **Trước merge (unit tạm cổng 18990, `Handler` thật):** 131/131 yêu cầu 200 qua hai lần `restart`; sau `systemctl stop` cổng
  bị từ chối ngay, không còn nghe. Unit tạm và thư mục thử đã xóa.
- **Lần `restart` đo (16:34:47):** SIGTERM 16:34:47.187, `dừng êm xong sau 0.9 giây`, tiến trình mới `Started` 16:34:48.186, và
  `hộp việc hiện kết quả lượt trước trong lúc tính lại` lúc 16:34:49.159. Tiến trình mới nhận lại hai cổng từ systemd, không gửi
  lại (`NFileDescriptorStore` vẫn 2).
- **Loopback `127.0.0.1:8780/healthz` mỗi 0,1 giây trong 40 giây quanh lần restart:** 244/244 lần 200, lâu nhất 1,94 giây (yêu
  cầu tới đúng lúc đổi tiến trình nằm chờ trong hàng đợi rồi được trả lời).
- **Máy đo từ PC qua cổng 8445** (file tĩnh mỗi 0,5 giây, `GET /api/v7/inbox` mỗi 3 giây): không lần nào bị từ chối; một yêu cầu file tĩnh chờ 1,95 giây. Hộp việc giữ `ready`,
  253/253 sổ, `computed_at` của lượt trước, `refreshing=true` từ lúc restart tới khi lượt mới xong (khoảng 46 giây), không lần
  nào về `computing`.

So với lượt deploy #778 lúc 15:50 (trước thay đổi): khi đó hộp việc `computing` 0/253 sổ khoảng 46 giây và yêu cầu đang chạy bị
cắt.

## Rollback

Xóa `giu-cong.conf`, `daemon-reload`, `systemctl stop` rồi `start v7-ledger-api.service` (stop để systemd bỏ socket đang giữ).
Bỏ phần hộp việc: xóa `hop-viec.json`. Mã #779 không có drop-in thì chạy như trước, chỉ còn dừng êm và hộp việc giữ kết quả.

## CÒN MỞ

- `systemctl stop v7-ledger-api` vẫn tắt hẳn web như [vận hành](../van-hanh.md) ghi (đã thử ở unit tạm, chưa thử với API thật để
  khỏi tắt web giữa giờ làm).
- Đổi IP tailnet: `stop` rồi `start`, không `restart` (spec).
