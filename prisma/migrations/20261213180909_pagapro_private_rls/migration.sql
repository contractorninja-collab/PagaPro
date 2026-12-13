-- Private application schema: deny API roles even if a future grant exposes it.
-- PagaPRO authenticates custom DB sessions, not Supabase Auth JWTs. Do not add
-- auth.uid() policies: the backend currently connects as the table owner.
-- Tenant and salary authorization remain enforced by getCompanyContext/can().
DO $rls$
DECLARE
  target_schema text := current_schema();
  target_table record;
BEGIN
  FOR target_table IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = target_schema AND c.relkind IN ('r', 'p')
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', target_schema, target_table.relname);
  END LOOP;
END
$rls$;
