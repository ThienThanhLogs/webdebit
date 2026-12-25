-- SUA-PHIEU-01 (25/12/2026, người dùng chốt trong chat): sửa được mọi ô của phiếu thu đã lưu, kể cả số tiền. Thay ba hàm, không đổi bảng,
-- view, ràng buộc hay dữ liệu đang có:
--   1. edit_receipt_meta nhận thêm amount_vnd (cuối danh sách, mặc định NULL = giữ nguyên) nên release cũ gọi bảy tham số vẫn chạy.
--   2. guard_receipt_change: số tiền phiếu trước đây không đổi được bằng đường nào; nay chỉ đổi được khi Lịch sử đã có dòng receipt_edit
--      của chính phiếu đó ghi đúng số cũ và số mới. Phiếu đã hủy vẫn không sửa được gì.
--   3. get_dashboard: "đã thu hôm nay" (bot đọc) theo số hiện tại của phiếu, không theo số lúc mới ghi.
-- Không tăng schema_level: bảng băm hàm của release bắt được DB thiếu bản này. Chạy sau 2026-12-23-v7-theo-booking.sql. Chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

CREATE OR REPLACE FUNCTION sokhach.guard_receipt_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, sokhach, pg_temp AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'receipt deletion forbidden';
    END IF;
    IF ROW(OLD.id, OLD.customer_id, OLD.pid, OLD.created_by_event)
        IS DISTINCT FROM ROW(NEW.id, NEW.customer_id, NEW.pid, NEW.created_by_event)
        OR OLD.voided_on IS NOT NULL
        OR (OLD.voided_on IS NULL AND NEW.voided_on IS NOT NULL
            AND (OLD.date IS DISTINCT FROM NEW.date OR OLD.method IS DISTINCT FROM NEW.method OR OLD.reference IS DISTINCT FROM NEW.reference
                 OR OLD.amount_vnd IS DISTINCT FROM NEW.amount_vnd
                 OR OLD.meta_changed_by_event IS DISTINCT FROM NEW.meta_changed_by_event))
        OR (OLD.voided_on IS NULL AND NEW.voided_on IS NULL
            AND ROW(OLD.void_reason, OLD.voided_by, OLD.voided_by_event)
                IS DISTINCT FROM ROW(NEW.void_reason, NEW.voided_by, NEW.voided_by_event))
        OR (OLD.voided_on IS NULL AND NEW.voided_on IS NULL
            AND ROW(OLD.date, OLD.method, OLD.reference, OLD.amount_vnd) IS DISTINCT FROM ROW(NEW.date, NEW.method, NEW.reference, NEW.amount_vnd)
            AND NEW.meta_changed_by_event IS NOT DISTINCT FROM OLD.meta_changed_by_event)
        OR (OLD.voided_on IS NULL AND NEW.voided_on IS NULL
            AND ROW(OLD.date, OLD.method, OLD.reference, OLD.amount_vnd) IS NOT DISTINCT FROM ROW(NEW.date, NEW.method, NEW.reference, NEW.amount_vnd)
            AND NEW.meta_changed_by_event IS DISTINCT FROM OLD.meta_changed_by_event)
        OR (OLD.voided_on IS NULL AND NEW.voided_on IS NOT NULL
            AND NEW.voided_by_event IS NULL)
        -- SUA-PHIEU-01: số tiền chỉ đổi khi Lịch sử đã có dòng sửa phiếu ghi đúng số cũ và số mới.
        OR (OLD.amount_vnd IS DISTINCT FROM NEW.amount_vnd AND NOT EXISTS (
            SELECT 1 FROM sokhach.event e WHERE e.id = NEW.meta_changed_by_event AND e.customer_id = NEW.customer_id
              AND e.kind = 'receipt_edit' AND e."before"->>'receipt' = OLD.id::text
              AND e."before"->>'amount_vnd' = OLD.amount_vnd::text AND e."after"->>'amount_vnd' = NEW.amount_vnd::text)) THEN
        RAISE EXCEPTION 'receipt change forbidden';
    END IF;
    RETURN NEW;
END $$;

DROP FUNCTION IF EXISTS sokhach.edit_receipt_meta(bigint,bigint,text,text,date,text,text);
CREATE OR REPLACE FUNCTION sokhach.edit_receipt_meta(customer_id bigint, expected_version bigint,
    idempotency_key text, pid text, date date, method text, reference text DEFAULT NULL,
    amount_vnd bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sokhach, pg_temp AS $$
DECLARE v_payload jsonb := jsonb_build_object('command','edit_receipt_meta','pid',pid,
        'date',date,'method',method)
        || CASE WHEN reference IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reference',reference) END
        || CASE WHEN amount_vnd IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('amount_vnd',amount_vnd) END;
        v_retry jsonb; v_receipt sokhach.receipt%ROWTYPE; v_date date; v_method text; v_reference text; v_amount bigint;
        v_event bigint; v_changes jsonb := '[]'::jsonb; v_before jsonb;
BEGIN
    IF (date IS NOT NULL OR method IS NOT NULL OR amount_vnd IS NOT NULL OR reference IS NULL) AND EXISTS (
        SELECT 1 FROM sokhach.offset_pair p JOIN sokhach.receipt r ON r.id=p.target_receipt_id
        WHERE r.customer_id=edit_receipt_meta.customer_id AND r.pid=edit_receipt_meta.pid)
    THEN RAISE EXCEPTION 'OFFSET_PAIR_REQUIRED'; END IF;
    v_retry := sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
    IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
    PERFORM sokhach._baseline(customer_id);
    SELECT * INTO v_receipt FROM sokhach.receipt
     WHERE receipt.customer_id=edit_receipt_meta.customer_id AND receipt.pid=edit_receipt_meta.pid;
    IF NOT FOUND OR v_receipt.voided_on IS NOT NULL THEN RAISE EXCEPTION 'RECEIPT_NOT_FOUND'; END IF;
    v_date := coalesce(date,v_receipt.date);
    IF v_date > (clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
       THEN RAISE EXCEPTION 'FUTURE_RECEIPT_DATE'; END IF;
    v_method := coalesce(method,v_receipt.method);
    IF v_method NOT IN ('THU TIỀN','CẤN TRỪ','ỨNG TRƯỚC','KHÁC')
       THEN RAISE EXCEPTION 'INVALID_METHOD'; END IF;
    v_reference := CASE WHEN reference IS NULL THEN v_receipt.reference ELSE nullif(btrim(reference),'') END;
    v_amount := coalesce(amount_vnd,v_receipt.amount_vnd);
    IF v_amount <= 0 THEN RAISE EXCEPTION 'INVALID_RECEIPT'; END IF;
    IF (v_date,v_method,v_reference,v_amount) IS NOT DISTINCT FROM (v_receipt.date,v_receipt.method,v_receipt.reference,v_receipt.amount_vnd)
       THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
    v_before := sokhach._lines(v_receipt.id);
    INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
    VALUES (customer_id,'receipt_edit',sokhach._actor(),
        jsonb_build_object('receipt',v_receipt.id,'pid',pid,'date',v_receipt.date,
            'method',v_receipt.method,'amount_vnd',v_receipt.amount_vnd::text,'reference',v_receipt.reference,'allocations',v_before),
        jsonb_build_object('receipt',v_receipt.id,'pid',pid,'date',v_date,
            'method',v_method,'amount_vnd',v_amount::text,'reference',v_reference,'allocations',v_before),idempotency_key)
    RETURNING id INTO v_event;
    UPDATE sokhach.receipt SET date=v_date,method=v_method,reference=v_reference,amount_vnd=v_amount,meta_changed_by_event=v_event
    WHERE id=v_receipt.id;
    IF (v_date,v_amount) IS DISTINCT FROM (v_receipt.date,v_receipt.amount_vnd) THEN
        v_changes := sokhach.reallocate(customer_id,idempotency_key);
    ELSE
        PERFORM sokhach._check_allocations(customer_id);
    END IF;
    RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,
        jsonb_build_object('receipt_id',v_receipt.id,'pid',pid,'reallocated',v_changes,
            'duplicate_reference',EXISTS (SELECT 1 FROM sokhach.receipt r
                WHERE r.customer_id=edit_receipt_meta.customer_id AND r.id<>v_receipt.id
                  AND r.reference=v_reference)));
END $$;

CREATE OR REPLACE FUNCTION sokhach.get_dashboard() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date; m date := date_trunc('month', d)::date;
BEGIN
  PERFORM sokhach._actor();
  RETURN (WITH a AS (SELECT c.id,c.name,c.commodity_id,c.transport_mode,coalesce(sum(v.outstanding_vnd),0)::bigint total
    FROM sokhach.customer c JOIN sokhach.cutover_customer cc ON cc.customer_id=c.id AND cc.status='active'
    JOIN sokhach.cutover x ON x.id=cc.cutover_id AND x.status='active' LEFT JOIN sokhach.v_outstanding_month v ON v.customer_id=c.id
    WHERE NOT c.archived GROUP BY c.id,c.name,c.commodity_id,c.transport_mode),
  p AS (SELECT t.customer_id,count(*)::int n FROM sokhach.v_trip_current t JOIN a ON a.id=t.customer_id
    LEFT JOIN LATERAL (SELECT unit_price_vnd,other_fee_vnd FROM sokhach.trip_price_rev z WHERE z.trip_id=t.id ORDER BY z.id DESC LIMIT 1) z ON true
    WHERE NOT t.deleted AND t.status='confirmed' AND z.unit_price_vnd IS NULL AND NOT ((t.container IS NULL OR t.container='') AND z.other_fee_vnd IS NOT NULL) GROUP BY t.customer_id),
  r AS (SELECT customer_id,count(*)::int n FROM sokhach.v_trip_current t JOIN a ON a.id=t.customer_id WHERE NOT t.deleted AND t.status='pending_review' GROUP BY customer_id),
  e AS (SELECT actor,coalesce(sum(jsonb_array_length(e."after"->'trips')) FILTER (WHERE kind='paste'),0)::int trips,count(*) FILTER (WHERE kind='receipt')::int receipts,
    -- SUA-PHIEU-01: phiếu sửa số thì "đã thu hôm nay" theo số hiện tại; dòng cấn trừ ở sổ chuyển đi không có phiếu nên lấy số của sự kiện.
    coalesce(sum(coalesce((SELECT sum(r0.amount_vnd) FROM sokhach.receipt r0 WHERE r0.created_by_event=e.id),
      (e."after"->>'amount_vnd')::bigint)) FILTER (WHERE kind='receipt'),0)::bigint received,
    count(*) FILTER (WHERE kind='void' AND EXISTS (SELECT 1 FROM sokhach.receipt z WHERE z.voided_by_event=e.id))::int voids
    FROM sokhach.event e WHERE e.at>=(d::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') AND e.at<((d+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
      AND (kind IN ('paste','receipt') OR (kind='void' AND EXISTS (SELECT 1 FROM sokhach.receipt z WHERE z.voided_by_event=e.id))) GROUP BY actor),
  t AS (SELECT coalesce(sum(total) FILTER (WHERE total>0),0)::bigint recv,count(*) FILTER (WHERE total>0)::int recv_n,
    coalesce(sum(total) FILTER (WHERE total<0),0)::bigint cred,count(*) FILTER (WHERE total<0)::int cred_n FROM a),
  aging AS (SELECT b.bucket,b.ord,coalesce(sum(v.outstanding_vnd),0)::bigint amount FROM (VALUES ('current',0),('1-2',1),('3-6',2),('over-6',3)) b(bucket,ord)
    LEFT JOIN sokhach.v_outstanding_month v ON v.customer_id IN (SELECT id FROM a WHERE total>0)
    AND CASE WHEN ((extract(year FROM m)-extract(year FROM v.debt_month))*12+extract(month FROM m)-extract(month FROM v.debt_month))<=0 THEN 0 WHEN ((extract(year FROM m)-extract(year FROM v.debt_month))*12+extract(month FROM m)-extract(month FROM v.debt_month))<=2 THEN 1 WHEN ((extract(year FROM m)-extract(year FROM v.debt_month))*12+extract(month FROM m)-extract(month FROM v.debt_month))<=6 THEN 2 ELSE 3 END=b.ord GROUP BY b.bucket,b.ord)
  SELECT jsonb_build_object('as_of',d::text,'receivable',jsonb_build_object('total_vnd',t.recv::text,'customers',t.recv_n),'credit',jsonb_build_object('total_vnd',t.cred::text,'customers',t.cred_n),
    'by_commodity',coalesce((SELECT jsonb_agg(jsonb_build_object('commodity',q.commodity,'transport_mode',q.transport_mode,'customers',q.n,'receivable_vnd',q.amount::text) ORDER BY q.commodity IS NULL,q.commodity COLLATE "C",q.transport_mode NULLS LAST) FROM (SELECT c.commodity_id,m.name commodity,c.transport_mode,count(*)::int n,sum(c.total)::bigint amount FROM a c LEFT JOIN sokhach.commodity m ON m.id=c.commodity_id WHERE c.total>0 GROUP BY c.commodity_id,m.name,c.transport_mode) q),'[]'::jsonb),
    'aging',(SELECT jsonb_agg(jsonb_build_object('bucket',bucket,'receivable_vnd',amount::text) ORDER BY ord) FROM aging),
    'top_debtors',coalesce((SELECT jsonb_agg(jsonb_build_object('customer_id',q.id,'name',q.name,'commodity',q.commodity,'transport_mode',q.transport_mode,'outstanding_vnd',q.total::text,'oldest_open_month',q.oldest::text) ORDER BY q.total DESC,q.name COLLATE "C",q.id) FROM (SELECT a.*,m.name commodity,min(v.debt_month) FILTER (WHERE v.outstanding_vnd>0) oldest FROM a LEFT JOIN sokhach.commodity m ON m.id=a.commodity_id LEFT JOIN sokhach.v_outstanding_month v ON v.customer_id=a.id WHERE a.total>0 GROUP BY a.id,a.name,a.commodity_id,a.transport_mode,a.total,m.name ORDER BY a.total DESC,a.name COLLATE "C",a.id LIMIT 10) q),'[]'::jsonb),
    'todo',jsonb_build_object('missing_price',coalesce((SELECT jsonb_agg(jsonb_build_object('customer_id',a.id,'name',a.name,'count',p.n) ORDER BY a.name COLLATE "C",a.id) FROM p JOIN a ON a.id=p.customer_id),'[]'::jsonb),'pending_review',coalesce((SELECT jsonb_agg(jsonb_build_object('customer_id',a.id,'name',a.name,'count',r.n) ORDER BY a.name COLLATE "C",a.id) FROM r JOIN a ON a.id=r.customer_id),'[]'::jsonb),'no_baseline',coalesce((SELECT jsonb_agg(jsonb_build_object('customer_id',c.id,'name',c.name) ORDER BY c.name COLLATE "C",c.id) FROM sokhach.customer c WHERE NOT c.archived AND NOT EXISTS (SELECT 1 FROM a WHERE a.id=c.id)),'[]'::jsonb),'credit',coalesce((SELECT jsonb_agg(jsonb_build_object('customer_id',id,'name',name,'credit_vnd',total::text) ORDER BY name COLLATE "C",id) FROM a WHERE total<0),'[]'::jsonb)),
    'today',jsonb_build_object('trips',coalesce((SELECT sum(trips) FROM e),0),'receipts',coalesce((SELECT sum(receipts) FROM e),0),'received_vnd',coalesce((SELECT sum(received) FROM e),0)::text,'voids',coalesce((SELECT sum(voids) FROM e),0),'by_actor',coalesce((SELECT jsonb_agg(jsonb_build_object('actor',actor,'trips',trips,'receipts',receipts,'received_vnd',received::text,'voids',voids) ORDER BY actor COLLATE "C") FROM e),'[]'::jsonb))) FROM t);
END $$;

COMMENT ON COLUMN sokhach.receipt.amount_vnd IS 'Tổng phiếu, phải bằng tổng dòng hiệu lực khi phiếu còn sống; chỉ đổi kèm sự kiện receipt_edit ghi số cũ và số mới (SUA-PHIEU-01).';
REVOKE ALL ON FUNCTION sokhach.edit_receipt_meta(bigint,bigint,text,text,date,text,text,bigint) FROM PUBLIC, sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.edit_receipt_meta(bigint,bigint,text,text,date,text,text,bigint) TO sokhach_app;
RESET ROLE;
COMMIT;
