-- Hoàn tác VAT-SO-03: trả phép VAT theo tên cách tính, bốn hàm đọc và hai lệnh bản trước, bỏ ba cột bộ khoản.
-- DỪNG khi đã có mốc tự chọn khoản ('custom') hay mức khác 8%: bản cũ không tính được mốc tự chọn và phiếu báo nợ bản cũ ghi cứng "VAT 8%".
-- Đặt lại các tháng đó về ba cách cũ, mức 8% không đủ (mốc chỉ thêm dòng, dòng cũ vẫn còn): khi đó sửa tiến, không lùi. Lùi DB thì lùi code
-- web cùng lúc. Chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM sokhach.customer_vat WHERE base='custom' OR rate_pct<>8) THEN RAISE EXCEPTION 'VAT_SET_IN_USE'; END IF;
END $$;
CREATE TEMP TABLE vat_truoc ON COMMIT DROP AS SELECT * FROM sokhach.v_charge_computed
 WHERE customer_id NOT IN (SELECT m.customer_id FROM sokhach.customer_vat m WHERE m.base='custom');

-- VAT-SO-01 (30/11/2026, specs/v7-so-vat.md): VAT của sổ theo tháng, tính lúc đọc như nợ chuyến (không lưu theo chuyến: sửa giá,
-- phụ phí thì VAT tự theo; xóa mốc là số về như cũ). Các hàm dưới là SQL một câu, không SET search_path để planner inline vào
-- truy vấn gọi; không cấp EXECUTE cho vai nào.
-- Mốc VAT của sổ ở một tháng: dòng customer_vat có from_month lớn nhất ≤ tháng, cùng tháng thì dòng mới nhất. Không có dòng nào
-- hay mốc là 'none' thì không trả dòng (sổ không VAT). Dùng trong LEFT JOIN LATERAL cạnh bản giá mới nhất của chuyến.
CREATE OR REPLACE FUNCTION sokhach._vat_at(p_customer bigint,p_month date) RETURNS TABLE(base text,rate_pct integer)
LANGUAGE sql STABLE PARALLEL SAFE AS $$
 SELECT x.base,x.rate_pct FROM (SELECT v.base,v.rate_pct FROM sokhach.customer_vat v
   WHERE v.customer_id=p_customer AND v.from_month<=p_month ORDER BY v.from_month DESC,v.id DESC LIMIT 1) x
  WHERE x.base<>'none'
$$;
-- Phụ phí không tính VAT của một chuyến, bỏ khỏi cơ sở "cả chuyến": Bảo hiểm (giấy bảo hiểm ghi tổng có VAT, BAO-HIEM-ZALO-01) và
-- Cước tàu trả hộ (công ty trả thay khách, thu lại đúng số của hãng tàu, CUOC-TAU-TRA-HO-01). Nhận theo tên loại, nên tên bị khóa.
CREATE OR REPLACE FUNCTION sokhach._vat_exempt(p_trip bigint) RETURNS bigint
LANGUAGE sql STABLE PARALLEL SAFE AS $$
 SELECT coalesce(sum(l.amount_vnd),0)::bigint FROM sokhach.trip_fee_line l JOIN sokhach.fee_type f ON f.id=l.fee_type_id
  WHERE l.trip_id=p_trip AND l.voided_by_event IS NULL AND f.system_key IS NULL AND f.name_key IN ('bảo hiểm','cước tàu trả hộ')
$$;
-- p_rate% của một số, tròn tới đồng, nửa lên, số âm đối xứng (như debit note, VAT-DEBIT-01).
CREATE OR REPLACE FUNCTION sokhach._vat(p_base bigint,p_rate integer) RETURNS bigint
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT CASE WHEN p_base<0 THEN -((-p_base*p_rate+50)/100) ELSE (p_base*p_rate+50)/100 END
$$;
-- Phần đã gồm VAT của một dòng chuyến sổ gốc: cùng luật với chuyến web.
CREATE OR REPLACE FUNCTION sokhach._vat_exempt_legacy(p_row bigint) RETURNS bigint
LANGUAGE sql STABLE PARALLEL SAFE AS $$
 SELECT coalesce(sum(l.amount_vnd),0)::bigint FROM sokhach.trip_fee_line l JOIN sokhach.fee_type f ON f.id=l.fee_type_id
  WHERE l.legacy_row_id=p_row AND l.voided_by_event IS NULL AND f.system_key IS NULL AND f.name_key IN ('bảo hiểm','cước tàu trả hộ')
$$;
-- VAT-SO-02 (30/11/2026): phép VAT duy nhất cho mọi dòng chuyến (web và sổ gốc). p_pretax là số trước thuế đang tính nợ của
-- dòng; NULL (chưa có giá) thì VAT NULL. 'price' trên đơn giá (không có đơn giá: 0); 'row' trên số trước thuế trừ phần đã gồm
-- VAT; sổ hay tháng không VAT thì 0.
CREATE OR REPLACE FUNCTION sokhach._row_vat(p_unit bigint,p_pretax bigint,p_exempt bigint,p_base text,p_rate integer)
RETURNS bigint LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT CASE WHEN p_pretax IS NULL THEN NULL
   WHEN p_base='price' THEN coalesce(sokhach._vat(p_unit,p_rate),0)
   WHEN p_base='row' THEN sokhach._vat(p_pretax-p_exempt,p_rate)
   ELSE 0 END
$$;
-- VAT một chuyến web: _row_vat với số trước thuế là _trip_amount.
CREATE OR REPLACE FUNCTION sokhach._trip_vat(p_unit bigint,p_fee bigint,p_container text,p_trip bigint,p_base text,p_rate integer)
RETURNS bigint LANGUAGE sql STABLE PARALLEL SAFE AS $$
 SELECT sokhach._row_vat(p_unit,sokhach._trip_amount(p_unit,p_fee,p_container),
   CASE WHEN p_base='row' THEN sokhach._vat_exempt(p_trip) ELSE 0 END,p_base,p_rate)
$$;
-- Nợ một chuyến web = trước thuế + VAT. Mọi view và hàm cộng nợ chuyến gọi hàm này (v_adjustment_current chỉ cần biết chuyến có
-- nợ hay không nên gọi _trip_amount).
CREATE OR REPLACE FUNCTION sokhach._trip_total(p_unit bigint,p_fee bigint,p_container text,p_trip bigint,p_base text,p_rate integer)
RETURNS bigint LANGUAGE sql STABLE PARALLEL SAFE AS $$
 SELECT sokhach._trip_amount(p_unit,p_fee,p_container)+sokhach._trip_vat(p_unit,p_fee,p_container,p_trip,p_base,p_rate)
$$;
REVOKE ALL ON FUNCTION sokhach._vat_at(bigint,date), sokhach._vat_exempt(bigint), sokhach._vat(bigint,integer),
  sokhach._trip_vat(bigint,bigint,text,bigint,text,integer), sokhach._trip_total(bigint,bigint,text,bigint,text,integer),
  sokhach._vat_exempt_legacy(bigint), sokhach._row_vat(bigint,bigint,bigint,text,integer)
  FROM PUBLIC, sokhach_app, sokhach_reader;

CREATE OR REPLACE VIEW sokhach.v_charge_computed AS
SELECT r.customer_id,r.debt_month,r.trip_id,NULL::bigint AS legacy_row_id,x.vat_vnd,r.pre_tax_vnd+x.vat_vnd AS amount_vnd
FROM sokhach.v_vat_row_web r LEFT JOIN LATERAL sokhach._vat_at(r.customer_id,r.debt_month) vat ON true
CROSS JOIN LATERAL (SELECT sokhach._row_vat(r.unit_price_vnd,r.pre_tax_vnd,
    CASE WHEN vat.base='row' THEN sokhach._vat_exempt(r.trip_id) ELSE 0 END,vat.base,vat.rate_pct) AS vat_vnd) x
UNION ALL
SELECT r.customer_id,r.debt_month,NULL::bigint,r.legacy_row_id,x.vat_vnd,x.vat_vnd
FROM (SELECT DISTINCT v.customer_id FROM sokhach.customer_vat v) m
JOIN sokhach.v_vat_row_legacy r ON r.customer_id=m.customer_id
JOIN LATERAL sokhach._vat_at(r.customer_id,r.debt_month) vat ON true
CROSS JOIN LATERAL (SELECT sokhach._row_vat(r.unit_price_vnd,r.pre_tax_vnd,
    CASE WHEN vat.base='row' THEN sokhach._vat_exempt_legacy(r.legacy_row_id) ELSE 0 END,vat.base,vat.rate_pct) AS vat_vnd) x;

CREATE OR REPLACE FUNCTION sokhach.adjust_trip(customer_id bigint, expected_version bigint,
    idempotency_key text, trip_id bigint, new_amount_vnd bigint, note text,
    field text DEFAULT NULL, new_value_vnd bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sokhach, pg_temp AS $$
DECLARE v_payload jsonb := jsonb_build_object('command','adjust_trip','trip_id',trip_id,
        'new_amount_vnd',new_amount_vnd,'note',note) ||
        CASE WHEN field IS NULL AND new_value_vnd IS NULL THEN '{}'::jsonb
        ELSE jsonb_build_object('field',field,'new_value_vnd',new_value_vnd) END;
        v_retry jsonb; v_trip sokhach.v_trip_current%ROWTYPE; v_base bigint; v_old bigint;
        v_delta bigint; v_id bigint; v_event bigint; v_changes jsonb;
        v_price sokhach.trip_price_rev%ROWTYPE; v_fee bigint; v_field_old bigint; v_vat record;
BEGIN
    v_retry := sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
    IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
    PERFORM sokhach._baseline(customer_id);
    SELECT * INTO v_trip FROM sokhach.v_trip_current v WHERE v.id=trip_id AND v.customer_id=adjust_trip.customer_id AND NOT v.deleted;
    IF v_trip.status<>'confirmed' THEN RAISE EXCEPTION 'TRIP_PENDING_REVIEW'; END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'TRIP_NOT_FOUND'; END IF;
    PERFORM sokhach._month_open(customer_id,v_trip.debt_month,clock_timestamp());
    SELECT * INTO v_price FROM sokhach.trip_price_rev p
    WHERE p.trip_id=adjust_trip.trip_id ORDER BY p.id DESC LIMIT 1;
    SELECT x.base,x.rate_pct INTO v_vat FROM (SELECT 1) one
    LEFT JOIN LATERAL sokhach._vat_at(adjust_trip.customer_id,v_trip.debt_month) x ON true;
    v_base := sokhach._trip_total(v_price.unit_price_vnd,v_price.other_fee_vnd,v_trip.container,v_trip.id,v_vat.base,v_vat.rate_pct);
    IF v_base IS NULL THEN RAISE EXCEPTION 'TRIP_HAS_NO_PRICE'; END IF;
    SELECT v_base+coalesce(sum(amount_vnd),0)::bigint INTO v_old
    FROM sokhach.v_adjustment_current a WHERE a.customer_id=adjust_trip.customer_id
      AND a.trip_id=adjust_trip.trip_id;
    IF field IS NOT NULL OR new_value_vnd IS NOT NULL THEN
        IF field='other_fee_vnd' AND EXISTS (SELECT 1 FROM sokhach.trip_fee_line l JOIN sokhach.fee_type f ON f.id=l.fee_type_id
            WHERE l.trip_id=adjust_trip.trip_id AND l.voided_by_event IS NULL
              AND coalesce(f.system_key,'') NOT IN ('other','discount','initial'))
        THEN RAISE EXCEPTION 'FEE_LINES_TYPED'; END IF;
        IF field IS NULL OR field NOT IN ('unit_price_vnd','other_fee_vnd') OR v_vat.base IS NOT NULL
           OR new_value_vnd IS NULL OR (field='unit_price_vnd' AND new_value_vnd<0) OR new_amount_vnd IS NOT NULL
        THEN RAISE EXCEPTION 'INVALID_ADJUSTMENT'; END IF;
        -- Effective fee = latest price revision fee plus every fee delta. A price edit
        -- never absorbs older deltas, so a typed intent lands on the displayed value.
        SELECT coalesce(v_price.other_fee_vnd,0)
            +coalesce(sum(a.amount_vnd) FILTER (WHERE a.field='other_fee_vnd'),0)
        INTO v_fee
        FROM sokhach.v_adjustment_current a WHERE a.customer_id=adjust_trip.customer_id
          AND a.trip_id=adjust_trip.trip_id;
        v_field_old := CASE field WHEN 'unit_price_vnd' THEN v_old-v_fee ELSE v_fee END;
        new_amount_vnd := CASE field WHEN 'unit_price_vnd' THEN new_value_vnd+v_fee
            ELSE v_old-v_fee+new_value_vnd END;
    END IF;
    IF new_amount_vnd IS NULL OR (field IS DISTINCT FROM 'other_fee_vnd' AND new_amount_vnd < 0)
    THEN RAISE EXCEPTION 'INVALID_VND'; END IF;
    v_delta := new_amount_vnd-v_old;
    IF v_delta=0 THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
    v_id := CASE WHEN field='other_fee_vnd' THEN NULL
        ELSE nextval(pg_get_serial_sequence('sokhach.adjustment','id')) END;
    INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
    VALUES (customer_id,'adjust_trip',sokhach._actor(),
        jsonb_build_object('trip',trip_id,'amount_vnd',v_old::text,'field',field,'new_value_vnd',v_field_old::text),
        jsonb_build_object('adjustment',CASE WHEN field='other_fee_vnd' THEN NULL ELSE v_id END,'trip_id',trip_id,'old_amount_vnd',v_old::text,
            'new_amount_vnd',new_amount_vnd::text,'delta_vnd',v_delta::text,'note',note,
            'field',field,'new_value_vnd',new_value_vnd::text),idempotency_key)
    RETURNING id INTO v_event;
    IF field='other_fee_vnd' THEN
        PERFORM sokhach._compat_trip_fee(customer_id,trip_id,new_value_vnd,v_event);
        v_changes := sokhach.reallocate(customer_id,idempotency_key);
        RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,
            jsonb_build_object('trip_id',trip_id,'fee_vnd',new_value_vnd::text,'delta_vnd',v_delta::text,'reallocated',v_changes));
    END IF;
    INSERT INTO sokhach.adjustment(id,customer_id,debt_month,trip_id,amount_vnd,note,actor,created_by_event,field,new_value_vnd)
    OVERRIDING SYSTEM VALUE VALUES (v_id,customer_id,v_trip.origin_month,trip_id,v_delta,note,
        sokhach._actor(),v_event,field,new_value_vnd);
    v_changes := sokhach.reallocate(customer_id,idempotency_key);
    RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,
        jsonb_build_object('adjustment_id',v_id,'delta_vnd',v_delta::text,'reallocated',v_changes));
EXCEPTION WHEN numeric_value_out_of_range THEN RAISE EXCEPTION 'INVALID_VND';
    END $$;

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
        -- CUOC-TAU-TRA-HO-01: cước nội địa để tách giá trọn gói, như domestic_vnd của chuyến web; không nằm trong phép cộng nợ nào.
        'domestic_vnd',(SELECT d.domestic_vnd::text FROM sokhach.trip_domestic_rev d WHERE d.legacy_row_id=l.id ORDER BY d.id DESC LIMIT 1),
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

CREATE OR REPLACE FUNCTION sokhach.get_trip_month(p_month date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp AS $$
-- BAO-CAO-THANG-01. Chuyến có container của mọi sổ đang hoạt động, ngày chuyến từ 3 ngày trước tháng tới 3 ngày sau tháng (để API ghép
-- với Sheet theo luật lệch tối đa 3 ngày của NGUON-CHUYEN-01; API tự lọc đúng tháng khi đếm). Chuyến web: chưa xóa, không bị loại.
-- Dòng chuyến sổ gốc: bản sửa mới nhất nếu có, chưa xóa. Chuyến không có ngày hoặc không có container không ghép được nên không trả.
-- Kèm danh sách sổ (tên, mặt hàng, biển/bộ) để trang ghép tên tab Sheet với sổ web.
-- BAO-CAO-THANG-03: mỗi chuyến kèm tháng nợ, đơn giá, phụ phí, thành tiền như dòng chuyến của get_ledger (chuyến web: giá bản mới
-- nhất, thành tiền có VAT theo dòng, chỉ chuyến đã xác nhận có thành tiền; dòng sổ gốc: như _legacy_current, đơn giá trống và tiền
-- tính 0 thì không có thành tiền). NULL là chưa có giá, không như 0.
DECLARE v_lo date; v_hi date;
BEGIN
  PERFORM sokhach._actor();
  IF p_month IS NULL OR date_trunc('month', p_month)::date <> p_month THEN RAISE EXCEPTION 'INVALID_MONTH'; END IF;
  v_lo := p_month - 3;
  v_hi := (p_month + interval '1 month')::date + 2;
  RETURN (WITH act AS (
      SELECT c.id,c.name,c.commodity_id,c.transport_mode,cc.cutover_id FROM sokhach.customer c
        JOIN sokhach.cutover_customer cc ON cc.customer_id=c.id AND cc.status='active'
        JOIN sokhach.cutover x ON x.id=cc.cutover_id AND x.status='active'
       WHERE NOT c.archived),
    web AS (SELECT t.customer_id,t.event_date AS dt,t.container AS cont,'web'::text AS src,NULL::bigint AS lid,t.status,t.debt_month,
        p.unit_price_vnd AS unit,p.other_fee_vnd AS fee,
        CASE WHEN t.status='confirmed' THEN sokhach._trip_total(p.unit_price_vnd,p.other_fee_vnd,t.container,t.id,vat.base,vat.rate_pct) END AS amt
        FROM sokhach.v_trip_current t JOIN act ON act.id=t.customer_id
        LEFT JOIN LATERAL (SELECT unit_price_vnd,other_fee_vnd FROM sokhach.trip_price_rev
            WHERE trip_id=t.id ORDER BY id DESC LIMIT 1) p ON true
        LEFT JOIN LATERAL sokhach._vat_at(t.customer_id,t.debt_month) vat ON true
       WHERE NOT t.deleted AND t.status<>'rejected' AND t.event_date BETWEEN v_lo AND v_hi),
    leg AS (SELECT l.customer_id,
        CASE WHEN r.id IS NULL THEN sokhach._legacy_date(l.display->>'date') ELSE r.event_date END AS dt,
        CASE WHEN r.id IS NULL THEN l.display->>'container' ELSE r.container END AS cont,'legacy'::text AS src,l.id AS lid,
        NULL::text AS status,NULL::date AS debt_month,NULL::bigint AS unit,NULL::bigint AS fee,NULL::bigint AS amt
        FROM sokhach.legacy_row l JOIN act ON act.id=l.customer_id AND act.cutover_id=l.cutover_id
        LEFT JOIN LATERAL (SELECT x.id,x.event_date,x.container,x.deleted FROM sokhach.legacy_trip_rev x
            WHERE x.legacy_row_id=l.id ORDER BY x.id DESC LIMIT 1) r ON true
       WHERE l.kind='trip' AND NOT coalesce(r.deleted,false)),
    trips AS MATERIALIZED (SELECT t.*,CASE WHEN t.lid IS NOT NULL THEN sokhach._legacy_current(t.lid) END AS cur
        FROM (SELECT * FROM web UNION ALL SELECT * FROM leg WHERE dt BETWEEN v_lo AND v_hi) t
       WHERE nullif(sokhach._normalize_key(t.cont),'') IS NOT NULL)
  SELECT jsonb_build_object('month',p_month,
    'books',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'commodity',cm.name,'transport_mode',a.transport_mode)
        ORDER BY a.id),'[]'::jsonb) FROM act a LEFT JOIN sokhach.commodity cm ON cm.id=a.commodity_id),
    'trips',(SELECT coalesce(jsonb_agg(jsonb_build_object('customer_id',t.customer_id,'date',t.dt,'container',t.cont,'source',t.src,
        'status',t.status,'debt_month',CASE WHEN t.lid IS NULL THEN t.debt_month ELSE (t.cur->>'month')::date END,
        'unit_price_vnd',CASE WHEN t.lid IS NULL THEN t.unit::text ELSE t.cur->>'unit_price_vnd' END,
        'other_fee_vnd',CASE WHEN t.lid IS NULL THEN t.fee::text ELSE t.cur->>'other_fee_vnd' END,
        'amount_vnd',CASE WHEN t.lid IS NULL THEN t.amt::text
            WHEN t.cur->>'unit_price_vnd' IS NULL AND (t.cur->>'counted_vnd')::bigint=0 THEN NULL ELSE t.cur->>'counted_vnd' END)
        ORDER BY t.customer_id,t.dt,t.cont),'[]'::jsonb) FROM trips t)));
END $$;

-- VAT-SO-02 (30/11/2026): tác động của mốc VAT `base` đặt từ `from_month`, tính bằng đúng view dòng chịu VAT và _row_vat nên
-- khung xem trước và lệnh ghi không thể lệch nhau. Mốc mới chỉ hiệu lực tới trước mốc kế tiếp đã có (`until_month`). Mỗi tháng
-- trong khoảng đó có dòng chuyến (cộng tháng áp): đang khóa không, số chuyến web, số dòng sổ gốc, VAT trước → sau, và
-- `typed_rows`: dòng từ không VAT thành có VAT mà đã có khoản phụ phí đúng bằng 8% đơn giá (nghi VAT gõ tay: tính hai lần).
CREATE OR REPLACE FUNCTION sokhach.preview_customer_vat(customer_id bigint, from_month date, base text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp SET jit = off AS $$
DECLARE v_next date; v_months jsonb; v_delta numeric; v_typed numeric; v_total numeric;
        v_today date := date_trunc('month',clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
BEGIN
    PERFORM sokhach._actor();
    PERFORM sokhach._baseline(customer_id);
    IF from_month IS NULL OR extract(day FROM from_month) <> 1 OR base IS NULL OR base NOT IN ('none','price','row')
    THEN RAISE EXCEPTION 'INVALID_VAT'; END IF;
    SELECT min(v.from_month) INTO v_next FROM sokhach.customer_vat v
    WHERE v.customer_id=preview_customer_vat.customer_id AND v.from_month>preview_customer_vat.from_month;
    WITH all_rows AS (
        SELECT r.debt_month,r.trip_id,NULL::bigint AS legacy_row_id,r.unit_price_vnd,r.pre_tax_vnd
        FROM sokhach.v_vat_row_web r WHERE r.customer_id=preview_customer_vat.customer_id
        UNION ALL
        SELECT r.debt_month,NULL,r.legacy_row_id,r.unit_price_vnd,r.pre_tax_vnd
        FROM sokhach.v_vat_row_legacy r WHERE r.customer_id=preview_customer_vat.customer_id
    ), scoped AS (
        SELECT r.*,cur.base AS old_base,cur.rate_pct,
            CASE WHEN r.trip_id IS NULL THEN sokhach._vat_exempt_legacy(r.legacy_row_id)
                 ELSE sokhach._vat_exempt(r.trip_id) END AS exempt
        FROM all_rows r LEFT JOIN LATERAL sokhach._vat_at(preview_customer_vat.customer_id,r.debt_month) cur ON true
        WHERE r.debt_month>=preview_customer_vat.from_month AND (v_next IS NULL OR r.debt_month<v_next)
    ), priced AS (
        SELECT s.*,sokhach._row_vat(s.unit_price_vnd,s.pre_tax_vnd,s.exempt,s.old_base,s.rate_pct) AS old_vat,
            sokhach._row_vat(s.unit_price_vnd,s.pre_tax_vnd,s.exempt,preview_customer_vat.base,8) AS new_vat
        FROM scoped s
    ), flagged AS (
        SELECT p.*,(p.old_base IS NULL AND preview_customer_vat.base<>'none' AND p.unit_price_vnd<>0
            AND EXISTS (SELECT 1 FROM sokhach.trip_fee_line f WHERE f.voided_by_event IS NULL
                AND (f.trip_id=p.trip_id OR f.legacy_row_id=p.legacy_row_id)
                AND f.amount_vnd=sokhach._vat(p.unit_price_vnd,8))) IS TRUE AS typed
        FROM priced p
    ), month_keys AS (
        SELECT preview_customer_vat.from_month AS debt_month
        UNION SELECT r.debt_month FROM flagged r
        -- Chuyến chờ kiểm hay đã loại chưa chịu VAT nhưng nằm trong khoảng đổi: tháng của nó cũng phải đang mở.
        UNION SELECT t.debt_month FROM sokhach.v_trip_current t
            WHERE t.customer_id=preview_customer_vat.customer_id AND NOT t.deleted
              AND t.debt_month>=preview_customer_vat.from_month AND (v_next IS NULL OR t.debt_month<v_next)
    ), summary AS (
        SELECT k.debt_month,
            coalesce((SELECT ms.locked FROM sokhach.month_state ms
                WHERE ms.customer_id=preview_customer_vat.customer_id AND ms.month=k.debt_month),k.debt_month<>v_today) AS locked,
            count(f.trip_id) FILTER (WHERE f.new_vat IS NOT NULL) AS web_rows,
            count(f.legacy_row_id) FILTER (WHERE f.new_vat IS NOT NULL) AS legacy_rows,
            coalesce(sum(f.old_vat),0) AS before_vnd,coalesce(sum(f.new_vat),0) AS after_vnd,
            count(*) FILTER (WHERE f.typed) AS typed_rows
        FROM month_keys k LEFT JOIN flagged f ON f.debt_month=k.debt_month GROUP BY k.debt_month
    )
    SELECT jsonb_agg(jsonb_build_object('month',debt_month,'locked',locked,'web_rows',web_rows,'legacy_rows',legacy_rows,
            'vat_before_vnd',before_vnd::text,'vat_after_vnd',after_vnd::text,'typed_rows',typed_rows) ORDER BY debt_month),
        sum(after_vnd-before_vnd),sum(typed_rows)
    INTO v_months,v_delta,v_typed FROM summary;
    SELECT coalesce(sum(v.outstanding_vnd),0) INTO v_total FROM sokhach.v_outstanding_month v
    WHERE v.customer_id=preview_customer_vat.customer_id;
    RETURN jsonb_build_object('from_month',from_month,'base',base,'until_month',v_next,'months',v_months,
        'delta_vnd',v_delta::bigint::text,'typed_rows',v_typed::bigint,
        'total_before_vnd',v_total::bigint::text,'total_after_vnd',(v_total+v_delta)::bigint::text);
END $$;
REVOKE ALL ON FUNCTION sokhach.preview_customer_vat(bigint,date,text) FROM PUBLIC, sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.preview_customer_vat(bigint,date,text) TO sokhach_app;

-- VAT-SO-01/02 (30/11/2026, specs/v7-so-vat.md): đặt VAT 8% của sổ từ một tháng: 'none' (tắt), 'price' (trên đơn giá), 'row'
-- (trên cả chuyến, trừ Bảo hiểm). Áp cho chuyến web và dòng chuyến sổ gốc, tới trước mốc kế tiếp. Tháng áp và mọi tháng trong
-- khoảng đó có dòng chuyến phải đang mở: không sửa ngầm tháng khóa. Có dòng nghi VAT gõ tay thì chỉ ghi khi confirm_typed.
-- Một dòng mốc mới, Lịch sử customer_attr trước → sau, phân bổ lại phiếu theo nợ cũ trước như khi sửa giá. Giống mốc đang hiệu
-- lực ở tháng đó là NO_CHANGE.
CREATE OR REPLACE FUNCTION sokhach.set_customer_vat(customer_id bigint, expected_version bigint, idempotency_key text,
    from_month date, base text, confirm_typed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp AS $$
DECLARE v_payload jsonb := jsonb_build_object('command','set_customer_vat','from_month',from_month,'base',base,
            'confirm_typed',confirm_typed);
        v_retry jsonb; v_before text; v_effect jsonb; v_event bigint; v_changes jsonb; v_rate integer := 8;
BEGIN
    v_retry := sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
    IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
    PERFORM sokhach._baseline(customer_id);
    IF from_month IS NULL OR extract(day FROM from_month) <> 1 OR base IS NULL OR base NOT IN ('none','price','row')
       OR confirm_typed IS NULL
    THEN RAISE EXCEPTION 'INVALID_VAT'; END IF;
    SELECT coalesce((SELECT x.base FROM sokhach._vat_at(set_customer_vat.customer_id,set_customer_vat.from_month) x),'none')
    INTO v_before;
    IF v_before = base THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
    v_effect := sokhach.preview_customer_vat(customer_id,from_month,base);
    PERFORM sokhach._month_open(set_customer_vat.customer_id,(x->>'month')::date,clock_timestamp())
      FROM jsonb_array_elements(v_effect->'months') x;
    IF NOT confirm_typed AND (v_effect->>'typed_rows')::bigint>0 THEN RAISE EXCEPTION 'VAT_ALREADY_TYPED'; END IF;
    INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
    VALUES (customer_id,'customer_attr',sokhach._actor(),
        jsonb_build_object('customer',jsonb_build_object('id',customer_id),
            'vat',jsonb_build_object('from_month',from_month,'base',v_before)),
        jsonb_build_object('customer',jsonb_build_object('id',customer_id),
            'vat',jsonb_build_object('from_month',from_month,'base',base,'rate_pct',v_rate,
                'until_month',v_effect->'until_month','delta_vnd',v_effect->'delta_vnd','typed_rows',v_effect->'typed_rows')),
        idempotency_key)
    RETURNING id INTO v_event;
    INSERT INTO sokhach.customer_vat(customer_id,from_month,base,rate_pct,created_by_event)
    VALUES (customer_id,from_month,base,v_rate,v_event);
    v_changes := sokhach.reallocate(customer_id,idempotency_key);
    RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,
        jsonb_build_object('from_month',from_month,'base',base,'rate_pct',v_rate,'reallocated',v_changes));
END $$;
REVOKE ALL ON FUNCTION sokhach.set_customer_vat(bigint,bigint,text,date,text,boolean) FROM PUBLIC, sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.set_customer_vat(bigint,bigint,text,date,text,boolean) TO sokhach_app;

DROP FUNCTION IF EXISTS sokhach.set_customer_vat(bigint,bigint,text,jsonb,boolean),sokhach.preview_customer_vat(bigint,jsonb),
  sokhach._vat_by_set(jsonb,bigint,bigint,bigint,bigint),sokhach._vat_want(bigint,jsonb,date),sokhach._vat_settings(jsonb),
  sokhach._trip_total(bigint,bigint,text,bigint,integer,boolean,boolean,bigint[]),
  sokhach._trip_vat(bigint,bigint,text,bigint,integer,boolean,boolean,bigint[]),
  sokhach._row_vat(bigint,bigint,bigint,integer,boolean,boolean),sokhach._vat_flip(bigint,bigint,bigint[]),sokhach._vat_set_at(bigint,date);
DROP VIEW IF EXISTS sokhach.v_vat_mark;
DROP FUNCTION IF EXISTS sokhach._vat_exempt_types();
ALTER TABLE sokhach.customer_vat DROP CONSTRAINT IF EXISTS customer_vat_custom_check;
ALTER TABLE sokhach.customer_vat DROP CONSTRAINT IF EXISTS customer_vat_base_check;
ALTER TABLE sokhach.customer_vat ADD CONSTRAINT customer_vat_base_check CHECK(base IN('none','price','row'));
ALTER TABLE sokhach.customer_vat DROP COLUMN IF EXISTS tax_price,DROP COLUMN IF EXISTS tax_other,DROP COLUMN IF EXISTS tax_except;

-- Không một dòng nào được đổi VAT hay nợ: so từng chuyến web và từng dòng sổ gốc với số trước khi đổi, lệch một dòng là hủy cả lượt.
DO $$ BEGIN
 IF EXISTS((SELECT * FROM vat_truoc EXCEPT ALL SELECT * FROM sokhach.v_charge_computed)
   UNION ALL (SELECT * FROM sokhach.v_charge_computed WHERE customer_id NOT IN (SELECT m.customer_id FROM sokhach.customer_vat m WHERE m.base='custom')
              EXCEPT ALL SELECT * FROM vat_truoc))
 THEN RAISE EXCEPTION 'VAT_AMOUNT_CHANGED'; END IF;
END $$;
COMMIT;
