# API khởi động lại không đứt: systemd giữ cổng, dừng êm, hộp việc giữ kết quả (KHOI-DONG-LAI-01)

Trạng thái: ĐÃ CHỐT, ĐÃ TRIỂN KHAI trên `hao` 3/12/2026 (#779, drop-in giữ cổng; [nhật ký](../docs/deploys/2026-12-03-api-khoi-dong-lai.md)). Người dùng hỏi 3/12/2026 "architect lại cho tải ok hơn dc ko?", rồi "đã bỏ đóng băng r mà" sau khi
Claude nêu chỗ yếu là mỗi lượt deploy làm API khởi động lại. Cách làm do Claude chọn theo
[`CLAUDE-ALL-01`](../docs/decisions/claude-all-01.md). Phạm vi: vòng đời tiến trình API, một file lưu của hộp việc, một drop-in
của `v7-ledger-api.service` trên `hao`. Không đổi SQL, luật tiền, thân JSON hay giao diện.

## Người dùng và luồng

Người nhập và quản lý dùng web suốt ngày, còn `main` được merge nhiều lần trong ngày. Mỗi lần merge là một lượt `Deploy hao` và
một lần `systemctl restart v7-ledger-api` (3/12/2026: 21 lần từ 7 giờ sáng). Màn hình không đổi. Sau thay đổi, lượt deploy chỉ
làm yêu cầu tới đúng lúc đó chờ thêm chừng một hai giây; không còn câu "mất kết nối tới máy chủ", lệnh đang chạy không bị cắt,
Việc cần làm không trống.

## Số đo trước khi làm

`hao` 3/12/2026, lượt deploy #778 (API khởi động lại 15:50:17 giờ VN). Máy đo từ PC qua cổng 8445: file tĩnh mỗi 0,5 giây,
`GET /api/v7/inbox` mỗi 3 giây.

| Thứ | Kết quả |
| --- | --- |
| Cổng | Một yêu cầu chờ 1,05 giây; không lần nào bị từ chối ở nhịp 0,5 giây |
| Hộp việc | `computing`, 0/253 sổ, từ 15:50:18 tới 15:51:04 (khoảng 46 giây); lượt GET đầu 1,04 giây |
| Yêu cầu đang chạy lúc restart | Bị cắt (SIGTERM giết tiến trình ngay, `Deactivated` cùng giây với `Stopping`) |

Trình duyệt không tự thử lại: `cong-no-net.js` báo "Không tải được …: mất kết nối tới máy chủ. Kiểm tra mạng rồi bấm lại."; lệnh
ghi có khóa chống trùng thì báo "chưa rõ đã ghi" và giữ khóa để Thử lại.

## Thiết kế

1. **systemd giữ cổng qua lần khởi động lại** (fd store): API tự bind `127.0.0.1:8780` (Tailscale Serve 8443 đi vào đây) và
   IP tailnet `:8445` như trước, rồi gửi hai socket nghe cho systemd giữ (`FDSTORE=1`, `v7_api_restart.keep_in_systemd`). Lần
   `systemctl restart` sau, systemd trao lại hai socket đó qua `LISTEN_FDS`; API nhận theo địa chỉ (`v7_api_restart.take`) và
   không gửi lại. Trong lúc tiến trình cũ dừng và tiến trình mới khởi động, kernel vẫn nhận kết nối vào hàng đợi của socket
   systemd giữ. `systemctl stop` thì systemd bỏ socket (`FileDescriptorStorePreserve=restart`): cổng đóng hẳn, web tắt như
   trước. Không chọn socket unit: với socket unit, kết nối tới sau `systemctl stop` (Tailscale Serve, bot, máy canh) tự bật lại
   API, kể cả giữa cửa sổ dừng ghi lúc sao lưu. Không có drop-in (máy dev, test) thì không có `NOTIFY_SOCKET`, API chạy như cũ.
2. **Dừng êm** (`v7_api_restart.stop_on_term`, `finish`): SIGTERM thì thôi nhận, đóng bản socket của tiến trình, báo luồng SSE
   thoát vòng (trình duyệt tự nối lại vào tiến trình mới), chờ mọi luồng xử lý trả suất, tối đa 25 giây (dưới `TimeoutStopSec`
   90 giây), rồi thoát. Không có fd store thì cổng đóng ngay lúc SIGTERM: kết nối mới bị từ chối như trước, không nằm chờ rồi bị
   cắt. Lượt nền của hộp việc không chờ (luồng daemon; lượt sau làm lại, như trước).
3. **Hộp việc giữ kết quả** (`Inbox.save`, `restore`): mỗi lượt nền xong ghi `hop-viec.json` cạnh file người dùng
   (`/var/lib/webdebit-sheet-sync/access/`, thư mục API đã được ghi, như `lan-vao.json`), qua file tạm rồi đổi tên. Khởi động thì
   nạp bản lưu trước lượt đầu: hộp `ready`, `refreshing: true`, `computed_at` là giờ của lượt cũ, như lúc đang tính lại thường
   ngày. Bỏ bản lưu (giữ `computing` như trước) khi file hỏng, khác dạng, hay cũ hơn 30 phút, để tuổi hộp không chạm ngưỡng 90 phút
   của máy canh chỉ vì API tắt lâu. Nút duyệt vẫn gửi phiên bản sổ; sổ đã đổi thì máy chủ từ chối như lúc đang tính lại.

Liên quan: [PRESENCE-01](v7-ai-dang-online.md) (luồng SSE, trần 4 luồng mỗi người), [HIEU-NANG-04](hieu-nang-04.md) (tính sẵn
sổ sau khởi động).

## Cài trên `hao` (sau khi mã đã lên qua `Deploy hao`)

Theo [`TU-LAM-01`](../docs/decisions/tu-lam-01.md): chép trạng thái trước, làm, kiểm, ghi nhật ký `docs/deploys/`.

```ini
# /etc/systemd/system/v7-ledger-api.service.d/giu-cong.conf
# KHOI-DONG-LAI-01: API gửi socket nghe cho systemd giữ, `restart` không đóng cổng; `stop` vẫn đóng hẳn.
[Service]
FileDescriptorStoreMax=4
FileDescriptorStorePreserve=restart
NotifyAccess=main
```

Thứ tự: `daemon-reload`, `systemctl restart v7-ledger-api.service` (lần này API tự bind như mọi lần, rồi gửi socket cho
systemd). Kiểm `systemctl show v7-ledger-api -p NFileDescriptorStore` là 2 (hai cổng). Từ lần `restart` sau, cổng không đóng.
Đổi IP tailnet thì `systemctl stop` rồi `start` (không `restart`), để systemd bỏ socket cũ.

Gỡ: xóa `giu-cong.conf`, `daemon-reload`, `systemctl stop` rồi `start v7-ledger-api.service` (stop để systemd bỏ socket đang
giữ). Bỏ phần hộp việc: xóa `hop-viec.json` (API không có file thì tính từ đầu).

**Bổ sung 8/12/2026: `KillMode=mixed`.** Mặc định `control-group` gửi SIGTERM tới cả psql con, nên dừng êm không còn gì để chờ:
lệnh đang chạy vẫn bị cắt (1–8/12: 14 dòng `psql lỗi … không có stderr` đúng giây `Stopping`, dừng êm trung vị 0 giây). Thêm
drop-in riêng, `daemon-reload`, không cần khởi động lại ([nhật ký](../docs/deploys/2026-12-08-uu-tien-so-tren-hao.md)):

```ini
# /etc/systemd/system/v7-ledger-api.service.d/dung-em.conf
[Service]
KillMode=mixed
```

SIGTERM chỉ tới tiến trình chính; tiến trình chính thoát thì systemd SIGKILL phần còn lại (psql của lượt nền hộp việc).

## Tiêu chí nghiệm thu

- [x] `tests/test_v7_api_restart.py`: nhận fd systemd trao và xóa biến `LISTEN_*`; env thiếu, sai PID, hỏng thì tự bind; lấy
  socket theo địa chỉ; gửi socket tự bind cho systemd (`FDSTORE=1`, chỉ chạy trên Linux), không có `NOTIFY_SOCKET` thì không gửi,
  gửi lỗi chỉ in một dòng; kết nối tới lúc chưa ai nhận được tiến trình sau trả lời; SIGTERM thôi nhận nhưng yêu cầu đang chạy được
  trả lời đủ; hết hạn chờ thì thôi; không có fd store thì cổng đóng ngay; luồng SSE đóng khi đang dừng.
- [x] systemd thật trên `hao` (3/12/2026, unit tạm cổng 18990 chạy `Handler` thật, không đụng API): 131/131 yêu cầu 200 qua hai
  lần `restart`, lâu nhất 1,87 giây (bản thử cố ý chờ 1,5 giây trước khi nhận); journal "nghe: systemd trao lai" và "dung em:
  True" mỗi lần; fd store giữ 1 socket, không nhân đôi; sau `systemctl stop` cổng bị từ chối ngay, không còn nghe.
- [x] `tests/test_v7_inbox.py` (`InboxRestartCacheTests`): tiến trình mới hiện kết quả lượt trước, `refreshing` tới khi lượt đầu
  xong; bản lưu thiếu, cũ, giờ lùi, hỏng, khác dạng thì `computing` như trước; không đè lượt đã xong; không ghi được file chỉ in một
  dòng.
- [x] Trên `hao` sau khi cài drop-in: `NFileDescriptorStore` là 2; journal có `systemd giữ 2 cổng`, rồi sau lần `restart` kế
  có `hộp việc hiện kết quả lượt trước`; `/healthz` 200 qua loopback (3/12/2026, 244/244 lần trong lúc restart,
  [nhật ký](../docs/deploys/2026-12-03-api-khoi-dong-lai.md)).
- [x] Máy đo từ PC trong một lần `systemctl restart`: không lần nào bị từ chối, hộp việc không về `computing` (3/12/2026, lâu
  nhất chờ 1,95 giây).
- [x] Yêu cầu đang chạy không bị cắt (8/12/2026, sau `KillMode=mixed`): ba luồng từ PC gọi liên tục `GET /api/v7/ledger/events`
  (mỗi lần một psql) qua một lần `restart`: 193/193 lần 200, `dừng êm xong sau 0.5 giây`, không dòng `psql lỗi`, PostgreSQL không
  `connection to client lost`.
