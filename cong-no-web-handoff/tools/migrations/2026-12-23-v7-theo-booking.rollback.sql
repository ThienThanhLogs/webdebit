-- Hoàn tác THEO-BOOKING-01: view và hàm về bản trước, bỏ cột. Đã có booking sửa theo Sheet thì DỪNG: bỏ cột là các chuyến đó về booking
-- cũ. Lùi riêng code thì không cần chạy file này: code cũ đọc đúng view mới và không gửi "Lấy Sheet" cho ngày, booking.
BEGIN;
SET LOCAL ROLE sokhach_owner;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM sokhach.trip_info_rev WHERE booking IS NOT NULL) THEN RAISE EXCEPTION 'BOOKING_REVISIONS_IN_USE'; END IF;
END $$;

-- Kê tên cột cũ thay cho SELECT *: Postgres mở * lúc tạo view, để * thì view giữ cột booking và không bỏ cột được.
-- Thứ tự cột theo DB đang chạy (shipper thêm sau cùng, 24/10/2026), để view về đúng định nghĩa cũ.
CREATE OR REPLACE VIEW sokhach.v_trip_current AS
SELECT t.id,t.customer_id,t.debt_month AS origin_month,
       coalesce(r.debt_month,t.debt_month) AS debt_month,
       CASE WHEN r.id IS NULL THEN t.event_date ELSE r.event_date END AS event_date,
       CASE WHEN r.id IS NULL THEN t.container ELSE r.container END AS container, CASE WHEN r.id IS NULL THEN t.carrier ELSE r.carrier END AS carrier,
       CASE WHEN r.id IS NULL THEN t.origin ELSE r.origin END AS origin, CASE WHEN r.id IS NULL THEN t.destination ELSE r.destination END AS destination,
       t.booking AS booking, t.note AS note,
       t.source_ref AS source_ref, coalesce(r.status,t.status) AS status,
       coalesce(r.deleted,false) AS deleted,
       CASE WHEN r.id IS NULL THEN t.shipper ELSE r.shipper END AS shipper
FROM sokhach.trip t LEFT JOIN LATERAL (SELECT x.id,x.trip_id,x.customer_id,x.debt_month,x.event_date,x.container,x.carrier,x.origin,
  x.destination,x.status,x.deleted,x.created_by_event,x.shipper FROM sokhach.trip_info_rev x
  WHERE x.trip_id=t.id AND x.customer_id=t.customer_id ORDER BY x.id DESC LIMIT 1) r ON true;

ALTER TABLE sokhach.trip_info_rev DROP COLUMN booking;

CREATE OR REPLACE FUNCTION sokhach.resolve_sheet_conflict(
    customer_id bigint, expected_version bigint, idempotency_key text,
    snapshot_sha256 text, source_row bigint, target_kind text, target_id bigint,
    field text, target_value text, sheet_value text, decision text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb := jsonb_build_object('command','resolve_sheet_conflict',
        'snapshot_sha256',snapshot_sha256,'source_row',source_row,'target_kind',target_kind,
        'target_id',target_id,'field',field,'target_value',target_value,
        'sheet_value',sheet_value,'decision',decision);
    v_retry jsonb; v_trip sokhach.v_trip_current%ROWTYPE; v_legacy jsonb;
    v_event bigint; v_before text; v_after text;
BEGIN
    v_retry := sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
    IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
    PERFORM sokhach._baseline(customer_id);
    IF snapshot_sha256 !~ '^[0-9a-f]{64}$' OR source_row <= 0 OR target_id <= 0
       OR target_kind NOT IN ('trip','legacy')
       OR field NOT IN ('carrier','shipper','origin','destination','event_date','booking')
       OR decision NOT IN ('keep_web','use_sheet') OR sheet_value IS NULL
       -- Date edits must use the normal edit path; posted booking never changes.
       OR (field IN ('event_date','booking') AND decision<>'keep_web')
       OR (field='booking' AND target_kind<>'trip') THEN
        RAISE EXCEPTION 'INVALID_SHEET_RESOLUTION';
    END IF;
    IF target_kind='trip' THEN
        SELECT * INTO v_trip FROM sokhach.v_trip_current t
          WHERE t.id=target_id AND t.customer_id=resolve_sheet_conflict.customer_id AND NOT t.deleted;
        IF NOT FOUND THEN RAISE EXCEPTION 'TRIP_NOT_FOUND'; END IF;
        v_before:=to_jsonb(v_trip)->>field;
    ELSE
        SELECT sokhach._legacy_current(l.id) INTO v_legacy FROM sokhach.legacy_row l
          JOIN sokhach.cutover_customer cc USING(customer_id,cutover_id)
          JOIN sokhach.cutover c ON c.id=cc.cutover_id
          WHERE l.id=target_id AND l.customer_id=resolve_sheet_conflict.customer_id
            AND l.kind='trip' AND cc.status='active' AND c.status='active';
        IF NOT FOUND OR (v_legacy->>'deleted')::boolean THEN RAISE EXCEPTION 'LEGACY_NOT_FOUND'; END IF;
        v_before:=CASE WHEN field='shipper' THEN coalesce(nullif(btrim(v_legacy->>'shipper'),''),v_legacy->>'carrier')
          ELSE v_legacy->>field END;
    END IF;
    -- KIEM-TAB-01 (K4): chuỗi rỗng và NULL là cùng một giá trị "chưa có"; phần đọc của web gửi NULL cho chủ hàng ''.
    IF nullif(btrim(v_before),'') IS DISTINCT FROM nullif(btrim(target_value),'') THEN RAISE EXCEPTION 'STALE_LEDGER'; END IF;
    IF decision='use_sheet' AND nullif(btrim(sheet_value),'') IS NULL THEN
        RAISE EXCEPTION 'INVALID_SHEET_RESOLUTION';
    END IF;
    -- KHOA-CHU-01 (1/11/2026): lấy theo Sheet cho bốn ô chữ mô tả không cần tháng mở.
    IF decision='use_sheet' AND field NOT IN ('carrier','shipper','origin','destination') THEN
        PERFORM sokhach._month_open(customer_id,CASE WHEN target_kind='trip' THEN v_trip.debt_month
          ELSE (v_legacy->>'debt_month')::date END,clock_timestamp());
    END IF;
    v_after:=CASE WHEN decision='use_sheet' THEN btrim(sheet_value) ELSE v_before END;
    INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
      VALUES(customer_id,'sheet_conflict_resolved',sokhach._actor(),
        jsonb_build_object('target',jsonb_build_object('kind',target_kind,'id',target_id),
          'field',field,'value',v_before),
        jsonb_build_object('snapshot_sha256',snapshot_sha256,'source_row',source_row,
          'target',jsonb_build_object('kind',target_kind,'id',target_id),
          'field',field,'sheet_value',sheet_value,'target_value',v_after,'decision',decision),
        idempotency_key) RETURNING id INTO v_event;
    IF decision='use_sheet' THEN
      IF target_kind='trip' THEN
        INSERT INTO sokhach.trip_info_rev(trip_id,customer_id,debt_month,event_date,container,
          carrier,shipper,origin,destination,status,created_by_event)
        VALUES(v_trip.id,customer_id,v_trip.debt_month,v_trip.event_date,v_trip.container,
          CASE WHEN field='carrier' THEN v_after ELSE v_trip.carrier END,
          CASE WHEN field='shipper' THEN v_after ELSE v_trip.shipper END,
          CASE WHEN field='origin' THEN v_after ELSE v_trip.origin END,
          CASE WHEN field='destination' THEN v_after ELSE v_trip.destination END,
          v_trip.status,v_event);
      ELSE
        v_legacy:=v_legacy||jsonb_build_object(field,v_after);
        INSERT INTO sokhach.legacy_trip_rev(legacy_row_id,customer_id,debt_month,event_date,
          container,carrier,shipper,origin,destination,unit_price_vnd,other_fee_vnd,
          deleted,counted_vnd,created_by_event)
        VALUES(target_id,customer_id,(v_legacy->>'debt_month')::date,
          (v_legacy->>'event_date')::date,v_legacy->>'container',v_legacy->>'carrier',
          v_legacy->>'shipper',v_legacy->>'origin',v_legacy->>'destination',
          (v_legacy->>'unit_price_vnd')::bigint,(v_legacy->>'other_fee_vnd')::bigint,
          false,(v_legacy->>'counted_vnd')::bigint,v_event);
      END IF;
    END IF;
    RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,
      jsonb_build_object('resolved',true,'field',field,'decision',decision));
END $$;

RESET ROLE;
COMMIT;
