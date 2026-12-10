# Lượt so booking mỗi giờ chạy file riêng trên hao (đợt 1 gỡ mã theo Sheet, 10/12/2026)

**ĐÃ CHẠY trên `hao` lúc 04:33:26 UTC ngày 10/12/2026 (11:33 giờ VN)**, theo mục "Lượt mỗi giờ chạy file riêng" của
[runbook](../v7-deploy-runbook.md#lượt-mỗi-giờ-chạy-file-riêng-không-nạp-mã-sheet-sổ-nợ-đợt-1-của-gỡ-mã-theo-sheet--đã-chạy-10122026).
Người dùng giao làm đợt 1 của [gỡ mã theo Sheet sổ nợ](../../specs/go-ma-theo-sheet-so-no.md) trong chat ngày 10/12/2026. Mã ở
ThienThanhLogs/webdebit#956 (`33c90782`), `Deploy hao` lượt push xanh, job `deploy` chạy. Phiên điều phối không chạy lúc này
(dừng từ tối 9/12), không phiên nào khác đang ghi `hao`.

| Mục | Kết quả |
| --- | --- |
| Đổi | Drop-in `/etc/systemd/system/v7-reconcile-auto.service.d/60-booking-only.conf`: `ExecStart` sang `tools/v7_booking_web_hourly.py`; `EnvironmentFile=` rỗng rồi chỉ nạp lại `sheet-sync.env` (thôi nạp `sheet-prices.env`, mã Sheet sổ nợ) |
| Không đổi | Tên unit và timer (`v7-reconcile-auto`, phút :05, 7–22 giờ), drop-in `50-hardening.conf` (không khai file môi trường nào), DB, quyền, file kết quả, máy canh |
| Ghi tiền | Không. Lượt chỉ đọc sổ (`list_customers`, `get_ledger`) và ghi `booking-web.json`, `booking-report-web.json` |
| Hoàn tác | Chép `60-booking-only.conf.truoc` từ thư mục bằng chứng về chỗ cũ, `systemctl daemon-reload` |

## Thử trước khi merge (chỉ đọc, thư mục tạm, đã xóa)

Mã cũ (`v7_reconcile_auto.py --booking-only` của release đang chạy) và mã nhánh chạy liền nhau dưới `v7app`, kết quả vào thư mục
tạm. `booking-report-web.json` giống hệt. `booking-web.json` giống hệt trừ khóa `sources` (giờ tạo và mã băm bản chụp booking: bản chụp
15 phút làm mới giữa hai lượt). Nạp entry mới trên `hao` không kéo theo module Sheet nào (`v7_load_real_copy`, `v7_price_snapshot`,
`v7_reconcile_auto`, `v7_cutover_audit`, `v7_sheet_fix`, `sheet_sync_runner`, harness, API).

## Thư mục bằng chứng

`/srv/v7/bang-chung-20261210-dot1-booking/` (700, root):

| File | Nội dung | SHA-256 |
| --- | --- | --- |
| `60-booking-only.conf.truoc` | Drop-in cũ (`ExecStart` `v7_reconcile_auto.py --booking-only`) | `5faedfc03a6d3489…` |
| `unit-truoc.txt` | `ExecStart` cũ; `EnvironmentFiles` `sheet-sync.env`, `sheet-prices.env` | `14a69f7f420c0e36…` |
| `unit-sau.txt` | `ExecStart` mới; `EnvironmentFiles` chỉ `sheet-sync.env` | `f31498e4b1d8f291…` |
| `so-du-truoc.json`, `so-du-sau.json` | Mã sổ, phiên bản, tổng nợ mọi sổ (có số tiền, chỉ ở đây) | `f4fc4bfa60ea1a4a…` (hai file như nhau) |

## Kiểm sau khi đổi

- Release đang chạy: `33c90782`, có file mới. Trước khi đổi `v7-reconcile-auto.service` là `inactive`.
- `systemd-analyze verify`: không có cảnh báo của unit này. Sau `daemon-reload`, `systemctl show` ra `ExecStart` mới và một
  `EnvironmentFiles` (`sheet-sync.env`).
- Lượt chạy tay 04:33:26 UTC: journal `"ok": true`, `"mode": "booking-only"`, 35 giây. `booking-web.json` có `checked_at` mới
  (11:34:01 giờ VN); số đếm như lượt 11:05: booking 7.921 chuyến, 7.858 có trên web; web 7.981 dòng, 7.856 ghép được; bảy nhóm cần xem
  cùng số.
- Số dư: 255 sổ trước và sau, dấu vân (mã sổ, phiên bản, tổng nợ) như nhau, không sổ nào đổi.
- Lượt tự chạy của timer 05:05 UTC (12:05 giờ VN): `"ok": true`, `"mode": "booking-only"`, 35 giây, thoát 0; số đếm như trên.
- Máy canh hai lượt sau khi đổi (04:47, 05:02 UTC): chỉ báo "Máy Zalo im lặng từ 23:19 ngày 09/12", lỗi có từ trước, không liên quan;
  không dòng nào về lượt so booking, đối soát hay Sheet sổ nợ.
