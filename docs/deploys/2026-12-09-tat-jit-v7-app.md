# Tắt JIT cho role API của DB V7 trên hao (9/12/2026)

**ĐÃ CHẠY trên `hao` lúc 21:24:04 UTC ngày 8/12/2026 (04:24 giờ VN ngày 9/12)**. Phiên điều phối giao việc (bước 1 của việc 9,
sau báo cáo đo `psql` ngày 8/12/2026) và cho lượt ghi `hao`. Không restart PostgreSQL hay API. API mở kết nối mới cho mỗi lần gọi
`psql`, nên lệnh kế tiếp đã nhận cài đặt.

| Mục | Kết quả |
| --- | --- |
| Lệnh | `ALTER ROLE v7_app IN DATABASE webdebit_v7 SET jit = off;` (chạy bằng `postgres`, `ON_ERROR_STOP`) |
| Phạm vi | Chỉ role `v7_app` trong DB `webdebit_v7`. Unit API là unit duy nhất đăng nhập bằng role này (`--db-user v7_app`) |
| Không đổi | Dữ liệu, schema, hàm, quyền, cấu hình cụm. Loader, timer, sao lưu, checker chạy role khác nên vẫn bật JIT (`postgres` kiểm lại: `on`) |
| Ghi tiền | Không |
| Hoàn tác | `ALTER ROLE v7_app IN DATABASE webdebit_v7 RESET jit;` (lệnh kế tiếp của API nhận ngay) |

## Vì sao đặt cho role trong DB

- **Hẹp nhất mà vẫn có tác dụng.** `jit` là cài đặt của phiên. Hàm `SECURITY DEFINER` chạy dưới quyền `sokhach_owner` nhưng vẫn
  theo cài đặt của phiên, tức của role đăng nhập (`v7_app`).
- **Không đặt cả cụm** (`postgresql.conf`): cài đặt đó chạm DB legacy và app khác cùng máy.
- **Không đặt cả DB** (`ALTER DATABASE`): cài đặt đó chạm loader, sao lưu, checker. Chạm cũng không hại, nhưng chưa đo nên không đổi.
- **Thêm vào cách tắt theo từng hàm, không thay.** Trước đây `get_ledger` (MO-SO-NHANH-03) và `get_dashboard_debt` (HIEU-NANG-02)
  đã đặt `SET jit = off` trên chính hàm. Đặt cho role thì phủ cả các hàm còn lại như `get_dashboard` và `get_receivables_matrix`,
  không cần migration, và không mất khi một migration `CREATE OR REPLACE` hàm.
- **Bản sao lưu không mang cài đặt này.** `pg_dump -Fc` (không `--create`) và `pg_dumpall --globals-only` đều bỏ qua cài đặt role
  trong một DB. Đã thêm bước đặt lại vào [dựng lại hao](../rebuild-hao.md) (bước 15).

## Sao lưu trước khi đổi

Thư mục `/srv/v7/backup-20261209-tat-jit/` (700, root):

| File | Nội dung | SHA-256 |
| --- | --- | --- |
| `pg_db_role_setting-truoc.txt` | Hai dòng role chỉ đọc của DB legacy; chưa có dòng nào cho `v7_app` | `09d0de1d92320d14…` |
| `pg_db_role_setting-sau.txt` | Thêm `v7_app\|webdebit_v7\|jit=off` | `8d7bf838052d37fa…` |
| `jit-cum-truoc.txt` | `on` | `b6ac5bc39377e44e…` |

## Kiểm sau khi đổi

- Đúng đường API (`PsqlDirect`, user hệ điều hành `v7app`, `-U v7_app`, release đang chạy), kết nối mới: `v7_app|off`.
- `systemctl is-active v7-ledger-api`: `active`. `/healthz` 200. Journal API từ lúc đổi: 0 dòng `psql lỗi`, `DB_UNAVAILABLE` hay
  traceback.

## Số đo

Cách đo: chạy đúng chữ SQL của API (`v7_api_tables.SQL`, `begin_sql(consistent=True)`) qua `PsqlDirect` của release đang chạy,
dưới user `v7app`. Mỗi lần là một `psql` mới, chỉ đọc. Mỗi mục đo 5 lần, lấy p50, đơn vị ms. Xuất sổ đo 2 lần, đọc 255 sổ trong
một giao dịch như `run_snapshot`.

| Hàm / thao tác | Trước: JIT bật | Trước: JIT tắt trong phiên | Sau: theo cài đặt role |
| --- | --- | --- | --- |
| `get_dashboard` | 1434 | 624 | 608 |
| `get_receivables_matrix` | 1070 | 495 | 505 |
| `get_dashboard_debt` (đã tắt JIT theo hàm từ 18/11) | 682 | 681 | 684 |
| `get_month_customers` | 577 | 576 | 566 |
| `get_month_end_totals` | 372 | 405 | 353 |
| `list_customers` / `get_read_stamp` / `get_fee_types` | 24 / 65 / 15 | 24 / 64 / 15 | 26 / 66 / 15 |
| Sổ p50 / p90 / lớn nhất (`get_ledger`, đã tắt JIT theo hàm) | 85 / 188 / 789 | 85 / 187 / 751 | 90 / 183 / 739 |
| **Tổng quan nguội (4 GET song song)** | **2005** | **1125** | **1108** |
| Xuất sổ, 2 lần | 17869, 17536 | 16457, 16659 | 16597, 16673 |

- **Thời điểm đo.** Cột "trước" đo lúc 21:21 UTC. PostgreSQL đã chạy lại từ 20:21 UTC, khi unattended-upgrade khởi động lại nó.
  Lượt đo đầu lúc 20:51 UTC rơi vào lúc API dừng, nên đo lại; kết quả hai lượt giống nhau trong khoảng ±10%. Cột "sau" đo lúc
  21:24 UTC, không đặt gì trong phiên.
- **Kết quả không đổi.** Ở cột "trước", JSON trả về khi bật và khi tắt JIT giống hệt nhau ở mọi mục.
- **JIT không giúp hàm nào đo được.** Kể cả ma trận và xuất sổ, hai chỗ có thể được JIT giúp: xuất sổ còn nhanh hơn khoảng 5%.
- **Trang Tổng quan mở nguội nhanh hơn khoảng 0,9 giây.**

## CÒN MỞ

- **Gói cấu hình của sao lưu chưa chụp `pg_db_role_setting`.** Dựng lại máy hiện phải nhớ bước tay trong `rebuild-hao.md`. Muốn
  bỏ bước tay thì cho `v7_backup.py config` chụp thêm bảng này.
- **Loader và timer vẫn bật JIT.** Chưa đo xem JIT có làm chúng chậm không.
- **Không có quyết định riêng.** Đây là cấu hình vận hành, cùng loại với hai lần tắt JIT theo hàm (`specs/mo-so-nhanh-03.md`,
  `specs/hieu-nang-02.md`).
