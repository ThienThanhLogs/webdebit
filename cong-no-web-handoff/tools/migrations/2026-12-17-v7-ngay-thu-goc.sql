-- NGAY-THU-GOC-01 (17/12/2026): sửa được ngày thu của khoản thu sổ gốc, có Lịch sử trước -> sau; ô của sổ gốc (legacy_row) giữ nguyên.
-- (1) _change_legacy nhận ô event_date của dòng kind=receipt: thêm một bản sửa vào legacy_trip_rev, không đổi tháng nợ, không điều
--     chỉnh, không phân bổ lại, không cần tháng mở (như sửa phiếu thu); ô khác của khoản thu vẫn LEGACY_NOT_TRIP;
-- (2) get_ledger trả current.event_date cho khoản thu đã sửa ngày; chưa sửa thì current vẫn NULL như trước;
-- (3) get_receipt_book và get_dashboard_debt đọc ngày đã sửa trước ngày của ô sổ gốc.
-- (4) list_legacy_trip_refs chỉ trả dòng chuyến: bản sửa của khoản thu mang container của hàng Sheet nó nằm cùng, không phải chuyến.
-- Chỉ thay thân năm hàm. Không đổi bảng, ràng buộc, loại event, quyền, dòng dữ liệu, tiền hay version của sổ nào; không tăng
-- schema_level: bảng băm hàm của release bắt được DB thiếu phần này. Chạy sau 2026-12-16-v7-nguoi-qua-khoa-thang.sql; chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

CREATE OR REPLACE FUNCTION sokhach._change_legacy(customer_id bigint,expected_version bigint,idempotency_key text,
    legacy_row_id bigint,field text,value text,p_delete boolean,p_fee_event bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb:=jsonb_build_object('command',CASE WHEN p_delete THEN 'delete_legacy_trip' ELSE 'edit_legacy_trip' END,
      'legacy_row_id',legacy_row_id,'field',field,'value',value);
    v_retry jsonb; l sokhach.legacy_row%ROWTYPE; v_old jsonb; v_new jsonb; v_value text;
    v_month date; v_old_month date; v_count bigint; v_old_count bigint; v_event bigint; v_changes jsonb;
    v_fee bigint; v_cutover bigint; v_trip sokhach.v_trip_current%ROWTYPE; v_review jsonb := '[]'; v_review_reason text;
BEGIN
    IF p_fee_event IS NULL THEN
    v_retry:=sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
    IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
    END IF;
    PERFORM sokhach._baseline(customer_id);
    SELECT l0.* INTO l FROM sokhach.legacy_row l0 JOIN sokhach.cutover_customer cc USING(customer_id,cutover_id)
      JOIN sokhach.cutover c ON c.id=cc.cutover_id WHERE l0.id=legacy_row_id AND l0.customer_id=_change_legacy.customer_id AND cc.status='active' AND c.status='active';
    IF NOT FOUND THEN RAISE EXCEPTION 'LEGACY_NOT_FOUND'; END IF;
    -- Khoản thu sổ gốc chỉ xóa được (XOA-THU-GOC-01) hoặc sửa ngày thu (NGAY-THU-GOC-01, 17/12/2026); ô khác thì không.
    IF l.kind<>'trip' AND NOT p_delete AND field IS DISTINCT FROM 'event_date' THEN RAISE EXCEPTION 'LEGACY_NOT_TRIP'; END IF;
    v_old:=sokhach._legacy_current(l.id)||jsonb_build_object('kind',l.kind);
    -- Ngày cũ ghi vào Lịch sử là ngày web đang đọc, kể cả khi sổ gốc chỉ có ô ngày thô.
    IF l.kind='receipt' AND NOT p_delete THEN
      v_old:=v_old||jsonb_build_object('event_date',coalesce((v_old->>'event_date')::date,sokhach._legacy_pay_date(l.display->>'raw_date')));
    END IF;
    v_new:=v_old;
    IF l.kind='trip' THEN
      SELECT sum(amount_vnd)::bigint INTO v_fee FROM sokhach.trip_fee_line
        WHERE trip_fee_line.legacy_row_id=l.id AND voided_by_event IS NULL;
      v_old:=v_old||jsonb_build_object('other_fee_vnd',v_fee::text,'fee_lines',sokhach._fee_lines(NULL,l.id)); v_new:=v_old;
    END IF;
    IF (v_old->>'deleted')::boolean THEN RAISE EXCEPTION 'LEGACY_NOT_FOUND'; END IF;
    v_old_month:=(v_old->>'month')::date; v_month:=v_old_month; v_old_count:=(v_old->>'counted_vnd')::bigint;
    -- KHOA-CHU-01 (1/11/2026): sửa một trong bốn ô chữ mô tả không cần tháng mở; xóa, tiền, ngày, container vẫn theo khóa.
    -- NGAY-THU-GOC-01: ngày thu của khoản thu sổ gốc không đổi tiền hay tháng nợ, nên như sửa phiếu thu, tháng khóa vẫn sửa được.
    IF (p_delete OR p_fee_event IS NOT NULL OR field IS NULL OR field NOT IN ('carrier','shipper','origin','destination'))
       AND (p_delete OR l.kind='trip') THEN
      PERFORM sokhach._month_open(customer_id,v_old_month,clock_timestamp());
    END IF;
    IF NOT p_delete AND field='other_fee_vnd' AND v_old->>'unit_price_vnd' IS NULL
    THEN RAISE EXCEPTION 'LEGACY_NO_UNIT_PRICE'; END IF;
    IF p_delete THEN v_count:=0; v_new:=v_new||jsonb_build_object('deleted',true);
    ELSE
      IF field IS NULL OR field NOT IN ('container','carrier','shipper','origin','destination','event_date','unit_price_vnd','other_fee_vnd') THEN RAISE EXCEPTION 'INVALID_FIELD'; END IF;
      v_value:=nullif(btrim(value),'');
      IF field IN ('unit_price_vnd','other_fee_vnd') THEN
        IF v_value IS NOT NULL AND v_value !~ (CASE WHEN field='other_fee_vnd' THEN '^-?[0-9]+$' ELSE '^[0-9]+$' END) THEN RAISE EXCEPTION 'INVALID_VND'; END IF;
        v_value:=((v_value)::bigint)::text;
        IF p_fee_event IS NULL AND field='other_fee_vnd' AND v_value='0' THEN v_value:=NULL; END IF;
      ELSIF field='event_date' THEN v_value:=sokhach._trip_date(value)::text;
        -- Khoản thu ở nguyên khối tháng sổ gốc đã ghi: ngày thu khác tháng nợ là chuyện thường.
        IF l.kind='trip' THEN v_month:=date_trunc('month',v_value::date)::date; END IF;
      ELSIF field='container' THEN v_value:=nullif(sokhach._normalize_key(value),''); END IF;
      IF p_fee_event IS NULL AND field='other_fee_vnd' AND EXISTS (SELECT 1 FROM sokhach.trip_fee_line fl JOIN sokhach.fee_type ft ON ft.id=fl.fee_type_id
          WHERE fl.legacy_row_id=l.id AND fl.voided_by_event IS NULL
            AND coalesce(ft.system_key,'') NOT IN ('other','discount','initial'))
      THEN RAISE EXCEPTION 'FEE_LINES_TYPED'; END IF;
      IF p_fee_event IS NULL AND v_old->>field IS NOT DISTINCT FROM v_value THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
      v_new:=v_new||jsonb_build_object(field,v_value);
      -- Text edits preserve the Sheet counted amount, including flagged source differences.
      v_count:=v_old_count;
      IF field IN ('unit_price_vnd','other_fee_vnd') THEN
        v_count:=CASE WHEN v_new->>'unit_price_vnd' IS NULL THEN 0 ELSE
          (v_new->>'unit_price_vnd')::bigint+coalesce((v_new->>'other_fee_vnd')::bigint,0) END;
      END IF;
    END IF;
    IF v_month<>v_old_month THEN PERFORM sokhach._month_open(customer_id,v_month,clock_timestamp()); END IF;
    v_new:=v_new||jsonb_build_object('month',v_month,'debt_month',v_month,'counted_vnd',v_count::text,'field',field,'value',v_new->field);
    -- Audit SQL 23/11/2026 (F8): sửa container/ngày của dòng sổ gốc thành trùng một chuyến web đang tính (cùng sổ, cùng container;
    -- dòng không ngày cùng tháng nợ, hoặc có ngày cách tối đa 3 ngày) thì chuyến đó vào CHỜ KIỂM, như chiều ngược lại ở edit_trip_info.
    -- Chỉ xét chuyến chưa có lý do trùng nào trước lần sửa này (cùng hàm _trip_dup_reason): chuyến người đã duyệt giữ không bị đẩy lại.
    IF NOT p_delete AND p_fee_event IS NULL AND l.kind='trip' AND field IN ('container','event_date')
       AND nullif(v_new->>'container','') IS NOT NULL THEN
      SELECT cc.cutover_id INTO v_cutover FROM sokhach.cutover_customer cc JOIN sokhach.cutover c ON c.id=cc.cutover_id
        WHERE cc.customer_id=_change_legacy.customer_id AND cc.status='active' AND c.status='active';
      v_review_reason:=CASE WHEN v_new->>'event_date' IS NULL THEN 'BASELINE_UNDATED_MONTH' ELSE 'BASELINE_DATE_WINDOW' END;
      FOR v_trip IN SELECT t.* FROM sokhach.v_trip_current t
          WHERE t.customer_id=_change_legacy.customer_id AND NOT t.deleted AND t.status='confirmed'
            AND sokhach._normalize_key(t.container)=sokhach._normalize_key(v_new->>'container')
            AND CASE WHEN v_new->>'event_date' IS NULL THEN t.debt_month=v_month
                     ELSE abs(t.event_date-(v_new->>'event_date')::date)<=3 END
          ORDER BY t.id LOOP
        IF sokhach._trip_dup_reason(v_trip.customer_id,v_cutover,sokhach._normalize_key(v_trip.container),
             sokhach._booking_key(v_trip.booking,v_trip.container,v_trip.event_date),v_trip.event_date,v_trip.id,NULL) IS NULL THEN
          PERFORM sokhach._month_open(v_trip.customer_id,v_trip.debt_month,clock_timestamp());
          v_review:=v_review||jsonb_build_array(v_trip.id);
        END IF;
      END LOOP;
    END IF;
    IF p_fee_event IS NULL THEN
    INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
      VALUES(customer_id,CASE WHEN p_delete THEN 'legacy_delete' ELSE 'legacy_edit' END,sokhach._actor(),
        jsonb_build_object('legacy',v_old||jsonb_build_object('field',field,'value',v_old->field)),jsonb_build_object('legacy',v_new)
          ||CASE WHEN jsonb_array_length(v_review)>0 THEN jsonb_build_object('review_trips',v_review,'review_reason',v_review_reason)
                 ELSE '{}'::jsonb END,idempotency_key) RETURNING id INTO v_event;
    ELSE v_event:=p_fee_event; END IF;
    IF jsonb_array_length(v_review)>0 THEN
      INSERT INTO sokhach.trip_info_rev(trip_id,customer_id,debt_month,event_date,container,carrier,shipper,origin,destination,status,created_by_event)
      SELECT t.id,t.customer_id,t.debt_month,t.event_date,t.container,t.carrier,t.shipper,t.origin,t.destination,'pending_review',v_event
        FROM sokhach.v_trip_current t WHERE t.id IN (SELECT (x#>>'{}')::bigint FROM jsonb_array_elements(v_review) x);
    END IF;
    IF p_fee_event IS NULL AND field='other_fee_vnd' AND NOT p_delete THEN
      UPDATE sokhach.trip_fee_line SET voided_by_event=v_event
        WHERE trip_fee_line.legacy_row_id=l.id AND voided_by_event IS NULL;
      IF v_value IS NOT NULL THEN
        INSERT INTO sokhach.trip_fee_line(customer_id,legacy_row_id,fee_type_id,amount_vnd,created_by_event)
        SELECT customer_id,l.id,id,v_value::bigint,v_event FROM sokhach.fee_type
        WHERE system_key=CASE WHEN v_value::bigint<0 THEN 'discount' ELSE 'other' END;
      END IF;
    END IF;
    INSERT INTO sokhach.legacy_trip_rev(legacy_row_id,customer_id,debt_month,event_date,container,carrier,shipper,origin,destination,unit_price_vnd,other_fee_vnd,deleted,counted_vnd,created_by_event)
      VALUES(l.id,customer_id,v_month,(v_new->>'event_date')::date,v_new->>'container',v_new->>'carrier',v_new->>'shipper',v_new->>'origin',v_new->>'destination',
        (v_new->>'unit_price_vnd')::bigint,(v_new->>'other_fee_vnd')::bigint,p_delete,v_count,v_event);
    -- Khoản thu đã trừ nợ: xóa thì cộng lại đúng số đó vào tháng của dòng.
    INSERT INTO sokhach.adjustment(customer_id,debt_month,legacy_row_id,amount_vnd,actor,created_by_event)
      SELECT customer_id,m,l.id,CASE WHEN l.kind='receipt' THEN -delta ELSE delta END,sokhach._actor(),v_event FROM (
        SELECT v_old_month AS m,CASE WHEN v_month=v_old_month THEN v_count-v_old_count ELSE -v_old_count END AS delta
        UNION ALL SELECT v_month,v_count WHERE v_month<>v_old_month) d WHERE delta<>0;
    IF p_fee_event IS NOT NULL THEN RETURN v_new; END IF;
    -- Sửa ngày thu sổ gốc không đổi tiền tháng hay tập phiếu nên không phân bổ lại.
    v_changes:=CASE WHEN l.kind='trip' OR p_delete THEN sokhach.reallocate(customer_id,idempotency_key) ELSE '[]'::jsonb END;
    RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,jsonb_build_object('legacy_row_id',l.id,'deleted',p_delete,
      'review_trips',v_review,'reallocated',v_changes));
EXCEPTION WHEN numeric_value_out_of_range THEN
    IF p_fee_event IS NOT NULL THEN RAISE EXCEPTION 'FEE_AMOUNT_INVALID'; END IF;
    RAISE EXCEPTION 'INVALID_VND';
END $$;

CREATE OR REPLACE FUNCTION sokhach.list_legacy_trip_refs(containers jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp AS $$
DECLARE v_keys text[];
BEGIN
    PERFORM sokhach._actor();
    IF jsonb_typeof(containers) IS DISTINCT FROM 'array' OR jsonb_array_length(containers)>2000
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(containers) c WHERE jsonb_typeof(c)<>'string')
    THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
    SELECT coalesce(array_agg(DISTINCT sokhach._normalize_key(c#>>'{}')),'{}') INTO v_keys FROM jsonb_array_elements(containers) c;
    -- Lọc theo container trước (dòng gốc hoặc bản sửa), rồi mới đọc bản sửa mới nhất của dòng ứng viên.
    -- Giữ = ANY(mảng), đừng đổi về IN (SELECT ...): với hash semi join planner gần như không tính chi phí _normalize_key
    -- nên quét tuần tự cả hai bảng và bỏ qua index container_key (đo trên bản sao thật 4/11/2026: 169 ms so với 9 ms).
    RETURN (WITH cand AS (SELECT l.id FROM sokhach.legacy_row l WHERE l.kind='trip'
                   AND sokhach._normalize_key(l.display->>'container') = ANY(v_keys)
                 UNION
                 SELECT y.legacy_row_id FROM sokhach.legacy_trip_rev y
                  WHERE sokhach._normalize_key(y.container) = ANY(v_keys)),
        x AS (SELECT l.id,l.customer_id,
                CASE WHEN r.id IS NULL THEN l.display->>'container' ELSE r.container END AS container,
                CASE WHEN r.id IS NULL THEN sokhach._legacy_date(l.display->>'date') ELSE r.event_date END AS event_date,
                coalesce(r.debt_month,l.debt_month) AS debt_month
            FROM cand JOIN sokhach.legacy_row l ON l.id=cand.id AND l.kind='trip'   -- khoản thu đã sửa ngày (NGAY-THU-GOC-01) cũng có bản sửa mang container
            JOIN sokhach.cutover_customer cc ON (cc.customer_id,cc.cutover_id)=(l.customer_id,l.cutover_id) AND cc.status='active'
            LEFT JOIN LATERAL (SELECT y.id,y.debt_month,y.event_date,y.container,y.deleted FROM sokhach.legacy_trip_rev y
                WHERE y.legacy_row_id=l.id ORDER BY y.id DESC LIMIT 1) r ON true
            WHERE NOT coalesce(r.deleted,false))
        SELECT jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object(
            'customer_id',x.customer_id,'container',x.container,'event_date',x.event_date,'debt_month',x.debt_month)
            ORDER BY x.customer_id,x.id),'[]'::jsonb))
        FROM x WHERE sokhach._normalize_key(x.container) = ANY(v_keys) AND sokhach._normalize_key(x.container)<>'');
END;
$$;

CREATE OR REPLACE FUNCTION sokhach.get_ledger(customer_id bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp SET jit = off AS $$
DECLARE v_version bigint; v_active boolean; v_months jsonb; v_trips jsonb;
        v_adjustments jsonb; v_receipts jsonb; v_opening jsonb; v_legacy jsonb;
        v_events jsonb; v_flags jsonb; v_total numeric; v_pending bigint; v_locks jsonb;
BEGIN
    PERFORM sokhach._actor();
    SELECT c.version INTO v_version FROM sokhach.customer c WHERE c.id=get_ledger.customer_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND'; END IF;
    SELECT EXISTS (SELECT 1 FROM sokhach.cutover_customer cc
        JOIN sokhach.cutover c ON c.id=cc.cutover_id
        WHERE cc.customer_id=get_ledger.customer_id AND cc.status='active' AND c.status='active')
    INTO v_active;
    -- Source (Sheet) figures per month, for side-by-side reading only: never part of
    -- the balance, which comes from opening buckets (user choice 20/10/2026, option b).
    SELECT coalesce(jsonb_agg(jsonb_build_object('month',m.debt_month,
        'exception_codes',m.exception_codes,
        'source_charge_vnd',m.source_charge_vnd::text,
        'source_receipt_vnd',m.source_receipt_vnd::text,
        'source_cumulative_vnd',m.source_cumulative_vnd::text) ORDER BY m.debt_month),'[]'::jsonb)
    INTO v_flags FROM sokhach.cutover_month_check m
    WHERE m.customer_id=get_ledger.customer_id;
    IF NOT v_active THEN
        RETURN jsonb_build_object('status','NO_BASELINE','customer_id',customer_id,'fee_columns',sokhach._fee_columns(customer_id),
            'version',v_version,'months','[]'::jsonb,'source_exceptions',v_flags,
            'total_outstanding_vnd',NULL);
    END IF;
    -- DA-THU-01 (28/10/2026): dòng Tổng tháng cộng như Sheet. Đã thu = phiếu chưa hủy có ngày thu trong
    -- tháng (đủ số tiền) trừ cấn trừ đi và khoản thu sổ gốc đã xóa; tháng có số Sheet lấy phát sinh/đã thu
    -- của Sheet thay số dư đầu.
    -- Còn nợ cộng dồn tính lùi từ tổng còn nợ nên tháng cuối luôn bằng tổng; outstanding_vnd vẫn là
    -- nợ còn lại của kỳ sau phân bổ nợ cũ trước (tuổi nợ, đối soát), không đổi.
    WITH active_cutover AS (
      SELECT cc.cutover_id FROM sokhach.cutover_customer cc JOIN sokhach.cutover c ON c.id=cc.cutover_id
      WHERE cc.customer_id=get_ledger.customer_id AND cc.status='active' AND c.status='active'
    ), outstanding AS MATERIALIZED (
      -- SO-DOC-NHANH (1/12/2026): nợ còn lại của sổ theo tháng tính một lần. Trước đó mỗi tháng tính lại cả view, sổ gốc
      -- lớn gọi _legacy_current hàng chục nghìn lần mỗi lần mở sổ. Số trả về không đổi.
      SELECT v.debt_month,v.outstanding_vnd FROM sokhach.v_outstanding_month v WHERE v.customer_id=get_ledger.customer_id
    ), month_keys AS (
      SELECT o.debt_month FROM outstanding o
      UNION SELECT t.debt_month FROM sokhach.v_trip_current t
        WHERE NOT t.deleted AND t.customer_id=get_ledger.customer_id
      UNION SELECT date_trunc('month',r.date)::date FROM sokhach.receipt r
        WHERE r.customer_id=get_ledger.customer_id AND r.voided_on IS NULL
      -- SK-C1 (25/11/2026): tháng hiện tại (giờ VN) luôn có dòng để thẻ tháng có Nợ đầu tháng và Còn nợ cuối tháng;
      -- tháng chưa có gì thì phát sinh, đã thu, còn nợ của kỳ đều 0 nên tổng và các tháng khác không đổi.
      UNION SELECT date_trunc('month',clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
    ), computed AS MATERIALIZED (
      SELECT c.debt_month,sum(c.amount_vnd) AS amount_vnd FROM sokhach.v_charge_computed c
       WHERE c.customer_id=get_ledger.customer_id GROUP BY c.debt_month
    ), figures AS (
      SELECT k.debt_month,
        coalesce((SELECT o.outstanding_vnd FROM outstanding o WHERE o.debt_month=k.debt_month),0)::bigint AS outstanding_vnd,
        coalesce(s.source_charge_vnd,(SELECT sum(o.amount_vnd) FROM sokhach.opening_balance o
            JOIN active_cutover a ON a.cutover_id=o.cutover_id
            WHERE o.customer_id=get_ledger.customer_id AND o.debt_month=k.debt_month),0)
        +coalesce((SELECT c.amount_vnd FROM computed c WHERE c.debt_month=k.debt_month),0)
        +coalesce((SELECT sum(a.amount_vnd) FROM sokhach.v_adjustment_current a
            LEFT JOIN sokhach.legacy_row lr ON lr.id=a.legacy_row_id
            WHERE a.customer_id=get_ledger.customer_id AND a.debt_month=k.debt_month
              AND lr.kind IS DISTINCT FROM 'receipt'),0) AS charges_vnd,
        coalesce(s.source_receipt_vnd,0)
        +coalesce((SELECT sum(r.amount_vnd) FROM sokhach.receipt r
            WHERE r.customer_id=get_ledger.customer_id AND r.voided_on IS NULL
              AND date_trunc('month',r.date)::date=k.debt_month),0)
        -coalesce((SELECT sum(o.amount_vnd) FROM sokhach.v_offset_outgoing o
            WHERE o.customer_id=get_ledger.customer_id AND o.debt_month=k.debt_month),0)
        -- Sửa/xóa khoản thu sổ gốc (XOA-THU-GOC-01) đổi tiền thu của tháng đó, không phải phát sinh.
        -coalesce((SELECT sum(a.amount_vnd) FROM sokhach.v_adjustment_current a
            JOIN sokhach.legacy_row lr ON lr.id=a.legacy_row_id AND lr.kind='receipt'
            WHERE a.customer_id=get_ledger.customer_id AND a.debt_month=k.debt_month),0) AS received_vnd
      FROM month_keys k LEFT JOIN LATERAL (SELECT m.source_charge_vnd,m.source_receipt_vnd
          FROM sokhach.cutover_month_check m JOIN active_cutover a ON a.cutover_id=m.cutover_id
          WHERE m.customer_id=get_ledger.customer_id AND m.debt_month=k.debt_month
            AND m.source_charge_vnd IS NOT NULL AND m.source_receipt_vnd IS NOT NULL) s ON true
    ), chain AS (
      SELECT f.*,(sum(f.outstanding_vnd) OVER () - coalesce(sum(f.charges_vnd-f.received_vnd) OVER
          (ORDER BY f.debt_month ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING),0))::bigint AS end_of_month_vnd
      FROM figures f
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object('month',debt_month,
        'outstanding_vnd',outstanding_vnd::text,'end_of_month_vnd',end_of_month_vnd::text,
        'prior_months_vnd',(end_of_month_vnd-charges_vnd+received_vnd)::text,
        'charges_vnd',charges_vnd::text,'received_vnd',received_vnd::text)
        ORDER BY debt_month),'[]'::jsonb),coalesce(sum(outstanding_vnd),0)
    INTO v_months,v_total FROM chain;
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'month',t.debt_month,
        'event_date',t.event_date,'container',t.container,'carrier',t.carrier,'shipper',t.shipper,'status',t.status,'booking',t.booking,
        'review_reason',coalesce((SELECT e."after"->>'review_reason' FROM sokhach.trip_info_rev r
            JOIN sokhach.event e ON e.id=r.created_by_event WHERE r.trip_id=t.id ORDER BY r.id DESC LIMIT 1),
            pr.reason),
        'origin',t.origin,'destination',t.destination,'note',t.note,
        'unit_price_vnd',p.unit_price_vnd::text,'other_fee_vnd',p.other_fee_vnd::text,
        'fee_lines',sokhach._fee_lines(t.id,NULL),
        -- COT-CUOC-TAU-01: cước nội địa người nhập ghi để tách đơn giá trọn gói; không nằm trong phép cộng nợ nào.
        'domestic_vnd',(SELECT d.domestic_vnd::text FROM sokhach.trip_domestic_rev d WHERE d.trip_id=t.id ORDER BY d.id DESC LIMIT 1),
        'has_typed_fee',EXISTS (SELECT 1 FROM sokhach.trip_fee_line fl JOIN sokhach.fee_type ft ON ft.id=fl.fee_type_id
            WHERE fl.trip_id=t.id AND fl.voided_by_event IS NULL
              AND coalesce(ft.system_key,'') NOT IN ('other','discount','initial')),
        'amount_vnd',CASE WHEN t.status='confirmed' THEN sokhach._trip_total(p.unit_price_vnd,p.other_fee_vnd,t.container,t.id,vat.base,vat.rate_pct)::text END,
        'vat_vnd',CASE WHEN t.status='confirmed' THEN sokhach._trip_vat(p.unit_price_vnd,p.other_fee_vnd,t.container,t.id,vat.base,vat.rate_pct)::text END,
        'is_fee_only',p.unit_price_vnd IS NULL AND p.other_fee_vnd IS NOT NULL
            AND (t.container IS NULL OR t.container=''),
        'is_missing_price',p.unit_price_vnd IS NULL AND NOT
            (p.other_fee_vnd IS NOT NULL AND (t.container IS NULL OR t.container='')),
        -- BO-KHOA-THANG-01: người sửa được mọi tháng; khóa tháng (month_locks) chỉ để máy đọc.
        'editable',t.status='confirmed','info_editable',true)
        ORDER BY t.debt_month,t.id),'[]'::jsonb),
        count(*) FILTER (WHERE t.status='pending_review' OR p.unit_price_vnd IS NULL AND NOT
            (p.other_fee_vnd IS NOT NULL AND (t.container IS NULL OR t.container='')))
    INTO v_trips,v_pending FROM sokhach.v_trip_current t
    LEFT JOIN LATERAL (SELECT unit_price_vnd,other_fee_vnd FROM sokhach.trip_price_rev
        WHERE trip_id=t.id ORDER BY id DESC LIMIT 1) p ON true LEFT JOIN LATERAL sokhach._vat_at(t.customer_id,t.debt_month) vat ON true
    -- Audit SQL 23/11/2026 (F4): lý do lúc dán đọc một lượt: mỗi event tạo chuyến của sổ bung mảng `trips` đúng một lần
    -- (trước: mỗi chuyến bung lại cả mảng của lô nó, bậc hai theo cỡ lô).
    LEFT JOIN (SELECT (x->>'trip_id')::bigint AS trip_id, x->>'review_reason' AS reason
        FROM (SELECT DISTINCT tr.created_by_event FROM sokhach.trip tr WHERE tr.customer_id=get_ledger.customer_id) ev
        JOIN sokhach.event e ON e.id=ev.created_by_event
        CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(e."after"->'trips')='array' THEN e."after"->'trips' ELSE '[]'::jsonb END) x
        WHERE x ? 'review_reason') pr ON pr.trip_id=t.id
    WHERE NOT t.deleted AND t.customer_id=get_ledger.customer_id;
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'month',debt_month,
        'trip_id',trip_id,'legacy_row_id',legacy_row_id,'amount_vnd',amount_vnd::text,'note',note,'at',at)
        ORDER BY debt_month,id),'[]'::jsonb) INTO v_adjustments
    FROM sokhach.v_adjustment_current WHERE v_adjustment_current.customer_id=get_ledger.customer_id;
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'pid',r.pid,'date',r.date,
        'method',r.method,'reference',r.reference,'amount_vnd',r.amount_vnd::text,'void_reason',r.void_reason,
        'offset_pair_id',(SELECT id FROM sokhach.offset_pair WHERE target_receipt_id=r.id),
        'counterparty_customer_id',(SELECT source_customer_id FROM sokhach.offset_pair WHERE target_receipt_id=r.id),
        'counterparty_name',(SELECT c.name FROM sokhach.offset_pair p JOIN sokhach.customer c
            ON c.id=p.source_customer_id WHERE p.target_receipt_id=r.id),
        'voided_on',r.voided_on,'voided_by_event',r.voided_by_event,'allocations',
        (SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.id,'month',l.debt_month,
            'kind',l.kind,'amount_vnd',l.amount_vnd::text,'superseded_by_event',
            l.superseded_by_event) ORDER BY l.id),'[]'::jsonb)
            -- Audit SQL 23/11/2026 (F4): bỏ các bản phân bổ cũ đã bị phân bổ lại thay; giữ dòng còn hiệu lực và dòng bị chính
            -- lệnh hủy phiếu thay (tháng của phiếu đã hủy). Số dòng không còn tăng theo số lần phân bổ lại.
            FROM sokhach.receipt_line l WHERE l.receipt_id=r.id
              AND (l.superseded_by_event IS NULL OR l.superseded_by_event=r.voided_by_event))) ORDER BY r.date,r.pid COLLATE "C"),'[]'::jsonb)
    INTO v_receipts FROM sokhach.receipt r WHERE r.customer_id=get_ledger.customer_id;
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.id,'month',o.debt_month,
        'amount_vnd',o.amount_vnd::text,'editable',false) ORDER BY o.debt_month),'[]'::jsonb)
    INTO v_opening FROM sokhach.opening_balance o
    JOIN sokhach.cutover_customer cc ON (cc.customer_id,cc.cutover_id)=(o.customer_id,o.cutover_id)
    JOIN sokhach.cutover c ON c.id=cc.cutover_id
    WHERE o.customer_id=get_ledger.customer_id AND cc.status='active' AND c.status='active';
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.id,'month',CASE WHEN l.kind='trip' THEN (cur.data->>'month')::date ELSE l.debt_month END,
        'kind',l.kind,'display',l.display,'source_total_vnd',l.source_total_vnd::text,
        'fee_lines',sokhach._fee_lines(NULL,l.id),
        'has_typed_fee',EXISTS (SELECT 1 FROM sokhach.trip_fee_line fl JOIN sokhach.fee_type ft ON ft.id=fl.fee_type_id
            WHERE fl.legacy_row_id=l.id AND fl.voided_by_event IS NULL
              AND coalesce(ft.system_key,'') NOT IN ('other','discount','initial')),
        -- Lần sửa phí đầu tiên đổi TOTAL sổ gốc sang đơn giá + tổng khoản; cờ báo trước số sẽ đổi.
        'counted_differs',l.kind='trip' AND cur.data->>'unit_price_vnd' IS NOT NULL
            AND (cur.data->>'counted_vnd')::bigint<>(cur.data->>'unit_price_vnd')::bigint
              +coalesce((SELECT sum(fl.amount_vnd) FROM sokhach.trip_fee_line fl
                WHERE fl.legacy_row_id=l.id AND fl.voided_by_event IS NULL),0),
        -- VAT-SO-02: VAT của dòng sổ gốc (NULL khi tháng của dòng không VAT); Thành tiền trên màn = counted_vnd + số này.
        'vat_vnd',lv.vat_vnd::text,
        -- NGAY-THU-GOC-01: khoản thu sổ gốc chỉ có current khi ngày thu đã sửa trên web; display giữ nguyên ô của sổ gốc.
        'historical',true,'editable',l.kind='trip','current',CASE WHEN l.kind='trip' THEN cur.data
            WHEN cur.data ? 'created_by_event' AND cur.data->>'event_date' IS NOT NULL
            THEN jsonb_build_object('event_date',cur.data->'event_date') END) ORDER BY l.debt_month,l.id),'[]'::jsonb)
    INTO v_legacy FROM sokhach.legacy_row l
    CROSS JOIN LATERAL (SELECT sokhach._legacy_current(l.id) AS data) cur
    LEFT JOIN (SELECT c.legacy_row_id,c.vat_vnd FROM sokhach.v_charge_computed c
        WHERE c.customer_id=get_ledger.customer_id AND c.legacy_row_id IS NOT NULL) lv ON lv.legacy_row_id=l.id
    JOIN sokhach.cutover_customer cc ON (cc.customer_id,cc.cutover_id)=(l.customer_id,l.cutover_id)
    JOIN sokhach.cutover c ON c.id=cc.cutover_id
    WHERE l.customer_id=get_ledger.customer_id AND cc.status='active' AND c.status='active' AND NOT (cur.data->>'deleted')::boolean;
    v_events:=sokhach._ledger_events(get_ledger.customer_id);
    -- Cờ khóa đã ghi của mọi tháng (kể cả tháng không chuyến); thiếu hàng thì
    -- chỉ today_month mở. Giao diện dùng hai trường này, không đoán theo đồng hồ máy.
    SELECT coalesce(jsonb_agg(jsonb_build_object('month',ms.month,'locked',ms.locked)
        ORDER BY ms.month),'[]'::jsonb) INTO v_locks
    FROM sokhach.month_state ms WHERE ms.customer_id=get_ledger.customer_id;
    RETURN jsonb_build_object('status','active','customer_id',customer_id,'fee_columns',sokhach._fee_columns(customer_id),
        'today_month',date_trunc('month',clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
        'month_locks',v_locks,
        'version',v_version,'months',v_months,'total_outstanding_vnd',v_total::bigint::text,
        'pending_count',v_pending,'trips',v_trips,'adjustments',v_adjustments,
        'receipts',v_receipts,'opening',v_opening,'source_exceptions',v_flags,
        'legacy_rows',v_legacy,'events',v_events,
        -- VAT-SO-01: các mốc VAT của sổ, cũ → mới; tháng M dùng mốc cuối có from_month ≤ M.
        'vat',coalesce((SELECT jsonb_agg(jsonb_build_object('from_month',v.from_month,'base',v.base,'rate_pct',v.rate_pct)
            ORDER BY v.from_month,v.id) FROM sokhach.customer_vat v WHERE v.customer_id=get_ledger.customer_id),'[]'::jsonb),
        'outgoing_offsets',coalesce((SELECT jsonb_agg(jsonb_build_object(
            'offset_pair_id',p.id,'pid',p.source_pid,'date',p.date,'method','CẤN TRỪ',
            'amount_vnd',(-p.amount_vnd)::text,'void_reason',p.void_reason,
            'voided_by_event',p.voided_by_event,'counterparty_customer_id',p.target_customer_id,
            'counterparty_name',c.name) ORDER BY p.date,p.source_pid COLLATE "C")
            FROM sokhach.offset_pair p JOIN sokhach.customer c ON c.id=p.target_customer_id
            WHERE p.source_customer_id=get_ledger.customer_id),'[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION sokhach.get_dashboard_debt() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp SET jit = off AS $$
-- DASH-03 (29/10/2026). Nhóm hạn trả theo tháng nợ (giờ VN): nợ tháng M đến hạn cuối tháng M+1,
-- số tháng quá hạn = (tháng hiện tại - M) - 1: dưới 0 chưa đến hạn, 0 đến hạn cuối tháng này, 1-2, 3-6, từ 7.
-- Rủi ro cao = có nợ quá hạn và (quá hạn từ 3 tháng, hoặc hơn 60 ngày chưa trả hay chưa trả lần nào, hoặc
-- hơn 90 ngày không đi hàng hay chưa có chuyến); còn nợ quá hạn khác là theo dõi. Lần trả: phiếu chưa hủy
-- (cả cấn trừ) và dòng thu sổ gốc chưa xóa; lần đi hàng: chuyến chưa xóa, không tính đã loại, và dòng chuyến
-- sổ gốc chưa xóa. Ngày của dòng không có ngày lấy cuối tháng của dòng (exact=false).
-- Ngày trả là ngày tiền về, đọc cùng luật với get_receipt_book (BANG-THU-01): dòng thu sổ gốc lấy ngày đã sửa trên web, rồi display.date, rồi raw_date, chỉ nhận
-- ngày từ 12 tháng trước tháng nợ tới lúc nạp sổ và hôm nay, bỏ dòng số tiền 0 hoặc trống; phiếu web có đuôi ngày tạm giữ ngày phiếu
-- nhưng exact=false. Lấy ngày muộn nhất, cả ngày tạm; bằng ngày thì ưu tiên dòng rõ ngày.
-- Thu/phát sinh tháng này cộng đúng dòng Tổng tháng của get_ledger (DA-THU-01) qua mọi sổ đang hoạt động.
-- Tổng cộng bằng numeric (không ép bigint) để không tràn số khi cộng nhiều sổ.
-- DASH-08 (9/11/2026): this_month.customers là thu/phát sinh tháng này từng sổ có số khác 0 (cả sổ đã hết nợ), để Tổng quan
-- lọc thẻ Thu tháng theo mặt hàng / nhóm khách; cộng các sổ đúng bằng charges_vnd / received_vnd của this_month.
-- KHACH-MOI-01 (19/11/2026): sổ mới = chuyến đầu (sớm nhất, cùng luật ngày với lần đi hàng) cách hôm nay ≤ 60 ngày (người dùng
-- rút từ 90 xuống 60 ngày cùng ngày) và không có
-- lần trả nào sớm hơn chuyến đầu quá 7 ngày. no_pay: đủ 30 ngày từ chuyến đầu mà chưa trả lần nào; slow: chuyến cũ nhất còn chưa
-- trả đủ quá 45 ngày. Sổ có nợ mốc từ tháng trước tháng của chuyến đầu cũng không phải sổ mới (sổ tách từ khách cũ).
-- Chuyến chưa trả đủ = các chuyến mới nhất cộng lại vừa phủ số còn nợ của sổ (nợ cũ trả trước). Tiền chuyến tính như số dư:
-- chuyến đã xác nhận (giá mới nhất) và dòng chuyến sổ gốc (thành tiền sổ gốc), cộng dòng điều chỉnh gắn với chuyến đó;
-- chỉ để xếp, không cộng vào số nào; chuyến chưa có giá không tính. Chỉ là cờ đọc: không đổi nhóm hạn trả, mức rủi ro hay tiền.
DECLARE d date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date; m date := date_trunc('month', d)::date;
BEGIN
  PERFORM sokhach._actor();
  RETURN (WITH act AS (
      SELECT c.id,c.name,c.commodity_id,c.transport_mode,cc.cutover_id,(x.frozen_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS frozen
        FROM sokhach.customer c
        JOIN sokhach.cutover_customer cc ON cc.customer_id=c.id AND cc.status='active'
        JOIN sokhach.cutover x ON x.id=cc.cutover_id AND x.status='active'
       WHERE NOT c.archived),
    om AS (SELECT v.customer_id,v.debt_month,v.outstanding_vnd,
        ((extract(year FROM m)-extract(year FROM v.debt_month))*12
          +extract(month FROM m)-extract(month FROM v.debt_month))::int-1 AS late
        FROM sokhach.v_outstanding_month v JOIN act ON act.id=v.customer_id),
    debtor AS (SELECT act.*,s.total FROM act
        JOIN (SELECT customer_id,sum(outstanding_vnd) AS total FROM om GROUP BY customer_id) s ON s.customer_id=act.id
       WHERE s.total>0),
    tier AS (SELECT om.customer_id,
        coalesce(sum(om.outstanding_vnd) FILTER (WHERE om.late<0),0) AS t0,
        coalesce(sum(om.outstanding_vnd) FILTER (WHERE om.late=0),0) AS t1,
        coalesce(sum(om.outstanding_vnd) FILTER (WHERE om.late BETWEEN 1 AND 2),0) AS t2,
        coalesce(sum(om.outstanding_vnd) FILTER (WHERE om.late BETWEEN 3 AND 6),0) AS t3,
        coalesce(sum(om.outstanding_vnd) FILTER (WHERE om.late>=7),0) AS t4,
        min(om.debt_month) FILTER (WHERE om.outstanding_vnd>0) AS oldest,
        coalesce(jsonb_agg(jsonb_build_object('month',om.debt_month,'outstanding_vnd',om.outstanding_vnd::text)
          ORDER BY om.debt_month) FILTER (WHERE om.outstanding_vnd<>0),'[]'::jsonb) AS months
        FROM om JOIN debtor b ON b.id=om.customer_id GROUP BY om.customer_id),
    leg_trip AS (SELECT l.id,l.customer_id,coalesce(r.debt_month,l.debt_month) AS mon,
        CASE WHEN r.id IS NULL THEN sokhach._legacy_date(l.display->>'date') ELSE r.event_date END AS dt,
        l.source_total_vnd AS amt
        FROM sokhach.legacy_row l JOIN debtor b ON (b.id,b.cutover_id)=(l.customer_id,l.cutover_id)
        LEFT JOIN LATERAL (SELECT x.id,x.debt_month,x.event_date,x.deleted FROM sokhach.legacy_trip_rev x
            WHERE x.legacy_row_id=l.id ORDER BY x.id DESC LIMIT 1) r ON true
       WHERE l.kind='trip' AND NOT coalesce(r.deleted,false)),
    leg_pay AS (SELECT l.customer_id,l.debt_month AS mon,
        CASE WHEN p.dt BETWEEN (l.debt_month-interval '12 months')::date AND least(b.frozen,d) THEN p.dt END AS dt
        FROM sokhach.legacy_row l JOIN debtor b ON (b.id,b.cutover_id)=(l.customer_id,l.cutover_id)
        LEFT JOIN LATERAL (SELECT x.deleted,x.event_date FROM sokhach.legacy_trip_rev x WHERE x.legacy_row_id=l.id ORDER BY x.id DESC LIMIT 1) r ON true
        CROSS JOIN LATERAL (SELECT coalesce(r.event_date,sokhach._legacy_date(l.display->>'date'),sokhach._legacy_pay_date(l.display->>'raw_date')) AS dt) p
       WHERE l.kind='receipt' AND l.source_total_vnd IS NOT NULL AND l.source_total_vnd<>0 AND NOT coalesce(r.deleted,false)),
    pay_day AS (SELECT r.customer_id,r.date AS dt,
               coalesce(r.reference !~ '( \(ngày tượng trưng\)| · ngày theo cuối tháng khối Sheet)$',true) AS exact
          FROM sokhach.receipt r JOIN debtor b ON b.id=r.customer_id WHERE r.voided_on IS NULL
        UNION ALL
        SELECT customer_id,coalesce(dt,least((mon+interval '1 month')::date-1,d)),dt IS NOT NULL FROM leg_pay),
    pay_last AS (SELECT DISTINCT ON (customer_id) customer_id,dt,exact FROM pay_day ORDER BY customer_id,dt DESC,exact DESC),
    trip_day AS (SELECT t.customer_id,coalesce(t.event_date,least((t.debt_month+interval '1 month')::date-1,d)) AS dt,
               t.event_date IS NOT NULL AS exact
          FROM sokhach.v_trip_current t JOIN debtor b ON b.id=t.customer_id
         WHERE NOT t.deleted AND t.status<>'rejected'
        UNION ALL
        SELECT customer_id,coalesce(dt,least((mon+interval '1 month')::date-1,d)),dt IS NOT NULL
          FROM leg_trip),
    trip_last AS (SELECT DISTINCT ON (customer_id) customer_id,dt,exact FROM trip_day ORDER BY customer_id,dt DESC,exact DESC),
    trip_first AS (SELECT DISTINCT ON (customer_id) customer_id,dt,exact FROM trip_day ORDER BY customer_id,dt,exact DESC),
    newb AS (SELECT f.customer_id,f.dt FROM trip_first f JOIN debtor b ON b.id=f.customer_id WHERE f.dt>=d-60
        AND NOT EXISTS (SELECT 1 FROM pay_day p WHERE p.customer_id=f.customer_id AND p.dt<f.dt-7)
        AND NOT EXISTS (SELECT 1 FROM sokhach.opening_balance o WHERE o.customer_id=b.id AND o.cutover_id=b.cutover_id
            AND o.amount_vnd<>0 AND o.debt_month<date_trunc('month',f.dt)::date)),
    new_adj AS (SELECT a.trip_id,a.legacy_row_id,sum(a.amount_vnd) AS amt
          FROM sokhach.v_adjustment_current a JOIN newb n ON n.customer_id=a.customer_id
         WHERE a.trip_id IS NOT NULL OR a.legacy_row_id IS NOT NULL GROUP BY a.trip_id,a.legacy_row_id),
    computed AS MATERIALIZED (SELECT c.customer_id,c.debt_month,c.legacy_row_id,c.amount_vnd
          FROM sokhach.v_charge_computed c JOIN act ON act.id=c.customer_id),
    new_trip AS (SELECT t.customer_id,coalesce(t.event_date,least((t.debt_month+interval '1 month')::date-1,d)) AS dt,t.id AS k,
               sokhach._trip_total(p.unit_price_vnd,p.other_fee_vnd,t.container,t.id,vat.base,vat.rate_pct)+coalesce(j.amt,0) AS amt
          FROM sokhach.v_trip_current t JOIN newb n ON n.customer_id=t.customer_id
          LEFT JOIN LATERAL (SELECT unit_price_vnd,other_fee_vnd FROM sokhach.trip_price_rev
              WHERE trip_id=t.id ORDER BY id DESC LIMIT 1) p ON true LEFT JOIN LATERAL sokhach._vat_at(t.customer_id,t.debt_month) vat ON true
          LEFT JOIN new_adj j ON j.trip_id=t.id
         WHERE NOT t.deleted AND t.status='confirmed'
        UNION ALL
        SELECT l.customer_id,coalesce(l.dt,least((l.mon+interval '1 month')::date-1,d)),-l.id,
               l.amt+coalesce(j.amt,0)+coalesce(v.amount_vnd,0)
          FROM leg_trip l JOIN newb n ON n.customer_id=l.customer_id LEFT JOIN new_adj j ON j.legacy_row_id=l.id
          LEFT JOIN computed v ON v.legacy_row_id=l.id),
    -- Đi từ chuyến mới nhất về cũ: chuyến đầu tiên làm tổng vừa phủ số còn nợ là chuyến cũ nhất chưa trả đủ;
    -- không phủ nổi (còn nợ từ mốc hay điều chỉnh) thì là chuyến cũ nhất.
    new_unpaid AS (SELECT DISTINCT ON (customer_id) customer_id,dt FROM (
        SELECT n.customer_id,n.dt,b.total,
               sum(n.amt) OVER (PARTITION BY n.customer_id ORDER BY n.dt DESC,n.k DESC ROWS UNBOUNDED PRECEDING) AS cum
          FROM new_trip n JOIN debtor b ON b.id=n.customer_id WHERE n.amt>0) x
        ORDER BY customer_id,(cum>=total) DESC,CASE WHEN cum>=total THEN cum ELSE -cum END),
    base AS (SELECT b.id,b.name,cm.name AS commodity,b.transport_mode,b.total,t.t0,t.t1,t.t2,t.t3,t.t4,
        t.t2+t.t3+t.t4 AS overdue,t.t3+t.t4 AS long_overdue,t.oldest,t.months,
        p.dt AS pay_day,p.exact AS pay_exact,CASE WHEN p.dt IS NOT NULL THEN greatest(d-p.dt,0) END AS pay_days,
        tr.dt AS trip_day,tr.exact AS trip_exact,CASE WHEN tr.dt IS NOT NULL THEN greatest(d-tr.dt,0) END AS trip_days,
        tf.dt AS first_trip_day,tf.exact AS first_trip_exact,n.customer_id IS NOT NULL AS is_new,
        CASE WHEN n.customer_id IS NOT NULL THEN u.dt END AS unpaid_day,
        CASE WHEN n.customer_id IS NULL THEN NULL
             WHEN p.dt IS NULL AND d-n.dt>=30 THEN 'no_pay'
             WHEN u.dt IS NOT NULL AND d-u.dt>45 THEN 'slow' END AS new_flag
        FROM debtor b JOIN tier t ON t.customer_id=b.id
        LEFT JOIN pay_last p ON p.customer_id=b.id LEFT JOIN trip_last tr ON tr.customer_id=b.id
        LEFT JOIN trip_first tf ON tf.customer_id=b.id LEFT JOIN newb n ON n.customer_id=b.id
        LEFT JOIN new_unpaid u ON u.customer_id=b.id
        LEFT JOIN sokhach.commodity cm ON cm.id=b.commodity_id),
    ranked AS (SELECT r.*,CASE WHEN r.overdue<=0 THEN 'ok'
        WHEN r.long_overdue>0 OR r.pay_days IS NULL OR r.pay_days>60 OR r.trip_days IS NULL OR r.trip_days>90 THEN 'high'
        ELSE 'watch' END AS risk FROM base r),
    -- Như month_keys của get_ledger: sổ không có dòng tháng này thì tháng này không có số.
    keyed AS (SELECT a.id,a.cutover_id FROM act a WHERE
        EXISTS (SELECT 1 FROM sokhach.v_outstanding_month v WHERE v.customer_id=a.id AND v.debt_month=m)
        OR EXISTS (SELECT 1 FROM sokhach.v_trip_current t WHERE NOT t.deleted AND t.customer_id=a.id AND t.debt_month=m)
        OR EXISTS (SELECT 1 FROM sokhach.receipt r WHERE r.customer_id=a.id AND r.voided_on IS NULL
          AND date_trunc('month',r.date)::date=m)),
    flow_c AS (SELECT k.id,
        coalesce(s.source_charge_vnd,(SELECT sum(o.amount_vnd) FROM sokhach.opening_balance o
            WHERE o.customer_id=k.id AND o.cutover_id=k.cutover_id AND o.debt_month=m),0)
          +coalesce((SELECT sum(c.amount_vnd) FROM computed c WHERE c.customer_id=k.id AND c.debt_month=m),0)
          +coalesce((SELECT sum(a.amount_vnd) FROM sokhach.v_adjustment_current a
              LEFT JOIN sokhach.legacy_row lr ON lr.id=a.legacy_row_id
              WHERE a.customer_id=k.id AND a.debt_month=m AND lr.kind IS DISTINCT FROM 'receipt'),0) AS charges,
        coalesce(s.source_receipt_vnd,0)
          +coalesce((SELECT sum(r.amount_vnd) FROM sokhach.receipt r
              WHERE r.customer_id=k.id AND r.voided_on IS NULL AND date_trunc('month',r.date)::date=m),0)
          -coalesce((SELECT sum(o.amount_vnd) FROM sokhach.v_offset_outgoing o
              WHERE o.customer_id=k.id AND o.debt_month=m),0)
          -coalesce((SELECT sum(a.amount_vnd) FROM sokhach.v_adjustment_current a
              JOIN sokhach.legacy_row lr ON lr.id=a.legacy_row_id AND lr.kind='receipt'
              WHERE a.customer_id=k.id AND a.debt_month=m),0) AS received
        FROM keyed k LEFT JOIN LATERAL (SELECT mc.source_charge_vnd,mc.source_receipt_vnd
            FROM sokhach.cutover_month_check mc
           WHERE mc.customer_id=k.id AND mc.cutover_id=k.cutover_id AND mc.debt_month=m
             AND mc.source_charge_vnd IS NOT NULL AND mc.source_receipt_vnd IS NOT NULL) s ON true),
    flow AS (SELECT coalesce(sum(charges),0) AS charges,coalesce(sum(received),0) AS received FROM flow_c)
  SELECT jsonb_build_object('as_of',d::text,'month',m::text,
    'rule',jsonb_build_object('due_after_months',1,'long_overdue_months',3,'no_pay_days',60,'no_trip_days',90,'active_trip_days',30,
      'new_days',60,'new_no_pay_days',30,'new_unpaid_days',45),
    'receivable_vnd',(SELECT coalesce(sum(total),0)::text FROM ranked),
    'due_tiers',(SELECT jsonb_build_array(
        jsonb_build_object('tier','not_due','receivable_vnd',coalesce(sum(t0),0)::text),
        jsonb_build_object('tier','due_this_month','receivable_vnd',coalesce(sum(t1),0)::text),
        jsonb_build_object('tier','late_1_2','receivable_vnd',coalesce(sum(t2),0)::text),
        jsonb_build_object('tier','late_3_6','receivable_vnd',coalesce(sum(t3),0)::text),
        jsonb_build_object('tier','late_over_6','receivable_vnd',coalesce(sum(t4),0)::text)) FROM ranked),
    'summary',(SELECT jsonb_build_object('overdue_vnd',coalesce(sum(overdue),0)::text,
        'long_overdue_vnd',coalesce(sum(long_overdue),0)::text,
        'overdue_customers',count(*) FILTER (WHERE overdue>0),'high_customers',count(*) FILTER (WHERE risk='high'),
        'high_overdue_vnd',coalesce(sum(overdue) FILTER (WHERE risk='high'),0)::text) FROM ranked),
    'this_month',(SELECT jsonb_build_object('month',m::text,'charges_vnd',charges::text,'received_vnd',received::text,
        'customers',(SELECT coalesce(jsonb_agg(jsonb_build_object('customer_id',f.id,'commodity',cm.name,
            'transport_mode',a.transport_mode,'charges_vnd',f.charges::text,'received_vnd',f.received::text) ORDER BY f.id),'[]'::jsonb)
          FROM flow_c f JOIN act a ON a.id=f.id LEFT JOIN sokhach.commodity cm ON cm.id=a.commodity_id
         WHERE f.charges<>0 OR f.received<>0)) FROM flow),
    'customers',coalesce((SELECT jsonb_agg(jsonb_build_object('customer_id',id,'name',name,'commodity',commodity,
        'transport_mode',transport_mode,'outstanding_vnd',total::text,
        'tiers_vnd',jsonb_build_array(t0::text,t1::text,t2::text,t3::text,t4::text),
        'overdue_vnd',overdue::text,'long_overdue_vnd',long_overdue::text,'oldest_open_month',oldest::text,
        'last_receipt_date',pay_day::text,'last_receipt_exact',pay_exact,'pay_days',pay_days,
        'last_trip_date',trip_day::text,'last_trip_exact',trip_exact,'trip_days',trip_days,
        'risk',risk,'months',months,'first_trip_day',first_trip_day::text,'first_trip_exact',first_trip_exact,
        'is_new',is_new,'new_flag',new_flag,'oldest_unpaid_trip_day',unpaid_day::text) ORDER BY overdue DESC,total DESC,name COLLATE "C",id) FROM ranked),'[]'::jsonb)));
END $$;

CREATE OR REPLACE FUNCTION sokhach.get_receipt_book(p_month date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp AS $$
-- BANG-THU-01. Tháng tính theo ngày tiền về, khác "Đã thu" của sổ ở tháng có dòng Sheet (DA-THU-01 giữ nguyên): Sheet ghi khoản thu
-- ở khối tháng nợ. Gồm phiếu web chưa hủy và dòng thu sổ gốc chưa xóa; cấn trừ không phải tiền mới vào nên liệt kê riêng.
-- Dòng Sheet số tiền 0 là ô công thức trống, không liệt kê. Không rõ ngày (date NULL, nằm ở tháng của khối, không cộng vào tổng tháng): Sheet không đọc được ngày; ngày sau lúc nạp sổ hoặc sau
-- hôm nay; ngày trước tháng của khối hơn 12 tháng; phiếu đặt ngày cuối tháng khối vì Sheet không ghi ngày (MAY-DOI-SOAT-01).
-- Mọi tháng cộng lại, mọi sổ cộng lại bằng đúng tổng received_vnd của get_ledger: dòng chỉ đổi tháng, không thêm bớt tiền.
DECLARE d date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date; v_this date := date_trunc('month', d)::date;
        v_month date := coalesce(p_month, v_this);
BEGIN
  PERFORM sokhach._actor();
  IF date_trunc('month', v_month)::date <> v_month THEN RAISE EXCEPTION 'INVALID_MONTH'; END IF;
  RETURN (WITH act AS (
      SELECT c.id,c.name,cc.cutover_id,(x.frozen_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS frozen FROM sokhach.customer c
        JOIN sokhach.cutover_customer cc ON cc.customer_id=c.id AND cc.status='active'
        JOIN sokhach.cutover x ON x.id=cc.cutover_id AND x.status='active'
       WHERE NOT c.archived),
    sheet AS (
      SELECT l.id,l.customer_id,a.name,l.debt_month,l.source_total_vnd AS amount,q.dt,
        -- Ghi chú: chữ người gõ; ô chỉ có ngày mà ngày đã nhận thì không lặp lại, ngày không nhận thì giữ để người đọc thấy đã gõ gì.
        nullif(concat_ws(' · ',
          CASE WHEN t.raw ~ '^[0-9]{5}(\.0+)?$' THEN CASE WHEN q.dt IS NULL THEN to_char(p.dt,'DD/MM/YYYY') END
               WHEN q.dt IS NOT NULL AND t.raw ~ '^([0-9]{1,2}[/.-][0-9]{1,2}[/.-][0-9]{4}|[0-9]{4}-[0-9]{1,2}-[0-9]{1,2})$' THEN NULL
               ELSE nullif(t.raw,'') END,
          CASE WHEN t.note=t.raw OR t.note ~ '^([0-9]{1,2}[/.-][0-9]{1,2}[/.-][0-9]{4}|[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}( [0-9:]+)?)$' THEN NULL
               ELSE nullif(t.note,'') END),'') AS note
        FROM sokhach.legacy_row l JOIN act a ON (a.id,a.cutover_id)=(l.customer_id,l.cutover_id)
        CROSS JOIN LATERAL (SELECT btrim(coalesce(l.display->>'raw_date','')) AS raw,btrim(coalesce(l.display->>'note','')) AS note) t
        LEFT JOIN LATERAL (SELECT r.deleted,r.event_date FROM sokhach.legacy_trip_rev r WHERE r.legacy_row_id=l.id ORDER BY r.id DESC LIMIT 1) rev ON true
        -- NGAY-THU-GOC-01: ngày đã sửa trên web đứng trước ngày đọc từ ô sổ gốc.
        CROSS JOIN LATERAL (SELECT coalesce(rev.event_date,sokhach._legacy_date(l.display->>'date'),sokhach._legacy_pay_date(t.raw)) AS dt) p
        CROSS JOIN LATERAL (SELECT CASE WHEN p.dt BETWEEN (l.debt_month-interval '12 months')::date AND least(a.frozen,d) THEN p.dt END AS dt) q
       WHERE l.kind='receipt' AND l.source_total_vnd IS NOT NULL AND l.source_total_vnd<>0 AND NOT coalesce(rev.deleted,false)),
    web AS (
      SELECT r.id,r.pid,r.customer_id,a.name,date_trunc('month',r.date)::date AS book_month,r.amount_vnd AS amount,r.method,
        CASE WHEN r.reference ~ '( \(ngày tượng trưng\)| · ngày theo cuối tháng khối Sheet)$' THEN NULL ELSE r.date END AS dt,
        -- Tiền tố và đuôi kỹ thuật (reference, review_reference, NO_DATE_NOTE, ghi tay "ngày tượng trưng") không lên màn.
        regexp_replace(regexp_replace(coalesce(r.reference,''),'^Sheet( #[^:]*)?(: ?|$)',''),'( \(ngày tượng trưng\)| · ngày theo cuối tháng khối Sheet)$','') AS note
        FROM sokhach.receipt r JOIN act a ON a.id=r.customer_id
       WHERE r.voided_on IS NULL AND NOT EXISTS (SELECT 1 FROM sokhach.offset_pair o WHERE o.target_receipt_id=r.id)),
    items AS (
      SELECT 'sheet'::text AS source,s.id,NULL::text AS pid,s.customer_id,s.name,s.debt_month AS book_month,s.amount,s.dt,NULL::text AS method,s.note FROM sheet s
      UNION ALL
      SELECT 'web',w.id,w.pid,w.customer_id,w.name,w.book_month,w.amount,w.dt,w.method,
        CASE WHEN w.note ~ '^([0-9]{1,2}[/.-][0-9]{1,2}[/.-][0-9]{4}|[0-9]{5}(\.0+)?)$' AND sokhach._legacy_pay_date(w.note)=w.dt THEN NULL
             WHEN w.note ~ '^[0-9]{5}(\.0+)?$' THEN to_char(sokhach._legacy_pay_date(w.note),'DD/MM/YYYY') ELSE nullif(w.note,'') END
        FROM web w),
    placed AS (SELECT i.*,date_trunc('month',coalesce(i.dt,i.book_month))::date AS month FROM items i),
    idx AS (
      SELECT p.month,coalesce(sum(p.amount) FILTER (WHERE p.dt IS NOT NULL),0) AS total,count(*) FILTER (WHERE p.dt IS NOT NULL) AS n,
             coalesce(sum(p.amount) FILTER (WHERE p.dt IS NULL),0) AS undated,count(*) FILTER (WHERE p.dt IS NULL) AS undated_n
        FROM placed p GROUP BY p.month
      UNION ALL SELECT v_this,0,0,0,0 WHERE NOT EXISTS (SELECT 1 FROM placed p WHERE p.month=v_this)),
    cur AS (
      SELECT p.*,jsonb_build_object('source',p.source,'id',p.id,'pid',p.pid,'customer_id',p.customer_id,'name',p.name,'date',p.dt,
          'book_month',p.book_month,'amount_vnd',p.amount::text,'method',p.method,'note',p.note,
          'allocations',CASE WHEN p.source='web' THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('month',x.debt_month,'kind',x.kind,'amount_vnd',x.amount::text)
              ORDER BY x.debt_month,x.kind),'[]'::jsonb) FROM (SELECT l.debt_month,l.kind,sum(l.amount_vnd) AS amount
              FROM sokhach.v_receipt_line_active l WHERE l.receipt_id=p.id GROUP BY 1,2) x) ELSE '[]'::jsonb END) AS js
        FROM placed p WHERE p.month=v_month)
    SELECT jsonb_build_object('month',v_month,'as_of',d,'today_month',v_this,
      'months',(SELECT jsonb_agg(jsonb_build_object('month',m.month,'total_vnd',m.total::text,'count',m.n,
          'undated_vnd',m.undated::text,'undated_count',m.undated_n) ORDER BY m.month DESC) FROM idx m),
      'summary',(SELECT jsonb_build_object('total_vnd',coalesce(sum(c.amount) FILTER (WHERE c.dt IS NOT NULL),0)::text,
          'count',count(*) FILTER (WHERE c.dt IS NOT NULL),'customers',count(DISTINCT c.customer_id) FILTER (WHERE c.dt IS NOT NULL),
          'undated_vnd',coalesce(sum(c.amount) FILTER (WHERE c.dt IS NULL),0)::text,'undated_count',count(*) FILTER (WHERE c.dt IS NULL),
          'today_vnd',coalesce(sum(c.amount) FILTER (WHERE c.dt=d),0)::text,'today_count',count(*) FILTER (WHERE c.dt=d),
          'has_sheet',coalesce(bool_or(c.source='sheet'),false)) FROM cur c),
      'days',(SELECT coalesce(jsonb_agg(jsonb_build_object('date',g.dt,'total_vnd',g.total::text,'count',g.n,'rows',g.rows) ORDER BY g.dt DESC),'[]'::jsonb)
        FROM (SELECT c.dt,sum(c.amount) AS total,count(*) AS n,jsonb_agg(c.js ORDER BY c.amount DESC,c.name COLLATE "C",c.source,c.id) AS rows
                FROM cur c WHERE c.dt IS NOT NULL GROUP BY c.dt) g),
      'undated',(SELECT coalesce(jsonb_agg(c.js ORDER BY c.amount DESC,c.name COLLATE "C",c.source,c.id),'[]'::jsonb) FROM cur c WHERE c.dt IS NULL),
      'customers',(SELECT coalesce(jsonb_agg(jsonb_build_object('customer_id',g.customer_id,'name',g.name,'total_vnd',g.total::text,'count',g.n,
          'undated_vnd',g.undated::text,'undated_count',g.undated_n,'last_date',g.last_date,'book_month',g.book_month)
          ORDER BY g.total DESC,g.undated DESC,g.name COLLATE "C",g.customer_id),'[]'::jsonb)
        FROM (SELECT c.customer_id,c.name,coalesce(sum(c.amount) FILTER (WHERE c.dt IS NOT NULL),0) AS total,count(*) FILTER (WHERE c.dt IS NOT NULL) AS n,
                     coalesce(sum(c.amount) FILTER (WHERE c.dt IS NULL),0) AS undated,count(*) FILTER (WHERE c.dt IS NULL) AS undated_n,
                     max(c.dt) AS last_date,max(c.book_month) AS book_month
                FROM cur c GROUP BY c.customer_id,c.name) g),
      'offsets',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.id,'date',o.date,'amount_vnd',o.amount_vnd::text,
          'source_customer_id',o.source_customer_id,'source_name',s.name,'target_customer_id',o.target_customer_id,'target_name',t.name)
          ORDER BY o.date DESC,o.id DESC),'[]'::jsonb)
        FROM sokhach.offset_pair o JOIN sokhach.customer s ON s.id=o.source_customer_id JOIN sokhach.customer t ON t.id=o.target_customer_id
       WHERE o.voided_by_event IS NULL AND date_trunc('month',o.date)::date=v_month),
      'voided',(SELECT coalesce(jsonb_agg(jsonb_build_object('pid',r.pid,'customer_id',r.customer_id,'name',a.name,'date',r.date,
          'amount_vnd',r.amount_vnd::text,'voided_on',r.voided_on,'void_reason',r.void_reason) ORDER BY r.date DESC,r.id DESC),'[]'::jsonb)
        FROM sokhach.receipt r JOIN act a ON a.id=r.customer_id
       WHERE r.voided_on IS NOT NULL AND date_trunc('month',r.date)::date=v_month
         AND NOT EXISTS (SELECT 1 FROM sokhach.offset_pair o WHERE o.target_receipt_id=r.id))));
END $$;

REVOKE ALL ON FUNCTION sokhach._change_legacy(bigint,bigint,text,bigint,text,text,boolean,bigint) FROM PUBLIC,sokhach_app,sokhach_reader;
REVOKE ALL ON FUNCTION sokhach.list_legacy_trip_refs(jsonb) FROM PUBLIC,sokhach_app,sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.list_legacy_trip_refs(jsonb) TO sokhach_app;
REVOKE ALL ON FUNCTION sokhach.get_ledger(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sokhach.get_ledger(bigint) TO sokhach_app,sokhach_reader;
REVOKE ALL ON FUNCTION sokhach.get_dashboard_debt() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sokhach.get_dashboard_debt() TO sokhach_app,sokhach_reader;
REVOKE ALL ON FUNCTION sokhach.get_receipt_book(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sokhach.get_receipt_book(date) TO sokhach_app,sokhach_reader;

RESET ROLE;
COMMIT;
