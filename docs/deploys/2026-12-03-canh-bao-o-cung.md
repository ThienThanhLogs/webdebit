# Triển khai tay: cảnh báo khi ổ cứng `hao` sắp hỏng (3/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` 3/12/2026.** Claude làm. Phần cài tay xong khoảng 18:33 giờ VN; mã lên bằng `Deploy hao` của
[#788](https://github.com/ThienThanhLogs/webdebit/pull/788) (bản `c0b64b2`, job xanh). Quyết định:
[`CANH-BAO-01`](../decisions/canh-bao-01.md#bổ-sung-3122026-ổ-cứng-sắp-hỏng). Người dùng chọn "Có, nối cảnh báo" trong chat
sau khi Claude nói rõ đây là việc mới trong lúc đóng băng. Không migration, không đổi DB, role, `pg_hba`, Tailscale hay
`alert.env`; không ghi tiền.

## Bối cảnh

Người dùng hỏi có cần thuê VPS không. Claude khuyên chưa cần vì tải nhỏ, còn chỗ yếu là `hao` (laptop 2011, một ổ HDD). SMART đọc
tay cùng ngày: tự đánh giá `PASSED`, 0 sector đã thay, 0 sector chờ, 0 không sửa được, nhật ký lỗi trống, 36°C. `smartd` đã chạy
nhưng chỉ gửi thư cho `root` trên máy, không ai đọc.

## Trên `hao`

- Trước khi ghi: không có file nào trùng tên (`/usr/local/sbin/webdebit-smart-read`, `webdebit-smart.*`, `/var/lib/webdebit-smart`).
  Chỉ thêm file mới, không sửa file sẵn có, nên không cần bản chép trước.
- Ba file tách thẳng từ khối mã của [runbook](../v7-deploy-runbook.md#ổ-cứng-bổ-sung-3122026--timer-webdebit-smart), đặt bằng
  `install` (script 755, unit 644, chủ root). SHA-256 trên `hao` khớp bản tách từ runbook.
- `systemd-analyze verify` chỉ báo dòng cũ của unit hệ thống khác; `daemon-reload`; `systemctl start webdebit-smart.service`:
  `Result=success`, `/var/lib/webdebit-smart/sda.json` 644 root (thư mục 755), `smart_status.passed` là `true`, `exit_status` 0,
  file không có số serial. `enable --now webdebit-smart.timer`: lượt kế :50 mỗi giờ.
- Máy canh không đổi unit: mốc ghi vào `/var/lib/v7-watchdog` đã có từ lưới an toàn.

## Kiểm

- Trước merge, trong thư mục tạm (đã xóa): script chọn đúng một ổ `sda`; module mới chạy dưới `v7app` đọc được, ổ khỏe không báo,
  lượt hai vẫn im, mốc ghi đúng.
- Sau `Deploy hao`: release đang chạy là `c0b64b2`. `systemctl start v7-watchdog.service` chạy đủ 5 check; phép kiểm ổ cứng không
  báo, mốc `/var/lib/v7-watchdog/smart.json` (`v7app`, 600) ghi số đếm 0. Dòng báo duy nhất của lượt là việc Zalo có từ trước, không
  liên quan.
- `--dry-run` dưới `v7app` với JSON giả (chép từ bản thật, sửa thành SMART FAILED, 8 sector chờ, 3 sector đã thay) trong thư mục
  tạm: ra đủ ba câu báo ổ cứng, không gửi gì, mốc thật không đổi.
- Chưa thử email thật cho phép kiểm này: kênh nhóm sao lưu đã thử 23/11/2026
  ([nhật ký](2026-11-23-van-hanh-canh-bao.md)).

## Rollback

`systemctl disable --now webdebit-smart.timer`, xóa ba file, `daemon-reload`, `rm -r /var/lib/webdebit-smart`: thư mục không có
thì phép kiểm im. Mốc `smart.json` để lại không sao. Gỡ mã: quay release.
