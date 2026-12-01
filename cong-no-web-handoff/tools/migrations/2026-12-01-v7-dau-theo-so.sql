-- HIEU-NANG-03 (1/12/2026): dấu dữ liệu theo từng sổ cho bộ nhớ đọc của API. Chỉ thêm hàm get_ledger_stamp; không đổi
-- bảng, hàm có sẵn, quyền khác hay dữ liệu. Chạy sau 2026-12-01-v7-so-doc-nhanh.sql; chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;
-- HIEU-NANG-03 (1/12/2026): dấu dữ liệu của MỘT sổ cho bộ nhớ đọc của API. get_ledger(sổ) khóa theo dấu này, nên lệnh ghi ở sổ
-- khác không làm sổ này phải tính lại. stamp = md5 của (số dòng, tổng xmin) đúng các dòng mà get_ledger của sổ đọc, theo đúng
-- đường get_ledger đọc: bảng có customer_id theo sổ; dòng con theo cha của sổ (bản sửa chuyến, giá, phụ phí theo chuyến hoặc dòng
-- sổ gốc; dòng phân bổ theo phiếu; điều chỉnh đảo dòng của sổ; dòng sổ gốc mà điều chỉnh trỏ tới; cấn trừ ở cả hai đầu). Cộng
-- id + tên mọi sổ (tên đối tác cấn trừ), cả bảng cutover, fee_type, và catalog hàm/view/bảng như get_read_stamp.
-- Đổi get_ledger hay hàm/view nó gọi mà đọc thêm bảng hay đường khác thì sửa hàm này cùng lúc; test tĩnh
-- tests/test_v7_ledger_stamp_coverage.py chặn trường hợp get_ledger đọc bảng chưa có ở đây.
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

REVOKE ALL ON FUNCTION sokhach.get_ledger_stamp(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sokhach.get_ledger_stamp(bigint) TO sokhach_app, sokhach_reader;
RESET ROLE;
COMMIT;
