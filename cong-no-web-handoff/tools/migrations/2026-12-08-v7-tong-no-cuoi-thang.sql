-- TONG-NO-THANG-01: thêm hàm đọc tổng nợ cuối từng tháng của mọi sổ. Chỉ đọc, không đổi dữ liệu sổ.
BEGIN;
SET LOCAL ROLE sokhach_owner;

CREATE OR REPLACE FUNCTION sokhach.get_month_end_totals(p_from date, p_to date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp SET jit = off AS $$
-- TONG-NO-THANG-01 (8/12/2026). Mỗi tháng từ p_from tới p_to (ngày đầu tháng; p_to trống là tháng hiện tại giờ VN, p_from trống là
-- 11 tháng trước p_to; tối đa 36 tháng, không quá tháng hiện tại). Còn nợ cuối tháng của từng sổ đang hoạt động tính đúng phép
-- thanh tháng của get_ledger (KHACH-THANG-02): tổng còn nợ hôm nay của sổ trừ (phát sinh − đã thu) của các tháng sau, trong tập
-- month_keys của get_ledger (có tháng hiện tại). Sổ không có dòng ở một tháng mang số cuối tháng gần nhất trước đó, đúng phép trên.
-- Cộng các sổ: nợ = sổ cuối tháng > 0 (cùng luật thẻ Tổng nợ của get_dashboard), trả dư = sổ < 0, số dư ròng = cả hai;
-- phát sinh, đã thu cộng như get_month_customers; nợ đầu tháng = số dư ròng − phát sinh + đã thu. Tổng bằng numeric. Chỉ đọc.
DECLARE v_cur date := date_trunc('month',clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_to date := coalesce(p_to,v_cur);
  v_from date := coalesce(p_from,(v_to - interval '11 months')::date);
BEGIN
  PERFORM sokhach._actor();
  IF date_trunc('month',v_from)::date <> v_from OR date_trunc('month',v_to)::date <> v_to OR v_from > v_to OR v_to > v_cur
     OR v_from < (v_to - interval '35 months')::date THEN RAISE EXCEPTION 'INVALID_MONTH'; END IF;
  RETURN (WITH act AS (
      SELECT c.id,cc.cutover_id FROM sokhach.customer c
        JOIN sokhach.cutover_customer cc ON cc.customer_id=c.id AND cc.status='active'
        JOIN sokhach.cutover x ON x.id=cc.cutover_id AND x.status='active'
       WHERE NOT c.archived),
    -- Mỗi view đọc một lần cho mọi sổ rồi cộng theo (sổ, tháng): cùng biểu thức phát sinh, đã thu của get_ledger.
    om AS MATERIALIZED (SELECT v.customer_id,v.debt_month,v.outstanding_vnd FROM sokhach.v_outstanding_month v
        JOIN act a ON a.id=v.customer_id),
    rc AS MATERIALIZED (SELECT r.customer_id,date_trunc('month',r.date)::date AS dm,sum(r.amount_vnd) AS amount_vnd
        FROM sokhach.receipt r JOIN act a ON a.id=r.customer_id WHERE r.voided_on IS NULL AND r.date>=v_from GROUP BY 1,2),
    -- month_keys của get_ledger từ v_from trở đi (có tháng hiện tại): tháng trước v_from không đổi số cuối các tháng cần tính.
    keys AS (SELECT o.customer_id AS id,o.debt_month AS dm FROM om o WHERE o.debt_month>=v_from
        UNION SELECT tc.customer_id,tc.debt_month FROM sokhach.v_trip_current tc JOIN act a ON a.id=tc.customer_id
          WHERE NOT tc.deleted AND tc.debt_month>=v_from
        UNION SELECT r.customer_id,r.dm FROM rc r
        UNION SELECT a.id,v_cur FROM act a),
    computed AS MATERIALIZED (SELECT c.customer_id,c.debt_month,sum(c.amount_vnd) AS amount_vnd
        FROM sokhach.v_charge_computed c WHERE c.debt_month>=v_from GROUP BY 1,2),
    opening AS MATERIALIZED (SELECT o.customer_id,o.cutover_id,o.debt_month,sum(o.amount_vnd) AS amount_vnd
        FROM sokhach.opening_balance o WHERE o.debt_month>=v_from GROUP BY 1,2,3),
    -- Điều chỉnh gắn dòng thu sổ gốc (XOA-THU-GOC-01) đổi tiền thu, không phải phát sinh.
    adj AS MATERIALIZED (SELECT j.customer_id,j.debt_month,
        sum(j.amount_vnd) FILTER (WHERE lr.kind IS DISTINCT FROM 'receipt') AS charge_vnd,
        sum(j.amount_vnd) FILTER (WHERE lr.kind='receipt') AS receipt_vnd
        FROM sokhach.v_adjustment_current j LEFT JOIN sokhach.legacy_row lr ON lr.id=j.legacy_row_id
       WHERE j.debt_month>=v_from GROUP BY 1,2),
    offs AS MATERIALIZED (SELECT o.customer_id,o.debt_month,sum(o.amount_vnd) AS amount_vnd
        FROM sokhach.v_offset_outgoing o WHERE o.debt_month>=v_from GROUP BY 1,2),
    flow AS (SELECT k.id,k.dm,
        coalesce(s.source_charge_vnd,ob.amount_vnd,0)+coalesce(c.amount_vnd,0)+coalesce(j.charge_vnd,0) AS charges,
        coalesce(s.source_receipt_vnd,0)+coalesce(r.amount_vnd,0)-coalesce(f.amount_vnd,0)-coalesce(j.receipt_vnd,0) AS received
        FROM keys k JOIN act a ON a.id=k.id
        LEFT JOIN sokhach.cutover_month_check s ON s.customer_id=k.id AND s.cutover_id=a.cutover_id AND s.debt_month=k.dm
          AND s.source_charge_vnd IS NOT NULL AND s.source_receipt_vnd IS NOT NULL
        LEFT JOIN opening ob ON ob.customer_id=k.id AND ob.cutover_id=a.cutover_id AND ob.debt_month=k.dm
        LEFT JOIN computed c ON c.customer_id=k.id AND c.debt_month=k.dm
        LEFT JOIN adj j ON j.customer_id=k.id AND j.debt_month=k.dm
        LEFT JOIN rc r ON r.customer_id=k.id AND r.dm=k.dm
        LEFT JOIN offs f ON f.customer_id=k.id AND f.debt_month=k.dm),
    owed AS (SELECT a.id,coalesce(sum(o.outstanding_vnd),0) AS total FROM act a LEFT JOIN om o ON o.customer_id=a.id GROUP BY a.id),
    after_to AS (SELECT id,sum(charges-received) AS net FROM flow WHERE dm>v_to GROUP BY id),
    series AS (SELECT gs::date AS m FROM generate_series(v_from,v_to,interval '1 month') gs),
    grid AS (SELECT a.id,s.m,coalesce(fl.charges,0) AS charges,coalesce(fl.received,0) AS received
        FROM act a CROSS JOIN series s LEFT JOIN flow fl ON fl.id=a.id AND fl.dm=s.m),
    ends AS (SELECT g.m,g.charges,g.received,
        o.total-coalesce(af.net,0)-coalesce(sum(g.charges-g.received) OVER (PARTITION BY g.id ORDER BY g.m
            ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING),0) AS end_of_month
        FROM grid g JOIN owed o ON o.id=g.id LEFT JOIN after_to af ON af.id=g.id),
    per_month AS (SELECT s.m,coalesce(sum(e.charges),0) AS charges,coalesce(sum(e.received),0) AS received,
        coalesce(sum(e.end_of_month),0) AS net,
        coalesce(sum(e.end_of_month) FILTER (WHERE e.end_of_month>0),0) AS receivable,
        count(*) FILTER (WHERE e.end_of_month>0) AS receivable_n,
        coalesce(sum(e.end_of_month) FILTER (WHERE e.end_of_month<0),0) AS credit,
        count(*) FILTER (WHERE e.end_of_month<0) AS credit_n
        FROM series s LEFT JOIN ends e ON e.m=s.m GROUP BY s.m)
  SELECT jsonb_build_object('from',v_from::text,'to',v_to::text,'current_month',v_cur::text,
    'months',(SELECT jsonb_agg(jsonb_build_object('month',p.m::text,
        'prior_months_vnd',(p.net-p.charges+p.received)::text,'charges_vnd',p.charges::text,'received_vnd',p.received::text,
        'end_of_month_vnd',p.net::text,'receivable_vnd',p.receivable::text,'receivable_customers',p.receivable_n,
        'credit_vnd',p.credit::text,'credit_customers',p.credit_n) ORDER BY p.m) FROM per_month p)));
END $$;
REVOKE ALL ON FUNCTION sokhach.get_month_end_totals(date,date) FROM PUBLIC, sokhach_app, sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.get_month_end_totals(date,date) TO sokhach_app, sokhach_reader;

COMMIT;
