-- SK-001 chặng 5 (người dùng duyệt 1/1/2027): máy chủ so "số đã thấy" (saw) trước khi ghi (specs/so-khach-loi-nhap.md mục 2, 4).
--   * Tám lệnh nhận thêm saw jsonb ở cuối, mặc định NULL: edit_trip_price, edit_trip_info, edit_legacy_trip, set_trip_fee_type,
--     replace_trip_fee, void_trip_fee, add_trip_fees, set_trip_domestic. Không gửi saw thì thân lệnh, băm khóa, kết quả và mã lỗi
--     như trước, nên API cũ chạy tiếp. replace_trip_fee mà đổi loại của khoản thì không nhận saw.
--   * Hai hàm trong (_change_trip_fees, _change_legacy 8 tham số) nhận thêm p_saw; _begin_command cho lệnh mang saw đi tiếp khi
--     bản sổ gửi lên cũ hơn; _saw_month (tháng của dòng) và _saw_check (số trong ô) là hàm mới.
-- Không đổi bảng, view, ràng buộc hay dữ liệu đang có. Không tăng schema_level: bảng băm hàm của release bắt được DB thiếu bản này.
-- Chạy sau 2026-12-26-v7-theo-booking-co-tien.sql, TRƯỚC khi lên API mới (API mới gọi chữ ký mới). Chạy lại được. Chạy lại bất kỳ
-- migration cũ nào của các hàm trên thì chạy lại file này sau đó: chữ ký cũ sống lại làm lời gọi không gửi saw bị mơ hồ.
BEGIN;
SET LOCAL ROLE sokhach_owner;

-- Tham số mới có mặc định nên phải bỏ chữ ký cũ: để cả hai thì lời gọi cũ khớp cả hai.
DROP FUNCTION IF EXISTS sokhach.edit_trip_price(bigint,bigint,text,bigint,bigint,bigint);
DROP FUNCTION IF EXISTS sokhach.edit_trip_info(bigint,bigint,text,bigint,text,text);
DROP FUNCTION IF EXISTS sokhach.edit_legacy_trip(bigint,bigint,text,bigint,text,text);
DROP FUNCTION IF EXISTS sokhach.set_trip_fee_type(bigint,bigint,text,jsonb,bigint,bigint);
DROP FUNCTION IF EXISTS sokhach.replace_trip_fee(bigint,bigint,text,bigint,bigint,bigint,text);
DROP FUNCTION IF EXISTS sokhach.void_trip_fee(bigint,bigint,text,bigint);
DROP FUNCTION IF EXISTS sokhach.add_trip_fees(bigint,bigint,text,jsonb,bigint,bigint,text);
DROP FUNCTION IF EXISTS sokhach.set_trip_domestic(bigint,bigint,text,bigint,bigint);
DROP FUNCTION IF EXISTS sokhach._change_trip_fees(bigint,bigint,text,text,jsonb,bigint,bigint,text,bigint);
DROP FUNCTION IF EXISTS sokhach._change_legacy(bigint,bigint,text,bigint,text,text,boolean,bigint);

CREATE OR REPLACE FUNCTION sokhach._begin_command(p_customer bigint, p_version bigint, p_key text, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sokhach, pg_temp AS $$
DECLARE v_version bigint; v_saved sokhach.idempotency%ROWTYPE;
        v_hash text := encode(sha256(convert_to(p_payload::text, 'UTF8')), 'hex');
BEGIN
    PERFORM sokhach._actor();
    IF p_key IS NULL OR btrim(p_key) = '' OR left(p_key, 9) = chr(31) || 'cutover:'
       OR p_payload IS NULL THEN
        RAISE EXCEPTION 'INVALID_COMMAND';
    END IF;
    -- Audit SQL 23/11/2026 (F9): NO KEY UPDATE đủ chặn lệnh tiền khác trên sổ, không chặn dòng con (zalo_link, contact_mark…).
    SELECT version INTO v_version FROM sokhach.customer WHERE id = p_customer FOR NO KEY UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND'; END IF;
    SELECT * INTO v_saved FROM sokhach.idempotency WHERE customer_id = p_customer AND key = p_key;
    IF FOUND THEN
        IF v_saved.request_hash <> v_hash THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
        RETURN v_saved.result;
    END IF;
    -- SK-001: lệnh mang saw so từng ô (hàm gọi so sau khóa này), nên bản sổ cũ hơn vẫn đi tiếp; chỉ bản lớn hơn hiện hành là sai.
    IF p_payload ? 'saw' AND p_version <= v_version THEN RETURN NULL; END IF;
    IF p_version IS DISTINCT FROM v_version THEN RAISE EXCEPTION 'STALE_LEDGER'; END IF;
    RETURN NULL;
END $$;

-- SK-001 (mục 4 điểm 8): tháng nợ của dòng lúc gõ. Gọi ngay sau khi tìm thấy dòng, trước khóa tháng, nên chuyến vừa bị chuyển
-- tháng trả ROW_MOVED chứ không phải MONTH_LOCKED của tháng mới. p_month NULL là không thấy dòng: hàm gọi tự báo mã của nó.
CREATE OR REPLACE FUNCTION sokhach._saw_month(p_saw jsonb, p_month date)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, sokhach, pg_temp AS $$
BEGIN
    IF jsonb_typeof(p_saw) IS DISTINCT FROM 'object' OR jsonb_typeof(p_saw->'month') IS DISTINCT FROM 'string'
       OR p_saw->>'month' !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
    THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
    IF p_month IS NOT NULL AND p_saw->>'month' <> to_char(p_month,'YYYY-MM') THEN RAISE EXCEPTION 'ROW_MOVED'; END IF;
END $$;

-- SK-001 (specs/so-khach-loi-nhap.md mục 2, 4): "số đã thấy". Kiểm hình dạng rồi so với ô hiện hành; tháng đã kiểm ở _saw_month.
-- Hàm gọi phải đang giữ khóa dòng sổ. p_current NULL là ô trống. p_legacy_row là dòng sổ gốc của ô đơn giá hay phụ phí: so thêm
-- saw.counted với Thành tiền đang hiện trên màn (counted_vnd cộng VAT của dòng). Chuyến, ngày và nội địa truyền NULL nên gửi
-- counted bị từ chối. So bằng chữ nên không tràn số.
CREATE OR REPLACE FUNCTION sokhach._saw_check(p_saw jsonb, p_cell text, p_current text, p_customer bigint, p_legacy_row bigint)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, sokhach, pg_temp AS $$
DECLARE v_state text; v_key text; v_shown text;
BEGIN
    IF jsonb_typeof(p_saw) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
    v_state := p_saw->>'state';
    v_key := CASE WHEN p_cell='date' THEN 'text' ELSE 'vnd' END;
    IF jsonb_typeof(p_saw->'state') IS DISTINCT FROM 'string'
       OR v_state NOT IN ('value', CASE WHEN p_cell='fee' THEN 'missing' ELSE 'null' END)
    THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
    IF (SELECT count(*) FROM jsonb_object_keys(p_saw))
       <> 2 + (v_state='value')::integer + (p_legacy_row IS NOT NULL)::integer
    THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
    IF v_state='value' AND (jsonb_typeof(p_saw->v_key) IS DISTINCT FROM 'string'
       OR p_saw->>v_key !~ (CASE p_cell WHEN 'price' THEN '^(0|[1-9][0-9]*)$' WHEN 'fee' THEN '^(0|-?[1-9][0-9]*)$'
                                        ELSE '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' END))
    THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
    IF p_legacy_row IS NOT NULL THEN
        IF jsonb_typeof(p_saw->'counted') IS DISTINCT FROM 'string' OR p_saw->>'counted' !~ '^(0|-?[1-9][0-9]*)$'
        THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
        v_shown := ((sokhach._legacy_current(p_legacy_row)->>'counted_vnd')::numeric
            + coalesce((SELECT c.vat_vnd FROM sokhach.v_charge_computed c
                        WHERE c.customer_id=p_customer AND c.legacy_row_id=p_legacy_row),0)::bigint)::text;
    END IF;
    IF (CASE WHEN v_state='value' THEN p_saw->>v_key END) IS DISTINCT FROM p_current
       OR p_saw->>'counted' IS DISTINCT FROM v_shown
    THEN RAISE EXCEPTION 'CELL_CHANGED'; END IF;
END $$;

CREATE OR REPLACE FUNCTION sokhach.edit_trip_info(customer_id bigint,expected_version bigint,idempotency_key text,
    trip_id bigint,field text,value text,saw jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb := jsonb_build_object('command','edit_trip_info','trip_id',trip_id,'field',field,'value',value)
        || CASE WHEN saw IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('saw',saw) END;
    v_retry jsonb; t sokhach.v_trip_current%ROWTYPE; v_before jsonb; v_after jsonb;
    v_value text; v_date date; v_event bigint; v_changes jsonb; v_cutover bigint; v_reason text;
    v_booking text; v_container text;
BEGIN
    v_retry := sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
    IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
    PERFORM sokhach._baseline(customer_id);
    IF field IS NULL OR field NOT IN ('container','carrier','shipper','origin','destination','event_date') THEN RAISE EXCEPTION 'INVALID_FIELD'; END IF;
    IF saw IS NOT NULL AND field<>'event_date' THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
    SELECT * INTO t FROM sokhach.v_trip_current v WHERE v.id=trip_id AND v.customer_id=edit_trip_info.customer_id AND NOT v.deleted;
    IF NOT FOUND THEN RAISE EXCEPTION 'TRIP_NOT_FOUND'; END IF;
    IF saw IS NOT NULL THEN PERFORM sokhach._saw_month(saw,t.debt_month); END IF;
    -- KHOA-CHU-01 (1/11/2026): bốn ô chữ mô tả sửa được cả ở tháng khóa; container và ngày vẫn theo khóa tháng.
    IF field NOT IN ('carrier','shipper','origin','destination') THEN
      PERFORM sokhach._month_open(customer_id,t.debt_month,clock_timestamp());
    END IF;
    v_value := nullif(btrim(value),'');
    IF field='container' THEN v_value := nullif(sokhach._normalize_key(value),''); END IF;
    IF field='event_date' THEN v_date := sokhach._trip_date(value); v_value := v_date::text;
    ELSIF v_value IS NULL AND field<>'shipper' AND (coalesce(t.container,'')<>'' OR field='container' AND t.container IS NOT NULL)
    THEN RAISE EXCEPTION 'INVALID_TRIP_INPUT'; END IF;
    -- SK-001: ô ngày không còn như người gửi đã thấy thì dừng trước khi ghi.
    IF saw IS NOT NULL THEN PERFORM sokhach._saw_check(saw,'date',to_jsonb(t)->>'event_date',customer_id,NULL); END IF;
    -- KIEM-TAB-01 (K4): chuỗi rỗng và NULL là cùng một giá trị "chưa có" ở ô chữ, nên không phải thay đổi.
    IF nullif(btrim(to_jsonb(t)->>field),'') IS NOT DISTINCT FROM v_value THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
    v_before := jsonb_build_object('id',t.id,'field',field,'value',to_jsonb(t)->field,'debt_month',t.debt_month,'status',t.status);
    CASE field WHEN 'container' THEN t.container:=v_value; WHEN 'carrier' THEN t.carrier:=v_value; WHEN 'shipper' THEN t.shipper:=v_value;
      WHEN 'origin' THEN t.origin:=v_value; WHEN 'destination' THEN t.destination:=v_value;
      WHEN 'event_date' THEN t.event_date:=v_date; t.debt_month:=date_trunc('month',v_date)::date; END CASE;
    IF t.debt_month<>(v_before->>'debt_month')::date THEN
      PERFORM sokhach._month_open(customer_id,t.debt_month,clock_timestamp()); END IF;
    -- Converting a fee-only row to a container trip must satisfy normal trip inputs.
    IF coalesce(t.container,'')<>'' AND (t.event_date IS NULL OR nullif(btrim(t.carrier),'') IS NULL
       OR nullif(btrim(t.origin),'') IS NULL OR nullif(btrim(t.destination),'') IS NULL)
    THEN RAISE EXCEPTION 'INVALID_TRIP_INPUT'; END IF;
    IF t.status='confirmed' AND field IN ('container','event_date') AND coalesce(t.container,'')<>'' THEN
      SELECT cc.cutover_id INTO v_cutover FROM sokhach.cutover_customer cc JOIN sokhach.cutover c ON c.id=cc.cutover_id
        WHERE cc.customer_id=edit_trip_info.customer_id AND cc.status='active' AND c.status='active';
      IF NOT EXISTS(SELECT FROM sokhach.baseline_trip_ref WHERE cutover_id=v_cutover) THEN RAISE EXCEPTION 'BASELINE_REF_MISSING'; END IF;
      v_container:=sokhach._normalize_key(t.container); v_booking:=sokhach._booking_key(t.booking,t.container,t.event_date);
      -- Audit 19/11/2026 (A12), 23/11/2026 (F8): cùng một hàm tính lý do như paste_trips, trừ chính chuyến đang sửa.
      v_reason:=sokhach._trip_dup_reason(edit_trip_info.customer_id,v_cutover,v_container,v_booking,t.event_date,t.id,NULL);
      IF v_reason IS NOT NULL THEN t.status:='pending_review'; END IF;
    END IF;
    v_after:=jsonb_build_object('trip',jsonb_build_object('id',t.id,'field',field,'value',v_value,'debt_month',t.debt_month,'status',t.status));
    IF t.debt_month<>(v_before->>'debt_month')::date THEN
      v_after:=v_after||jsonb_build_object('moved_from_month',v_before->'debt_month','moved_to_month',t.debt_month); END IF;
    IF v_reason IS NOT NULL THEN v_after:=v_after||jsonb_build_object('review_reason',v_reason); END IF;
    INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
      VALUES(customer_id,'trip_edit',sokhach._actor(),jsonb_build_object('trip',v_before),v_after,idempotency_key) RETURNING id INTO v_event;
    INSERT INTO sokhach.trip_info_rev(trip_id,customer_id,debt_month,event_date,container,carrier,shipper,origin,destination,status,created_by_event)
      VALUES(t.id,customer_id,t.debt_month,t.event_date,t.container,t.carrier,t.shipper,t.origin,t.destination,t.status,v_event);
    v_changes:=sokhach.reallocate(customer_id,idempotency_key);
    RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,jsonb_build_object('trip_id',t.id,'pending_review',t.status='pending_review','reason',v_reason,'reallocated',v_changes));
END $$;

CREATE OR REPLACE FUNCTION sokhach._change_legacy(customer_id bigint,expected_version bigint,idempotency_key text,
    legacy_row_id bigint,field text,value text,p_delete boolean,p_fee_event bigint,p_saw jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb:=jsonb_build_object('command',CASE WHEN p_delete THEN 'delete_legacy_trip' ELSE 'edit_legacy_trip' END,
      'legacy_row_id',legacy_row_id,'field',field,'value',value)
      || CASE WHEN p_saw IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('saw',p_saw) END;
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
      -- CUOC-TAU-TRA-HO-01 (18/12/2026): cước nội địa của dòng sổ gốc, như set_trip_domestic của chuyến web: chỉ để màn tách giá trọn
      -- gói, không đổi số đang tính, không phân bổ lại; lưu ở trip_domestic_rev, không thêm bản sửa dòng.
      IF field='domestic_vnd' THEN
        v_old:=v_old||jsonb_build_object('domestic_vnd',(SELECT d.domestic_vnd::text FROM sokhach.trip_domestic_rev d
          WHERE d.legacy_row_id=l.id ORDER BY d.id DESC LIMIT 1)); v_new:=v_old;
      END IF;
    END IF;
    IF (v_old->>'deleted')::boolean THEN RAISE EXCEPTION 'LEGACY_NOT_FOUND'; END IF;
    v_old_month:=(v_old->>'month')::date; v_month:=v_old_month; v_old_count:=(v_old->>'counted_vnd')::bigint;
    IF p_saw IS NOT NULL THEN PERFORM sokhach._saw_month(p_saw,v_old_month); END IF;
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
      IF field IS NULL OR field NOT IN ('container','carrier','shipper','origin','destination','event_date','unit_price_vnd','other_fee_vnd','domestic_vnd') THEN RAISE EXCEPTION 'INVALID_FIELD'; END IF;
      v_value:=nullif(btrim(value),'');
      IF field IN ('unit_price_vnd','other_fee_vnd','domestic_vnd') THEN
        IF v_value IS NOT NULL AND v_value !~ (CASE WHEN field='other_fee_vnd' THEN '^-?[0-9]+$' ELSE '^[0-9]+$' END) THEN RAISE EXCEPTION 'INVALID_VND'; END IF;
        v_value:=((v_value)::bigint)::text;
        IF p_fee_event IS NULL AND field='other_fee_vnd' AND v_value='0' THEN v_value:=NULL; END IF;
        IF field='domestic_vnd' AND v_value='0' THEN RAISE EXCEPTION 'INVALID_VND'; END IF;
      ELSIF field='event_date' THEN v_value:=sokhach._trip_date(value)::text;
        -- Khoản thu ở nguyên khối tháng sổ gốc đã ghi: ngày thu khác tháng nợ là chuyện thường.
        IF l.kind='trip' THEN v_month:=date_trunc('month',v_value::date)::date; END IF;
      ELSIF field='container' THEN v_value:=nullif(sokhach._normalize_key(value),''); END IF;
      IF p_fee_event IS NULL AND field='other_fee_vnd' AND EXISTS (SELECT 1 FROM sokhach.trip_fee_line fl JOIN sokhach.fee_type ft ON ft.id=fl.fee_type_id
          WHERE fl.legacy_row_id=l.id AND fl.voided_by_event IS NULL
            AND coalesce(ft.system_key,'') NOT IN ('other','discount','initial'))
      THEN RAISE EXCEPTION 'FEE_LINES_TYPED'; END IF;
      IF p_saw IS NOT NULL THEN
        IF field NOT IN ('unit_price_vnd','event_date','domestic_vnd') THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
        -- Chỉ đơn giá làm Thành tiền đổi nên chỉ nó so counted; nội địa cùng hình ô với đơn giá (null hoặc số).
        PERFORM sokhach._saw_check(p_saw,CASE field WHEN 'event_date' THEN 'date' ELSE 'price' END,v_old->>field,customer_id,
          CASE WHEN field='unit_price_vnd' THEN l.id END);
      END IF;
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
    IF field='domestic_vnd' AND NOT p_delete THEN
      INSERT INTO sokhach.trip_domestic_rev(customer_id,domestic_vnd,created_by_event,legacy_row_id) VALUES(customer_id,v_value::bigint,v_event,l.id);
      RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,jsonb_build_object('legacy_row_id',l.id,'deleted',false,
        'review_trips',v_review,'reallocated','[]'::jsonb));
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

CREATE OR REPLACE FUNCTION sokhach.edit_legacy_trip(customer_id bigint,expected_version bigint,idempotency_key text,legacy_row_id bigint,field text,value text,
    saw jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
    SELECT sokhach._change_legacy(customer_id,expected_version,idempotency_key,legacy_row_id,field,value,false,NULL,saw)
$$;

CREATE OR REPLACE FUNCTION sokhach.edit_trip_price(customer_id bigint, expected_version bigint,
    idempotency_key text, trip_id bigint, unit_price_vnd bigint, other_fee_vnd bigint, saw jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sokhach, pg_temp AS $$
DECLARE v_payload jsonb := jsonb_build_object('command','edit_trip_price','trip_id',trip_id,
        'unit_price_vnd',unit_price_vnd,'other_fee_vnd',other_fee_vnd)
        || CASE WHEN saw IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('saw',saw) END;
        v_retry jsonb; v_trip sokhach.v_trip_current%ROWTYPE; v_old sokhach.trip_price_rev%ROWTYPE;
        v_now timestamptz; v_event bigint; v_rev bigint; v_changes jsonb;
BEGIN
    -- SK-001: có saw thì phụ phí do máy chủ giữ; số phụ phí của màn không được đi theo lệnh giá.
    IF saw IS NOT NULL AND other_fee_vnd IS NOT NULL THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
    v_retry := sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
    IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
    PERFORM sokhach._baseline(customer_id);
    v_now := clock_timestamp();
    SELECT * INTO v_trip FROM sokhach.v_trip_current v WHERE v.id=trip_id AND v.customer_id=edit_trip_price.customer_id AND NOT v.deleted;
    IF NOT FOUND THEN RAISE EXCEPTION 'TRIP_NOT_FOUND'; END IF;
    IF saw IS NOT NULL THEN PERFORM sokhach._saw_month(saw,v_trip.debt_month); END IF;
    IF v_trip.status<>'confirmed' THEN RAISE EXCEPTION 'TRIP_PENDING_REVIEW'; END IF;
    PERFORM sokhach._month_open(customer_id,v_trip.debt_month,v_now);
    SELECT * INTO v_old FROM sokhach.trip_price_rev WHERE trip_price_rev.trip_id=edit_trip_price.trip_id
        ORDER BY id DESC LIMIT 1;
    IF saw IS NOT NULL THEN
        PERFORM sokhach._saw_check(saw,'price',v_old.unit_price_vnd::text,customer_id,NULL);
        other_fee_vnd := v_old.other_fee_vnd;
    END IF;
    IF unit_price_vnd < 0 OR
       coalesce(unit_price_vnd,0)::numeric+coalesce(other_fee_vnd,0)::numeric NOT BETWEEN -9223372036854775808 AND 9223372036854775807
    THEN RAISE EXCEPTION 'INVALID_VND'; END IF;
    IF (v_old.unit_price_vnd,v_old.other_fee_vnd) IS NOT DISTINCT FROM
       (unit_price_vnd,other_fee_vnd) THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
    v_rev := nextval(pg_get_serial_sequence('sokhach.trip_price_rev','id'));
    INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
    VALUES (customer_id,'price_edit',sokhach._actor(),
        jsonb_build_object('price',jsonb_build_object('trip_id',trip_id,'revision_id',v_old.id,
            'unit_price_vnd',v_old.unit_price_vnd,'other_fee_vnd',v_old.other_fee_vnd)),
        jsonb_build_object('price',jsonb_build_object('trip_id',trip_id,
            'unit_price_vnd',unit_price_vnd,'other_fee_vnd',other_fee_vnd)),idempotency_key)
    RETURNING id INTO v_event;
    INSERT INTO sokhach.trip_price_rev(id,trip_id,customer_id,unit_price_vnd,created_by_event)
    OVERRIDING SYSTEM VALUE VALUES (v_rev,trip_id,customer_id,unit_price_vnd,v_event);
    -- SK-001: có saw thì các khoản phụ phí không bị đụng, chỉ đồng bộ tổng. _compat_trip_fee sẽ hủy hoặc từ chối khi các khoản
    -- cộng lại bằng 0.
    IF saw IS NULL THEN PERFORM sokhach._compat_trip_fee(customer_id,trip_id,other_fee_vnd,v_event);
    ELSE PERFORM sokhach._sync_trip_fee(trip_id,v_event); END IF;
    SELECT p.id INTO v_rev FROM sokhach.trip_price_rev p WHERE p.trip_id=edit_trip_price.trip_id ORDER BY p.id DESC LIMIT 1;
    v_changes := sokhach.reallocate(customer_id,idempotency_key);
    RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,
        jsonb_build_object('trip_id',trip_id,'revision_id',v_rev,'reallocated',v_changes));
END $$;

CREATE OR REPLACE FUNCTION sokhach._change_trip_fees(p_customer bigint,p_version bigint,p_key text,
 p_command text,p_targets jsonb,p_type bigint,p_amount bigint,p_note text,p_line bigint,p_saw jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb:=jsonb_build_object('command',p_command,'targets',p_targets,'fee_type_id',p_type,
 'amount_vnd',p_amount::text,'note',p_note,'fee_line_id',p_line)
 || CASE WHEN p_saw IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('saw',p_saw) END;
 v_retry jsonb; v_before jsonb:='[]'; v_after jsonb:='[]'; v_target jsonb; v_state jsonb;
 v_old sokhach.trip_fee_line%ROWTYPE; v_type sokhach.fee_type%ROWTYPE;
 v_event bigint; v_total bigint; v_changes jsonb; v_month date;
BEGIN
 BEGIN v_retry:=sokhach._begin_command(p_customer,p_version,p_key,v_payload);
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='STALE_LEDGER' THEN RAISE EXCEPTION 'VERSION_CONFLICT'; ELSE RAISE; END IF;
 END;
 IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
 PERFORM sokhach._baseline(p_customer);
 IF p_command NOT IN ('add_trip_fees','set_trip_fee_type','replace_trip_fee','void_trip_fee')
   OR p_command IS NULL THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 IF p_command IN ('replace_trip_fee','void_trip_fee') THEN
   SELECT * INTO v_old FROM sokhach.trip_fee_line WHERE id=p_line AND customer_id=p_customer
     AND voided_by_event IS NULL FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'FEE_LINE_NOT_FOUND'; END IF;
   -- SK-001: saw là số của khoản cũ, không nói gì về loại mới. Đổi loại thì không nhận saw, để lệnh vẫn so cả sổ.
   IF p_saw IS NOT NULL AND v_old.fee_type_id IS DISTINCT FROM p_type AND p_command='replace_trip_fee' THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
   p_targets:=jsonb_build_array(CASE WHEN v_old.trip_id IS NOT NULL
     THEN jsonb_build_object('trip_id',v_old.trip_id) ELSE jsonb_build_object('legacy_row_id',v_old.legacy_row_id) END);
 END IF;
 IF jsonb_typeof(p_targets) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_TRIPS'; END IF;
 IF jsonb_array_length(p_targets)<1 OR
   (p_command<>'add_trip_fees' AND jsonb_array_length(p_targets)<>1) OR
   (SELECT count(*)<>count(DISTINCT x) FROM jsonb_array_elements(p_targets) x)
 THEN RAISE EXCEPTION 'INVALID_TRIPS'; END IF;
 -- SK-001: saw là số của một ô, nên lệnh nhiều dòng không nhận và giữ so cả sổ.
 IF p_saw IS NOT NULL AND jsonb_array_length(p_targets)<>1 THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 IF p_command<>'void_trip_fee' THEN
   SELECT * INTO v_type FROM sokhach.fee_type WHERE id=p_type FOR SHARE;
   IF NOT FOUND OR NOT v_type.active THEN RAISE EXCEPTION 'FEE_TYPE_INACTIVE'; END IF;
   IF v_type.system_key='initial' AND NOT (p_command='replace_trip_fee' AND v_old.fee_type_id IS NOT DISTINCT FROM p_type)
   THEN RAISE EXCEPTION 'FEE_TYPE_SYSTEM'; END IF;
   IF p_amount=0 OR (p_amount IS NULL AND p_command<>'set_trip_fee_type') THEN RAISE EXCEPTION 'FEE_AMOUNT_INVALID'; END IF;
   IF (v_type.sign='positive' AND p_amount<0) OR (v_type.sign='negative' AND p_amount>0)
   THEN RAISE EXCEPTION 'FEE_SIGN_INVALID'; END IF;
 END IF;
 IF length(p_note)>2000 THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 FOR v_target IN SELECT x FROM jsonb_array_elements(p_targets) x LOOP
   -- SK-001: _fee_target xét khóa tháng, nên phải biết tháng của dòng trước nó. Không thấy dòng thì để _fee_target báo mã của nó.
   IF p_saw IS NOT NULL THEN
     v_month:=NULL;
     IF v_target->>'trip_id' ~ '^[0-9]{1,18}$' THEN
       SELECT t.debt_month INTO v_month FROM sokhach.v_trip_current t
         WHERE t.id=(v_target->>'trip_id')::bigint AND t.customer_id=p_customer AND NOT t.deleted;
     ELSIF v_target->>'legacy_row_id' ~ '^[0-9]{1,18}$' THEN
       SELECT (d.data->>'month')::date INTO v_month FROM sokhach.legacy_row lr
         CROSS JOIN LATERAL (SELECT sokhach._legacy_current(lr.id) AS data) d
         WHERE lr.id=(v_target->>'legacy_row_id')::bigint AND lr.customer_id=p_customer AND lr.kind='trip'
           AND NOT (d.data->>'deleted')::boolean;
     END IF;
     PERFORM sokhach._saw_month(p_saw,v_month);
   END IF;
   v_state:=sokhach._fee_target(p_customer,v_target);
   -- SK-001: đặt số và thêm khoản so tổng các khoản của loại; sửa, xóa theo mã so đúng khoản đó.
   IF p_saw IS NOT NULL THEN
     PERFORM sokhach._saw_check(p_saw,'fee',
       CASE WHEN p_command IN ('set_trip_fee_type','add_trip_fees')
         THEN (SELECT sum((x->>'amount_vnd')::bigint)::text FROM jsonb_array_elements(v_state->'fee_lines') x
               WHERE (x->>'fee_type_id')::bigint=p_type)
         ELSE v_old.amount_vnd::text END,
       p_customer,(v_target->>'legacy_row_id')::bigint);
   END IF;
   v_before:=v_before||jsonb_build_array(v_state);
   -- GIU-GHI-CHU-PHI-01: đặt số mới cho ô cột thì ghi chú của khoản đang có đi theo; nhiều khoản cùng loại gộp làm một thì nối các ghi
   -- chú khác nhau theo thứ tự khoản. v_payload đã dựng từ trước nên gửi lại cùng khóa vẫn khớp.
   IF p_command='set_trip_fee_type' AND p_amount IS NOT NULL THEN
     SELECT string_agg(n.note,'; ' ORDER BY n.line_id) INTO p_note FROM (
       SELECT x->>'note' AS note,min((x->>'id')::bigint) AS line_id FROM jsonb_array_elements(v_state->'fee_lines') x
       WHERE (x->>'fee_type_id')::bigint=p_type AND btrim(x->>'note')<>'' GROUP BY x->>'note') n;
     IF length(p_note)>2000 THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
   END IF;
   SELECT coalesce(jsonb_agg(x),'[]') INTO v_retry FROM jsonb_array_elements(v_state->'fee_lines') x
     WHERE NOT (p_command='set_trip_fee_type' AND (x->>'fee_type_id')::bigint=p_type)
       AND NOT (p_command IN ('replace_trip_fee','void_trip_fee') AND (x->>'id')::bigint=p_line);
   IF p_command<>'void_trip_fee' AND p_amount IS NOT NULL THEN
     v_retry:=v_retry||jsonb_build_array(jsonb_build_object('fee_type_id',p_type,'amount_vnd',p_amount::text,'note',p_note));
   END IF;
   v_state:=v_state||jsonb_build_object('fee_lines',v_retry);
   IF v_target ? 'legacy_row_id' THEN
     SELECT sum((x->>'amount_vnd')::bigint)::bigint INTO v_total FROM jsonb_array_elements(v_retry) x;
     v_state:=v_state||jsonb_build_object('counted_vnd',CASE WHEN sokhach._legacy_current((v_target->>'legacy_row_id')::bigint)->>'unit_price_vnd' IS NULL THEN '0'
       ELSE (((sokhach._legacy_current((v_target->>'legacy_row_id')::bigint)->>'unit_price_vnd')::bigint)+coalesce(v_total,0))::text END);
   END IF;
   v_after:=v_after||jsonb_build_array(v_state);
 END LOOP;
 INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
 VALUES(p_customer,p_command,sokhach._actor(),jsonb_build_object('targets',v_before,'batch_count',jsonb_array_length(p_targets)),
   jsonb_build_object('targets',v_after,'batch_count',jsonb_array_length(p_targets)),p_key) RETURNING id INTO v_event;
 v_after:='[]';
 FOR v_target IN SELECT x FROM jsonb_array_elements(p_targets) x LOOP
   IF p_command IN ('replace_trip_fee','void_trip_fee') THEN
     UPDATE sokhach.trip_fee_line SET voided_by_event=v_event WHERE id=p_line;
   ELSIF p_command='set_trip_fee_type' THEN
     UPDATE sokhach.trip_fee_line SET voided_by_event=v_event WHERE customer_id=p_customer AND fee_type_id=p_type
       AND (trip_id=(v_target->>'trip_id')::bigint OR legacy_row_id=(v_target->>'legacy_row_id')::bigint)
       AND voided_by_event IS NULL;
   END IF;
   IF p_command<>'void_trip_fee' AND p_amount IS NOT NULL THEN
     INSERT INTO sokhach.trip_fee_line(customer_id,trip_id,legacy_row_id,fee_type_id,amount_vnd,note,created_by_event)
     VALUES(p_customer,(v_target->>'trip_id')::bigint,(v_target->>'legacy_row_id')::bigint,p_type,p_amount,p_note,v_event);
   END IF;
   IF v_target ? 'trip_id' THEN
     PERFORM sokhach._sync_trip_fee((v_target->>'trip_id')::bigint,v_event);
   ELSE
     SELECT sum(amount_vnd)::bigint INTO v_total FROM sokhach.trip_fee_line
       WHERE legacy_row_id=(v_target->>'legacy_row_id')::bigint AND voided_by_event IS NULL;
     PERFORM sokhach._change_legacy(p_customer,p_version,p_key,(v_target->>'legacy_row_id')::bigint,
       'other_fee_vnd',v_total::text,false,v_event);
   END IF;
   v_state:=sokhach._fee_target(p_customer,v_target);
   v_after:=v_after||jsonb_build_array(v_state);
 END LOOP;
 v_changes:=sokhach.reallocate(p_customer,p_key);
 RETURN sokhach._finish_command(p_customer,p_key,v_payload,jsonb_build_object('event_id',v_event,'targets',v_after,'reallocated',v_changes));
EXCEPTION WHEN numeric_value_out_of_range THEN RAISE EXCEPTION 'FEE_AMOUNT_INVALID';
END $$;

CREATE OR REPLACE FUNCTION sokhach.add_trip_fees(customer_id bigint,expected_version bigint,idempotency_key text,
 targets jsonb,fee_type_id bigint,amount_vnd bigint,note text,saw jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
 SELECT sokhach._change_trip_fees(customer_id,expected_version,idempotency_key,'add_trip_fees',targets,fee_type_id,amount_vnd,note,NULL,saw)
$$;

CREATE OR REPLACE FUNCTION sokhach.set_trip_fee_type(customer_id bigint,expected_version bigint,idempotency_key text,
 target jsonb,fee_type_id bigint,amount_vnd bigint,saw jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
 SELECT sokhach._change_trip_fees(customer_id,expected_version,idempotency_key,'set_trip_fee_type',jsonb_build_array(target),fee_type_id,amount_vnd,NULL,NULL,saw)
$$;

CREATE OR REPLACE FUNCTION sokhach.replace_trip_fee(customer_id bigint,expected_version bigint,idempotency_key text,
 fee_line_id bigint,fee_type_id bigint,amount_vnd bigint,note text,saw jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
 SELECT sokhach._change_trip_fees(customer_id,expected_version,idempotency_key,'replace_trip_fee',NULL,fee_type_id,amount_vnd,note,fee_line_id,saw)
$$;

CREATE OR REPLACE FUNCTION sokhach.void_trip_fee(customer_id bigint,expected_version bigint,idempotency_key text,
 fee_line_id bigint,saw jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
 SELECT sokhach._change_trip_fees(customer_id,expected_version,idempotency_key,'void_trip_fee',NULL,NULL,NULL,NULL,fee_line_id,saw)
$$;

CREATE OR REPLACE FUNCTION sokhach.set_trip_domestic(customer_id bigint,expected_version bigint,idempotency_key text,
 trip_id bigint,domestic_vnd bigint,saw jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb:=jsonb_build_object('command','set_trip_domestic','trip_id',trip_id,'domestic_vnd',domestic_vnd::text)
   || CASE WHEN saw IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('saw',saw) END;
 v_retry jsonb; t sokhach.v_trip_current%ROWTYPE; v_old bigint; v_event bigint;
BEGIN
 v_retry:=sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
 IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
 PERFORM sokhach._baseline(customer_id);
 SELECT * INTO t FROM sokhach.v_trip_current v WHERE v.id=trip_id AND v.customer_id=set_trip_domestic.customer_id AND NOT v.deleted;
 IF NOT FOUND THEN RAISE EXCEPTION 'TRIP_NOT_FOUND'; END IF;
 IF saw IS NOT NULL THEN PERFORM sokhach._saw_month(saw,t.debt_month); END IF;
 IF t.status<>'confirmed' THEN RAISE EXCEPTION 'TRIP_PENDING_REVIEW'; END IF;
 PERFORM sokhach._month_open(customer_id,t.debt_month,clock_timestamp());
 IF domestic_vnd<=0 THEN RAISE EXCEPTION 'INVALID_VND'; END IF;
 SELECT d.domestic_vnd INTO v_old FROM sokhach.trip_domestic_rev d WHERE d.trip_id=t.id ORDER BY d.id DESC LIMIT 1;
 IF saw IS NOT NULL THEN PERFORM sokhach._saw_check(saw,'price',v_old::text,customer_id,NULL); END IF;
 IF v_old IS NOT DISTINCT FROM domestic_vnd THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
 INSERT INTO sokhach.event(customer_id,kind,actor,"before","after",idempotency_key)
 VALUES(customer_id,'trip_edit',sokhach._actor(),
   jsonb_build_object('trip',jsonb_build_object('id',t.id,'field','domestic_vnd','value',v_old::text,'debt_month',t.debt_month,'status',t.status)),
   jsonb_build_object('trip',jsonb_build_object('id',t.id,'field','domestic_vnd','value',domestic_vnd::text,'debt_month',t.debt_month,'status',t.status)),
   idempotency_key) RETURNING id INTO v_event;
 INSERT INTO sokhach.trip_domestic_rev(trip_id,customer_id,domestic_vnd,created_by_event) VALUES(t.id,customer_id,domestic_vnd,v_event);
 RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,jsonb_build_object('trip_id',t.id,'domestic_vnd',domestic_vnd::text));
END $$;

REVOKE ALL ON FUNCTION sokhach._saw_check(jsonb,text,text,bigint,bigint), sokhach._saw_month(jsonb,date),
    sokhach.add_trip_fees(bigint,bigint,text,jsonb,bigint,bigint,text,jsonb),
    sokhach.set_trip_domestic(bigint,bigint,text,bigint,bigint,jsonb),
    sokhach._change_trip_fees(bigint,bigint,text,text,jsonb,bigint,bigint,text,bigint,jsonb),
    sokhach._change_legacy(bigint,bigint,text,bigint,text,text,boolean,bigint,jsonb),
    sokhach.edit_trip_price(bigint,bigint,text,bigint,bigint,bigint,jsonb),
    sokhach.edit_trip_info(bigint,bigint,text,bigint,text,text,jsonb),
    sokhach.edit_legacy_trip(bigint,bigint,text,bigint,text,text,jsonb),
    sokhach.set_trip_fee_type(bigint,bigint,text,jsonb,bigint,bigint,jsonb),
    sokhach.replace_trip_fee(bigint,bigint,text,bigint,bigint,bigint,text,jsonb),
    sokhach.void_trip_fee(bigint,bigint,text,bigint,jsonb)
  FROM PUBLIC, sokhach_app, sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.edit_trip_price(bigint,bigint,text,bigint,bigint,bigint,jsonb),
    sokhach.edit_trip_info(bigint,bigint,text,bigint,text,text,jsonb),
    sokhach.edit_legacy_trip(bigint,bigint,text,bigint,text,text,jsonb),
    sokhach.set_trip_fee_type(bigint,bigint,text,jsonb,bigint,bigint,jsonb),
    sokhach.replace_trip_fee(bigint,bigint,text,bigint,bigint,bigint,text,jsonb),
    sokhach.void_trip_fee(bigint,bigint,text,bigint,jsonb),
    sokhach.add_trip_fees(bigint,bigint,text,jsonb,bigint,bigint,text,jsonb),
    sokhach.set_trip_domestic(bigint,bigint,text,bigint,bigint,jsonb)
  TO sokhach_app;
RESET ROLE;
COMMIT;
