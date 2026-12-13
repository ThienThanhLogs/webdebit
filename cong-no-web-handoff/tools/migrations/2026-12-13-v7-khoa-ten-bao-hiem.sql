-- SOAT-TIEN-02 (13/12/2026, người dùng chốt trong chat): phí loại Bảo hiểm miễn VAT trên cả chuyến theo tên loại (_vat_exempt so
-- name_key 'bảo hiểm'), nên đổi tên loại làm đổi tiền mọi sổ VAT cả dòng, kể cả tháng khóa, không ghi Lịch sử sổ, không phân
-- bổ lại. Thay _change_fee_type: rename_fee_type từ chối (FEE_TYPE_NAME_LOCKED) khi đổi tên loại Bảo hiểm sang tên khác hoặc
-- đặt tên loại khác thành Bảo hiểm. Cùng chữ ký và quyền; không đổi bảng, dữ liệu, tiền hay version sổ. Chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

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
 WHEN 'rename_fee_type' THEN
   -- SOAT-TIEN-02 (13/12/2026): phí loại Bảo hiểm miễn VAT theo tên (_vat_exempt so name_key), nên tên đó cố định: không đổi
   -- tên loại Bảo hiểm sang tên khác, không đặt tên loại khác thành Bảo hiểm. Đổi mà name_key vẫn là 'bảo hiểm' thì được.
   IF (v_old.name_key='bảo hiểm') IS DISTINCT FROM (lower(btrim(p_value))='bảo hiểm') THEN
     RAISE EXCEPTION 'FEE_TYPE_NAME_LOCKED'; END IF;
   UPDATE sokhach.fee_type SET name=btrim(p_value) WHERE id=p_id RETURNING * INTO v_new;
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
REVOKE ALL ON FUNCTION sokhach._change_fee_type(text,text,bigint,text,text) FROM PUBLIC,sokhach_app,sokhach_reader;

RESET ROLE;
COMMIT;
