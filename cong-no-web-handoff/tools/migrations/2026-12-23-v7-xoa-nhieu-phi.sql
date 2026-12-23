-- XOA-PHI-MOT-LENH-01 (23/12/2026, người dùng duyệt trong chat): một hàm mới, không đổi bảng, view, dữ liệu hay hàm có sẵn.
-- void_trip_fees xóa nhiều khoản phụ phí trong một lệnh: tất cả hoặc không, một sự kiện Lịch sử, một lần phân bổ lại. Không tăng
-- schema_level: bảng băm hàm của release bắt được DB thiếu hàm này. Chạy sau 2026-12-18-v7-cuoc-tau-tra-ho.sql; chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

-- XOA-PHI-MOT-LENH-01 (23/12/2026): xóa nhiều khoản phụ phí trong một lệnh, tất cả hoặc không. Mỗi khoản đi đúng điều kiện của
-- void_trip_fee (khoản còn hiệu lực của sổ này, chuyến đã xác nhận, tháng mở, dòng sổ gốc có đơn giá); cả lệnh một sự kiện
-- void_trip_fee ghi đủ khoản trước → sau của từng chuyến và một lần phân bổ lại. Gửi lại cùng khóa trả kết quả cũ.
CREATE OR REPLACE FUNCTION sokhach.void_trip_fees(customer_id bigint,expected_version bigint,idempotency_key text,
 fee_line_ids jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb:=jsonb_build_object('command','void_trip_fees','fee_line_ids',fee_line_ids);
 v_retry jsonb; v_ids bigint[]; v_found int; v_targets jsonb; v_target jsonb; v_state jsonb; v_kept jsonb;
 v_before jsonb:='[]'; v_after jsonb:='[]'; v_event bigint; v_total bigint; v_changes jsonb;
BEGIN
 IF jsonb_typeof(fee_line_ids) IS DISTINCT FROM 'array' OR jsonb_array_length(fee_line_ids) NOT BETWEEN 1 AND 500
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(fee_line_ids) x WHERE jsonb_typeof(x)<>'number' OR x::text !~ '^[1-9][0-9]{0,17}$')
    OR (SELECT count(*)<>count(DISTINCT x) FROM jsonb_array_elements(fee_line_ids) x)
 THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 BEGIN v_retry:=sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='STALE_LEDGER' THEN RAISE EXCEPTION 'VERSION_CONFLICT'; ELSE RAISE; END IF;
 END;
 IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
 PERFORM sokhach._baseline(customer_id);
 SELECT array_agg(x::text::bigint ORDER BY n) INTO v_ids FROM jsonb_array_elements(fee_line_ids) WITH ORDINALITY u(x,n);
 PERFORM 1 FROM sokhach.trip_fee_line l WHERE l.id=ANY(v_ids) AND l.customer_id=void_trip_fees.customer_id
   AND l.voided_by_event IS NULL ORDER BY l.id FOR UPDATE;
 GET DIAGNOSTICS v_found=ROW_COUNT;
 IF v_found<>cardinality(v_ids) THEN RAISE EXCEPTION 'FEE_LINE_NOT_FOUND'; END IF;
 -- Mỗi chuyến hay dòng sổ gốc một mục, theo thứ tự khoản đầu tiên của nó trong lệnh.
 SELECT jsonb_agg(d.target ORDER BY d.n) INTO v_targets FROM (
   SELECT CASE WHEN l.trip_id IS NOT NULL THEN jsonb_build_object('trip_id',l.trip_id)
     ELSE jsonb_build_object('legacy_row_id',l.legacy_row_id) END AS target, min(array_position(v_ids,l.id)) AS n
   FROM sokhach.trip_fee_line l WHERE l.id=ANY(v_ids) GROUP BY 1) d;
 FOR v_target IN SELECT x FROM jsonb_array_elements(v_targets) x LOOP
   v_state:=sokhach._fee_target(customer_id,v_target);
   v_before:=v_before||jsonb_build_array(v_state);
   SELECT coalesce(jsonb_agg(x ORDER BY n),'[]') INTO v_kept FROM jsonb_array_elements(v_state->'fee_lines') WITH ORDINALITY u(x,n)
     WHERE (x->>'id')::bigint<>ALL(v_ids);
   v_state:=v_state||jsonb_build_object('fee_lines',v_kept);
   IF v_target ? 'legacy_row_id' THEN   -- _fee_target đã chặn dòng chưa có đơn giá
     SELECT (sokhach._legacy_current((v_target->>'legacy_row_id')::bigint)->>'unit_price_vnd')::bigint
       +coalesce(sum((x->>'amount_vnd')::bigint),0)::bigint INTO v_total FROM jsonb_array_elements(v_kept) x;
     v_state:=v_state||jsonb_build_object('counted_vnd',v_total::text);
   END IF;
   v_after:=v_after||jsonb_build_array(v_state);
 END LOOP;
 INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
 VALUES(customer_id,'void_trip_fee',sokhach._actor(),jsonb_build_object('targets',v_before,'batch_count',jsonb_array_length(v_targets)),
   jsonb_build_object('targets',v_after,'batch_count',jsonb_array_length(v_targets)),idempotency_key) RETURNING id INTO v_event;
 UPDATE sokhach.trip_fee_line l SET voided_by_event=v_event WHERE l.id=ANY(v_ids);
 FOR v_target IN SELECT x FROM jsonb_array_elements(v_targets) x LOOP
   IF v_target ? 'trip_id' THEN
     PERFORM sokhach._sync_trip_fee((v_target->>'trip_id')::bigint,v_event);
   ELSE
     SELECT sum(l.amount_vnd)::bigint INTO v_total FROM sokhach.trip_fee_line l
       WHERE l.legacy_row_id=(v_target->>'legacy_row_id')::bigint AND l.voided_by_event IS NULL;
     PERFORM sokhach._change_legacy(customer_id,expected_version,idempotency_key,(v_target->>'legacy_row_id')::bigint,
       'other_fee_vnd',v_total::text,false,v_event);
   END IF;
 END LOOP;
 v_changes:=sokhach.reallocate(customer_id,idempotency_key);
 RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,
   jsonb_build_object('event_id',v_event,'voided',v_found,'reallocated',v_changes));
EXCEPTION WHEN numeric_value_out_of_range THEN RAISE EXCEPTION 'FEE_AMOUNT_INVALID';
END $$;
REVOKE ALL ON FUNCTION sokhach.void_trip_fees(bigint,bigint,text,jsonb) FROM PUBLIC, sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.void_trip_fees(bigint,bigint,text,jsonb) TO sokhach_app;

RESET ROLE;
COMMIT;
