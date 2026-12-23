-- Hoàn tác GHI-CHU-CHUYEN-01: bỏ lệnh ghi, hàm đọc và bảng ghi chú. DỪNG với CELL_NOTES_IN_USE khi đã có ghi chú: bỏ bảng là mất chữ người
-- dùng gõ; khi đó chỉ lùi code (bảng nằm yên, không hàm tiền nào đọc) hoặc chép bảng ra trước rồi hỏi người dùng. Dòng Lịch sử vẫn còn.
-- Lùi DB thì lùi code web cùng lúc. Chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

DO $$ DECLARE v_used boolean:=false; BEGIN
 IF to_regclass('sokhach.cell_note_rev') IS NOT NULL THEN
   EXECUTE 'SELECT EXISTS(SELECT 1 FROM sokhach.cell_note_rev)' INTO v_used;
 END IF;
 IF v_used THEN RAISE EXCEPTION 'CELL_NOTES_IN_USE'; END IF;
END $$;
DROP FUNCTION IF EXISTS sokhach.set_cell_note(bigint,bigint,text,jsonb,text,text);
DROP FUNCTION IF EXISTS sokhach.get_cell_notes(bigint);
DROP TABLE IF EXISTS sokhach.cell_note_rev;

RESET ROLE;
COMMIT;
