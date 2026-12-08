-- Hoàn tác 2026-12-09-v7-view-so-sanh-hang.sql: trả v_vat_row_legacy về so sánh hàng như VAT-SO-02. Cùng cột, cùng dòng (khối
-- cuối so kết quả view trước và sau); bảng băm của view quay về bản trước, bản phục hồi lại lệch như cũ. Không đổi dữ liệu. Lùi DB
-- thì lùi v7_catalog_manifest.json cùng lúc.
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
JOIN sokhach.cutover_customer cc ON (cc.customer_id,cc.cutover_id)=(l.customer_id,l.cutover_id) AND cc.status='active'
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
