# WAL-PITR-01

[← Sổ quyết định](../decisions.md)

## Quyết định

ĐỀ XUẤT (Claude, 8/12/2026, trong việc "vận hành theo chuẩn ngành" người dùng giao qua phiên điều phối). Phần đưa bản sao lưu
(đã mã hóa) lên cloud: người dùng chốt 10/12/2026 (mục "Bổ sung 10/12/2026").

Hiện tại `pg_dump` mỗi giờ 6–22 giờ và mỗi đêm, PC kéo về: `hao` chết thì mất tối đa khoảng 1 giờ 45 phút trong giờ nhập, đêm
tính từ bản 02:40 ([`van-hanh.md`](../van-hanh.md#khi-hao-chết)). Từ 1/12/2026 web là nơi nhập duy nhất, nên phần mất phải nhập
lại tay. Đề xuất **thêm** lưu WAL liên tục (continuous archiving) và bản nền vật lý bằng **pgBackRest**, để phục hồi về bất kỳ thời
điểm nào (PITR) và mất tối đa khoảng 5 phút. Sao lưu `pg_dump`, PC kéo và diễn tập phục hồi hằng tuần ([`PHUC-HOI-THU-01`](phuc-hoi-thu-01.md))
giữ nguyên: hai đường độc lập, một logic có kiểm MANIFEST, một vật lý có PITR.

1. **Công cụ: pgBackRest** (gói `pgbackrest` 2.58 của Ubuntu 26.04, kho universe), không wal-g. So sánh ở dưới.
2. **Hai kho.** Kho 1 ngoài máy: Cloudflare R2 (API S3), mã hóa `aes-256-cbc` trên `hao` trước khi gửi; R2 chỉ thấy byte đã mã
   hóa. Kho 2: thư mục `/srv/pgbackrest` trên `hao` (cùng ổ HDD), để phục hồi nhanh khi DB hỏng hay xóa nhầm mà ổ còn; không thay
   kho ngoài máy. Mỗi đoạn WAL được đẩy ra cả hai kho.
3. **Khóa và mật khẩu.** Người dùng tự tạo bucket và khóa truy cập (quyền đọc/ghi một bucket), tự đặt vào `/etc/pgbackrest.conf`
   trên `hao` (640, `root:postgres`); không gửi qua chat. Mật khẩu mã hóa kho 1 sinh trên `hao`, nằm ở file đó, trong gói cấu hình
   `v7-config` (đã mã hóa age, PC kéo; `/etc/pgbackrest.conf` thêm vào danh sách gói) và trong trình quản lý mật khẩu của người dùng.
   Mất mật khẩu là mất kho 1.
4. **Lịch.** `archive_timeout = 300`: đoạn WAL đóng và đẩy đi tối đa 5 phút một lần dù ít ghi. Bản nền: full Chủ nhật 04:00, diff
   Thứ 2–7 04:00, cho kho 1 rồi kho 2; giữ 2 bản full mỗi kho (khoảng 2 tuần, WAL cũ hơn bản full giữ lại được dọn theo). 04:00 sau
   bản ngày 02:40, gói cấu hình 02:50, hộp chờ 03:00 và sao lưu Vaultwarden 03:30 cùng ổ, trước lượt PC kéo 04:30.
5. **Kho không tới được không làm dừng sổ.** `archive-async` với hàng chờ tối đa 4 GiB (`archive-push-queue-max`): mất mạng ngắn
   thì WAL chờ rồi đẩy tiếp; quá 4 GiB thì pgBackRest bỏ WAL cũ thay vì để `pg_wal` làm đầy ổ và dừng PostgreSQL. Đổi lại chuỗi WAL
   có lỗ: không PITR qua lỗ, phải chờ bản nền kế tiếp. Máy canh báo trước đó nhiều (mục 6).
6. **Máy canh, nhóm sao lưu** ([`CANH-BAO-01`](canh-bao-01.md)). Máy canh chạy dưới `v7app`, không đọc được khóa; timer
   `webdebit-wal-status` (script `/usr/local/sbin/webdebit-wal-status`, chạy dưới `postgres`, 15 phút) ghi `pg_stat_archiver` và
   `pgbackrest info --output=json` ra `/var/lib/webdebit-wal`; `tools/v7_wal_watch.py` đọc và báo khi: lưu WAL tắt; đẩy lỗi quá 30
   phút; chậm từ 8 đoạn (128 MB) trở lên; kho báo lỗi hay chưa có bản nền; bản nền mới nhất của một kho quá 26 giờ hay lỗi checksum;
   file trạng thái cũ quá 1 giờ. Thư mục chưa có thì im (chưa cài).
7. **Đổi trên `hao` khi cài** ([runbook](../v7-deploy-runbook.md#lưu-wal-liên-tục--pgbackrest-wal-pitr-01)): gói
   `pgbackrest`, `/etc/pgbackrest.conf`, `conf.d/wal-archive.conf` (`archive_mode` cần **khởi động lại PostgreSQL một lần**, ngoài giờ
   nhập, xin lượt ở phiên điều phối), thư mục, stanza, ba timer. Không đổi DB, role, quyền, tiền.

**Vì sao pgBackRest, không wal-g:**

| | pgBackRest 2.58 | wal-g |
| --- | --- | --- |
| Cài trên `hao` (Ubuntu 26.04) | `apt install pgbackrest`, cập nhật bảo mật theo Ubuntu | không có gói apt; tải binary từ GitHub, tự theo dõi bản vá |
| PostgreSQL 18 | có | có |
| Mã hóa phía máy | `aes-256-cbc` theo từng kho, mật khẩu trong cấu hình | libsodium hoặc OpenPGP |
| Nhiều kho | tới 4 kho; một lệnh đẩy WAL ra cả hai | một kho mỗi cấu hình |
| Kiểm | `check`, `verify` (checksum mọi file trong kho), `info --output=json` cho máy canh | `wal-verify`, `backup-list --json` |
| Tải lên ổ HDD | `process-max=1`, nén zstd; bản diff chỉ chép file đổi | tương tự (delta) |
| Phục hồi | `restore --type=time --target=…` tự ghi `restore_command` và đích | `backup-fetch`, tự đặt cấu hình phục hồi |
| Thử | diễn tập Docker 8/12/2026 đạt mọi bước | chưa thử |

Cả hai đều đủ; pgBackRest thắng ở gói apt (không thêm nguồn tải ngoài), hai kho bằng một cấu hình và `info` dạng JSON.

**Vì sao Cloudflare R2:** API S3 mà pgBackRest dùng sẵn; không tính phí tải ra (phục hồi không mất tiền); mức miễn phí mỗi tháng
(trang giá R2, đọc 8/12/2026) là 10 GB-tháng lưu, 1 triệu lệnh ghi, 10 triệu lệnh đọc; ước dùng dưới 1 GB và dưới 100 nghìn lệnh
ghi mỗi tháng (288 đoạn WAL mỗi ngày, cộng các file của bản nền; số đo dưới). Trang sản phẩm ghi không cần thẻ khi đăng ký; luồng đăng ký chưa kiểm, người dùng xem khi tạo. Không có
tiền thuê VPS nên không đặt kho ở máy chủ khác. Kho đặt ở PC không hợp: PC không bật suốt,
WAL sẽ dồn trên `hao`.

**Số đo** (diễn tập Docker trên PC 8/12/2026, `tools/rehearse_wal_pitr.sh`, dữ liệu giả; S3 giả là SeaweedFS vì không kéo được ảnh
MinIO): xem [spec](../../specs/v7-wal-pitr.md#bằng-chứng). Tóm tắt: 77,2 MiB WAL nén zstd còn 22,8 MiB (tỉ lệ 0,30), mã hóa chỉ
thêm vài trăm byte mỗi đoạn; `hao` sinh khoảng 100 MB WAL mỗi ngày (đo trên `hao` 8/12/2026) nên kho 1 nhận khoảng 30 MB mỗi ngày,
cộng bản nền (cụm thử 22,8 MB còn 2,7 MB mỗi kho); đoạn đóng do `archive_timeout` lúc rảnh chỉ khoảng 1 KB. Từ kho S3 mã hóa vào
máy mới: phục hồi về một thời điểm 17 giây, tới cuối 14 giây với cụm thử.

## Bổ sung 9/12/2026: cài kho trên máy trước

Người dùng chưa trả lời chuyện cloud. Phiên điều phối (người dùng dặn trước khi ngủ "có gì cứ duyệt và làm cho xong") duyệt phần
tại máy, **không** duyệt đưa gì lên R2: cài pgBackRest với **một kho** `/srv/pgbackrest` (L2 bỏ `repo1-*`, kho trên máy thành
`repo1`), bật lưu WAL, bản nền và timer như trên. Chống xóa nhầm, sửa sai dữ liệu, DB hỏng mà ổ còn; **không** chống hỏng ổ
hay mất máy: đường ngoài máy vẫn là `pg_dump` + PC kéo. Kho R2 thêm sau khi người dùng đồng ý và tự tạo bucket, khóa, mật khẩu
(runbook L2), không cần khởi động lại PostgreSQL.

Cùng lần khởi động lại: `max_connections` 20 → 30 (đề xuất của phiên (f) cho bản thử; `hao` có 7,2 GB RAM, `shared_buffers` 128 MB,
mỗi kết nối thêm vài MB). Chỉ khởi động lại trong khung 22:30–06:30 giờ VN; từ #922 API không chết theo PostgreSQL, vẫn kiểm API
sau khi khởi động lại.

ĐÃ TRIỂN KHAI trên `hao` 9/12/2026, 04:57–05:05 giờ VN, ĐÃ KIỂM CHỨNG (`check` đạt, `pg_stat_archiver` không lỗi, bản full
đầu, API và kiểm sau deploy đạt): [nhật ký](../deploys/2026-12-09-luu-wal.md).

## Bổ sung 10/12/2026: kho R2

ĐÃ CHỐT phần cloud (người dùng, 10/12/2026, trong chat): đồng ý đưa WAL và bản nền đã mã hóa lên Cloudflare R2. Người dùng nhờ
Claude thao tác Cloudflare trong trình duyệt của app Claude: Claude tạo bucket và khóa R2 (đọc/ghi đối tượng, chỉ bucket đó) trên
tài khoản của người dùng; người dùng tự dán khóa vào script trên `hao`, Claude không gõ hay đọc khóa. Mật khẩu mã hóa sinh trên
`hao`, người dùng lưu vào trình quản lý mật khẩu; bản thứ hai theo gói cấu hình `v7-config` từ lượt 02:50 kế tiếp (mục 3).

Số kho theo thứ tự cài, ngược mục 2: trên `hao` kho 1 là `/srv/pgbackrest`, kho 2 là R2. Không đánh số lại kho đang chạy; runbook,
[rebuild-hao.md](../rebuild-hao.md) và [van-hanh.md](../van-hanh.md) ghi theo số thật (lệnh phục hồi từ R2 là `--repo=2`).
Thêm kho không cần khởi động lại PostgreSQL. Tài khoản R2 chỉ còn bucket này (hai bucket của công cụ khác người dùng cho xóa cùng
ngày), nên mức miễn phí ở trên dành trọn cho kho.

ĐÃ TRIỂN KHAI trên `hao` 10/12/2026, ĐÃ KIỂM CHỨNG: [nhật ký](../deploys/2026-12-10-wal-r2.md).

## Hiệu lực và giới hạn

ĐỀ XUẤT; kho trên máy đã cài 9/12/2026 (mục trên), kho R2 chưa. Ba điểm dừng trước khi cài kho R2, không tự làm: (1) người dùng đồng ý đưa bản đã mã hóa lên R2; (2) người dùng tự tạo
bucket và khóa, tự đặt vào `hao`; (3) đổi `postgresql.conf` và khởi động lại PostgreSQL: xin lượt ở phiên điều phối, ngoài giờ
nhập. Người dùng chưa đồng ý cloud thì vẫn cài được với chỉ kho trên máy (PITR khi xóa nhầm, không chống hỏng ổ); hỏi lại sau.

Giới hạn:

- PITR phục hồi **cả cụm** PostgreSQL (DB V7, hai DB legacy, các DB sao chép còn sót) về một thời điểm, không riêng một DB. Lấy lại
  một dòng xóa nhầm thì phục hồi ra máy hay cổng khác rồi chép, không phục hồi đè `hao`.
- Bản vật lý chỉ phục hồi vào PostgreSQL cùng bản chính (18). Nâng bản chính thì `stanza-upgrade` và bản full mới.
- Bản vật lý giữ nguyên catalog, nên không vấp lỗi view lệch sau `pg_dump`/`pg_restore` mà diễn tập phục hồi tìm ra 8/12/2026
  ([`PHUC-HOI-THU-01`](phuc-hoi-thu-01.md)); đường `pg_dump` vẫn cần sửa view đó.
- Chưa có diễn tập PITR tự động từ kho thật; khi đã cài, thêm vào diễn tập hằng tuần là việc sau.
- `hao` chết hẳn (ổ hỏng) thì mất phần WAL chưa đẩy: tối đa khoảng 5 phút khi kho tới được; đang mất mạng thì tới lúc mất mạng.
