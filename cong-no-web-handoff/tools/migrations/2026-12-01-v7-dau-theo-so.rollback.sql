-- Hoàn tác HIEU-NANG-03: bỏ hàm dấu theo sổ. Không dữ liệu nào phụ thuộc; API khi đó tự dùng dấu chung (get_read_stamp).
BEGIN;
SET LOCAL ROLE sokhach_owner;
DROP FUNCTION IF EXISTS sokhach.get_ledger_stamp(bigint);
RESET ROLE;
COMMIT;
