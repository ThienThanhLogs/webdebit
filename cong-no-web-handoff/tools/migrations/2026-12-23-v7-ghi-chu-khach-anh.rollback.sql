-- Hoàn tác ảnh của giấy nhớ (GHI-CHU-KHACH-01). DỪNG với MARK_IMAGES_IN_USE khi đã có ảnh: bỏ bảng là mất ảnh người dùng dán; khi đó chỉ lùi
-- code (bảng nằm yên, không hàm tiền nào đọc) hoặc chép bảng ra trước rồi hỏi người dùng. Lùi DB thì lùi code web cùng lúc. Chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

DO $$ DECLARE v_used boolean:=false; BEGIN
 IF to_regclass('sokhach.mark_image') IS NOT NULL THEN
   EXECUTE 'SELECT EXISTS(SELECT 1 FROM sokhach.mark_image)' INTO v_used;
 END IF;
 IF v_used THEN RAISE EXCEPTION 'MARK_IMAGES_IN_USE'; END IF;
END $$;
CREATE OR REPLACE FUNCTION sokhach._mark_json(m sokhach.contact_mark, p_today date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_status text; v_paid bigint; v_pid text;
BEGIN
 IF m.cancelled_at IS NOT NULL THEN v_status:='cancelled';
 ELSIF m.kind='promise' THEN
   SELECT coalesce(sum(r.amount_vnd),0) INTO v_paid FROM sokhach.receipt r
     WHERE r.customer_id=m.customer_id AND r.voided_on IS NULL AND r.date BETWEEN m.created_on AND m.on_date;
   v_status:=CASE WHEN v_paid>=m.amount_vnd THEN 'kept' WHEN p_today>m.on_date THEN 'missed' ELSE 'pending' END;
 ELSIF m.kind='paid_claim' THEN
   SELECT r.pid INTO v_pid FROM sokhach.receipt r
     WHERE r.customer_id=m.customer_id AND r.voided_on IS NULL AND r.amount_vnd=m.amount_vnd
       AND r.date BETWEEN m.on_date-3 AND m.on_date+7 ORDER BY r.date,r.pid LIMIT 1;
   v_status:=CASE WHEN v_pid IS NOT NULL THEN 'received' WHEN p_today>m.on_date+3 THEN 'not_seen' ELSE 'waiting' END;
 END IF;
 RETURN jsonb_build_object('id',m.id,'customer_id',m.customer_id,'kind',m.kind,'amount_vnd',m.amount_vnd::text,'on_date',m.on_date,
   'note',m.note,'conversation_id',m.conversation_id,'message_id',m.message_id,'message_at',m.message_at,
   'message_sender',m.message_sender,'message_excerpt',m.message_excerpt,'created_by',m.created_by,'created_at',m.created_at,
   'created_on',m.created_on,'cancelled_by',m.cancelled_by,'cancelled_at',m.cancelled_at,'cancel_reason',m.cancel_reason,
   'status',v_status,'paid_vnd',v_paid::text,'receipt_pid',v_pid);
END $$;
CREATE OR REPLACE FUNCTION sokhach.record_mark(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE
 v_today date := (clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
 v_kind text := p->>'kind'; v_customer bigint; v_amount bigint; v_on date; v_key text := p->>'idempotency_key';
 v_old sokhach.contact_mark; v_row sokhach.contact_mark;
BEGIN
 IF jsonb_typeof(p)<>'object' OR v_kind IS NULL OR v_kind NOT IN ('promise','paid_claim','note')
    OR jsonb_typeof(p->'customer_id')<>'number' OR v_key IS NULL OR btrim(v_key)='' THEN RAISE EXCEPTION 'INVALID_MARK'; END IF;
 v_customer:=(p->>'customer_id')::bigint;
 -- VND là chuỗi số nguyên dương như mọi lệnh tiền (số JSON cũng nhận); chữ lạ là INVALID_MARK, không lỗi ép kiểu.
 IF p->>'amount_vnd' IS NOT NULL THEN
   IF p->>'amount_vnd' !~ '^[1-9][0-9]{0,17}$' THEN RAISE EXCEPTION 'INVALID_MARK'; END IF;
   v_amount:=(p->>'amount_vnd')::bigint;
 END IF;
 IF p->>'on_date' IS NOT NULL AND p->>'on_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'INVALID_MARK'; END IF;
 IF p->>'on_date' IS NOT NULL THEN v_on:=(p->>'on_date')::date; END IF;
 SELECT * INTO v_old FROM sokhach.contact_mark m WHERE m.idempotency_key=v_key;
 IF FOUND THEN
   -- Bấm Lưu lặp (mất mạng rồi gửi lại): trả dấu đã ghi, không thêm dòng. Khóa dùng cho nội dung khác (khách, loại, tiền,
   -- ngày, ghi chú, tin gắn) thì từ chối, kể cả khi người dùng sửa ô sau lần gửi chưa rõ kết quả (audit 19/11/2026, A08).
   IF v_old.customer_id<>v_customer OR v_old.kind<>v_kind
      OR v_old.amount_vnd IS DISTINCT FROM v_amount OR v_old.on_date IS DISTINCT FROM v_on
      OR v_old.note IS DISTINCT FROM nullif(btrim(p->>'note'),'')
      OR v_old.conversation_id IS DISTINCT FROM p->>'conversation_id' OR v_old.message_id IS DISTINCT FROM p->>'message_id'
   THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
   RETURN sokhach._mark_json(v_old,v_today)||jsonb_build_object('replayed',true);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM sokhach.customer c WHERE c.id=v_customer) THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND'; END IF;
 IF v_kind='note' AND (v_amount IS NOT NULL OR v_on IS NOT NULL OR p->>'note' IS NULL OR btrim(p->>'note')='') THEN
   RAISE EXCEPTION 'INVALID_MARK'; END IF;
 IF v_kind<>'note' AND (v_amount IS NULL OR v_amount<=0 OR v_on IS NULL) THEN RAISE EXCEPTION 'INVALID_MARK'; END IF;
 -- Hứa trả hẹn từ hôm nay tới một năm; khách báo đã chuyển là chuyện đã xảy ra, không sau hôm nay (giờ VN).
 IF v_kind='promise' AND (v_on<v_today OR v_on>v_today+366) THEN RAISE EXCEPTION 'INVALID_MARK_DATE'; END IF;
 IF v_kind='paid_claim' AND (v_on>v_today OR v_on<v_today-366) THEN RAISE EXCEPTION 'INVALID_MARK_DATE'; END IF;
 IF p->>'message_id' IS NOT NULL AND p->>'conversation_id' IS NULL THEN RAISE EXCEPTION 'INVALID_MARK'; END IF;
 INSERT INTO sokhach.contact_mark(customer_id,kind,amount_vnd,on_date,note,conversation_id,message_id,message_at,
     message_sender,message_excerpt,idempotency_key,created_by,created_on)
   VALUES(v_customer,v_kind,v_amount,v_on,nullif(btrim(p->>'note'),''),p->>'conversation_id',p->>'message_id',
     (p->>'message_at')::timestamptz,p->>'message_sender',p->>'message_excerpt',v_key,sokhach._actor(),v_today)
   RETURNING * INTO v_row;
 RETURN sokhach._mark_json(v_row,v_today);
END $$;
DROP FUNCTION IF EXISTS sokhach.add_mark_image(bigint,text,bytea);
DROP FUNCTION IF EXISTS sokhach.get_mark_image(bigint,bigint);
ALTER TABLE sokhach.contact_mark DROP CONSTRAINT IF EXISTS contact_mark_check;
ALTER TABLE sokhach.contact_mark DROP CONSTRAINT IF EXISTS contact_mark_image_fkey;
ALTER TABLE sokhach.contact_mark DROP COLUMN IF EXISTS image_id;
ALTER TABLE sokhach.contact_mark ADD CONSTRAINT contact_mark_check CHECK ((kind = 'note' AND amount_vnd IS NULL AND on_date IS NULL AND note IS NOT NULL)
 OR (kind <> 'note' AND amount_vnd IS NOT NULL AND on_date IS NOT NULL));
DROP TABLE IF EXISTS sokhach.mark_image;

RESET ROLE;
COMMIT;
