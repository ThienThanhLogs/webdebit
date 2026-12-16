# Bỏ khóa tháng cho người dùng (BO-KHOA-THANG-01) lên hao (16/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 16:30–16:32 UTC ngày 16/12/2026 (23:30 giờ VN), ĐÃ KIỂM CHỨNG (bảng dưới).** Người dùng chốt trong
chat cùng ngày ("Đồng ý, bỏ khóa", [`BO-KHOA-THANG-01`](../decisions/bo-khoa-thang-01.md)). Claude làm theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và
[runbook](../v7-deploy-runbook.md#bỏ-khóa-tháng-cho-người-dùng-bo-khoa-thang-01--nâng-db-đang-có).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1053 (merge `52d91e79`); release tay lên bản thử rồi máy thật. Trước đó: `8cd5f8c6` |
| Vì sao làm tay | Diff có migration nên lượt `Deploy hao` đầu dừng ở cổng SQL, đúng thiết kế; lượt sau xanh vì `hao` đã chạy SHA này |
| Migration | `2026-12-16-v7-nguoi-qua-khoa-thang.sql`, SHA-256 `fccc268f6fca7522…`; chỉ thay thân bốn hàm |
| Kiểm trước | Mọi tên người làm không có `@` trong Lịch sử đều là máy hoặc công cụ; hai DB chỉ có file này "chưa áp" |
| Phiên khác | Không có phiên điều phối hay lượt `v7_migrate.py`, release nào đang chạy |

## Triển khai

- **Bản thử:** áp 143 ms, `CHECKER đạt`; release `kiểm sau deploy ĐẠT`.
- **DB thật:** `--dry-run` mã 0; sao lưu đọc lại được (dump SHA-256 `b7b64b04bb783c1f…`); áp 105 ms; `TỔNG KHÁCH trước/sau: trùng
  (257 sổ)`; `CHECKER đạt`. Chỉ đổi số dòng của bảng ghi migration.
- **Release máy thật:** `current` = `52d91e79`; API, bot Zalo, bot WeChat active; `/healthz` 200.
- **Hermes web:** cài lại từ commit merge để bot nhận luật mới. Hỏi thử "có phải mở khóa tháng mới sửa được không", bot trả lời không.
- **Sheet sổ tạm:** sửa một câu ở tab CÁCH GHI cho khớp [trang ghi tạm](../ghi-tam-khi-web-dung.md).

## Kiểm

| Kiểm | Kết quả |
| --- | --- |
| Web thật, 3 sổ ở tháng cũ đang khóa đối với máy (chặn mọi lệnh ghi) | Không còn ổ khóa hay câu "mở khóa tháng"; bấm ô đơn giá mở ô nhập, Esc đóng; không lỗi trang |
| Bản thử, sửa giá một chuyến tháng 11 rồi trả lại giá cũ | Hai lệnh 200; Lịch sử có người làm, trước và sau; cờ khóa không đổi |
| Cờ khóa của máy | Giữ nguyên, không thêm dòng mở/khóa nào |
| Journal API sau release | Không Traceback, không `MONTH_LOCKED` |

## Bằng chứng và rollback

- `/srv/v7/backup-20261216-bo-khoa-thang/` (dump ngay trước migration, log), thư mục 700 trên `hao`, ngoài Git.
- `2026-12-16-v7-nguoi-qua-khoa-thang.rollback.sql`; lùi DB thì lùi code cùng lúc, vì màn mới không có nút mở khóa.
