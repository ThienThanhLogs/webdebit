-- GHI-CHU-CHUYEN-01 (23/12/2026, người dùng duyệt bản xem rồi giao "Build it"): ghi chú ở từng ô của chuyến web và dòng sổ gốc. Ba phần:
-- (1) bảng cell_note_rev: chỉ thêm dòng, dòng mới nhất của mỗi ô là ghi chú hiện tại, note NULL là đã bỏ;
-- (2) lệnh set_cell_note: một lệnh sổ như mọi lệnh khác (version, khóa chống lặp, Lịch sử trước → sau);
-- (3) hàm đọc get_cell_notes: API ghép vào GET sổ. Không thay get_ledger hay hàm tính tiền nào.
-- Không đổi tiền, VAT, phân bổ hay version của sổ nào: bảng mới rỗng. Không tăng schema_level: bảng băm hàm của release bắt được DB
-- thiếu phần này. Dấu theo sổ (get_ledger_stamp) không cần đổi: mỗi lần ghi chú thêm một event và tăng version. Chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

CREATE TABLE IF NOT EXISTS sokhach.cell_note_rev(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,customer_id bigint NOT NULL,trip_id bigint,legacy_row_id bigint,
 cell text NOT NULL,note text,created_by_event bigint NOT NULL,
 CONSTRAINT cell_note_rev_one_target CHECK((trip_id IS NOT NULL)<>(legacy_row_id IS NOT NULL)),
 CONSTRAINT cell_note_rev_cell_check CHECK(cell ~ '^(container|carrier|shipper|consignee|event_date|route|unit_price_vnd|customs|domestic|other_fee_vnd|vat_vnd|amount_vnd|fee:[1-9][0-9]{0,17})$'),
 CONSTRAINT cell_note_rev_note_check CHECK(btrim(note)<>'' AND length(note)<=500),
 FOREIGN KEY(trip_id,customer_id) REFERENCES sokhach.trip(id,customer_id),
 FOREIGN KEY(legacy_row_id,customer_id) REFERENCES sokhach.legacy_row(id,customer_id),
 FOREIGN KEY(created_by_event,customer_id) REFERENCES sokhach.event(id,customer_id));
CREATE INDEX IF NOT EXISTS cell_note_rev_latest ON sokhach.cell_note_rev(customer_id,trip_id,legacy_row_id,cell,id DESC);
CREATE OR REPLACE TRIGGER cell_note_rev_immutable BEFORE UPDATE OR DELETE ON sokhach.cell_note_rev FOR EACH ROW EXECUTE FUNCTION sokhach.reject_immutable_change();
REVOKE ALL ON TABLE sokhach.cell_note_rev FROM PUBLIC,sokhach_app,sokhach_reader;

-- GHI-CHU-CHUYEN-01 (23/12/2026): ghi chú của một ô, chuỗi trống là bỏ. Chuyến web ở mọi trạng thái (kể cả CHỜ KIỂM) hoặc dòng chuyến
-- sổ gốc. Không phải tiền: không view hay hàm cộng nợ nào đọc, nên lệnh không phân bổ lại. Khóa tháng như sửa ô: chỉ chặn máy.
CREATE OR REPLACE FUNCTION sokhach.set_cell_note(customer_id bigint,expected_version bigint,idempotency_key text,
 target jsonb,field text,note text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_note text:=nullif(regexp_replace(note,'^\s+|\s+$','','g'),'');
 v_payload jsonb:=jsonb_build_object('command','set_cell_note','target',target,'field',field,'note',v_note);
 v_retry jsonb; t sokhach.v_trip_current%ROWTYPE; v_trip bigint; v_row bigint; v_state jsonb; v_side text; v_old text; v_event bigint;
BEGIN
 v_retry:=sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
 IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
 PERFORM sokhach._baseline(customer_id);
 IF jsonb_typeof(target) IS DISTINCT FROM 'object' OR length(v_note)>500 THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(target))<>1 OR NOT (target ? 'trip_id' OR target ? 'legacy_row_id') THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 IF field IS NULL OR field !~ '^(container|carrier|shipper|consignee|event_date|route|unit_price_vnd|customs|domestic|other_fee_vnd|vat_vnd|amount_vnd|fee:[1-9][0-9]{0,17})$'
  OR (field LIKE 'fee:%' AND NOT EXISTS(SELECT 1 FROM sokhach.fee_type f WHERE f.id=substr(field,5)::bigint)) THEN RAISE EXCEPTION 'INVALID_FIELD'; END IF;
 IF target ? 'trip_id' THEN
   SELECT * INTO t FROM sokhach.v_trip_current v WHERE v.id=(target->>'trip_id')::bigint AND v.customer_id=set_cell_note.customer_id AND NOT v.deleted;
   IF NOT FOUND THEN RAISE EXCEPTION 'TRIP_NOT_FOUND'; END IF;
   v_trip:=t.id; v_side:='trip';
   v_state:=jsonb_build_object('id',t.id,'debt_month',t.debt_month,'status',t.status);
   PERFORM sokhach._month_open(customer_id,t.debt_month,clock_timestamp());
 ELSE
   SELECT sokhach._legacy_current(l.id)||jsonb_build_object('kind',l.kind) INTO v_state FROM sokhach.legacy_row l
     JOIN sokhach.cutover_customer cc ON (cc.customer_id,cc.cutover_id)=(l.customer_id,l.cutover_id)
     JOIN sokhach.cutover c ON c.id=cc.cutover_id
    WHERE l.id=(target->>'legacy_row_id')::bigint AND l.customer_id=set_cell_note.customer_id AND l.kind='trip' AND cc.status='active' AND c.status='active';
   IF v_state IS NULL OR (v_state->>'deleted')::boolean THEN RAISE EXCEPTION 'LEGACY_NOT_FOUND'; END IF;
   v_row:=(target->>'legacy_row_id')::bigint; v_side:='legacy';
   PERFORM sokhach._month_open(customer_id,(v_state->>'month')::date,clock_timestamp());
 END IF;
 SELECT n.note INTO v_old FROM sokhach.cell_note_rev n WHERE n.customer_id=set_cell_note.customer_id
   AND n.trip_id IS NOT DISTINCT FROM v_trip AND n.legacy_row_id IS NOT DISTINCT FROM v_row AND n.cell=field ORDER BY n.id DESC LIMIT 1;
 IF v_old IS NOT DISTINCT FROM v_note THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
 v_state:=v_state||jsonb_build_object('field','cell_note','cell',field);
 INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
 VALUES(customer_id,v_side||'_edit',sokhach._actor(),jsonb_build_object(v_side,v_state||jsonb_build_object('value',v_old)),
   jsonb_build_object(v_side,v_state||jsonb_build_object('value',v_note)),idempotency_key) RETURNING id INTO v_event;
 INSERT INTO sokhach.cell_note_rev(customer_id,trip_id,legacy_row_id,cell,note,created_by_event) VALUES(customer_id,v_trip,v_row,field,v_note,v_event);
 RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,target||jsonb_build_object('field',field,'note',v_note));
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RAISE EXCEPTION 'INVALID_COMMAND';
END $$;

-- Ghi chú đang còn của một sổ: {"trips": {"<id>": {"<ô>": {text, by, at}}}, "legacy_rows": {…}}. Chỉ đọc.
CREATE OR REPLACE FUNCTION sokhach.get_cell_notes(customer_id bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
BEGIN
 PERFORM sokhach._actor();
 RETURN (WITH latest AS (
   SELECT DISTINCT ON (n.trip_id,n.legacy_row_id,n.cell) n.trip_id,n.legacy_row_id,n.cell,n.note,n.created_by_event
     FROM sokhach.cell_note_rev n WHERE n.customer_id=get_cell_notes.customer_id ORDER BY n.trip_id,n.legacy_row_id,n.cell,n.id DESC),
  per_row AS (
   SELECT l.trip_id,l.legacy_row_id,jsonb_object_agg(l.cell,jsonb_build_object('text',l.note,'by',e.actor,'at',e.at)) AS notes
     FROM latest l JOIN sokhach.event e ON e.id=l.created_by_event WHERE l.note IS NOT NULL GROUP BY l.trip_id,l.legacy_row_id)
  SELECT jsonb_build_object('trips',coalesce(jsonb_object_agg(r.trip_id,r.notes) FILTER (WHERE r.trip_id IS NOT NULL),'{}'::jsonb),
   'legacy_rows',coalesce(jsonb_object_agg(r.legacy_row_id,r.notes) FILTER (WHERE r.legacy_row_id IS NOT NULL),'{}'::jsonb)) FROM per_row r);
END $$;

REVOKE ALL ON FUNCTION sokhach.set_cell_note(bigint,bigint,text,jsonb,text,text) FROM PUBLIC,sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.set_cell_note(bigint,bigint,text,jsonb,text,text) TO sokhach_app;
REVOKE ALL ON FUNCTION sokhach.get_cell_notes(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sokhach.get_cell_notes(bigint) TO sokhach_app;  -- chữ gõ tay, không cấp reader như get_ledger_events

RESET ROLE;
COMMIT;
