# Đợt 2 gỡ mã theo Sheet sổ nợ lên hao, kiểm sau triển khai (10–11/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` qua `Deploy hao` ngày 10/12/2026.** Mã ở ThienThanhLogs/webdebit#962 (`3bb8f613`, merge 22:50 giờ VN),
theo mục "Gỡ đối soát theo Sheet sổ nợ (đợt 2 …)" của [runbook](../v7-deploy-runbook.md) và đợt 2 của
[gỡ mã theo Sheet sổ nợ](../../specs/go-ma-theo-sheet-so-no.md). Người dùng nhắn "Merge #962" sau khi chủ sổ rà xong P2
([kết luận](2026-12-10-audit-chuyen-han-thang-11.md)). Không đổi DB, unit, drop-in hay file nào trên `hao` ngoài release; chỉ chạy tay
một lượt job có sẵn. Phiên điều phối đã lưu trữ, không phiên nào khác đang ghi `hao`.

## Lên máy

- `Deploy hao` của `3bb8f613`: lượt push có job `deploy` bỏ qua, lượt `workflow_run` có `deploy` thành công. API khởi động lại 22:58
  giờ VN.
- Sau đó main có #970 (`d842a375`, Sổ khách, không đụng đợt 2); API khởi động lại 23:54. Release `current` lúc kiểm là `d842a375`.

## Kiểm (chỉ đọc, trừ lượt chạy tay ở mục 4)

| Mục | Kết quả |
| --- | --- |
| 1. Release | Không còn `v7_reconcile_auto.py`, `v7_sheet_log.py`, `v7_cutover_audit.py`, `v7_sheet_fix.py`. Nạp `v7_booking_web_hourly` từ release bằng `python3 -I`: được, không kéo theo module đã gỡ, `v7_load_real_copy` hay `v7_price_snapshot` |
| 2. Máy canh | Chạy mã của release hiện hành. Lượt 23:02, 23:17, 23:32, 23:47 giờ VN (sau khi API lên mã mới): `"ok": true`, `problems` rỗng, 6 check; lưới an toàn 256 sổ, catalog khớp |
| 3. Ba trang qua 8443 | Sổ khách, Việc cần làm, Máy chạy trả 200, không lỗi JS (trình duyệt ẩn). Việc cần làm: không còn tab, bảng đối chiếu, khối Sheet cần sửa, nút giải thích; còn bảng 41 sổ còn việc. Máy chạy: không còn văn phòng, lượt đối soát, diễn tập, nút "Sheet sổ nợ"; Kiểm sổ với booking có 8 nhóm |
| 3b. API | `/api/v7/machine/booking` chỉ có `web_check`; `/api/v7/machine/summary` có 5 khóa (`day`, `jobs`, `debt_sheet_off`, `zalo`, `thu_chi_anh_tuan`); `/api/v7/machine` không còn `run`, `runs` |
| 4. Lượt so booking | Timer chỉ chạy 7–22 giờ, lượt kế 07:05 ngày 11/12. Chạy tay `systemctl start v7-reconcile-auto.service` 00:00:30–00:01:06 giờ VN ngày 11/12: `Result=success`, mã thoát 0, journal `"ok": true`, `"mode": "booking-only"`. `booking-web.json` có `checked_at` mới; bảy nhóm đếm như lượt 22:05; chuyến booking và chuyến đã có trên web cùng tăng 5 (chuyến nhập giữa hai lượt) |

Không ghi DB nên không lấy dấu vân tay số dư.

## Còn mở

- Unit gốc `v7-reconcile-auto.service` vẫn ghi `ExecStart` cũ trỏ `v7_reconcile_auto.py`; drop-in `60-booking-only.conf` từ đợt 1 đè
  nên không chạy. Để nguyên tới khi có việc đổi unit.
- File cũ trong `/var/lib/webdebit-sheet-sync/` (`reconcile*.json*`, `booking-check.json`, `reconcile-run*`) để nguyên, không ai đọc.
