-- View giữ nguyên bảng băm sau pg_dump/pg_restore (PHUC-HOI-THU-01, 9/12/2026). v_vat_row_legacy nối cutover_customer bằng so
-- sánh hàng (cc.customer_id,cc.cutover_id)=(l.customer_id,l.cutover_id) đứng trước AND cc.status: PostgreSQL lưu ((a AND b) AND
-- c), bản phục hồi phân tích lại thành (a AND b AND c), nên pg_get_viewdef và bảng băm catalog của bản phục hồi khác hao dù kết
-- quả như nhau. Viết lại thành a=c AND b=d AND x: chỉ đổi cú pháp, cùng cột, cùng dòng (khối cuối so kết quả view trước và sau,
-- khác thì hủy cả lượt). Chín view còn lại không lệch (test_pg_v7_backend_dump_restore.py so mọi view). Không đổi dữ liệu, không
-- tăng schema_level. Chạy sau 2026-12-08-v7-bang-ghi-migration.sql, áp bằng v7_migrate.py (MIGRATION-GHI). Chạy lại được.
BEGIN;
SET LOCAL ROLE sokhach_owner;

CREATE TEMP TABLE view_so_sanh_hang_before ON COMMIT DROP AS SELECT * FROM sokhach.v_vat_row_legacy;

CREATE OR REPLACE VIEW sokhach.v_vat_row_legacy AS
SELECT l.customer_id,(cur.data->>'month')::date AS debt_month,l.id AS legacy_row_id,
       (cur.data->>'unit_price_vnd')::bigint AS unit_price_vnd,
       -- Dòng chưa có đơn giá và đang tính 0 là chưa có nợ: NULL như chuyến web chưa giá (NULL không phải 0).
       CASE WHEN cur.data->>'unit_price_vnd' IS NULL AND (cur.data->>'counted_vnd')::bigint=0 THEN NULL
            ELSE (cur.data->>'counted_vnd')::bigint END AS pre_tax_vnd
FROM sokhach.legacy_row l
-- Không viết so sánh hàng (a,b)=(c,d) trong view: đứng trước AND thì pg_dump/pg_restore đổi pg_get_viewdef và bảng băm
-- catalog của bản phục hồi (9/12/2026, test_pg_v7_backend_dump_restore.py).
JOIN sokhach.cutover_customer cc ON cc.customer_id=l.customer_id AND cc.cutover_id=l.cutover_id AND cc.status='active'
JOIN sokhach.cutover c ON c.id=cc.cutover_id AND c.status='active'
CROSS JOIN LATERAL (SELECT sokhach._legacy_current(l.id) AS data OFFSET 0) cur
WHERE l.kind='trip' AND NOT (cur.data->>'deleted')::boolean;

DO $$
BEGIN
  IF EXISTS (SELECT * FROM sokhach.v_vat_row_legacy EXCEPT ALL SELECT * FROM view_so_sanh_hang_before)
     OR EXISTS (SELECT * FROM view_so_sanh_hang_before EXCEPT ALL SELECT * FROM sokhach.v_vat_row_legacy) THEN
    RAISE EXCEPTION 'VIEW_RESULT_CHANGED: v_vat_row_legacy';
  END IF;
END $$;

RESET ROLE;
COMMIT;
