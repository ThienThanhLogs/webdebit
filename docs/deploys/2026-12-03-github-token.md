# Token GitHub cho Nhật ký và Theo dõi việc trên `hao` (3/12/2026)

**ĐÃ CHẠY phần của Claude trên `hao` 3/12/2026 khoảng 11:19 giờ VN; người dùng đặt token lúc 11:53, ĐÃ KIỂM CHỨNG (mục dưới).** Không migration, không đổi
DB, không ghi tiền. Lý do: sáng 3/12 GitHub hết 60 lượt/giờ không token (tính cho cả địa chỉ IP), Nhật ký báo lỗi từ 09:34 và
Theo dõi việc lỗi ở lượt đầu; người dùng chốt "Có, cấp token" ([`THEO-DOI-01`](../decisions/theo-doi-01.md)). Quyền làm theo
[`TU-LAM-01`](../decisions/tu-lam-01.md).

| Mục | Nội dung |
| --- | --- |
| Code | `v7_nhat_ky.github_token()`: đọc `WEBDEBIT_GITHUB_TOKEN_FILE`, file chỉ chủ đọc được thì gửi `Authorization: Bearer`; Theo dõi việc dùng chung hàm hỏi GitHub nên tự có |
| Drop-in | `/etc/systemd/system/v7-ledger-api.service.d/github-token.conf`: `Environment=WEBDEBIT_GITHUB_TOKEN_FILE=/etc/webdebit/github.token`; `daemon-reload`, chưa restart (biến vào khi API khởi động lại) |
| Lệnh đặt token | `/usr/local/sbin/webdebit-dat-token-github` (root, 755): gõ ẩn, chỉ nhận chuỗi dạng token GitHub, lưu `/etc/webdebit/github.token` chủ `v7app` mode 600 (như `anthropic.key`), rồi restart `v7-ledger-api` |
| Token | Người dùng tự tạo (fine-grained, chỉ đọc repo public, không cấp quyền nào thêm) và tự dán qua lệnh trên. Claude không thấy, không giữ token. Tổ chức `ThienThanhLogs` chặn token fine-grained có hạn trên 366 ngày (GitHub trả 403 dù token hợp lệ): chọn hạn tối đa 366 ngày |

Chưa có file token thì API chạy như cũ (60 lượt/giờ). File nhóm hoặc người khác đọc được thì bị bỏ qua.

## Kiểm sau khi người dùng đặt token

- 11:35 người dùng đặt token (file `v7app`, 600, đúng). Thử trên `hao` dưới `v7app`: `rate_limit` ra 5.000 lượt, nhưng đọc PR
  bị 403 vì hạn token trên 366 ngày. Lỗi này lộ thêm một chỗ sai: mọi 403 có `X-RateLimit-Reset` bị coi là hết lượt nên máy
  chờ tới giờ đặt lại (12:41). Đã sửa: chỉ `X-RateLimit-Remaining: 0` hoặc 429 mới là hết lượt.
- 11:53 người dùng đặt lại token hạn tối đa 366 ngày, lệnh tự restart API. Kiểm: `sudo stat -c '%A %U'
  /etc/webdebit/github.token` ra `-rw------- v7app`; dưới `v7app` đọc PR ra 200, giới hạn 5.000 lượt; Nhật ký và Theo dõi việc
  có giờ hỏi GitHub 11:53, không báo lỗi; `rate_limit` không token từ `hao` vẫn còn đủ 60/60 lượt của IP sau hai nhịp 5 phút, tức
  lượt hỏi đã tính vào token.
- Khi kiểm lộ một lỗi lọc: mẫu "không đếm" bỏ mọi PR có tên bắt đầu bằng "Nhật ký" (để bỏ nhật ký triển khai), nên bỏ nhầm PR làm
  chính trang Nhật ký (3 PR ngày 20/11 và PR token sáng 3/12) và Theo dõi việc không hiện PR #764 đang mở. Đã hẹp mẫu lại (giữ
  "Nhật ký công việc: …", "Nhật ký, Theo dõi việc: …"); Nhật ký tự đọc lại PR đã bỏ nhầm khi chúng còn trong 100 PR đóng gần nhất,
  3 PR ngày 20/11 nạp tay trên `hao`.

## Rollback

`sudo rm /etc/webdebit/github.token /etc/systemd/system/v7-ledger-api.service.d/github-token.conf`, `sudo systemctl
daemon-reload`, `sudo systemctl restart v7-ledger-api`. Thu hồi token ở GitHub (Settings → Developer settings → Fine-grained
tokens).
