# Bật máy tự điền giá theo bảng giá (BANG-GIA-06, 4/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` ngày 4/12/2026, 07:14–07:20 giờ VN.** Người dùng chốt [`BANG-GIA-06`](../decisions/bang-gia-06.md) trong chat ("Chốt, làm đi"). Mã lên bằng `Deploy hao` của PR [ThienThanhLogs/webdebit#799](https://github.com/ThienThanhLogs/webdebit/pull/799); bật cờ là đổi drop-in ngoài runbook, tự làm theo [`TU-LAM-01`](../decisions/tu-lam-01.md). Không đổi SQL, schema, quyền hay phân bổ: máy ghi bằng `apply_price_table` như nút "Điền giá theo bảng".

| Mục | Nội dung |
| --- | --- |
| Mã | `Deploy hao` (queue-checked, deploy) xanh; `/srv/v7/auto-releases/current` = `8895ea7`; `/healthz` 200 |
| Sao lưu | lượt `v7-backup-hourly` chạy tay xong 07:16 (Result=success), ngay trước khi bật cờ |
| Bản trước | `/srv/v7/backup-20261204-bang-gia-06/auto-sheet.conf.truoc` (700 root) |
| Đổi | drop-in `v7-ledger-api.service.d/auto-sheet.conf`: `WEBDEBIT_AUTO_SHEET=text,trips,road,ps` → `text,trips,road,ps,table`; `daemon-reload`, restart API 07:16 |
| Kiểm | `/healthz` `auto_flags` = `text,trips,road,ps,table`; máy canh chạy tay một lượt: không báo cờ, lưới an toàn khớp, `pending` 0 (vấn đề duy nhất là máy Zalo chưa mở, có từ trước) |
| Rollback | `sudo cp /srv/v7/backup-20261204-bang-gia-06/auto-sheet.conf.truoc /etc/systemd/system/v7-ledger-api.service.d/auto-sheet.conf && sudo systemctl daemon-reload && sudo systemctl restart v7-ledger-api.service`. Giá máy đã điền giữ nguyên; sửa từng chuyến ở ô giá như sửa tay |

## Số đo (chỉ đọc, `BEGIN READ ONLY`, chỉ số đếm)

- Trước khi bật: 5 sổ có bảng giá; 18 chuyến `ready` (chưa giá, tháng mở, bảng tra ra giá) ở 3 sổ: 13 chuyến tháng 11 ở 1 sổ (tháng 11 đang mở tạm tới 15/12 theo [`WEB-CHINH-01`](../decisions/web-chinh-01.md)), 5 chuyến tháng 12 ở 3 sổ. 2 chuyến chưa giá ở tháng mở mà bảng không tra ra, máy để trống.
- Lượt nền đầu tiên ngay sau restart (07:17): 3 lệnh `price_table_apply`, người làm `may-theo-bang-gia`, 18 chuyến; journal không có dòng lỗi "điền giá theo bảng".
- Sau: chuyến `ready` 18 → 0. Tổng còn nợ của mọi sổ tăng **đúng bằng** tổng giá bảng (đơn giá + phụ phí) của 18 chuyến đo trước khi bật: khớp.
