-- Read-only lookup; no ledger data changes.
BEGIN;
SET LOCAL ROLE sokhach_owner;

-- Bot: same live sources as find_container, grouped across distinct customers.
CREATE OR REPLACE FUNCTION sokhach.find_duplicate_containers(p_offset integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, sokhach, pg_temp AS $$
BEGIN
  PERFORM sokhach._actor();
  IF p_offset IS NULL OR p_offset < 0 OR p_offset > 999999 THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
  RETURN (WITH act AS (
    SELECT c.id,cc.cutover_id FROM sokhach.customer c
      JOIN sokhach.cutover_customer cc ON cc.customer_id=c.id AND cc.status='active'
      JOIN sokhach.cutover x ON x.id=cc.cutover_id AND x.status='active' WHERE NOT c.archived),
  web AS (SELECT t.customer_id,sokhach._normalize_key(t.container) AS container
    FROM sokhach.v_trip_current t JOIN act ON act.id=t.customer_id WHERE NOT t.deleted AND t.status<>'rejected'),
  leg AS (SELECT l.customer_id,sokhach._normalize_key(CASE WHEN r.id IS NULL THEN l.display->>'container' ELSE r.container END) AS container
    FROM sokhach.legacy_row l JOIN act ON (act.id,act.cutover_id)=(l.customer_id,l.cutover_id)
    LEFT JOIN LATERAL (SELECT x.id,x.container,x.deleted FROM sokhach.legacy_trip_rev x
      WHERE x.legacy_row_id=l.id ORDER BY x.id DESC LIMIT 1) r ON true
    WHERE l.kind='trip' AND NOT coalesce(r.deleted,false)),
  duplicates AS (SELECT container,count(DISTINCT customer_id)::int AS customers,count(*)::int AS trips
    FROM (SELECT * FROM web UNION ALL SELECT * FROM leg) rows
    WHERE container IS NOT NULL AND container<>'' GROUP BY container HAVING count(DISTINCT customer_id)>1),
  page AS (SELECT * FROM duplicates ORDER BY container COLLATE "C" OFFSET p_offset LIMIT 20)
  SELECT jsonb_build_object('total',(SELECT count(*) FROM duplicates),
    'next_offset',CASE WHEN (SELECT count(*) FROM duplicates)>p_offset+20 THEN p_offset+20 ELSE NULL END,
    'items',(SELECT coalesce(jsonb_agg(to_jsonb(page) ORDER BY container COLLATE "C"),'[]'::jsonb) FROM page)));
END $$;
REVOKE ALL ON FUNCTION sokhach.find_duplicate_containers(integer) FROM PUBLIC, sokhach_app, sokhach_reader;
GRANT EXECUTE ON FUNCTION sokhach.find_duplicate_containers(integer) TO sokhach_app, sokhach_reader;

COMMIT;
