-- COT-CUOC-TAU-01 (16/12/2026, người dùng giao trong chat: sửa các cột để người lập sổ điền được như file Excel). Ba phần:
-- (1) loại phụ phí hệ thống "Cước tàu" (system_key ocean, luôn âm): cước khách tự trả hãng tàu, trừ khỏi giá trọn gói; đi đúng
--     đường tiền và VAT của phụ phí có sẵn. _fee_columns, set_book_fee_columns, get_fee_type_overview cho loại này làm cột riêng
--     của một sổ (không vào bộ cột chung: set_fee_columns vẫn từ chối loại hệ thống);
-- (2) bảng trip_domestic_rev và lệnh set_trip_domestic: cước nội địa của chuyến, chỉ để tách đơn giá trên màn, không tính nợ;
-- (3) get_ledger trả thêm domestic_vnd mỗi chuyến; get_ledger_stamp tính thêm bảng mới.
-- Không đổi khoản phụ phí, tiền, VAT, phân bổ hay version của sổ nào: loại mới chưa có dòng, bảng mới rỗng. Không tăng
-- schema_level: bảng băm hàm của release bắt được DB thiếu phần này. Chạy sau 2026-12-13-v7-khoa-ten-bao-hiem.sql; chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

-- Danh mục đã có loại người dùng tự đặt tên này thì dừng: người vận hành đổi tên loại đó trước, không âm thầm bỏ qua.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM sokhach.fee_type WHERE name_key='cước tàu' AND system_key IS DISTINCT FROM 'ocean')
 THEN RAISE EXCEPTION 'FEE_TYPE_NAME_TAKEN'; END IF;
END $$;
INSERT INTO sokhach.fee_type(name,kind,sign,system_key,sort) VALUES('Cước tàu','service','negative','ocean',103)
 ON CONFLICT(name_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS sokhach.trip_domestic_rev(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,trip_id bigint NOT NULL,customer_id bigint NOT NULL,
 domestic_vnd bigint CHECK(domestic_vnd>0),created_by_event bigint NOT NULL,
 FOREIGN KEY(trip_id,customer_id) REFERENCES sokhach.trip(id,customer_id),
 FOREIGN KEY(created_by_event,customer_id) REFERENCES sokhach.event(id,customer_id));
CREATE INDEX IF NOT EXISTS trip_domestic_rev_latest ON sokhach.trip_domestic_rev(trip_id,id DESC);
CREATE OR REPLACE TRIGGER trip_domestic_rev_immutable BEFORE UPDATE OR DELETE ON sokhach.trip_domestic_rev FOR EACH ROW EXECUTE FUNCTION sokhach.reject_immutable_change();
REVOKE ALL ON TABLE sokhach.trip_domestic_rev FROM PUBLIC,sokhach_app,sokhach_reader;

CREATE OR REPLACE FUNCTION sokhach._fee_columns(p_customer bigint) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sokhach,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('fee_type_id',c.id,'position',c.n)
          ||CASE WHEN c.own THEN '{"book":true}'::jsonb ELSE '{}'::jsonb END
          ||CASE WHEN c.ocean THEN '{"ocean":true}'::jsonb ELSE '{}'::jsonb END ORDER BY c.n),'[]')
 FROM (SELECT x.id,x.own,x.ocean,row_number() OVER (ORDER BY x.own,x.pos) n
         FROM (SELECT f.id,false own,false ocean,f.default_position pos FROM sokhach.fee_type f WHERE f.default_position IS NOT NULL
               UNION ALL
               SELECT b.fee_type_id,true,f.system_key IS NOT NULL,b.position FROM sokhach.book_fee_column b JOIN sokhach.fee_type f ON f.id=b.fee_type_id
                WHERE b.customer_id=p_customer AND f.default_position IS NULL AND f.active AND coalesce(f.system_key,'ocean')='ocean') x) c
$$;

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
    WHERE f.id=v_type::text::bigint AND f.active AND coalesce(f.system_key,'ocean')='ocean';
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
                     'own_books',CASE WHEN f.default_position IS NULL AND f.active AND coalesce(f.system_key,'ocean')='ocean'
                                      THEN coalesce(o.books,0) ELSE 0 END) ORDER BY f.sort,f.id),'[]')
     FROM sokhach.fee_type f
     LEFT JOIN (SELECT l.fee_type_id,count(DISTINCT (l.trip_id,l.legacy_row_id)) trips,count(DISTINCT l.customer_id) books
       FROM sokhach.trip_fee_line l WHERE l.voided_by_event IS NULL GROUP BY l.fee_type_id) u ON u.fee_type_id=f.id
     LEFT JOIN (SELECT b.fee_type_id,count(*) books FROM sokhach.book_fee_column b GROUP BY b.fee_type_id) o ON o.fee_type_id=f.id),
   'events',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'at',a.at,'actor',a.actor,'fee_type_id',a.fee_type_id,
                  'payload',a.payload,'before',a.before_value,'after',a.after_value) ORDER BY a.id DESC),'[]')
     FROM (SELECT * FROM sokhach.fee_type_audit ORDER BY id DESC LIMIT 50) a));
END $$;

CREATE OR REPLACE FUNCTION sokhach.set_trip_domestic(customer_id bigint,expected_version bigint,idempotency_key text,
 trip_id bigint,domestic_vnd bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb:=jsonb_build_object('command','set_trip_domestic','trip_id',trip_id,'domestic_vnd',domestic_vnd::text);
 v_retry jsonb; t sokhach.v_trip_current%ROWTYPE; v_old bigint; v_event bigint;
BEGIN
 v_retry:=sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
 IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
 PERFORM sokhach._baseline(customer_id);
 SELECT * INTO t FROM sokhach.v_trip_current v WHERE v.id=trip_id AND v.customer_id=set_trip_domestic.customer_id AND NOT v.deleted;
 IF NOT FOUND THEN RAISE EXCEPTION 'TRIP_NOT_FOUND'; END IF;
 IF t.status<>'confirmed' THEN RAISE EXCEPTION 'TRIP_PENDING_REVIEW'; END IF;
 PERFORM sokhach._month_open(customer_id,t.debt_month,clock_timestamp());
 IF domestic_vnd<=0 THEN RAISE EXCEPTION 'INVALID_VND'; END IF;
 SELECT d.domestic_vnd INTO v_old FROM sokhach.trip_domestic_rev d WHERE d.trip_id=t.id ORDER BY d.id DESC LIMIT 1;
 IF v_old IS NOT DISTINCT FROM domestic_vnd THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
 INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
 VALUES(customer_id,'trip_edit',sokhach._actor(),
   jsonb_build_object('trip',jsonb_build_object('id',t.id,'field','domestic_vnd','value',v_old::text,'debt_month',t.debt_month,'status',t.status)),
   jsonb_build_object('trip',jsonb_build_object('id',t.id,'field','domestic_vnd','value',domestic_vnd::text,'debt_month',t.debt_month,'status',t.status)),
   idempotency_key) RETURNING id INTO v_event;
 INSERT INTO sokhach.trip_domestic_rev(trip_id,customer_id,domestic_vnd,created_by_event) VALUES(t.id,customer_id,domestic_vnd,v_event);
 RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,jsonb_build_object('trip_id',t.id,'domestic_vnd',domestic_vnd::text));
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

-- HIEU-NANG-03: dấu theo sổ phủ mọi bảng get_ledger đọc, nay thêm trip_domestic_rev; phần còn lại của hàm giữ nguyên.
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

REVOKE ALL ON FUNCTION sokhach._fee_columns(bigint) FROM PUBLIC,sokhach_app,sokhach_reader;
REVOKE ALL ON FUNCTION sokhach.set_book_fee_columns(bigint,bigint,text,jsonb) FROM PUBLIC,sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.set_book_fee_columns(bigint,bigint,text,jsonb) TO sokhach_app;
REVOKE ALL ON FUNCTION sokhach.get_fee_type_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sokhach.get_fee_type_overview() TO sokhach_app,sokhach_reader;
REVOKE ALL ON FUNCTION sokhach.set_trip_domestic(bigint,bigint,text,bigint,bigint) FROM PUBLIC,sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.set_trip_domestic(bigint,bigint,text,bigint,bigint) TO sokhach_app;
REVOKE ALL ON FUNCTION sokhach.get_ledger(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sokhach.get_ledger(bigint) TO sokhach_app,sokhach_reader;
REVOKE ALL ON FUNCTION sokhach.get_ledger_stamp(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sokhach.get_ledger_stamp(bigint) TO sokhach_app,sokhach_reader;

RESET ROLE;
COMMIT;
