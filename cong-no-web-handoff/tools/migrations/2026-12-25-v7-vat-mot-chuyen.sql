-- VAT-MOT-CHUYEN-01 (25/12/2026, người dùng chọn cách bấm chuột phải ô VAT): bỏ VAT của riêng một chuyến.
-- (1) bảng vat_skip_rev: chỉ thêm dòng, dòng mới nhất của mỗi chuyến web hay dòng sổ gốc thắng;
-- (2) phép VAT chung (_trip_vat, v_charge_computed, _vat_by_set) trả 0 cho dòng đã bỏ, nên mọi số nợ, báo cáo, debit note theo cùng;
-- (3) get_ledger thêm vat_skip; xem trước VAT của sổ không đếm dòng đã bỏ; lưới an toàn và get_ledger_stamp tính cả bảng mới;
-- (4) lệnh set_row_vat, chỉ cấp cho app.
-- Không đổi số tiền nào: bảng mới rỗng, cuối file so từng dòng với số trước khi chạy. Không phân bổ lại, không đổi version sổ. Không tăng
-- schema_level: bảng băm hàm của release bắt được DB thiếu phần này. Chạy sau 2026-12-23-v7-theo-booking.sql; chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

CREATE TEMP TABLE vat_truoc ON COMMIT DROP AS SELECT * FROM sokhach.v_charge_computed;

CREATE TABLE IF NOT EXISTS sokhach.vat_skip_rev(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,customer_id bigint NOT NULL,trip_id bigint,legacy_row_id bigint,
 skip boolean NOT NULL,created_by_event bigint NOT NULL,
 CONSTRAINT vat_skip_rev_one_target CHECK((trip_id IS NOT NULL)<>(legacy_row_id IS NOT NULL)),
 FOREIGN KEY(trip_id,customer_id) REFERENCES sokhach.trip(id,customer_id),
 FOREIGN KEY(legacy_row_id,customer_id) REFERENCES sokhach.legacy_row(id,customer_id),
 FOREIGN KEY(created_by_event,customer_id) REFERENCES sokhach.event(id,customer_id));
CREATE INDEX IF NOT EXISTS vat_skip_rev_trip ON sokhach.vat_skip_rev(trip_id,id DESC) WHERE trip_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS vat_skip_rev_legacy ON sokhach.vat_skip_rev(legacy_row_id,id DESC) WHERE legacy_row_id IS NOT NULL;
CREATE OR REPLACE TRIGGER vat_skip_rev_immutable BEFORE UPDATE OR DELETE ON sokhach.vat_skip_rev FOR EACH ROW EXECUTE FUNCTION sokhach.reject_immutable_change();
REVOKE ALL ON TABLE sokhach.vat_skip_rev FROM PUBLIC,sokhach_app,sokhach_reader;

CREATE OR REPLACE FUNCTION sokhach._vat_skip(p_trip bigint,p_legacy bigint) RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE AS $$
 SELECT coalesce((SELECT s.skip FROM sokhach.vat_skip_rev s WHERE s.trip_id=p_trip OR s.legacy_row_id=p_legacy ORDER BY s.id DESC LIMIT 1),false)
$$;
REVOKE ALL ON FUNCTION sokhach._vat_skip(bigint,bigint) FROM PUBLIC,sokhach_app,sokhach_reader;
CREATE OR REPLACE FUNCTION sokhach._trip_vat(p_unit bigint,p_fee bigint,p_container text,p_trip bigint,
    p_rate integer,p_price boolean,p_other boolean,p_except bigint[]) RETURNS bigint
LANGUAGE sql STABLE PARALLEL SAFE AS $$
 SELECT CASE WHEN p_rate IS NOT NULL AND sokhach._vat_skip(p_trip,NULL) THEN 0*sokhach._trip_amount(p_unit,p_fee,p_container)
   ELSE sokhach._row_vat(p_unit,sokhach._trip_amount(p_unit,p_fee,p_container),
     CASE WHEN p_except<>'{}' THEN sokhach._vat_flip(p_trip,NULL,p_except) ELSE 0 END,p_rate,p_price,p_other) END
$$;

CREATE OR REPLACE VIEW sokhach.v_charge_computed AS
SELECT r.customer_id,r.debt_month,r.trip_id,NULL::bigint AS legacy_row_id,x.vat_vnd,r.pre_tax_vnd+x.vat_vnd AS amount_vnd
FROM sokhach.v_vat_row_web r LEFT JOIN LATERAL sokhach._vat_set_at(r.customer_id,r.debt_month) vat ON true
CROSS JOIN LATERAL (SELECT CASE WHEN vat.rate_pct IS NOT NULL AND sokhach._vat_skip(r.trip_id,NULL) THEN 0*r.pre_tax_vnd
    ELSE sokhach._row_vat(r.unit_price_vnd,r.pre_tax_vnd,
      CASE WHEN vat.except_ids<>'{}' THEN sokhach._vat_flip(r.trip_id,NULL,vat.except_ids) ELSE 0 END,vat.rate_pct,vat.price,vat.other) END AS vat_vnd) x
UNION ALL
SELECT r.customer_id,r.debt_month,NULL::bigint,r.legacy_row_id,x.vat_vnd,x.vat_vnd
FROM (SELECT DISTINCT v.customer_id FROM sokhach.customer_vat v) m
JOIN sokhach.v_vat_row_legacy r ON r.customer_id=m.customer_id
JOIN LATERAL sokhach._vat_set_at(r.customer_id,r.debt_month) vat ON true
CROSS JOIN LATERAL (SELECT CASE WHEN vat.rate_pct IS NOT NULL AND sokhach._vat_skip(NULL,r.legacy_row_id) THEN 0*r.pre_tax_vnd
    ELSE sokhach._row_vat(r.unit_price_vnd,r.pre_tax_vnd,
      CASE WHEN vat.except_ids<>'{}' THEN sokhach._vat_flip(NULL,r.legacy_row_id,vat.except_ids) ELSE 0 END,vat.rate_pct,vat.price,vat.other) END AS vat_vnd) x;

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
        'amount_vnd',CASE WHEN t.status='confirmed' THEN sokhach._trip_total(p.unit_price_vnd,p.other_fee_vnd,t.container,t.id,vat.rate_pct,vat.price,vat.other,vat.except_ids)::text END,
        'vat_vnd',CASE WHEN t.status='confirmed' THEN sokhach._trip_vat(p.unit_price_vnd,p.other_fee_vnd,t.container,t.id,vat.rate_pct,vat.price,vat.other,vat.except_ids)::text END,
        -- VAT-MOT-CHUYEN-01: chuyến người dùng đã bỏ VAT, ở tháng có VAT.
        'vat_skip',vat.rate_pct IS NOT NULL AND sokhach._vat_skip(t.id,NULL),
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
        WHERE trip_id=t.id ORDER BY id DESC LIMIT 1) p ON true LEFT JOIN LATERAL sokhach._vat_set_at(t.customer_id,t.debt_month) vat ON true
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
        'vat_skip',lv.legacy_row_id IS NOT NULL AND sokhach._vat_skip(NULL,l.id),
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
        -- VAT-SO-01/03: các mốc VAT của sổ, cũ → mới; tháng M dùng mốc cuối có from_month ≤ M. `except`: loại phụ phí ngược với `other`.
        'vat',coalesce((SELECT jsonb_agg(jsonb_build_object('from_month',v.from_month,'base',v.base,'rate_pct',v.rate_pct,
            'price',v.price,'other',v.other,'except',v.except_ids)
            ORDER BY v.from_month,v.id) FROM sokhach.v_vat_mark v WHERE v.customer_id=get_ledger.customer_id),'[]'::jsonb),
        'vat_exempt',sokhach._vat_exempt_types(),
        'outgoing_offsets',coalesce((SELECT jsonb_agg(jsonb_build_object(
            'offset_pair_id',p.id,'pid',p.source_pid,'date',p.date,'method','CẤN TRỪ',
            'amount_vnd',(-p.amount_vnd)::text,'void_reason',p.void_reason,
            'voided_by_event',p.voided_by_event,'counterparty_customer_id',p.target_customer_id,
            'counterparty_name',c.name) ORDER BY p.date,p.source_pid COLLATE "C")
            FROM sokhach.offset_pair p JOIN sokhach.customer c ON c.id=p.target_customer_id
            WHERE p.source_customer_id=get_ledger.customer_id),'[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION sokhach.get_ledger_stamp(p_customer bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp SET jit=off AS $$
DECLARE v_stamp text;
BEGIN
  PERFORM sokhach._actor();
  WITH t AS (SELECT id FROM sokhach.trip WHERE customer_id=p_customer),
       l AS (SELECT id FROM sokhach.legacy_row WHERE customer_id=p_customer),
       a AS (SELECT id FROM sokhach.adjustment WHERE customer_id=p_customer),
       r AS (SELECT id FROM sokhach.receipt WHERE customer_id=p_customer),
       part(name, v) AS (
    SELECT 'customer', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.customer x WHERE x.id=p_customer
    UNION ALL SELECT 'customer_name', md5(coalesce(string_agg(x.id||':'||x.name,',' ORDER BY x.id),'')) FROM sokhach.customer x
    UNION ALL SELECT 'trip', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.trip x WHERE x.customer_id=p_customer
    UNION ALL SELECT 'trip_info_rev', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.trip_info_rev x
      WHERE x.customer_id=p_customer OR x.trip_id IN (SELECT id FROM t)
    UNION ALL SELECT 'trip_price_rev', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.trip_price_rev x
      WHERE x.customer_id=p_customer OR x.trip_id IN (SELECT id FROM t)
    UNION ALL SELECT 'trip_domestic_rev', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.trip_domestic_rev x
      WHERE x.customer_id=p_customer OR x.trip_id IN (SELECT id FROM t)
    UNION ALL SELECT 'trip_fee_line', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.trip_fee_line x
      WHERE x.customer_id=p_customer OR x.trip_id IN (SELECT id FROM t) OR x.legacy_row_id IN (SELECT id FROM l)
    UNION ALL SELECT 'legacy_row', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.legacy_row x
      WHERE x.customer_id=p_customer OR x.id IN (SELECT legacy_row_id FROM sokhach.adjustment WHERE customer_id=p_customer)
    UNION ALL SELECT 'legacy_trip_rev', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.legacy_trip_rev x
      WHERE x.customer_id=p_customer OR x.legacy_row_id IN (SELECT id FROM l)
    UNION ALL SELECT 'adjustment', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.adjustment x
      WHERE x.customer_id=p_customer OR x.reverses_adjustment_id IN (SELECT id FROM a)
    UNION ALL SELECT 'receipt', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.receipt x WHERE x.customer_id=p_customer
    UNION ALL SELECT 'receipt_line', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.receipt_line x
      WHERE x.customer_id=p_customer OR x.receipt_id IN (SELECT id FROM r)
    UNION ALL SELECT 'offset_pair', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.offset_pair x
      WHERE x.source_customer_id=p_customer OR x.target_customer_id=p_customer
    UNION ALL SELECT 'event', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.event x WHERE x.customer_id=p_customer
    UNION ALL SELECT 'opening_balance', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.opening_balance x
      WHERE x.customer_id=p_customer
    UNION ALL SELECT 'cutover_customer', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.cutover_customer x
      WHERE x.customer_id=p_customer
    UNION ALL SELECT 'cutover_month_check', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.cutover_month_check x
      WHERE x.customer_id=p_customer
    UNION ALL SELECT 'month_state', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.month_state x
      WHERE x.customer_id=p_customer
    UNION ALL SELECT 'customer_vat', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.customer_vat x
      WHERE x.customer_id=p_customer
    UNION ALL SELECT 'vat_skip_rev', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.vat_skip_rev x
      WHERE x.customer_id=p_customer
    UNION ALL SELECT 'book_fee_column', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.book_fee_column x
      WHERE x.customer_id=p_customer
    UNION ALL SELECT 'cutover', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.cutover x
    UNION ALL SELECT 'fee_type', count(*)||':'||coalesce(sum(x.xmin::text::bigint),0) FROM sokhach.fee_type x)
  SELECT md5(string_agg(name||'='||v,',' ORDER BY name)
    ||'|'||(SELECT count(*)||':'||coalesce(sum(p.xmin::text::bigint),0) FROM pg_proc p WHERE p.pronamespace='sokhach'::regnamespace)
    ||'|'||(SELECT count(*)||':'||coalesce(sum(w.xmin::text::bigint),0) FROM pg_rewrite w JOIN pg_class c ON c.oid=w.ev_class
            WHERE c.relnamespace='sokhach'::regnamespace)
    ||'|'||(SELECT count(*)||':'||coalesce(sum(c.xmin::text::bigint),0) FROM pg_class c WHERE c.relnamespace='sokhach'::regnamespace))
    INTO v_stamp FROM part;
  RETURN jsonb_build_object('as_of',(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text,'stamp',v_stamp);
END $$;

CREATE OR REPLACE FUNCTION sokhach._safety_fingerprints() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp SET timezone = 'UTC' SET datestyle = 'ISO, YMD' AS $$
-- LUOI-AN-TOAN-01 kiểm 3. Mỗi sổ: version và md5 từng phần dữ liệu tiền. md5 một phần nối md5 từng dòng theo khóa dòng (thứ tự byte);
-- bỏ khóa NULL nên thêm cột cho phép NULL không đổi dấu vân. Giờ UTC, ngày ISO cố định để dấu vân không theo cài đặt của phiên.
WITH r AS (
    SELECT customer_id, 'opening_balance'::text AS part, id::text AS k, md5(jsonb_strip_nulls(to_jsonb(x))::text) AS h FROM sokhach.opening_balance x
    UNION ALL SELECT customer_id, 'legacy_row', id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.legacy_row x
    UNION ALL SELECT customer_id, 'legacy_trip_rev', id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.legacy_trip_rev x
    UNION ALL SELECT customer_id, 'trip', id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.trip x
    UNION ALL SELECT customer_id, 'trip_info_rev', id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.trip_info_rev x
    UNION ALL SELECT customer_id, 'trip_price_rev', id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.trip_price_rev x
    UNION ALL SELECT customer_id, 'trip_fee_line', id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.trip_fee_line x
    UNION ALL SELECT customer_id, 'adjustment', id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.adjustment x
    UNION ALL SELECT customer_id, 'receipt', id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.receipt x
    UNION ALL SELECT customer_id, 'receipt_line', id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.receipt_line x
    UNION ALL SELECT source_customer_id, 'offset_pair', id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.offset_pair x
    UNION ALL SELECT customer_id, 'month_state', month::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.month_state x
    UNION ALL SELECT customer_id, 'cutover_customer', cutover_id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.cutover_customer x
    UNION ALL SELECT customer_id, 'customer_vat', id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.customer_vat x
    UNION ALL SELECT customer_id, 'vat_skip_rev', id::text, md5(jsonb_strip_nulls(to_jsonb(x))::text) FROM sokhach.vat_skip_rev x
), p AS (
    SELECT customer_id, jsonb_object_agg(part, h) AS parts FROM (
        SELECT customer_id, part, md5(string_agg(h, '' ORDER BY k COLLATE "C")) AS h FROM r GROUP BY customer_id, part) s
    GROUP BY customer_id
)
SELECT coalesce(jsonb_object_agg(c.id::text, jsonb_build_object('version', c.version, 'parts', coalesce(p.parts, '{}'::jsonb))), '{}'::jsonb)
FROM sokhach.customer c LEFT JOIN p ON p.customer_id = c.id
$$;

CREATE OR REPLACE FUNCTION sokhach._vat_by_set(p_set jsonb,p_unit bigint,p_pretax bigint,p_trip bigint,p_legacy bigint) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, sokhach, pg_temp AS $$
 SELECT CASE WHEN sokhach._vat_skip(p_trip,p_legacy) THEN 0*p_pretax ELSE
   sokhach._row_vat(p_unit,p_pretax,sokhach._vat_flip(p_trip,p_legacy,ARRAY(SELECT e::bigint FROM jsonb_array_elements_text(p_set->'except') e)),
     (p_set->>'rate_pct')::integer,(p_set->>'price')::boolean,(p_set->>'other')::boolean) END
$$;

CREATE OR REPLACE FUNCTION sokhach.preview_customer_vat(customer_id bigint, settings jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp SET jit = off AS $$
DECLARE v_settings jsonb; v_items jsonb; v_typed bigint; v_delta numeric; v_exempt bigint[] := sokhach._vat_exempt_types();
BEGIN
    PERFORM sokhach._actor();
    PERFORM sokhach._baseline(customer_id);
    v_settings := sokhach._vat_settings(settings);
    WITH used AS (
        SELECT DISTINCT l.fee_type_id AS id FROM sokhach.trip_fee_line l
        WHERE l.customer_id=preview_customer_vat.customer_id AND l.voided_by_event IS NULL
    ), listed AS (
        SELECT f.id=ANY(v_exempt) AS exempt,f.sort,f.id,jsonb_build_object('key',f.id::text,'name',f.name)
            ||CASE WHEN f.name_key='bảo hiểm' AND f.system_key IS NULL THEN '{"note":"đã gồm VAT"}'::jsonb ELSE '{}'::jsonb END AS item
        FROM used u JOIN sokhach.fee_type f ON f.id=u.id
    )
    SELECT '[{"key":"price","name":"Đơn giá"}]'::jsonb||coalesce(jsonb_agg(l.item ORDER BY l.sort,l.id) FILTER (WHERE NOT l.exempt),'[]')
        ||'[{"key":"other","name":"Phí mới sau này"}]'::jsonb||coalesce(jsonb_agg(l.item ORDER BY l.sort,l.id) FILTER (WHERE l.exempt),'[]')
    INTO v_items FROM listed l;
    WITH all_rows AS (
        SELECT r.debt_month,r.trip_id,NULL::bigint AS legacy_row_id,r.unit_price_vnd,r.pre_tax_vnd
        FROM sokhach.v_vat_row_web r WHERE r.customer_id=preview_customer_vat.customer_id
        UNION ALL
        SELECT r.debt_month,NULL,r.legacy_row_id,r.unit_price_vnd,r.pre_tax_vnd
        FROM sokhach.v_vat_row_legacy r WHERE r.customer_id=preview_customer_vat.customer_id
    ), changed AS (
        SELECT m.debt_month,x.old,x.new FROM (SELECT DISTINCT debt_month FROM all_rows) m
        CROSS JOIN LATERAL (SELECT sokhach._vat_want(preview_customer_vat.customer_id,'[]',m.debt_month) AS old,
            sokhach._vat_want(preview_customer_vat.customer_id,v_settings,m.debt_month) AS new) x
        WHERE x.old<>x.new
    )
    SELECT count(*) FILTER (WHERE (c.new->>'price')::boolean AND NOT (c.old->>'price')::boolean AND r.unit_price_vnd<>0
            AND NOT sokhach._vat_skip(r.trip_id,r.legacy_row_id)
            AND EXISTS (SELECT 1 FROM sokhach.trip_fee_line f WHERE f.voided_by_event IS NULL
                AND (f.trip_id=r.trip_id OR f.legacy_row_id=r.legacy_row_id)
                AND f.amount_vnd IN (sokhach._vat(r.unit_price_vnd,8),sokhach._vat(r.unit_price_vnd,10)))),
        coalesce(sum(sokhach._vat_by_set(c.new,r.unit_price_vnd,r.pre_tax_vnd,r.trip_id,r.legacy_row_id)
            -sokhach._vat_by_set(c.old,r.unit_price_vnd,r.pre_tax_vnd,r.trip_id,r.legacy_row_id)),0)
    INTO v_typed,v_delta FROM all_rows r JOIN changed c ON c.debt_month=r.debt_month;
    RETURN jsonb_build_object('items',v_items,'typed_rows',v_typed,'delta_vnd',v_delta::bigint::text);
END $$;

-- VAT-MOT-CHUYEN-01 (25/12/2026, người dùng chọn): bỏ hay tính lại VAT của riêng một chuyến web đã xác nhận hoặc một dòng chuyến sổ gốc,
-- cả đơn giá lẫn phụ phí của dòng. Chỉ bỏ được ở tháng sổ có VAT. Dấu đi theo chuyến, nên đổi giá, phụ phí hay đổi mức VAT của tháng thì
-- chuyến vẫn không VAT tới khi có người tính lại. Lịch sử ghi VAT và Thành tiền trước → sau, rồi phân bổ lại phiếu theo nợ cũ trước như
-- khi sửa giá. Khóa tháng chỉ chặn máy.
CREATE OR REPLACE FUNCTION sokhach.set_row_vat(customer_id bigint,expected_version bigint,idempotency_key text,
 target jsonb,skip boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb:=jsonb_build_object('command','set_row_vat','target',target,'skip',skip);
 v_retry jsonb; t sokhach.v_trip_current%ROWTYPE; v_trip bigint; v_row bigint; v_month date; v_state jsonb; v_side text;
 v_pre bigint; v_vat bigint; v_rate integer; v_with jsonb; v_without jsonb; v_event bigint; v_changes jsonb;
BEGIN
 v_retry:=sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
 IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
 PERFORM sokhach._baseline(customer_id);
 IF jsonb_typeof(target) IS DISTINCT FROM 'object' OR skip IS NULL THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(target))<>1 OR NOT (target ? 'trip_id' OR target ? 'legacy_row_id') THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 IF target ? 'trip_id' THEN
   SELECT * INTO t FROM sokhach.v_trip_current v WHERE v.id=(target->>'trip_id')::bigint AND v.customer_id=set_row_vat.customer_id AND NOT v.deleted;
   IF NOT FOUND THEN RAISE EXCEPTION 'TRIP_NOT_FOUND'; END IF;
   IF t.status<>'confirmed' THEN RAISE EXCEPTION 'TRIP_PENDING_REVIEW'; END IF;
   v_trip:=t.id; v_side:='trip'; v_month:=t.debt_month;
   v_state:=jsonb_build_object('id',t.id,'debt_month',t.debt_month,'status',t.status);
 ELSE
   SELECT sokhach._legacy_current(l.id)||jsonb_build_object('kind',l.kind) INTO v_state FROM sokhach.legacy_row l
     JOIN sokhach.cutover_customer cc ON cc.customer_id=l.customer_id AND cc.cutover_id=l.cutover_id
     JOIN sokhach.cutover c ON c.id=cc.cutover_id
    WHERE l.id=(target->>'legacy_row_id')::bigint AND l.customer_id=set_row_vat.customer_id AND l.kind='trip' AND cc.status='active' AND c.status='active';
   IF v_state IS NULL OR (v_state->>'deleted')::boolean THEN RAISE EXCEPTION 'LEGACY_NOT_FOUND'; END IF;
   v_row:=(target->>'legacy_row_id')::bigint; v_side:='legacy'; v_month:=(v_state->>'month')::date;
 END IF;
 PERFORM sokhach._month_open(customer_id,v_month,clock_timestamp());
 IF sokhach._vat_skip(v_trip,v_row)=skip THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
 -- VAT của dòng nếu có tính: cùng phép _row_vat với mọi đường đọc, chưa xét dấu bỏ VAT.
 SELECT r.pre_tax_vnd,vat.rate_pct,sokhach._row_vat(r.unit_price_vnd,r.pre_tax_vnd,sokhach._vat_flip(v_trip,v_row,vat.except_ids),vat.rate_pct,vat.price,vat.other)
   INTO v_pre,v_rate,v_vat
   FROM (SELECT w.unit_price_vnd,w.pre_tax_vnd FROM sokhach.v_vat_row_web w WHERE w.customer_id=set_row_vat.customer_id AND w.trip_id=v_trip
     UNION ALL SELECT g.unit_price_vnd,g.pre_tax_vnd FROM sokhach.v_vat_row_legacy g WHERE g.customer_id=set_row_vat.customer_id AND g.legacy_row_id=v_row) r
   LEFT JOIN LATERAL sokhach._vat_set_at(set_row_vat.customer_id,v_month) vat ON true;
 IF skip AND v_rate IS NULL THEN RAISE EXCEPTION 'VAT_NOT_SET'; END IF;
 v_state:=v_state||jsonb_build_object('field','vat_vnd');
 v_with:=v_state||jsonb_build_object('value',v_vat::text,'amount_vnd',(v_pre+v_vat)::text,'vat_skip',false);
 v_without:=v_state||jsonb_build_object('value',NULL,'amount_vnd',v_pre::text,'vat_skip',true);
 INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
 VALUES(customer_id,v_side||'_edit',sokhach._actor(),jsonb_build_object(v_side,CASE WHEN skip THEN v_with ELSE v_without END),
   jsonb_build_object(v_side,CASE WHEN skip THEN v_without ELSE v_with END),idempotency_key) RETURNING id INTO v_event;
 INSERT INTO sokhach.vat_skip_rev(customer_id,trip_id,legacy_row_id,skip,created_by_event) VALUES(customer_id,v_trip,v_row,skip,v_event);
 v_changes:=sokhach.reallocate(customer_id,idempotency_key);
 RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,target||jsonb_build_object('skip',skip,'reallocated',v_changes));
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RAISE EXCEPTION 'INVALID_COMMAND';
END $$;
REVOKE ALL ON FUNCTION sokhach.set_row_vat(bigint,bigint,text,jsonb,boolean) FROM PUBLIC, sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.set_row_vat(bigint,bigint,text,jsonb,boolean) TO sokhach_app;

-- Không một dòng nào được đổi VAT hay nợ: so từng chuyến web và từng dòng sổ gốc với số trước khi đổi, lệch một dòng là hủy cả lượt.
DO $$ BEGIN
 IF EXISTS((SELECT * FROM vat_truoc EXCEPT ALL SELECT * FROM sokhach.v_charge_computed)
   UNION ALL (SELECT * FROM sokhach.v_charge_computed EXCEPT ALL SELECT * FROM vat_truoc)) THEN RAISE EXCEPTION 'VAT_AMOUNT_CHANGED'; END IF;
END $$;
COMMIT;
