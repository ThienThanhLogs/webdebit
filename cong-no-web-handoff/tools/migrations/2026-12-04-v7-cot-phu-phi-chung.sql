-- COT-PHU-PHI-02 (4/12/2026, người dùng chốt bản C): mọi sổ dùng chung một bộ cột phụ phí, lưu ở fee_type.default_position
-- (bắt đầu từ bảy cột mặc định của COT-PHU-PHI-01). Dời, ẩn, thêm cột trên Sổ khách bằng set_fee_columns (Lịch sử ở fee_type_audit);
-- ngừng dùng một loại thì bỏ cột của nó; trang Quản trị › Loại phụ phí đọc get_fee_type_overview. Bỏ set_book_fee_columns.
-- book_fee_column thôi đọc, giữ nguyên để hoàn tác. Chỉ đổi cách hiện: không đổi bảng, dòng phụ phí, tiền hay version sổ.
-- Không tăng schema_level (như dau-theo-so): bộ đếm hàm của release bắt được DB thiếu hàm. Chạy sau
-- 2026-12-03-v7-xoa-nhieu-dong.sql; chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

-- Bộ chung chỉ gồm loại đang dùng, không phải loại hệ thống (cùng điều kiện set_fee_columns kiểm).
UPDATE sokhach.fee_type SET default_position=NULL
 WHERE default_position IS NOT NULL AND (NOT active OR system_key IS NOT NULL);

-- COT-PHU-PHI-02 (4/12/2026): mọi sổ dùng chung một bộ cột phụ phí, lưu ở fee_type.default_position; book_fee_column thôi đọc.
-- Giữ tham số mã sổ để get_ledger không đổi; vị trí đánh lại 1..n.
CREATE OR REPLACE FUNCTION sokhach._fee_columns(p_customer bigint) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sokhach,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('fee_type_id',c.id,'position',c.n) ORDER BY c.n),'[]')
 FROM (SELECT f.id,row_number() OVER (ORDER BY f.default_position) n FROM sokhach.fee_type f
        WHERE f.default_position IS NOT NULL) c
$$;

CREATE OR REPLACE FUNCTION sokhach._change_fee_type(p_key text,p_command text,p_id bigint,p_value text,p_kind text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb:=jsonb_build_object('command',p_command,'id',p_id,'value',p_value,'kind',p_kind);
 v_saved sokhach.fee_type_audit%ROWTYPE; v_old sokhach.fee_type%ROWTYPE; v_new sokhach.fee_type%ROWTYPE;
BEGIN
 PERFORM sokhach._actor();
 IF p_key IS NULL OR btrim(p_key)='' OR length(p_key)>128 THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 -- Serializes both key claims and name uniqueness across add/rename/update.
 PERFORM pg_advisory_xact_lock(771029);
 SELECT * INTO v_saved FROM sokhach.fee_type_audit WHERE idempotency_key=p_key;
 IF FOUND THEN
   IF v_saved.payload IS DISTINCT FROM v_payload THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
   RETURN v_saved.after_value;
 END IF;
 IF p_command<>'add_fee_type' THEN
   SELECT * INTO v_old FROM sokhach.fee_type WHERE id=p_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'FEE_TYPE_INACTIVE'; END IF;
   IF v_old.system_key IS NOT NULL THEN RAISE EXCEPTION 'FEE_TYPE_SYSTEM'; END IF;
 END IF;
 IF p_command IN ('add_fee_type','rename_fee_type') AND
   (p_value IS NULL OR btrim(p_value)='' OR length(p_value)>200) THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 IF p_command IN ('add_fee_type','set_fee_type_kind') AND
   (p_kind IS NULL OR p_kind NOT IN ('service','pass_through')) THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 CASE p_command
 WHEN 'add_fee_type' THEN
   INSERT INTO sokhach.fee_type(name,kind,sign,sort) SELECT btrim(p_value),p_kind,'positive',coalesce(max(sort),0)+1
     FROM sokhach.fee_type RETURNING * INTO v_new;
 WHEN 'rename_fee_type' THEN UPDATE sokhach.fee_type SET name=btrim(p_value) WHERE id=p_id RETURNING * INTO v_new;
 WHEN 'set_fee_type_kind' THEN UPDATE sokhach.fee_type SET kind=p_kind WHERE id=p_id RETURNING * INTO v_new;
 WHEN 'set_fee_type_active' THEN
   IF p_value IS NULL OR p_value NOT IN ('true','false') THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
   -- COT-PHU-PHI-02: ngừng dùng thì bỏ cột của loại khỏi bộ cột chung; dùng lại không tự thêm cột.
   UPDATE sokhach.fee_type SET active=p_value::boolean,default_position=CASE WHEN p_value::boolean THEN default_position END
    WHERE id=p_id RETURNING * INTO v_new;
 ELSE RAISE EXCEPTION 'INVALID_COMMAND'; END CASE;
 INSERT INTO sokhach.fee_type_audit(fee_type_id,actor,payload,before_value,after_value,idempotency_key)
 VALUES(v_new.id,sokhach._actor(),v_payload,coalesce(to_jsonb(v_old),'{}'),to_jsonb(v_new),p_key);
 RETURN to_jsonb(v_new);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'FEE_TYPE_DUPLICATE';
END $$;

-- COT-PHU-PHI-02 (4/12/2026): đổi bộ cột phụ phí chung của mọi sổ (dời, ẩn, thêm trên tiêu đề cột Sổ khách). Không phải lệnh
-- của một sổ: không có version sổ, không ghi event sổ; Lịch sử ở fee_type_audit (fee_type_id NULL) như danh mục, cùng khóa
-- tư vấn. expected_fee_type_ids là bộ người gửi đang thấy: bộ đã khác thì không ghi (hai người cùng đổi). Chỉ đổi cách hiện.
CREATE OR REPLACE FUNCTION sokhach.set_fee_columns(idempotency_key text,expected_fee_type_ids jsonb,fee_type_ids jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb:=jsonb_build_object('command','set_fee_columns','expected',expected_fee_type_ids,'fee_type_ids',fee_type_ids);
 v_saved sokhach.fee_type_audit%ROWTYPE; v_before jsonb; v_type jsonb; v_seen bigint[]:='{}';
BEGIN
 PERFORM sokhach._actor();
 IF idempotency_key IS NULL OR btrim(idempotency_key)='' OR length(idempotency_key)>128
   OR jsonb_typeof(expected_fee_type_ids) IS DISTINCT FROM 'array' OR jsonb_typeof(fee_type_ids) IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 PERFORM pg_advisory_xact_lock(771029);
 SELECT * INTO v_saved FROM sokhach.fee_type_audit a WHERE a.idempotency_key=set_fee_columns.idempotency_key;
 IF FOUND THEN
   IF v_saved.payload IS DISTINCT FROM v_payload THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
   RETURN v_saved.after_value;
 END IF;
 SELECT coalesce(jsonb_agg(f.id ORDER BY f.default_position),'[]') INTO v_before
   FROM sokhach.fee_type f WHERE f.default_position IS NOT NULL;
 IF v_before<>expected_fee_type_ids THEN RAISE EXCEPTION 'FEE_COLUMNS_CHANGED'; END IF;
 FOR v_type IN SELECT x FROM jsonb_array_elements(fee_type_ids) x LOOP
   IF jsonb_typeof(v_type)<>'number' OR v_type::text !~ '^[1-9][0-9]*$' OR v_type::text::bigint=ANY(v_seen)
   THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
   PERFORM 1 FROM sokhach.fee_type f WHERE f.id=v_type::text::bigint AND f.active AND f.system_key IS NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'FEE_TYPE_INACTIVE'; END IF;
   v_seen:=array_append(v_seen,v_type::text::bigint);
 END LOOP;
 IF v_before=fee_type_ids THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
 -- UNIQUE(default_position) kiểm từng dòng: xóa hết rồi đặt lại.
 UPDATE sokhach.fee_type f SET default_position=NULL WHERE f.default_position IS NOT NULL;
 UPDATE sokhach.fee_type f SET default_position=a.n
   FROM jsonb_array_elements(fee_type_ids) WITH ORDINALITY a(x,n) WHERE f.id=a.x::text::bigint;
 INSERT INTO sokhach.fee_type_audit(fee_type_id,actor,payload,before_value,after_value,idempotency_key)
 VALUES(NULL,sokhach._actor(),v_payload,jsonb_build_object('fee_columns',v_before),
   jsonb_build_object('fee_columns',fee_type_ids),set_fee_columns.idempotency_key);
 RETURN jsonb_build_object('fee_columns',fee_type_ids);
EXCEPTION WHEN numeric_value_out_of_range THEN RAISE EXCEPTION 'INVALID_COMMAND';
END $$;

-- COT-PHU-PHI-02: trang Quản trị › Loại phụ phí. Danh mục kèm số chuyến (web và dòng sổ gốc) và số sổ có khoản chưa hủy của
-- từng loại, cùng 50 lần đổi danh mục hay bộ cột gần nhất (events, để API gắn tên người làm như Lịch sử sổ). Chỉ đọc.
CREATE OR REPLACE FUNCTION sokhach.get_fee_type_overview() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
BEGIN
 PERFORM sokhach._actor();
 RETURN jsonb_build_object(
   'fee_types',(SELECT coalesce(jsonb_agg((to_jsonb(f)-'name_key')
                  ||jsonb_build_object('trips',coalesce(u.trips,0),'books',coalesce(u.books,0)) ORDER BY f.sort,f.id),'[]')
     FROM sokhach.fee_type f
     LEFT JOIN (SELECT l.fee_type_id,count(DISTINCT (l.trip_id,l.legacy_row_id)) trips,count(DISTINCT l.customer_id) books
       FROM sokhach.trip_fee_line l WHERE l.voided_by_event IS NULL GROUP BY l.fee_type_id) u ON u.fee_type_id=f.id),
   'events',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'at',a.at,'actor',a.actor,'fee_type_id',a.fee_type_id,
                  'payload',a.payload,'before',a.before_value,'after',a.after_value) ORDER BY a.id DESC),'[]')
     FROM (SELECT * FROM sokhach.fee_type_audit ORDER BY id DESC LIMIT 50) a));
END $$;

DROP FUNCTION IF EXISTS sokhach.set_book_fee_columns(bigint,bigint,text,jsonb);

REVOKE ALL ON FUNCTION sokhach._fee_columns(bigint) FROM PUBLIC,sokhach_app,sokhach_reader;
REVOKE ALL ON FUNCTION sokhach._change_fee_type(text,text,bigint,text,text) FROM PUBLIC,sokhach_app,sokhach_reader;
REVOKE ALL ON FUNCTION sokhach.set_fee_columns(text,jsonb,jsonb) FROM PUBLIC,sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.set_fee_columns(text,jsonb,jsonb) TO sokhach_app;
REVOKE ALL ON FUNCTION sokhach.get_fee_type_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sokhach.get_fee_type_overview() TO sokhach_app,sokhach_reader;

RESET ROLE;
COMMIT;
