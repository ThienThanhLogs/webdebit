-- Hoàn tác MIGRATION-GHI: bỏ bảng ghi migration. Mất các dòng đã ghi (cả dòng ghi bù); web và loader không dùng bảng này.
BEGIN;
SET LOCAL ROLE sokhach_owner;
DROP TABLE IF EXISTS sokhach.schema_migration;
RESET ROLE;
COMMIT;
