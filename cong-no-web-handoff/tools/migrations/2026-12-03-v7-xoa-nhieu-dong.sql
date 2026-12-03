-- NUT-XOA-DONG-02 (3/12/2026, người dùng chốt phương án C của Sổ khách): hai hàm mới, không đổi bảng, view, dữ liệu hay hàm có
-- sẵn. delete_rows xóa nhiều dòng (chuyến web, dòng sổ gốc, điều chỉnh cả tháng) trong một lệnh bằng chính các lệnh xóa một
-- dòng; preview_delete_rows chạy lệnh đó (hoặc hủy một phiếu) rồi hoàn tác để hộp hỏi ghi số nợ trước → sau. Không tăng
-- schema_level (như dau-theo-so): bảng băm hàm của release bắt được DB thiếu hai hàm này. Chạy sau 2026-12-01-v7-dau-theo-so.sql;
-- chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

-- NUT-XOA-DONG-02 (3/12/2026): xóa nhiều dòng của sổ trong một lệnh, tất cả hoặc không. Mỗi dòng đi đúng lệnh xóa một dòng
-- (delete_trip, delete_legacy_trip, delete_month_adjustment) với khóa con "<khóa>#<thứ tự>" và phiên bản nối tiếp, nên điều
-- kiện, sự kiện Lịch sử và phân bổ lại như khi xóa riêng; một dòng lỗi thì cả giao dịch hoàn tác. Gửi lại cùng khóa trả kết quả cũ.
CREATE OR REPLACE FUNCTION sokhach.delete_rows(customer_id bigint,expected_version bigint,idempotency_key text,
 p_rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb:=jsonb_build_object('command','delete_rows','rows',p_rows);
 v_retry jsonb; v_row jsonb; v_n int:=0; v_version bigint:=expected_version; v_key text; v_result jsonb; v_done jsonb:='[]';
BEGIN
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 50
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) r(x)
      WHERE jsonb_typeof(r.x) IS DISTINCT FROM 'object' OR r.x->>'kind' IS NULL
        OR r.x->>'kind' NOT IN ('trip','legacy','adjustment')
        OR jsonb_typeof(r.x->'id') IS DISTINCT FROM 'number' OR (r.x->>'id') !~ '^[1-9][0-9]{0,17}$')
    OR (SELECT count(DISTINCT (r.x->>'kind',r.x->>'id')) FROM jsonb_array_elements(p_rows) r(x))<>jsonb_array_length(p_rows)
 THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
 v_retry:=sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
 IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
 FOR v_row IN SELECT r.x FROM jsonb_array_elements(p_rows) WITH ORDINALITY r(x,n) ORDER BY r.n LOOP
   v_n:=v_n+1;
   v_key:=idempotency_key||'#'||v_n;
   IF v_row->>'kind'='trip' THEN
     v_result:=sokhach.delete_trip(customer_id,v_version,v_key,(v_row->>'id')::bigint);
   ELSIF v_row->>'kind'='legacy' THEN
     v_result:=sokhach.delete_legacy_trip(customer_id,v_version,v_key,(v_row->>'id')::bigint);
   ELSE
     v_result:=sokhach.delete_month_adjustment(customer_id,v_version,v_key,(v_row->>'id')::bigint);
   END IF;
   v_version:=(v_result->>'version')::bigint;
   v_done:=v_done||jsonb_build_array(jsonb_build_object('kind',v_row->>'kind','id',(v_row->>'id')::bigint));
 END LOOP;
 RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,jsonb_build_object('deleted',v_done));
END $$;
REVOKE ALL ON FUNCTION sokhach.delete_rows(bigint,bigint,text,jsonb) FROM PUBLIC, sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.delete_rows(bigint,bigint,text,jsonb) TO sokhach_app;

-- NUT-XOA-DONG-02: số nợ trước → sau của hộp hỏi xóa/hủy. Chạy đúng delete_rows (hoặc void_receipt cho một phiếu) trong khối
-- con, đọc số tháng của get_ledger trước và sau, rồi ném lỗi để PostgreSQL hoàn tác khối con như preview_price_table: không
-- sự kiện, không version, không phân bổ lại. Trả các tháng có Phát sinh, Khách trả hoặc Còn nợ cuối tháng đổi, và tổng còn nợ.
-- Lỗi của lệnh thật (tháng khóa, sổ vừa đổi, dòng không còn) trả như lệnh thật.
CREATE OR REPLACE FUNCTION sokhach.preview_delete_rows(customer_id bigint,expected_version bigint,idempotency_key text,
 p_rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_before jsonb; v_after jsonb; v_message text; v_detail text;
BEGIN
 v_before:=sokhach.get_ledger(customer_id);
 BEGIN
   IF jsonb_typeof(p_rows)='array' AND jsonb_array_length(p_rows)=1 AND p_rows->0->>'kind'='receipt' THEN
     IF jsonb_typeof(p_rows->0->'pid') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'INVALID_COMMAND'; END IF;
     PERFORM sokhach.void_receipt(customer_id,expected_version,idempotency_key,p_rows->0->>'pid','xem trước');
   ELSE
     PERFORM sokhach.delete_rows(customer_id,expected_version,idempotency_key,p_rows);
   END IF;
   v_after:=sokhach.get_ledger(customer_id);
   RAISE EXCEPTION 'DELETE_PREVIEW_ROLLBACK' USING DETAIL=jsonb_build_object(
     'months',(SELECT coalesce(jsonb_agg(jsonb_build_object('month',coalesce(a.x->>'month',b.x->>'month'),
         'charges_before',b.x->>'charges_vnd','charges_after',a.x->>'charges_vnd',
         'received_before',b.x->>'received_vnd','received_after',a.x->>'received_vnd',
         'end_before',b.x->>'end_of_month_vnd','end_after',a.x->>'end_of_month_vnd')
         ORDER BY coalesce(a.x->>'month',b.x->>'month')),'[]'::jsonb)
       FROM jsonb_array_elements(v_before->'months') b(x)
       FULL JOIN jsonb_array_elements(v_after->'months') a(x) ON a.x->>'month'=b.x->>'month'
       WHERE (b.x->>'charges_vnd',b.x->>'received_vnd',b.x->>'end_of_month_vnd')
         IS DISTINCT FROM (a.x->>'charges_vnd',a.x->>'received_vnd',a.x->>'end_of_month_vnd')),
     'total_before',v_before->>'total_outstanding_vnd','total_after',v_after->>'total_outstanding_vnd')::text;
 EXCEPTION WHEN raise_exception THEN
   GET STACKED DIAGNOSTICS v_message=MESSAGE_TEXT,v_detail=PG_EXCEPTION_DETAIL;
   IF v_message IS DISTINCT FROM 'DELETE_PREVIEW_ROLLBACK' THEN RAISE; END IF;
 END;
 RETURN v_detail::jsonb;
END $$;
REVOKE ALL ON FUNCTION sokhach.preview_delete_rows(bigint,bigint,text,jsonb) FROM PUBLIC, sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.preview_delete_rows(bigint,bigint,text,jsonb) TO sokhach_app;

RESET ROLE;
COMMIT;
