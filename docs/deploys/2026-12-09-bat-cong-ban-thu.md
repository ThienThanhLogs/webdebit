# Bật cổng bản thử `STAGING_CONF` và cài lại script làm mới bản thử (9/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` 13:41–13:50 giờ VN ngày 9/12/2026, ĐÃ KIỂM CHỨNG (bảng dưới).** Không migration, không ghi hay sửa
dữ liệu DB thật, không đổi release hay unit của máy thật. Quyết định: [`MIGRATION-BAN-THU-01`](../decisions/migration-ban-thu-01.md)
(người dùng chốt 12:58 cùng ngày). PR #932 (merge `71f0bda0`) có lệnh `v7_migrate.py apply --ban-thu`, kiểm bảng ghi migration
lúc làm mới, chép quyền cấp DB của DB thật và `ANALYZE`. Thiết kế: [bản thử](../hao-auto-deploy.md#bản-thử-staging). Claude làm
theo [`TU-LAM-01`](../decisions/tu-lam-01.md). Phiên điều phối cấp lượt ghi `hao` từ 13:38, kèm ba điều kiện:
- phép thử SHA chưa qua bản thử gửi stdin rỗng;
- có lượt `Deploy hao` đang chạy thì chờ nó xong;
- làm mới trong giờ làm, `/healthz` máy thật khác 200 hay quá 3 phút thì dừng.

## Trước lượt

`Deploy hao` của `71f0bda0` (#932) là lượt thật đầu tiên đi qua bản thử: bản thử kiểm sau deploy ĐẠT, rồi máy thật ĐẠT. Lượt
của `b230a9bc` (#933) lúc 13:37 đi đường đó lần nữa. Khi lượt bắt đầu, hai máy cùng chạy `b230a9bc`, không có lượt `Deploy hao`
nào đang chạy. Script release trên `hao` trùng `scripts/deploy/hao-release.sh` của `main`; script làm mới còn là bản cài lúc
5:16 (`42c8bf53…`).

## Các bước (giờ VN)

1. **13:41, sao lưu** vào `/srv/backups/bat-cong-ban-thu-20261209T064131Z/`: `webdebit-deploy.conf`,
   `webdebit-deploy-staging.conf`, script làm mới cũ, kèm `SHA256SUMS`.
2. **13:41, cài script làm mới.** `git show origin/main:scripts/deploy/staging/webdebit-staging-refresh.sh` (commit `71f0bda0`)
   chép lên `/tmp`. Script cài kiểm SHA-256 khớp `e7c45c3c…` và `bash -n` trước khi `install -m 755` vào
   `/usr/local/sbin/webdebit-staging-refresh`.
3. **13:41:54–13:42:55, làm mới bằng tay** (`systemctl start v7-staging-refresh.service`), chạy trong giờ làm:
   - bản sao lưu `v7-20261209-130001`; journal ghi "quyền DB chép theo webdebit_v7: 6 mục";
   - phục hồi MATCH (38 bảng, 255 sổ); kiểm bảng ghi migration qua; `ANALYZE` chạy;
   - đổi tên DB, chép 1 login quản lý.

   Mã 0, 62 giây, unit `Result=success`.
4. **13:44, bật cổng.** Thêm một dòng `STAGING_CONF=/etc/webdebit-deploy-staging.conf` vào cuối `/etc/webdebit-deploy.conf`
   (644 root). So với bản sao lưu, `diff` chỉ có dòng đó. Không cần khởi động lại gì: script release đọc conf mỗi lượt.
5. **13:44–13:50, thử cổng** bằng `runuser -u webdebit-deploy -- /usr/local/sbin/webdebit-release.sh …`, như lệnh SSH của
   workflow (bảng dưới).

## Kiểm

| Kiểm | Kết quả |
| --- | --- |
| Máy thật lúc làm mới | `/healthz` mỗi 2 giây: 36/36 lượt 200, trung bình 0,015 giây, chậm nhất 0,023 giây. `vmstat` `%wa` trung bình 3,5, cao nhất 21 (37 mẫu). Tải 1 phút 1,68 trước, 1,66 sau |
| Quyền cấp DB | `datacl` của DB bản thử trùng DB thật (so theo tập): PUBLIC tạo bảng tạm, `postgres` đủ quyền, `v7_app` và `v7_loader` CONNECT. Trước lượt, DB bản thử thiếu quyền tạo bảng tạm của PUBLIC và quyền CONNECT của `v7_loader`. `datconnlimit` 2. Ai vào được bản thử vẫn do `pg_hba` (chỉ `v7_app`) |
| Bảng tạm | `SET LOCAL ROLE sokhach_owner; CREATE TEMP TABLE …` trên DB bản thử: được (trước lượt bị từ chối) |
| Thống kê | 61/61 bảng của DB bản thử có thống kê |
| Tốc độ đọc sổ | `get_ledger` cả 255 sổ trên DB bản thử, giao dịch READ ONLY, người làm đặt bằng `SET LOCAL`: 17,9 rồi 18,3 giây. Phiên điều phối đo trước lượt: bản vừa phục hồi chưa có thống kê 55–60 giây, DB thật 17 giây. Không đo lại trên DB thật, để giờ làm không thêm tải |
| `current` | Máy thật và bản thử cùng `b230a9bc66ee82a5952ac2f91785aadd294104ef` |
| SHA chưa qua bản thử | `deploy 07cad017dfefcbd5b4b1b39a035bdb9dabdd245d < /dev/null`: mã 6, "bản thử chưa chạy … máy thật giữ b230a9bc…". Không để lại thư mục tạm. Trước khi thử đã đọc lại thứ tự trong script: `tar -x` chạy trước bước đổi symlink, và trên `hao` (GNU tar 1.35) tar với stdin rỗng trả mã 2, nên cổng có hỏng cũng không đổi bản |
| SHA bản thử đang chạy | `deploy b230a9bc… < /dev/null`: mã 0, "đã chạy, bỏ qua" |
| Sau thử | Máy thật `b230a9bc`, bản thử `b230a9bc`: trùng nhau. `/healthz` 200. `v7-ledger-api`, `v7-ledger-api-staging`, `v7-staging-refresh.timer` đều `active`; làm mới tự động kế tiếp 04:30 ngày 10/12 |

Đường cổng cho qua (SHA mới lên bản thử rồi máy thật nhận cùng SHA) chưa chạy với dòng conf này: lúc thử, hai máy đã ở SHA mới
nhất. Lượt `Deploy hao` kế tiếp là lần chạy thật đầu tiên.

## Rollback

```bash
B=/srv/backups/bat-cong-ban-thu-20261209T064131Z
sudo sed -i '/^STAGING_CONF=\/etc\/webdebit-deploy-staging.conf$/d' /etc/webdebit-deploy.conf   # tắt cổng; so với "$B/webdebit-deploy.conf"
sudo install -o root -g root -m 755 "$B/webdebit-staging-refresh" /usr/local/sbin/webdebit-staging-refresh   # script làm mới cũ
```

Script cũ không có kiểm migration, chép quyền và `ANALYZE`: DB bản thử lại thiếu quyền tạo bảng tạm từ lượt làm mới kế tiếp.

## CÒN MỞ

- Máy canh chưa canh lượt làm mới bản thử: `v7-staging-refresh` `failed` (mã 5, 6, 7) chỉ thấy qua `systemctl --failed`. Việc
  thêm vào máy canh để PR sau.
- Cổng cho qua chưa chạy thật (xem trên).
- Đợt migration đầu tiên theo thứ tự bản thử trước ([runbook](../v7-deploy-runbook.md#áp-một-migration-v7)) chưa có.
