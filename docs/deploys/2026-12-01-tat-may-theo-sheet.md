# Tắt máy theo Sheet sổ nợ (1/12/2026)

**Bước 1–7 ĐÃ CHẠY trên `hao` sáng 1/12/2026 (giờ VN). Bước 7 đạt.**

- Căn cứ: [`WEB-CHINH-01`](../decisions/web-chinh-01.md) và [file cho ngày 1/12](../tat-may-theo-sheet-ngay-1-12.md).
- Người cho chạy: người dùng, trong chat sáng 1/12 ("Chạy bước 1–6"; cách làm mới của bước 4: "Làm theo cách đó").
  Claude chạy, từ PC có `ssh hao`.
- Release đang chạy lúc làm bước 1–6: `757c2ba4`, việc này không đổi release. Lúc chạy bước 7 `hao` đã lên `65073d1d` do các
  PR khác trong buổi sáng; các thiết lập đã đổi ở dưới vẫn giữ.
- Không ghi DB bằng tay, không chạy loader, không xóa `prices.json`.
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
| 7 kiểm sau lượt theo lịch | 07:16 | Đạt, chi tiết dưới |

## Bước 7

- Lượt theo lịch 07:05: `"mode": "booking-only"`, `"ok": true`; `booking-report-web.json` ghi lúc 07:05:56.
- `reconcile.json` giữ nguyên giờ sửa như lúc ghi ở bước 1.
- Máy canh: lưới an toàn `pending` 0, `catalog` khớp. Từ lượt 04:47 không còn lỗi nào về Sheet, đối soát hay cờ; lỗi duy
  nhất sau đó là máy Zalo im lặng từ 17:00 ngày 30/11 (việc khác).
- Người làm `may-theo-sheet`: không dòng Lịch sử nào thuộc `price_edit`, `receipt`, `sheet_conflict_resolved` sau T3. Tới
  07:17 người làm này cũng chưa ghi loại nào khác, nên phép kiểm này mới phủ vài giờ ngoài giờ làm.
- `healthz`: `ok: True`, cờ `text,trips,road,ps`; `webdebit-sheet-prices.service` vẫn `masked`.

## Hai chỗ lệnh trong tài liệu không chạy đúng

1. **Bước 4.** `webdebit-sheet-prices.service` là file thật trong `/etc/systemd/system` nên `systemctl mask` không tạo được
   liên kết tại đó. Lùi theo runbook (bật lại timer, `healthz` 200). Cách đã chạy: chuyển file unit vào thư mục bằng chứng
   (`webdebit-sheet-prices.service.truoc`), `daemon-reload`, rồi `mask`.
2. **Bước 6.** Lệnh chạy thử máy canh thiếu thiết lập của unit nên báo lỗi giả: thiếu `StateDirectory` thì "Không kiểm được
   phần lưới an toàn (ValueError)", thiếu nhóm `systemd-journal` thì không đọc được log SSH. Chạy thử với đúng user, nhóm và
   thư mục trạng thái thì sạch.

Hai file hướng dẫn đã sửa lệnh trong cùng PR.

## Cảnh báo và dấu vết trong lúc chạy

- Lượt máy canh theo lịch 04:32 rơi giữa bước 4 và bước 6 nên báo hai dòng: máy 15 phút tắt cờ `prices, headers`, và timer
  `webdebit-sheet-prices` không chạy. Cả hai là hệ quả đúng ý của bước 3 và 4; công tắc ở bước 6 bỏ hai phép kiểm đó, lượt
  04:47 sạch.
- Hai unit tạm `run-*` ở trạng thái `failed` là hai lần chạy hỏng của script đếm log sửa Sheet (chỉ đọc) mà Claude chạy lúc
  04:38. Đã `reset-failed` lúc 07:17; log trong journal còn nguyên; sau đó không unit nào `failed`.

## Còn gì đụng tới Sheet sổ nợ

Rà lúc 04:38 sau bước 6: không timer nào còn đọc Sheet sổ nợ; máy còn đọc Sheet thì đọc file khác (CHAU_HAO, thông tin
cty). Từ 22:05 ngày 30/11 tới lúc rà, log sửa Sheet không có lượt sửa tay nào (log không ghi lượt sửa qua API).

Phần chưa xử lý là số liệu. Lượt so cuối 22:05 ngày 30/11, theo mã sổ; từ nay không còn máy nào so lại:

| Sổ | Lượt so cuối ghi | Cần làm |
| --- | --- | --- |
| 114, 232 | web thấp hơn Sheet, máy giữ số web | Chủ sổ rà trước |
| 134 | web thấp hơn Sheet, máy không có gì để chép | Chủ sổ rà trước |
| 153, 252 | web cao hơn Sheet, máy giữ số web | Chủ sổ rà |
| 64 | máy giữ lại vì dòng bị xô (`ROW_SHIFT`) | Chủ sổ rà |
| 107, 238 | web đi trước Sheet | Không phải làm gì theo lượt so |
| 82 | sổ có VAT, lệch được dự kiến | Chưa đối chiếu tới đồng |

Ngoài bảng: hai tab Sheet còn số dư mà không có sổ web, một tab trùng container với sổ 250 (`BOOK_OVERLAP`), một tab không
nằm trên bảng TONG. Chủ sổ rà trước.

## Lùi lại

Theo mục "Lùi lại" của [file cho ngày 1/12](../tat-may-theo-sheet-ngay-1-12.md#lùi-lại). Riêng bước 4 phải chuyển file unit
đã lưu về chỗ cũ sau khi `unmask`. Lệnh lùi bản sửa này **chưa chạy thử** trên `hao`.

## CÒN MỞ

- Người dùng tự xem trên web (mục cuối bước 6): Việc cần làm, Máy chạy, nút Làm mới, Sổ khách, Báo cáo tháng.
- Rà các sổ và tab ở bảng trên: XONG 10/12/2026, giữ số web ([kết luận](2026-12-10-audit-chuyen-han-thang-11.md)).
- Khóa Sheet sổ nợ thành chỉ xem; quy trình ghi tạm khi `hao` sập ([PLAN](../../PLAN.md) P5, P6).
- Tắt trigger Apps Script ghi log sửa Sheet khi đã khóa Sheet.
- Đợt gỡ unit ở [spec](../../specs/go-ma-theo-sheet-so-no.md): file unit giá nay là liên kết `mask`, bản thật nằm trong thư
  mục bằng chứng.
