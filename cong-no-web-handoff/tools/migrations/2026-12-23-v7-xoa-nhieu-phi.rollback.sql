-- Hoàn tác XOA-PHI-MOT-LENH-01: bỏ hàm xóa nhiều khoản. Không dữ liệu nào phụ thuộc: khoản đã xóa là sự kiện void_trip_fee như
-- xóa riêng. Lùi DB thì lùi code cùng lúc (trang gọi hàm này cho mọi lần xóa phụ phí).
BEGIN;
SET LOCAL ROLE sokhach_owner;
DROP FUNCTION IF EXISTS sokhach.void_trip_fees(bigint,bigint,text,jsonb);
RESET ROLE;
COMMIT;
