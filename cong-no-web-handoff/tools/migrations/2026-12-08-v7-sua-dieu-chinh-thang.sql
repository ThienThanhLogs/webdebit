-- SUA-DC-THANG-01 (8/12/2026, người dùng chốt "Thêm mục Sửa" cho dòng điều chỉnh cả tháng): một hàm mới, không đổi bảng, view,
-- ràng buộc, dữ liệu hay hàm có sẵn. edit_month_adjustment ghi dòng mới rồi xóa dòng cũ bằng chính adjust_month và
-- delete_month_adjustment trong một giao dịch. Không tăng schema_level (như xoa-nhieu-dong): bảng băm hàm của release bắt được
-- DB thiếu hàm này. Chạy sau 2026-12-03-v7-xoa-nhieu-dong.sql; chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

-- SUA-DC-THANG-01 (8/12/2026): sửa số hoặc ghi chú của một dòng điều chỉnh cả tháng trong một lệnh = ghi dòng mới cùng tháng
-- (adjust_month) rồi xóa dòng cũ (delete_month_adjustment, dòng đảo dấu của XOA-DC-THANG-01), khóa con "<khóa>#1", "#2" và
-- phiên bản nối tiếp như delete_rows: điều kiện (tháng mở, dòng còn), Lịch sử và phân bổ lại như hai lệnh riêng; một bước lỗi
-- thì cả giao dịch hoàn tác. Ghi trước xóa sau để tháng chỉ có dòng này vẫn qua điều kiện tháng của adjust_month. Số mới 0 là
-- xóa (dùng lệnh xóa); số và ghi chú như cũ thì không có gì để sửa: cả hai trả INVALID_ADJUSTMENT, không ghi gì.
CREATE OR REPLACE FUNCTION sokhach.edit_month_adjustment(customer_id bigint,expected_version bigint,idempotency_key text,
 adjustment_id bigint,amount_vnd bigint,note text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sokhach,pg_temp AS $$
DECLARE v_payload jsonb:=jsonb_build_object('command','edit_month_adjustment','adjustment_id',adjustment_id,
   'amount_vnd',amount_vnd,'note',note);
 v_retry jsonb; a sokhach.adjustment%ROWTYPE; v_added jsonb; v_deleted jsonb;
BEGIN
 v_retry:=sokhach._begin_command(customer_id,expected_version,idempotency_key,v_payload);
 IF v_retry IS NOT NULL THEN RETURN v_retry; END IF;
 SELECT a0.* INTO a FROM sokhach.adjustment a0
 WHERE a0.id=edit_month_adjustment.adjustment_id AND a0.customer_id=edit_month_adjustment.customer_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'ADJUSTMENT_NOT_FOUND'; END IF;
 IF amount_vnd IS NULL OR amount_vnd=0 OR (amount_vnd=a.amount_vnd AND note IS NOT DISTINCT FROM a.note)
 THEN RAISE EXCEPTION 'INVALID_ADJUSTMENT'; END IF;
 v_added:=sokhach.adjust_month(customer_id,expected_version,idempotency_key||'#1',a.debt_month,amount_vnd,note);
 v_deleted:=sokhach.delete_month_adjustment(customer_id,(v_added->>'version')::bigint,idempotency_key||'#2',a.id);
 RETURN sokhach._finish_command(customer_id,idempotency_key,v_payload,jsonb_build_object('adjustment_id',a.id,
   'reversal_id',(v_deleted->>'reversal_id')::bigint,'new_adjustment_id',(v_added->>'adjustment_id')::bigint));
END $$;
REVOKE ALL ON FUNCTION sokhach.edit_month_adjustment(bigint,bigint,text,bigint,bigint,text) FROM PUBLIC, sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.edit_month_adjustment(bigint,bigint,text,bigint,bigint,text) TO sokhach_app;
RESET ROLE;
COMMIT;
