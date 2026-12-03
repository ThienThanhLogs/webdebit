-- Hoàn tác NUT-XOA-DONG-02: bỏ hai hàm xóa nhiều dòng và tính thử. Không dữ liệu nào phụ thuộc: các dòng đã xóa bằng
-- delete_rows là sự kiện của delete_trip, delete_legacy_trip, delete_month_adjustment như xóa riêng. Lùi DB thì lùi code cùng lúc.
BEGIN;
SET LOCAL ROLE sokhach_owner;
DROP FUNCTION IF EXISTS sokhach.preview_delete_rows(bigint,bigint,text,jsonb);
DROP FUNCTION IF EXISTS sokhach.delete_rows(bigint,bigint,text,jsonb);
RESET ROLE;
COMMIT;
