# Cài script deploy có bất biến sổ lên `hao` (8/12/2026)

**ĐÃ CHẠY trên `hao` 8/12/2026, 22:42 giờ VN.** Không migration, không đổi DB, không ghi tiền, không ghi Sheet, không restart
dịch vụ. Claude làm theo spec [`BAN-MOI-01`](../../specs/v7-ban-moi.md) mục 3, tự làm theo
[`TU-LAM-01`](../decisions/tu-lam-01.md); lượt ghi `hao` do phiên điều phối của đợt việc cấp.

| Mục | Nội dung |
| --- | --- |
| PR | ThienThanhLogs/webdebit#915 |
| Thay | `/usr/local/sbin/webdebit-release.sh` (root, 755), một file |
| Bản mới | SHA-256 `26c4bac9…`, khớp `git show 6889d802:scripts/deploy/hao-release.sh` |
| Bản cũ | SHA-256 `031a3202…`, sao lưu `/srv/backups/deploy-script-20261208-154248/` (700 root) |
| Conf | `/etc/webdebit-deploy.conf` không đổi (không đặt `CHECK_URL`, `COUNT_FILE`) |

## Kiểm

- **Trước khi cài, chỉ đọc trên sổ thật:** chạy phép kiểm mới bằng role app trong giao dịch `READ ONLY`: đạt; soát thêm mọi sổ
  đang dùng (255 sổ) không sổ nào lệch; lượt kiểm nguội khoảng 2 giây, sổ mở chậm nhất dưới 2 giây.
- **Sau khi cài, bằng tài khoản `webdebit-deploy`:** `current` trả bản đang chạy (`0a97277a`); hàm `checked` của script vừa cài đọc
  API đang chạy (chưa có bất biến): `kiểm sau deploy ĐẠT`, không ghi mốc.

Cài trước khi merge được vì script mới chạy được với API cũ (API cũ bỏ qua `?so_truoc=` và không trả số sổ). Nhờ vậy lượt
`Deploy hao` của chính PR này chạy đủ cả script mới lẫn phép kiểm mới.

## Còn mở

- Kết quả lượt `Deploy hao` của PR: xem dòng `kiểm sau deploy ĐẠT` trong log job; file mốc `<RELEASES_DIR>/.so-dang-dung` có sau
  lượt đó.
- Nhánh kiểm hỏng rồi tự quay lại mới thử trong Docker, chưa xảy ra trên `hao` thật.

Hoàn tác script:
`sudo install -o root -g root -m 755 /srv/backups/deploy-script-20261208-154248/webdebit-release.sh /usr/local/sbin/webdebit-release.sh`.
