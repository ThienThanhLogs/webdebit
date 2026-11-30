# Tắt máy theo Sheet sổ nợ (1/12/2026)

**Bước 1–6 ĐÃ CHẠY trên `hao` sáng 1/12/2026 (giờ VN). Bước 7 chưa chạy** (đợi lượt đối soát theo lịch 07:05).

- Căn cứ: [`WEB-CHINH-01`](../decisions/web-chinh-01.md) và [file cho ngày 1/12](../tat-may-theo-sheet-ngay-1-12.md).
- Người cho chạy: người dùng, trong chat sáng 1/12 ("Chạy bước 1–6"; cách làm mới của bước 4: "Làm theo cách đó").
  Claude chạy, từ PC có `ssh hao`.
- Release đang chạy: `757c2ba4`, không đổi. Không ghi DB bằng tay, không chạy loader, không xóa `prices.json`.
- Thư mục bằng chứng trên `hao`: `/srv/v7/backup-20261201-tat-may/`.

## Trước khi chạy (bước 0, 04:25)

`healthz` 200; công tắc chưa có; mã đang chạy có `--booking-only`; máy giữ tháng 11 mở đã chạy xong tối 30/11.

Lượt đối soát cuối (22:05 ngày 30/11) thành công, `months_differ` 0: 237 sổ khớp, 9 lệch tổng, 7 chỉ có trên web, 1 chỉ có
trên Sheet. Chưa rà nguyên nhân từng sổ lệch.

## Các bước

| Bước | Giờ VN | Kết quả |
| --- | --- | --- |
| 1 ghi trạng thái | T1 = 04:26:37 | Đạt: đủ 7 file |
| 2 đợi đối soát | sau T1 | Đạt: `inactive` |
| 3 bỏ chép giá trong API | T3 = 04:26:50 | Đạt: `ok: True`, cờ `text,trips,road,ps` |
| 4 lần đầu | khoảng 04:27 | **Không đạt, đã lùi**: `mask` báo file unit đã tồn tại |
| 4 lần hai | 04:29 | Đạt: `masked`, timer `disabled`; bấm làm mới thì `prices.json` giữ nguyên, `snapshot.json` mới |
| 5 chỉ so booking | 04:31–04:32 | Đạt: `success`, `"mode": "booking-only"`, `"ok": true`, 45 giây; `reconcile.json` giữ nguyên; `booking-web.json` và `booking-report-web.json` có giờ mới |
| 6 công tắc | 04:32:50 | Đạt: file `v7app`, `-rw-------`; máy canh chạy thử đủ thiết lập: `ok: true`, không dòng lỗi nào |

## Hai chỗ lệnh trong tài liệu không chạy đúng

1. **Bước 4.** `webdebit-sheet-prices.service` là file thật trong `/etc/systemd/system` nên `systemctl mask` không tạo được
   liên kết tại đó. Lùi theo runbook (bật lại timer, `healthz` 200). Cách đã chạy: chuyển file unit vào thư mục bằng chứng
   (`webdebit-sheet-prices.service.truoc`), `daemon-reload`, rồi `mask`.
2. **Bước 6.** Lệnh chạy thử máy canh thiếu thiết lập của unit nên báo lỗi giả: thiếu `StateDirectory` thì "Không kiểm được
   phần lưới an toàn (ValueError)", thiếu nhóm `systemd-journal` thì không đọc được log SSH. Chạy thử với đúng user, nhóm và
   thư mục trạng thái thì sạch.

Hai file hướng dẫn đã sửa lệnh trong cùng PR.

## Cảnh báo trong lúc chạy

Lượt máy canh theo lịch 04:32:00 rơi giữa bước 4 và bước 6 nên báo hai dòng: máy 15 phút tắt cờ `prices, headers`, và timer
`webdebit-sheet-prices` không chạy. Cả hai là hệ quả đúng ý của bước 3 và 4; công tắc ở bước 6 bỏ hai phép kiểm đó.

## Lùi lại

Theo mục "Lùi lại" của [file cho ngày 1/12](../tat-may-theo-sheet-ngay-1-12.md#lùi-lại). Riêng bước 4 phải chuyển file unit
đã lưu về chỗ cũ sau khi `unmask`. Lệnh lùi bản sửa này **chưa chạy thử** trên `hao`.

## CÒN MỞ

- Bước 7.
- Người dùng tự xem trên web (mục cuối bước 6): Việc cần làm, Máy chạy, nút Làm mới, Sổ khách, Báo cáo tháng.
- Khóa Sheet sổ nợ thành chỉ xem; quy trình ghi tạm khi `hao` sập ([PLAN](../../PLAN.md) P5, P6).
- Đợt gỡ unit ở [spec](../../specs/go-ma-theo-sheet-so-no.md): file unit giá nay là liên kết `mask`, bản thật nằm trong thư
  mục bằng chứng.
