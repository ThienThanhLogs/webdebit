-- VAT cả dòng sổ gốc và một chỗ tính duy nhất (VAT-SO-02, 30/11/2026, specs/v7-so-vat.md). Thêm _row_vat, _vat_exempt_legacy,
-- ba view v_vat_row_web, v_vat_row_legacy, v_charge_computed; v_outstanding_month_raw, reallocate, get_ledger,
-- get_dashboard_debt, get_month_customers đọc view đó; get_ledger trả thêm vat_vnd của dòng sổ gốc; thêm preview_customer_vat;
-- set_customer_vat nhận thêm confirm_typed (bỏ chữ ký cũ); schema_level 2026113002. Chạy sau 2026-11-30-v7-vat-so.sql.
-- ĐỔI SỐ ở sổ đang có mốc VAT phủ tháng có dòng sổ gốc (xem runbook) và phân bổ lại phiếu của sổ đó. Sổ khác không đổi.
-- Chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

-- Số từng tháng trước khi đổi view, để lần chạy lại (số không đổi) không bị chặn nhầm.
CREATE TEMP TABLE vat_so_goc_before ON COMMIT DROP AS
SELECT customer_id, debt_month, outstanding_vnd FROM sokhach.v_outstanding_month;

-- Phần đã gồm VAT của một dòng chuyến sổ gốc: cùng luật với chuyến web.
CREATE OR REPLACE FUNCTION sokhach._vat_exempt_legacy(p_row bigint) RETURNS bigint
LANGUAGE sql STABLE PARALLEL SAFE AS $$
 SELECT coalesce(sum(l.amount_vnd),0)::bigint FROM sokhach.trip_fee_line l JOIN sokhach.fee_type f ON f.id=l.fee_type_id
  WHERE l.legacy_row_id=p_row AND l.voided_by_event IS NULL AND f.system_key IS NULL AND f.name_key='bảo hiểm'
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

REVOKE ALL ON FUNCTION sokhach._vat_exempt_legacy(bigint), sokhach._row_vat(bigint,bigint,bigint,text,integer)
  FROM PUBLIC, sokhach_app, sokhach_reader;

-- VAT-SO-02: dòng chuyến có thể chịu VAT, kèm đúng các số đầu vào của _row_vat. Chuyến web đã xác nhận: số trước thuế tính lúc
-- đọc. Dòng chuyến sổ gốc của mốc nạp đang hiệu lực: số đang tính nợ của dòng, đã nằm trong số dư đầu và điều chỉnh nên không
-- cộng lại; OFFSET 0 giữ _legacy_current chạy một lần mỗi dòng.
CREATE OR REPLACE VIEW sokhach.v_vat_row_web AS
SELECT t.customer_id,t.debt_month,t.id AS trip_id,p.unit_price_vnd,
       sokhach._trip_amount(p.unit_price_vnd,p.other_fee_vnd,t.container) AS pre_tax_vnd
FROM sokhach.v_trip_current t LEFT JOIN LATERAL (SELECT unit_price_vnd,other_fee_vnd FROM sokhach.trip_price_rev
    WHERE trip_id=t.id ORDER BY id DESC LIMIT 1) p ON true
WHERE NOT t.deleted AND t.status='confirmed';

CREATE OR REPLACE VIEW sokhach.v_vat_row_legacy AS
SELECT l.customer_id,(cur.data->>'month')::date AS debt_month,l.id AS legacy_row_id,
       (cur.data->>'unit_price_vnd')::bigint AS unit_price_vnd,
       -- Dòng chưa có đơn giá và đang tính 0 là chưa có nợ: NULL như chuyến web chưa giá (NULL không phải 0).
       CASE WHEN cur.data->>'unit_price_vnd' IS NULL AND (cur.data->>'counted_vnd')::bigint=0 THEN NULL
            ELSE (cur.data->>'counted_vnd')::bigint END AS pre_tax_vnd
FROM sokhach.legacy_row l
JOIN sokhach.cutover_customer cc ON (cc.customer_id,cc.cutover_id)=(l.customer_id,l.cutover_id) AND cc.status='active'
JOIN sokhach.cutover c ON c.id=cc.cutover_id AND c.status='active'
CROSS JOIN LATERAL (SELECT sokhach._legacy_current(l.id) AS data OFFSET 0) cur
WHERE l.kind='trip' AND NOT (cur.data->>'deleted')::boolean;

-- Một chỗ duy nhất cho phát sinh TÍNH LÚC ĐỌC của sổ: chuyến web (trước thuế + VAT) và VAT của dòng chuyến sổ gốc (chỉ sổ có
-- mốc VAT). Mọi view và hàm cộng nợ đọc view này; thêm loại dòng hay đổi phép thuế thì chỉ sửa ở đây.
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

REVOKE ALL ON sokhach.v_vat_row_web, sokhach.v_vat_row_legacy, sokhach.v_charge_computed FROM PUBLIC, sokhach_app, sokhach_reader;

CREATE OR REPLACE VIEW sokhach.v_outstanding_month_raw AS
WITH active_customer AS (
    SELECT cc.customer_id,cc.cutover_id FROM sokhach.cutover_customer cc
    JOIN sokhach.cutover c ON c.id=cc.cutover_id
    WHERE cc.status='active' AND c.status='active'
), computed AS (
    SELECT t.customer_id,t.debt_month,t.amount_vnd
    FROM sokhach.v_charge_computed t JOIN active_customer ac ON ac.customer_id=t.customer_id
), movements AS (
    SELECT o.customer_id,o.debt_month,o.amount_vnd FROM sokhach.opening_balance o
    JOIN active_customer ac ON (ac.customer_id,ac.cutover_id)=(o.customer_id,o.cutover_id)
    UNION ALL SELECT customer_id,debt_month,amount_vnd FROM computed WHERE amount_vnd IS NOT NULL
    UNION ALL SELECT a.customer_id,a.debt_month,a.amount_vnd FROM sokhach.v_adjustment_current a
        JOIN active_customer ac ON ac.customer_id=a.customer_id
    UNION ALL SELECT o.customer_id,o.debt_month,o.amount_vnd FROM sokhach.v_offset_outgoing o
        JOIN active_customer ac ON ac.customer_id=o.customer_id
    UNION ALL SELECT l.customer_id,l.debt_month,-l.amount_vnd FROM sokhach.v_receipt_line_active l
        JOIN active_customer ac ON ac.customer_id=l.customer_id
)
SELECT customer_id,debt_month,sum(amount_vnd)::bigint AS outstanding_vnd
FROM movements GROUP BY customer_id,debt_month;

CREATE OR REPLACE FUNCTION sokhach.reallocate(p_customer bigint, p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp AS $$
DECLARE v_months date[] := ARRAY[]::date[]; v_left bigint[] := ARRAY[]::bigint[];
        v_month date; v_amount bigint; v_last date; v_receipt sokhach.receipt%ROWTYPE;
        v_due bigint; v_remaining bigint; v_take bigint; v_new jsonb; v_old jsonb;
        v_old_snapshot jsonb; v_new_snapshot jsonb;
        v_event bigint; v_actor text; v_changes jsonb := '[]'::jsonb; i integer;
        v_row jsonb;
BEGIN
    SELECT version INTO v_amount FROM sokhach.customer WHERE id = p_customer FOR NO KEY UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND'; END IF;
    v_actor := sokhach._actor();
    PERFORM sokhach._baseline(p_customer);
    FOR v_month, v_due IN
        WITH charges AS (
            SELECT o.debt_month, o.amount_vnd FROM sokhach.opening_balance o
            JOIN sokhach.cutover_customer cc ON (cc.customer_id,cc.cutover_id)=(o.customer_id,o.cutover_id)
            JOIN sokhach.cutover c ON c.id=cc.cutover_id
            WHERE o.customer_id=p_customer AND cc.status='active' AND c.status='active'
            UNION ALL
            SELECT debt_month,amount_vnd FROM sokhach.v_charge_computed WHERE customer_id=p_customer
            UNION ALL
            SELECT debt_month,amount_vnd FROM sokhach.v_adjustment_current WHERE customer_id=p_customer
            UNION ALL SELECT debt_month,amount_vnd FROM sokhach.v_offset_outgoing WHERE customer_id=p_customer
        ) SELECT debt_month, sum(amount_vnd)::bigint FROM charges
          GROUP BY debt_month ORDER BY debt_month
    LOOP
        v_months := array_append(v_months,v_month);
        v_left := array_append(v_left,v_due);
        v_last := v_month;
    END LOOP;
    IF v_last IS NULL THEN
        SELECT max(l.debt_month) INTO v_last FROM sokhach.receipt_line l JOIN sokhach.receipt r ON r.id=l.receipt_id
          WHERE r.customer_id=p_customer AND r.voided_on IS NULL AND l.superseded_by_event IS NULL;
    END IF;
    IF v_last IS NULL AND EXISTS (SELECT 1 FROM sokhach.receipt WHERE customer_id=p_customer AND voided_on IS NULL)
    THEN RAISE EXCEPTION 'NO_MONTH_FOR_RECEIPT'; END IF;
    FOR v_receipt IN SELECT * FROM sokhach.receipt
        WHERE customer_id=p_customer AND voided_on IS NULL ORDER BY date,pid COLLATE "C"
    LOOP
        v_remaining := v_receipt.amount_vnd;
        v_new := '[]'::jsonb;
        FOR i IN 1..coalesce(array_length(v_months,1),0) LOOP
            EXIT WHEN v_remaining=0;
            IF v_left[i] > 0 THEN
                v_take := least(v_remaining,v_left[i]);
                v_new := v_new || jsonb_build_array(jsonb_build_object(
                    'month',v_months[i],'kind','debt','amount_vnd',v_take::text));
                v_left[i] := v_left[i]-v_take;
                v_remaining := v_remaining-v_take;
            END IF;
        END LOOP;
        IF v_remaining > 0 THEN
            v_new := v_new || jsonb_build_array(jsonb_build_object(
                'month',v_last,'kind','advance','amount_vnd',v_remaining::text));
        END IF;
        SELECT coalesce(jsonb_agg(jsonb_build_object('month',debt_month,
                   'kind',kind,'amount_vnd',amount_vnd::text)
                   ORDER BY debt_month,CASE kind WHEN 'debt' THEN 0 ELSE 1 END,id),'[]'::jsonb) INTO v_old
        FROM sokhach.receipt_line WHERE receipt_id=v_receipt.id AND superseded_by_event IS NULL;
        IF v_old IS DISTINCT FROM v_new THEN
            v_old_snapshot := sokhach._lines(v_receipt.id);
            v_new_snapshot := '[]'::jsonb;
            FOR v_row IN SELECT value FROM jsonb_array_elements(v_new) LOOP
                v_new_snapshot := v_new_snapshot || jsonb_build_array(v_row ||
                    jsonb_build_object('id',nextval(pg_get_serial_sequence('sokhach.receipt_line','id'))));
            END LOOP;
            INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
            VALUES (p_customer,'reallocation',v_actor,
                jsonb_build_object('receipt',v_receipt.id,'allocations',v_old_snapshot),
                jsonb_build_object('receipt',v_receipt.id,'allocations',v_new_snapshot),p_key)
            RETURNING id INTO v_event;
            UPDATE sokhach.receipt_line SET superseded_by_event=v_event
            WHERE receipt_id=v_receipt.id AND superseded_by_event IS NULL;
            FOR v_row IN SELECT value FROM jsonb_array_elements(v_new_snapshot) LOOP
                INSERT INTO sokhach.receipt_line(id,receipt_id,customer_id,debt_month,kind,amount_vnd,created_by_event)
                OVERRIDING SYSTEM VALUE VALUES ((v_row->>'id')::bigint,v_receipt.id,p_customer,
                        (v_row->>'month')::date,v_row->>'kind',(v_row->>'amount_vnd')::bigint,v_event);
            END LOOP;
            v_changes := v_changes || jsonb_build_array(jsonb_build_object(
                'pid',v_receipt.pid,'before',v_old_snapshot,'after',v_new_snapshot,'event_id',v_event));
        END IF;
    END LOOP;
    PERFORM sokhach._check_allocations(p_customer);
    RETURN v_changes;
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
    ), month_keys AS (
      SELECT v.debt_month FROM sokhach.v_outstanding_month v WHERE v.customer_id=get_ledger.customer_id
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
        coalesce((SELECT v.outstanding_vnd FROM sokhach.v_outstanding_month v
            WHERE v.customer_id=get_ledger.customer_id AND v.debt_month=k.debt_month),0)::bigint AS outstanding_vnd,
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
        'has_typed_fee',EXISTS (SELECT 1 FROM sokhach.trip_fee_line fl JOIN sokhach.fee_type ft ON ft.id=fl.fee_type_id
            WHERE fl.trip_id=t.id AND fl.voided_by_event IS NULL
              AND coalesce(ft.system_key,'') NOT IN ('other','discount','initial')),
        'amount_vnd',CASE WHEN t.status='confirmed' THEN sokhach._trip_total(p.unit_price_vnd,p.other_fee_vnd,t.container,t.id,vat.base,vat.rate_pct)::text END,
        'vat_vnd',CASE WHEN t.status='confirmed' THEN sokhach._trip_vat(p.unit_price_vnd,p.other_fee_vnd,t.container,t.id,vat.base,vat.rate_pct)::text END,
        'is_fee_only',p.unit_price_vnd IS NULL AND p.other_fee_vnd IS NOT NULL
            AND (t.container IS NULL OR t.container=''),
        'is_missing_price',p.unit_price_vnd IS NULL AND NOT
            (p.other_fee_vnd IS NOT NULL AND (t.container IS NULL OR t.container='')),
        'editable',t.status='confirmed' AND NOT coalesce(ms.locked,t.debt_month <>
            date_trunc('month',clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date),
        'info_editable',NOT coalesce(ms.locked,t.debt_month <>
            date_trunc('month',clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date))
        ORDER BY t.debt_month,t.id),'[]'::jsonb),
        count(*) FILTER (WHERE t.status='pending_review' OR p.unit_price_vnd IS NULL AND NOT
            (p.other_fee_vnd IS NOT NULL AND (t.container IS NULL OR t.container='')))
    INTO v_trips,v_pending FROM sokhach.v_trip_current t
    LEFT JOIN LATERAL (SELECT unit_price_vnd,other_fee_vnd FROM sokhach.trip_price_rev
        WHERE trip_id=t.id ORDER BY id DESC LIMIT 1) p ON true LEFT JOIN LATERAL sokhach._vat_at(t.customer_id,t.debt_month) vat ON true
    LEFT JOIN sokhach.month_state ms ON (ms.customer_id,ms.month)=(t.customer_id,t.debt_month)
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
        'historical',true,'editable',l.kind='trip','current',CASE WHEN l.kind='trip' THEN cur.data END) ORDER BY l.debt_month,l.id),'[]'::jsonb)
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
-- Ngày trả là ngày tiền về, đọc cùng luật với get_receipt_book (BANG-THU-01): dòng thu sổ gốc lấy display.date rồi raw_date, chỉ nhận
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
        CROSS JOIN LATERAL (SELECT coalesce(sokhach._legacy_date(l.display->>'date'),sokhach._legacy_pay_date(l.display->>'raw_date')) AS dt) p
        LEFT JOIN LATERAL (SELECT x.deleted FROM sokhach.legacy_trip_rev x WHERE x.legacy_row_id=l.id ORDER BY x.id DESC LIMIT 1) r ON true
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

CREATE OR REPLACE FUNCTION sokhach.get_month_customers(p_month date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp SET jit = off AS $$
-- KHACH-THANG-01. Mỗi sổ đang hoạt động có phát sinh, đã thu hoặc còn nợ khác 0 ở một tháng (trống là tháng hiện tại, giờ VN):
-- phát sinh và đã thu cộng đúng dòng Tổng tháng của get_ledger (DA-THU-01), cùng phép tính this_month của get_dashboard_debt (harness
-- KHACH-THANG.01 so hai hàm ở tháng hiện tại); còn nợ của tháng là v_outstanding_month của tháng nợ đó (như Công nợ theo tháng).
-- KHACH-THANG-02: thêm nợ đầu tháng và còn nợ cuối tháng như thanh tháng của Sổ khách (SO-GON-05), cùng phép với get_ledger: cuối
-- tháng = tổng còn nợ trừ (phát sinh − đã thu) của các tháng sau trong cùng tập month_keys, đầu tháng = cuối − phát sinh + đã thu;
-- harness so từng sổ với get_ledger. Tổng cộng bằng numeric để không tràn số. Chỉ đọc.
DECLARE m date := coalesce(p_month,date_trunc('month',(now() AT TIME ZONE 'Asia/Ho_Chi_Minh'))::date);
BEGIN
  PERFORM sokhach._actor();
  IF date_trunc('month',m)::date <> m THEN RAISE EXCEPTION 'INVALID_MONTH'; END IF;
  RETURN (WITH act AS (
      SELECT c.id,cc.cutover_id FROM sokhach.customer c
        JOIN sokhach.cutover_customer cc ON cc.customer_id=c.id AND cc.status='active'
        JOIN sokhach.cutover x ON x.id=cc.cutover_id AND x.status='active'
       WHERE NOT c.archived),
    -- Như month_keys của get_ledger: sổ không có dòng tháng này thì tháng này không có số.
    keyed AS (SELECT a.id,a.cutover_id FROM act a WHERE
        EXISTS (SELECT 1 FROM sokhach.v_outstanding_month v WHERE v.customer_id=a.id AND v.debt_month=m)
        OR EXISTS (SELECT 1 FROM sokhach.v_trip_current t WHERE NOT t.deleted AND t.customer_id=a.id AND t.debt_month=m)
        OR EXISTS (SELECT 1 FROM sokhach.receipt r WHERE r.customer_id=a.id AND r.voided_on IS NULL
          AND date_trunc('month',r.date)::date=m)),
    -- Tháng m và các tháng sau của các sổ đó, đúng tập month_keys của get_ledger (dòng tháng hiện tại get_ledger luôn thêm có
    -- phát sinh, đã thu bằng 0 nên không đổi số cuối tháng).
    months AS (SELECT k.id,k.cutover_id,x.dm FROM keyed k CROSS JOIN LATERAL (
        SELECT v.debt_month AS dm FROM sokhach.v_outstanding_month v WHERE v.customer_id=k.id AND v.debt_month>=m
        UNION SELECT t.debt_month FROM sokhach.v_trip_current t WHERE NOT t.deleted AND t.customer_id=k.id AND t.debt_month>=m
        UNION SELECT date_trunc('month',r.date)::date FROM sokhach.receipt r
          WHERE r.customer_id=k.id AND r.voided_on IS NULL AND r.date>=m) x),
    computed AS MATERIALIZED (SELECT c.customer_id,c.debt_month,sum(c.amount_vnd) AS amount_vnd
        FROM sokhach.v_charge_computed c WHERE c.debt_month>=m GROUP BY c.customer_id,c.debt_month),
    flow_c AS (SELECT k.id,k.dm,
        coalesce(s.source_charge_vnd,(SELECT sum(o.amount_vnd) FROM sokhach.opening_balance o
            WHERE o.customer_id=k.id AND o.cutover_id=k.cutover_id AND o.debt_month=k.dm),0)
          +coalesce((SELECT c.amount_vnd FROM computed c WHERE c.customer_id=k.id AND c.debt_month=k.dm),0)
          +coalesce((SELECT sum(a.amount_vnd) FROM sokhach.v_adjustment_current a
              LEFT JOIN sokhach.legacy_row lr ON lr.id=a.legacy_row_id
              WHERE a.customer_id=k.id AND a.debt_month=k.dm AND lr.kind IS DISTINCT FROM 'receipt'),0) AS charges,
        coalesce(s.source_receipt_vnd,0)
          +coalesce((SELECT sum(r.amount_vnd) FROM sokhach.receipt r
              WHERE r.customer_id=k.id AND r.voided_on IS NULL AND date_trunc('month',r.date)::date=k.dm),0)
          -coalesce((SELECT sum(o.amount_vnd) FROM sokhach.v_offset_outgoing o
              WHERE o.customer_id=k.id AND o.debt_month=k.dm),0)
          -coalesce((SELECT sum(a.amount_vnd) FROM sokhach.v_adjustment_current a
              JOIN sokhach.legacy_row lr ON lr.id=a.legacy_row_id AND lr.kind='receipt'
              WHERE a.customer_id=k.id AND a.debt_month=k.dm),0) AS received
        FROM months k LEFT JOIN LATERAL (SELECT mc.source_charge_vnd,mc.source_receipt_vnd
            FROM sokhach.cutover_month_check mc
           WHERE mc.customer_id=k.id AND mc.cutover_id=k.cutover_id AND mc.debt_month=k.dm
             AND mc.source_charge_vnd IS NOT NULL AND mc.source_receipt_vnd IS NOT NULL) s ON true),
    later AS (SELECT id,sum(charges-received) AS net FROM flow_c WHERE dm>m GROUP BY id),
    figures AS (SELECT f.id,f.charges,f.received,
        coalesce((SELECT sum(v.outstanding_vnd) FROM sokhach.v_outstanding_month v
            WHERE v.customer_id=f.id AND v.debt_month=m),0) AS outstanding,
        coalesce((SELECT sum(v.outstanding_vnd) FROM sokhach.v_outstanding_month v WHERE v.customer_id=f.id),0)
          -coalesce(l.net,0) AS end_of_month
        FROM flow_c f LEFT JOIN later l ON l.id=f.id WHERE f.dm=m),
    rows AS (SELECT * FROM figures WHERE charges<>0 OR received<>0 OR outstanding<>0)
  SELECT jsonb_build_object('month',m::text,
    'charges_vnd',(SELECT coalesce(sum(charges),0)::text FROM rows),
    'received_vnd',(SELECT coalesce(sum(received),0)::text FROM rows),
    'outstanding_vnd',(SELECT coalesce(sum(outstanding),0)::text FROM rows),
    'customers',(SELECT coalesce(jsonb_agg(jsonb_build_object('customer_id',r.id,'charges_vnd',r.charges::text,
        'received_vnd',r.received::text,'outstanding_vnd',r.outstanding::text,
        'prior_months_vnd',(r.end_of_month-r.charges+r.received)::text,'end_of_month_vnd',r.end_of_month::text)
        ORDER BY r.charges DESC,r.id),'[]'::jsonb) FROM rows r)));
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

DROP FUNCTION IF EXISTS sokhach.set_customer_vat(bigint,bigint,text,date,text);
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
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_effect->'months') x WHERE (x->>'locked')::boolean)
    THEN RAISE EXCEPTION 'MONTH_LOCKED'; END IF;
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

CREATE OR REPLACE FUNCTION sokhach.schema_level() RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, sokhach, pg_temp AS $$ SELECT 2026113002 $$;

-- Chỉ chặn khi số tháng thực sự đổi. Tháng khóa thì hủy cả lượt. Tháng mở mà dòng mới chịu VAT đã có khoản
-- đúng 8% đơn giá thì cũng hủy: đó là VAT gõ tay, migration không tự xác nhận.
DO $$
DECLARE v_today date := date_trunc('month', clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
        v_customer bigint; v_month date; v_row bigint;
BEGIN
    CREATE TEMP TABLE vat_so_goc_changed ON COMMIT DROP AS
    SELECT customer_id, debt_month FROM (
        SELECT customer_id, debt_month, outstanding_vnd FROM sokhach.v_outstanding_month
        UNION ALL
        SELECT customer_id, debt_month, -outstanding_vnd FROM vat_so_goc_before
    ) s GROUP BY customer_id, debt_month HAVING sum(outstanding_vnd) <> 0;
    SELECT customer_id, debt_month INTO v_customer, v_month FROM vat_so_goc_changed c
    WHERE coalesce((SELECT ms.locked FROM sokhach.month_state ms
                    WHERE ms.customer_id=c.customer_id AND ms.month=c.debt_month), c.debt_month <> v_today)
    LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'MONTH_LOCKED customer % month %', v_customer, v_month; END IF;
    SELECT c.customer_id, c.legacy_row_id INTO v_customer, v_row
    FROM sokhach.v_charge_computed c
    JOIN sokhach.v_vat_row_legacy r ON r.legacy_row_id=c.legacy_row_id
    JOIN vat_so_goc_changed ch ON (ch.customer_id, ch.debt_month)=(c.customer_id, c.debt_month)
    WHERE c.legacy_row_id IS NOT NULL AND c.vat_vnd IS NOT NULL AND c.vat_vnd <> 0 AND r.unit_price_vnd <> 0
      AND EXISTS (SELECT 1 FROM sokhach.trip_fee_line f
                  WHERE f.legacy_row_id=c.legacy_row_id AND f.voided_by_event IS NULL
                    AND f.amount_vnd=sokhach._vat(r.unit_price_vnd,8))
    LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'VAT_ALREADY_TYPED customer % legacy_row %', v_customer, v_row; END IF;
END $$;

-- Sổ có mốc VAT: phát sinh vừa đổi theo hàm mới nên phân bổ lại phiếu chưa hủy theo nợ cũ trước ngay trong giao dịch
-- này, như sau mọi lệnh đổi tiền (có Lịch sử 'reallocation'; phân bổ không đổi thì không ghi gì).
SET LOCAL sokhach.actor = 'migration vat-so-goc';
SELECT count(sokhach.reallocate(m.customer_id,'vat-so-goc-'||m.customer_id))
  FROM (SELECT DISTINCT v.customer_id FROM sokhach.customer_vat v) m;

COMMIT;
