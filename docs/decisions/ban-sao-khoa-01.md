# BAN-SAO-KHOA-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Thêm một bản sao lưu **không xóa và không ghi đè được trong 35 ngày**, kể cả bằng khóa kho của `hao`.

1. **Đưa gì lên.** Bốn lần mỗi ngày (03:10, 12:30, 17:30, 22:30 giờ VN) timer `v7-backup-cloud-locked` lấy bản dữ liệu mới nhất
   (bản ngày hay bản giờ) và gói cấu hình mới nhất trong hộp chờ `/srv/v7-backup-offsite`, đều đã mã hóa `age`, đưa lên thư mục
   `ban-khoa/` của bucket R2 đang dùng cho pgBackRest. Dùng khóa R2 sẵn có, không thêm khóa nào.
2. **Khóa ở đâu.** Bucket có luật khóa (bucket lock) 35 ngày cho riêng `ban-khoa/`. Khóa R2 của `hao` là "Object Read & Write",
   chỉ dùng được API S3, không sửa được luật. Luật do chủ tài khoản Cloudflare đặt và gỡ. Luật vòng đời của cùng thư mục xóa file
   sau 40 ngày.
3. **35 ngày** vì sai sót hay lộ ra lúc chốt tháng: đủ một vòng chốt tháng và vài ngày dư.
4. **Tự thử khóa.** Mỗi lượt đưa lên một file thử nhỏ rồi thử xóa nó; phải bị từ chối. Xóa được là luật đã mất: lượt lỗi, máy canh
   nhóm sao lưu báo ([`CANH-BAO-01`](canh-bao-01.md)). Tool không xóa gì khác.
5. **Kho pgBackRest giữ nguyên** ([`WAL-PITR-01`](wal-pitr-01.md)): vẫn là đường phục hồi chính, mất tối đa khoảng 5 phút. Bản khóa
   là đường cuối, mất tối đa khoảng nửa ngày làm việc.

**Vì sao không khóa thẳng kho pgBackRest.** Luật khóa của R2 chặn cả ghi đè. pgBackRest ghi đè `backup.info`, `archive.info` sau mỗi
bản nền, nên khóa cả bucket làm hỏng bản nền kế tiếp. Khóa riêng thư mục bản nền thì một lượt bị ngắt giữa chừng để lại bản dở mà
lượt sau phải xóa trước khi chạy: bị khóa nên mọi lượt sau lỗi tới hết hạn. R2 không có phiên bản đối tượng (versioning) để thay.
File niêm trong hộp chờ mỗi file một tên có giờ, ghi một lần, nên khóa được mà không vướng gì.

**Dung lượng.** Đo 25/12/2026: khoảng 46 MB mỗi ngày, giữ 40 ngày là khoảng 1,8 GB; kho pgBackRest 0,6 GB. Mức miễn phí của R2 là
10 GB-tháng.

## Giới hạn

- Khóa giữ bản cũ, không chặn đưa lên bản mới có nội dung sai: cần thì lấy bản trước ngày sai.
- Mở bản này cần khóa `age` như bản trên PC ([O5 của runbook](../v7-deploy-runbook.md#o5-phục-hồi-thử-từ-bản-trên-pc-sau-khi-cài-và-hằng-tháng)).

## Hoàn tác

`sudo systemctl disable --now v7-backup-cloud-locked.timer`; chủ tài khoản xóa luật khóa trong Cloudflare (R2, bucket, Settings,
Bucket lock rules). File còn lại do luật vòng đời dọn. Không đụng kho pgBackRest, hộp chờ hay PC kéo.

## Ngày / nguồn

25/12/2026, người dùng trong chat, trả lời đề xuất "một bản sao riêng trên cloud, khóa 35 ngày": "Yes, set it up".

- [ ] Kiểm lại 2027-02-05: tải một bản quá 30 ngày trong `ban-khoa/`, chạy diễn tập phục hồi trên bản đó; đếm file cũ hơn 41 ngày
  (phải bằng 0) và dung lượng bucket so với 10 GB.

Đã cài và thử 25/12/2026: [nhật ký](../deploys/2026-12-25-ban-sao-khoa-r2.md). Cách cài: [O8 của runbook](../v7-deploy-runbook.md#o8-bản-sao-khóa-trên-r2--timer-v7-backup-cloud-locked-ban-sao-khoa-01).
