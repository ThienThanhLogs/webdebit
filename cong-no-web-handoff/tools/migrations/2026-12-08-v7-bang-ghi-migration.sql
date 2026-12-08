-- MIGRATION-GHI (8/12/2026): bảng ghi migration nào đã áp lên DB này. Trước bảng này DB không ghi file nào đã chạy, phải đọc nhật
-- ký deploy và so thân hàm. Mỗi dòng một file `YYYY-MM-DD-v7-*.sql`: SHA-256 của đúng file đã chạy, lúc áp, người áp, ghi chú.
-- Dòng `before_table` là file đã áp trước khi có bảng (ghi bù từ nhật ký, không chạy lại): không biết giờ áp nên applied_at trống,
-- sha256 là SHA của file trong repo lúc ghi bù. Lệnh ghi bảng là `cong-no-web-handoff/tools/v7_migrate.py` (chạy bằng postgres);
-- web và loader không đọc, không ghi bảng này nên không cấp quyền cho role nào và không nâng schema_level. Chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

CREATE TABLE IF NOT EXISTS sokhach.schema_migration (
    file_name text PRIMARY KEY,
    sha256 text NOT NULL,
    applied_at timestamptz,
    applied_by text NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    before_table boolean NOT NULL DEFAULT false,
    note text,
    CONSTRAINT schema_migration_file_name_check
        CHECK (file_name ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-v7-[a-z0-9][a-z0-9-]*[.]sql$' AND file_name !~ '[.]rollback[.]sql$'),
    CONSTRAINT schema_migration_sha256_check CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT schema_migration_applied_by_check CHECK (btrim(applied_by) <> '' AND char_length(applied_by) <= 100),
    CONSTRAINT schema_migration_note_check CHECK (note IS NULL OR char_length(note) <= 2000),
    CONSTRAINT schema_migration_applied_at_check CHECK (before_table = (applied_at IS NULL))
);
COMMENT ON TABLE sokhach.schema_migration IS 'MIGRATION-GHI: migration đã áp lên DB (file, SHA-256, lúc áp, người áp); before_table là file áp trước khi có bảng, ghi bù từ nhật ký. Chỉ v7_migrate.py ghi.';
REVOKE ALL ON TABLE sokhach.schema_migration FROM PUBLIC, sokhach_app, sokhach_reader;

COMMIT;
