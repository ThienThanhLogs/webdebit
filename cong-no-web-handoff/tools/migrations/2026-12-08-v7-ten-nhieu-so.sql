-- TEN-MAT-HANG-01 (8/12/2026, người dùng chốt "làm A + B"): một tên chủ hàng booking gán được cho nhiều sổ khi các sổ khác
-- mặt hàng, để máy chọn sổ theo mặt hàng. Bảng booking_name đổi khóa chính từ name sang (name, customer_id); set_booking_name cho
-- gán tên đã ở sổ khác khi sổ này và mọi sổ giữ tên đều có mặt hàng, không đi bộ, khác mặt hàng; bỏ tên chỉ bỏ ở sổ này.
-- create_customer không đổi (tên đã ở sổ khác vẫn BOOKING_NAME_TAKEN khi tạo sổ). Không đổi tiền, phân bổ, khóa tháng, dữ liệu.
-- Chạy lại được. Chạy sau 2026-12-08-v7-sua-dieu-chinh-thang.sql.
BEGIN;
SET LOCAL ROLE sokhach_owner;
DO $$
BEGIN
 IF (SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c
     WHERE c.conrelid = 'sokhach.booking_name'::regclass AND c.conname = 'booking_name_pkey') = 'PRIMARY KEY (name)' THEN
  ALTER TABLE sokhach.booking_name DROP CONSTRAINT booking_name_pkey;
  ALTER TABLE sokhach.booking_name ADD CONSTRAINT booking_name_pkey PRIMARY KEY (name, customer_id);
 END IF;
END $$;
COMMENT ON TABLE sokhach.booking_name IS 'KHACH-WEB-01: tên chủ hàng trên booking (cột "Chủ hàng (chuẩn)" của CONT_NGUON, "CHỦ HÀNG" của CONT_BO) ứng với sổ; một tên nhiều sổ khi các sổ khác mặt hàng (TEN-MAT-HANG-01). Web viết hoa, bỏ khoảng trắng thừa trước khi ghi; không nhận ký tự điều khiển hay khoảng trắng lạ (NBSP, ký tự vô hình). Không tham gia tính tiền.';

-- KHACH-WEB-01: gán (remove=false) hay bỏ (remove=true) một tên chủ hàng booking của một sổ. TEN-MAT-HANG-01: một tên ở nhiều
-- sổ được khi sổ này và mọi sổ đang giữ tên đều có mặt hàng, không đi bộ, mặt hàng khác nhau (máy chọn sổ theo mặt hàng); không thì
-- BOOKING_NAME_TAKEN. Gán lại tên sổ đã có hay bỏ tên sổ không có là NO_CHANGE. Lịch sử: customer_attr với danh sách tên trước → sau.
-- Không đổi tiền; phiên bản sổ tăng như mọi lệnh để lệnh khác đang mở trên sổ biết sổ vừa đổi.
CREATE OR REPLACE FUNCTION sokhach.set_booking_name(customer_id bigint, expected_version bigint, idempotency_key text, name text, remove boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp AS $$
DECLARE v_payload jsonb := jsonb_build_object('command','set_booking_name','name',name,'remove',remove);
 v_retry jsonb; v_own boolean; v_customer jsonb; v_before jsonb; v_after jsonb;
BEGIN
 v_retry := sokhach._begin_command(customer_id, expected_version, idempotency_key, v_payload);
 IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
 IF remove IS NULL OR name IS NULL OR name <> btrim(name) OR name = '' OR char_length(name) > 200 OR position('  ' IN name) > 0
    OR name ~ '[[:cntrl:]]' OR name ~ U&'[\0080-\009F\00A0\00AD\1680\180E\2000-\200F\2028-\202F\205F-\206F\3000\FEFF]' OR name <> normalize(name, NFC) OR name <> upper(name)
 THEN RAISE EXCEPTION 'INVALID_BOOKING_NAME'; END IF;
 -- Khóa sổ của _begin_command chỉ chặn trong một sổ: hai sổ cùng gán một tên cùng lúc thì khóa theo tên.
 PERFORM pg_advisory_xact_lock(hashtextextended('booking_name:' || set_booking_name.name, 0));
 v_own := EXISTS (SELECT 1 FROM sokhach.booking_name b WHERE b.name = set_booking_name.name
                  AND b.customer_id = set_booking_name.customer_id);
 SELECT to_jsonb(c) INTO v_customer FROM sokhach.customer c WHERE c.id = set_booking_name.customer_id;
 -- Sổ đã lưu trữ không nhận chuyến mới nên không gán thêm tên; bỏ tên vẫn được để dọn.
 IF NOT remove AND (v_customer->>'archived')::boolean THEN RAISE EXCEPTION 'CUSTOMER_ARCHIVED'; END IF;
 v_before := sokhach._booking_names(set_booking_name.customer_id);
 IF remove THEN
  IF NOT v_own THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
  DELETE FROM sokhach.booking_name b WHERE b.name = set_booking_name.name AND b.customer_id = set_booking_name.customer_id;
 ELSE
  IF v_own THEN RAISE EXCEPTION 'NO_CHANGE'; END IF;
  IF EXISTS (SELECT 1 FROM sokhach.booking_name b WHERE b.name = set_booking_name.name)
     AND ((v_customer->>'commodity_id') IS NULL OR v_customer->>'transport_mode' IS NOT DISTINCT FROM 'BO'
          OR EXISTS (SELECT 1 FROM sokhach.booking_name b JOIN sokhach.customer o ON o.id = b.customer_id
                     WHERE b.name = set_booking_name.name
                       AND (o.commodity_id IS NULL OR o.transport_mode IS NOT DISTINCT FROM 'BO'
                            OR o.commodity_id = (v_customer->>'commodity_id')::bigint)))
  THEN RAISE EXCEPTION 'BOOKING_NAME_TAKEN'; END IF;
  INSERT INTO sokhach.booking_name(name, customer_id, created_by)
  VALUES (set_booking_name.name, set_booking_name.customer_id, sokhach._actor());
 END IF;
 v_after := sokhach._booking_names(set_booking_name.customer_id);
 INSERT INTO sokhach.event(customer_id, kind, actor, "before", "after", idempotency_key)
 VALUES (set_booking_name.customer_id, 'customer_attr', sokhach._actor(),
  jsonb_build_object('customer', v_customer, 'booking_names', v_before),
  jsonb_build_object('customer', v_customer, 'booking_names', v_after,
   CASE WHEN remove THEN 'booking_name_removed' ELSE 'booking_name_added' END, set_booking_name.name),
  idempotency_key);
 RETURN sokhach._finish_command(set_booking_name.customer_id, idempotency_key, v_payload, jsonb_build_object('booking_names', v_after));
END $$;
REVOKE ALL ON FUNCTION sokhach.set_booking_name(bigint,bigint,text,text,boolean) FROM PUBLIC, sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.set_booking_name(bigint,bigint,text,text,boolean) TO sokhach_app;
COMMIT;
