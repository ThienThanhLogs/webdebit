-- COT-PHU-PHI-03 (4/12/2026, người dùng chốt trong chat): "+ Cột phí" trên Sổ khách chỉ thêm cột cho sổ đang mở. Sau bộ cột chung
-- (fee_type.default_position, COT-PHU-PHI-02) là cột riêng của sổ, lưu ở book_fee_column (loại đang dùng, không phải loại hệ
-- thống, không có trong bộ chung). Thay _fee_columns (trả thêm cột riêng, đánh dấu "book"), _change_fee_type (ngừng dùng bỏ cả
-- cột riêng), set_fee_columns (loại rời bộ chung thì bỏ dòng book_fee_column của nó), get_fee_type_overview (own_books); trả lại
-- set_book_fee_columns với nghĩa mới (danh sách cột riêng của một sổ, lệnh sổ có version, ghi Lịch sử sổ).
-- Dữ liệu: bỏ dòng book_fee_column của loại từng ở bộ chung mà nay không còn (bản chép bộ cột mặc định khi tạo sổ, sổ không chọn
-- riêng; không bỏ thì hiện lại thành cột riêng ở gần hết sổ). Dòng của loại đang ở bộ chung để nguyên (không đọc); dòng còn lại
-- là cột riêng có trước COT-PHU-PHI-02 và hiện lại ở đúng sổ đó. Không đổi khoản phụ phí, tiền hay version sổ. Không tăng
-- schema_level. Chạy sau 2026-12-04-v7-cot-phu-phi-chung.sql; chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

-- Chỉ dọn khi lệnh cột riêng chưa có (lần đầu sau COT-PHU-PHI-02, bản đó bỏ lệnh): chạy lại sau khi đã áp thì không bỏ cột riêng
-- sổ đã chọn. Loại từng ở bộ chung: có trong bộ trước hay bộ sau của một lần đổi bộ chung, hoặc có vị trí cột trước một lần sửa
-- danh mục (ngừng dùng khi đang có cột).
DO $$
BEGIN
 IF to_regprocedure('sokhach.set_book_fee_columns(bigint,bigint,text,jsonb)') IS NULL THEN
   WITH ever AS (
     SELECT (x::text)::bigint id FROM sokhach.fee_type_audit a, jsonb_array_elements(a.before_value->'fee_columns') x
      WHERE a.fee_type_id IS NULL AND jsonb_typeof(a.before_value->'fee_columns')='array'
     UNION SELECT (x::text)::bigint FROM sokhach.fee_type_audit a, jsonb_array_elements(a.after_value->'fee_columns') x
      WHERE a.fee_type_id IS NULL AND jsonb_typeof(a.after_value->'fee_columns')='array'
     UNION SELECT a.fee_type_id FROM sokhach.fee_type_audit a WHERE a.before_value->>'default_position' IS NOT NULL)
   DELETE FROM sokhach.book_fee_column b USING sokhach.fee_type f
    WHERE f.id=b.fee_type_id AND f.default_position IS NULL AND b.fee_type_id IN (SELECT e.id FROM ever e);
 END IF;
END $$;

CREATE OR REPLACE FUNCTION sokhach._fee_columns(p_customer bigint) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sokhach,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('fee_type_id',c.id,'position',c.n)
          ||CASE WHEN c.own THEN '{"book":true}'::jsonb ELSE '{}'::jsonb END ORDER BY c.n),'[]')
 FROM (SELECT x.id,x.own,row_number() OVER (ORDER BY x.own,x.pos) n
         FROM (SELECT f.id,false own,f.default_position pos FROM sokhach.fee_type f WHERE f.default_position IS NOT NULL
               UNION ALL
               SELECT b.fee_type_id,true,b.position FROM sokhach.book_fee_column b JOIN sokhach.fee_type f ON f.id=b.fee_type_id
                WHERE b.customer_id=p_customer AND f.default_position IS NULL AND f.active AND f.system_key IS NULL) x) c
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
   -- COT-PHU-PHI-02: ngừng dùng thì bỏ cột của loại khỏi bộ cột chung; COT-PHU-PHI-03: và cột riêng của nó ở mọi sổ.
   -- Dùng lại không tự thêm cột nào.
   UPDATE sokhach.fee_type SET active=p_value::boolean,default_position=CASE WHEN p_value::boolean THEN default_position END
    WHERE id=p_id RETURNING * INTO v_new;
   IF NOT p_value::boolean THEN DELETE FROM sokhach.book_fee_column b WHERE b.fee_type_id=p_id; END IF;
 ELSE RAISE EXCEPTION 'INVALID_COMMAND'; END CASE;
 INSERT INTO sokhach.fee_type_audit(fee_type_id,actor,payload,before_value,after_value,idempotency_key)
 VALUES(v_new.id,sokhach._actor(),v_payload,coalesce(to_jsonb(v_old),'{}'),to_jsonb(v_new),p_key);
 RETURN to_jsonb(v_new);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'FEE_TYPE_DUPLICATE';
END $$;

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
 -- COT-PHU-PHI-03: loại rời bộ chung (ẩn ở mọi sổ) thì bỏ luôn dòng book_fee_column của nó ở mọi sổ, vì dòng của loại đang ở bộ
 -- chung không phải cột sổ chọn riêng (_fee_columns) và không được hiện lại thành cột riêng. Không đổi version sổ.
 DELETE FROM sokhach.book_fee_column b
  WHERE b.fee_type_id IN (SELECT x::text::bigint FROM jsonb_array_elements(v_before) x
                          EXCEPT SELECT x::text::bigint FROM jsonb_array_elements(fee_type_ids) x);
 INSERT INTO sokhach.fee_type_audit(fee_type_id,actor,payload,before_value,after_value,idempotency_key)
 VALUES(NULL,sokhach._actor(),v_payload,jsonb_build_object('fee_columns',v_before),
   jsonb_build_object('fee_columns',fee_type_ids),set_fee_columns.idempotency_key);
 RETURN jsonb_build_object('fee_columns',fee_type_ids);
EXCEPTION WHEN numeric_value_out_of_range THEN RAISE EXCEPTION 'INVALID_COMMAND';
END $$;

CREATE OR REPLACE FUNCTION sokhach.set_book_fee_columns(customer_id bigint,expected_version bigint,idempotency_key text,
 fee_type_ids jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb:=jsonb_build_object('command','set_book_fee_columns','fee_type_ids',fee_type_ids);
 v_retry jsonb; v_before jsonb; v_type jsonb; v_seen bigint[]:='{}'; v_shared boolean;
BEGIN
 -- Sổ đã đổi (STALE_LEDGER) thì trang tự tải sổ mới như mọi lệnh sổ.
 v_retry:=sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
 IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
 IF jsonb_typeof(fee_type_ids) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 PERFORM pg_advisory_xact_lock(771029);
 FOR v_type IN SELECT x FROM jsonb_array_elements(fee_type_ids) x LOOP
   IF jsonb_typeof(v_type)<>'number' OR v_type::text !~ '^[1-9][0-9]*$' OR v_type::text::bigint=ANY(v_seen)
   THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
   SELECT f.default_position IS NOT NULL INTO v_shared FROM sokhach.fee_type f
    WHERE f.id=v_type::text::bigint AND f.active AND f.system_key IS NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'FEE_TYPE_INACTIVE'; END IF;
   IF v_shared THEN RAISE EXCEPTION 'FEE_COLUMNS_CHANGED'; END IF;
   v_seen:=array_append(v_seen,v_type::text::bigint);
 END LOOP;
 SELECT coalesce(jsonb_agg(c->'fee_type_id' ORDER BY (c->>'position')::int),'[]') INTO v_before
   FROM jsonb_array_elements(sokhach._fee_columns(set_book_fee_columns.customer_id)) c WHERE c ? 'book';
 IF v_before=fee_type_ids THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
 INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
 VALUES(customer_id,'set_book_fee_columns',sokhach._actor(),jsonb_build_object('fee_columns',v_before),
   jsonb_build_object('fee_columns',fee_type_ids),idempotency_key);
 DELETE FROM sokhach.book_fee_column b WHERE b.customer_id=set_book_fee_columns.customer_id;
 INSERT INTO sokhach.book_fee_column(customer_id,fee_type_id,position)
 SELECT customer_id,x::text::bigint,n FROM jsonb_array_elements(fee_type_ids) WITH ORDINALITY a(x,n);
 RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,jsonb_build_object('fee_columns',fee_type_ids));
EXCEPTION WHEN numeric_value_out_of_range THEN RAISE EXCEPTION 'INVALID_COMMAND';
END $$;

CREATE OR REPLACE FUNCTION sokhach.get_fee_type_overview() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
BEGIN
 PERFORM sokhach._actor();
 RETURN jsonb_build_object(
   'fee_types',(SELECT coalesce(jsonb_agg((to_jsonb(f)-'name_key')
                  ||jsonb_build_object('trips',coalesce(u.trips,0),'books',coalesce(u.books,0),
                     'own_books',CASE WHEN f.default_position IS NULL AND f.active AND f.system_key IS NULL
                                      THEN coalesce(o.books,0) ELSE 0 END) ORDER BY f.sort,f.id),'[]')
     FROM sokhach.fee_type f
     LEFT JOIN (SELECT l.fee_type_id,count(DISTINCT (l.trip_id,l.legacy_row_id)) trips,count(DISTINCT l.customer_id) books
       FROM sokhach.trip_fee_line l WHERE l.voided_by_event IS NULL GROUP BY l.fee_type_id) u ON u.fee_type_id=f.id
     LEFT JOIN (SELECT b.fee_type_id,count(*) books FROM sokhach.book_fee_column b GROUP BY b.fee_type_id) o ON o.fee_type_id=f.id),
   'events',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'at',a.at,'actor',a.actor,'fee_type_id',a.fee_type_id,
                  'payload',a.payload,'before',a.before_value,'after',a.after_value) ORDER BY a.id DESC),'[]')
     FROM (SELECT * FROM sokhach.fee_type_audit ORDER BY id DESC LIMIT 50) a));
END $$;

REVOKE ALL ON FUNCTION sokhach._fee_columns(bigint) FROM PUBLIC,sokhach_app,sokhach_reader;
REVOKE ALL ON FUNCTION sokhach._change_fee_type(text,text,bigint,text,text) FROM PUBLIC,sokhach_app,sokhach_reader;
REVOKE ALL ON FUNCTION sokhach.set_fee_columns(text,jsonb,jsonb) FROM PUBLIC,sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.set_fee_columns(text,jsonb,jsonb) TO sokhach_app;
REVOKE ALL ON FUNCTION sokhach.set_book_fee_columns(bigint,bigint,text,jsonb) FROM PUBLIC,sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.set_book_fee_columns(bigint,bigint,text,jsonb) TO sokhach_app;
REVOKE ALL ON FUNCTION sokhach.get_fee_type_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sokhach.get_fee_type_overview() TO sokhach_app,sokhach_reader;

RESET ROLE;
COMMIT;
