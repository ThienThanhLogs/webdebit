-- GHI-CHU-KHACH-01 (23/12/2026, người dùng: "cho chèn ảnh vô note luôn nha"): giấy nhớ của khách kèm được một ảnh. Ba phần:
-- (1) bảng mark_image: chỉ thêm dòng, một sổ không giữ hai bản của cùng một ảnh; cột contact_mark.image_id trỏ tới ảnh cùng sổ;
-- (2) lệnh add_mark_image và hàm đọc get_mark_image;
-- (3) record_mark nhận image_id cho dấu `note` (có chữ, có ảnh hoặc cả hai); _mark_json trả thêm image_id. Chữ ký hai hàm giữ nguyên.
-- Không đổi tiền, phân bổ, version sổ hay dấu nào đang có: image_id mới là NULL ở mọi dòng. Không tăng schema_level. Chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

CREATE TABLE IF NOT EXISTS sokhach.mark_image(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,customer_id bigint NOT NULL REFERENCES sokhach.customer(id),
 sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),content_type text NOT NULL CHECK(content_type IN('image/png','image/jpeg','image/webp')),
 data bytea NOT NULL CHECK(octet_length(data) BETWEEN 1 AND 2097152),created_by text NOT NULL CHECK(btrim(created_by)<>''),
 created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(id,customer_id),UNIQUE(customer_id,sha256));
ALTER TABLE sokhach.mark_image ALTER COLUMN data SET STORAGE EXTERNAL;
CREATE OR REPLACE TRIGGER mark_image_immutable BEFORE UPDATE OR DELETE ON sokhach.mark_image FOR EACH ROW EXECUTE FUNCTION sokhach.reject_immutable_change();
ALTER TABLE sokhach.contact_mark ADD COLUMN IF NOT EXISTS image_id bigint;
ALTER TABLE sokhach.contact_mark DROP CONSTRAINT IF EXISTS contact_mark_image_fkey;
ALTER TABLE sokhach.contact_mark ADD CONSTRAINT contact_mark_image_fkey FOREIGN KEY(image_id,customer_id) REFERENCES sokhach.mark_image(id,customer_id);
ALTER TABLE sokhach.contact_mark DROP CONSTRAINT IF EXISTS contact_mark_check;
ALTER TABLE sokhach.contact_mark ADD CONSTRAINT contact_mark_check CHECK((kind='note' AND amount_vnd IS NULL AND on_date IS NULL AND (note IS NOT NULL OR image_id IS NOT NULL))
 OR (kind<>'note' AND amount_vnd IS NOT NULL AND on_date IS NOT NULL AND image_id IS NULL));
REVOKE ALL ON TABLE sokhach.mark_image FROM PUBLIC,sokhach_app,sokhach_reader;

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
   'image_id',m.image_id,'status',v_status,'paid_vnd',v_paid::text,'receipt_pid',v_pid);
END $$;
CREATE OR REPLACE FUNCTION sokhach.record_mark(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE
 v_today date := (clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
 v_kind text := p->>'kind'; v_customer bigint; v_amount bigint; v_on date; v_image bigint; v_key text := p->>'idempotency_key';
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
 IF p->>'image_id' IS NOT NULL THEN   -- GHI-CHU-KHACH-01: ảnh của giấy nhớ
   IF v_kind<>'note' OR p->>'image_id' !~ '^[1-9][0-9]{0,17}$' THEN RAISE EXCEPTION 'INVALID_MARK'; END IF;
   v_image:=(p->>'image_id')::bigint;
 END IF;
 SELECT * INTO v_old FROM sokhach.contact_mark m WHERE m.idempotency_key=v_key;
 IF FOUND THEN
   -- Bấm Lưu lặp (mất mạng rồi gửi lại): trả dấu đã ghi, không thêm dòng. Khóa dùng cho nội dung khác (khách, loại, tiền,
   -- ngày, ghi chú, tin gắn) thì từ chối, kể cả khi người dùng sửa ô sau lần gửi chưa rõ kết quả (audit 19/11/2026, A08).
   IF v_old.customer_id<>v_customer OR v_old.kind<>v_kind
      OR v_old.amount_vnd IS DISTINCT FROM v_amount OR v_old.on_date IS DISTINCT FROM v_on
      OR v_old.note IS DISTINCT FROM nullif(btrim(p->>'note'),'') OR v_old.image_id IS DISTINCT FROM v_image
      OR v_old.conversation_id IS DISTINCT FROM p->>'conversation_id' OR v_old.message_id IS DISTINCT FROM p->>'message_id'
   THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
   RETURN sokhach._mark_json(v_old,v_today)||jsonb_build_object('replayed',true);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM sokhach.customer c WHERE c.id=v_customer) THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND'; END IF;
 IF v_kind='note' AND (v_amount IS NOT NULL OR v_on IS NOT NULL OR (v_image IS NULL AND nullif(btrim(p->>'note'),'') IS NULL)) THEN
   RAISE EXCEPTION 'INVALID_MARK'; END IF;
 IF v_image IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sokhach.mark_image i WHERE i.id=v_image AND i.customer_id=v_customer) THEN
   RAISE EXCEPTION 'IMAGE_NOT_FOUND'; END IF;
 IF v_kind<>'note' AND (v_amount IS NULL OR v_amount<=0 OR v_on IS NULL) THEN RAISE EXCEPTION 'INVALID_MARK'; END IF;
 -- Hứa trả hẹn từ hôm nay tới một năm; khách báo đã chuyển là chuyện đã xảy ra, không sau hôm nay (giờ VN).
 IF v_kind='promise' AND (v_on<v_today OR v_on>v_today+366) THEN RAISE EXCEPTION 'INVALID_MARK_DATE'; END IF;
 IF v_kind='paid_claim' AND (v_on>v_today OR v_on<v_today-366) THEN RAISE EXCEPTION 'INVALID_MARK_DATE'; END IF;
 IF p->>'message_id' IS NOT NULL AND p->>'conversation_id' IS NULL THEN RAISE EXCEPTION 'INVALID_MARK'; END IF;
 INSERT INTO sokhach.contact_mark(customer_id,kind,amount_vnd,on_date,note,conversation_id,message_id,message_at,
     message_sender,message_excerpt,idempotency_key,created_by,created_on,image_id)
   VALUES(v_customer,v_kind,v_amount,v_on,nullif(btrim(p->>'note'),''),p->>'conversation_id',p->>'message_id',
     (p->>'message_at')::timestamptz,p->>'message_sender',p->>'message_excerpt',v_key,sokhach._actor(),v_today,v_image)
   RETURNING * INTO v_row;
 RETURN sokhach._mark_json(v_row,v_today);
END $$;

-- GHI-CHU-KHACH-01: lưu ảnh của giấy nhớ, trả mã ảnh để record_mark gắn. Dán lại đúng ảnh cũ của sổ đó thì trả mã cũ, nên gửi lại khi mạng rớt
-- không thêm dòng. Kiểm byte đầu và cỡ như ảnh phiếu thu.
CREATE OR REPLACE FUNCTION sokhach.add_mark_image(p_customer bigint, p_content_type text, p_data bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_actor text:=sokhach._actor(); v_sha text; v_id bigint;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM sokhach.customer c WHERE c.id=p_customer) THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND'; END IF;
 IF NOT coalesce(CASE p_content_type
     WHEN 'image/png' THEN substring(p_data FROM 1 FOR 8)='\x89504e470d0a1a0a'::bytea
     WHEN 'image/jpeg' THEN substring(p_data FROM 1 FOR 3)='\xffd8ff'::bytea
     WHEN 'image/webp' THEN substring(p_data FROM 1 FOR 4)='\x52494646'::bytea AND substring(p_data FROM 9 FOR 4)='\x57454250'::bytea
   END,false) THEN RAISE EXCEPTION 'IMAGE_INVALID'; END IF;
 IF octet_length(p_data)>2097152 THEN RAISE EXCEPTION 'IMAGE_TOO_LARGE'; END IF;
 v_sha:=encode(sha256(p_data),'hex');
 INSERT INTO sokhach.mark_image(customer_id,sha256,content_type,data,created_by) VALUES(p_customer,v_sha,p_content_type,p_data,v_actor)
   ON CONFLICT (customer_id,sha256) DO NOTHING RETURNING id INTO v_id;
 IF v_id IS NULL THEN SELECT i.id INTO STRICT v_id FROM sokhach.mark_image i WHERE i.customer_id=p_customer AND i.sha256=v_sha; END IF;
 RETURN jsonb_build_object('image_id',v_id);
END $$;
CREATE OR REPLACE FUNCTION sokhach.get_mark_image(p_customer bigint, p_image bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v jsonb;
BEGIN
 PERFORM sokhach._actor();
 SELECT jsonb_build_object('id',i.id,'content_type',i.content_type,'data_base64',translate(encode(i.data,'base64'),E'\n',''))
   INTO v FROM sokhach.mark_image i WHERE i.id=p_image AND i.customer_id=p_customer;
 IF v IS NULL THEN RAISE EXCEPTION 'IMAGE_NOT_FOUND'; END IF;
 RETURN v;
END $$;

REVOKE ALL ON FUNCTION sokhach.add_mark_image(bigint,text,bytea), sokhach.get_mark_image(bigint,bigint) FROM PUBLIC,sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.add_mark_image(bigint,text,bytea) TO sokhach_app;
GRANT EXECUTE ON FUNCTION sokhach.get_mark_image(bigint,bigint) TO sokhach_app;  -- ảnh người dùng dán, không cấp reader

RESET ROLE;
COMMIT;
