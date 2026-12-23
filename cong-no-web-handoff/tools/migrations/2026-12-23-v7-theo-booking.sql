-- THEO-BOOKING-01 (23/12/2026, người dùng duyệt trong chat): số booking và ngày của chuyến web theo được Sheet booking.
-- Một cột mới trống được (trip_info_rev.booking), view v_trip_current đọc booking của bản sửa mới nhất, resolve_sheet_conflict nhận
-- "Lấy Sheet" cho ngày và booking. Không đổi dữ liệu có sẵn: chạy xong mọi chuyến đọc ra booking như cũ. Không tăng schema_level: bảng
-- băm view và hàm của release bắt được DB thiếu bản này. Chạy sau 2026-12-18-v7-cuoc-tau-tra-ho.sql; chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

ALTER TABLE sokhach.trip_info_rev ADD COLUMN IF NOT EXISTS booking text CHECK (btrim(booking)<>'');

CREATE OR REPLACE VIEW sokhach.v_trip_current AS
SELECT t.id,t.customer_id,t.debt_month AS origin_month,
       coalesce(r.debt_month,t.debt_month) AS debt_month,
       CASE WHEN r.id IS NULL THEN t.event_date ELSE r.event_date END AS event_date,
       CASE WHEN r.id IS NULL THEN t.container ELSE r.container END AS container, CASE WHEN r.id IS NULL THEN t.carrier ELSE r.carrier END AS carrier,
       CASE WHEN r.id IS NULL THEN t.origin ELSE r.origin END AS origin, CASE WHEN r.id IS NULL THEN t.destination ELSE r.destination END AS destination,
       -- THEO-BOOKING-01: booking của bản sửa booking mới nhất, chưa sửa lần nào thì booking lúc ghi chuyến.
       coalesce((SELECT b.booking FROM sokhach.trip_info_rev b WHERE b.trip_id=t.id AND b.customer_id=t.customer_id
         AND b.booking IS NOT NULL ORDER BY b.id DESC LIMIT 1),t.booking) AS booking, t.note AS note,
       t.source_ref AS source_ref, coalesce(r.status,t.status) AS status,
       coalesce(r.deleted,false) AS deleted,
       CASE WHEN r.id IS NULL THEN t.shipper ELSE r.shipper END AS shipper
FROM sokhach.trip t LEFT JOIN LATERAL (SELECT * FROM sokhach.trip_info_rev x
  WHERE x.trip_id=t.id AND x.customer_id=t.customer_id ORDER BY x.id DESC LIMIT 1) r ON true;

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
    v_date date; v_month date; v_cutover bigint; v_container text; v_moved jsonb:='{}';
BEGIN
    v_retry := sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
    IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
    PERFORM sokhach._baseline(customer_id);
    IF snapshot_sha256 !~ '^[0-9a-f]{64}$' OR source_row <= 0 OR target_id <= 0
       OR target_kind NOT IN ('trip','legacy')
       OR field NOT IN ('carrier','shipper','origin','destination','event_date','booking')
       OR decision NOT IN ('keep_web','use_sheet') OR sheet_value IS NULL
       -- THEO-BOOKING-01 (23/12/2026): ngày và booking của chuyến web lấy theo Sheet được; ngày dòng sổ gốc sửa bằng edit_legacy_trip.
       OR (field='event_date' AND decision<>'keep_web' AND target_kind<>'trip')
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
    v_after:=CASE WHEN decision='use_sheet' THEN btrim(sheet_value) ELSE v_before END;
    -- KHOA-CHU-01 (1/11/2026): lấy theo Sheet cho bốn ô chữ mô tả không cần tháng mở; booking cũng là ô chữ (THEO-BOOKING-01).
    -- THEO-BOOKING-01: lệnh này không bao giờ đổi tiền. Ngày sang tháng khác thì chuyến chưa được có tiền; ngày hay booking mới làm
    -- chuyến đang tính nợ thành nghi trùng thì từ chối, không tự đưa sang CHỜ KIỂM như edit_trip_info. Người quyết hai ca đó.
    IF decision='use_sheet' AND target_kind='trip' AND field IN ('event_date','booking') THEN
      v_date:=v_trip.event_date; v_month:=v_trip.debt_month;
      IF field='event_date' THEN
        v_date:=sokhach._trip_date(v_after); v_month:=date_trunc('month',v_date)::date;
        PERFORM sokhach._month_open(customer_id,v_trip.debt_month,clock_timestamp());
        IF v_month<>v_trip.debt_month THEN
          PERFORM sokhach._month_open(customer_id,v_month,clock_timestamp());
          IF EXISTS (SELECT 1 FROM (SELECT p.unit_price_vnd,p.other_fee_vnd FROM sokhach.trip_price_rev p WHERE p.trip_id=v_trip.id
                ORDER BY p.id DESC LIMIT 1) x WHERE x.unit_price_vnd IS NOT NULL OR x.other_fee_vnd IS NOT NULL)
             OR EXISTS (SELECT 1 FROM sokhach.trip_fee_line l WHERE l.trip_id=v_trip.id AND l.voided_by_event IS NULL)
             OR EXISTS (SELECT 1 FROM sokhach.adjustment a WHERE a.trip_id=v_trip.id AND NOT a.fee_absorbed)
          THEN RAISE EXCEPTION 'SHEET_DATE_HAS_MONEY'; END IF;
          v_moved:=jsonb_build_object('moved_from_month',v_trip.debt_month,'moved_to_month',v_month);
        END IF;
      END IF;
      IF v_trip.status='confirmed' AND coalesce(v_trip.container,'')<>'' THEN
        SELECT cc.cutover_id INTO v_cutover FROM sokhach.cutover_customer cc JOIN sokhach.cutover c ON c.id=cc.cutover_id
          WHERE cc.customer_id=resolve_sheet_conflict.customer_id AND cc.status='active' AND c.status='active';
        v_container:=sokhach._normalize_key(v_trip.container);
        IF sokhach._trip_dup_reason(resolve_sheet_conflict.customer_id,v_cutover,v_container,
              sokhach._booking_key(CASE WHEN field='booking' THEN v_after ELSE v_trip.booking END,v_trip.container,v_date),
              v_date,v_trip.id,NULL) IS NOT NULL
           -- Chuyến người đã kết luận không trùng (review_trip) vẫn có lý do ở ngày, booking cũ: không hỏi lại.
           AND sokhach._trip_dup_reason(resolve_sheet_conflict.customer_id,v_cutover,v_container,
              sokhach._booking_key(v_trip.booking,v_trip.container,v_trip.event_date),v_trip.event_date,v_trip.id,NULL) IS NULL
        THEN RAISE EXCEPTION 'SHEET_DUPLICATE_TRIP'; END IF;
      END IF;
    END IF;
    INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
      VALUES(customer_id,'sheet_conflict_resolved',sokhach._actor(),
        jsonb_build_object('target',jsonb_build_object('kind',target_kind,'id',target_id),
          'field',field,'value',v_before),
        jsonb_build_object('snapshot_sha256',snapshot_sha256,'source_row',source_row,
          'target',jsonb_build_object('kind',target_kind,'id',target_id),
          'field',field,'sheet_value',sheet_value,'target_value',v_after,'decision',decision)||v_moved,
        idempotency_key) RETURNING id INTO v_event;
    IF decision='use_sheet' THEN
      IF target_kind='trip' THEN
        INSERT INTO sokhach.trip_info_rev(trip_id,customer_id,debt_month,event_date,container,
          carrier,shipper,origin,destination,status,created_by_event,booking)
        VALUES(v_trip.id,customer_id,coalesce(v_month,v_trip.debt_month),coalesce(v_date,v_trip.event_date),v_trip.container,
          CASE WHEN field='carrier' THEN v_after ELSE v_trip.carrier END,
          CASE WHEN field='shipper' THEN v_after ELSE v_trip.shipper END,
          CASE WHEN field='origin' THEN v_after ELSE v_trip.origin END,
          CASE WHEN field='destination' THEN v_after ELSE v_trip.destination END,
          v_trip.status,v_event,CASE WHEN field='booking' THEN v_after END);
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
