-- Hoàn tác TONG-NO-THANG-01: bỏ hàm đọc tổng nợ cuối tháng. Không dữ liệu nào phụ thuộc. Lùi DB thì lùi code cùng lúc.
BEGIN;
SET LOCAL ROLE sokhach_owner;
DROP FUNCTION IF EXISTS sokhach.get_month_end_totals(date,date);
RESET ROLE;
COMMIT;
