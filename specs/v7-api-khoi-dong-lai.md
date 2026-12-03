# API khởi động lại không đứt: cổng do systemd giữ, dừng êm, hộp việc giữ kết quả (KHOI-DONG-LAI-01)

Trạng thái: ĐÃ CHỐT. Người dùng hỏi 3/12/2026 "architect lại cho tải ok hơn dc ko?", rồi "đã bỏ đóng băng r mà" sau khi
Claude nêu chỗ yếu là mỗi lượt deploy làm API khởi động lại. Cách làm do Claude chọn theo
[`CLAUDE-ALL-01`](../docs/decisions/claude-all-01.md). Phạm vi: vòng đời tiến trình API, một file lưu của hộp việc, một socket
unit trên `hao`. Không đổi SQL, luật tiền, thân JSON hay giao diện.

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

1. **Cổng do systemd giữ** (socket activation): `v7-ledger-api.socket` nghe `127.0.0.1:8780` (Tailscale Serve 8443 đi vào
   đây) và IP tailnet `:8445`, trao fd cho API qua `LISTEN_FDS`. API nhận fd theo địa chỉ (`v7_api_restart.take`), thứ tự
   `ListenStream` không quan trọng. Không có `LISTEN_FDS` thì tự bind như trước (máy dev, test, `hao` trước khi cài unit).
   Trong lúc tiến trình cũ dừng và tiến trình mới khởi động, kernel vẫn nhận kết nối vào hàng đợi của socket systemd giữ.
2. **Dừng êm** (`v7_api_restart.stop_on_term`, `finish`): SIGTERM thì thôi nhận, đóng bản socket của tiến trình, báo luồng SSE
   thoát vòng (trình duyệt tự nối lại vào tiến trình mới), chờ mọi luồng xử lý trả suất, tối đa 25 giây (dưới `TimeoutStopSec`
   90 giây), rồi thoát. Không có socket unit thì cổng đóng ngay lúc SIGTERM: kết nối mới bị từ chối như trước, không nằm chờ rồi
   bị cắt. Lượt nền của hộp việc không chờ (luồng daemon; lượt sau làm lại, như trước).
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
# /etc/systemd/system/v7-ledger-api.socket
[Unit]
Description=V7 ledger API: giữ cổng khi API khởi động lại (KHOI-DONG-LAI-01)
After=tailscaled.service

[Socket]
ListenStream=127.0.0.1:8780
ListenStream=<IP tailnet của hao>:8445
# IP tailnet có thể chưa gắn lúc khởi động máy
FreeBind=true
# bằng request_queue_size của API
Backlog=128

[Install]
WantedBy=sockets.target
```

```ini
# /etc/systemd/system/v7-ledger-api.service.d/socket.conf
[Unit]
Requires=v7-ledger-api.socket
After=v7-ledger-api.socket
```

Thứ tự: `daemon-reload`; `systemctl stop v7-ledger-api.service` (API đang tự giữ cổng); `systemctl enable --now
v7-ledger-api.socket`; `systemctl start v7-ledger-api.service`. Cổng đứt vài giây một lần duy nhất.

Gỡ: `systemctl disable --now v7-ledger-api.socket`, xóa `socket.conf`, `daemon-reload`, `systemctl restart
v7-ledger-api.service` (API tự bind lại). Bỏ phần hộp việc: xóa `hop-viec.json` (API không có file thì tính từ đầu).

## Tiêu chí nghiệm thu

- [x] `tests/test_v7_api_restart.py`: nhận fd systemd trao và xóa biến `LISTEN_*`; env thiếu, sai PID, hỏng thì tự bind; lấy
  socket theo địa chỉ; kết nối tới lúc chưa ai nhận được tiến trình sau trả lời; SIGTERM thôi nhận nhưng yêu cầu đang chạy được trả
  lời đủ; hết hạn chờ thì thôi; không có socket unit thì cổng đóng ngay; luồng SSE đóng khi đang dừng.
- [x] `tests/test_v7_inbox.py` (`InboxRestartCacheTests`): tiến trình mới hiện kết quả lượt trước, `refreshing` tới khi lượt đầu
  xong; bản lưu thiếu, cũ, giờ lùi, hỏng, khác dạng thì `computing` như trước; không đè lượt đã xong; không ghi được file chỉ in một
  dòng.
- [ ] Trên `hao` sau khi cài unit: `/proc/<pid>/fd` của API có socket do systemd trao; journal có `hộp việc hiện kết quả lượt
  trước`; `/healthz` 200 qua loopback.
- [ ] Máy đo từ PC trong một lần `systemctl restart`: không lần nào bị từ chối, hộp việc không về `computing`.
