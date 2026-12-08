-- Hoàn tác SUA-DC-THANG-01: bỏ hàm sửa điều chỉnh cả tháng. Không dữ liệu nào phụ thuộc: dòng đã sửa là sự kiện của
-- adjust_month và delete_month_adjustment như hai lệnh riêng. Lùi DB thì lùi code cùng lúc.
BEGIN;
SET LOCAL ROLE sokhach_owner;
DROP FUNCTION IF EXISTS sokhach.edit_month_adjustment(bigint,bigint,text,bigint,bigint,text);
RESET ROLE;
COMMIT;
